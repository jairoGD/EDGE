import { normalizeEditorBoneIKSettingsList } from './EditorBoneIK.js?v=10';
import { normalizeEditorBoneChildOfSettingsList } from './EditorBoneChildOf.js?v=5';
import { normalizeEditorBoneDampedTrackSettingsList } from './EditorBoneDampedTrack.js?v=1';
import { normalizeBonePhysicsSettingsList } from '../core/BonePhysicsRuntime.js?v=7';

export function hasBoneConstraint(owner, boneName) {
    const name = String(boneName || '').trim();
    if (!owner || !name) return false;
    return ['editorBoneIK', 'editorBoneChildOf', 'editorBoneDampedTrack', 'bonePhysics', 'virtualBones']
        .some((field) => Array.isArray(owner[field])
            && owner[field].some((entry) => entry?.boneName === name));
}

export function getOrderedBoneConstraints(owner, boneName) {
    const name = String(boneName || '').trim();
    if (!owner || !name) return [];
    const entries = [];
    if (normalizeEditorBoneIKSettingsList(owner.editorBoneIK).some((item) => item.boneName === name)) {
        entries.push({ type: 'inverseKinematics', id: `inverseKinematics:${name}` });
    }
    normalizeEditorBoneChildOfSettingsList(owner.editorBoneChildOf)
        .filter((item) => item.boneName === name)
        .forEach((item) => entries.push({ type: 'childOf', id: item.id }));
    normalizeEditorBoneDampedTrackSettingsList(owner.editorBoneDampedTrack)
        .filter((item) => item.boneName === name)
        .forEach((item) => entries.push({ type: 'dampedTrack', id: item.id }));
    if (normalizeBonePhysicsSettingsList(owner.bonePhysics).some((item) => item.boneName === name)) {
        entries.push({ type: 'bonePhysics', id: `bonePhysics:${name}` });
    }
    (owner.virtualBones || []).filter((item) => item.boneName === name)
        .forEach((item) => entries.push({ type: 'virtualBone', id: item.id }));
    const saved = Array.isArray(owner.editorBoneConstraintOrder?.[name])
        ? owner.editorBoneConstraintOrder[name] : [];
    const index = new Map(saved.map((key, position) => [String(key), position]));
    return entries.map((entry, position) => ({ ...entry, position }))
        .sort((a, b) => (index.get(a.id) ?? (saved.length + a.position))
            - (index.get(b.id) ?? (saved.length + b.position)));
}

export function moveBoneConstraint(owner, boneName, type, id, direction) {
    const entries = getOrderedBoneConstraints(owner, boneName);
    const index = entries.findIndex((entry) => entry.type === type && entry.id === id);
    const next = index + direction;
    if (index < 0 || next < 0 || next >= entries.length) return false;
    [entries[index], entries[next]] = [entries[next], entries[index]];
    owner.editorBoneConstraintOrder ||= {};
    owner.editorBoneConstraintOrder[boneName] = entries.map((entry) => entry.id);
    return true;
}

export function boneConstraintRank(owner, boneName, type, id) {
    const rank = getOrderedBoneConstraints(owner, boneName)
        .findIndex((entry) => entry.type === type && entry.id === id);
    return rank < 0 ? Number.MAX_SAFE_INTEGER : rank;
}

// One pass per constraint family keeps the existing stateful solvers intact.
// Explicit card order supplies the precedence between those passes. When
// different bones request a cycle, retain the legacy order for that cycle.
export function getBoneConstraintPassOrder(owners) {
    const defaults = ['inverseKinematics', 'childOf', 'dampedTrack', 'bonePhysics'];
    const prerequisites = new Map(defaults.map((type) => [type, new Set()]));
    (owners || []).forEach((owner) => {
        Object.keys(owner?.editorBoneConstraintOrder || {}).forEach((boneName) => {
            const types = [...new Set(getOrderedBoneConstraints(owner, boneName)
                .map((entry) => entry.type).filter((type) => defaults.includes(type)))];
            for (let index = 1; index < types.length; index += 1) {
                if (types[index] !== types[index - 1]) prerequisites.get(types[index]).add(types[index - 1]);
            }
        });
    });
    const result = [];
    while (result.length < defaults.length) {
        const next = defaults.find((type) => !result.includes(type)
            && [...prerequisites.get(type)].every((dependency) => result.includes(dependency)));
        if (!next) break;
        result.push(next);
    }
    defaults.forEach((type) => { if (!result.includes(type)) result.push(type); });
    return result;
}
