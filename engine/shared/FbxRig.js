const MATRIX_EPSILON = 1e-4;

function matricesMatch(a, b) {
    const left = a?.elements;
    const right = b?.elements;
    if (!left || !right || left.length !== 16 || right.length !== 16) return false;
    for (let index = 0; index < 16; index += 1) {
        if (Math.abs(left[index] - right[index]) > MATRIX_EPSILON) return false;
    }
    return true;
}

function getRigId(skeleton) {
    const bones = skeleton?.bones;
    if (!Array.isArray(bones) || bones.length === 0) return '';
    const ids = bones.map((bone) => bone?.ID);
    if (ids.some((id) => !Number.isFinite(id))) return '';
    return ids.join(',');
}

function rigsMatch(first, second) {
    const firstSkeleton = first?.skeleton;
    const secondSkeleton = second?.skeleton;
    if (!firstSkeleton || !secondSkeleton || getRigId(firstSkeleton) !== getRigId(secondSkeleton)) return false;
    return firstSkeleton.bones.every((bone, index) => (
        bone?.name === secondSkeleton.bones[index]?.name
        && matricesMatch(bone.matrixWorld, secondSkeleton.bones[index].matrixWorld)
        && matricesMatch(firstSkeleton.boneInverses[index], secondSkeleton.boneInverses[index])
    ));
}

function rigHierarchyScore(mesh) {
    return mesh.skeleton.bones.reduce((score, bone) => (
        score + (bone?.parent?.ID === bone?.ID ? 0 : 1)
    ), 0);
}

export function consolidateFbxSkinnedMeshes(root) {
    if (!root?.traverse || !root?.updateMatrixWorld) return { mergedMeshes: 0, removedBones: 0 };
    root.updateMatrixWorld(true);

    const meshes = [];
    root.traverse((node) => {
        if (node?.isSkinnedMesh && getRigId(node.skeleton)) meshes.push(node);
    });

    const groups = new Map();
    meshes.forEach((mesh) => {
        const id = getRigId(mesh.skeleton);
        const candidates = groups.get(id) || [];
        const group = candidates.find((candidate) => rigsMatch(candidate[0], mesh));
        if (group) group.push(mesh);
        else candidates.push([mesh]);
        groups.set(id, candidates);
    });

    const duplicateBones = new Set();
    let mergedMeshes = 0;
    groups.forEach((candidates) => candidates.forEach((group) => {
        if (group.length < 2) return;
        const canonicalMesh = group.reduce((best, mesh) => (
            rigHierarchyScore(mesh) > rigHierarchyScore(best) ? mesh : best
        ));
        const canonicalSkeleton = canonicalMesh.skeleton;
        const canonicalBones = new Set(canonicalSkeleton.bones);
        group.forEach((mesh) => {
            if (mesh === canonicalMesh || mesh.skeleton === canonicalSkeleton) return;
            mesh.skeleton.bones.forEach((bone) => {
                if (bone && !canonicalBones.has(bone)) duplicateBones.add(bone);
            });
            mesh.bind(canonicalSkeleton, mesh.bindMatrix.clone());
            mergedMeshes += 1;
        });
    }));

    const usedBones = new Set();
    root.traverse((node) => {
        if (node?.isSkinnedMesh && node.skeleton?.bones) {
            node.skeleton.bones.forEach((bone) => usedBones.add(bone));
        }
    });
    const usedBoneById = new Map([...usedBones].map((bone) => [bone?.ID, bone]));

    const removableBones = [...duplicateBones].filter((bone) => bone.parent && !usedBones.has(bone));
    const depth = (bone) => {
        let count = 0;
        for (let parent = bone.parent; parent; parent = parent.parent) count += 1;
        return count;
    };
    removableBones.sort((a, b) => depth(b) - depth(a));
    let removedBones = 0;
    removableBones.forEach((bone) => {
        if (!bone.parent) return;
        const replacement = usedBoneById.get(bone.ID);
        if (!replacement || replacement === bone) return;
        for (let parent = replacement; parent; parent = parent.parent) {
            if (parent === bone) return;
        }
        while (bone.children.length > 0) {
            replacement.attach(bone.children[0]);
        }
        bone.parent.remove(bone);
        removedBones += 1;
    });
    if (removedBones > 0) root.updateMatrixWorld(true);
    return { mergedMeshes, removedBones };
}
