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
