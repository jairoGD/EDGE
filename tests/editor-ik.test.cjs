const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('IK pose paste restores target and pole relative to the reference bone in the destination frame', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const { createEditorIKController } = await import(pathToFileURL(path.join(REPO_ROOT,
        'engine/editor/constraints/EditorIKController.js')).href);
    const { copySelectedBonePoses, pasteBonePoses } = await loadEsmModuleFromRepo('engine/editor/animation/BonePoseClipboard.js');
    const rig = new THREE.Group();
    const reference = new THREE.Bone();
    reference.name = 'Root';
    const driver = new THREE.Bone();
    driver.name = 'Driver';
    const arm = new THREE.Bone();
    const hand = new THREE.Bone();
    hand.name = 'Hand';
    hand.position.y = 1;
    rig.add(reference);
    reference.add(arm, driver);
    arm.add(hand);

    const targetPosition = new THREE.Vector3(0.5, 0.7, 0);
    const targetRotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.4);
    const polePosition = new THREE.Vector3(0.1, 0.4, 1);
    const owner = {
        uuid: 'ik-clipboard-rig', mesh: rig, editorShowBones: true,
        editorBoneIK: [{
            boneName: 'Hand', enabled: true, parentDepth: 1, referenceBoneName: 'Root',
            targetPosition, targetRotation, polePosition
        }],
        editorBoneChildOf: [{
            id: 'hand-follows-driver', boneName: 'Hand', enabled: true, affect: 'ikTarget',
            targetObjectId: 'ik-clipboard-rig', targetBoneName: 'Driver', influence: 1
        }]
    };
    const engine = {
        gameObjects: [owner], isEditorMode: true, isPlaying: false, gizmoScene: new THREE.Group()
    };
    const windowRef = { __edgeActionEditorGlobalTimeline: { activePanels: 1 } };
    const controller = createEditorIKController({ windowRef, documentRef: {}, THREE, getEngine: () => engine });
    const historySource = await fs.readFile(path.join(REPO_ROOT, 'engine/editor/history/Commands.js'), 'utf8');
    const historyModule = historySource.replace(/^import .*;\r?$/gm, '').replace(/^export /gm, '');
    const { SetTransformCommand, CompositeCommand } = new Function('window',
        historyModule + '\nreturn { SetTransformCommand, CompositeCommand };'
    )(windowRef);
    const { ActionHistory } = await loadEsmModuleFromRepo('engine/editor/history/ActionHistory.js');
    const history = new ActionHistory();
    try {
        controller.update();
        const handles = windowRef.getEditorIKSelectionObjectsForOwner(owner);
        assert.equal(copySelectedBonePoses(handles), 2);

        // Simulate scrubbing to a frame with a different reference pose and different IK keys.
        reference.position.set(4, 2, -1);
        reference.rotation.z = 0.8;
        driver.position.x = 0.25;
        Object.assign(owner.editorBoneIK[0], {
            targetPosition: { x: 0, y: 1, z: 0 },
            targetRotation: { x: 0, y: 0, z: 0, w: 1 },
            polePosition: { x: 0, y: 0, z: -1 }
        });
        controller.update();

        assert.equal(pasteBonePoses({
            engine, history, selectedObjects: handles,
            getEditorIKSelectionObjectsForOwner: windowRef.getEditorIKSelectionObjectsForOwner,
            captureTransform: ({ mesh }) => ({ position: mesh.position.clone() }),
            SetTransformCommand, CompositeCommand
        }), 2);
        controller.update();

        const target = handles.find((handle) => handle.editorIKHandleType === 'target');
        const pole = handles.find((handle) => handle.editorIKHandleType === 'pole');
        const driverOffset = new THREE.Vector3(0.25, 0, 0);
        assert.ok(target.mesh.getWorldPosition(new THREE.Vector3())
            .distanceTo(reference.localToWorld(targetPosition.clone().add(driverOffset))) < 1e-8);
        assert.ok(pole.mesh.getWorldPosition(new THREE.Vector3())
            .distanceTo(reference.localToWorld(polePosition.clone())) < 1e-8);
        const savedRotation = new THREE.Quaternion().copy(owner.editorBoneIK[0].targetRotation);
        assert.ok(1 - Math.abs(targetRotation.dot(savedRotation)) < 1e-8);

        reference.position.x += 3;
        reference.rotation.z += 0.3;
        controller.update();
        assert.equal(history.undoStack.length, 1);
        history.undo();
        assert.ok(target.mesh.getWorldPosition(new THREE.Vector3())
            .distanceTo(reference.localToWorld(new THREE.Vector3(0, 1, 0).add(driverOffset))) < 1e-8);
        assert.ok(pole.mesh.getWorldPosition(new THREE.Vector3())
            .distanceTo(reference.localToWorld(new THREE.Vector3(0, 0, -1))) < 1e-8);
        history.redo();
        assert.ok(target.mesh.getWorldPosition(new THREE.Vector3())
            .distanceTo(reference.localToWorld(targetPosition.clone().add(driverOffset))) < 1e-8);
        assert.ok(pole.mesh.getWorldPosition(new THREE.Vector3())
            .distanceTo(reference.localToWorld(polePosition.clone())) < 1e-8);
    } finally {
        controller.dispose();
    }
});

test('Alt+R restores bind rotation on a scaled IK rig without moving the target or pole', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const { createEditorIKController, captureEditorIKRestTargetTransform } = await import(pathToFileURL(path.join(REPO_ROOT,
        'engine/editor/constraints/EditorIKController.js')).href);
    const { createEditorHotkeysController } = await loadEsmModuleFromRepo('engine/editor/input/EditorHotkeysController.js');
    const { ActionHistory } = await loadEsmModuleFromRepo('engine/editor/history/ActionHistory.js');
    const rig = new THREE.Group();
    rig.scale.setScalar(0.01);
    const root = new THREE.Bone();
    root.name = 'Root';
    root.rotation.z = 0.4;
    const leg = new THREE.Bone();
    const foot = new THREE.Bone();
    foot.name = 'Foot';
    foot.position.y = 2;
    foot.rotation.x = 0.75;
    const toe = new THREE.Bone();
    toe.position.x = 1;
    const skin = new THREE.SkinnedMesh();
    rig.add(root, skin);
    root.add(leg);
    leg.add(foot);
    foot.add(toe);
    rig.updateMatrixWorld(true);
    skin.bind(new THREE.Skeleton([root, leg, foot, toe]));
    const targetPosition = { x: 0.6, y: 1.4, z: 0.2 };
    const polePosition = { x: 0, y: 1, z: 1 };
    const initialRotation = { x: 0, y: 0, z: 0, w: 1 };
    const owner = { uuid: 'scaled-ik', mesh: rig, editorShowBones: true, editorBoneIK: [{
        boneName: 'Foot', referenceBoneName: 'Root', enabled: true, parentDepth: 1,
        targetPosition, polePosition, targetRotation: initialRotation
    }] };
    const engine = { gameObjects: [owner], isEditorMode: true, isPlaying: false, gizmoScene: new THREE.Group() };
    const windowRef = { isDynamicTransformMode: true, addEventListener() {}, removeEventListener() {},
        __edgeActionEditorGlobalTimeline: { activePanels: 1 } };
    const historySource = await fs.readFile(path.join(REPO_ROOT, 'engine/editor/history/Commands.js'), 'utf8');
    const { SetTransformCommand } = new Function('window', historySource.replace(/^import .*;\r?$/gm, '')
        .replace(/^export /gm, '') + '\nreturn { SetTransformCommand };')(windowRef);
    const history = new ActionHistory();
    const ik = createEditorIKController({ windowRef, documentRef: {}, THREE, getEngine: () => engine });
    try {
        const rest = captureEditorIKRestTargetTransform(THREE, owner, foot, root);
        ik.update();
        const target = windowRef.getEditorIKSelectionObjectsForOwner(owner).find(handle => handle.editorIKHandleType === 'target');
        let selection = target;
        const hotkeys = createEditorHotkeysController({
            windowRef, documentRef: {}, THREE, SetTransformCommand,
            getEngine: () => engine, getHistory: () => history, getSelectedObjects: () => [selection],
            captureTransform: ({ mesh }) => ({
                position: mesh.position.clone(), rotation: mesh.rotation.clone(), scale: mesh.scale.clone()
            })
        });
        const resetRotation = () => hotkeys.handleKeyDown({ code: 'KeyR', key: 'r', altKey: true, preventDefault() {} });
        const expectRotation = (expected) => {
            const settings = owner.editorBoneIK[0];
            assert.ok(new THREE.Quaternion().copy(settings.targetRotation).angleTo(new THREE.Quaternion().copy(expected)) < 1e-6);
            assert.deepEqual(settings.targetPosition, targetPosition);
            assert.deepEqual(settings.polePosition, polePosition);
        };
        resetRotation();
        expectRotation(rest.rotation);
        history.undo();
        expectRotation(initialRotation);

        selection = { uuid: 'scaled-ik_node_Foot', type: 'Bone', isVirtual: true, parent: owner, mesh: foot };
        resetRotation();
        expectRotation(rest.rotation);
        history.undo();
        expectRotation(initialRotation);
        history.redo();
        expectRotation(rest.rotation);
    } finally {
        ik.dispose();
    }
});

