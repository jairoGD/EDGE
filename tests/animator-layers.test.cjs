const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');
const three = () => import(pathToFileURL(path.resolve(__dirname, '../engine/Runtime.js')).href);
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-5, `${actual} != ${expected}`);

async function rigFixture() {
    const THREE = await three();
    const root = new THREE.Group();
    const hips = new THREE.Bone(); hips.name = 'Hips';
    const spine = new THREE.Bone(); spine.name = 'Spine';
    const arm = new THREE.Bone(); arm.name = 'Arm';
    const leg = new THREE.Bone(); leg.name = 'Leg';
    root.add(hips); hips.add(spine, leg); spine.add(arm);
    const { AnimatorLayerPose } = await loadEsmModuleFromRepo('engine/core/animation/AnimatorLayerPose.js');
    const clips = new Map();
    const pose = new AnimatorLayerPose(THREE, root, (key) => clips.get(key));
    const track = (name, from, to = from) => new THREE.VectorKeyframeTrack(`${name}.position`, [0, 1], [...from, ...to]);
    const runtime = (key, overrides = {}) => ({ weight: 1,
        layer: { mode: 'override', maskId: '', referenceTime: 0, ...overrides },
        requests: [{ state: { _runtimeActionPath: key, loop: false }, time: 0.5, weight: 1 }] });
    return { THREE, root, hips, spine, arm, leg, clips, pose, track, runtime };
}

test('Animator masks replace upper-body bones at full weight while the real Three mixer keeps running legs', async () => {
    const f = await rigFixture();
    const base = new f.THREE.AnimationMixer(f.root);
    base.clipAction(new f.THREE.AnimationClip('run', 1, [f.track('Spine', [2, 0, 0]), f.track('Leg', [0, 0, 0], [0, 8, 0])])).play();
    f.clips.set('sheath', new f.THREE.AnimationClip('sheath', 1, [f.track('Spine', [10, 0, 0]), f.track('Leg', [99, 99, 99])]));
    const masks = [{ id: 'upper', bones: ['Hips/Spine', 'Hips/Spine/Arm'] }];
    const layer = f.runtime('sheath', { maskId: 'upper' });
    for (let frame = 1; frame <= 5; frame++) {
        f.pose.restore(); base.update(0.1); f.pose.apply([layer], masks);
        near(f.spine.position.x, 10); near(f.leg.position.y, frame * 0.8);
    }
    f.pose.restore(); base.update(0); layer.weight = 0.25; f.pose.apply([layer], masks);
    near(f.spine.position.x, 4); // lower 2 + (10 - 2) * .25
    f.pose.restore(); layer.weight = 0; f.pose.apply([layer], masks); near(f.spine.position.x, 2);
});

test('Animator applies layers in order and additive poses do not accumulate across frames', async () => {
    const f = await rigFixture();
    f.spine.position.x = 2;
    f.clips.set('upper', new f.THREE.AnimationClip('upper', 1, [f.track('Spine', [10, 0, 0])]));
    f.clips.set('recoil', new f.THREE.AnimationClip('recoil', 1, [f.track('Spine', [3, 0, 0], [7, 0, 0])]));
    const override = f.runtime('upper');
    const additive = f.runtime('recoil', { mode: 'additive' }); additive.weight = 0.5;
    for (let frame = 0; frame < 8; frame++) {
        f.pose.restore(); f.pose.apply([override, additive], []); near(f.spine.position.x, 11);
    }
    f.pose.restore(); f.pose.apply([additive, override], []); near(f.spine.position.x, 10);
    f.pose.restore(); f.pose.apply([], []); near(f.spine.position.x, 2);
});

