import {
    ActionClipModel,
    calculateActionDuration,
    cloneActionClipData,
    getTrackStride,
    normalizeActionClipData
} from './ActionClipModel.js?v=21';
import { parseIKHandleTrackName, sampleActionTrack } from './ActionTargetBinding.js?v=23';
import { currentHistoryGeneration, recordHistoryEdit } from '../history/HistoryOrder.js?v=1';
import { normalizeActionChildOfInverses } from './ActionChildOfInverse.js?v=2';
import { captureActionConstraintEnabledStates, normalizeActionConstraintEnabledStates } from './ActionConstraintEnabledStates.js?v=1';

const ACTION_SOURCE_TYPE = 'edge-action-source';
const ACTION_SOURCE_VERSION = 1;
const DEFAULT_FPS = 60;

function finiteNumber(value, fallback = 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
}

function clamp(value, minimum, maximum) {
    return Math.max(minimum, Math.min(maximum, value));
}

function createId(prefix = 'item') {
    if (globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
        return `${prefix}-${globalThis.crypto.randomUUID()}`;
    }
    return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function clone(value) {
    return cloneActionClipData(value);
}

function signature(value) {
    return JSON.stringify(value);
}

function propertyTargetKey(target) {
    const source = target && typeof target === 'object' ? target : {};
    return [
        source.kind,
        source.ownerId,
        source.kind === 'bone-constraint-group'
            ? JSON.stringify([...new Set(Array.isArray(source.boneNames) ? source.boneNames.map(String) : [])].sort())
            : source.boneName,
        source.constraintType,
        source.constraintId,
        source.property
    ].map((value) => String(value || '')).join('|');
}

function normalizeBlendMode(value, fallback = 'override') {
    const normalized = String(value || '').trim().toLowerCase();
    return ['override', 'combine', 'additive'].includes(normalized) ? normalized : fallback;
}

function normalizeBlock(block, layerName) {
    const source = block && typeof block === 'object' ? block : {};
    const endValue = source.end;
    return {
        id: String(source.id || createId('block')),
        name: String(source.name || `${layerName} Keys`),
        type: String(source.type || 'keyframes'),
        start: Math.max(0, finiteNumber(source.start)),
        end: endValue === null || endValue === undefined ? null : Math.max(0, finiteNumber(endValue)),
        sourceStart: Math.max(0, finiteNumber(source.sourceStart)),
        timeScale: Math.max(0.0001, finiteNumber(source.timeScale, 1)),
        enabled: source.enabled !== false,
        constraintIds: Array.isArray(source.constraintIds) ? source.constraintIds.map(String) : []
    };
}

function normalizePropertyStrip(strip, fallbackValue = true) {
    const source = strip && typeof strip === 'object' ? strip : {};
    const start = Math.max(0, finiteNumber(source.start));
    const end = Math.max(start + 1e-6, finiteNumber(source.end, start + 1));
    return {
        id: String(source.id || createId('property-strip')),
        start,
        end,
        value: source.value === undefined ? fallbackValue : source.value,
        enabled: source.enabled !== false
    };
}

function normalizeSourceConstraint(constraint, index = 0) {
    const source = constraint && typeof constraint === 'object' ? constraint : {};
    if (String(source.type || '') !== 'property-strip') return clone(source);
    const valueType = ['boolean', 'number'].includes(String(source.valueType || '').toLowerCase())
        ? String(source.valueType).toLowerCase()
        : 'boolean';
    const defaultValue = valueType === 'number'
        ? finiteNumber(source.defaultValue)
        : source.defaultValue === true;
    const fallbackValue = valueType === 'number'
        ? finiteNumber(source.value, defaultValue)
        : source.value !== false;
    return {
        id: String(source.id || createId('property-channel')),
        type: 'property-strip',
        label: String(source.label || `Property ${index + 1}`),
        valueType,
        defaultValue,
        target: source.target && typeof source.target === 'object' ? clone(source.target) : {},
        strips: Array.isArray(source.strips)
            ? source.strips.map((strip) => normalizePropertyStrip(strip, fallbackValue))
            : []
    };
}

function makeEmptyClip(name) {
    return {
        name,
        duration: 0,
        tracks: [],
        blendMode: 2500
    };
}

export function createActionSourceLayer(name = 'Base Layer', blendMode = 'override', referencePose = {}) {
    const layerName = String(name || 'Layer');
    return {
        id: createId('layer'),
        name: layerName,
        blendMode: normalizeBlendMode(blendMode),
        weight: 1,
        muted: false,
        solo: false,
        locked: false,
        mask: { bones: [], channels: [] },
        referencePose: referencePose && typeof referencePose === 'object' ? clone(referencePose) : {},
        clip: makeEmptyClip(layerName),
        blocks: [normalizeBlock(null, layerName)]
    };
}

function normalizeLayer(layer, index) {
    const source = layer && typeof layer === 'object' ? layer : {};
    const name = String(source.name || `Layer ${index + 1}`);
    const clip = normalizeActionClipData(clone(source.clip || makeEmptyClip(name)));
    clip.name = clip.name || name;
    const blocks = Array.isArray(source.blocks) && source.blocks.length
        ? source.blocks.map((block) => normalizeBlock(block, name))
        : [normalizeBlock(null, name)];
    return {
        id: String(source.id || createId('layer')),
        name,
        blendMode: normalizeBlendMode(source.blendMode, index === 0 ? 'override' : 'combine'),
        weight: clamp(finiteNumber(source.weight, 1), 0, 1),
        muted: source.muted === true,
        solo: source.solo === true,
        locked: source.locked === true,
        mask: {
            bones: Array.isArray(source.mask?.bones) ? source.mask.bones.map(String) : [],
            channels: Array.isArray(source.mask?.channels) ? source.mask.channels.map(String) : []
        },
        referencePose: source.referencePose && typeof source.referencePose === 'object'
            ? clone(source.referencePose)
            : {},
        clip,
        blocks
    };
}

export function calculateActionSourceDuration(source) {
    let duration = 0;
    (source?.layers || []).forEach((layer) => {
        const clipDuration = calculateActionDuration(layer.clip);
        (layer.blocks || []).forEach((block) => {
            if (block.enabled === false || block.type !== 'keyframes') return;
            const automaticEnd = finiteNumber(block.start) + Math.max(0, clipDuration - finiteNumber(block.sourceStart)) / Math.max(0.0001, finiteNumber(block.timeScale, 1));
            duration = Math.max(duration, block.end === null ? automaticEnd : finiteNumber(block.end));
        });
    });
    (source?.constraints || []).forEach((constraint) => {
        if (constraint?.type !== 'property-strip') return;
        (constraint.strips || []).forEach((strip) => {
            if (strip?.enabled === false) return;
            duration = Math.max(duration, Math.max(0, finiteNumber(strip?.end)));
        });
    });
    return Math.max(0, duration);
}

export function normalizeActionSourceData(data) {
    const source = data && typeof data === 'object' ? data : {};
    source.assetType = ACTION_SOURCE_TYPE;
    source.version = ACTION_SOURCE_VERSION;
    source.name = String(source.name || 'Action Source');
    source.uuid = String(source.uuid || createId('action-source'));
    source.fps = Math.max(1, Math.min(240, Math.round(finiteNumber(source.fps, DEFAULT_FPS))));
    source.layers = Array.isArray(source.layers) && source.layers.length
        ? source.layers.map(normalizeLayer)
        : [createActionSourceLayer()];
    source.constraints = Array.isArray(source.constraints)
        ? source.constraints.map((constraint, index) => normalizeSourceConstraint(constraint, index))
        : [];
    source.childOfInverses = normalizeActionChildOfInverses(source.childOfInverses);
    source.constraintEnabledStates = normalizeActionConstraintEnabledStates(source.constraintEnabledStates);
    source.markers = Array.isArray(source.markers) ? source.markers.map((marker) => clone(marker)) : [];
    source.duration = calculateActionSourceDuration(source);
    return source;
}

export function evaluateActionSourcePropertyStrips(source, time = 0) {
    const normalizedTime = Math.max(0, finiteNumber(time));
    return (source?.constraints || []).flatMap((constraint) => {
        if (constraint?.type !== 'property-strip') return [];
        let value = constraint.defaultValue;
        (constraint.strips || []).forEach((strip) => {
            if (strip?.enabled === false) return;
            const start = Math.max(0, finiteNumber(strip.start));
            const end = Math.max(start, finiteNumber(strip.end, start));
            if (normalizedTime >= start - 1e-8 && normalizedTime <= end + 1e-8) value = strip.value;
        });
        const entry = {
            channelId: String(constraint.id || ''),
            label: String(constraint.label || 'Property'),
            valueType: String(constraint.valueType || 'boolean'),
            target: clone(constraint.target || {}),
            value
        };
        if (entry.target.kind !== 'bone-constraint-group') return [entry];
        return [...new Set(Array.isArray(entry.target.boneNames) ? entry.target.boneNames.map(String) : [])]
            .filter(Boolean)
            .map((boneName) => ({
                ...entry,
                target: {
                    kind: 'bone-constraint',
                    ownerId: entry.target.ownerId,
                    boneName,
                    constraintType: entry.target.constraintType,
                    constraintId: '',
                    property: entry.target.property
                }
            }));
    });
}

export function isActionSourceData(data) {
    return String(data?.assetType || '').toLowerCase() === ACTION_SOURCE_TYPE
        || (Array.isArray(data?.layers) && !Array.isArray(data?.tracks));
}

export function buildActionSourceBindingClip(source) {
    const tracksByName = new Map();
    (source?.layers || []).forEach((layer) => {
        (layer.clip?.tracks || []).forEach((track) => {
            if (!tracksByName.has(track.name)) tracksByName.set(track.name, clone(track));
        });
    });
    return {
        name: String(source?.name || 'Action Source'),
        duration: calculateActionSourceDuration(source),
        tracks: Array.from(tracksByName.values())
    };
}

function blockLocalTimes(layer, time) {
    const clipDuration = Math.max(0, finiteNumber(layer.clip?.duration, calculateActionDuration(layer.clip)));
    return (layer.blocks || []).flatMap((block) => {
        if (block.enabled === false || block.type !== 'keyframes') return [];
        const start = Math.max(0, finiteNumber(block.start));
        const scale = Math.max(0.0001, finiteNumber(block.timeScale, 1));
        const sourceStart = Math.max(0, finiteNumber(block.sourceStart));
        const automaticEnd = start + Math.max(0, clipDuration - sourceStart) / scale;
        const end = block.end === null ? automaticEnd : Math.max(start, finiteNumber(block.end, automaticEnd));
        if (time < start || time > end) return [];
        return [sourceStart + (time - start) * scale];
    });
}

function normalizeQuaternion(values) {
    const input = [
        finiteNumber(values?.[0]),
        finiteNumber(values?.[1]),
        finiteNumber(values?.[2]),
        finiteNumber(values?.[3], 1)
    ];
    const length = Math.hypot(...input);
    if (length <= 1e-8) return [0, 0, 0, 1];
    return input.map((value) => value / length);
}

function slerpQuaternion(startValues, endValues, alpha) {
    const start = normalizeQuaternion(startValues);
    let end = normalizeQuaternion(endValues);
    let cosine = start.reduce((sum, value, index) => sum + value * end[index], 0);
    if (cosine < 0) {
        cosine = -cosine;
        end = end.map((value) => -value);
    }
    if (cosine > 0.9995) {
        return normalizeQuaternion(start.map((value, index) => value + (end[index] - value) * alpha));
    }
    const angle = Math.acos(clamp(cosine, -1, 1));
    const sine = Math.sin(angle);
    const leftWeight = Math.sin((1 - alpha) * angle) / sine;
    const rightWeight = Math.sin(alpha * angle) / sine;
    return start.map((value, index) => value * leftWeight + end[index] * rightWeight);
}

function multiplyQuaternion(leftValues, rightValues) {
    const [ax, ay, az, aw] = normalizeQuaternion(leftValues);
    const [bx, by, bz, bw] = normalizeQuaternion(rightValues);
    return normalizeQuaternion([
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz
    ]);
}

function inverseQuaternion(values) {
    const [x, y, z, w] = normalizeQuaternion(values);
    return [-x, -y, -z, w];
}

function quaternionPower(values, exponent) {
    const quaternion = normalizeQuaternion(values);
    const dominantVectorIndex = [0, 1, 2].reduce((best, index) => (
        Math.abs(quaternion[index]) > Math.abs(quaternion[best]) ? index : best
    ), 0);
    const shouldFlip = quaternion[3] < -1e-8
        || (Math.abs(quaternion[3]) <= 1e-8 && quaternion[dominantVectorIndex] < 0);
    if (shouldFlip) {
        for (let index = 0; index < quaternion.length; index += 1) quaternion[index] *= -1;
    }
    const halfAngle = Math.acos(clamp(quaternion[3], -1, 1));
    const sine = Math.sin(halfAngle);
    if (Math.abs(sine) < 1e-8) return [0, 0, 0, 1];
    const poweredHalfAngle = halfAngle * finiteNumber(exponent, 1);
    const vectorScale = Math.sin(poweredHalfAngle) / sine;
    return normalizeQuaternion([
        quaternion[0] * vectorScale,
        quaternion[1] * vectorScale,
        quaternion[2] * vectorScale,
        Math.cos(poweredHalfAngle)
    ]);
}

function isScaleTrack(track) {
    return /\.scale(?:\[[^\]]+\])?$/i.test(String(track?.name || ''));
}

