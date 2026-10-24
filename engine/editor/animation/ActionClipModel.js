import {
    getActionKeyInterpolation,
    normalizeActionCurveHandle,
    normalizeActionKeyInterpolation,
    sampleActionComponent,
    stabilizeActionQuaternionTrack
} from '../../shared/ActionCurveHandles.js?v=6';
import { mirrorActionClipboardEntry } from './ActionMirroredPaste.js?v=1';
import { currentHistoryGeneration, recordHistoryEdit } from '../history/HistoryOrder.js?v=1';

const INTERPOLATION_DISCRETE = 2300;
const INTERPOLATION_LINEAR = 2301;
const INTERPOLATION_SMOOTH = 2302;
const DEFAULT_FPS = 60;
const TIME_EPSILON = 1e-6;

export const ACTION_INTERPOLATIONS = Object.freeze({
    constant: INTERPOLATION_DISCRETE,
    linear: INTERPOLATION_LINEAR,
    smooth: INTERPOLATION_SMOOTH
});

export function cloneActionClipData(value) {
    if (typeof structuredClone === 'function') return structuredClone(value);
    return JSON.parse(JSON.stringify(value));
}

function finiteNumber(value, fallback = 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
}

function normalizeTrack(track) {
    const normalized = track && typeof track === 'object' ? track : {};
    normalized.name = String(normalized.name || 'Track');
    normalized.type = String(normalized.type || 'number').toLowerCase();
    normalized.times = Array.from(normalized.times || [], (value) => finiteNumber(value));
    normalized.values = Array.from(normalized.values || [], (value) => {
        if (normalized.type === 'string') return String(value ?? '');
        if (normalized.type === 'bool' || normalized.type === 'boolean') return value === true || value === 1;
        return finiteNumber(value);
    });

    const stride = getTrackStride(normalized);
    const keyCount = Math.min(normalized.times.length, Math.floor(normalized.values.length / stride));
    normalized.times = normalized.times.slice(0, keyCount);
    normalized.values = normalized.values.slice(0, keyCount * stride);
    sortTrackKeys(normalized);
    if (Array.isArray(normalized.edgeComponentKeyMask)) {
        normalized.edgeComponentKeyMask = Array.from({ length: keyCount }, (_entry, keyIndex) => (
            Array.from({ length: stride }, (_component, componentIndex) => (
                normalized.edgeComponentKeyMask[keyIndex]?.[componentIndex] !== false
            ))
        ));
        if (normalized.edgeComponentKeyMask.every((mask) => mask.every(Boolean))) {
            delete normalized.edgeComponentKeyMask;
        }
    }
    if (Array.isArray(normalized.edgeBezierHandles)) {
        normalized.edgeBezierHandles = Array.from({ length: keyCount }, (_entry, keyIndex) => {
            const source = normalized.edgeBezierHandles[keyIndex];
            const normalizeDirection = (direction) => Array.from(
                { length: stride },
                (_component, componentIndex) => normalizeActionCurveHandle(source?.[direction]?.[componentIndex])
            );
            return { in: normalizeDirection('in'), out: normalizeDirection('out') };
        });
        if (!normalized.edgeBezierHandles.some((entry) => entry.in.some(Boolean) || entry.out.some(Boolean))) {
            delete normalized.edgeBezierHandles;
        }
    }
    if (Array.isArray(normalized.edgeKeyInterpolations)) {
        normalized.edgeKeyInterpolations = Array.from(
            { length: keyCount },
            (_entry, keyIndex) => normalizeActionKeyInterpolation(normalized.edgeKeyInterpolations[keyIndex])
        );
        if (!normalized.edgeKeyInterpolations.some((value) => value !== null)) {
            delete normalized.edgeKeyInterpolations;
        }
    }
    if (!normalized.edgeComponentKeyMask) stabilizeActionQuaternionTrack(normalized);
    return normalized;
}

export function normalizeActionClipData(data) {
    const clip = data && typeof data === 'object' ? data : {};
    clip.name = String(clip.name || 'Action');
    clip.tracks = Array.isArray(clip.tracks) ? clip.tracks.map(normalizeTrack).filter((track) => track.times.length > 0) : [];
    clip.duration = Math.max(0, finiteNumber(clip.duration, calculateActionDuration(clip)));
    if (clip.duration + TIME_EPSILON < calculateActionDuration(clip)) {
        clip.duration = calculateActionDuration(clip);
    }
    return clip;
}

export function getTrackStride(track) {
    const timesLength = Array.isArray(track?.times) || ArrayBuffer.isView(track?.times) ? track.times.length : 0;
    const valuesLength = Array.isArray(track?.values) || ArrayBuffer.isView(track?.values) ? track.values.length : 0;
    if (timesLength > 0 && valuesLength >= timesLength && valuesLength % timesLength === 0) {
        return Math.max(1, valuesLength / timesLength);
    }

    switch (String(track?.type || '').toLowerCase()) {
        case 'quaternion': return 4;
        case 'vector': return 3;
        case 'color': return 3;
        default: return 1;
    }
}

export function getTrackComponents(track) {
    const stride = getTrackStride(track);
    const type = String(track?.type || '').toLowerCase();
    if (type === 'quaternion' && stride === 4) return ['X', 'Y', 'Z', 'W'];
    if (type === 'color' && stride >= 3) return ['R', 'G', 'B', 'A'].slice(0, stride);
    if (stride === 2) return ['X', 'Y'];
    if (stride === 3) return ['X', 'Y', 'Z'];
    if (stride === 4) return ['X', 'Y', 'Z', 'W'];
    if (stride === 1) return ['Value'];
    return Array.from({ length: stride }, (_entry, index) => `Value ${index + 1}`);
}

export function parseTrackBinding(trackName) {
    const name = String(trackName || 'Track');
    const propertySeparator = name.lastIndexOf('.');
    let target = propertySeparator > 0 ? name.slice(0, propertySeparator) : 'Object';
    const property = propertySeparator >= 0 ? name.slice(propertySeparator + 1) : name;
    const boneMatch = target.match(/(?:^|\.)bones\[([^\]]+)\]$/i);
    if (boneMatch) target = boneMatch[1];
    target = target.replace(/^\./, '') || 'Object';
    const propertyLabels = {
        position: 'Position',
        quaternion: 'Rotation',
        rotation: 'Rotation',
        scale: 'Scale',
        color: 'Color',
        opacity: 'Opacity',
        visible: 'Visible',
        morphTargetInfluences: 'Morph Targets'
    };
    return {
        target,
        property,
        propertyLabel: propertyLabels[property] || property.replace(/(^|_)([a-z])/g, (_match, prefix, letter) => `${prefix ? ' ' : ''}${letter.toUpperCase()}`)
    };
}

