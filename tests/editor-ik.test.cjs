const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

class Vector3 {
    constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    copy(other) { return this.set(other.x, other.y, other.z); }
    clone() { return new Vector3(this.x, this.y, this.z); }
    add(other) { this.x += other.x; this.y += other.y; this.z += other.z; return this; }
    sub(other) { this.x -= other.x; this.y -= other.y; this.z -= other.z; return this; }
    addScaledVector(other, scale) { this.x += other.x * scale; this.y += other.y * scale; this.z += other.z * scale; return this; }
    dot(other) { return this.x * other.x + this.y * other.y + this.z * other.z; }
    cross(other) {
        const x = this.y * other.z - this.z * other.y;
        const y = this.z * other.x - this.x * other.z;
        const z = this.x * other.y - this.y * other.x;
        return this.set(x, y, z);
    }
    lengthSq() { return this.dot(this); }
    normalize() {
        const length = Math.sqrt(this.lengthSq()) || 1;
        this.x /= length; this.y /= length; this.z /= length;
        return this;
    }
    distanceToSquared(other) { return this.clone().sub(other).lengthSq(); }
    applyQuaternion(q) {
        const x = this.x; const y = this.y; const z = this.z;
        const qx = q.x; const qy = q.y; const qz = q.z; const qw = q.w;
        const ix = qw * x + qy * z - qz * y;
        const iy = qw * y + qz * x - qx * z;
        const iz = qw * z + qx * y - qy * x;
        const iw = -qx * x - qy * y - qz * z;
        this.x = ix * qw + iw * -qx + iy * -qz - iz * -qy;
        this.y = iy * qw + iw * -qy + iz * -qx - ix * -qz;
        this.z = iz * qw + iw * -qz + ix * -qy - iy * -qx;
        return this;
    }
}

class Quaternion {
    constructor(x = 0, y = 0, z = 0, w = 1) { this.set(x, y, z, w); }
    set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; return this; }
    copy(other) { return this.set(other.x, other.y, other.z, other.w); }
    clone() { return new Quaternion(this.x, this.y, this.z, this.w); }
    dot(other) { return this.x * other.x + this.y * other.y + this.z * other.z + this.w * other.w; }
    normalize() {
        const length = Math.sqrt(this.dot(this)) || 1;
        this.x /= length; this.y /= length; this.z /= length; this.w /= length;
        return this;
    }
    invert() { this.x *= -1; this.y *= -1; this.z *= -1; return this.normalize(); }
    multiply(other) {
        const ax = this.x; const ay = this.y; const az = this.z; const aw = this.w;
        const bx = other.x; const by = other.y; const bz = other.z; const bw = other.w;
        return this.set(
            ax * bw + aw * bx + ay * bz - az * by,
            ay * bw + aw * by + az * bx - ax * bz,
            az * bw + aw * bz + ax * by - ay * bx,
            aw * bw - ax * bx - ay * by - az * bz
        );
    }
    setFromAxisAngle(axis, angle) {
        const half = angle / 2;
        const sine = Math.sin(half);
        return this.set(axis.x * sine, axis.y * sine, axis.z * sine, Math.cos(half));
    }
    setFromUnitVectors(from, to) {
        let r = from.dot(to) + 1;
        if (r < 1e-8) {
            if (Math.abs(from.x) > Math.abs(from.z)) this.set(-from.y, from.x, 0, 0);
            else this.set(0, -from.z, from.y, 0);
        } else {
            const cross = from.clone().cross(to);
            this.set(cross.x, cross.y, cross.z, r);
        }
        return this.normalize();
    }
}

class Bone {
    constructor(name, x, y, z) {
        this.name = name;
        this.uuid = name;
        this.isBone = true;
        this.position = new Vector3(x, y, z);
        this.quaternion = new Quaternion();
        this.parent = null;
        this.children = [];
    }
    add(child) { child.parent = this; this.children.push(child); }
    getWorldQuaternion(out) {
        if (!this.parent?.isBone) return out.copy(this.quaternion);
        return out.copy(this.parent.getWorldQuaternion(new Quaternion())).multiply(this.quaternion);
    }
    getWorldPosition(out) {
        if (!this.parent?.isBone) return out.copy(this.position);
        const parentPosition = this.parent.getWorldPosition(new Vector3());
        const parentQuaternion = this.parent.getWorldQuaternion(new Quaternion());
        return out.copy(this.position).applyQuaternion(parentQuaternion).add(parentPosition);
    }
    updateMatrix() {}
    updateWorldMatrix() {}
}

