const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('Animator graph feedback reports the active state and eased transition blend', async () => {
    const { AnimatorRuntime } = await loadEsmModuleFromRepo('engine/core/animation/AnimatorRuntime.js');
    const runtime = new AnimatorRuntime({ gameObjects: [] }, {});
    const object = {};
    runtime.instances.set(object, {
        ready: true, path: 'C:/project/actions/move.anmtr', layers: [{
            layer: { id: 'base' }, currentStateId: 'run',
            blend: { fromState: { id: 'idle' }, transitionId: 'idle-run', elapsed: 0.5, duration: 2, curve: 'smooth' }
        }]
    });
    assert.deepEqual(runtime.getGraphState(object, 'base'), {
        path: 'C:/project/actions/move.anmtr', layerId: 'base', stateId: 'run', fromStateId: 'idle',
        transitionId: 'idle-run', blend: 0.15625
    });
    assert.equal(runtime.getGraphState(object, 'missing'), null);
});

test('Animator transitions read local variables from the assigned object and globals separately', async () => {
    const { chooseAnimatorTransition } = await loadEsmModuleFromRepo('engine/core/animation/AnimatorConditions.js');
    const document = {
        parameters: [
            { id: 'moving', name: 'Moving', type: 'bool', scope: 'local' },
            { id: 'speed', name: 'Speed', type: 'float', scope: 'global' }
        ],
        transitions: [{
            id: 'run', from: 'idle', to: 'run', hasExitTime: false,
            conditions: [
                { parameterId: 'moving', operator: 'true' },
                { parameterId: 'speed', operator: 'greater', value: 0.5 }
            ]
        }]
    };
    const local = [{ name: 'Moving', value: true }, { name: 'Speed', value: 0 }];
    const global = [{ name: 'Moving', value: false }, { name: 'Speed', value: 0.75 }];
    assert.equal(chooseAnimatorTransition(document, 'idle', 0, local, global)?.id, 'run');
    assert.equal(chooseAnimatorTransition(document, 'idle', 0, [], global), null);
    assert.equal(chooseAnimatorTransition(document, 'idle', 0, local, []), null);
});

test('Animator string conditions compare local and global text exactly', async () => {
    const { animatorConditionMatches } = await loadEsmModuleFromRepo('engine/core/animation/AnimatorConditions.js');
    const local = { name: 'State', type: 'string', scope: 'local' };
    const global = { name: 'Mode', type: 'string', scope: 'global' };
    const objectVariables = [{ name: 'State', value: 'Attack 3' }];
    const globalVariables = [{ name: 'Mode', value: 'Combat' }];
    assert.equal(animatorConditionMatches({ operator: 'equal', value: 'Attack 3' }, local, objectVariables, globalVariables), true);
    assert.equal(animatorConditionMatches({ operator: 'equal', value: 'attack 3' }, local, objectVariables, globalVariables), false);
    assert.equal(animatorConditionMatches({ operator: 'notEqual', value: 'Idle' }, local, objectVariables, globalVariables), true);
    assert.equal(animatorConditionMatches({ operator: 'equal', value: 'Combat' }, global, objectVariables, globalVariables), true);
    assert.equal(animatorConditionMatches({ operator: 'equal', value: '3' }, local, [{ name: 'State', value: 3 }], globalVariables), false);
});

test('Animator transition operators and Exit Time choose the first eligible connection', async () => {
    const { chooseAnimatorTransition } = await loadEsmModuleFromRepo('engine/core/animation/AnimatorConditions.js');
    const document = {
        parameters: [{ id: 'speed', name: 'Speed', type: 'int', scope: 'local' }],
        transitions: [
            { id: 'equal', from: 'idle', to: 'walk', hasExitTime: true, exitTime: 0.75,
                conditions: [{ parameterId: 'speed', operator: 'equal', value: 2 }] },
            { id: 'greater', from: 'idle', to: 'run', hasExitTime: false,
                conditions: [{ parameterId: 'speed', operator: 'greater', value: 2 }] }
        ]
    };
    assert.equal(chooseAnimatorTransition(document, 'idle', 0.5, [{ name: 'Speed', value: 2 }], []) , null);
    assert.equal(chooseAnimatorTransition(document, 'idle', 0.8, [{ name: 'Speed', value: 2 }], [])?.id, 'equal');
    assert.equal(chooseAnimatorTransition(document, 'idle', 0.1, [{ name: 'Speed', value: 3 }], [])?.id, 'greater');
});

