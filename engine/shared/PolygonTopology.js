export function polygonBoundaryMask(corners, count) {
    let mask = 0;
    for (let edge = 0; edge < 3; edge++) {
        const difference = Math.abs(corners[edge] - corners[(edge + 1) % 3]);
        if (difference === 1 || difference === count - 1) mask |= 1 << edge;
    }
    return mask;
}

const primitiveTypes = new Set(['BoxGeometry', 'PlaneGeometry', 'SphereGeometry', 'CapsuleGeometry', 'CylinderGeometry', 'ConeGeometry']);

export function readPrimitivePolygons(geometry) {
    const index = geometry.getIndex();
    const position = geometry.getAttribute('position');
    const uv = geometry.getAttribute('uv');
    if (!primitiveTypes.has(geometry.type) || !index || !uv || !position) return null;

    const caps = new Map();
    if (geometry.type === 'CylinderGeometry' || geometry.type === 'ConeGeometry') {
        for (const group of geometry.groups) {
            if (group.materialIndex > 0) caps.set(group.start, group.count);
        }
    }
    const positionKeys = [];
    const vertexKey = id => positionKeys[id] ??= [position.getX(id), position.getY(id), position.getZ(id)]
        .map(value => Math.round(value * 1e7)).join(':');
    const triangle = start => [index.getX(start), index.getX(start + 1), index.getX(start + 2)];
    const masks = new Array(index.count / 3).fill(0);
    const polygons = [];

    function addPolygon(start, count) {
        const edges = new Map(), triangles = [];
        for (let offset = start; offset < start + count; offset += 3) {
            const corners = triangle(offset);
            const keys = corners.map(vertexKey);
            if (new Set(keys).size < 3) continue;
            const triangleEdges = keys.map((a, edge) => {
                const b = keys[(edge + 1) % 3];
                const key = a < b ? `${a}/${b}` : `${b}/${a}`;
                if (!edges.has(key)) edges.set(key, { a, b, id: corners[edge], uses: 0 });
                const record = edges.get(key);
                record.uses++;
                return record;
            });
            triangles.push({ offset, corners, edges: triangleEdges });
        }
        const boundary = [...edges.values()].filter(edge => edge.uses === 1);
        if (!boundary.length) return;
        const byStart = new Map(boundary.map(edge => [edge.a, edge]));
        const polygon = [];
        let edge = boundary[0];
        while (edge && polygon.length < boundary.length) {
            polygon.push(edge.id);
            byStart.delete(edge.a);
            edge = byStart.get(edge.b);
        }
        if (polygon.length !== boundary.length || polygon.length < 3) {
            for (const item of triangles) {
                polygons.push(item.corners);
                masks[item.offset / 3] = 7;
            }
            return;
        }
        polygons.push(polygon);
        for (const item of triangles) {
            masks[item.offset / 3] = item.edges.reduce((mask, edge, i) => mask | (edge.uses === 1 ? 1 << i : 0), 0);
        }
    }

    for (let offset = 0; offset < index.count;) {
        let count = caps.get(offset) || 3;
        if (count === 3 && !caps.has(offset) && offset + 6 <= index.count && !caps.has(offset + 3)) {
            const next = triangle(offset + 3);
            const shared = triangle(offset).filter(id => next.includes(id));
            if (shared.length === 2) {
                const [a,b] = shared;
                // The paired triangles in a primitive's UV grid share its
                // diagonal. Edges between cells are horizontal or vertical.
                if (uv.getX(a) !== uv.getX(b) && uv.getY(a) !== uv.getY(b)) count = 6;
            }
        }
        addPolygon(offset, count);
        offset += count;
    }
    return { polygons, masks };
}
