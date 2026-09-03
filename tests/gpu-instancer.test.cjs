const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

async function loadGPUInstancerConfigModule() {
    const source = fs.readFileSync(path.join(REPO_ROOT, 'engine/core/GPUInstancer.js'), 'utf8');
    const testable = source.replace(
        "import * as THREE from 'three';",
        "const THREE = { MathUtils: { generateUUID: () => 'test-uuid' } };"
    );
    return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(testable)}`);
}

test('GPU instancer layer normalization preserves the complete distribution contract', async () => {
    const { createGPUInstanceLayer, normalizeGPUInstancerData } = await loadGPUInstancerConfigModule();
    const layer = createGPUInstanceLayer({
        modelPath: 'models\\grass.model', mode: 'scatter', density: 3.5, maxInstances: 999999,
        mask: { mode: 'channel', attribute: 'color', channel: 'g', min: 0.25, max: 0.8 },
        surface: { slopeMin: 5, slopeMax: 47, materialNames: ['Ground'] },
        transform: { yawMin: -25, yawMax: 25, scaleMin: [0.7, 0.8, 0.9], scaleMax: [1.2, 1.3, 1.4] },
        rendering: { maxDistance: 180, cellSize: 32 },
        collision: { enabled: true, meshNames: ['trunk-uuid', 'trunk-uuid'], maxDistance: 75, friction: 0.8 }
    });

    assert.equal(layer.modelPath, 'models/grass.model');
    assert.equal(layer.mode, 'scatter');
    assert.equal(layer.maxInstances, 250000);
    assert.deepEqual(layer.surface.materialNames, ['Ground']);
    assert.equal(layer.mask.attribute, 'color');
    assert.deepEqual(layer.transform.scaleMin, [0.7, 0.8, 0.9]);
    assert.equal(layer.rendering.frustumCulling, true);
    assert.equal(layer.rendering.lodEnabled, true);
    assert.equal(layer.rendering.lodDistance, 180);
    assert.equal(layer.collision.enabled, true);
    assert.deepEqual(layer.collision.meshNames, ['trunk-uuid']);
    assert.equal(layer.collision.maxDistance, 75);
    assert.equal(layer.collision.friction, 0.8);
    assert.deepEqual(normalizeGPUInstancerData({ layers: [layer] }).layers[0], layer);
});

test('GPU instancer seeded distribution is repeatable', async () => {
    const { createSeededRandom } = await loadGPUInstancerConfigModule();
    const first = createSeededRandom(4281);
    const second = createSeededRandom(4281);
    const third = createSeededRandom(4282);
    const a = Array.from({ length: 12 }, () => first());
    const b = Array.from({ length: 12 }, () => second());
    const c = Array.from({ length: 12 }, () => third());
    assert.deepEqual(a, b);
    assert.notDeepEqual(a, c);
    assert.ok(a.every((value) => value >= 0 && value < 1));
});

test('GPU instance cap is allocated proportionally across every surface group', async () => {
    const { allocateGPUInstanceGroupCounts } = await loadGPUInstancerConfigModule();
    const areas = [
        { key: 'terrain:0', area: 100 },
        { key: 'terrain:1', area: 200 },
        { key: 'terrain:2', area: 100 },
        { key: 'terrain:3', area: 400 }
    ];
    const first = allocateGPUInstanceGroupCounts(areas, 80, 17);
    const second = allocateGPUInstanceGroupCounts(areas, 80, 17);

    assert.deepEqual(first, second);
    assert.deepEqual(first.map((entry) => entry.count), [10, 20, 10, 40]);
    assert.equal(first.reduce((sum, entry) => sum + entry.count, 0), 80);
    assert.ok(first.every((entry) => entry.count > 0));
});

test('GPU instance distance LOD is a horizontal circle around the viewer', async () => {
    const { isGPUInstanceInsideLodRange } = await loadGPUInstancerConfigModule();
    const viewer = { x: 10, y: 500, z: -10 };

    assert.equal(isGPUInstanceInsideLodRange({ x: 13, y: -500, z: -6 }, viewer, 5), true);
    assert.equal(isGPUInstanceInsideLodRange({ x: 15.01, y: 500, z: -10 }, viewer, 5), false);
    assert.equal(isGPUInstanceInsideLodRange({ x: 6, y: 0, z: -13 }, viewer, 5), true);
});

test('GPU instancer triplanar region weights match terrain top, side and bottom projection', async () => {
    const { createGPUInstanceLayer, getGPUInstanceTriplanarWeight } = await loadGPUInstancerConfigModule();
    const layer = createGPUInstanceLayer({
        mask: {
            mode: 'terrainLayer', terrainLayer: 2, triplanarEnabled: true,
            triplanarRegion: 'side', triplanarMinWeight: 0.65
        }
    });

    assert.equal(layer.mask.triplanarEnabled, true);
    assert.equal(layer.mask.triplanarRegion, 'side');
    assert.equal(layer.mask.triplanarMinWeight, 0.65);
    assert.equal(getGPUInstanceTriplanarWeight({ x: 0, y: 1, z: 0 }, 'top', 1), 1);
    assert.equal(getGPUInstanceTriplanarWeight({ x: 1, y: 0, z: 0 }, 'side', 1), 1);
    assert.equal(getGPUInstanceTriplanarWeight({ x: 0, y: -1, z: 0 }, 'bottom', 1), 1);
    assert.ok(getGPUInstanceTriplanarWeight({ x: 0.5, y: 0.5, z: 0 }, 'top', 1) > 0);
});

test('GPU instance edit history restores already-applied manual strokes', async () => {
    const { GPUInstanceSnapshotCommand } = await loadEsmModuleFromRepo(
        'engine/editor/instances/GPUInstanceViewportController.js'
    );
    const writes = [];
    const instancer = { setManualInstances: (_layerId, value) => writes.push(value) };
    const before = [{ id: 'one', position: [0, 0, 0] }];
    const after = [...before, { id: 'two', position: [1, 0, 0] }];
    const command = new GPUInstanceSnapshotCommand(instancer, 'grass', before, after, 'Paint', true);
    command.execute();
    assert.equal(writes.length, 0);
    command.undo();
    assert.deepEqual(writes.at(-1), before);
    command.execute();
    assert.deepEqual(writes.at(-1), after);
});

test('Geometry inspector exposes GPU instance layers, scatter masks and viewport tools', async () => {
    const { buildGPUInstancerInspectorContent, resolveGPUInstanceModelPath } = await loadEsmModuleFromRepo(
        'engine/editor/inspector/GPUInstancerInspectorController.js'
    );
    const activeLayer = {
        id: 'grass', name: 'Grass', enabled: true, modelPath: 'models/grass.model', mode: 'scatter',
        seed: 9, density: 2, maxInstances: 10000, minDistance: 0.15, manualInstances: [],
        brush: { radius: 2, spacing: 0.5 },
        surface: { slopeMin: 0, slopeMax: 45, heightEnabled: false, heightMin: -10, heightMax: 10, materialNames: [] },
        mask: { mode: 'terrainLayer', attribute: 'color', channel: 'r', min: 0.5, max: 1, invert: false, targetColor: '#ffffff', tolerance: 0.2, terrainLayer: 1, triplanarEnabled: true, triplanarRegion: 'side', triplanarMinWeight: 0.55 },
        transform: { alignToNormal: 1, surfaceOffset: 0, baseRotation: [0, 0, 0], yawMin: 0, yawMax: 360, pitchMin: 0, pitchMax: 0, rollMin: 0, rollMax: 0, uniformScale: true, scaleMin: [0.8, 0.8, 0.8], scaleMax: [1.2, 1.2, 1.2] },
        rendering: { castShadow: true, receiveShadow: false, cellSize: 24, frustumCulling: true, lodEnabled: true, lodDistance: 250 },
        collision: { enabled: true, meshNames: ['trunk-uuid'], maxDistance: 60, friction: 1, restitution: 0 }
    };
    const owner = {
        type: 'Terrain', terrainTextureLayers: [{ name: 'Rock' }, { name: 'Grass', mapping: 'triplanar', multiTexture: true, triplanarBlend: 2 }],
        _terrainChunks: new Map(),
        gpuInstancer: {
            editorTool: 'none', activeLayerId: 'grass', layers: [activeLayer],
            statsByLayer: new Map([['grass', { instances: 2400, sourceMeshes: 2, drawCalls: 16, activeColliders: 3, sourceMeshOptions: [{ key: 'trunk-uuid', name: 'Trunk' }, { key: 'leaves-uuid', name: 'Leaves' }] }]]),
            getLayer: (id) => id === 'grass' ? activeLayer : null,
            get enabled() { return true; }
        }
    };
    const html = buildGPUInstancerInspectorContent(owner, {
        createInspectorSection: (title, content) => `<section data-title="${title}">${content}</section>`
    });

    assert.match(html, /GPU Instancer/);
    assert.match(html, /Surface Scatter/);
    assert.match(html, /Terrain Paint Layer/);
    assert.match(html, />Grass<\/option>/);
    assert.match(html, /Triplanar Filter/);
    assert.match(html, /data-gpu-path="mask\.triplanarRegion"/);
    assert.match(html, /matches its MultiTexture region/);
    assert.match(html, /data-gpu-slider-for="surface\.slopeMin"/);
    assert.match(html, /data-gpu-slider-for="maxInstances"/);
    assert.match(html, /data-gpu-slider-for="transform\.yawMax"/);
    assert.match(html, /data-gpu-slider-for="transform\.baseRotation\.0"/);
    assert.match(html, /Frustum Culling/);
    assert.match(html, /Distance LOD/);
    assert.match(html, /data-gpu-slider-for="rendering\.lodDistance"/);
    assert.doesNotMatch(html, /LOD 1 Density|LOD 2 Density|LOD Hysteresis/);
    assert.doesNotMatch(html, />Cell Size</);
    assert.match(html, /circular world-space range/);
    assert.match(html, /Static Collision/);
    assert.match(html, /Collider Mesh Picker/);
    assert.match(html, /data-gpu-collider-mesh="trunk-uuid" checked/);
    assert.match(html, /3 active collision cells/);
    assert.match(html, /Convert to Manual/);
    assert.match(html, /2,400 instances/);
    assert.equal(resolveGPUInstanceModelPath('models/foliage/grass.model', 'C:/Game'), 'models/foliage/grass.model');
    assert.equal(resolveGPUInstanceModelPath('C:/Game/models/trees/oak.model', 'C:/Game'), 'models/trees/oak.model');
    assert.equal(resolveGPUInstanceModelPath('models/../others/oak.model', 'C:/Game'), null);
    assert.equal(resolveGPUInstanceModelPath('C:/Elsewhere/oak.model', 'C:/Game'), null);
    assert.equal(resolveGPUInstanceModelPath('models/oak.fbx', 'C:/Game'), null);
});

test('GPU instancer inspector preserves expanded subsections and locks its picker to Models', async () => {
    const { buildGPUInstancerInspectorContent } = await loadEsmModuleFromRepo(
        'engine/editor/inspector/GPUInstancerInspectorController.js'
    );
    const inspectorSource = fs.readFileSync(
        path.join(REPO_ROOT, 'engine/editor/inspector/GPUInstancerInspectorController.js'),
        'utf8'
    );
    const layer = {
        id: 'trees', name: 'Trees', enabled: true, modelPath: 'models/tree.model', mode: 'manual',
        seed: 1, density: 1, maxInstances: 100, minDistance: 0, manualInstances: [],
        brush: { radius: 2, spacing: 0.5 },
        surface: { slopeMin: 0, slopeMax: 90, heightEnabled: false, heightMin: -10, heightMax: 10, materialNames: [] },
        mask: { mode: 'none', attribute: 'color', channel: 'r', min: 0.5, max: 1, invert: false, targetColor: '#ffffff', tolerance: 0.2, terrainLayer: 0 },
        transform: { alignToNormal: 1, surfaceOffset: 0, baseRotation: [0, 0, 0], yawMin: 0, yawMax: 360, pitchMin: 0, pitchMax: 0, rollMin: 0, rollMax: 0, uniformScale: true, scaleMin: [1, 1, 1], scaleMax: [1, 1, 1] },
        rendering: { castShadow: true, receiveShadow: false, cellSize: 24, frustumCulling: true, lodEnabled: true, lodDistance: 250 }
    };
    const owner = {
        type: 'GameObject', mesh: { traverse() {} },
        gpuInstancer: {
            editorTool: 'none', activeLayerId: layer.id, layers: [layer], enabled: true,
            editorOpenSections: new Set(['viewportTools', 'surfaceFilters', 'rendering']),
            statsByLayer: new Map(), getLayer: () => layer
        }
    };
    const html = buildGPUInstancerInspectorContent(owner, {
        createInspectorSection: (_title, content) => content
    });

    assert.match(html, /data-gpu-section="surfaceFilters" open/);
    assert.match(html, /data-gpu-section="rendering" open/);
    assert.doesNotMatch(html, /data-gpu-section="geometryMask" open/);
    assert.match(inspectorSource, /rootPath: modelsRoot/);
    assert.match(inspectorSource, /\.gpu-instance-subsection\[data-gpu-section\]/);
});

test('GPU instancer runtime uses InstancedMesh batching and is serialized by GameObject and Terrain', () => {
    const core = fs.readFileSync(path.join(REPO_ROOT, 'engine/core/GPUInstancer.js'), 'utf8');
    const gameObject = fs.readFileSync(path.join(REPO_ROOT, 'engine/core/GameObject.js'), 'utf8');
    const terrain = fs.readFileSync(path.join(REPO_ROOT, 'engine/core/Terrain.js'), 'utf8');
    const inspector = fs.readFileSync(path.join(REPO_ROOT, 'engine/editor/inspector/InspectorRebuildController.js'), 'utf8');
    const viewport = fs.readFileSync(path.join(REPO_ROOT, 'engine/editor/instances/GPUInstanceViewportController.js'), 'utf8');

    assert.match(core, /new THREE\.InstancedMesh/);
    assert.match(core, /mesh\.instanceMatrix\.setUsage\(THREE\.DynamicDrawUsage\)/);
    assert.match(core, /mesh\.frustumCulled = layer\.rendering\.frustumCulling/);
    assert.match(core, /mesh\.computeBoundingSphere\?\.\(\)/);
    assert.match(core, /allocateGPUInstanceGroupCounts/);
    assert.match(core, /distribution\.capped/);
    assert.match(core, /isGPUInstanceInsideLodRange/);
    assert.match(core, /this\._setCellInstances\(cell, visibleIndices\)/);
    assert.match(core, /worldCenter\.x - cameraPosition\.x/);
    assert.doesNotMatch(core, /flatMap\(\(\[, transforms\]\) => transforms\)\s*\.slice\(0, layer\.maxInstances\)/);
    assert.match(core, /terrainPaintWeights/);
    assert.match(core, /getGPUInstanceTriplanarWeight/);
    assert.match(core, /typeof attribute\[getter\] === 'function'/);
    assert.match(core, /sourceKey: String\(sourceKey\)/);
    assert.match(core, /_generatedTransformsByLayer/);
    assert.match(core, /generateGPUInstanceDistribution\(this\.owner, layer, dirtySourceKeys\)/);
    assert.match(core, /_preloadModelAssetForRuntime/);
    assert.match(core, /materialDiscoveryCache/);
    assert.match(core, /await this\.engine\.loadMaterial\(materialPath\)/);
    assert.match(core, /gpuInstanceMaterialPaths/);
    assert.match(core, /RAPIERRef\.ColliderDesc\.trimesh/);
    assert.match(core, /gpuInstanceCollision: true/);
    assert.match(core, /GPU_INSTANCE_COLLISION_BUILD_BUDGET_MS/);
    assert.match(core, /hasActiveCollisionBodies/);
    assert.match(gameObject, /gpuInstancer: this\.gpuInstancer \? this\.gpuInstancer\.toJSON\(\) : null/);
    assert.match(gameObject, /this\.gpuInstancer\.fromJSON/);
    assert.match(terrain, /gpuInstancer\?\.notifySurfaceChanged/);
    assert.match(inspector, /html \+= buildGPUInstancerInspectorContent\(obj/);
    assert.match(viewport, /raycaster\.intersectObject\(target, true\)/);
    assert.match(viewport, /GPUInstanceSnapshotCommand/);
    assert.match(viewport, /terrainTexturePaintEnabled = false/);
    const hotReload = fs.readFileSync(path.join(REPO_ROOT, 'engine/editor/project/ProjectAssetHotReloadController.js'), 'utf8');
    assert.match(hotReload, /instancerUsesModelPath/);
    assert.match(hotReload, /instancer\.usesMaterialPath\(absPath\)/);
    for (const icon of ['gpu_instancer', 'instance_select', 'instance_place', 'instance_paint', 'instance_erase', 'instance_scatter']) {
        assert.ok(fs.existsSync(path.join(REPO_ROOT, `engine/editor/ui/icons/${icon}.svg`)), `${icon}.svg is missing`);
    }
});
