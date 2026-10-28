import { Matrix4 } from '../../math/Matrix4.js';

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

function horizontalMotion(position, matrix) {
    const elements = matrix?.elements;
    if (!elements) return { x: position.x, z: position.z };
    return {
        x: elements[0] * position.x + elements[4] * position.y + elements[8] * position.z,
        z: elements[2] * position.x + elements[6] * position.y + elements[10] * position.z
    };
}

function localHorizontalMotion(world, matrix) {
    const elements = matrix?.elements;
    if (!elements) return { x: world.x, y: 0, z: world.z };
    const inverse = new Matrix4().fromArray(elements).invert().elements;
    return {
        x: inverse[0] * world.x + inverse[8] * world.z,
        y: inverse[1] * world.x + inverse[9] * world.z,
        z: inverse[2] * world.x + inverse[10] * world.z
    };
}

function hasPlanarMotion(track, matrix) {
    if (!track?.times || track.times.length < 2 || !track.values) return false;
    const first = positionAt(track, 0);
    for (let index = 1; index < track.times.length; index++) {
        const position = positionAt(track, index);
        const motion = horizontalMotion({
            x: position.x - first.x, y: position.y - first.y, z: position.z - first.z
        }, matrix);
        if (Math.abs(motion.x) > 1e-6 || Math.abs(motion.z) > 1e-6) return true;
    }
    return false;
}