test('Animator reloads a changed Exit Time setting before the next gameplay run', async () => {
    const { AnimatorRuntime } = await loadEsmModuleFromRepo('engine/core/animation/AnimatorRuntime.js');
    const animatorPath = 'C:/project/actions/move.anmtr';
    const savedDocument = {
        assetType: 'edge-animator', version: 1, defaultStateId: 'idle',
        parameters: [{ id: 'moving', name: 'Moving', type: 'bool', scope: 'local' }],
        states: [{ id: 'idle', actionPath: '', speed: 1 }, { id: 'run', actionPath: '', speed: 1 }],
        transitions: [{ from: 'idle', to: 'run', hasExitTime: false, exitTime: 0.75,
            duration: 0, conditions: [{ parameterId: 'moving', operator: 'true' }] }]
    };
    const cache = new Map([[animatorPath, {
        ...structuredClone(savedDocument),
        transitions: [{ ...savedDocument.transitions[0], hasExitTime: true }]
    }]]);
    const preloader = {
        invalidateAsset: (key) => cache.delete(key),
        async loadAsset(_url, key, parser) {
            if (!cache.has(key)) cache.set(key, await parser({ json: async () => structuredClone(savedDocument) }));
            return cache.get(key);
        },
        getAsset: (key) => cache.get(key)
    };
    const engine = {
        projectRoot: 'C:/project', preloader,
        absolutizePath: (value) => `C:/project/${value}`,
        _getCurrentGlobalLogicVariables: () => []
    };
    const object = { animatorPath, vars: [{ name: 'Moving', value: true }], actions: {} };
    const runtime = new AnimatorRuntime(engine, { AnimationClip: { parse: (data) => data } });
    await runtime.prepareAll([object]);
    runtime.update(object, 0.1);
    assert.equal(runtime.instances.get(object).layers[0].currentStateId, 'run');
    assert.equal(cache.get(animatorPath).transitions[0].hasExitTime, false);
});

test('Animator runtime preloads Actions, plays Start, and blends into a state selected by object variables', async () => {
    const { AnimatorRuntime } = await loadEsmModuleFromRepo('engine/core/animation/AnimatorRuntime.js');
    const documents = {
        'C:/project/actions/move.anmtr': {
            assetType: 'edge-animator', version: 1, defaultStateId: 'idle',
            parameters: [{ id: 'moving', name: 'Moving', type: 'bool', scope: 'local' }],
            states: [
                { id: 'idle', name: 'Idle', actionPath: 'actions/idle.action', speed: 1, loop: true },
                { id: 'run', name: 'Run', actionPath: 'actions/run.action', speed: 1.5, loop: true }
            ],
            transitions: [{ id: 'go', from: 'idle', to: 'run', hasExitTime: false,
                duration: 0.4, durationUnit: 'seconds', offset: 0.25,
                conditions: [{ parameterId: 'moving', operator: 'true' }] }]
        },
        'C:/project/actions/idle.action': { duration: 2, tracks: [] },
        'C:/project/actions/run.action': { duration: 2, tracks: [] }
    };
    const cache = new Map();
    const engine = {
        projectRoot: 'C:/project',
        absolutizePath(value) { return value.startsWith('C:/') ? value : `C:/project/${value}`; },
        _getCurrentGlobalLogicVariables() { return []; },
        preloader: {
            getAsset: (assetPath) => cache.get(assetPath),
            async loadAsset(_url, assetPath, parser) {
                if (cache.has(assetPath)) return cache.get(assetPath);
                const data = documents[assetPath];
                if (!data) return null;
                const result = await parser({ json: async () => structuredClone(data) });
                cache.set(assetPath, result);
                return result;
            }
        }
    };
    const requests = [];
    const primed = [];
    const object = {
        animatorPath: 'C:/project/actions/move.anmtr', vars: [{ name: 'Moving', value: false }], actions: {},
        primeAnimatorAction(actionPath, clip) { primed.push([actionPath, clip.duration]); },
        playAction(actionPath, speed, loop, interruptMode, blendIn, blendOut, influence, mode) {
            requests.push({ actionPath, speed, loop, interruptMode, blendIn, blendOut, influence, mode });
            const action = this.actions[actionPath] ||= { time: 0, getClip: () => cache.get(actionPath) };
            return Promise.resolve(action);
        }
    };
    const runtime = new AnimatorRuntime(engine, { AnimationClip: { parse: (data) => data } });
    await runtime.prepare(object);
    assert.deepEqual(primed, [
        ['C:/project/actions/idle.action', 2],
        ['C:/project/actions/run.action', 2]
    ]);
    runtime.update(object, 0.1);
    assert.equal(requests.at(-1).actionPath, 'C:/project/actions/idle.action');
    assert.equal(runtime.controller(object).setSpeed('Idle', 0.5), true);
    assert.equal(runtime.controller(object).setSpeed('Run', 2), true);
    object.vars[0].value = true;
    runtime.update(object, 0.1);
    assert.deepEqual(requests.slice(-2).map((entry) => [entry.actionPath, entry.influence, entry.mode]), [
        ['C:/project/actions/idle.action', 1, 'Overlay'],
        ['C:/project/actions/run.action', 0, 'Replace']
    ]);
    assert.deepEqual(requests.slice(-2).map((entry) => entry.speed), [0.5, 2]);
    assert.equal(object.actions['C:/project/actions/run.action'].time, 0.5);
    assert.equal(runtime.instances.get(object).layers[0].currentStateId, 'run');
    assert.equal(object._animatorRootMotionWeights.get('C:/project/actions/idle.action'), 1);
    assert.equal(object._animatorRootMotionWeights.get('C:/project/actions/run.action'), 0);
    runtime.update(object, 0.1);
    assert.deepEqual(requests.slice(-2).map((entry) => entry.influence), [0.84375, 0.15625]);
    assert.equal(object._animatorRootMotionWeights.get('C:/project/actions/run.action'), 0.15625);
    runtime.update(object, 0.1);
    assert.deepEqual(requests.slice(-2).map((entry) => entry.influence), [0.5, 0.5]);
    runtime.update(object, 0.2);
    assert.equal(runtime.controller(object).justFinishedBlend(), true);
    assert.equal(runtime.controller(object).isBlending, false);
    runtime.update(object, 1);
    assert.equal(runtime.controller(object).justLooped('Run'), true);
});

