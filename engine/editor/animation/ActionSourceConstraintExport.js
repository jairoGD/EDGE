import { collectBonePhysicsBones } from '../../core/BonePhysicsRuntime.js?v=7';
import { collectEditorBoneIKChain, normalizeEditorBoneIKSettingsList } from '../../shared/EditorBoneIK.js?v=10';
import { normalizeChildOfDirection, resolveChildOfAffect } from '../../shared/ChildOfSolver.js?v=2';
import { applyActionChildOfInverses, getActionChildOfInverseBaselines } from './ActionChildOfInverse.js?v=2';
import { applyActionConstraintEnabledStates } from './ActionConstraintEnabledStates.js?v=1';
import {
    closeBonePhysicsBakeLoop, suggestBonePhysicsWarmupCycles, withFreshBonePhysicsBakeRuntimes
} from './ActionBonePhysicsBake.js?v=7';
import { applyBoneConstraintAnimatedProperty } from './BoneConstraintPropertyRegistry.js?v=8';
import {
    applyActionSourceTargetPreview, buildActionSourceBindingClip, evaluateActionSourcePropertyStrips
} from './ActionSourceModel.js?v=32';
import {
    bakeActionSourceBones, getBakedActionTrackName, makeActionBakeSampleTimes
} from './ActionSourceBake.js?v=3';
import {
    buildActionTargetChannels, captureActionTargetState, extendActionTargetState, restoreActionTargetState
} from './ActionTargetBinding.js?v=25';
import { bakeWidgetActionSource } from './ActionWidgetBake.js?v=3';

function collectOwners(engine) {
    if (engine?.getAllGameObjects) return engine.getAllGameObjects({ includeRemoved: false });
    const owners = [];
    const visit = (owner) => {
        if (!owner || owners.includes(owner)) return;
        owners.push(owner);
        owner.children?.forEach(visit);
    };
    engine?.gameObjects?.forEach(visit);
    return owners;
}

function getAffectedTracks(owner, owners, bones, tracks, physicsTracks) {
    const add = (bone, properties) => {
        if (!bone) return;
        properties.forEach((property) => tracks.add(getBakedActionTrackName(bone.name, property)));
    };
    const ikBones = new Set();
    for (const settings of normalizeEditorBoneIKSettingsList(owner.editorBoneIK)) {
        if (!settings.enabled) continue;
        const chain = collectEditorBoneIKChain(bones.get(settings.boneName), settings.parentDepth);
        if (chain.length < 2) continue;
        ikBones.add(settings.boneName);
        chain.forEach((bone) => add(bone, ['quaternion']));
    }
    const ownerId = String(owner.uuid || owner.id || '');
    const targets = new Map(owners.map((object) => [String(object.uuid || object.id || ''), object]));
    for (const driver of owners) {
        if (driver.enabled === false) continue;
        for (const [settings, properties] of [
            [driver.editorBoneChildOf, ['position', 'quaternion', 'scale']],
            [driver.editorBoneDampedTrack, ['quaternion']]
        ]) {
            for (const entry of settings || []) {
                if (entry.enabled === false || !entry.targetObjectId || Number(entry.influence ?? 1) <= 0) continue;
                const targetId = String(entry.targetObjectId);
                const reverse = normalizeChildOfDirection(entry.direction) === 'targetFollowsOwner';
                if (reverse ? targetId !== ownerId : driver !== owner) continue;
                if (!targets.has(targetId)) continue;
                const boneName = reverse ? entry.targetBoneName : entry.boneName;
                if (settings === driver.editorBoneChildOf
                    && (reverse ? ikBones.has(boneName) : resolveChildOfAffect(entry.affect, ikBones.has(boneName)) === 'ikTarget')) continue;
                add(bones.get(boneName), properties);
            }
        }
    }
    for (const settings of owner.bonePhysics || []) {
        if (!settings.enabled || settings.active === false) continue;
        const root = bones.get(settings.boneName);
        if (!root) continue;
        for (const bone of collectBonePhysicsBones(root, settings.childDepth)) {
            add(bone, ['quaternion']);
            physicsTracks.add(getBakedActionTrackName(bone.name, 'quaternion'));
        }
    }
}

export function bakeActionSourceForTarget(source, context, options) {
    const controller = options.windowRef.editorIKController;
    const run = () => sampleActionSource(source, context, options);
    return context.descriptor.kind === 'object' && controller?.withActionBake
        ? controller.withActionBake(run)
        : run();
}