export function buildActionHierarchy(clip, availableChannels = []) {
    const targets = [];
    const targetMap = new Map();
    const availableByName = new Map((availableChannels || []).map((channel) => [channel?.name, channel]));
    (clip?.tracks || []).forEach((track, trackIndex) => {
        const binding = parseTrackBinding(track.name);
        const channel = availableByName.get(track.name) || null;
        const targetName = channel?.groupLabel || channel?.targetLabel || binding.target;
        let target = targetMap.get(targetName);
        if (!target) {
            target = { id: `target:${targetName}`, name: targetName, tracks: [] };
            targetMap.set(targetName, target);
            targets.push(target);
        }
        target.tracks.push({
            id: `track:${trackIndex}`,
            trackIndex,
            name: channel?.hierarchyLabel || binding.propertyLabel,
            binding,
            channel,
            components: getTrackComponents(track).map((name, componentIndex) => ({
                id: `component:${trackIndex}:${componentIndex}`,
                trackIndex,
                componentIndex,
                name
            }))
        });
    });
    const existingNames = new Set((clip?.tracks || []).map((track) => String(track.name || '')));
    (availableChannels || []).forEach((channel, channelIndex) => {
        if (!channel?.name || existingNames.has(channel.name)) return;
        const binding = parseTrackBinding(channel.name);
        const targetName = channel.groupLabel || channel.targetLabel || binding.target;
        let target = targetMap.get(targetName);
        if (!target) {
            target = { id: `target:${targetName}`, name: targetName, tracks: [] };
            targetMap.set(targetName, target);
            targets.push(target);
        }
        const virtualTrack = {
            name: channel.name,
            type: channel.type || 'number',
            times: [],
            values: []
        };
        target.tracks.push({
            id: `virtual-track:${channelIndex}:${channel.name}`,
            trackIndex: -1,
            virtual: true,
            channel,
            name: channel.hierarchyLabel || channel.label || binding.propertyLabel,
            binding,
            components: getTrackComponents(virtualTrack).map((name, componentIndex) => ({
                id: `virtual-component:${channelIndex}:${componentIndex}`,
                trackIndex: -1,
                componentIndex,
                channelName: channel.name,
                name
            }))
        });
    });
    return targets;
}

export function calculateActionDuration(clip) {
    let duration = 0;
    (clip?.tracks || []).forEach((track) => {
        (track.times || []).forEach((time) => {
            duration = Math.max(duration, finiteNumber(time));
        });
    });
    return duration;
}

export function estimateActionFrameRate(clip) {
    const deltas = [];
    (clip?.tracks || []).forEach((track) => {
        for (let index = 1; index < (track.times || []).length; index += 1) {
            const delta = finiteNumber(track.times[index]) - finiteNumber(track.times[index - 1]);
            if (delta > TIME_EPSILON) deltas.push(delta);
        }
    });
    if (!deltas.length) return DEFAULT_FPS;
    deltas.sort((left, right) => left - right);
    const median = deltas[Math.floor(deltas.length / 2)];
    const estimated = Math.round(1 / median);
    return Math.max(1, Math.min(240, estimated || DEFAULT_FPS));
}

export function getTrackInterpolation(track) {
    const type = String(track?.type || '').toLowerCase();
    const defaultInterpolation = type === 'bool' || type === 'boolean' || type === 'string'
        ? INTERPOLATION_DISCRETE
        : INTERPOLATION_LINEAR;
    const value = finiteNumber(track?.interpolation, defaultInterpolation);
    if (value === INTERPOLATION_DISCRETE) return 'constant';
    if (value === INTERPOLATION_SMOOTH) return 'smooth';
    return 'linear';
}

export function getKeyframeInterpolation(track, keyIndex) {
    return getActionKeyInterpolation(track, keyIndex);
}

export function getSupportedTrackInterpolations(track) {
    const type = String(track?.type || '').toLowerCase();
    if (type === 'bool' || type === 'boolean' || type === 'string') return ['constant'];
    return ['constant', 'linear', 'smooth'];
}

function sortTrackKeys(track) {
    const stride = getTrackStride(track);
    const entries = track.times.map((time, index) => ({
        time: finiteNumber(time),
        values: track.values.slice(index * stride, (index + 1) * stride),
        handles: Array.isArray(track.edgeBezierHandles) ? track.edgeBezierHandles[index] : undefined,
        keyInterpolation: Array.isArray(track.edgeKeyInterpolations) ? track.edgeKeyInterpolations[index] : undefined,
        componentMask: Array.isArray(track.edgeComponentKeyMask) ? track.edgeComponentKeyMask[index] : undefined,
        order: index
    }));
    entries.sort((left, right) => left.time - right.time || left.order - right.order);
    track.times = entries.map((entry) => entry.time);
    track.values = entries.flatMap((entry) => entry.values);
    if (Array.isArray(track.edgeBezierHandles)) {
        track.edgeBezierHandles = entries.map((entry) => entry.handles || null);
    }
    if (Array.isArray(track.edgeKeyInterpolations)) {
        track.edgeKeyInterpolations = entries.map((entry) => entry.keyInterpolation ?? null);
    }
    if (Array.isArray(track.edgeComponentKeyMask)) {
        track.edgeComponentKeyMask = entries.map((entry) => entry.componentMask);
    }
}

function resolveOverlappingEditedKeys(entries) {
    const resolved = [];
    for (let index = 0; index < entries.length;) {
        let end = index + 1;
        while (end < entries.length && entries[end].time - entries[index].time <= TIME_EPSILON) end += 1;
        const group = entries.slice(index, end);
        const winner = group.findLast((entry) => entry.selected) || group[group.length - 1];
        resolved.push(group.length > 1 ? { ...winner, handles: null } : winner);
        index = end;
    }
    return resolved;
}

