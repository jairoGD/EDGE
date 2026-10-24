export const MAX_TERRAIN_TEXTURE_LAYERS = 4;
export const TERRAIN_PAINT_ATTRIBUTE = 'terrainPaintWeights';

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

function resolutionAxes(value = {}) {
    return {
        x: Math.max(2, Math.floor(Number(value.x) || Number(value) || 2)),
        y: Math.max(2, Math.floor(Number(value.y) || Number(value) || 2)),
        z: Math.max(2, Math.floor(Number(value.z) || Number(value) || 2))
    };
}

function gridIndex(x, y, z, resolution) {
    const axes = resolutionAxes(resolution);
    return x + (axes.x + 1) * (y + (axes.y + 1) * z);
}

function sampleCount(resolution) {
    const axes = resolutionAxes(resolution);
    return (axes.x + 1) * (axes.y + 1) * (axes.z + 1);
}

function safeLayerId(value, index = 0) {
    const normalized = String(value || '').trim().replace(/[^A-Za-z0-9_-]+/g, '-');
    return normalized || `layer-${index + 1}`;
}

function normalizeTexturePath(value) {
    return typeof value === 'string' ? value.trim().replace(/\\/g, '/') : '';
}

const TERRAIN_TRIPLANAR_REGIONS = Object.freeze(['top', 'side', 'bottom']);

function resolveSubLayerMap(entry, layer, field) {
    if (entry && Object.prototype.hasOwnProperty.call(entry, field)) {
        return normalizeTexturePath(entry[field]);
    }
    return normalizeTexturePath(layer?.[field]);
}

function normalizeTerrainTextureSubLayers(layer, index) {
    const source = Array.isArray(layer?.subLayers) ? layer.subLayers : [];
    const legacyAxisByRegion = { top: '', side: 'x', bottom: '' };
    return TERRAIN_TRIPLANAR_REGIONS.map((region, regionIndex) => {
        const entry = source.find((item) => String(item?.region || '').toLowerCase() === region)
            || source.find((item) => legacyAxisByRegion[region] && String(item?.axis || '').toLowerCase() === legacyAxisByRegion[region])
            || {};
        return {
            id: safeLayerId(entry.id, index * 3 + regionIndex),
            region,
            name: String(entry.name || `${region[0].toUpperCase()}${region.slice(1)}`).trim() || region,
            mapping: String(entry.mapping || layer?.mapping || '').toLowerCase() === 'uv' ? 'uv' : 'triplanar',
            tiling: clamp(Number(entry.tiling) || Number(layer?.tiling) || 4, 0.05, 128),
            triplanarBlend: clamp(Number(entry.triplanarBlend) || Number(layer?.triplanarBlend) || 1, 0.25, 16),
            texturePath: resolveSubLayerMap(entry, layer, 'texturePath'),
            normalPath: resolveSubLayerMap(entry, layer, 'normalPath'),
            roughnessPath: resolveSubLayerMap(entry, layer, 'roughnessPath')
        };
    });
}

export function normalizeTerrainTextureLayers(layers) {
    const source = Array.isArray(layers) ? layers : [];
    return source.slice(0, MAX_TERRAIN_TEXTURE_LAYERS).map((layer, index) => {
        const mapping = String(layer?.mapping || '').toLowerCase() === 'uv' ? 'uv' : 'triplanar';
        return {
            id: safeLayerId(layer?.id, index),
            name: String(layer?.name || `Layer ${index + 1}`).trim() || `Layer ${index + 1}`,
            texturePath: normalizeTexturePath(layer?.texturePath),
            normalPath: normalizeTexturePath(layer?.normalPath),
            roughnessPath: normalizeTexturePath(layer?.roughnessPath),
            tiling: clamp(Number(layer?.tiling) || 4, 0.05, 128),
            triplanarBlend: clamp(Number(layer?.triplanarBlend) || 1, 0.25, 16),
            mapping,
            multiTexture: mapping === 'triplanar' && layer?.multiTexture === true,
            subLayers: normalizeTerrainTextureSubLayers(layer, index)
        };
    });
}

