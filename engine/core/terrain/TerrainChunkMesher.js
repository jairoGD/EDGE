import { buildVoxelSurfaceGeometry } from './VoxelSurfaceMesher.js?v=2';

export const TERRAIN_LOD_STEPS = Object.freeze([1, 2, 4]);

function normalizeResolutionAxes(resolution, fallback = 2) {
    const scalar = Math.max(2, Math.floor(Number(resolution) || fallback));
    return {
        x: Math.max(2, Math.floor(Number(resolution?.x) || scalar)),
        y: Math.max(2, Math.floor(Number(resolution?.y) || scalar)),
        z: Math.max(2, Math.floor(Number(resolution?.z) || scalar))
    };
}

export function normalizeTerrainChunkCells(value, resolution) {
    const axes = normalizeResolutionAxes(resolution, 8);
    const safeResolution = Math.max(4, Math.min(axes.x, axes.y, axes.z));
    const requested = Math.max(4, Math.floor(Number(value) || 8));
    const candidates = [16, 8, 4].filter((entry) => entry <= safeResolution);
    if (candidates.length === 0) return safeResolution;
    return candidates.reduce((best, entry) => (
        Math.abs(entry - requested) < Math.abs(best - requested) ? entry : best
    ), candidates[0]);
}

export function createTerrainChunkDescriptors(resolution, chunkCells) {
    const safeResolution = normalizeResolutionAxes(resolution);
    const safeChunkCells = normalizeTerrainChunkCells(chunkCells, safeResolution);
    const count = {
        x: Math.ceil(safeResolution.x / safeChunkCells),
        y: Math.ceil(safeResolution.y / safeChunkCells),
        z: Math.ceil(safeResolution.z / safeChunkCells)
    };
    const chunks = [];
    for (let z = 0; z < count.z; z += 1) {
        for (let y = 0; y < count.y; y += 1) {
            for (let x = 0; x < count.x; x += 1) {
                const startX = x * safeChunkCells;
                const startY = y * safeChunkCells;
                const startZ = z * safeChunkCells;
                chunks.push({
                    key: `${x}:${y}:${z}`,
                    x,
                    y,
                    z,
                    startX,
                    startY,
                    startZ,
                    cellsX: Math.min(safeChunkCells, safeResolution.x - startX),
                    cellsY: Math.min(safeChunkCells, safeResolution.y - startY),
                    cellsZ: Math.min(safeChunkCells, safeResolution.z - startZ)
                });
            }
        }
    }
    return chunks;
}

export function isTerrainLateralBoundaryChunk(chunk, resolution) {
    if (!chunk) return false;
    const axes = normalizeResolutionAxes(resolution);
    return chunk.startX <= 0
        || chunk.startZ <= 0
        || chunk.startX + chunk.cellsX >= axes.x
        || chunk.startZ + chunk.cellsZ >= axes.z;
}

function gridIndex(x, y, z, resolution) {
    const axes = normalizeResolutionAxes(resolution);
    return x + (axes.x + 1) * (y + (axes.y + 1) * z);
}

export function getCompatibleTerrainLodStep(chunk, requestedStep = 1) {
    const safeRequestedStep = TERRAIN_LOD_STEPS.includes(requestedStep) ? requestedStep : 1;
    return [4, 2, 1].find((step) => (
        step <= safeRequestedStep
        && chunk.cellsX % step === 0
        && chunk.cellsY % step === 0
        && chunk.cellsZ % step === 0
    )) || 1;
}

export function sampleTerrainLodDensity(density, resolution, x, y, z, lodStep = 1, cache = null) {
    const axes = normalizeResolutionAxes(resolution);
    const sourceIndex = gridIndex(x, y, z, axes);
    if (lodStep <= 1
        || x === 0 || y === 0 || z === 0
        || x === axes.x || y === axes.y || z === axes.z) {
        return Number(density?.[sourceIndex]) || 0;
    }
    if (cache?.has(sourceIndex)) return cache.get(sourceIndex);

    // Tent-filter the signed field before decimation. Point sampling lets one
    // isolated voxel grow into a large coarse cell; filtering removes that
    // alias while keeping homogeneous empty/solid regions unchanged.
    const radius = Math.max(1, Math.floor(lodStep * 0.5));
    let weightedDensity = 0;
    let totalWeight = 0;
    for (let oz = -radius; oz <= radius; oz += 1) {
        const sampleZ = Math.max(0, Math.min(axes.z, z + oz));
        const weightZ = radius + 1 - Math.abs(oz);
        for (let oy = -radius; oy <= radius; oy += 1) {
            const sampleY = Math.max(0, Math.min(axes.y, y + oy));
            const weightY = radius + 1 - Math.abs(oy);
            for (let ox = -radius; ox <= radius; ox += 1) {
                const sampleX = Math.max(0, Math.min(axes.x, x + ox));
                const weight = (radius + 1 - Math.abs(ox)) * weightY * weightZ;
                weightedDensity += (Number(density?.[gridIndex(sampleX, sampleY, sampleZ, axes)]) || 0) * weight;
                totalWeight += weight;
            }
        }
    }
    const result = totalWeight > 0 ? weightedDensity / totalWeight : 0;
    cache?.set(sourceIndex, result);
    return result;
}