function transformIndependentComponentKeys(track, refs, transform) {
    const stride = getTrackStride(track);
    const selected = new Set();
    refs.forEach((ref) => {
        if (ref.componentIndex == null) {
            for (let componentIndex = 0; componentIndex < stride; componentIndex += 1) {
                selected.add(`${ref.keyIndex}:${componentIndex}`);
            }
        } else selected.add(`${ref.keyIndex}:${ref.componentIndex}`);
    });
    const componentEntries = Array.from({ length: stride }, () => []);
    track.times.forEach((time, keyIndex) => {
        for (let componentIndex = 0; componentIndex < stride; componentIndex += 1) {
            if (track.edgeComponentKeyMask?.[keyIndex]?.[componentIndex] === false) continue;
            const isSelected = selected.has(`${keyIndex}:${componentIndex}`);
            const original = {
                time: finiteNumber(time),
                value: track.values[keyIndex * stride + componentIndex],
                inHandle: cloneActionClipData(track.edgeBezierHandles?.[keyIndex]?.in?.[componentIndex] ?? null),
                outHandle: cloneActionClipData(track.edgeBezierHandles?.[keyIndex]?.out?.[componentIndex] ?? null),
                interpolation: track.edgeKeyInterpolations?.[keyIndex] ?? null,
                originalIndex: keyIndex,
                componentIndex,
                selected: isSelected
            };
            componentEntries[componentIndex].push(isSelected ? { ...original, ...transform(original) } : original);
        }
    });
    const entries = componentEntries.flat().sort((left, right) => left.time - right.time || left.originalIndex - right.originalIndex);
    const groups = [];
    entries.forEach((entry) => {
        const group = groups[groups.length - 1];
        if (!group || Math.abs(entry.time - group.time) > TIME_EPSILON) {
            groups.push({ time: entry.time, entries: [entry] });
        } else group.entries.push(entry);
    });
    const hasHandles = Array.isArray(track.edgeBezierHandles);
    const hasInterpolations = Array.isArray(track.edgeKeyInterpolations);
    const nextSelection = [];
    track.times = groups.map((group) => group.time);
    track.values = [];
    track.edgeComponentKeyMask = [];
    if (hasHandles) track.edgeBezierHandles = [];
    if (hasInterpolations) track.edgeKeyInterpolations = [];
    groups.forEach((group, keyIndex) => {
        const mask = Array(stride).fill(false);
        const values = Array(stride).fill(0);
        const handles = { in: Array(stride).fill(null), out: Array(stride).fill(null) };
        let interpolation = null;
        for (let componentIndex = 0; componentIndex < stride; componentIndex += 1) {
            const candidates = group.entries.filter((entry) => entry.componentIndex === componentIndex);
            const entry = candidates.findLast((candidate) => candidate.selected) || candidates[candidates.length - 1];
            if (!entry) continue;
            mask[componentIndex] = true;
            values[componentIndex] = entry.value;
            handles.in[componentIndex] = entry.inHandle;
            handles.out[componentIndex] = entry.outHandle;
            interpolation ??= entry.interpolation;
            if (entry.selected) nextSelection.push({ keyIndex, componentIndex });
        }
        for (let componentIndex = 0; componentIndex < stride; componentIndex += 1) {
            if (mask[componentIndex]) continue;
            const keys = componentEntries[componentIndex].slice().sort((left, right) => left.time - right.time);
            const previous = keys.filter((entry) => entry.time <= group.time).at(-1);
            const next = keys.find((entry) => entry.time >= group.time);
            values[componentIndex] = previous?.value ?? next?.value ?? 0;
        }
        track.values.push(...values);
        track.edgeComponentKeyMask.push(mask);
        if (hasHandles) track.edgeBezierHandles.push(handles);
        if (hasInterpolations) track.edgeKeyInterpolations.push(interpolation);
    });
    if (track.edgeComponentKeyMask.every((mask) => mask.every(Boolean))) delete track.edgeComponentKeyMask;
    return nextSelection;
}

function areTrackKeyValuesEqual(track, leftKeyIndex, rightKeyIndex, tolerance = 1e-6) {
    const stride = getTrackStride(track);
    const leftOffset = leftKeyIndex * stride;
    const rightOffset = rightKeyIndex * stride;
    for (let componentIndex = 0; componentIndex < stride; componentIndex += 1) {
        const leftValue = track.values[leftOffset + componentIndex];
        const rightValue = track.values[rightOffset + componentIndex];
        if (typeof leftValue === 'number' && typeof rightValue === 'number') {
            if (!Number.isFinite(leftValue) || !Number.isFinite(rightValue)) {
                if (!Object.is(leftValue, rightValue)) return false;
            } else if (Math.abs(leftValue - rightValue) > tolerance) {
                return false;
            }
        } else if (leftValue !== rightValue) {
            return false;
        }
    }
    return true;
}

function updateClipDurationAfterEdit(clip) {
    clip.duration = calculateActionDuration(clip);
}

function normalizeKeyRefs(refs) {
    const unique = new Map();
    (refs || []).forEach((ref) => {
        const trackIndex = Math.trunc(finiteNumber(ref?.trackIndex, -1));
        const keyIndex = Math.trunc(finiteNumber(ref?.keyIndex, -1));
        if (trackIndex < 0 || keyIndex < 0) return;
        const componentIndex = ref?.componentIndex === null || ref?.componentIndex === undefined
            ? null
            : Math.trunc(finiteNumber(ref.componentIndex, -1));
        unique.set(`${trackIndex}:${keyIndex}:${componentIndex ?? '*'}`, { trackIndex, keyIndex, componentIndex });
    });
    return Array.from(unique.values());
}

function documentSignature(document) {
    return JSON.stringify(document);
}

export class ActionClipModel {
    constructor(data = null) {
        this.original = null;
        this.document = null;
        this.undoStack = [];
        this.redoStack = [];
        this.undoOrders = [];
        this.redoOrders = [];
        this.redoGeneration = 0;
        this.undoSelectionStack = [];
        this.redoSelectionStack = [];
        this.selection = [];
        this.clipboard = null;
        this.transaction = null;
        this.savedSignature = '';
        if (data) this.load(data);
    }

    load(data) {
        const normalized = normalizeActionClipData(cloneActionClipData(data));
        this.original = cloneActionClipData(normalized);
        this.document = cloneActionClipData(normalized);
        this.undoStack = [];
        this.redoStack = [];
        this.undoOrders = [];
        this.redoOrders = [];
        this.redoGeneration = 0;
        this.undoSelectionStack = [];
        this.redoSelectionStack = [];
        this.selection = [];
        this.transaction = null;
        this.savedSignature = documentSignature(this.document);
        return this.document;
    }

    get isDirty() {
        return !!this.document && documentSignature(this.document) !== this.savedSignature;
    }

    markSaved() {
        this.original = cloneActionClipData(this.document);
        this.savedSignature = documentSignature(this.document);
    }

    restoreOriginal() {
        if (!this.original) return false;
        this._pushUndo();
        this.document = cloneActionClipData(this.original);
        this.selection = [];
        return true;
    }

    _pushUndo(snapshot = this.document, selection = this.selection) {
        if (!snapshot) return;
        this.undoStack.push(cloneActionClipData(snapshot));
        this.undoOrders.push(recordHistoryEdit());
        this.undoSelectionStack.push(normalizeKeyRefs(selection));
        if (this.undoStack.length > 500) {
            this.undoStack.shift();
            this.undoOrders.shift();
            this.undoSelectionStack.shift();
        }
        this.redoStack = [];
        this.redoOrders = [];
        this.redoGeneration = 0;
        this.redoSelectionStack = [];
    }

    mutate(mutator) {
        if (!this.document || typeof mutator !== 'function') return false;
        const before = cloneActionClipData(this.document);
        mutator(this.document);
        normalizeActionClipData(this.document);
        if (documentSignature(before) === documentSignature(this.document)) return false;
        this._pushUndo(before);
        return true;
    }

    undo() {
        if (!this.undoStack.length || !this.document) return false;
        if (this.redoGeneration !== currentHistoryGeneration()) {
            this.redoStack = [];
            this.redoOrders = [];
            this.redoSelectionStack = [];
        }
        this.redoStack.push(cloneActionClipData(this.document));
        this.redoOrders.push(this.undoOrders.pop());
        this.redoGeneration = currentHistoryGeneration();
        this.redoSelectionStack.push(normalizeKeyRefs(this.selection));
        this.document = this.undoStack.pop();
        this.selection = this.undoSelectionStack.pop() || [];
        this.transaction = null;
        return true;
    }

