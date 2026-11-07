import * as THREE from 'three';
import { GameObject } from './GameObject.js?v=188';
import { rapierCollisionGroups } from './physics/CollisionGroups.js';
import {
    TERRAIN_LOD_STEPS,
    buildTerrainChunkGeometry,
    createTerrainChunkDescriptors,
    geometryToTerrainTrimesh,
    getCompatibleTerrainLodStep,
    getTerrainChunkCenter,
    getTerrainChunkKeysForSampleBounds,
    isTerrainLateralBoundaryChunk,
    normalizeTerrainChunkCells
} from './terrain/TerrainChunkMesher.js?v=6';
import {
    decodeTerrainBytes,
    decodeTerrainDensity,
    encodeTerrainBytes,
    encodeTerrainDensity
} from './terrain/TerrainDensityCodec.js?v=2';
import { resizeUniformTerrainDensity } from './terrain/TerrainGridResize.js?v=1';
import {
    MAX_TERRAIN_TEXTURE_LAYERS,
    applyTerrainPaintAttribute,
    createTerrainPaintWeights,
    normalizeTerrainTextureLayers,
    paintTerrainTextureWeights,
    resizeTerrainPaintWeights
} from './terrain/TerrainTexturePaint.js?v=5';
import { syncTerrainPaintMaterialGraph } from './terrain/TerrainMaterialGraph.js?v=10';
import { decodeBakedTerrainChunk } from './terrain/TerrainBakedMesh.js?v=1';

const MIN_AXIS_CELLS = 2;
const MAX_TERRAIN_SIZE = 1000;
const MAX_AXIS_CELLS = 8000;
const MAX_DENSITY_SAMPLES = 4_000_000;
const MIN_VOXEL_CELL_SIZE = 0.125;
const MAX_VOXEL_CELL_SIZE = 8;
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const normalizeEvenCells = (value, fallback = 2) => clamp(
    Math.round((Number.isFinite(Number(value)) ? Number(value) : fallback) * 0.5) * 2,
    MIN_AXIS_CELLS,
    MAX_AXIS_CELLS
);
const normalizeCellSize = (value, fallback = 0.5) => clamp(
    Number.isFinite(Number(value)) ? Number(value) : fallback,
    MIN_VOXEL_CELL_SIZE,
    MAX_VOXEL_CELL_SIZE
);
const resolutionAxes = (value, fallback = 2) => {
    const scalar = normalizeEvenCells(value, fallback);
    return {
        x: normalizeEvenCells(value?.x, scalar),
        y: normalizeEvenCells(value?.y, scalar),
        z: normalizeEvenCells(value?.z, scalar)
    };
};
const safeAssetName = (value) => String(value || 'Terrain')
    .replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '') || 'Terrain';

export class Terrain extends GameObject {
    constructor(name = 'Terrain', uuid = null, baked = false) {
        super(name, uuid);
        this.type = 'Terrain';
        this.editorTransformLocked = true;
        // The density field is mapped in world units. Every axis uses the same
        // cell size; resizing changes the number of cells instead of scaling them.
        this.voxelCellSize = 0.5;
        this.voxelGridResolution = { x: 40, y: 16, z: 40 };
        this.voxelResolution = this.voxelGridResolution.x;
        this.terrainSize = new THREE.Vector3(20, 8, 20);
        this.isoLevel = 0;
        this.brushMode = 'add';
        this.brushRadius = 1.5;
        this.brushStrength = 0.65;
        this.brushFalloff = 0.7;
        this.brushFlattenSampleHeight = true;
        this.brushFlattenHeight = 0;
        this.brushLayerHeight = 1;
        this.brushRoofHeight = 2;
        this.brushRoofThickness = 2;
        this.terrainEditEnabled = false;
        this.terrainColor = '#71865a';
        this.terrainTexturePaintEnabled = false;
        this.textureBrushRadius = 3;
        this.textureBrushStrength = 0.5;
        this.textureBrushFalloff = 0.65;
        this.activeTerrainTextureLayer = 0;
        this.terrainTextureLayers = [];

        this.chunkCells = 8;
        this.lodEnabled = true;
        this.lodNearDistance = 80;
        this.lodFarDistance = 150;
        this.lodHysteresis = 0.12;
        this.lodUpdateInterval = 0.2;
        this.maxLodChunkRebuildsPerFrame = 2;
        this.collisionEnabled = true;
        this.collisionLod = 0;
        this.physicsType = 'STATIC';
        this.colliderType = 'MESH';
        this.friction = 1;
        this.restitution = 0;

        this.terrainAssetPath = `models/${safeAssetName(name)}_${String(this.uuid).slice(0, 8)}.terrain.model`;
        this._terrainAssetDirty = true;
        this._isBaked = !!baked;
        this._density = baked ? new Float32Array(0) : new Float32Array(this._sampleCount());
        this._terrainPaintWeights = baked ? new Uint8Array(0) : createTerrainPaintWeights(this._getResolution());
        this._terrainChunks = new Map();
        this._terrainChunkDescriptors = [];
        this._dirtyChunkKeys = new Set();
        this._lodChunkQueue = new Set();
        this._lodDensityCaches = new Map();
        this._terrainColliders = new Map();
        this._terrainRenderBatch = null;
        this._terrainRebuildQueued = false;
        this._terrainRebuildHandle = null;
        this._terrainRebuildUsesAnimationFrame = false;
        this._colliderRebuildDeferralDepth = 0;
        this._deferredColliderChunkKeys = new Set();
        this._lodElapsed = Number.POSITIVE_INFINITY;
        this._lastLodCameraPosition = new THREE.Vector3(Number.POSITIVE_INFINITY, 0, 0);

        this._fallbackTerrainMaterial = new THREE.MeshStandardMaterial({
            name: 'Terrain Material', color: this.terrainColor, roughness: 0.92,
            metalness: 0, side: THREE.FrontSide
        });
        this._terrainMaterial = this._fallbackTerrainMaterial;
        this.terrainMaterialPath = null;
        this.materialSlots = [null];
        this.materialSlotNames = ['Terrain Surface'];
        this.activeMaterialSlotIndex = 0;
        this.surfaceMesh = new THREE.Group();
        this.surfaceMesh.name = `${name}_Surface`;
        this.surfaceMesh.userData.gameObject = this;
        this.surfaceMesh.userData.isTerrainSurface = true;
        this.mesh.add(this.surfaceMesh);
        if (!baked) this.resetFlat();
    }

    _enforceFixedTransform() {
        if (!this.mesh) return;
        this.mesh.position.set(0, 0, 0);
        this.mesh.rotation.set(0, 0, 0);
        this.mesh.scale.set(1, 1, 1);
        this.mesh.updateMatrixWorld(true);
    }

    setPosition() { this._enforceFixedTransform(); return false; }
    setRotation() { this._enforceFixedTransform(); return false; }
    setScale() { this._enforceFixedTransform(); return false; }
    setParent(newParent) {
        if (newParent) {
            if (!this.mesh.parent && this._engine?.scene) this._engine.scene.add(this.mesh);
            this._enforceFixedTransform();
            return false;
        }
        super.setParent(null);
        this._enforceFixedTransform();
        return true;
    }

    _getResolution(resolution = this.voxelGridResolution) {
        return resolutionAxes(resolution, this.voxelResolution || 2);
    }

    _sampleCount(resolution = this.voxelGridResolution) {
        const axes = this._getResolution(resolution);
        return (axes.x + 1) * (axes.y + 1) * (axes.z + 1);
    }

    _isGridWithinBudget(resolution) {
        const sampleCount = this._sampleCount(resolution);
        if (sampleCount <= MAX_DENSITY_SAMPLES) return true;
        console.warn(`[Terrain] Grid resize ignored: ${sampleCount.toLocaleString()} density samples exceeds the ${MAX_DENSITY_SAMPLES.toLocaleString()} sample safety limit.`);
        return false;
    }

    _fitGridToSampleBudget(size, preferredCellSize = this.voxelCellSize) {
        const requestedSize = {
            x: Math.max(MIN_VOXEL_CELL_SIZE * MIN_AXIS_CELLS, Number(size?.x) || this.terrainSize.x),
            y: Math.max(MIN_VOXEL_CELL_SIZE * MIN_AXIS_CELLS, Number(size?.y) || this.terrainSize.y),
            z: Math.max(MIN_VOXEL_CELL_SIZE * MIN_AXIS_CELLS, Number(size?.z) || this.terrainSize.z)
        };
        const buildResolution = (cellSize) => ({
            x: normalizeEvenCells(requestedSize.x / cellSize, this.voxelGridResolution.x),
            y: normalizeEvenCells(requestedSize.y / cellSize, this.voxelGridResolution.y),
            z: normalizeEvenCells(requestedSize.z / cellSize, this.voxelGridResolution.z)
        });
        let cellSize = normalizeCellSize(preferredCellSize, this.voxelCellSize);
        let resolution = buildResolution(cellSize);
        while (this._sampleCount(resolution) > MAX_DENSITY_SAMPLES
            && cellSize < MAX_VOXEL_CELL_SIZE) {
            cellSize = normalizeCellSize(cellSize + MIN_VOXEL_CELL_SIZE, MAX_VOXEL_CELL_SIZE);
            resolution = buildResolution(cellSize);
        }
        return {
            cellSize,
            resolution,
            size: {
                x: resolution.x * cellSize,
                y: resolution.y * cellSize,
                z: resolution.z * cellSize
            },
            fits: this._sampleCount(resolution) <= MAX_DENSITY_SAMPLES
        };
    }

