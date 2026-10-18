import { Matrix4 } from '../../math/Matrix4.js';

function values(attribute, index, count) {
    const getters = ['getX', 'getY', 'getZ', 'getW'];
    return Array.from({ length: count }, (_, component) => Number(
        typeof attribute[getters[component]] === 'function'
            ? attribute[getters[component]](index)
            : attribute.array[index * attribute.itemSize + component]
    ));
}

function matrixValues(matrix) {
    const entries = matrix?.elements;
    if (!entries || entries.length !== 16) throw new Error('FBX geometry export requires valid bone bind matrices.');
    return Array.from(entries, Number);
}

export function captureActionFbxMeshGeometry(mesh, armatureInverse) {
    const geometry = mesh.geometry;
    const positions = geometry.getAttribute('position');
    const normals = geometry.getAttribute('normal');
    const vertex = mesh.position.clone();
    const tangentA = mesh.position.clone();
    const tangentB = mesh.position.clone();
    const result = { positions: [], normals: [] };
    const toArmatureSpace = (point, index) => {
        if (mesh.isSkinnedMesh && typeof mesh.applyBoneTransform === 'function') mesh.applyBoneTransform(index, point);
        return point.applyMatrix4(mesh.matrixWorld).applyMatrix4(armatureInverse);
    };
    for (let index = 0; index < positions.count; index += 1) {
        vertex.set(...values(positions, index, 3));
        if (typeof mesh.getVertexPosition === 'function') {
            mesh.getVertexPosition(index, vertex);
            vertex.applyMatrix4(mesh.matrixWorld).applyMatrix4(armatureInverse);
        } else {
            toArmatureSpace(vertex, index);
        }
        result.positions.push(vertex.x, vertex.y, vertex.z);
        if (!normals) continue;
        const [nx, ny, nz] = values(normals, index, 3);
        const normal = mesh.position.clone().set(nx, ny, nz).normalize();
        tangentA.set(Math.abs(normal.x) < 0.9 ? 1 : 0, Math.abs(normal.x) < 0.9 ? 0 : 1, 0);
        tangentA.addScaledVector(normal, -tangentA.dot(normal)).normalize();
        tangentB.crossVectors(normal, tangentA).normalize();
        const source = values(positions, index, 3);
        const base = mesh.position.clone().set(...source);
        const first = toArmatureSpace(base.clone().add(tangentA), index);
        const second = toArmatureSpace(base.clone().add(tangentB), index);
        const origin = toArmatureSpace(base, index);
        first.sub(origin);
        second.sub(origin);
        first.cross(second).normalize();
        result.normals.push(first.x, first.y, first.z);
    }
    return result;
}