test('multiple selected IK handles all use the selected highlight', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const { createEditorIKController } = await import(`${pathToFileURL(path.join(REPO_ROOT,
        'engine/editor/constraints/EditorIKController.js')).href}?multi-handle-highlight`);
    const rigMesh = new THREE.Group();
    for (const name of ['Left', 'Right']) {
        const root = new THREE.Bone();
        root.name = `${name}Root`;
        const hand = new THREE.Bone();
        hand.name = `${name}Hand`;
        hand.position.y = 1;
        root.add(hand);
        rigMesh.add(root);
    }
    const owner = {
        uuid: 'multi-handle-rig', mesh: rigMesh, editorShowBones: true,
        editorBoneIK: ['Left', 'Right'].map((name) => ({
            boneName: `${name}Hand`, enabled: true, parentDepth: 1,
            referenceBoneName: `${name}Root`,
            targetPosition: { x: 0, y: 1, z: 0 },
            polePosition: { x: 0, y: 0, z: 1 }
        }))
    };
    const engine = {
        isEditorMode: true, isPlaying: false, gameObjects: [owner],
        gizmoScene: new THREE.Group(), camera: new THREE.PerspectiveCamera()
    };
    const selected = [];
    const windowRef = { __edgeActionEditorGlobalTimeline: { activePanels: 1 } };
    const controller = createEditorIKController({
        windowRef, documentRef: {}, THREE,
        getEngine: () => engine, getSelectedObjects: () => selected
    });
    try {
        controller.update();
        const targets = windowRef.getEditorIKSelectionObjectsForOwner(owner)
            .filter((handle) => handle.editorIKHandleType === 'target');
        assert.equal(targets.length, 2);
        selected.push(...targets);
        controller.update();
        targets.forEach((handle) => {
            assert.equal(handle.mesh.children[0].material.color.getHex(), 0xffef78);
        });
    } finally {
        controller.dispose();
    }
});

class Vector3 {
    constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    copy(other) { return this.set(other.x, other.y, other.z); }
    clone() { return new Vector3(this.x, this.y, this.z); }
    add(other) { this.x += other.x; this.y += other.y; this.z += other.z; return this; }
    sub(other) { this.x -= other.x; this.y -= other.y; this.z -= other.z; return this; }
    addScaledVector(other, scale) { this.x += other.x * scale; this.y += other.y * scale; this.z += other.z * scale; return this; }
    lerp(other, alpha) {
        this.x += (other.x - this.x) * alpha;
        this.y += (other.y - this.y) * alpha;
        this.z += (other.z - this.z) * alpha;
        return this;
    }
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
    premultiply(other) {
        const current = this.clone();
        return this.copy(other).multiply(current);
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
        this.scale = new Vector3(1, 1, 1);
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
    localToWorld(vector) {
        return vector.applyQuaternion(this.getWorldQuaternion(new Quaternion()))
            .add(this.getWorldPosition(new Vector3()));
    }
    worldToLocal(vector) {
        return vector.sub(this.getWorldPosition(new Vector3()))
            .applyQuaternion(this.getWorldQuaternion(new Quaternion()).invert());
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
        targetHandleSize: 12,
        preserveRootRoll: true,
        isolateRootRoll: true,
        targetHidden: true,
        poleHidden: true,
        targetPosition: { x: 1, y: 2, z: 3 },
        targetRotation: { x: 0, y: 0, z: 2, w: 2 }
    });
    const saved = ik.findEditorBoneIKSettings(owner, 'Hand.L');
    assert.equal(owner.editorBoneIK.length, 1);
    assert.equal(saved.enabled, true);
    assert.equal(saved.parentDepth, 2);
    assert.equal(saved.referenceBoneName, 'Root');
    assert.deepEqual(saved.poleOffset, { x: 0.2, y: -0.1, z: 0.6 });
    assert.equal(saved.poleAngle, -90);
    assert.equal(saved.targetHandleSize, 5);
    assert.equal(saved.preserveRootRoll, true);
    assert.equal(saved.isolateRootRoll, true);
    assert.equal(saved.targetHidden, true);
    assert.equal(saved.poleHidden, true);
    assert.deepEqual(saved.targetPosition, { x: 1, y: 2, z: 3 });
    assert.equal(saved.targetRotation.x, 0);
    assert.equal(saved.targetRotation.y, 0);
    assert.ok(Math.abs(saved.targetRotation.z - Math.SQRT1_2) < 1e-12);
    assert.ok(Math.abs(saved.targetRotation.w - Math.SQRT1_2) < 1e-12);

    const hand = new Bone('Hand', 0, 1, 0);
    const forearm = new Bone('Forearm', 0, 1, 0);
    const arm = new Bone('UpperArm', 0, 0, 0);
    arm.add(forearm);
    forearm.add(hand);
    assert.deepEqual(ik.collectEditorBoneIKChain(hand, 2).map((bone) => bone.name), ['UpperArm', 'Forearm', 'Hand']);
});

test('Child Of settings support multiple constraints per bone and stable updates by instance id', async () => {
    const childOf = await loadEsmModuleFromRepo('engine/shared/EditorBoneChildOf.js');
    const owner = { editorBoneChildOf: [] };
    const first = childOf.addEditorBoneChildOfSettings(owner, 'Hand.L', {
        targetObjectId: 'door',
        targetObjectName: 'Door Handle',
        influence: 2
    });
    const second = childOf.addEditorBoneChildOfSettings(owner, 'Hand.L', {
        targetObjectId: 'gear',
        targetObjectName: 'Gear Stick',
        enabled: false
    });
    assert.notEqual(first.id, second.id);
    assert.equal(owner.editorBoneChildOf.length, 2);
    assert.equal(first.influence, 1);
    assert.equal(second.enabled, false);
    assert.equal(second.affect, 'auto');
    assert.equal(second.direction, 'ownerFollowsTarget');

    const inverseMatrix = Array.from({ length: 16 }, (_value, index) => index);
    const updated = childOf.updateEditorBoneChildOfSettings(owner, first.id, {
        influence: 0.25,
        inverseMatrix
    });
    assert.equal(updated.influence, 0.25);
    assert.deepEqual(updated.inverseMatrix, inverseMatrix);
    assert.equal(childOf.getEditorBoneChildOfSettings(owner, 'Hand.L').length, 2);
    assert.equal(childOf.removeEditorBoneChildOfSettings(owner, second.id), true);
    assert.equal(childOf.findEditorBoneChildOfSettings(owner, second.id), null);
});

