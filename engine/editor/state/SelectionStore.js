const selectedObjectUUIDs = [];

function normalizeSelectionUUIDs(uuids = []) {
    if (!Array.isArray(uuids)) return [];

    const normalized = [];
    const seen = new Set();

    uuids.forEach((uuid) => {
        if (typeof uuid !== 'string' || !uuid || seen.has(uuid)) return;
        seen.add(uuid);
        normalized.push(uuid);
    });

    return normalized;
}

export function getSelectedObjectUUIDs() {
    return selectedObjectUUIDs;
}

export function replaceSelectedObjectUUIDs(uuids = []) {
    const nextSelection = normalizeSelectionUUIDs(uuids);
    selectedObjectUUIDs.splice(0, selectedObjectUUIDs.length, ...nextSelection);
    return selectedObjectUUIDs;
}

export function clearSelectedObjectUUIDs() {
    selectedObjectUUIDs.length = 0;
    return selectedObjectUUIDs;
}

export function isSelectedObjectUUID(uuid) {
    return typeof uuid === 'string' && selectedObjectUUIDs.includes(uuid);
}

export function addSelectedObjectUUID(uuid) {
    if (typeof uuid !== 'string' || !uuid || selectedObjectUUIDs.includes(uuid)) {
        return selectedObjectUUIDs;
    }
    selectedObjectUUIDs.push(uuid);
    return selectedObjectUUIDs;
}

export function removeSelectedObjectUUID(uuid) {
    const index = selectedObjectUUIDs.indexOf(uuid);
    if (index > -1) selectedObjectUUIDs.splice(index, 1);
    return selectedObjectUUIDs;
}

export function toggleSelectedObjectUUID(uuid) {
    if (isSelectedObjectUUID(uuid)) {
        removeSelectedObjectUUID(uuid);
        return false;
    }

    addSelectedObjectUUID(uuid);
    return true;
}

export function getSingleSelectedObjectUUID() {
    return selectedObjectUUIDs.length === 1 ? selectedObjectUUIDs[0] : null;
}

export function hasSelectedObjectUUIDs() {
    return selectedObjectUUIDs.length > 0;
}
