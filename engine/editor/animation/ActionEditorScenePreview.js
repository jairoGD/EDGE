import { applyActionSourceTargetPreview } from './ActionSourceModel.js?v=20';
import { applyActionTargetPreview } from './ActionTargetBinding.js?v=21';

export function applyActionEditorScenePreview(bindings, time = 0, options = {}) {
    if (options.isGameplayPlaying === true) {
        return { appliedChannels: 0, appliedObjects: 0 };
    }
    let appliedChannels = 0;
    const appliedObjects = new Set();
    (bindings || []).forEach((binding) => {
        if (!binding?.data || !Array.isArray(binding.channels) || !binding.channels.length) return;
        const applied = binding.sourceFile === true
            ? applyActionSourceTargetPreview(binding.data, binding.channels, time, binding.snapshot || [])
            : applyActionTargetPreview(binding.data, binding.channels, time);
        if (!applied.length) return;
        appliedChannels += applied.length;
        appliedObjects.add(binding.object || binding.objectId || binding);
    });
    return { appliedChannels, appliedObjects: appliedObjects.size };
}
