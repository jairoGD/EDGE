import { sampleActionTrack } from './ActionTargetBinding.js?v=22';
import { evaluateActionSource } from './ActionSourceModel.js?v=29';

const EPSILON = 1e-6;

function normalizeQuaternion(values) {
    const quaternion = values.slice(0, 4).map((value) => Number(value) || 0);
    const length = Math.hypot(...quaternion);
    return length > EPSILON ? quaternion.map((value) => value / length) : [0, 0, 0, 1];
}

function blendQuaternion(start, end, factor) {
    const left = normalizeQuaternion(start);
    let right = normalizeQuaternion(end);
    let dot = left.reduce((sum, value, index) => sum + value * right[index], 0);
    if (dot < 0) {
        right = right.map((value) => -value);
        dot = -dot;
    }
    if (dot > 0.9995) return normalizeQuaternion(left.map((value, index) => value + (right[index] - value) * factor));
    const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
    const sine = Math.sin(angle);
    const a = Math.sin((1 - factor) * angle) / sine;
    const b = Math.sin(factor * angle) / sine;
    return left.map((value, index) => value * a + right[index] * b);
}

function quaternionToEuler(values) {
    const [x, y, z, w] = normalizeQuaternion(values);
    return [
        Math.atan2(2 * (w * x - y * z), 1 - 2 * (x * x + y * y)),
        Math.asin(Math.max(-1, Math.min(1, 2 * (w * y + z * x)))),
        Math.atan2(2 * (w * z - x * y), 1 - 2 * (y * y + z * z))
    ];
}

function eulerToQuaternion([x, y, z]) {
    const [cx, cy, cz] = [x, y, z].map((value) => Math.cos(value / 2));
    const [sx, sy, sz] = [x, y, z].map((value) => Math.sin(value / 2));
    return normalizeQuaternion([
        sx * cy * cz + cx * sy * sz,
        cx * sy * cz - sx * cy * sz,
        cx * cy * sz + sx * sy * cz,
        cx * cy * cz - sx * sy * sz
    ]);
}

function propertyGroup(channel) {
    const property = String(channel.property || channel.name?.split('.').pop() || '').toLowerCase();
    if (property === 'position' || property === 'x' || property === 'y') return 'G';
    if (property === 'quaternion' || property === 'rotation') return 'R';
    if (property === 'scale' || property === 'scalex' || property === 'scaley') return 'S';
    return 'OTHER';
}

function globalKeyTimes(source, tracks) {
    const names = new Set(tracks.map((track) => track.name));
    const layers = source?.layers || [];
    const soloed = layers.some((layer) => layer.solo === true && layer.muted !== true);
    return layers.flatMap((layer) => {
        if (layer.muted === true || (soloed && layer.solo !== true)) return [];
        return (layer.blocks || []).flatMap((block) => {
            if (block.enabled === false || block.type !== 'keyframes') return [];
            const start = Number(block.start) || 0;
            const sourceStart = Number(block.sourceStart) || 0;
            const scale = Math.max(0.0001, Number(block.timeScale) || 1);
            const end = block.end == null ? Infinity : Number(block.end);
            return (layer.clip?.tracks || []).filter((track) => names.has(track.name))
                .flatMap((track) => (track.times || []).map((time) => start + (Number(time) - sourceStart) / scale))
                .filter((time) => time >= start - EPSILON && time <= end + EPSILON);
        });
    });
}

export function createPoseBreakdownContext({ clip, source = null, channels = [], time = 0, baseValues = new Map() }) {
    const tracks = (clip?.tracks || []).filter((track) => (
        channels.some((channel) => channel.name === track.name)
        && !['bool', 'boolean', 'string'].includes(String(track.type || '').toLowerCase())
        && Array.isArray(track.times) && track.times.length
    ));
    if (!tracks.length) return null;
    const times = source ? globalKeyTimes(source, tracks) : tracks.flatMap((track) => track.times);
    const previous = Math.max(...times.filter((keyTime) => keyTime < time - EPSILON));
    const next = Math.min(...times.filter((keyTime) => keyTime > time + EPSILON));
    if (!Number.isFinite(previous) || !Number.isFinite(next)) return null;
    const previousValues = source ? evaluateActionSource(source, previous, baseValues) : null;
    const nextValues = source ? evaluateActionSource(source, next, baseValues) : null;
    const tracksByName = new Map(tracks.map((track) => [track.name, track]));
    const poses = channels.flatMap((channel) => {
        const track = tracksByName.get(channel.name);
        if (!track) return [];
        const start = source ? previousValues.get(channel.name) : sampleActionTrack(track, previous);
        const end = source ? nextValues.get(channel.name) : sampleActionTrack(track, next);
        const original = channel.read?.();
        if (!Array.isArray(start) || !Array.isArray(end) || !Array.isArray(original)
            || start.length !== end.length || start.length !== original.length) return [];
        return [{ channel, start: start.slice(), end: end.slice(), original: original.slice() }];
    });
    return poses.length ? { previous, next, poses } : null;
}

export function samplePoseBreakdown(context, factor = 0.5, group = 'ALL', axis = 'FREE') {
    if (!context) return [];
    const weight = Math.max(0, Math.min(1, Number(factor) || 0));
    const axisIndex = { X: 0, Y: 1, Z: 2 }[axis];
    return context.poses.flatMap(({ channel, start, end, original }) => {
        const property = propertyGroup(channel);
        if (group !== 'ALL' && group !== property) return [];
        let values = channel.type === 'quaternion' && start.length === 4
            ? blendQuaternion(start, end, weight)
            : start.map((value, index) => Number(value) + (Number(end[index]) - Number(value)) * weight);
        if (axisIndex !== undefined && ['G', 'R', 'S'].includes(property)) {
            if (property === 'R' && values.length === 4) {
                const originalEuler = quaternionToEuler(original);
                const resultEuler = quaternionToEuler(values);
                originalEuler[axisIndex] = resultEuler[axisIndex];
                values = eulerToQuaternion(originalEuler);
            } else if (values.length > axisIndex) {
                values = original.map((value, index) => index === axisIndex ? values[index] : value);
            }
        }
        return [{ channel, name: channel.name, type: channel.type, values }];
    });
}
