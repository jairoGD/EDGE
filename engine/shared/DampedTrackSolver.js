const AXIS_COMPONENTS = {
    X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1],
    '-X': [-1, 0, 0], '-Y': [0, -1, 0], '-Z': [0, 0, -1]
};

export function solveDampedTrackWorldQuaternion(THREE, worldQuaternion, origin, target, axis = 'Y', influence = 1) {
    const strength = Math.max(0, Math.min(1, Number(influence) || 0));
    const result = worldQuaternion.clone().normalize();
    if (!strength || !origin || !target) return result;
    const direction = target.clone().sub(origin);
    if (direction.lengthSq() <= 1e-12) return result;
    direction.normalize();
    const components = AXIS_COMPONENTS[axis] || AXIS_COMPONENTS.Y;
    const currentAxis = new THREE.Vector3(...components).applyQuaternion(result).normalize();
    const swing = new THREE.Quaternion().setFromUnitVectors(currentAxis, direction);
    const aimed = swing.multiply(result).normalize();
    return result.slerp(aimed, strength).normalize();
}
