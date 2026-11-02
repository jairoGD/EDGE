export function removePrimitiveMaterialSlot(object, slotIndex, windowRef) {
    const primitive = object?.mesh?.userData?.isPrimitive
        || /engine\/editor\/basicGeometry\//i.test(object?.meshPath || '');
    if (!primitive || !Number.isInteger(slotIndex) || slotIndex <= 0
        || slotIndex >= (object.materialSlots?.length || 0)) return false;
    if (windowRef.isViewportModalTransformActive?.()) return false;
    const before = {
        slots: [...object.materialSlots], names: [...(object.materialSlotNames || [])],
        uuids: [...(object.materialUUIDs || [])], active: object.activeMaterialSlotIndex || 0,
        data: object.editableMesh ? JSON.parse(JSON.stringify(object.editableMesh)) : null,
        materials: Array.isArray(object.mesh.material) ? [...object.mesh.material] : [object.mesh.material],
        groups: object.mesh.geometry.groups.map(group => ({ ...group }))
    };
    const remap = index => index >= slotIndex ? index - 1 : index;
    const after = { ...before, slots: [...before.slots], names: [...before.names], uuids: [...before.uuids],
        materials: [...before.materials], active: remap(before.active),
        data: before.data ? JSON.parse(JSON.stringify(before.data)) : null,
        groups: before.groups.map(group => ({ ...group, materialIndex: remap(group.materialIndex) })) };
    for (const array of [after.slots, after.names, after.uuids, after.materials]) array.splice(slotIndex, 1);
    after.data?.faces.forEach(face => { face.materialIndex = remap(face.materialIndex || 0); });
    function apply(snapshot) {
        object.materialSlots = [...snapshot.slots]; object.materialSlotNames = [...snapshot.names];
        object.materialUUIDs = [...snapshot.uuids]; object.activeMaterialSlotIndex = snapshot.active;
        object.mesh.material = [...snapshot.materials];
        object.mesh.userData.__EDGESlotMap = snapshot.materials.map((_, index) => index);
        if (snapshot.data) {
            object.editableMesh = JSON.parse(JSON.stringify(snapshot.data));
        }
        // Only the slot assignment changes; retain the vertex buffers and overlay.
        object.mesh.geometry.clearGroups();
        snapshot.groups.forEach(group => object.mesh.geometry.addGroup(group.start, group.count, group.materialIndex));
        const engine = windowRef.engineRef;
        engine?._applyNodeRenderPriorityFromMaterials?.(object.mesh);
        engine?._applyNodeShadowStateFromMaterials?.(object.mesh);
        windowRef.refreshInspector?.(); windowRef.markSceneDirty?.();
    }
    const command = { name: 'Remove Material Slot', execute: () => apply(after), undo: () => apply(before) };
    if (windowRef.historyRef?.execute) windowRef.historyRef.execute(command); else command.execute();
    return true;
}
