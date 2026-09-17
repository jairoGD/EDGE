function finiteNumber(value, fallback = 0) {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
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

function autoClampedSlope(previous, next) {
    const previousSlope = finiteNumber(previous?.slope);
    const nextSlope = finiteNumber(next?.slope);
    if (previousSlope === 0 || nextSlope === 0 || previousSlope * nextSlope <= 0) return 0;
    const previousDuration = Math.max(1e-8, finiteNumber(previous?.duration, 1));
    const nextDuration = Math.max(1e-8, finiteNumber(next?.duration, 1));
    const previousWeight = (2 * nextDuration) + previousDuration;
    const nextWeight = nextDuration + (2 * previousDuration);
    return (previousWeight + nextWeight)
        / ((previousWeight / previousSlope) + (nextWeight / nextSlope));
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

    // A repeated first/last value is the common representation of a looping
    // action. Treat both copies as the same key so velocity is continuous at
    // the loop boundary instead of easing to a stop once per cycle.
    if (keyCount >= 4) {
        const firstValue = getComponentValue(track, 0, componentIndex);
        const lastValue = getComponentValue(track, keyCount - 1, componentIndex);
        const valueScale = Math.max(1, Math.abs(firstValue), Math.abs(lastValue));
        if (Math.abs(firstValue - lastValue) <= 1e-7 * valueScale) {
            return autoClampedSlope(
                getSecant(track, keyCount - 2, keyCount - 1, componentIndex),
                getSecant(track, 0, 1, componentIndex)
            );
        }
    }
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
        const time = -(keyTime - previousTime) / 3;
        return {
            time,
            value: getAutomaticActionCurveSlope(track, keyIndex, componentIndex) * time
        };
    }
    const nextTime = finiteNumber(times[keyIndex + 1], keyTime);
    const time = (nextTime - keyTime) / 3;
    return {
        time,
        value: getAutomaticActionCurveSlope(track, keyIndex, componentIndex) * time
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
    return {
        time: Math.max(minimumTime, Math.min(maximumTime, keyTime + finiteNumber(offset.time))),
        value: keyValue + finiteNumber(offset.value)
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

export function applyActionCurveHandlesToClip(THREERef, clip, sourceData) {
    if (!THREERef?.Interpolant || !clip || !Array.isArray(sourceData?.tracks)) return clip;
    (clip.tracks || []).forEach((track, trackIndex) => {
        const sourceTrack = sourceData.tracks[trackIndex];
        if (!sourceTrack || Number(sourceTrack.interpolation) !== 2302) return;
        const handles = Array.isArray(sourceTrack.edgeBezierHandles)
            ? JSON.parse(JSON.stringify(sourceTrack.edgeBezierHandles))
            : [];
        const normalizeQuaternion = String(sourceTrack.type || '').toLowerCase() === 'quaternion';
        track.edgeBezierHandles = handles;
        track.createInterpolant = function createEdgeBezierInterpolant(resultBuffer) {
            const valueSize = this.getValueSize();
            const interpolant = new THREERef.Interpolant(this.times, this.values, valueSize, resultBuffer);
            const sampleTrack = {
                times: this.times,
                values: this.values,
                edgeBezierHandles: handles
            };
            interpolant.interpolate_ = function interpolateEdgeBezier(index, _timeBefore, time) {
                const lowerIndex = Math.max(0, index - 1);
                const upperIndex = Math.min(this.parameterPositions.length - 1, index);
                for (let componentIndex = 0; componentIndex < valueSize; componentIndex += 1) {
                    this.resultBuffer[componentIndex] = sampleActionCurveSegment(
                        sampleTrack,
                        lowerIndex,
                        upperIndex,
                        time,
                        componentIndex
                    );
                }
                if (normalizeQuaternion && valueSize === 4) {
                    const length = Math.hypot(...this.resultBuffer);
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
