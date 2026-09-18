import {
    ActionClipModel,
    calculateActionDuration,
    cloneActionClipData,
    getTrackStride,
    normalizeActionClipData
} from './ActionClipModel.js?v=15';
import { sampleActionTrack } from './ActionTargetBinding.js?v=18';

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
    source.constraints = Array.isArray(source.constraints) ? source.constraints.map((constraint) => clone(constraint)) : [];
    source.markers = Array.isArray(source.markers) ? source.markers.map((marker) => clone(marker)) : [];
    source.duration = calculateActionSourceDuration(source);
    return source;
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
    const flushMatrices = () => {
        updateRoots.forEach((target) => target?.updateMatrixWorld?.(true));
        updateRoots = new Set();
    };
    writes.forEach(({ channel, values }) => {
        const order = finiteNumber(channel.previewOrder);
        if (activeOrder !== null && order !== activeOrder) flushMatrices();
        activeOrder = order;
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
        this.transaction = null;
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
        this.transaction = null;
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

    _pushUndo(snapshot) {
        this.undoStack.push(clone(snapshot));
        if (this.undoStack.length > 100) this.undoStack.shift();
        this.redoStack = [];
    }

    _restoreSnapshot(snapshot) {
        this.sourceDocument = normalizeActionSourceData(clone(snapshot));
        if (!this.layers.some((layer) => layer.id === this.activeLayerId)) {
            this.activeLayerId = this.layers[0]?.id || '';
        }
        this._loadActiveClip();
    }

    markSaved() {
        this._syncActiveClip();
        this.original = clone(this.sourceDocument);
        this.savedSignature = signature(this.sourceDocument);
    }

    restoreOriginal() {
        if (!this.original) return false;
        this._syncActiveClip();
        this._pushUndo(this.sourceDocument);
        this._restoreSnapshot(this.original);
        return true;
    }

    undo() {
        if (!this.undoStack.length) return false;
        this._syncActiveClip();
        this.redoStack.push(clone(this.sourceDocument));
        this._restoreSnapshot(this.undoStack.pop());
        return true;
    }

    redo() {
        if (!this.redoStack.length) return false;
        this._syncActiveClip();
        this.undoStack.push(clone(this.sourceDocument));
        this._restoreSnapshot(this.redoStack.pop());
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
        const layer = createActionSourceLayer(
            name || `Layer ${this.layers.length + 1}`,
            'combine',
            referencePose
        );
        this.sourceDocument.layers.push(layer);
        this.activeLayerId = layer.id;
        this._loadActiveClip();
        this._pushUndo(before);
        return layer;
    }

    duplicateActiveLayer() {
        const active = this.activeLayer;
        if (!active) return null;
        this._syncActiveClip();
        const before = clone(this.sourceDocument);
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
        this._pushUndo(before);
        return copy;
    }

    removeActiveLayer() {
        if (this.layers.length <= 1) return false;
        this._syncActiveClip();
        const before = clone(this.sourceDocument);
        const index = this.layers.findIndex((layer) => layer.id === this.activeLayerId);
        if (index < 0) return false;
        this.sourceDocument.layers.splice(index, 1);
        this.activeLayerId = this.layers[Math.min(index, this.layers.length - 1)]?.id || '';
        this._loadActiveClip();
        this.sourceDocument.duration = calculateActionSourceDuration(this.sourceDocument);
        this._pushUndo(before);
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
        if (this.transaction || this.activeLayer?.locked === true) return false;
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
        if (changed) this._pushUndo(transaction.before);
        return changed;
    }

    cancelTransaction() {
        if (!this.transaction) return false;
        const transaction = this.transaction;
        this.transaction = null;
        this.activeLayerId = transaction.activeLayerId;
        this._restoreSnapshot(transaction.before);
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
        if (this.activeLayer?.locked === true) return false;
        this._syncActiveClip();
        const before = clone(this.sourceDocument);
        const result = callback();
        if (!result) return result;
        this._syncActiveClip();
        this._pushUndo(before);
        return result;
    }

    deleteKeys(refs = this.selection) {
        return this._commitClipMutation(() => this.clipModel.deleteKeys(refs));
    }

    removeConsecutiveDuplicateKeys(trackIndices, options = {}) {
        return this._commitClipMutation(() => this.clipModel.removeConsecutiveDuplicateKeys(trackIndices, options));
    }

    copyKeys(refs = this.selection) {
        return this.clipModel.copyKeys(refs);
    }

    pasteKeys(atTime = 0) {
        return this._commitClipMutation(() => this.clipModel.pasteKeys(atTime));
    }

    insertKeyframes(entries, atTime = 0, baseValues = new Map()) {
        return this._commitClipMutation(() => {
            const remappedEntries = remapActionSourceCombineKeyframes(
                this.sourceDocument,
                this.activeLayerId,
                entries,
                atTime,
                baseValues
            );
            return this.clipModel.insertKeyframes(remappedEntries, atTime);
        });
    }

    setInterpolation(trackIndices, mode) {
        return this._commitClipMutation(() => this.clipModel.setInterpolation(trackIndices, mode));
    }

    setKeyframeInterpolation(refs = this.selection, mode) {
        return this._commitClipMutation(() => this.clipModel.setKeyframeInterpolation(refs, mode));
    }

    serialize() {
        this._syncActiveClip();
        return `${JSON.stringify(this.sourceDocument, null, 2)}\n`;
    }
}

export const ACTION_SOURCE_ASSET_TYPE = ACTION_SOURCE_TYPE;
export const ACTION_SOURCE_FORMAT_VERSION = ACTION_SOURCE_VERSION;
