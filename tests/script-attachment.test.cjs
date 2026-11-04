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

async function loadLogicAPIForScriptAttachmentTest() {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/api/LogicAPI.js'), 'utf8');
    const sourceWithoutImports = source.replace(/^import[\s\S]*?;\s*/gm, '');
    const stubs = `
const THREE = {};
class ObjectAPI { constructor() {} }
class AudioAPI { constructor() {} }
class CameraAPI { constructor() {} }
class SystemAPI { constructor() {} }
class CharacterAPI { constructor() {} }
class GuiAPI { constructor() {} }
class InputNodeExecutionService { constructor() {} }
const GUI_API_METHODS = [];
function installPythonKeywordArgumentSupport() {}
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
function openShop() {}
`, 'scripts/dialogue.cjs'), ['openShop']);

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

test('selected functions receive a stable self through script helpers', async () => {
    const { Engine } = await loadEngineForScriptAttachmentTest();
    const engine = Object.create(Engine.prototype);
    const previousOwner = { name: 'Previous' };
    const gameObject = { name: 'Player' };
    engine.logic = {
        _activeScriptOwner: previousOwner
    };

    const helpers = engine._createScriptScopeHelpers(gameObject, { path: 'scripts/player.py', state: {} });
    assert.equal(helpers.self, gameObject);
    assert.equal(helpers.owner, undefined);
    assert.equal(helpers.getSelf, undefined);
    assert.equal(helpers.getActiveCamera, undefined);
    assert.equal(helpers.sendMessage, undefined);
    assert.equal(helpers.receiveMessage, undefined);
    assert.equal(helpers.DoOnce, undefined);
    assert.equal(helpers.lerp(10, 20, 0.25), 12.5);
    assert.equal(helpers.lerp(10, 20, 1.5), 25);

    const startPosition = { x: 0, y: 10, z: -2 };
    const endPosition = { x: 10, y: 20, z: 2 };
    assert.deepEqual(helpers.lerp(startPosition, endPosition, 0.25), {
        x: 2.5,
        y: 12.5,
        z: -1
    });
    assert.deepEqual(startPosition, { x: 0, y: 10, z: -2 });

    class Vector3Like {
        constructor(x, y, z) {
            this.x = x;
            this.y = y;
            this.z = z;
        }

        clone() {
            return new Vector3Like(this.x, this.y, this.z);
        }
    }
    const vectorResult = helpers.lerp(new Vector3Like(0, 0, 0), new Vector3Like(8, 4, -4), 0.5);
    assert.ok(vectorResult instanceof Vector3Like);
    assert.deepEqual({ x: vectorResult.x, y: vectorResult.y, z: vectorResult.z }, { x: 4, y: 2, z: -2 });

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

test('JavaScript and compiled Python scripts receive global lerp', async () => {
    const { Engine } = await loadEngineForScriptAttachmentTest();
    const engine = Object.create(Engine.prototype);
    const owner = { name: 'Player' };
    engine.logic = {
        gui: {},
        setLogicState: () => true,
        getLogicState: () => '',
        setGlobalLogicState: () => true,
        getGlobalLogicState: () => ''
    };
    engine.input = {};
    engine.time = { deltaTime: 1 / 60 };
    engine.transformBGESource = (source) => source;
    engine._getRuntimeGlobalScope = () => ({});

    const javascriptScript = { path: 'scripts/player.js', state: {} };
    engine.runScriptSource(owner, javascriptScript, '');
    assert.equal(javascriptScript._scope.lerp(4, 8, 0.5), 6);
    assert.equal(typeof javascriptScript._scope.state.start, 'function');

    const pythonScript = { path: 'scripts/player.py', state: {} };
    const pythonModule = engine.runCompiledPythonSource(
        owner,
        pythonScript,
        'return { value: lerp(4, 8, 0.5), stateApi: state };'
    );
    assert.equal(pythonModule.value, 6);
    assert.equal(pythonModule.stateApi, pythonScript._stateMachineApi);
});

test('native script state machine transitions on the next run and isolates script attachments', async () => {
    const { Engine } = await loadEngineForScriptAttachmentTest();
    const engine = Object.create(Engine.prototype);
    engine.time = { deltaTime: 0.25 };

    const ownerA = { name: 'Player A' };
    const scriptA = { path: 'scripts/player-a.js', state: {} };
    const stateA = engine._getScriptStateMachineApi(ownerA, scriptA);
    const callsA = [];
    scriptA.instance = {
        state_IDLE() {
            callsA.push(`IDLE:${stateA.entered()}`);
            stateA.change('RUN');
        },
        state_RUN() {
            callsA.push(`RUN:${stateA.entered()}`);
        }
    };

    assert.deepEqual(stateA.available(), ['IDLE', 'RUN']);
    assert.equal(stateA.start('IDLE'), true);
    assert.equal(stateA.current, 'IDLE');
    assert.equal(stateA.run(), true);
    assert.deepEqual(callsA, ['IDLE:true']);
    assert.equal(stateA.current, 'RUN');
    assert.equal(stateA.previous, 'IDLE');
    assert.equal(stateA.frames, 0);
    assert.equal(stateA.elapsed, 0);

    stateA.run();
    stateA.run();
    assert.deepEqual(callsA, ['IDLE:true', 'RUN:true', 'RUN:false']);
    assert.equal(stateA.frames, 2);
    assert.equal(stateA.elapsed, 0.5);

    const ownerB = { name: 'Player B' };
    const scriptB = { path: 'scripts/player-b.js', state: {} };
    const stateB = engine._getScriptStateMachineApi(ownerB, scriptB);
    scriptB.instance = { state_WAIT() {} };
    assert.equal(stateB.start('WAIT'), true);
    assert.equal(stateB.current, 'WAIT');
    assert.equal(stateA.current, 'RUN');
    assert.notEqual(stateA, stateB);
});

test('script editor connects local Monaco and Pyright to project stubs', async () => {
    const [editor, languageServer, monacoEntry] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/script/ScriptEditorMonaco.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/script/python_language_server.py'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'scripts/monaco-entry.mjs'), 'utf8')
    ]);
    assert.match(editor, /types\/edge\.d\.ts/);
    assert.match(editor, /monaco\.typescript\.javascriptDefaults\.addExtraLib/);
    assert.match(monacoEntry, /basic-languages\/javascript\/javascript\.contribution/);
    assert.match(monacoEntry, /export \* as typescript/);
    assert.match(editor, /requestPythonLanguageService\('completion'/);
    assert.match(editor, /registerSignatureHelpProvider\('python'/);
    assert.match(editor, /signatureHelpTriggerCharacters: \['\(', ','\]/);
    assert.match(languageServer, /textDocument\/completion/);
    assert.match(languageServer, /textDocument\/signatureHelp/);
    assert.match(languageServer, /langserver\.cjs/);
});

test('Python global builtins declare lerp without requiring an import', async () => {
    const builtinsStub = await fs.readFile(
        path.join(REPO_ROOT, 'Documentation/types/edge_builtins.pyi'),
        'utf8'
    );

    assert.match(builtinsStub, /def lerp\(start: _EdgeLerpT, end: _EdgeLerpT, amount: float\) -> _EdgeLerpT:/);
});

test('Engine keeps widget function metadata in runtime descriptors', async () => {
    const { Engine } = await loadEngineForScriptAttachmentTest();
    const engine = Object.create(Engine.prototype);
    engine.guiManager = {
        asset: {
            interfaces: [{
                id: 'hud',
                visible: true,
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
    assert.equal(descriptor.interfaceVisible, true);
});

test('Engine caches widget runtimes and schedules only active Update attachments', async () => {
    const { Engine } = await loadEngineForScriptAttachmentTest();
    const engine = Object.create(Engine.prototype);
    const asset = {};
    engine.guiManager = { asset, widgetLogicRevision: 1 };
    engine.widgetLogicRuntimeByKey = new Map();
    let descriptorCollections = 0;
    engine._collectWidgetLogicRuntimeDescriptors = () => {
        descriptorCollections += 1;
        return [
            { key: 'visible-update', interfaceId: 'visible', widgetId: 'a', widget: {}, interfaceVisible: true, path: 'a.py', enabled: true, assetId: '', functionName: 'poll', executionMode: 'Update' },
            { key: 'hidden-update', interfaceId: 'hidden', widgetId: 'b', widget: {}, interfaceVisible: false, path: 'b.py', enabled: true, assetId: '', functionName: 'poll', executionMode: 'Update' },
            { key: 'visible-click', interfaceId: 'visible', widgetId: 'c', widget: {}, interfaceVisible: true, path: 'c.py', enabled: true, assetId: '', functionName: 'click', executionMode: 'On Click' },
            { key: 'visible-full-script', interfaceId: 'visible', widgetId: 'd', widget: {}, interfaceVisible: true, path: 'd.py', enabled: true, assetId: '', functionName: '', executionMode: 'Start' }
        ];
    };
    engine._createWidgetLogicHost = () => ({ scripts: [] });
    engine._refreshWidgetLogicHost = (host) => host;

    const firstEntries = engine._syncWidgetLogicRuntimes();
    const cachedEntries = engine._syncWidgetLogicRuntimes();
    assert.equal(firstEntries, cachedEntries);
    assert.equal(descriptorCollections, 1);
    assert.deepEqual(
        engine._getWidgetUpdateLogicRuntimeEntries().map((entry) => entry.key),
        ['visible-update', 'visible-full-script']
    );
    assert.deepEqual(
        engine._getWidgetFixedUpdateLogicRuntimeEntries().map((entry) => entry.key),
        ['visible-full-script']
    );

    engine.guiManager.widgetLogicRevision += 1;
    engine._syncWidgetLogicRuntimes();
    assert.equal(descriptorCollections, 2);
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
    assert.match(objectInspector, /onchange="uiToggleScript\('\$\{obj\.uuid\}', '\$\{script\.path\.replace/);
    assert.match(objectInspector, /\$\{scriptIndex\}\)"/);
    assert.match(objectInspector, /SCRIPT_EXECUTION_MODES\.START/);
    assert.match(objectInspector, /SCRIPT_EXECUTION_MODES\.UPDATE/);
    assert.match(widgetInspector, /SCRIPT_EXECUTION_MODES\.ON_CLICK/);
    assert.match(widgetInspector, /openWidgetPythonScriptPickerForWidget/);
    assert.match(widgetInspector, /\['js', 'py'\]/);
    assert.match(guiAsset, /extension !== 'py'/);
    assert.match(guiAsset, /functionName:/);
    assert.match(guiAsset, /executionMode:/);
});

test('LogicAPI exposes dialogue loading and positional script function calls', async () => {
    const { LogicAPI } = await loadLogicAPIForScriptAttachmentTest();
    const dialogue = { format: 'EDGE_DIALOGUE', sheets: [{ name: 'Start' }] };
    const calls = [];
    const logic = Object.create(LogicAPI.prototype);
    logic.engine = {
        async loadDialogueAsset(path) {
            calls.push(['load', path]);
            return dialogue;
        },
        async callProjectScriptFunction(path, name, target, ...args) {
            calls.push(['call', path, name, target, ...args]);
            return 'called';
        }
    };
    logic._preparePythonVariableValue = (value, type) => {
        calls.push(['convert', type]);
        return value;
    };

    assert.equal(await logic.loadDialogue('intro.dialogue'), dialogue);
    assert.equal(
        await logic.callScriptFunction('scripts/quests.py', 'start_quest', null, 'intro', 100),
        'called'
    );
    assert.deepEqual(calls, [
        ['load', 'intro.dialogue'],
        ['convert', 'JSON'],
        ['call', 'scripts/quests.py', 'start_quest', null, 'intro', 100]
    ]);
});

test('Engine calls a loaded Python script function with positional arguments and its host context', async () => {
    const { Engine } = await loadEngineForScriptAttachmentTest();
    const engine = Object.create(Engine.prototype);
    const host = { name: 'Global Scripts' };
    const calls = [];
    const script = {
        path: 'scripts/quests.py',
        enabled: true,
        instance: {
            start_quest(questId, reward) {
                calls.push([this, questId, reward]);
                return `${questId}:${reward}`;
            }
        }
    };
    engine.absolutizePath = (value) => `C:/Project/${String(value).replace(/^C:\/Project\//i, '')}`;
    engine.globalScriptHost = host;
    engine.globalScriptRuntimes = [script];
    engine.logic = { _activeScriptOwner: null };

    const result = await engine.callProjectScriptFunction(
        'scripts/quests.py',
        'start_quest',
        null,
        'intro',
        100
    );

    assert.equal(result, 'intro:100');
    assert.deepEqual(calls, [[host, 'intro', 100]]);
    assert.equal(engine.logic._activeScriptOwner, null);
});

test('Engine restores script context while an API-called async function is pending', async () => {
    const { Engine } = await loadEngineForScriptAttachmentTest();
    const engine = Object.create(Engine.prototype);
    const host = { name: 'Global Scripts' };
    let finish;
    engine.absolutizePath = (value) => `C:/Project/${value}`;
    engine.globalScriptHost = host;
    engine.globalScriptRuntimes = [{
        path: 'scripts/async.py',
        enabled: true,
        instance: {
            wait() {
                return new Promise((resolve) => { finish = resolve; });
            }
        }
    }];
    engine.logic = { _activeScriptOwner: null };

    const pending = engine.callProjectScriptFunction('scripts/async.py', 'wait');
    assert.equal(engine.logic._activeScriptOwner, null);
    finish('done');
    assert.equal(await pending, 'done');
});

test('Engine loads and validates .dialogue assets', async () => {
    const { Engine } = await loadEngineForScriptAttachmentTest();
    const engine = Object.create(Engine.prototype);
    const originalFetch = global.fetch;
    engine.absolutizePath = (value) => `C:/Project/${value}`;
    let requestedUrl = '';
    global.fetch = async (url) => {
        requestedUrl = String(url);
        return ({
        ok: true,
        async text() {
            return JSON.stringify({ format: 'EDGE_DIALOGUE', sheets: [{ name: 'Start' }] });
        }
        });
    };

    try {
        const dialogue = await engine.loadDialogueAsset('intro.dialogue');
        assert.equal(dialogue.format, 'EDGE_DIALOGUE');
        assert.equal(dialogue.sheets[0].name, 'Start');
        assert.equal(
            decodeURIComponent(requestedUrl.split('path=')[1]),
            'C:/Project/others/intro.dialogue'
        );

        await engine.loadDialogueAsset('npcs/merchant.dialogue');
        assert.equal(
            decodeURIComponent(requestedUrl.split('path=')[1]),
            'C:/Project/others/npcs/merchant.dialogue'
        );
        await assert.rejects(() => engine.loadDialogueAsset('intro.json'), /\.dialogue extension/);
        await assert.rejects(() => engine.loadDialogueAsset('../intro.dialogue'), /stay inside/);
    } finally {
        global.fetch = originalFetch;
    }
});
