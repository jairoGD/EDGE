let copiedWorldTransform = null;

export function hasCopiedWorldTransform() {
    return copiedWorldTransform !== null;
}

export function copyWorldTransform(target, components = {}) {
    if (!target?.matrixWorld || !target?.position || !target?.quaternion || !target?.scale) return false;
    target.updateWorldMatrix?.(true, false);
    const position = target.position.clone();
    const quaternion = target.quaternion.clone();
    const scale = target.scale.clone();
    target.matrixWorld.decompose(position, quaternion, scale);
    copiedWorldTransform = {
        position: components.position === false ? null : position,
        quaternion: components.rotation === false ? null : quaternion,
        scale: components.scale === false ? null : scale
    };
    return true;
}

export function pasteWorldTransform(target) {
    if (!copiedWorldTransform || !target?.matrixWorld || !target?.position || !target?.quaternion || !target?.scale) return false;
    target.updateWorldMatrix?.(true, false);
    const position = target.position.clone();
    const quaternion = target.quaternion.clone();
    const scale = target.scale.clone();
    target.matrixWorld.decompose(position, quaternion, scale);
    if (copiedWorldTransform.position) position.copy(copiedWorldTransform.position);
    if (copiedWorldTransform.quaternion) quaternion.copy(copiedWorldTransform.quaternion);
    if (copiedWorldTransform.scale) scale.copy(copiedWorldTransform.scale);

    const localMatrix = target.matrixWorld.clone().compose(position, quaternion, scale);
    if (target.parent?.matrixWorld) {
        target.parent.updateWorldMatrix?.(true, false);
        localMatrix.premultiply(target.parent.matrixWorld.clone().invert());
    }
    localMatrix.decompose(target.position, target.quaternion, target.scale);
    target.updateMatrixWorld?.(true);
    return true;
}
