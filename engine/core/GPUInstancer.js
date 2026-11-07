import * as THREE from 'three';
import { rapierCollisionGroups } from './physics/CollisionGroups.js';

export const GPU_INSTANCE_LAYER_VERSION = 4;
export const GPU_INSTANCE_MAX_COUNT = 250000;

const GPU_INSTANCE_COLLISION_UPDATE_INTERVAL_MS = 100;
const GPU_INSTANCE_COLLISION_BUILD_BUDGET_MS = 4;
const GPU_INSTANCE_COLLISION_UNLOAD_HYSTERESIS = 1.25;

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const finite = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const radians = (degrees) => finite(degrees) * Math.PI / 180;

function makeId(prefix = 'instance') {
    const uuid = THREE.MathUtils?.generateUUID?.() || `${Date.now()}-${Math.random()}`;
    return `${prefix}-${uuid}`;
}

function vectorArray(value, fallback) {
    if (Array.isArray(value)) return fallback.map((entry, index) => finite(value[index], entry));
    return fallback.map((entry, index) => finite(value?.[['x', 'y', 'z', 'w'][index]], entry));
}

function normalizeManualInstance(value = {}) {
    return {
        id: String(value.id || makeId('manual')),
        position: vectorArray(value.position, [0, 0, 0]).slice(0, 3),
        quaternion: vectorArray(value.quaternion, [0, 0, 0, 1]).slice(0, 4),
        scale: vectorArray(value.scale, [1, 1, 1]).slice(0, 3)
    };
}

export function createGPUInstanceLayer(overrides = {}) {
    const source = overrides && typeof overrides === 'object' ? overrides : {};
    const transform = source.transform || {};
    const mask = source.mask || {};
    const surface = source.surface || {};
    const rendering = source.rendering || {};
    const collision = source.collision || {};
    const brush = source.brush || {};
    const legacyDistance = finite(rendering.maxDistance, 0) > 0
        ? finite(rendering.maxDistance, 250)
        : finite(rendering.lodFarDistance, 250);
    return {
        version: GPU_INSTANCE_LAYER_VERSION,
        id: String(source.id || makeId('layer')),
        name: String(source.name || 'Instance Layer'),
        enabled: source.enabled !== false,
        modelPath: String(source.modelPath || '').replace(/\\/g, '/'),
        mode: source.mode === 'scatter' ? 'scatter' : 'manual',
        seed: Math.floor(finite(source.seed, 1)) || 1,
        density: clamp(finite(source.density, 1), 0, 10000),
        maxInstances: clamp(Math.floor(finite(source.maxInstances, 10000)), 0, GPU_INSTANCE_MAX_COUNT),
        minDistance: clamp(finite(source.minDistance, 0), 0, 10000),
        manualInstances: (Array.isArray(source.manualInstances) ? source.manualInstances : []).map(normalizeManualInstance),
        brush: {
            radius: clamp(finite(brush.radius, 2), 0.05, 10000),
            spacing: clamp(finite(brush.spacing, 0.5), 0.01, 10000)
        },
        surface: {
            slopeMin: clamp(finite(surface.slopeMin, 0), 0, 180),
            slopeMax: clamp(finite(surface.slopeMax, 90), 0, 180),
            heightEnabled: surface.heightEnabled === true,
            heightMin: finite(surface.heightMin, -1000),
            heightMax: finite(surface.heightMax, 1000),
            materialNames: (Array.isArray(surface.materialNames) ? surface.materialNames : []).map(String)
        },
        mask: {
            mode: ['none', 'channel', 'color', 'terrainLayer'].includes(mask.mode) ? mask.mode : 'none',
            attribute: String(mask.attribute || 'color'),
            channel: ['r', 'g', 'b', 'a', 'luminance'].includes(mask.channel) ? mask.channel : 'r',
            min: clamp(finite(mask.min, 0.5), 0, 1),
            max: clamp(finite(mask.max, 1), 0, 1),
            invert: mask.invert === true,
            targetColor: /^#[0-9a-f]{6}$/i.test(String(mask.targetColor || '')) ? String(mask.targetColor) : '#ffffff',
            tolerance: clamp(finite(mask.tolerance, 0.2), 0, 1),
            terrainLayer: clamp(Math.floor(finite(mask.terrainLayer, 0)), 0, 3),
            triplanarEnabled: mask.triplanarEnabled === true,
            triplanarRegion: ['top', 'side', 'bottom'].includes(mask.triplanarRegion) ? mask.triplanarRegion : 'top',
            triplanarMinWeight: clamp(finite(mask.triplanarMinWeight, 0.5), 0, 1)
        },
        transform: {
            alignToNormal: clamp(finite(transform.alignToNormal, 1), 0, 1),
            surfaceOffset: finite(transform.surfaceOffset, 0),
            baseRotation: vectorArray(transform.baseRotation, [0, 0, 0]).slice(0, 3).map((entry) => clamp(entry, -180, 180)),
            yawMin: clamp(finite(transform.yawMin, 0), -360, 360),
            yawMax: clamp(finite(transform.yawMax, 360), -360, 360),
            pitchMin: clamp(finite(transform.pitchMin, 0), -180, 180),
            pitchMax: clamp(finite(transform.pitchMax, 0), -180, 180),
            rollMin: clamp(finite(transform.rollMin, 0), -180, 180),
            rollMax: clamp(finite(transform.rollMax, 0), -180, 180),
            uniformScale: transform.uniformScale !== false,
            scaleMin: vectorArray(transform.scaleMin, [1, 1, 1]).slice(0, 3).map((entry) => Math.max(0.0001, entry)),
            scaleMax: vectorArray(transform.scaleMax, [1, 1, 1]).slice(0, 3).map((entry) => Math.max(0.0001, entry))
        },
        rendering: {
            castShadow: rendering.castShadow !== false,
            receiveShadow: rendering.receiveShadow === true,
            cellSize: clamp(finite(rendering.cellSize, 24), 1, 10000),
            frustumCulling: rendering.frustumCulling !== false,
            lodEnabled: rendering.lodEnabled !== false,
            lodDistance: clamp(finite(rendering.lodDistance, legacyDistance), 1, 10000)
        },
        collision: {
            enabled: collision.enabled === true,
            meshNames: [...new Set((Array.isArray(collision.meshNames) ? collision.meshNames : [])
                .map((entry) => String(entry || '').trim())
                .filter(Boolean))],
            maxDistance: clamp(finite(collision.maxDistance, 60), 1, 10000),
            friction: clamp(finite(collision.friction, 1), 0, 10),
            restitution: clamp(finite(collision.restitution, 0), 0, 1)
        }
    };
}

export function normalizeGPUInstancerData(value = {}) {
    const data = value && typeof value === 'object' ? value : {};
    return {
        version: GPU_INSTANCE_LAYER_VERSION,
        enabled: data.enabled === true,
        layers: (Array.isArray(data.layers) ? data.layers : []).map(createGPUInstanceLayer)
    };
}

