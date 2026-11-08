import { rapierCollisionGroups } from './CollisionGroups.js';

const RING_DIRECTIONS = Array.from({ length: 6 }, (_, index) => {
    const angle = index * Math.PI / 3;
    return [Math.cos(angle), Math.sin(angle)];
});

export function hasGroundUnderCollider(engine, object, RAPIER, distance = 0.1) {
    const world = engine?.physicsWorld;
    const body = object?.body;
    if (!world?.castRayAndGetNormal || !body || !RAPIER?.Ray) return false;

    const extraDistance = Number(distance);
    if (!Number.isFinite(extraDistance) || extraDistance < 0) return false;

    const collider = object.collider || body.collider?.(0);
    const position = collider?.translation?.() || body.translation();
    const shape = collider?.shape;
    const radius = Number(shape?.radius) || Math.min(Number(object.physicsSize?.x) || 0, Number(object.physicsSize?.z) || 0) * 0.5;
    const halfHeight = shape?.halfHeight !== undefined
        ? Number(shape.halfHeight) + radius
        : (Number(object.physicsSize?.y) || 0) * 0.5;
    if (!Number.isFinite(radius) || radius <= 0 || !Number.isFinite(halfHeight)) return false;

    const maxSlope = String(object.physicsType).toUpperCase() === 'CHARACTER'
        ? Math.max(1, Math.min(89.5, Number(object.characterMaxSlopeAngleDeg ?? 60) || 60))
        : 89.5;
    const minUpNormal = Math.cos(maxSlope * Math.PI / 180) - 0.0001;
    const rayLength = halfHeight + extraDistance;
    const groups = rapierCollisionGroups(object);
    const flags = RAPIER.QueryFilterFlags?.EXCLUDE_SENSORS ?? null;

    for (const [dx, dz] of [[0, 0], ...RING_DIRECTIONS]) {
        const ray = new RAPIER.Ray(
            { x: position.x + dx * radius, y: position.y, z: position.z + dz * radius },
            { x: 0, y: -1, z: 0 }
        );
        const hit = world.castRayAndGetNormal(ray, rayLength, true, flags, groups, collider, body);
        if (hit?.collider && !hit.collider.isSensor?.() && Number(hit.normal?.y) >= minUpNormal) return true;
    }
    return false;
}