function defaultTrackValue(track) {
    const stride = getTrackStride(track);
    const type = String(track?.type || '').toLowerCase();
    if (type === 'quaternion') return [0, 0, 0, 1];
    if (type === 'bool' || type === 'boolean') return [false];
    if (type === 'string') return [''];
    if (String(track?.name || '').toLowerCase().endsWith('.scale')) return Array.from({ length: stride }, () => 1);
    return Array.from({ length: stride }, () => 0);
}

function blendOverride(track, current, sample, weight) {
    const type = String(track?.type || '').toLowerCase();
    if (type === 'quaternion') return slerpQuaternion(current, sample, weight);
    if (type === 'bool' || type === 'boolean' || type === 'string') return weight >= 0.5 ? sample.slice() : current.slice();
    return sample.map((value, index) => finiteNumber(current[index]) + (finiteNumber(value) - finiteNumber(current[index])) * weight);
}

function blendCombine(track, current, sample, reference, weight) {
    const type = String(track?.type || '').toLowerCase();
    if (type === 'quaternion') {
        return multiplyQuaternion(current, quaternionPower(sample, weight));
    }
    if (type === 'bool' || type === 'boolean' || type === 'string') return weight >= 0.5 ? sample.slice() : current.slice();
    if (isScaleTrack(track)) {
        return sample.map((value, index) => {
            const referenceValue = Math.abs(finiteNumber(reference[index], 1)) > 1e-8 ? finiteNumber(reference[index], 1) : 1;
            const ratio = finiteNumber(value, 1) / referenceValue;
            const weightedRatio = ratio > 0
                ? Math.pow(ratio, weight)
                : 1 + (ratio - 1) * weight;
            return finiteNumber(current[index], 1) * weightedRatio;
        });
    }
    return sample.map((value, index) => finiteNumber(current[index]) + (finiteNumber(value) - finiteNumber(reference[index])) * weight);
}

function blendAdditive(track, current, sample, weight) {
    const type = String(track?.type || '').toLowerCase();
    if (type === 'quaternion') {
        return normalizeQuaternion(current.map((value, index) => (
            finiteNumber(value) + finiteNumber(sample[index]) * weight
        )));
    }
    if (type === 'bool' || type === 'boolean' || type === 'string') return weight >= 0.5 ? sample.slice() : current.slice();
    return sample.map((value, index) => finiteNumber(current[index]) + finiteNumber(value) * weight);
}

function remapCombineSample(track, desired, lower, reference, weight) {
    const type = String(track?.type || '').toLowerCase();
    const inverseWeight = weight > 1e-8 ? 1 / weight : 1;
    if (type === 'quaternion') {
        const delta = multiplyQuaternion(inverseQuaternion(lower), desired);
        return quaternionPower(delta, inverseWeight);
    }
    if (type === 'bool' || type === 'boolean' || type === 'string') return desired.slice();
    if (isScaleTrack(track)) {
        return desired.map((value, index) => {
            const referenceValue = Math.abs(finiteNumber(reference[index], 1)) > 1e-8 ? finiteNumber(reference[index], 1) : 1;
            const lowerValue = finiteNumber(lower[index], 1);
            const desiredValue = finiteNumber(value, lowerValue);
            const finalRatio = Math.abs(lowerValue) > 1e-8 ? desiredValue / lowerValue : 1;
            const sampleRatio = finalRatio > 0
                ? Math.pow(finalRatio, inverseWeight)
                : 1 + (finalRatio - 1) * inverseWeight;
            return referenceValue * sampleRatio;
        });
    }
    return desired.map((value, index) => (
        finiteNumber(reference[index])
        + (finiteNumber(value) - finiteNumber(lower[index])) * inverseWeight
    ));
}

