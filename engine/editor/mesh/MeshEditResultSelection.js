import { listEditableEdges } from '../../core/mesh/EditableMesh.js?v=5';

// Select an operation's result using the user's existing selection mode.
export function selectionForMeshResult(data, mode, { edgeKeys = [], faceIndices = [], vertexIds = [] }) {
    const edges = listEditableEdges(data), keys = new Set(edgeKeys), faces = new Set(faceIndices);
    const selectedEdges = edges.flatMap((edge, index) => {
        const key = edge.a < edge.b ? `${edge.a}:${edge.b}` : `${edge.b}:${edge.a}`;
        return keys.has(key) || edge.faces.some(id => faces.has(id)) ? [index] : [];
    });
    if (mode === 'edge') return selectedEdges;
    if (mode === 'face') return [...new Set([...faces, ...selectedEdges.flatMap(index => edges[index].faces)])];
    if (vertexIds.length) return [...new Set(vertexIds)];
    return [...new Set(selectedEdges.flatMap(index => [edges[index].a, edges[index].b]))];
}