    _gridIndex(x, y, z, resolution = this.voxelGridResolution) {
        const axes = this._getResolution(resolution);
        return x + (axes.x + 1) * (y + (axes.y + 1) * z);
    }

    _gridToLocal(x, y, z, resolution = this.voxelGridResolution, size = this.terrainSize) {
        const axes = this._getResolution(resolution);
        return {
            x: -size.x * 0.5 + (x / axes.x) * size.x,
            y: -size.y * 0.5 + (y / axes.y) * size.y,
            z: -size.z * 0.5 + (z / axes.z) * size.z
        };
    }

    _flatDensityAtPoint(point, size = this.terrainSize) {
        const halfX = size.x * 0.5;
        const halfY = size.y * 0.5;
        const halfZ = size.z * 0.5;
        return Math.min(
            -point.y,
            halfX - Math.abs(point.x),
            halfZ - Math.abs(point.z),
            point.y + halfY
        );
    }

    _setGridMetadata(cellSize, resolution) {
        this.voxelCellSize = normalizeCellSize(cellSize, this.voxelCellSize);
        this.voxelGridResolution = this._getResolution(resolution);
        this.voxelResolution = this.voxelGridResolution.x;
        this.terrainSize.set(
            this.voxelGridResolution.x * this.voxelCellSize,
            this.voxelGridResolution.y * this.voxelCellSize,
            this.voxelGridResolution.z * this.voxelCellSize
        );
    }

    _disposeChunkRecords() {
        this._disposeRenderBatch();
        this._terrainChunks.forEach((record) => {
            if (record.mesh?.parent) record.mesh.parent.remove(record.mesh);
            record.mesh?.geometry?.dispose();
        });
        this._terrainChunks.clear();
        this._terrainChunkDescriptors = [];
        this._dirtyChunkKeys.clear();
        this._lodChunkQueue.clear();
        this._deferredColliderChunkKeys.clear();
    }

    _disposeRenderBatch() {
        if (!this._terrainRenderBatch) return;
        if (this._terrainRenderBatch.parent) this._terrainRenderBatch.parent.remove(this._terrainRenderBatch);
        this._terrainRenderBatch.dispose?.();
        this._terrainRenderBatch = null;
    }

    _getRenderGeometryReservation(geometry) {
        const vertices = geometry?.getAttribute?.('position')?.count || 0;
        const indices = geometry?.getIndex?.()?.count || 0;
        return {
            vertices: Math.max(64, Math.ceil(vertices * 1.35)),
            indices: Math.max(192, Math.ceil(indices * 1.35))
        };
    }

    _rebuildRenderBatch() {
        if (typeof THREE.BatchedMesh !== 'function') return false;
        const records = [...this._terrainChunks.values()];
        if (!records.length) return false;
        const reservations = records.map((record) => this._getRenderGeometryReservation(record.mesh.geometry));
        const totalVertices = reservations.reduce((total, entry) => total + entry.vertices, 0);
        const totalIndices = reservations.reduce((total, entry) => total + entry.indices, 0);
        const batch = new THREE.BatchedMesh(
            records.length,
            Math.max(1, totalVertices),
            Math.max(3, totalIndices),
            this._terrainMaterial
        );
        batch.name = `${this.name}_TerrainBatch`;
        batch.castShadow = true;
        batch.receiveShadow = true;
        batch.perObjectFrustumCulled = true;
        // Opaque terrain does not need a per-frame CPU depth sort.
        batch.sortObjects = false;
        batch.userData.gameObject = this;
        batch.userData.isTerrainSurface = true;
        if (this._terrainMaterial.customDepthMaterial) batch.customDepthMaterial = this._terrainMaterial.customDepthMaterial;
        if (this._terrainMaterial.customDistanceMaterial) batch.customDistanceMaterial = this._terrainMaterial.customDistanceMaterial;

        const matrix = new THREE.Matrix4();
        records.forEach((record, index) => {
            const reservation = reservations[index];
            const geometryId = batch.addGeometry(
                record.mesh.geometry,
                reservation.vertices,
                reservation.indices
            );
            const instanceId = batch.addInstance(geometryId);
            matrix.makeTranslation(record.mesh.position.x, record.mesh.position.y, record.mesh.position.z);
            batch.setMatrixAt(instanceId, matrix);
            batch.setVisibleAt(instanceId, record.triangles > 0);
            record.renderGeometryId = geometryId;
            record.renderInstanceId = instanceId;
        });

        const previous = this._terrainRenderBatch;
        this._terrainRenderBatch = batch;
        this.surfaceMesh.add(batch);
        if (previous) {
            if (previous.parent) previous.parent.remove(previous);
            previous.dispose?.();
        }
        return true;
    }

    _syncRenderChunk(record) {
        const batch = this._terrainRenderBatch;
        if (!batch || record?.renderGeometryId === undefined) return;
        try {
            batch.setGeometryAt(record.renderGeometryId, record.mesh.geometry);
            batch.setVisibleAt(record.renderInstanceId, record.triangles > 0);
        } catch (_error) {
            // Sculpting can make a chunk exceed its reserved range. Reallocate
            // only in that uncommon case; LOD changes fit inside the LOD0 range.
            this._rebuildRenderBatch();
        }
    }

    _invalidateLodDensityCaches() {
        this._lodDensityCaches.clear();
    }

    _createChunkRecords() {
        this._disposeChunkRecords();
        const resolution = this._getResolution();
        this.chunkCells = normalizeTerrainChunkCells(this.chunkCells, resolution);
        this._terrainChunkDescriptors = createTerrainChunkDescriptors(resolution, this.chunkCells);
        this._terrainChunkDescriptors.forEach((descriptor) => {
            const mesh = new THREE.Mesh(new THREE.BufferGeometry(), this._terrainMaterial);
            mesh.name = `${this.name}_Chunk_${descriptor.x}_${descriptor.y}_${descriptor.z}`;
            mesh.position.copy(getTerrainChunkCenter(THREE, descriptor, resolution, this.terrainSize));
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            mesh.userData.gameObject = this;
            mesh.userData.isTerrainSurface = true;
            mesh.userData.terrainChunkKey = descriptor.key;
            // BatchedMesh keeps one GPU submission while preserving per-chunk
            // frustum culling. Keep individual meshes only as geometry records.
            if (typeof THREE.BatchedMesh !== 'function') this.surfaceMesh.add(mesh);
            this._terrainChunks.set(descriptor.key, {
                descriptor, mesh, lod: 0, desiredLod: 0, triangles: 0, seamSignature: ''
            });
        });
    }

    _getChunkLodStep(record, lod = record?.desiredLod ?? record?.lod ?? 0) {
        if (!record) return 1;
        const requestedStep = TERRAIN_LOD_STEPS[clamp(lod, 0, TERRAIN_LOD_STEPS.length - 1)];
        return getCompatibleTerrainLodStep(record.descriptor, requestedStep);
    }

    _getChunkBoundaryLodSteps(record, lod = record?.desiredLod ?? record?.lod ?? 0) {
        if (!record) return {};
        const ownStep = this._getChunkLodStep(record, lod);
        const { x, y, z } = record.descriptor;
        const faces = [
            ['minX', -1, 0, 0], ['maxX', 1, 0, 0],
            ['minY', 0, -1, 0], ['maxY', 0, 1, 0],
            ['minZ', 0, 0, -1], ['maxZ', 0, 0, 1]
        ];
        const result = {};
        faces.forEach(([face, offsetX, offsetY, offsetZ]) => {
            const neighbor = this._terrainChunks.get(`${x + offsetX}:${y + offsetY}:${z + offsetZ}`);
            if (!neighbor) return;
            const neighborStep = this._getChunkLodStep(neighbor, neighbor.desiredLod);
            if (neighborStep > ownStep) result[face] = neighborStep;
        });
        return result;
    }

    _getChunkSeamSignature(record, lod = record?.desiredLod ?? record?.lod ?? 0) {
        return Object.entries(this._getChunkBoundaryLodSteps(record, lod))
            .sort(([left], [right]) => left.localeCompare(right))
            .map(([face, step]) => `${face}:${step}`)
            .join('|');
    }

