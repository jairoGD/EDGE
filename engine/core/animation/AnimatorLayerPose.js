import { animatorMaskIncludes } from '../../shared/AnimatorBoneMask.js?v=1';

// Upper layers sample the existing Three interpolants, then compose per property.
// They never join the full-body mixer's normalized pool of action weights.
export class AnimatorLayerPose {
    constructor(three, root, getClip) {
        this.three = three;
        this.root = root;
        this.getClip = getClip;
        this.clips = new Map();
        this.properties = new Map();
        this.modified = new Set();
    }

    restore() {
        for (const property of this.modified) property.binding.setValue(property.lower, 0);
        this.modified.clear();
    }

    tracks(clip) {
        if (this.clips.has(clip)) return this.clips.get(clip);
        const tracks = [];
        for (const track of clip.tracks) {
            try {
                const binding = new this.three.PropertyBinding(this.root, track.name);
                binding.bind();
                if (!binding.targetObject) continue;
                const size = track.getValueSize();
                const key = `${binding.targetObject.uuid || binding.parsedPath.nodeName}:${binding.parsedPath.propertyName}:${binding.parsedPath.propertyIndex ?? ''}`;
                let property = this.properties.get(key);
                if (!property) {
                    property = { binding, lower: new Array(size), size,
                        quaternion: track.ValueTypeName === 'quaternion',
                        discrete: ['bool', 'string'].includes(track.ValueTypeName) };
                    this.properties.set(key, property);
                }
                tracks.push({ property, interpolant: track.createInterpolant(), node: binding.targetObject });
            } catch (error) {
                console.warn(`[Animator] Could not bind ${track.name}: ${error.message}`);
            }
        }
        this.clips.set(clip, tracks);
        return tracks;
    }

    mix(a, b, weight, property) {
        if (property.quaternion) {
            const result = new Array(4);
            this.three.Quaternion.slerpFlat(result, 0, a, 0, b, 0, weight);
            return result;
        }
        return a.map((value, index) => property.discrete ? (weight >= 0.5 ? b[index] : value) : value + (b[index] - value) * weight);
    }

    apply(layers, masks) {
        for (const runtime of layers) {
            if (runtime.weight <= 0) continue;
            const layer = runtime.layer;
            const mask = masks.find((entry) => entry.id === layer.maskId);
            if (layer.maskId && !mask) continue;
            const samples = new Map();
            for (const request of runtime.requests) {
                const clip = this.getClip(request.state._runtimeActionPath);
                if (!clip || request.weight <= 0) continue;
                const time = request.state.loop !== false ? request.time % Math.max(0.001, clip.duration) : Math.min(request.time, clip.duration);
                for (const track of this.tracks(clip)) {
                    if (!animatorMaskIncludes(mask, track.node, this.root)) continue;
                    const property = track.property;
                    const value = Array.from(track.interpolant.evaluate(time));
                    const entries = samples.get(property) || [];
                    // Copy: evaluating the reference reuses the interpolant's result buffer.
                    entries.push({ value, reference: layer.mode === 'additive'
                        ? Array.from(track.interpolant.evaluate(layer.referenceTime)) : null, weight: request.weight });
                    samples.set(property, entries);
                }
            }
            for (const [property, entries] of samples) {
                const lower = new Array(property.size);
                property.binding.getValue(lower, 0);
                if (!this.modified.has(property)) {
                    property.lower = lower.slice();
                    this.modified.add(property);
                }
                let result = lower;
                if (layer.mode === 'additive') {
                    for (const entry of entries) {
                        const weight = runtime.weight * entry.weight;
                        if (property.quaternion) {
                            const reference = new this.three.Quaternion().fromArray(entry.reference).invert();
                            const offset = reference.multiply(new this.three.Quaternion().fromArray(entry.value));
                            const delta = new this.three.Quaternion().slerp(offset, weight);
                            result = new this.three.Quaternion().fromArray(result).multiply(delta).normalize().toArray();
                        } else if (!property.discrete) {
                            result = result.map((value, index) => value + (entry.value[index] - entry.reference[index]) * weight);
                        }
                    }
                } else {
                    let total = 0;
                    let pose = null;
                    for (const entry of entries) {
                        total += entry.weight;
                        pose = pose ? this.mix(pose, entry.value, entry.weight / total, property) : entry.value;
                    }
                    result = this.mix(lower, pose, Math.min(1, total) * runtime.weight, property);
                }
                property.binding.setValue(result, 0);
            }
        }
    }
}