test('editor IK settings normalize, persist per bone, and build a chain from parents to the selected effector', async () => {
    const ik = await loadEsmModuleFromRepo('engine/shared/EditorBoneIK.js');
    const owner = { editorBoneIK: [] };
    ik.upsertEditorBoneIKSettings(owner, 'Hand.L', { enabled: true, parentDepth: 99 });
    ik.upsertEditorBoneIKSettings(owner, 'Hand.L', {
        parentDepth: 2,
        referenceBoneName: 'Root',
        poleOffset: { x: 0.2, y: -0.1, z: 0.6 },
        poleAngle: 270,
        targetPosition: { x: 1, y: 2, z: 3 }
    });
    const saved = ik.findEditorBoneIKSettings(owner, 'Hand.L');
    assert.equal(owner.editorBoneIK.length, 1);
    assert.equal(saved.enabled, true);
    assert.equal(saved.parentDepth, 2);
    assert.equal(saved.referenceBoneName, 'Root');
    assert.deepEqual(saved.poleOffset, { x: 0.2, y: -0.1, z: 0.6 });
    assert.equal(saved.poleAngle, -90);
    assert.deepEqual(saved.targetPosition, { x: 1, y: 2, z: 3 });

    const hand = new Bone('Hand', 0, 1, 0);
    const forearm = new Bone('Forearm', 0, 1, 0);
    const arm = new Bone('UpperArm', 0, 0, 0);
    arm.add(forearm);
    forearm.add(hand);
    assert.deepEqual(ik.collectEditorBoneIKChain(hand, 2).map((bone) => bone.name), ['UpperArm', 'Forearm', 'Hand']);
});

test('editor CCD IK reaches its target using rotations while keeping the chain lengths intact', async () => {
    const source = (await fs.readFile(
        path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js'),
        'utf8'
    )).replace(/^\uFEFF/, '').replace(/^import[\s\S]*?;\s*/gm, '');
    const moduleUrl = `data:text/javascript;charset=utf-8,${encodeURIComponent(source)}`;
    const { solveEditorBoneIKChain } = await import(moduleUrl);
    const THREE = {
        Vector3,
        Quaternion,
        MathUtils: { clamp: (value, min, max) => Math.min(max, Math.max(min, value)) }
    };
    const root = new Bone('Root', 0, 0, 0);
    const middle = new Bone('Middle', 0, 1, 0);
    const end = new Bone('End', 0, 1, 0);
    root.add(middle);
    middle.add(end);
    const target = new Vector3(1, 1, 0);
    const pole = new Vector3(0, 1, 1);

    assert.equal(solveEditorBoneIKChain(THREE, [root, middle, end], target, pole), true);
    assert.ok(end.getWorldPosition(new Vector3()).distanceToSquared(target) < 1e-6);
    assert.deepEqual([middle.position.x, middle.position.y, middle.position.z], [0, 1, 0]);
    assert.deepEqual([end.position.x, end.position.y, end.position.z], [0, 1, 0]);
});

test('editor IK pole angle rotates the limb bend plane around the root-effector axis', async () => {
    const source = (await fs.readFile(
        path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js'),
        'utf8'
    )).replace(/^\uFEFF/, '').replace(/^import[\s\S]*?;\s*/gm, '');
    const { solveEditorBoneIKChain } = await import(`data:text/javascript;charset=utf-8,${encodeURIComponent(source)}`);
    const THREE = {
        Vector3,
        Quaternion,
        MathUtils: { clamp: (value, min, max) => Math.min(max, Math.max(min, value)) }
    };
    const makeChain = () => {
        const root = new Bone('Root', 0, 0, 0);
        const middle = new Bone('Middle', 0, 1, 0);
        const end = new Bone('End', 0, 1, 0);
        root.add(middle);
        middle.add(end);
        return [root, middle, end];
    };
    const target = new Vector3(1, 1, 0);
    const pole = new Vector3(0, 1, 1);
    const baseChain = makeChain();
    const rolledChain = makeChain();

    solveEditorBoneIKChain(THREE, baseChain, target, pole, 0);
    solveEditorBoneIKChain(THREE, rolledChain, target, pole, Math.PI / 2);

    const baseBend = baseChain[1].getWorldPosition(new Vector3());
    const rolledBend = rolledChain[1].getWorldPosition(new Vector3());
    assert.ok(baseBend.distanceToSquared(rolledBend) > 0.1);
    assert.ok(rolledChain[2].getWorldPosition(new Vector3()).distanceToSquared(target) < 1e-6);
});

