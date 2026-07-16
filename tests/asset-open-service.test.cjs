const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function createStorage() {
    const values = new Map();
    return {
        getItem(key) { return values.get(key) || null; },
        setItem(key, value) { values.set(key, String(value)); }
    };
}

test('asset open service keeps editor choices local by asset extension', async () => {
    const mod = await loadEsmModuleFromRepo('engine/editor/assets/AssetOpenService.js');
    const windowRef = { localStorage: createStorage() };

    assert.equal(mod.getAssetOpenKind('C:/project/scripts/player.js'), 'script');
    assert.equal(mod.getAssetOpenKind('C:/project/textures/sky.mp4'), 'video');
    assert.equal(mod.getAssetOpenKind('C:/project/sounds/theme.ogg'), 'audio');
    assert.equal(mod.getAssetOpenKind('C:/project/models/tree.model'), '');
    assert.equal(mod.getAssetOpenExtension('C:/project/textures/first.png'), '.png');
    assert.equal(mod.setAssetOpenProgram(windowRef, 'C:\\project\\scripts\\player.js', 'C:\\Tools\\Code.exe'), true);
    assert.equal(mod.getAssetOpenProgram(windowRef, 'C:/project/scripts/player.js'), 'C:/Tools/Code.exe');
    assert.equal(mod.getAssetOpenProgram(windowRef, 'C:/project/scripts/enemy.js'), 'C:/Tools/Code.exe');
    assert.equal(mod.setAssetOpenProgram(windowRef, 'C:/project/scripts/enemy.js', ''), true);
    assert.equal(mod.getAssetOpenProgram(windowRef, 'C:/project/scripts/player.js'), '');
});

test('asset open service uses the system default unless a custom program is set', async () => {
    const mod = await loadEsmModuleFromRepo('engine/editor/assets/AssetOpenService.js');
    const calls = [];
    const windowRef = {
        localStorage: createStorage(),
        async fetch(url, options) {
            calls.push({ url, options: JSON.parse(options.body) });
            return { ok: true, json: async () => ({ openedWith: 'system-default' }) };
        }
    };

    const defaultResult = await mod.openAssetWithConfiguredProgram(windowRef, 'C:/project/textures/sky.png');
    assert.equal(defaultResult.ok, true);
    assert.deepEqual(calls[0], { url: '/api/open_asset', options: { path: 'C:/project/textures/sky.png', programPath: '' } });
    assert.equal(mod.setAssetOpenProgram(windowRef, 'C:/project/textures/sky.png', 'C:/Tools/Paint.exe'), true);
    const sharedProgramResult = await mod.openAssetWithConfiguredProgram(windowRef, 'C:/project/textures/diffuse.png');
    assert.equal(sharedProgramResult.ok, true);
    assert.deepEqual(calls[1], { url: '/api/open_asset', options: { path: 'C:/project/textures/diffuse.png', programPath: 'C:/Tools/Paint.exe' } });
    assert.equal((await mod.openAssetWithConfiguredProgram(windowRef, 'C:/project/scripts/player.js')).useBuiltInEditor, true);
});

test('asset open controls are wired through the inspector, browser, and server', async () => {
    const fs = require('node:fs/promises');
    const [inspectorSource, browserSource, serverSource] = await Promise.all([
        fs.readFile('engine/editor/inspector/FileInspectorController.js', 'utf8'),
        fs.readFile('engine/editor/assets/AssetDirectoryController.js', 'utf8'),
        fs.readFile('server.py', 'utf8')
    ]);

    assert.match(inspectorSource, /mountAssetOpenProgramPicker\(contentDiv, selectedFilePath, 'script'\)/);
    assert.match(inspectorSource, /mountAssetOpenProgramPicker\(contentDiv, selectedFilePath, 'texture'\)/);
    assert.match(inspectorSource, /mountAssetOpenProgramPicker\(contentDiv, selectedFilePath, 'audio'\)/);
    assert.match(inspectorSource, /renderVideoFileInspector/);
    assert.match(browserSource, /openAssetWithConfiguredProgram\(windowRef, filePath\)/);
    assert.match(serverSource, /\/api\/open_asset/);
    assert.match(serverSource, /os\.startfile\(str\(asset_path\)\)/);
});
