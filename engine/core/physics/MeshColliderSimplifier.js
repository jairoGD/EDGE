function clusterMesh(vertices, indices, divisions, min, cellSize) {
    const clusters = [];
    const clusterByCell = new Map();
    const remap = new Uint32Array(vertices.length / 3);

    for (let vertex = 0; vertex < remap.length; vertex++) {
        const offset = vertex * 3;
        const x = vertices[offset];
        const y = vertices[offset + 1];
        const z = vertices[offset + 2];
        const key = `${Math.min(divisions, Math.floor((x - min[0]) / cellSize))},`
            + `${Math.min(divisions, Math.floor((y - min[1]) / cellSize))},`
            + `${Math.min(divisions, Math.floor((z - min[2]) / cellSize))}`;
        let cluster = clusterByCell.get(key);
        if (cluster === undefined) {
            cluster = clusters.length;
            clusterByCell.set(key, cluster);
            clusters.push({ x: 0, y: 0, z: 0, count: 0 });
        }
        const entry = clusters[cluster];
        entry.x += x;
        entry.y += y;
        entry.z += z;
        entry.count++;
        remap[vertex] = cluster;
    }

    const simplifiedIndices = [];
    const seenTriangles = new Set();
    const minimumCrossSquared = (cellSize * cellSize * 1e-6) ** 2;
    for (let triangle = 0; triangle + 2 < indices.length; triangle += 3) {
        const a = remap[indices[triangle]];
        const b = remap[indices[triangle + 1]];
        const c = remap[indices[triangle + 2]];
        if (a === b || b === c || c === a) continue;
        const p = clusters[a];
        const q = clusters[b];
        const r = clusters[c];
        const px = p.x / p.count; const py = p.y / p.count; const pz = p.z / p.count;
        const ux = q.x / q.count - px; const uy = q.y / q.count - py; const uz = q.z / q.count - pz;
        const vx = r.x / r.count - px; const vy = r.y / r.count - py; const vz = r.z / r.count - pz;
        const cx = uy * vz - uz * vy;
        const cy = uz * vx - ux * vz;
        const cz = ux * vy - uy * vx;
        if (cx * cx + cy * cy + cz * cz <= minimumCrossSquared) continue;
        let first = a; let middle = b; let last = c;
        if (first > middle) [first, middle] = [middle, first];
        if (middle > last) [middle, last] = [last, middle];
        if (first > middle) [first, middle] = [middle, first];
        const faceKey = `${first},${middle},${last}`;
        if (seenTriangles.has(faceKey)) continue;
        seenTriangles.add(faceKey);
        simplifiedIndices.push(a, b, c);
    }
    if (simplifiedIndices.length < 3) return null;

    const used = new Int32Array(clusters.length);
    used.fill(-1);
    const compactVertices = [];
    for (let index = 0; index < simplifiedIndices.length; index++) {
        const cluster = simplifiedIndices[index];
        if (used[cluster] === -1) {
            const entry = clusters[cluster];
            used[cluster] = compactVertices.length / 3;
            compactVertices.push(entry.x / entry.count, entry.y / entry.count, entry.z / entry.count);
        }
        simplifiedIndices[index] = used[cluster];
    }
    return {
        vertices: new Float32Array(compactVertices),
        indices: new Uint32Array(simplifiedIndices)
    };
}

// Spatial vertex clustering keeps large-scale concavities while removing
// triangles smaller than the chosen cell size. It only runs when a collider is
// built, and never changes the rendered mesh.
export function simplifyMeshCollider(vertices, indices, reductionPercent) {
    const reduction = Math.max(0, Math.min(90, Number(reductionPercent) || 0));
    const triangleCount = Math.floor(indices.length / 3);
    if (!reduction || triangleCount < 8 || vertices.length < 9) return { vertices, indices };

    const min = [Infinity, Infinity, Infinity];
    const max = [-Infinity, -Infinity, -Infinity];
    for (let index = 0; index < vertices.length; index += 3) {
        for (let axis = 0; axis < 3; axis++) {
            const value = vertices[index + axis];
            if (!Number.isFinite(value)) return { vertices, indices };
            min[axis] = Math.min(min[axis], value);
            max[axis] = Math.max(max[axis], value);
        }
    }
    const extent = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]);
    if (extent <= 0) return { vertices, indices };

    const target = Math.max(1, Math.floor(triangleCount * (1 - reduction / 100)));
    let low = 1;
    let high = 1024;
    let divisions = Math.max(low, Math.min(high, Math.round(Math.sqrt(target / 2))));
    let best = null;
    let bestError = Infinity;
    for (let attempt = 0; attempt < 8 && low <= high; attempt++) {
        const candidate = clusterMesh(vertices, indices, divisions, min, extent / divisions);
        const count = candidate ? candidate.indices.length / 3 : 0;
        const error = Math.abs(count - target);
        if (candidate && count < triangleCount && error < bestError) {
            best = candidate;
            bestError = error;
        }
        if (count === target) break;
        if (count > target) high = divisions - 1;
        else low = divisions + 1;
        divisions = Math.floor((low + high) / 2);
    }
    return best || { vertices, indices };
}