export function evaluateActionSource(source, time = 0, baseValues = new Map()) {
    const normalizedTime = Math.max(0, finiteNumber(time));
    const result = new Map();
    if (baseValues instanceof Map) {
        baseValues.forEach((values, name) => result.set(name, Array.from(values || [])));
    } else if (baseValues && typeof baseValues === 'object') {
        Object.entries(baseValues).forEach(([name, values]) => result.set(name, Array.from(values || [])));
    }
    const animatedNames = new Set();
    const layers = Array.isArray(source?.layers) ? source.layers : [];
    const soloed = layers.some((layer) => layer.solo === true && layer.muted !== true);
    layers.forEach((layer) => {
        if (layer.muted === true || (soloed && layer.solo !== true)) return;
        const weight = clamp(finiteNumber(layer.weight, 1), 0, 1);
        if (weight <= 0) return;
        const localTimes = blockLocalTimes(layer, normalizedTime);
        localTimes.forEach((localTime) => {
            (layer.clip?.tracks || []).forEach((track) => {
                const sample = sampleActionTrack(track, localTime);
                if (!sample.length) return;
                const fallback = defaultTrackValue(track);
                const current = result.has(track.name) ? result.get(track.name) : fallback;
                const reference = Array.isArray(layer.referencePose?.[track.name])
                    ? layer.referencePose[track.name]
                    : fallback;
                const blended = layer.blendMode === 'combine'
                    ? blendCombine(track, current, sample, reference, weight)
                    : layer.blendMode === 'additive'
                        ? blendAdditive(track, current, sample, weight)
                        : blendOverride(track, current, sample, weight);
                result.set(track.name, blended);
                animatedNames.add(track.name);
            });
        });
    });
    return new Map(Array.from(result.entries()).filter(([name]) => animatedNames.has(name)));
}

export function remapActionSourceCombineKeyframes(source, layerId, entries, time = 0, baseValues = new Map()) {
    const layers = Array.isArray(source?.layers) ? source.layers : [];
    const layerIndex = layers.findIndex((layer) => layer.id === layerId);
    const activeLayer = layers[layerIndex];
    if (!activeLayer || activeLayer.blendMode !== 'combine') {
        return (entries || []).map((entry) => ({ ...entry, values: Array.from(entry?.values || []) }));
    }
    const baseMap = new Map();
    if (baseValues instanceof Map) {
        baseValues.forEach((values, name) => baseMap.set(name, Array.from(values || [])));
    } else if (baseValues && typeof baseValues === 'object') {
        Object.entries(baseValues).forEach(([name, values]) => baseMap.set(name, Array.from(values || [])));
    }
    const stackHasSolo = layers.some((layer) => layer.solo === true && layer.muted !== true);
    const lowerSource = {
        ...source,
        layers: layers.slice(0, Math.max(0, layerIndex)).map((layer) => (
            stackHasSolo && layer.solo !== true ? { ...layer, muted: true } : layer
        ))
    };
    const lowerValues = evaluateActionSource(lowerSource, time, baseMap);
    const weight = clamp(finiteNumber(activeLayer.weight, 1), 0, 1);
    return (entries || []).map((entry) => {
        const track = { name: entry?.name, type: entry?.type, values: entry?.values };
        const desired = Array.from(entry?.values || []);
        const fallback = defaultTrackValue(track);
        const reference = Array.isArray(activeLayer.referencePose?.[entry?.name])
            ? activeLayer.referencePose[entry.name]
            : fallback;
        const lower = lowerValues.get(entry?.name) || baseMap.get(entry?.name) || reference;
        return {
            ...entry,
            values: remapCombineSample(track, desired, lower, reference, weight)
        };
    });
}

function invertLayerBlend(track, desired, sample, reference, weight, fallback) {
    const type = String(track?.type || '').toLowerCase();
    if (weight <= 1e-8) return desired;
    if (layerBlendIsDiscrete(type)) return desired.slice();
    if (track.blendMode === 'combine') {
        if (type === 'quaternion') return multiplyQuaternion(desired, inverseQuaternion(quaternionPower(sample, weight)));
        if (isScaleTrack(track)) {
            return desired.map((value, index) => {
                const referenceValue = Math.abs(finiteNumber(reference[index], 1)) > 1e-8 ? finiteNumber(reference[index], 1) : 1;
                const ratio = finiteNumber(sample[index], 1) / referenceValue;
                const factor = ratio > 0 ? Math.pow(ratio, weight) : 1 + (ratio - 1) * weight;
                return Math.abs(factor) > 1e-8 ? finiteNumber(value, 1) / factor : finiteNumber(fallback[index], 1);
            });
        }
        return desired.map((value, index) => finiteNumber(value) - (finiteNumber(sample[index]) - finiteNumber(reference[index])) * weight);
    }
    if (track.blendMode === 'additive') {
        if (type === 'quaternion') return normalizeQuaternion(desired.map((value, index) => finiteNumber(value) - finiteNumber(sample[index]) * weight));
        return desired.map((value, index) => finiteNumber(value) - finiteNumber(sample[index]) * weight);
    }
    if (weight >= 1 - 1e-8) return fallback.slice();
    if (type === 'quaternion') return slerpQuaternion(sample, desired, 1 / (1 - weight));
    return desired.map((value, index) => (finiteNumber(value) - finiteNumber(sample[index]) * weight) / (1 - weight));
}

function layerBlendIsDiscrete(type) {
    return type === 'bool' || type === 'boolean' || type === 'string';
}

function remapAdditiveSample(track, desired, lower, weight) {
    if (weight <= 1e-8) return defaultTrackValue(track);
    const type = String(track?.type || '').toLowerCase();
    if (layerBlendIsDiscrete(type)) return desired.slice();
    return desired.map((value, index) => (finiteNumber(value) - finiteNumber(lower[index])) / weight);
}

function remapOverrideSample(track, desired, lower, weight) {
    if (weight <= 1e-8) return lower.slice();
    const type = String(track?.type || '').toLowerCase();
    if (layerBlendIsDiscrete(type) || weight >= 1 - 1e-8) return desired.slice();
    if (type === 'quaternion') return slerpQuaternion(lower, desired, 1 / weight);
    return desired.map((value, index) => (finiteNumber(value) - finiteNumber(lower[index]) * (1 - weight)) / weight);
}

/** Recover the selected layer's authored values from the pose shown by the full stack. */
export function remapActionSourceComposedKeyframes(source, layerId, entries, time = 0, baseValues = new Map()) {
    const layers = Array.isArray(source?.layers) ? source.layers : [];
    const layerIndex = layers.findIndex((layer) => layer.id === layerId);
    if (layerIndex < 0) return entries;
    const baseMap = normalizeBaseValues(baseValues);
    const fullValues = evaluateActionSource(source, time, baseMap);
    const lowerValues = evaluateActionSource({ ...source, layers: layers.slice(0, layerIndex) }, time, baseMap);
    const throughActiveValues = evaluateActionSource({ ...source, layers: layers.slice(0, layerIndex + 1) }, time, baseMap);
    const active = layers[layerIndex];
    const soloed = layers.some((layer) => layer.solo === true && layer.muted !== true);
    return (entries || []).map((entry) => {
        const track = { name: entry.name, type: entry.type };
        const desired = Array.from(entry.values || []);
        const fallback = defaultTrackValue(track);
        const visible = fullValues.get(entry.name) || baseMap.get(entry.name) || fallback;
        const activeTrack = (active.clip?.tracks || []).find((candidate) => candidate.name === entry.name);
        const activeTimes = blockLocalTimes(active, Math.max(0, finiteNumber(time)));
        const activeSample = activeTrack && activeTimes.length
            ? sampleActionTrack(activeTrack, activeTimes[activeTimes.length - 1])
            : null;
        const type = String(entry.type || '').toLowerCase();
        const visibleQuaternion = type === 'quaternion' ? normalizeQuaternion(visible) : null;
        const samePose = type === 'quaternion'
            ? Math.abs(Math.abs(normalizeQuaternion(desired).reduce((sum, value, index) => (
                sum + visibleQuaternion[index] * value
            ), 0)) - 1) < 1e-7
            : layerBlendIsDiscrete(type)
                ? desired.every((value, index) => value === visible[index])
                : desired.every((value, index) => Math.abs(finiteNumber(value) - finiteNumber(visible[index])) < 1e-7);
        if (samePose && activeSample?.length) return { ...entry, values: activeSample };

        const lower = lowerValues.get(entry.name) || baseMap.get(entry.name) || fallback;
        let target = samePose
            ? (throughActiveValues.get(entry.name) || lower)
            : desired;
        for (let index = layers.length - 1; !samePose && index > layerIndex; index -= 1) {
            const upper = layers[index];
            if (upper.muted === true || (soloed && upper.solo !== true)) continue;
            const weight = clamp(finiteNumber(upper.weight, 1), 0, 1);
            const upperTrack = (upper.clip?.tracks || []).find((candidate) => candidate.name === entry.name);
            if (!upperTrack || weight <= 0) continue;
            const reference = Array.isArray(upper.referencePose?.[entry.name]) ? upper.referencePose[entry.name] : fallback;
            for (const localTime of blockLocalTimes(upper, Math.max(0, finiteNumber(time))).reverse()) {
                const sample = sampleActionTrack(upperTrack, localTime);
                if (!sample.length) continue;
                target = invertLayerBlend({ ...track, blendMode: upper.blendMode }, target, sample, reference, weight, desired);
            }
        }
        const reference = Array.isArray(active.referencePose?.[entry.name]) ? active.referencePose[entry.name] : fallback;
        const weight = clamp(finiteNumber(active.weight, 1), 0, 1);
        const values = active.blendMode === 'combine'
            ? remapCombineSample(track, target, lower, reference, weight)
            : active.blendMode === 'additive'
                ? remapAdditiveSample(track, target, lower, weight)
                : remapOverrideSample(track, target, lower, weight);
        return { ...entry, values };
    });
}