    redo() {
        if (this.redoGeneration !== currentHistoryGeneration()) return false;
        if (!this.redoStack.length || !this.document) return false;
        this.undoStack.push(cloneActionClipData(this.document));
        this.undoOrders.push(this.redoOrders.pop());
        this.undoSelectionStack.push(normalizeKeyRefs(this.selection));
        this.document = this.redoStack.pop();
        this.selection = this.redoSelectionStack.pop() || [];
        this.transaction = null;
        return true;
    }

    beginTransaction() {
        if (!this.document || this.transaction) return false;
        this.transaction = {
            before: cloneActionClipData(this.document),
            signature: documentSignature(this.document),
            selection: cloneActionClipData(this.selection)
        };
        return true;
    }

    previewTransaction(mutator) {
        if (!this.transaction || typeof mutator !== 'function') return false;
        this.document = cloneActionClipData(this.transaction.before);
        mutator(this.document);
        normalizeActionClipData(this.document);
        return true;
    }

    commitTransaction() {
        if (!this.transaction) return false;
        const transaction = this.transaction;
        this.transaction = null;
        if (transaction.signature === documentSignature(this.document)) return false;
        this._pushUndo(transaction.before, transaction.selection);
        return true;
    }

    cancelTransaction() {
        if (!this.transaction) return false;
        const transaction = this.transaction;
        this.document = cloneActionClipData(transaction.before);
        this.selection = normalizeKeyRefs(transaction.selection);
        this.transaction = null;
        return true;
    }

    setSelection(refs) {
        this.selection = normalizeKeyRefs(refs);
        return this.selection;
    }

    moveKeys(refs, deltaTime, options = {}, clip = this.document) {
        if (!clip) return [];
        const normalizedRefs = normalizeKeyRefs(refs);
        const snapInterval = Math.max(TIME_EPSILON, finiteNumber(options.snapInterval, 1 / DEFAULT_FPS));
        const shouldSnap = options.snap === true;
        const valueDelta = finiteNumber(options.valueDelta);
        const refsByTrack = new Map();
        normalizedRefs.forEach((ref) => {
            if (!refsByTrack.has(ref.trackIndex)) refsByTrack.set(ref.trackIndex, []);
            refsByTrack.get(ref.trackIndex).push(ref);
        });

        const nextSelection = [];
        refsByTrack.forEach((trackRefs, trackIndex) => {
            const track = clip.tracks[trackIndex];
            if (!track) return;
            const stride = getTrackStride(track);
            if (stride > 1 && (options.independentComponents === true || Array.isArray(track.edgeComponentKeyMask))) {
                const moved = transformIndependentComponentKeys(track, trackRefs, (entry) => {
                    let time = entry.time + finiteNumber(deltaTime);
                    if (shouldSnap) time = Math.round(time / snapInterval) * snapInterval;
                    return { time, value: typeof entry.value === 'number' ? entry.value + valueDelta : entry.value };
                });
                moved.forEach((ref) => nextSelection.push({ trackIndex, ...ref }));
                return;
            }
            const selectedIndices = new Set(trackRefs.map((ref) => ref.keyIndex));
            const entries = track.times.map((time, keyIndex) => {
                const selected = selectedIndices.has(keyIndex);
                let nextTime = finiteNumber(time);
                if (selected) {
                    nextTime += finiteNumber(deltaTime);
                    if (shouldSnap) nextTime = Math.round(nextTime / snapInterval) * snapInterval;
                }
                const values = track.values.slice(keyIndex * stride, (keyIndex + 1) * stride);
                if (selected && Math.abs(valueDelta) > 0) {
                    const components = new Set();
                    trackRefs.filter((ref) => ref.keyIndex === keyIndex).forEach((ref) => {
                        if (ref.componentIndex === null || ref.componentIndex === undefined) {
                            for (let index = 0; index < values.length; index += 1) components.add(index);
                        } else {
                            components.add(ref.componentIndex);
                        }
                    });
                    components.forEach((index) => {
                        if (index >= 0 && index < values.length && typeof values[index] === 'number') {
                            values[index] += valueDelta;
                        }
                    });
                }
                return {
                    time: nextTime,
                    values,
                    handles: Array.isArray(track.edgeBezierHandles) ? track.edgeBezierHandles[keyIndex] : undefined,
                    keyInterpolation: Array.isArray(track.edgeKeyInterpolations) ? track.edgeKeyInterpolations[keyIndex] : undefined,
                    selected,
                    originalIndex: keyIndex
                };
            });
            entries.sort((left, right) => left.time - right.time || left.originalIndex - right.originalIndex);
            const resolvedEntries = resolveOverlappingEditedKeys(entries);
            track.times = resolvedEntries.map((entry) => entry.time);
            track.values = resolvedEntries.flatMap((entry) => entry.values);
            if (Array.isArray(track.edgeBezierHandles)) {
                track.edgeBezierHandles = resolvedEntries.map((entry) => entry.handles || null);
            }
            if (Array.isArray(track.edgeKeyInterpolations)) {
                track.edgeKeyInterpolations = resolvedEntries.map((entry) => entry.keyInterpolation ?? null);
            }
            resolvedEntries.forEach((entry, keyIndex) => {
                if (!entry.selected) return;
                const matchingRefs = trackRefs.filter((ref) => ref.keyIndex === entry.originalIndex);
                matchingRefs.forEach((ref) => nextSelection.push({
                    trackIndex,
                    keyIndex,
                    componentIndex: ref.componentIndex
                }));
            });
        });
        updateClipDurationAfterEdit(clip);
        return normalizeKeyRefs(nextSelection);
    }

