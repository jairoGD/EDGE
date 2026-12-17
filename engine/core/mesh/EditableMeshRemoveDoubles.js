import { remapEditableSeams } from './EditableMeshSeams.js?v=1';

function faceKey(ids) {
    // Compare the boundary independent of its starting corner and winding.
    const start = ids.indexOf(ids.reduce((lowest, id) => Math.min(lowest, id)));
    const forward = ids.slice(start).concat(ids.slice(0, start)).join(':');
    const reverse = [ids[start], ...ids.slice(0, start).reverse(), ...ids.slice(start + 1).reverse()].join(':');
    return forward < reverse ? forward : reverse;
}

function weldFace(face, ids) {
    const faces = [], corners = [], seen = new Map();
    // A repeated vertex closes a loop. Keep valid loops and drop collapsed edges and faces.
    for (let corner = 0; corner <= ids.length; corner++) {
        const id = ids[corner % ids.length];
        const start = seen.get(id);
        if (start === undefined) {
            seen.set(id, corners.push(corner) - 1);
            continue;
        }
        if (corners.length - start >= 3) {
            const loop = corners.slice(start);
            faces.push({ ...face, vertices: loop.map(index => ids[index]),
                uvs: loop.map(index => face.uvs?.[index] ?? [0, 0]) });
            if (corner < ids.length) corners[start] = corner;
        }
        while (corners.length > start + 1) seen.delete(ids[corners.pop()]);
    }
    return faces;
}

function createWeldLookup(tolerance) {
    const buckets = new Map();
    return (point, index) => {
        if (!tolerance) {
            const key = point.join(':');
            if (!buckets.has(key)) buckets.set(key, index);
            return buckets.get(key);
        }

        const [x, y, z] = point;
        const [cx, cy, cz] = point.map(value => Math.floor(value / tolerance));
        let nearest = index, bestDistance = tolerance;
        for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
                for (let dz = -1; dz <= 1; dz++) {
                    const bucket = buckets.get(`${cx + dx}:${cy + dy}:${cz + dz}`);
                    if (!bucket) continue;
                    for (const { point: other, index: candidate } of bucket) {
                        const distance = Math.hypot(x - other[0], y - other[1], z - other[2]);
                        if (distance < bestDistance || (distance === bestDistance && candidate < nearest)) {
                            nearest = candidate;
                            bestDistance = distance;
                        }
                    }
                }
            }
        }
        // Search surviving vertices only so an indirect chain cannot extend the weld distance.
        if (nearest === index) {
            const key = `${cx}:${cy}:${cz}`;
            if (!buckets.has(key)) buckets.set(key, []);
            buckets.get(key).push({ point, index });
        }
        return nearest;
    };
}

export function removeEditableDoubles(data, selectedVertices, tolerance = 0) {
    const selected = new Set(selectedVertices);
    const findRepresentative = createWeldLookup(Number.isFinite(tolerance) ? Math.max(0, tolerance) : 0);
    const vertexMap = new Map(), vertices = [];
    const merged = new Set();
    data.vertices.forEach((point, id) => {
        const index = vertices.length;
        const representative = selected.has(id) ? findRepresentative(point, index) : index;
        vertexMap.set(id, representative);
        if (representative === index) vertices.push(point);
        else merged.add(id);
    });
    if (!merged.size) return null;

    const unchanged = new Map(), welded = new Map();
    const replacements = data.faces.map((face) => {
        const ids = face.vertices.map(id => vertexMap.get(id));
        if (face.vertices.some(id => merged.has(id))) return weldFace(face, ids);
        const remapped = { ...face, vertices: ids };
        const key = faceKey(ids);
        if (!unchanged.has(key)) unchanged.set(key, remapped);
        return [remapped];
    });
    const faces = [], faceIndices = new Map();
    const faceMap = replacements.map((pieces, index) => {
        if (!data.faces[index].vertices.some(id => merged.has(id))) {
            faceIndices.set(pieces[0], faces.push(pieces[0]) - 1);
            return pieces;
        }
        return pieces.map((face) => {
            const key = faceKey(face.vertices);
            const existing = unchanged.get(key) ?? welded.get(key);
            if (existing) return existing;
            welded.set(key, face);
            faceIndices.set(face, faces.push(face) - 1);
            return face;
        });
    });

    data.vertices = vertices;
    data.faces = faces;
    remapEditableSeams(data, vertexMap);
    return { count: merged.size, vertexMap, faceMap: faceMap.map(pieces => pieces.map(face => faceIndices.get(face))) };
}