export function createTerrainPaintWeights(resolution, baseLayer = 0) {
    const count = sampleCount(resolution);
    const result = new Uint8Array(count * MAX_TERRAIN_TEXTURE_LAYERS);
    const channel = clamp(Math.floor(Number(baseLayer) || 0), 0, MAX_TERRAIN_TEXTURE_LAYERS - 1);
    for (let index = 0; index < count; index += 1) {
        result[index * MAX_TERRAIN_TEXTURE_LAYERS + channel] = 255;
    }
    return result;
}

function normalizeWeightValues(values, fallbackChannel = 0) {
    const normalized = values.map((value) => Math.max(0, Number(value) || 0));
    const total = normalized.reduce((sum, value) => sum + value, 0);
    if (total <= 1e-6) {
        normalized.fill(0);
        normalized[clamp(fallbackChannel, 0, MAX_TERRAIN_TEXTURE_LAYERS - 1)] = 255;
        return normalized;
    }
    let used = 0;
    for (let channel = 0; channel < MAX_TERRAIN_TEXTURE_LAYERS; channel += 1) {
        normalized[channel] = channel === MAX_TERRAIN_TEXTURE_LAYERS - 1
            ? 255 - used
            : clamp(Math.round((normalized[channel] / total) * 255), 0, 255 - used);
        used += normalized[channel];
    }
    return normalized;
}

function readWeight(weights, resolution, x, y, z, channel) {
    const axes = resolutionAxes(resolution);
    const sx = clamp(x, 0, axes.x);
    const sy = clamp(y, 0, axes.y);
    const sz = clamp(z, 0, axes.z);
    const offset = gridIndex(sx, sy, sz, axes) * MAX_TERRAIN_TEXTURE_LAYERS;
    return Number(weights?.[offset + channel]) || 0;
}

export function sampleTerrainPaintWeights(weights, resolution, gridX, gridY, gridZ) {
    const axes = resolutionAxes(resolution);
    const x = clamp(Number(gridX) || 0, 0, axes.x);
    const y = clamp(Number(gridY) || 0, 0, axes.y);
    const z = clamp(Number(gridZ) || 0, 0, axes.z);
    const x0 = Math.floor(x); const y0 = Math.floor(y); const z0 = Math.floor(z);
    const x1 = Math.min(axes.x, x0 + 1); const y1 = Math.min(axes.y, y0 + 1); const z1 = Math.min(axes.z, z0 + 1);
    const tx = x - x0; const ty = y - y0; const tz = z - z0;
    const result = [];
    for (let channel = 0; channel < MAX_TERRAIN_TEXTURE_LAYERS; channel += 1) {
        const x00 = readWeight(weights, axes, x0, y0, z0, channel) * (1 - tx)
            + readWeight(weights, axes, x1, y0, z0, channel) * tx;
        const x10 = readWeight(weights, axes, x0, y1, z0, channel) * (1 - tx)
            + readWeight(weights, axes, x1, y1, z0, channel) * tx;
        const x01 = readWeight(weights, axes, x0, y0, z1, channel) * (1 - tx)
            + readWeight(weights, axes, x1, y0, z1, channel) * tx;
        const x11 = readWeight(weights, axes, x0, y1, z1, channel) * (1 - tx)
            + readWeight(weights, axes, x1, y1, z1, channel) * tx;
        result.push(((x00 * (1 - ty) + x10 * ty) * (1 - tz)
            + (x01 * (1 - ty) + x11 * ty) * tz) / 255);
    }
    return result;
}

