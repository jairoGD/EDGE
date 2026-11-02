// Editable polygons use global object slot indices directly in geometry groups.
export function syncEditableMeshMaterialSlots(object, mesh = object?.mesh) {
    if (!object?.editableMesh || !mesh?.isMesh) return;
    const previous = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const highest = object.editableMesh.faces.reduce((max, face) => Math.max(max, face.materialIndex || 0), 0);
    const count = Math.max(1, object.materialSlots?.length || 0, highest + 1);
    mesh.material = Array.from({ length: count }, (_, index) => previous[index] || previous[0]);
    mesh.userData.__EDGESlotMap = mesh.material.map((_, index) => index);
}

// Edited primitives own their indexed slot list. Their newly created default
// material cannot be used to rediscover or reconcile the saved slots by name.
export function restoreEditableMeshMaterialSlots(object, mesh) {
    if (!object?.editableMesh || object.editableMesh.sourcePath !== object.meshPath
        || !mesh?.isMesh || mesh.userData?.isPrimitive !== true) return false;
    const slots = object.materialSlots || [], names = object.materialSlotNames || [], uuids = object.materialUUIDs || [];
    const highest = object.editableMesh.faces.reduce((max, face) => Math.max(max, face.materialIndex || 0), 0);
    const count = Math.max(1, slots.length, highest+1);
    object.materialSlots = Array.from({length:count}, (_, i) => i < slots.length
        ? slots[i] ?? null : (i === 0 ? object.materialPath || null : null));
    object.materialSlotNames = Array.from({length:count}, (_, i) => names[i]
        || object.materialSlots[i]?.split('/').at(-1) || 'DefaultMaterial');
    object.materialUUIDs = Array.from({length:count}, (_, i) => uuids[i] || null);
    syncEditableMeshMaterialSlots(object, mesh);
    return true;
}