test('reverse Child Of keeps its offset and makes an external object follow the owner bone', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?child-of-runtime-test`);
    const rigMesh = new THREE.Group();
    const root = new THREE.Bone();
    root.name = 'Root';
    const hand = new THREE.Bone();
    hand.name = 'Hand';
    hand.position.set(0, 1, 0);
    root.add(hand);
    rigMesh.add(root);
    const rig = {
        uuid: 'rig-child-of-test',
        mesh: rigMesh,
        editorBoneIK: [],
        editorBoneChildOf: [{
            id: 'hold-prop',
            boneName: 'Hand',
            enabled: true,
            direction: 'targetFollowsOwner',
            affect: 'bone',
            targetObjectId: 'prop',
            influence: 1
        }]
    };
    const propMesh = new THREE.Group();
    propMesh.position.set(5, 0, 0);
    const prop = {
        uuid: 'prop',
        name: 'Prop',
        mesh: propMesh,
        position: propMesh.position.clone(),
        rotation: propMesh.rotation.clone(),
        scale: propMesh.scale.clone(),
        children: []
    };
    const engine = {
        isEditorMode: true,
        isPlaying: false,
        gameObjects: [rig, prop],
        gizmoScene: new THREE.Group(),
        camera: new THREE.PerspectiveCamera()
    };
    const windowRef = {};
    const controller = ik.createEditorIKController({
        windowRef,
        documentRef: {},
        THREE,
        getEngine: () => engine,
        getSelectedObjects: () => []
    });
    controller.update();
    assert.deepEqual(propMesh.getWorldPosition(new THREE.Vector3()).toArray(), [5, 0, 0]);
    assert.equal(rig.editorBoneChildOf[0].inverseMatrix.length, 16);
    // The element becomes a real child of the driver, keeping its own transform.
    assert.equal(propMesh.parent?.userData?.isEditorConstraintProxy, true);

    hand.position.x = 2;
    hand.updateMatrix();
    controller.update();
    assert.deepEqual(propMesh.getWorldPosition(new THREE.Vector3()).toArray(), [7, 0, 0]);

    // A viewport/action write changes the element's own LOCAL transform, exactly
    // like a parented GameObject: the carry is composed on top of it.
    windowRef.isDragging = true;
    propMesh.position.x = 8;
    propMesh.updateMatrix();
    controller.update();
    windowRef.isDragging = false;
    assert.equal(propMesh.position.x, 8);
    assert.deepEqual(propMesh.getWorldPosition(new THREE.Vector3()).toArray(), [10, 0, 0]);

    hand.position.x = 3;
    hand.updateMatrix();
    controller.update();
    assert.deepEqual(propMesh.getWorldPosition(new THREE.Vector3()).toArray(), [11, 0, 0]);

    propMesh.position.x = 8;
    propMesh.updateMatrix();
    assert.equal(controller.captureChildOfLocalEdit(propMesh), true);
    assert.deepEqual(propMesh.getWorldPosition(new THREE.Vector3()).toArray(), [11, 0, 0]);

    propMesh.position.x = 9;
    propMesh.updateMatrix();
    assert.equal(controller.captureChildOfLocalEdit(propMesh), true);
    assert.deepEqual(propMesh.getWorldPosition(new THREE.Vector3()).toArray(), [12, 0, 0]);

    rig.editorBoneChildOf[0].enabled = false;
    controller.update();
    // An identity proxy retains the same authored local space across an
    // animated release; the visible pose is the element's own transform.
    assert.deepEqual(propMesh.getWorldPosition(new THREE.Vector3()).toArray(), [9, 0, 0]);
    assert.equal(propMesh.parent?.userData?.isEditorConstraintProxy, true);
    assert.equal(propMesh.parent.position.length(), 0);
    controller.dispose();
    assert.equal(propMesh.parent, null);
});

test('Child Of keeps direct bone edits as local motion on top of its target', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?child-of-bone-local-test`);
    const rigMesh = new THREE.Group();
    const root = new THREE.Bone();
    root.name = 'Root';
    const hand = new THREE.Bone();
    hand.name = 'Hand';
    hand.position.set(0, 1, 0);
    root.add(hand);
    rigMesh.add(root);
    const targetMesh = new THREE.Group();
    targetMesh.position.set(5, 0, 0);
    const rig = {
        uuid: 'rig-local-bone-test',
        mesh: rigMesh,
        editorBoneIK: [],
        editorBoneChildOf: [{
            id: 'hand-follows-target',
            boneName: 'Hand',
            enabled: true,
            direction: 'ownerFollowsTarget',
            affect: 'bone',
            targetObjectId: 'target-local-bone-test',
            influence: 1
        }]
    };
    const target = { uuid: 'target-local-bone-test', mesh: targetMesh, children: [] };
    const engine = {
        isEditorMode: true,
        isPlaying: false,
        gameObjects: [rig, target],
        gizmoScene: new THREE.Group(),
        camera: new THREE.PerspectiveCamera()
    };
    const windowRef = {};
    const controller = ik.createEditorIKController({
        windowRef,
        documentRef: {},
        THREE,
        getEngine: () => engine,
        getSelectedObjects: () => []
    });

    controller.update();
    targetMesh.position.x = 7;
    targetMesh.updateMatrix();
    controller.update();
    assert.deepEqual(hand.getWorldPosition(new THREE.Vector3()).toArray(), [2, 1, 0]);

    windowRef.isDragging = true;
    hand.position.x = 3;
    hand.updateMatrix();
    controller.update();
    windowRef.isDragging = false;
    assert.deepEqual(hand.getWorldPosition(new THREE.Vector3()).toArray(), [3, 1, 0]);

    targetMesh.position.x = 8;
    targetMesh.updateMatrix();
    controller.update();
    assert.deepEqual(hand.getWorldPosition(new THREE.Vector3()).toArray(), [4, 1, 0]);
    controller.dispose();
});