function sampleTrack(track, time, state) {
    if (!state.interpolant && typeof track.createInterpolant === 'function') {
        state.interpolant = track.createInterpolant();
    }
    if (state.interpolant) {
        const value = state.interpolant.evaluate(time);
        return { x: Number(value[0]) || 0, y: Number(value[1]) || 0, z: Number(value[2]) || 0 };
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
    return { x: a.x + (b.x - a.x) * factor, y: a.y + (b.y - a.y) * factor,
        z: a.z + (b.z - a.z) * factor };
}

function actionWeight(action) {
    const weight = typeof action.getEffectiveWeight === 'function'
        ? Number(action.getEffectiveWeight())
        : Number(action.weight);
    return Number.isFinite(weight) ? Math.max(0, weight) : 1;
}

function applyRootMotionBone(gameObject, nextName) {
    if (gameObject._rootMotionBoneName === nextName) return;
    gameObject._rootMotionBoneName = nextName;
    gameObject._rootMotionState = null;
    gameObject._kccRootMotionActive = false;
    gameObject._kccRootMotionWeight = 0;
    if (gameObject._kccRootMotionDelta) {
        gameObject._kccRootMotionDelta.x = 0;
        gameObject._kccRootMotionDelta.z = 0;
    }
}

export function resetCharacterRootMotionState(gameObject) {
    if (!gameObject) return;
    gameObject._rootMotionPoseCorrection = null;
    gameObject._rootMotionRequestedBoneName = '';
    gameObject._rootMotionExitBlendFrames = null;
    gameObject._rootMotionBoneName = '';
    gameObject._rootMotionState = null;
    gameObject._kccRootMotionActive = false;
    gameObject._kccRootMotionWeight = 0;
    if (gameObject._kccRootMotionDelta) {
        gameObject._kccRootMotionDelta.x = 0;
        gameObject._kccRootMotionDelta.z = 0;
    }
}

export function setCharacterRootMotionBone(gameObject, name) {
    if (!gameObject) return;
    const nextName = String(name || '').trim();
    const previousRequestedName = gameObject._rootMotionRequestedBoneName;
    if (nextName) gameObject._rootMotionExitBlendFrames = null;
    else if (previousRequestedName) gameObject._rootMotionExitBlendFrames = 0;
    gameObject._rootMotionRequestedBoneName = nextName;
    if (!nextName && gameObject._rootMotionBoneName && gameObject.animatorPath) {
        // Keep removing this bone's animation offset while the Animator still
        // plays a clip that moves it, even if the controller changes state first.
        return;
    }
    applyRootMotionBone(gameObject, nextName);
}

export function restoreCharacterRootMotionPose(gameObject) {
    const correction = gameObject?._rootMotionPoseCorrection;
    if (!correction) return;
    gameObject._rootMotionPoseCorrection = null;
    const bone = correction.bone;
    if (!bone?.position) return;
    bone.position.x += correction.x;
    bone.position.y += correction.y;
    bone.position.z += correction.z;
    bone.updateMatrix?.();
    bone.updateMatrixWorld?.(true);
}

export function sampleCharacterRootMotion(gameObject) {
    const name = gameObject?._rootMotionBoneName;
    if (!name || !gameObject?.mixer || !gameObject?.mesh) {
        if (gameObject) {
            gameObject._rootMotionState = null;
            gameObject._kccRootMotionActive = false;
            gameObject._kccRootMotionWeight = 0;
        }
        return false;
    }
    const bone = findBone(gameObject.mesh, name);
    if (!bone?.position) {
        gameObject._rootMotionState = null;
        gameObject._kccRootMotionActive = false;
        gameObject._kccRootMotionWeight = 0;
        return false;
    }
    bone.parent?.updateWorldMatrix?.(true, false);
    const parentMatrix = bone.parent?.matrixWorld;
    const previousState = gameObject._rootMotionState;
    const samples = new Map();
    let weightedX = 0;
    let weightedZ = 0;
    let totalWeight = 0;
    let additiveX = 0;
    let additiveZ = 0;
    let additiveWeight = 0;
    let weightedPoseX = 0;
    let weightedPoseZ = 0;
    let additivePoseX = 0;
    let additivePoseZ = 0;
    const loopVersion = Number(gameObject._actionLoopVersion) || 0;
    const animatorWeights = gameObject._animatorRootMotionWeights;
    Object.entries(gameObject.actions || {}).forEach(([actionName, action]) => {
        if (animatorWeights instanceof Map && !animatorWeights.has(actionName)) return;
        const running = action?.isRunning?.() === true;
        const heldPose = action?.enabled !== false && action?.isScheduled?.() === true
            && (action.paused === true || action.timeScale === 0);
        if (!running && !heldPose) return;
        const track = findPositionTrack(action.getClip?.(), name);
        if (!track?.times?.length || !track.values || !hasPlanarMotion(track, parentMatrix)) return;
        const animatorWeight = gameObject._animatorRootMotionWeights?.get(actionName);
        const weight = animatorWeight === undefined ? actionWeight(action) : animatorWeight;
        const first = positionAt(track, 0);
        const time = Number(action.time) || 0;
        const previous = previousState?.samples?.get(action);
        const state = previous?.track === track ? previous : { track, interpolant: null };
        const position = sampleTrack(track, time, state);
        let deltaX = 0;
        let deltaY = 0;
        let deltaZ = 0;
        const looped = previous?.track === track && previous.loopVersion !== loopVersion
            && gameObject._lastLoopedActionName === actionName;
        if (Number.isFinite(action._edgeRootMotionInitialTime)) {
            const initialPosition = sampleTrack(track, action._edgeRootMotionInitialTime, state);
            deltaX = position.x - initialPosition.x;
            deltaY = position.y - initialPosition.y;
            deltaZ = position.z - initialPosition.z;
            delete action._edgeRootMotionInitialTime;
        } else if (previous?.track === track) {
            if (looped || time >= previous.time) {
                deltaX = position.x - previous.position.x;
                deltaY = position.y - previous.position.y;
                deltaZ = position.z - previous.position.z;
                if (looped) {
                    const last = positionAt(track, track.times.length - 1);
                    deltaX += last.x - first.x;
                    deltaY += last.y - first.y;
                    deltaZ += last.z - first.z;
                }
            }
        } else {
            deltaX = position.x - first.x;
            deltaY = position.y - first.y;
            deltaZ = position.z - first.z;
        }
        const worldDelta = horizontalMotion({ x: deltaX, y: deltaY, z: deltaZ }, parentMatrix);
        const worldPose = horizontalMotion({
            x: position.x - first.x, y: position.y - first.y, z: position.z - first.z
        }, parentMatrix);
        state.time = time;
        state.position = position;
        state.loopVersion = loopVersion;
        samples.set(action, state);
        if (action.blendMode === 2501) {
            additiveX += worldDelta.x * weight;
            additiveZ += worldDelta.z * weight;
            additiveWeight += weight;
            additivePoseX += worldPose.x * weight;
            additivePoseZ += worldPose.z * weight;
        } else {
            weightedX += worldDelta.x * weight;
            weightedZ += worldDelta.z * weight;
            weightedPoseX += worldPose.x * weight;
            weightedPoseZ += worldPose.z * weight;
            totalWeight += weight;
        }
    });
    if (!samples.size || totalWeight + additiveWeight <= 1e-9) {
        if (!gameObject._rootMotionRequestedBoneName && gameObject.animatorPath) {
            applyRootMotionBone(gameObject, '');
        }
        gameObject._rootMotionExitBlendFrames = null;
        gameObject._rootMotionState = null;
        gameObject._kccRootMotionActive = false;
        gameObject._kccRootMotionWeight = 0;
        return false;
    }
    const normalization = Math.max(1, totalWeight);
    const rootWeight = Math.min(1, totalWeight);
    const blending = animatorWeights instanceof Map && animatorWeights.size > 1;
    const exitBlendFrames = gameObject._rootMotionExitBlendFrames;
    const moveWithRoot = !!gameObject._rootMotionRequestedBoneName
        || (exitBlendFrames !== null && exitBlendFrames !== undefined
            && (blending || exitBlendFrames === 0));
    if (!gameObject._rootMotionRequestedBoneName && exitBlendFrames !== null && exitBlendFrames !== undefined) {
        gameObject._rootMotionExitBlendFrames = blending || exitBlendFrames === 0 ? 1 : null;
    }
    gameObject._rootMotionState = { bone, samples };
    gameObject._kccRootMotionWeight = moveWithRoot ? rootWeight : 0;
    gameObject._kccRootMotionActive = moveWithRoot && rootWeight > 1e-9;
    const correction = localHorizontalMotion({
        x: weightedPoseX / normalization + additivePoseX,
        z: weightedPoseZ / normalization + additivePoseZ
    }, parentMatrix);
    gameObject._rootMotionPoseCorrection = { bone, ...correction };
    bone.position.x -= correction.x;
    bone.position.y -= correction.y;
    bone.position.z -= correction.z;
    bone.updateMatrix?.();
    bone.updateMatrixWorld?.(true);

    const deltaX = weightedX / normalization + additiveX;
    const deltaZ = weightedZ / normalization + additiveZ;
    if (moveWithRoot && (deltaX || deltaZ)) {
        if (!gameObject._kccRootMotionDelta) gameObject._kccRootMotionDelta = { x: 0, z: 0 };
        gameObject._kccRootMotionDelta.x += deltaX;
        gameObject._kccRootMotionDelta.z += deltaZ;
    }
    return true;
}

export function hasCharacterRootMotion(gameObject) {
    return gameObject?._kccRootMotionActive === true
        || Math.abs(Number(gameObject?._kccRootMotionDelta?.x) || 0) > 1e-9
        || Math.abs(Number(gameObject?._kccRootMotionDelta?.z) || 0) > 1e-9;
}

export function getCharacterRootMotionWeight(gameObject) {
    const weight = Number(gameObject?._kccRootMotionWeight);
    return Number.isFinite(weight) ? Math.max(0, Math.min(1, weight)) : 0;
}

export function addCharacterHorizontalMotion(gameObject, desiredMove, planarVelocity, deltaTime) {
    const speedWeight = 1 - getCharacterRootMotionWeight(gameObject);
    const dt = Math.max(0, Number(deltaTime) || 0);
    desiredMove.x += (Number(planarVelocity?.x) || 0) * dt * speedWeight;
    desiredMove.z += (Number(planarVelocity?.z) || 0) * dt * speedWeight;
    consumeCharacterRootMotion(gameObject, desiredMove);
    return desiredMove;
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
