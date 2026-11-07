import { rapierCollisionGroups } from '../physics/CollisionGroups.js';

const SUPPORT_SAMPLES = [
    [0, 0],
    [1, 0], [-1, 0], [0, 1], [0, -1],
    [0.7071, 0.7071], [0.7071, -0.7071], [-0.7071, 0.7071], [-0.7071, -0.7071]
];

export function probeCharacterGroundSupport(engine, character, RAPIER, position = null, requireNearFeet = false) {
    if (!engine?.physicsWorld?.castRayAndGetNormal || !character?.body || !RAPIER?.Ray) return null;

    const center = position || character.body.translation();
    if (!center) return null;
    const px = Number(center.x) || 0;
    const py = Number(center.y) || 0;
    const pz = Number(center.z) || 0;
    const sizeX = Math.max(0.05, Number(character.physicsSize?.x) || 0.5);
    const sizeY = Math.max(0.10, Number(character.physicsSize?.y) || 1);
    const sizeZ = Math.max(0.05, Number(character.physicsSize?.z) || 0.5);
    const radius = Math.max(0.04, Math.min(sizeX, sizeZ) * 0.5);
    const sampleRadius = Math.max(0.03, radius * 0.72);
    const probeLift = Math.max(0.03, Math.min(0.20, radius * 0.90));
    const stepHeight = Math.max(0, Number(character.characterStepHeight ?? character.stepHeight ?? 0.35) || 0.35);
    const snapDistance = Math.max(0, Number(character.characterSnapToGround ?? 0.2) || 0.2);
    const rayDistance = requireNearFeet
        ? probeLift + snapDistance + 0.03
        : Math.max(0.14, stepHeight + snapDistance + 0.10);
    const maxSlope = Math.max(1, Math.min(89.5, Number(character.characterMaxSlopeAngleDeg ?? 60) || 60));
    const minimumUpNormal = Math.cos(maxSlope * Math.PI / 180) - 0.0001;
    const startY = py - sizeY * 0.5 + probeLift;
    const down = { x: 0, y: -1, z: 0 };

    let bestSurface = null;
    let bestToi = Infinity;
    for (const [sampleX, sampleZ] of SUPPORT_SAMPLES) {
        const ray = new RAPIER.Ray({
            x: px + sampleX * sampleRadius,
            y: startY,
            z: pz + sampleZ * sampleRadius
        }, down);
        const hit = engine.physicsWorld.castRayAndGetNormal(ray, rayDistance, true, null, rapierCollisionGroups(character), null, character.body);
        const upNormal = Number(hit?.normal?.y);
        if (!hit?.collider || !Number.isFinite(upNormal) || upNormal < minimumUpNormal) continue;

        const toi = Number(hit.toi ?? hit.timeOfImpact);
        if (!Number.isFinite(toi) || toi < 0 || toi > rayDistance + 0.0001 || toi >= bestToi) continue;
        if (hit.collider.isSensor?.()) continue;
        const body = hit.collider.parent?.();
        const uuid = body?.userData?.uuid;
        const surface = engine.gameObjects.find((object) => object && ((uuid && object.uuid === uuid) || object.body === body));
        if (!surface || surface === character || surface.enabled === false) continue;
        if (['NONE', 'TRIGGER', 'CHARACTER'].includes(String(surface.physicsType || '').toUpperCase())) continue;
        bestSurface = surface;
        bestToi = toi;
    }
    return bestSurface;
}
