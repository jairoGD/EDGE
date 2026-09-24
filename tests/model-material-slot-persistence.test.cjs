const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('changing a model material slot persists the reference and invalidates the cached model', async () => {
    const { createMaterialSlotController } = await loadEsmModuleFromRepo(
        'engine/editor/inspector/MaterialSlotController.js'
    );
    const absoluteModelPath = 'C:/project/models/hero.model';
    const savedRequests = [];
    const gameObject = {
        uuid: 'hero-object',
        meshPath: 'models/hero.model',
        materialSlots: [],
        materialSlotNames: ['Body'],
        mesh: null
    };
    const engine = {
        projectRoot: 'C:/project',
        gameObjects: [gameObject],
        assetCache: new Map([[absoluteModelPath, { stale: true }]]),
        materialDiscoveryCache: new Map(),
        absolutizePath() {
            return absoluteModelPath;
        }
    };
    const windowRef = {
        projectRoot: 'C:/project',
        async fetch(url, options = {}) {
            if (url.startsWith('/fs/read?')) {
                return {
                    ok: true,
                    async text() {
                        return JSON.stringify({ object: { type: 'Group' } });
                    }
                };
            }
            if (url === '/api/save') {
                savedRequests.push(JSON.parse(options.body));
                return { ok: true };
            }
            throw new Error(`Unexpected request: ${url}`);
        }
    };
    const controller = createMaterialSlotController({
        windowRef,
        getEngine: () => engine
    });

    await controller.uiSetMaterialSlot(gameObject.uuid, 0, 'materials/skin.mat');

    assert.equal(savedRequests.length, 1);
    const savedModel = JSON.parse(savedRequests[0].content);
    assert.deepEqual(savedModel.edgeMaterialSlots.slotPaths, ['materials/skin.mat']);
    assert.deepEqual(savedModel.edgeMaterialSlots.slotNames, ['Body']);
    assert.equal(engine.assetCache.has(absoluteModelPath), false);
    assert.deepEqual(engine.materialDiscoveryCache.get(absoluteModelPath), {
        slots: ['materials/skin.mat'],
        names: ['Body']
    });
});

test('material drop keeps a Child Of controlled mesh under its proxy', async () => {
    const { createMaterialSlotController } = await loadEsmModuleFromRepo(
        'engine/editor/inspector/MaterialSlotController.js'
    );
    const proxy = { name: 'EDGE Child Of Proxy' };
    const surface = { userData: { __EDGESlotMap: [0] }, material: { name: 'DefaultMaterial' } };
    const mesh = { parent: proxy, traverse(callback) { callback(surface); } };
    const gameObject = {
        uuid: 'sphere', type: 'GameObject', meshPath: 'engine/editor/basicGeometry/Sphere.model',
        mesh, materialSlots: [null], materialSlotNames: ['DefaultMaterial']
    };
    let applied = false;
    const engine = {
        gameObjects: [gameObject],
        loadMeshForObject() { throw new Error('Material edit must not reload geometry'); },
        replaceGameObjectMesh() { throw new Error('Material edit must not reparent the mesh'); },
        async applyMaterialsToMesh(object) {
            assert.equal(object, gameObject);
            applied = true;
        }
    };
    const controller = createMaterialSlotController({ windowRef: {}, getEngine: () => engine });

    await controller.uiSetMaterialSlot(gameObject.uuid, 0, 'materials/new.mat');

    assert.equal(applied, true);
    assert.equal(gameObject.mesh, mesh);
    assert.equal(mesh.parent, proxy);
    assert.deepEqual(surface.userData.__EDGESlotMap, [0]);
    assert.deepEqual(gameObject.materialSlots, ['materials/new.mat']);
});

test('replaceMesh resolves persisted slots over a cloned cached model template', async () => {
    const source = await fs.readFile(
        path.join(REPO_ROOT, 'engine/core/LogicRunner.js'),
        'utf8'
    );

    assert.match(source, /const cachedTemplate = this\.engine\.assetCache\.get\(cacheKey\)/);
    assert.match(source, /this\._cloneReplaceMeshModelTemplate\(cachedTemplate\)/);
    assert.match(source, /this\._getCachedReplaceMeshModelSlotReferences\(cachedTemplate, cacheKey\)/);
    assert.match(source, /this\._fetchReplaceMeshModelData\(resolved\)/);
    assert.match(source, /this\._rememberReplaceMeshModelSlotReferences\(\s*cachedTemplate/);
    assert.match(source, /this\._rememberReplaceMeshModelSlotReferences\(\s*modelTemplate/);
    assert.match(source, /await this\._applyReplaceMeshModelSlotReferences\(model, slotRefs\)/);
});