export function resizeTerrainPaintWeights({
    source, sourceResolution, sourceSize, targetResolution, targetSize
}) {
    const targetAxes = resolutionAxes(targetResolution);
    const sourceAxes = resolutionAxes(sourceResolution);
    const result = new Uint8Array(sampleCount(targetAxes) * MAX_TERRAIN_TEXTURE_LAYERS);
    for (let z = 0; z <= targetAxes.z; z += 1) {
        const localZ = (z / targetAxes.z - 0.5) * targetSize.z;
        const sourceZ = (localZ / sourceSize.z + 0.5) * sourceAxes.z;
        for (let y = 0; y <= targetAxes.y; y += 1) {
            const localY = (y / targetAxes.y - 0.5) * targetSize.y;
            const sourceY = (localY / sourceSize.y + 0.5) * sourceAxes.y;
            for (let x = 0; x <= targetAxes.x; x += 1) {
                const localX = (x / targetAxes.x - 0.5) * targetSize.x;
                const sourceX = (localX / sourceSize.x + 0.5) * sourceAxes.x;
                const targetOffset = gridIndex(x, y, z, targetAxes) * MAX_TERRAIN_TEXTURE_LAYERS;
                const inside = sourceX >= 0 && sourceX <= sourceAxes.x
                    && sourceY >= 0 && sourceY <= sourceAxes.y
                    && sourceZ >= 0 && sourceZ <= sourceAxes.z;
                const sampled = inside
                    ? sampleTerrainPaintWeights(source, sourceAxes, sourceX, sourceY, sourceZ).map((value) => value * 255)
                    : [255, 0, 0, 0];
                normalizeWeightValues(sampled).forEach((value, channel) => {
                    result[targetOffset + channel] = value;
                });
            }
        }
    }
    return result;
}

export function applyTerrainPaintAttribute(THREE, geometry, options = {}) {
    const positions = geometry?.getAttribute?.('position');
    if (!THREE || !positions) return geometry;
    const resolution = resolutionAxes(options.resolution);
    const size = options.size;
    const chunk = options.chunk;
    const centerX = -size.x * 0.5 + ((chunk.startX + chunk.cellsX * 0.5) / resolution.x) * size.x;
    const centerY = -size.y * 0.5 + ((chunk.startY + chunk.cellsY * 0.5) / resolution.y) * size.y;
    const centerZ = -size.z * 0.5 + ((chunk.startZ + chunk.cellsZ * 0.5) / resolution.z) * size.z;
    const positionArray = positions.array;
    const values = new Float32Array(positions.count * MAX_TERRAIN_TEXTURE_LAYERS);
    for (let vertex = 0; vertex < positions.count; vertex += 1) {
        const localX = (typeof positions.getX === 'function' ? positions.getX(vertex) : positionArray[vertex * 3]) + centerX;
        const localY = (typeof positions.getY === 'function' ? positions.getY(vertex) : positionArray[vertex * 3 + 1]) + centerY;
        const localZ = (typeof positions.getZ === 'function' ? positions.getZ(vertex) : positionArray[vertex * 3 + 2]) + centerZ;
        const weights = sampleTerrainPaintWeights(
            options.weights,
            resolution,
            (localX / size.x + 0.5) * resolution.x,
            (localY / size.y + 0.5) * resolution.y,
            (localZ / size.z + 0.5) * resolution.z
        );
        weights.forEach((value, channel) => {
            values[vertex * MAX_TERRAIN_TEXTURE_LAYERS + channel] = value;
        });
    }
    geometry.setAttribute(TERRAIN_PAINT_ATTRIBUTE, new THREE.Float32BufferAttribute(values, 4));
    return geometry;
}

function smoothGridWeights(source, resolution, x, y, z) {
    const axes = resolutionAxes(resolution);
    const totals = [0, 0, 0, 0];
    let samples = 0;
    for (let dz = -1; dz <= 1; dz += 1) {
        for (let dy = -1; dy <= 1; dy += 1) {
            for (let dx = -1; dx <= 1; dx += 1) {
                const sx = x + dx; const sy = y + dy; const sz = z + dz;
                if (sx < 0 || sx > axes.x || sy < 0 || sy > axes.y || sz < 0 || sz > axes.z) continue;
                const offset = gridIndex(sx, sy, sz, axes) * MAX_TERRAIN_TEXTURE_LAYERS;
                for (let channel = 0; channel < MAX_TERRAIN_TEXTURE_LAYERS; channel += 1) {
                    totals[channel] += source[offset + channel];
                }
                samples += 1;
            }
        }
    }
    return totals.map((value) => value / Math.max(1, samples));
}

