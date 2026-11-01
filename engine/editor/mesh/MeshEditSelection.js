function pointInRect(point, rect) {
    return point && point.z >= -1 && point.z <= 1
        && point.x >= rect.left && point.x <= rect.right
        && point.y >= rect.top && point.y <= rect.bottom;
}

function segmentIntersectsRect(a, b, rect) {
    if (!a || !b || a.z < -1 || a.z > 1 || b.z < -1 || b.z > 1) return false;
    if (pointInRect(a, rect) || pointInRect(b, rect)) return true;
    let low = 0, high = 1;
    const dx = b.x - a.x, dy = b.y - a.y;
    for (const [p, q] of [
        [-dx, a.x - rect.left], [dx, rect.right - a.x],
        [-dy, a.y - rect.top], [dy, rect.bottom - a.y]
    ]) {
        if (p === 0) { if (q < 0) return false; continue; }
        const t = q / p;
        if (p < 0) low = Math.max(low, t);
        else high = Math.min(high, t);
        if (low > high) return false;
    }
    return true;
}

function pointInPolygon(point, polygon) {
    let inside = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const a = polygon[i], b = polygon[j];
        if ((a.y > point.y) !== (b.y > point.y)
            && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
}

export function collectMeshElementsInRect(mode, projectedVertices, edges, faces, rect) {
    if (mode === 'vertex') return projectedVertices.flatMap((point, index) => pointInRect(point, rect) ? [index] : []);
    if (mode === 'edge') return edges.flatMap(({ a, b }, index) =>
        segmentIntersectsRect(projectedVertices[a], projectedVertices[b], rect) ? [index] : []);
    if (mode !== 'face') return [];
    const corners = [
        { x: rect.left, y: rect.top }, { x: rect.right, y: rect.top },
        { x: rect.right, y: rect.bottom }, { x: rect.left, y: rect.bottom }
    ];
    return faces.flatMap((face, index) => {
        const polygon = face.vertices.map((id) => projectedVertices[id]);
        if (polygon.some((point) => !point || point.z < -1 || point.z > 1)) return [];
        if (polygon.some((point) => pointInRect(point, rect))
            || corners.some((point) => pointInPolygon(point, polygon))
            || polygon.some((point, edge) => segmentIntersectsRect(point, polygon[(edge + 1) % polygon.length], rect))) {
            return [index];
        }
        return [];
    });
}
