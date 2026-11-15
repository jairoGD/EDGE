const ADDITIVE_BLEND_MODE = 2501;

function rootPositionBinding(gameObject) {
    for (const action of Object.values(gameObject?.actions || {})) {
        if (action?.blendMode !== ADDITIVE_BLEND_MODE
            || !(action.isRunning?.() || action.isScheduled?.())) continue;
        for (const propertyMixer of action._propertyBindings || []) {
            const binding = propertyMixer?.binding;
            if (propertyMixer?.useCount > 0 && propertyMixer.valueSize === 3
                && binding?.node === gameObject.mesh
                && binding?.parsedPath?.propertyName === 'position') {
                return propertyMixer;
            }
        }
    }
    return null;
}

export function getAdditiveObjectMotionOffset(gameObject) {
    const state = gameObject?._additiveObjectMotion;
    return state?.binding === rootPositionBinding(gameObject) ? state.offset : null;
}

export function saveAdditiveObjectMotionBase(gameObject) {
    const state = gameObject?._additiveObjectMotion;
    if (!state?.binding || state.binding !== rootPositionBinding(gameObject)) return;
    const position = gameObject.mesh?.position;
    if (!position) return;
    const originalIndex = state.binding.valueSize * state.binding._origIndex;
    state.binding.buffer[originalIndex] = position.x - state.offset.x;
    state.binding.buffer[originalIndex + 1] = position.y - state.offset.y;
    state.binding.buffer[originalIndex + 2] = position.z - state.offset.z;
}

export function syncAdditiveObjectMotionCollider(gameObject) {
    const body = gameObject?.body;
    const mesh = gameObject?.mesh;
    if (!body || !mesh || gameObject.physicsType === 'NONE') return false;
    mesh.updateWorldMatrix?.(true, false);
    const worldPosition = mesh.getWorldPosition(mesh.position.clone());
    if (gameObject.physicsOffset) {
        const worldRotation = mesh.getWorldQuaternion(mesh.quaternion.clone());
        worldPosition.add(gameObject.physicsOffset.clone().applyQuaternion(worldRotation));
    }
    const current = body.translation?.();
    if (current && Math.abs(current.x - worldPosition.x) < 1e-7
        && Math.abs(current.y - worldPosition.y) < 1e-7
        && Math.abs(current.z - worldPosition.z) < 1e-7) return false;
    body.setTranslation({ x: worldPosition.x, y: worldPosition.y, z: worldPosition.z }, true);
    gameObject._additiveColliderPoseDirty = true;
    return true;
}

export function updateActionMixerWithAdditiveMotion(gameObject, deltaTime) {
    const mixer = gameObject?.mixer;
    if (!mixer) return;

    const position = gameObject.mesh?.position;
    const binding = position ? rootPositionBinding(gameObject) : null;
    if (!binding) {
        mixer.update(deltaTime);
        if (gameObject._additiveObjectMotion) syncAdditiveObjectMotionCollider(gameObject);
        gameObject._additiveObjectMotion = null;
        return;
    }

    const previous = gameObject._additiveObjectMotion;
    const previousOffset = previous?.binding === binding ? previous.offset : null;
    const originalIndex = binding.valueSize * binding._origIndex;
    for (let axis = 0; axis < 3; axis += 1) {
        const component = ['x', 'y', 'z'][axis];
        binding.buffer[originalIndex + axis] = position[component]
            - (Number(previousOffset?.[component]) || 0);
    }

    mixer.update(deltaTime);
    if (binding.useCount === 0) {
        syncAdditiveObjectMotionCollider(gameObject);
        gameObject._additiveObjectMotion = null;
        return;
    }
    gameObject._additiveObjectMotion = {
        binding,
        offset: {
            x: position.x - binding.buffer[originalIndex],
            y: position.y - binding.buffer[originalIndex + 1],
            z: position.z - binding.buffer[originalIndex + 2]
        }
    };
    syncAdditiveObjectMotionCollider(gameObject);
}
