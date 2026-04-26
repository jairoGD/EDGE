const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('AssetProtectedFolders normalizes paths and resolves category roots', async () => {
    const mod = await loadEsmModuleFromRepo('engine/editor/assets/AssetProtectedFolders.js');
    const root = 'C:\\Proj\\Game';

    assert.equal(mod.normalizeAssetPath('C:\\Proj\\Game\\textures\\grass.png'), 'C:/Proj/Game/textures/grass.png');
    assert.equal(mod.getAssetProjectRoot({ projectRoot: root }), 'C:/Proj/Game');
    assert.equal(mod.getProjectAssetCategoryPath(root, 'textures'), 'C:/Proj/Game/textures');
    assert.equal(mod.getProjectAssetCategoryPath(root, 'invalid'), '');
});

test('AssetProtectedFolders validates category-safe transfers', async () => {
    const mod = await loadEsmModuleFromRepo('engine/editor/assets/AssetProtectedFolders.js');
    const root = '/project';

    assert.equal(
        mod.canTransferAssetPathToCategory('/project/textures/a.png', '/project/textures/sub', root),
        true
    );
    assert.equal(
        mod.canTransferAssetPathToCategory('/project/textures/a.png', '/project/models/sub', root),
        false
    );

    const split = mod.splitCompatibleAssetPaths(
        ['/project/textures/a.png', '/project/models/tree.model', '/project/textures/b.png'],
        '/project/textures',
        root
    );

    assert.deepEqual(split.compatiblePaths, ['/project/textures/a.png', '/project/textures/b.png']);
    assert.deepEqual(split.incompatiblePaths, ['/project/models/tree.model']);
    assert.equal(split.targetCategory, 'textures');
});

test('AssetProtectedFolders protects required root folders', async () => {
    const mod = await loadEsmModuleFromRepo('engine/editor/assets/AssetProtectedFolders.js');
    const root = '/project';

    assert.equal(mod.isRequiredProjectRootFolder('/project/textures', root), true);
    assert.equal(mod.isRequiredProjectRootFolder('/project/textures/sub', root), false);
    assert.equal(mod.isRequiredProjectRootFolder('/other/textures', root), false);

    const filtered = mod.filterRequiredProjectRootFolders(
        ['/project/textures', '/project/custom', '/project/models'],
        root
    );

    assert.deepEqual(filtered.protectedPaths, ['/project/textures', '/project/models']);
    assert.deepEqual(filtered.editablePaths, ['/project/custom']);
});
