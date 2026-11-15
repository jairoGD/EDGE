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
    assert.equal(hair.active, true);
    assert.equal(hair.enabled, true);
    assert.equal(hair.whileRunAnim, false);
    assert.equal(hair.childDepth, 3);
    assert.equal(hair.simulationRate, 'default');
    assert.equal(hair.customSimulationFPS, 45);

    mod.upsertBonePhysicsSettings(owner, 'Hair_01', hair);
    mod.upsertBonePhysicsSettings(owner, 'Hair_01', { intensity: 4, weight: -2, maxAngle: 400 });
    const saved = mod.findBonePhysicsSettings(owner, 'Hair_01');
    assert.equal(owner.bonePhysics.length, 1);
    assert.equal(saved.intensity, 1);
    assert.equal(saved.weight, 0);
    assert.equal(saved.maxAngle, 180);
    mod.upsertBonePhysicsSettings(owner, 'Hair_01', { active: false });
    assert.equal(mod.findBonePhysicsSettings(owner, 'Hair_01').active, false);
    mod.upsertBonePhysicsSettings(owner, 'Hair_01', { whileRunAnim: true });
    assert.equal(mod.findBonePhysicsSettings(owner, 'Hair_01').whileRunAnim, true);
    mod.upsertBonePhysicsSettings(owner, 'Hair_01', { simulationRate: 'custom', customSimulationFPS: 42 });
    assert.equal(mod.findBonePhysicsSettings(owner, 'Hair_01').simulationRate, 'custom');
    assert.equal(mod.findBonePhysicsSettings(owner, 'Hair_01').customSimulationFPS, 42);
});

test('Bone Physics fixed rates reduce simulation steps while maintaining a rendered pose', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const { BonePhysicsRuntime } = await loadEsmModuleFromRepo('engine/core/BonePhysicsRuntime.js');
    const root = new THREE.Group();
    const bone = new THREE.Bone();
    bone.name = 'Hair';
    const tip = new THREE.Bone();
    tip.position.x = 1;
    bone.add(tip);
    root.add(bone);
    const owner = { mesh: root, bonePhysics: [{ boneName: 'Hair', enabled: true,
        simulationRate: '30', intensity: 1, stiffness: 0, damping: 0, weight: 2 }] };
    const runtime = new BonePhysicsRuntime(THREE);
    let steps = 0;
    const integrate = runtime._integrateStep.bind(runtime);
    runtime._integrateStep = (...args) => { steps++; return integrate(...args); };
    for (let frame = 0; frame < 6; frame++) {
        runtime.prepare(false, true);
        runtime.update(owner, 1 / 60, owner.bonePhysics, true);
    }
    assert.equal(steps, 3);
    assert.ok(bone.quaternion.angleTo(new THREE.Quaternion()) > 0);

    owner.bonePhysics[0].simulationRate = '120';
    steps = 0;
    runtime.prepare(false, true);
    runtime.update(owner, 1 / 60, owner.bonePhysics, true);
    assert.equal(steps, 2);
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

test('disabled Bone Physics runs only while animation is playing', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const { BonePhysicsRuntime } = await loadEsmModuleFromRepo('engine/core/BonePhysicsRuntime.js');
    const root = new THREE.Group();
    const bone = new THREE.Bone();
    bone.name = 'Hair';
    const tip = new THREE.Bone();
    tip.position.x = 1;
    bone.add(tip);
    root.add(bone);
    const owner = { mesh: root, bonePhysics: [{ boneName: 'Hair', enabled: false,
        intensity: 1, stiffness: 0, damping: 0, weight: 2 }] };
    const runtime = new BonePhysicsRuntime(THREE);
    assert.equal(runtime.update(owner, 1 / 60, owner.bonePhysics, false), false);
    assert.equal(runtime.states.size, 0);
    assert.equal(runtime.update(owner, 1 / 60, owner.bonePhysics, true), true);
    assert.equal(runtime.states.size, 1);
    owner.bonePhysics[0].active = false;
    assert.equal(runtime.update(owner, 1 / 60, owner.bonePhysics, true), false);
    assert.equal(runtime.states.size, 0);
    owner.bonePhysics[0].active = true;
    assert.equal(runtime.update(owner, 1 / 60, owner.bonePhysics, true), true);
    assert.equal(runtime.states.size, 1);
    const frozenPose = bone.quaternion.clone();
    const state = [...runtime.states.values()][0];
    const frozenTip = state.tipPosition.clone();
    const frozenVelocity = state.velocity.clone();
    runtime.prepare(false, false);
    bone.quaternion.identity(); // A paused animation may still write its keyed pose.
    assert.equal(runtime.update(owner, 1 / 60, owner.bonePhysics, false), true);
    assert.ok(bone.quaternion.angleTo(frozenPose) < 1e-8);
    assert.ok(state.tipPosition.distanceTo(frozenTip) < 1e-8);
    assert.ok(state.velocity.distanceTo(frozenVelocity) < 1e-8);
    assert.equal(runtime.states.size, 1);
    runtime.prepare(false, true);
    assert.equal(runtime.update(owner, 1 / 60, owner.bonePhysics, true), true);
    assert.equal([...runtime.states.values()][0], state);
    assert.ok(state.tipPosition.distanceTo(frozenTip) > 1e-8);
    owner.bonePhysics[0].enabled = true;
    runtime.reset(true);
    assert.equal(runtime.update(owner, 1 / 60, owner.bonePhysics, false), true);
    assert.equal(runtime.states.size, 1);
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
    assert.ok(engineSource.indexOf('gameObject.prepareBonePhysicsFrame(false, gameObject.isAnimationRunning?.() === true)') < engineSource.indexOf('updateActionMixerWithAdditiveMotion(go, deltaTime)'));
    assert.ok(engineSource.indexOf('updateActionMixerWithAdditiveMotion(go, deltaTime)') < engineSource.indexOf('go.updateBonePhysics(deltaTime, go.isAnimationRunning?.() === true)'));
    assert.match(inspectorSource, />Hair</);
    assert.match(inspectorSource, />Cloth</);
    assert.match(inspectorSource, />Spring</);
    assert.match(inspectorSource, /numberField\('Child Levels', 'childDepth'/);
    assert.match(inspectorSource, /grid-template-columns:minmax\(110px, 42%\) minmax\(0, 1fr\)/);
    assert.match(inspectorSource, />Motion<\/div>/);
    assert.match(inspectorSource, /settings\.enabled \? `<label[\s\S]*?While run anim/);
});