test('Animator crossfades missing channels against the lower pose, including Empty states', async () => {
    const f = await rigFixture();
    f.spine.position.x = 2;
    f.clips.set('a', new f.THREE.AnimationClip('a', 1, [f.track('Spine', [10, 0, 0])]));
    f.clips.set('b', new f.THREE.AnimationClip('b', 1, [f.track('Arm', [0, 20, 0])]));
    const layer = f.runtime('a'); layer.requests[0].weight = 0.5;
    layer.requests.push({ state: { _runtimeActionPath: 'b', loop: false }, time: 0.5, weight: 0.5 });
    f.pose.apply([layer], []); near(f.spine.position.x, 6); near(f.arm.position.y, 10);
    f.pose.restore(); layer.requests.pop(); f.pose.apply([layer], []); near(f.spine.position.x, 6); near(f.arm.position.y, 0);
    f.pose.restore(); layer.requests = []; f.pose.apply([layer], []); near(f.spine.position.x, 2);
});

test('Animator blends quaternion rotations and samples the same Action independently per layer', async () => {
    const f = await rigFixture();
    const end = new f.THREE.Quaternion().setFromAxisAngle(new f.THREE.Vector3(0, 1, 0), Math.PI / 2);
    const rotation = new f.THREE.QuaternionKeyframeTrack('Spine.quaternion', [0, 1], [0, 0, 0, 1, ...end.toArray()]);
    f.clips.set('turn', new f.THREE.AnimationClip('turn', 1, [rotation]));
    const first = f.runtime('turn'); first.requests[0].time = 0.2;
    const second = f.runtime('turn'); second.requests[0].time = 0.8; second.weight = 0.5;
    f.pose.apply([first, second], []);
    near(new f.THREE.Euler().setFromQuaternion(f.spine.quaternion).y, Math.PI / 4);
    f.pose.restore();
    second.layer.mode = 'additive'; second.layer.referenceTime = 0.2;
    f.pose.apply([first, second], []);
    near(new f.THREE.Euler().setFromQuaternion(f.spine.quaternion).y, Math.PI / 4);
});

test('Animator upgrades the existing graph into Base and persists independent graphs, masks and weight bindings', async () => {
    const model = await loadEsmModuleFromRepo('engine/shared/AnimatorModel.js');
    const original = { assetType: 'edge-animator', version: 1, name: 'Player', parameters: [],
        states: [{ id: 'run', name: 'Run', actionPath: 'actions/run.action' }], defaultStateId: 'run', transitions: [] };
    const doc = model.normalizeAnimatorDocument(original);
    assert.equal(doc.layers[0].states[0].id, 'run'); assert.equal(doc.layers[0].name, 'Base');
    const layer = model.createAnimatorLayer('Upper Body'); doc.layers.push(layer);
    const variable = model.createAnimatorParameter('UpperWeight', 'float'); doc.parameters.push(variable);
    const mask = model.createAnimatorMask('Upper'); mask.bones = ['Hips/Spine']; doc.masks.push(mask);
    layer.maskId = mask.id; layer.weightParameterId = variable.id; layer.smoothTime = 0.2;
    layer.states.push(model.createAnimatorState('Empty')); layer.defaultStateId = layer.states[0].id;
    const saved = model.normalizeAnimatorDocument(JSON.parse(JSON.stringify(doc)));
    assert.deepEqual(saved, doc); assert.equal(model.validateAnimatorDocument(saved), '');
    saved.parameters[0].type = 'bool'; assert.match(model.validateAnimatorDocument(saved), /Float weight variable/);
    assert.equal(original.version, 1); // normalization does not mutate cached assets
});

