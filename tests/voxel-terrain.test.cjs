const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

function createFakeThree() {
    class Float32BufferAttribute {
        constructor(values, itemSize) {
            this.array = new Float32Array(values);
            this.itemSize = itemSize;
            this.count = this.array.length / itemSize;
        }
    }
    class BufferGeometry {
        constructor() {
            this.attributes = {};
            this.index = null;
        }
        setAttribute(name, attribute) { this.attributes[name] = attribute; return this; }
        getAttribute(name) { return this.attributes[name] || null; }
        setIndex(values) { this.index = { array: Uint32Array.from(values), count: values.length }; return this; }
        getIndex() { return this.index; }
        computeVertexNormals() { this.normalsComputed = true; }
        computeBoundingBox() { this.boundingBox = {}; }
        computeBoundingSphere() { this.boundingSphere = {}; }
    }
    return { BufferGeometry, Float32BufferAttribute };
}

test('voxel terrain mesher creates a smooth indexed surface from a density field', async () => {
    const { buildVoxelSurfaceGeometry } = await loadEsmModuleFromRepo('engine/core/terrain/VoxelSurfaceMesher.js');
    const THREE = createFakeThree();
    const resolution = 10;
    const points = resolution + 1;
    const density = new Float32Array(points * points * points);
    const gridIndex = (x, y, z) => x + points * (y + points * z);

    for (let z = 0; z <= resolution; z += 1) {
        for (let y = 0; y <= resolution; y += 1) {
            for (let x = 0; x <= resolution; x += 1) {
                const dx = x / resolution - 0.5;
                const dy = y / resolution - 0.5;
                const dz = z / resolution - 0.5;
                density[gridIndex(x, y, z)] = 0.32 - Math.sqrt(dx * dx + dy * dy + dz * dz);
            }
        }
    }

    const geometry = buildVoxelSurfaceGeometry(THREE, {
        density,
        resolution,
        size: { x: 8, y: 8, z: 8 },
        isoLevel: 0
    });

    assert.ok(geometry.getAttribute('position').count > 100);
    assert.ok(geometry.getIndex().count > 300);
    assert.equal(geometry.getIndex().count % 3, 0);
    assert.equal(geometry.normalsComputed, true);
    assert.ok(geometry.boundingBox);
    assert.ok(geometry.boundingSphere);
});

test('voxel terrain mesher supports a globally uniform non-cubic grid', async () => {
    const { buildVoxelSurfaceGeometry } = await loadEsmModuleFromRepo('engine/core/terrain/VoxelSurfaceMesher.js');
    const THREE = createFakeThree();
    const resolution = { x: 12, y: 4, z: 8 };
    const pointsX = resolution.x + 1;
    const pointsY = resolution.y + 1;
    const density = new Float32Array(pointsX * pointsY * (resolution.z + 1));
    const gridIndex = (x, y, z) => x + pointsX * (y + pointsY * z);

    for (let z = 0; z <= resolution.z; z += 1) {
        for (let y = 0; y <= resolution.y; y += 1) {
            for (let x = 0; x <= resolution.x; x += 1) {
                density[gridIndex(x, y, z)] = 1.5 - Math.sqrt(
                    (x - 6) ** 2 + (y - 2) ** 2 + (z - 4) ** 2
                );
            }
        }
    }

    const geometry = buildVoxelSurfaceGeometry(THREE, {
        density,
        resolution,
        size: { x: 6, y: 2, z: 4 },
        isoLevel: 0
    });
    assert.ok(geometry.getAttribute('position').count > 0);
    assert.ok(geometry.getIndex().count > 0);
});

test('terrain sculpt history restores sparse density changes', async () => {
    const { TerrainDensityCommand } = await loadEsmModuleFromRepo('engine/editor/terrain/TerrainEditingHistory.js');
    const terrain = {
        density: new Float32Array([1, 2, 3]),
        captureDensity() { return new Float32Array(this.density); },
        restoreDensity(values) { this.density = new Float32Array(values); }
    };
    const command = new TerrainDensityCommand(
        terrain,
        new Float32Array([1, 2, 3]),
        new Float32Array([4, 5, 6])
    );

    command.execute();
    assert.deepEqual([...terrain.density], [4, 5, 6]);
    command.undo();
    assert.deepEqual([...terrain.density], [1, 2, 3]);
    assert.deepEqual([...command.indices], [0, 1, 2]);
});

test('terrain sculpt history can record a stroke that is already visually applied', async () => {
    const { TerrainDensityCommand } = await loadEsmModuleFromRepo('engine/editor/terrain/TerrainEditingHistory.js');
    const patches = [];
    const terrain = {
        applyDensityPatch(indices, values) {
            patches.push({ indices: [...indices], values: [...values] });
        }
    };
    const command = new TerrainDensityCommand(
        terrain,
        new Float32Array([1, 2]),
        new Float32Array([3, 4]),
        'Sculpt Terrain',
        { alreadyApplied: true }
    );

    command.execute();
    assert.equal(patches.length, 0, 'recording the completed stroke must not rebuild it again');
    command.undo();
    assert.deepEqual(patches.at(-1).values, [1, 2]);
    command.execute();
    assert.deepEqual(patches.at(-1).values, [3, 4]);
});

test('terrain brush modifiers select add, remove, and smooth operations', async () => {
    const {
        canStartTerrainBrushAdjustment,
        resolveTerrainBrushMode,
        resolveTerrainBrushAdjustmentValue
    } = await loadEsmModuleFromRepo(
        'engine/editor/terrain/TerrainViewportEditingController.js'
    );

    assert.equal(resolveTerrainBrushMode({}), 'add');
    assert.equal(resolveTerrainBrushMode({ ctrlKey: true }), 'remove');
    assert.equal(resolveTerrainBrushMode({ metaKey: true }), 'remove');
    assert.equal(resolveTerrainBrushMode({ shiftKey: true }), 'smooth');
    assert.equal(resolveTerrainBrushMode({ ctrlKey: true, shiftKey: true }), 'smooth');
    assert.equal(resolveTerrainBrushMode({}, 'flatten'), 'flatten');
    assert.equal(resolveTerrainBrushMode({}, 'layer'), 'layer');
    assert.equal(resolveTerrainBrushMode({}, 'roof'), 'roof');
    assert.equal(resolveTerrainBrushMode({ ctrlKey: true }, 'remove'), 'add');
    assert.equal(resolveTerrainBrushAdjustmentValue('radius', 2, 160), 4);
    assert.equal(resolveTerrainBrushAdjustmentValue('radius', 2, -160), 1);
    assert.equal(resolveTerrainBrushAdjustmentValue('strength', 0.5, 160), 1);
    assert.equal(resolveTerrainBrushAdjustmentValue('strength', 0.5, 10000), 10);
    const activeState = { terrainSelected: true, sculptEnabled: true, pointerInViewport: true };
    assert.equal(canStartTerrainBrushAdjustment({}, activeState), true);
    assert.equal(canStartTerrainBrushAdjustment({}, { ...activeState, terrainSelected: false }), false);
    assert.equal(canStartTerrainBrushAdjustment({}, { ...activeState, sculptEnabled: false }), false);
    assert.equal(canStartTerrainBrushAdjustment({}, { ...activeState, pointerInViewport: false }), false);
    assert.equal(canStartTerrainBrushAdjustment({}, { ...activeState, textEditing: true }), false);
    assert.equal(canStartTerrainBrushAdjustment({}, { ...activeState, editorModalActive: true }), false);
    assert.equal(canStartTerrainBrushAdjustment({}, { ...activeState, kind: 'strength', rightMouseDown: true }), false);
    assert.equal(canStartTerrainBrushAdjustment({}, { ...activeState, kind: 'radius', rightMouseDown: true }), true);
    assert.equal(canStartTerrainBrushAdjustment({ ctrlKey: true }, activeState), false);
});

