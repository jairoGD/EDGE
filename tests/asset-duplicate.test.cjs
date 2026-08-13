const assert = require('node:assert/strict');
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

function createKeyboardEvent() {
    const state = {
        prevented: false,
        stopped: false,
        stoppedImmediately: false
    };
    return {
        key: 'D',
        code: 'KeyD',
        shiftKey: true,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        repeat: false,
        timeStamp: 100,
        preventDefault() {
            state.prevented = true;
        },
        stopPropagation() {
            state.stopped = true;
        },
        stopImmediatePropagation() {
            state.stoppedImmediately = true;
        },
        state
    };
}

test('asset duplicate names use incrementing two-digit suffixes', async () => {
    const { allocateAssetDuplicateName } = await loadEsmModuleFromRepo('engine/editor/assets/AssetDuplicateNaming.js');

    assert.equal(allocateAssetDuplicateName('skin.png', ['skin.png']), 'skin01.png');
    assert.equal(allocateAssetDuplicateName('skin.png', ['skin.png', 'skin01.png']), 'skin02.png');
    assert.equal(allocateAssetDuplicateName('skin01.png', ['skin01.png', 'skin02.png']), 'skin03.png');
    assert.equal(allocateAssetDuplicateName('Character', ['Character', 'Character01'], true), 'Character02');
    assert.equal(allocateAssetDuplicateName('take_01.action', ['take_01.action']), 'take_02.action');
});

test('asset duplication copies multiple files and folders beside their sources', async () => {
    const { createAssetFileOperationsController } = await importRepoModule('engine/editor/assets/AssetFileOperationsController.js');
    const selectedPaths = [
        'C:/project/textures/skin.png',
        'C:/project/textures/Face'
    ];
    const copyRequests = [];
    const selectedAfterCopy = [];
    const loadCalls = [];
    const sidebarCalls = [];
    const toastCalls = [];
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
                return createJsonResponse({
                    items: [
                        { name: 'skin.png', isDir: false },
                        { name: 'skin01.png', isDir: false },
                        { name: 'Face', isDir: true },
                        { name: 'Face01', isDir: true }
                    ]
                });
            }
            if (url === '/api/copy') {
                copyRequests.push(JSON.parse(init.body));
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
        loadDirectory: async (path) => loadCalls.push(path),
        refreshAssetSidebar: () => sidebarCalls.push(true),
        selectFile: (...args) => selectedAfterCopy.push(args),
        showToast: (...args) => toastCalls.push(args)
    });

    const result = await controller.uiDuplicateFile(selectedPaths[0]);

    assert.deepEqual(copyRequests, [
        {
            sourcePath: 'C:/project/textures/skin.png',
            destinationPath: 'C:/project/textures/skin02.png',
            regenerateAssetUUIDs: true
        },
        {
            sourcePath: 'C:/project/textures/Face',
            destinationPath: 'C:/project/textures/Face02',
            regenerateAssetUUIDs: true
        }
    ]);
    assert.deepEqual(result.paths, [
        'C:/project/textures/skin02.png',
        'C:/project/textures/Face02'
    ]);
    assert.equal(result.errors.length, 0);
    assert.deepEqual(loadCalls, ['C:/project/textures']);
    assert.equal(sidebarCalls.length, 1);
    assert.deepEqual(selectedAfterCopy, [
        [null],
        ['C:/project/textures/skin02.png', false, false],
        ['C:/project/textures/Face02', true, false]
    ]);
    assert.deepEqual(toastCalls, [['Duplicated 2 item(s)', 'success']]);
});

test('asset context menu exposes Duplicate for multiple selected items', async () => {
    const { createAssetContextMenuController } = await importRepoModule('engine/editor/assets/AssetContextMenuController.js');
    const duplicateCalls = [];
    let menuItems = [];
    const windowRef = {
        projectRoot: 'C:/project',
        uiDuplicateFile(path) {
            duplicateCalls.push(path);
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
    const event = {
        preventDefault() {},
        stopPropagation() {}
    };

    controller.showFileContextMenu(event, 'C:/project/textures/a.png', 'a.png', false);
    const duplicateItem = menuItems.find((item) => item && item.label === 'Duplicate 2 Items');

    assert.ok(duplicateItem);
    duplicateItem.action();
    assert.deepEqual(duplicateCalls, ['C:/project/textures/a.png']);
});

test('Shift+D in Asset Browser is captured before object duplication', async () => {
    const { createEditorHotkeysController } = await loadEsmModuleFromRepo('engine/editor/input/EditorHotkeysController.js');
    const listeners = [];
    const duplicateAssetCalls = [];
    let duplicateObjectCount = 0;
    const windowRef = {
        THREE: {},
        uiDuplicateFile(path) {
            duplicateAssetCalls.push(path);
        },
        addEventListener(type, listener, capture = false) {
            listeners.push({ type, listener, capture: capture === true });
        },
        removeEventListener() {}
    };
    const documentRef = {
        activeElement: { tagName: 'BODY', isContentEditable: false },
        getElementById() {
            return null;
        }
    };
    class DuplicateObjectCommand {
        constructor() {
            duplicateObjectCount += 1;
        }
    }

    createEditorHotkeysController({
        windowRef,
        documentRef,
        THREE: {},
        getLayoutManager: () => ({ hoveredPanel: { type: 'files' } }),
        getSelectedFilePaths: () => ['C:/project/textures/a.png'],
        getSelectedObjectUUIDs: () => ['object-uuid'],
        getEngine: () => ({ gameObjects: [] }),
        getHistory: () => ({ execute() {} }),
        DuplicateObjectCommand
    });

    const captureListener = listeners.find((entry) => entry.type === 'keydown' && entry.capture);
    const event = createKeyboardEvent();
    captureListener.listener(event);

    assert.deepEqual(duplicateAssetCalls, ['C:/project/textures/a.png']);
    assert.equal(duplicateObjectCount, 0);
    assert.equal(event.state.prevented, true);
    assert.equal(event.state.stopped, true);
    assert.equal(event.state.stoppedImmediately, true);
});
