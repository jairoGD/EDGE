const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

async function loadEngineForScriptAttachmentTest() {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8');
    const sourceWithoutImports = source.replace(/^import[\s\S]*?;\s*/gm, '');
    const stubs = `
const THREE = {};
function createDefaultPostProcessConfig() { return {}; }
function getRuntimeConsoleBridge() { return null; }
function normalizeScriptFunctionName(value) {
    const name = String(value || '').trim();
    return /^[A-Za-z_$][\\w$]*$/.test(name) ? name : '';
}
function normalizeScriptExecutionMode(value, allowOnClick = false) {
    const normalized = String(value || '').trim().toLowerCase().replace(/[\\s_-]+/g, '');
    if (normalized === 'update') return 'Update';
    if (allowOnClick && (normalized === 'onclick' || normalized === 'click')) return 'On Click';
    return 'Start';
}
function resolveScriptAttachmentMethod(script, lifecycleMethod, allowOnClick = false) {
    const functionName = normalizeScriptFunctionName(script && script.functionName);
    if (!functionName) return String(lifecycleMethod || '');
    const mode = normalizeScriptExecutionMode(script && script.executionMode, allowOnClick);
    const expected = mode === 'Update' ? 'update' : (mode === 'On Click' ? 'onGUIClick' : 'start');
    return lifecycleMethod === expected ? functionName : '';
}
const SCRIPT_EXECUTION_MODES = { START: 'Start', UPDATE: 'Update', ON_CLICK: 'On Click' };
`;
    return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(`${stubs}\n${sourceWithoutImports}`)}`);
}

test('script attachment extracts top-level JavaScript and Python functions', async () => {
    const { extractScriptFunctionNames } = await loadEsmModuleFromRepo('engine/shared/ScriptAttachment.js');

    assert.deepEqual(extractScriptFunctionNames(`
export function start() {}
const update = () => {};
async function loadLevel() {}
function outer() {
    function nested() {}
}
`, 'scripts/game.js'), ['start', 'update', 'loadLevel', 'outer']);

    assert.deepEqual(extractScriptFunctionNames(`
def start():
    pass

async def fetch_data():
    pass

class Helper:
    def hidden(self):
        pass