test('Animator resolves saved absolute Action paths inside an exported project', async () => {
    const { AnimatorRuntime } = await loadEsmModuleFromRepo('engine/core/animation/AnimatorRuntime.js');
    const loadedPaths = [];
    const engine = {
        projectRoot: 'project',
        absolutizePath: (value) => `project/${value}`,
        preloader: {
            getAsset: () => null,
            async loadAsset(_url, assetPath, parser) {
                loadedPaths.push(assetPath);
                const data = assetPath.endsWith('.anmtr')
                    ? { assetType: 'edge-animator', version: 1, states: [{ id: 'idle',
                        actionPath: 'G:/old/project/actions/idle.action' }], transitions: [], parameters: [],
                        defaultStateId: 'idle' }
                    : { duration: 1, tracks: [] };
                return parser({ json: async () => data });
            }
        }
    };
    const object = { animatorPath: 'G:/old/project/actions/move.anmtr', actions: {},
        playAction: (actionPath) => { loadedPaths.push(`play:${actionPath}`); return null; } };
    const runtime = new AnimatorRuntime(engine, { AnimationClip: { parse: (data) => data } });
    await runtime.prepare(object);
    runtime.update(object, 0.1);
    assert.deepEqual(loadedPaths, [
        'project/actions/move.anmtr', 'project/actions/idle.action', 'play:project/actions/idle.action'
    ]);
});