    _buildChunkGeometry(record, lod = record.lod, includeLodSeams = true) {
        const geometry = buildTerrainChunkGeometry(THREE, {
            density: this._density,
            resolution: this._getResolution(),
            size: this.terrainSize,
            isoLevel: this.isoLevel,
            chunk: record.descriptor,
            lodStep: TERRAIN_LOD_STEPS[clamp(lod, 0, TERRAIN_LOD_STEPS.length - 1)],
            boundaryLodSteps: includeLodSeams ? this._getChunkBoundaryLodSteps(record, lod) : null,
            lodDensityCaches: this._lodDensityCaches
        });
        return applyTerrainPaintAttribute(THREE, geometry, {
            weights: this._terrainPaintWeights,
            resolution: this._getResolution(),
            size: this.terrainSize,
            chunk: record.descriptor
        });
    }

    _replaceChunkGeometry(record, lod = record.lod, updatePhysics = false) {
        if (!record) return null;
        const geometry = this._buildChunkGeometry(record, lod);
        const previous = record.mesh.geometry;
        record.mesh.geometry = geometry;
        record.lod = lod;
        record.seamSignature = this._getChunkSeamSignature(record, lod);
        record.mesh.userData.terrainLod = lod;
        const index = geometry.getIndex();
        const positions = geometry.getAttribute('position');
        record.triangles = index ? Math.floor(index.count / 3) : (positions ? Math.floor(positions.count / 3) : 0);
        this._syncRenderChunk(record);
        if (previous && previous !== geometry) previous.dispose();
        if (updatePhysics) this._rebuildChunkCollider(record);
        return geometry;
    }

    resetFlat() {
        if (this._isBaked) return false;
        this._invalidateLodDensityCaches();
        const resolution = this._getResolution();
        for (let z = 0; z <= resolution.z; z += 1) {
            for (let y = 0; y <= resolution.y; y += 1) {
                for (let x = 0; x <= resolution.x; x += 1) {
                    const point = this._gridToLocal(x, y, z, resolution);
                    this._density[this._gridIndex(x, y, z)] = this._flatDensityAtPoint(point);
                }
            }
        }
        this._terrainAssetDirty = true;
        this.rebuildGeometry();
    }

    rebuildGeometry() {
        if (this._isBaked) return false;
        this._enforceFixedTransform();
        this._invalidateLodDensityCaches();
        this._createChunkRecords();
        this._terrainChunks.forEach((record) => this._replaceChunkGeometry(record, 0, false));
        this._rebuildRenderBatch();
        this.gpuInstancer?.notifySurfaceChanged?.([...this._terrainChunks.keys()]);
        if (this.body && this.collisionEnabled) this.initPhysicsBody(this._engine);
        return this.surfaceMesh;
    }

    _cancelQueuedGeometryRebuild() {
        if (this._terrainRebuildHandle === null) return false;
        if (this._terrainRebuildUsesAnimationFrame && globalThis.cancelAnimationFrame) {
            globalThis.cancelAnimationFrame(this._terrainRebuildHandle);
        } else {
            globalThis.clearTimeout(this._terrainRebuildHandle);
        }
        this._terrainRebuildHandle = null;
        this._terrainRebuildQueued = false;
        return true;
    }

    _flushDirtyChunks() {
        const keys = [...this._dirtyChunkKeys];
        this._dirtyChunkKeys.clear();
        const deferColliders = this._colliderRebuildDeferralDepth > 0;
        keys.forEach((key) => {
            const record = this._terrainChunks.get(key);
            if (!record) return;
            this._replaceChunkGeometry(record, record.lod, !deferColliders);
            if (deferColliders) this._deferredColliderChunkKeys.add(key);
        });
    }

    beginColliderRebuildDeferral() {
        this._colliderRebuildDeferralDepth += 1;
        return this._colliderRebuildDeferralDepth;
    }

    endColliderRebuildDeferral() {
        if (this._colliderRebuildDeferralDepth <= 0) return false;

        // A final dab may still be waiting for the next animation frame. Build
        // its visual geometry now while collider rebuilding remains deferred.
        this._cancelQueuedGeometryRebuild();
        this._flushDirtyChunks();
        this._colliderRebuildDeferralDepth -= 1;
        if (this._colliderRebuildDeferralDepth > 0) return false;

        const keys = [...this._deferredColliderChunkKeys];
        this._deferredColliderChunkKeys.clear();
        keys.forEach((key) => {
            const record = this._terrainChunks.get(key);
            if (record) this._rebuildChunkCollider(record);
        });
        return keys.length > 0;
    }

    queueGeometryRebuild(chunkKeys = null) {
        const keys = Array.isArray(chunkKeys) && chunkKeys.length ? chunkKeys : [...this._terrainChunks.keys()];
        keys.forEach((key) => this._dirtyChunkKeys.add(key));
        if (this._terrainRebuildQueued) return;
        this._terrainRebuildQueued = true;
        this._terrainRebuildUsesAnimationFrame = typeof globalThis.requestAnimationFrame === 'function';
        const schedule = this._terrainRebuildUsesAnimationFrame
            ? globalThis.requestAnimationFrame.bind(globalThis)
            : (callback) => globalThis.setTimeout(callback, 0);
        this._terrainRebuildHandle = schedule(() => {
            this._terrainRebuildQueued = false;
            this._terrainRebuildHandle = null;
            this._flushDirtyChunks();
        });
    }

    _sampleDensityTrilinear(source, sourceResolution, nx, ny, nz) {
        const resolution = this._getResolution(sourceResolution);
        const sx = clamp(nx, 0, 1) * resolution.x;
        const sy = clamp(ny, 0, 1) * resolution.y;
        const sz = clamp(nz, 0, 1) * resolution.z;
        const x0 = Math.floor(sx); const y0 = Math.floor(sy); const z0 = Math.floor(sz);
        const x1 = Math.min(resolution.x, x0 + 1);
        const y1 = Math.min(resolution.y, y0 + 1);
        const z1 = Math.min(resolution.z, z0 + 1);
        const tx = sx - x0; const ty = sy - y0; const tz = sz - z0;
        const read = (x, y, z) => source[this._gridIndex(x, y, z, resolution)];
        const x00 = read(x0, y0, z0) * (1 - tx) + read(x1, y0, z0) * tx;
        const x10 = read(x0, y1, z0) * (1 - tx) + read(x1, y1, z0) * tx;
        const x01 = read(x0, y0, z1) * (1 - tx) + read(x1, y0, z1) * tx;
        const x11 = read(x0, y1, z1) * (1 - tx) + read(x1, y1, z1) * tx;
        return (x00 * (1 - ty) + x10 * ty) * (1 - tz) + (x01 * (1 - ty) + x11 * ty) * tz;
    }

    _resampleDensityWorld(source, sourceResolution, sourceSize, targetResolution, targetSize) {
        const target = this._getResolution(targetResolution);
        const result = new Float32Array(this._sampleCount(target));
        for (let z = 0; z <= target.z; z += 1) {
            for (let y = 0; y <= target.y; y += 1) {
                for (let x = 0; x <= target.x; x += 1) {
                    const point = this._gridToLocal(x, y, z, target, targetSize);
                    const nx = point.x / sourceSize.x + 0.5;
                    const ny = point.y / sourceSize.y + 0.5;
                    const nz = point.z / sourceSize.z + 0.5;
                    const inside = nx >= 0 && nx <= 1 && ny >= 0 && ny <= 1 && nz >= 0 && nz <= 1;
                    result[this._gridIndex(x, y, z, target)] = inside
                        ? this._sampleDensityTrilinear(source, sourceResolution, nx, ny, nz)
                        : this._flatDensityAtPoint(point, targetSize);
                }
            }
        }
        return result;
    }

    setVoxelCellSize(value) {
        if (this._isBaked) return false;
        const nextCellSize = normalizeCellSize(value, this.voxelCellSize);
        if (Math.abs(nextCellSize - this.voxelCellSize) < 1e-8) return false;
        const previousResolution = this._getResolution();
        const previousSize = this.terrainSize.clone();
        const previousDensity = this._density;
        const previousPaintWeights = this._terrainPaintWeights;
        const nextResolution = {
            x: normalizeEvenCells(previousSize.x / nextCellSize, previousResolution.x),
            y: normalizeEvenCells(previousSize.y / nextCellSize, previousResolution.y),
            z: normalizeEvenCells(previousSize.z / nextCellSize, previousResolution.z)
        };
        const nextSize = {
            x: nextResolution.x * nextCellSize,
            y: nextResolution.y * nextCellSize,
            z: nextResolution.z * nextCellSize
        };
        if (!this._isGridWithinBudget(nextResolution)) return false;
        const nextDensity = this._resampleDensityWorld(
            previousDensity, previousResolution, previousSize, nextResolution, nextSize
        );
        const nextPaintWeights = resizeTerrainPaintWeights({
            source: previousPaintWeights,
            sourceResolution: previousResolution,
            sourceSize: previousSize,
            targetResolution: nextResolution,
            targetSize: nextSize
        });
        this._setGridMetadata(nextCellSize, nextResolution);
        this.chunkCells = normalizeTerrainChunkCells(this.chunkCells, nextResolution);
        this._density = nextDensity;
        this._terrainPaintWeights = nextPaintWeights;
        this._terrainAssetDirty = true;
        this.rebuildGeometry();
        return true;
    }