    duplicateKeys(refs = this.selection, clip = this.document) {
        if (!clip) return [];
        const normalizedRefs = normalizeKeyRefs(refs);
        const refsByTrack = new Map();
        normalizedRefs.forEach((ref) => {
            if (!refsByTrack.has(ref.trackIndex)) refsByTrack.set(ref.trackIndex, []);
            refsByTrack.get(ref.trackIndex).push(ref);
        });

        const duplicateSelection = [];
        refsByTrack.forEach((trackRefs, trackIndex) => {
            const track = clip.tracks?.[trackIndex];
            if (!track) return;
            const stride = getTrackStride(track);
            const selectedIndices = new Set(trackRefs.map((ref) => ref.keyIndex));
            const entries = [];
            track.times.forEach((time, keyIndex) => {
                const source = {
                    time: finiteNumber(time),
                    values: track.values.slice(keyIndex * stride, (keyIndex + 1) * stride),
                    handles: Array.isArray(track.edgeBezierHandles)
                        ? cloneActionClipData(track.edgeBezierHandles[keyIndex])
                        : undefined,
                    keyInterpolation: Array.isArray(track.edgeKeyInterpolations)
                        ? track.edgeKeyInterpolations[keyIndex]
                        : undefined,
                    componentMask: Array.isArray(track.edgeComponentKeyMask)
                        ? track.edgeComponentKeyMask[keyIndex]?.slice()
                        : undefined,
                    originalIndex: keyIndex,
                    duplicate: false,
                    order: keyIndex * 2
                };
                entries.push(source);
                if (!selectedIndices.has(keyIndex)) return;
                entries.push({
                    ...source,
                    values: source.values.slice(),
                    handles: source.handles === undefined ? undefined : cloneActionClipData(source.handles),
                    keyInterpolation: source.keyInterpolation,
                    componentMask: source.componentMask?.slice(),
                    duplicate: true,
                    order: keyIndex * 2 + 1
                });
            });
            entries.sort((left, right) => left.time - right.time || left.order - right.order);
            track.times = entries.map((entry) => entry.time);
            track.values = entries.flatMap((entry) => entry.values);
            if (Array.isArray(track.edgeBezierHandles)) {
                track.edgeBezierHandles = entries.map((entry) => entry.handles || null);
            }
            if (Array.isArray(track.edgeKeyInterpolations)) {
                track.edgeKeyInterpolations = entries.map((entry) => entry.keyInterpolation ?? null);
            }
            if (Array.isArray(track.edgeComponentKeyMask)) {
                track.edgeComponentKeyMask = entries.map((entry) => entry.componentMask);
            }
            entries.forEach((entry, keyIndex) => {
                if (!entry.duplicate) return;
                trackRefs.filter((ref) => ref.keyIndex === entry.originalIndex).forEach((ref) => duplicateSelection.push({
                    trackIndex,
                    keyIndex,
                    componentIndex: ref.componentIndex
                }));
            });
        });
        updateClipDurationAfterEdit(clip);
        return normalizeKeyRefs(duplicateSelection);
    }

    scaleKeys(refs, scaleFactor, pivotTime, options = {}, clip = this.document) {
        if (!clip) return [];
        const normalizedRefs = normalizeKeyRefs(refs);
        const factor = finiteNumber(scaleFactor, 1);
        const valueFactor = finiteNumber(options.valueScaleFactor, 1);
        const pivot = finiteNumber(pivotTime);
        const pivotValue = finiteNumber(options.pivotValue);
        const snapInterval = Math.max(TIME_EPSILON, finiteNumber(options.snapInterval, 1 / DEFAULT_FPS));
        const shouldSnap = options.snap === true;
        const refsByTrack = new Map();
        normalizedRefs.forEach((ref) => {
            if (!refsByTrack.has(ref.trackIndex)) refsByTrack.set(ref.trackIndex, []);
            refsByTrack.get(ref.trackIndex).push(ref);
        });

        const nextSelection = [];
        refsByTrack.forEach((trackRefs, trackIndex) => {
            const track = clip.tracks[trackIndex];
            if (!track) return;
            const stride = getTrackStride(track);
            if (stride > 1 && (options.independentComponents === true || Array.isArray(track.edgeComponentKeyMask))) {
                const scaled = transformIndependentComponentKeys(track, trackRefs, (entry) => {
                    let time = pivot + (entry.time - pivot) * factor;
                    if (shouldSnap) time = Math.round(time / snapInterval) * snapInterval;
                    const value = !['bool', 'boolean', 'string'].includes(String(track.type || '').toLowerCase())
                        ? pivotValue + (Number(entry.value) - pivotValue) * valueFactor
                        : entry.value;
                    const scaleHandle = (handle) => handle && ({
                        time: Number(handle.time) * factor,
                        value: Number(handle.value) * valueFactor
                    });
                    return {
                        time,
                        value,
                        inHandle: factor < 0 ? scaleHandle(entry.outHandle) : scaleHandle(entry.inHandle),
                        outHandle: factor < 0 ? scaleHandle(entry.inHandle) : scaleHandle(entry.outHandle)
                    };
                });
                scaled.forEach((ref) => nextSelection.push({ trackIndex, ...ref }));
                return;
            }
            const scalableValues = !['bool', 'boolean', 'string'].includes(String(track.type || '').toLowerCase());
            const selectedIndices = new Set(trackRefs.map((ref) => ref.keyIndex));
            const selectedComponents = new Map();
            trackRefs.forEach((ref) => {
                const components = selectedComponents.get(ref.keyIndex) || new Set();
                if (ref.componentIndex === null || ref.componentIndex === undefined) {
                    for (let componentIndex = 0; componentIndex < stride; componentIndex += 1) components.add(componentIndex);
                } else {
                    components.add(ref.componentIndex);
                }
                selectedComponents.set(ref.keyIndex, components);
            });
            const entries = track.times.map((time, keyIndex) => {
                const selected = selectedIndices.has(keyIndex);
                let nextTime = finiteNumber(time);
                if (selected) {
                    nextTime = pivot + (nextTime - pivot) * factor;
                    if (shouldSnap) nextTime = Math.round(nextTime / snapInterval) * snapInterval;
                }
                const handles = Array.isArray(track.edgeBezierHandles)
                    ? cloneActionClipData(track.edgeBezierHandles[keyIndex])
                    : undefined;
                const values = track.values.slice(keyIndex * stride, (keyIndex + 1) * stride);
                const components = selectedComponents.get(keyIndex) || new Set();
                if (selected && scalableValues && valueFactor !== 1) {
                    components.forEach((componentIndex) => {
                        const value = Number(values[componentIndex]);
                        if (Number.isFinite(value)) values[componentIndex] = pivotValue + (value - pivotValue) * valueFactor;
                    });
                }
                if (selected && handles) {
                    ['in', 'out'].forEach((direction) => {
                        (handles[direction] || []).forEach((handle, componentIndex) => {
                            if (!handle) return;
                            if (Number.isFinite(Number(handle.time))) handle.time *= factor;
                            if (scalableValues && components.has(componentIndex) && Number.isFinite(Number(handle.value))) {
                                handle.value *= valueFactor;
                            }
                        });
                    });
                    if (factor < 0) [handles.in, handles.out] = [handles.out, handles.in];
                }
                return {
                    time: nextTime,
                    values,
                    handles,
                    keyInterpolation: Array.isArray(track.edgeKeyInterpolations) ? track.edgeKeyInterpolations[keyIndex] : undefined,
                    selected,
                    originalIndex: keyIndex
                };
            });
            entries.sort((left, right) => left.time - right.time || left.originalIndex - right.originalIndex);
            const resolvedEntries = resolveOverlappingEditedKeys(entries);
            track.times = resolvedEntries.map((entry) => entry.time);
            track.values = resolvedEntries.flatMap((entry) => entry.values);
            if (Array.isArray(track.edgeBezierHandles)) {
                track.edgeBezierHandles = resolvedEntries.map((entry) => entry.handles || null);
            }
            if (Array.isArray(track.edgeKeyInterpolations)) {
                track.edgeKeyInterpolations = resolvedEntries.map((entry) => entry.keyInterpolation ?? null);
            }
            resolvedEntries.forEach((entry, keyIndex) => {
                if (!entry.selected) return;
                trackRefs.filter((ref) => ref.keyIndex === entry.originalIndex).forEach((ref) => nextSelection.push({
                    trackIndex,
                    keyIndex,
                    componentIndex: ref.componentIndex
                }));
            });
        });
        updateClipDurationAfterEdit(clip);
        return normalizeKeyRefs(nextSelection);
    }