test('terrain viewport brush supports continuous hold strokes and fixed plane targets', () => {
    const source = fs.readFileSync(
        path.join(REPO_ROOT, 'engine/editor/terrain/TerrainViewportEditingController.js'),
        'utf8'
    );
    assert.match(source, /HOLD_DAB_INTERVAL_MS/);
    assert.match(source, /requestAnimationFrame\(applyHeldBrush\)/);
    assert.match(source, /resolveStrokeTargetHeight/);
    assert.match(source, /brushFlattenSampleHeight/);
    assert.match(source, /brushLayerHeight/);
    assert.match(source, /brushRoofThickness/);
    assert.match(source, /code === 'KeyR'/);
    assert.match(source, /code === 'KeyS'/);
    assert.match(source, /terrain-brush-adjustment-hud/);
    assert.match(source, /new THREERef\.CircleGeometry\(1, 64\)/);
    assert.match(source, /new THREERef\.ShaderMaterial/);
    assert.match(source, /float radialGlow/);
    assert.match(source, /float outerRing/);
    assert.match(source, /float falloffRing/);
    assert.match(source, /orientPreviewToBrushSurface/);
    assert.match(source, /const BRUSH_PREVIEW_COLOR = 0xffffff/);
    assert.doesNotMatch(source, /const MODE_COLORS/);
    assert.doesNotMatch(source, /new THREERef\.SphereGeometry\(1, 24, 12\)/);
    assert.match(source, /stopImmediatePropagation/);
    assert.match(source, /beginColliderRebuildDeferral/);
    assert.match(source, /endColliderRebuildDeferral/);
    assert.match(source, /alreadyApplied: true/);
});

test('terrain collider rebuilds are deferred until the sculpt stroke ends', () => {
    const source = fs.readFileSync(path.join(REPO_ROOT, 'engine/core/Terrain.js'), 'utf8');
    const flushBlock = source.match(/_flushDirtyChunks\(\) \{[\s\S]*?\n    \}/)?.[0] || '';
    const endBlock = source.match(/endColliderRebuildDeferral\(\) \{[\s\S]*?\n    \}/)?.[0] || '';

    assert.match(flushBlock, /_colliderRebuildDeferralDepth > 0/);
    assert.match(flushBlock, /_replaceChunkGeometry\(record, record\.lod, !deferColliders\)/);
    assert.match(flushBlock, /_deferredColliderChunkKeys\.add\(key\)/);
    assert.match(endBlock, /_flushDirtyChunks\(\)/);
    assert.match(endBlock, /_rebuildChunkCollider\(record\)/);
});

test('terrain viewport begins collider deferral on press and ends it on release', async () => {
    const { createTerrainViewportEditingController } = await loadEsmModuleFromRepo(
        'engine/editor/terrain/TerrainViewportEditingController.js'
    );
    class Vector2 { constructor() { this.x = 0; this.y = 0; } }
    class Vector3 {
        constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
        clone() { return new Vector3(this.x, this.y, this.z); }
        distanceTo(other) { return Math.hypot(this.x - other.x, this.y - other.y, this.z - other.z); }
    }
    class Raycaster {
        setFromCamera() {}
        intersectObject() { return [{ point: new Vector3(1, 0, 1) }]; }
    }
    const canvasListeners = new Map();
    const windowListeners = new Map();
    const canvas = {
        style: {},
        getBoundingClientRect: () => ({ left: 0, top: 0, right: 200, bottom: 100, width: 200, height: 100 }),
        addEventListener: (type, callback) => canvasListeners.set(type, callback),
        removeEventListener() {}
    };
    const windowRef = {
        document: {
            body: null,
            activeElement: null,
            querySelector: () => canvas
        },
        performance: { now: () => 0 },
        requestAnimationFrame: () => 1,
        cancelAnimationFrame() {},
        addEventListener: (type, callback) => windowListeners.set(type, callback),
        removeEventListener() {}
    };
    const engine = { canvas, camera: {}, isPlaying: false };
    let density = 0;
    let deferralBegins = 0;
    let deferralEnds = 0;
    const terrain = {
        type: 'Terrain', uuid: 'terrain-1', terrainEditEnabled: true,
        terrainTexturePaintEnabled: false, surfaceMesh: {}, brushMode: 'add',
        brushRadius: 1.5, brushStrength: 0.65, brushRoofThickness: 2,
        mesh: { updateMatrixWorld() {}, worldToLocal: (point) => point },
        captureDensity: () => new Float32Array([density]),
        sculptWorldPoint() { density += 1; return true; },
        beginColliderRebuildDeferral() { deferralBegins += 1; },
        endColliderRebuildDeferral() { deferralEnds += 1; }
    };
    const controller = createTerrainViewportEditingController({
        windowRef,
        documentRef: windowRef.document,
        THREE: { Vector2, Raycaster },
        engine,
        history: { execute: (command) => command.execute() }
    });
    controller.setTerrain(terrain);
    assert.equal(controller.isSculptModeActive(), true);
    const event = {
        button: 0, buttons: 1, clientX: 50, clientY: 50, ctrlKey: true,
        preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {}
    };

    canvasListeners.get('mousedown')(event);
    assert.equal(deferralBegins, 1);
    assert.equal(deferralEnds, 0);
    windowListeners.get('mouseup')({ ...event, buttons: 0 });
    assert.equal(deferralEnds, 1);
    controller.dispose();
});

test('terrain density codec round-trips compact scene data', async () => {
    const { encodeTerrainDensity, decodeTerrainDensity } = await loadEsmModuleFromRepo(
        'engine/core/terrain/TerrainDensityCodec.js'
    );
    const source = new Float32Array([0, -1.25, 3.5, 100.125]);
    const encoded = encodeTerrainDensity(source);
    const decoded = decodeTerrainDensity(encoded, source.length);

    assert.equal(typeof encoded, 'string');
    assert.ok(encoded.length > 0);
    assert.deepEqual([...decoded], [...source]);
    assert.equal(decodeTerrainDensity(encoded, source.length + 1), null);
});

