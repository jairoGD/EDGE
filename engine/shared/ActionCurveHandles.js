function finiteNumber(value, fallback = 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
}

const INTERPOLATION_DISCRETE = 2300;
const INTERPOLATION_LINEAR = 2301;
const INTERPOLATION_SMOOTH = 2302;

export function normalizeActionKeyInterpolation(value) {
    const normalized = String(value ?? '').trim().toLowerCase();
    if (normalized === 'constant' || normalized === 'step') return INTERPOLATION_DISCRETE;
    if (normalized === 'linear') return INTERPOLATION_LINEAR;
    if (normalized === 'smooth' || normalized === 'bezier') return INTERPOLATION_SMOOTH;
    const numeric = Number(value);
    return [INTERPOLATION_DISCRETE, INTERPOLATION_LINEAR, INTERPOLATION_SMOOTH].includes(numeric)
        ? numeric
        : null;
}

export function getActionKeyInterpolation(track, keyIndex) {
    const type = String(track?.type || '').toLowerCase();
    if (type === 'bool' || type === 'boolean' || type === 'string') return 'constant';
    const override = normalizeActionKeyInterpolation(track?.edgeKeyInterpolations?.[keyIndex]);
    const fallback = normalizeActionKeyInterpolation(track?.interpolation) ?? INTERPOLATION_LINEAR;
    const value = override ?? fallback;
    if (value === INTERPOLATION_DISCRETE) return 'constant';
    if (value === INTERPOLATION_SMOOTH) return 'smooth';
    return 'linear';
}

export function normalizeActionCurveHandle(value) {
    if (!value || typeof value !== 'object') return null;
    const time = Number(value.time);
    const handleValue = Number(value.value);
    if (!Number.isFinite(time) || !Number.isFinite(handleValue)) return null;
    return { time, value: handleValue };
}

function getTrackStride(track) {
    const times = track?.times || [];
    const values = track?.values || [];
    return times.length > 0 ? Math.max(1, Math.floor(values.length / times.length)) : 1;
}

function flipQuaternionCurveHandles(track, keyIndex) {
    const entry = track?.edgeBezierHandles?.[keyIndex];
    if (!entry || typeof entry !== 'object') return;
    ['in', 'out'].forEach((direction) => {
        if (!Array.isArray(entry[direction])) return;
        entry[direction].forEach((handle, componentIndex) => {
            if (componentIndex >= 4 || !handle || typeof handle !== 'object') return;
            const value = Number(handle.value);
            if (Number.isFinite(value)) handle.value = -value;
        });
    });
}

/**
 * Keeps equivalent quaternion keys on the same hemisphere. q and -q encode the
 * same orientation, but component/Bezier interpolation between opposite signs
 * passes close to the invalid zero quaternion and produces visible flips.
 */
export function stabilizeActionQuaternionTrack(track) {
    if (String(track?.type || '').toLowerCase() !== 'quaternion') return false;
    const times = track?.times || [];
    const values = track?.values || [];
    const stride = getTrackStride(track);
    if (!times.length || stride !== 4 || values.length < times.length * stride) return false;

    let changed = false;
    let previous = null;
    for (let keyIndex = 0; keyIndex < times.length; keyIndex += 1) {
        const offset = keyIndex * stride;
        let current = Array.from({ length: 4 }, (_entry, componentIndex) => (
            finiteNumber(values[offset + componentIndex], componentIndex === 3 ? 1 : 0)
        ));
        const length = Math.hypot(...current);
        current = length > 1e-8
            ? current.map((value) => value / length)
            : [0, 0, 0, 1];
        const shouldFlip = previous
            && current.reduce((sum, value, componentIndex) => sum + value * previous[componentIndex], 0) < 0;
        if (shouldFlip) {
            current = current.map((value) => -value);
            flipQuaternionCurveHandles(track, keyIndex);
            changed = true;
        }
        current.forEach((value, componentIndex) => {
            if (Math.abs(finiteNumber(values[offset + componentIndex]) - value) > 1e-12) changed = true;
            values[offset + componentIndex] = value;
        });
        previous = current;
    }
    return changed;
}

function getComponentValue(track, keyIndex, componentIndex) {
    return finiteNumber(track?.values?.[keyIndex * getTrackStride(track) + componentIndex]);
}

function getSecant(track, leftIndex, rightIndex, componentIndex) {
    const leftTime = finiteNumber(track?.times?.[leftIndex]);
    const rightTime = finiteNumber(track?.times?.[rightIndex], leftTime);
    const duration = rightTime - leftTime;
    if (duration <= 1e-8) return { duration: 0, slope: 0 };
    return {
        duration,
        slope: (getComponentValue(track, rightIndex, componentIndex)
            - getComponentValue(track, leftIndex, componentIndex)) / duration
    };
}

