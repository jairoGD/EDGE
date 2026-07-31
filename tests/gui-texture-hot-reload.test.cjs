const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('GUIManager refreshes a versioned subfolder texture and clears derived caches', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const texturePath = 'GUI/icons.png';
    const absolutePath = 'C:/project/GUI/icons.png';
    const versions = new Map();
    const engine = {
        projectRoot: 'C:/project',
        useInterfaceMipmaps: true,
        managedTextureVersionByPath: versions,
        absolutizePath(pathValue) {
            const normalized = String(pathValue || '').replace(/\\/g, '/');
            return /^[A-Za-z]:\//.test(normalized) ? normalized : `C:/project/${normalized.replace(/^\/+/, '')}`;
        },
        _getManagedTextureVersionByAbsolutePath(pathValue) {
            return Number(versions.get(String(pathValue).replace(/\\/g, '/'))) || 0;
        }
    };
    const manager = Object.create(GUIManager.prototype);
    manager.engine = engine;
    manager.projectRoot = engine.projectRoot;
    manager.useInterfaceMipmaps = true;
    manager.cursorState = { texturePath: '' };
    manager.buttonSpriteUrlCache = new Map();
    manager.textureDataUrlsByPath = new Map();
    manager.textureDataUrlPromises = new Map();
    manager.textureImagesByPath = new Map();
    manager.textureImagePromises = new Map();
    manager.nineSliceTextureUrlsByKey = new Map();
    manager.nineSliceTextureUrlPromises = new Map();
    manager.pixelatedTextureUrlsByKey = new Map();
    manager.pixelatedTextureUrlPromises = new Map();
    manager.pixelatedSpriteSheetUrlsByKey = new Map();
    manager.pixelatedSpriteSheetUrlPromises = new Map();
    manager.render = () => {};

    const firstUrl = manager.getButtonSpriteTextureUrl(texturePath);
    const oldNineSliceKey = manager.getNineSliceTextureCacheKey(texturePath, {}, { width: 64, height: 64 });
    const oldPixelatedKey = manager.getPixelatedTextureCacheKey(texturePath, { width: 64, height: 64 });
    manager.nineSliceTextureUrlsByKey.set(oldNineSliceKey, 'data:image/png;base64,old-nine-slice');
    manager.pixelatedTextureUrlsByKey.set(oldPixelatedKey, 'data:image/png;base64,old-pixelated');

    assert.doesNotMatch(firstUrl, /[?&]v=/);
    assert.equal(manager.buttonSpriteUrlCache.size, 1);

    versions.set(absolutePath, 42);
    assert.equal(manager.invalidateTextureAsset(absolutePath), true);
    const secondUrl = manager.getButtonSpriteTextureUrl(texturePath);

    assert.match(secondUrl, /[?&]v=42/);
    assert.notEqual(secondUrl, firstUrl);
    assert.equal(manager.nineSliceTextureUrlsByKey.has(oldNineSliceKey), false);
    assert.equal(manager.pixelatedTextureUrlsByKey.has(oldPixelatedKey), false);
});
