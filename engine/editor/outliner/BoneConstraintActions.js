import { getOrderedBoneConstraints } from '../../shared/BoneConstraintOrder.js?v=4';
import { addEditorBoneChildOfSettings } from '../../shared/EditorBoneChildOf.js?v=5';
import { addEditorBoneDampedTrackSettings } from '../../shared/EditorBoneDampedTrack.js?v=1';
import {
    applyBoneConstraintAnimatedProperty,
    readBoneConstraintAnimatedProperty
} from '../animation/BoneConstraintPropertyRegistry.js?v=9';

const FIELDS = ['editorBoneIK', 'editorBoneChildOf', 'editorBoneDampedTrack', 'bonePhysics', 'virtualBones', 'boneShapeOverrides', 'editorBoneConstraintOrder'];

const clone = (value) => value === undefined ? undefined : JSON.parse(JSON.stringify(value));

export function selectedBoneTargets(selectedObjects) {
    return (selectedObjects || []).filter((object) => (
        object?.isVirtual === true && object.type === 'Bone' && object.parent && object.mesh?.isBone === true
    )).map((object) => ({ owner: object.parent, boneName: String(object.name || '').trim(), uuid: object.uuid }))
        .filter((bone) => bone.boneName);
}

export function getCopyableBoneConstraints(owner, boneName) {
    return getOrderedBoneConstraints(owner, boneName).map((entry) => ({
        ...entry,
        label: ({ inverseKinematics: 'Inverse Kinematics', childOf: 'Child Of', dampedTrack: 'Damped Track', bonePhysics: 'Bone Physics', virtualBone: 'Virtual Bone' })[entry.type]
    }));
}

export function createSetBoneConstraintsEnabledCommand({ targets, enabled, windowRef, onChange = () => {} }) {
    const changes = (targets || []).flatMap((bone) => getOrderedBoneConstraints(bone.owner, bone.boneName)
        .filter((entry) => entry.type !== 'virtualBone')
        .map((entry) => {
            const target = {
                kind: 'bone-constraint', boneName: bone.boneName,
                constraintType: entry.type, constraintId: entry.id,
                property: entry.type === 'bonePhysics' ? 'active' : 'enabled'
            };
            const current = readBoneConstraintAnimatedProperty(bone.owner, target);
            return current.found && current.value !== enabled
                ? { bone, target, previous: current.value } : null;
        }).filter(Boolean));
    if (!changes.length) return null;

    const apply = (valueFor) => {
        const changedBones = new Set();
        for (const change of changes) {
            const value = valueFor(change);
            if (!applyBoneConstraintAnimatedProperty(change.bone.owner, change.target, value, { windowRef })) continue;
            changedBones.add(change.bone);
            if (change.target.constraintType === 'inverseKinematics' || change.target.constraintType === 'childOf') {
                windowRef?.uiActionEditorRecordConstraintEnabled?.(
                    change.bone.owner, change.target.constraintType,
                    change.target.constraintType === 'childOf' ? change.target.constraintId : change.bone.boneName,
                    value
                );
            }
        }
        if (changedBones.size) onChange([...changedBones]);
    };
    return {
        name: enabled ? 'Enable Bone Constraints' : 'Disable Bone Constraints',
        execute: () => apply(() => enabled),
        undo: () => apply((change) => change.previous)
    };
}

function snapshot(owner) {
    return {
        ...Object.fromEntries(FIELDS.map((field) => [field, clone(owner[field])])),
        attachedChildren: (owner.children || []).filter((child) => (
            child?.mesh?.position?.toArray && child.mesh.quaternion?.toArray && child.mesh.scale?.toArray
        )).map((child) => ({
            uuid: child.uuid,
            parentBoneName: child.parentBoneName || null,
            position: child.mesh.position.toArray(),
            quaternion: child.mesh.quaternion.toArray(),
            scale: child.mesh.scale.toArray()
        }))
    };
}

function restore(owner, state) {
    FIELDS.forEach((field) => {
        if (state[field] === undefined) delete owner[field];
        else owner[field] = clone(state[field]);
    });
    owner.syncVirtualBones?.();
    (state.attachedChildren || []).forEach((saved) => {
        const child = (owner.children || []).find((item) => item.uuid === saved.uuid);
        if (!child?.mesh) return;
        const parent = (saved.parentBoneName && owner.mesh?.getObjectByName?.(saved.parentBoneName)) || owner.mesh;
        if (!parent) return;
        parent.add(child.mesh);
        child.parentBoneName = saved.parentBoneName;
        child.mesh.position.fromArray(saved.position);
        child.mesh.quaternion.fromArray(saved.quaternion);
        child.mesh.scale.fromArray(saved.scale);
    });
}

