const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

async function loadLogicRunnerWithStubbedServices() {
    const absolutePath = path.join(REPO_ROOT, 'engine/core/LogicRunner.js');
    const source = await fs.readFile(absolutePath, 'utf8');
    const stubs = `
const THREE = {};
class SpriteLayerService { constructor() {} }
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
    const testSource = `${stubs}\n${source.replace(/^import[^\n]*\n/gm, '')}`;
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
            instance: { _json: { states: [] } }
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
            instance: { _json: { states: [] } }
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
            instance: { _json: { states: [] } }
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