function normalizeBaseValues(baseValues) {
    const result = new Map();
    if (baseValues instanceof Map) {
        baseValues.forEach((values, name) => result.set(name, Array.from(values || [])));
    } else if (baseValues && typeof baseValues === 'object') {
        Object.entries(baseValues).forEach(([name, values]) => result.set(name, Array.from(values || [])));
    }
    return result;
}

function getLayerBlockIntervals(layer) {
    const clipDuration = Math.max(0, finiteNumber(layer?.clip?.duration, calculateActionDuration(layer?.clip)));
    return (layer?.blocks || []).flatMap((block) => {
        if (block?.enabled === false || block?.type !== 'keyframes') return [];
        const start = Math.max(0, finiteNumber(block.start));
        const sourceStart = Math.max(0, finiteNumber(block.sourceStart));
        const timeScale = Math.max(0.0001, finiteNumber(block.timeScale, 1));
        const automaticEnd = start + Math.max(0, clipDuration - sourceStart) / timeScale;
        const end = block.end === null || block.end === undefined
            ? automaticEnd
            : Math.max(start, finiteNumber(block.end, automaticEnd));
        return [{ start, end }];
    });
}

function mergeTimeIntervals(intervals) {
    const sorted = (intervals || [])
        .filter((interval) => interval && interval.end >= interval.start)
        .map((interval) => ({ start: interval.start, end: interval.end }))
        .sort((left, right) => left.start - right.start || left.end - right.end);
    const merged = [];
    sorted.forEach((interval) => {
        const previous = merged[merged.length - 1];
        if (!previous || interval.start > previous.end + 1e-7) {
            merged.push(interval);
            return;
        }
        previous.end = Math.max(previous.end, interval.end);
    });
    return merged;
}

function createMergeBakeTimes(intervals, fps, options = {}) {
    const frameRate = Math.max(1, Math.min(240, Math.round(finiteNumber(fps, DEFAULT_FPS))));
    const frameInterval = Math.max(1, Math.min(120, Math.round(finiteNumber(options.sampleIntervalFrames, 1))));
    const times = [];
    intervals.forEach((interval) => {
        const firstFrame = Math.ceil((interval.start - 1e-8) * frameRate);
        const lastFrame = Math.floor((interval.end + 1e-8) * frameRate);
        for (let frame = firstFrame; frame <= lastFrame; frame += frameInterval) {
            const time = frame / frameRate;
            if (time >= interval.start - 1e-7 && time <= interval.end + 1e-7) times.push(time);
        }
        times.push(interval.start, interval.end);
    });
    return Array.from(new Set(times.map((time) => Math.max(0, finiteNumber(time)).toFixed(9))))
        .map(Number)
        .sort((left, right) => left - right);
}

function readTrackSample(track, keyIndex) {
    const stride = getTrackStride(track);
    return track.values.slice(keyIndex * stride, (keyIndex + 1) * stride);
}

function interpolateBakedSamples(type, start, end, alpha) {
    if (type === 'quaternion') return slerpQuaternion(start, end, alpha);
    return start.map((value, index) => (
        finiteNumber(value) + (finiteNumber(end[index]) - finiteNumber(value)) * alpha
    ));
}

function bakedSampleError(type, expected, reconstructed) {
    if (type === 'quaternion') {
        const left = normalizeQuaternion(expected);
        const right = normalizeQuaternion(reconstructed);
        const dot = Math.abs(left.reduce((sum, value, index) => sum + value * right[index], 0));
        return 2 * Math.acos(clamp(dot, -1, 1));
    }
    return Math.sqrt(expected.reduce((sum, value, index) => {
        const delta = finiteNumber(value) - finiteNumber(reconstructed[index]);
        return sum + delta * delta;
    }, 0));
}

function calculateTrackReductionTolerance(track, options = {}) {
    const type = String(track?.type || '').toLowerCase();
    if (type === 'quaternion') {
        const degrees = Math.max(0, finiteNumber(options.rotationToleranceDegrees, 0.1));
        return degrees * (Math.PI / 180);
    }
    const stride = getTrackStride(track);
    const ranges = Array.from({ length: stride }, () => ({ minimum: Infinity, maximum: -Infinity }));
    for (let keyIndex = 0; keyIndex < track.times.length; keyIndex += 1) {
        readTrackSample(track, keyIndex).forEach((value, componentIndex) => {
            const numeric = finiteNumber(value);
            ranges[componentIndex].minimum = Math.min(ranges[componentIndex].minimum, numeric);
            ranges[componentIndex].maximum = Math.max(ranges[componentIndex].maximum, numeric);
        });
    }
    const magnitude = Math.sqrt(ranges.reduce((sum, range) => {
        const componentRange = Number.isFinite(range.minimum) && Number.isFinite(range.maximum)
            ? range.maximum - range.minimum
            : 0;
        return sum + componentRange * componentRange;
    }, 0));
    const relativeTolerance = Math.max(0, finiteNumber(options.relativeTolerance, 0.001));
    const absoluteTolerance = Math.max(0, finiteNumber(options.absoluteTolerance, 1e-5));
    return Math.max(absoluteTolerance, magnitude * relativeTolerance);
}

function reduceBakedTrackRange(track, startIndex, endIndex, tolerance, keptIndices) {
    const type = String(track?.type || '').toLowerCase();
    if (endIndex <= startIndex + 1) return;
    const pending = [[startIndex, endIndex]];
    while (pending.length) {
        const [leftIndex, rightIndex] = pending.pop();
        if (rightIndex <= leftIndex + 1) continue;
        const leftTime = track.times[leftIndex];
        const rightTime = track.times[rightIndex];
        const duration = Math.max(1e-9, rightTime - leftTime);
        const leftValues = readTrackSample(track, leftIndex);
        const rightValues = readTrackSample(track, rightIndex);
        let maximumError = -1;
        let maximumIndex = -1;
        for (let keyIndex = leftIndex + 1; keyIndex < rightIndex; keyIndex += 1) {
            const alpha = clamp((track.times[keyIndex] - leftTime) / duration, 0, 1);
            const reconstructed = interpolateBakedSamples(type, leftValues, rightValues, alpha);
            const error = bakedSampleError(type, readTrackSample(track, keyIndex), reconstructed);
            if (error > maximumError) {
                maximumError = error;
                maximumIndex = keyIndex;
            }
        }
        if (maximumIndex < 0 || maximumError <= tolerance) continue;
        keptIndices.add(maximumIndex);
        pending.push([leftIndex, maximumIndex], [maximumIndex, rightIndex]);
    }
}