export function appendActionFbxGeometry({ root, armatureObject, armatureId, modelIds, restPose,
    id, objects, connections, quote, array, number }) {
    const meshes = [];
    root?.traverse?.((node) => {
        if (node?.isMesh && node.geometry?.getAttribute?.('position')) meshes.push(node);
    });
    if (!meshes.length) throw new Error('The bound armature has no exportable mesh geometry.');
    const poseNodes = [];
    const usedNames = new Set([String(armatureObject?.name || ''), ...[...modelIds.keys()].map((bone) => bone.name)]);
    meshes.forEach((mesh, meshIndex) => {
        const geometry = mesh.geometry;
        const positions = geometry.getAttribute('position');
        const normals = geometry.getAttribute('normal');
        const uvs = geometry.getAttribute('uv');
        const skinIndices = geometry.getAttribute('skinIndex');
        const skinWeights = geometry.getAttribute('skinWeight');
        if (mesh.isSkinnedMesh && (!skinIndices || !skinWeights || !mesh.skeleton?.bones?.length)) {
            throw new Error(`Skinned mesh ${mesh.name || meshIndex + 1} has no skin indices or weights.`);
        }
        let meshName = String(mesh.name || `Mesh_${meshIndex + 1}`).trim();
        if (!meshName) meshName = `Mesh_${meshIndex + 1}`;
        const baseName = meshName;
        let suffix = 2;
        while (usedNames.has(meshName)) meshName = `${baseName}_${suffix++}`;
        usedNames.add(meshName);
        const captured = restPose?.meshes?.get(mesh);
        const bindWorld = restPose?.armature?.matrix;
        if (!captured || captured.positions.length !== positions.count * 3
            || (normals && captured.normals.length !== positions.count * 3)
            || bindWorld?.length !== 16) {
            throw new Error(`Mesh ${meshName} has no captured rest geometry for FBX export.`);
        }
        const vertices = captured.positions.map(number);
        const polygons = [], normalValues = [], uvValues = [];
        const weightsByBone = new Map();
        const indexed = geometry.index;
        const count = indexed?.count ?? positions.count;
        if (count < 3 || count % 3 !== 0) throw new Error(`Mesh ${meshName} must contain triangles.`);
        for (let corner = 0; corner < count; corner += 1) {
            const sourceIndex = indexed ? indexed.getX(corner) : corner;
            if (!Number.isInteger(sourceIndex) || sourceIndex < 0 || sourceIndex >= positions.count) {
                throw new Error(`Mesh ${meshName} contains an invalid triangle index.`);
            }
            if (normals) normalValues.push(...captured.normals.slice(sourceIndex * 3, sourceIndex * 3 + 3).map(number));
            if (uvs) uvValues.push(...values(uvs, sourceIndex, 2).map(number));
            polygons.push(corner % 3 === 2 ? -(sourceIndex + 1) : sourceIndex);
        }
        if (mesh.isSkinnedMesh) for (let vertex = 0; vertex < positions.count; vertex += 1) {
            const indices = values(skinIndices, vertex, 4);
            const weights = values(skinWeights, vertex, 4);
            for (let influence = 0; influence < 4; influence += 1) {
                const weight = number(weights[influence] || 0);
                if (weight <= 0) continue;
                const bone = mesh.skeleton.bones[indices[influence]];
                if (!modelIds.has(bone)) throw new Error(`Mesh ${meshName} references a bone outside the bound armature.`);
                if (!weightsByBone.has(bone)) weightsByBone.set(bone, { indices: [], weights: [] });
                weightsByBone.get(bone).indices.push(vertex);
                weightsByBone.get(bone).weights.push(weight);
            }
        }
        const modelId = id(), geometryId = id(), materialId = id();
        const geometryParts = [
            `    Vertices: ${array(vertices)}`,
            `    PolygonVertexIndex: ${array(polygons)}`
        ];
        const layerElements = [];
        if (normals) {
            geometryParts.push(`    LayerElementNormal: 0 {\n      Version: 101\n      Name: ""\n      MappingInformationType: "ByPolygonVertex"\n      ReferenceInformationType: "Direct"\n      Normals: ${array(normalValues)}\n    }`);
            layerElements.push('    LayerElement: {\n      Type: "LayerElementNormal"\n      TypedIndex: 0\n    }');
        }
        if (uvs) {
            geometryParts.push(`    LayerElementUV: 0 {\n      Version: 101\n      Name: "UVChannel_1"\n      MappingInformationType: "ByPolygonVertex"\n      ReferenceInformationType: "Direct"\n      UV: ${array(uvValues)}\n    }`);
            layerElements.push('    LayerElement: {\n      Type: "LayerElementUV"\n      TypedIndex: 0\n    }');
        }
        geometryParts.push(`    Layer: 0 {\n      Version: 100\n${layerElements.join('\n')}\n    }`);
        objects.push(`  Geometry: ${geometryId}, ${quote(`Geometry::${meshName}`)}, "Mesh" {\n${geometryParts.join('\n')}\n  }`);
        objects.push(`  Model: ${modelId}, ${quote(`Model::${meshName}`)}, "Mesh" {\n    Version: 232\n    Properties70: {\n      P: "Lcl Translation", "Lcl Translation", "", "A",0,0,0\n      P: "Lcl Rotation", "Lcl Rotation", "", "A",0,0,0\n      P: "Lcl Scaling", "Lcl Scaling", "", "A",1,1,1\n    }\n    Shading: T\n    Culling: "CullingOff"\n  }`);
        const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
        const color = material?.color || { r: 0.8, g: 0.8, b: 0.8 };
        objects.push(`  Material: ${materialId}, ${quote(`Material::${meshName}_Material`)}, "" {\n    Version: 102\n    ShadingModel: "phong"\n    MultiLayer: 0\n    Properties70: {\n      P: "DiffuseColor", "Color", "", "A",${[color.r, color.g, color.b].map(number).join(',')}\n      P: "Opacity", "double", "Number", "A",${number(material?.opacity ?? 1)}\n    }\n  }`);
        connections.push(`  C: "OO",${modelId},${armatureId}`);
        connections.push(`  C: "OO",${geometryId},${modelId}`);
        connections.push(`  C: "OO",${materialId},${modelId}`);
        poseNodes.push([modelId, bindWorld]);
        if (!mesh.isSkinnedMesh) return;
        const skinId = id();
        objects.push(`  Deformer: ${skinId}, ${quote(`Deformer::${meshName}_Skin`)}, "Skin" {\n    Version: 101\n    Link_DeformAcuracy: 50\n  }`);
        connections.push(`  C: "OO",${skinId},${geometryId}`);
        weightsByBone.forEach(({ indices, weights }, bone) => {
            const boneId = modelIds.get(bone);
            const restMatrix = restPose?.bones?.get(bone)?.matrix;
            const skeletonIndex = mesh.skeleton.bones.indexOf(bone);
            const inverse = mesh.skeleton.boneInverses?.[skeletonIndex];
            const linkMatrix = inverse?.clone?.().invert?.() || null;
            const transformLink = restMatrix?.length === 16 ? restMatrix
                : linkMatrix?.elements ? matrixValues(linkMatrix) : null;
            if (!transformLink || transformLink.length !== 16) throw new Error(`Missing bind matrix for bone ${bone.name}.`);
            // FBX stores Cluster.Transform in link-bone space. Blender forms the
            // global mesh bind matrix as TransformLink * Transform.
            const clusterTransform = new Matrix4().fromArray(transformLink).invert()
                .multiply(new Matrix4().fromArray(bindWorld));
            const clusterId = id();
            objects.push(`  Deformer: ${clusterId}, ${quote(`SubDeformer::${meshName}_${bone.name}`)}, "Cluster" {\n    Version: 100\n    Indexes: ${array(indices)}\n    Weights: ${array(weights)}\n    Transform: ${array(matrixValues(clusterTransform).map(number))}\n    TransformLink: ${array(transformLink.map(number))}\n    TransformAssociateModel: ${array(bindWorld.map(number))}\n  }`);
            connections.push(`  C: "OO",${clusterId},${skinId}`);
            connections.push(`  C: "OO",${boneId},${clusterId}`);
        });
    });
    return poseNodes;
}