export function createSeededRandom(seedValue = 1) {
    let state = (Math.floor(finite(seedValue, 1)) >>> 0) || 1;
    return () => {
        state += 0x6D2B79F5;
        let value = state;
        value = Math.imul(value ^ (value >>> 15), value | 1);
        value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
        return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
}

function hashString(value) {
    const text = String(value || '');
    let hash = 2166136261;
    for (let index = 0; index < text.length; index += 1) {
        hash = Math.imul(hash ^ text.charCodeAt(index), 16777619);
    }
    return hash >>> 0;
}

function materialAtTriangle(node, offset) {
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    let materialIndex = 0;
    const groups = Array.isArray(node.geometry?.groups) ? node.geometry.groups : [];
    const group = groups.find((entry) => offset >= entry.start && offset < entry.start + entry.count);
    if (group) materialIndex = Math.max(0, Math.floor(finite(group.materialIndex, 0)));
    return {
        materialIndex,
        materialName: String(materials[materialIndex]?.name || `Material ${materialIndex}`)
    };
}

function appendGeometryTriangles(target, node, matrix, sourceKey = 'surface') {
    const geometry = node?.geometry;
    const positions = geometry?.getAttribute?.('position');
    if (!positions) return;
    const normals = geometry.getAttribute('normal');
    const index = geometry.getIndex?.();
    const count = index ? index.count : positions.count;
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const ab = new THREE.Vector3();
    const ac = new THREE.Vector3();
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(matrix);
    const attributes = geometry.attributes || {};
    for (let offset = 0; offset + 2 < count; offset += 3) {
        const ia = index ? index.getX(offset) : offset;
        const ib = index ? index.getX(offset + 1) : offset + 1;
        const ic = index ? index.getX(offset + 2) : offset + 2;
        a.fromBufferAttribute(positions, ia).applyMatrix4(matrix);
        b.fromBufferAttribute(positions, ib).applyMatrix4(matrix);
        c.fromBufferAttribute(positions, ic).applyMatrix4(matrix);
        const area = ab.subVectors(b, a).cross(ac.subVectors(c, a)).length() * 0.5;
        if (!(area > 1e-10)) continue;
        target.push({
            a: a.clone(), b: b.clone(), c: c.clone(), area,
            ia, ib, ic, normals, normalMatrix: normalMatrix.clone(), attributes,
            sourceKey: String(sourceKey),
            ...materialAtTriangle(node, offset)
        });
    }
}

export function collectGPUInstanceSurfaceTriangles(owner) {
    const triangles = [];
    if (!owner?.mesh) return triangles;
    owner.mesh.updateMatrixWorld?.(true);

    if (owner.type === 'Terrain' && owner._terrainChunks instanceof Map) {
        owner._terrainChunks.forEach((record, chunkKey) => {
            if (!record?.mesh?.geometry) return;
            const matrix = new THREE.Matrix4().makeTranslation(
                finite(record.mesh.position?.x),
                finite(record.mesh.position?.y),
                finite(record.mesh.position?.z)
            );
            appendGeometryTriangles(triangles, record.mesh, matrix, `terrain:${chunkKey}`);
        });
        return triangles;
    }

    const inverseRoot = new THREE.Matrix4().copy(owner.mesh.matrixWorld).invert();
    owner.mesh.traverse?.((node) => {
        if (!node?.isMesh || node.isSkinnedMesh || !node.geometry) return;
        if (node.userData?.isGPUInstance || node.userData?.isHelper) return;
        if (node.userData?.gameObject && node.userData.gameObject !== owner) return;
        const matrix = new THREE.Matrix4().multiplyMatrices(inverseRoot, node.matrixWorld);
        appendGeometryTriangles(triangles, node, matrix, node.uuid || node.name || 'surface');
    });
    return triangles;
}

function sampleAttribute(triangle, name, u, v, w) {
    const attribute = triangle.attributes?.[name];
    if (!attribute) return null;
    const size = Math.max(1, Math.floor(finite(attribute.itemSize, 1)));
    const values = [];
    const getters = ['getX', 'getY', 'getZ', 'getW'];
    for (let component = 0; component < Math.min(4, size); component += 1) {
        const getter = getters[component];
        const read = (index) => typeof attribute[getter] === 'function'
            ? finite(attribute[getter](index))
            : finite(attribute.array?.[index * size + component]);
        values.push(read(triangle.ia) * u + read(triangle.ib) * v + read(triangle.ic) * w);
    }
    return values;
}

function sampleTriangle(triangle, random) {
    const r1 = Math.sqrt(random());
    const r2 = random();
    const u = 1 - r1;
    const v = r1 * (1 - r2);
    const w = r1 * r2;
    const position = new THREE.Vector3()
        .addScaledVector(triangle.a, u)
        .addScaledVector(triangle.b, v)
        .addScaledVector(triangle.c, w);
    let normal = null;
    if (triangle.normals) {
        const na = new THREE.Vector3().fromBufferAttribute(triangle.normals, triangle.ia);
        const nb = new THREE.Vector3().fromBufferAttribute(triangle.normals, triangle.ib);
        const nc = new THREE.Vector3().fromBufferAttribute(triangle.normals, triangle.ic);
        normal = na.multiplyScalar(u).addScaledVector(nb, v).addScaledVector(nc, w)
            .applyMatrix3(triangle.normalMatrix).normalize();
    }
    if (!normal || normal.lengthSq() < 1e-10) {
        normal = new THREE.Vector3().subVectors(triangle.b, triangle.a)
            .cross(new THREE.Vector3().subVectors(triangle.c, triangle.a)).normalize();
    }
    return { position, normal, triangle, barycentric: [u, v, w] };
}

export function getGPUInstanceTriplanarWeight(normal, region = 'top', sharpness = 1) {
    const x = Math.abs(finite(normal?.x));
    const y = finite(normal?.y);
    const z = Math.abs(finite(normal?.z));
    const power = clamp(finite(sharpness, 1), 0.25, 16);
    const weights = {
        top: Math.pow(Math.max(y, 0), power),
        side: Math.pow(Math.max(x, z), power),
        bottom: Math.pow(Math.max(-y, 0), power)
    };
    const total = weights.top + weights.side + weights.bottom;
    if (!(total > 1e-8)) return 0;
    return (weights[['top', 'side', 'bottom'].includes(region) ? region : 'top'] || 0) / total;
}

function maskProbability(layer, sample, owner) {
    const mask = layer.mask;
    if (!mask || mask.mode === 'none') return 1;
    const attributeName = mask.mode === 'terrainLayer' ? 'terrainPaintWeights' : mask.attribute;
    const values = sampleAttribute(sample.triangle, attributeName, ...sample.barycentric);
    if (!values) return 0;

    let probability = 0;
    if (mask.mode === 'color') {
        const color = new THREE.Color(mask.targetColor);
        const dr = finite(values[0]) - color.r;
        const dg = finite(values[1]) - color.g;
        const db = finite(values[2]) - color.b;
        const distance = Math.sqrt(dr * dr + dg * dg + db * db) / Math.sqrt(3);
        probability = distance <= Math.max(0.0001, mask.tolerance) ? 1 : 0;
    } else {
        const channelIndex = mask.mode === 'terrainLayer'
            ? mask.terrainLayer
            : ({ r: 0, g: 1, b: 2, a: 3 }[mask.channel] ?? -1);
        const value = channelIndex >= 0
            ? finite(values[channelIndex], channelIndex === 3 ? 1 : 0)
            : finite(values[0]) * 0.2126 + finite(values[1]) * 0.7152 + finite(values[2]) * 0.0722;
        const low = Math.min(mask.min, mask.max);
        const high = Math.max(mask.min, mask.max);
        probability = high - low < 1e-6 ? (value >= high ? 1 : 0) : clamp((value - low) / (high - low), 0, 1);
    }
    if (mask.mode === 'terrainLayer' && mask.triplanarEnabled) {
        const terrainLayer = owner?.terrainTextureLayers?.[mask.terrainLayer];
        if (terrainLayer && terrainLayer.mapping !== 'uv') {
            const regionWeight = getGPUInstanceTriplanarWeight(
                sample.normal,
                mask.triplanarRegion,
                terrainLayer?.triplanarBlend
            );
            if (regionWeight < mask.triplanarMinWeight) probability = 0;
        } else {
            probability = 0;
        }
    }
    return mask.invert ? 1 - probability : probability;
}

function passesSurfaceFilters(layer, sample, random, owner) {
    const surface = layer.surface;
    if (surface.materialNames.length > 0 && !surface.materialNames.includes(sample.triangle.materialName)) return false;
    const slope = Math.acos(clamp(sample.normal.dot(new THREE.Vector3(0, 1, 0)), -1, 1)) * 180 / Math.PI;
    if (slope < Math.min(surface.slopeMin, surface.slopeMax) || slope > Math.max(surface.slopeMin, surface.slopeMax)) return false;
    if (surface.heightEnabled && (sample.position.y < Math.min(surface.heightMin, surface.heightMax)
        || sample.position.y > Math.max(surface.heightMin, surface.heightMax))) return false;
    return random() <= maskProbability(layer, sample, owner);
}

function randomBetween(random, minimum, maximum) {
    const low = Math.min(finite(minimum), finite(maximum));
    const high = Math.max(finite(minimum), finite(maximum));
    return low + (high - low) * random();
}

function createTransform(layer, position, normal, random, id = makeId()) {
    const settings = layer.transform;
    const surfaceQuaternion = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0), normal.clone().normalize()
    );
    const alignment = new THREE.Quaternion().identity().slerp(surfaceQuaternion, settings.alignToNormal);
    const variation = new THREE.Quaternion().setFromEuler(new THREE.Euler(
        radians(randomBetween(random, settings.pitchMin, settings.pitchMax)),
        radians(randomBetween(random, settings.yawMin, settings.yawMax)),
        radians(randomBetween(random, settings.rollMin, settings.rollMax)),
        'YXZ'
    ));
    const base = new THREE.Quaternion().setFromEuler(new THREE.Euler(
        radians(settings.baseRotation[0]), radians(settings.baseRotation[1]), radians(settings.baseRotation[2]), 'YXZ'
    ));
    const quaternion = alignment.multiply(variation).multiply(base).normalize();
    const scale = new THREE.Vector3();
    if (settings.uniformScale) {
        const value = randomBetween(random, settings.scaleMin[0], settings.scaleMax[0]);
        scale.setScalar(Math.max(0.0001, value));
    } else {
        scale.set(
            Math.max(0.0001, randomBetween(random, settings.scaleMin[0], settings.scaleMax[0])),
            Math.max(0.0001, randomBetween(random, settings.scaleMin[1], settings.scaleMax[1])),
            Math.max(0.0001, randomBetween(random, settings.scaleMin[2], settings.scaleMax[2]))
        );
    }
    return {
        id: String(id),
        position: position.clone().addScaledVector(normal, settings.surfaceOffset),
        quaternion,
        scale
    };
}