test('near-straight two-bone IK keeps the same pole branch while the target crosses depth zero', async () => {
    const source = (await fs.readFile(
        path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js'),
        'utf8'
    )).replace(/^\uFEFF/, '').replace(/^import[\s\S]*?;\s*/gm, '');
    const { solveEditorBoneIKChain } = await import(`data:text/javascript;charset=utf-8,${encodeURIComponent(source)}`);
    const THREE = {
        Vector3,
        Quaternion,
        MathUtils: { clamp: (value, min, max) => Math.min(max, Math.max(min, value)) }
    };
    const root = new Bone('upper_arm_L', 0, 0, 0);
    const middle = new Bone('forearm_L', 0.14065, -0.014, -0.009);
    const end = new Bone('hand_L', 0.10686, -0.012, 0.0097);
    root.add(middle);
    middle.add(end);
    const chain = [root, middle, end];
    const pole = new Vector3(0.12, -0.45, -0.4);
    const continuity = { lastPoleDirection: null };
    const bendDirections = [];

    [0.03, -0.03].forEach((depth) => {
        root.quaternion.set(0, 0, 0, 1);
        middle.quaternion.set(0, 0, 0, 1);
        const target = new Vector3(0.22, 0, depth);
        solveEditorBoneIKChain(THREE, chain, target, pole, 0, continuity);
        const axis = target.clone().normalize();
        const bend = middle.getWorldPosition(new Vector3());
        bend.addScaledVector(axis, -bend.dot(axis)).normalize();
        bendDirections.push(bend);
        assert.ok(end.getWorldPosition(new Vector3()).distanceToSquared(target) < 1e-6);
    });

    assert.ok(bendDirections[0].dot(bendDirections[1]) > 0.9);
});

test('IK is shown above Bone Physics, serialized as editor data, and suspended during play', async () => {
    const [inspector, gameObject, controller, playController, viewport, selectionHelpers] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/inspector/LogicInspectorController.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/GameObject.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/project/ProjectPlayController.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/gizmos/ViewportInteractionController.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/selection/SelectionHelpersController.js'), 'utf8')
    ]);
    assert.match(inspector, /return buildBoneIKInspectorContent\(obj\) \+ buildBonePhysicsInspectorContent\(obj\)/);
    assert.match(inspector, /id="bone-ik-parent-depth"/);
    assert.match(inspector, /id="bone-ik-reference-bone"/);
    assert.match(inspector, /class="bone-ik-pole-offset ins-input"/);
    assert.match(inspector, /id="bone-ik-pole-angle"/);
    assert.match(gameObject, /editorBoneIK:\s*normalizeEditorBoneIKSettingsList\(this\.editorBoneIK\)/);
    assert.match(gameObject, /this\.editorBoneIK\s*=\s*normalizeEditorBoneIKSettingsList\(data\.editorBoneIK\)/);
    assert.match(controller, /engine\.isPlaying === true/);
    assert.match(controller, /userData\.editorIKHandle = 'target'/);
    assert.match(controller, /userData\.editorIKHandle = 'pole'/);
    assert.match(controller, /helperEntries\.forEach/);
    assert.match(controller, /helpersRoot\.visible = activeContexts\.size > 0/);
    assert.doesNotMatch(controller, /if \(!selectedBone\?\.parent \|\| !selectedBone\?\.name\)/);
    assert.match(controller, /raycasterRef\.intersectObjects\(handles, false\)/);
    assert.match(controller, /isEditorIKHandle: true/);
    assert.match(controller, /syncEditorTransform\(\)/);
    assert.match(controller, /syncHelperEntry\(entry, type\)/);
    assert.doesNotMatch(controller, /addEventListener\('pointerdown', handlePointerDown/);
    assert.match(viewport, /ikHandle\.viewportHitDistance < bone\.viewportHitDistance/);
    assert.match(selectionHelpers, /resolveEditorIKSelectionObject/);
    assert.match(controller, /reference\.localToWorld/);
    assert.match(controller, /reference\.worldToLocal/);
    assert.match(controller, /addScaledVector\(lateralDirection, offset\.x\)/);
    assert.match(controller, /addScaledVector\(bendDirection, offset\.z\)/);
    assert.doesNotMatch(controller, /chainLength \* offset\./);
    assert.match(controller, /setFromAxisAngle\(axis, poleAngleRadians\)/);
    assert.match(playController, /editorIKController\?\.suspend\?\.\(\)/);
    assert.match(playController, /editorIKController\?\.resume\?\.\(\)/);
});
