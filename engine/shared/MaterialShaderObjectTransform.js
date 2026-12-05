export const EMPTY_SHADER_OBJECT_TRANSFORM = Object.freeze(new Array(16).fill(0));

export function getShaderObjectBones(owner) {
    const bones = new Map();
    owner?.mesh?.traverse((entry) => {
        if (entry.isBone && entry.name && !bones.has(entry.name)) bones.set(entry.name, entry);
        for (const bone of entry.skeleton?.bones || []) {
            if (bone?.isBone && bone.name && !bones.has(bone.name)) bones.set(bone.name, bone);
        }
    });
    return bones;
}

export function getShaderObjectTransformMatrix(engine, node) {
    const objectId = String(node?.object || '').trim();
    if (!objectId) return EMPTY_SHADER_OBJECT_TRANSFORM;
    const owner = engine?.getGameObjectByUUID(objectId, { refreshOnMiss: false });
    const controller = (node.bone && getShaderObjectBones(owner).get(node.bone)) || owner?.mesh;
    if (!controller) return EMPTY_SHADER_OBJECT_TRANSFORM;
    controller.updateWorldMatrix(true, false);
    // Three.js returns a zero matrix for a singular transform. Its bottom-right
    // entry lets the shader use mesh-local coordinates in that case as well.
    return controller.matrixWorld.clone().invert().elements;
}