test('Child Of uses keyed local Action samples without retaining unkeyed edits', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js')).href}?child-of-action-samples-test`);
    const rigMesh = new THREE.Group();
    const hand = new THREE.Bone();
    hand.name = 'Hand';
    rigMesh.add(hand);
    const rig = {
        uuid: 'rig-action-samples-test',
        mesh: rigMesh,
        editorBoneIK: [],
        editorBoneChildOf: [{
            id: 'hold-animated-prop',
            boneName: 'Hand',
            enabled: true,
            direction: 'targetFollowsOwner',
            affect: 'bone',
            targetObjectId: 'animated-prop',
            influence: 1
        }]
    };
    const propMesh = new THREE.Group();
    propMesh.position.x = 5;
    const prop = { uuid: 'animated-prop', mesh: propMesh, children: [] };
    const engine = {
        isEditorMode: true,
        isPlaying: false,
        gameObjects: [rig, prop],
        gizmoScene: new THREE.Group(),
        camera: new THREE.PerspectiveCamera()
    };
    const windowRef = {};
    const controller = ik.createEditorIKController({
        windowRef,
        documentRef: {},
        THREE,
        getEngine: () => engine,
        getSelectedObjects: () => []
    });

    controller.update();
    hand.position.x = 2;
    hand.updateMatrix();
    controller.update();
    assert.deepEqual(propMesh.getWorldPosition(new THREE.Vector3()).toArray(), [7, 0, 0]);

    // A temporary viewport edit affects only the current pose.
    windowRef.isDragging = true;
    propMesh.position.x = 8;
    propMesh.updateMatrix();
    controller.update();
    windowRef.isDragging = false;
    // The edit writes the element's own (local) transform, so the carry is
    // composed on top of it, exactly like a parented GameObject.
    assert.deepEqual(propMesh.getWorldPosition(new THREE.Vector3()).toArray(), [10, 0, 0]);

    // The next Action evaluation replaces that unkeyed edit with the sampled
    // local key value instead of retaining it as a constraint-wide offset.
    controller.beginAuthoredWrite();
    propMesh.position.x = 5;
    propMesh.updateMatrix();
    controller.update();
    controller.endAuthoredWrite();
    assert.deepEqual(propMesh.getWorldPosition(new THREE.Vector3()).toArray(), [7, 0, 0]);

    controller.beginAuthoredWrite();
    propMesh.position.x = 10;
    propMesh.updateMatrix();
    controller.update();
    controller.endAuthoredWrite();
    assert.deepEqual(propMesh.getWorldPosition(new THREE.Vector3()).toArray(), [12, 0, 0]);

    hand.position.x = 3;
    hand.updateMatrix();
    controller.update();
    assert.deepEqual(propMesh.getWorldPosition(new THREE.Vector3()).toArray(), [13, 0, 0]);

    rig.editorBoneChildOf[0].enabled = false;
    controller.update();
    assert.deepEqual(propMesh.getWorldPosition(new THREE.Vector3()).toArray(), [10, 0, 0]);
    controller.dispose();
});

test('constraint property registry animates one Child Of instance without touching its siblings', async () => {
    const registry = await loadEsmModuleFromRepo('engine/editor/animation/BoneConstraintPropertyRegistry.js');
    const owner = {
        editorBoneChildOf: [
            { id: 'first', boneName: 'Hand', enabled: true, influence: 1 },
            { id: 'second', boneName: 'Hand', enabled: true, influence: 1 }
        ]
    };
    let notifications = 0;
    const context = {
        windowRef: {
            editorIKController: { notifySettingsChanged() { notifications += 1; } }
        }
    };
    assert.equal(registry.applyBoneConstraintAnimatedProperty(owner, {
        kind: 'bone-constraint',
        constraintType: 'childOf',
        constraintId: 'second',
        boneName: 'Hand',
        property: 'enabled'
    }, false, context), true);
    assert.equal(owner.editorBoneChildOf[0].enabled, true);
    assert.equal(owner.editorBoneChildOf[1].enabled, false);
    assert.equal(notifications, 1);
});

test('enabling editor IK chooses the topmost ancestor as Handle Root and preserves root roll by default', async () => {
    const ik = await loadEsmModuleFromRepo('engine/shared/EditorBoneIK.js');
    const root = new Bone('RigRoot', 0, 0, 0);
    const upperArm = new Bone('UpperArm.L', 0, 1, 0);
    const hand = new Bone('Hand.L', 0, 1, 0);
    root.add(upperArm);
    upperArm.add(hand);
    const bones = [root, upperArm, hand];
    const owner = {
        editorBoneIK: [],
        mesh: {
            getObjectByName(name) { return bones.find((bone) => bone.name === name) || null; },
            traverse(callback) { bones.forEach(callback); }
        }
    };

    const enabled = ik.upsertEditorBoneIKSettings(owner, 'Hand.L', { enabled: true });
    assert.equal(enabled.referenceBoneName, 'RigRoot');
    assert.equal(enabled.preserveRootRoll, true);

    const customized = ik.upsertEditorBoneIKSettings(owner, 'Hand.L', { referenceBoneName: 'UpperArm.L' });
    assert.equal(customized.referenceBoneName, 'UpperArm.L');
    assert.equal(customized.preserveRootRoll, true);

    const disabledPreservation = ik.upsertEditorBoneIKSettings(owner, 'Hand.L', { preserveRootRoll: false });
    assert.equal(disabledPreservation.preserveRootRoll, false);
});

test('IK and FK switching preserves the currently visible pose in both directions', async () => {
    const ik = await loadEsmModuleFromRepo('engine/editor/constraints/EditorIKController.js');
    const THREE = {
        Vector3,
        Quaternion,
        MathUtils: { clamp: (value, min, max) => Math.min(max, Math.max(min, value)) }
    };
    const root = new Bone('Root', 0, 0, 0);
    const middle = new Bone('Middle', 0, 1, 0);
    const hand = new Bone('Hand', 0, 1, 0);
    root.add(middle);
    middle.add(hand);
    const bones = [root, middle, hand];
    root.getObjectByName = (name) => bones.find((bone) => bone.name === name) || null;
    root.traverse = (callback) => bones.forEach(callback);
    const owner = {
        uuid: 'rig',
        mesh: root,
        editorBoneIK: [{
            boneName: 'Hand',
            enabled: true,
            parentDepth: 2,
            referenceBoneName: 'Root',
            targetPosition: { x: 0.7, y: 1.65, z: 0.35 },
            targetRotation: { x: 0, y: 0, z: 0, w: 1 },
            polePosition: { x: 0, y: 0.8, z: 1 }
        }]
    };
    const engine = {
        isEditorMode: true,
        isPlaying: false,
        gameObjects: [owner]
    };
    const windowRef = { __edgeActionEditorGlobalTimeline: { activePanels: 1 } };
    const controller = ik.createEditorIKController({
        windowRef,
        documentRef: {},
        THREE,
        getEngine: () => engine,
        getSelectedObjects: () => []
    });

    const initialPose = bones.map((bone) => bone.quaternion.clone());
    controller.update();
    const solvedPose = bones.map((bone) => bone.quaternion.clone());
    assert.ok(bones.some((bone, index) => 1 - Math.abs(bone.quaternion.dot(initialPose[index])) > 1e-5));
    windowRef.__edgeActionEditorGlobalTimeline.activePanels = 0;
    controller.update();
    bones.forEach((bone, index) => {
        assert.ok(1 - Math.abs(bone.quaternion.dot(initialPose[index])) < 1e-7);
    });
    windowRef.__edgeActionEditorGlobalTimeline.activePanels = 1;
    controller.update();
    bones.forEach((bone, index) => {
        assert.ok(1 - Math.abs(bone.quaternion.dot(solvedPose[index])) < 1e-5);
    });
    controller.setConstraintEnabled(owner, 'Hand', false);
    assert.equal(owner.editorBoneIK[0].enabled, false);
    bones.forEach((bone, index) => {
        assert.ok(1 - Math.abs(bone.quaternion.dot(solvedPose[index])) < 1e-7);
    });

    root.quaternion.setFromAxisAngle(new Vector3(0, 0, 1), 0.28);
    middle.quaternion.setFromAxisAngle(new Vector3(1, 0, 0), -0.52);
    hand.quaternion.setFromAxisAngle(new Vector3(0, 1, 0), 0.33);
    const fkPose = bones.map((bone) => bone.quaternion.clone());
    const fkTarget = hand.getWorldPosition(new Vector3());
    controller.setConstraintEnabled(owner, 'Hand', true);
    assert.equal(owner.editorBoneIK[0].enabled, true);
    const storedTarget = owner.editorBoneIK[0].targetPosition;
    const matchedTarget = root.localToWorld(new Vector3(storedTarget.x, storedTarget.y, storedTarget.z));
    assert.ok(matchedTarget.distanceToSquared(fkTarget) < 1e-10);
    bones.forEach((bone, index) => {
        assert.ok(1 - Math.abs(bone.quaternion.dot(fkPose[index])) < 1e-5);
    });
});

