const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

test('Action asset changes notify the editor for deletes and same-path replacements', async () => {
    const { createProjectAssetHotReloadController } = await loadEsmModuleFromRepo('engine/editor/project/ProjectAssetHotReloadController.js');
    let eventSource;
    const notifications = [];
    class MockEventSource {
        constructor() { eventSource = this; this.listeners = {}; }
        addEventListener(type, listener) { this.listeners[type] = listener; }
        emit(changes) { this.listeners['asset-change-batch']({ data: JSON.stringify({ changes }) }); }
        close() {}
    }
    class MockCustomEvent {
        constructor(type, options) { this.type = type; this.detail = options.detail; }
    }
    const windowRef = {
        engineRef: { gameObjects: [] }, EventSource: MockEventSource, CustomEvent: MockCustomEvent,
        setTimeout, clearTimeout, dispatchEvent(event) { notifications.push(event); }
    };
    const controller = createProjectAssetHotReloadController({ windowRef });
    controller.startWatching('C:/project');
    const path = 'C:/project/actions/attack.action';
    eventSource.emit([{ path, type: 'deleted' }, { path, type: 'created' }]);
    assert.deepEqual(notifications.map((event) => [event.type, event.detail.path, event.detail.type]), [
        ['edge-action-asset-changed', path, 'deleted'],
        ['edge-action-asset-changed', path, 'created']
    ]);
    controller.dispose();
});

test('Project asset hot reload ignores shader-editor internal material saves', async () => {
    const { createProjectAssetHotReloadController } = await loadEsmModuleFromRepo('engine/editor/project/ProjectAssetHotReloadController.js');
    let lastEventSource = null;
    let materialApplyCount = 0;
    let directoryRefreshCount = 0;
    const materialPath = 'C:/project/materials/water.mat';
    const gameObject = {
        uuid: 'go-1',
        materialPath: 'materials/water.mat'
    };
    const engine = {
        gameObjects: [gameObject],
        materialCache: new Map([[materialPath, { name: 'water' }]]),
        pendingMaterials: new Map(),
        absolutizePath(pathValue) {
            const normalized = String(pathValue || '').replace(/\\/g, '/');
            return /^[A-Za-z]:\//.test(normalized) ? normalized : `C:/project/${normalized}`;
        },
        async applyMaterialsToMesh(target) {
            assert.equal(target, gameObject);
            materialApplyCount += 1;
        },
        updateLighting() {}
    };
    class MockEventSource {
        constructor(url) {
            this.url = url;
            this.listeners = {};
            lastEventSource = this;
        }
        addEventListener(type, callback) {
            this.listeners[type] = callback;
        }
        emit(type, payload) {
            if (this.listeners[type]) this.listeners[type]({ data: JSON.stringify(payload) });
        }
        close() {}
    }
    const windowRef = {
        engineRef: engine,
        EventSource: MockEventSource,
        setTimeout,
        clearTimeout,
        document: {
            getElementById() {
                return { dataset: { currentPath: 'C:/project/materials' } };
            }
        }
    };
    const controller = createProjectAssetHotReloadController({
        windowRef,
        loadDirectory() {
            directoryRefreshCount += 1;
        }
    });

    controller.startWatching('C:/project');
    assert.ok(lastEventSource);
    controller.markInternalAssetSave(materialPath, { ttlMs: 300 });
    lastEventSource.emit('asset-change-batch', {
        changes: [{ path: materialPath, type: 'modified' }]
    });
    await wait(180);

    assert.equal(materialApplyCount, 0);
    assert.equal(directoryRefreshCount, 0);

    lastEventSource.emit('asset-change-batch', {
        changes: [{ path: materialPath, type: 'modified' }]
    });
    await wait(180);

    assert.equal(materialApplyCount, 0);
    assert.equal(directoryRefreshCount, 0);

    lastEventSource.emit('asset-change-batch', {
        changes: [{ path: materialPath, type: 'modified' }]
    });
    await wait(420);

    assert.equal(materialApplyCount, 1);
    assert.equal(directoryRefreshCount, 1);
    controller.dispose();
});

test('Project asset hot reload invalidates GUI textures inside subfolders', async () => {
    const { createProjectAssetHotReloadController } = await loadEsmModuleFromRepo('engine/editor/project/ProjectAssetHotReloadController.js');
    let lastEventSource = null;
    const versionUpdates = [];
    const guiInvalidations = [];
    const guiPreviewInvalidations = [];
    const texturePath = 'C:/project/GUI/icons.png';
    const engine = {
        absolutizePath(pathValue) {
            const normalized = String(pathValue || '').replace(/\\/g, '/');
            return /^[A-Za-z]:\//.test(normalized) ? normalized : `C:/project/${normalized}`;
        },
        setManagedTextureAssetVersion(pathValue, version) {
            versionUpdates.push({ path: pathValue, version });
        },
        guiManager: {
            invalidateTextureAsset(pathValue) {
                guiInvalidations.push(pathValue);
            }
        }
    };
    class MockEventSource {
        constructor(url) {
            this.url = url;
            this.listeners = {};
            lastEventSource = this;
        }
        addEventListener(type, callback) {
            this.listeners[type] = callback;
        }
        emit(type, payload) {
            if (this.listeners[type]) this.listeners[type]({ data: JSON.stringify(payload) });
        }
        close() {}
    }
    const windowRef = {
        engineRef: engine,
        EventSource: MockEventSource,
        setTimeout,
        clearTimeout,
        document: {
            getElementById() {
                return { dataset: { currentPath: 'C:/project/GUI' } };
            }
        },
        uiInvalidateProjectGUITexture(pathValue) {
            guiPreviewInvalidations.push(pathValue);
        }
    };
    const controller = createProjectAssetHotReloadController({ windowRef });

    controller.startWatching('C:/project');
    lastEventSource.emit('asset-change-batch', {
        changes: [{ path: texturePath, type: 'modified' }]
    });
    await wait(180);

    assert.equal(versionUpdates.length, 1);
    assert.equal(versionUpdates[0].path, texturePath);
    assert.deepEqual(guiInvalidations, [texturePath]);
    assert.deepEqual(guiPreviewInvalidations, [texturePath]);
    controller.dispose();
});
