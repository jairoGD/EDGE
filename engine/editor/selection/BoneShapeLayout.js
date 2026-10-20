export function computeBoneShapeLayout(shape, start, end, lengthMultiplier = 1, thicknessMultiplier = 1) {
    const direction = end.clone().sub(start);
    const baseLength = Math.max(1e-6, direction.length());
    if (direction.lengthSq() < 1e-8) direction.set(0, 1, 0);
    else direction.normalize();

    const length = baseLength * lengthMultiplier;
    const thickness = Math.max(1e-6, baseLength * 0.28) * thicknessMultiplier;
    const isPivotShape = shape === 'SPHERE' || shape === 'TORUS';
    const position = isPivotShape
        ? start.clone()
        : start.clone().add(direction.clone().multiplyScalar(length * 0.5));

    let scale;
    if (isPivotShape) {
        const diameter = Math.max(1e-6, baseLength * 0.28)
            * Math.sqrt(lengthMultiplier * thicknessMultiplier);
        const size = shape === 'TORUS' ? diameter / 1.24 : diameter;
        scale = { x: size, y: size, z: size };
    } else if (shape === 'STICK') {
        scale = null;
    } else {
        const width = shape === 'PRISM' ? thickness * 0.8 : thickness;
        scale = { x: width, y: length, z: width };
    }

    return { position, direction, baseLength, length, thickness, scale };
}

export function computeBoneShapeFallbackLocalEnd(bone, Vector3) {
    const storedLength = Number(bone?.userData?.edgeBoneLength);
    if (Number.isFinite(storedLength) && storedLength > 1e-6) {
        return new Vector3(0, storedLength, 0);
    }

    let localLength = 0.4;
    if (bone?.parent?.isBone === true && typeof bone.parent.getWorldPosition === 'function') {
        const start = bone.getWorldPosition(new Vector3());
        const parentPosition = bone.parent.getWorldPosition(new Vector3());
        const worldLength = start.distanceTo(parentPosition);
        if (worldLength > 1e-6) {
            if (typeof bone.getWorldScale === 'function') {
                const worldScale = bone.getWorldScale(new Vector3());
                const axisScale = Math.abs(Number(worldScale?.y));
                localLength = worldLength / (Number.isFinite(axisScale) && axisScale > 1e-6 ? axisScale : 1);
            } else {
                localLength = worldLength;
            }
        }
    }
    return new Vector3(0, localLength, 0);
}
