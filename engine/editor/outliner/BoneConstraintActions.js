import { getOrderedBoneConstraints } from '../../shared/BoneConstraintOrder.js?v=1';
import { addEditorBoneChildOfSettings } from '../../shared/EditorBoneChildOf.js?v=5';
import { addEditorBoneDampedTrackSettings } from '../../shared/EditorBoneDampedTrack.js?v=1';

const FIELDS = ['editorBoneIK', 'editorBoneChildOf', 'editorBoneDampedTrack', 'bonePhysics', 'editorBoneConstraintOrder'];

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
        label: ({ inverseKinematics: 'Inverse Kinematics', childOf: 'Child Of', dampedTrack: 'Damped Track', bonePhysics: 'Bone Physics' })[entry.type]
    }));
}

function snapshot(owner) {
    return Object.fromEntries(FIELDS.map((field) => [field, clone(owner[field])]));
}

function restore(owner, state) {
    FIELDS.forEach((field) => {
        if (state[field] === undefined) delete owner[field];
        else owner[field] = clone(state[field]);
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
    } else return false;

    owner.editorBoneConstraintOrder ||= {};
    owner.editorBoneConstraintOrder[boneName] = [...originalOrder.filter((id) => id !== copiedId), copiedId];
    return true;
}

function clearConstraints({ owner, boneName }) {
    let changed = false;
    for (const field of FIELDS.slice(0, 4)) {
        const list = owner[field];
        if (!Array.isArray(list)) continue;
        const remaining = list.filter((item) => item.boneName !== boneName);
        if (remaining.length === list.length) continue;
        owner[field] = remaining;
        changed = true;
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
