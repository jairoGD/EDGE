import * as THREE from 'three';
import { splitEditableSeams } from './EditableMeshSeams.js?v=1';

const coordinateKey = (x, y, z) => `${x.toFixed(5)}:${y.toFixed(5)}:${z.toFixed(5)}`;
const uvAt = (attribute, index) => attribute ? [attribute.getX(index), attribute.getY(index)] : [0, 0];

export function createEditableMeshFromGeometry(geometry) {
    const position = geometry?.getAttribute('position');
    if (!position) return null;
    const uv = geometry.getAttribute('uv');
    const index = geometry.getIndex();
    const rawIndex = (i) => index ? index.getX(i) : i;
    const vertices = [];
    const vertexKeys = new Map();
    const faces = [];
    const addFace = (corners) => {
        const ids = corners.map((raw) => {
            const x = position.getX(raw), y = position.getY(raw), z = position.getZ(raw);
            const key = coordinateKey(x, y, z);
            if (!vertexKeys.has(key)) {
                vertexKeys.set(key, vertices.length);
                vertices.push([x, y, z]);
            }
            return vertexKeys.get(key);
        });
        if (new Set(ids).size < 3) return;
        faces.push({ vertices: ids, uvs: corners.map((raw) => uvAt(uv, raw)) });
    };
    const count = index ? index.count : position.count;

    // BoxGeometry has two triangles per side. Keep each side as one editable quad.
    if (geometry.type === 'BoxGeometry' && geometry.groups?.length === 6) {
        for (const group of geometry.groups) {
            const directed = [];
            const counts = new Map();
            for (let i = group.start; i < group.start + group.count; i += 3) {
                const triangle = [rawIndex(i), rawIndex(i + 1), rawIndex(i + 2)];
                for (let j = 0; j < 3; j++) {
                    const a = triangle[j], b = triangle[(j + 1) % 3];
                    const key = a < b ? `${a}:${b}` : `${b}:${a}`;
                    counts.set(key, (counts.get(key) || 0) + 1);
                    directed.push({ a, b, key });
                }
            }
            const boundary = directed.filter((edge) => counts.get(edge.key) === 1);
            const corners = boundary.length ? [boundary[0].a] : [];
            while (corners.length && corners.length < boundary.length) {
                const next = boundary.find((edge) => edge.a === corners.at(-1) && !corners.includes(edge.b));
                if (!next) break;
                corners.push(next.b);
            }
            if (corners.length === 4) addFace(corners);
            else for (let i = group.start; i < group.start + group.count; i += 3) {
                addFace([rawIndex(i), rawIndex(i + 1), rawIndex(i + 2)]);
            }
        }
    } else {
        for (let i = 0; i + 2 < count; i += 3) {
            addFace([rawIndex(i), rawIndex(i + 1), rawIndex(i + 2)]);
        }
    }
    return { vertices, faces };
}

export function faceNormal(data, face) {
    const ids = face.vertices;
    if (ids.length < 3) return new THREE.Vector3(0, 1, 0);
    const a = new THREE.Vector3(...data.vertices[ids[0]]);
    for (let i = 1; i + 1 < ids.length; i++) {
        const b = new THREE.Vector3(...data.vertices[ids[i]]);
        const c = new THREE.Vector3(...data.vertices[ids[i + 1]]);
        const normal = b.sub(a).cross(c.sub(a));
        if (normal.lengthSq() > 1e-12) return normal.normalize();
    }
    return new THREE.Vector3(0, 1, 0);
}

function triangulateFace(data, face, normal) {
    const ids = face.vertices;
    if (ids.length === 3) return [[0, 1, 2]];
    const axis = new THREE.Vector3(Math.abs(normal.x), Math.abs(normal.y), Math.abs(normal.z));
    const points = ids.map((id) => {
        const [x, y, z] = data.vertices[id];
        if (axis.x >= axis.y && axis.x >= axis.z) return new THREE.Vector2(y, z);
        if (axis.y >= axis.z) return new THREE.Vector2(x, z);
        return new THREE.Vector2(x, y);
    });
    const triangles = THREE.ShapeUtils.triangulateShape(points, []);
    if (triangles.length) return triangles;
    return Array.from({ length: ids.length - 2 }, (_, index) => [0, index + 1, index + 2]);
}

