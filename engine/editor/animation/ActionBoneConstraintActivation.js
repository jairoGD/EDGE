import {
    applyBoneConstraintAnimatedProperty,
    readBoneConstraintAnimatedProperty
} from './BoneConstraintPropertyRegistry.js?v=8';

export function disableActiveBoneConstraints(owner, windowRef = null) {
    if (!owner) return 0;
    const targets = [
        ...(owner.editorBoneIK || []).map((entry) => ({
            boneName: entry.boneName, constraintType: 'inverseKinematics', property: 'enabled'
        })),
        ...(owner.editorBoneChildOf || []).map((entry) => ({
            boneName: entry.boneName, constraintType: 'childOf', constraintId: entry.id, property: 'enabled'
        })),
        ...(owner.editorBoneDampedTrack || []).map((entry) => ({
            boneName: entry.boneName, constraintType: 'dampedTrack', constraintId: entry.id, property: 'enabled'
        })),
        ...(owner.bonePhysics || []).map((entry) => ({
            boneName: entry.boneName, constraintType: 'bonePhysics', property: 'active'
        }))
    ];
    let changed = 0;
    for (const descriptor of targets) {
        if (!descriptor.boneName) continue;
        const target = { kind: 'bone-constraint', ...descriptor };
        if (readBoneConstraintAnimatedProperty(owner, target).value !== true) continue;
        if (applyBoneConstraintAnimatedProperty(owner, target, false, { windowRef })) changed += 1;
    }
    return changed;
}
