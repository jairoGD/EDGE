const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('Python template catalog exposes the state machine and character controller examples', async () => {
    const { getScriptTemplate, getScriptTemplates } = await loadEsmModuleFromRepo(
        'engine/editor/templates/ScriptTemplateCatalog.js'
    );
    const stateMachineTemplate = getScriptTemplate('python', 'state-machine');
    const characterControllerTemplate = getScriptTemplate('python', 'character-controller');

    assert.equal(getScriptTemplates('python').length, 2);
    assert.equal(stateMachineTemplate.filename, 'state_machine.py');
    assert.equal(stateMachineTemplate.sourcePath, 'engine/editor/templates/python/state_machine.py');
    assert.equal(characterControllerTemplate.filename, 'character_controller.py');
    assert.equal(
        characterControllerTemplate.sourcePath,
        'engine/editor/templates/python/character_controller.py'
    );

    const stateMachineSource = await fs.readFile(path.join(REPO_ROOT, stateMachineTemplate.sourcePath), 'utf8');
    assert.match(stateMachineSource, /def state_START\(\):/);
    assert.match(stateMachineSource, /state\.start\("START"\)/);
    assert.match(stateMachineSource, /state\.run\(\)/);

    const characterControllerSource = await fs.readFile(
        path.join(REPO_ROOT, characterControllerTemplate.sourcePath),
        'utf8'
    );
    assert.match(characterControllerSource, /set Type to "Character"/);
    assert.match(characterControllerSource, /from edge import gui, logic, self/);
    assert.match(characterControllerSource, /def start\(\):\s*\n\s+gui\.setCursorVisible\(False\)/);
    assert.match(characterControllerSource, /active_camera = logic\.getActiveCamera\(\)/);
    assert.match(characterControllerSource, /def game_camera\(\):/);
    assert.match(characterControllerSource, /if active_camera is None:/);
    assert.match(characterControllerSource, /print\("\[Character Controller\] Active scene camera not found\."\)/);
    assert.match(characterControllerSource, /logic\.playerCamera\(active_camera, self, \{/);
    assert.match(characterControllerSource, /"axisX": "mouseX"/);
    assert.match(characterControllerSource, /"axisY": "mouseY"/);
    assert.match(characterControllerSource, /"invY": False/);
    assert.match(characterControllerSource, /"baseDist": CAMERA_DISTANCE/);
    assert.match(characterControllerSource, /"yOffset": CAMERA_HEIGHT/);
    assert.match(characterControllerSource, /active_camera = game_camera\(\)/);
    assert.match(characterControllerSource, /self\.characterController\(\{/);
    assert.match(characterControllerSource, /"horizontal": "horizontal"/);
    assert.match(characterControllerSource, /"vertical": "vertical"/);
    assert.match(characterControllerSource, /"relativeBy": active_camera/);
    assert.doesNotMatch(characterControllerSource, /playAction/);
});

test('new projects create and enable the default Python global script', async () => {
    const { createProjectLifecycleController } = await loadEsmModuleFromRepo(
        'engine/editor/project/ProjectLifecycleController.js'
    );
    const globalScriptSource = await fs.readFile(
        path.join(REPO_ROOT, 'engine/editor/templates/python/global.py'),
        'utf8'
    );
    const saves = [];
    let chooseParentFolder = null;
    let gameControllerData = null;
    const windowRef = {
        fetch: async (url, options = {}) => {
            if (url === '/api/create_folder') return { ok: true, status: 200 };
            if (url === '/api/save') {
                saves.push(JSON.parse(options.body));
                return { ok: true, status: 200, json: async () => ({}) };
            }
            if (String(url).includes('engine%2Feditor%2Ftemplates%2Fpython%2Fglobal.py')) {
                return { ok: true, status: 200, text: async () => globalScriptSource };
            }
            if (String(url).includes('engine%2Feditor%2Ftemplates%2FmainScene.scene')) {
                return { ok: false, status: 404, text: async () => '' };
            }
            if (String(url).startsWith('/fs/read?path=')) {
                return { ok: true, status: 200, text: async () => '{}' };
            }
            throw new Error(`Unexpected request: ${url}`);
        }
    };
    const controller = createProjectLifecycleController({
        windowRef,
        showPicker: (_title, _root, callback) => { chooseParentFolder = callback; },
        getEditorModal: () => ({
            prompt: async () => 'Demo',
            alert: async () => true
        }),
        setGameControllerData: (data) => { gameControllerData = data; },
        getGameControllerData: () => gameControllerData,
        createProjectAssetHotReloadController: () => null,
        loadGameControllerData: async () => {},
        resetWorkspaceLayout: async () => {},
        resetLogicEditor: async () => {},
        loadScene: async () => {},
        ensureProjectGUIAsset: async () => {},
        reloadProjectGUIEditors: async () => {}
    });

    controller.uiNewProject();
    assert.equal(typeof chooseParentFolder, 'function');
    await chooseParentFolder('C:/Projects');

    const globalScriptSave = saves.find((entry) => entry.path === 'C:/Projects/Demo/scripts/global.py');
    const gameControllerSave = saves.find((entry) => entry.path === 'C:/Projects/Demo/gameController.json');
    assert.equal(globalScriptSave.content, globalScriptSource);
    assert.deepEqual(JSON.parse(gameControllerSave.content).globalScripts, [
        { path: 'scripts/global.py', enabled: true }
    ]);
    assert.match(globalScriptSource, /def start\(\):/);
    assert.match(globalScriptSource, /def update\(\):/);
});

test('Help menu exposes Templates and Python below Documentation', async () => {
    const html = await fs.readFile(path.join(REPO_ROOT, 'index.html'), 'utf8');
    const documentationIndex = html.indexOf('uiOpenDocumentation');
    const templatesIndex = html.indexOf('>Templates<', documentationIndex);
    const pythonIndex = html.indexOf('>Python<', templatesIndex);

    assert.ok(documentationIndex >= 0);
    assert.ok(templatesIndex > documentationIndex);
    assert.ok(pythonIndex > templatesIndex);
    assert.match(html, /id="help-python-templates-menu"/);
});

test('Python Help template creates and opens a compiled project script', async () => {
    const { createProjectAssetCreationController } = await loadEsmModuleFromRepo(
        'engine/editor/project/ProjectAssetCreationController.js'
    );
    const templateSource = 'from edge import state\n\ndef update():\n    state.run()\n';
    const requests = [];
    const openedPanels = [];
    const openedScripts = [];
    const loadedDirectories = [];
    const toasts = [];
    const windowRef = {
        fetch: async (url, options = {}) => {
            requests.push({ url, options });
            if (String(url).startsWith('/fs/read?path=engine%2Feditor%2Ftemplates')) {
                return { ok: true, status: 200, text: async () => templateSource };
            }
            if (String(url).startsWith('/fs/read?path=C%3A%2FProject%2Fscripts')) {
                return { ok: false, status: 404 };
            }
            if (url === '/api/save') {
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({ compilation: { status: 'compiled' } })
                };
            }
            throw new Error(`Unexpected request: ${url}`);
        },
        layoutMgr: { openPanel: (panel) => openedPanels.push(panel) },
        uiScriptEditorLoad: (scriptPath) => openedScripts.push(scriptPath),
        alert: (message) => { throw new Error(message); }
    };

    const controller = createProjectAssetCreationController({
        windowRef,
        THREE: {},
        getProjectRoot: () => 'C:/Project',
        loadDirectory: (directory) => loadedDirectories.push(directory),
        showToast: (...args) => toasts.push(args)
    });

    assert.equal(await controller.uiCreateScriptTemplate('python', 'state-machine'), true);
    const saveRequest = requests.find((request) => request.url === '/api/save');
    const savePayload = JSON.parse(saveRequest.options.body);
    assert.equal(savePayload.path, 'C:/Project/scripts/state_machine.py');
    assert.equal(savePayload.content, templateSource);
    assert.deepEqual(openedPanels, ['scripteditor']);
    assert.deepEqual(openedScripts, ['C:/Project/scripts/state_machine.py']);
    assert.deepEqual(loadedDirectories, ['C:/Project/scripts']);
    assert.match(toasts[0][0], /Template created: state_machine\.py/);
});