test('bone Logic inspector only renders constraints that were explicitly added', async () => {
    const { createLogicInspectorController } = await loadEsmModuleFromRepo('engine/editor/inspector/LogicInspectorController.js');
    const windowRef = { inspectorSectionState: {} };
    const controller = createLogicInspectorController({ windowRef });
    const bone = { isVirtual: true, type: 'Bone', name: 'Hand.L' };
    const owner = {
        editorBoneIK: [],
        editorBoneChildOf: [],
        bonePhysics: [],
        mesh: { traverse() {} }
    };
    bone.parent = owner;

    const empty = controller.buildLogicInspectorContent(bone);
    assert.match(empty, /Add Bone Constraint/);
    assert.match(empty, /No constraints added to this bone/);
    assert.doesNotMatch(empty, /id="bone-ik-panel"/);
    assert.doesNotMatch(empty, /id="bone-physics-panel"/);

    owner.editorBoneIK.push({ boneName: 'Hand.L', enabled: true });
    const ikOnly = controller.buildLogicInspectorContent(bone);
    assert.match(ikOnly, /id="bone-ik-panel"/);
    assert.doesNotMatch(ikOnly, /id="bone-physics-panel"/);
    assert.match(ikOnly, /data-constraint-instance-id="inverseKinematics:Hand\.L"/);

    owner.bonePhysics.push({ boneName: 'Hand.L', enabled: false });
    const both = controller.buildLogicInspectorContent(bone);
    assert.ok(both.indexOf('id="bone-ik-panel"') < both.indexOf('id="bone-physics-panel"'));
    assert.match(both, /data-constraint-instance-id="bonePhysics:Hand\.L"/);

    owner.editorBoneChildOf.push({
        id: 'hold-door',
        boneName: 'Hand.L',
        targetObjectId: 'door',
        targetObjectName: 'Door Handle'
    });
    owner.editorBoneChildOf.push({
        id: 'hold-gear',
        boneName: 'Hand.L',
        targetObjectId: 'gear',
        targetObjectName: 'Gear Stick'
    });
    const withChildOf = controller.buildLogicInspectorContent(bone);
    assert.equal((withChildOf.match(/class="bone-child-of-panel"/g) || []).length, 2);
    assert.match(withChildOf, /Auto \(IK Handler \/ Bone\)/);
    assert.match(withChildOf, /Target controls Owner/);
    assert.match(withChildOf, /Owner controls Target/);
    assert.match(withChildOf, /data-constraint-instance-id="hold-door"/);
    assert.match(withChildOf, /bone-child-of-target-eyedrop/);
    assert.match(withChildOf, /bone-ik-enabled-strip/);
    assert.match(withChildOf, /bone-physics-enabled-strip/);
    assert.match(withChildOf, /bone-child-of-enabled-strip/);
    assert.doesNotMatch(withChildOf, /bone-child-of-target-self/);
});

test('bone constraint arrows persist the card order and change Child Of evaluation rank', async () => {
    const { getOrderedBoneConstraints, moveBoneConstraint, boneConstraintRank, getBoneConstraintPassOrder } = await loadEsmModuleFromRepo(
        'engine/shared/BoneConstraintOrder.js'
    );
    const { createLogicInspectorController } = await loadEsmModuleFromRepo('engine/editor/inspector/LogicInspectorController.js');
    const owner = {
        editorBoneIK: [{ boneName: 'Hand', enabled: true }],
        editorBoneChildOf: [
            { id: 'first', boneName: 'Hand' },
            { id: 'second', boneName: 'Hand' }
        ],
        editorBoneDampedTrack: [],
        bonePhysics: [],
        mesh: { traverse() {} }
    };
    const bone = { isVirtual: true, type: 'Bone', name: 'Hand', parent: owner };
    assert.deepEqual(getOrderedBoneConstraints(owner, 'Hand').map((entry) => entry.id), [
        'inverseKinematics:Hand', 'first', 'second'
    ]);
    assert.equal(moveBoneConstraint(owner, 'Hand', 'childOf', 'second', -1), true);
    assert.deepEqual(owner.editorBoneConstraintOrder.Hand, ['inverseKinematics:Hand', 'second', 'first']);
    assert.ok(boneConstraintRank(owner, 'Hand', 'childOf', 'second')
        < boneConstraintRank(owner, 'Hand', 'childOf', 'first'));
    assert.equal(moveBoneConstraint(owner, 'Hand', 'childOf', 'second', -1), true);
    assert.equal(moveBoneConstraint(owner, 'Hand', 'childOf', 'first', -1), true);
    assert.deepEqual(getBoneConstraintPassOrder([owner]).slice(0, 2), ['childOf', 'inverseKinematics']);
    const inspector = createLogicInspectorController({ windowRef: { inspectorSectionState: {} } });
    const html = inspector.buildLogicInspectorContent(bone);
    assert.ok(html.indexOf('data-constraint-instance-id="second"')
        < html.indexOf('data-constraint-instance-id="first"'));
    assert.match(html, /data-bone-constraint-move="-1"/);
    assert.match(html, /data-bone-constraint-move="1"/);
    const gameObjectSource = await fs.readFile(path.join(REPO_ROOT, 'engine/core/GameObject.js'), 'utf8');
    assert.match(gameObjectSource, /editorBoneConstraintOrder: this\.editorBoneConstraintOrder/);
    assert.match(gameObjectSource, /this\.editorBoneConstraintOrder = data\.editorBoneConstraintOrder/);
});

test('Child Of viewport picker resolves the closest selectable scene object through its mesh', async () => {
    const { resolveChildOfViewportTarget } = await loadEsmModuleFromRepo(
        'engine/editor/inspector/LogicInspectorBindingController.js'
    );
    const hero = { uuid: 'hero', name: 'Hero', children: [] };
    const ball = { uuid: 'ball', name: 'Ball', children: [] };
    const heroRoot = { userData: { gameObject: hero }, parent: null };
    const heroMesh = { userData: {}, parent: heroRoot };
    const ballRoot = { userData: { gameObject: ball }, parent: null };
    const ballMesh = { userData: {}, parent: ballRoot };
    const helper = { userData: { isHelper: true }, parent: heroRoot };

    assert.equal(resolveChildOfViewportTarget([
        { object: helper }, { object: ballMesh }, { object: heroMesh }
    ], [hero, ball]), ball);
    assert.equal(resolveChildOfViewportTarget([{ object: heroMesh }], [hero, ball]), hero);
    ball.editorUnpickable = true;
    assert.equal(resolveChildOfViewportTarget([
        { object: ballMesh }, { object: heroMesh }
    ], [hero, ball]), hero);
});

test('Child Of inspector offers the current armature and its bones as a target', async () => {
    const { createLogicInspectorController } = await loadEsmModuleFromRepo('engine/editor/inspector/LogicInspectorController.js');
    const owner = {
        uuid: 'hero', name: 'Hero', children: [], editorBoneIK: [], bonePhysics: [],
        editorBoneChildOf: [{ id: 'self', boneName: 'Hand', targetObjectId: 'hero' }],
        mesh: { traverse(callback) { callback({ isBone: true, name: 'Head' }); } }
    };
    const controller = createLogicInspectorController({
        windowRef: { inspectorSectionState: {} },
        getEngine: () => ({ gameObjects: [owner] })
    });
    const html = controller.buildLogicInspectorContent({ isVirtual: true, type: 'Bone', name: 'Hand', parent: owner });
    assert.match(html, /Hero \(Self\)/);
    assert.match(html, /<option value="Head"/);
});