test('terrain chunk layout partitions the voxel volume and localizes dirty samples', async () => {
    const {
        createTerrainChunkDescriptors,
        getTerrainChunkKeysForSampleBounds,
        isTerrainLateralBoundaryChunk,
        normalizeTerrainChunkCells
    } = await loadEsmModuleFromRepo('engine/core/terrain/TerrainChunkMesher.js');

    assert.equal(normalizeTerrainChunkCells(8, 24), 8);
    const chunks = createTerrainChunkDescriptors(24, 8);
    assert.equal(chunks.length, 27);
    assert.deepEqual(chunks[0], {
        key: '0:0:0', x: 0, y: 0, z: 0,
        startX: 0, startY: 0, startZ: 0,
        cellsX: 8, cellsY: 8, cellsZ: 8
    });
    assert.deepEqual(
        getTerrainChunkKeysForSampleBounds(chunks, {
            minX: 3, maxX: 4, minY: 3, maxY: 4, minZ: 3, maxZ: 4
        }),
        ['0:0:0']
    );
    assert.ok(getTerrainChunkKeysForSampleBounds(chunks, {
        minX: 8, maxX: 8, minY: 8, maxY: 8, minZ: 8, maxZ: 8
    }).length > 1);
    assert.equal(isTerrainLateralBoundaryChunk(chunks.find((chunk) => chunk.key === '0:1:1'), 24), true);
    assert.equal(isTerrainLateralBoundaryChunk(chunks.find((chunk) => chunk.key === '1:1:1'), 24), false);

    const nonCubicChunks = createTerrainChunkDescriptors({ x: 24, y: 8, z: 16 }, 8);
    assert.equal(nonCubicChunks.length, 6);
    assert.deepEqual(nonCubicChunks.at(-1), {
        key: '2:0:1', x: 2, y: 0, z: 1,
        startX: 16, startY: 0, startZ: 8,
        cellsX: 8, cellsY: 8, cellsZ: 8
    });
});

test('terrain LOD filters isolated density spikes instead of growing phantom geometry', async () => {
    const { buildTerrainChunkGeometry } = await loadEsmModuleFromRepo(
        'engine/core/terrain/TerrainChunkMesher.js'
    );
    const THREE = createFakeThree();
    const resolution = { x: 8, y: 8, z: 8 };
    const points = 9;
    const density = new Float32Array(points * points * points).fill(-1);
    density[4 + points * (4 + points * 4)] = 0.1;
    const chunk = {
        key: '0:0:0', x: 0, y: 0, z: 0,
        startX: 0, startY: 0, startZ: 0,
        cellsX: 8, cellsY: 8, cellsZ: 8
    };

    const detailed = buildTerrainChunkGeometry(THREE, {
        density, resolution, size: { x: 8, y: 8, z: 8 }, chunk, lodStep: 1
    });
    const coarse = buildTerrainChunkGeometry(THREE, {
        density, resolution, size: { x: 8, y: 8, z: 8 }, chunk, lodStep: 2,
        lodDensityCaches: new Map()
    });

    assert.ok(detailed.getIndex().count > 0);
    assert.equal(coarse.getIndex().count, 0);
});

test('terrain LOD boundary sampling matches the coarse face triangulation', async () => {
    const {
        sampleTerrainBoundaryDensity,
        sampleTerrainLodDensity
    } = await loadEsmModuleFromRepo('engine/core/terrain/TerrainChunkMesher.js');
    const resolution = { x: 8, y: 8, z: 8 };
    const points = 9;
    const density = new Float32Array(points * points * points);
    const index = (x, y, z) => x + points * (y + points * z);
    for (let z = 0; z <= 8; z += 1) {
        for (let y = 0; y <= 8; y += 1) {
            for (let x = 0; x <= 8; x += 1) {
                density[index(x, y, z)] = x * 0.03 + y * y * 0.07 - z * 0.11;
            }
        }
    }
    density[index(4, 3, 3)] = 1000;
    const caches = new Map();
    const options = { density, resolution, lodDensityCaches: caches };
    const d00 = sampleTerrainLodDensity(density, resolution, 4, 2, 2, 2, new Map());
    const d11 = sampleTerrainLodDensity(density, resolution, 4, 4, 4, 2, new Map());
    const constrained = sampleTerrainBoundaryDensity(options, 'maxX', { x: 4, y: 3, z: 3 }, 2);

    assert.ok(Math.abs(constrained - (d00 + d11) * 0.5) < 1e-6);
    assert.ok(Math.abs(constrained - density[index(4, 3, 3)]) > 100);
});

test('adjacent terrain chunks share a crack-free contour across different LODs', async () => {
    const {
        buildTerrainChunkGeometry,
        createTerrainChunkDescriptors
    } = await loadEsmModuleFromRepo('engine/core/terrain/TerrainChunkMesher.js');
    const THREE = createFakeThree();
    const resolution = { x: 16, y: 8, z: 8 };
    const pointsX = 17;
    const pointsY = 9;
    const density = new Float32Array(pointsX * pointsY * 9);
    const index = (x, y, z) => x + pointsX * (y + pointsY * z);
    for (let z = 0; z <= 8; z += 1) {
        for (let y = 0; y <= 8; y += 1) {
            for (let x = 0; x <= 16; x += 1) {
                density[index(x, y, z)] = y - 3.25 - Math.sin(z * 1.17) * 0.8 + Math.sin(x * 0.4) * 0.05;
            }
        }
    }
    const [fineChunk, coarseChunk] = createTerrainChunkDescriptors(resolution, 8);
    const caches = new Map();
    const fine = buildTerrainChunkGeometry(THREE, {
        density, resolution, size: { x: 16, y: 8, z: 8 }, chunk: fineChunk,
        lodStep: 1, boundaryLodSteps: { maxX: 2 }, lodDensityCaches: caches
    });
    const coarse = buildTerrainChunkGeometry(THREE, {
        density, resolution, size: { x: 16, y: 8, z: 8 }, chunk: coarseChunk,
        lodStep: 2, lodDensityCaches: caches
    });
    const finePositions = fine.getAttribute('position').array;
    const coarsePositions = coarse.getAttribute('position').array;
    const coarseIndices = coarse.getIndex().array;
    const read = (positions, vertex) => [positions[vertex * 3], positions[vertex * 3 + 1], positions[vertex * 3 + 2]];
    const coarseEdges = [];
    for (let triangle = 0; triangle < coarseIndices.length; triangle += 3) {
        const vertices = [coarseIndices[triangle], coarseIndices[triangle + 1], coarseIndices[triangle + 2]];
        [[0, 1], [1, 2], [2, 0]].forEach(([a, b]) => {
            const start = read(coarsePositions, vertices[a]);
            const end = read(coarsePositions, vertices[b]);
            if (Math.abs(start[0] + 4) < 1e-5 && Math.abs(end[0] + 4) < 1e-5) {
                coarseEdges.push([[start[1], start[2]], [end[1], end[2]]]);
            }
        });
    }
    const distanceToSegment = (point, [start, end]) => {
        const dx = end[0] - start[0];
        const dy = end[1] - start[1];
        const lengthSquared = dx * dx + dy * dy;
        const t = lengthSquared > 0
            ? Math.max(0, Math.min(1, ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / lengthSquared))
            : 0;
        return Math.hypot(point[0] - (start[0] + dx * t), point[1] - (start[1] + dy * t));
    };
    const fineBoundary = [];
    for (let vertex = 0; vertex < finePositions.length / 3; vertex += 1) {
        const point = read(finePositions, vertex);
        if (Math.abs(point[0] - 4) < 1e-5) fineBoundary.push([point[1], point[2]]);
    }

    assert.ok(fineBoundary.length > 0);
    assert.ok(coarseEdges.length > 0);
    fineBoundary.forEach((point) => {
        assert.ok(Math.min(...coarseEdges.map((edge) => distanceToSegment(point, edge))) < 1e-4);
    });
});