export function allocateGPUInstanceGroupCounts(groupAreas, targetCount, seed = 1) {
    const entries = (Array.isArray(groupAreas) ? groupAreas : [])
        .map((entry, index) => ({
            key: String(entry?.key ?? index),
            area: Math.max(0, finite(entry?.area)),
            index
        }))
        .filter((entry) => entry.area > 0);
    const requested = Math.max(0, Math.floor(finite(targetCount)));
    const totalArea = entries.reduce((sum, entry) => sum + entry.area, 0);
    if (!(totalArea > 0) || requested === 0) return entries.map((entry) => ({ key: entry.key, count: 0 }));

    let assigned = 0;
    const quotas = entries.map((entry) => {
        const exact = requested * entry.area / totalArea;
        const count = Math.floor(exact);
        assigned += count;
        return {
            ...entry,
            count,
            remainder: exact - count,
            tieBreaker: hashString(`${Math.floor(finite(seed, 1))}:${entry.key}`)
        };
    });
    quotas.sort((a, b) => b.remainder - a.remainder || a.tieBreaker - b.tieBreaker || a.index - b.index);
    for (let index = 0; index < requested - assigned; index += 1) quotas[index % quotas.length].count += 1;
    quotas.sort((a, b) => a.index - b.index);
    return quotas.map((entry) => ({ key: entry.key, count: entry.count }));
}

export function isGPUInstanceInsideLodRange(position, viewerPosition, range) {
    const dx = finite(position?.x) - finite(viewerPosition?.x);
    const dz = finite(position?.z) - finite(viewerPosition?.z);
    const radius = Math.max(0, finite(range));
    return dx * dx + dz * dz <= radius * radius;
}

function generateGPUInstanceDistribution(owner, rawLayer, sourceKeys = null) {
    const layer = createGPUInstanceLayer(rawLayer);
    if (layer.mode !== 'scatter' || layer.density <= 0 || layer.maxInstances <= 0) {
        return { transforms: [], capped: false };
    }
    const triangles = collectGPUInstanceSurfaceTriangles(owner);
    const allowedTriangles = layer.surface.materialNames.length > 0
        ? triangles.filter((triangle) => layer.surface.materialNames.includes(triangle.materialName))
        : triangles;
    const results = [];
    const minDistance = layer.minDistance;
    const spatial = new Map();
    const cellSize = Math.max(0.0001, minDistance);
    const cellKey = (point) => `${Math.floor(point.x / cellSize)}:${Math.floor(point.y / cellSize)}:${Math.floor(point.z / cellSize)}`;
    const hasNearby = (point) => {
        if (!(minDistance > 0)) return false;
        const cx = Math.floor(point.x / cellSize); const cy = Math.floor(point.y / cellSize); const cz = Math.floor(point.z / cellSize);
        for (let z = cz - 1; z <= cz + 1; z += 1) for (let y = cy - 1; y <= cy + 1; y += 1) for (let x = cx - 1; x <= cx + 1; x += 1) {
            const entries = spatial.get(`${x}:${y}:${z}`) || [];
            if (entries.some((entry) => entry.distanceToSquared(point) < minDistance * minDistance)) return true;
        }
        return false;
    };
    const register = (point) => {
        if (!(minDistance > 0)) return;
        const key = cellKey(point);
        if (!spatial.has(key)) spatial.set(key, []);
        spatial.get(key).push(point.clone());
    };

    const groups = new Map();
    allowedTriangles.forEach((triangle) => {
        const key = triangle.sourceKey || 'surface';
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push(triangle);
    });
    const plans = [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([sourceKey, sourceTriangles]) => {
        let totalArea = 0;
        const weighted = sourceTriangles.map((triangle) => {
            totalArea += triangle.area;
            return { triangle, cumulative: totalArea };
        });
        return { sourceKey, weighted, totalArea };
    }).filter((entry) => entry.totalArea > 0);
    const totalArea = plans.reduce((sum, entry) => sum + entry.totalArea, 0);
    const exactTotal = totalArea * layer.density;
    const countRandom = createSeededRandom((layer.seed ^ 0x9E3779B9) >>> 0);
    const desiredCount = Math.floor(exactTotal) + (countRandom() < exactTotal % 1 ? 1 : 0);
    const targetCount = Math.min(layer.maxInstances, desiredCount);
    const allocated = new Map(allocateGPUInstanceGroupCounts(
        plans.map((entry) => ({ key: entry.sourceKey, area: entry.totalArea })),
        targetCount,
        layer.seed
    ).map((entry) => [entry.key, entry.count]));

    plans.forEach(({ sourceKey, weighted, totalArea: sourceArea }) => {
        if (sourceKeys && sourceKeys.size > 0 && !sourceKeys.has(sourceKey)) return;
        const requestedCount = allocated.get(sourceKey) || 0;
        if (requestedCount <= 0) return;
        const random = createSeededRandom((layer.seed ^ hashString(sourceKey)) >>> 0);
        const acceptedBefore = results.length;
        const maxAttempts = Math.max(30, requestedCount * 30);
        for (let attempt = 0; attempt < maxAttempts && results.length - acceptedBefore < requestedCount; attempt += 1) {
            const pick = random() * sourceArea;
            let low = 0; let high = weighted.length - 1;
            while (low < high) {
                const middle = (low + high) >> 1;
                if (pick <= weighted[middle].cumulative) high = middle;
                else low = middle + 1;
            }
            const sample = sampleTriangle(weighted[low].triangle, random);
            if (!passesSurfaceFilters(layer, sample, random, owner) || hasNearby(sample.position)) continue;
            register(sample.position);
            const localIndex = results.length - acceptedBefore;
            const transform = createTransform(layer, sample.position, sample.normal, random, `generated-${sourceKey}-${localIndex}`);
            transform.sourceKey = sourceKey;
            results.push(transform);
        }
    });
    return { transforms: results, capped: desiredCount > layer.maxInstances };
}