test('Child Of target bone search filters names without losing Object Transform', async () => {
    const { filterInspectorSelectOptions } = await loadEsmModuleFromRepo(
        'engine/editor/inspector/InspectorSearchableSelect.js'
    );
    const options = [
        { value: '', label: 'Object Transform' },
        { value: 'UpperArm.L', label: 'UpperArm.L' },
        { value: 'forearm.L', label: 'forearm.L' }
    ];
    assert.deepEqual(filterInspectorSelectOptions(options, '').map((option) => option.value), ['', 'UpperArm.L', 'forearm.L']);
    assert.deepEqual(filterInspectorSelectOptions(options, 'ARM.L').map((option) => option.value), ['UpperArm.L', 'forearm.L']);
    assert.deepEqual(filterInspectorSelectOptions(options, 'object').map((option) => option.value), ['']);
});

test('Child Of target bone search updates the visible menu while typing', async () => {
    const { enhanceInspectorSearchableSelect } = await loadEsmModuleFromRepo(
        'engine/editor/inspector/InspectorSearchableSelect.js'
    );
    const documentRef = { activeElement: null, getElementById: () => null };
    const createElement = (tag) => {
        const node = {
            tagName: tag.toUpperCase(), ownerDocument: documentRef, children: [], dataset: {},
            style: {}, hidden: false, value: '', listeners: new Map(),
            append(...children) { children.forEach((child) => { child.parentNode = this; this.children.push(child); }); },
            appendChild(child) { this.append(child); },
            insertBefore(child) { this.append(child); },
            replaceChildren(...children) { this.children = []; this.append(...children); },
            setAttribute() {},
            addEventListener(type, handler) { this.listeners.set(type, handler); },
            dispatchEvent(event) { this.listeners.get(event.type)?.({ ...event, currentTarget: this }); },
            getBoundingClientRect() { return { left: 10, top: 10, bottom: 34, height: 24 }; },
            focus() { documentRef.activeElement = this; },
            contains(target) { return this === target || this.children.some((child) => child.contains?.(target)); },
            querySelectorAll(selector) {
                const className = selector.slice(1);
                return this.children.flatMap((child) => [
                    ...(String(child.className || '').split(' ').includes(className) ? [child] : []),
                    ...child.querySelectorAll(selector)
                ]);
            },
            querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
        };
        node.style.setProperty = () => {};
        return node;
    };
    documentRef.createElement = createElement;
    documentRef.head = createElement('head');
    const parent = createElement('div');
    const select = createElement('select');
    select.options = [
        { value: '', textContent: 'Object Transform' },
        { value: 'Hand.L', textContent: 'Hand.L' },
        { value: 'Head', textContent: 'Head' }
    ];
    parent.append(select);
    const windowRef = { innerWidth: 800, innerHeight: 600, Event: class { constructor(type) { this.type = type; } },
        addEventListener() {}, removeEventListener() {} };
    const picker = enhanceInspectorSearchableSelect(select, { windowRef });
    const trigger = picker.element.querySelector('.ins-search-select-trigger');
    trigger.listeners.get('click')();
    const search = picker.element.querySelector('.ins-search-select-search');
    search.value = 'hand';
    search.dispatchEvent({ type: 'input' });
    const options = picker.element.querySelectorAll('.ins-search-select-option');
    assert.deepEqual(options.map((option) => option.textContent), ['Hand.L']);
    options[0].listeners.get('click')();
    assert.equal(select.value, 'Hand.L');
});

test('Child Of eyedropper writes the object clicked in the viewport without changing selection', async () => {
    const { createLogicInspectorBindingController } = await loadEsmModuleFromRepo(
        'engine/editor/inspector/LogicInspectorBindingController.js'
    );
    const previousDocument = globalThis.document;
    const buttonHandlers = new Map();
    const windowHandlers = new Map();
    const button = {
        addEventListener(type, handler) { buttonHandlers.set(type, handler); },
        classList: { add() {}, remove() {} },
        setAttribute() {}
    };
    const canvas = {
        style: {},
        getBoundingClientRect() { return { left: 10, top: 20, width: 100, height: 100 }; }
    };
    const target = { uuid: 'ball', name: 'Ball', children: [] };
    const hitRoot = { userData: { gameObject: target }, parent: null };
    const hitMesh = { userData: {}, parent: hitRoot };
    const owner = {
        uuid: 'hero', name: 'Hero',
        editorBoneChildOf: [{ id: 'constraint', boneName: 'Hand', enabled: true }],
        updateEditorBoneChildOfSettings(id, patch) {
            assert.equal(id, 'constraint');
            this.savedPatch = patch;
            return patch;
        }
    };
    const panel = {
        dataset: { boneName: 'Hand', constraintId: 'constraint' },
        querySelector(selector) {
            if (selector === '.bone-child-of-target') return { value: 'None' };
            if (selector === '.bone-child-of-target-eyedrop') return button;
            return null;
        }
    };
    let rayPoint = null;
    let refreshed = 0;
    let prevented = false;
    let stopped = false;
    globalThis.document = {
        querySelectorAll() { return [panel]; },
        querySelector() { return canvas; }
    };
    try {
        const windowRef = {
            THREE: { Raycaster: class {
                constructor() { this.layers = { enable() {} }; }
                setFromCamera(point) { rayPoint = point; }
                intersectObject() { return [{ object: hitMesh }]; }
            } },
            editorIKController: { notifySettingsChanged() {} },
            addEventListener(type, handler) { windowHandlers.set(type, handler); },
            removeEventListener(type) { windowHandlers.delete(type); }
        };
        const controller = createLogicInspectorBindingController({
            windowRef,
            getEngine: () => ({ canvas, camera: {}, scene: { updateMatrixWorld() {} }, gameObjects: [owner, target] }),
            markSceneDirty() {},
            refreshInspector() { refreshed += 1; }
        });
        controller.bindBoneChildOfControls({ parent: owner, name: 'Hand', isVirtual: true, type: 'Bone' });
        buttonHandlers.get('click')({ currentTarget: button });
        windowHandlers.get('pointerdown')({
            button: 0, target: canvas, clientX: 60, clientY: 70,
            preventDefault() { prevented = true; },
            stopImmediatePropagation() { stopped = true; }
        });
        assert.deepEqual(rayPoint, { x: 0, y: 0 });
        assert.equal(owner.savedPatch.targetObjectId, 'ball');
        assert.equal(owner.savedPatch.targetBoneName, '');
        assert.equal(refreshed, 1);
        assert.equal(prevented && stopped, true);
        assert.equal(windowHandlers.has('pointerdown'), false);
    } finally {
        globalThis.document = previousDocument;
    }
});

