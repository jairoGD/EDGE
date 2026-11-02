import * as THREE from 'three';
import { remapEditableSeams } from './EditableMeshSeams.js?v=1';
import { listEditableEdges } from './EditableMesh.js?v=7';
import { MeshData } from './kokraf/MeshData.js';
import { BevelBuilder } from './kokraf/BevelBuilder.js';
import { VertexTopology } from './kokraf/VertexTopology.js';
import { VertexSubdivide } from './kokraf/VertexSubdivide.js';
import { createBevelUvSampler } from './EditableMeshBevelUV.js';
import { orientBevelFaces } from './EditableMeshBevelWinding.js';

const keyOf = (a, b) => a < b ? `${a}:${b}` : `${b}:${a}`;

// Only the data and editor interfaces are adapted here. Topology, movement,
// scale solving and corner subdivision run through Kokraf's BevelBuilder.
export function bevelEditableEdges(data, selectedIndices, requestedWidth, requestedSegments = 1) {
    const empty = { changed: false, newFaceIndices: [], newEdgeKeys: [], width: 0 };
    const edges = listEditableEdges(data);
    const chosen = [...new Set(selectedIndices)].map(index => edges[index])
        .filter(edge => edge?.faces.length === 2);
    if (!chosen.length) return empty;
    const value = Number(requestedWidth);
    const width = Number.isFinite(value) ? Math.max(0, value) : 0;
    if (width < 1e-6) return empty;
    const segments = Math.max(1, Math.min(64, Math.floor(Number(requestedSegments) || 1)));
    const meshData = new MeshData();
    // Kokraf uses truthy ids in its loop walkers; reserve zero at the boundary.
    meshData.nextVertexId = meshData.nextEdgeId = meshData.nextFaceId = 1;
    const vertices = data.vertices.map(point => meshData.addVertex(new THREE.Vector3(...point)));
    const sourceFaces = new Map();
    data.faces.forEach((face, index) => {
        const added = meshData.addFace(face.vertices.map(id => vertices[id]));
        sourceFaces.set(added.id, index);
    });
    const edgeIds = chosen.map(edge => meshData.getEdge(vertices[edge.a].id, vertices[edge.b].id).id);
    const object = { userData: { meshData }, matrixWorld: new THREE.Matrix4() };
    const editor = {
        meshData, object,
        setObject(value) { this.object = value; },
        addVertex(position) { return meshData.addVertex(position.clone()); },
        addEdge(a, b) { return meshData.addEdge(a, b); },
        addFace(points) { return meshData.addFace(points); },
        deleteVertex(vertex) { meshData.deleteVertex(vertex); },
        transform: {
            setVertexPositions(ids, positions) {
                ids.forEach((id, index) => meshData.getVertex(id).position.copy(positions[index]));
            }
        }
    };
    editor.topology = new VertexTopology(editor);
    editor.subdivide = new VertexSubdivide(editor);
    const builder = new BevelBuilder(editor, object, segments).build(edgeIds);
    builder.applyWidth(width);
    const sampleUv = createBevelUvSampler(data);
    const used = new Set([...meshData.faces.values()].flatMap(face => face.vertexIds));
    const outputVertices = [...meshData.vertices.values()].filter(vertex => used.has(vertex.id));
    const remap = new Map(outputVertices.map((vertex, index) => [vertex.id, index]));
    const generated = new Set(builder.newFaceIds);
    const newFaceIndices = [], newEdgeKeys = new Set();
    const faces = [...meshData.faces.values()].map((face, index) => {
        const points = face.vertexIds.map(id => meshData.getVertex(id).position);
        const output = { ...data.faces[sourceFaces.get(face.id)], vertices: face.vertexIds.map(id => remap.get(id)),
            uvs: sampleUv(points, sourceFaces.get(face.id)) };
        if (generated.has(face.id)) {
            newFaceIndices.push(index);
            output.vertices.forEach((id, corner) => newEdgeKeys.add(keyOf(id,
                output.vertices[(corner + 1) % output.vertices.length])));
        }
        return output;
    });
    orientBevelFaces(faces, new Set(newFaceIndices));
    data.vertices = outputVertices.map(vertex => vertex.position.toArray());
    data.faces = faces;
    remapEditableSeams(data,new Map(vertices.map((vertex,index)=>[index,remap.get(vertex.id)])));
    return { changed: newFaceIndices.length > 0, newFaceIndices, newEdgeKeys: [...newEdgeKeys], width, segments };
}