export function generateGPUInstanceTransforms(owner, rawLayer, sourceKeys = null) {
    return generateGPUInstanceDistribution(owner, rawLayer, sourceKeys).transforms;
}

function serializeTransform(transform) {
    return {
        id: String(transform.id || makeId('manual')),
        position: [transform.position.x, transform.position.y, transform.position.z],
        quaternion: [transform.quaternion.x, transform.quaternion.y, transform.quaternion.z, transform.quaternion.w],
        scale: [transform.scale.x, transform.scale.y, transform.scale.z]
    };
}

function deserializeTransform(value) {
    const normalized = normalizeManualInstance(value);
    return {
        id: normalized.id,
        position: new THREE.Vector3(...normalized.position),
        quaternion: new THREE.Quaternion(...normalized.quaternion),
        scale: new THREE.Vector3(...normalized.scale)
    };
}

function createCollisionTemplate(descriptor) {
    const positions = descriptor?.geometry?.getAttribute?.('position');
    if (!positions || positions.count < 3) return null;
    const sourceIndex = descriptor.geometry.getIndex?.();
    const vertices = new Float32Array(positions.count * 3);
    let radius = 0;
    for (let index = 0; index < positions.count; index += 1) {
        const offset = index * 3;
        const x = positions.getX(index);
        const y = positions.getY(index);
        const z = positions.getZ(index);
        vertices[offset] = x;
        vertices[offset + 1] = y;
        vertices[offset + 2] = z;
        radius = Math.max(radius, Math.sqrt(x * x + y * y + z * z));
    }
    const rawIndexCount = sourceIndex ? sourceIndex.count : positions.count;
    const indexCount = rawIndexCount - (rawIndexCount % 3);
    if (indexCount < 3) return null;
    const indices = new Uint32Array(indexCount);
    for (let index = 0; index < indexCount; index += 1) {
        indices[index] = sourceIndex ? sourceIndex.getX(index) : index;
    }
    return { name: descriptor.name, vertices, indices, radius };
}

function matrixSignature(matrix) {
    const elements = matrix?.elements;
    if (!elements || elements.length < 16) return '';
    return Array.from(elements, (value) => Number(value).toFixed(6)).join('|');
}

export class GPUInstancer {
    updateCollisionGroups(groups = rapierCollisionGroups(this.owner)) {
        this._runtimeCells.forEach((cell) => cell.collisionCollider?.setCollisionGroups?.(groups));
    }

    constructor(owner, data = {}) {
        this.owner = owner || null;
        this.engine = null;
        this.data = normalizeGPUInstancerData(data);
        this.runtimeGroup = new THREE.Group();
        this.runtimeGroup.name = '__EDGE_GPUInstancer';
        this.runtimeGroup.userData.isGPUInstancerRuntime = true;
        this.runtimeByLayer = new Map();
        this.statsByLayer = new Map();
        this._runtimeCells = [];
        this._generatedTransformsByLayer = new Map();
        this._distributionWasCappedByLayer = new Map();
        this.activeLayerId = this.data.layers[0]?.id || null;
        this.editorTool = 'none';
        this.editorOpenSections = new Set(['viewportTools', 'distribution']);
        this._rebuildTimer = null;
        this._rebuildToken = 0;
        this._lastCullUpdate = 0;
        this._lastVisibilityCamera = null;
        this._lastCollisionUpdate = 0;
        this._collisionWorld = null;
        this._collisionMatrixSignature = '';
        this._cullCameraPosition = new THREE.Vector3();
        this._cullWorldPoint = new THREE.Vector3();
        this._cullWorldCenter = new THREE.Vector3();
        this._cullWorldScale = new THREE.Vector3();
        this._cullMatrix = new THREE.Matrix4();
        this._dirtySurfaceKeys = new Set();
        this._forceDistributionRebuild = true;
        this.attachToOwner();
    }

    bindEngine(engine) {
        this.engine = engine || null;
        this.attachToOwner();
        this.requestRebuild('bind');
        return this;
    }

    attachToOwner() {
        if (!this.owner?.mesh) return;
        if (this.runtimeGroup.parent !== this.owner.mesh) this.owner.mesh.add(this.runtimeGroup);
    }

    toJSON() {
        return normalizeGPUInstancerData(this.data);
    }

    fromJSON(value) {
        this.data = normalizeGPUInstancerData(value);
        this._generatedTransformsByLayer.clear();
        this._distributionWasCappedByLayer.clear();
        this._forceDistributionRebuild = true;
        this.activeLayerId = this.data.layers[0]?.id || null;
        this.requestRebuild('restore');
        return this;
    }

    get layers() { return this.data.layers; }
    get enabled() { return this.data.enabled; }
    set enabled(value) { this.data.enabled = value !== false; this.requestRebuild('enabled'); }

    getLayer(layerId) {
        return this.layers.find((layer) => layer.id === layerId) || null;
    }

    addLayer(overrides = {}) {
        const layer = createGPUInstanceLayer({ name: `Instance Layer ${this.layers.length + 1}`, ...overrides });
        this.layers.push(layer);
        this.activeLayerId = layer.id;
        this.requestRebuild('add-layer');
        return layer;
    }

    removeLayer(layerId) {
        const index = this.layers.findIndex((layer) => layer.id === layerId);
        if (index < 0) return false;
        this.layers.splice(index, 1);
        this._generatedTransformsByLayer.delete(layerId);
        this._distributionWasCappedByLayer.delete(layerId);
        this.activeLayerId = this.layers[Math.min(index, this.layers.length - 1)]?.id || null;
        this.requestRebuild('remove-layer');
        return true;
    }

    updateLayer(layerId, patch = {}) {
        const index = this.layers.findIndex((layer) => layer.id === layerId);
        if (index < 0) return null;
        const current = this.layers[index];
        this.layers[index] = createGPUInstanceLayer({
            ...current,
            ...patch,
            brush: { ...current.brush, ...(patch.brush || {}) },
            surface: { ...current.surface, ...(patch.surface || {}) },
            mask: { ...current.mask, ...(patch.mask || {}) },
            transform: { ...current.transform, ...(patch.transform || {}) },
            rendering: { ...current.rendering, ...(patch.rendering || {}) },
            collision: { ...current.collision, ...(patch.collision || {}) }
        });
        this.requestRebuild('layer-change');
        return this.layers[index];
    }

