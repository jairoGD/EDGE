export function normalizeCameraMarkers(markers) {
    if (!Array.isArray(markers)) return [];
    return markers.filter((marker) => marker && typeof marker === 'object')
        .map((marker) => ({
            id: String(marker.id || '').trim(),
            frame: Math.max(0, Math.round(Number(marker.frame) || 0)),
            cameraId: String(marker.cameraId || '').trim()
        }))
        .filter((marker) => marker.id && marker.cameraId)
        .sort((a, b) => a.frame - b.frame);
}

export function resolveCameraMarker(markers, frame) {
    const currentFrame = Number(frame);
    if (!Number.isFinite(currentFrame)) return null;
    let active = null;
    for (const marker of markers || []) {
        if (Number(marker.frame) <= currentFrame && (!active || Number(marker.frame) >= Number(active.frame))) {
            active = marker;
        }
    }
    return active;
}

export function resolveCameraMarkerObject(markers, frame, cameras) {
    const eligible = (markers || []).filter((marker) => cameras.some((camera) => camera.uuid === marker.cameraId));
    const marker = resolveCameraMarker(eligible, frame);
    return marker ? cameras.find((camera) => camera.uuid === marker.cameraId) || null : null;
}