// Blender's default F-Curve auto smoothing (NONE) averages the two neighboring
// secants. Auto Clamped flattens extrema; the handles are then bounded against
// their adjacent key values below.
function autoClampedSlope(previous, next) {
    const previousSlope = finiteNumber(previous?.slope);
    const nextSlope = finiteNumber(next?.slope);
    if (previousSlope === 0 || nextSlope === 0 || previousSlope * nextSlope <= 0) return 0;
    return (previousSlope + nextSlope) / 2;
}

function clampAutomaticHandleValue(value, adjacentDelta) {
    return Math.max(Math.min(value, Math.max(adjacentDelta, 0)), Math.min(adjacentDelta, 0));
}

export function getAutomaticActionCurveSlope(track, keyIndex, componentIndex) {
    const times = track?.times || [];
    const keyCount = times.length;
    if (keyCount < 3 || keyIndex < 0 || keyIndex >= keyCount) return 0;
    if (keyIndex > 0 && keyIndex < keyCount - 1) {
        return autoClampedSlope(
            getSecant(track, keyIndex - 1, keyIndex, componentIndex),
            getSecant(track, keyIndex, keyIndex + 1, componentIndex)
        );
    }

    // Blender eases at the ends of an ordinary F-Curve. It only joins their
    // automatic handles when an explicit Cycles modifier is present.
    return 0;
}

export function getActionCurveHandleOffset(track, keyIndex, componentIndex, direction) {
    const entry = track?.edgeBezierHandles?.[keyIndex];
    const handles = direction === 'in' ? entry?.in : entry?.out;
    const stored = normalizeActionCurveHandle(handles?.[componentIndex]);
    if (stored) return stored;
    const times = track?.times || [];
    const keyTime = finiteNumber(times[keyIndex]);
    if (direction === 'in') {
        const previousTime = finiteNumber(times[keyIndex - 1], keyTime);
        const previousDuration = keyTime - previousTime;
        const nextDuration = finiteNumber(times[keyIndex + 1], keyTime) - keyTime;
        const handleDuration = keyIndex < times.length - 1
            ? Math.min(previousDuration, 5 * nextDuration)
            : previousDuration;
        const time = -handleDuration / 2.5614;
        const keyValue = getComponentValue(track, keyIndex, componentIndex);
        const previousValue = getComponentValue(track, keyIndex - 1, componentIndex);
        const value = getAutomaticActionCurveSlope(track, keyIndex, componentIndex) * time;
        return {
            time,
            value: keyIndex > 0
                ? clampAutomaticHandleValue(value, previousValue - keyValue)
                : value
        };
    }
    const nextTime = finiteNumber(times[keyIndex + 1], keyTime);
    const nextDuration = nextTime - keyTime;
    const previousDuration = keyTime - finiteNumber(times[keyIndex - 1], keyTime);
    const handleDuration = keyIndex > 0
        ? Math.min(nextDuration, 5 * previousDuration)
        : nextDuration;
    const time = handleDuration / 2.5614;
    const keyValue = getComponentValue(track, keyIndex, componentIndex);
    const nextValue = getComponentValue(track, keyIndex + 1, componentIndex);
    const value = getAutomaticActionCurveSlope(track, keyIndex, componentIndex) * time;
    return {
        time,
        value: keyIndex < times.length - 1
            ? clampAutomaticHandleValue(value, nextValue - keyValue)
            : value
    };
}

export function getActionCurveControlPoint(track, keyIndex, componentIndex, direction) {
    const times = track?.times || [];
    const values = track?.values || [];
    const stride = times.length > 0 ? Math.max(1, Math.floor(values.length / times.length)) : 1;
    const keyTime = finiteNumber(times[keyIndex]);
    const keyValue = finiteNumber(values[keyIndex * stride + componentIndex]);
    const offset = getActionCurveHandleOffset(track, keyIndex, componentIndex, direction);
    const minimumTime = direction === 'in'
        ? finiteNumber(times[keyIndex - 1], keyTime)
        : keyTime;
    const maximumTime = direction === 'in'
        ? keyTime
        : finiteNumber(times[keyIndex + 1], keyTime);
    const offsetTime = finiteNumber(offset.time);
    const controlTime = Math.max(minimumTime, Math.min(maximumTime, keyTime + offsetTime));
    // Blender shortens a handle that reaches past the neighboring key by
    // scaling both coordinates, preserving its tangent during evaluation.
    const scale = Math.abs(offsetTime) > 1e-8
        ? (controlTime - keyTime) / offsetTime
        : 1;
    return {
        time: controlTime,
        value: keyValue + finiteNumber(offset.value) * scale
    };
}

