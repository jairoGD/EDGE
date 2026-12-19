const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('edited primitive face material slots survive repeated scene reload and material discovery', async () => {
    const coreUrl = pathToFileURL(path.join(REPO_ROOT,'engine/Core.js')).href;
    const slotsUrl = pathToFileURL(path.join(REPO_ROOT,'engine/core/mesh/EditableMeshMaterials.js')).href;
    const THREE = await import(coreUrl);
    const meshSource = (await fs.readFile(path.join(REPO_ROOT,'engine/core/mesh/EditableMesh.js'),'utf8'))
        .replace("from 'three'",`from '${coreUrl}'`)
        .replace("'./EditableMeshSeams.js?v=1'",`'${pathToFileURL(path.join(REPO_ROOT,'engine/core/mesh/EditableMeshSeams.js')).href}'`)
        .replace("'../../shared/PolygonTopology.js?v=1'",`'${pathToFileURL(path.join(REPO_ROOT,'engine/shared/PolygonTopology.js')).href}'`);
    const { createEditableMeshFromGeometry,buildEditableGeometry } = await import(`data:text/javascript;base64,${Buffer.from(meshSource).toString('base64')}`);
    const source = await fs.readFile(path.join(REPO_ROOT,'engine/core/Engine.js'),'utf8');
    const begin = source.indexOf('    discoverMaterialSlots(gameObject, rootNode) {');
    const end = source.indexOf('    // --- SERIALIZATION ---',begin);
    assert.ok(begin >= 0 && end > begin);
    const harnessSource = `import * as THREE from '${coreUrl}';
        import {syncEditableMeshMaterialSlots,restoreEditableMeshMaterialSlots} from '${slotsUrl}';
        const window = {};
        export class EngineHarness { ${source.slice(begin,end)} }`;
    const { EngineHarness } = await import(`data:text/javascript;base64,${Buffer.from(harnessSource).toString('base64')}`);
    const data = createEditableMeshFromGeometry(new THREE.BoxGeometry());
    const meshPath='engine/editor/basicGeometry/Cube.model';data.sourcePath=meshPath;
    data.faces[0].materialIndex=1;data.faces[1].materialIndex=2;
    const saved = {type:'GameObject',meshPath,editableMesh:data,materialPath:'materials/old-default.mat',
        materialSlots:[null,'materials/brick.mat','materials/glass.mat','materials/brick.mat'],
        materialSlotNames:['DefaultMaterial','brick.mat','glass.mat','brick.mat'],
        materialUUIDs:[null,'brick-id','glass-id','brick-id']};
    const engine = Object.assign(new EngineHarness(),{
        managedMaterials:new Set(),globalUniforms:{uIsLit:{value:true}},
        async loadMaterial(path) {
            const material=new THREE.MeshStandardMaterial({name:'DefaultMaterial'});
            material.userData.assetPath=path;
            material.userData.assetUUID=path.includes('brick')?'brick-id':'glass-id';
            return material;
        },
        applyMaterialRenderPriority(){},_applyNodeRenderPriorityFromMaterials(){},_applyNodeShadowStateFromMaterials(){},
        _ensureMaterialFaceOrientationRenderBinding(){},_ensureShaderGraphObjectInfoRenderBinding(){}
    });
    let snapshot=JSON.stringify(saved);
    for(let reload=0;reload<2;reload++) {
        const object=JSON.parse(snapshot);
        const mesh=new THREE.Mesh(buildEditableGeometry(object.editableMesh),new THREE.MeshStandardMaterial());
        mesh.userData.isPrimitive=true;mesh.userData.gameObject=object;
        // This is the actual load order: discovery happens before replacement,
        // when the newly rebuilt primitive has only its placeholder material.
        engine.discoverMaterialSlots(object,mesh);
        assert.deepEqual(object.materialSlots,saved.materialSlots);
        assert.deepEqual(object.materialSlotNames,saved.materialSlotNames);
        assert.deepEqual(object.materialUUIDs,saved.materialUUIDs);
        object.mesh=mesh;
        await engine.applyMaterialsToMesh(object);
        assert.equal(mesh.material.length,4,'Unused slots and repeated material paths must remain distinct');
        assert.deepEqual(mesh.userData.__EDGESlotMap,[0,1,2,3]);
        assert.equal(mesh.material[1].userData.assetPath,'materials/brick.mat');
        assert.equal(mesh.material[2].userData.assetPath,'materials/glass.mat');
        assert.equal(mesh.material[3].userData.assetPath,'materials/brick.mat');
        assert.ok(mesh.geometry.groups.some(group=>group.materialIndex===1));
        assert.ok(mesh.geometry.groups.some(group=>group.materialIndex===2));
        assert.deepEqual(object.editableMesh,data);
        snapshot=JSON.stringify({...saved,editableMesh:object.editableMesh,materialSlots:object.materialSlots,
            materialSlotNames:object.materialSlotNames,materialUUIDs:object.materialUUIDs});
    }
});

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
