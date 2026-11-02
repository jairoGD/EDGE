import * as THREE from 'three';
import { calculateVertexIdsNormal } from './kokraf/AlignedNormalUtils.js';

export function buildEditableInflateDirections(data, selectedIds, matrixWorld = new THREE.Matrix4()) {
    const selected = new Set(selectedIds), incident = new Map([...selected].map(id => [id, []]));
    const meshData = { getVertex: id => ({ position: new THREE.Vector3(...data.vertices[id]) }) };
    const normalMatrix = new THREE.Matrix3().getNormalMatrix(matrixWorld);
    for (const face of data.faces) {
        if (!face.vertices.some(id => selected.has(id))) continue;
        const normal = calculateVertexIdsNormal(meshData, face.vertices).applyMatrix3(normalMatrix).normalize();
        for (const id of face.vertices) if (incident.has(id)) incident.get(id).push(normal);
    }
    const directions = new Map();
    for (const [id, normals] of incident) {
        const normal = normals.reduce((sum, value) => sum.add(value), new THREE.Vector3()).normalize();
        if (normal.lengthSq() < 1e-12) continue;
        const meanCosine = normals.reduce((sum, value) => sum + normal.dot(value), 0) / normals.length;
        directions.set(id, { normal, evenScale: meanCosine > 1e-6 ? 1 / meanCosine : 1 });
    }
    return directions;
}

export function inflateEditableVertices(data, before, directions, amount, matrixWorld = new THREE.Matrix4(), even = false) {
    const inverse = matrixWorld.clone().invert();
    for (const [id, { normal, evenScale }] of directions) {
        data.vertices[id] = new THREE.Vector3(...before.vertices[id]).applyMatrix4(matrixWorld)
            .addScaledVector(normal, amount * (even ? evenScale : 1)).applyMatrix4(inverse).toArray();
    }
}
