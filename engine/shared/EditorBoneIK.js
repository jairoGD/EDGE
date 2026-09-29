const MAX_IK_PARENT_DEPTH = 32;

function clampInteger(value, fallback, min, max) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return fallback;
    return Math.min(max, Math.max(min, Math.round(numeric)));
}

function normalizeStoredVector(value) {
    if (!value || typeof value !== 'object') return null;
    const x = Number(value.x);
    const y = Number(value.y);
    const z = Number(value.z);
    if (![x, y, z].every(Number.isFinite)) return null;
    return { x, y, z };
}

function normalizeStoredQuaternion(value) {
    if (!value || typeof value !== 'object') return null;
    const x = Number(value.x);
    const y = Number(value.y);
    const z = Number(value.z);
    const w = Number(value.w);
    if (![x, y, z, w].every(Number.isFinite)) return null;
    const length = Math.hypot(x, y, z, w);
    if (length < 1e-12) return null;
    return { x: x / length, y: y / length, z: z / length, w: w / length };
}

function normalizePoleOffset(value) {
    const normalized = normalizeStoredVector(value);
    return normalized || { x: 0, y: 0, z: 0.45 };
}

function normalizePoleAngle(value) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return 0;
    return ((numeric + 180) % 360 + 360) % 360 - 180;
}

function normalizeTargetHandleSize(value) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return 1;
    return Math.min(5, Math.max(0.1, numeric));
}

export function normalizeEditorBoneIKSettings(value = {}, fallbackBoneName = '') {
    const source = value && typeof value === 'object' ? value : {};
    return {
        boneName: String(source.boneName || fallbackBoneName || '').trim(),
        enabled: source.enabled === true,
        parentDepth: clampInteger(source.parentDepth, 2, 1, MAX_IK_PARENT_DEPTH),
        referenceBoneName: String(source.referenceBoneName || '').trim(),
        poleOffset: normalizePoleOffset(source.poleOffset),
        poleAngle: normalizePoleAngle(source.poleAngle),
        targetHandleSize: normalizeTargetHandleSize(source.targetHandleSize),
        preserveRootRoll: source.preserveRootRoll !== false,
        isolateRootRoll: source.isolateRootRoll === true,
        targetHidden: source.targetHidden === true,
        poleHidden: source.poleHidden === true,
        targetPosition: normalizeStoredVector(source.targetPosition),
        targetRotation: normalizeStoredQuaternion(source.targetRotation),
        polePosition: normalizeStoredVector(source.polePosition)
    };
}

export function normalizeEditorBoneIKSettingsList(value) {
    if (!Array.isArray(value)) return [];
    const byName = new Map();
    value.forEach((entry) => {
        const normalized = normalizeEditorBoneIKSettings(entry);
        if (normalized.boneName) byName.set(normalized.boneName, normalized);
    });
    return [...byName.values()];
}

export function findEditorBoneIKSettings(owner, boneName) {
    const name = String(boneName || '').trim();
    if (!owner || !name) return null;
    return normalizeEditorBoneIKSettingsList(owner.editorBoneIK)
        .find((entry) => entry.boneName === name) || null;
}

export function findEditorBoneIKRootBoneName(owner, boneName) {
    const name = String(boneName || '').trim();
    if (!owner?.mesh || !name) return '';

    let bone = typeof owner.mesh.getObjectByName === 'function'
        ? owner.mesh.getObjectByName(name)
        : null;
    if (bone?.isBone !== true && typeof owner.mesh.traverse === 'function') {
        owner.mesh.traverse((candidate) => {
            if (!bone && candidate?.isBone === true && String(candidate.name || '') === name) bone = candidate;
        });
    }
    if (bone?.isBone !== true) return '';

    let root = bone;
    while (root.parent?.isBone === true) root = root.parent;
    return String(root.name || '').trim();
}

export function upsertEditorBoneIKSettings(owner, boneName, patch = {}) {
    const name = String(boneName || '').trim();
    if (!owner || !name) return null;
    const settings = normalizeEditorBoneIKSettingsList(owner.editorBoneIK);
    const index = settings.findIndex((entry) => entry.boneName === name);
    const current = index >= 0
        ? settings[index]
        : normalizeEditorBoneIKSettings({ boneName: name }, name);
    const merged = { ...current, ...patch, boneName: name };
    const isEnabling = patch?.enabled === true && current.enabled !== true;
    if (isEnabling && !String(merged.referenceBoneName || '').trim()) {
        merged.referenceBoneName = findEditorBoneIKRootBoneName(owner, name);
    }
    const next = normalizeEditorBoneIKSettings(merged, name);
    if (index >= 0) settings[index] = next;
    else settings.push(next);
    owner.editorBoneIK = settings;
    return next;
}

export function removeEditorBoneIKSettings(owner, boneName) {
    const name = String(boneName || '').trim();
    if (!owner || !name) return false;
    const settings = normalizeEditorBoneIKSettingsList(owner.editorBoneIK);
    const filtered = settings.filter((entry) => entry.boneName !== name);
    if (filtered.length === settings.length) return false;
    owner.editorBoneIK = filtered;
    return true;
}

export function collectEditorBoneIKChain(effectorBone, parentDepth = 2) {
    if (effectorBone?.isBone !== true) return [];
    const depth = clampInteger(parentDepth, 2, 1, MAX_IK_PARENT_DEPTH);
    const chainFromEffector = [effectorBone];
    let cursor = effectorBone;
    for (let level = 0; level < depth; level++) {
        const parent = cursor.parent;
        if (parent?.isBone !== true) break;
        chainFromEffector.push(parent);
        cursor = parent;
    }
    return chainFromEffector.reverse();
}
