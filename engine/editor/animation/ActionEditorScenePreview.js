import { applyActionSourceTargetPreview, calculateActionSourceDuration } from './ActionSourceModel.js?v=28';
import { applyActionTargetPreview } from './ActionTargetBinding.js?v=22';

export function applyActionEditorScenePreview(bindings, time = 0, options = {}) {
    if (options.isGameplayPlaying === true) {
        return { appliedChannels: 0, appliedProperties: 0, appliedObjects: 0 };
    }
    let appliedChannels = 0;
    let appliedProperties = 0;
    const appliedObjects = new Set();
    (bindings || []).forEach((binding) => {
        if (!binding?.data) return;
        const channels = Array.isArray(binding.channels) ? binding.channels : [];
        const sourceDuration = Number(binding.data.duration);
        const transformTime = binding.sourceFile === true
            ? Math.min(time, Number.isFinite(sourceDuration)
                ? Math.max(0, sourceDuration)
                : calculateActionSourceDuration(binding.data))
            : time;
        const applied = channels.length
            ? (binding.sourceFile === true
                ? applyActionSourceTargetPreview(binding.data, channels, transformTime, binding.snapshot || [])
                : applyActionTargetPreview(binding.data, channels, time))
            : [];
        const propertyCount = binding.sourceFile === true && typeof options.applyPropertyStrips === 'function'
            ? Math.max(0, Number(options.applyPropertyStrips(binding.data, time, binding)) || 0)
            : 0;
        if (!applied.length && !propertyCount) return;
        appliedChannels += applied.length;
        appliedProperties += propertyCount;
        appliedObjects.add(binding.object || binding.objectId || binding);
    });
    return { appliedChannels, appliedProperties, appliedObjects: appliedObjects.size };
}
