import { listEditableEdges } from './EditableMesh.js?v=5';

// A slide follows the existing edges outside the selected chain. Propagate
// the two rail sides through neighboring quads so a loop moves together.
export function buildEditableSlideRails(data, mode, selection) {
    const edges = listEditableEdges(data), selected = new Set(selection);
    const ids = mode === 'vertex' ? selected : new Set(edges.flatMap((edge, index) => selected.has(index) ? [edge.a, edge.b] : []));
    const rails = new Map();
    for (const id of ids) {
        const neighbors = edges.flatMap(edge => edge.a === id ? [edge.b] : edge.b === id ? [edge.a] : []).filter(other => !ids.has(other));
        if (neighbors.length) rails.set(id, neighbors);
    }
    const visited = new Set();
    for (const seed of rails.keys()) {
        if (visited.has(seed)) continue;
        const queue = [seed]; visited.add(seed);
        for (let cursor = 0; cursor < queue.length; cursor++) {
            const id = queue[cursor], side = rails.get(id)[0];
            for (const edge of edges) {
                const other = edge.a === id ? edge.b : edge.b === id ? edge.a : -1;
                if (!rails.has(other) || visited.has(other)) continue;
                const face = data.faces.find(face => face.vertices.length === 4 && face.vertices.includes(id)
                    && face.vertices.includes(other) && face.vertices.includes(side));
                if (!face) continue;
                const match = rails.get(other).find(candidate => face.vertices.includes(candidate));
                if (match === undefined) continue;
                const neighbors = rails.get(other);
                rails.set(other, [match, ...neighbors.filter(candidate => candidate !== match)]);
                visited.add(other); queue.push(other);
            }
        }
    }
    return rails;
}

export function slideEditableVertices(data, before, rails, factor) {
    const amount = Math.min(1, Math.abs(factor));
    for (const [id, neighbors] of rails) {
        const target = neighbors[factor >= 0 ? 0 : 1];
        if (target === undefined) continue;
        data.vertices[id] = before.vertices[id].map((value, axis) => value + (before.vertices[target][axis] - value) * amount);
    }
}