    setManualInstances(layerId, instances, rebuild = true) {
        const layer = this.getLayer(layerId);
        if (!layer) return false;
        layer.manualInstances = (Array.isArray(instances) ? instances : []).map(normalizeManualInstance);
        if (rebuild) this.requestRebuild('manual-change');
        return true;
    }

    createManualInstance(layerId, worldPosition, worldNormal = new THREE.Vector3(0, 1, 0)) {
        const layer = this.getLayer(layerId);
        if (!layer || !this.owner?.mesh || !worldPosition) return null;
        this.owner.mesh.updateMatrixWorld(true);
        const localPosition = this.owner.mesh.worldToLocal(worldPosition.clone());
        const worldNormalEnd = worldPosition.clone().add(worldNormal.clone().normalize());
        const localNormalEnd = this.owner.mesh.worldToLocal(worldNormalEnd);
        const localNormal = localNormalEnd.sub(localPosition).normalize();
        const random = createSeededRandom(layer.seed + layer.manualInstances.length * 1013 + 17);
        const transform = createTransform(layer, localPosition, localNormal, random, makeId('manual'));
        const serialized = serializeTransform(transform);
        layer.manualInstances.push(serialized);
        this.requestRebuild('manual-add');
        return serialized;
    }

    removeManualInstancesNear(layerId, worldPosition, radius) {
        const layer = this.getLayer(layerId);
        if (!layer || !this.owner?.mesh || !worldPosition) return 0;
        const local = this.owner.mesh.worldToLocal(worldPosition.clone());
        const radiusSq = Math.max(0.0001, finite(radius, layer.brush.radius)) ** 2;
        const before = layer.manualInstances.length;
        layer.manualInstances = layer.manualInstances.filter((entry) => {
            const position = new THREE.Vector3(...entry.position);
            return position.distanceToSquared(local) > radiusSq;
        });
        const removed = before - layer.manualInstances.length;
        if (removed) this.requestRebuild('manual-erase');
        return removed;
    }

    convertLayerToManual(layerId) {
        const layer = this.getLayer(layerId);
        const runtime = this.runtimeByLayer.get(layerId);
        if (!layer || !runtime) return false;
        layer.manualInstances = runtime.transforms.map(serializeTransform);
        layer.mode = 'manual';
        this.requestRebuild('convert-manual');
        return true;
    }

    getManualTransform(layerId, instanceId) {
        const layer = this.getLayer(layerId);
        const entry = layer?.manualInstances.find((item) => item.id === instanceId);
        return entry ? deserializeTransform(entry) : null;
    }

    setManualTransform(layerId, instanceId, transform, rebuild = true) {
        const layer = this.getLayer(layerId);
        const index = layer?.manualInstances.findIndex((item) => item.id === instanceId) ?? -1;
        if (!layer || index < 0 || !transform) return false;
        layer.manualInstances[index] = serializeTransform({ id: instanceId, ...transform });
        if (rebuild) this.requestRebuild('manual-transform');
        return true;
    }

    requestRebuild(_reason = '') {
        if (_reason !== 'surface-change') this._forceDistributionRebuild = true;
        if (this._rebuildTimer) clearTimeout(this._rebuildTimer);
        this._rebuildTimer = setTimeout(() => {
            this._rebuildTimer = null;
            this.rebuild();
        }, 80);
    }

    notifySurfaceChanged(_chunkKeys = null) {
        if (this.owner?.type === 'Terrain' && Array.isArray(_chunkKeys) && _chunkKeys.length > 0) {
            _chunkKeys.forEach((key) => this._dirtySurfaceKeys.add(`terrain:${key}`));
        } else {
            this._forceDistributionRebuild = true;
        }
        this.requestRebuild('surface-change');
    }

    _getScatterTransforms(layer, dirtySourceKeys, forceDistributionRebuild) {
        const canPatchTerrain = this.owner?.type === 'Terrain'
            && !forceDistributionRebuild
            && dirtySourceKeys.size > 0
            && this._generatedTransformsByLayer.has(layer.id);
        const rebuildAll = () => {
            const distribution = generateGPUInstanceDistribution(this.owner, layer);
            const transforms = distribution.transforms;
            const bySource = new Map();
            transforms.forEach((transform) => {
                const key = transform.sourceKey || 'surface';
                if (!bySource.has(key)) bySource.set(key, []);
                bySource.get(key).push(transform);
            });
            this._generatedTransformsByLayer.set(layer.id, bySource);
            this._distributionWasCappedByLayer.set(layer.id, distribution.capped);
            return transforms;
        };
        if (!canPatchTerrain) return rebuildAll();

        const patchedDistribution = generateGPUInstanceDistribution(this.owner, layer, dirtySourceKeys);
        if (patchedDistribution.capped || this._distributionWasCappedByLayer.get(layer.id) === true) return rebuildAll();

        const bySource = this._generatedTransformsByLayer.get(layer.id);
        dirtySourceKeys.forEach((sourceKey) => bySource.set(sourceKey, []));
        patchedDistribution.transforms.forEach((transform) => {
            if (!bySource.has(transform.sourceKey)) bySource.set(transform.sourceKey, []);
            bySource.get(transform.sourceKey).push(transform);
        });
        this._distributionWasCappedByLayer.set(layer.id, false);
        return [...bySource.entries()]
            .sort(([a], [b]) => a.localeCompare(b))
            .flatMap(([, transforms]) => transforms);
    }

    _disposeRuntime() {
        this._runtimeCells.forEach((cell) => this._removeCellCollision(cell));
        this.runtimeGroup.traverse((node) => {
            if (node?.isInstancedMesh && node.geometry?.dispose) node.geometry.dispose();
        });
        this.runtimeGroup.clear();
        this.runtimeByLayer.clear();
        this.statsByLayer.clear();
        this._runtimeCells.length = 0;
    }

    _removeCellCollision(cell) {
        if (!cell?.collisionBody) {
            if (cell) cell.collisionActive = false;
            return;
        }
        const body = cell.collisionBody;
        cell.collisionBody = null;
        cell.collisionCollider = null;
        cell.collisionActive = false;
        const world = this.engine?.physicsWorld;
        if (!world || this._collisionWorld !== world) return;
        if (typeof this.engine?.deferRigidBodyRemoval === 'function' && this.engine.deferRigidBodyRemoval(body)) return;
        try { world.removeRigidBody(body); }
        catch (_error) { }
    }

    _resetCollisionWorld() {
        const world = this.engine?.physicsWorld || null;
        if (world === this._collisionWorld) return;
        this._runtimeCells.forEach((cell) => {
            cell.collisionBody = null;
            cell.collisionCollider = null;
            cell.collisionActive = false;
            cell.collisionFailed = false;
        });
        this._collisionWorld = world;
    }