export function hasActionCurveHandles(track) {
    return Array.isArray(track?.edgeBezierHandles) && track.edgeBezierHandles.some((entry) => (
        (Array.isArray(entry?.in) && entry.in.some((handle) => normalizeActionCurveHandle(handle)))
        || (Array.isArray(entry?.out) && entry.out.some((handle) => normalizeActionCurveHandle(handle)))
    ));
}

function cubic(start, controlA, controlB, end, alpha) {
    const inverse = 1 - alpha;
    return (inverse * inverse * inverse * start)
        + (3 * inverse * inverse * alpha * controlA)
        + (3 * inverse * alpha * alpha * controlB)
        + (alpha * alpha * alpha * end);
}

export function sampleActionCurveSegment(track, lowerIndex, upperIndex, time, componentIndex) {
    const times = track?.times || [];
    const values = track?.values || [];
    const stride = times.length > 0 ? Math.max(1, Math.floor(values.length / times.length)) : 1;
    const startTime = finiteNumber(times[lowerIndex]);
    const endTime = finiteNumber(times[upperIndex], startTime);
    const startValue = finiteNumber(values[lowerIndex * stride + componentIndex]);
    const endValue = finiteNumber(values[upperIndex * stride + componentIndex], startValue);
    if (endTime <= startTime) return endValue;
    if (time <= startTime) return startValue;
    if (time >= endTime) return endValue;
    const controlA = getActionCurveControlPoint(track, lowerIndex, componentIndex, 'out');
    const controlB = getActionCurveControlPoint(track, upperIndex, componentIndex, 'in');
    const sampleTime = Math.max(startTime, Math.min(endTime, finiteNumber(time, startTime)));
    let low = 0;
    let high = 1;
    let alpha = 0;
    for (let iteration = 0; iteration < 24; iteration += 1) {
        alpha = (low + high) * 0.5;
        const x = cubic(startTime, controlA.time, controlB.time, endTime, alpha);
        if (x < sampleTime) low = alpha;
        else high = alpha;
    }
    return cubic(startValue, controlA.value, controlB.value, endValue, alpha);
}

function sampleLinearQuaternion(sampleValues, lowerIndex, upperIndex, alpha, resultBuffer) {
    const start = Array.from({ length: 4 }, (_entry, componentIndex) => (
        finiteNumber(sampleValues[lowerIndex * 4 + componentIndex], componentIndex === 3 ? 1 : 0)
    ));
    const end = Array.from({ length: 4 }, (_entry, componentIndex) => (
        finiteNumber(sampleValues[upperIndex * 4 + componentIndex], componentIndex === 3 ? 1 : 0)
    ));
    let dot = start.reduce((sum, value, componentIndex) => sum + value * end[componentIndex], 0);
    if (dot < 0) {
        dot = -dot;
        for (let componentIndex = 0; componentIndex < 4; componentIndex += 1) end[componentIndex] *= -1;
    }
    dot = Math.max(-1, Math.min(1, dot));
    if (dot > 0.9995) {
        for (let componentIndex = 0; componentIndex < 4; componentIndex += 1) {
            resultBuffer[componentIndex] = start[componentIndex] + (end[componentIndex] - start[componentIndex]) * alpha;
        }
        return;
    }
    const angle = Math.acos(dot);
    const sine = Math.sin(angle);
    const startWeight = Math.sin((1 - alpha) * angle) / sine;
    const endWeight = Math.sin(alpha * angle) / sine;
    for (let componentIndex = 0; componentIndex < 4; componentIndex += 1) {
        resultBuffer[componentIndex] = start[componentIndex] * startWeight + end[componentIndex] * endWeight;
    }
}

