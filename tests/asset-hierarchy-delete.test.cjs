const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('Delete Hierarchy previews dependencies and removes selected files without Input Mappings', async () => {
    const { createAssetHierarchyDeleteController } = await loadEsmModuleFromRepo('engine/editor/assets/AssetHierarchyDeleteController.js');
    const calls = [];
    let dialog;
    const windowRef = {
        projectRoot: 'C:/Projects/Game',
        fetch: async (url, options) => {
            calls.push({ url, body: JSON.parse(options.body) });
            if (url.endsWith('/preview')) {
                return {
                    ok: true, status: 200, headers: { get: () => 'application/json' },
                    json: async () => ({
                        root: 'prefabs/hero.prefab',
                        assets: ['actions/idle.action', 'prefabs/hero.prefab', 'textures/hero.png'],
                        missing: []
                    })
                };
            }
            return { ok: true, status: 200 };
        },
        showToast() {},
        refreshAssetSidebar() {},
        selectFile() {},
        loadDirectory: async () => {}
    };
    const documentRef = { getElementById: () => ({ dataset: { currentPath: 'C:/Projects/Game/prefabs' } }) };
    const controller = createAssetHierarchyDeleteController(windowRef, documentRef, {
        showDialog(_document, options) { dialog = options; }
    });
    await controller.deleteHierarchy('C:/Projects/Game/prefabs/hero.prefab');
    assert.equal(dialog.root, 'prefabs/hero.prefab');
    assert.deepEqual(dialog.assets, ['actions/idle.action', 'prefabs/hero.prefab', 'textures/hero.png']);
    assert.equal(dialog.inputMappingCount, undefined);
    await dialog.onConfirm(['prefabs/hero.prefab', 'actions/idle.action']);
    assert.deepEqual(calls.map(({ url }) => url), [
        '/api/asset_hierarchy/preview', '/api/delete', '/api/delete'
    ]);
    assert.deepEqual(calls.slice(1).map(({ body }) => body.path), [
        'C:/Projects/Game/actions/idle.action', 'C:/Projects/Game/prefabs/hero.prefab'
    ]);
});
