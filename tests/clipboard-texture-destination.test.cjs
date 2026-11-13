const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('clipboard image paste routes other categories to Textures and keeps texture subfolders', async () => {
    const folders = await loadEsmModuleFromRepo('engine/editor/assets/AssetProtectedFolders.js');
    const source = fs.readFileSync(path.join(__dirname, '../engine/editor/assets/AssetDirectoryController.js'), 'utf8');
    const body = source.slice(source.indexOf('export function createAssetDirectoryController'))
        .replace('export function createAssetDirectoryController', 'function createAssetDirectoryController');
    const createAssetDirectoryController = vm.runInNewContext(
        `${body}\ncreateAssetDirectoryController`,
        { ...folders, THREE: {}, setEditorContextValue() {}, console, Blob, Set, Map }
    );
    const savedPaths = [];
    const selectedPaths = [];
    const windowRef = {
        projectRoot: 'C:/project',
        EDGEHost: { readClipboardImagePngDataUrl: () => 'data:image/png;base64,cG5n' },
        async fetch(url) {
            if (url.startsWith('data:')) return { ok: true, blob: async () => new Blob(['png'], { type: 'image/png' }) };
            if (url.startsWith('/fs/list?')) return { ok: true, json: async () => ({ items: [] }) };
            if (url.startsWith('/api/save_binary?')) {
                savedPaths.push(decodeURIComponent(url.split('path=')[1]));
                return { ok: true };
            }
            throw new Error(`Unexpected request: ${url}`);
        }
    };
    const controller = createAssetDirectoryController({
        windowRef,
        documentRef: { getElementById: () => null },
        selectFile: (filePath) => selectedPaths.push(filePath)
    });

    assert.equal((await controller.pasteClipboardTexture('C:/project/sounds')).saved, true);
    assert.equal((await controller.pasteClipboardTexture('C:/project/textures/UI')).saved, true);
    assert.deepEqual(savedPaths, [
        'C:/project/textures/New Texture.png',
        'C:/project/textures/UI/New Texture.png'
    ]);
    assert.deepEqual(selectedPaths, savedPaths);
});