    setCurveHandle(ref, direction, offset, clip = this.document) {
        if (!clip || (direction !== 'in' && direction !== 'out')) return false;
        const trackIndex = Math.trunc(finiteNumber(ref?.trackIndex, -1));
        const keyIndex = Math.trunc(finiteNumber(ref?.keyIndex, -1));
        const componentIndex = Math.trunc(finiteNumber(ref?.componentIndex, -1));
        const track = clip.tracks?.[trackIndex];
        if (!track || keyIndex < 0 || keyIndex >= track.times.length) return false;
        const stride = getTrackStride(track);
        if (componentIndex < 0 || componentIndex >= stride) return false;
        const handle = normalizeActionCurveHandle(offset);
        if (!handle) return false;
        if (!Array.isArray(track.edgeBezierHandles)) {
            track.edgeBezierHandles = Array.from({ length: track.times.length }, () => null);
        }
        while (track.edgeBezierHandles.length < track.times.length) track.edgeBezierHandles.push(null);
        const entry = track.edgeBezierHandles[keyIndex] || {
            in: Array.from({ length: stride }, () => null),
            out: Array.from({ length: stride }, () => null)
        };
        if (!Array.isArray(entry.in)) entry.in = Array.from({ length: stride }, () => null);
        if (!Array.isArray(entry.out)) entry.out = Array.from({ length: stride }, () => null);
        while (entry.in.length < stride) entry.in.push(null);
        while (entry.out.length < stride) entry.out.push(null);
        entry[direction][componentIndex] = handle;
        track.edgeBezierHandles[keyIndex] = entry;
        return true;
    }

    deleteKeys(refs = this.selection, options = {}) {
        const refsByTrack = new Map();
        normalizeKeyRefs(refs).forEach((ref) => {
            if (!refsByTrack.has(ref.trackIndex)) refsByTrack.set(ref.trackIndex, []);
            refsByTrack.get(ref.trackIndex).push(ref);
        });
        const changed = this.mutate((clip) => {
            Array.from(refsByTrack.keys()).sort((left, right) => right - left).forEach((trackIndex) => {
                const track = clip.tracks[trackIndex];
                if (!track) return;
                const removedRefs = refsByTrack.get(trackIndex);
                const stride = getTrackStride(track);
                const removeAll = new Set(removedRefs.filter((ref) => ref.componentIndex == null || options.independentComponents !== true)
                    .map((ref) => ref.keyIndex));
                const removedComponents = new Map();
                if (options.independentComponents === true) removedRefs.forEach((ref) => {
                    if (ref.componentIndex == null) return;
                    if (!removedComponents.has(ref.keyIndex)) removedComponents.set(ref.keyIndex, new Set());
                    removedComponents.get(ref.keyIndex).add(ref.componentIndex);
                });
                const remainingTimes = [];
                const remainingValues = [];
                const remainingHandles = [];
                const remainingKeyInterpolations = [];
                const remainingMasks = [];
                track.times.forEach((time, keyIndex) => {
                    if (removeAll.has(keyIndex)) return;
                    const mask = Array.from({ length: stride }, (_entry, componentIndex) => (
                        track.edgeComponentKeyMask?.[keyIndex]?.[componentIndex] !== false
                        && !removedComponents.get(keyIndex)?.has(componentIndex)
                    ));
                    if (!mask.some(Boolean)) return;
                    remainingTimes.push(time);
                    remainingValues.push(...track.values.slice(keyIndex * stride, (keyIndex + 1) * stride));
                    remainingMasks.push(mask);
                    if (Array.isArray(track.edgeBezierHandles)) remainingHandles.push(track.edgeBezierHandles[keyIndex] || null);
                    if (Array.isArray(track.edgeKeyInterpolations)) remainingKeyInterpolations.push(track.edgeKeyInterpolations[keyIndex] ?? null);
                });
                if (!remainingTimes.length) {
                    clip.tracks.splice(trackIndex, 1);
                    return;
                }
                track.times = remainingTimes;
                track.values = remainingValues;
                if (Array.isArray(track.edgeBezierHandles)) track.edgeBezierHandles = remainingHandles;
                if (Array.isArray(track.edgeKeyInterpolations)) track.edgeKeyInterpolations = remainingKeyInterpolations;
                if (remainingMasks.some((mask) => mask.some((keyed) => !keyed))) track.edgeComponentKeyMask = remainingMasks;
                else delete track.edgeComponentKeyMask;
            });
            clip.duration = calculateActionDuration(clip);
        });
        if (changed) this.selection = [];
        return changed;
    }

    removeConsecutiveDuplicateKeys(trackIndices, options = {}) {
        const normalizedIndices = Array.from(new Set(
            (trackIndices || [])
                .map((value) => Math.trunc(finiteNumber(value, -1)))
                .filter((value) => value >= 0)
        ));
        if (!normalizedIndices.length || !this.document) return 0;
        const tolerance = Math.max(0, finiteNumber(options.tolerance, 1e-6));
        let removedCount = 0;
        const changed = this.mutate((clip) => {
            normalizedIndices.forEach((trackIndex) => {
                const track = clip.tracks[trackIndex];
                if (!track || track.times.length < 2) return;
                const stride = getTrackStride(track);
                const masks = track.edgeComponentKeyMask;
                const remainingTimes = [track.times[0]];
                const remainingValues = track.values.slice(0, stride);
                const remainingMasks = masks ? [masks[0]] : null;
                const remainingHandles = Array.isArray(track.edgeBezierHandles)
                    ? [track.edgeBezierHandles[0] || null]
                    : null;
                const remainingKeyInterpolations = Array.isArray(track.edgeKeyInterpolations)
                    ? [track.edgeKeyInterpolations[0] ?? null]
                    : null;
                let previousKeptIndex = 0;

                for (let keyIndex = 1; keyIndex < track.times.length; keyIndex += 1) {
                    const matchingMask = !masks || masks[keyIndex].every((keyed, componentIndex) => (
                        keyed === masks[previousKeptIndex][componentIndex]
                    ));
                    if (matchingMask && areTrackKeyValuesEqual(track, previousKeptIndex, keyIndex, tolerance)) {
                        removedCount += 1;
                        continue;
                    }
                    remainingTimes.push(track.times[keyIndex]);
                    remainingValues.push(...track.values.slice(keyIndex * stride, (keyIndex + 1) * stride));
                    if (remainingMasks) remainingMasks.push(masks[keyIndex]);
                    if (remainingHandles) remainingHandles.push(track.edgeBezierHandles[keyIndex] || null);
                    if (remainingKeyInterpolations) remainingKeyInterpolations.push(track.edgeKeyInterpolations[keyIndex] ?? null);
                    previousKeptIndex = keyIndex;
                }

                track.times = remainingTimes;
                track.values = remainingValues;
                if (remainingMasks) track.edgeComponentKeyMask = remainingMasks;
                if (remainingHandles) track.edgeBezierHandles = remainingHandles;
                if (remainingKeyInterpolations) track.edgeKeyInterpolations = remainingKeyInterpolations;
            });
            clip.duration = calculateActionDuration(clip);
        });
        if (changed) this.selection = [];
        return changed ? removedCount : 0;
    }

