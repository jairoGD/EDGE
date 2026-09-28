function hasEnabledBonePhysics(owner) {
    return Array.isArray(owner?.bonePhysics)
        && owner.bonePhysics.some((settings) => settings?.enabled === true);
}

export function prepareEditorBonePhysicsPreview(owners, animationPlaying = true, excludedByOwner = null) {
    const active = [];
    for (const owner of owners) {
        if (!owner || typeof owner.updateBonePhysics !== 'function') continue;
        if (owner.enabled === false || owner._isMeshLoading || !hasEnabledBonePhysics(owner)) {
            if (owner._bonePhysicsRuntime?.states?.size) owner.resetBonePhysicsRuntime?.(true);
            continue;
        }
        owner.prepareBonePhysicsFrame?.(true, animationPlaying, excludedByOwner?.get(owner));
        active.push(owner);
    }
    return active;
}

export function updateEditorBonePhysicsPreview(owners, deltaTime, animationPlaying = true, excludedByOwner = null) {
    const dt = Number.isFinite(Number(deltaTime)) && Number(deltaTime) > 0
        ? Number(deltaTime)
        : 1 / 60;
    for (const owner of owners) owner.updateBonePhysics(dt, animationPlaying, excludedByOwner?.get(owner));
}

export function resetEditorBonePhysicsPreview(owners) {
    for (const owner of owners) owner?.resetBonePhysicsRuntime?.(true);
}
