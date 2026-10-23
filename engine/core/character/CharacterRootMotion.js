function findBone(root, name) {
    let match = null;
    root?.traverse?.((object) => {
        if (!match && object?.isBone && object.name === name) match = object;
    });
    return match;
}

function findPositionTrack(clip, boneName) {
    return (clip?.tracks || []).find((track) => {
        const path = String(track?.name || '');
        if (!path.endsWith('.position')) return false;
        const target = path.slice(0, -'.position'.length);
        return target === boneName || target.endsWith(`.bones[${boneName}]`)
            || target === `bones[${boneName}]`;
    }) || null;
}

function positionAt(track, keyIndex) {
    const size = typeof track?.getValueSize === 'function' ? track.getValueSize() : 3;
    const offset = keyIndex * size;
    return {
        x: Number(track.values[offset]) || 0,
        y: Number(track.values[offset + 1]) || 0,
        z: Number(track.values[offset + 2]) || 0
    };
}

function sampleTrack(track, time, state) {
    if (!state.interpolant && typeof track.createInterpolant === 'function') {
        state.interpolant = track.createInterpolant();
    }
    if (state.interpolant) {
        const value = state.interpolant.evaluate(time);
        return { x: Number(value[0]) || 0, z: Number(value[2]) || 0 };
    }
    // A fallback for tracks supplied without Three.js interpolants.
    const times = track.times;
    if (time <= times[0]) return positionAt(track, 0);
    const lastIndex = times.length - 1;
    if (time >= times[lastIndex]) return positionAt(track, lastIndex);
    let index = 0;
    while (index + 1 < times.length && time > times[index + 1]) index++;
    const a = positionAt(track, index);
    const b = positionAt(track, index + 1);
    const factor = (time - times[index]) / (times[index + 1] - times[index]);
    return { x: a.x + (b.x - a.x) * factor, z: a.z + (b.z - a.z) * factor };
}

function actionWeight(action) {
    const weight = typeof action.getEffectiveWeight === 'function'
        ? Number(action.getEffectiveWeight())
        : Number(action.weight);
    return Number.isFinite(weight) ? Math.max(0, weight) : 1;
}

export function setCharacterRootMotionBone(gameObject, name) {
    if (!gameObject) return;
    const nextName = String(name || '').trim();
    if (gameObject._rootMotionBoneName === nextName) return;
    const previous = gameObject._rootMotionState;
    if (previous?.bone?.position && previous.lastPosition) {
        previous.bone.position.x = previous.lastPosition.x;
        previous.bone.position.z = previous.lastPosition.z;
    }
    gameObject._rootMotionBoneName = nextName;
    gameObject._rootMotionState = null;
    gameObject._kccRootMotionActive = false;
    if (gameObject._kccRootMotionDelta) {
        gameObject._kccRootMotionDelta.x = 0;
        gameObject._kccRootMotionDelta.z = 0;
    }
}