const BOUNDARY_FACE_AXES = Object.freeze({
    minX: { localAxis: 'x', localValue: 0, u: 'y', v: 'z' },
    maxX: { localAxis: 'x', localValue: 'max', u: 'y', v: 'z' },
    minY: { localAxis: 'y', localValue: 0, u: 'x', v: 'z' },
    maxY: { localAxis: 'y', localValue: 'max', u: 'x', v: 'z' },
    minZ: { localAxis: 'z', localValue: 0, u: 'x', v: 'y' },
    maxZ: { localAxis: 'z', localValue: 'max', u: 'x', v: 'y' }
});

function getLodDensityCache(options, lodStep) {
    if (options.lodDensityCaches instanceof Map) {
        if (!options.lodDensityCaches.has(lodStep)) options.lodDensityCaches.set(lodStep, new Map());
        return options.lodDensityCaches.get(lodStep);
    }
    return options.lodDensityCache || null;
}

export function sampleTerrainBoundaryDensity(options, face, point, coarseStep) {
    const faceAxes = BOUNDARY_FACE_AXES[face];
    const resolution = options.resolution;
    const u = point[faceAxes.u];
    const v = point[faceAxes.v];
    const maxU = resolution[faceAxes.u];
    const maxV = resolution[faceAxes.v];
    const u0 = Math.floor(u / coarseStep) * coarseStep;
    const v0 = Math.floor(v / coarseStep) * coarseStep;
    const u1 = Math.min(maxU, u0 + coarseStep);
    const v1 = Math.min(maxV, v0 + coarseStep);
    const fu = u1 === u0 ? 0 : (u - u0) / (u1 - u0);
    const fv = v1 === v0 ? 0 : (v - v0) / (v1 - v0);
    const sample = (sampleU, sampleV) => {
        const coordinates = { ...point, [faceAxes.u]: sampleU, [faceAxes.v]: sampleV };
        return sampleTerrainLodDensity(
            options.density,
            resolution,
            coordinates.x,
            coordinates.y,
            coordinates.z,
            coarseStep,
            getLodDensityCache(options, coarseStep)
        );
    };
    const density00 = sample(u0, v0);
    const density10 = sample(u1, v0);
    const density01 = sample(u0, v1);
    const density11 = sample(u1, v1);

    // Marching tetrahedra splits every boundary quad along 00 -> 11. Using
    // the same piecewise-linear interpolation makes both LODs share the exact
    // same zero contour, including all intermediate vertices on the fine side.
    return fu >= fv
        ? density00 * (1 - fu) + density10 * (fu - fv) + density11 * fv
        : density00 * (1 - fv) + density11 * fu + density01 * (fv - fu);
}