export function applyActionCurveHandlesToClip(THREERef, clip, sourceData) {
    if (!THREERef?.Interpolant || !clip || !Array.isArray(sourceData?.tracks)) return clip;
    (clip.tracks || []).forEach((track, trackIndex) => {
        const sourceTrack = sourceData.tracks[trackIndex];
        let stabilizedSourceTrack = sourceTrack;
        if (String(sourceTrack?.type || '').toLowerCase() === 'quaternion') {
            stabilizedSourceTrack = {
                ...sourceTrack,
                times: Array.from(sourceTrack.times || []),
                values: Array.from(sourceTrack.values || []),
                edgeBezierHandles: Array.isArray(sourceTrack.edgeBezierHandles)
                    ? JSON.parse(JSON.stringify(sourceTrack.edgeBezierHandles))
                    : undefined
            };
            stabilizeActionQuaternionTrack(stabilizedSourceTrack);
            if (track?.values?.length === stabilizedSourceTrack.values.length) {
                if (typeof track.values.set === 'function') track.values.set(stabilizedSourceTrack.values);
                else stabilizedSourceTrack.values.forEach((value, index) => { track.values[index] = value; });
            }
        }
        const hasKeyInterpolation = Array.isArray(stabilizedSourceTrack?.edgeKeyInterpolations)
            && stabilizedSourceTrack.edgeKeyInterpolations.some((value) => normalizeActionKeyInterpolation(value) !== null);
        if (!stabilizedSourceTrack || (Number(stabilizedSourceTrack.interpolation) !== INTERPOLATION_SMOOTH && !hasKeyInterpolation)) return;
        const handles = Array.isArray(stabilizedSourceTrack.edgeBezierHandles)
            ? JSON.parse(JSON.stringify(stabilizedSourceTrack.edgeBezierHandles))
            : [];
        const keyInterpolations = Array.isArray(stabilizedSourceTrack.edgeKeyInterpolations)
            ? stabilizedSourceTrack.edgeKeyInterpolations.map((value) => normalizeActionKeyInterpolation(value))
            : [];
        const normalizeQuaternion = String(stabilizedSourceTrack.type || '').toLowerCase() === 'quaternion';
        track.edgeBezierHandles = handles;
        track.edgeKeyInterpolations = keyInterpolations;
        track.createInterpolant = function createEdgeBezierInterpolant(resultBuffer) {
            const valueSize = this.getValueSize();
            const interpolant = new THREERef.Interpolant(this.times, this.values, valueSize, resultBuffer);
            const sampleTrack = {
                type: stabilizedSourceTrack.type,
                interpolation: stabilizedSourceTrack.interpolation,
                times: this.times,
                values: this.values,
                edgeBezierHandles: handles,
                edgeKeyInterpolations: keyInterpolations
            };
            interpolant.interpolate_ = function interpolateEdgeBezier(index, _timeBefore, time) {
                const lowerIndex = Math.max(0, index - 1);
                const upperIndex = Math.min(this.parameterPositions.length - 1, index);
                const interpolation = getActionKeyInterpolation(sampleTrack, lowerIndex);
                const startTime = finiteNumber(this.parameterPositions[lowerIndex]);
                const endTime = finiteNumber(this.parameterPositions[upperIndex], startTime);
                const alpha = Math.max(0, Math.min(1, (finiteNumber(time, startTime) - startTime) / Math.max(1e-8, endTime - startTime)));
                if (interpolation === 'constant') {
                    for (let componentIndex = 0; componentIndex < valueSize; componentIndex += 1) {
                        this.resultBuffer[componentIndex] = this.sampleValues[lowerIndex * valueSize + componentIndex];
                    }
                } else if (interpolation === 'smooth') {
                    for (let componentIndex = 0; componentIndex < valueSize; componentIndex += 1) {
                        this.resultBuffer[componentIndex] = sampleActionCurveSegment(
                            sampleTrack,
                            lowerIndex,
                            upperIndex,
                            time,
                            componentIndex
                        );
                    }
                } else {
                    if (normalizeQuaternion && valueSize === 4) {
                        sampleLinearQuaternion(this.sampleValues, lowerIndex, upperIndex, alpha, this.resultBuffer);
                    } else {
                        for (let componentIndex = 0; componentIndex < valueSize; componentIndex += 1) {
                            const startValue = finiteNumber(this.sampleValues[lowerIndex * valueSize + componentIndex]);
                            const endValue = finiteNumber(this.sampleValues[upperIndex * valueSize + componentIndex], startValue);
                            this.resultBuffer[componentIndex] = startValue + (endValue - startValue) * alpha;
                        }
                    }
                }
                if (normalizeQuaternion && valueSize === 4) {
                    // The AnimationMixer passes its entire PropertyMixer buffer here.
                    // Only the first four slots contain this quaternion sample.
                    const length = Math.hypot(
                        this.resultBuffer[0], this.resultBuffer[1],
                        this.resultBuffer[2], this.resultBuffer[3]
                    );
                    if (length > 1e-8) {
                        for (let componentIndex = 0; componentIndex < valueSize; componentIndex += 1) {
                            this.resultBuffer[componentIndex] /= length;
                        }
                    } else {
                        this.resultBuffer[0] = 0;
                        this.resultBuffer[1] = 0;
                        this.resultBuffer[2] = 0;
                        this.resultBuffer[3] = 1;
                    }
                }
                return this.resultBuffer;
            };
            return interpolant;
        };
    });
    return clip;
}
