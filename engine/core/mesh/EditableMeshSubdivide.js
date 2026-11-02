import { listEditableEdges, subdivideEditableEdges } from './EditableMesh.js?v=7';
import { splitEditableSeams } from './EditableMeshSeams.js?v=1';

const keyOf = (a, b) => a < b ? `${a}:${b}` : `${b}:${a}`;
const mix = (a, b, t) => a.map((v, i) => v * (1 - t) + b[i] * t);

// Number of cuts, rather than repeated subdivision levels: n cuts make n+1
// equal segments, and a fully selected quad becomes an (n+1) square grid.
export function subdivideEditableSelection(data, selectedEdges, requestedCuts = 1) {
    const cuts = Math.max(1, Math.min(64, Math.trunc(requestedCuts) || 1));
    if (cuts === 1) return subdivideEditableEdges(data, selectedEdges);
    const segments = cuts + 1;
    const originalKeys = new Set(listEditableEdges(data).map(e => keyOf(e.a, e.b)));
    const chains = new Map();
    for (const edge of selectedEdges) {
        if (!edge || !data.vertices[edge.a] || !data.vertices[edge.b]) continue;
        const key = keyOf(edge.a, edge.b);
        if (chains.has(key)) continue;
        const ids = [edge.a];
        for (let i = 1; i <= cuts; i++) ids.push(data.vertices.push(mix(data.vertices[edge.a], data.vertices[edge.b], i / segments)) - 1);
        ids.push(edge.b);
        chains.set(key, ids);
    }
    const chain = (a, b) => {
        const ids = chains.get(keyOf(a, b));
        return ids ? (ids[0] === a ? ids : [...ids].reverse()) : [a, b];
    };
    const faces = [], faceSources = [];
    const add = (face, source, vertices, uvs) => {
        faces.push({ ...face, vertices, uvs: uvs.map(uv => [...uv]) }); faceSources.push(source);
    };
    data.faces.forEach((face, source) => {
        const ids = face.vertices, count = ids.length;
        const uv = face.uvs || ids.map(() => [0, 0]);
        const sides = ids.map((a, i) => chain(a, ids[(i + 1) % count]));
        const selected = sides.flatMap((side, i) => side.length > 2 ? [i] : []);
        if (count === 4 && selected.length === 4) {
            const grid = [], uvGrid = [];
            for (let y = 0; y <= segments; y++) {
                grid[y] = []; uvGrid[y] = [];
                for (let x = 0; x <= segments; x++) {
                    const u = x / segments, v = y / segments;
                    const point = mix(mix(data.vertices[ids[0]], data.vertices[ids[1]], u),
                        mix(data.vertices[ids[3]], data.vertices[ids[2]], u), v);
                    grid[y][x] = y === 0 ? sides[0][x] : y === segments ? sides[2][segments - x]
                        : x === 0 ? sides[3][segments - y] : x === segments ? sides[1][y]
                            : data.vertices.push(point) - 1;
                    uvGrid[y][x] = mix(mix(uv[0], uv[1], u), mix(uv[3], uv[2], u), v);
                }
            }
            for (let y = 0; y < segments; y++) for (let x = 0; x < segments; x++) {
                add(face, source, [grid[y][x], grid[y][x+1], grid[y+1][x+1], grid[y+1][x]],
                    [uvGrid[y][x], uvGrid[y][x+1], uvGrid[y+1][x+1], uvGrid[y+1][x]]);
            }
        } else if (count === 3 && selected.length === 3) {
            const grid = [], uvGrid = [];
            for (let y = 0; y <= segments; y++) {
                grid[y] = []; uvGrid[y] = [];
                for (let x = 0; x <= segments - y; x++) {
                    const bary = values => values[0].map((v, axis) =>
                        v * (1 - (x+y)/segments) + values[1][axis] * x/segments + values[2][axis] * y/segments);
                    grid[y][x] = y === 0 ? sides[0][x] : x === 0 ? sides[2][segments-y]
                        : x+y === segments ? sides[1][y] : data.vertices.push(bary(ids.map(id => data.vertices[id]))) - 1;
                    uvGrid[y][x] = bary(uv);
                }
            }
            for (let y = 0; y < segments; y++) for (let x = 0; x < segments-y; x++) {
                add(face, source, [grid[y][x],grid[y][x+1],grid[y+1][x]], [uvGrid[y][x],uvGrid[y][x+1],uvGrid[y+1][x]]);
                if (x+y < segments-1) add(face, source, [grid[y][x+1],grid[y+1][x+1],grid[y+1][x]],
                    [uvGrid[y][x+1],uvGrid[y+1][x+1],uvGrid[y+1][x]]);
            }
        } else {
            const boundary = [], boundaryUV = [];
            sides.forEach((side, i) => side.slice(0, -1).forEach((id, j) => {
                boundary.push(id); boundaryUV.push(mix(uv[i], uv[(i+1)%count], j/(side.length-1)));
            }));
            let pieces = [{ vertices: boundary, uvs: boundaryUV }];
            // Connect cuts across the polygon, including opposite selected edges.
            if (selected.length >= 2) {
                const a = sides[selected[0]], b = [...sides[selected[1]]].reverse();
                for (let i = 1; i <= cuts; i++) {
                    const index = pieces.findIndex(p => p.vertices.includes(a[i]) && p.vertices.includes(b[i]));
                    if (index < 0) continue;
                    const p = pieces[index];
                    let start = p.vertices.indexOf(a[i]), end = p.vertices.indexOf(b[i]);
                    if (start > end) [start,end] = [end,start];
                    if (end-start < 2 || p.vertices.length-(end-start) < 2) continue;
                    pieces.splice(index, 1,
                        { vertices: p.vertices.slice(start,end+1), uvs: p.uvs.slice(start,end+1) },
                        { vertices: p.vertices.slice(end).concat(p.vertices.slice(0,start+1)),
                            uvs: p.uvs.slice(end).concat(p.uvs.slice(0,start+1)) });
                }
            }
            pieces.forEach(p => add(face, source, p.vertices, p.uvs));
        }
    });
    data.faces = faces;
    splitEditableSeams(data,chains);
    return { faceSources, midpoints: [...chains.values()].flatMap(ids => ids.slice(1,-1)),
        newEdgeKeys: listEditableEdges(data).map(e => keyOf(e.a,e.b)).filter(key => !originalKeys.has(key)) };
}