test('each bone constraint exposes a direct enabled-state animation strip button', async () => {
    const { createLogicInspectorBindingController } = await loadEsmModuleFromRepo(
        'engine/editor/inspector/LogicInspectorBindingController.js'
    );
    const previousDocument = globalThis.document;
    const strips = [];
    const makeControl = (checked = false) => ({
        checked,
        handlers: new Map(),
        addEventListener(type, handler) { this.handlers.set(type, handler); }
    });
    const physicsInput = makeControl(false);
    const ikInput = makeControl(true);
    const childInput = makeControl(false);
    const physicsButton = makeControl();
    const ikButton = makeControl();
    const childButton = makeControl();
    const physicsPanel = {
        querySelector(selector) {
            return { '#bone-physics-enabled': physicsInput, '.bone-physics-enabled-strip': physicsButton }[selector] || null;
        },
        querySelectorAll() { return []; }
    };
    const ikPanel = {
        querySelector(selector) {
            return { '#bone-ik-enabled': ikInput, '.bone-ik-enabled-strip': ikButton }[selector] || null;
        },
        querySelectorAll() { return []; }
    };
    const childPanel = {
        dataset: { boneName: 'Hand', constraintId: 'hold-head' },
        querySelector(selector) {
            return {
                '.bone-child-of-enabled': childInput,
                '.bone-child-of-enabled-strip': childButton,
                '.bone-child-of-target': { value: 'Head' }
            }[selector] || null;
        }
    };
    globalThis.document = {
        getElementById(id) {
            return { 'bone-physics-panel': physicsPanel, 'bone-ik-panel': ikPanel }[id] || null;
        },
        querySelectorAll() { return [childPanel]; }
    };
    try {
        const controller = createLogicInspectorBindingController({
            windowRef: { uiActionEditorSetPropertyStrip(strip) { strips.push(strip); } }
        });
        const bone = { name: 'Hand', parent: { uuid: 'hero' } };
        controller.bindBonePhysicsControls(bone);
        controller.bindBoneIKControls(bone);
        controller.bindBoneChildOfControls(bone);
        [physicsButton, ikButton, childButton].forEach((button) => {
            button.handlers.get('click')({ preventDefault() {}, stopPropagation() {} });
        });
        assert.deepEqual(strips.map((strip) => strip.target.constraintType), [
            'bonePhysics', 'inverseKinematics', 'childOf'
        ]);
        assert.deepEqual(strips.map((strip) => strip.value), [false, true, false]);
        assert.deepEqual(strips.map((strip) => strip.defaultValue), [true, false, true]);
        assert.equal(strips[2].target.constraintId, 'hold-head');
        assert.ok(strips.every((strip) => strip.target.property === 'enabled'));
    } finally {
        globalThis.document = previousDocument;
    }
});

test('IK end-handle rest target comes from skeleton bind pose without changing the edited pose', async () => {
    const source = (await fs.readFile(
        path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js'),
        'utf8'
    )).replace(/^\uFEFF/, '').replace(/^import[\s\S]*?;\s*/gm, '');
    const { captureEditorIKRestTargetTransform } = await import(
        `data:text/javascript;charset=utf-8,${encodeURIComponent(source)}`
    );
    const root = new Bone('Root', 0, 0, 0);
    const hand = new Bone('Hand', 0, 4, 0);
    root.add(hand);
    [root, hand].forEach((bone) => {
        bone.rotation = new Vector3();
        bone.scale = new Vector3(1, 1, 1);
        bone.updateMatrixWorld = () => {};
    });
    root.worldToLocal = (position) => position.sub(root.getWorldPosition(new Vector3()));
    const skeleton = {
        bones: [root, hand],
        pose() {
            root.position.set(0, 0, 0);
            root.quaternion.set(0, 0, 0, 1);
            hand.position.set(0, 2, 0);
            hand.quaternion.set(0, 0, 0, 1);
        }
    };
    const owner = {
        mesh: {
            traverse(callback) { callback({ isSkinnedMesh: true, skeleton }); }
        }
    };

    const rest = captureEditorIKRestTargetTransform(
        { Vector3, Quaternion },
        owner,
        hand,
        root
    );
    assert.deepEqual(rest.position, { x: 0, y: 2, z: 0 });
    assert.deepEqual(rest.rotation, { x: 0, y: 0, z: 0, w: 1 });
    assert.deepEqual(hand.position, new Vector3(0, 4, 0));
    assert.equal(hand.quaternion.w, 1);
});

