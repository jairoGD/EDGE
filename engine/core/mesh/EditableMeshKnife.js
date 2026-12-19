import * as THREE from 'three';
import { getEditableSeamKeys, splitEditableSeams, remapEditableSeams } from './EditableMeshSeams.js?v=1';
import { calculateVertexIdsNormal } from './kokraf/AlignedNormalUtils.js';
import { buildEditableGeometry } from './EditableMesh.js?v=10';
import { createMeshSurfaceQuery } from './MeshSurfaceQuery.js?v=3';
import { createKnifeStrokeProjection, intersectKnifeTriangle } from './EditableMeshKnifeSurface.js?v=1';

const cross = (a, b) => a.x * b.y - a.y * b.x;
const key = point => point.map(value => Math.round(value * 1e8)).join(':');
const edgeKey = (a, b) => a < b ? `${a}:${b}` : `${b}:${a}`;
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

// The cut follows the rendered surface. The graph partitions editable polygons
// after the visible spans of all strokes are known.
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
    const cameraPosition = camera.getWorldPosition(new THREE.Vector3());
    camera.updateMatrixWorld(true);
    function visibleIntervals(span, breaks, faceIndex) {
        const { start: first, end: last, at } = span;
        if (cutThrough) return [[at(first), at(last)]];
        const sorted = [first, ...breaks.filter(t => t > first + 1e-9 && t < last - 1e-9), last];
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
        const extent = new THREE.Box3().setFromPoints(points).getSize(new THREE.Vector3()).length();
        const planeTolerance = Math.max(1e-12, extent * 1e-9, origin.length() * Number.EPSILON * 16);
        const u = points.find(point => point.distanceToSquared(origin) > 1e-16)?.clone().sub(origin).projectOnPlane(normal).normalize() || new THREE.Vector3(1,0,0);
        const v = normal.clone().cross(u).normalize();
        const to2 = point => { const delta = point.clone().sub(origin); return new THREE.Vector2(delta.dot(u), delta.dot(v)); };
        const warped = points.some(point => Math.abs(point.clone().sub(origin).dot(normal)) > planeTolerance);
        return { face, index, points, to2, warped, planeTolerance, triangles: [], segments: [] };
    });
    const { triangleFaceIndices, triangleCornerIndices } = sourceGeometry.userData;
    triangleFaceIndices.forEach((faceIndex, index) => {
        const plan = facePlans[faceIndex];
        const corners = triangleCornerIndices.slice(index * 3, index * 3 + 3);
        plan.triangles.push({ corners, points: corners.map(corner => plan.points[corner]) });
    });
    const cuttableFaces = faceIds.map(id => facePlans[id]);
    function retracesBoundary(plan, p, q) {
        return plan.points.some((start, side) => {
            const end = plan.points[(side + 1) % plan.points.length];
            return onSegment(p, start, end) !== null && onSegment(q, start, end) !== null;
        });
    }
    function mergeCoplanarSpans(spans, projection) {
        const ordered = [...spans].sort((a,b) => a.start - b.start);
        const merged = [];
        for (const span of ordered) {
            const previous = merged.at(-1);
            if (!previous || span.start > previous.end + 1e-9) merged.push(span);
            else if (span.end > previous.end) {
                merged[merged.length - 1] = projection.clip(previous.at(previous.start), span.at(span.end), matrixWorld) || previous;
            }
        }
        return merged;
    }
    const localCameraPosition = cameraPosition.applyMatrix4(inverse);
    const localViewDirection = camera.getWorldDirection(new THREE.Vector3()).transformDirection(inverse).negate();
    for (const stroke of strokes) for (let index = 1; index < stroke.length; index++) {
        const localA = new THREE.Vector3(...stroke[index - 1]), localB = new THREE.Vector3(...stroke[index]);
        const a = localA.clone().applyMatrix4(matrixWorld), b = localB.clone().applyMatrix4(matrixWorld);
        const projection = createKnifeStrokeProjection(a, b, camera);
        if (!projection) continue;
        const view = camera.isPerspectiveCamera ? localCameraPosition.clone().sub(localA) : localViewDirection;
        const planeNormal = localB.clone().sub(localA).cross(view).normalize();
        if (planeNormal.lengthSq() < 1e-12) continue;
        const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(planeNormal, localA);
        const sections = [];
        const breaks = new Set();
        for (const plan of cuttableFaces) {
            const spans = [];
            for (const triangle of plan.triangles) {
                const segment = intersectKnifeTriangle(triangle.points, plane, plan.planeTolerance);
                if (!segment) continue;
                const span = projection.clip(...segment, matrixWorld);
                if (!span) continue;
                spans.push(span);
                breaks.add(Math.round(span.start * 1e9) / 1e9);
                breaks.add(Math.round(span.end * 1e9) / 1e9);
            }
            if (spans.length) sections.push({ plan, spans });
        }
        // Projected triangle boundaries divide the stroke into visibility intervals.
        const orderedBreaks = [...breaks].sort((a,b) => a - b);
        for (const { plan, spans } of sections) {
            for (const span of plan.warped ? spans : mergeCoplanarSpans(spans, projection)) {
                for (const [p,q] of visibleIntervals(span, orderedBreaks, plan.index)) {
                    if (!retracesBoundary(plan, p, q)) plan.segments.push([addPoint(p),addPoint(q)]);
                }
            }
        }
    }
    const boundaryPoints = vertices.map((_, id) => id).filter(id => id >= before.vertices.length);
    const faces = [], cutEdges = new Set(),seams=getEditableSeamKeys(data),seamChains=new Map();
    for (const plan of facePlans) {
        const face = plan.face, boundary = [];
        let splitBoundary = false;
        for (let side = 0; side < face.vertices.length; side++) {
            const a = face.vertices[side], b = face.vertices[(side + 1) % face.vertices.length];
            const ids = [a, ...boundaryPoints.filter(id => onSegment(pointAt(id), pointAt(a), pointAt(b)) !== null), b]
                .sort((p,q) => pointAt(p).distanceToSquared(pointAt(a)) - pointAt(q).distanceToSquared(pointAt(a)));
            if (ids.length > 2) splitBoundary = true;
            if(seams.has(edgeKey(a,b)))seamChains.set(edgeKey(a,b),ids);
            for (let i = 1; i < ids.length; i++) boundary.push([ids[i-1], ids[i]]);
        }
        if (!plan.segments.length && !splitBoundary) {
            faces.push({ ...face, vertices: [...face.vertices], uvs: face.uvs.map(uv => [...uv]) });
            continue;
        }
        let loops = splitFaceGraph([...plan.segments, ...boundary], plan.to2, pointAt, addPoint);
        const isCut = (a,b) => plan.segments.some(([start,end]) =>
            onSegment(pointAt(a),pointAt(start),pointAt(end)) !== null
            && onSegment(pointAt(b),pointAt(start),pointAt(end)) !== null);
        if (plan.warped) {
            const completed = new Map();
            for (const loop of loops) loop.forEach((a, corner) => {
                const b = loop[(corner + 1) % loop.length];
                if (isCut(a,b)) completed.set(edgeKey(a,b), [a,b]);
            });
            if (completed.size || splitBoundary) {
                // Keep the original folds so retriangulating the pieces cannot
                // move the surface. Only add them after pruning unfinished cuts.
                const outerEdges = new Set(face.vertices.map((a, corner) => edgeKey(a, face.vertices[(corner + 1) % face.vertices.length])));
                const folds = new Map();
                for (const { corners } of plan.triangles) corners.forEach((corner, index) => {
                    const a = face.vertices[corner], b = face.vertices[corners[(index + 1) % corners.length]];
                    const key = edgeKey(a,b);
                    if (!outerEdges.has(key)) folds.set(key, [a,b]);
                });
                loops = splitFaceGraph([...boundary, ...completed.values(), ...folds.values()], plan.to2, pointAt, addPoint);
            }
        }
        function uvAt(id) {
            const direct = face.vertices.indexOf(id);
            if (direct >= 0) return [...face.uvs[direct]];
            const p = pointAt(id), bary = new THREE.Vector3();
            for (let i = 0; i < plan.points.length; i++) {
                const next = (i + 1) % plan.points.length;
                const t = onSegment(p, plan.points[i], plan.points[next]);
                if (t !== null) return face.uvs[i].map((value,axis) => THREE.MathUtils.lerp(value, face.uvs[next][axis], t));
            }
            for (const { corners, points } of plan.triangles) {
                if (!THREE.Triangle.getBarycoord(p, ...points, bary)) continue;
                if (Math.min(bary.x,bary.y,bary.z) < -1e-6) continue;
                const projected = points.reduce((sum, point, i) => sum.addScaledVector(point,bary.getComponent(i)), new THREE.Vector3());
                if (p.distanceToSquared(projected) > plan.planeTolerance ** 2) continue;
                return [0,1].map(axis => corners.reduce((sum,index,corner) => sum + face.uvs[index][axis] * bary.getComponent(corner), 0));
            }
            return [...face.uvs[0]];
        }
        for (const ids of loops.length ? loops : [face.vertices]) {
            faces.push({ ...face, vertices: ids, uvs: ids.map(uvAt) });
            if (plan.segments.length) ids.forEach((id,i) => {
                const next = ids[(i+1)%ids.length];
                if (isCut(id,next)) cutEdges.add(edgeKey(id,next));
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
