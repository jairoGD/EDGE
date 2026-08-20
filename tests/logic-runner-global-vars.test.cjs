const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

function createVariableChangedLogic(variableName = 'inventoryItems') {
    return {
        globalState: {
            id: '__global_main__',
            name: 'Main',
            nodes: [{
                id: 'variable_changed',
                type: 'EDGE-on-variable-changed',
                data: { scope: 'Global', varName: variableName }
            }],
            links: []
        },
        states: []
    };
}

async function loadLogicRunnerWithStubbedServices() {
    const absolutePath = path.join(REPO_ROOT, 'engine/core/LogicRunner.js');
const source = await fs.readFile(absolutePath, 'utf8');
    const stubs = `
const THREE = {};
class TargetResolverService { constructor() {} }
class ActionPlaybackService { constructor() {} }
class LogicDiagnosticsService { constructor() {} }
class GuiWidgetService { constructor() {} }
class GuiNodeExecutionService { constructor() {} }
class InputNodeExecutionService { constructor() {} }
class EventNodeExecutionService { constructor() {} }
class FlowNodeExecutionService { constructor() {} }
class DataNodeExecutionService { constructor() {} }
class ObjectQueryNodeExecutionService { constructor() {} }
class ObjectStateNodeExecutionService { constructor() {} }
class LookAtNodeExecutionService { constructor() {} }
class RuntimeInteractionNodeExecutionService { constructor() {} }
class MovementNodeExecutionService { constructor() {} }
class ActionNodeExecutionService { constructor() {} }
class AudioNodeExecutionService { constructor() {} }
class SystemControlNodeExecutionService { constructor() {} }
class ControllerCameraNodeExecutionService { constructor() {} }
class Transform2DNodeExecutionService { constructor() {} }
class SpawnStateNodeExecutionService { constructor() {} }
class RaycastNodeExecutionService { constructor() {} }
`;
    const testSource = `${stubs}\n${source.replace(/^import[\s\S]*?;\r?\n/gm, '')}`;
    return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(testSource)}`);
}

test('LogicRunner creates missing global variables on assignment', async () => {
    const { LogicRunner } = await loadLogicRunnerWithStubbedServices();
    const globalVars = [];
    const runner = new LogicRunner({
        _getCurrentGlobalLogicVariables() {
            return globalVars;
        }
    });

    const created = runner._setGlobalVariableValue('inventoryItems', [], 'Assign');

    assert.equal(created, true);
    assert.equal(globalVars.length, 1);
    assert.deepEqual(globalVars[0], {
        name: 'inventoryItems',
        type: 'Array',
        value: [],
        saveEnabled: false,
        debugEnabled: false
    });
});

test('LogicRunner creates and clones dictionary global variables', async () => {
    const { LogicRunner } = await loadLogicRunnerWithStubbedServices();
    const globalVars = [];
    const runner = new LogicRunner({
        _getCurrentGlobalLogicVariables() {
            return globalVars;
        }
    });
    const source = { level: 1, inventory: ['Potion'] };

    assert.equal(runner._setGlobalVariableValue('playerData', source, 'Assign'), true);
    assert.equal(globalVars[0].type, 'Dictionary');
    assert.deepEqual(globalVars[0].value, source);
    assert.notEqual(globalVars[0].value, source);
});

test('LogicRunner converts typed text fields before variable operations', async () => {
    const { LogicRunner } = await loadLogicRunnerWithStubbedServices();
    const globalVars = [
        { name: 'speed', type: 'Float', value: 0.5 },
        { name: 'count', type: 'Int', value: 5 },
        { name: 'label', type: 'String', value: 'Score: ' }
    ];
    const runner = new LogicRunner({
        _getCurrentGlobalLogicVariables() {
            return globalVars;
        }
    });

    assert.equal(runner._setGlobalVariableValue('speed', '0.1', 'Add'), true);
    assert.equal(globalVars[0].value, 0.6);
    assert.equal(runner._applyLogicVariableOperation(globalVars[1], '2', 'Multiply'), true);
    assert.equal(globalVars[1].value, 10);
    assert.equal(runner._applyLogicVariableOperation(globalVars[2], 25, 'Add'), true);
    assert.equal(globalVars[2].value, 'Score: 25');
});

test('LogicRunner preserves extended global variable types and coerces colors', async () => {
    const { LogicRunner } = await loadLogicRunnerWithStubbedServices();
    const runner = new LogicRunner({});

    assert.equal(runner._normalizeLogicVariableTypeName('Color'), 'Color');
    assert.equal(runner._normalizeLogicVariableTypeName('Texture'), 'Texture');
    assert.equal(runner._normalizeLogicVariableTypeName('DateTime'), 'DateTime');
    assert.equal(runner._normalizeLogicVariableTypeName('JSON'), 'JSON');
    assert.equal(runner._coerceLogicVariableValue('Color', '#f80'), '#ff8800');
    assert.equal(runner._coerceLogicVariableValue('Color', { r: 1, g: 0.5, b: 0 }), '#ff8000');
    assert.deepEqual(
        runner._coerceLogicVariableValue('Func', { script: 'scripts\\main.py', functionName: 'start' }),
        { script: 'scripts/main.py', functionName: 'start' }
    );
    assert.deepEqual(runner._coerceLogicVariableValue('JSON', '{"enabled":true}'), { enabled: true });
});

test('LogicRunner print formatting serializes plain dictionaries with name fields', async () => {
    const { LogicRunner } = await loadLogicRunnerWithStubbedServices();
    const runner = new LogicRunner({});
    const item = { name: 'Potion', icon: '/textures/potion.png', count: 3 };

    assert.equal(runner._formatLogicPrintValue(item), JSON.stringify(item));
});

test('LogicRunner print formatting keeps GameObject names readable', async () => {
    const { LogicRunner } = await loadLogicRunnerWithStubbedServices();
    const runner = new LogicRunner({});
    const gameObject = { name: 'Player', uuid: 'abc', tags: [], vars: [] };

    assert.equal(runner._formatLogicPrintValue(gameObject), 'Player');
});

test('LogicRunner run logic node executes cached logic assets and reuses script state', async () => {
    const { LogicRunner } = await loadLogicRunnerWithStubbedServices();
    const asset = {
        kind: 'logic',
        data: {
            states: [{ id: 'state_1', name: 'Main', nodes: [], links: [] }]
        }
    };
    const engine = {
        getCachedProjectScriptAsset(pathValue) {
            return pathValue === 'logics/ping.logic' ? asset : null;
        },
        loadProjectScriptAsset() {
            throw new Error('asset should already be cached');
        }
    };
    const runner = new LogicRunner(engine);
    engine.logicRunner = runner;
    const target = { name: 'Runner', uuid: 'runner-1' };
    const nodeData = {};
    const calls = [];
    runner.execute = (host, logicData, eventType, context) => {
        calls.push({ host, logicData, eventType, context });
    };

    const first = runner._runLogicAssetFromNode({ nodeId: 'node_1', nodeData, logicPath: 'ping', target });
    const second = runner._runLogicAssetFromNode({ nodeId: 'node_1', nodeData, logicPath: 'ping', target });

    assert.equal(first, true);
    assert.equal(second, true);
    assert.equal(nodeData.success, true);
    assert.equal(calls.length, 2);
    assert.equal(calls[0].host, target);
    assert.equal(calls[0].eventType, 'start');
    assert.equal(calls[0].context.script, calls[1].context.script);
    assert.notEqual(calls[0].logicData, asset.data);
});

test('LogicRunner run script node executes cached project scripts once per call', async () => {
    const { LogicRunner } = await loadLogicRunnerWithStubbedServices();
    const engine = {
        time: { deltaTime: 0 },
        logic: {},
        input: {},
        getCachedProjectScriptAsset(pathValue) {
            return pathValue === 'scripts/ping.js'
                ? { kind: 'script', data: 'function start(self, ctx) { this.runCount = (this.runCount || 0) + 1; ctx.hit = true; }' }
                : null;
        },
        loadProjectScriptAsset() {
            throw new Error('asset should already be cached');
        },
        runScriptSource(gameObject, script, source) {
            return Function('script', 'gameObject', `${source}; script._scope = { start }; return { start };`)(script, gameObject);
        },
        executeScript(gameObject, script, methodName, extraContext) {
            script.instance[methodName].call(gameObject, gameObject, extraContext);
        }
    };
    const runner = new LogicRunner(engine);
    engine.logicRunner = runner;
    const target = { name: 'Runner', uuid: 'runner-2' };
    const nodeData = {};

    const first = runner._runScriptAssetFromNode({ nodeId: 'node_2', nodeData, scriptPath: 'ping', methodName: 'start', target });
    const second = runner._runScriptAssetFromNode({ nodeId: 'node_2', nodeData, scriptPath: 'ping', methodName: 'start', target });

    assert.equal(first, true);
    assert.equal(second, true);
    assert.equal(nodeData.success, true);
    assert.equal(target.runCount, 2);
});

test('LogicRunner emits on-variable-changed when a global variable changes', async () => {
    const { LogicRunner } = await loadLogicRunnerWithStubbedServices();
    const globalVars = [
        { name: 'inventoryItems', type: 'Array', value: [], saveEnabled: false, debugEnabled: false }
    ];
    const globalLogicHost = { name: 'Global Logic' };
    const runner = new LogicRunner({
        globalLogicHost,
        globalLogicRuntime: {
            enabled: true,
            instance: { _json: createVariableChangedLogic() }
        },
        gameObjects: [],
        _getCurrentGlobalLogicVariables() {
            return globalVars;
        }
    });
    const calls = [];
    runner.execute = (host, json, eventType, context) => {
        calls.push({ host, json, eventType, context });
    };
    const listenerIndex = runner._ensureIndex(runner.engine.globalLogicRuntime.instance._json);
    assert.deepEqual(Array.from(listenerIndex.states.entries()).map(([stateId, index]) => [
        stateId,
        Array.from(index.entryNodesByEvent.keys())
    ]), [
        ['__global_main__', ['on-variable-changed']],
        ['default', []]
    ]);
    assert.equal(runner._logicCanReceiveVariableChange(
        globalLogicHost,
        runner.engine.globalLogicRuntime,
        runner.engine.globalLogicRuntime.instance._json,
        { scope: 'global', varName: 'inventoryItems' }
    ), true);

    const changed = runner._setGlobalVariableValue('inventoryItems', [{ id: 'potion', qty: 1 }], 'Assign');

    assert.equal(changed, true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].host, globalLogicHost);
    assert.equal(calls[0].eventType, 'on-variable-changed');
    assert.equal(calls[0].context.variableChange.scope, 'global');
    assert.equal(calls[0].context.variableChange.varName, 'inventoryItems');
    assert.deepEqual(calls[0].context.variableChange.previousValue, []);
    assert.deepEqual(calls[0].context.variableChange.value, [{ id: 'potion', qty: 1 }]);
});

test('LogicRunner emits on-variable-changed when a missing global array gets its first item', async () => {
    const { LogicRunner } = await loadLogicRunnerWithStubbedServices();
    const globalVars = [];
    const runner = new LogicRunner({
        globalLogicHost: { name: 'Global Logic' },
        globalLogicRuntime: {
            enabled: true,
            instance: { _json: createVariableChangedLogic() }
        },
        gameObjects: [],
        _getCurrentGlobalLogicVariables() {
            return globalVars;
        }
    });
    const calls = [];
    runner.execute = (host, json, eventType, context) => {
        calls.push({ host, json, eventType, context });
    };

    const changed = runner._setGlobalVariableValue('inventoryItems', [{ id: 'sword', qty: 1 }], 'Assign');

    assert.equal(changed, true);
    assert.equal(globalVars.length, 1);
    assert.deepEqual(globalVars[0].value, [{ id: 'sword', qty: 1 }]);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].context.variableChange.varName, 'inventoryItems');
    assert.deepEqual(calls[0].context.variableChange.previousValue, []);
    assert.deepEqual(calls[0].context.variableChange.value, [{ id: 'sword', qty: 1 }]);
});

test('LogicRunner emits on-variable-changed for nested array dictionary mutations', async () => {
    const { LogicRunner } = await loadLogicRunnerWithStubbedServices();
    const item = { id: 'potion', qty: 1 };
    const inventoryItems = [item];
    const globalVars = [
        { name: 'inventoryItems', type: 'Array', value: inventoryItems, saveEnabled: false, debugEnabled: false }
    ];
    const runner = new LogicRunner({
        globalLogicHost: { name: 'Global Logic' },
        globalLogicRuntime: {
            enabled: true,
            instance: { _json: createVariableChangedLogic() }
        },
        gameObjects: [],
        _getCurrentGlobalLogicVariables() {
            return globalVars;
        }
    });
    const calls = [];
    runner.execute = (host, json, eventType, context) => {
        calls.push({ host, json, eventType, context });
    };

    runner._getGlobalVariableValue('inventoryItems');
    item.qty = 2;
    const notified = runner._notifyVariableMutationForValue(item, {
        changeType: 'update',
        key: 'qty',
        path: ['qty'],
        previousValue: 1
    });

    assert.equal(notified, true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].eventType, 'on-variable-changed');
    assert.equal(calls[0].context.variableChange.varName, 'inventoryItems');
    assert.equal(calls[0].context.variableChange.key, 'qty');
    assert.deepEqual(calls[0].context.variableChange.path, ['qty']);
    assert.equal(calls[0].context.variableChange.previousValue, 1);
    assert.deepEqual(calls[0].context.variableChange.value, [{ id: 'potion', qty: 2 }]);
});

test('LogicRunner keeps widget context when variable change events reach widget logic', async () => {
    const { LogicRunner } = await loadLogicRunnerWithStubbedServices();
    const globalVars = [
        { name: 'inventoryItems', type: 'Array', value: [], saveEnabled: false, debugEnabled: false }
    ];
    const widget = { id: 'slot_0', name: 'Slot 1', logicName: 'slot_apple' };
    const widgetScript = {
        enabled: true,
        instance: { _json: createVariableChangedLogic() },
        state: {}
    };
    const widgetLogicRuntimeByKey = new Map([
        ['main:slot_0:/logics/slot.logic', {
            host: { name: '[GUI Widget] Slot 1', scripts: [widgetScript] },
            script: widgetScript,
            widget,
            widgetId: 'slot_0',
            interfaceId: 'main'
        }]
    ]);
    const runner = new LogicRunner({
        widgetLogicRuntimeByKey,
        _buildWidgetLogicExecutionContext(entry) {
            return {
                widgetRef: entry.widget,
                widget: entry.widget,
                widgetId: entry.widgetId,
                interfaceId: entry.interfaceId,
                widgetLogicName: entry.widget.logicName,
                widgetName: entry.widget.name
            };
        },
        gameObjects: [],
        _getCurrentGlobalLogicVariables() {
            return globalVars;
        }
    });
    const calls = [];
    runner.execute = (host, json, eventType, context) => {
        calls.push({ host, json, eventType, context });
    };

    runner._setGlobalVariableValue('inventoryItems', [{ id: 'apple', qty: 1 }], 'Assign');

    assert.equal(calls.length, 1);
    assert.equal(calls[0].eventType, 'on-variable-changed');
    assert.equal(calls[0].context.widgetId, 'slot_0');
    assert.equal(calls[0].context.widgetRef, widget);
    assert.equal(calls[0].context.variableChange.varName, 'inventoryItems');
});

test('LogicRunner skips unrelated variable listeners and builds widget context lazily', async () => {
    const { LogicRunner } = await loadLogicRunnerWithStubbedServices();
    const globalVars = [
        { name: 'eyePose', type: 'Float', value: 0, saveEnabled: false, debugEnabled: false }
    ];
    let widgetContextBuilds = 0;
    const unrelatedScript = {
        enabled: true,
        instance: { _json: createVariableChangedLogic('totalScore') },
        state: {}
    };
    const pythonScript = {
        enabled: true,
        instance: { update() {} },
        state: {}
    };
    const runner = new LogicRunner({
        widgetLogicRuntimeByKey: new Map([
            ['main:score', { host: { name: 'Score' }, script: unrelatedScript }],
            ['main:button', { host: { name: 'Button' }, script: pythonScript }]
        ]),
        _buildWidgetLogicExecutionContext() {
            widgetContextBuilds += 1;
            return {};
        },
        gameObjects: [],
        _getCurrentGlobalLogicVariables() {
            return globalVars;
        }
    });
    const calls = [];
    runner.execute = (...args) => calls.push(args);

    runner._setGlobalVariableValue('eyePose', 0.5, 'Assign');

    assert.equal(calls.length, 0);
    assert.equal(widgetContextBuilds, 0);
});
