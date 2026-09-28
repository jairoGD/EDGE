const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

async function loadTransformGizmoController() {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/editor/gizmos/TransformGizmoController.js'), 'utf8');
    const sourceWithoutImports = source.replace(/^import[\s\S]*?;\s*/gm, '');
    const stubs = `
class Vector3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
}
class Plane {}
class Object3D {
    constructor() {
        this.position = new Vector3();
        this.quaternion = { identity() {}, copy() {} };
        this.scale = { set() {}, setScalar() {} };
        this.matrixWorld = { clone() { return this; } };
        this.visible = true;
    }
    updateMatrixWorld() {}
}
class TransformControls {
    constructor(camera, domElement) {
        this.camera = camera;
        this.domElement = domElement;
        this.axis = null;
        this.enabled = true;
        this.listeners = {};
        this.helper = {
            visible: false,
            traverse(callback) { callback({ layers: { set() {} } }); }
        };
        this.raycaster = { layers: { set() {} } };
    }
    addEventListener(type, callback) { this.listeners[type] = callback; }
    getHelper() { return this.helper; }
    getRaycaster() { return this.raycaster; }
    attach(target) { this.object = target; this.helper.visible = true; }
    detach() { this.object = undefined; this.axis = null; this.helper.visible = false; }
    setMode(mode) { this.mode = mode; }
    setSpace(space) { this.space = space; }
    setTranslationSnap(value) { this.translationSnap = value; }
    setRotationSnap(value) { this.rotationSnap = value; }
    setScaleSnap(value) { this.scaleSnap = value; }
    setSize(value) { this.size = value; }
}
class CustomEvent { constructor(type, options = {}) { this.type = type; this.detail = options.detail; } }
function setEditorContextValue() {}
`;
    return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(`${stubs}\n${sourceWithoutImports}`)}`);
}

test('bone physics presets normalize settings and preserve per-bone entries', async () => {
    const mod = await loadEsmModuleFromRepo('engine/core/BonePhysicsRuntime.js');
    const owner = { bonePhysics: [] };

    const hair = mod.createBonePhysicsPresetSettings('hair', {
        boneName: 'Hair_01',
        enabled: true,
        childDepth: 3
    });
    assert.equal(hair.preset, 'hair');
    assert.equal(hair.enabled, true);
    assert.equal(hair.whileRunAnim, false);
    assert.equal(hair.childDepth, 3);

    mod.upsertBonePhysicsSettings(owner, 'Hair_01', hair);
    mod.upsertBonePhysicsSettings(owner, 'Hair_01', { intensity: 4, weight: -2, maxAngle: 400 });
    const saved = mod.findBonePhysicsSettings(owner, 'Hair_01');
    assert.equal(owner.bonePhysics.length, 1);
    assert.equal(saved.intensity, 1);
    assert.equal(saved.weight, 0);
    assert.equal(saved.maxAngle, 180);
    mod.upsertBonePhysicsSettings(owner, 'Hair_01', { whileRunAnim: true });
    assert.equal(mod.findBonePhysicsSettings(owner, 'Hair_01').whileRunAnim, true);
});

test('bone physics child depth includes only configured hierarchy levels', async () => {
    const mod = await loadEsmModuleFromRepo('engine/core/BonePhysicsRuntime.js');
    const makeBone = (name, children = []) => ({ name, isBone: true, children });
    const tip = makeBone('Tip');
    const second = makeBone('Second', [tip]);
    const first = makeBone('First', [second]);
    const branch = makeBone('Branch');
    const root = makeBone('Root', [first, branch]);

    assert.deepEqual(mod.collectBonePhysicsBones(root, 0).map((bone) => bone.name), ['Root']);
    assert.deepEqual(mod.collectBonePhysicsBones(root, 1).map((bone) => bone.name), ['Root', 'First', 'Branch']);
    assert.deepEqual(mod.collectBonePhysicsBones(root, 2).map((bone) => bone.name), ['Root', 'First', 'Branch', 'Second']);
});

test('baked Action metadata suppresses physics on recorded bones without changing other Actions', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const { BonePhysicsRuntime } = await loadEsmModuleFromRepo('engine/core/BonePhysicsRuntime.js');
    const {
        markBakedBonePhysicsBones, readBakedBonePhysicsBones
    } = await loadEsmModuleFromRepo(
        'engine/shared/BakedBonePhysics.js'
    );
    const clip = { name: 'Baked', duration: 1, tracks: [] };
    markBakedBonePhysicsBones(clip, ['Band'], 0.25, 0.75);
    assert.deepEqual([...readBakedBonePhysicsBones(clip)], ['Band']);
    assert.deepEqual([...readBakedBonePhysicsBones({ layers: [{ clip }] })], ['Band']);
    assert.deepEqual([...readBakedBonePhysicsBones(clip, 0.5)], ['Band']);
    assert.equal(readBakedBonePhysicsBones(clip, 0.1).size, 0);
    const shiftedSource = { layers: [{ clip, blocks: [{
        type: 'keyframes', enabled: true, start: 2, end: 3, sourceStart: 0, timeScale: 1
    }] }] };
    assert.deepEqual([...readBakedBonePhysicsBones(shiftedSource, 2.5)], ['Band']);
    assert.equal(readBakedBonePhysicsBones(shiftedSource, 0.5).size, 0);
    assert.equal(readBakedBonePhysicsBones({ layers: [
        { clip, solo: false }, { clip: { tracks: [] }, solo: true }
    ] }, 0.5).size, 0);
    assert.equal(THREE.AnimationClip.parse(clip).userData.bakedBonePhysicsRanges[0].boneName, 'Band');
    assert.equal(readBakedBonePhysicsBones({ name: 'Original', tracks: [] }).size, 0);
    const { ActionSourceModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const sourceModel = new ActionSourceModel({ name: 'Idle', fps: 60 });
    assert.equal(sourceModel.beginTransaction(), true);
    sourceModel.previewTransaction((layerClip) => {
        layerClip.tracks.push({ name: 'Band.quaternion', type: 'quaternion',
            times: [0], values: [0, 0, 0, 1] });
        markBakedBonePhysicsBones(layerClip, ['Band'], 0, 1);
    });
    assert.equal(sourceModel.commitTransaction(), true);
    assert.deepEqual([...readBakedBonePhysicsBones(sourceModel.sourceDocument)], ['Band']);
    assert.equal(sourceModel.undo(), true);
    assert.equal(readBakedBonePhysicsBones(sourceModel.sourceDocument).size, 0);

    const mesh = new THREE.Group();
    const bone = new THREE.Bone();
    bone.name = 'Band';
    const tip = new THREE.Bone();
    tip.position.x = 1;
    bone.add(tip);
    mesh.add(bone);
    const runtime = new BonePhysicsRuntime(THREE);
    const owner = { mesh, bonePhysics: [{ boneName: 'Band', enabled: true, whileRunAnim: true,
        intensity: 1, stiffness: 0, damping: 0, weight: 2, maxAngle: 90 }] };
    runtime.update(owner, 1 / 60, owner.bonePhysics, true);
    assert.equal(runtime.states.size, 1);
    const bakedPose = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.4);
    bone.quaternion.copy(bakedPose);
    const excluded = readBakedBonePhysicsBones(clip, 0.5);
    runtime.prepare(true, false, excluded);
    runtime.update(owner, 1 / 60, owner.bonePhysics, false, excluded);
    assert.equal(runtime.states.size, 0);
    assert.ok(bone.quaternion.angleTo(bakedPose) < 1e-6, 'baked key must remain visible while playback is paused');
});

test('bone selection keeps the transform gizmo attached across mode changes', async () => {
    const { createTransformGizmoController } = await loadTransformGizmoController();
    const bone = { isBone: true, updateMatrixWorld() {} };
    const selectedBone = { uuid: 'owner_node_Hair', isVirtual: true, type: 'Bone', mesh: bone };
    const engine = {
        gameObjects: [],
        camera: {},
        canvas: {},
        scene: { add() {} },
        gizmoScene: { add() {} },
        update() {},
        createGameObject() { return null; }
    };
    const windowRef = {
        engineRef: engine,
        dispatchEvent() {},
        lockedInspectorUUID: null
    };
    const documentRef = { getElementById() { return null; } };
    const THREE = {
        Vector3: class {
            constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
            set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
        },
        Plane: class {},
        Object3D: class {
            constructor() {
                this.position = { set() {}, copy() {}, distanceTo() { return 1; } };
                this.quaternion = { identity() {}, copy() {} };
                this.scale = { set() {}, setScalar() {} };
                this.matrixWorld = { clone() { return this; } };
                this.visible = true;
            }
            updateMatrixWorld() {}
        }
    };

    const controller = createTransformGizmoController({
        windowRef,
        documentRef,
        THREE,
        getEngine: () => engine,
        getSelectedUUIDs: () => [selectedBone.uuid],
        getSingleSelectedUUID: () => selectedBone.uuid,
        getSelectedObjects: () => [selectedBone]
    });
    controller.initGizmos();
    assert.equal(controller.state.positionGizmo.target, bone);

    controller.setMode('rotate');
    assert.equal(controller.state.rotationGizmo.target, bone);

    controller.setMode('scale');
    assert.equal(controller.state.scaleGizmo.target, bone);
});

test('bone physics is serialized and evaluated after animation', async () => {
    const [gameObjectSource, engineSource, inspectorSource] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/core/GameObject.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/inspector/LogicInspectorController.js'), 'utf8')
    ]);

    assert.match(gameObjectSource, /bonePhysics:\s*normalizeBonePhysicsSettingsList\(this\.bonePhysics\)/);
    assert.match(gameObjectSource, /this\.bonePhysics\s*=\s*normalizeBonePhysicsSettingsList\(data\.bonePhysics\)/);
    assert.ok(engineSource.indexOf('gameObject.prepareBonePhysicsFrame(') < engineSource.indexOf('go.mixer.update(deltaTime)'));
    assert.ok(engineSource.indexOf('go.mixer.update(deltaTime)') < engineSource.indexOf('go.updateBonePhysics('));
    assert.match(inspectorSource, />Hair</);
    assert.match(inspectorSource, />Cloth</);
    assert.match(inspectorSource, />Spring</);
    assert.match(inspectorSource, /numberField\('Child Levels', 'childDepth'/);
    assert.match(inspectorSource, /grid-template-columns:minmax\(110px, 42%\) minmax\(0, 1fr\)/);
    assert.match(inspectorSource, />Motion<\/div>/);
    assert.match(inspectorSource, /settings\.enabled \? `<label[\s\S]*?While run anim/);
});
