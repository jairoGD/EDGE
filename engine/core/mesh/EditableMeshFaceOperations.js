import * as THREE from 'three';
import { getEditableSeamKeys, copyEditableSeams } from './EditableMeshSeams.js?v=1';
import { listEditableEdges, faceNormal } from './EditableMesh.js?v=7';
import { VertexFill } from './kokraf/VertexFill.js';

export function flipEditableFaceNormals(data, selectedIndices) {
    let changed = false;
    for (const index of new Set(selectedIndices)) {
        const face = data.faces[index];
        if (!face || face.vertices.length < 3) continue;
        face.vertices.reverse();
        face.uvs.reverse();
        changed = true;
    }
    return changed;
}

// EDGE boundary-loop adapter for Kokraf's VertexFill.createFaceFromVertices.
export function fillEditableBoundary(data, selectedIndices) {
    const edges = listEditableEdges(data);
    let chosen = [...new Set(selectedIndices)].map(index => edges[index]);
    if (!chosen.length || chosen.some(edge => !edge || edge.faces.length !== 1)) return [];
    if (chosen.length === 1) {
        // Local quad construction, following Kokraf VertexFill/EditActions.
        // Consume the selected boundary edge and one adjoining edge at each
        // end, rather than walking and capping its whole boundary component.
        const seed = chosen[0];
        const incident = id => edges.filter(edge => edge.faces.length === 1 && (edge.a === id || edge.b === id));
        const atA = incident(seed.a), atB = incident(seed.b);
        if (atA.length !== 2 || atB.length !== 2) return [];
        const sideA = atA.find(edge => edge !== seed), sideB = atB.find(edge => edge !== seed);
        const outerA = sideA.a === seed.a ? sideA.b : sideA.a;
        const outerB = sideB.a === seed.b ? sideB.b : sideB.a;
        if (new Set([outerA, seed.a, seed.b, outerB]).size !== 4) return [];
        chosen = [sideA, seed, sideB];
    }
    const adjacency = new Map();
    for (const edge of chosen) for (const [a, b] of [[edge.a, edge.b], [edge.b, edge.a]]) {
        if (!adjacency.has(a)) adjacency.set(a, []);
        adjacency.get(a).push(b);
    }
    if ([...adjacency.values()].some(neighbors => neighbors.length > 2)) return [];
    const pending = new Set(adjacency.keys()), paths = [];
    while (pending.size) {
        const start = [...pending].find(id => adjacency.get(id).length === 1) ?? pending.values().next().value;
        const path = []; let current = start, previous = -1;
        while (current !== undefined && pending.has(current)) {
            path.push(current); pending.delete(current);
            const next = adjacency.get(current).find(id => id !== previous);
            previous = current; current = next;
        }
        paths.push({ ids: path, closed: current === start });
    }
    let loops;
    if (paths.length === 1) loops = [paths[0].ids];
    else if (paths.every(path => path.closed)) loops = paths.map(path => path.ids);
    else if (paths.length === 2 && paths.every(path => !path.closed)) {
        const [first, second] = paths.map(path => path.ids);
        const distance = (a, b) => data.vertices[a].reduce((sum, value, axis) => sum + (value - data.vertices[b][axis]) ** 2, 0);
        const forward = distance(first.at(-1), second[0]) + distance(second.at(-1), first[0]);
        const reverse = distance(first.at(-1), second.at(-1)) + distance(second[0], first[0]);
        loops = [[...first, ...(reverse < forward ? [...second].reverse() : second)]];
    } else return [];
    for (const loop of loops) {
        if (loop.length < 3 || data.faces.some(face => face.vertices.length === loop.length
            && face.vertices.every(id => loop.includes(id)))) return [];
        const reference = chosen.find(edge => (edge.a === loop[0] && edge.b === loop[1])
            || (edge.b === loop[0] && edge.a === loop[1]));
        const face = data.faces[reference.faces[0]].vertices;
        if (face[(face.indexOf(loop[0]) + 1) % face.length] === loop[1]) loop.reverse();
    }
    const editor = { meshData: { getVertex: id => ({ id }) }, addFace(vertices) {
        const ids = vertices.map(vertex => vertex.id);
        const normal = faceNormal(data, { vertices: ids });
        const axis = [Math.abs(normal.x), Math.abs(normal.y), Math.abs(normal.z)];
        const drop = axis.indexOf(Math.max(...axis));
        const points = ids.map(id => data.vertices[id].filter((_, index) => index !== drop));
        const min = [0, 1].map(axis => Math.min(...points.map(point => point[axis])));
        const size = [0, 1].map(axis => Math.max(...points.map(point => point[axis])) - min[axis] || 1);
        return { id: data.faces.push({ vertices: ids,
            uvs: points.map(point => point.map((value, axis) => (value - min[axis]) / size[axis])) }) - 1 };
    } };
    const fill = new VertexFill(editor);
    return loops.map(loop => fill.createFaceFromVertices(loop));
}

// Adapted from Kokraf ExtrudeOps.buildExtrusion/createSideFaces: duplicate the
// selected region once, bridge only its boundary, then replace original faces.
// Copyright 2026 Jourverse; see KOKRAF-LICENSE.txt.
export function extrudeEditableRegion(data, selectedIndices, distance = 0.25) {
    const selected = new Set(selectedIndices.filter(index => data.faces[index]));
    if (!selected.size) return [];
    const sourceSeams=getEditableSeamKeys(data);
    const edges = listEditableEdges(data), pending = new Set(selected), tops = [];
    while (pending.size) {
        const group = new Set(), queue = [pending.values().next().value];
        for (let cursor = 0; cursor < queue.length; cursor++) {
            const index = queue[cursor];
            if (!pending.delete(index)) continue;
            group.add(index);
            edges.filter(edge => edge.faces.includes(index)).forEach(edge => edge.faces.forEach(neighbor => {
                if (pending.has(neighbor)) queue.push(neighbor);
            }));
        }
        const normal = [...group].reduce((sum, index) => sum.add(faceNormal(data, data.faces[index])), new THREE.Vector3()).normalize();
        if (normal.lengthSq() < 1e-12) normal.copy(faceNormal(data, data.faces[queue[0]]));
        const ids = new Set([...group].flatMap(index => data.faces[index].vertices));
        const mapped = new Map([...ids].map(id => [id, data.vertices.push(new THREE.Vector3(...data.vertices[id])
            .addScaledVector(normal, distance).toArray()) - 1]));
        for (const index of group) {
            const face = data.faces[index];
            for (let corner = 0; corner < face.vertices.length; corner++) {
                const a = face.vertices[corner], b = face.vertices[(corner + 1) % face.vertices.length];
                const edge = edges.find(edge => (edge.a === a && edge.b === b) || (edge.a === b && edge.b === a));
                if (edge.faces.filter(id => group.has(id)).length !== 1) continue;
                data.faces.push({ ...face, vertices: [a, b, mapped.get(b), mapped.get(a)], uvs: [[0, 0], [1, 0], [1, 1], [0, 1]] });
            }
            const top = { ...face, vertices: face.vertices.map(id => mapped.get(id)), uvs: face.uvs.map(uv => [...uv]) };
            data.faces[index] = top; tops.push(index);
        }
        if(sourceSeams.size)copyEditableSeams(data,mapped,sourceSeams);
    }
    return tops;
}
