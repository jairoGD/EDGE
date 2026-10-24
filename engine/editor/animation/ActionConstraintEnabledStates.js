import { upsertEditorBoneIKSettings } from '../../shared/EditorBoneIK.js?v=10';
import { updateEditorBoneChildOfSettings } from '../../shared/EditorBoneChildOf.js?v=5';

export function normalizeActionConstraintEnabledStates(value) {
    if (!Array.isArray(value)) return [];
    const states = new Map();
    value.forEach((entry) => {
        const type = String(entry?.type || '');
        const key = String(entry?.key || '').trim();
        if (!['inverseKinematics', 'childOf'].includes(type) || !key || typeof entry.enabled !== 'boolean') return;
        states.set(`${type}:${key}`, { type, key, enabled: entry.enabled });
    });
    return [...states.values()];
}

export function captureActionConstraintEnabledStates(owner) {
    return normalizeActionConstraintEnabledStates([
        ...(owner?.editorBoneIK || []).filter((entry) => entry?.boneName).map((entry) => ({
            type: 'inverseKinematics', key: entry.boneName, enabled: entry.enabled === true
        })),
        ...(owner?.editorBoneChildOf || []).filter((entry) => entry?.id).map((entry) => ({
            type: 'childOf', key: entry.id, enabled: entry.enabled !== false
        }))
    ]);
}

export function applyActionConstraintEnabledStates(source, owner, windowRef = null) {
    if (!source || !owner) return false;
    let changed = false;
    normalizeActionConstraintEnabledStates(source.constraintEnabledStates).forEach((state) => {
        if (state.type === 'inverseKinematics') {
            const current = (owner.editorBoneIK || []).find((entry) => entry?.boneName === state.key);
            if (!current || (current.enabled === true) === state.enabled) return;
            upsertEditorBoneIKSettings(owner, state.key, { enabled: state.enabled });
            windowRef?.editorIKController?.notifySettingsChanged?.(owner, state.key);
            changed = true;
            return;
        }
        const current = (owner.editorBoneChildOf || []).find((entry) => entry?.id === state.key);
        if (!current || (current.enabled !== false) === state.enabled) return;
        updateEditorBoneChildOfSettings(owner, state.key, { enabled: state.enabled });
        windowRef?.editorIKController?.notifySettingsChanged?.(owner, current.boneName);
        changed = true;
    });
    return changed;
}
