import { findBonePhysicsSettings, upsertBonePhysicsSettings } from '../../core/BonePhysicsRuntime.js?v=6';
import { findEditorBoneIKSettings, upsertEditorBoneIKSettings } from '../../shared/EditorBoneIK.js?v=10';
import { getEditorBoneChildOfSettings, updateEditorBoneChildOfSettings } from '../../shared/EditorBoneChildOf.js?v=5';
import { getEditorBoneDampedTrackSettings, updateEditorBoneDampedTrackSettings } from '../../shared/EditorBoneDampedTrack.js?v=1';
import {
    applyBoneConstraintAnimatedProperty,
    readBoneConstraintAnimatedProperty
} from '../animation/BoneConstraintPropertyRegistry.js?v=8';

function instancesForBone(bone, type) {
    const owner = bone?.parent;
    const name = String(bone?.name || '').trim();
    if (!owner || !name) return [];
    if (type === 'bonePhysics') return [findBonePhysicsSettings(owner, name)].filter(Boolean);
    if (type === 'inverseKinematics') return [findEditorBoneIKSettings(owner, name)].filter(Boolean);
    if (type === 'childOf') return getEditorBoneChildOfSettings(owner, name);
    if (type === 'dampedTrack') return getEditorBoneDampedTrackSettings(owner, name);
    return [];
}

export function applySelectedBoneConstraintPatch(primaryBone, selectedObjects, type, instanceId, patch, context = {}) {
    if (!primaryBone || primaryBone.isVirtual !== true || primaryBone.type !== 'Bone') return 0;
    if (!patch || typeof patch !== 'object' || Object.keys(patch).length === 0) return 0;
    const primaryInstances = instancesForBone(primaryBone, type);
    const primaryIndex = primaryInstances.findIndex((entry) => (
        !instanceId || String(entry.id || '') === String(instanceId)
    ));
    if (primaryIndex < 0) return 0;

    const bones = [primaryBone, ...(Array.isArray(selectedObjects) ? selectedObjects : [])];
    const seen = new Set();
    let changed = 0;
    for (const bone of bones) {
        if (bone?.isVirtual !== true || bone.type !== 'Bone' || !bone.parent) continue;
        const key = `${bone.parent.uuid || bone.parent.id || ''}:${bone.name || ''}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const instances = instancesForBone(bone, type);
        const instance = bone === primaryBone
            ? primaryInstances[primaryIndex]
            : (instances.find((entry) => instanceId && String(entry.id || '') === String(instanceId))
                || instances[primaryIndex]);
        if (!instance) continue;
        const owner = bone.parent;
        const boneName = String(bone.name);
        const nextPatch = { ...patch };
        if (Object.prototype.hasOwnProperty.call(nextPatch, 'enabled')) {
            const target = {
                kind: 'bone-constraint', boneName, constraintType: type,
                constraintId: String(instance.id || ''), property: 'enabled'
            };
            const current = readBoneConstraintAnimatedProperty(owner, target);
            if (current.found && current.value !== (nextPatch.enabled === true)) {
                if (applyBoneConstraintAnimatedProperty(owner, target, nextPatch.enabled === true, context)) {
                    changed += 1;
                    if (type === 'inverseKinematics' || type === 'childOf') {
                        const stateKey = type === 'childOf' ? instance.id : boneName;
                        context.windowRef?.uiActionEditorRecordConstraintEnabled?.(
                            owner, type, stateKey, nextPatch.enabled === true
                        );
                    }
                }
            }
            delete nextPatch.enabled;
        }
        if (Object.keys(nextPatch).length === 0) continue;

        let result = null;
        if (type === 'bonePhysics') {
            result = typeof owner.setBonePhysicsSettings === 'function'
                ? owner.setBonePhysicsSettings(boneName, nextPatch)
                : upsertBonePhysicsSettings(owner, boneName, nextPatch);
            if (typeof owner.setBonePhysicsSettings !== 'function') owner.resetBonePhysicsRuntime?.(true);
        } else if (type === 'inverseKinematics') {
            result = typeof owner.setEditorBoneIKSettings === 'function'
                ? owner.setEditorBoneIKSettings(boneName, nextPatch)
                : upsertEditorBoneIKSettings(owner, boneName, nextPatch);
            if (result) context.windowRef?.editorIKController?.notifySettingsChanged?.(owner, boneName);
        } else if (type === 'childOf') {
            result = typeof owner.updateEditorBoneChildOfSettings === 'function'
                ? owner.updateEditorBoneChildOfSettings(instance.id, nextPatch)
                : updateEditorBoneChildOfSettings(owner, instance.id, nextPatch);
            if (result) context.windowRef?.editorIKController?.notifySettingsChanged?.(owner, boneName);
        } else if (type === 'dampedTrack') {
            result = typeof owner.updateEditorBoneDampedTrackSettings === 'function'
                ? owner.updateEditorBoneDampedTrackSettings(instance.id, nextPatch)
                : updateEditorBoneDampedTrackSettings(owner, instance.id, nextPatch);
            if (result) context.windowRef?.editorIKController?.notifySettingsChanged?.(owner, boneName);
        }
        if (result) changed += 1;
    }
    return changed;
}

export function setSelectedBoneConstraintEnabled(primaryBone, selectedObjects, type, instanceId, enabled, context = {}) {
    return applySelectedBoneConstraintPatch(primaryBone, selectedObjects, type, instanceId, { enabled }, context);
}
