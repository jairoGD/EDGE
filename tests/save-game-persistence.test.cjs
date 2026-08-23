const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

async function loadEngineForSaveGameTest() {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8');
    const sourceWithoutImports = source.replace(/^import[\s\S]*?;\s*/gm, '');
    const stubs = `
const THREE = {};
function createDefaultPostProcessConfig() { return {}; }
function getRuntimeConsoleBridge() { return null; }
function normalizeScriptFunctionName(value) { return String(value || '').trim(); }
function normalizeScriptExecutionMode() { return 'Start'; }
function resolveScriptAttachmentMethod() { return ''; }
const SCRIPT_EXECUTION_MODES = { START: 'Start', UPDATE: 'Update', ON_CLICK: 'On Click' };
`;
    return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(`${stubs}\n${sourceWithoutImports}`)}`);
}

function createStorage() {
    const values = new Map();
    return {
        values,
        getItem(key) {
            return values.has(key) ? values.get(key) : null;
        },
        setItem(key, value) {
            values.set(key, String(value));
        }
    };
}

function createEngineState(Engine) {
    const engine = Object.create(Engine.prototype);
    const player = {
        uuid: 'player-uuid',
        name: 'Player',
        vars: [
            { name: 'Health', type: 'Int', value: 80, saveEnabled: true },
            { name: 'Temporary', type: 'Int', value: 9, saveEnabled: false }
        ]
    };
    const slider = {
        id: 'volume-slider',
        name: 'Volume',
        logicName: 'volumeSlider',
        vars: [{ name: 'Value', type: 'Float', value: 0.4, saveEnabled: true }]
    };
    engine.projectRoot = '';
    engine.currentScenePath = '';
    engine.isPlaying = true;
    engine.globalLogicHost = {
        vars: [
            { name: 'Score', type: 'Int', value: 120, saveEnabled: true },
            { name: 'SessionOnly', type: 'String', value: 'skip', saveEnabled: false }
        ]
    };
    engine.gameObjects = [player];
    engine.guiManager = {
        asset: {
            interfaces: [{ id: 'hud-id', name: 'HUD', widgets: [slider] }]
        },
        bindingIndexRebuilds: 0,
        bindingApplications: 0,
        rebuildPropertyBindingIndex() {
            this.bindingIndexRebuilds += 1;
        },
        applyAllPropertyBindings() {
            this.bindingApplications += 1;
            slider.boundValue = slider.vars[0].value;
            return 1;
        }
    };
    engine.getGameObjectByUUID = (uuid) => uuid === player.uuid ? player : null;
    engine.getGameObjectByName = (name) => name === player.name ? player : null;
    engine.logicRunner = null;
    return { engine, player, slider };
}

test('saveGame browser backend persists savable globals, objects, and widget variables', async () => {
    const { Engine } = await loadEngineForSaveGameTest();
    const storage = createStorage();
    const previousStorage = globalThis.localStorage;
    const previousBuildConfig = globalThis.__EDGEBuildConfig;
    const previousDesktop = globalThis.edgeDesktop;
    const previousHost = globalThis.edgeHost;
    globalThis.localStorage = storage;
    globalThis.__EDGEBuildConfig = { gameName: 'Save Test' };
    delete globalThis.edgeDesktop;
    delete globalThis.edgeHost;

    try {
        const { engine, player, slider } = createEngineState(Engine);
        const saved = await engine.saveGame('profile', 2, 'browser');
        assert.equal(saved.ok, true);
        assert.equal(saved.backend, 'browser');
        assert.equal(saved.savedGlobals, 1);
        assert.equal(saved.savedObjects, 1);
        assert.equal(saved.savedWidgets, 1);

        const payload = JSON.parse(Array.from(storage.values.values())[0]);
        assert.equal(payload.version, 2);
        assert.deepEqual(payload.globals.map((entry) => entry.name), ['Score']);
        assert.deepEqual(payload.objects[0].vars.map((entry) => entry.name), ['Health']);
        assert.deepEqual(payload.widgets[0].vars.map((entry) => entry.name), ['Value']);

        engine.globalLogicHost.vars[0].value = 0;
        engine.globalLogicHost.vars[0].saveEnabled = false;
        player.vars[0].value = 1;
        slider.vars[0].value = 1;

        const loaded = await engine.loadGame('profile', 2, 'browser');
        assert.equal(loaded.appliedGlobals, 1);
        assert.equal(loaded.appliedObjects, 1);
        assert.equal(loaded.appliedWidgets, 1);
        assert.equal(loaded.appliedBindings, 1);
        assert.equal(engine.globalLogicHost.vars[0].value, 120);
        assert.equal(engine.globalLogicHost.vars[0].saveEnabled, true);
        assert.equal(player.vars[0].value, 80);
        assert.equal(slider.vars[0].value, 0.4);
        assert.equal(slider.boundValue, 0.4);
        assert.equal(engine.guiManager.bindingIndexRebuilds, 1);
        assert.equal(engine.guiManager.bindingApplications, 1);
    } finally {
        if (previousStorage === undefined) delete globalThis.localStorage;
        else globalThis.localStorage = previousStorage;
        if (previousBuildConfig === undefined) delete globalThis.__EDGEBuildConfig;
        else globalThis.__EDGEBuildConfig = previousBuildConfig;
        if (previousDesktop === undefined) delete globalThis.edgeDesktop;
        else globalThis.edgeDesktop = previousDesktop;
        if (previousHost === undefined) delete globalThis.edgeHost;
        else globalThis.edgeHost = previousHost;
    }
});

test('saveGame executable location falls back to persistent browser storage in web exports', async () => {
    const { Engine } = await loadEngineForSaveGameTest();
    const storage = createStorage();
    const previousStorage = globalThis.localStorage;
    const previousBuildConfig = globalThis.__EDGEBuildConfig;
    const previousDesktop = globalThis.edgeDesktop;
    const previousHost = globalThis.edgeHost;
    globalThis.localStorage = storage;
    globalThis.__EDGEBuildConfig = { gameName: 'Web Save Test' };
    delete globalThis.edgeDesktop;
    delete globalThis.edgeHost;

    try {
        const { engine } = createEngineState(Engine);
        const saved = await engine.saveGame('profile', 4, 'executable');
        assert.equal(saved.backend, 'browser');
        assert.equal(saved.location, 'browser');
        assert.match(saved.path, /^browser:\/\/EDGE_SAVE:Web_Save_Test:profile:4$/);

        engine.globalLogicHost.vars[0].value = 0;
        const loaded = await engine.loadGame('profile', 4, 'executable');
        assert.equal(loaded.backend, 'browser');
        assert.equal(loaded.location, 'browser');
        assert.equal(engine.globalLogicHost.vars[0].value, 120);
    } finally {
        if (previousStorage === undefined) delete globalThis.localStorage;
        else globalThis.localStorage = previousStorage;
        if (previousBuildConfig === undefined) delete globalThis.__EDGEBuildConfig;
        else globalThis.__EDGEBuildConfig = previousBuildConfig;
        if (previousDesktop === undefined) delete globalThis.edgeDesktop;
        else globalThis.edgeDesktop = previousDesktop;
        if (previousHost === undefined) delete globalThis.edgeHost;
        else globalThis.edgeHost = previousHost;
    }
});

test('loadGame keeps editor-configured global values isolated from Play runtime values', async () => {
    const { Engine } = await loadEngineForSaveGameTest();
    const storage = createStorage();
    const previousStorage = globalThis.localStorage;
    const previousBuildConfig = globalThis.__EDGEBuildConfig;
    const previousDesktop = globalThis.edgeDesktop;
    const previousHost = globalThis.edgeHost;
    const previousWindow = globalThis.window;
    globalThis.localStorage = storage;
    globalThis.__EDGEBuildConfig = { gameName: 'Runtime Isolation Test' };
    globalThis.window = {
        gcData: {
            globalVars: [
                { name: 'Score', type: 'Int', value: 0, saveEnabled: true },
                { name: 'Unlocked', type: 'Dictionary', value: {}, saveEnabled: true }
            ]
        }
    };
    delete globalThis.edgeDesktop;
    delete globalThis.edgeHost;

    try {
        const { engine } = createEngineState(Engine);
        engine.globalLogicHost.vars.push({
            name: 'Unlocked',
            type: 'Dictionary',
            value: { '6': true },
            saveEnabled: true
        });
        await engine.saveGame('profile', 7, 'executable');

        engine.globalLogicHost.vars[0].value = 0;
        engine.globalLogicHost.vars[2].value = {};
        const loaded = await engine.loadGame('profile', 7, 'executable');

        assert.equal(loaded.appliedGlobals, 2);
        assert.equal(engine.globalLogicHost.vars[0].value, 120);
        assert.deepEqual(engine.globalLogicHost.vars[2].value, { '6': true });
        assert.equal(globalThis.window.gcData.globalVars[0].value, 0);
        assert.deepEqual(globalThis.window.gcData.globalVars[1].value, {});
    } finally {
        if (previousStorage === undefined) delete globalThis.localStorage;
        else globalThis.localStorage = previousStorage;
        if (previousBuildConfig === undefined) delete globalThis.__EDGEBuildConfig;
        else globalThis.__EDGEBuildConfig = previousBuildConfig;
        if (previousDesktop === undefined) delete globalThis.edgeDesktop;
        else globalThis.edgeDesktop = previousDesktop;
        if (previousHost === undefined) delete globalThis.edgeHost;
        else globalThis.edgeHost = previousHost;
        if (previousWindow === undefined) delete globalThis.window;
        else globalThis.window = previousWindow;
    }
});

test('saveGame executable location uses the native desktop bridge', async () => {
    const { Engine } = await loadEngineForSaveGameTest();
    const previousDesktop = globalThis.edgeDesktop;
    const previousBuildConfig = globalThis.__EDGEBuildConfig;
    let writtenRequest = null;
    globalThis.__EDGEBuildConfig = { gameName: 'Native Save Test' };
    globalThis.edgeDesktop = {
        async writeSaveFile(request) {
            writtenRequest = request;
            return { ok: true, path: 'C:/Game/profile_0.save' };
        },
        async readSaveFile() {
            return { ok: true, path: 'C:/Game/profile_0.save', content: '{"version":2}' };
        }
    };

    try {
        const { engine } = createEngineState(Engine);
        const result = await engine.saveGame('profile', 0, 'executable');
        assert.equal(result.path, 'C:/Game/profile_0.save');
        assert.equal(result.backend, 'native');
        assert.equal(result.location, 'executable');
        assert.equal(writtenRequest.location, 'executable');
        assert.equal(writtenRequest.fileName, 'profile');
        assert.equal(writtenRequest.slot, 0);
        assert.equal(writtenRequest.namespace, 'Native Save Test');
        assert.match(writtenRequest.content, /"Score"/);
    } finally {
        if (previousDesktop === undefined) delete globalThis.edgeDesktop;
        else globalThis.edgeDesktop = previousDesktop;
        if (previousBuildConfig === undefined) delete globalThis.__EDGEBuildConfig;
        else globalThis.__EDGEBuildConfig = previousBuildConfig;
    }
});

test('desktop editor and exported Windows templates expose save-file bridges', async () => {
    const [editorMain, editorPreload, workflow, server] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'electron/main.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'electron/preload.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/project/ProjectWorkflowBootstrapController.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'server.py'), 'utf8')
    ]);

    assert.match(editorMain, /edge-host:write-save-file/);
    assert.match(editorMain, /edge-host:read-save-file/);
    assert.match(editorPreload, /writeSaveFile/);
    assert.match(editorPreload, /readSaveFile/);
    assert.match(workflow, /edge-game:write-save-file/);
    assert.match(workflow, /edge-game:read-save-file/);
    assert.match(server, /edge-game:write-save-file/);
    assert.match(server, /edge-game:read-save-file/);
});

test('Save Game logic node forwards location and custom directory', async () => {
    const { RuntimeInteractionNodeExecutionService } = await loadEsmModuleFromRepo(
        'engine/core/services/RuntimeInteractionNodeExecutionService.js'
    );
    const calls = [];
    const service = new RuntimeInteractionNodeExecutionService({
        async saveGame(...args) {
            calls.push(args);
            return { ok: true };
        }
    });
    const node = {
        type: 'EDGE-save-game',
        data: {
            fileName: 'profile',
            slot: 3,
            location: 'Custom',
            directory: 'D:/Saves'
        }
    };
    const followed = [];
    const runtime = {
        resolveData(targetNode, fieldId) {
            return targetNode.data[fieldId];
        },
        followExec(portId) {
            followed.push(portId);
        },
        emitLogicDiagnostic() {},
        describeNode() {
            return 'SAVE GAME';
        }
    };

    assert.deepEqual(service.handleNode(node, runtime), { handled: true, stop: true });
    await new Promise((resolve) => setTimeout(resolve, 0));

    assert.deepEqual(calls, [['profile', 3, 'Custom', 'D:/Saves']]);
    assert.equal(node.data.success, true);
    assert.deepEqual(followed, ['execOut']);
});

test('save-game API contracts and documentation expose ordered destination parameters', async () => {
    const [typeScriptStub, pythonStub, docs, nodeRegistry] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/scripting/api-system.md'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/logic/NodeRegistry.js'), 'utf8')
    ]);

    assert.match(typeScriptStub, /saveGame\(fileName\?: string, slot\?: number, location\?: EdgeSaveLocation, directory\?: string\)/);
    assert.match(pythonStub, /def saveGame\(self, fileName: str = \.\.\., slot: int = \.\.\., location: EdgeSaveLocation = \.\.\., directory: str = \.\.\.\)/);
    assert.match(typeScriptStub, /setGlobalVariableSaveEnabled/);
    assert.match(pythonStub, /setGlobalVariableSaveEnabled/);
    assert.doesNotMatch(typeScriptStub, /EdgeGlobalVariableOptions/);
    assert.doesNotMatch(pythonStub, /EdgeGlobalVariableOptions/);
    assert.match(docs, /same folder containing the exported executable|folder containing the exported executable|folder containing the exported \.exe/i);
    assert.match(docs, /'executable'/);
    assert.match(docs, /web export[\s\S]*browser storage/i);
    assert.match(docs, /reapplies all GUI Variable Bindings/i);
    assert.match(docs, /'custom'/);
    assert.match(nodeRegistry, /id: 'location'/);
    assert.match(nodeRegistry, /id: 'directory'/);
});
