const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('Delete Hierarchy deletes the selected assets as a batch and exits removed folders', async () => {
    const { createAssetHierarchyDeleteController } = await loadEsmModuleFromRepo('engine/editor/assets/AssetHierarchyDeleteController.js');
    const calls = [];
    const loaded = [];
    const toasts = [];
    let dialog;
    const windowRef = {
        projectRoot: 'C:/Projects/Game',
        fetch: async (url, options) => {
            calls.push({ url, body: JSON.parse(options.body) });
            if (url.endsWith('/preview')) {
                return {
                    ok: true, status: 200, headers: { get: () => 'application/json' },
                    json: async () => ({
                        root: 'models/characters/hero/hero.model',
                        assets: ['materials/hero/body.mat', 'models/characters/hero/hero.model', 'textures/hero.png'],
                        missing: []
                    })
                };
            }
            return { ok: true, status: 200, json: async () => ({
                deleted: ['materials/hero/body.mat', 'models/characters/hero/hero.model'],
                failed: [],
                removedFolders: ['materials/hero', 'models/characters/hero', 'models/characters'],
                failedFolders: []
            }) };
        },
        showToast: (...args) => toasts.push(args),
        refreshAssetSidebar() {},
        selectFile() {},
        loadDirectory: async (path) => loaded.push(path)
    };
    const documentRef = { getElementById: () => ({ dataset: { currentPath: 'C:\\Projects\\Game\\models\\characters\\hero' } }) };
    const controller = createAssetHierarchyDeleteController(windowRef, documentRef, {
        showDialog(_document, options) { dialog = options; }
    });
    await controller.deleteHierarchy('C:/Projects/Game/models/characters/hero/hero.model');
    assert.equal(dialog.root, 'models/characters/hero/hero.model');
    assert.deepEqual(dialog.assets, ['materials/hero/body.mat', 'models/characters/hero/hero.model', 'textures/hero.png']);
    assert.equal(dialog.inputMappingCount, undefined);
    await dialog.onConfirm(['models/characters/hero/hero.model', 'materials/hero/body.mat']);
    assert.deepEqual(calls.map(({ url }) => url), [
        '/api/asset_hierarchy/preview', '/api/asset_hierarchy/delete'
    ]);
    assert.deepEqual(calls.slice(1).map(({ body }) => body), [
        { projectRoot: 'C:/Projects/Game', selectedPaths: ['materials/hero/body.mat', 'models/characters/hero/hero.model'] }
    ]);
    assert.deepEqual(loaded, ['C:/Projects/Game/models']);
    assert.deepEqual(toasts, [['Deleted 2 files and 3 empty folders.', 'success']]);
});
