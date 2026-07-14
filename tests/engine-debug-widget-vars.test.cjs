const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

async function loadEngineForDebugTest() {
    const sourcePath = path.join(REPO_ROOT, 'engine/core/Engine.js');
    const source = await fs.readFile(sourcePath, 'utf8');
    const sourceWithoutImports = source.replace(/^import[\s\S]*?;\s*/gm, '');
const stubs = `
const THREE = {};
function createDefaultPostProcessConfig() { return {}; }
function getRuntimeConsoleBridge() { return null; }
`;
    return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(`${stubs}\n${sourceWithoutImports}`)}`);
}

test('Engine debug stats include GUI widget variables marked for debug', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    engine.globalLogicHost = {
        vars: [{ name: 'globalVisible', type: 'String', value: 'ok', debugEnabled: true }]
    };
    engine.gameObjects = [
        { name: 'Player', vars: [{ name: 'hp', type: 'Int', value: 20, debugEnabled: true }] }
    ];
    engine.guiManager = {
        asset: {
            interfaces: [{
                name: 'HUD',
                widgets: [{
                    id: 'slot_1',
                    logicName: 'slotOne',
                    name: 'Slot 1',
                    vars: [
                        { name: 'count', type: 'Int', value: 3, debugEnabled: true },
                        { name: 'hidden', type: 'String', value: 'nope', debugEnabled: false },
                        { name: 'meta', type: 'Object', value: { rarity: 'rare' }, debugEnabled: true }
                    ]
                }]
            }]
        }
    };

    const rows = engine._collectDebugStatsVariableRows();

    assert.deepEqual(rows.map((row) => `${row.owner}:${row.name}=${row.value}`), [
        'Global:globalVisible=ok',
        'Player:hp=20',
        'GUI/HUD/slotOne:count=3',
        'GUI/HUD/slotOne:meta={"rarity":"rare"}'
    ]);
});

test('Engine exposes the official logic API to Python and JavaScript scripts', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const player = {
        name: 'Player',
        runtimeInvisible: false,
        setVisibility(visible) {
            this.runtimeInvisible = !visible;
        }
    };
    let javascriptCallCount = 0;
    const engine = Object.create(Engine.prototype);
    engine.logic = {
        getObject: (name) => (name === 'Player' ? player : null),
        markJavaScriptCall() {
            javascriptCallCount += 1;
        }
    };
    engine.input = {};
    engine.time = { deltaTime: 1 / 60 };
    engine._getRuntimeGlobalScope = () => ({});

    const pythonScript = { path: 'scripts/Player.py', state: {} };
    const pythonModule = engine.runCompiledPythonSource(
        player,
        pythonScript,
        '"use strict"; return { start() { gameObject.setVisibility(false); } };'
    );
    pythonModule.start();
    assert.equal(player.runtimeInvisible, true);

    engine._createScriptScopeHelpers = () => ({});
    const javascriptScript = { path: 'scripts/Player.js', state: {} };
    const javascriptModule = engine.runScriptSource(
        player,
        javascriptScript,
        'function start() { logic.markJavaScriptCall(); }'
    );
    javascriptModule.start();
    assert.equal(javascriptCallCount, 1);
    assert.equal(Object.hasOwn(engine, 'EDGE'), false);
    assert.equal(Object.hasOwn(engine, 'edge'), false);
});

test('Engine exposes script utility functions globally to compiled Python', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    engine.logic = {
        System: {
            sendMessage: () => ({}),
            receiveMessage: () => false
        },
        setLogicState: () => true,
        getLogicState: () => '',
        setGlobalLogicState: () => true,
        getGlobalLogicState: () => ''
    };
    engine.input = {};
    engine.time = { deltaTime: 1 / 60 };
    engine._getRuntimeGlobalScope = () => ({});

    const player = { triggerCount: 0 };
    const script = { path: 'scripts/Player.py', state: {} };
    const module = engine.runCompiledPythonSource(
        player,
        script,
        'return { update() { if (doOnce()) gameObject.triggerCount += 1; } };'
    );

    module.update();
    module.update();
    assert.equal(player.triggerCount, 1);
});

test('Engine gives each keyless doOnce callsite a stable unique random float', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    engine.logic = {
        System: {
            sendMessage: () => ({}),
            receiveMessage: () => false
        },
        setLogicState: () => true,
        getLogicState: () => '',
        setGlobalLogicState: () => true,
        getGlobalLogicState: () => ''
    };
    engine.time = { deltaTime: 1 / 60 };
    const script = { path: 'scripts/Player.py', state: {} };
    const helpers = engine._createScriptScopeHelpers({}, script);

    function firstCallsite() { return helpers.doOnce(); }
    function secondCallsite() { return helpers.doOnce(); }

    assert.equal(firstCallsite(), true);
    assert.equal(firstCallsite(), false);
    assert.equal(secondCallsite(), true);
    assert.equal(secondCallsite(), false);

    const autoKeys = Object.values(script.state.__EDGE_flow.doOnceAutoKeys);
    assert.equal(autoKeys.length, 2);
    assert.equal(typeof autoKeys[0], 'number');
    assert.equal(typeof autoKeys[1], 'number');
    assert.notEqual(autoKeys[0], autoKeys[1]);
});

test('Engine debug stats keep long collection values and wrap them', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    const longDescription = 'A'.repeat(220);
    const value = engine._formatLogicVariableValueForDebugStats('Array', [
        { id: 1, itemId: 'apple', name: 'Apple', description: longDescription }
    ]);
    const wrapped = engine._wrapDebugStatsText(value, 80);

    assert.equal(value.includes('...'), false);
    assert.equal(value.includes(longDescription), true);
    assert.ok(wrapped.includes('\n'));
});

test('Engine debug stats serialize plain object variables with name fields', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    const item = { id: 1, name: 'Apple', icon: 'textures/itemIcons/apple.png' };

    assert.equal(engine._formatLogicVariableValueForDebugStats('Object', item), JSON.stringify(item));
});

test('Engine play reset clears stale logic wait timers and script instances', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    const script = {
        path: 'logics/player.logic',
        enabled: true,
        instance: { _json: { states: [] } },
        _started: true,
        _loading: true,
        state: { activeStateId: 'runtime-state' },
        _pendingLogicMessages: [{ name: 'stale' }],
        _loadedModules: new Set(['moduleA']),
        _callBridge: () => {}
    };
    const childScript = {
        path: 'logics/child.logic',
        enabled: true,
        instance: { _json: { states: [] } },
        _started: true,
        state: { activeStateId: 'child-state' }
    };
    const child = {
        name: 'Child',
        scripts: [childScript],
        _logicStates: new Map([[{}, 'state']]),
        _EDGE_timers: new Map([['wait-node', { acc: 500, hasTriggered: true }]]),
        _EDGE_node_data: new Map([['wait-node', { output: true }]])
    };
    const root = {
        name: 'Player',
        scripts: [script],
        children: [child],
        _logicStates: new Map([[{}, 'state']]),
        _EDGE_timers: new Map([['wait-node', { acc: 500, hasTriggered: true }]]),
        _EDGE_node_data: new Map([['wait-node', { output: true }]])
    };
    engine.getAllGameObjects = () => [root, child];

    engine._resetSceneLogicRuntimeStateForPlay();

    assert.equal(root._EDGE_timers.size, 0);
    assert.equal(root._logicStates.size, 0);
    assert.equal(root._EDGE_node_data.size, 0);
    assert.equal(child._EDGE_timers.size, 0);
    assert.equal(script.instance, null);
    assert.equal(script._started, false);
    assert.equal(script._loading, false);
    assert.deepEqual(script.state, {});
    assert.equal(script._pendingLogicMessages.length, 0);
    assert.equal(script._loadedModules.size, 0);
    assert.equal(script._callBridge, null);
    assert.equal(childScript.instance, null);
    assert.equal(childScript._started, false);
});

test('Engine target seed normalization preserves explicit bone references', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    engine.getGameObjectByUUID = () => null;
    engine.getGameObjectByName = () => null;
    const owner = { name: 'Character', mesh: {} };
    const bone = {
        name: 'spine',
        isBone: true,
        isObject3D: true,
        userData: { gameObject: owner },
        children: []
    };

    const seeds = engine._normalizeGameObjectTargetSeeds(bone);

    assert.deepEqual(seeds, [bone]);
});

test('Engine target capabilities treat bones as transform targets, not mesh targets', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    const bone = {
        name: 'spine',
        isBone: true,
        isObject3D: true,
        mesh: {},
        updateMatrixWorld() {},
        getWorldPosition() {}
    };

    assert.equal(engine._gameObjectMatchesCapability(bone, 'transform'), true);
    assert.equal(engine._gameObjectMatchesCapability(bone, 'object3d'), true);
    assert.equal(engine._gameObjectMatchesCapability(bone, 'mesh'), false);
});
