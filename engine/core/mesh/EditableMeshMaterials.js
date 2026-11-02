// Editable polygons use global object slot indices directly in geometry groups.
export function syncEditableMeshMaterialSlots(object) {
    if (!object?.editableMesh || !object.mesh?.isMesh) return;
    const mesh = object.mesh, previous = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const highest = object.editableMesh.faces.reduce((max, face) => Math.max(max, face.materialIndex || 0), 0);
    const count = Math.max(1, object.materialSlots?.length || 0, highest + 1);
    mesh.material = Array.from({ length: count }, (_, index) => previous[index] || previous[0]);
    mesh.userData.__EDGESlotMap = mesh.material.map((_, index) => index);
}