function sampleActionSource(source, context, { name, fps, windowRef }) {
    const { descriptor, snapshot } = context;
    const clip = buildActionSourceBindingClip(source);
    const channels = buildActionTargetChannels({ ...descriptor, getEditorIKHandles: () => [] }, clip);
    const savedValues = new Map((snapshot || []).map((entry) => [entry.channel.name, entry.values]));
    const base = extendActionTargetState(channels.filter((channel) => savedValues.has(channel.name))
        .map((channel) => ({ channel, values: savedValues.get(channel.name) })), channels);
    if (descriptor.kind === 'widget') {
        const baseValues = new Map(base.map(({ channel, values }) => [channel.name, values]));
        return bakeWidgetActionSource(source, { name, fps, channels, baseValues });
    }

    const owner = descriptor.object;
    const bones = new Map();
    owner?.mesh?.traverse?.((bone) => {
        if (bone?.isBone && bone.name && !bones.has(bone.name)) bones.set(bone.name, bone);
    });
    if (!bones.size) throw new Error('Select or bind an armature before baking the Action Source.');
    const engine = windowRef.engineRef || windowRef.logic?.engine;
    const controller = windowRef.editorIKController;
    const owners = collectOwners(engine);
    if (!owners.includes(owner)) owners.push(owner);
    const visible = captureActionTargetState(channels);
    const withoutConstraintUpdates = (channel) => ({ ...channel, beforeBatchWrite: null, afterBatchWrite: null });
    const bakeChannels = channels.map(withoutConstraintUpdates);
    const bakeBase = base.map((entry) => ({ ...entry, channel: withoutConstraintUpdates(entry.channel) }));
    const restoreBase = bakeBase.filter(({ channel }) => !channel.inactiveIK || savedValues.has(channel.name));
    const include = new Set();
    const physicsTracks = new Set();
    const fields = ['editorBoneIK', 'editorBoneChildOf', 'editorBoneDampedTrack', 'bonePhysics'];
    const settings = owners.map((object) => [object, fields.map((field) => [field, object[field]])]);
    const inverseBaseline = new Map(getActionChildOfInverseBaselines(windowRef).get(owner));
    const canUsePhysics = (owner.bonePhysics || []).some((entry) => entry.enabled && entry.active !== false)
        || (source.constraints || []).some((entry) => entry.target?.constraintType === 'bonePhysics');
    const frameRate = Math.max(1, Math.min(240, Math.round(Number(fps) || Number(source.fps) || 60)));
    const times = makeActionBakeSampleTimes(clip.duration, frameRate);
    const ikTransforms = new Map((owner.editorBoneIK || []).map(({ boneName, targetPosition, targetRotation, polePosition }) => [
        boneName, { targetPosition, targetRotation, polePosition }
    ]));

    function sample(time, record) {
        if (ikTransforms.size) {
            owner.editorBoneIK = owner.editorBoneIK.map((entry) => ({ ...entry, ...ikTransforms.get(entry.boneName) }));
        }
        restoreActionTargetState(restoreBase);
        evaluateActionSourcePropertyStrips(source, time).forEach(({ target, value }) => {
            applyBoneConstraintAnimatedProperty(owner, target, value);
        });
        const applied = applyActionSourceTargetPreview(source, bakeChannels, time, bakeBase);
        if (record) {
            applied.forEach((channel) => {
                if (channel.transformTargetKind === 'bone') {
                    include.add(getBakedActionTrackName(channel.transformTarget.name, channel.property));
                }
            });
        }
        const physics = owner.bonePhysics;
        // Preview can simulate disabled settings during playback. Export uses only enabled settings.
        if (canUsePhysics) owner.bonePhysics = (physics || []).filter((entry) => entry.enabled === true);
        try {
            controller?.update?.({
                bakeOwner: owner,
                skipBonePhysics: !canUsePhysics,
                bonePhysicsPlaying: canUsePhysics,
                bonePhysicsDeltaTime: 1 / frameRate
            });
            if (record && owner.enabled !== false) getAffectedTracks(owner, owners, bones, include, physicsTracks);
        } finally {
            owner.bonePhysics = physics;
        }
        owner.mesh.updateMatrixWorld?.(true);
    }

    function bake() {
        if (canUsePhysics && times.length > 1) {
            const cycles = suggestBonePhysicsWarmupCycles(0, times.length - 1);
            const loopTimes = times.slice(0, -1);
            for (let cycle = 0; cycle < cycles; cycle++) {
                for (const time of loopTimes) sample(time, false);
            }
        }
        return bakeActionSourceBones({
            name,
            duration: clip.duration,
            fps: frameRate,
            bones: [...bones.values()],
            sampleAtTime: (time) => sample(time, true),
            includeTrack: (trackName) => include.has(trackName),
            prepareSamples(trackName, property, sampleTimes, samples) {
                if (!physicsTracks.has(trackName)) return samples;
                const track = { name: trackName, type: property, times: sampleTimes, values: samples.flat() };
                closeBonePhysicsBakeLoop([track], physicsTracks, windowRef.THREE);
                return samples.map((_sample, index) => track.values.slice(index * 4, index * 4 + 4));
            }
        });
    }

    controller?.beginAuthoredWrite?.();
    try {
        applyActionConstraintEnabledStates(source, owner);
        applyActionChildOfInverses(source, owner, inverseBaseline);
        return canUsePhysics ? withFreshBonePhysicsBakeRuntimes({ gameObjects: [owner] }, windowRef.THREE, bake) : bake();
    } finally {
        if (!controller?.withActionBake) {
            restoreActionTargetState(visible.filter(({ channel }) => !channel.inactiveIK));
        }
        settings.forEach(([object, entries]) => entries.forEach(([field, value]) => { object[field] = value; }));
        controller?.endAuthoredWrite?.();
    }
}