export function buildTerrainChunkGeometry(THREE, options = {}) {
    const resolution = normalizeResolutionAxes(options.resolution);
    const chunk = options.chunk;
    if (!chunk) return new THREE.BufferGeometry();
    const requestedStep = TERRAIN_LOD_STEPS.includes(options.lodStep) ? options.lodStep : 1;
    const step = getCompatibleTerrainLodStep(chunk, requestedStep);
    const chunkResolution = {
        x: chunk.cellsX / step,
        y: chunk.cellsY / step,
        z: chunk.cellsZ / step
    };
    const source = options.density;
    const localPointsX = chunkResolution.x + 1;
    const localPointsY = chunkResolution.y + 1;
    const localDensity = new Float32Array(
        localPointsX * localPointsY * (chunkResolution.z + 1)
    );
    const localIndex = (x, y, z) => x + localPointsX * (y + localPointsY * z);
    const boundaryEntries = Object.entries(options.boundaryLodSteps || {});
    const lodDensityCache = getLodDensityCache(options, step);

    for (let z = 0; z <= chunkResolution.z; z += 1) {
        for (let y = 0; y <= chunkResolution.y; y += 1) {
            for (let x = 0; x <= chunkResolution.x; x += 1) {
                const sourceX = chunk.startX + x * step;
                const sourceY = chunk.startY + y * step;
                const sourceZ = chunk.startZ + z * step;
                const point = { x: sourceX, y: sourceY, z: sourceZ };
                let densityValue = sampleTerrainLodDensity(
                    source,
                    resolution,
                    sourceX,
                    sourceY,
                    sourceZ,
                    step,
                    lodDensityCache
                );
                boundaryEntries.forEach(([face, coarseStep]) => {
                    const faceAxes = BOUNDARY_FACE_AXES[face];
                    if (!faceAxes || coarseStep <= step) return;
                    const localCoordinate = { x, y, z }[faceAxes.localAxis];
                    const localMaximum = chunkResolution[faceAxes.localAxis];
                    const liesOnFace = faceAxes.localValue === 'max'
                        ? localCoordinate === localMaximum
                        : localCoordinate === faceAxes.localValue;
                    if (liesOnFace) {
                        densityValue = sampleTerrainBoundaryDensity(options, face, point, coarseStep);
                    }
                });
                localDensity[localIndex(x, y, z)] = densityValue;
            }
        }
    }

    const terrainSize = options.size || { x: 1, y: 1, z: 1 };
    const chunkSize = {
        x: (chunk.cellsX / resolution.x) * terrainSize.x,
        y: (chunk.cellsY / resolution.y) * terrainSize.y,
        z: (chunk.cellsZ / resolution.z) * terrainSize.z
    };
    const geometry = buildVoxelSurfaceGeometry(THREE, {
        density: localDensity,
        resolution: chunkResolution,
        size: chunkSize,
        isoLevel: options.isoLevel
    });

    // Provide a stable global planar UV set for conventional material maps.
    // Triplanar layers use world position and normals, while UV layers use X/Z
    // without restarting at every chunk boundary.
    const positions = geometry.getAttribute('position');
    if (positions) {
        const centerX = -terrainSize.x * 0.5
            + ((chunk.startX + chunk.cellsX * 0.5) / resolution.x) * terrainSize.x;
        const centerZ = -terrainSize.z * 0.5
            + ((chunk.startZ + chunk.cellsZ * 0.5) / resolution.z) * terrainSize.z;
        const uv = new Float32Array(positions.count * 2);
        const positionArray = positions.array;
        for (let index = 0; index < positions.count; index += 1) {
            const localX = typeof positions.getX === 'function'
                ? positions.getX(index) : positionArray[index * 3];
            const localZ = typeof positions.getZ === 'function'
                ? positions.getZ(index) : positionArray[index * 3 + 2];
            uv[index * 2] = (localX + centerX) / terrainSize.x + 0.5;
            uv[index * 2 + 1] = (localZ + centerZ) / terrainSize.z + 0.5;
        }
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        // Three.js standard materials use uv1 for texture channel 1. The existing
        // layered-material shader also reads the legacy uv2 attribute explicitly.
        geometry.setAttribute('uv1', new THREE.Float32BufferAttribute(uv.slice(), 2));
        geometry.setAttribute('uv2', new THREE.Float32BufferAttribute(uv.slice(), 2));
    }
    return geometry;
}

export function getTerrainChunkCenter(THREE, chunk, resolution, size) {
    const axes = normalizeResolutionAxes(resolution);
    return new THREE.Vector3(
        -size.x * 0.5 + ((chunk.startX + chunk.cellsX * 0.5) / axes.x) * size.x,
        -size.y * 0.5 + ((chunk.startY + chunk.cellsY * 0.5) / axes.y) * size.y,
        -size.z * 0.5 + ((chunk.startZ + chunk.cellsZ * 0.5) / axes.z) * size.z
    );
}

export function getTerrainChunkKeysForSampleBounds(descriptors, bounds) {
    if (!bounds) return [];
    const minCellX = Math.max(0, bounds.minX - 1);
    const minCellY = Math.max(0, bounds.minY - 1);
    const minCellZ = Math.max(0, bounds.minZ - 1);
    const maxCellX = Math.max(0, bounds.maxX);
    const maxCellY = Math.max(0, bounds.maxY);
    const maxCellZ = Math.max(0, bounds.maxZ);
    return descriptors.filter((chunk) => (
        chunk.startX <= maxCellX && chunk.startX + chunk.cellsX > minCellX
        && chunk.startY <= maxCellY && chunk.startY + chunk.cellsY > minCellY
        && chunk.startZ <= maxCellZ && chunk.startZ + chunk.cellsZ > minCellZ
    )).map((chunk) => chunk.key);
}

export function geometryToTerrainTrimesh(geometry, offset = null) {
    if (!geometry || !geometry.getAttribute) return null;
    const position = geometry.getAttribute('position');
    const index = geometry.getIndex();
    if (!position || position.count < 3) return null;
    const vertices = new Float32Array(position.count * 3);
    const ox = Number(offset && offset.x) || 0;
    const oy = Number(offset && offset.y) || 0;
    const oz = Number(offset && offset.z) || 0;
    for (let i = 0; i < position.count; i += 1) {
        vertices[i * 3] = position.getX(i) + ox;
        vertices[i * 3 + 1] = position.getY(i) + oy;
        vertices[i * 3 + 2] = position.getZ(i) + oz;
    }
    const indices = index
        ? new Uint32Array(Array.from({ length: index.count }, (_, i) => index.getX(i)))
        : new Uint32Array(Array.from({ length: position.count }, (_, i) => i));
    return indices.length >= 3 ? { vertices, indices } : null;
}
