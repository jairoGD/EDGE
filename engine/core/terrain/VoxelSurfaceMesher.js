const CUBE_CORNERS = Object.freeze([
    [0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0],
    [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]
]);

const CUBE_TETRAHEDRA = Object.freeze([
    [0, 5, 1, 6],
    [0, 1, 2, 6],
    [0, 2, 3, 6],
    [0, 3, 7, 6],
    [0, 7, 4, 6],
    [0, 4, 5, 6]
]);

function clampInterpolation(value) {
    if (!Number.isFinite(value)) return 0.5;
    return Math.max(0, Math.min(1, value));
}

export function buildVoxelSurfaceGeometry(THREE, options = {}) {
    const resolutionOption = options.resolution;
    const fallbackResolution = Math.max(2, Math.floor(Number(resolutionOption) || 2));
    const resolution = {
        x: Math.max(2, Math.floor(Number(resolutionOption?.x) || fallbackResolution)),
        y: Math.max(2, Math.floor(Number(resolutionOption?.y) || fallbackResolution)),
        z: Math.max(2, Math.floor(Number(resolutionOption?.z) || fallbackResolution))
    };
    const pointsX = resolution.x + 1;
    const pointsY = resolution.y + 1;
    const density = options.density;
    const isoLevel = Number(options.isoLevel) || 0;
    const size = options.size || { x: 1, y: 1, z: 1 };
    const sizeX = Math.max(0.001, Number(size.x) || 1);
    const sizeY = Math.max(0.001, Number(size.y) || 1);
    const sizeZ = Math.max(0.001, Number(size.z) || 1);
    const stepX = sizeX / resolution.x;
    const stepY = sizeY / resolution.y;
    const stepZ = sizeZ / resolution.z;
    const minX = -sizeX * 0.5;
    const minY = -sizeY * 0.5;
    const minZ = -sizeZ * 0.5;

    const positions = [];
    const indices = [];
    const edgeVertexCache = new Map();
    const cornerGridIndices = new Array(8);
    const cornerValues = new Array(8);
    const cornerPositions = new Array(8);

    const gridIndex = (x, y, z) => x + pointsX * (y + pointsY * z);
    const getCornerPosition = (x, y, z) => [
        minX + x * stepX,
        minY + y * stepY,
        minZ + z * stepZ
    ];

    const getEdgeVertex = (cornerA, cornerB) => {
        const gridA = cornerGridIndices[cornerA];
        const gridB = cornerGridIndices[cornerB];
        const key = gridA < gridB ? `${gridA}:${gridB}` : `${gridB}:${gridA}`;
        if (edgeVertexCache.has(key)) return edgeVertexCache.get(key);

        const valueA = cornerValues[cornerA];
        const valueB = cornerValues[cornerB];
        const denominator = valueB - valueA;
        const t = clampInterpolation(Math.abs(denominator) < 1e-8 ? 0.5 : (isoLevel - valueA) / denominator);
        const pointA = cornerPositions[cornerA];
        const pointB = cornerPositions[cornerB];
        const vertexIndex = positions.length / 3;
        positions.push(
            pointA[0] + (pointB[0] - pointA[0]) * t,
            pointA[1] + (pointB[1] - pointA[1]) * t,
            pointA[2] + (pointB[2] - pointA[2]) * t
        );
        edgeVertexCache.set(key, vertexIndex);
        return vertexIndex;
    };

    const readVertex = (index) => [
        positions[index * 3],
        positions[index * 3 + 1],
        positions[index * 3 + 2]
    ];

    const addOrientedTriangle = (a, b, c, outward) => {
        const pa = readVertex(a);
        const pb = readVertex(b);
        const pc = readVertex(c);
        const abx = pb[0] - pa[0];
        const aby = pb[1] - pa[1];
        const abz = pb[2] - pa[2];
        const acx = pc[0] - pa[0];
        const acy = pc[1] - pa[1];
        const acz = pc[2] - pa[2];
        const nx = aby * acz - abz * acy;
        const ny = abz * acx - abx * acz;
        const nz = abx * acy - aby * acx;
        const dot = nx * outward[0] + ny * outward[1] + nz * outward[2];
        if (dot < 0) indices.push(a, c, b);
        else indices.push(a, b, c);
    };

    const averageCornerPosition = (cornerIds) => {
        const result = [0, 0, 0];
        cornerIds.forEach((cornerId) => {
            const point = cornerPositions[cornerId];
            result[0] += point[0];
            result[1] += point[1];
            result[2] += point[2];
        });
        const divisor = Math.max(1, cornerIds.length);
        result[0] /= divisor;
        result[1] /= divisor;
        result[2] /= divisor;
        return result;
    };

    for (let z = 0; z < resolution.z; z += 1) {
        for (let y = 0; y < resolution.y; y += 1) {
            for (let x = 0; x < resolution.x; x += 1) {
                for (let cornerIndex = 0; cornerIndex < 8; cornerIndex += 1) {
                    const offset = CUBE_CORNERS[cornerIndex];
                    const gx = x + offset[0];
                    const gy = y + offset[1];
                    const gz = z + offset[2];
                    const sampleIndex = gridIndex(gx, gy, gz);
                    cornerGridIndices[cornerIndex] = sampleIndex;
                    cornerValues[cornerIndex] = Number(density && density[sampleIndex]) || 0;
                    cornerPositions[cornerIndex] = getCornerPosition(gx, gy, gz);
                }

                CUBE_TETRAHEDRA.forEach((tetrahedron) => {
                    const inside = tetrahedron.filter((cornerId) => cornerValues[cornerId] >= isoLevel);
                    const outside = tetrahedron.filter((cornerId) => cornerValues[cornerId] < isoLevel);
                    if (inside.length === 0 || outside.length === 0) return;

                    const insideCenter = averageCornerPosition(inside);
                    const outsideCenter = averageCornerPosition(outside);
                    const outward = [
                        outsideCenter[0] - insideCenter[0],
                        outsideCenter[1] - insideCenter[1],
                        outsideCenter[2] - insideCenter[2]
                    ];

                    if (inside.length === 1) {
                        const a = getEdgeVertex(inside[0], outside[0]);
                        const b = getEdgeVertex(inside[0], outside[1]);
                        const c = getEdgeVertex(inside[0], outside[2]);
                        addOrientedTriangle(a, b, c, outward);
                        return;
                    }

                    if (inside.length === 3) {
                        const a = getEdgeVertex(outside[0], inside[0]);
                        const b = getEdgeVertex(outside[0], inside[1]);
                        const c = getEdgeVertex(outside[0], inside[2]);
                        addOrientedTriangle(a, b, c, outward);
                        return;
                    }

                    const a = getEdgeVertex(inside[0], outside[0]);
                    const b = getEdgeVertex(inside[1], outside[0]);
                    const c = getEdgeVertex(inside[1], outside[1]);
                    const d = getEdgeVertex(inside[0], outside[1]);
                    addOrientedTriangle(a, b, c, outward);
                    addOrientedTriangle(a, c, d, outward);
                });
            }
        }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
}
