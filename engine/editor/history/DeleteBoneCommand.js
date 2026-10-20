function parseVirtualBoneId(uuid) {
    if (typeof uuid !== 'string' || !uuid.includes('_node_')) return null;
    const parts = uuid.split('_node_');
    return { ownerUuid: parts[0], boneName: parts.slice(1).join('_node_') };
}

function cloneTransform(node) {
    return {
        position: node.position?.clone?.(),
        quaternion: node.quaternion?.clone?.(),
        scale: node.scale?.clone?.()
    };
}

function restoreTransform(node, transform) {
    if (transform.position && node.position?.copy) node.position.copy(transform.position);
    if (transform.quaternion && node.quaternion?.copy) node.quaternion.copy(transform.quaternion);
    if (transform.scale && node.scale?.copy) node.scale.copy(transform.scale);
    node.updateMatrix?.();
}

function refreshEditor(owner) {
    owner?.mesh?.updateMatrixWorld?.(true);
    const windowRef = globalThis.window;
    windowRef?.refreshEditorBoneHelpers?.();
    windowRef?.refreshOutliner?.();
    windowRef?.refreshInspector?.();
    windowRef?.updateGizmoVisibility?.();
}

function replaceChildrenAtIndex(parent, child, index) {
    if (!parent || !child) return;
    parent.add?.(child);
    if (!Array.isArray(parent.children)) return;
    const currentIndex = parent.children.indexOf(child);
    if (currentIndex >= 0) parent.children.splice(currentIndex, 1);
    parent.children.splice(Math.max(0, Math.min(index, parent.children.length)), 0, child);
    child.parent = parent;
}

function remapSkinIndexAttribute(attribute, deletedIndex, replacementIndex) {
    if (!attribute?.array || !Number.isInteger(deletedIndex)) return;
    const array = attribute.array;
    for (let index = 0; index < array.length; index += 1) {
        const value = Number(array[index]);
        if (value === deletedIndex) array[index] = replacementIndex;
        else if (value > deletedIndex) array[index] = value - 1;
    }
    attribute.needsUpdate = true;
}

function rebuildSkeletonGpuData(skeleton) {
    if (!skeleton) return;
    const boneTexture = skeleton.boneTexture;
    if (boneTexture) boneTexture.dispose?.();
    skeleton.boneTexture = null;
    skeleton.init?.();
    skeleton.update?.();
}

function boneHasWeightedVertices(record, bone) {
    const boneIndex = record?.bones?.indexOf?.(bone) ?? -1;
    if (boneIndex < 0) return false;
    return (Array.isArray(record.usages) ? record.usages : []).some(({ skinIndex, skinWeight }) => {
        const indices = skinIndex?.array;
        const weights = skinWeight?.array;
        if (!indices) return false;
        for (let index = 0; index < indices.length; index += 1) {
            if (Number(indices[index]) !== boneIndex) continue;
            if (!weights || Math.abs(Number(weights[index]) || 0) > 1e-8) return true;
        }
        return false;
    });
}

export class DeleteBoneCommand {
    constructor(engine, boneUUID) {
        this.engine = engine;
        this.boneUUID = boneUUID;
        this.snapshot = null;
    }

    _capture() {
        const parsed = parseVirtualBoneId(this.boneUUID);
        const owner = parsed && this.engine?.gameObjects?.find?.((entry) => entry.uuid === parsed.ownerUuid);
        if (!owner?.mesh) return null;
        let bone = null;
        owner.mesh.traverse?.((node) => {
            if (!bone && node?.isBone === true && node.name === parsed.boneName) bone = node;
        });
        if (!bone?.parent) return null;

        owner.mesh.updateMatrixWorld?.(true);
        const skeletonRecords = new Map();
        owner.mesh.traverse?.((node) => {
            const skeleton = node?.isSkinnedMesh ? node.skeleton : null;
            if (!skeleton || !Array.isArray(skeleton.bones) || !skeleton.bones.includes(bone)) return;
            if (!skeletonRecords.has(skeleton)) {
                skeletonRecords.set(skeleton, {
                    skeleton,
                    bones: [...skeleton.bones],
                    boneInverses: Array.isArray(skeleton.boneInverses) ? [...skeleton.boneInverses] : [],
                    attributes: new Map(),
                    usages: new Map()
                });
            }
            const attribute = node.geometry?.getAttribute?.('skinIndex') || node.geometry?.attributes?.skinIndex;
            const weightAttribute = node.geometry?.getAttribute?.('skinWeight') || node.geometry?.attributes?.skinWeight;
            const record = skeletonRecords.get(skeleton);
            if (attribute?.array && !record.attributes.has(attribute)) {
                record.attributes.set(attribute, attribute.array.slice());
            }
            if (attribute?.array && !record.usages.has(attribute)) {
                record.usages.set(attribute, { skinIndex: attribute, skinWeight: weightAttribute || null });
            }
        });

        return {
            owner,
            bone,
            parent: bone.parent,
            parentIndex: Array.isArray(bone.parent.children) ? bone.parent.children.indexOf(bone) : -1,
            children: (Array.isArray(bone.children) ? [...bone.children] : []).map((child) => ({
                child,
                transform: cloneTransform(child)
            })),
            skeletons: Array.from(skeletonRecords.values(), (record) => ({
                ...record,
                attributes: Array.from(record.attributes, ([attribute, array]) => ({ attribute, array })),
                usages: Array.from(record.usages.values())
            })),
            boneShapeOverrides: Array.isArray(owner.boneShapeOverrides)
                ? owner.boneShapeOverrides.map((entry) => ({ ...entry }))
                : [],
            virtualBones: Array.isArray(owner.virtualBones)
                ? owner.virtualBones.map((entry) => ({ ...entry }))
                : [],
            editorHiddenBones: Array.isArray(owner.editorHiddenBones) ? [...owner.editorHiddenBones] : []
        };
    }

