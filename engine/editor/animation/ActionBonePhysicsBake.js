import { BonePhysicsRuntime } from '../../core/BonePhysicsRuntime.js?v=6';
import { collectActionBakeTracks } from './ActionSelectionBake.js?v=2';

export function withFreshBonePhysicsBakeRuntimes(engine, THREE, sample) {
    const saved = [];
    const seen = new Set();
    const visit = (owner) => {
        if (!owner || seen.has(owner)) return;
        seen.add(owner);
        if (owner.enabled !== false && Array.isArray(owner.bonePhysics) && owner.bonePhysics.length > 0) {
            saved.push({ owner, runtime: owner._bonePhysicsRuntime || null });
        }
        (Array.isArray(owner.children) ? owner.children : []).forEach(visit);
    };
    (Array.isArray(engine?.gameObjects) ? engine.gameObjects : []).forEach(visit);
    if (!saved.length) return sample(false);
    if (!THREE?.Vector3) throw new Error('Bone Physics is unavailable for Action baking.');

    try {
        saved.forEach(({ owner }) => {
            owner.prepareBonePhysicsFrame?.(false, true);
            owner._bonePhysicsRuntime = new BonePhysicsRuntime(THREE);
        });
        return sample(true);
    } finally {
        saved.forEach(({ owner, runtime }) => {
            if (owner._bonePhysicsRuntime !== runtime) owner._bonePhysicsRuntime?.reset(true);
            owner._bonePhysicsRuntime = runtime;
        });
    }
}

export function collectBonePhysicsBakeTracks(frames, fps, evaluateFrame, readFrame) {
    let nextFrame = 0;
    return collectActionBakeTracks(frames, fps, (frame, time) => {
        while (nextFrame <= frame) {
            evaluateFrame(nextFrame, nextFrame / fps);
            nextFrame += 1;
        }
        return readFrame(frame, time);
    });
}