`, 'scripts/game.py'), ['start', 'fetch_data']);
});

test('script attachment resolves the configured lifecycle without changing full scripts', async () => {
    const {
        resolveScriptAttachmentMethod,
        SCRIPT_EXECUTION_MODES
    } = await loadEsmModuleFromRepo('engine/shared/ScriptAttachment.js');

    assert.equal(resolveScriptAttachmentMethod({}, 'update'), 'update');
    assert.equal(resolveScriptAttachmentMethod({
        functionName: 'initializeWeapon',
        executionMode: SCRIPT_EXECUTION_MODES.START
    }, 'start'), 'initializeWeapon');
    assert.equal(resolveScriptAttachmentMethod({
        functionName: 'initializeWeapon',
        executionMode: SCRIPT_EXECUTION_MODES.START
    }, 'update'), '');
    assert.equal(resolveScriptAttachmentMethod({
        functionName: 'hidePanel',
        executionMode: SCRIPT_EXECUTION_MODES.ON_CLICK
    }, 'onGUIClick', true), 'hidePanel');
});

test('Engine executes only the selected script function at its configured event', async () => {
    const { Engine } = await loadEngineForScriptAttachmentTest();
    const engine = Object.create(Engine.prototype);
    const gameObject = { name: 'Player' };
    const calls = [];
    const script = {
        path: 'scripts/player.js',
        functionName: 'initializeWeapon',
        executionMode: 'Start',
        instance: {
            start() { calls.push('full-start'); },
            update() { calls.push('full-update'); },
            initializeWeapon() {
                calls.push(`selected:${arguments.length}`);
            }
        }
    };

    engine.executeScript(gameObject, script, 'update');
    engine.executeScript(gameObject, script, 'start');
    assert.deepEqual(calls, ['selected:0']);

    script.executionMode = 'Update';
    engine.executeScript(gameObject, script, 'start');
    engine.executeScript(gameObject, script, 'update');
    assert.deepEqual(calls, ['selected:0', 'selected:0']);

    script.functionName = '';
    engine.executeScript(gameObject, script, 'start', { source: 'test' });
    assert.deepEqual(calls, ['selected:0', 'selected:0', 'full-start']);
});

test('selected functions receive a stable current owner through script helpers', async () => {
    const { Engine } = await loadEngineForScriptAttachmentTest();
    const engine = Object.create(Engine.prototype);
    const previousOwner = { name: 'Previous' };
    const gameObject = { name: 'Player' };
    const activeCamera = { name: 'Main Camera' };
    engine.logic = {
        _activeScriptOwner: previousOwner,
        getActiveCamera: () => activeCamera,
        System: {
            sendMessage: () => ({}),
            receiveMessage: () => false
        }
    };

    const helpers = engine._createScriptScopeHelpers(gameObject, { path: 'scripts/player.py', state: {} });
    assert.equal(helpers.self, gameObject);
    assert.equal(helpers.owner, gameObject);
    assert.equal(helpers.getSelf(), gameObject);
    assert.equal(helpers.getActiveCamera(), activeCamera);

    let ownerDuringCall = null;
    const script = {
        path: 'scripts/player.js',
        functionName: 'aim',
        executionMode: 'Update',
        instance: {
            aim() {
                ownerDuringCall = engine.logic._activeScriptOwner;
            }
        }
    };
    engine.executeScript(gameObject, script, 'update');
    assert.equal(ownerDuringCall, gameObject);
    assert.equal(engine.logic._activeScriptOwner, previousOwner);
});

test('Engine keeps widget function metadata in runtime descriptors', async () => {
    const { Engine } = await loadEngineForScriptAttachmentTest();
    const engine = Object.create(Engine.prototype);
    engine.guiManager = {
        asset: {
            interfaces: [{
                id: 'hud',
                widgets: [{
                    id: 'play',
                    scripts: [{
                        path: 'scripts/menu.py',
                        enabled: true,
                        functionName: 'begin_game',
                        executionMode: 'On Click'
                    }]
                }]
            }]
        }
    };

    const [descriptor] = engine._collectWidgetLogicRuntimeDescriptors();
    assert.equal(descriptor.functionName, 'begin_game');
    assert.equal(descriptor.executionMode, 'On Click');
});

test('Engine runs On Click functions only for the widget that owns the attachment', async () => {
    const { Engine } = await loadEngineForScriptAttachmentTest();
    const engine = Object.create(Engine.prototype);
    const calls = [];
    const host = { name: 'Play Button' };
    const script = {
        path: 'scripts/menu.py',
        enabled: true,
        functionName: 'begin_game',
        executionMode: 'On Click',
        _isWidgetLogic: true,
        instance: {
            begin_game() { calls.push('clicked'); }
        }
    };
    engine.gameObjects = [];
    engine.globalLogicRuntime = null;
    engine.globalScriptRuntimes = [];
    engine.logicRunner = { execute() {} };
    engine._syncWidgetLogicRuntimes = () => [{
        interfaceId: 'hud',
        widgetId: 'play',
        widget: { id: 'play' },
        host,
        script
    }];
    engine._buildWidgetLogicExecutionContext = () => ({});

    engine.triggerGUIEvent({ interfaceId: 'hud', widgetId: 'options', logicOnly: false });
    engine.triggerGUIEvent({ interfaceId: 'hud', widgetId: 'play', logicOnly: false });
    assert.deepEqual(calls, ['clicked']);
});

test('object and widget inspectors expose function and execution pickers for JavaScript and Python', async () => {
    const [objectInspector, widgetInspector, guiAsset] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/inspector/LogicInspectorController.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/ui/GUIEditorPanel.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/shared/GUIAsset.js'), 'utf8')
    ]);

    assert.match(objectInspector, /go-script-function-picker/);
    assert.match(objectInspector, /SCRIPT_EXECUTION_MODES\.START/);
    assert.match(objectInspector, /SCRIPT_EXECUTION_MODES\.UPDATE/);
    assert.match(widgetInspector, /SCRIPT_EXECUTION_MODES\.ON_CLICK/);
    assert.match(widgetInspector, /openWidgetPythonScriptPickerForWidget/);
    assert.match(widgetInspector, /\['js', 'py'\]/);
    assert.match(guiAsset, /extension !== 'py'/);
    assert.match(guiAsset, /functionName:/);
    assert.match(guiAsset, /executionMode:/);
});