    canExecute() {
        if (!this.snapshot) this.snapshot = this._capture();
        const state = this.snapshot;
        if (!state?.bone?.parent) {
            return { ok: false, reason: 'The selected bone is no longer part of this armature.' };
        }
        if (Array.isArray(state.bone.children) && state.bone.children.length > 0) {
            return { ok: false, reason: `Cannot delete ${state.bone.name}: it still supports child bones or attached objects.` };
        }
        if (state.skeletons.some((record) => boneHasWeightedVertices(record, state.bone))) {
            return { ok: false, reason: `Cannot delete ${state.bone.name}: it has non-zero skin weights.` };
        }
        if (Array.isArray(state.owner.bonePhysics)
            && state.owner.bonePhysics.some((entry) => entry?.boneName === state.bone.name && entry.active !== false)) {
            return { ok: false, reason: `Cannot delete ${state.bone.name}: Bone Physics is using it.` };
        }
        if (Array.isArray(this.engine?.gameObjects)
            && this.engine.gameObjects.some((object) => (
                object?.parent === state.owner && object.parentBoneName === state.bone.name
            ))) {
            return { ok: false, reason: `Cannot delete ${state.bone.name}: an object is attached to it.` };
        }
        return { ok: true, reason: '' };
    }

    execute() {
        const validation = this.canExecute();
        if (!validation.ok) {
            this.didDelete = false;
            this.blockedReason = validation.reason;
            return false;
        }
        const state = this.snapshot;

        state.owner.mesh.updateMatrixWorld?.(true);
        state.children.forEach(({ child }) => {
            if (child.parent !== state.bone) return;
            if (typeof state.parent.attach === 'function') state.parent.attach(child);
            else state.parent.add?.(child);
        });
        state.parent.remove?.(state.bone);

        state.skeletons.forEach((record) => {
            const deletedIndex = record.bones.indexOf(state.bone);
            if (deletedIndex < 0) return;
            const remainingBones = record.bones.filter((bone) => bone !== state.bone);
            const parentOldIndex = record.bones.indexOf(state.parent);
            const replacementIndex = remainingBones.length === 0
                ? 0
                : (parentOldIndex < 0 ? 0 : parentOldIndex - (parentOldIndex > deletedIndex ? 1 : 0));
            record.skeleton.bones = remainingBones;
            record.skeleton.boneInverses = record.boneInverses.filter((_inverse, index) => index !== deletedIndex);
            record.attributes.forEach(({ attribute }) => remapSkinIndexAttribute(attribute, deletedIndex, replacementIndex));
            rebuildSkeletonGpuData(record.skeleton);
        });

        state.owner.boneShapeOverrides = state.boneShapeOverrides.filter((entry) => entry?.boneName !== state.bone.name);
        state.owner.virtualBones = state.virtualBones.filter((entry) => entry.id !== state.bone.userData?.edgeVirtualBoneId);
        state.owner.editorHiddenBones = state.editorHiddenBones.filter((name) => name !== state.bone.name);
        this.didDelete = true;
        this.blockedReason = '';
        refreshEditor(state.owner);
        return true;
    }

    undo() {
        const state = this.snapshot;
        if (!state || this.didDelete !== true) return;
        replaceChildrenAtIndex(state.parent, state.bone, state.parentIndex);
        state.children.forEach(({ child, transform }) => {
            state.bone.add?.(child);
            restoreTransform(child, transform);
        });
        state.skeletons.forEach((record) => {
            record.skeleton.bones = [...record.bones];
            record.skeleton.boneInverses = [...record.boneInverses];
            rebuildSkeletonGpuData(record.skeleton);
        });
        state.skeletons.forEach((record) => {
            record.attributes.forEach(({ attribute, array }) => {
                attribute.array.set(array);
                attribute.needsUpdate = true;
            });
        });
        state.owner.boneShapeOverrides = state.boneShapeOverrides.map((entry) => ({ ...entry }));
        state.owner.virtualBones = state.virtualBones.map((entry) => ({ ...entry }));
        state.owner.editorHiddenBones = [...state.editorHiddenBones];
        this.didDelete = false;
        refreshEditor(state.owner);
    }
}
