import { listEditableEdges } from './EditableMesh.js?v=7';
import { copyEditableSeams } from './EditableMeshSeams.js?v=1';

// Kokraf ExtrudeOps: duplicate shared vertices once and bridge each selected
// edge to its duplicate. EDGE stores these edges as polygon boundaries.
// Adapted from sengchor/kokraf 2f5b8ea1068627af4a4750397115c9890360e1a3.
// Copyright 2026 Jourverse; see KOKRAF-LICENSE.txt.
export function extrudeEditableEdges(data, indices) {
    const edges = listEditableEdges(data), selected = [...new Set(indices)].map(index => edges[index]).filter(Boolean);
    const mapped = new Map(), keys = [];
    for (const edge of selected) {
        let a = edge.a, b = edge.b;
        // Match the existing boundary face so the new side faces wind outward.
        const face = data.faces[edge.faces[0]];
        if (face && face.vertices[(face.vertices.indexOf(a) + 1) % face.vertices.length] === b) [a, b] = [b, a];
        for (const id of [a, b]) if (!mapped.has(id)) mapped.set(id, data.vertices.push([...data.vertices[id]]) - 1);
        const na = mapped.get(a), nb = mapped.get(b);
        data.faces.push({ ...face, vertices: [a, b, nb, na], uvs: [[0, 0], [1, 0], [1, 1], [0, 1]] });
        keys.push(na < nb ? `${na}:${nb}` : `${nb}:${na}`);
    }
    copyEditableSeams(data,mapped);
    return keys;
}