    setResolution(value) {
        const nextXCells = normalizeEvenCells(value, this.voxelGridResolution.x);
        return this.setVoxelCellSize(this.terrainSize.x / nextXCells);
    }

    setChunkCells(value) {
        const next = normalizeTerrainChunkCells(value, this._getResolution());
        if (next === this.chunkCells) return false;
        this.chunkCells = next;
        this._terrainAssetDirty = true;
        this.rebuildGeometry();
        return true;
    }

    setTerrainSize(x, y, z) {
        if (this._isBaked) return false;
        const previousResolution = this._getResolution();
        const previousSize = this.terrainSize.clone();
        const previousDensity = this._density;
        const previousPaintWeights = this._terrainPaintWeights;
        const requested = {
            x: clamp(Number(x) || this.terrainSize.x, this.voxelCellSize * 2, MAX_TERRAIN_SIZE),
            y: clamp(Number(y) || this.terrainSize.y, this.voxelCellSize * 2, MAX_TERRAIN_SIZE),
            z: clamp(Number(z) || this.terrainSize.z, this.voxelCellSize * 2, MAX_TERRAIN_SIZE)
        };
        const fittedGrid = this._fitGridToSampleBudget(requested, this.voxelCellSize);
        if (!fittedGrid.fits) return false;
        const nextResolution = fittedGrid.resolution;
        const nextCellSize = fittedGrid.cellSize;
        const nextSize = fittedGrid.size;
        const cellSizeChanged = Math.abs(nextCellSize - this.voxelCellSize) > 1e-8;
        if (nextResolution.x === previousResolution.x
            && nextResolution.y === previousResolution.y
            && nextResolution.z === previousResolution.z
            && !cellSizeChanged) return false;

        const nextDensity = cellSizeChanged
            ? this._resampleDensityWorld(
                previousDensity, previousResolution, previousSize, nextResolution, nextSize
            )
            : resizeUniformTerrainDensity({
                source: previousDensity,
                sourceResolution: previousResolution,
                targetResolution: nextResolution,
                cellSize: this.voxelCellSize
            });
        const nextPaintWeights = resizeTerrainPaintWeights({
            source: previousPaintWeights,
            sourceResolution: previousResolution,
            sourceSize: previousSize,
            targetResolution: nextResolution,
            targetSize: nextSize
        });

        if (cellSizeChanged) {
            console.info(`[Terrain] Voxel Cell Size adjusted to ${nextCellSize.toFixed(3)} to keep the ${Math.max(requested.x, requested.y, requested.z).toFixed(1)} unit volume within the density budget.`);
        }
        this._setGridMetadata(nextCellSize, nextResolution);
        this.chunkCells = normalizeTerrainChunkCells(this.chunkCells, nextResolution);
        this._density = nextDensity;
        this._terrainPaintWeights = nextPaintWeights;
        this._terrainAssetDirty = true;
        this.rebuildGeometry();
        return true;
    }

    setTerrainColor(value) {
        this.terrainColor = String(value || '#71865a');
        this._fallbackTerrainMaterial.color.set(this.terrainColor);
        this._fallbackTerrainMaterial.needsUpdate = true;
    }

    _setTerrainRenderMaterial(material) {
        const nextMaterial = material || this._fallbackTerrainMaterial;
        this._terrainMaterial = nextMaterial;
        this._terrainChunks.forEach((record) => { record.mesh.material = nextMaterial; });
        if (this._terrainRenderBatch) {
            this._terrainRenderBatch.material = nextMaterial;
            if (nextMaterial.customDepthMaterial) this._terrainRenderBatch.customDepthMaterial = nextMaterial.customDepthMaterial;
            else if (this._terrainRenderBatch.customDepthMaterial) delete this._terrainRenderBatch.customDepthMaterial;
            if (nextMaterial.customDistanceMaterial) this._terrainRenderBatch.customDistanceMaterial = nextMaterial.customDistanceMaterial;
            else if (this._terrainRenderBatch.customDistanceMaterial) delete this._terrainRenderBatch.customDistanceMaterial;
        }
        nextMaterial.needsUpdate = true;
        return nextMaterial;
    }

    async setTerrainMaterialAsset(path, engine = this._engine) {
        const normalizedPath = typeof path === 'string' && path.trim()
            ? path.trim().replace(/\\/g, '/') : null;
        this.terrainMaterialPath = normalizedPath;
        this.materialSlots = [normalizedPath];
        this.materialSlotNames = ['Terrain Surface'];
        this.activeMaterialSlotIndex = 0;
        if (!normalizedPath) {
            this._setTerrainRenderMaterial(this._fallbackTerrainMaterial);
            this.syncTerrainTextureMaterialGraph(engine);
            return true;
        }
        if (!engine || typeof engine.loadMaterial !== 'function') return false;
        const material = await engine.loadMaterial(normalizedPath, this).catch((error) => {
            console.warn('[Terrain] Failed to load terrain material:', normalizedPath, error);
            return null;
        });
        if (!material) return false;
        this._setTerrainRenderMaterial(material);
        if (!this.terrainTextureLayers.length && Array.isArray(material.userData?.terrainPaintLayers)) {
            this.terrainTextureLayers = normalizeTerrainTextureLayers(material.userData.terrainPaintLayers);
            this.activeTerrainTextureLayer = 0;
            this._terrainAssetDirty = true;
        }
        this.syncTerrainTextureMaterialGraph(engine);
        return true;
    }

    async loadTerrainMaterial(engine = this._engine) {
        return this.setTerrainMaterialAsset(this.terrainMaterialPath, engine);
    }

    _getTerrainMaterialGraphOptions(engine = this._engine) {
        return {
            THREE,
            disposeTextures: false,
            loadTexture: (texturePath, mapProp = '', textureOptions = {}) => {
                if (!texturePath || !engine?.loadManagedTextureAsset) return null;
                return engine.loadManagedTextureAsset(texturePath, {
                    ...textureOptions,
                    flipY: !!this._terrainMaterial?.userData?.textureFlipY,
                    textureRole: mapProp
                });
            }
        };
    }

    syncTerrainTextureMaterialGraph(engine = this._engine) {
        if (!this._terrainMaterial) return null;
        return syncTerrainPaintMaterialGraph(
            this._terrainMaterial,
            this.terrainTextureLayers,
            this._getTerrainMaterialGraphOptions(engine)
        );
    }

    setTerrainTextureLayers(layers, engine = this._engine) {
        this.terrainTextureLayers = normalizeTerrainTextureLayers(layers);
        this.activeTerrainTextureLayer = clamp(
            this.activeTerrainTextureLayer,
            0,
            Math.max(0, this.terrainTextureLayers.length - 1)
        );
        this._terrainAssetDirty = true;
        this.syncTerrainTextureMaterialGraph(engine);
        return this.terrainTextureLayers;
    }

    updateTerrainTextureLayer(index, patch = {}, engine = this._engine) {
        const layerIndex = clamp(Math.floor(Number(index) || 0), 0, MAX_TERRAIN_TEXTURE_LAYERS - 1);
        if (!this.terrainTextureLayers[layerIndex]) return false;
        const next = this.terrainTextureLayers.map((layer, currentIndex) => (
            currentIndex === layerIndex ? { ...layer, ...patch } : layer
        ));
        this.setTerrainTextureLayers(next, engine);
        return true;
    }

    addTerrainTextureLayer(layer, engine = this._engine) {
        if (this.terrainTextureLayers.length >= MAX_TERRAIN_TEXTURE_LAYERS) return false;
        const index = this.terrainTextureLayers.length;
        const added = normalizeTerrainTextureLayers([{
            id: `terrain-layer-${Date.now().toString(36)}-${index}`,
            name: `Layer ${index + 1}`,
            tiling: 4,
            mapping: 'triplanar',
            ...layer
        }])[0];
        this.setTerrainTextureLayers([...this.terrainTextureLayers, added], engine);
        this.activeTerrainTextureLayer = index;
        return true;
    }

