import * as THREE from 'three';

const vector = (value, fallback) => Object.fromEntries(['x', 'y', 'z'].map((axis) => {
    const number = Number(value?.[axis]);
    return [axis, Number.isFinite(number) ? number : fallback[axis]];
}));

export function normalizeVirtualBoneConstraints(entries) {
    if (!Array.isArray(entries)) return [];
    const ids = new Set();
    const names = new Set();
    return entries.flatMap((entry) => {
        const id = String(entry?.id || '').trim();
        const boneName = String(entry?.boneName || '').trim();
        const name = String(entry?.name || '').trim();
        if (!id || !boneName || !name || ids.has(id) || names.has(name)) return [];
        ids.add(id);
        names.add(name);
        return [{
            id, boneName, name,
            position: vector(entry.position, { x: 0, y: 0, z: 0 }),
            quaternion: {
                ...vector(entry.quaternion, { x: 0, y: 0, z: 0 }),
                w: Number.isFinite(Number(entry.quaternion?.w)) ? Number(entry.quaternion.w) : 1
            },
            scale: vector(entry.scale, { x: 1, y: 1, z: 1 })
        }];
    });
}

export function captureVirtualBoneConstraints(owner) {
    const bones = new Map();
    owner?.mesh?.traverse?.((node) => {
        if (node?.isBone && node.userData?.edgeVirtualBoneId) {
            bones.set(node.userData.edgeVirtualBoneId, node);
        }
    });
    return normalizeVirtualBoneConstraints(owner?.virtualBones).map((entry) => {
        const bone = bones.get(entry.id);
        if (!bone?.isBone) return entry;
        return {
            ...entry,
            position: { x: bone.position.x, y: bone.position.y, z: bone.position.z },
            quaternion: { x: bone.quaternion.x, y: bone.quaternion.y, z: bone.quaternion.z, w: bone.quaternion.w },
            scale: { x: bone.scale.x, y: bone.scale.y, z: bone.scale.z }
        };
    });
}

export function syncVirtualBoneConstraints(owner) {
    if (!owner?.mesh?.traverse) return false;
    const entries = normalizeVirtualBoneConstraints(owner.virtualBones);
    owner.virtualBones = entries;
    const existing = new Map();
    owner.mesh.traverse((node) => {
        if (node?.isBone && node.userData?.edgeVirtualBoneId) {
            existing.set(node.userData.edgeVirtualBoneId, node);
        }
    });
    const activeIds = new Set(entries.map((entry) => entry.id));
    for (const [id, bone] of existing) {
        if (activeIds.has(id)) continue;
        const parent = bone.parent;
        if (!parent) continue;
        for (const child of [...bone.children]) {
            if (child.userData?.gameObject && child.userData.gameObject !== owner) {
                parent.attach(child);
                child.userData.gameObject.parentBoneName = parent.isBone ? parent.name : null;
            } else if (child.isBone && child.userData?.edgeVirtualBoneId) {
                parent.attach(child);
            }
        }
        parent.remove(bone);
        existing.delete(id);
    }
    let changed = false;
    const pending = [...entries];
    for (let pass = 0; pass < entries.length && pending.length; pass++) {
        for (let index = pending.length - 1; index >= 0; index--) {
            const entry = pending[index];
            const parent = owner.mesh.getObjectByName(entry.boneName);
            if (!parent?.isBone || parent.userData?.edgeVirtualBoneId === entry.id) continue;
            let bone = existing.get(entry.id);
            if (!bone) {
                bone = new THREE.Bone();
                bone.userData.edgeVirtualBoneId = entry.id;
                bone.position.set(entry.position.x, entry.position.y, entry.position.z);
                bone.quaternion.set(entry.quaternion.x, entry.quaternion.y, entry.quaternion.z, entry.quaternion.w).normalize();
                bone.scale.set(entry.scale.x, entry.scale.y, entry.scale.z);
                existing.set(entry.id, bone);
                changed = true;
            }
            bone.name = entry.name;
            bone.userData.gameObject = owner;
            if (bone.parent !== parent) {
                parent.add(bone);
                changed = true;
            }
            pending.splice(index, 1);
        }
    }
    return changed;
}

export function addVirtualBoneConstraint(owner, boneName) {
    const parent = owner?.mesh?.getObjectByName?.(String(boneName || '').trim());
    if (!parent?.isBone) return null;
    const names = new Set((owner.virtualBones || []).map((item) => item.name));
    owner.mesh.traverse((node) => { if (node?.name) names.add(node.name); });
    let name = `${parent.name}_Virtual`;
    for (let suffix = 2; names.has(name); suffix++) name = `${parent.name}_Virtual_${suffix}`;
    const entry = normalizeVirtualBoneConstraints([{
        id: THREE.MathUtils.generateUUID(), boneName: parent.name, name
    }])[0];
    owner.virtualBones = [...normalizeVirtualBoneConstraints(owner.virtualBones), entry];
    owner.boneShapeOverrides = [...(owner.boneShapeOverrides || []), { boneName: name, shape: 'SPHERE', thickness: 1, length: 1, offset: { x: 0, y: 0, z: 0 } }];
    syncVirtualBoneConstraints(owner);
    return entry;
}

export function removeVirtualBoneConstraint(owner, id) {
    const entry = normalizeVirtualBoneConstraints(owner?.virtualBones).find((item) => item.id === id);
    if (!entry) return false;
    owner.virtualBones = owner.virtualBones
        .filter((item) => item.id !== id)
        .map((item) => item.boneName === entry.name ? { ...item, boneName: entry.boneName } : item);
    owner.boneShapeOverrides = (owner.boneShapeOverrides || []).filter((item) => item.boneName !== entry.name);
    syncVirtualBoneConstraints(owner);
    return true;
}
