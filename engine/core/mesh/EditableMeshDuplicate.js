import { listEditableEdges } from './EditableMesh.js?v=7';
import { copyEditableSeams } from './EditableMeshSeams.js?v=1';

const keyOf = (a, b) => a < b ? `${a}:${b}` : `${b}:${a}`;

export function selectedFacesForDuplication(data, mode, selection) {
    const selected = new Set(selection);
    if (mode === 'face') return [...selected].filter(id => data.faces[id]);
    const edgeKeys = mode === 'edge' ? new Set(listEditableEdges(data)
        .filter((_, index) => selected.has(index)).map(e => keyOf(e.a,e.b))) : null;
    return data.faces.flatMap((face, index) => face.vertices.every((id, corner) =>
        mode === 'vertex' ? selected.has(id) : edgeKeys.has(keyOf(id, face.vertices[(corner+1)%face.vertices.length]))) ? [index] : []);
}

export function duplicateEditableSelection(data, mode, selection) {
    const sources = selectedFacesForDuplication(data, mode, selection);
    const vertexCopies = new Map(), faceIndices = [];
    for (const index of sources) {
        const face = data.faces[index];
        const vertices = face.vertices.map(id => {
            if (!vertexCopies.has(id)) vertexCopies.set(id, data.vertices.push([...data.vertices[id]])-1);
            return vertexCopies.get(id);
        });
        faceIndices.push(data.faces.push({ ...face, vertices, uvs: face.uvs.map(uv => [...uv]) })-1);
    }
    copyEditableSeams(data,vertexCopies);
    return { faceIndices, vertexIds: [...vertexCopies.values()] };
}
