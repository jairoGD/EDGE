const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('workspace file drops reuse asset importing without taking over folders, packages or internal drags', async () => {
    const [drop, folders] = await Promise.all([
        loadEsmModuleFromRepo('engine/editor/assets/WorkspaceAssetDrop.js'),
        loadEsmModuleFromRepo('engine/editor/assets/AssetProtectedFolders.js')
    ]);
    const source = fs.readFileSync('engine/editor/assets/AssetDirectoryController.js', 'utf8');
    const body = source.slice(source.indexOf('export function createAssetDirectoryController')).replace('export function', 'function');
    const createController = vm.runInNewContext(`${body}\ncreateAssetDirectoryController`, {
        ...folders, ...drop, THREE: {}, setEditorContextValue() {}, console
    });
    const listeners = new Map();
    const requests = [];
    const modelImports = [];
    const notifications = [];
    const browser = { dataset: { currentPath: 'C:/project/textures/UI' }, ondrop() {} };
    let browserOpen = true;
    const windowRef = {
        projectRoot: 'C:/project',
        addEventListener(type, listener, capture) {
            assert.equal(capture, true);
            listeners.set(type, listener);
        },
        showToast(message, type) { notifications.push({ message, type }); },
        __projectImportController: {
            async importModelPaths(paths) {
                modelImports.push(...paths);
                return { imported: paths.length };
            }
        },
        async fetch(url) {
            requests.push(url);
            browserOpen = false;
            return { ok: true };
        }
    };
    createController({ windowRef, documentRef: { getElementById: () => browserOpen ? browser : null } });

    function dragEvent(dataTransfer, path = []) {
        return {
            dataTransfer,
            composedPath: () => path,
            preventDefault() { this.prevented = true; },
            stopImmediatePropagation() { this.stopped = true; }
        };
    }

    const over = dragEvent({ types: ['Files'], files: [] });
    listeners.get('dragover')(over);
    assert.equal(over.prevented, true);
    assert.equal(over.dataTransfer.dropEffect, 'copy');

    const textureFile = { name: 'hero.png', type: 'image/png' };
    const browserDrop = dragEvent({ files: [textureFile] }, [browser]);
    const packageDrop = dragEvent({ files: [{ name: 'hero.package' }] });
    const internalDrop = dragEvent({ types: ['text/plain'], getData: () => 'C:/project/models/hero.model' });
    for (const event of [browserDrop, packageDrop, internalDrop]) {
        await listeners.get('drop')(event);
        assert.equal(event.stopped, undefined);
    }
    assert.deepEqual(requests, []);

    const workspaceDrop = dragEvent({ files: [textureFile, { name: 'hero.glb', path: 'C:/downloads/hero.glb' }] });
    await listeners.get('drop')(workspaceDrop);
    assert.equal(workspaceDrop.stopped, true);
    assert.deepEqual(requests, ['/api/save_binary?path=C%3A%2Fproject%2Ftextures%2FUI%2Fhero.png']);
    assert.deepEqual(modelImports, ['C:/downloads/hero.glb']);
    assert.equal(notifications[0].type, 'success');

    const withoutBrowser = dragEvent({ files: [textureFile] });
    await listeners.get('drop')(withoutBrowser);
    assert.equal(requests.at(-1), '/api/save_binary?path=C%3A%2Fproject%2Ftextures%2Fhero.png');

    windowRef.projectRoot = '';
    const withoutProject = dragEvent({ files: [textureFile] });
    await listeners.get('drop')(withoutProject);
    assert.equal(withoutProject.stopped, true);
    assert.equal(requests.length, 2);
    assert.equal(notifications.at(-1).message, 'Open a project before importing files.');
});