export function buildEditableGeometry(data) {
    const geometry = new THREE.BufferGeometry();
    const positions = [], normals = [], uvs = [], triangleFaceIndices = [];
    const faceNormals = data.faces.map((face) => faceNormal(data, face));
    const incident = data.vertices.map(() => []);
    data.faces.forEach((face, index) => face.vertices.forEach((id) => incident[id]?.push(index)));
    const cornerTargets = data.vertices.map(() => new THREE.Vector3());
    if (data.faces.some(face => Number.isFinite(face.cornerAngle))) {
        data.faces.forEach((face, index) => face.vertices.forEach((id, corner, ids) => {
            const p = new THREE.Vector3(...data.vertices[id]);
            const a = new THREE.Vector3(...data.vertices[ids[(corner + ids.length - 1) % ids.length]]).sub(p);
            const b = new THREE.Vector3(...data.vertices[ids[(corner + 1) % ids.length]]).sub(p);
            const weight = a.lengthSq() > 1e-14 && b.lengthSq() > 1e-14 ? a.angleTo(b) : 1;
            cornerTargets[id].addScaledVector(faceNormals[index], weight);
        }));
        cornerTargets.forEach(normal => normal.normalize());
    }
    data.faces.forEach((face, faceIndex) => {
        const ids = face.vertices;
        for (const candidate of triangulateFace(data, face, faceNormals[faceIndex])) {
            const corners = [...candidate];
            const a = new THREE.Vector3(...data.vertices[ids[corners[0]]]);
            const b = new THREE.Vector3(...data.vertices[ids[corners[1]]]);
            const c = new THREE.Vector3(...data.vertices[ids[corners[2]]]);
            const triangleNormal = b.sub(a).cross(c.sub(a));
            if (triangleNormal.lengthSq() <= 1e-12) continue;
            if (triangleNormal.dot(faceNormals[faceIndex]) < 0) [corners[1], corners[2]] = [corners[2], corners[1]];
            const materialIndex = Math.max(0, Math.floor(Number(face.materialIndex) || 0));
            const lastGroup = geometry.groups.at(-1);
            if (lastGroup?.materialIndex === materialIndex) lastGroup.count += 3;
            else geometry.addGroup(positions.length / 3, 3, materialIndex);
            for (const corner of corners) {
                const id = ids[corner];
                const point = data.vertices[id];
                const normal = new THREE.Vector3();
                for (const neighbor of incident[id] || []) {
                    if (faceNormals[neighbor].dot(faceNormals[faceIndex]) > 0.707) normal.add(faceNormals[neighbor]);
                }
                normal.normalize();
                if (Number.isFinite(face.cornerAngle)) {
                    // Match NormalCornerEditHelper: angle-weighted target, with a
                    // maximum angular deflection from this polygon's flat normal.
                    normal.copy(faceNormals[faceIndex]);
                    const target = cornerTargets[id];
                    const tangent = target.clone().addScaledVector(normal, -target.dot(normal));
                    if (target.lengthSq() > 1e-14 && tangent.lengthSq() > 1e-14) {
                        const angle = Math.min(normal.angleTo(target), THREE.MathUtils.degToRad(89.9),
                            THREE.MathUtils.degToRad(Math.max(0, Math.min(90, face.cornerAngle))));
                        normal.multiplyScalar(Math.cos(angle)).addScaledVector(tangent.normalize(), Math.sin(angle)).normalize();
                    }
                }
                positions.push(point[0], point[1], point[2]);
                normals.push(normal.x, normal.y, normal.z);
                const uv = face.uvs?.[corner] || [0, 0];
                uvs.push(uv[0], uv[1]);
            }
            triangleFaceIndices.push(faceIndex);
        }
    });
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geometry.userData.triangleFaceIndices = triangleFaceIndices;
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return geometry;
}

export function listEditableEdges(data) {
    const edges = new Map();
    data.faces.forEach((face, faceIndex) => {
        face.vertices.forEach((a, i) => {
            const b = face.vertices[(i + 1) % face.vertices.length];
            const key = a < b ? `${a}:${b}` : `${b}:${a}`;
            if (!edges.has(key)) edges.set(key, { a, b, faces: [] });
            edges.get(key).faces.push(faceIndex);
        });
    });
    return [...edges.values()];
}

export function extrudeEditableFace(data, faceIndex, distance = 0.25) {
    const face = data.faces[faceIndex];
    if (!face) return -1;
    const normal = faceNormal(data, face);
    const top = face.vertices.map((id) => {
        const point = data.vertices[id];
        data.vertices.push([point[0] + normal.x * distance, point[1] + normal.y * distance, point[2] + normal.z * distance]);
        return data.vertices.length - 1;
    });
    const sides = face.vertices.map((id, i) => ({ ...face,
        vertices: [id, face.vertices[(i + 1) % face.vertices.length], top[(i + 1) % top.length], top[i]],
        uvs: [[0, 0], [1, 0], [1, 1], [0, 1]]
    }));
    data.faces.splice(faceIndex, 1, ...sides, { ...face, vertices: top, uvs: face.uvs.map((uv) => [...uv]) });
    return faceIndex + sides.length;
}