function copyConstraint(source, entry, target) {
    const { owner, boneName } = target;
    const originalOrder = getOrderedBoneConstraints(owner, boneName).map((item) => item.id);
    let copiedId = entry.id;
    if (entry.type === 'inverseKinematics' || entry.type === 'bonePhysics') {
        const field = entry.type === 'inverseKinematics' ? 'editorBoneIK' : 'bonePhysics';
        const settings = source.owner[field]?.find((item) => item.boneName === source.boneName);
        if (!settings) return false;
        owner[field] = [...(owner[field] || []).filter((item) => item.boneName !== boneName),
            { ...clone(settings), boneName }];
        copiedId = `${entry.type}:${boneName}`;
    } else if (entry.type === 'childOf') {
        const settings = source.owner.editorBoneChildOf?.find((item) => item.id === entry.id);
        if (!settings) return false;
        const added = addEditorBoneChildOfSettings(owner, boneName, {
            ...clone(settings), id: undefined, inverseMatrix: null, inverseSpaceKey: ''
        });
        copiedId = added.id;
    } else if (entry.type === 'dampedTrack') {
        const settings = source.owner.editorBoneDampedTrack?.find((item) => item.id === entry.id);
        if (!settings) return false;
        copiedId = addEditorBoneDampedTrackSettings(owner, boneName, { ...clone(settings), id: undefined }).id;
    } else if (entry.type === 'virtualBone') {
        const sourceSettings = source.owner.captureVirtualBones?.()
            || source.owner.virtualBones || [];
        const settings = sourceSettings.find((item) => item.id === entry.id);
        if (!settings) return false;
        const added = owner.addVirtualBone?.(boneName);
        if (!added) return false;
        const transform = clone(settings);
        owner.virtualBones = owner.virtualBones.map((item) => item.id === added.id
            ? { ...item, position: transform.position, quaternion: transform.quaternion, scale: transform.scale }
            : item);
        const bone = owner.mesh?.getObjectByName?.(added.name);
        if (bone) {
            bone.position.set(transform.position.x, transform.position.y, transform.position.z);
            bone.quaternion.set(transform.quaternion.x, transform.quaternion.y, transform.quaternion.z, transform.quaternion.w);
            bone.scale.set(transform.scale.x, transform.scale.y, transform.scale.z);
        }
        const shape = source.owner.boneShapeOverrides?.find((item) => item.boneName === settings.name);
        if (shape) owner.boneShapeOverrides = owner.boneShapeOverrides.map((item) => item.boneName === added.name
            ? { ...clone(shape), boneName: added.name } : item);
        copiedId = added.id;
    } else return false;

    owner.editorBoneConstraintOrder ||= {};
    owner.editorBoneConstraintOrder[boneName] = [...originalOrder.filter((id) => id !== copiedId), copiedId];
    return true;
}

function clearConstraints({ owner, boneName }) {
    let changed = false;
    const removedVirtualNames = new Set((owner.virtualBones || [])
        .filter((item) => item.boneName === boneName).map((item) => item.name));
    for (const field of ['editorBoneIK', 'editorBoneChildOf', 'editorBoneDampedTrack', 'bonePhysics', 'virtualBones']) {
        const list = owner[field];
        if (!Array.isArray(list)) continue;
        const remaining = list.filter((item) => item.boneName !== boneName);
        if (remaining.length === list.length) continue;
        owner[field] = remaining;
        changed = true;
    }
    if (changed) owner.syncVirtualBones?.();
    if (removedVirtualNames.size) {
        owner.boneShapeOverrides = (owner.boneShapeOverrides || [])
            .filter((item) => !removedVirtualNames.has(item.boneName));
    }
    if (owner.editorBoneConstraintOrder?.[boneName]) {
        delete owner.editorBoneConstraintOrder[boneName];
        changed = true;
    }
    return changed;
}

export function createBoneConstraintCommand({ source = null, entry = null, targets, clear = false, onChange = () => {} }) {
    const bones = (targets || []).filter((target) => target?.owner && target.boneName);
    if (!bones.length || (!clear && (!source || !entry))) return null;
    const owners = [...new Set(bones.map((target) => target.owner))];
    const before = new Map(owners.map((owner) => [owner, snapshot(owner)]));
    let after = null;
    const changedBones = [];
    return {
        name: clear ? 'Clear Bone Constraints' : 'Copy Bone Constraint',
        execute() {
            if (after) {
                after.forEach((state, owner) => restore(owner, state));
            } else {
                bones.forEach((target) => {
                    if (clear ? clearConstraints(target) : copyConstraint(source, entry, target)) changedBones.push(target);
                });
                after = new Map(owners.map((owner) => [owner, snapshot(owner)]));
            }
            if (changedBones.length) onChange(changedBones);
        },
        undo() {
            before.forEach((state, owner) => restore(owner, state));
            if (changedBones.length) onChange(changedBones);
        }
    };
}