test('Animator exposes state events and keeps gameplay speed changes across updates', async () => {
    const { AnimatorRuntime } = await loadEsmModuleFromRepo('engine/core/animation/AnimatorRuntime.js');
    const clipPath = 'C:/project/actions/attack.action';
    const document = {
        assetType: 'edge-animator', version: 1, defaultStateId: 'attack', parameters: [], transitions: [],
        states: [{ id: 'attack', name: 'Attack', actionPath: clipPath, speed: 1, loop: false }]
    };
    const assets = new Map();
    const engine = {
        projectRoot: 'C:/project', absolutizePath: (value) => `C:/project/${value}`,
        _getCurrentGlobalLogicVariables: () => [],
        preloader: {
            getAsset: (key) => assets.get(key),
            async loadAsset(_url, key, parser) {
                if (!assets.has(key)) assets.set(key, await parser({ json: async () => key.endsWith('.anmtr')
                    ? structuredClone(document) : { duration: 1, tracks: [] } }));
                return assets.get(key);
            }
        }
    };
    const speeds = [];
    const object = {
        animatorPath: 'actions/test.anmtr', actions: {},
        playAction(_path, speed) { speeds.push(speed); }
    };
    const animator = new AnimatorRuntime(engine, { AnimationClip: { parse: (data) => data } });
    await animator.prepare(object);
    const controller = animator.controller(object);
    animator.update(object, 0.1);
    assert.equal(controller.state, 'Attack');
    assert.equal(controller.justStarted('Attack'), true);
    assert.equal(controller.justFinished('Attack'), false);
    assert.equal(controller.setSpeed(2), true);
    animator.update(object, 0.2);
    assert.equal(controller.justStarted(), false);
    assert.equal(controller.speed, 2);
    assert.equal(controller.normalizedTime, 0.5);
    assert.equal(speeds.at(-1), 2);
    animator.update(object, 0.25);
    assert.equal(controller.justFinished('Attack'), true);
    assert.equal(controller.justFinished('Other'), false);
    animator.update(object, 0.1);
    assert.equal(controller.justFinished(), false);
    assert.equal(controller.setSpeed(0), true);
    animator.update(object, 0.1);
    assert.equal(speeds.at(-1), 0);
    assert.equal(controller.normalizedTime, 1);
});

test('Animator Logic nodes read filtered events and set persistent state speed', async () => {
    const { ActionNodeExecutionService } = await loadEsmModuleFromRepo('engine/core/services/ActionNodeExecutionService.js');
    const calls = [];
    const animator = {
        state: 'Attack', fromState: 'Idle', normalizedTime: 0.6, speed: 1.5, isBlending: true,
        justStarted: (name) => name === 'Attack', justFinished: (name) => name === 'Attack',
        justLooped: () => false, justFinishedBlend: () => false,
        setSpeed: (...args) => { calls.push(args); return true; }
    };
    const values = { targetName: '', stateName: 'Attack', speed: 2 };
    const runtime = {
        resolveData: (_node, field) => values[field],
        resolveTargetFromInput: () => ({ animator }),
        followExec: () => calls.push('execOut')
    };
    const service = new ActionNodeExecutionService({});
    const query = { type: 'EDGE-get-animator-state', data: {} };
    service.handleNode(query, runtime);
    assert.equal(query.data.state, 'Attack');
    assert.equal(query.data.fromState, 'Idle');
    assert.equal(query.data.justFinished, true);
    assert.equal(query.data.isBlending, true);
    service.handleNode({ type: 'EDGE-set-animator-speed', data: {} }, runtime);
    assert.deepEqual(calls, [['Attack', 2], 'execOut']);
});

test('Animator Logic nodes expose state outputs and use owner fallback', async () => {
    const { NodeRegistry } = await loadEsmModuleFromRepo('engine/editor/logic/NodeRegistry.js');
    const registry = new NodeRegistry();
    const query = registry.configs['EDGE-get-animator-state'];
    const setter = registry.configs['EDGE-set-animator-speed'];
    assert.equal(query.inputs.find((port) => port.id === 'targetName').selfFallback, true);
    assert.equal(setter.inputs.find((port) => port.id === 'targetName').selfFallback, true);
    for (const id of ['state', 'fromState', 'normalizedTime', 'isBlending', 'justStarted',
        'justFinished', 'justLooped', 'blendFinished']) {
        assert.ok(query.outputs.some((port) => port.id === id), id);
    }
    assert.ok(query.inputs.find((port) => port.id === 'stateName').description.includes('any state'));
});

test('Animator runtime is wired into gameplay before root motion is sampled', () => {
    const engine = fs.readFileSync(path.resolve(__dirname, '../engine/core/Engine.js'), 'utf8');
    const object = fs.readFileSync(path.resolve(__dirname, '../engine/core/GameObject.js'), 'utf8');
    assert.match(engine, /await this\.animatorRuntime\.prepareAll\(this\.gameObjects\)/);
    assert.match(engine, /this\.animatorRuntime\.update\(go, deltaTime\);\s*go\.finalizeActionPlaybackFrame\(animationIntentFrame\);[\s\S]*?go\.mixer\.update\(deltaTime\);[\s\S]*?sampleCharacterRootMotion\(go\)/);
    assert.match(object, /const engine = this\._engine \|\|/);
    assert.match(object, /alreadyInProject[\s\S]*?\|\| alreadyInProject/);
});
