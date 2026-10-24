const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

function importRepoModule(relativePath) {
    const moduleUrl = pathToFileURL(path.join(REPO_ROOT, relativePath)).href;
    return import(`${moduleUrl}?test=${Date.now()}-${Math.random()}`);
}

function createJsonResponse(payload, ok = true) {
    return {
        ok,
        async json() {
            return payload;
        },
        async text() {
            return ok ? '' : String(payload && payload.error || payload || 'Request failed');
        }
    };
}

test('Batch Rename find/replace preserves extensions and folder names', async () => {
    const { createAssetBatchRenamePlans } = await loadEsmModuleFromRepo('engine/editor/assets/AssetBatchRename.js');
    const plans = createAssetBatchRenamePlans([
        { path: 'C:/project/actions/Hero_idle.action', isDirectory: false },
        { path: 'C:/project/textures/Hero_face.png', isDirectory: false },
        { path: 'C:/project/models/HeroParts', isDirectory: true }
    ], {
        operation: 'findReplace',
        find: 'Hero',
        replace: 'Male'
    });

    assert.deepEqual(plans.map((plan) => plan.newName), [
        'Male_idle.action',
        'Male_face.png',
        'MaleParts'
    ]);
});

test('Batch Rename Set Name enumerates every selected item', async () => {
    const { createAssetBatchRenamePlans } = await loadEsmModuleFromRepo('engine/editor/assets/AssetBatchRename.js');
    const plans = createAssetBatchRenamePlans([
        { path: 'C:/project/textures/a.png', isDirectory: false },
        { path: 'C:/project/textures/b.jpg', isDirectory: false },
        { path: 'C:/project/textures/Icons', isDirectory: true }
    ], {
        operation: 'setName',
        name: 'Outfit'
    });

    assert.deepEqual(plans.map((plan) => plan.newName), [
        'Outfit 01.png',
        'Outfit 02.jpg',
        'Outfit 03'
    ]);
});

test('Batch Rename preserves the terrain model compound extension', async () => {
    const { createAssetBatchRenamePlans } = await loadEsmModuleFromRepo('engine/editor/assets/AssetBatchRename.js');
    const [plan] = createAssetBatchRenamePlans([
        { path: 'C:/project/models/World.terrain.model', isDirectory: false }
    ], {
        operation: 'findReplace',
        find: 'World',
        replace: 'Island'
    });

    assert.equal(plan.newName, 'Island.terrain.model');
    assert.equal(plan.extension, '.terrain.model');
});

test('Asset context menu places Batch Rename below Rename for multiple selection', async () => {
    const { createAssetContextMenuController } = await importRepoModule('engine/editor/assets/AssetContextMenuController.js');
    const calls = [];
    let menuItems = [];
    const windowRef = {
        projectRoot: 'C:/project',
        uiRenameFile(pathValue) {
            calls.push(['rename', pathValue]);
        },
        uiBatchRenameFiles(pathValue) {
            calls.push(['batch', pathValue]);
        }
    };
    const controller = createAssetContextMenuController({
        windowRef,
        normalizePath: (value) => String(value || '').replace(/\\/g, '/'),
        getSelectedFilePaths: () => [
            'C:/project/textures/a.png',
            'C:/project/textures/b.png'
        ],
        getProjectRoot: () => 'C:/project',
        showContextMenu(_event, items) {
            menuItems = items;
        }
    });

    controller.showFileContextMenu({
        preventDefault() {},
        stopPropagation() {}
    }, 'C:/project/textures/a.png', 'a.png', false);

    const renameIndex = menuItems.findIndex((item) => item && item.label === 'Rename');
    const batchIndex = menuItems.findIndex((item) => item && item.label === 'Batch Rename');
    assert.equal(batchIndex, renameIndex + 1);
    menuItems[batchIndex].action();
    assert.deepEqual(calls, [['batch', 'C:/project/textures/a.png']]);
});

