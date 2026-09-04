const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('reimport target keeps the exact model or action project path', async () => {
    const {
        getReimportAssetTarget,
        getReimportOutputAssetPath
    } = await loadEsmModuleFromRepo('engine/editor/project/ProjectImportController.js');

    const modelTarget = getReimportAssetTarget(
        'C:\\project\\models\\foliage\\Oak Tree.model',
        'C:\\project'
    );
    assert.deepEqual(modelTarget, {
        assetType: 'model',
        assetStem: 'Oak Tree',
        assetPrefix: 'Oak_Tree',
        absolutePath: 'C:/project/models/foliage/Oak Tree.model',
        projectRelativePath: 'models/foliage/Oak Tree.model',
        assetSubfolder: 'foliage'
    });
    assert.equal(
        getReimportOutputAssetPath(modelTarget, 'model', 'models/Other.model'),
        'models/foliage/Oak Tree.model'
    );

    const actionTarget = getReimportAssetTarget(
        'C:/project/actions/characters/Hero_Run.action',
        'C:/project/'
    );
    assert.equal(actionTarget.assetType, 'action');
    assert.equal(actionTarget.projectRelativePath, 'actions/characters/Hero_Run.action');
    assert.equal(
        getReimportOutputAssetPath(actionTarget, 'action', 'actions/New_Run.action'),
        'actions/characters/Hero_Run.action'
    );
    assert.equal(
        getReimportOutputAssetPath(actionTarget, 'model', 'models/Hero_Run.model'),
        'models/Hero_Run.model'
    );
});

test('reimport rejects assets outside their managed project categories', async () => {
    const { getReimportAssetTarget } = await loadEsmModuleFromRepo(
        'engine/editor/project/ProjectImportController.js'
    );

    assert.equal(getReimportAssetTarget('C:/other/models/tree.model', 'C:/project'), null);
    assert.equal(getReimportAssetTarget('C:/project/textures/tree.model', 'C:/project'), null);
    assert.equal(getReimportAssetTarget('C:/project/models/walk.action', 'C:/project'), null);
    assert.equal(getReimportAssetTarget('C:/project/actions/walk.json', 'C:/project'), null);
});

test('action reimport selects the clip matching the target asset name', async () => {
    const { findReimportAnimationIndex } = await loadEsmModuleFromRepo(
        'engine/editor/project/ProjectImportController.js'
    );

    assert.equal(findReimportAnimationIndex(['Idle', 'Run', 'Jump'], 'Hero_Run'), 1);
    assert.equal(findReimportAnimationIndex(['Idle', 'Run'], 'Run'), 1);
    assert.equal(findReimportAnimationIndex(['Idle', 'Walk'], 'Hero_Attack'), 0);
    assert.equal(findReimportAnimationIndex([], 'Hero_Run'), -1);
});

test('asset context menu exposes Reimport only for one model or action file', async () => {
    const { createAssetContextMenuController } = await loadEsmModuleFromRepo(
        'engine/editor/assets/AssetContextMenuController.js'
    );

    const reimportCalls = [];
    let menuItems = [];
    const windowRef = {
        projectRoot: 'C:/project',
        uiReimportAsset(path) {
            reimportCalls.push(path);
        }
    };
    const controller = createAssetContextMenuController({
        windowRef,
        normalizePath: (value) => String(value || '').replace(/\\/g, '/'),
        getSelectedFilePaths: () => ['C:/project/models/tree.model'],
        getProjectRoot: () => 'C:/project',
        showContextMenu(_event, items) {
            menuItems = items;
        }
    });
    const event = { preventDefault() {}, stopPropagation() {} };

    controller.showFileContextMenu(event, 'C:/project/models/tree.model', 'tree.MODEL', false);
    const reimportItem = menuItems.find((item) => item?.label === 'Reimport');
    assert.ok(reimportItem);
    reimportItem.action();
    assert.deepEqual(reimportCalls, ['C:/project/models/tree.model']);

    menuItems = [];
    controller.showFileContextMenu(event, 'C:/project/actions/Run.action', 'Run.action', false);
    const actionReimportItem = menuItems.find((item) => item?.label === 'Reimport');
    assert.ok(actionReimportItem);
    actionReimportItem.action();
    assert.deepEqual(reimportCalls, [
        'C:/project/models/tree.model',
        'C:/project/actions/Run.action'
    ]);

    menuItems = [];
    controller.showFileContextMenu(event, 'C:/project/models', 'models', true);
    assert.equal(menuItems.some((item) => item?.label === 'Reimport'), false);
});

test('reimport opens the engine picker for one GLB or FBX source', async () => {
    const { createProjectImportController } = await loadEsmModuleFromRepo(
        'engine/editor/project/ProjectImportController.js'
    );

    const pickerCalls = [];
    const windowRef = { projectRoot: 'C:/project' };
    const controller = createProjectImportController({
        windowRef,
        documentRef: {},
        getProjectRoot: () => 'C:/project',
        normalizePath: (value) => String(value || '').replace(/\\/g, '/'),
        showPicker(...args) {
            pickerCalls.push(args);
        }
    });

    controller.uiReimportAsset('C:/project/actions/Hero_Run.action');
    assert.equal(pickerCalls.length, 1);
    assert.deepEqual(pickerCalls[0][3], ['.glb', '.fbx']);
    assert.deepEqual(pickerCalls[0][4], { multiSelect: false, confirmLabel: 'Reimport' });
    assert.equal(typeof pickerCalls[0][2], 'function');
});
