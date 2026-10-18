import { BonePhysicsRuntime, upsertBonePhysicsSettings } from '../../core/BonePhysicsRuntime.js?v=6';
import { collectActionBakeTracks } from './ActionSelectionBake.js?v=2';

export function enableSelectedBonePhysicsSimulation(owner, channels) {
    const selectedBoneNames = new Set((channels || [])
        .filter((channel) => channel?.transformTargetKind === 'bone')
        .map((channel) => String(channel.transformTarget?.name || ''))
        .filter(Boolean));
    const changed = [];
    for (const settings of owner?.bonePhysics || []) {
        const boneName = String(settings?.boneName || '');
        if (!selectedBoneNames.has(boneName) || settings.enabled === true) continue;
        if (typeof owner.setBonePhysicsSettings === 'function') {
            owner.setBonePhysicsSettings(boneName, { enabled: true });
        } else {
            upsertBonePhysicsSettings(owner, boneName, { enabled: true });
            owner.resetBonePhysicsRuntime?.(true);
        }
        changed.push(boneName);
    }
    return changed;
}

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

export function getBonePhysicsBakeChannelNames(owner, channels) {
    const affectedBones = new Set();
    const roots = new Map();
    owner?.mesh?.traverse?.((node) => {
        if (node?.isBone === true && !roots.has(node.name)) roots.set(node.name, node);
    });
    for (const settings of owner?.bonePhysics || []) {
        if (settings?.active === false) continue;
        const root = roots.get(settings?.boneName);
        if (!root) continue;
        const childDepth = Math.max(0, Math.round(Number(settings.childDepth) || 0));
        const pending = [{ bone: root, depth: 0 }];
        while (pending.length) {
            const { bone, depth } = pending.shift();
            affectedBones.add(bone);
            if (depth >= childDepth) continue;
            for (const child of bone.children || []) {
                if (child?.isBone === true) pending.push({ bone: child, depth: depth + 1 });
            }
        }
    }
    return new Set((channels || []).filter((channel) =>
        channel?.property === 'quaternion' && affectedBones.has(channel.transformTarget)
    ).map((channel) => channel.name));
}

export function closeBonePhysicsBakeLoop(tracks, channelNames, THREE) {
    if (!THREE?.Quaternion || !channelNames?.size) return tracks;
    for (const track of tracks) {
        if (!channelNames.has(track.name) || track.type !== 'quaternion' || track.times.length < 2) continue;
        const firstTime = track.times[0];
        const lastTime = track.times[track.times.length - 1];
        if (lastTime <= firstTime) continue;
        const first = new THREE.Quaternion(...track.values.slice(0, 4)).normalize();
        const lastOffset = (track.times.length - 1) * 4;
        const last = new THREE.Quaternion(...track.values.slice(lastOffset, lastOffset + 4)).normalize();
        const correction = first.clone().multiply(last.clone().invert()).normalize();
        const identity = new THREE.Quaternion();
        for (let index = 1; index < track.times.length - 1; index++) {
            const fraction = (track.times[index] - firstTime) / (lastTime - firstTime);
            const offset = index * 4;
            const pose = new THREE.Quaternion(...track.values.slice(offset, offset + 4)).normalize();
            identity.clone().slerp(correction, fraction).multiply(pose).normalize()
                .toArray(track.values, offset);
        }
        first.toArray(track.values, 0);
        first.toArray(track.values, lastOffset);
    }
    return tracks;
}

export function suggestBonePhysicsWarmupCycles(startFrame, endFrame) {
    const cycleFrames = Math.max(1, endFrame - startFrame);
    return Math.min(6, Math.max(1, Math.floor(1200 / cycleFrames)));
}

export function collectSeamlessBonePhysicsBakeTracks(frames, fps, evaluateFrame, readFrame, channelNames, THREE, warmupCycles) {
    const firstFrame = frames[0];
    const lastFrame = frames[frames.length - 1];
    const cycleFrames = lastFrame - firstFrame;
    if (!Number.isInteger(cycleFrames) || cycleFrames < 1) {
        throw new Error('Seamless Loop needs a bake range of at least two frames.');
    }
    if (!Number.isSafeInteger(warmupCycles) || warmupCycles < 1) {
        throw new Error('Warmup Cycles must be a positive integer.');
    }
    // Reach the requested range once, then let physics settle over complete loops.
    for (let frame = 0; frame < firstFrame; frame++) evaluateFrame(frame, frame / fps);
    for (let cycle = 0; cycle < warmupCycles; cycle++) {
        for (let frame = firstFrame; frame < lastFrame; frame++) {
            evaluateFrame(frame, frame / fps);
        }
    }
    let nextFrame = firstFrame;
    const tracks = collectActionBakeTracks(frames, fps, (frame, time) => {
        while (nextFrame <= frame) {
            evaluateFrame(nextFrame, nextFrame / fps);
            nextFrame += 1;
        }
        return readFrame(frame, time);
    });
    return closeBonePhysicsBakeLoop(tracks, channelNames, THREE);
}
