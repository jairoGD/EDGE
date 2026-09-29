function finiteNumber(value, fallback = 0) {
    const numeric = Number(value);
    return Number.isFinite(numeric) ? numeric : fallback;
}

function createConstraintId() {
    if (globalThis.crypto?.randomUUID) return `child-of-${globalThis.crypto.randomUUID()}`;
    return `child-of-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function normalizeMatrix(value) {
    if (!Array.isArray(value) || value.length !== 16) return null;
    const matrix = value.map(Number);
    return matrix.every(Number.isFinite) ? matrix : null;
}

export function normalizeEditorBoneChildOfSettings(value = {}, fallbackBoneName = '') {
    const source = value && typeof value === 'object' ? value : {};
    const direction = source.direction === 'targetFollowsOwner'
        ? 'targetFollowsOwner'
        : 'ownerFollowsTarget';
    const affect = ['auto', 'bone', 'ikTarget'].includes(String(source.affect || ''))
        ? String(source.affect)
        : 'auto';
    return {
        id: String(source.id || createConstraintId()),
        boneName: String(source.boneName || fallbackBoneName || '').trim(),
        enabled: source.enabled !== false,
        direction,
        affect,
        targetObjectId: String(source.targetObjectId || '').trim(),
        targetObjectName: String(source.targetObjectName || '').trim(),
        targetBoneName: String(source.targetBoneName || '').trim(),
        influence: Math.max(0, Math.min(1, finiteNumber(source.influence, 1))),
        inverseMatrix: normalizeMatrix(source.inverseMatrix),
        // Identifies the space `inverseMatrix` was captured in. A mismatch means
        // the driver, direction, affect or affected element changed, so the
        // stored offset cannot be reused and the constraint re-anchors instead
        // of applying a stale offset.
        inverseSpaceKey: String(source.inverseSpaceKey || '').trim()
    };
}

export function normalizeEditorBoneChildOfSettingsList(value) {
    if (!Array.isArray(value)) return [];
    const ids = new Set();
    const result = [];
    value.forEach((entry) => {
        const normalized = normalizeEditorBoneChildOfSettings(entry);
        if (!normalized.boneName) return;
        while (ids.has(normalized.id)) normalized.id = createConstraintId();
        ids.add(normalized.id);
        result.push(normalized);
    });
    return result;
}

export function findEditorBoneChildOfSettings(owner, constraintId) {
    const id = String(constraintId || '').trim();
    if (!owner || !id) return null;
    return normalizeEditorBoneChildOfSettingsList(owner.editorBoneChildOf)
        .find((entry) => entry.id === id) || null;
}

export function getEditorBoneChildOfSettings(owner, boneName) {
    const name = String(boneName || '').trim();
    if (!owner || !name) return [];
    return normalizeEditorBoneChildOfSettingsList(owner.editorBoneChildOf)
        .filter((entry) => entry.boneName === name);
}

export function addEditorBoneChildOfSettings(owner, boneName, patch = {}) {
    const name = String(boneName || '').trim();
    if (!owner || !name) return null;
    const settings = normalizeEditorBoneChildOfSettingsList(owner.editorBoneChildOf);
    const next = normalizeEditorBoneChildOfSettings({ ...patch, id: patch.id || createConstraintId(), boneName: name }, name);
    settings.push(next);
    owner.editorBoneChildOf = settings;
    return next;
}

export function updateEditorBoneChildOfSettings(owner, constraintId, patch = {}) {
    const id = String(constraintId || '').trim();
    if (!owner || !id) return null;
    const settings = normalizeEditorBoneChildOfSettingsList(owner.editorBoneChildOf);
    const index = settings.findIndex((entry) => entry.id === id);
    if (index < 0) return null;
    settings[index] = normalizeEditorBoneChildOfSettings({ ...settings[index], ...patch, id }, settings[index].boneName);
    owner.editorBoneChildOf = settings;
    return settings[index];
}

export function removeEditorBoneChildOfSettings(owner, constraintId) {
    const id = String(constraintId || '').trim();
    if (!owner || !id) return false;
    const settings = normalizeEditorBoneChildOfSettingsList(owner.editorBoneChildOf);
    const filtered = settings.filter((entry) => entry.id !== id);
    if (filtered.length === settings.length) return false;
    owner.editorBoneChildOf = filtered;
    return true;
}
