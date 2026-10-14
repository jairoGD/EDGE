import { shouldSimulateBonePhysics } from '../../core/BonePhysicsRuntime.js?v=6';

function hasActiveBonePhysics(owner, animationPlaying) {
    if (!Array.isArray(owner?.bonePhysics)) return false;
    const activeSettings = owner.bonePhysics.filter((settings) => settings?.active !== false);
    if (activeSettings.some((settings) => shouldSimulateBonePhysics(settings, animationPlaying))) return true;
    return [...(owner._bonePhysicsRuntime?.states?.values?.() || [])].some((state) =>
        state?.pauseWhenStopped === true
        && activeSettings.some((settings) => settings.boneName === state.bone?.name)
    );
}

export function prepareEditorBonePhysicsPreview(owners, animationPlaying = false) {
    const active = [];
    for (const owner of owners) {
        if (!owner || typeof owner.updateBonePhysics !== 'function') continue;
        if (owner.enabled === false || owner._isMeshLoading || !hasActiveBonePhysics(owner, animationPlaying)) {
            if (owner._bonePhysicsRuntime?.states?.size) owner.resetBonePhysicsRuntime?.(true);
            continue;
        }
        owner.prepareBonePhysicsFrame?.(true, animationPlaying);
        active.push(owner);
    }
    return active;
}

export function updateEditorBonePhysicsPreview(owners, deltaTime, animationPlaying = false) {
    const dt = Number.isFinite(Number(deltaTime)) && Number(deltaTime) > 0
        ? Number(deltaTime)
        : 1 / 60;
    for (const owner of owners) owner.updateBonePhysics(dt, animationPlaying);
}

export function resetEditorBonePhysicsPreview(owners) {
    for (const owner of owners) owner?.resetBonePhysicsRuntime?.(true);
}