test('Animator layers transition independently, fade to Empty, smooth variable weights and isolate root motion', async () => {
    const model = await loadEsmModuleFromRepo('engine/shared/AnimatorModel.js');
    const { AnimatorRuntime } = await loadEsmModuleFromRepo('engine/core/animation/AnimatorRuntime.js');
    const doc = model.createAnimatorDocument('Player');
    const base = doc.layers[0];
    const run = model.createAnimatorState('Run'); run.actionPath = 'actions/run.action';
    base.states.push(run); base.defaultStateId = run.id;
    const upper = model.createAnimatorLayer('Upper Body'); doc.layers.push(upper);
    const sheath = model.createAnimatorState('Sheath'); sheath.actionPath = 'actions/sheath.action'; sheath.loop = false;
    const empty = model.createAnimatorState('Empty');
    upper.states.push(sheath, empty); upper.defaultStateId = sheath.id;
    const active = model.createAnimatorParameter('Active', 'bool');
    const weight = model.createAnimatorParameter('UpperWeight', 'float'); weight.scope = 'global';
    doc.parameters.push(active, weight); upper.weightParameterId = weight.id; upper.smoothTime = 0.1;
    const leave = model.createAnimatorTransition(sheath.id, empty.id); leave.hasExitTime = false; leave.duration = 0.2; leave.blendCurve = 'linear';
    leave.conditions.push({ ...model.createAnimatorCondition(active), operator: 'false' }); upper.transitions.push(leave);
    const cache = new Map([['C:/project/actions/player.anmtr', doc], ['C:/project/actions/run.action', { duration: 1 }], ['C:/project/actions/sheath.action', { duration: 1 }]]);
    const globals = [{ name: 'UpperWeight', value: 0 }];
    const engine = { gameObjects: [], projectRoot: 'C:/project', absolutizePath: (value) => `C:/project/${value}`,
        _getCurrentGlobalLogicVariables: () => globals, preloader: { getAsset: (key) => cache.get(key), loadAsset: async (_url, key) => cache.get(key) } };
    const stopped = [];
    const object = { animatorPath: 'actions/player.anmtr', vars: [{ name: 'Active', value: true }], actions: {},
        playAction() {}, stopAction: (name) => stopped.push(name) }; engine.gameObjects.push(object);
    const runtime = new AnimatorRuntime(engine, {}); await runtime.prepare(object);
    runtime.update(object, 0.1);
    const controller = runtime.controller(object);
    assert.equal(controller.state, 'Run'); assert.equal(controller.getLayerState('Upper Body').state, 'Sheath');
    assert.equal(controller.getLayerState('Upper Body').weight, 0);
    globals[0].value = 1; runtime.update(object, 0.1);
    near(controller.getLayerState('Upper Body').weight, 1 - Math.exp(-1));
    object.vars[0].value = false; runtime.update(object, 0);
    assert.equal(controller.getLayerState('Upper Body').state, 'Empty');
    runtime.update(object, 0.1);
    assert.equal(runtime.layer(object, 'Upper Body').requests[0].weight, 0.5);
    assert.deepEqual([...object._animatorRootMotionWeights.keys()], ['C:/project/actions/run.action']);
    runtime.update(object, 0.1);
    assert.equal(controller.justFinishedBlend('Upper Body'), true);
    assert.deepEqual(runtime.layer(object, 'Upper Body').requests, []);
    runtime.reset(); assert.deepEqual(stopped, ['C:/project/actions/run.action']);
});

test('Base transitions sharing an Action keep full weight and Empty states emit no clip loop events', async () => {
    const { createAnimatorLayerState, updateAnimatorLayer } = await loadEsmModuleFromRepo('engine/core/animation/AnimatorLayerState.js');
    const layer = { weight: 1, smoothTime: 0, states: [
        { id: 'a', name: 'A', _runtimeActionPath: 'run', speed: 1, loop: true },
        { id: 'b', name: 'B', _runtimeActionPath: 'run', speed: 1, loop: true },
        { id: 'empty', name: 'Empty', _runtimeActionPath: '', speed: 1, loop: true }
    ], defaultStateId: 'a', transitions: [
        { from: 'a', to: 'b', hasExitTime: false, conditions: [], duration: 0.4, offset: 0.2 }
    ] };
    const base = createAnimatorLayerState(layer, 0);
    updateAnimatorLayer(base, [], [], [], 0.1, () => ({ duration: 1 }));
    assert.equal(base.currentStateId, 'b'); assert.equal(base.blend, null);
    assert.equal(base.requests.length, 1); assert.equal(base.requests[0].weight, 1);
    base.currentStateId = 'empty'; base.elapsed = 0.5;
    updateAnimatorLayer(base, [], [], [], 1, () => ({ duration: 1 }));
    assert.equal(base.events.looped, undefined); assert.deepEqual(base.requests, []);
});