    _buildCellCollision(cell) {
        const world = this.engine?.physicsWorld;
        const RAPIERRef = globalThis.RAPIER;
        if (!world || !RAPIERRef || !cell || cell.collisionActive || cell.collisionFailed) return false;
        if (!cell.collisionEnabled || cell.collisionTemplates.length === 0 || cell.transforms.length === 0) return false;
        let body = null;
        try {
            let verticesPerInstance = 0;
            let indicesPerInstance = 0;
            cell.collisionTemplates.forEach((template) => {
                verticesPerInstance += template.vertices.length / 3;
                indicesPerInstance += template.indices.length;
            });
            const vertexCount = verticesPerInstance * cell.transforms.length;
            const indexCount = indicesPerInstance * cell.transforms.length;
            if (vertexCount < 3 || indexCount < 3) return false;

            const vertices = new Float32Array(vertexCount * 3);
            const indices = new Uint32Array(indexCount);
            const ownerMatrix = this.owner?.mesh?.matrixWorld || this.runtimeGroup.matrixWorld;
            const instanceMatrix = new THREE.Matrix4();
            const worldMatrix = new THREE.Matrix4();
            let vertexCursor = 0;
            let indexCursor = 0;

            cell.transforms.forEach((transform) => {
                instanceMatrix.compose(transform.position, transform.quaternion, transform.scale);
                worldMatrix.multiplyMatrices(ownerMatrix, instanceMatrix);
                const elements = worldMatrix.elements;
                cell.collisionTemplates.forEach((template) => {
                    const baseVertex = vertexCursor;
                    for (let offset = 0; offset < template.vertices.length; offset += 3) {
                        const x = template.vertices[offset];
                        const y = template.vertices[offset + 1];
                        const z = template.vertices[offset + 2];
                        const target = vertexCursor * 3;
                        vertices[target] = elements[0] * x + elements[4] * y + elements[8] * z + elements[12];
                        vertices[target + 1] = elements[1] * x + elements[5] * y + elements[9] * z + elements[13];
                        vertices[target + 2] = elements[2] * x + elements[6] * y + elements[10] * z + elements[14];
                        vertexCursor += 1;
                    }
                    for (let offset = 0; offset < template.indices.length; offset += 1) {
                        indices[indexCursor++] = baseVertex + template.indices[offset];
                    }
                });
            });

            const flags = RAPIERRef.TriMeshFlags;
            const optimizedFlags = flags
                ? (Number(flags.FIX_INTERNAL_EDGES) || 0)
                    | (Number(flags.MERGE_DUPLICATE_VERTICES) || 0)
                    | (Number(flags.DELETE_DEGENERATE_TRIANGLES) || 0)
                    | (Number(flags.DELETE_DUPLICATE_TRIANGLES) || 0)
                : 0;
            const colliderDesc = optimizedFlags
                ? RAPIERRef.ColliderDesc.trimesh(vertices, indices, optimizedFlags)
                : RAPIERRef.ColliderDesc.trimesh(vertices, indices);
            colliderDesc.setFriction(cell.collisionFriction);
            colliderDesc.setRestitution(cell.collisionRestitution);
            colliderDesc.setCollisionGroups(rapierCollisionGroups(this.owner));
            if (RAPIERRef.ActiveEvents && typeof colliderDesc.setActiveEvents === 'function') {
                colliderDesc.setActiveEvents(RAPIERRef.ActiveEvents.COLLISION_EVENTS);
            }
            body = world.createRigidBody(RAPIERRef.RigidBodyDesc.fixed());
            body.userData = {
                uuid: this.owner?.uuid || '',
                gpuInstanceCollision: true,
                gpuInstanceLayerId: cell.layerId,
                gpuInstanceCellKey: cell.key
            };
            const collider = world.createCollider(colliderDesc, body);
            collider.userData = { ...body.userData };
            cell.collisionBody = body;
            cell.collisionCollider = collider;
            cell.collisionActive = true;
            return true;
        } catch (error) {
            if (body) {
                try { world.removeRigidBody(body); }
                catch (_removeError) { }
            }
            cell.collisionBody = null;
            cell.collisionCollider = null;
            cell.collisionActive = false;
            cell.collisionFailed = true;
            console.error(`[GPUInstancer] Failed to build static collision cell ${cell.key}:`, error);
            return false;
        }
    }

    _collisionFocusPositions(camera) {
        const positions = [];
        if (camera?.getWorldPosition) {
            const cameraPosition = new THREE.Vector3();
            camera.getWorldPosition(cameraPosition);
            positions.push(cameraPosition);
        }
        (this.engine?.gameObjects || []).forEach((gameObject) => {
            if (!gameObject || gameObject.enabled === false || !gameObject.mesh) return;
            const physicsType = String(gameObject.physicsType || '').toUpperCase();
            if (physicsType !== 'DYNAMIC' && physicsType !== 'CHARACTER') return;
            positions.push(gameObject.mesh.getWorldPosition(new THREE.Vector3()));
        });
        return positions;
    }

    _updateCollisionStreaming(camera, force = false, now = 0) {
        this._resetCollisionWorld();
        const world = this.engine?.physicsWorld;
        if (!world) return;
        if (!force && now - this._lastCollisionUpdate < GPU_INSTANCE_COLLISION_UPDATE_INTERVAL_MS) return;
        this._lastCollisionUpdate = now;

        this.owner?.mesh?.updateWorldMatrix?.(true, false);
        const ownerMatrix = this.owner?.mesh?.matrixWorld || this.runtimeGroup.matrixWorld;
        const signature = matrixSignature(ownerMatrix);
        if (signature !== this._collisionMatrixSignature) {
            this._runtimeCells.forEach((cell) => {
                this._removeCellCollision(cell);
                cell.collisionFailed = false;
            });
            this._collisionMatrixSignature = signature;
        }

        const enabled = this.enabled && this.owner?.enabled !== false;
        const focusPositions = enabled ? this._collisionFocusPositions(camera) : [];
        this._cullWorldScale.setFromMatrixScale(ownerMatrix);
        const maxWorldScale = Math.max(
            Math.abs(this._cullWorldScale.x),
            Math.abs(this._cullWorldScale.y),
            Math.abs(this._cullWorldScale.z),
            0.0001
        );
        const buildCandidates = [];
        this._runtimeCells.forEach((cell) => {
            if (!enabled || !cell.collisionEnabled || cell.collisionTemplates.length === 0 || focusPositions.length === 0) {
                this._removeCellCollision(cell);
                return;
            }
            this._cullWorldCenter.copy(cell.center).applyMatrix4(ownerMatrix);
            let nearestEdgeDistance = Infinity;
            focusPositions.forEach((focus) => {
                const dx = this._cullWorldCenter.x - focus.x;
                const dz = this._cullWorldCenter.z - focus.z;
                nearestEdgeDistance = Math.min(nearestEdgeDistance, Math.sqrt(dx * dx + dz * dz) - (cell.collisionRadius * maxWorldScale));
            });
            const loadDistance = cell.collisionDistance;
            const unloadDistance = loadDistance * GPU_INSTANCE_COLLISION_UNLOAD_HYSTERESIS;
            if (cell.collisionActive) {
                if (nearestEdgeDistance > unloadDistance) this._removeCellCollision(cell);
            } else if (nearestEdgeDistance <= loadDistance) {
                buildCandidates.push({ cell, distance: nearestEdgeDistance });
            }
        });

        buildCandidates.sort((a, b) => a.distance - b.distance);
        const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
        for (let index = 0; index < buildCandidates.length; index += 1) {
            this._buildCellCollision(buildCandidates[index].cell);
            const elapsed = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt;
            if (elapsed >= GPU_INSTANCE_COLLISION_BUILD_BUDGET_MS) break;
        }

        this.runtimeByLayer.forEach((runtime, layerId) => {
            const stats = this.statsByLayer.get(layerId);
            if (!stats) return;
            stats.activeColliders = runtime.cells.filter((cell) => cell.collisionActive).length;
        });
    }

    hasActiveCollisionBodies() {
        return this._runtimeCells.some((cell) => cell.collisionActive && cell.collisionBody);
    }