export function paintTerrainTextureWeights(options = {}) {
    const weights = options.weights;
    const density = options.density;
    const resolution = resolutionAxes(options.resolution);
    const size = options.size;
    const point = options.point;
    if (!weights || weights.length !== sampleCount(resolution) * MAX_TERRAIN_TEXTURE_LAYERS || !density || !point) return null;
    const radius = Math.max(0.05, Number(options.radius) || 1);
    const strength = clamp(Number(options.strength) || 0, 0, 1);
    const falloff = clamp(Number(options.falloff) || 0, 0, 1);
    const requestedLayer = clamp(Math.floor(Number(options.layerIndex) || 0), 0, MAX_TERRAIN_TEXTURE_LAYERS - 1);
    const layerIndex = options.mode === 'erase' ? 0 : requestedLayer;
    const cellSize = Math.max(0.0001, Number(options.cellSize) || size.x / resolution.x);
    const isoLevel = Number(options.isoLevel) || 0;
    const centerGrid = {
        x: (point.x / size.x + 0.5) * resolution.x,
        y: (point.y / size.y + 0.5) * resolution.y,
        z: (point.z / size.z + 0.5) * resolution.z
    };
    const cellRadius = Math.ceil(radius / cellSize) + 1;
    const bounds = {
        minX: clamp(Math.floor(centerGrid.x - cellRadius), 0, resolution.x),
        maxX: clamp(Math.ceil(centerGrid.x + cellRadius), 0, resolution.x),
        minY: clamp(Math.floor(centerGrid.y - cellRadius), 0, resolution.y),
        maxY: clamp(Math.ceil(centerGrid.y + cellRadius), 0, resolution.y),
        minZ: clamp(Math.floor(centerGrid.z - cellRadius), 0, resolution.z),
        maxZ: clamp(Math.ceil(centerGrid.z + cellRadius), 0, resolution.z)
    };
    const smoothSource = options.mode === 'smooth' ? new Uint8Array(weights) : weights;
    const surfaceBand = cellSize * 2.25;
    let changed = false;
    for (let z = bounds.minZ; z <= bounds.maxZ; z += 1) {
        for (let y = bounds.minY; y <= bounds.maxY; y += 1) {
            for (let x = bounds.minX; x <= bounds.maxX; x += 1) {
                const local = {
                    x: (x / resolution.x - 0.5) * size.x,
                    y: (y / resolution.y - 0.5) * size.y,
                    z: (z / resolution.z - 0.5) * size.z
                };
                const dx = local.x - point.x; const dy = local.y - point.y; const dz = local.z - point.z;
                const distance = Math.sqrt(dx * dx + dy * dy + dz * dz);
                if (distance > radius) continue;
                const densityIndex = gridIndex(x, y, z, resolution);
                if (Math.abs((Number(density[densityIndex]) || 0) - isoLevel) > surfaceBand) continue;
                const normalizedDistance = distance / radius;
                const influence = Math.pow(1 - normalizedDistance, 1 + falloff * 4);
                const amount = clamp(strength * influence, 0, 1);
                if (amount <= 0.0001) continue;
                const offset = densityIndex * MAX_TERRAIN_TEXTURE_LAYERS;
                const current = [weights[offset], weights[offset + 1], weights[offset + 2], weights[offset + 3]];
                let next = current.slice();
                if (options.mode === 'smooth') {
                    const average = smoothGridWeights(smoothSource, resolution, x, y, z);
                    next = current.map((value, channel) => value + (average[channel] - value) * amount);
                } else {
                    const target = current[layerIndex] + (255 - current[layerIndex]) * amount;
                    const remaining = Math.max(0, 255 - target);
                    const otherTotal = current.reduce((sum, value, channel) => channel === layerIndex ? sum : sum + value, 0);
                    next[layerIndex] = target;
                    for (let channel = 0; channel < MAX_TERRAIN_TEXTURE_LAYERS; channel += 1) {
                        if (channel === layerIndex) continue;
                        next[channel] = otherTotal > 0 ? current[channel] * (remaining / otherTotal) : 0;
                    }
                }
                const normalized = normalizeWeightValues(next, layerIndex);
                for (let channel = 0; channel < MAX_TERRAIN_TEXTURE_LAYERS; channel += 1) {
                    if (weights[offset + channel] !== normalized[channel]) changed = true;
                    weights[offset + channel] = normalized[channel];
                }
            }
        }
    }
    return changed ? bounds : null;
}
