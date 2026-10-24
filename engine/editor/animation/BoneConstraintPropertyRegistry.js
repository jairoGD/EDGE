import { findBonePhysicsSettings, upsertBonePhysicsSettings } from '../../core/BonePhysicsRuntime.js?v=7';
import { findEditorBoneIKSettings, upsertEditorBoneIKSettings } from '../../shared/EditorBoneIK.js?v=10';
import {
    findEditorBoneChildOfSettings,
    updateEditorBoneChildOfSettings
} from '../../shared/EditorBoneChildOf.js?v=5';
import {
    findEditorBoneDampedTrackSettings,
    updateEditorBoneDampedTrackSettings
} from '../../shared/EditorBoneDampedTrack.js?v=1';

const adapters = new Map();

export function registerBoneConstraintPropertyAdapter(type, adapter) {
    const key = String(type || '').trim();
    if (!key || !adapter || typeof adapter.find !== 'function' || typeof adapter.write !== 'function') return false;
    adapters.set(key, adapter);
    return true;
}

export function getBoneConstraintPropertyAdapter(type) {
    return adapters.get(String(type || '').trim()) || null;
}

export function getBoneConstraintAnimatedPropertyKey(owner, target) {
    return [
        owner?.uuid || owner?.id || owner?.mesh?.uuid || '',
        target?.constraintType || '',
        target?.constraintId || '',
        target?.boneName || '',
        target?.property || ''
    ].map(String).join('|');
}

export function readBoneConstraintAnimatedProperty(owner, target) {
    if (!owner || target?.kind !== 'bone-constraint') return { found: false, value: undefined };
    const adapter = getBoneConstraintPropertyAdapter(target.constraintType);
    const current = adapter?.find(owner, target);
    const property = String(target.property || '');
    if (!adapter || !current || !adapter.properties?.[property]) return { found: false, value: undefined };
    return { found: true, value: current[property] };
}

export function applyBoneConstraintAnimatedProperty(owner, target, value, context = {}) {
    if (!owner || target?.kind !== 'bone-constraint') return false;
    const adapter = getBoneConstraintPropertyAdapter(target.constraintType);
    const current = adapter?.find(owner, target);
    if (!adapter || !current) return false;
    const property = String(target.property || '');
    const definition = adapter.properties?.[property];
    if (!definition) return false;
    const normalizedValue = definition.type === 'boolean'
        ? value === true
        : Number(value);
    if (definition.type === 'number' && !Number.isFinite(normalizedValue)) return false;
    if (definition.type === 'boolean' && current[property] === normalizedValue) return true;
    if (definition.type === 'number' && Math.abs(Number(current[property]) - normalizedValue) <= 1e-9) return true;
    const result = adapter.write(owner, target, { [property]: normalizedValue }, context);
    return result !== false && result != null;
}

registerBoneConstraintPropertyAdapter('inverseKinematics', {
    properties: { enabled: { type: 'boolean' } },
    find: (owner, target) => findEditorBoneIKSettings(owner, target.boneName),
    write(owner, target, patch, context) {
        if (Object.prototype.hasOwnProperty.call(patch, 'enabled')
            && typeof context.windowRef?.editorIKController?.setConstraintEnabled === 'function') {
            return context.windowRef.editorIKController.setConstraintEnabled(owner, target.boneName, patch.enabled);
        }
        const result = upsertEditorBoneIKSettings(owner, target.boneName, patch);
        context.windowRef?.editorIKController?.notifySettingsChanged?.(owner, target.boneName);
        return result;
    }
});

registerBoneConstraintPropertyAdapter('bonePhysics', {
    properties: { enabled: { type: 'boolean' }, active: { type: 'boolean' } },
    find: (owner, target) => findBonePhysicsSettings(owner, target.boneName),
    write(owner, target, patch) {
        if (typeof owner.setBonePhysicsSettings === 'function') return owner.setBonePhysicsSettings(target.boneName, patch);
        const result = upsertBonePhysicsSettings(owner, target.boneName, patch);
        owner.resetBonePhysicsRuntime?.(true);
        return result;
    }
});

registerBoneConstraintPropertyAdapter('childOf', {
    properties: {
        enabled: { type: 'boolean' },
        influence: { type: 'number' }
    },
    find: (owner, target) => findEditorBoneChildOfSettings(owner, target.constraintId),
    write(owner, target, patch, context) {
        const result = updateEditorBoneChildOfSettings(owner, target.constraintId, patch);
        if (result) context.windowRef?.editorIKController?.notifySettingsChanged?.(owner, target.boneName);
        return result;
    }
});

registerBoneConstraintPropertyAdapter('dampedTrack', {
    properties: {
        enabled: { type: 'boolean' },
        influence: { type: 'number' }
    },
    find: (owner, target) => findEditorBoneDampedTrackSettings(owner, target.constraintId),
    write(owner, target, patch, context) {
        const result = updateEditorBoneDampedTrackSettings(owner, target.constraintId, patch);
        if (result) context.windowRef?.editorIKController?.notifySettingsChanged?.(owner, target.boneName);
        return result;
    }
});
