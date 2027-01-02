const INTERPOLATION_LINEAR = 2301;
const DEFAULT_POSITION_TOLERANCE = 0.0001;
const DEFAULT_SCALE_TOLERANCE = 0.0001;
const DEFAULT_ROTATION_TOLERANCE = Math.PI / 1800;

function finiteNumber(value, fallback = 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
}

function cloneVector(value, fallback = 0) {
    return [
        finiteNumber(value?.x, fallback),
        finiteNumber(value?.y, fallback),
        finiteNumber(value?.z, fallback)
    ];
}

function normalizeQuaternion(values) {
    const result = [
        finiteNumber(values?.[0]),
        finiteNumber(values?.[1]),
        finiteNumber(values?.[2]),
        finiteNumber(values?.[3], 1)
    ];
    const length = Math.hypot(...result);
    if (length <= 1e-10) return [0, 0, 0, 1];
    return result.map((value) => value / length);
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
    const angle = Math.acos(Math.max(-1, Math.min(1, cosine)));
    const sine = Math.sin(angle);
    const startWeight = Math.sin((1 - alpha) * angle) / sine;
    const endWeight = Math.sin(alpha * angle) / sine;
    return start.map((value, index) => (value * startWeight) + (end[index] * endWeight));
}

function quaternionError(leftValues, rightValues) {
    const left = normalizeQuaternion(leftValues);
    const right = normalizeQuaternion(rightValues);
    const dot = Math.abs(left.reduce((sum, value, index) => sum + value * right[index], 0));
    return 2 * Math.acos(Math.max(-1, Math.min(1, dot)));
}

function vectorError(leftValues, rightValues) {
    let error = 0;
    for (let index = 0; index < leftValues.length; index += 1) {
        error = Math.max(error, Math.abs(finiteNumber(leftValues[index]) - finiteNumber(rightValues[index])));
    }
    return error;
}

function sampleError(type, actual, predicted) {
    return type === 'quaternion'
        ? quaternionError(actual, predicted)
        : vectorError(actual, predicted);
}

function interpolateValues(type, start, end, alpha) {
    if (type === 'quaternion') return slerpQuaternion(start, end, alpha);
    return start.map((value, index) => finiteNumber(value) + (finiteNumber(end[index]) - finiteNumber(value)) * alpha);
}

export function makeActionBakeSampleTimes(duration, fps) {
    const safeDuration = Math.max(0, finiteNumber(duration));
    const safeFps = Math.max(1, Math.min(240, Math.round(finiteNumber(fps, 60))));
    const frameCount = Math.max(0, Math.floor((safeDuration * safeFps) + 1e-8));
    const times = Array.from({ length: frameCount + 1 }, (_entry, frame) => frame / safeFps);
    if (!times.length) times.push(0);
    const finalTime = times[times.length - 1];
    if (safeDuration - finalTime > 1e-8) times.push(safeDuration);
    else times[times.length - 1] = safeDuration;
    return times;
}

function readBoneProperty(bone, property) {
    if (property === 'quaternion') {
        return normalizeQuaternion([
            bone?.quaternion?.x,
            bone?.quaternion?.y,
            bone?.quaternion?.z,
            bone?.quaternion?.w
        ]);
    }
    return cloneVector(bone?.[property], property === 'scale' ? 1 : 0);
}

function makeTrackName(boneName, property) {
    return `${String(boneName || '')}.${property}`;
}

export function resolveBoneActionTrack(trackName, boneNames = []) {
    const name = String(trackName || '').trim();
    if (!name || /^\.ik\[/i.test(name)) return null;
    const propertyMatch = name.match(/\.(position|quaternion|scale)$/i);
    if (!propertyMatch) return null;
    const property = propertyMatch[1].toLowerCase();
    const explicitBone = name.match(/(?:^|\.)bones\[([^\]]+)\]\.(?:position|quaternion|scale)$/i)?.[1] || '';
    const knownBones = new Map((Array.isArray(boneNames) ? boneNames : [...boneNames])
        .map((boneName) => [String(boneName).toLowerCase(), String(boneName)]));
    const shortTarget = name.slice(0, -propertyMatch[0].length);
    const requestedName = explicitBone || knownBones.get(shortTarget.toLowerCase()) || '';
    const boneName = knownBones.get(String(requestedName).toLowerCase()) || requestedName;
    if (!boneName || (knownBones.size > 0 && !knownBones.has(String(boneName).toLowerCase()))) return null;
    return {
        boneName,
        property,
        name: makeTrackName(boneName, property)
    };
}