    async _loadSourceModel(modelPath) {
        if (!modelPath || !this.engine) return null;
        const normalized = String(modelPath).replace(/\\/g, '/');
        if (!normalized.toLowerCase().endsWith('.model')) {
            throw new Error('GPU Instancer supports static .model assets only.');
        }
        if (typeof this.engine._preloadModelAssetForRuntime === 'function') {
            return this.engine._preloadModelAssetForRuntime(normalized);
        }
        const isEngineAsset = normalized.startsWith('engine/') || normalized.includes('/engine/');
        const absolute = isEngineAsset ? normalized.replace(/^.*?(engine\/)/, '$1') : this.engine.absolutizePath(normalized);
        const cached = this.engine.assetCache?.get(absolute);
        if (cached) return cached;
        const url = isEngineAsset ? absolute : `/fs/read?path=${encodeURIComponent(absolute)}`;
        const response = await fetch(url, { cache: 'no-store' });
        if (!response.ok) throw new Error(`HTTP ${response.status} loading instance model ${modelPath}`);
        const model = new THREE.ObjectLoader().parse(await response.json());
        this.engine.assetCache?.set(absolute, model);
        return model;
    }

    _sourceCacheKey(modelPath) {
        const resolved = this.engine?._resolveMeshAssetPathForRuntimePreload?.(modelPath);
        if (resolved?.absolutePath) return String(resolved.absolutePath).replace(/\\/g, '/');
        const normalized = String(modelPath || '').replace(/\\/g, '/');
        return normalized.startsWith('engine/') ? normalized : String(this.engine?.absolutizePath?.(normalized) || normalized).replace(/\\/g, '/');
    }

    usesMaterialPath(materialPath) {
        if (!materialPath || !this.engine) return false;
        const target = String(this.engine.absolutizePath(materialPath) || materialPath).replace(/\\/g, '/').toLowerCase();
        return this.layers.some((layer) => {
            const discovery = this.engine.materialDiscoveryCache?.get(this._sourceCacheKey(layer.modelPath));
            return (Array.isArray(discovery?.slots) ? discovery.slots : []).some((slotPath) => (
                slotPath
                && String(this.engine.absolutizePath(slotPath) || slotPath).replace(/\\/g, '/').toLowerCase() === target
            ));
        });
    }

    async _sourceDescriptors(model, modelPath) {
        if (!model) return [];
        model.updateMatrixWorld(true);
        const inverseRoot = new THREE.Matrix4().copy(model.matrixWorld).invert();
        const descriptors = [];
        const sourceMaterialNames = [];
        model.traverse((node) => {
            if (!node?.isMesh || node.isSkinnedMesh || !node.geometry || !node.material) return;
            const relative = new THREE.Matrix4().multiplyMatrices(inverseRoot, node.matrixWorld);
            const geometry = node.geometry.clone();
            geometry.applyMatrix4(relative);
            const materials = Array.isArray(node.material) ? node.material : [node.material];
            materials.forEach((material) => {
                const name = String(material?.name || 'DefaultMaterial');
                if (!sourceMaterialNames.includes(name)) sourceMaterialNames.push(name);
            });
            descriptors.push({
                geometry,
                material: node.material,
                sourceMaterials: materials,
                isMaterialArray: Array.isArray(node.material),
                name: node.name || `Mesh ${descriptors.length + 1}`,
                meshKey: String(node.uuid || node.name || `mesh-${descriptors.length + 1}`)
            });
        });

        const discovery = this.engine?.materialDiscoveryCache?.get(this._sourceCacheKey(modelPath));
        const slots = Array.isArray(discovery?.slots) ? discovery.slots : [];
        const slotNames = Array.isArray(discovery?.names) ? discovery.names : [];
        if (slots.length > 0 && typeof this.engine?.loadMaterial === 'function') {
            await Promise.all(descriptors.map(async (descriptor) => {
                const materialPaths = [];
                const resolvedMaterials = await Promise.all(descriptor.sourceMaterials.map(async (material, materialIndex) => {
                    const materialName = String(material?.name || 'DefaultMaterial');
                    let slotIndex = slotNames.indexOf(materialName);
                    if (slotIndex < 0) slotIndex = sourceMaterialNames.indexOf(materialName);
                    const materialPath = slotIndex >= 0 ? slots[slotIndex] : null;
                    materialPaths[materialIndex] = materialPath || null;
                    if (!materialPath) return material;
                    return await this.engine.loadMaterial(materialPath).catch(() => null) || material;
                }));
                descriptor.material = descriptor.isMaterialArray ? resolvedMaterials : resolvedMaterials[0];
                descriptor.materialPaths = materialPaths;
                const primary = resolvedMaterials.find(Boolean) || null;
                descriptor.customDepthMaterial = primary?.customDepthMaterial || null;
                descriptor.customDistanceMaterial = primary?.customDistanceMaterial || null;
            }));
        }
        return descriptors;
    }

    _buildLayerMeshes(layer, transforms, descriptors) {
        const layerGroup = new THREE.Group();
        layerGroup.name = `GPUInstanceLayer:${layer.name}`;
        layerGroup.userData.isGPUInstancerRuntime = true;
        const cells = new Map();
        const selectedColliderMeshes = new Set(layer.collision.meshNames);
        const collisionTemplates = layer.collision.enabled
            ? descriptors
                .filter((descriptor) => selectedColliderMeshes.has(descriptor.meshKey) || selectedColliderMeshes.has(descriptor.name))
                .map(createCollisionTemplate)
                .filter(Boolean)
            : [];
        const cellSize = layer.rendering.cellSize;
        transforms.forEach((transform) => {
            const key = `${Math.floor(transform.position.x / cellSize)}:${Math.floor(transform.position.y / cellSize)}:${Math.floor(transform.position.z / cellSize)}`;
            if (!cells.has(key)) cells.set(key, []);
            cells.get(key).push(transform);
        });
        const matrix = new THREE.Matrix4();
        let drawCalls = 0;
        cells.forEach((cellTransforms, cellKey) => {
            const bounds = new THREE.Box3();
            cellTransforms.forEach((transform) => bounds.expandByPoint(transform.position));
            const center = bounds.getCenter(new THREE.Vector3());
            let radius = 0;
            cellTransforms.forEach((transform) => {
                radius = Math.max(radius, center.distanceTo(transform.position));
            });
            const collisionTemplateRadius = collisionTemplates.reduce(
                (maximum, template) => Math.max(maximum, Number(template.radius) || 0),
                0
            );
            const collisionInstanceScale = cellTransforms.reduce((maximum, transform) => Math.max(
                maximum,
                Math.abs(transform.scale.x),
                Math.abs(transform.scale.y),
                Math.abs(transform.scale.z)
            ), 1);
            const cellRuntime = {
                key: cellKey,
                layerId: layer.id,
                transforms: cellTransforms,
                meshes: [],
                center,
                radius,
                collisionRadius: radius + collisionTemplateRadius * collisionInstanceScale,
                lodEnabled: layer.rendering.lodEnabled,
                lodDistance: layer.rendering.lodDistance,
                populationMode: 'full',
                collisionEnabled: layer.collision.enabled,
                collisionDistance: layer.collision.maxDistance,
                collisionFriction: layer.collision.friction,
                collisionRestitution: layer.collision.restitution,
                collisionTemplates,
                collisionBody: null,
                collisionCollider: null,
                collisionActive: false,
                collisionFailed: false
            };
            descriptors.forEach((descriptor) => {
                const mesh = new THREE.InstancedMesh(descriptor.geometry.clone(), descriptor.material, cellTransforms.length);
                mesh.name = `${layer.name}:${cellKey}:${descriptor.name}`;
                mesh.castShadow = layer.rendering.castShadow;
                mesh.receiveShadow = layer.rendering.receiveShadow;
                mesh.frustumCulled = layer.rendering.frustumCulling;
                if (descriptor.customDepthMaterial) mesh.customDepthMaterial = descriptor.customDepthMaterial;
                if (descriptor.customDistanceMaterial) mesh.customDistanceMaterial = descriptor.customDistanceMaterial;
                mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
                mesh.userData.gameObject = this.owner;
                mesh.userData.isGPUInstance = true;
                mesh.userData.gpuInstanceLayerId = layer.id;
                mesh.userData.instanceIds = cellTransforms.map((entry) => entry.id);
                mesh.userData.gpuInstanceMaterialPaths = descriptor.materialPaths || [];
                cellTransforms.forEach((transform, index) => {
                    matrix.compose(transform.position, transform.quaternion, transform.scale);
                    mesh.setMatrixAt(index, matrix);
                });
                mesh.instanceMatrix.needsUpdate = true;
                mesh.computeBoundingBox?.();
                mesh.computeBoundingSphere?.();
                this.engine?._applyNodeRenderPriorityFromMaterials?.(mesh);
                this.engine?._ensureMaterialFaceOrientationRenderBinding?.(mesh);
                this.engine?._ensureShaderGraphObjectInfoRenderBinding?.(mesh);
                layerGroup.add(mesh);
                cellRuntime.meshes.push(mesh);
                drawCalls += 1;
            });
            this._runtimeCells.push(cellRuntime);
        });
        this.runtimeGroup.add(layerGroup);
        return { layerGroup, drawCalls, cells: this._runtimeCells.filter((cell) => cell.layerId === layer.id) };
    }

