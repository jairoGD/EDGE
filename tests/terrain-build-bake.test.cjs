const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function fakeThree() {
    class BufferAttribute {
        constructor(array, itemSize) {
            this.array = array;
            this.itemSize = itemSize;
            this.count = array.length / itemSize;
        }
        getX(index) { return this.array[index * this.itemSize]; }
        getY(index) { return this.array[index * this.itemSize + 1]; }
        getZ(index) { return this.array[index * this.itemSize + 2]; }
    }
    class Float32BufferAttribute extends BufferAttribute {
        constructor(values, itemSize) { super(new Float32Array(values), itemSize); }
    }
    class BufferGeometry {
        constructor() { this.attributes = {}; this.index = null; }
        setAttribute(name, attribute) { this.attributes[name] = attribute; return this; }
        getAttribute(name) { return this.attributes[name]; }
        setIndex(values) { this.index = values instanceof BufferAttribute ? values : new BufferAttribute(Uint32Array.from(values), 1); return this; }
        getIndex() { return this.index; }
        computeVertexNormals() { this.setAttribute('normal', new Float32BufferAttribute(new Float32Array(this.getAttribute('position').array.length), 3)); }
        computeBoundingBox() {}
        computeBoundingSphere() {}
        dispose() {}
    }
    class Vector3 { constructor(x, y, z) { Object.assign(this, { x, y, z }); } }
    return { BufferAttribute, Float32BufferAttribute, BufferGeometry, Vector3 };
}

test('build bakes voxel Terrain into geometry without density and restores its vertex data', async () => {
    const THREE = fakeThree();
    const { encodeTerrainDensity } = await loadEsmModuleFromRepo('engine/core/terrain/TerrainDensityCodec.js');
    const { bakeTerrainMeshAsset, decodeBakedTerrainChunk } = await loadEsmModuleFromRepo('engine/core/terrain/TerrainBakedMesh.js');
    const resolution = { x: 4, y: 4, z: 4 };
    const density = new Float32Array(125);
    for (let z = 0; z <= 4; z++) for (let y = 0; y <= 4; y++) for (let x = 0; x <= 4; x++) {
        density[x + 5 * (y + 5 * z)] = y - 2;
    }
    const baked = bakeTerrainMeshAsset({
        metadata: { type: 'EDGEVoxelTerrain', version: 3 },
        gridResolution: resolution, cellSize: 1, size: { x: 4, y: 4, z: 4 },
        density: encodeTerrainDensity(density)
    }, { chunkCells: 4 }, THREE);
    assert.equal(baked.metadata.type, 'EDGEBakedTerrain');
    assert.equal('density' in baked, false);
    assert.ok(baked.chunks.length > 0);
    const chunk = baked.chunks[0];
    const restored = decodeBakedTerrainChunk(chunk, THREE);
    assert.ok(restored.getAttribute('position').count > 0);
    assert.ok(restored.getIndex().count > 0);
    assert.equal(restored.getAttribute('normal').count, restored.getAttribute('position').count);
    assert.equal(restored.getAttribute('uv').count, restored.getAttribute('position').count);
    assert.equal(restored.getAttribute('terrainPaintWeights').count, restored.getAttribute('position').count);
    assert.ok(chunk.attributes.position.data.length > 0);
});

test('build project Terrain bake changes only copied assets and marks scene Terrain as baked', async () => {
    const THREE = fakeThree();
    const { encodeTerrainDensity } = await loadEsmModuleFromRepo('engine/core/terrain/TerrainDensityCodec.js');
    const { bakeTerrainAssetsInBuildProject } = await loadEsmModuleFromRepo('engine/editor/project/TerrainBuildBakeController.js');
    const source = {
        metadata: { type: 'EDGEVoxelTerrain', version: 3 }, gridResolution: { x: 4, y: 4, z: 4 },
        cellSize: 1, size: { x: 4, y: 4, z: 4 }, density: encodeTerrainDensity(new Float32Array(125).map((_, i) => Math.floor(i / 5) % 5 - 2))
    };
    const files = new Map([
        ['C:/build/project/models/Ground.terrain.model', source],
        ['C:/build/project/scenes/main.scene', { objects: [{ type: 'Terrain', terrain: { assetPath: 'models/Ground.terrain.model' } }] }]
    ]);
    const fetchRef = async (url, options = {}) => {
        if (url.startsWith('/fs/list?path=')) {
            const dir = decodeURIComponent(url.split('=')[1]);
            const prefix = `${dir}/`;
            const names = [...files.keys()].filter((path) => path.startsWith(prefix)).map((path) => path.slice(prefix.length).split('/')[0]);
            return { ok: true, json: async () => ({ items: [...new Set(names)].map((name) => ({ name, isDir: !files.has(prefix + name) })) }) };
        }
        if (url.startsWith('/fs/read?path=')) {
            return { ok: true, json: async () => structuredClone(files.get(decodeURIComponent(url.split('=')[1]))) };
        }
        if (url === '/api/save') {
            const body = JSON.parse(options.body);
            files.set(body.path, JSON.parse(body.content));
            return { ok: true };
        }
        throw new Error(url);
    };
    const result = await bakeTerrainAssetsInBuildProject('C:/build/project', fetchRef, THREE);
    assert.equal(result.terrainCount, 1);
    assert.equal(files.get('C:/build/project/models/Ground.terrain.model').metadata.type, 'EDGEBakedTerrain');
    assert.equal(files.get('C:/build/project/scenes/main.scene').objects[0].terrain.baked, true);
});

test('Web, Windows and Android builds bake copied projects in packed and unpacked modes', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'engine/editor/project/ProjectWorkflowBootstrapController.js'), 'utf8');
    assert.equal((source.match(/const packageResult = await buildBakedProjectEdgePack\(/g) || []).length, 3);
    assert.equal((source.match(/await bakeProjectTerrains\(joinPath\(/g) || []).length, 3);
});
