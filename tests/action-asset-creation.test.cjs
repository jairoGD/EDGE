const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('Action asset creation saves a target-neutral empty clip and opens the editor', async () => {
    const { createProjectAssetCreationController } = await loadEsmModuleFromRepo('engine/editor/project/ProjectAssetCreationController.js');
    const savedRequests = [];
    const openedPanels = [];
    const loadedActions = [];
    const loadedDirectories = [];
    const windowRef = {
        projectRoot: 'C:/Project',
        EditorModal: { prompt: async () => 'Movement' },
        fetch: async (url, options) => {
            savedRequests.push({ url, options });
            return { ok: true, text: async () => '' };
        },
        layoutMgr: {
            openPanel: (...args) => openedPanels.push(args)
        },
        uiActionEditorLoad: (assetPath) => loadedActions.push(assetPath)
    };
    const controller = createProjectAssetCreationController({
        windowRef,
        THREE: { MathUtils: { generateUUID: () => 'action-uuid' } },
        loadDirectory: (directoryPath) => loadedDirectories.push(directoryPath),
        showToast: () => {}
    });

    assert.equal(await controller.uiAddAction('C:/Project/actions'), true);
    const requestBody = JSON.parse(savedRequests[0].options.body);
    const action = JSON.parse(requestBody.content);
    assert.equal(requestBody.path, 'C:/Project/actions/Movement.action');
    assert.deepEqual(action, {
        name: 'Movement',
        duration: 0,
        tracks: [],
        uuid: 'action-uuid',
        blendMode: 2500,
        userData: '{}'
    });
    assert.deepEqual(loadedDirectories, ['C:/Project/actions']);
    assert.deepEqual(openedPanels, [['actioneditor', {
        fixedTitle: 'Action Editor',
        openActionPath: 'C:/Project/actions/Movement.action'
    }]]);
    assert.deepEqual(loadedActions, ['C:/Project/actions/Movement.action']);
});

test('Asset Browser exposes New Action in the Actions category header and menu', () => {
    const source = fs.readFileSync(path.join(REPO_ROOT, 'engine/editor/assets/AssetDirectoryController.js'), 'utf8');

    assert.match(source, /actions:\s*\{\s*label: 'New Action'/);
    assert.match(source, /window\.uiAddAction && window\.uiAddAction/);
    assert.match(source, /normalizedCategory === 'actions'/);
    assert.match(source, /New Action Source/);
    assert.match(source, /uiAddActionSource/);
});

test('Action source creation saves an editable layered .actionsrc document', async () => {
    const { createProjectAssetCreationController } = await loadEsmModuleFromRepo('engine/editor/project/ProjectAssetCreationController.js');
    const savedRequests = [];
    const loadedActions = [];
    let uuidIndex = 0;
    const windowRef = {
        projectRoot: 'C:/Project',
        EditorModal: { prompt: async () => 'CinematicMove' },
        fetch: async (url, options) => {
            savedRequests.push({ url, options });
            return { ok: true, text: async () => '' };
        },
        layoutMgr: { openPanel: () => {} },
        uiActionEditorLoad: (assetPath) => loadedActions.push(assetPath)
    };
    const controller = createProjectAssetCreationController({
        windowRef,
        THREE: { MathUtils: { generateUUID: () => `uuid-${++uuidIndex}` } },
        loadDirectory: () => {},
        showToast: () => {}
    });

    assert.equal(await controller.uiAddActionSource('C:/Project/actions'), true);
    const requestBody = JSON.parse(savedRequests[0].options.body);
    const source = JSON.parse(requestBody.content);
    assert.equal(requestBody.path, 'C:/Project/actions/CinematicMove.actionsrc');
    assert.equal(source.assetType, 'edge-action-source');
    assert.equal(source.version, 1);
    assert.equal(source.layers.length, 1);
    assert.equal(source.layers[0].blocks[0].type, 'keyframes');
    assert.deepEqual(source.constraints, []);
    assert.deepEqual(loadedActions, ['C:/Project/actions/CinematicMove.actionsrc']);
});
