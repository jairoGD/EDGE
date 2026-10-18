function pointInsideRect(point, rect) {
    return point.x >= rect.left && point.x <= rect.right
        && point.y >= rect.top && point.y <= rect.bottom;
}

function segmentTouchesRect(start, end, rect) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    let enter = 0;
    let exit = 1;
    for (const [distance, direction] of [
        [start.x - rect.left, dx], [rect.right - start.x, -dx],
        [start.y - rect.top, dy], [rect.bottom - start.y, -dy]
    ]) {
        if (direction === 0) {
            if (distance < 0) return false;
            continue;
        }
        const boundary = -distance / direction;
        if (direction > 0) enter = Math.max(enter, boundary);
        else exit = Math.min(exit, boundary);
        if (enter > exit) return false;
    }
    return true;
}

function pointInsidePolygon(point, polygon) {
    let inside = false;
    for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index, index += 1) {
        const a = polygon[index];
        const b = polygon[previous];
        if ((a.y > point.y) !== (b.y > point.y)
            && point.x < ((b.x - a.x) * (point.y - a.y) / (b.y - a.y)) + a.x) inside = !inside;
    }
    return inside;
}

export function viewportMarqueeIntersectsPolygon(rect, polygon) {
    if (!rect || !Array.isArray(polygon) || polygon.length < 3) return false;
    if (polygon.some((point) => pointInsideRect(point, rect))) return true;
    const corners = [
        { x: rect.left, y: rect.top }, { x: rect.right, y: rect.top },
        { x: rect.right, y: rect.bottom }, { x: rect.left, y: rect.bottom }
    ];
    if (corners.some((corner) => pointInsidePolygon(corner, polygon))) return true;
    for (let index = 0; index < polygon.length; index += 1) {
        if (segmentTouchesRect(polygon[index], polygon[(index + 1) % polygon.length], rect)) return true;
    }
    return false;
}

function clipPolygon(polygon, distance) {
    const result = [];
    for (let index = 0; index < polygon.length; index += 1) {
        const current = polygon[index];
        const next = polygon[(index + 1) % polygon.length];
        const currentDistance = distance(current);
        const nextDistance = distance(next);
        if (currentDistance >= 0) result.push(current);
        if ((currentDistance < 0) !== (nextDistance < 0)) {
            const t = currentDistance / (currentDistance - nextDistance);
            result.push(current.map((value, component) => value + (next[component] - value) * t));
        }
    }
    return result;
}

function projectionTransform(object, camera, THREE) {
    object.updateWorldMatrix?.(true, false);
    camera.updateMatrixWorld?.();
    return new THREE.Matrix4()
        .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
        .multiply(object.matrixWorld);
}

function projectedPoint(point, viewportRect) {
    return {
        x: viewportRect.left + ((point[0] / point[3] + 1) * 0.5 * viewportRect.width),
        y: viewportRect.top + ((1 - point[1] / point[3]) * 0.5 * viewportRect.height)
    };
}

const CLIP_PLANES = [
    (point) => point[3] - point[0], (point) => point[3] + point[0],
    (point) => point[3] - point[1], (point) => point[3] + point[1],
    (point) => point[3] - point[2], (point) => point[3] + point[2]
];

export function viewportMarqueeIntersectingLineSegmentIndices(rect, helper, camera, viewportRect, THREE) {
    const position = helper?.geometry?.getAttribute?.('position');
    if (!position || !camera || !viewportRect || !THREE?.Vector4 || !THREE?.Matrix4) return [];
    const transform = projectionTransform(helper, camera, THREE);
    const hits = [];
    for (let vertex = 0; vertex + 1 < position.count; vertex += 2) {
        const endpoints = [vertex, vertex + 1].map((index) => {
            const point = new THREE.Vector4(
                position.getX(index), position.getY(index), position.getZ(index), 1
            ).applyMatrix4(transform);
            return [point.x, point.y, point.z, point.w];
        });
        if (endpoints[0].every((value, index) => Math.abs(value - endpoints[1][index]) < 1e-8)) continue;
        let start = endpoints[0];
        let end = endpoints[1];
        let clipped = false;
        for (const plane of CLIP_PLANES) {
            const startDistance = plane(start);
            const endDistance = plane(end);
            if (startDistance < 0 && endDistance < 0) { clipped = true; break; }
            if (startDistance < 0 || endDistance < 0) {
                const t = startDistance / (startDistance - endDistance);
                const intersection = start.map((value, component) => value + (end[component] - value) * t);
                if (startDistance < 0) start = intersection;
                else end = intersection;
            }
        }
        if (!clipped && segmentTouchesRect(
            projectedPoint(start, viewportRect), projectedPoint(end, viewportRect), rect
        )) hits.push(vertex / 2);
    }
    return hits;
}

export function viewportMarqueeIntersectsMesh(rect, mesh, camera, viewportRect, THREE) {
    const position = mesh?.geometry?.getAttribute?.('position');
    if (!position || !camera || !viewportRect || !THREE?.Vector4 || !THREE?.Matrix4) return false;
    const transform = projectionTransform(mesh, camera, THREE);
    const index = mesh.geometry.index;
    const vertexCount = index?.count ?? position.count;
    const vertices = new Map();
    const getVertex = (vertexIndex) => {
        if (!vertices.has(vertexIndex)) {
            const projected = new THREE.Vector4(
                position.getX(vertexIndex), position.getY(vertexIndex), position.getZ(vertexIndex), 1
            ).applyMatrix4(transform);
            vertices.set(vertexIndex, [projected.x, projected.y, projected.z, projected.w]);
        }
        return vertices.get(vertexIndex);
    };
    for (let offset = 0; offset + 2 < vertexCount; offset += 3) {
        let polygon = [0, 1, 2].map((part) => getVertex(index ? index.getX(offset + part) : offset + part));
        for (const plane of CLIP_PLANES) {
            polygon = clipPolygon(polygon, plane);
            if (polygon.length < 3) break;
        }
        if (polygon.length < 3) continue;
        const screenPolygon = polygon.map((point) => projectedPoint(point, viewportRect));
        const signedArea = screenPolygon.reduce((sum, point, index) => {
            const next = screenPolygon[(index + 1) % screenPolygon.length];
            return sum + point.x * next.y - next.x * point.y;
        }, 0);
        const side = mesh.material?.side ?? THREE.FrontSide ?? 0;
        if (Math.abs(signedArea) < 1e-8
            || (side !== THREE.DoubleSide && (side === THREE.BackSide ? signedArea < 0 : signedArea > 0))) continue;
        if (viewportMarqueeIntersectsPolygon(rect, screenPolygon)) return true;
    }
    return false;
}