export function simplifyBakedTrack(track, intervals, options = {}) {
    if (options.simplify === false || !track?.times || track.times.length <= 2) return track;
    const type = String(track.type || '').toLowerCase();
    const keptIndices = new Set();
    const ranges = [];
    intervals.forEach((interval) => {
        const indices = track.times
            .map((time, index) => ({ time, index }))
            .filter((entry) => entry.time >= interval.start - 1e-7 && entry.time <= interval.end + 1e-7)
            .map((entry) => entry.index);
        if (!indices.length) return;
        const startIndex = indices[0];
        const endIndex = indices[indices.length - 1];
        keptIndices.add(startIndex);
        keptIndices.add(endIndex);
        ranges.push([startIndex, endIndex]);
    });

    if (['bool', 'boolean', 'string'].includes(type)) {
        ranges.forEach(([startIndex, endIndex]) => {
            let previous = readTrackSample(track, startIndex);
            for (let keyIndex = startIndex + 1; keyIndex <= endIndex; keyIndex += 1) {
                const current = readTrackSample(track, keyIndex);
                if (signature(current) !== signature(previous)) keptIndices.add(keyIndex);
                previous = current;
            }
        });
    } else {
        const tolerance = calculateTrackReductionTolerance(track, options);
        ranges.forEach(([startIndex, endIndex]) => (
            reduceBakedTrackRange(track, startIndex, endIndex, tolerance, keptIndices)
        ));
    }

    const indices = Array.from(keptIndices).sort((left, right) => left - right);
    if (!indices.length || indices.length === track.times.length) return track;
    const stride = getTrackStride(track);
    return {
        ...track,
        times: indices.map((index) => track.times[index]),
        values: indices.flatMap((index) => track.values.slice(index * stride, (index + 1) * stride))
    };
}

function makeMergedLayerClip(source, lowerLayer, activeLayer, activeIndex, options = {}) {
    const trackDefinitions = new Map();
    [...(lowerLayer.clip?.tracks || []), ...(activeLayer.clip?.tracks || [])].forEach((track) => {
        if (track?.name) trackDefinitions.set(track.name, track);
    });
    if (!trackDefinitions.size) return null;

    const intervals = mergeTimeIntervals([
        ...getLayerBlockIntervals(lowerLayer),
        ...getLayerBlockIntervals(activeLayer)
    ]);
    if (!intervals.length) return null;
    const fps = options.fps ?? source.fps ?? DEFAULT_FPS;
    const times = createMergeBakeTimes(intervals, fps, options);
    if (!times.length) return null;
    const baseValues = normalizeBaseValues(options.baseValues);
    const prefix = { ...source, layers: source.layers.slice(0, activeIndex + 1) };
    const activeTrackNames = new Set((activeLayer.clip?.tracks || [])
        .filter((track) => Array.isArray(track?.times) && track.times.length > 0)
        .map((track) => track.name));
    const lowerIntervals = mergeTimeIntervals(getLayerBlockIntervals(lowerLayer));
    const preservesLowerTiming = lowerIntervals.length === intervals.length
        && lowerIntervals.every((interval, index) => (
            Math.abs(interval.start - intervals[index].start) <= 1e-7
            && Math.abs(interval.end - intervals[index].end) <= 1e-7
        ))
        && (lowerLayer.blocks || []).every((block) => block?.enabled === false || block?.type !== 'keyframes' || (
            Math.abs(finiteNumber(block.start) - finiteNumber(block.sourceStart)) <= 1e-7
            && Math.abs(finiteNumber(block.timeScale, 1) - 1) <= 1e-7
        ));
    const canKeepLowerKeys = options.availableKeys !== false
        && lowerLayer.muted !== true
        && lowerLayer.blendMode === 'override'
        && finiteNumber(lowerLayer.weight, 1) >= 1
        && !prefix.layers.some((layer) => layer.solo === true)
        && preservesLowerTiming;
    const lowerTracksByName = new Map((lowerLayer.clip?.tracks || []).map((track) => [track.name, track]));
    const preservedTrackNames = new Set(canKeepLowerKeys
        ? Array.from(lowerTracksByName.keys()).filter((name) => !activeTrackNames.has(name))
        : []);
    const sampleSource = preservedTrackNames.size
        ? {
            ...prefix,
            layers: prefix.layers.map((layer) => ({
                ...layer,
                clip: {
                    ...layer.clip,
                    tracks: (layer.clip?.tracks || []).filter((track) => !preservedTrackNames.has(track.name))
                }
            }))
        }
        : prefix;
    const evaluatedSamples = times.map((time) => evaluateActionSource(sampleSource, time, baseValues));
    const tracks = Array.from(trackDefinitions.entries()).map(([name, definition]) => {
        const lowerTrack = lowerTracksByName.get(name);
        if (preservedTrackNames.has(name)) {
            return clone(lowerTrack);
        }
        const type = String(definition.type || 'number').toLowerCase();
        const fallback = baseValues.get(name) || defaultTrackValue(definition);
        const values = [];
        let previousQuaternion = null;
        times.forEach((_time, timeIndex) => {
            const evaluated = evaluatedSamples[timeIndex];
            let sample = Array.from(evaluated.get(name) || fallback);
            if (type === 'quaternion') {
                sample = normalizeQuaternion(sample);
                if (previousQuaternion
                    && sample.reduce((sum, value, index) => sum + value * previousQuaternion[index], 0) < 0) {
                    sample = sample.map((value) => -value);
                }
                previousQuaternion = sample;
            }
            values.push(...sample);
        });
        return simplifyBakedTrack({
            name,
            type,
            times: times.slice(),
            values,
            interpolation: ['bool', 'boolean', 'string'].includes(type) ? 2300 : 2301
        }, intervals, options);
    });
    const finalTime = times[times.length - 1] || 0;
    return {
        clip: normalizeActionClipData({
            name: lowerLayer.name,
            duration: finalTime,
            tracks
        }),
        blocks: intervals.map((interval) => normalizeBlock({
            id: createId('block'),
            name: `${lowerLayer.name} Keys`,
            type: 'keyframes',
            start: interval.start,
            end: intervals.length === 1 && Math.abs(interval.start) <= 1e-7
                && Math.abs(interval.end - finalTime) <= 1e-7 ? null : interval.end,
            sourceStart: interval.start,
            timeScale: 1,
            enabled: true
        }, lowerLayer.name))
    };
}

export function applyActionSourceTargetPreview(source, channels, time = 0, snapshot = []) {
    const channelsByName = new Map((channels || []).map((channel) => [channel.name, channel]));
    const baseValues = new Map();
    const afterWrites = new Set();
    const afterBatchWrites = new Set();
    (snapshot || []).forEach((entry) => {
        if (!entry?.channel?.name || !Array.isArray(entry.values)) return;
        baseValues.set(entry.channel.name, entry.values);
    });
    const evaluated = evaluateActionSource(source, time, baseValues);
    const appliedChannels = [];
    const writes = Array.from(evaluated.entries()).map(([name, values], index) => ({
        channel: channelsByName.get(name),
        values,
        index
    })).filter((entry) => entry.channel && typeof entry.channel.write === 'function')
        .sort((left, right) => (
            finiteNumber(left.channel.previewOrder) - finiteNumber(right.channel.previewOrder)
            || left.index - right.index
        ));
    let activeOrder = null;
    let updateRoots = new Set();
    const beforeBatchWrites = new Set();
    const flushMatrices = () => {
        updateRoots.forEach((target) => target?.updateMatrixWorld?.(true));
        updateRoots = new Set();
    };
    writes.forEach(({ channel, values }) => {
        const order = finiteNumber(channel.previewOrder);
        if (activeOrder !== null && order !== activeOrder) flushMatrices();
        activeOrder = order;
        if (typeof channel.beforeBatchWrite === 'function'
            && !beforeBatchWrites.has(channel.beforeBatchWrite)) {
            beforeBatchWrites.add(channel.beforeBatchWrite);
            channel.beforeBatchWrite();
        }
        if (channel.write(values) !== true) return;
        appliedChannels.push(channel);
        const updateRoot = typeof channel.updateRoot === 'function' ? channel.updateRoot() : channel.updateRoot;
        if (updateRoot) updateRoots.add(updateRoot);
        if (typeof channel.afterWrite === 'function') afterWrites.add(channel.afterWrite);
        if (typeof channel.afterBatchWrite === 'function') afterBatchWrites.add(channel.afterBatchWrite);
    });
    flushMatrices();
    afterWrites.forEach((callback) => callback());
    afterBatchWrites.forEach((callback) => callback());
    return appliedChannels;
}

