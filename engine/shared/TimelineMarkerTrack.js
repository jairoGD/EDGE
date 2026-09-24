export function normalizeTimelineMarkers(markers) {
    if (!Array.isArray(markers)) return [];
    return markers.filter((marker) => marker && typeof marker === 'object')
        .map((marker) => ({
            id: String(marker.id || '').trim(),
            frame: Math.max(0, Math.round(Number(marker.frame) || 0)),
            name: String(marker.name || '').trim()
        }))
        .filter((marker) => marker.id)
        .sort((a, b) => a.frame - b.frame);
}
