import { collectEditableEdgeRing } from './EditableMesh.js?v=7';
import { splitEditableSeams } from './EditableMeshSeams.js?v=1';

const keyOf = (a, b) => a < b ? `${a}:${b}` : `${b}:${a}`;

export function cutEditableEdgeRing(data, startEdge, requestedCuts = 1, requestedSlide = 0) {
    const ring = collectEditableEdgeRing(data, startEdge);
    const cuts = Math.max(1, Math.min(64, Math.trunc(requestedCuts) || 1));
    const slide = Math.max(-0.95, Math.min(0.95, Number(requestedSlide) || 0));
    if (!ring.length) return { cuts, faceSources: [], newEdgeKeys: [], loopEdgeKeys: [], vertices: [] };

    const ringByKey = new Map(ring.map((edge) => [keyOf(edge.a, edge.b), edge]));
    const oriented = new Map();
    const firstKey = keyOf(startEdge.a, startEdge.b);
    oriented.set(firstKey, { a: startEdge.a, b: startEdge.b });
    const pending = [firstKey];
    while (pending.length) {
        const key = pending.pop();
        const edge = ringByKey.get(key);
        if (!edge) continue;
        for (const faceIndex of edge.faces) {
            const face = data.faces[faceIndex];
            if (face?.vertices.length !== 4) continue;
            const side = face.vertices.findIndex((a, index) =>
                keyOf(a, face.vertices[(index + 1) % 4]) === key);
            if (side < 0) continue;
            const oppositeA = face.vertices[(side + 2) % 4];
            const oppositeB = face.vertices[(side + 3) % 4];
            const oppositeKey = keyOf(oppositeA, oppositeB);
            if (!ringByKey.has(oppositeKey) || oriented.has(oppositeKey)) continue;
            const followsSide = oriented.get(key).a === face.vertices[side];
            oriented.set(oppositeKey, followsSide
                ? { a: oppositeB, b: oppositeA } : { a: oppositeA, b: oppositeB });
            pending.push(oppositeKey);
        }
    }

    const newPoints = new Map();
    for (const edge of ring) {
        const direction = oriented.get(keyOf(edge.a, edge.b)) || edge;
        const a = data.vertices[direction.a], b = data.vertices[direction.b];
        const ids = [];
        for (let cut = 1; cut <= cuts; cut++) {
            const t = (cut + slide) / (cuts + 1);
            ids.push(data.vertices.push(a.map((value, axis) => value * (1 - t) + b[axis] * t)) - 1);
        }
        newPoints.set(keyOf(edge.a, edge.b), { a: direction.a, b: direction.b, ids });
    }

    const pointsOnEdge = (a, b) => {
        const entry = newPoints.get(keyOf(a, b));
        if (!entry) return [];
        return entry.a === a ? entry.ids : [...entry.ids].reverse();
    };
    const fractionOnEdge = (a, b, index) => {
        const entry = newPoints.get(keyOf(a, b));
        return (index + 1 + (entry?.a === a ? slide : -slide)) / (cuts + 1);
    };
    const uvChain = (a, b, startUv, endUv) => [
        [...startUv],
        ...pointsOnEdge(a, b).map((_, index) => startUv.map((value, axis) =>
            value * (1 - fractionOnEdge(a, b, index)) + endUv[axis] * fractionOnEdge(a, b, index))),
        [...endUv]
    ];
    const faces = [], faceSources = [], newEdgeKeys = new Set(), loopEdgeKeys = new Set();
    data.faces.forEach((face, faceIndex) => {
        const count = face.vertices.length;
        const sides = Array.from({ length: count }, (_, side) => {
            const a = face.vertices[side], b = face.vertices[(side + 1) % count];
            return pointsOnEdge(a, b);
        });
        const first = sides.findIndex((ids) => ids.length);
        const opposite = count === 4 && first >= 0 ? (first + 2) % 4 : -1;
        if (opposite >= 0 && sides[opposite].length) {
            const a = face.vertices[first], b = face.vertices[(first + 1) % 4];
            const c = face.vertices[(first + 2) % 4], d = face.vertices[(first + 3) % 4];
            const aChain = [a, ...sides[first], b];
            const bChain = [d, ...[...sides[opposite]].reverse(), c];
            const aUvs = uvChain(a, b, face.uvs[first], face.uvs[(first + 1) % 4]);
            const bUvs = uvChain(d, c, face.uvs[(first + 3) % 4], face.uvs[(first + 2) % 4]);
            for (let strip = 0; strip <= cuts; strip++) {
                faces.push({ ...face, vertices: [aChain[strip], aChain[strip + 1], bChain[strip + 1], bChain[strip]],
                    uvs: [aUvs[strip], aUvs[strip + 1], bUvs[strip + 1], bUvs[strip]].map((uv) => [...uv]) });
                faceSources.push(faceIndex);
            }
            for (let step = 1; step <= cuts; step++) {
                const key = keyOf(aChain[step], bChain[step]);
                newEdgeKeys.add(key);
                loopEdgeKeys.add(key);
            }
        } else {
            const ids = [], uvs = [];
            for (let side = 0; side < count; side++) {
                const a = face.vertices[side], b = face.vertices[(side + 1) % count];
                ids.push(a);
                uvs.push([...face.uvs[side]]);
                sides[side].forEach((id, index) => {
                    ids.push(id);
                    const t = fractionOnEdge(a, b, index);
                    uvs.push(face.uvs[side].map((value, axis) =>
                        value * (1 - t) + face.uvs[(side + 1) % count][axis] * t));
                });
            }
            faces.push({ ...face, vertices: ids, uvs });
            faceSources.push(faceIndex);
        }
    });
    for (const edge of ring) {
        const ids = [edge.a, ...pointsOnEdge(edge.a, edge.b), edge.b];
        for (let index = 0; index + 1 < ids.length; index++) newEdgeKeys.add(keyOf(ids[index], ids[index + 1]));
    }
    data.faces = faces;
    splitEditableSeams(data,new Map([...newPoints].map(([key,entry])=>[key,[entry.a,...entry.ids,entry.b]])));
    return { cuts, slide, faceSources, newEdgeKeys: [...newEdgeKeys], loopEdgeKeys: [...loopEdgeKeys],
        vertices: [...newPoints.values()].flatMap((entry) => entry.ids) };
}