export function sampleCharacterRootMotion(gameObject) {
    const name = gameObject?._rootMotionBoneName;
    if (!name || !gameObject?.mixer || !gameObject?.mesh) return false;
    const bone = findBone(gameObject.mesh, name);
    if (!bone?.position) {
        gameObject._rootMotionState = null;
        gameObject._kccRootMotionActive = false;
        return false;
    }
    const previousState = gameObject._rootMotionState;
    const samples = new Map();
    let weightedX = 0;
    let weightedZ = 0;
    let totalWeight = 0;
    let additiveX = 0;
    let additiveZ = 0;
    let base = null;
    let baseWeight = -1;
    const loopVersion = Number(gameObject._actionLoopVersion) || 0;
    Object.entries(gameObject.actions || {}).forEach(([actionName, action]) => {
        const running = action?.isRunning?.() === true;
        const heldPose = action?.enabled !== false && action?.isScheduled?.() === true
            && (action.paused === true || action.timeScale === 0);
        if (!running && !heldPose) return;
        const track = findPositionTrack(action.getClip?.(), name);
        if (!track?.times?.length || !track.values) return;
        const animatorWeight = gameObject._animatorRootMotionWeights?.get(actionName);
        const weight = animatorWeight === undefined ? actionWeight(action) : animatorWeight;
        const first = positionAt(track, 0);
        if (weight > baseWeight) {
            base = first;
            baseWeight = weight;
        }
        const time = Number(action.time) || 0;
        const previous = previousState?.samples?.get(action);
        const state = previous?.track === track ? previous : { track, interpolant: null };
        const position = sampleTrack(track, time, state);
        let deltaX = 0;
        let deltaZ = 0;
        const looped = previous?.track === track && previous.loopVersion !== loopVersion
            && gameObject._lastLoopedActionName === actionName;
        if (Number.isFinite(action._edgeRootMotionInitialTime)) {
            const initialPosition = sampleTrack(track, action._edgeRootMotionInitialTime, state);
            deltaX = position.x - initialPosition.x;
            deltaZ = position.z - initialPosition.z;
            delete action._edgeRootMotionInitialTime;
        } else if (previous?.track === track) {
            if (looped || time >= previous.time) {
                deltaX = position.x - previous.position.x;
                deltaZ = position.z - previous.position.z;
                if (looped) {
                    const last = positionAt(track, track.times.length - 1);
                    deltaX += last.x - first.x;
                    deltaZ += last.z - first.z;
                }
            }
        } else {
            deltaX = position.x - first.x;
            deltaZ = position.z - first.z;
        }
        state.time = time;
        state.position = position;
        state.loopVersion = loopVersion;
        samples.set(action, state);
        if (action.blendMode === 2501) {
            additiveX += deltaX * weight;
            additiveZ += deltaZ * weight;
        } else {
            weightedX += deltaX * weight;
            weightedZ += deltaZ * weight;
            totalWeight += weight;
        }
    });
    if (!samples.size) {
        gameObject._rootMotionState = null;
        gameObject._kccRootMotionActive = false;
        return false;
    }
    const position = { x: Number(bone.position.x) || 0, z: Number(bone.position.z) || 0 };
    gameObject._rootMotionState = { bone, lastPosition: position, samples };
    gameObject._kccRootMotionActive = true;
    bone.position.x = base.x;
    bone.position.z = base.z;
    bone.parent?.updateWorldMatrix?.(true, false);
    bone.updateMatrix?.();
    bone.updateMatrixWorld?.(true);

    const normalization = Math.max(1, totalWeight);
    const deltaX = weightedX / normalization + additiveX;
    const deltaZ = weightedZ / normalization + additiveZ;
    if (deltaX || deltaZ) {
        const matrix = bone.parent?.matrixWorld?.elements;
        const worldX = matrix ? matrix[0] * deltaX + matrix[8] * deltaZ : deltaX;
        const worldZ = matrix ? matrix[2] * deltaX + matrix[10] * deltaZ : deltaZ;
        if (!gameObject._kccRootMotionDelta) gameObject._kccRootMotionDelta = { x: 0, z: 0 };
        gameObject._kccRootMotionDelta.x += worldX;
        gameObject._kccRootMotionDelta.z += worldZ;
    }
    return true;
}

export function hasCharacterRootMotion(gameObject) {
    return gameObject?._kccRootMotionActive === true
        || Math.abs(Number(gameObject?._kccRootMotionDelta?.x) || 0) > 1e-9
        || Math.abs(Number(gameObject?._kccRootMotionDelta?.z) || 0) > 1e-9;
}

export function consumeCharacterRootMotion(gameObject, desiredMove) {
    if (!hasCharacterRootMotion(gameObject)) return false;
    desiredMove.x += Number(gameObject._kccRootMotionDelta?.x) || 0;
    desiredMove.z += Number(gameObject._kccRootMotionDelta?.z) || 0;
    if (gameObject._kccRootMotionDelta) {
        gameObject._kccRootMotionDelta.x = 0;
        gameObject._kccRootMotionDelta.z = 0;
    }
    return true;
}
