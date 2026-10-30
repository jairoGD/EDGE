const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('prefab package reports an outdated local server instead of parsing its HTML as JSON', async () => {
    const { readPackageJsonResponse } = await loadEsmModuleFromRepo('engine/editor/assets/PrefabPackageController.js');
    await assert.rejects(
        readPackageJsonResponse({
            status: 404,
            ok: false,
            headers: { get: () => 'text/html; charset=utf-8' },
            json: async () => { throw new SyntaxError("Unexpected token '<'"); }
        }),
        /Restart EDGE \(or its local server\)/
    );
    assert.deepEqual(await readPackageJsonResponse({
        status: 200,
        ok: true,
        headers: { get: () => 'application/json' },
        json: async () => ({ assets: ['prefabs/hero.prefab'] })
    }), { assets: ['prefabs/hero.prefab'] });
});

test('prefab package save location uses the EDGE picker folder and a safe package name', async () => {
    const { resolvePackageOutputPath } = await loadEsmModuleFromRepo('engine/editor/assets/PrefabPackageController.js');
    assert.equal(resolvePackageOutputPath({ path: 'C:\\Exports', fileName: 'Hero.package' }), 'C:/Exports/Hero.package');
    assert.equal(resolvePackageOutputPath({ path: 'C:/Exports/Old.package', fileName: 'New:Hero' }), 'C:/Exports/New_Hero.package');
    assert.equal(resolvePackageOutputPath(null, 'Hero'), '');
});

test('dropping a package anywhere in the editor imports it before panel drop handlers', async () => {
    const { createPrefabPackageController, getDroppedPackageFiles } = await loadEsmModuleFromRepo('engine/editor/assets/PrefabPackageController.js');
    const handlers = {};
    const requests = [];
    const gameControllerCalls = [];
    const windowRef = {
        projectRoot: 'C:/Projects/Game',
        addEventListener(type, handler, capture) {
            assert.equal(capture, true);
            handlers[type] = handler;
        },
        fetch: async (url) => {
            requests.push(url);
            return {
                ok: true, status: 200,
                headers: { get: () => 'application/json' },
                json: async () => url.includes('/inspect')
                    ? { conflicts: [], inputMappingCount: 3 }
                    : { assets: ['prefabs/Hero.prefab'], inputMappingsAdded: 2 }
            };
        },
        showToast() {},
        saveGameControllerData: async () => gameControllerCalls.push('save'),
        loadGameControllerData: async () => gameControllerCalls.push('load'),
        loadDirectory: async () => {},
        refreshAssetSidebar() {}
    };
    createPrefabPackageController(windowRef, {}).installDropImport();
    const packageFile = { name: 'Hero.package', arrayBuffer: async () => new ArrayBuffer(4) };
    assert.deepEqual(getDroppedPackageFiles({ files: [packageFile] }), [packageFile]);
    assert.deepEqual(getDroppedPackageFiles({ files: [packageFile, { name: 'image.png' }] }), []);
    let stopped = false;
    await handlers.drop({
        dataTransfer: { files: [packageFile] },
        preventDefault() {},
        stopImmediatePropagation() { stopped = true; }
    });
    assert.equal(stopped, true);
    assert.equal(requests.length, 2);
    assert.match(requests[0], /\/inspect\?/);
    assert.match(requests[1], /\/import\?/);
    assert.deepEqual(gameControllerCalls, ['save', 'load']);
});