export class ActionSourceModel {
    constructor(data = null) {
        this.isActionSource = true;
        this.sourceDocument = null;
        this.original = null;
        this.savedSignature = '';
        this.undoStack = [];
        this.redoStack = [];
        this.undoOrders = [];
        this.redoOrders = [];
        this.redoGeneration = 0;
        this.undoSelectionStack = [];
        this.redoSelectionStack = [];
        this.undoActiveLayerIds = [];
        this.redoActiveLayerIds = [];
        this.transaction = null;
        this.propertyStripTransaction = null;
        this.activeLayerId = '';
        this.clipModel = new ActionClipModel();
        if (data) this.load(data);
    }

    get document() {
        return this.clipModel.document;
    }

    get selection() {
        return this.clipModel.selection;
    }

    get clipboard() {
        return this.clipModel.clipboard;
    }

    get layers() {
        return this.sourceDocument?.layers || [];
    }

    get activeLayer() {
        return this.layers.find((layer) => layer.id === this.activeLayerId) || this.layers[0] || null;
    }

    get isDirty() {
        if (!this.sourceDocument) return false;
        this._syncActiveClip();
        return signature(this.sourceDocument) !== this.savedSignature;
    }

    get duration() {
        this._syncActiveClip();
        return calculateActionSourceDuration(this.sourceDocument);
    }

    load(data) {
        this.sourceDocument = normalizeActionSourceData(clone(data));
        this.original = clone(this.sourceDocument);
        this.savedSignature = signature(this.sourceDocument);
        this.undoStack = [];
        this.redoStack = [];
        this.undoOrders = [];
        this.redoOrders = [];
        this.redoGeneration = 0;
        this.undoSelectionStack = [];
        this.redoSelectionStack = [];
        this.undoActiveLayerIds = [];
        this.redoActiveLayerIds = [];
        this.transaction = null;
        this.propertyStripTransaction = null;
        this.activeLayerId = this.sourceDocument.layers[0]?.id || '';
        this._loadActiveClip();
        return this.sourceDocument;
    }

    _loadActiveClip() {
        const layer = this.activeLayer;
        this.clipModel.load(layer?.clip || makeEmptyClip('Layer'));
    }

    _syncActiveClip() {
        const layer = this.activeLayer;
        if (!layer || !this.clipModel.document) return;
        layer.clip = clone(this.clipModel.document);
        this.sourceDocument.duration = calculateActionSourceDuration(this.sourceDocument);
    }

    _pushUndo(snapshot, activeLayerId = this.activeLayerId, selection = this.selection) {
        this.undoStack.push(clone(snapshot));
        this.undoOrders.push(recordHistoryEdit());
        this.undoSelectionStack.push(clone(selection));
        this.undoActiveLayerIds.push(String(activeLayerId || ''));
        if (this.undoStack.length > 500) {
            this.undoStack.shift();
            this.undoOrders.shift();
            this.undoSelectionStack.shift();
            this.undoActiveLayerIds.shift();
        }
        this.redoStack = [];
        this.redoOrders = [];
        this.redoGeneration = 0;
        this.redoSelectionStack = [];
        this.redoActiveLayerIds = [];
    }

    _restoreSnapshot(snapshot, preferredActiveLayerId = '') {
        this.sourceDocument = normalizeActionSourceData(clone(snapshot));
        if (preferredActiveLayerId && this.layers.some((layer) => layer.id === preferredActiveLayerId)) {
            this.activeLayerId = preferredActiveLayerId;
        } else if (!this.layers.some((layer) => layer.id === this.activeLayerId)) {
            this.activeLayerId = this.layers[0]?.id || '';
        }
        this._loadActiveClip();
    }

    markSaved() {
        this._syncActiveClip();
        this.original = clone(this.sourceDocument);
        this.savedSignature = signature(this.sourceDocument);
    }

    setChildOfInverse(constraintId, inverse) {
        if (!this.sourceDocument || this.transaction || this.propertyStripTransaction) return false;
        const normalized = normalizeActionChildOfInverses([{ constraintId, ...inverse }])[0];
        if (!normalized) return false;
        this._syncActiveClip();
        const before = clone(this.sourceDocument);
        this.sourceDocument.childOfInverses = normalizeActionChildOfInverses([
            ...(this.sourceDocument.childOfInverses || []).filter((entry) => entry.constraintId !== normalized.constraintId),
            normalized
        ]);
        if (signature(before) === signature(this.sourceDocument)) return false;
        this._pushUndo(before);
        return true;
    }

    ensureConstraintEnabledStates(owner) {
        if (!this.sourceDocument || !owner || this.transaction || this.propertyStripTransaction) return false;
        const existing = normalizeActionConstraintEnabledStates(this.sourceDocument.constraintEnabledStates);
        const keys = new Set(existing.map((entry) => `${entry.type}:${entry.key}`));
        const missing = captureActionConstraintEnabledStates(owner)
            .filter((entry) => !keys.has(`${entry.type}:${entry.key}`));
        if (!missing.length) return false;
        this._syncActiveClip();
        const before = clone(this.sourceDocument);
        this.sourceDocument.constraintEnabledStates = [...existing, ...missing];
        this._pushUndo(before);
        return true;
    }

    setConstraintEnabledState(type, key, enabled) {
        if (!this.sourceDocument || this.transaction || this.propertyStripTransaction) return false;
        const normalized = normalizeActionConstraintEnabledStates([{ type, key, enabled }])[0];
        if (!normalized) return false;
        const existing = normalizeActionConstraintEnabledStates(this.sourceDocument.constraintEnabledStates);
        const index = existing.findIndex((entry) => entry.type === normalized.type && entry.key === normalized.key);
        if (index >= 0 && existing[index].enabled === normalized.enabled) return false;
        this._syncActiveClip();
        const before = clone(this.sourceDocument);
        if (index >= 0) existing[index] = normalized;
        else existing.push(normalized);
        this.sourceDocument.constraintEnabledStates = existing;
        this._pushUndo(before);
        return true;
    }

    restoreOriginal() {
        if (!this.original) return false;
        this._syncActiveClip();
        this._pushUndo(this.sourceDocument);
        this._restoreSnapshot(this.original);
        return true;
    }

    undo() {
        if (!this.undoStack.length || this.transaction || this.propertyStripTransaction) return false;
        if (this.redoGeneration !== currentHistoryGeneration()) {
            this.redoStack = [];
            this.redoOrders = [];
            this.redoSelectionStack = [];
            this.redoActiveLayerIds = [];
        }
        this._syncActiveClip();
        this.redoStack.push(clone(this.sourceDocument));
        this.redoOrders.push(this.undoOrders.pop());
        this.redoGeneration = currentHistoryGeneration();
        this.redoSelectionStack.push(clone(this.selection));
        this.redoActiveLayerIds.push(this.activeLayerId);
        this._restoreSnapshot(this.undoStack.pop(), this.undoActiveLayerIds.pop());
        this.setSelection(this.undoSelectionStack.pop() || []);
        return true;
    }

    redo() {
        if (this.redoGeneration !== currentHistoryGeneration()) return false;
        if (!this.redoStack.length || this.transaction || this.propertyStripTransaction) return false;
        this._syncActiveClip();
        this.undoStack.push(clone(this.sourceDocument));
        this.undoOrders.push(this.redoOrders.pop());
        this.undoSelectionStack.push(clone(this.selection));
        this.undoActiveLayerIds.push(this.activeLayerId);
        this._restoreSnapshot(this.redoStack.pop(), this.redoActiveLayerIds.pop());
        this.setSelection(this.redoSelectionStack.pop() || []);
        return true;
    }

    setActiveLayer(layerId) {
        const next = this.layers.find((layer) => layer.id === layerId);
        if (!next || next.id === this.activeLayerId) return false;
        this._syncActiveClip();
        this.activeLayerId = next.id;
        this._loadActiveClip();
        return true;
    }

    addLayer(name = '', referencePose = {}) {
        this._syncActiveClip();
        const before = clone(this.sourceDocument);
        const beforeActiveLayerId = this.activeLayerId;
        const layer = createActionSourceLayer(
            name || `Layer ${this.layers.length + 1}`,
            'combine',
            referencePose
        );
        this.sourceDocument.layers.push(layer);
        this.activeLayerId = layer.id;
        this._loadActiveClip();
        this._pushUndo(before, beforeActiveLayerId);
        return layer;
    }