    async rebuild() {
        const token = ++this._rebuildToken;
        const dirtySourceKeys = new Set(this._dirtySurfaceKeys);
        const forceDistributionRebuild = this._forceDistributionRebuild;
        this._dirtySurfaceKeys.clear();
        this._forceDistributionRebuild = false;
        this.attachToOwner();
        this._disposeRuntime();
        if (!this.enabled || !this.engine || !this.owner?.mesh) return;
        for (const layer of this.layers) {
            if (token !== this._rebuildToken) return;
            if (!layer.enabled || !layer.modelPath) {
                this.statsByLayer.set(layer.id, { instances: 0, drawCalls: 0, error: '' });
                continue;
            }
            try {
                const model = await this._loadSourceModel(layer.modelPath);
                if (token !== this._rebuildToken) return;
                const descriptors = await this._sourceDescriptors(model, layer.modelPath);
                if (token !== this._rebuildToken) {
                    descriptors.forEach((descriptor) => descriptor.geometry.dispose?.());
                    return;
                }
                const transforms = layer.mode === 'scatter'
                    ? this._getScatterTransforms(layer, dirtySourceKeys, forceDistributionRebuild)
                    : layer.manualInstances.map(deserializeTransform);
                const built = this._buildLayerMeshes(layer, transforms, descriptors);
                this.runtimeByLayer.set(layer.id, { ...built, transforms });
                this.statsByLayer.set(layer.id, {
                    instances: transforms.length,
                    drawCalls: built.drawCalls,
                    sourceMeshes: descriptors.length,
                    sourceMeshNames: [...new Set(descriptors.map((descriptor) => descriptor.name))].sort(),
                    sourceMeshOptions: descriptors.map((descriptor) => ({ key: descriptor.meshKey, name: descriptor.name })),
                    collisionMeshes: layer.collision.meshNames.length,
                    activeColliders: 0,
                    error: descriptors.length ? '' : 'The model has no static meshes.'
                });
                descriptors.forEach((descriptor) => descriptor.geometry.dispose?.());
            } catch (error) {
                console.error('[GPUInstancer] Failed to build layer:', layer.name, error);
                this.statsByLayer.set(layer.id, { instances: 0, drawCalls: 0, error: error?.message || String(error) });
            }
        }
        this.updateVisibility(this.engine.camera, true);
        if (typeof window !== 'undefined' && window.refreshInspector) window.refreshInspector();
    }

    _setCellInstances(cell, indices = null) {
        const selected = indices || cell.transforms.map((_entry, index) => index);
        const instanceIds = new Array(selected.length);
        selected.forEach((transformIndex, visibleIndex) => {
            const transform = cell.transforms[transformIndex];
            instanceIds[visibleIndex] = transform.id;
            this._cullMatrix.compose(transform.position, transform.quaternion, transform.scale);
            cell.meshes.forEach((mesh) => mesh.setMatrixAt(visibleIndex, this._cullMatrix));
        });
        cell.meshes.forEach((mesh) => {
            mesh.count = selected.length;
            mesh.userData.instanceIds = instanceIds;
            mesh.instanceMatrix.needsUpdate = true;
        });
        cell.populationMode = indices ? 'partial' : 'full';
    }

    updateVisibility(camera, force = false) {
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (camera !== this._lastVisibilityCamera) {
            this._lastVisibilityCamera = camera;
            force = true;
        }
        if (!force && now - this._lastCullUpdate < 100) return;
        this._lastCullUpdate = now;
        if (!camera) return;
        camera.updateWorldMatrix?.(true, false);
        this.runtimeGroup.updateWorldMatrix?.(true, true);
        const cameraPosition = this._cullCameraPosition;
        const worldPoint = this._cullWorldPoint;
        const worldCenter = this._cullWorldCenter;
        const worldScale = this._cullWorldScale;
        camera.getWorldPosition(cameraPosition);
        const ownerMatrix = this.owner?.mesh?.matrixWorld || this.runtimeGroup.matrixWorld;
        worldScale.setFromMatrixScale(ownerMatrix);
        const maxWorldScale = Math.max(Math.abs(worldScale.x), Math.abs(worldScale.y), Math.abs(worldScale.z), 0.0001);

        this._runtimeCells.forEach((cell) => {
            const setVisible = (visible) => cell.meshes.forEach((mesh) => { mesh.visible = visible; });
            if (!cell.lodEnabled) {
                if (cell.populationMode !== 'full') this._setCellInstances(cell);
                setVisible(true);
                return;
            }

            const range = Math.max(1, finite(cell.lodDistance, 250));
            worldCenter.copy(cell.center).applyMatrix4(ownerMatrix);
            const dx = worldCenter.x - cameraPosition.x;
            const dz = worldCenter.z - cameraPosition.z;
            const centerDistance = Math.sqrt(dx * dx + dz * dz);
            const worldRadius = cell.radius * maxWorldScale;
            if (centerDistance - worldRadius > range) {
                setVisible(false);
                return;
            }
            if (centerDistance + worldRadius <= range) {
                if (cell.populationMode !== 'full') this._setCellInstances(cell);
                setVisible(true);
                return;
            }

            const visibleIndices = [];
            cell.transforms.forEach((transform, index) => {
                worldPoint.copy(transform.position).applyMatrix4(ownerMatrix);
                if (isGPUInstanceInsideLodRange(worldPoint, cameraPosition, range)) visibleIndices.push(index);
            });
            this._setCellInstances(cell, visibleIndices);
            setVisible(visibleIndices.length > 0);
        });
        this._updateCollisionStreaming(camera, force, now);
    }

    dispose() {
        if (this._rebuildTimer) clearTimeout(this._rebuildTimer);
        this._rebuildToken += 1;
        this._disposeRuntime();
        this._generatedTransformsByLayer.clear();
        this._distributionWasCappedByLayer.clear();
        if (this.runtimeGroup.parent) this.runtimeGroup.parent.remove(this.runtimeGroup);
        this.engine = null;
    }
}