test('Asset Batch Rename stages selected files before applying enumerated names', async () => {
    const { createAssetFileOperationsController } = await importRepoModule('engine/editor/assets/AssetFileOperationsController.js');
    const selectedPaths = [
        'C:/project/textures/a.png',
        'C:/project/textures/b.png'
    ];
    const renameRequests = [];
    const selectedAfterRename = [];
    const loadCalls = [];
    const toastCalls = [];
    const listRequestOptions = [];
    let sidebarRefreshFinished = false;
    const browserElement = { dataset: { currentPath: 'C:/project/textures' } };
    const documentRef = {
        getElementById(id) {
            return id === 'browser-content' ? browserElement : null;
        },
        querySelector() {
            return null;
        }
    };
    const windowRef = {
        projectRoot: 'C:/project',
        async fetch(url, init = {}) {
            if (String(url).startsWith('/fs/list?path=')) {
                listRequestOptions.push(init);
                return createJsonResponse({
                    items: [
                        { name: 'a.png', isDir: false },
                        { name: 'b.png', isDir: false }
                    ]
                });
            }
            if (url === '/api/rename') {
                renameRequests.push(JSON.parse(init.body));
                return createJsonResponse({ status: 'success' });
            }
            return createJsonResponse({ error: 'Unexpected request' }, false);
        }
    };

    const controller = createAssetFileOperationsController({
        windowRef,
        documentRef,
        normalizePath: (value) => String(value || '').replace(/\\/g, '/'),
        getSelectedFilePaths: () => selectedPaths,
        getProjectRoot: () => 'C:/project',
        showBatchRenameDialog: async () => ({ operation: 'setName', name: 'Icon' }),
        loadDirectory: async (pathValue) => loadCalls.push(pathValue),
        async refreshAssetSidebar() {
            await Promise.resolve();
            sidebarRefreshFinished = true;
        },
        selectFile: (...args) => selectedAfterRename.push(args),
        showToast: (...args) => toastCalls.push(args)
    });

    const result = await controller.uiBatchRenameFiles(selectedPaths[0]);

    assert.equal(renameRequests.length, 4);
    assert.deepEqual(renameRequests.slice(0, 2).map((request) => request.oldPath), selectedPaths);
    assert.match(renameRequests[0].newPath, /\/\.edge-batch-rename-/);
    assert.match(renameRequests[1].newPath, /\/\.edge-batch-rename-/);
    assert.deepEqual(renameRequests.slice(2).map((request) => request.newPath), [
        'C:/project/textures/Icon 01.png',
        'C:/project/textures/Icon 02.png'
    ]);
    assert.deepEqual(result.paths, [
        'C:/project/textures/Icon 01.png',
        'C:/project/textures/Icon 02.png'
    ]);
    assert.deepEqual(loadCalls, ['C:/project/textures']);
    assert.equal(listRequestOptions.every((options) => options.cache === 'no-store'), true);
    assert.equal(sidebarRefreshFinished, true);
    assert.deepEqual(selectedAfterRename, [
        [null],
        ['C:/project/textures/Icon 01.png', false, false],
        ['C:/project/textures/Icon 02.png', true, false]
    ]);
    assert.deepEqual(toastCalls, [['Renamed 2 item(s)', 'success']]);
});

test('Asset Browser directory reload bypasses cached filesystem listings', () => {
    const source = fs.readFileSync(
        path.join(REPO_ROOT, 'engine/editor/assets/AssetDirectoryController.js'),
        'utf8'
    );

    assert.match(
        source,
        /fetch\('\/fs\/list\?path=' \+ encodeURIComponent\(normalizedPath\), \{\s*cache: 'no-store'\s*\}\)/
    );
});

test('renaming a terrain asset preserves its compound extension and live scene reference', async () => {
    const {
        createAssetFileOperationsController,
        remapAssetReferencePath
    } = await importRepoModule('engine/editor/assets/AssetFileOperationsController.js');
    const oldPath = 'C:/project/models/World.terrain.model';
    const terrain = { type: 'Terrain', terrainAssetPath: 'models/World.terrain.model' };
    const renameRequests = [];
    let dirtyCount = 0;
    let inspectorRefreshCount = 0;
    const windowRef = {
        projectRoot: 'C:/project',
        engineRef: { gameObjects: [terrain] },
        EditorModal: { prompt: async () => 'Renamed World' },
        relativizePath: (value) => String(value).replace(/^C:\/project\//i, ''),
        markSceneDirty: () => { dirtyCount += 1; },
        refreshInspector: () => { inspectorRefreshCount += 1; },
        async fetch(url, init = {}) {
            assert.equal(url, '/api/rename');
            renameRequests.push(JSON.parse(init.body));
            return createJsonResponse({ status: 'success' });
        }
    };
    const documentRef = {
        querySelector: () => null,
        getElementById: () => null
    };
    const controller = createAssetFileOperationsController({
        windowRef,
        documentRef,
        getProjectRoot: () => 'C:/project',
        getSelectedFilePath: () => oldPath,
        loadDirectory() {},
        selectFile() {}
    });

    await controller.uiRenameFile(oldPath);

    assert.deepEqual(renameRequests, [{
        oldPath,
        newPath: 'C:/project/models/Renamed World.terrain.model'
    }]);
    assert.equal(terrain.terrainAssetPath, 'models/Renamed World.terrain.model');
    assert.equal(dirtyCount, 1);
    assert.equal(inspectorRefreshCount, 1);
    assert.equal(
        remapAssetReferencePath('models/terrain/World.terrain.model', 'models/terrain', 'models/maps'),
        'models/maps/World.terrain.model'
    );
});

test('Asset Browser announces a successful Animator rename with its original and new paths', async () => {
    const { createAssetFileOperationsController } = await importRepoModule('engine/editor/assets/AssetFileOperationsController.js');
    const events = [];
    const windowRef = {
        projectRoot: 'C:/project',
        CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options.detail; } },
        dispatchEvent: (event) => events.push(event),
        EditorModal: { prompt: async () => 'Player' },
        fetch: async () => createJsonResponse({ status: 'success' })
    };
    const controller = createAssetFileOperationsController({
        windowRef,
        documentRef: { querySelector: () => null, getElementById: () => null },
        getProjectRoot: () => 'C:/project',
        loadDirectory() {},
        selectFile() {}
    });
    await controller.uiRenameFile('C:/project/actions/Hero.anmtr');
    assert.deepEqual(events.map((event) => [event.type, event.detail]), [[
        'edge-asset-renamed',
        { oldPath: 'C:/project/actions/Hero.anmtr', newPath: 'C:/project/actions/Player.anmtr' }
    ]]);
});
