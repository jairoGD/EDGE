function normalizeWidgetRef(ref) {
    const interfaceId = String(ref?.interfaceId || '').trim();
    const widgetId = String(ref?.widgetId || '').trim();
    return interfaceId && widgetId ? { interfaceId, widgetId } : null;
}

export function getGUIOutlinerWidgetRefKey(ref) {
    const normalized = normalizeWidgetRef(ref);
    return normalized ? `${normalized.interfaceId}\u0000${normalized.widgetId}` : '';
}

function uniqueWidgetRefs(refs = []) {
    const seen = new Set();
    const unique = [];
    (Array.isArray(refs) ? refs : []).forEach((ref) => {
        const normalized = normalizeWidgetRef(ref);
        const key = getGUIOutlinerWidgetRefKey(normalized);
        if (!normalized || seen.has(key)) return;
        seen.add(key);
        unique.push(normalized);
    });
    return unique;
}

export function buildGUIOutlinerRangeSelection(
    visibleRefs,
    anchorRef,
    clickedRef,
    currentRefs = [],
    additive = false
) {
    const visible = uniqueWidgetRefs(visibleRefs);
    const normalizedClicked = normalizeWidgetRef(clickedRef);
    if (!normalizedClicked) return uniqueWidgetRefs(currentRefs);

    const anchorKey = getGUIOutlinerWidgetRefKey(anchorRef);
    const clickedKey = getGUIOutlinerWidgetRefKey(normalizedClicked);
    const anchorIndex = visible.findIndex((ref) => getGUIOutlinerWidgetRefKey(ref) === anchorKey);
    const clickedIndex = visible.findIndex((ref) => getGUIOutlinerWidgetRefKey(ref) === clickedKey);

    if (anchorIndex < 0 || clickedIndex < 0) return [normalizedClicked];

    const start = Math.min(anchorIndex, clickedIndex);
    const end = Math.max(anchorIndex, clickedIndex);
    const range = visible.slice(start, end + 1);
    return additive ? uniqueWidgetRefs([...currentRefs, ...range]) : range;
}