export function subdivideEditableEdge(data, edge) {
    if (!edge || !data.vertices[edge.a] || !data.vertices[edge.b]) return -1;
    const a = data.vertices[edge.a], b = data.vertices[edge.b];
    data.vertices.push(a.map((value, axis) => (value + b[axis]) * 0.5));
    const midpoint = data.vertices.length - 1;
    data.faces.forEach((face) => {
        const ids = [], uvs = [];
        face.vertices.forEach((id, i) => {
            const next = face.vertices[(i + 1) % face.vertices.length];
            ids.push(id);
            uvs.push(face.uvs[i]);
            if (!((id === edge.a && next === edge.b) || (id === edge.b && next === edge.a))) return;
            ids.push(midpoint);
            uvs.push(face.uvs[i].map((value, axis) => (
                value + face.uvs[(i + 1) % face.uvs.length][axis]
            ) * 0.5));
        });
        face.vertices = ids;
        face.uvs = uvs;
    });
    splitEditableSeams(data,new Map([[edge.a<edge.b?`${edge.a}:${edge.b}`:`${edge.b}:${edge.a}`,[edge.a,midpoint,edge.b]]]));
    return midpoint;
}

const edgeKey = (a, b) => a < b ? `${a}:${b}` : `${b}:${a}`;

export function collectEditableEdgeRing(data, startEdge) {
    if (!startEdge) return [];
    const edges = listEditableEdges(data);
    const byKey = new Map(edges.map((edge) => [edgeKey(edge.a, edge.b), edge]));
    const pending = [startEdge];
    const visited = new Set();
    while (pending.length) {
        const edge = pending.pop();
        const key = edgeKey(edge.a, edge.b);
        if (visited.has(key) || !byKey.has(key)) continue;
        visited.add(key);
        for (const faceIndex of byKey.get(key).faces) {
            const face = data.faces[faceIndex];
            if (face?.vertices.length !== 4) continue;
            const side = face.vertices.findIndex((a, index) =>
                edgeKey(a, face.vertices[(index + 1) % 4]) === key);
            if (side < 0) continue;
            const opposite = edgeKey(face.vertices[(side + 2) % 4], face.vertices[(side + 3) % 4]);
            if (byKey.has(opposite) && !visited.has(opposite)) pending.push(byKey.get(opposite));
        }
    }
    return edges.filter((edge) => visited.has(edgeKey(edge.a, edge.b)));
}

export function subdivideEditableEdges(data, selectedEdges) {
    const chosen = new Map();
    for (const edge of selectedEdges || []) {
        if (edge && data.vertices[edge.a] && data.vertices[edge.b]) chosen.set(edgeKey(edge.a, edge.b), edge);
    }
    if (!chosen.size) return { midpoints: [], newEdgeKeys: [] };
    const midpointByEdge = new Map();
    for (const [key, edge] of chosen) {
        const a = data.vertices[edge.a], b = data.vertices[edge.b];
        const id = data.vertices.push(a.map((value, axis) => (value + b[axis]) * 0.5)) - 1;
        midpointByEdge.set(key, id);
    }
    const faces = [];
    const faceSources = [];
    const newEdgeKeys = new Set();
    data.faces.forEach((face, faceIndex) => {
        const ids = [], uvs = [], cutPositions = [];
        const count = face.vertices.length;
        for (let index = 0; index < count; index++) {
            const a = face.vertices[index], b = face.vertices[(index + 1) % count];
            ids.push(a);
            uvs.push([...face.uvs[index]]);
            const midpoint = midpointByEdge.get(edgeKey(a, b));
            if (midpoint === undefined) continue;
            const nextUv = face.uvs[(index + 1) % count];
            ids.push(midpoint);
            uvs.push(face.uvs[index].map((value, axis) => (value + nextUv[axis]) * 0.5));
            cutPositions.push(ids.length - 1);
            newEdgeKeys.add(edgeKey(a, midpoint));
            newEdgeKeys.add(edgeKey(midpoint, b));
        }
        if (cutPositions.length === 3 && count === 3) {
            for (let index = 0; index < 3; index++) {
                const start = index * 2;
                faces.push({ ...face, vertices: [ids[start], ids[start + 1], ids[(start + 5) % 6]],
                    uvs: [uvs[start], uvs[start + 1], uvs[(start + 5) % 6]].map((uv) => [...uv]) });
                faceSources.push(faceIndex);
            }
            faces.push({ ...face, vertices: [ids[1], ids[3], ids[5]], uvs: [uvs[1], uvs[3], uvs[5]].map((uv) => [...uv]) });
            faceSources.push(faceIndex);
            newEdgeKeys.add(edgeKey(ids[1], ids[3]));
            newEdgeKeys.add(edgeKey(ids[3], ids[5]));
            newEdgeKeys.add(edgeKey(ids[5], ids[1]));
        } else if (cutPositions.length === count && count >= 4) {
            const center = [0, 0, 0], centerUv = [0, 0];
            for (let index = 0; index < count; index++) {
                const point = data.vertices[face.vertices[index]];
                for (let axis = 0; axis < 3; axis++) center[axis] += point[axis] / count;
                for (let axis = 0; axis < 2; axis++) centerUv[axis] += face.uvs[index][axis] / count;
            }
            const centerId = data.vertices.push(center) - 1;
            for (let index = 0; index < count; index++) {
                const start = index * 2;
                faces.push({ ...face, vertices: [ids[start], ids[start + 1], centerId, ids[(start + ids.length - 1) % ids.length]],
                    uvs: [uvs[start], uvs[start + 1], centerUv, uvs[(start + ids.length - 1) % ids.length]].map((uv) => [...uv]) });
                faceSources.push(faceIndex);
                newEdgeKeys.add(edgeKey(ids[start + 1], centerId));
            }
        } else if (cutPositions.length >= 2) {
            let [start, end] = cutPositions;
            if (cutPositions.length > 2 && count === 4) {
                const opposite = cutPositions.find((position) => (position - start + ids.length) % ids.length === 4);
                if (opposite !== undefined) end = opposite;
            }
            const firstIds = ids.slice(start, end + 1), firstUvs = uvs.slice(start, end + 1);
            const secondIds = ids.slice(end).concat(ids.slice(0, start + 1));
            const secondUvs = uvs.slice(end).concat(uvs.slice(0, start + 1));
            faces.push({ ...face, vertices: firstIds, uvs: firstUvs }, { ...face, vertices: secondIds, uvs: secondUvs });
            faceSources.push(faceIndex, faceIndex);
            newEdgeKeys.add(edgeKey(ids[start], ids[end]));
        } else {
            faces.push({ ...face, vertices: ids, uvs });
            faceSources.push(faceIndex);
        }
    });
    data.faces = faces;
    splitEditableSeams(data,new Map([...midpointByEdge].map(([key,id])=>{const [a,b]=key.split(':').map(Number);return[key,[a,id,b]];})));
    return { midpoints: [...midpointByEdge.values()], newEdgeKeys: [...newEdgeKeys], faceSources };
}

