import * as THREE from 'three';
import { getEditableSeamKeys, splitEditableSeams, remapEditableSeams } from './EditableMeshSeams.js?v=1';
import { calculateVertexIdsNormal } from './kokraf/AlignedNormalUtils.js';
import { KnifeCut } from './kokraf/KnifeCut.js?v=2';
import { buildEditableGeometry } from './EditableMesh.js?v=7';
import { createMeshSurfaceQuery } from './MeshSurfaceQuery.js?v=2';
import { MeshData } from './kokraf/MeshData.js';

const cross = (a, b) => a.x * b.y - a.y * b.x;
const key = point => point.map(value => Math.round(value * 1e8)).join(':');
const edgeKey = (a, b) => a < b ? `${a}:${b}` : `${b}:${a}`;
function withinScreenSegment(a, b, point, camera) {
    const start = a.clone().project(camera), end = b.clone().project(camera), p = point.clone().project(camera);
    const dx = end.x - start.x, dy = end.y - start.y, lengthSq = dx * dx + dy * dy;
    const t = ((p.x - start.x) * dx + (p.y - start.y) * dy) / (lengthSq || 1);
    return lengthSq > 1e-18 && t >= -1e-6 && t <= 1 + 1e-6;
}
const area = points => points.reduce((sum, a, i) => sum + cross(a, points[(i + 1) % points.length]), 0) / 2;
function inside(point, polygon) {
    let result = false;
    for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const a = polygon[i], b = polygon[j];
        if ((a.y > point.y) !== (b.y > point.y) && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) result = !result;
    }
    return result;
}
function onSegment(point, a, b, epsilon = 1e-7) {
    const delta = b.clone().sub(a), offset = point.clone().sub(a);
    const t = offset.dot(delta) / (delta.lengthSq() || 1);
    return t >= -epsilon && t <= 1 + epsilon && offset.clone().addScaledVector(delta, -t).lengthSq() < epsilon * epsilon ? t : null;
}

function splitFaceGraph(segments, to2, pointAt, addPoint) {
    const cuts = segments.map(segment => [...segment]);
    for (let i = 0; i < segments.length; i++) for (let j = i + 1; j < segments.length; j++) {
        const [a, b] = segments[i].map(id => to2(pointAt(id))), [c, d] = segments[j].map(id => to2(pointAt(id)));
        const ab = b.clone().sub(a), cd = d.clone().sub(c), denominator = cross(ab, cd);
        if (Math.abs(denominator) < 1e-12) continue;
        const delta = c.clone().sub(a), t = cross(delta, cd) / denominator, u = cross(delta, ab) / denominator;
        if (t < -1e-8 || t > 1 + 1e-8 || u < -1e-8 || u > 1 + 1e-8) continue;
        const id = addPoint(pointAt(segments[i][0]).clone().lerp(pointAt(segments[i][1]), THREE.MathUtils.clamp(t, 0, 1)));
        cuts[i].push(id); cuts[j].push(id);
    }
    const all = [...new Set(cuts.flat())], adjacency = new Map();
    const link = (a, b) => {
        if (a === b) return;
        if (!adjacency.has(a)) adjacency.set(a, new Set());
        if (!adjacency.has(b)) adjacency.set(b, new Set());
        adjacency.get(a).add(b); adjacency.get(b).add(a);
    };
    segments.forEach(([a, b]) => {
        const start = pointAt(a), end = pointAt(b);
        const ordered = all.map(id => ({ id, t: onSegment(pointAt(id), start, end) })).filter(item => item.t !== null).sort((a, b) => a.t - b.t);
        for (let i = 1; i < ordered.length; i++) link(ordered[i - 1].id, ordered[i].id);
    });
    // An unfinished stroke inside a face does not split a polygon yet.
    const loose = [...adjacency.keys()].filter(id => adjacency.get(id).size < 2);
    while (loose.length) {
        const id = loose.pop();
        for (const neighbor of adjacency.get(id) || []) {
            adjacency.get(neighbor).delete(id);
            if (adjacency.get(neighbor).size < 2) loose.push(neighbor);
        }
        adjacency.delete(id);
    }
    const ordered = new Map([...adjacency].map(([id, neighbors]) => {
        const point = to2(pointAt(id));
        return [id, [...neighbors].sort((a, b) => {
            const p = to2(pointAt(a)).sub(point), q = to2(pointAt(b)).sub(point);
            return Math.atan2(p.y, p.x) - Math.atan2(q.y, q.x);
        })];
    }));
    const visited = new Set(), loops = [];
    for (const [start, neighbors] of ordered) for (const next of neighbors) {
        if (visited.has(`${start}:${next}`)) continue;
        let a = start, b = next;
        const loop = [];
        while (!visited.has(`${a}:${b}`)) {
            visited.add(`${a}:${b}`); loop.push(a);
            const targets = ordered.get(b), index = targets.indexOf(a);
            [a, b] = [b, targets[(index - 1 + targets.length) % targets.length]];
        }
        if (a !== start || b !== next || loop.length < 3 || new Set(loop).size !== loop.length) continue;
        const points = loop.map(id => to2(pointAt(id)));
        if (area(points) > 1e-12) loops.push({ ids: loop, points, area: area(points), children: [] });
    }
    // Closed interior strokes partition the face into an inner polygon and a
    // surrounding region. Triangulate only that surrounding region with holes.
    for (const loop of loops) {
        const triangle = THREE.ShapeUtils.triangulateShape(loop.points.map(p => p.clone()), [])[0];
        if (!triangle) continue;
        const sample = triangle.reduce((sum, id) => sum.add(loop.points[id]), new THREE.Vector2()).divideScalar(3);
        const parent = loops.filter(other => other.area > loop.area + 1e-10 && inside(sample, other.points)).sort((a,b) => a.area - b.area)[0];
        if (parent) parent.children.push(loop);
    }
    return loops.flatMap(loop => {
        if (!loop.children.length) return [loop.ids];
        const ids = [loop.ids, ...loop.children.map(child => child.ids)].flat();
        return THREE.ShapeUtils.triangulateShape(loop.points.map(p => p.clone()), loop.children.map(child => child.points.map(p => p.clone())))
            .map(triangle => triangle.map(index => ids[index]));
    });
}