    removeTerrainTextureLayer(index, engine = this._engine) {
        const layerIndex = Math.floor(Number(index) || 0);
        if (layerIndex < 0 || layerIndex >= this.terrainTextureLayers.length) return false;
        const nextLayers = this.terrainTextureLayers.filter((_layer, currentIndex) => currentIndex !== layerIndex);
        for (let sample = 0; sample < this._terrainPaintWeights.length / MAX_TERRAIN_TEXTURE_LAYERS; sample += 1) {
            const offset = sample * MAX_TERRAIN_TEXTURE_LAYERS;
            const values = Array.from(this._terrainPaintWeights.subarray(offset, offset + MAX_TERRAIN_TEXTURE_LAYERS));
            values.splice(layerIndex, 1);
            values.push(0);
            let total = values.reduce((sum, value) => sum + value, 0);
            if (total <= 0) { values[0] = 255; total = 255; }
            let used = 0;
            values.forEach((value, channel) => {
                const normalized = channel === MAX_TERRAIN_TEXTURE_LAYERS - 1
                    ? 255 - used : clamp(Math.round(value / total * 255), 0, 255 - used);
                this._terrainPaintWeights[offset + channel] = normalized;
                used += normalized;
            });
        }
        this.setTerrainTextureLayers(nextLayers, engine);
        this.refreshTerrainPaintAttributes();
        return true;
    }

    fillTerrainTextureLayer(index = this.activeTerrainTextureLayer) {
        const layerIndex = clamp(Math.floor(Number(index) || 0), 0, MAX_TERRAIN_TEXTURE_LAYERS - 1);
        for (let sample = 0; sample < this._terrainPaintWeights.length / MAX_TERRAIN_TEXTURE_LAYERS; sample += 1) {
            const offset = sample * MAX_TERRAIN_TEXTURE_LAYERS;
            for (let channel = 0; channel < MAX_TERRAIN_TEXTURE_LAYERS; channel += 1) {
                this._terrainPaintWeights[offset + channel] = channel === layerIndex ? 255 : 0;
            }
        }
        this._terrainAssetDirty = true;
        this.refreshTerrainPaintAttributes();
        return true;
    }

    setCollisionEnabled(enabled) {
        this.collisionEnabled = !!enabled;
        this.physicsType = this.collisionEnabled ? 'STATIC' : 'NONE';
        if (this._engine) this.initPhysicsBody(this._engine);
    }

    _selectLod(distance, currentLod) {
        if (!this.lodEnabled) return 0;
        const hysteresis = clamp(Number(this.lodHysteresis) || 0, 0, 0.45);
        const near = Math.max(1, Number(this.lodNearDistance) || 80);
        const far = Math.max(near + 1, Number(this.lodFarDistance) || 150);
        if (currentLod === 0) return distance > near * (1 + hysteresis) ? 1 : 0;
        if (currentLod === 2) return distance < far * (1 - hysteresis) ? 1 : 2;
        if (distance < near * (1 - hysteresis)) return 0;
        if (distance > far * (1 + hysteresis)) return 2;
        return 1;
    }

