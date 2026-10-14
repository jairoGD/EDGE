import { findBonePhysicsSettings } from '../../core/BonePhysicsRuntime.js?v=6';

export function getSelectedBonePhysicsBones(primaryBone, selectedObjects = []) {
    const owner = primaryBone?.parent;
    if (!owner || primaryBone?.isVirtual !== true || primaryBone.type !== 'Bone') return [];
    const seen = new Set();
    return [primaryBone, ...(Array.isArray(selectedObjects) ? selectedObjects : [])].filter((bone) => {
        const name = String(bone?.name || '').trim();
        if (bone?.isVirtual !== true || bone.type !== 'Bone' || bone.parent !== owner
            || !name || seen.has(name) || !findBonePhysicsSettings(owner, name)) return false;
        seen.add(name);
        return true;
    });
}
