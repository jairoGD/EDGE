import * as THREE from 'three';
import { buildEditableGeometry, createEditableMeshFromGeometry } from '../../core/mesh/EditableMesh.js?v=10';
import { editableSeamKey, pruneEditableSeams } from '../../core/mesh/EditableMeshSeams.js?v=1';
import { syncEditableMeshMaterialSlots } from '../../core/mesh/EditableMeshMaterials.js?v=2';

export function canMergePrimitiveObjects(engine, objects) {
    return !!engine && !engine.isPlaying && objects.length >= 2 && objects.every(object =>
        engine.gameObjects.includes(object) && object.mesh?.isMesh && object.mesh.userData.isPrimitive === true
        && object.mesh.geometry?.getAttribute('position') && !object._isMeshLoading);
}

function captureMesh(object) {
    return {
        data: object.editableMesh,
        geometry: object.mesh.geometry,
        materials: object.mesh.material,
        slotMap: object.mesh.userData.__EDGESlotMap,
        slots: [...(object.materialSlots || [])],
        names: [...(object.materialSlotNames || [])],
        uuids: [...(object.materialUUIDs || [])],
        materialPath: object.materialPath,
        activeSlot: object.activeMaterialSlotIndex
    };
}

function createMergedMesh(target, objects, targetMatrix) {
    const data = { sourcePath: target.meshPath, vertices: [], faces: [], seams: [] };
    const slots = [], names = [], uuids = [], materials = [];
    const slotByMaterial = new Map();
    const inverse = targetMatrix.clone().invert();
    let activeSlot = 0;
    for (const object of [target, ...objects.filter(object => object !== target)]) {
        const mesh = object.mesh;
        const source = object.editableMesh?.sourcePath === object.meshPath && object.editableMesh?.faces?.length
            ? object.editableMesh : createEditableMeshFromGeometry(mesh.geometry);
        if (!source?.faces.length) return null;
        mesh.updateWorldMatrix(true, false);
        const relative = object === target ? new THREE.Matrix4() : inverse.clone().multiply(mesh.matrixWorld);
        const mirrored = relative.determinant() < 0;
        const offset = data.vertices.length;
        const materialList = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const sourceSlotMap = new Map();
        function resolveSlot(index) {
            if (sourceSlotMap.has(index)) return sourceSlotMap.get(index);
            const local = mesh.userData.__EDGESlotMap?.indexOf(index) ?? index;
            const material = materialList[local] || materialList[0];
            const storedPath = object.materialSlots?.[index] ?? (
                index === 0 && !object.materialSlots?.length ? object.materialPath : null);
            const path = storedPath || material?.userData?.assetPath || null;
            const uuid = object.materialUUIDs?.[index] || material?.userData?.assetUUID || null;
            const key = path ? path.replace(/\\/g, '/') : uuid ? `uuid:${uuid}` : null;
            if (!slotByMaterial.has(key)) {
                slotByMaterial.set(key, slots.length);
                slots.push(path);
                names.push(object.materialSlotNames?.[index] || material?.name || path?.split('/').at(-1) || 'DefaultMaterial');
                uuids.push(uuid);
                materials.push(material);
            }
            const slot = slotByMaterial.get(key);
            sourceSlotMap.set(index, slot);
            return slot;
        }
        for (const vertex of source.vertices) data.vertices.push(new THREE.Vector3(...vertex).applyMatrix4(relative).toArray());
        for (const face of source.faces) {
            const vertices = face.vertices.map(id => id + offset);
            const uvs = face.uvs.map(uv => [...uv]);
            if (mirrored) {
                vertices.reverse();
                uvs.reverse();
            }
            const index = face.materialIndex || 0;
            const materialIndex = resolveSlot(index);
            if (object === target && index === target.activeMaterialSlotIndex) activeSlot = materialIndex;
            data.faces.push({ ...face, vertices, uvs, materialIndex });
        }
        for (const seam of source.seams || []) {
            const [a,b] = seam.split(':').map(Number);
            data.seams.push(editableSeamKey(a + offset, b + offset));
        }
    }
    pruneEditableSeams(data);
    return { data, materials, slots, names, uuids, materialPath: slots[0], activeSlot };
}

