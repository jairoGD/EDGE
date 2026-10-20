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
