import * as THREE from 'three';
const clone = value => JSON.parse(JSON.stringify(value));

export function createMeshEditMaterialTool({ windowRef, getState, applyData }) {
    return function setSelectionMaterial(event) {
        const state = getState(), object = state.object;
        if (!object || state.mode !== 'face' || !state.selection.size) return false;
        const selected = [...state.selection];
        const point = { x: event?.clientX ?? state.lastPointer?.x ?? 0, y: event?.clientY ?? state.lastPointer?.y ?? 0 };
        const anchor = { contains: () => false, getBoundingClientRect: () => ({ left: point.x, right: point.x,
            top: point.y, bottom: point.y, width: 0, height: 0 }) };
        windowRef.uiShowMaterialPicker?.(object.uuid, -1, anchor, { onSelect: async path => {
            const engine = windowRef.engineRef;
            let material;
            try { material = path ? await engine.loadMaterial(path, object) : new THREE.MeshStandardMaterial({ color: 0xcccccc }); }
            catch (error) { windowRef.showToast?.('Could not load material.'); console.error(error); return; }
            if (path && !material) { windowRef.showToast?.('Could not load material.'); return; }
            if (getState().object !== object) return;
            engine.managedMaterials?.add(material);
            const before = { data: clone(object.editableMesh), slots: [...(object.materialSlots || [])],
                names: [...(object.materialSlotNames || [])], uuids: [...(object.materialUUIDs || [])],
                materials: Array.isArray(object.mesh.material) ? [...object.mesh.material] : [object.mesh.material] };
            const after = { data: clone(before.data), slots: [...before.slots], names: [...before.names],
                uuids: [...before.uuids], materials: [...before.materials] };
            if (!after.slots.length) after.slots.push(object.materialPath || null);
            const slot = after.slots.length;
            after.slots.push(path);
            while (after.names.length < slot) after.names.push('DefaultMaterial');
            after.names[slot] = path?.split('/').at(-1) || 'DefaultMaterial';
            while (after.uuids.length < slot) after.uuids.push(null);
            after.uuids[slot] = material?.userData?.assetUUID || null;
            while (after.materials.length < slot) after.materials.push(before.materials[0]);
            after.materials[slot] = material;
            for (const id of selected) if (after.data.faces[id]) after.data.faces[id].materialIndex = slot;
            function apply(snapshot) {
                object.materialSlots = [...snapshot.slots]; object.materialSlotNames = [...snapshot.names];
                object.materialUUIDs = [...snapshot.uuids]; object.mesh.material = [...snapshot.materials];
                applyData(snapshot.data, object);
                engine._applyNodeRenderPriorityFromMaterials?.(object.mesh);
                engine._applyNodeShadowStateFromMaterials?.(object.mesh);
                engine._ensureMaterialFaceOrientationRenderBinding?.(object.mesh);
                engine._ensureShaderGraphObjectInfoRenderBinding?.(object.mesh);
                windowRef.refreshInspector?.();
            }
            const command = { name: 'Set Face Material', execute: () => apply(after), undo: () => apply(before) };
            if (windowRef.historyRef?.execute) windowRef.historyRef.execute(command); else command.execute();
        } });
        return true;
    };
}