// Interactive cut planes follow Kokraf KnifeOps. The planar graph also handles
// chained bends and closed strokes entirely inside a face.
export function knifeEditableMesh(data, strokes, matrixWorld, camera, { cutThrough = false, visibleFaceIndices = null } = {}) {
    const empty = { changed: false, newEdgeKeys: [] };
    if (!camera || !strokes.some(stroke => stroke.length > 1)) return empty;
    const before = data, vertices = data.vertices.map(point => [...point]);
    const inverse = matrixWorld.clone().invert(), vertexMap = new Map(vertices.map((point, id) => [key(point), id]));
    const pointAt = id => new THREE.Vector3(...vertices[id]);
    const addPoint = point => {
        const coords = point.toArray(), token = key(coords);
        if (!vertexMap.has(token)) vertexMap.set(token, vertices.push(coords) - 1);
        return vertexMap.get(token);
    };
    const visible=visibleFaceIndices?new Set(visibleFaceIndices):null;
    const faceIds=data.faces.flatMap((_,id)=>!visible||visible.has(id)?[id]:[]);
    const sourceGeometry = buildEditableGeometry({...data,faces:faceIds.map(id=>data.faces[id])});
    sourceGeometry.userData.triangleFaceIndices=sourceGeometry.userData.triangleFaceIndices.map(id=>faceIds[id]);
    const surface = createMeshSurfaceQuery(sourceGeometry, matrixWorld, camera, { data });
    const topology = new MeshData();
    data.vertices.forEach(point => topology.addVertex(new THREE.Vector3(...point)));
    data.faces.forEach(face => topology.addFace(face.vertices.map(id => topology.getVertex(id))));
    const cameraPosition = camera.getWorldPosition(new THREE.Vector3());
    camera.updateMatrixWorld(true);
    function visibleIntervals(p, q, breaks, faceIndex) {
        if (cutThrough) return [[p, q]];
        const a = p.clone().applyMatrix4(matrixWorld).project(camera), b = q.clone().applyMatrix4(matrixWorld).project(camera);
        const dx = b.x - a.x, dy = b.y - a.y, lengthSq = dx * dx + dy * dy;
        if (lengthSq < 1e-18) return [];
        const cuts = [0, 1];
        for (const point of breaks) {
            const t = ((point.x-a.x)*dx+(point.y-a.y)*dy)/lengthSq;
            if (t > 1e-7 && t < 1-1e-7) cuts.push(t);
        }
        const sorted = [...new Set(cuts.map(t => Math.round(t*1e9)/1e9))].sort((a,b)=>a-b);
        const view = point => point.clone().applyMatrix4(matrixWorld).applyMatrix4(camera.matrixWorldInverse);
        const wa = camera.isPerspectiveCamera ? -view(p).z : 1, wb = camera.isPerspectiveCamera ? -view(q).z : 1;
        const at = t => p.clone().lerp(q, t * wa / (wb*(1-t)+t*wa));
        const intervals = [];
        let start = null;
        for (let i=1;i<sorted.length;i++) {
            const visible = surface.visibleLocal(at((sorted[i-1]+sorted[i])/2), { faceIndex, boundaryTolerance: false });
            if (visible && start === null) start = sorted[i-1];
            if (start !== null && (!visible || i === sorted.length-1)) {
                intervals.push([at(start),at(visible ? sorted[i] : sorted[i-1])]); start = null;
            }
        }
        return intervals;
    }
    const facePlans = data.faces.map((face,index) => {
        const points = face.vertices.map(pointAt), origin = points[0];
        const normal = calculateVertexIdsNormal({ getVertex: id => ({ position: pointAt(id) }) }, face.vertices);
        const u = points.find(point => point.distanceToSquared(origin) > 1e-16)?.clone().sub(origin).normalize() || new THREE.Vector3(1,0,0);
        const v = normal.clone().cross(u).normalize();
        const to2 = point => { const delta = point.clone().sub(origin); return new THREE.Vector2(delta.dot(u), delta.dot(v)); };
        return { face, index, points, normal, origin, to2, polygon: points.map(to2), segments: [] };
    });
    for (const stroke of strokes) for (let index = 1; index < stroke.length; index++) {
        const a = new THREE.Vector3(...stroke[index - 1]).applyMatrix4(matrixWorld), b = new THREE.Vector3(...stroke[index]).applyMatrix4(matrixWorld);
        if (a.distanceToSquared(b) < 1e-16) continue;
        const view = camera.isPerspectiveCamera ? cameraPosition.clone().sub(a.clone().add(b).multiplyScalar(0.5)) : camera.getWorldDirection(new THREE.Vector3()).negate();
        const planeNormal = b.clone().sub(a).cross(view).normalize();
        if (planeNormal.lengthSq() < 1e-12) continue;
        const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(planeNormal, a);
        const localA = stroke[index-1], localB = stroke[index];
        const endpoint = (position, local) => ({ position, snapVertexId: vertexMap.get(key(local)) ?? null });
        const cutPlan = KnifeCut.computeCutPlan(topology,matrixWorld,camera,endpoint(a,localA),endpoint(b,localB),[...topology.edges.keys()]);
        // Visibility can change at any projected occluder edge, even when both
        // endpoints and the center of a long cut happen to be visible.
        const breaks = [], sourcePosition = sourceGeometry.getAttribute('position');
        for (let i=0;!cutThrough && i<sourcePosition.count;i+=3) for (let j=0;j<3;j++) {
            const p = new THREE.Vector3().fromBufferAttribute(sourcePosition,i+j).applyMatrix4(matrixWorld);
            const q = new THREE.Vector3().fromBufferAttribute(sourcePosition,i+(j+1)%3).applyMatrix4(matrixWorld);
            const intersection = plane.intersectLine(new THREE.Line3(p,q),new THREE.Vector3());
            if (intersection && withinScreenSegment(a,b,intersection,camera)) breaks.push(intersection.project(camera));
        }
        for (const plan of facePlans) {
            if(visible&&!visible.has(plan.index))continue;
            const intersections = [];
            for (const point of cutPlan.points) {
                const local = point.position.clone().applyMatrix4(inverse);
                if (plan.points.some((p,side) => onSegment(local,p,plan.points[(side+1)%plan.points.length]) !== null)) intersections.push(point.position);
            }
            for (const endpoint of [a, b]) {
                const local = endpoint.clone().applyMatrix4(inverse);
                if (Math.abs(local.clone().sub(plan.origin).dot(plan.normal)) < 1e-7
                    && (inside(plan.to2(local), plan.polygon) || plan.points.some((p,i) => onSegment(local,p,plan.points[(i+1)%plan.points.length]) !== null))) intersections.push(endpoint.clone());
            }
            const ordered = KnifeCut.dedupePoints(intersections.map(position => ({ position })), a, 1e-7).map(item => item.position.clone().applyMatrix4(inverse));
            for (let i = 1; i < ordered.length; i++) {
                const p = ordered[i - 1], q = ordered[i], midpoint = p.clone().lerp(q, 0.5);
                const retracesBoundary = plan.points.some((start, side) => {
                    const end = plan.points[(side + 1) % plan.points.length];
                    return onSegment(p, start, end) !== null && onSegment(q, start, end) !== null;
                });
                if (retracesBoundary) continue;
                if (!inside(plan.to2(midpoint), plan.polygon)) continue;
                for (const [start,end] of visibleIntervals(p,q,breaks,plan.index)) plan.segments.push([addPoint(start),addPoint(end)]);
            }
        }
    }
    const boundaryPoints = vertices.map((_, id) => id).filter(id => id >= before.vertices.length);
    const faces = [], cutEdges = new Set(),seams=getEditableSeamKeys(data),seamChains=new Map();
    for (const plan of facePlans) {
        const face = plan.face, segments = [...plan.segments];
        let splitBoundary = false;
        for (let side = 0; side < face.vertices.length; side++) {
            const a = face.vertices[side], b = face.vertices[(side + 1) % face.vertices.length];
            const ids = [a, ...boundaryPoints.filter(id => onSegment(pointAt(id), pointAt(a), pointAt(b)) !== null), b]
                .sort((p,q) => pointAt(p).distanceToSquared(pointAt(a)) - pointAt(q).distanceToSquared(pointAt(a)));
            if (ids.length > 2) splitBoundary = true;
            if(seams.has(edgeKey(a,b)))seamChains.set(edgeKey(a,b),ids);
            for (let i = 1; i < ids.length; i++) segments.push([ids[i-1], ids[i]]);
        }
        if (!segments.length || (!plan.segments.length && !splitBoundary)) {
            faces.push({ ...face, vertices: [...face.vertices], uvs: face.uvs.map(uv => [...uv]) });
            continue;
        }
        const loops = splitFaceGraph(segments, plan.to2, pointAt, addPoint);
        const triangles = THREE.ShapeUtils.triangulateShape(plan.polygon.map(p => p.clone()), []);
        function uvAt(id) {
            const direct = face.vertices.indexOf(id);
            if (direct >= 0) return [...face.uvs[direct]];
            const p = pointAt(id), bary = new THREE.Vector3();
            for (const triangle of triangles) {
                THREE.Triangle.getBarycoord(p, ...triangle.map(index => plan.points[index]), bary);
                if (Math.min(bary.x,bary.y,bary.z) < -1e-6) continue;
                return [0,1].map(axis => triangle.reduce((sum,index,corner) => sum + face.uvs[index][axis] * bary.getComponent(corner), 0));
            }
            return [...face.uvs[0]];
        }
        for (const ids of loops.length ? loops : [face.vertices]) {
            faces.push({ ...face, vertices: ids, uvs: ids.map(uvAt) });
            if (plan.segments.length) ids.forEach((id,i) => {
                const next = ids[(i+1)%ids.length], midpoint = pointAt(id).lerp(pointAt(next),0.5);
                if (plan.segments.some(([a,b]) => onSegment(midpoint,pointAt(a),pointAt(b)) !== null)) cutEdges.add(edgeKey(id,next));
            });
        }
    }
    surface.dispose(); sourceGeometry.dispose();
    if (!cutEdges.size) return empty;
    if(data.seams){data.faces=faces;splitEditableSeams(data,seamChains);}
    const used = new Set(faces.flatMap(face => face.vertices)), remap = new Map();
    data.vertices = vertices.filter((point, id) => {
        if (id >= before.vertices.length && !used.has(id)) return false;
        remap.set(id, remap.size); return true;
    });
    data.faces = faces.map(face => ({ ...face, vertices: face.vertices.map(id => remap.get(id)) }));
    remapEditableSeams(data,remap);
    return { changed: true, newEdgeKeys: [...cutEdges].map(token => {
        const [a,b] = token.split(':').map(Number); return edgeKey(remap.get(a),remap.get(b));
    }) };
}