function captureParent(object) {
    return {
        object, parent: object.parent, boneName: object.parentBoneName,
        position: object.mesh.position.clone(), quaternion: object.mesh.quaternion.clone(), scale: object.mesh.scale.clone()
    };
}

export function createMergePrimitiveObjectsCommand(engine, objects, onChange) {
    if (!canMergePrimitiveObjects(engine, objects)) return null;
    const target = objects.at(-1);
    target.mesh.updateWorldMatrix(true, false);
    const targetMatrix = target.mesh.matrixWorld.clone();
    if (targetMatrix.determinant() === 0) return null;
    const before = captureMesh(target);
    const merged = createMergedMesh(target, objects, targetMatrix);
    if (!merged) return null;
    const removed = objects.slice(0, -1).map(object => ({ ...captureParent(object), index: engine.gameObjects.indexOf(object) }))
        .sort((a,b) => a.index - b.index);
    const sources = new Set(removed.map(entry => entry.object));
    const moved = engine.gameObjects.filter(object => !sources.has(object) && sources.has(object.parent))
        .map(captureParent);

    function restoreParent(entry) {
        const { object, parent, boneName, position, quaternion, scale } = entry;
        object.mesh.position.copy(position);
        object.mesh.quaternion.copy(quaternion);
        object.mesh.scale.copy(scale);
        object.parentBoneName = boneName;
        engine.reparentGameObject(object, parent, { keepWorldTransform: false });
    }

    function apply(state) {
        const mesh = target.mesh, previousGeometry = mesh.geometry;
        target.editableMesh = state.data;
        target.materialSlots = [...state.slots];
        target.materialSlotNames = [...state.names];
        target.materialUUIDs = [...state.uuids];
        target.materialPath = state.materialPath;
        target.activeMaterialSlotIndex = state.activeSlot;
        mesh.geometry = state.geometry;
        mesh.material = Array.isArray(state.materials) ? [...state.materials] : state.materials;
        if (state.slotMap) mesh.userData.__EDGESlotMap = [...state.slotMap];
        else delete mesh.userData.__EDGESlotMap;
        if (previousGeometry !== state.geometry) previousGeometry.dispose();
        if (state !== before) syncEditableMeshMaterialSlots(target);
        engine._applyNodeRenderPriorityFromMaterials?.(mesh);
        engine._applyNodeShadowStateFromMaterials?.(mesh);
        engine._ensureMaterialFaceOrientationRenderBinding?.(mesh);
        engine._ensureShaderGraphObjectInfoRenderBinding?.(mesh);
        if (engine.physicsWorld && target.physicsType !== 'NONE') target.initPhysicsBody?.(engine);
        target.gpuInstancer?.requestRebuild?.('mesh-merge');
    }

    return {
        name: 'Merge Objects',
        execute() {
            for (const { object, parent } of moved) {
                let next = parent;
                while (sources.has(next)) next = next.parent;
                object.parentBoneName = null;
                engine.reparentGameObject(object, next || null, { keepWorldTransform: true });
            }
            const data = structuredClone(merged.data);
            if (moved.some(entry => entry.object === target)) {
                target.mesh.updateWorldMatrix(true, false);
                // Preserve the exact joined surface even if reparenting had to
                // decompose the world transform into position, rotation and scale.
                const correction = target.mesh.matrixWorld.clone().invert().multiply(targetMatrix);
                data.vertices = data.vertices.map(point => new THREE.Vector3(...point).applyMatrix4(correction).toArray());
            }
            apply({ ...merged, data, geometry: buildEditableGeometry(data) });
            for (const { object } of removed) engine.removeGameObject(object);
            onChange?.([target.uuid]);
        },
        undo() {
            for (const { object, index } of removed) engine.addGameObject(object, { loadMesh: false, index });
            for (const entry of removed) restoreParent(entry);
            for (const entry of moved) restoreParent(entry);
            apply(before);
            onChange?.(objects.map(object => object.uuid));
        }
    };
}