    copyKeys(refs = this.selection, options = {}) {
        const normalizedRefs = normalizeKeyRefs(refs);
        if (!normalizedRefs.length || !this.document) return null;
        const boneNames = new Set((options.availableChannels || [])
            .filter((channel) => channel?.transformTargetKind === 'bone' || channel?.transformTargetKind === 'ik-handler')
            .map((channel) => channel.name));
        const uniqueKeys = new Map();
        normalizedRefs.forEach((ref) => {
            const key = `${ref.trackIndex}:${ref.keyIndex}`;
            const existing = uniqueKeys.get(key) || { ...ref, components: new Set() };
            if (ref.componentIndex == null) existing.allComponents = true;
            else existing.components.add(ref.componentIndex);
            uniqueKeys.set(key, existing);
        });
        const entries = [];
        uniqueKeys.forEach((ref) => {
            const track = this.document.tracks[ref.trackIndex];
            if (!track || ref.keyIndex >= track.times.length) return;
            const stride = getTrackStride(track);
            const componentMask = Array.from({ length: stride }, (_item, componentIndex) => (
                track.edgeComponentKeyMask?.[ref.keyIndex]?.[componentIndex] !== false
                && (ref.allComponents || ref.components.has(componentIndex))
            ));
            if (!componentMask.some(Boolean)) return;
            entries.push({
                trackName: track.name,
                trackType: track.type,
                isBone: boneNames.has(track.name) || /\.(?:bones|ik)\[[^\]]+\]/.test(track.name),
                interpolation: track.interpolation,
                keyInterpolation: Array.isArray(track.edgeKeyInterpolations)
                    ? track.edgeKeyInterpolations[ref.keyIndex]
                    : undefined,
                time: track.times[ref.keyIndex],
                values: track.values.slice(ref.keyIndex * stride, (ref.keyIndex + 1) * stride),
                componentMask,
                handles: Array.isArray(track.edgeBezierHandles)
                    ? cloneActionClipData(track.edgeBezierHandles[ref.keyIndex] || null)
                    : null
            });
        });
        if (!entries.length) return null;
        const startTime = Math.min(...entries.map((entry) => entry.time));
        this.clipboard = {
            entries: entries.map((entry) => ({ ...entry, offset: entry.time - startTime }))
        };
        return cloneActionClipData(this.clipboard);
    }

    pasteKeys(atTime = 0, options = {}) {
        const clipboard = options.clipboard || this.clipboard;
        if (!clipboard?.entries?.length || !this.document) return false;
        const mirrored = options.mirrored === true;
        const availableByName = new Map((options.availableChannels || []).map((channel) => [channel?.name, channel]));
        const entries = clipboard.entries
            .map((entry) => {
                if (!mirrored) return entry;
                const sourceKind = availableByName.get(entry.trackName)?.transformTargetKind;
                return mirrorActionClipboardEntry(entry, {
                    isBone: sourceKind === 'bone' || sourceKind === 'ik-handler'
                });
            })
            .filter((entry) => !mirrored || !entry.isBone
                || availableByName.has(entry.trackName)
                || this.document.tracks.some((track) => track.name === entry.trackName && track.type === entry.trackType));
        if (!entries.length) return false;
        const pastedRefs = [];
        const changed = this.mutate((clip) => {
            entries.forEach((entry) => {
                let trackIndex = clip.tracks.findIndex((track) => track.name === entry.trackName && track.type === entry.trackType);
                if (trackIndex < 0) {
                    clip.tracks.push({
                        name: entry.trackName,
                        type: entry.trackType,
                        times: [],
                        values: [],
                        ...(entry.interpolation !== undefined ? { interpolation: entry.interpolation } : {})
                    });
                    trackIndex = clip.tracks.length - 1;
                }
                const track = clip.tracks[trackIndex];
                const nextTime = finiteNumber(atTime) + finiteNumber(entry.offset);
                const stride = getTrackStride(track);
                const copiedMask = Array.from({ length: stride }, (_item, componentIndex) => (
                    entry.componentMask?.[componentIndex] !== false
                ));
                // Blender's Mix paste replaces a key at the destination frame.
                // Keeping both keys creates a zero-length segment and makes the
                // automatic handles on either side of a repeated cycle disagree.
                const existingIndex = track.times.findIndex((time) => Math.abs(time - nextTime) <= TIME_EPSILON);
                const keyIndex = existingIndex >= 0 ? existingIndex : track.times.length;
                const previousValues = existingIndex >= 0
                    ? track.values.slice(keyIndex * stride, (keyIndex + 1) * stride)
                    : Array.from({ length: stride }, (_item, componentIndex) => (
                        track.times.length ? sampleActionComponent(track, nextTime, componentIndex) : entry.values[componentIndex]
                    ));
                const previousMask = existingIndex >= 0
                    ? Array.from({ length: stride }, (_item, componentIndex) => (
                        track.edgeComponentKeyMask?.[keyIndex]?.[componentIndex] !== false
                    ))
                    : Array(stride).fill(false);
                const nextValues = previousValues.map((value, componentIndex) => (
                    copiedMask[componentIndex] ? entry.values[componentIndex] : value
                ));
                const nextMask = previousMask.map((keyed, componentIndex) => keyed || copiedMask[componentIndex]);
                if (existingIndex < 0) track.times.push(nextTime);
                else track.times[keyIndex] = nextTime;
                track.values.splice(keyIndex * stride, existingIndex >= 0 ? stride : 0, ...nextValues);
                if (Array.isArray(track.edgeComponentKeyMask) || nextMask.some((keyed) => !keyed)) {
                    if (!Array.isArray(track.edgeComponentKeyMask)) {
                        track.edgeComponentKeyMask = Array.from({ length: track.times.length - (existingIndex < 0 ? 1 : 0) }, () => Array(stride).fill(true));
                    }
                    if (existingIndex >= 0) track.edgeComponentKeyMask[keyIndex] = nextMask;
                    else track.edgeComponentKeyMask.push(nextMask);
                }
                if (entry.handles || Array.isArray(track.edgeBezierHandles)) {
                    if (!Array.isArray(track.edgeBezierHandles)) {
                        track.edgeBezierHandles = Array.from({
                            length: track.times.length - (existingIndex < 0 ? 1 : 0)
                        }, () => null);
                    }
                    const previousHandles = existingIndex >= 0 ? track.edgeBezierHandles[keyIndex] : null;
                    const nextHandles = { in: Array(stride).fill(null), out: Array(stride).fill(null) };
                    for (let componentIndex = 0; componentIndex < stride; componentIndex += 1) {
                        for (const direction of ['in', 'out']) {
                            nextHandles[direction][componentIndex] = cloneActionClipData(
                                (copiedMask[componentIndex] ? entry.handles : previousHandles)?.[direction]?.[componentIndex] ?? null
                            );
                        }
                    }
                    if (existingIndex >= 0) track.edgeBezierHandles[keyIndex] = nextHandles;
                    else track.edgeBezierHandles.push(nextHandles);
                }
                const copiedMode = normalizeActionKeyInterpolation(entry.keyInterpolation)
                    ?? normalizeActionKeyInterpolation(entry.interpolation);
                const targetMode = normalizeActionKeyInterpolation(track.interpolation);
                const keyInterpolation = copiedMode !== targetMode
                    ? copiedMode
                    : normalizeActionKeyInterpolation(entry.keyInterpolation);
                if (keyInterpolation !== null || Array.isArray(track.edgeKeyInterpolations)) {
                    if (!Array.isArray(track.edgeKeyInterpolations)) {
                        track.edgeKeyInterpolations = Array.from({
                            length: track.times.length - (existingIndex < 0 ? 1 : 0)
                        }, () => null);
                    }
                    if (existingIndex >= 0) track.edgeKeyInterpolations[keyIndex] = keyInterpolation;
                    else track.edgeKeyInterpolations.push(keyInterpolation);
                }
                sortTrackKeys(track);
                pastedRefs.push({ trackIndex, time: nextTime });
            });
            updateClipDurationAfterEdit(clip);
        });
        if (changed) this.selection = normalizeKeyRefs(pastedRefs.map(({ trackIndex, time }) => ({
            trackIndex,
            keyIndex: this.document.tracks[trackIndex].times.findIndex((keyTime) => Math.abs(keyTime - time) <= TIME_EPSILON),
            componentIndex: null
        })));
        return changed;
    }

    insertKeyframes(entries, atTime = 0) {
        const normalizedEntries = (entries || []).filter((entry) => (
            entry && typeof entry.name === 'string' && entry.name.trim() && Array.isArray(entry.values) && entry.values.length > 0
        ));
        if (!normalizedEntries.length || !this.document) return false;
        const nextTime = finiteNumber(atTime);
        return this.mutate((clip) => {
            normalizedEntries.forEach((entry) => {
                let track = clip.tracks.find((candidate) => candidate.name === entry.name);
                if (!track) {
                    const trackType = String(entry.type || 'number').toLowerCase();
                    track = {
                        name: entry.name,
                        type: trackType,
                        times: [],
                        values: [],
                        ...(!['bool', 'boolean', 'string'].includes(trackType)
                            ? { interpolation: INTERPOLATION_SMOOTH }
                            : {})
                    };
                    clip.tracks.push(track);
                }
                const stride = getTrackStride(track);
                if (entry.values.length !== stride) return;
                const existingIndex = track.times.findIndex((time) => Math.abs(Number(time) - nextTime) <= TIME_EPSILON);
                if (existingIndex >= 0) {
                    track.values.splice(existingIndex * stride, stride, ...entry.values);
                    if (Array.isArray(track.edgeComponentKeyMask)) {
                        track.edgeComponentKeyMask[existingIndex] = Array(stride).fill(true);
                    }
                } else {
                    const trackType = String(track.type || '').toLowerCase();
                    const precedingIndex = track.times.reduce((best, time, index) => (
                        Number(time) < nextTime - TIME_EPSILON ? index : best
                    ), -1);
                    const splitsSegment = precedingIndex >= 0 && precedingIndex < track.times.length - 1;
                    const inheritedInterpolation = splitsSegment
                        ? ACTION_INTERPOLATIONS[getActionKeyInterpolation(track, precedingIndex)]
                        : null;
                    if (!['bool', 'boolean', 'string'].includes(trackType)) {
                        track.interpolation = INTERPOLATION_SMOOTH;
                    }
                    if (splitsSegment && !['bool', 'boolean', 'string'].includes(trackType)) {
                        if (!Array.isArray(track.edgeKeyInterpolations)) {
                            track.edgeKeyInterpolations = Array.from({ length: track.times.length }, () => null);
                        }
                        track.edgeKeyInterpolations[precedingIndex] = inheritedInterpolation;
                    }
                    track.times.push(nextTime);
                    track.values.push(...entry.values);
                    if (Array.isArray(track.edgeComponentKeyMask)) {
                        track.edgeComponentKeyMask.push(Array(stride).fill(true));
                    }
                    if (Array.isArray(track.edgeBezierHandles)) track.edgeBezierHandles.push(null);
                    if (Array.isArray(track.edgeKeyInterpolations)) {
                        track.edgeKeyInterpolations.push(inheritedInterpolation);
                    }
                    sortTrackKeys(track);
                }
            });
            updateClipDurationAfterEdit(clip);
        });
    }

    setInterpolation(trackIndices, mode) {
        const normalizedMode = String(mode || '').toLowerCase();
        const interpolation = ACTION_INTERPOLATIONS[normalizedMode];
        if (!interpolation) return false;
        const normalizedIndices = Array.from(new Set((trackIndices || []).map((value) => Math.trunc(finiteNumber(value, -1))).filter((value) => value >= 0)));
        return this.mutate((clip) => {
            normalizedIndices.forEach((trackIndex) => {
                const track = clip.tracks[trackIndex];
                if (!track) return;
                if (!getSupportedTrackInterpolations(track).includes(normalizedMode)) return;
                if (interpolation === INTERPOLATION_LINEAR) delete track.interpolation;
                else if (interpolation === INTERPOLATION_DISCRETE && (track.type === 'bool' || track.type === 'boolean' || track.type === 'string')) delete track.interpolation;
                else track.interpolation = interpolation;
                delete track.edgeKeyInterpolations;
            });
        });
    }

    setKeyframeInterpolation(refs = this.selection, mode) {
        const normalizedMode = String(mode || '').toLowerCase();
        const interpolation = ACTION_INTERPOLATIONS[normalizedMode];
        if (!interpolation) return false;
        const uniqueKeys = new Map();
        normalizeKeyRefs(refs).forEach((ref) => {
            uniqueKeys.set(`${ref.trackIndex}:${ref.keyIndex}`, ref);
        });
        if (!uniqueKeys.size) return false;
        return this.mutate((clip) => {
            uniqueKeys.forEach((ref) => {
                const track = clip.tracks?.[ref.trackIndex];
                if (!track || ref.keyIndex < 0 || ref.keyIndex >= track.times.length) return;
                if (!getSupportedTrackInterpolations(track).includes(normalizedMode)) return;
                if (!Array.isArray(track.edgeKeyInterpolations)) {
                    track.edgeKeyInterpolations = Array.from({ length: track.times.length }, () => null);
                }
                while (track.edgeKeyInterpolations.length < track.times.length) track.edgeKeyInterpolations.push(null);
                track.edgeKeyInterpolations[ref.keyIndex] = interpolation;
                if (Array.isArray(track.edgeBezierHandles)) track.edgeBezierHandles[ref.keyIndex] = null;
            });
        });
    }

    serialize() {
        return `${JSON.stringify(this.document, null, 2)}\n`;
    }
}
