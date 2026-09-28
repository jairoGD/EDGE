import { collectBonePhysicsBones } from '../../core/BonePhysicsRuntime.js?v=3';

const TIME_EPSILON = 1e-7;

export function collectActionPlaybackRecordingChannels(availableChannels, selectedChannels, owner, ownerSelected = false) {
    const selectedBones = new Set((selectedChannels || []).map((channel) => channel.transformTarget)
        .filter((target) => target?.isBone === true));
    const physicsBones = new Set();
    (owner?.bonePhysics || []).forEach((settings) => {
        if (settings?.enabled !== true) return;
        const root = owner.mesh?.getObjectByName?.(settings.boneName);
        if (!root) return;
        let ancestor = root;
        let selectedAncestor = false;
        while (ancestor) {
            if (selectedBones.has(ancestor)) { selectedAncestor = true; break; }
            ancestor = ancestor.parent;
        }
        const affected = collectBonePhysicsBones(root, settings.childDepth);
        if (ownerSelected || selectedAncestor || affected.some((bone) => selectedBones.has(bone))) {
            affected.forEach((bone) => physicsBones.add(bone));
        }
    });
    const byName = new Map((selectedChannels || []).map((channel) => [channel.name, channel]));
    (availableChannels || []).forEach((channel) => {
        if (channel.isTransformChannel && physicsBones.has(channel.transformTarget)) {
            byName.set(channel.name, channel);
        }
    });
    return [...byName.values()];
}

export function getRecordedBonePhysicsNames(owner, channels) {
    const affectedBones = new Set();
    (owner?.bonePhysics || []).forEach((settings) => {
        if (settings?.enabled !== true) return;
        const root = owner.mesh?.getObjectByName?.(settings.boneName);
        collectBonePhysicsBones(root, settings.childDepth).forEach((bone) => affectedBones.add(bone));
    });
    return [...new Set((channels || [])
        .filter((channel) => channel.property === 'quaternion' && affectedBones.has(channel.transformTarget))
        .map((channel) => channel.transformTarget?.name).filter(Boolean))];
}

export function appendActionPlaybackSample(samples, time, entries) {
    if (!Array.isArray(samples) || !Number.isFinite(time)) return false;
    const sample = {
        time,
        entries: (entries || []).filter((entry) => entry?.name && Array.isArray(entry.values))
            .map((entry) => ({
                name: entry.name,
                type: entry.type,
                values: entry.values.slice()
            }))
    };
    const last = samples[samples.length - 1];
    if (last && Math.abs(last.time - time) <= TIME_EPSILON) samples[samples.length - 1] = sample;
    else samples.push(sample);
    return sample.entries.length > 0;
}

export function buildActionPlaybackRecordingTracks(samples) {
    const tracks = new Map();
    for (const sample of samples || []) {
        for (const entry of sample.entries || []) {
            if (!entry?.name || !Array.isArray(entry.values)) continue;
            let track = tracks.get(entry.name);
            if (!track) {
                track = { name: entry.name, type: entry.type, interpolation: 2301, times: [], values: [] };
                tracks.set(entry.name, track);
            }
            track.times.push(sample.time);
            track.values.push(...entry.values);
        }
    }
    return [...tracks.values()];
}

export class ActionPlaybackRecorder {
    constructor(channels, bakedBoneNames = []) {
        this.channels = channels;
        this.bakedBoneNames = bakedBoneNames;
        this.samples = [];
        this.completedSamples = null;
    }

    capture(time) {
        return appendActionPlaybackSample(this.samples, time, this.channels.map((channel) => ({
            name: channel.name,
            type: channel.type,
            values: channel.read()
        })));
    }

    completeCycle(endTime, nextStartTime = null) {
        this.capture(endTime);
        this.completedSamples = this.samples;
        this.samples = [];
        if (nextStartTime != null) this.capture(nextStartTime);
    }
}