    duplicateActiveLayer() {
        const active = this.activeLayer;
        if (!active) return null;
        this._syncActiveClip();
        const before = clone(this.sourceDocument);
        const beforeActiveLayerId = this.activeLayerId;
        const copy = normalizeLayer({
            ...clone(active),
            id: createId('layer'),
            name: `${active.name} Copy`,
            blocks: active.blocks.map((block) => ({ ...clone(block), id: createId('block') }))
        }, this.layers.length);
        const index = this.layers.findIndex((layer) => layer.id === active.id);
        this.sourceDocument.layers.splice(index + 1, 0, copy);
        this.activeLayerId = copy.id;
        this._loadActiveClip();
        this._pushUndo(before, beforeActiveLayerId);
        return copy;
    }

    removeActiveLayer() {
        if (this.layers.length <= 1) return false;
        this._syncActiveClip();
        const before = clone(this.sourceDocument);
        const beforeActiveLayerId = this.activeLayerId;
        const index = this.layers.findIndex((layer) => layer.id === this.activeLayerId);
        if (index < 0) return false;
        this.sourceDocument.layers.splice(index, 1);
        this.activeLayerId = this.layers[Math.min(index, this.layers.length - 1)]?.id || '';
        this._loadActiveClip();
        this.sourceDocument.duration = calculateActionSourceDuration(this.sourceDocument);
        this._pushUndo(before, beforeActiveLayerId);
        return true;
    }

    canMergeActiveLayerDown() {
        const index = this.layers.findIndex((layer) => layer.id === this.activeLayerId);
        if (index <= 0) return false;
        const lowerLayer = this.layers[index - 1];
        const activeLayer = this.layers[index];
        return lowerLayer?.locked !== true && activeLayer?.locked !== true;
    }

    mergeActiveLayerDown(options = {}) {
        if (!this.canMergeActiveLayerDown()) return false;
        this._syncActiveClip();
        const index = this.layers.findIndex((layer) => layer.id === this.activeLayerId);
        const lowerLayer = this.layers[index - 1];
        const activeLayer = this.layers[index];
        if (!lowerLayer || !activeLayer) return false;

        const before = clone(this.sourceDocument);
        const beforeActiveLayerId = this.activeLayerId;
        const activeContributes = activeLayer.muted !== true && (
            (finiteNumber(activeLayer.weight, 1) > 0 && (activeLayer.clip?.tracks || []).length > 0)
            || activeLayer.solo === true
        );
        if (activeContributes) {
            const baked = makeMergedLayerClip(
                this.sourceDocument,
                lowerLayer,
                activeLayer,
                index,
                options
            );
            if (baked) {
                lowerLayer.clip = baked.clip;
                lowerLayer.blocks = baked.blocks;
                lowerLayer.blendMode = 'override';
                lowerLayer.weight = 1;
                lowerLayer.muted = false;
                lowerLayer.solo = lowerLayer.solo === true || activeLayer.solo === true;
                lowerLayer.mask = {
                    bones: Array.from(new Set([
                        ...(lowerLayer.mask?.bones || []),
                        ...(activeLayer.mask?.bones || [])
                    ].map(String))),
                    channels: Array.from(new Set([
                        ...(lowerLayer.mask?.channels || []),
                        ...(activeLayer.mask?.channels || [])
                    ].map(String)))
                };
            }
        }
        this.sourceDocument.layers.splice(index, 1);
        this.activeLayerId = lowerLayer.id;
        this.sourceDocument.duration = calculateActionSourceDuration(this.sourceDocument);
        this._loadActiveClip();
        this._pushUndo(before, beforeActiveLayerId);
        return true;
    }

    moveActiveLayer(direction) {
        this._syncActiveClip();
        const index = this.layers.findIndex((layer) => layer.id === this.activeLayerId);
        const nextIndex = index + (direction < 0 ? -1 : 1);
        if (index < 0 || nextIndex < 0 || nextIndex >= this.layers.length) return false;
        const before = clone(this.sourceDocument);
        const [layer] = this.sourceDocument.layers.splice(index, 1);
        this.sourceDocument.layers.splice(nextIndex, 0, layer);
        this._pushUndo(before);
        return true;
    }

    updateLayer(layerId, changes = {}) {
        this._syncActiveClip();
        const layer = this.layers.find((candidate) => candidate.id === layerId);
        if (!layer) return false;
        const before = clone(this.sourceDocument);
        if (changes.name !== undefined) layer.name = String(changes.name || layer.name);
        if (changes.blendMode !== undefined) layer.blendMode = normalizeBlendMode(changes.blendMode);
        if (changes.weight !== undefined) layer.weight = clamp(finiteNumber(changes.weight, layer.weight), 0, 1);
        if (changes.muted !== undefined) layer.muted = changes.muted === true;
        if (changes.solo !== undefined) layer.solo = changes.solo === true;
        if (changes.locked !== undefined) layer.locked = changes.locked === true;
        if (signature(before) === signature(this.sourceDocument)) return false;
        this._pushUndo(before);
        return true;
    }

    setFps(fps) {
        const nextFps = Math.max(1, Math.min(240, Math.round(finiteNumber(fps, DEFAULT_FPS))));
        if (!this.sourceDocument || nextFps === this.sourceDocument.fps) return false;
        this._syncActiveClip();
        const before = clone(this.sourceDocument);
        this.sourceDocument.fps = nextFps;
        this._pushUndo(before);
        return true;
    }

    setSelection(refs) {
        return this.clipModel.setSelection(refs);
    }

    beginTransaction() {
        if (this.transaction || this.propertyStripTransaction || this.activeLayer?.locked === true) return false;
        this._syncActiveClip();
        this.transaction = {
            before: clone(this.sourceDocument),
            activeLayerId: this.activeLayerId,
            selection: clone(this.selection)
        };
        return this.clipModel.beginTransaction();
    }

    previewTransaction(mutator) {
        if (!this.transaction) return false;
        const changed = this.clipModel.previewTransaction(mutator);
        this._syncActiveClip();
        return changed;
    }

    commitTransaction() {
        if (!this.transaction) return false;
        const transaction = this.transaction;
        const changed = this.clipModel.commitTransaction();
        this._syncActiveClip();
        this.transaction = null;
        if (changed) this._pushUndo(transaction.before, transaction.activeLayerId, transaction.selection);
        return changed;
    }

    cancelTransaction() {
        if (!this.transaction) return false;
        const transaction = this.transaction;
        this.transaction = null;
        this._restoreSnapshot(transaction.before, transaction.activeLayerId);
        this.setSelection(transaction.selection);
        return true;
    }

    moveKeys(refs, deltaTime, options = {}, clip = this.document) {
        return this.clipModel.moveKeys(refs, deltaTime, options, clip);
    }

    duplicateKeys(refs = this.selection, clip = this.document) {
        return this.clipModel.duplicateKeys(refs, clip);
    }

    scaleKeys(refs, scaleFactor, pivotTime, options = {}, clip = this.document) {
        return this.clipModel.scaleKeys(refs, scaleFactor, pivotTime, options, clip);
    }

    setCurveHandle(ref, direction, offset, clip = this.document) {
        return this.clipModel.setCurveHandle(ref, direction, offset, clip);
    }

    _commitClipMutation(callback) {
        if (this.propertyStripTransaction || this.activeLayer?.locked === true) return false;
        this._syncActiveClip();
        const before = clone(this.sourceDocument);
        const result = callback();
        if (!result) return result;
        this._syncActiveClip();
        this._pushUndo(before);
        return result;
    }

    deleteKeys(refs = this.selection, options = {}) {
        return this._commitClipMutation(() => this.clipModel.deleteKeys(refs, options));
    }

    removeIKTracks(boneName) {
        const name = String(boneName || '').trim();
        if (!name || !this.sourceDocument || this.transaction || this.propertyStripTransaction) return false;
        this._syncActiveClip();
        const before = clone(this.sourceDocument);
        let removed = false;
        const belongsToConstraint = (trackName) => parseIKHandleTrackName(trackName)?.boneName === name;
        this.sourceDocument.layers.forEach((layer) => {
            const tracks = layer.clip?.tracks || [];
            const kept = tracks.filter((track) => !belongsToConstraint(track.name));
            if (kept.length !== tracks.length) {
                layer.clip.tracks = kept;
                layer.clip.duration = calculateActionDuration(layer.clip);
                removed = true;
            }
            if (Array.isArray(layer.mask?.channels)) {
                const keptChannels = layer.mask.channels.filter((trackName) => !belongsToConstraint(trackName));
                if (keptChannels.length !== layer.mask.channels.length) removed = true;
                layer.mask.channels = keptChannels;
            }
            if (layer.referencePose && typeof layer.referencePose === 'object') {
                Object.keys(layer.referencePose).filter(belongsToConstraint)
                    .forEach((trackName) => {
                        delete layer.referencePose[trackName];
                        removed = true;
                    });
            }
        });
        if (!removed) return false;
        this.sourceDocument.duration = calculateActionSourceDuration(this.sourceDocument);
        this._loadActiveClip();
        this._pushUndo(before);
        return true;
    }