export function subdivideEditableFace(data, faceIndex) {
    const face = data.faces[faceIndex];
    if (!face) return [];
    const count = face.vertices.length;
    const center = [0, 0, 0], centerUv = [0, 0];
    const midpoints = [];
    for (let i = 0; i < count; i++) {
        const point = data.vertices[face.vertices[i]];
        const next = data.vertices[face.vertices[(i + 1) % count]];
        const uv = face.uvs[i], nextUv = face.uvs[(i + 1) % count];
        for (let axis = 0; axis < 3; axis++) center[axis] += point[axis] / count;
        for (let axis = 0; axis < 2; axis++) centerUv[axis] += uv[axis] / count;
        data.vertices.push(point.map((value, axis) => (value + next[axis]) * 0.5));
        midpoints.push({ id: data.vertices.length - 1, uv: uv.map((value, axis) => (value + nextUv[axis]) * 0.5) });
    }
    data.vertices.push(center);
    const centerId = data.vertices.length - 1;
    const splitEdges = new Map(face.vertices.map((id, i) => {
        const next = face.vertices[(i + 1) % count];
        return [id < next ? `${id}:${next}` : `${next}:${id}`, midpoints[i].id];
    }));
    data.faces.forEach((neighbor, index) => {
        if (index === faceIndex) return;
        const ids = [], uvs = [];
        neighbor.vertices.forEach((id, i) => {
            const next = neighbor.vertices[(i + 1) % neighbor.vertices.length];
            ids.push(id);
            uvs.push(neighbor.uvs[i]);
            const midpoint = splitEdges.get(id < next ? `${id}:${next}` : `${next}:${id}`);
            if (midpoint === undefined) return;
            ids.push(midpoint);
            uvs.push(neighbor.uvs[i].map((value, axis) => (
                value + neighbor.uvs[(i + 1) % neighbor.uvs.length][axis]
            ) * 0.5));
        });
        neighbor.vertices = ids;
        neighbor.uvs = uvs;
    });
    const newFaces = face.vertices.map((id, i) => ({ ...face,
        vertices: [id, midpoints[i].id, centerId, midpoints[(i + count - 1) % count].id],
        uvs: [face.uvs[i], midpoints[i].uv, centerUv, midpoints[(i + count - 1) % count].uv].map((uv) => [...uv])
    }));
    data.faces.splice(faceIndex, 1, ...newFaces);
    return newFaces.map((_, index) => faceIndex + index);
}