test('terrain Geometry inspector groups sculpt, volume, LOD, physics, and asset controls', async () => {
    const { buildTerrainInspectorContent } = await loadEsmModuleFromRepo('engine/editor/terrain/TerrainInspectorController.js');
    const ui = {
        row: (label, content) => `<row label="${label}">${content}</row>`,
        header: (label) => `<header>${label}</header>`,
        checkbox: (id, checked) => `<input id="${id}" type="checkbox" ${checked ? 'checked' : ''}>`,
        input: (id, value, type, attrs) => `<input id="${id}" value="${value}" type="${type}" ${attrs}>`
    };
    const terrain = {
        type: 'Terrain',
        terrainEditEnabled: true,
        brushMode: 'smooth',
        brushRadius: 2,
        brushStrength: 0.5,
        brushFalloff: 0.7,
        voxelResolution: 40,
        voxelCellSize: 0.5,
        voxelGridResolution: { x: 40, y: 16, z: 40 },
        terrainSize: { x: 20, y: 8, z: 20 },
        isoLevel: 0,
        terrainColor: '#71865a',
        _density: new Float32Array(125),
        surfaceMesh: {
            geometry: {
                getAttribute: () => ({ count: 40 }),
                getIndex: () => ({ count: 60 })
            }
        }
    };
    const html = buildTerrainInspectorContent(terrain, {
        editorUI: ui,
        createInspectorSection: (title, content) => `<section title="${title}">${content}</section>`
    });

    assert.match(html, /Voxel Terrain/);
    assert.match(html, /id="terrain-brush-toggle"/);
    const sculptToggle = html.match(/<button[^>]+id="terrain-brush-toggle"[\s\S]*?<\/button>/)?.[0] || '';
    assert.match(sculptToggle, /sculpt_edit\.svg/);
    assert.doesNotMatch(sculptToggle, /sculpt_sphere\.svg/);
    assert.match(html, /\.terrain-brush-button\.is-active\s*\{[^}]*background:var\(--editor-toggle-active\)/);
    assert.match(html, /#terrain-brush-toggle\.is-active \.terrain-masked-icon\s*\{[^}]*background:currentColor/);
    assert.match(html, /data-terrain-brush-mode="add"/);
    assert.match(html, /data-terrain-brush-mode="roof"/);
    assert.doesNotMatch(html, /data-terrain-brush-mode="remove"/);
    assert.match(html, /data-terrain-brush-mode="smooth"/);
    assert.match(html, /data-terrain-brush-mode="flatten"/);
    assert.match(html, /data-terrain-brush-mode="layer"/);
    assert.match(html, /sculpt_sphere\.svg/);
    assert.match(html, /sculpt_flatten\.svg/);
    assert.match(html, /sculpt_layer\.svg/);
    assert.match(html, /sculpt_roof\.svg/);
    assert.match(html, /--terrain-icon/);
    assert.match(html, /terrain-brush-radius-slider/);
    assert.match(html, /terrain-brush-strength-slider/);
    assert.match(html, /terrain-brush-falloff-slider/);
    assert.match(html, /<kbd>Ctrl<\/kbd>/);
    assert.match(html, /<kbd>Shift<\/kbd>/);
    assert.match(html, /terrain-cell-size-slider/);
    assert.match(html, /Grid Cells/);
    assert.match(html, /40 × 16 × 40/);
    assert.match(html, /terrain-size-x/);
    assert.match(html, /terrain-chunk-cells/);
    assert.match(html, /terrain-lod-enabled/);
    assert.match(html, /terrain-collision-enabled/);
    assert.match(html, /terrain-collision-lod/);
    assert.match(html, /Sculpt Tools/);
    assert.match(html, /Terrain Volume/);
    assert.match(html, /Level of Detail/);
    assert.match(html, /Terrain Physics/);
    assert.doesNotMatch(html, /Surface Material/);
    assert.match(html, /Asset &amp; Statistics|Asset & Statistics/);
    assert.match(html, /max="1000"/);
    assert.match(html, /value="0\.500"/);
    assert.match(html, /value="80"/);
    assert.match(html, /value="150"/);
    assert.match(html, /terrain-reset-flat/);
    assert.match(html, /20 triangles/);
    assert.doesNotMatch(html, /Fallback Color|terrain-color/);

    terrain.brushMode = 'flatten';
    terrain.brushFlattenSampleHeight = true;
    const flattenHtml = buildTerrainInspectorContent(terrain, {
        editorUI: ui,
        createInspectorSection: (title, sectionContent) => `<section title="${title}">${sectionContent}</section>`
    });
    assert.match(flattenHtml, /terrain-flatten-sample-height/);
    assert.match(flattenHtml, /terrain-flatten-height-slider/);
    assert.doesNotMatch(flattenHtml, /terrain-layer-height-slider/);

    terrain.brushMode = 'layer';
    const layerHtml = buildTerrainInspectorContent(terrain, {
        editorUI: ui,
        createInspectorSection: (title, sectionContent) => `<section title="${title}">${sectionContent}</section>`
    });
    assert.match(layerHtml, /terrain-layer-height-slider/);
    assert.doesNotMatch(layerHtml, /terrain-flatten-height-slider/);

    terrain.brushMode = 'roof';
    terrain.brushRoofHeight = 2;
    terrain.brushRoofThickness = 0.5;
    const roofHtml = buildTerrainInspectorContent(terrain, {
        editorUI: ui,
        createInspectorSection: (title, sectionContent) => `<section title="${title}">${sectionContent}</section>`
    });
    assert.match(roofHtml, /terrain-roof-height-slider/);
    assert.match(roofHtml, /terrain-roof-thickness-slider/);
    assert.doesNotMatch(roofHtml, /terrain-layer-height-slider/);
});

test('terrain is wired into creation, scene loading, commands, outliner, and Create menu', () => {
    const engineSource = fs.readFileSync(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8');
    const commandsSource = fs.readFileSync(path.join(REPO_ROOT, 'engine/editor/history/Commands.js'), 'utf8');
    const outlinerSource = fs.readFileSync(path.join(REPO_ROOT, 'engine/editor/outliner/OutlinerController.js'), 'utf8');
    const terrainSource = fs.readFileSync(path.join(REPO_ROOT, 'engine/core/Terrain.js'), 'utf8');
    const dataInspectorSource = fs.readFileSync(path.join(REPO_ROOT, 'engine/editor/inspector/DataInspectorController.js'), 'utf8');
    const gizmoSource = fs.readFileSync(path.join(REPO_ROOT, 'engine/editor/gizmos/TransformGizmoController.js'), 'utf8');
    const indexSource = fs.readFileSync(path.join(REPO_ROOT, 'index.html'), 'utf8');

    assert.match(engineSource, /createTerrain\(name, uuid = null, parent = null\)/);
    assert.match(engineSource, /if \(this\.hasSceneTerrain\(\)\) return null/);
    assert.match(engineSource, /Ignored an extra Terrain while loading the scene/);
    assert.match(engineSource, /data\.type === 'Terrain'/);
    assert.match(commandsSource, /this\.engine\.createTerrain/);
    assert.match(outlinerSource, /Terrain/);
    assert.match(terrainSource, /this\.editorTransformLocked = true/);
    assert.match(dataInspectorSource, /obj\.type === 'Terrain'[\s\S]*?transformSection/);
    assert.match(gizmoSource, /editorTransformLocked !== true/);
    assert.match(gizmoSource, /targetOwner\.type === 'Terrain'/);
    assert.match(indexSource, /uiAddGameObject\('Terrain'\)/);
});

test('terrain creation keeps one scene object while allowing standalone and renamed terrain assets', async () => {
    const { createObjectCreationController } = await loadEsmModuleFromRepo(
        'engine/editor/ui/ObjectCreationController.js'
    );
    const assetOnlyCalls = [];
    const historyCalls = [];
    const toastCalls = [];
    const existingTerrain = { type: 'Terrain', uuid: 'terrain-existing' };
    const engineWithTerrain = {
        gameObjects: [existingTerrain],
        hasSceneTerrain: () => true,
        async createTerrainAssetOnly(...args) {
            assetOnlyCalls.push(args);
            return 'models/Second.terrain.model';
        }
    };
    const createWindow = {
        THREE: {},
        projectRoot: 'C:/project',
        EditorModal: { prompt: async () => 'Second' },
        fetch: async () => ({ ok: true, json: async () => ({}) }),
        showToast: (...args) => toastCalls.push(args),
        refreshAssetSidebar() {}
    };
    const createController = createObjectCreationController({
        windowRef: createWindow,
        THREE: createWindow.THREE,
        CreateObjectCommand: class {},
        getEngine: () => engineWithTerrain,
        getHistory: () => ({ execute: (command) => historyCalls.push(command) }),
        getEditorModal: () => createWindow.EditorModal
    });

    await createController.uiAddGameObject('Terrain');
    assert.equal(assetOnlyCalls.length, 1);
    assert.equal(assetOnlyCalls[0][0], 'Second');
    assert.equal(assetOnlyCalls[0][1], 'C:/project');
    assert.equal(historyCalls.length, 0);
    assert.match(toastCalls[0][0], /already has a Terrain/);

    const commandCalls = [];
    class FakeCreateObjectCommand {
        constructor(...args) {
            commandCalls.push(args);
            this.createdObjectUUID = null;
        }
        execute() {
            this.createdObjectUUID = 'terrain-restored';
        }
    }
    const dropWindow = {
        THREE: {},
        fetch: async () => ({
            ok: true,
            async text() {
                return JSON.stringify({ metadata: { type: 'EDGEVoxelTerrain', version: 3 } });
            }
        })
    };
    const emptyEngine = {
        gameObjects: [],
        hasSceneTerrain: () => false,
        absolutizePath: (value) => `C:/project/${value}`
    };
    const dropController = createObjectCreationController({
        windowRef: dropWindow,
        THREE: dropWindow.THREE,
        CreateObjectCommand: FakeCreateObjectCommand,
        getEngine: () => emptyEngine,
        getHistory: () => ({ execute: (command) => command.execute() }),
        relativizePath: () => 'models/Renamed.model'
    });

    const restoredUUID = await dropController.uiCreateGameObjectFromModel(
        'C:/project/models/Renamed.model',
        { x: 10, y: 2, z: 4 }
    );
    assert.equal(restoredUUID, 'terrain-restored');
    assert.deepEqual(commandCalls[0], [
        emptyEngine,
        'Renamed',
        'Terrain',
        'models/Renamed.model',
        null
    ]);
});

test('terrain scenes reference external model assets with batched rendering and independent collision detail', () => {
    const terrainSource = fs.readFileSync(path.join(REPO_ROOT, 'engine/core/Terrain.js'), 'utf8');
    const engineSource = fs.readFileSync(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8');
    const saveSource = fs.readFileSync(path.join(REPO_ROOT, 'engine/editor/project/ProjectSaveController.js'), 'utf8');

    assert.match(terrainSource, /terrainAssetPath = `models\//);
    assert.match(terrainSource, /assetPath: this\.terrainAssetPath/);
    assert.doesNotMatch(terrainSource.match(/toJSON\(\)[\s\S]*?fromJSON\(data\)/)?.[0] || '', /density: encodeTerrainDensity/);
    assert.match(terrainSource, /new THREE\.BatchedMesh/);
    assert.match(terrainSource, /batch\.perObjectFrustumCulled = true/);
    assert.match(terrainSource, /batch\.sortObjects = false/);
    assert.match(terrainSource, /metalness: 0, side: THREE\.FrontSide/);
    assert.match(terrainSource, /this\.collisionLod = 0/);
    assert.match(terrainSource, /this\._buildChunkGeometry\(record, collisionLod, false\)/);
    assert.match(terrainSource, /record\.desiredLod = isTerrainLateralBoundaryChunk/);
    assert.match(terrainSource, /const collisionLod = this\._isBaked \|\| isTerrainLateralBoundaryChunk/);
    assert.doesNotMatch(terrainSource, /descriptor\.setActiveEvents/);
    assert.match(terrainSource, /TriMeshFlags/);
    assert.match(terrainSource, /FIX_INTERNAL_EDGES/);
    assert.match(engineSource, /updateTerrainRuntime\(this\.camera, this\.time\.deltaTime\)/);
    assert.match(saveSource, /saveTerrainAsset\(projectRoot/);
});

test('terrain resizing expands the voxel grid without scaling existing density', () => {
    const terrainSource = fs.readFileSync(path.join(REPO_ROOT, 'engine/core/Terrain.js'), 'utf8');
    const mesherSource = fs.readFileSync(path.join(REPO_ROOT, 'engine/core/terrain/TerrainChunkMesher.js'), 'utf8');

    assert.match(terrainSource, /this\.voxelCellSize = 0\.5/);
    assert.match(terrainSource, /MAX_TERRAIN_SIZE = 1000/);
    assert.match(terrainSource, /_fitGridToSampleBudget\(requested, this\.voxelCellSize\)/);
    assert.match(terrainSource, /Voxel Cell Size adjusted/);
    assert.match(terrainSource, /this\.lodNearDistance = 80/);
    assert.match(terrainSource, /this\.lodFarDistance = 150/);
    assert.match(terrainSource, /this\.voxelGridResolution = \{ x: 40, y: 16, z: 40 \}/);
    assert.match(terrainSource, /resizeUniformTerrainDensity\(\{/);
    assert.match(terrainSource, /gridResolution: \{ \.\.\.this\._getResolution\(\) \}/);
    assert.match(terrainSource, /cellSize: this\.voxelCellSize/);
    assert.match(mesherSource, /cellsY: Math\.min\(safeChunkCells, safeResolution\.y - startY\)/);
    assert.match(mesherSource, /geometry\.setAttribute\('uv'/);
    assert.match(mesherSource, /geometry\.setAttribute\('uv1'/);
    assert.match(mesherSource, /geometry\.setAttribute\('uv2'/);
});

test('terrain loads assigned materials without showing generic material properties', () => {
    const terrainSource = fs.readFileSync(path.join(REPO_ROOT, 'engine/core/Terrain.js'), 'utf8');
    const engineSource = fs.readFileSync(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8');
    const inspectorSource = fs.readFileSync(path.join(REPO_ROOT, 'engine/editor/inspector/InspectorRebuildController.js'), 'utf8');
    const shellSource = fs.readFileSync(path.join(REPO_ROOT, 'engine/editor/inspector/InspectorShellController.js'), 'utf8');

    assert.match(terrainSource, /setTerrainMaterialAsset\(path, engine/);
    assert.match(terrainSource, /materialPath: this\.terrainMaterialPath/);
    assert.match(engineSource, /go\.loadTerrainMaterial\(this\)/);
    assert.match(shellSource, /obj\.type === 'Terrain'/);
    const terrainRenderBlock = inspectorSource.match(
        /if \(obj\.type === 'Terrain'\) \{[\s\S]*?\n\s*if \(obj\.type === 'GameObject'\)/
    )?.[0] || '';
    assert.doesNotMatch(terrainRenderBlock, /buildMatInspectorHTML|bindMatInspectorEvents/);
    assert.match(terrainRenderBlock, /buildTerrainTexturePaintInspectorContent/);
    assert.match(inspectorSource, /UV mapping and triplanar projection/);
});

test('uniform terrain resize preserves sculpted samples at identical world coordinates', async () => {
    const { resizeUniformTerrainDensity } = await loadEsmModuleFromRepo(
        'engine/core/terrain/TerrainGridResize.js'
    );
    const sourceResolution = { x: 4, y: 2, z: 4 };
    const targetResolution = { x: 8, y: 4, z: 6 };
    const sourcePointsX = sourceResolution.x + 1;
    const sourcePointsY = sourceResolution.y + 1;
    const targetPointsX = targetResolution.x + 1;
    const targetPointsY = targetResolution.y + 1;
    const sourceIndex = (x, y, z) => x + sourcePointsX * (y + sourcePointsY * z);
    const targetIndex = (x, y, z) => x + targetPointsX * (y + targetPointsY * z);
    const source = new Float32Array(
        sourcePointsX * sourcePointsY * (sourceResolution.z + 1)
    );
    for (let i = 0; i < source.length; i += 1) source[i] = -1000 - i;
    source[sourceIndex(2, 1, 2)] = 7.25;
    source[sourceIndex(3, 2, 3)] = -3.5;

    const resized = resizeUniformTerrainDensity({
        source,
        sourceResolution,
        targetResolution,
        cellSize: 0.5
    });
    const offset = { x: 2, y: 1, z: 1 };

    assert.equal(resized[targetIndex(2 + offset.x, 1 + offset.y, 2 + offset.z)], 7.25);
    assert.equal(resized[targetIndex(3 + offset.x, 2 + offset.y, 3 + offset.z)], -3.5);
    assert.equal(
        -sourceResolution.x * 0.25 + 2 * 0.5,
        -targetResolution.x * 0.25 + (2 + offset.x) * 0.5
    );
    assert.equal(resized.length, 9 * 5 * 7);
});

test('terrain texture paint stores normalized RGBA weights and exposes them as geometry data', async () => {
    const {
        TERRAIN_PAINT_ATTRIBUTE,
        applyTerrainPaintAttribute,
        createTerrainPaintWeights,
        paintTerrainTextureWeights
    } = await loadEsmModuleFromRepo('engine/core/terrain/TerrainTexturePaint.js');
    const THREE = createFakeThree();
    const resolution = { x: 4, y: 4, z: 4 };
    const points = 5;
    const density = new Float32Array(points * points * points);
    const index = (x, y, z) => x + points * (y + points * z);
    for (let z = 0; z < points; z += 1) {
        for (let y = 0; y < points; y += 1) {
            for (let x = 0; x < points; x += 1) density[index(x, y, z)] = y - 2;
        }
    }
    const weights = createTerrainPaintWeights(resolution);
    const bounds = paintTerrainTextureWeights({
        weights, density, resolution, size: { x: 4, y: 4, z: 4 },
        point: { x: 0, y: 0, z: 0 }, radius: 1.5, strength: 1,
        falloff: 0.5, layerIndex: 1, mode: 'paint', cellSize: 1, isoLevel: 0
    });
    const centerOffset = index(2, 2, 2) * 4;
    assert.ok(bounds);
    assert.equal(weights[centerOffset], 0);
    assert.equal(weights[centerOffset + 1], 255);
    assert.equal([...weights.subarray(centerOffset, centerOffset + 4)].reduce((sum, value) => sum + value, 0), 255);

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3));
    applyTerrainPaintAttribute(THREE, geometry, {
        weights, resolution, size: { x: 4, y: 4, z: 4 },
        chunk: { startX: 0, startY: 0, startZ: 0, cellsX: 4, cellsY: 4, cellsZ: 4 }
    });
    const attribute = geometry.getAttribute(TERRAIN_PAINT_ATTRIBUTE);
    assert.equal(attribute.itemSize, 4);
    assert.deepEqual([...attribute.array], [0, 1, 0, 0]);
});

test('terrain texture layers preserve optional PBR maps and normalized top/side/bottom regions', async () => {
    const { normalizeTerrainTextureLayers } = await loadEsmModuleFromRepo(
        'engine/core/terrain/TerrainTexturePaint.js'
    );
    const [layer] = normalizeTerrainTextureLayers([{
        name: 'Cliff', texturePath: 'textures/cliff.png', normalPath: 'textures/cliff_n.png',
        roughnessPath: 'textures/cliff_r.png', mapping: 'triplanar', multiTexture: true, triplanarBlend: 6,
        subLayers: [
            { axis: 'x', texturePath: 'textures/cliff_side.png' },
            { axis: 'y', texturePath: 'textures/legacy_y.png' }
        ]
    }]);
    assert.equal(layer.normalPath, 'textures/cliff_n.png');
    assert.equal(layer.roughnessPath, 'textures/cliff_r.png');
    assert.equal(layer.triplanarBlend, 6);
    assert.equal(layer.multiTexture, true);
    assert.deepEqual(layer.subLayers.map((entry) => entry.region), ['top', 'side', 'bottom']);
    assert.equal(layer.subLayers[0].texturePath, 'textures/cliff.png');
    assert.equal(layer.subLayers[1].texturePath, 'textures/cliff_side.png');
    assert.equal(layer.subLayers[2].normalPath, 'textures/cliff_n.png');

    const [uvLayer] = normalizeTerrainTextureLayers([{ texturePath: 'a.png', mapping: 'uv', multiTexture: true }]);
    assert.equal(uvLayer.multiTexture, false);
});

test('terrain MultiTexture preserves independent mapping, tiling and blend for each direction', async () => {
    const { normalizeTerrainTextureLayers } = await loadEsmModuleFromRepo('engine/core/terrain/TerrainTexturePaint.js');
    const { syncTerrainPaintMaterialGraph } = await loadEsmModuleFromRepo('engine/core/terrain/TerrainMaterialGraph.js');
    const { compileMaterialShaderGraph, compileMaterialShaderGraphGpuProgram } = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const [layer] = normalizeTerrainTextureLayers([{
        texturePath: 'top.png', mapping: 'triplanar', multiTexture: true, tiling: 4, triplanarBlend: 1,
        subLayers: [
            { region: 'top', texturePath: 'top.png', mapping: 'triplanar', tiling: 2, triplanarBlend: 2 },
            { region: 'side', texturePath: 'side.png', mapping: 'uv', tiling: 6, triplanarBlend: 4 },
            { region: 'bottom', texturePath: 'bottom.png', mapping: 'triplanar', tiling: 10, triplanarBlend: 8 }
        ]
    }]);
    assert.deepEqual(layer.subLayers.map(({ mapping, tiling, triplanarBlend }) => ({ mapping, tiling, triplanarBlend })), [
        { mapping: 'triplanar', tiling: 2, triplanarBlend: 2 },
        { mapping: 'uv', tiling: 6, triplanarBlend: 4 },
        { mapping: 'triplanar', tiling: 10, triplanarBlend: 8 }
    ]);
    const graph = syncTerrainPaintMaterialGraph({ userData: {}, color: '#ffffff' }, [layer], { skipApply: true });
    assert.deepEqual(['top', 'side', 'bottom'].map((region) => {
        const texture = graph.nodes.find((node) => node.id === `terrain-paint-albedo-0-${region}`);
        const mapping = graph.nodes.find((node) => node.id === `terrain-paint-mapping-0-${region}`);
        const blend = graph.nodes.find((node) => node.id === `terrain-paint-region-sharp-0-${region}`);
        assert.ok(graph.links.some((link) => link.from === mapping.id && link.to === texture.id));
        return { mapping: mapping.mappingType, tiling: texture.tiling[0], blend: blend.valueB };
    }), [
        { mapping: 'Triplanar', tiling: 2, blend: 2 },
        { mapping: 'Linear / UV', tiling: 6, blend: 4 },
        { mapping: 'Triplanar', tiling: 10, blend: 8 }
    ]);
    assert.equal(compileMaterialShaderGraphGpuProgram(compileMaterialShaderGraph(graph)).supported, true);
});

test('terrain texture paint supports erase/smooth history and persistent byte encoding', async () => {
    const { encodeTerrainBytes, decodeTerrainBytes } = await loadEsmModuleFromRepo(
        'engine/core/terrain/TerrainDensityCodec.js'
    );
    const { TerrainTexturePaintCommand } = await loadEsmModuleFromRepo(
        'engine/editor/terrain/TerrainEditingHistory.js'
    );
    const before = new Uint8Array([255, 0, 0, 0, 64, 191, 0, 0]);
    const after = new Uint8Array([0, 255, 0, 0, 128, 127, 0, 0]);
    const terrain = {
        values: new Uint8Array(before),
        applyTexturePaintPatch(indices, values) {
            indices.forEach((index, valueIndex) => { this.values[index] = values[valueIndex]; });
        }
    };
    const command = new TerrainTexturePaintCommand(terrain, before, after);
    command.execute();
    assert.deepEqual([...terrain.values], [...after]);
    command.undo();
    assert.deepEqual([...terrain.values], [...before]);
    assert.deepEqual([...decodeTerrainBytes(encodeTerrainBytes(after), after.length)], [...after]);
});

test('terrain Render inspector exposes texture layers, brush controls, mapping and node access', async () => {
    const { buildTerrainTexturePaintInspectorContent } = await loadEsmModuleFromRepo(
        'engine/editor/terrain/TerrainTexturePaintInspectorController.js'
    );
    const html = buildTerrainTexturePaintInspectorContent({
        type: 'Terrain', terrainTexturePaintEnabled: true, activeTerrainTextureLayer: 0,
        textureBrushRadius: 3, textureBrushStrength: 0.5, textureBrushFalloff: 0.65,
        terrainSize: { x: 20 }, terrainMaterialPath: 'materials/Terrain.mat',
        terrainTextureLayers: [{
            name: 'Grass', texturePath: 'textures/grass.png', normalPath: 'textures/grass_n.png',
            roughnessPath: 'textures/grass_r.png', tiling: 6, mapping: 'triplanar', multiTexture: true, triplanarBlend: 3,
            subLayers: [
                { region: 'top', texturePath: 'textures/grass_top.png' },
                { region: 'side', texturePath: 'textures/rock_side.png' },
                { region: 'bottom', texturePath: 'textures/rock_bottom.png' }
            ]
        }]
    }, {
        createInspectorSection: (title, content) => `<section title="${title}">${content}</section>`,
        engine: { absolutizePath: (value) => `C:/Project/${value}` }
    });
    assert.match(html, /Terrain Texture Layers/);
    assert.match(html, /Paint Textures/);
    assert.match(html, /grass\.png/);
    assert.match(html, /terrain-paint-radius-slider/);
    assert.match(html, /terrain-paint-strength-slider/);
    assert.match(html, /Triplanar/);
    assert.match(html, /Planar UV/);
    assert.match(html, /terrain-paint-blend-slider/);
    assert.match(html, />Blend</);
    assert.match(html, /Normal/);
    assert.match(html, /Roughness/);
    assert.match(html, /MultiTexture/);
    assert.match(html, /Top \/ Upward/);
    assert.match(html, /Sides/);
    assert.match(html, /Bottom \/ Downward/);
    assert.equal((html.match(/class="ins-input terrain-paint-mapping"/g) || []).length, 3);
    assert.equal((html.match(/class="ins-input terrain-paint-tiling"/g) || []).length, 3);
    assert.equal((html.match(/class="terrain-paint-blend-slider"/g) || []).length, 3);
    assert.doesNotMatch(html, /<div class="terrain-layer-map-grid">/);
    assert.match(html, /Fill Selected/);
    assert.match(html, /Edit Shader Nodes/);
});

test('terrain texture layers generate editable image, mapping, vertex-weight and blend nodes', () => {
    const graphSource = fs.readFileSync(path.join(REPO_ROOT, 'engine/core/terrain/TerrainMaterialGraph.js'), 'utf8');
    const terrainSource = fs.readFileSync(path.join(REPO_ROOT, 'engine/core/Terrain.js'), 'utf8');
    assert.match(graphSource, /type: 'vertexColor'/);
    assert.match(graphSource, /attributeName: TERRAIN_PAINT_ATTRIBUTE/);
    assert.match(graphSource, /type: 'mapping'/);
    assert.match(graphSource, /type: 'imageTexture'/);
    assert.match(graphSource, /type: 'mixColor'/);
    assert.match(graphSource, /type: 'normalMap'/);
    assert.match(graphSource, /type: 'rgbToBw'/);
    assert.match(graphSource, /triplanarAxis/);
    assert.match(graphSource, /region-normalized-/);
    assert.match(graphSource, /terrainPaintBaseColorLinks/);
    assert.match(graphSource, /terrainPaintSurfaceLinks/);
    assert.match(graphSource, /terrainPaintLayers/);
    assert.match(terrainSource, /texturePaint: \{/);
    assert.match(terrainSource, /weights: encodeTerrainBytes/);
    assert.match(terrainSource, /refreshTerrainPaintAttributes\(keys\)/);
});

test('terrain MultiTexture graph compiles albedo, normal and roughness for top, sides and bottom', async () => {
    const { syncTerrainPaintMaterialGraph } = await loadEsmModuleFromRepo(
        'engine/core/terrain/TerrainMaterialGraph.js'
    );
    const {
        compileMaterialShaderGraph,
        compileMaterialShaderGraphGpuProgram
    } = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const material = { userData: {}, color: '#ffffff', roughness: 0.8 };
    const graph = syncTerrainPaintMaterialGraph(material, [{
        name: 'Cliff', texturePath: 'textures/cliff.png', normalPath: 'textures/cliff_n.png',
        roughnessPath: 'textures/cliff_r.png', mapping: 'triplanar', multiTexture: true, triplanarBlend: 8,
        subLayers: [
            { region: 'top', texturePath: 'textures/top.png', normalPath: 'textures/top_n.png', roughnessPath: 'textures/top_r.png' },
            { region: 'side', texturePath: 'textures/side.png', normalPath: 'textures/side_n.png', roughnessPath: 'textures/side_r.png' },
            { region: 'bottom', texturePath: 'textures/bottom.png', normalPath: 'textures/bottom_n.png', roughnessPath: 'textures/bottom_r.png' }
        ]
    }], { skipApply: true });
    const regionTextures = graph.nodes.filter((node) => node.type === 'imageTexture' && node.mapProp === 'map');
    assert.deepEqual(regionTextures.map((node) => node.triplanarAxis).sort(), ['bottom', 'side', 'top']);
    assert.equal(graph.nodes.filter((node) => node.type === 'normalMap').length, 1);
    assert.equal(graph.nodes.filter((node) => node.type === 'rgbToBw').length, 1);
    const regionBlendNodes = graph.nodes.filter((node) => node.type === 'math' && node.operation === 'Power' && String(node.id).includes('region-sharp'));
    assert.equal(regionBlendNodes.length, 3);
    assert.ok(regionBlendNodes.every((node) => node.valueB === 8));
    assert.ok(graph.nodes.some((node) => node.id === 'terrain-paint-region-raw-0-top'));
    assert.ok(graph.nodes.some((node) => node.id === 'terrain-paint-region-raw-0-bottom'));

    const program = compileMaterialShaderGraphGpuProgram(compileMaterialShaderGraph(graph));
    assert.equal(program.supported, true);
    assert.equal(program.expressions.baseColor.glslType, 'vec3');
    assert.equal(program.expressions.normal.glslType, 'vec3');
    assert.equal(program.expressions.roughness.glslType, 'float');
    assert.match(program.expressions.baseColor.code, /texture2D/);
    assert.ok((program.expressions.baseColor.code.match(/texture2D/g) || []).length >= 4);
    const samplerRoles = program.uniforms
        .filter((uniform) => uniform.type === 'sampler2D')
        .map((uniform) => uniform.mapProp);
    assert.ok(samplerRoles.includes('map'));
    assert.ok(samplerRoles.includes('normalMap'));
    assert.ok(samplerRoles.includes('roughnessMap'));

    const singleMaterial = { userData: {}, color: '#ffffff', roughness: 0.8 };
    const singleGraph = syncTerrainPaintMaterialGraph(singleMaterial, [{
        name: 'Grass', texturePath: 'textures/grass.png', mapping: 'triplanar', triplanarBlend: 5
    }], { skipApply: true });
    const singleProgram = compileMaterialShaderGraphGpuProgram(compileMaterialShaderGraph(singleGraph));
    assert.equal(singleProgram.supported, true);
    assert.match(singleProgram.expressions.baseColor.code, /shaderGraphTriplanarWeights/);
    assert.ok(singleProgram.uniforms.some((uniform) => uniform.key === 'triplanarBlend' && uniform.value === 5));
});

test('terrain render inspector separates Geometry sculpting from Shader painting', () => {
    const inspectorSource = fs.readFileSync(
        path.join(REPO_ROOT, 'engine/editor/inspector/InspectorRebuildController.js'),
        'utf8'
    );
    assert.match(inspectorSource, /obj\.type === 'Terrain'[\s\S]*?buildRenderSubTabsHtml\(activeTerrainRenderSubTab\)/);
    assert.match(inspectorSource, /activeTerrainRenderSubTab === 'model'[\s\S]*?buildTerrainInspectorContent/);
    assert.match(inspectorSource, /activeTerrainRenderSubTab === 'material'[\s\S]*?buildTerrainTexturePaintInspectorContent/);
    assert.match(inspectorSource, /window\.inspectorTab === 'render'\s*&&\s*obj\.type === 'Terrain'/);
    assert.doesNotMatch(inspectorSource, /window\.inspectorTab === 'data'[\s\S]{0,180}?buildTerrainInspectorContent/);
});