test('IK target visual correction aligns local Y with the visible child-bone direction', async () => {
    const source = (await fs.readFile(
        path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js'),
        'utf8'
    )).replace(/^\uFEFF/, '').replace(/^import[\s\S]*?;\s*/gm, '');
    const { resolveEditorIKTargetVisualCorrection } = await import(
        `data:text/javascript;charset=utf-8,${encodeURIComponent(source)}`
    );
    const effector = new Bone('Hand', 0, 0, 0);
    const child = new Bone('Finger', 1, 0, 0);
    effector.add(child);
    const correction = resolveEditorIKTargetVisualCorrection(
        { Vector3, Quaternion },
        effector
    );
    const aligned = new Vector3(0, 1, 0).applyQuaternion(correction);
    assert.ok(aligned.distanceToSquared(new Vector3(1, 0, 0)) < 1e-10);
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

test('root roll lock preserves twist and lets descendants keep the effector on target', async () => {
    const source = (await fs.readFile(
        path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js'),
        'utf8'
    )).replace(/^\uFEFF/, '').replace(/^import[\s\S]*?;\s*/gm, '');
    const module = await import(`data:text/javascript;charset=utf-8,${encodeURIComponent(source)}`);
    const THREE = {
        Vector3,
        Quaternion,
        MathUtils: { clamp: (value, min, max) => Math.min(max, Math.max(min, value)) }
    };
    const root = new Bone('UpperArm', 0, 0, 0);
    const middle = new Bone('Forearm', 0, 1, 0);
    const end = new Bone('Hand', 0, 1, 0);
    root.add(middle);
    middle.add(end);
    const chain = [root, middle, end];
    const rollAxis = new Vector3(0, 1, 0);
    const baseRootQuaternion = new Quaternion().setFromAxisAngle(rollAxis, 0.65);
    root.quaternion.copy(baseRootQuaternion);
    const target = new Vector3(1, 1, 0);
    const pole = new Vector3(0, 1, 1);

    module.solveEditorBoneIKChain(THREE, chain, target, pole, Math.PI / 3);
    assert.equal(module.applyEditorIKRootRollLock(THREE, chain, baseRootQuaternion, target), true);

    const twistOf = (quaternion) => {
        const projection = quaternion.dot(new Quaternion(rollAxis.x, rollAxis.y, rollAxis.z, 0));
        return new Quaternion(
            rollAxis.x * projection,
            rollAxis.y * projection,
            rollAxis.z * projection,
            quaternion.w
        ).normalize();
    };
    assert.ok(1 - Math.abs(twistOf(root.quaternion).dot(twistOf(baseRootQuaternion))) < 1e-7);
    assert.ok(end.getWorldPosition(new Vector3()).distanceToSquared(target) < 1e-6);
});

test('root roll isolation counter-rotates the first child so descendant world roll stays fixed', async () => {
    const source = (await fs.readFile(
        path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js'),
        'utf8'
    )).replace(/^\uFEFF/, '').replace(/^import[\s\S]*?;\s*/gm, '');
    const { compensateEditorIKRootRollInheritance } = await import(
        `data:text/javascript;charset=utf-8,${encodeURIComponent(source)}`
    );
    const THREE = { Vector3, Quaternion };
    const root = new Bone('Thigh', 0, 0, 0);
    const child = new Bone('Shin', 0, 1, 0);
    const foot = new Bone('Foot', 0, 1, 0);
    root.add(child);
    child.add(foot);
    child.quaternion.setFromAxisAngle(new Vector3(1, 0, 0), 0.25);
    const previousRootQuaternion = root.quaternion.clone();
    const childWorldBefore = child.getWorldQuaternion(new Quaternion());
    const footWorldBefore = foot.getWorldQuaternion(new Quaternion());

    root.quaternion.setFromAxisAngle(new Vector3(0, 1, 0), 0.8);
    assert.equal(
        compensateEditorIKRootRollInheritance(THREE, root, child, previousRootQuaternion),
        true
    );

    assert.ok(1 - Math.abs(child.getWorldQuaternion(new Quaternion()).dot(childWorldBefore)) < 1e-7);
    assert.ok(1 - Math.abs(foot.getWorldQuaternion(new Quaternion()).dot(footWorldBefore)) < 1e-7);
});

test('IK target rotation is copied to the effector in world space', async () => {
    const source = (await fs.readFile(
        path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js'),
        'utf8'
    )).replace(/^\uFEFF/, '').replace(/^import[\s\S]*?;\s*/gm, '');
    const { applyEditorIKEffectorRotation } = await import(
        `data:text/javascript;charset=utf-8,${encodeURIComponent(source)}`
    );
    const THREE = { Vector3, Quaternion };
    const parent = new Bone('Forearm', 0, 0, 0);
    const effector = new Bone('Hand', 0, 1, 0);
    parent.add(effector);
    parent.quaternion.setFromAxisAngle(new Vector3(0, 1, 0), 0.45);
    const targetWorldRotation = new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 0.8);

    assert.equal(
        applyEditorIKEffectorRotation(THREE, effector, targetWorldRotation),
        true
    );
    assert.ok(
        1 - Math.abs(effector.getWorldQuaternion(new Quaternion()).dot(targetWorldRotation)) < 1e-7
    );
});

test('IK is available in the bone constraint stack, serialized as editor data, and suspended during play', async () => {
    const [inspector, gameObject, controller, playController, viewport, selectionHelpers] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/inspector/LogicInspectorController.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/GameObject.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/constraints/EditorIKController.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/project/ProjectPlayController.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/gizmos/ViewportInteractionController.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/selection/SelectionHelpersController.js'), 'utf8')
    ]);
    assert.match(inspector, /id="bone-constraint-add-button"/);
    assert.match(inspector, /data-add-bone-constraint="\$\{escapeHtml\(definition\.type\)\}"/);
    assert.match(inspector, /getOrderedBoneConstraints\(owner, boneName\)/);
    assert.match(inspector, /buildBoneIKInspectorContent\(obj, orderIndex, ordered\.length\)/);
    assert.match(inspector, /buildBonePhysicsInspectorContent\(obj, orderIndex, ordered\.length\)/);
    assert.match(inspector, /data-constraint-instance-id=/);
    assert.match(inspector, /allowMultiple: false/);
    assert.match(inspector, /id="bone-ik-parent-depth"/);
    assert.match(inspector, /id="bone-ik-reference-bone"/);
    assert.match(inspector, /class="bone-ik-pole-offset ins-input"/);
    assert.match(inspector, /id="bone-ik-pole-angle"/);
    assert.match(inspector, /id="bone-ik-target-handle-size"/);
    assert.match(inspector, /id="bone-ik-preserve-root-roll"/);
    assert.match(inspector, /id="bone-ik-isolate-root-roll"/);
    assert.doesNotMatch(inspector, /The yellow billboard ring controls the effector/);
    assert.match(gameObject, /editorBoneIK:\s*normalizeEditorBoneIKSettingsList\(this\.editorBoneIK\)/);
    assert.match(gameObject, /this\.editorBoneIK\s*=\s*normalizeEditorBoneIKSettingsList\(data\.editorBoneIK\)/);
    assert.match(gameObject, /editorBoneChildOf:\s*normalizeEditorBoneChildOfSettingsList\(this\.editorBoneChildOf\)/);
    assert.match(gameObject, /this\.editorBoneChildOf\s*=\s*normalizeEditorBoneChildOfSettingsList\(data\.editorBoneChildOf\)/);
    assert.match(inspector, /type: 'childOf'/);
    assert.match(inspector, /allowMultiple: true/);
    // Child Of is solved in the controlled element's own space through the
    // shared Blender-compatible solver instead of mixing world and local matrices.
    assert.match(controller, /evaluateChildOfLocalMatrix\(THREE,/);
    assert.match(controller, /toSpaceLocalMatrix\(THREE,/);
    assert.match(controller, /toSpaceWorldMatrix\(THREE,/);
    assert.doesNotMatch(controller, /endpointLocalMatrix/);
    assert.doesNotMatch(controller, /localReferenceMatrix/);
    assert.doesNotMatch(controller, /localOffsetMatrix/);
    assert.match(controller, /setChildOfInverse/);
    assert.match(controller, /engine\.isPlaying === true/);
    assert.match(controller, /userData\.editorIKHandle = 'target'/);
    assert.match(controller, /userData\.editorIKHandle = 'pole'/);
    assert.match(controller, /helperEntries\.forEach/);
    assert.match(controller, /context\.state\.owner\?\.editorShowBones === true/);
    assert.match(controller, /helpersRoot\.visible = visibleContextCount > 0/);
    assert.doesNotMatch(controller, /if \(!selectedBone\?\.parent \|\| !selectedBone\?\.name\)/);
    assert.match(controller, /raycasterRef\.intersectObjects\(handles, false\)/);
    assert.match(controller, /isEditorIKHandle: true/);
    assert.match(controller, /syncEditorTransform\(\)/);
    assert.match(controller, /readEditorAnimationProperty\(property\)/);
    assert.match(controller, /writeEditorAnimationProperty\(property, values\)/);
    assert.match(controller, /referenceWorldMatrix/);
    assert.match(controller, /worldMatrixToStoredHandleTransform\(context/);
    assert.match(controller, /syncHelperEntry\(entry, type\)/);
    assert.match(controller, /getEditorIKSelectionObjectsForOwner/);
    assert.match(controller, /getEditorResetTransform/);
    assert.match(controller, /handleType === 'pole'[\s\S]*?defaultPolePosition[\s\S]*?: context\.state\.defaultTargetPosition/);
    assert.match(controller, /captureEditorPoseTransform/);
    assert.match(controller, /revealAllEditorIKHandles/);
    assert.match(controller, /targetRotation: authored\.rotation/);
    assert.match(controller, /applyEditorIKEffectorRotation/);
    assert.match(controller, /targetHandle\.quaternion\.copy\(context\.targetWorldRotation\)/);
    assert.match(controller, /new THREE\.RingGeometry\(0\.163, 0\.24, 64\)/);
    assert.match(controller, /opacity: 0\.55/);
    assert.match(controller, /side: THREE\.DoubleSide/);
    assert.match(controller, /targetHandle\.add\(targetVisual\)/);
    assert.match(controller, /updateTargetBillboard/);
    assert.match(controller, /camera\.getWorldQuaternion/);
    assert.match(controller, /handles\.push\(entry\.targetVisual\)/);
    assert.match(controller, /targetHandleSize/);
    assert.match(controller, /resolveEditorIKTargetVisualCorrection/);
    assert.doesNotMatch(controller, /addEventListener\('pointerdown', handlePointerDown/);
    assert.match(viewport, /return ikHandle \|\| bone \|\| null/);
    assert.match(selectionHelpers, /resolveEditorIKSelectionObject/);
    assert.match(controller, /reference\.localToWorld/);
    assert.match(controller, /reference\.worldToLocal/);
    assert.match(controller, /addScaledVector\(lateralDirection, offset\.x\)/);
    assert.match(controller, /addScaledVector\(bendDirection, offset\.z\)/);
    assert.doesNotMatch(controller, /chainLength \* offset\./);
    assert.match(controller, /setFromAxisAngle\(axis, poleAngleRadians\)/);
    assert.match(controller, /applyEditorIKRootRollLock/);
    assert.match(controller, /compensateEditorIKRootRollInheritance/);
    assert.match(playController, /editorIKController\?\.suspend\?\.\(\)/);
    assert.match(playController, /editorIKController\?\.resume\?\.\(\)/);
});