function sanitizeActionFileName(value) {
    const normalized = String(value || 'BakedAction')
        .trim()
        .replace(/(?:\.action)+$/gi, '')
        .replace(/[<>:"/\\|?*\u0000-\u001F]/g, '_')
        .replace(/[. ]+$/g, '');
    const safeName = normalized || 'BakedAction';
    return `${safeName}.action`;
}

export function resolveBakedActionPath(selection, fallbackFileName = 'BakedAction.action') {
    if (!selection || typeof selection !== 'object') return '';
    let directory = String(selection.path || '').trim().replace(/\\/g, '/').replace(/\/{2,}/g, '/');
    const selectedFileName = /\.action$/i.test(directory)
        ? directory.slice(directory.lastIndexOf('/') + 1)
        : '';
    if (selectedFileName) directory = directory.slice(0, directory.lastIndexOf('/'));
    directory = directory.replace(/\/+$/g, '');
    if (!directory) return '';
    return `${directory}/${sanitizeActionFileName(selection.fileName || selectedFileName || fallbackFileName)}`;
}

function getTolerance(property, options) {
    if (property === 'quaternion') {
        return Math.max(1e-8, finiteNumber(options.rotationTolerance, DEFAULT_ROTATION_TOLERANCE));
    }
    if (property === 'scale') {
        return Math.max(1e-8, finiteNumber(options.scaleTolerance, DEFAULT_SCALE_TOLERANCE));
    }
    return Math.max(1e-8, finiteNumber(options.positionTolerance, DEFAULT_POSITION_TOLERANCE));
}

function isConstantSamples(samples, type, tolerance) {
    if (samples.length < 2) return true;
    return samples.slice(1).every((sample) => sampleError(type, sample, samples[0]) <= tolerance);
}

function reduceSampleIndices(times, samples, type, tolerance) {
    if (times.length <= 2) return times.map((_time, index) => index);
    const kept = new Set([0, times.length - 1]);
    const visit = (startIndex, endIndex) => {
        if (endIndex - startIndex <= 1) return;
        const startTime = times[startIndex];
        const endTime = times[endIndex];
        const duration = Math.max(1e-10, endTime - startTime);
        let maximumError = -1;
        let maximumIndex = -1;
        for (let index = startIndex + 1; index < endIndex; index += 1) {
            const alpha = Math.max(0, Math.min(1, (times[index] - startTime) / duration));
            const predicted = interpolateValues(type, samples[startIndex], samples[endIndex], alpha);
            const error = sampleError(type, samples[index], predicted);
            if (error > maximumError) {
                maximumError = error;
                maximumIndex = index;
            }
        }
        if (maximumIndex < 0 || maximumError <= tolerance) return;
        kept.add(maximumIndex);
        visit(startIndex, maximumIndex);
        visit(maximumIndex, endIndex);
    };
    visit(0, times.length - 1);
    return [...kept].sort((left, right) => left - right);
}

function createTrack(trackName, property, times, samples, includeConstant, options) {
    const type = property === 'quaternion' ? 'quaternion' : 'vector';
    const tolerance = getTolerance(property, options);
    if (isConstantSamples(samples, type, tolerance)) {
        if (!includeConstant) return null;
        return {
            name: trackName,
            type,
            times: [0],
            values: samples[0].slice(),
            interpolation: INTERPOLATION_LINEAR
        };
    }
    const indices = reduceSampleIndices(times, samples, type, tolerance);
    return {
        name: trackName,
        type,
        times: indices.map((index) => times[index]),
        values: indices.flatMap((index) => samples[index]),
        interpolation: INTERPOLATION_LINEAR
    };
}

export function bakeActionSourceBones(options = {}) {
    const bones = (Array.isArray(options.bones) ? options.bones : [])
        .filter((bone) => bone?.isBone === true && String(bone.name || '').trim());
    const fps = Math.max(1, Math.min(240, Math.round(finiteNumber(options.fps, 60))));
    const duration = Math.max(0, finiteNumber(options.duration));
    const times = makeActionBakeSampleTimes(duration, fps);
    const samplesByTrack = new Map();
    bones.forEach((bone) => {
        ['position', 'quaternion', 'scale'].forEach((property) => {
            samplesByTrack.set(makeTrackName(bone.name, property), {
                bone,
                property,
                samples: []
            });
        });
    });

    times.forEach((time, sampleIndex) => {
        options.sampleAtTime?.(time, sampleIndex);
        bones.forEach((bone) => {
            ['position', 'quaternion', 'scale'].forEach((property) => {
                const entry = samplesByTrack.get(makeTrackName(bone.name, property));
                let values = readBoneProperty(bone, property);
                if (property === 'quaternion' && entry.samples.length) {
                    const previous = entry.samples[entry.samples.length - 1];
                    const dot = previous.reduce((sum, value, index) => sum + value * values[index], 0);
                    if (dot < 0) values = values.map((value) => -value);
                }
                entry.samples.push(values);
            });
        });
    });

    // A baked .action must be a self-contained pose. Omitting a constant bone
    // channel makes its result depend on whichever action or pose ran before it.
    // Keep one key for constant channels while still reducing animated channels.
    const includeConstantTrack = typeof options.includeConstantTrack === 'function'
        ? options.includeConstantTrack
        : () => true;
    const tracks = [];
    samplesByTrack.forEach((entry, trackName) => {
        if (options.includeTrack && !options.includeTrack(trackName, entry.bone, entry.property)) return;
        const samples = options.prepareSamples?.(trackName, entry.property, times, entry.samples) || entry.samples;
        const track = createTrack(
            trackName,
            entry.property,
            times,
            samples,
            includeConstantTrack(trackName, entry.bone, entry.property) === true,
            options
        );
        if (track) tracks.push(track);
    });

    const requestedUuid = typeof options.createUuid === 'function' ? options.createUuid() : '';
    const uuid = requestedUuid
        ? String(requestedUuid)
        : (globalThis.crypto?.randomUUID?.() || `baked-action-${Date.now().toString(36)}`);
    return {
        name: String(options.name || 'Baked Action'),
        duration,
        tracks,
        uuid,
        blendMode: 2500,
        userData: '{}'
    };
}

export function getBakedActionTrackName(boneName, property) {
    return makeTrackName(boneName, property);
}
