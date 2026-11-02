import * as THREE from 'three';
import { MeshData } from './kokraf/MeshData.js';
import { KnifeCut } from './kokraf/KnifeCut.js?v=2';

// Convert EDGE polygon arrays to Kokraf's cut topology; keep face attributes and
// interpolate UVs on every crossed edge independently, preserving UV seams.
export function connectEditableVertices(data, selection, matrixWorld = new THREE.Matrix4(), camera = null) {
    const ids = [...new Set(selection)];
    const empty = { changed: false, vertexIds: ids, newEdgeKeys: [] };
    if (ids.length !== 2 || ids.some(id => !data.vertices[id])) return empty;
    const meshData = new MeshData(), metadata = new Map();
    const vertices = data.vertices.map(point => meshData.addVertex(new THREE.Vector3(...point)));
    data.faces.forEach(face => {
        const added = meshData.addFace(face.vertices.map(id => vertices[id]));
        metadata.set(added.id, face);
    });
    const endpoints = ids.map(id => ({ position: vertices[id].position.clone().applyMatrix4(matrixWorld), snapVertexId: vertices[id].id }));
    if (meshData.getEdge(ids[0], ids[1])) return empty;
    if (endpoints[0].position.distanceToSquared(endpoints[1].position) < 1e-16) return empty;
    let plan;
    if (camera) {
        camera.updateMatrixWorld(true);
        plan = KnifeCut.computeCutPlan(meshData, matrixWorld, camera, ...endpoints, [...meshData.edges.keys()]);
    } else {
        plan = { a: endpoints[0], b: endpoints[1], points: endpoints.map(point => ({ ...point, edge: null })) };
    }
    // KnifeTool narrows candidates with its GPU picker. For J, constrain the
    // plan to the connected face path between the selected endpoints instead
    // of also cutting unrelated or rear surfaces under the same screen line.
    const startFaces = meshData.getVertex(ids[0]).faceIds, endFaces = meshData.getVertex(ids[1]).faceIds;
    const adjacency = new Map();
    for (const point of plan.points) if (point.edge) {
        for (const a of point.edge.faceIds) for (const b of point.edge.faceIds) {
            if (a === b) continue;
            if (!adjacency.has(a)) adjacency.set(a, new Set());
            adjacency.get(a).add(b);
        }
    }
    const parents = new Map([...startFaces].map(id => [id, null])), queue = [...startFaces];
    let target = null;
    for (let cursor = 0; cursor < queue.length; cursor++) {
        const id = queue[cursor];
        if (endFaces.has(id)) { target = id; break; }
        for (const next of adjacency.get(id) || []) if (!parents.has(next)) {
            parents.set(next, id); queue.push(next);
        }
    }
    if (target === null) return empty;
    const facePath = new Set();
    while (target !== null) { facePath.add(target); target = parents.get(target); }
    plan.points = plan.points.filter(point => !point.edge || [...point.edge.faceIds].some(id => facePath.has(id)));
    if (KnifeCut.matchesExistingPolyline(meshData, matrixWorld, plan)) return empty;
    let source;
    function uvAt(vertex) {
        const direct = source.vertices.indexOf(vertex.id);
        if (direct >= 0) return [...source.uvs[direct]];
        let nearest = null;
        source.vertices.forEach((a, index) => {
            const b = source.vertices[(index + 1) % source.vertices.length];
            const start = meshData.getVertex(a).position, end = meshData.getVertex(b).position;
            const delta = end.clone().sub(start);
            const t = THREE.MathUtils.clamp(vertex.position.clone().sub(start).dot(delta) / (delta.lengthSq() || 1), 0, 1);
            const distance = start.clone().addScaledVector(delta, t).distanceToSquared(vertex.position);
            if (!nearest || distance < nearest.distance) nearest = { distance, index, t };
        });
        const a = source.uvs[nearest.index], b = source.uvs[(nearest.index + 1) % source.uvs.length];
        return a.map((value, axis) => value + (b[axis] - value) * nearest.t);
    }
    const editor = {
        addVertex(position) { return meshData.addVertex(new THREE.Vector3(position.x, position.y, position.z)); },
        deleteFace(face) { source = metadata.get(face.id); meshData.deleteFace(face); metadata.delete(face.id); },
        addFace(points) {
            if (points.length < 3 || new Set(points).size < 3) return null;
            const face = meshData.addFace(points);
            metadata.set(face.id, { ...source, vertices: points.map(vertex => vertex.id), uvs: points.map(uvAt) });
            return face;
        },
        deleteEdge(edge) { meshData.deleteEdge(edge); }
    };
    const result = KnifeCut.applyCut(editor, { userData: { meshData }, matrixWorld }, plan);
    if (!result.newEdgeIds.length) return empty;
    data.vertices = [...meshData.vertices.values()].map(vertex => vertex.position.toArray());
    data.faces = [...meshData.faces.values()].map(face => ({ ...metadata.get(face.id), vertices: [...face.vertexIds] }));
    return { changed: true, vertexIds: result.newVertexIds,
        newEdgeKeys: result.newEdgeIds.map(id => {
            const edge = meshData.edges.get(id);
            return [edge.v1Id, edge.v2Id].sort((a, b) => a - b).join(':');
        }) };
}
