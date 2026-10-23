import { getTrackStride } from './ActionClipModel.js?v=21';
import { sampleActionTrack } from './ActionTargetBinding.js?v=23';
import { evaluateActionSource, remapActionSourceComposedKeyframes } from './ActionSourceModel.js?v=32';

const EPSILON = 1e-7;
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

function quaternion(values) {
    const q = [Number(values?.[0]) || 0, Number(values?.[1]) || 0,
        Number(values?.[2]) || 0, Number(values?.[3]) || 0];
    const length = Math.hypot(...q);
    return length > EPSILON ? q.map((value) => value / length) : [0, 0, 0, 1];
}

function multiply(left, right) {
    const [ax, ay, az, aw] = quaternion(left);
    const [bx, by, bz, bw] = quaternion(right);
    return quaternion([
        aw * bx + ax * bw + ay * bz - az * by,
        aw * by - ax * bz + ay * bw + az * bx,
        aw * bz + ax * by - ay * bx + az * bw,
        aw * bw - ax * bx - ay * by - az * bz
    ]);
}

function slerpIdentity(values, amount) {
    const target = quaternion(values);
    const q = target[3] < 0 ? target.map((value) => -value) : target;
    const halfAngle = Math.acos(clamp(q[3], -1, 1));
    if (halfAngle < EPSILON) return [0, 0, 0, 1];
    const denominator = Math.sin(halfAngle);
    const factor = Math.sin(halfAngle * amount) / denominator;
    return quaternion([q[0] * factor, q[1] * factor, q[2] * factor, Math.cos(halfAngle * amount)]);
}

export function makeAnimOffsetDelta(type, before, after) {
    if (type === 'quaternion') {
        const q = quaternion(before);
        return multiply(after, [-q[0], -q[1], -q[2], q[3]]);
    }
    return before.map((value, index) => (Number(after[index]) || 0) - (Number(value) || 0));
}

export function isAnimOffsetDelta(type, delta) {
    if (type === 'quaternion') return Math.abs(quaternion(delta)[3]) < 1 - EPSILON;
    return delta.some((value) => Math.abs(value) > EPSILON);
}

export function collectAnimOffsetDeltas(channels, targetLabels, tracks, readBefore, readAfter) {
    const deltas = new Map();
    for (const channel of channels || []) {
        if (!channel?.isTransformChannel || !targetLabels.has(channel.targetLabel)) continue;
        const track = tracks.get(channel.name);
        if (!track?.times?.length) continue;
        const before = readBefore(channel, track);
        if (!before?.length) continue;
        const delta = makeAnimOffsetDelta(channel.type, before, readAfter(channel));
        if (isAnimOffsetDelta(channel.type, delta)) deltas.set(channel.name, delta);
    }
    return deltas;
}

export function applyAnimOffsetDelta(type, values, delta, amount) {
    if (type === 'quaternion') {
        const result = multiply(slerpIdentity(delta, amount), values);
        return result.reduce((sum, value, index) => sum + value * (Number(values[index]) || 0), 0) < 0
            ? result.map((value) => -value) : result;
    }
    return values.map((value, index) => (Number(value) || 0) + (Number(delta[index]) || 0) * amount);
}

export function animOffsetWeight(time, range, fps) {
    if (!range?.enabled) return 1;
    const frame = time * fps;
    const start = Number(range.startFrame) || 0;
    const end = Number(range.endFrame) || 0;
    if (frame < start - EPSILON || frame > end + EPSILON) return 0;
    const left = clamp(Number(range.fadeInFrames) || 0, 0, end - start);
    const right = clamp(Number(range.fadeOutFrames) || 0, 0, end - start - left);
    const smooth = (value) => (1 - Math.cos(Math.PI * clamp(value, 0, 1))) / 2;
    if (left > 0 && frame < start + left) return smooth((frame - start) / left);
    if (right > 0 && frame > end - right) return smooth((end - frame) / right);
    return 1;
}

function globalKeyTimes(layer, localTime) {
    const duration = Number(layer.clip?.duration) || 0;
    return (layer.blocks || []).flatMap((block) => {
        if (block?.enabled === false || block?.type !== 'keyframes') return [];
        const scale = Math.max(0.0001, Number(block.timeScale) || 1);
        const sourceStart = Math.max(0, Number(block.sourceStart) || 0);
        const start = Math.max(0, Number(block.start) || 0);
        const end = block.end == null ? start + Math.max(0, duration - sourceStart) / scale : Number(block.end);
        const time = start + (localTime - sourceStart) / scale;
        return time >= start - EPSILON && time <= end + EPSILON ? [time] : [];
    });
}

/** Plan all changes against the original stack so neighboring keys cannot affect remapping. */
export function planAnimOffset(clip, deltas, options = {}) {
    const { source = null, layer = null, baseValues = new Map(), range = null, fps = 60, currentTime = 0 } = options;
    const plans = [];
    for (const track of clip?.tracks || []) {
        const delta = deltas.get(track.name);
        if (!delta || !isAnimOffsetDelta(track.type, delta)) continue;
        const stride = getTrackStride(track);
        const keys = [];
        for (let index = 0; index < track.times.length; index += 1) {
            const localTime = Number(track.times[index]) || 0;
            const globalTimes = source ? globalKeyTimes(layer, localTime) : [localTime];
            const time = globalTimes.reduce((best, candidate) => (
                best === null || Math.abs(candidate - currentTime) < Math.abs(best - currentTime) ? candidate : best
            ), null);
            if (time === null) continue;
            const factor = animOffsetWeight(time, range, fps);
            if (factor <= EPSILON) continue;
            const original = track.values.slice(index * stride, (index + 1) * stride);
            let next;
            if (source) {
                const composed = evaluateActionSource(source, time, baseValues).get(track.name);
                if (!composed) continue;
                const desired = applyAnimOffsetDelta(track.type, composed, delta, factor);
                next = remapActionSourceComposedKeyframes(source, layer.id, [{
                    name: track.name, type: track.type, values: desired
                }], time, baseValues)[0]?.values;
            } else {
                next = applyAnimOffsetDelta(track.type, original, delta, factor);
            }
            if (!next || next.length !== stride || next.some((value) => !Number.isFinite(value))) continue;
            if (next.some((value, component) => Math.abs(value - original[component]) > EPSILON)) {
                keys.push({ index, values: next });
            }
        }
        if (keys.length) plans.push({ name: track.name, keys });
    }
    return plans;
}

export function applyAnimOffsetPlan(clip, plans) {
    const byName = new Map(plans.map((entry) => [entry.name, entry.keys]));
    for (const track of clip?.tracks || []) {
        const keys = byName.get(track.name);
        if (!keys) continue;
        const stride = getTrackStride(track);
        for (const key of keys) {
            for (let component = 0; component < stride; component += 1) {
                track.values[key.index * stride + component] = key.values[component];
            }
        }
    }
}
