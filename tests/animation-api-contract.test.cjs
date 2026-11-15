const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

async function loadGameObjectForAnimationTest() {
    const [source, argumentSource] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/core/GameObject.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/ActionPlaybackArguments.js'), 'utf8')
    ]);
    const withoutImports = source.replace(/import\s+[\s\S]*?\s+from\s+['"][^'"]+['"]\s*;?/g, '');
    const argumentHelpers = argumentSource.replace(/export\s+/g, '');
    const stubs = `
let animationClipSerial = 0;
const THREE = {
    LoopOnce: 'once',
    LoopRepeat: 'repeat',
    NormalAnimationBlendMode: 0,
    AdditiveAnimationBlendMode: 1,
    MathUtils: {
        clamp: (value, min, max) => Math.max(min, Math.min(max, value)),
        generateUUID: () => 'runtime-clip-' + (++animationClipSerial)
    },
    AnimationClip: class AnimationClip {
        constructor(name, duration, tracks, blendMode) {
            this.uuid = THREE.MathUtils.generateUUID();
            this.name = name;
            this.duration = duration;
            this.tracks = tracks;
            this.blendMode = blendMode;
            this.userData = {};
        }
    }
};
class SceneObject {}
class BonePhysicsRuntime {}
const findBonePhysicsSettings = () => null;
const normalizeBonePhysicsSettingsList = () => [];
const removeBonePhysicsSettings = () => false;
const upsertBonePhysicsSettings = () => null;
const applyActionCurveHandlesToClip = (_three, clip) => clip;
const updateActionMixerWithAdditiveMotion = (object, deltaTime) => object.mixer.update(deltaTime);
const saveAdditiveObjectMotionBase = () => {};
const getAdditiveObjectMotionOffset = () => null;
const syncAdditiveObjectMotionCollider = () => false;
`;
    return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(`${stubs}\n${argumentHelpers}\n${withoutImports}`)}`);
}

test('runtime action clips do not share mixer identity when source UUIDs collide', async () => {
    const { GameObject } = await loadGameObjectForAnimationTest();
    const object = Object.create(GameObject.prototype);
    const tracks = [{ name: 'Bone.position' }];
    const sourceClip = {
        uuid: 'duplicated-import-uuid',
        name: 'idle-copy',
        duration: 1.5,
        tracks,
        blendMode: 0,
        userData: { imported: true }
    };

    const idleClip = object._createRuntimeActionClip(sourceClip, 'character_idle0');
    const restClip = object._createRuntimeActionClip(sourceClip, 'character_idle4');

    assert.notEqual(idleClip.uuid, restClip.uuid);
    assert.equal(idleClip.name, 'character_idle0');
    assert.equal(restClip.name, 'character_idle4');
    assert.equal(idleClip.tracks, tracks);
    assert.equal(restClip.tracks, tracks);
    assert.deepEqual(restClip.userData, { imported: true });
});

function makeAction(label, events) {
    let running = label === 'old';
    let weight = running ? 1 : 0;
    return {
        enabled: running,
        weight,
        _weightInterpolant: null,
        blendMode: 0,
        isRunning: () => running,
        getEffectiveWeight: () => weight,
        setEffectiveWeight(value) {
            weight = value;
            this.weight = value;
            events.push(`${label}:weight:${value}`);
            return this;
        },
        setLoop() { return this; },
        setEffectiveTimeScale() { return this; },
        reset() {
            events.push(`${label}:reset`);
            return this;
        },
        play() {
            running = true;
            this.enabled = true;
            events.push(`${label}:play`);
            return this;
        },
        stopFading() {
            events.push(`${label}:stopFading`);
            return this;
        },
        fadeIn(duration) {
            events.push(`${label}:fadeIn:${duration}`);
            return this;
        },
        stop() {
            running = false;
            this.enabled = false;
            weight = 0;
            this.weight = 0;
            events.push(`${label}:stop`);
            return this;
        }
    };
}

test('playAction exposes interrupt mode as its fourth argument', async () => {
    const [gameObjectSource, guiManagerSource, guiApiSource, actionNodeSource, logicRunnerSource, javascriptStub, pythonStub] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/core/GameObject.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/GUIManager.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/api/GuiAPI.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/services/ActionNodeExecutionService.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/LogicRunner.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8')
    ]);

    assert.match(gameObjectSource, /async playAction\(name, speed = 1\.0, loop = true, interruptMode = 'Smooth', blendIn = 0\.2/);
    assert.match(guiManagerSource, /widgetRef\.playAction = \(\.\.\.args\) => this\.playWidgetAction\(widgetRef, \.\.\.args\)/);
    assert.match(guiManagerSource, /playWidgetAction\(ref, actionName = '', speed = 1, loop = true, interruptMode = 'Smooth', blendIn = 0\.2, blendOut = 0\.2, influence = 1, playbackMode = 'Replace'\)/);
    assert.doesNotMatch(guiApiSource, /'isWidgetType', 'playAction'/);
    assert.match(actionNodeSource, /target\.playAction\(actionName, speed, loopEnabled, finalInterruptMode, blendIn, blendOut, influence, finalMode\)/);
    assert.match(logicRunnerSource, /target\.playAction\(playActionName,[\s\S]*?__playActionLoop_\$\{nid\}, resolvedInterruptMode, parseFloat/);

    assert.match(javascriptStub, /type EdgeActionInterruptMode = 'Smooth' \| 'Responsive' \| 'Instant';/);
    assert.match(javascriptStub, /playAction\(actionName: string, speed\?: number, loop\?: boolean, interruptMode\?: EdgeActionInterruptMode/);
    const guiTypeBlock = javascriptStub.match(/type GuiAPI = Pick<LogicAPIInternal,[\s\S]*?^>;?/m)?.[0] || '';
    assert.doesNotMatch(guiTypeBlock, /'playAction'/);
    assert.match(pythonStub, /EdgeActionInterruptMode = Literal\["Smooth", "Responsive", "Instant"\]/);
    assert.match(pythonStub, /def playAction\(self, actionName: str, speed: float = \.\.\., loop: bool = \.\.\., interruptMode: EdgeActionInterruptMode/);
    assert.doesNotMatch(pythonStub.match(/class GuiAPI\(Protocol\):[\s\S]*?\n\nlogic:/)?.[0] || '', /def playAction\(self, ref:/);
});

test('Instant replace cuts the previous action and samples the new pose immediately', async () => {
    const { GameObject } = await loadGameObjectForAnimationTest();
    const events = [];
    const oldAction = makeAction('old', events);
    const newAction = makeAction('new', events);
    const object = Object.create(GameObject.prototype);
    object.actions = { old: oldAction, next: newAction };
    object._actionRuntime = new Map([
        ['old', {
            lastRequestedFrame: 0,
            exiting: false,
            blendOut: 0.2,
            blendIn: 0.2,
            influence: 1,
            mode: 'replace',
            interruptMode: 'smooth',
            requestOrder: 0,
            holdLastFrame: false
        }]
    ]);
    object._actionRequestFrameSerial = 1;
    object._actionRequestCount = 1;
    object._heldAnimationPose = null;
    object._heldAnimationPoseActionName = '';
    object.mixer = {
        update(delta) {
            events.push(`mixer:update:${delta}`);
        }
    };

    object._applyActionIntent('next', 'repeat', 1, 0.5, 0.5, 1, 'replace', 'instant', 0, 1);

    assert.ok(events.indexOf('old:stop') < events.indexOf('new:play'));
    assert.ok(events.indexOf('new:play') < events.indexOf('mixer:update:0'));
    assert.equal(events.some((event) => event.startsWith('new:fadeIn:')), false);
    assert.equal(oldAction.isRunning(), false);
    assert.equal(newAction.isRunning(), true);
    assert.equal(newAction.getEffectiveWeight(), 1);
    assert.equal(object._actionRuntime.get('next').blendIn, 0);
});

test('Animator speed zero pauses and resumes an action without restarting its clip', async () => {
    const { GameObject } = await loadGameObjectForAnimationTest();
    const events = [];
    const action = makeAction('run', events);
    action.enabled = true;
    action.timeScale = 0;
    action.paused = false;
    action.isRunning = () => action.timeScale !== 0;
    action.isScheduled = () => true;
    action.setEffectiveTimeScale = (speed) => { action.timeScale = speed; return action; };
    const object = Object.create(GameObject.prototype);
    object.actions = { run: action };
    object._actionRuntime = new Map();
    object._actionRequestFrameSerial = 1;
    object._actionRequestCount = 0;
    object._heldAnimationPose = null;
    object._heldAnimationPoseActionName = '';
    object._applyActionIntent('run', 'repeat', 0, 0, 0, 1, 'replace', 'smooth', 0, 1);
    object._applyActionIntent('run', 'repeat', 1, 0, 0, 1, 'replace', 'smooth', 0, 1);
    assert.equal(events.includes('run:reset'), false);
    assert.equal(action.timeScale, 1);
});

test('a clamped one-shot stays on its last frame while Animator awaits its exit condition', async () => {
    const { GameObject } = await loadGameObjectForAnimationTest();
    const events = [];
    const action = makeAction('roll', events);
    action.enabled = true;
    action.paused = true;
    action.timeScale = 0;
    action.loop = 'once';
    action.clampWhenFinished = true;
    action.isScheduled = () => true;
    action.isRunning = () => false;
    const object = Object.create(GameObject.prototype);
    object.actions = { roll: action };
    object._actionRuntime = new Map();
    object._actionRequestFrameSerial = 1;
    object._actionRequestCount = 0;
    object._heldAnimationPose = null;
    object._heldAnimationPoseActionName = '';
    object._applyActionIntent('roll', 'once', 1, 0, 0, 1, 'replace', 'smooth', 0, 1);
    assert.equal(events.includes('roll:reset'), false);
    assert.equal(action.paused, true);
});

test('Animator prepares clip bindings without starting playback', async () => {
    const { GameObject } = await loadGameObjectForAnimationTest();
    const object = Object.create(GameObject.prototype);
    const calls = [];
    object.mesh = {};
    object.actions = {};
    object._actionRuntime = new Map();
    object._ensureMixerEventHooks = () => {};
    object.mixer = {
        clipAction(clip) {
            calls.push(clip.name);
            return { getMixer: () => object.mixer, stop: () => calls.push('stop') };
        }
    };
    const clip = { name: 'roll', duration: 0.6, tracks: [], blendMode: 0 };
    assert.equal(object.primeAnimatorAction('roll.action', clip), true);
    assert.equal(object.primeAnimatorAction('roll.action', clip), true);
    assert.deepEqual(calls, ['roll.action']);
    assert.equal(object.actions['roll.action']._edgeSourceClip, clip);
});

test('Python keyword arguments reach the native playAction parameters', async () => {
    const { GameObject } = await loadGameObjectForAnimationTest();
    const events = [];
    const oldAction = makeAction('old', events);
    const newAction = makeAction('new', events);
    const object = Object.create(GameObject.prototype);
    object.actions = { old: oldAction, next: newAction };
    object._loadingActions = new Set();
    object._actionRuntime = new Map([
        ['old', {
            lastRequestedFrame: 0,
            exiting: false,
            blendOut: 0.2,
            blendIn: 0.2,
            influence: 1,
            mode: 'replace',
            interruptMode: 'smooth',
            requestOrder: 0,
            holdLastFrame: false
        }]
    ]);
    object._actionRequestFrameSerial = 1;
    object._actionRequestCount = 1;
    object._heldAnimationPose = null;
    object._heldAnimationPoseActionName = '';
    object._ensureMixerEventHooks = () => {};
    object.mixer = {
        update(delta) {
            events.push(`mixer:update:${delta}`);
        }
    };

    await object.playAction('next', {
        __kwargtrans__: null,
        interruptMode: 'Instant',
        blendIn: 0,
        blendOut: 0,
        mode: 'Replace'
    });

    assert.equal(oldAction.isRunning(), false);
    assert.equal(newAction.isRunning(), true);
    assert.equal(object._actionRuntime.get('next').interruptMode, 'instant');
    assert.equal(object._actionRuntime.get('next').blendIn, 0);
    assert.equal(events.some((event) => event.startsWith('new:fadeIn:')), false);
});