    removeConsecutiveDuplicateKeys(trackIndices, options = {}) {
        return this._commitClipMutation(() => this.clipModel.removeConsecutiveDuplicateKeys(trackIndices, options));
    }

    copyKeys(refs = this.selection, options = {}) {
        return this.clipModel.copyKeys(refs, options);
    }

    pasteKeys(atTime = 0, options = {}) {
        return this._commitClipMutation(() => this.clipModel.pasteKeys(atTime, options));
    }

    insertKeyframes(entries, atTime = 0, baseValues = new Map(), options = {}) {
        return this._commitClipMutation(() => {
            const remappedEntries = options.fromComposedPose === true
                ? remapActionSourceComposedKeyframes(this.sourceDocument, this.activeLayerId, entries, atTime, baseValues)
                : remapActionSourceCombineKeyframes(this.sourceDocument, this.activeLayerId, entries, atTime, baseValues);
            return this.clipModel.insertKeyframes(remappedEntries, atTime);
        });
    }

    setInterpolation(trackIndices, mode) {
        return this._commitClipMutation(() => this.clipModel.setInterpolation(trackIndices, mode));
    }

    setKeyframeInterpolation(refs = this.selection, mode) {
        return this._commitClipMutation(() => this.clipModel.setKeyframeInterpolation(refs, mode));
    }

    getPropertyStripChannels() {
        return (this.sourceDocument?.constraints || []).filter((constraint) => constraint?.type === 'property-strip');
    }

    addPropertyStrip(definition = {}, startTime = 0, duration = 1) {
        if (!this.sourceDocument || this.transaction || this.propertyStripTransaction) return null;
        this._syncActiveClip();
        const before = clone(this.sourceDocument);
        const target = definition.target && typeof definition.target === 'object' ? clone(definition.target) : {};
        const targetKey = propertyTargetKey(target);
        let channel = this.getPropertyStripChannels().find((candidate) => (
            propertyTargetKey(candidate.target) === targetKey
        ));
        const valueType = String(definition.valueType || 'boolean').toLowerCase() === 'number'
            ? 'number'
            : 'boolean';
        const value = valueType === 'number'
            ? finiteNumber(definition.value)
            : definition.value !== false;
        if (!channel) {
            channel = normalizeSourceConstraint({
                type: 'property-strip',
                label: definition.label,
                valueType,
                defaultValue: definition.defaultValue,
                value,
                target,
                strips: []
            }, this.getPropertyStripChannels().length);
            this.sourceDocument.constraints.push(channel);
        }
        const start = Math.max(0, finiteNumber(startTime));
        const strip = normalizePropertyStrip({
            start,
            end: start + Math.max(1 / Math.max(1, this.sourceDocument.fps || DEFAULT_FPS), finiteNumber(duration, 1)),
            value
        }, value);
        channel.strips.push(strip);
        this.sourceDocument.duration = calculateActionSourceDuration(this.sourceDocument);
        this._pushUndo(before);
        return { channelId: channel.id, stripId: strip.id };
    }

    beginPropertyStripTransaction() {
        if (!this.sourceDocument || this.transaction || this.propertyStripTransaction) return false;
        this._syncActiveClip();
        this.propertyStripTransaction = {
            before: clone(this.sourceDocument),
            activeLayerId: this.activeLayerId
        };
        return true;
    }

    _restorePropertyStripTransactionBase() {
        if (!this.propertyStripTransaction) return false;
        const activeLayerId = this.propertyStripTransaction.activeLayerId;
        this.sourceDocument = normalizeActionSourceData(clone(this.propertyStripTransaction.before));
        this.activeLayerId = this.layers.some((layer) => layer.id === activeLayerId)
            ? activeLayerId
            : (this.layers[0]?.id || '');
        this._loadActiveClip();
        return true;
    }

    previewPropertyStripTransform(refs = [], options = {}) {
        if (!this._restorePropertyStripTransactionBase()) return [];
        const selected = new Set((refs || []).map((ref) => `${ref.channelId}:${ref.stripId}`));
        const duplicate = options.duplicate === true;
        const transformedRefs = [];
        const fps = Math.max(1, this.sourceDocument.fps || DEFAULT_FPS);
        const minimumDuration = 1 / fps;
        const snapInterval = Math.max(minimumDuration, finiteNumber(options.snapInterval, minimumDuration));
        const snapValue = (value) => options.snap === true
            ? Math.round(value / snapInterval) * snapInterval
            : value;
        this.getPropertyStripChannels().forEach((channel) => {
            const additions = [];
            (channel.strips || []).forEach((strip) => {
                if (!selected.has(`${channel.id}:${strip.id}`)) return;
                const target = duplicate
                    ? { ...clone(strip), id: createId('property-strip') }
                    : strip;
                if (duplicate) additions.push(target);
                let start = finiteNumber(strip.start);
                let end = Math.max(start + minimumDuration, finiteNumber(strip.end, start + minimumDuration));
                if (options.kind === 'resize-start') {
                    start = Math.min(end - minimumDuration, Math.max(0, snapValue(start + finiteNumber(options.deltaTime))));
                } else if (options.kind === 'resize-end') {
                    end = Math.max(start + minimumDuration, snapValue(end + finiteNumber(options.deltaTime)));
                } else if (options.kind === 'scale') {
                    const pivot = finiteNumber(options.pivotTime);
                    const factor = Math.max(0.001, finiteNumber(options.scaleFactor, 1));
                    start = pivot + (start - pivot) * factor;
                    end = pivot + (end - pivot) * factor;
                    start = snapValue(start);
                    end = snapValue(end);
                    if (end < start + minimumDuration) end = start + minimumDuration;
                } else {
                    const duration = end - start;
                    start = snapValue(start + finiteNumber(options.deltaTime));
                    end = start + duration;
                }
                if (start < 0) {
                    end -= start;
                    start = 0;
                }
                target.start = start;
                target.end = Math.max(start + minimumDuration, end);
                transformedRefs.push({ channelId: channel.id, stripId: target.id });
            });
            channel.strips.push(...additions);
        });
        this.sourceDocument.duration = calculateActionSourceDuration(this.sourceDocument);
        return transformedRefs;
    }

    commitPropertyStripTransaction() {
        if (!this.propertyStripTransaction) return false;
        const transaction = this.propertyStripTransaction;
        this.propertyStripTransaction = null;
        const changed = signature(transaction.before) !== signature(this.sourceDocument);
        if (changed) this._pushUndo(transaction.before, transaction.activeLayerId);
        return changed;
    }

    cancelPropertyStripTransaction() {
        if (!this.propertyStripTransaction) return false;
        const transaction = this.propertyStripTransaction;
        this.propertyStripTransaction = null;
        this._restoreSnapshot(transaction.before, transaction.activeLayerId);
        return true;
    }

    deletePropertyStrips(refs = []) {
        if (!this.sourceDocument || this.transaction || this.propertyStripTransaction) return false;
        const selected = new Set((refs || []).map((ref) => `${ref.channelId}:${ref.stripId}`));
        if (!selected.size) return false;
        this._syncActiveClip();
        const before = clone(this.sourceDocument);
        this.sourceDocument.constraints = (this.sourceDocument.constraints || []).filter((constraint) => {
            if (constraint?.type !== 'property-strip') return true;
            constraint.strips = (constraint.strips || []).filter((strip) => (
                !selected.has(`${constraint.id}:${strip.id}`)
            ));
            return constraint.strips.length > 0;
        });
        if (signature(before) === signature(this.sourceDocument)) return false;
        this.sourceDocument.duration = calculateActionSourceDuration(this.sourceDocument);
        this._pushUndo(before);
        return true;
    }

    serialize() {
        this._syncActiveClip();
        return `${JSON.stringify(this.sourceDocument, null, 2)}\n`;
    }
}

export const ACTION_SOURCE_ASSET_TYPE = ACTION_SOURCE_TYPE;
export const ACTION_SOURCE_FORMAT_VERSION = ACTION_SOURCE_VERSION;
