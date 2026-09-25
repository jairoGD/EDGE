const AXES = new Set(['X', 'Y', 'Z', '-X', '-Y', '-Z']);

function createId() {
    if (globalThis.crypto?.randomUUID) return `damped-track-${globalThis.crypto.randomUUID()}`;
    return `damped-track-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function normalizeEditorBoneDampedTrackSettings(value = {}, fallbackBoneName = '') {
    const source = value && typeof value === 'object' ? value : {};
    const influence = Number(source.influence);
    return {
        id: String(source.id || createId()),
        boneName: String(source.boneName || fallbackBoneName || '').trim(),
        enabled: source.enabled !== false,
        direction: source.direction === 'targetFollowsOwner' ? 'targetFollowsOwner' : 'ownerFollowsTarget',
        targetObjectId: String(source.targetObjectId || '').trim(),
        targetObjectName: String(source.targetObjectName || '').trim(),
        targetBoneName: String(source.targetBoneName || '').trim(),
        trackAxis: AXES.has(source.trackAxis) ? source.trackAxis : 'Y',
        influence: Number.isFinite(influence) ? Math.max(0, Math.min(1, influence)) : 1
    };
}

export function normalizeEditorBoneDampedTrackSettingsList(value) {
    if (!Array.isArray(value)) return [];
    const ids = new Set();
    return value.map((entry) => normalizeEditorBoneDampedTrackSettings(entry))
        .filter((entry) => entry.boneName)
        .map((entry) => {
            while (ids.has(entry.id)) entry.id = createId();
            ids.add(entry.id);
            return entry;
        });
}

export function findEditorBoneDampedTrackSettings(owner, id) {
    return normalizeEditorBoneDampedTrackSettingsList(owner?.editorBoneDampedTrack)
        .find((entry) => entry.id === String(id || '')) || null;
}

export function getEditorBoneDampedTrackSettings(owner, boneName) {
    return normalizeEditorBoneDampedTrackSettingsList(owner?.editorBoneDampedTrack)
        .filter((entry) => entry.boneName === String(boneName || ''));
}

export function addEditorBoneDampedTrackSettings(owner, boneName, patch = {}) {
    if (!owner || !String(boneName || '').trim()) return null;
    const list = normalizeEditorBoneDampedTrackSettingsList(owner.editorBoneDampedTrack);
    const next = normalizeEditorBoneDampedTrackSettings({ ...patch, id: patch.id || createId(), boneName }, boneName);
    list.push(next);
    owner.editorBoneDampedTrack = list;
    return next;
}

export function updateEditorBoneDampedTrackSettings(owner, id, patch = {}) {
    if (!owner || !id) return null;
    const list = normalizeEditorBoneDampedTrackSettingsList(owner.editorBoneDampedTrack);
    const index = list.findIndex((entry) => entry.id === String(id));
    if (index < 0) return null;
    list[index] = normalizeEditorBoneDampedTrackSettings({ ...list[index], ...patch, id }, list[index].boneName);
    owner.editorBoneDampedTrack = list;
    return list[index];
}

export function removeEditorBoneDampedTrackSettings(owner, id) {
    if (!owner || !id) return false;
    const list = normalizeEditorBoneDampedTrackSettingsList(owner.editorBoneDampedTrack);
    const next = list.filter((entry) => entry.id !== String(id));
    if (next.length === list.length) return false;
    owner.editorBoneDampedTrack = next;
    return true;
}
