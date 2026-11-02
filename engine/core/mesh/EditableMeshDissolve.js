import { listEditableEdges } from './EditableMesh.js?v=7';
import { remapEditableSeams } from './EditableMeshSeams.js?v=1';

const edgeKey = (a, b) => a < b ? `${a}:${b}` : `${b}:${a}`;

function boundaryOfFaces(data, faceIndices) {
    const edges = new Map();
    for (const index of faceIndices) {
        const face = data.faces[index];
        if (!face) return null;
        face.vertices.forEach((a, side) => {
            const b = face.vertices[(side + 1) % face.vertices.length];
            const key = edgeKey(a, b);
            if (!edges.has(key)) edges.set(key, []);
            edges.get(key).push({ a, b, uv: face.uvs[side] });
        });
    }
    const boundary = [...edges.values()].filter((items) => items.length === 1).map((items) => items[0]);
    if (boundary.length < 3) return null;
    const outgoing = new Map();
    for (const edge of boundary) {
        if (outgoing.has(edge.a)) return null;
        outgoing.set(edge.a, edge);
    }
    const vertices = [], uvs = [];
    const start = boundary[0].a;
    let cursor = start;
    do {
        const edge = outgoing.get(cursor);
        if (!edge || vertices.length > boundary.length) return null;
        vertices.push(edge.a);
        uvs.push([...edge.uv]);
        cursor = edge.b;
    } while (cursor !== start);
    if (vertices.length !== boundary.length || new Set(vertices).size !== vertices.length) return null;
    return { ...data.faces[faceIndices[0]], vertices, uvs };
}

function mergeFaceIndices(data, indices) {
    const merged = boundaryOfFaces(data, indices);
    if (!merged) return false;
    const sorted = [...indices].sort((a, b) => b - a);
    const insertion = sorted.at(-1);
    sorted.forEach((index) => data.faces.splice(index, 1));
    data.faces.splice(insertion, 0, merged);
    return true;
}

function compactVertices(data) {
    const used = new Set(data.faces.flatMap((face) => face.vertices));
    const mapping = new Map();
    const vertices = [];
    data.vertices.forEach((point, index) => {
        if (!used.has(index)) return;
        mapping.set(index, vertices.length);
        vertices.push(point);
    });
    data.faces.forEach((face) => { face.vertices = face.vertices.map((id) => mapping.get(id)); });
    data.vertices = vertices;
    remapEditableSeams(data,mapping);
}

function dissolveRedundantEdgeVertices(data, candidates) {
    for (const id of candidates) {
        const corners = data.faces.flatMap((face) => {
            const corner = face.vertices.indexOf(id);
            return corner < 0 ? [] : [{ face, corner }];
        });
        if (!corners.length || corners.some(({ face }) => face.vertices.length <= 3)) continue;
        const neighbors = new Set(corners.flatMap(({ face, corner }) => [
            face.vertices[(corner + face.vertices.length - 1) % face.vertices.length],
            face.vertices[(corner + 1) % face.vertices.length]
        ]));
        if (neighbors.size !== 2) continue;
        corners.forEach(({ face, corner }) => {
            face.vertices.splice(corner, 1);
            face.uvs.splice(corner, 1);
        });
    }
}

function dissolveEdges(data, selected) {
    const original = listEditableEdges(data);
    const selectedEdges = selected.map((index) => original[index]).filter(Boolean);
    const manifoldEdges = selectedEdges.filter((edge) => edge.faces.length === 2);
    if (!manifoldEdges.length) return false;
    const adjacency = new Map();
    for (const edge of manifoldEdges) {
        const [a, b] = edge.faces;
        if (!adjacency.has(a)) adjacency.set(a, new Set());
        if (!adjacency.has(b)) adjacency.set(b, new Set());
        adjacency.get(a).add(b);
        adjacency.get(b).add(a);
    }
    const remaining = new Set(adjacency.keys());
    const components = [];
    while (remaining.size) {
        const pending = [remaining.values().next().value], component = [];
        while (pending.length) {
            const face = pending.pop();
            if (!remaining.delete(face)) continue;
            component.push(face);
            adjacency.get(face)?.forEach((neighbor) => { if (remaining.has(neighbor)) pending.push(neighbor); });
        }
        if (component.length > 1) components.push(component);
    }
    if (!components.length || components.some((component) => !boundaryOfFaces(data, component))) return false;
    components.sort((a, b) => Math.min(...b) - Math.min(...a));
    components.forEach((component) => mergeFaceIndices(data, component));
    dissolveRedundantEdgeVertices(data,
        [...new Set(manifoldEdges.flatMap((edge) => [edge.a, edge.b]))]);
    return true;
}

export function deleteEditableFaces(data, selectedIndices) {
    const selected = new Set(selectedIndices || []);
    const originalCount = data.faces.length;
    data.faces = data.faces.filter((_, index) => !selected.has(index));
    if (data.faces.length === originalCount) return false;
    compactVertices(data);
    return true;
}

function dissolveFaces(data, selected) {
    const chosen = new Set(selected.filter((index) => data.faces[index]));
    const adjacency = new Map([...chosen].map((index) => [index, new Set()]));
    for (const edge of listEditableEdges(data)) {
        if (edge.faces.length !== 2 || !edge.faces.every((index) => chosen.has(index))) continue;
        adjacency.get(edge.faces[0]).add(edge.faces[1]);
        adjacency.get(edge.faces[1]).add(edge.faces[0]);
    }
    const components = [];
    while (chosen.size) {
        const pending = [chosen.values().next().value], component = [];
        while (pending.length) {
            const index = pending.pop();
            if (!chosen.delete(index)) continue;
            component.push(index);
            adjacency.get(index)?.forEach((neighbor) => { if (chosen.has(neighbor)) pending.push(neighbor); });
        }
        if (component.length > 1) components.push(component);
    }
    components.sort((a, b) => Math.min(...b) - Math.min(...a));
    return components.reduce((changed, component) => mergeFaceIndices(data, component) || changed, false);
}

function dissolveVertices(data, selected) {
    let changed = false;
    for (const id of selected) {
        const incident = data.faces.flatMap((face, index) => face.vertices.includes(id) ? [index] : []);
        if (incident.length >= 2) {
            if (mergeFaceIndices(data, incident)) changed = true;
        } else if (incident.length === 1) {
            const face = data.faces[incident[0]];
            if (face.vertices.length <= 3) continue;
            const corner = face.vertices.indexOf(id);
            face.vertices.splice(corner, 1);
            face.uvs.splice(corner, 1);
            changed = true;
        }
    }
    return changed;
}

export function dissolveEditableSelection(data, mode, selectedIndices) {
    const selected = [...new Set(selectedIndices || [])];
    const changed = mode === 'edge' ? dissolveEdges(data, selected)
        : mode === 'face' ? dissolveFaces(data, selected)
            : mode === 'vertex' ? dissolveVertices(data, selected) : false;
    if (changed) compactVertices(data);
    return changed;
}