    updateTerrainRuntime(camera, deltaTime = 1 / 60) {
        this._enforceFixedTransform();
        if (this._isBaked) return;
        if (!camera || !this._terrainChunks.size) return;
        this._lodElapsed += Math.max(0, Number(deltaTime) || 0);
        const cameraPosition = camera.getWorldPosition
            ? camera.getWorldPosition(new THREE.Vector3()) : camera.position;
        if (this._lodElapsed >= this.lodUpdateInterval) {
            this._lodElapsed = 0;
            this._lastLodCameraPosition.copy(cameraPosition);
            const resolution = this._getResolution();
            this._terrainChunks.forEach((record) => {
                const center = record.mesh.getWorldPosition(new THREE.Vector3());
                // The voxel field closes at the outer X/Z faces. Decimating that
                // final ring can spread nearby density into the closed face and
                // produce delayed wall/fan artifacts after the LOD queue catches up.
                // Keep only the perimeter ring detailed; interior chunks retain LOD.
                record.desiredLod = isTerrainLateralBoundaryChunk(
                    record.descriptor,
                    resolution
                ) ? 0 : (this.lodEnabled
                    ? this._selectLod(center.distanceTo(cameraPosition), record.lod)
                    : 0);
            });

            // Boundary matching is defined for a 2:1 transition. Relax repeatedly
            // so every face-neighbor pair differs by at most one LOD, independent
            // of map iteration order or the shape of a distance band.
            for (let pass = 0; pass < TERRAIN_LOD_STEPS.length; pass += 1) {
                let adjusted = false;
                this._terrainChunks.forEach((record) => {
                    const { x, y, z } = record.descriptor;
                    [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]].forEach(([ox, oy, oz]) => {
                        const neighbor = this._terrainChunks.get(`${x + ox}:${y + oy}:${z + oz}`);
                        if (!neighbor || neighbor.desiredLod <= record.desiredLod + 1) return;
                        neighbor.desiredLod = record.desiredLod + 1;
                        adjusted = true;
                    });
                });
                if (!adjusted) break;
            }
            this._terrainChunks.forEach((record) => {
                if (record.desiredLod !== record.lod
                    || record.seamSignature !== this._getChunkSeamSignature(record, record.desiredLod)) {
                    this._lodChunkQueue.add(record.descriptor.key);
                }
            });
        }
        let budget = Math.max(1, Math.floor(Number(this.maxLodChunkRebuildsPerFrame) || 2));
        for (const key of this._lodChunkQueue) {
            const record = this._terrainChunks.get(key);
            this._lodChunkQueue.delete(key);
            if (record && (record.desiredLod !== record.lod
                || record.seamSignature !== this._getChunkSeamSignature(record, record.desiredLod))) {
                this._replaceChunkGeometry(record, record.desiredLod, false);
            }
            if (--budget <= 0) break;
        }
    }

    sculptLocalPoint(localPoint, mode = this.brushMode, radius = this.brushRadius, strength = this.brushStrength, options = {}) {
        if (this._isBaked) return false;
        if (!localPoint) return false;
        const resolution = this._getResolution();
        const safeRadius = Math.max(0.05, Number(radius) || 0.05);
        const safeStrength = Math.max(0.001, Number(strength) || 0.001);
        const normalizedMode = ['add', 'remove', 'smooth', 'flatten', 'layer', 'roof'].includes(mode) ? mode : 'add';
        const isPlaneBrush = normalizedMode === 'flatten' || normalizedMode === 'layer' || normalizedMode === 'roof';
        const fallbackHeight = normalizedMode === 'layer'
            ? this.brushLayerHeight
            : normalizedMode === 'roof' ? this.brushRoofHeight : this.brushFlattenHeight;
        const targetHeight = clamp(
            options.targetHeight !== null && options.targetHeight !== undefined
                && Number.isFinite(Number(options.targetHeight))
                ? Number(options.targetHeight)
                : Number(fallbackHeight) || 0,
            -this.terrainSize.y * 0.5,
            this.terrainSize.y * 0.5
        );
        const roofThickness = clamp(
            Number.isFinite(Number(options.thickness)) ? Number(options.thickness) : Number(this.brushRoofThickness) || this.voxelCellSize,
            Math.max(this.voxelCellSize * 0.5, 0.05),
            this.terrainSize.y
        );
        const roofBottomHeight = targetHeight - roofThickness;
        const sourceDensity = normalizedMode === 'smooth' ? new Float32Array(this._density) : this._density;
        const minGrid = (coordinate, axis) => clamp(
            Math.floor((coordinate + this.terrainSize[axis] * 0.5 - safeRadius) / this.voxelCellSize),
            0,
            resolution[axis]
        );
        const maxGrid = (coordinate, axis) => clamp(
            Math.ceil((coordinate + this.terrainSize[axis] * 0.5 + safeRadius) / this.voxelCellSize),
            0,
            resolution[axis]
        );
        const bounds = {
            minX: minGrid(localPoint.x, 'x'), maxX: maxGrid(localPoint.x, 'x'),
            minY: minGrid(isPlaneBrush ? Math.min(localPoint.y, targetHeight, roofBottomHeight) : localPoint.y, 'y'),
            maxY: maxGrid(isPlaneBrush ? Math.max(localPoint.y, targetHeight) : localPoint.y, 'y'),
            minZ: minGrid(localPoint.z, 'z'), maxZ: maxGrid(localPoint.z, 'z')
        };
        let changed = false;
        for (let z = bounds.minZ; z <= bounds.maxZ; z += 1) {
            for (let y = bounds.minY; y <= bounds.maxY; y += 1) {
                for (let x = bounds.minX; x <= bounds.maxX; x += 1) {
                    const point = this._gridToLocal(x, y, z);
                    const dx = point.x - localPoint.x; const dy = point.y - localPoint.y; const dz = point.z - localPoint.z;
                    const distance = isPlaneBrush
                        ? Math.sqrt(dx * dx + dz * dz)
                        : Math.sqrt(dx * dx + dy * dy + dz * dz);
                    if (distance > safeRadius) continue;
                    const weight = Math.pow(1 - distance / safeRadius, 1 + clamp(this.brushFalloff, 0, 1) * 3);
                    const index = this._gridIndex(x, y, z);
                    const previous = this._density[index];
                    let next = previous;
                    if (normalizedMode === 'add') next = previous + safeStrength * weight;
                    else if (normalizedMode === 'remove') next = previous - safeStrength * weight;
                    else if (normalizedMode === 'smooth') {
                        let total = 0; let count = 0;
                        [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]].forEach(([ox, oy, oz]) => {
                            const sx = x + ox; const sy = y + oy; const sz = z + oz;
                            if (sx < 0 || sy < 0 || sz < 0
                                || sx > resolution.x || sy > resolution.y || sz > resolution.z) return;
                            total += sourceDensity[this._gridIndex(sx, sy, sz)]; count += 1;
                        });
                        if (count) next = previous + (total / count - previous) * clamp(safeStrength * weight, 0, 1);
                    } else {
                        // Horizontal signed-distance fields give the plane tools
                        // precise stopping points. Roof uses a finite positive
                        // band so the generated ceiling stays hollow underneath.
                        const targetDensity = normalizedMode === 'roof'
                            ? Math.min(targetHeight - point.y, point.y - roofBottomHeight)
                            : targetHeight - point.y;
                        const blend = clamp(safeStrength * weight, 0, 1);
                        if (normalizedMode === 'flatten') {
                            next = previous + (targetDensity - previous) * blend;
                        } else if (normalizedMode === 'layer' && targetDensity > previous) {
                            next = previous + (targetDensity - previous) * blend;
                        } else if (normalizedMode === 'roof') {
                            const clearanceFloor = Math.min(
                                localPoint.y + this.voxelCellSize * 0.5,
                                roofBottomHeight - this.voxelCellSize * 0.5
                            );
                            if (point.y > clearanceFloor) {
                                next = previous + (targetDensity - previous) * blend;
                            }
                        }
                    }
                    if (Math.abs(next - previous) > 1e-7) {
                        this._density[index] = next;
                        changed = true;
                    }
                }
            }
        }
        if (changed) {
            this._invalidateLodDensityCaches();
            this._terrainAssetDirty = true;
            this.queueGeometryRebuild(getTerrainChunkKeysForSampleBounds(this._terrainChunkDescriptors, bounds));
        }
        return changed;
    }

    sculptWorldPoint(worldPoint, mode = this.brushMode, radius = this.brushRadius, strength = this.brushStrength, options = {}) {
        return this.sculptLocalPoint(this.mesh.worldToLocal(worldPoint.clone()), mode, radius, strength, options);
    }

    refreshTerrainPaintAttributes(chunkKeys = null) {
        const keys = Array.isArray(chunkKeys) ? chunkKeys : [...this._terrainChunks.keys()];
        keys.forEach((key) => {
            const record = this._terrainChunks.get(key);
            if (!record?.mesh?.geometry) return;
            applyTerrainPaintAttribute(THREE, record.mesh.geometry, {
                weights: this._terrainPaintWeights,
                resolution: this._getResolution(),
                size: this.terrainSize,
                chunk: record.descriptor
            });
            this._syncRenderChunk(record);
        });
        this.gpuInstancer?.notifySurfaceChanged?.(keys);
        return keys.length;
    }

    paintTextureLocalPoint(localPoint, mode = 'paint', radius = this.textureBrushRadius, strength = this.textureBrushStrength) {
        if (this._isBaked) return false;
        const bounds = paintTerrainTextureWeights({
            weights: this._terrainPaintWeights,
            density: this._density,
            resolution: this._getResolution(),
            size: this.terrainSize,
            point: localPoint,
            radius,
            strength,
            falloff: this.textureBrushFalloff,
            layerIndex: this.activeTerrainTextureLayer,
            mode,
            isoLevel: this.isoLevel,
            cellSize: this.voxelCellSize
        });
        if (!bounds) return false;
        const keys = getTerrainChunkKeysForSampleBounds(this._terrainChunkDescriptors, bounds);
        this._terrainAssetDirty = true;
        this.refreshTerrainPaintAttributes(keys);
        return true;
    }

    paintTextureWorldPoint(worldPoint, mode = 'paint', radius = this.textureBrushRadius, strength = this.textureBrushStrength) {
        return this.paintTextureLocalPoint(this.mesh.worldToLocal(worldPoint.clone()), mode, radius, strength);
    }

    captureTexturePaintWeights() { return new Uint8Array(this._terrainPaintWeights); }

    restoreTexturePaintWeights(values) {
        if (!values || values.length !== this._terrainPaintWeights.length) return false;
        this._terrainPaintWeights.set(values);
        this._terrainAssetDirty = true;
        this.refreshTerrainPaintAttributes();
        return true;
    }

    applyTexturePaintPatch(indices, values) {
        if (!indices || !values || indices.length !== values.length) return false;
        const resolution = this._getResolution();
        const pointsX = resolution.x + 1;
        const pointsY = resolution.y + 1;
        const bounds = { minX: resolution.x, minY: resolution.y, minZ: resolution.z, maxX: 0, maxY: 0, maxZ: 0 };
        let changed = false;
        for (let patchIndex = 0; patchIndex < indices.length; patchIndex += 1) {
            const weightIndex = Number(indices[patchIndex]);
            if (weightIndex < 0 || weightIndex >= this._terrainPaintWeights.length) continue;
            this._terrainPaintWeights[weightIndex] = values[patchIndex];
            const sampleIndex = Math.floor(weightIndex / MAX_TERRAIN_TEXTURE_LAYERS);
            const z = Math.floor(sampleIndex / (pointsX * pointsY));
            const remainder = sampleIndex - z * pointsX * pointsY;
            const y = Math.floor(remainder / pointsX);
            const x = remainder - y * pointsX;
            bounds.minX = Math.min(bounds.minX, x); bounds.maxX = Math.max(bounds.maxX, x);
            bounds.minY = Math.min(bounds.minY, y); bounds.maxY = Math.max(bounds.maxY, y);
            bounds.minZ = Math.min(bounds.minZ, z); bounds.maxZ = Math.max(bounds.maxZ, z);
            changed = true;
        }
        if (!changed) return false;
        this._terrainAssetDirty = true;
        this.refreshTerrainPaintAttributes(getTerrainChunkKeysForSampleBounds(this._terrainChunkDescriptors, bounds));
        return true;
    }

    captureDensity() { return new Float32Array(this._density); }
    restoreDensity(values) {
        if (!values || values.length !== this._density.length) return false;
        this._density.set(values);
        this._invalidateLodDensityCaches();
        this._terrainAssetDirty = true;
        this.rebuildGeometry();
        return true;
    }

    applyDensityPatch(indices, values) {
        if (!indices || !values || indices.length !== values.length) return false;
        const resolution = this._getResolution();
        const pointsX = resolution.x + 1;
        const pointsY = resolution.y + 1;
        const bounds = {
            minX: resolution.x, minY: resolution.y, minZ: resolution.z,
            maxX: 0, maxY: 0, maxZ: 0
        };
        let changed = false;
        for (let i = 0; i < indices.length; i += 1) {
            const densityIndex = Number(indices[i]);
            if (densityIndex < 0 || densityIndex >= this._density.length) continue;
            this._density[densityIndex] = values[i];
            const z = Math.floor(densityIndex / (pointsX * pointsY));
            const remainder = densityIndex - z * pointsX * pointsY;
            const y = Math.floor(remainder / pointsX);
            const x = remainder - y * pointsX;
            bounds.minX = Math.min(bounds.minX, x); bounds.maxX = Math.max(bounds.maxX, x);
            bounds.minY = Math.min(bounds.minY, y); bounds.maxY = Math.max(bounds.maxY, y);
            bounds.minZ = Math.min(bounds.minZ, z); bounds.maxZ = Math.max(bounds.maxZ, z);
            changed = true;
        }
        if (!changed) return false;
        this._invalidateLodDensityCaches();
        this._terrainAssetDirty = true;
        getTerrainChunkKeysForSampleBounds(this._terrainChunkDescriptors, bounds)
            .forEach((key) => this._dirtyChunkKeys.add(key));
        this._flushDirtyChunks();
        return true;
    }

    _removePhysicsBody(engine) {
        if (!engine?.physicsWorld || !this.body) {
            this.body = null;
            this.collider = null;
            this._terrainColliders.clear();
            return;
        }
        if (typeof engine.deferRigidBodyRemoval === 'function' && engine.deferRigidBodyRemoval(this.body)) {
            this.body = null; this.collider = null; this._terrainColliders.clear(); return;
        }
        engine.physicsWorld.removeRigidBody(this.body);
        this.body = null;
        this.collider = null;
        this._terrainColliders.clear();
    }

    _createChunkCollider(record) {
        const engine = this._engine;
        const RAPIERRef = globalThis.RAPIER;
        if (!engine?.physicsWorld || !this.body || !RAPIERRef || !record) return null;
        const collisionLod = this._isBaked || isTerrainLateralBoundaryChunk(record.descriptor, this._getResolution())
            ? 0 : clamp(Math.floor(Number(this.collisionLod) || 0), 0, TERRAIN_LOD_STEPS.length - 1);
        const usesVisualGeometry = this._isBaked || (record.lod === collisionLod && !record.seamSignature);
        const geometry = usesVisualGeometry
            ? record.mesh.geometry
            : this._buildChunkGeometry(record, collisionLod, false);
        const trimesh = geometryToTerrainTrimesh(geometry, record.mesh.position);
        if (!usesVisualGeometry) geometry.dispose();
        if (!trimesh) return null;
        const trimeshFlags = RAPIERRef.TriMeshFlags;
        const optimizedFlags = trimeshFlags
            ? (Number(trimeshFlags.FIX_INTERNAL_EDGES) || 0)
                | (Number(trimeshFlags.MERGE_DUPLICATE_VERTICES) || 0)
                | (Number(trimeshFlags.DELETE_DEGENERATE_TRIANGLES) || 0)
                | (Number(trimeshFlags.DELETE_DUPLICATE_TRIANGLES) || 0)
            : 0;
        const descriptor = optimizedFlags
            ? RAPIERRef.ColliderDesc.trimesh(trimesh.vertices, trimesh.indices, optimizedFlags)
            : RAPIERRef.ColliderDesc.trimesh(trimesh.vertices, trimesh.indices);
        descriptor.setCollisionGroups(rapierCollisionGroups(this));
        descriptor.setFriction(Number.isFinite(Number(this.friction)) ? Number(this.friction) : 1);
        descriptor.setRestitution(Number.isFinite(Number(this.restitution)) ? Number(this.restitution) : 0);
        const collider = engine.physicsWorld.createCollider(descriptor, this.body);
        this._terrainColliders.set(record.descriptor.key, collider);
        if (!this.collider) this.collider = collider;
        return collider;
    }

    _rebuildChunkCollider(record) {
        const engine = this._engine;
        if (!engine?.physicsWorld || !this.body || !this.collisionEnabled) return;
        if (engine._physicsStepActive) {
            engine.deferPhysicsBodyInit?.(this);
            return;
        }
        const previous = this._terrainColliders.get(record.descriptor.key);
        if (previous) {
            try { engine.physicsWorld.removeCollider(previous, true); }
            catch (_error) { this.initPhysicsBody(engine); return; }
            this._terrainColliders.delete(record.descriptor.key);
            if (this.collider === previous) this.collider = null;
        }
        this._createChunkCollider(record);
        if (!this.collider) this.collider = this._terrainColliders.values().next().value || null;
    }

    initPhysicsBody(engine) {
        if (!engine?.physicsWorld) return;
        this._engine = engine;
        if (engine.deferPhysicsBodyInit?.(this)) return;
        this._removePhysicsBody(engine);
        if (!this.collisionEnabled || this.physicsType === 'NONE') return;
        const RAPIERRef = globalThis.RAPIER;
        if (!RAPIERRef) return;
        this._enforceFixedTransform();
        this.body = engine.physicsWorld.createRigidBody(RAPIERRef.RigidBodyDesc.fixed());
        this.body.userData = { uuid: this.uuid, terrain: true };
        this._terrainChunks.forEach((record) => this._createChunkCollider(record));
    }

    updatePhysicsTransform() { this._enforceFixedTransform(); }
    syncPhysicsToMesh() { this._enforceFixedTransform(); }

    getTerrainStats() {
        let vertices = 0; let triangles = 0;
        this._terrainChunks.forEach((record) => {
            vertices += record.mesh.geometry.getAttribute('position')?.count || 0;
            triangles += record.triangles || 0;
        });
        return {
            vertices, triangles, chunks: this._terrainChunks.size,
            colliders: this._terrainColliders.size, samples: this._density.length
        };
    }

    serializeTerrainAsset() {
        const texturePaint = this.terrainTextureLayers.length > 0 ? {
            version: 1,
            encoding: 'rgba8-base64',
            layers: normalizeTerrainTextureLayers(this.terrainTextureLayers),
            weights: encodeTerrainBytes(this._terrainPaintWeights)
        } : null;
        return {
            metadata: { type: 'EDGEVoxelTerrain', version: 3 },
            resolution: this.voxelResolution,
            gridResolution: { ...this._getResolution() },
            cellSize: this.voxelCellSize,
            isoLevel: this.isoLevel,
            chunkCells: this.chunkCells,
            size: { x: this.terrainSize.x, y: this.terrainSize.y, z: this.terrainSize.z },
            densityEncoding: 'float32-base64',
            density: encodeTerrainDensity(this._density),
            texturePaint
        };
    }

    async saveTerrainAsset(projectRoot, fetchRef = globalThis.fetch) {
        if (!projectRoot || !fetchRef || !this.terrainAssetPath) return false;
        const root = String(projectRoot).replace(/\\/g, '/').replace(/\/$/, '');
        const path = `${root}/${this.terrainAssetPath.replace(/^\/+/, '')}`;
        const response = await fetchRef('/api/save', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path, content: JSON.stringify(this.serializeTerrainAsset()) })
        });
        if (!response.ok) throw new Error(`Failed to save terrain asset: ${this.terrainAssetPath}`);
        this._terrainAssetDirty = false;
        return true;
    }

    async loadTerrainAsset(engine = this._engine, fetchRef = globalThis.fetch) {
        if (!this.terrainAssetPath || !fetchRef) return false;
        const path = engine?.absolutizePath ? engine.absolutizePath(this.terrainAssetPath) : this.terrainAssetPath;
        const response = await fetchRef('/fs/read?path=' + encodeURIComponent(path), { cache: 'no-store' });
        if (!response.ok) throw new Error(`Terrain asset not found: ${this.terrainAssetPath}`);
        const asset = JSON.parse(await response.text());
        if (asset?.metadata?.type === 'EDGEBakedTerrain') {
            this._disposeChunkRecords();
            this._isBaked = true;
            this._density = new Float32Array(0);
            this._terrainPaintWeights = new Uint8Array(0);
            this.voxelGridResolution = { ...asset.gridResolution };
            this.voxelResolution = asset.gridResolution.x;
            this.voxelCellSize = Number(asset.cellSize) || this.voxelCellSize;
            this.terrainSize.set(asset.size.x, asset.size.y, asset.size.z);
            this.terrainTextureLayers = normalizeTerrainTextureLayers(asset.texturePaint?.layers);
            for (const chunk of asset.chunks || []) {
                const geometry = decodeBakedTerrainChunk(chunk, THREE);
                const mesh = new THREE.Mesh(geometry, this._terrainMaterial);
                mesh.name = `${this.name}_Chunk_${chunk.descriptor.key}`;
                mesh.position.fromArray(chunk.center);
                mesh.castShadow = true;
                mesh.receiveShadow = true;
                mesh.userData.gameObject = this;
                mesh.userData.isTerrainSurface = true;
                mesh.userData.terrainChunkKey = chunk.descriptor.key;
                if (typeof THREE.BatchedMesh !== 'function') this.surfaceMesh.add(mesh);
                const index = geometry.getIndex();
                this._terrainChunks.set(chunk.descriptor.key, {
                    descriptor: chunk.descriptor, mesh, lod: 0, desiredLod: 0, seamSignature: '',
                    triangles: index ? Math.floor(index.count / 3) : Math.floor(geometry.getAttribute('position').count / 3)
                });
            }
            this._rebuildRenderBatch();
            this.gpuInstancer?.notifySurfaceChanged?.([...this._terrainChunks.keys()]);
            if (this.body && this.collisionEnabled) this.initPhysicsBody(engine);
            this._terrainAssetDirty = false;
            this.syncTerrainTextureMaterialGraph(engine);
            return true;
        }
        if (asset?.metadata?.type !== 'EDGEVoxelTerrain') throw new Error(`Invalid terrain asset: ${this.terrainAssetPath}`);
        const version = Number(asset.metadata.version) || 1;
        let decoded = null;
        if (version >= 2 && asset.gridResolution && asset.cellSize) {
            this._setGridMetadata(asset.cellSize, asset.gridResolution);
            decoded = decodeTerrainDensity(asset.density, this._sampleCount());
        } else {
            const legacyResolution = normalizeEvenCells(asset.resolution, 24);
            const legacyAxes = { x: legacyResolution, y: legacyResolution, z: legacyResolution };
            const legacySize = {
                x: Math.max(0.1, Number(asset.size?.x) || 20),
                y: Math.max(0.1, Number(asset.size?.y) || 8),
                z: Math.max(0.1, Number(asset.size?.z) || 20)
            };
            const legacyDensity = decodeTerrainDensity(asset.density, this._sampleCount(legacyAxes));
            if (legacyDensity) {
                const cellSize = normalizeCellSize(legacySize.x / legacyResolution, this.voxelCellSize);
                const nextResolution = {
                    x: normalizeEvenCells(legacySize.x / cellSize, legacyResolution),
                    y: normalizeEvenCells(legacySize.y / cellSize, legacyResolution),
                    z: normalizeEvenCells(legacySize.z / cellSize, legacyResolution)
                };
                const nextSize = {
                    x: nextResolution.x * cellSize,
                    y: nextResolution.y * cellSize,
                    z: nextResolution.z * cellSize
                };
                decoded = this._resampleDensityWorld(
                    legacyDensity, legacyAxes, legacySize, nextResolution, nextSize
                );
                this._setGridMetadata(cellSize, nextResolution);
            }
        }
        if (!decoded) throw new Error(`Terrain density is invalid: ${this.terrainAssetPath}`);
        this._density = decoded;
        const texturePaint = asset.texturePaint || null;
        this.terrainTextureLayers = normalizeTerrainTextureLayers(
            texturePaint?.layers || this.terrainTextureLayers
        );
        const decodedPaintWeights = texturePaint?.weights
            ? decodeTerrainBytes(texturePaint.weights, this._sampleCount() * MAX_TERRAIN_TEXTURE_LAYERS)
            : null;
        this._terrainPaintWeights = decodedPaintWeights
            || createTerrainPaintWeights(this._getResolution());
        this.activeTerrainTextureLayer = clamp(
            this.activeTerrainTextureLayer,
            0,
            Math.max(0, this.terrainTextureLayers.length - 1)
        );
        this._terrainAssetDirty = false;
        this.rebuildGeometry();
        this.syncTerrainTextureMaterialGraph(engine);
        return true;
    }

    toJSON() {
        this._enforceFixedTransform();
        const data = super.toJSON();
        data.terrain = {
            version: 2,
            assetPath: this.terrainAssetPath,
            baked: this._isBaked,
            isoLevel: this.isoLevel,
            color: this.terrainColor,
            materialPath: this.terrainMaterialPath,
            chunkCells: this.chunkCells,
            lod: {
                enabled: this.lodEnabled,
                nearDistance: this.lodNearDistance,
                farDistance: this.lodFarDistance,
                hysteresis: this.lodHysteresis
            },
            collision: {
                enabled: this.collisionEnabled,
                lod: this.collisionLod,
                friction: this.friction,
                restitution: this.restitution
            },
            brush: {
                mode: this.brushMode,
                radius: this.brushRadius,
                strength: this.brushStrength,
                falloff: this.brushFalloff,
                flattenSampleHeight: this.brushFlattenSampleHeight,
                flattenHeight: this.brushFlattenHeight,
                layerHeight: this.brushLayerHeight,
                roofHeight: this.brushRoofHeight,
                roofThickness: this.brushRoofThickness
            },
            texturePaint: {
                layers: normalizeTerrainTextureLayers(this.terrainTextureLayers),
                activeLayer: this.activeTerrainTextureLayer,
                radius: this.textureBrushRadius,
                strength: this.textureBrushStrength,
                falloff: this.textureBrushFalloff
            }
        };
        return data;
    }

    fromJSON(data) {
        super.fromJSON(data);
        this.type = 'Terrain';
        this.editorTransformLocked = true;
        const terrain = data?.terrain || {};
        this._isBaked = terrain.baked === true;
        this.terrainAssetPath = String(terrain.assetPath || this.terrainAssetPath);
        this.isoLevel = Number(terrain.isoLevel) || 0;
        this.setTerrainColor(terrain.color || '#71865a');
        this.terrainMaterialPath = typeof terrain.materialPath === 'string' && terrain.materialPath.trim()
            ? terrain.materialPath.trim().replace(/\\/g, '/') : null;
        this.materialSlots = [this.terrainMaterialPath];
        this.materialSlotNames = ['Terrain Surface'];
        this.activeMaterialSlotIndex = 0;
        this.chunkCells = normalizeTerrainChunkCells(terrain.chunkCells || 8, this._getResolution());
        const lod = terrain.lod || {};
        this.lodEnabled = lod.enabled !== false;
        this.lodNearDistance = Math.max(1, Number(lod.nearDistance) || 80);
        this.lodFarDistance = Math.max(this.lodNearDistance + 1, Number(lod.farDistance) || 150);
        this.lodHysteresis = clamp(Number.isFinite(Number(lod.hysteresis)) ? Number(lod.hysteresis) : 0.12, 0, 0.45);
        const collision = terrain.collision || {};
        this.collisionEnabled = collision.enabled !== false;
        this.collisionLod = clamp(Math.floor(Number.isFinite(Number(collision.lod)) ? Number(collision.lod) : 0), 0, 2);
        this.physicsType = this.collisionEnabled ? 'STATIC' : 'NONE';
        this.colliderType = 'MESH';
        this.friction = Number.isFinite(Number(collision.friction)) ? Number(collision.friction) : 1;
        this.restitution = Number.isFinite(Number(collision.restitution)) ? Number(collision.restitution) : 0;
        const brush = terrain.brush || {};
        this.brushMode = ['add', 'remove', 'smooth', 'flatten', 'layer', 'roof'].includes(brush.mode)
            ? brush.mode : 'add';
        this.brushRadius = Math.max(0.05, Number(brush.radius) || 1.5);
        this.brushStrength = Math.max(0.001, Number(brush.strength) || 0.65);
        this.brushFalloff = clamp(Number.isFinite(Number(brush.falloff)) ? Number(brush.falloff) : 0.7, 0, 1);
        this.brushFlattenSampleHeight = brush.flattenSampleHeight !== false;
        this.brushFlattenHeight = Number.isFinite(Number(brush.flattenHeight)) ? Number(brush.flattenHeight) : 0;
        this.brushLayerHeight = Number.isFinite(Number(brush.layerHeight)) ? Number(brush.layerHeight) : 1;
        this.brushRoofHeight = Number.isFinite(Number(brush.roofHeight)) ? Number(brush.roofHeight) : 2;
        this.brushRoofThickness = Math.max(
            this.voxelCellSize * 0.5,
            Number.isFinite(Number(brush.roofThickness)) ? Number(brush.roofThickness) : 2
        );
        const texturePaint = terrain.texturePaint || {};
        this.terrainTextureLayers = normalizeTerrainTextureLayers(texturePaint.layers);
        this.activeTerrainTextureLayer = clamp(
            Math.floor(Number(texturePaint.activeLayer) || 0),
            0,
            Math.max(0, this.terrainTextureLayers.length - 1)
        );
        this.textureBrushRadius = Math.max(0.05, Number(texturePaint.radius) || 3);
        this.textureBrushStrength = clamp(Number.isFinite(Number(texturePaint.strength)) ? Number(texturePaint.strength) : 0.5, 0.001, 1);
        this.textureBrushFalloff = clamp(Number.isFinite(Number(texturePaint.falloff)) ? Number(texturePaint.falloff) : 0.65, 0, 1);
        this.terrainTexturePaintEnabled = false;

        // One-time migration from the first inline format. The next save writes a models asset.
        if (terrain.density) {
            const legacyResolution = normalizeEvenCells(terrain.resolution, 24);
            const legacyAxes = { x: legacyResolution, y: legacyResolution, z: legacyResolution };
            const legacySize = {
                x: Math.max(0.1, Number(terrain.size?.x) || 20),
                y: Math.max(0.1, Number(terrain.size?.y) || 8),
                z: Math.max(0.1, Number(terrain.size?.z) || 20)
            };
            const legacyDensity = decodeTerrainDensity(terrain.density, this._sampleCount(legacyAxes));
            if (legacyDensity) {
                const cellSize = normalizeCellSize(legacySize.x / legacyResolution, this.voxelCellSize);
                const nextResolution = {
                    x: normalizeEvenCells(legacySize.x / cellSize, legacyResolution),
                    y: normalizeEvenCells(legacySize.y / cellSize, legacyResolution),
                    z: normalizeEvenCells(legacySize.z / cellSize, legacyResolution)
                };
                const nextSize = {
                    x: nextResolution.x * cellSize,
                    y: nextResolution.y * cellSize,
                    z: nextResolution.z * cellSize
                };
                this._density = this._resampleDensityWorld(
                    legacyDensity, legacyAxes, legacySize, nextResolution, nextSize
                );
                this._setGridMetadata(cellSize, nextResolution);
                this._terrainPaintWeights = createTerrainPaintWeights(nextResolution);
            }
            this._terrainAssetDirty = true;
            this.rebuildGeometry();
        }
        this._enforceFixedTransform();
    }

    onRemove() {
        if (super.onRemove) super.onRemove();
        this._cancelQueuedGeometryRebuild();
        this._colliderRebuildDeferralDepth = 0;
        this._deferredColliderChunkKeys.clear();
        this._removePhysicsBody(this._engine);
        this._disposeChunkRecords();
        this._terrainMaterial?.dispose();
    }
}
