const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

async function loadRapier() {
    const moduleUrl = pathToFileURL(path.join(REPO_ROOT, 'engine/libs/rapier.js')).href;
    const module = await import(moduleUrl);
    const RAPIER = module.default;
    await RAPIER.init();
    return RAPIER;
}

function createSlopeCollider(RAPIER, world, angleDeg) {
    const angle = angleDeg * Math.PI / 180;
    const halfLength = 4;
    return world.createCollider(
        RAPIER.ColliderDesc.cuboid(halfLength, 0.08, 2)
            .setTranslation(halfLength * Math.cos(angle), halfLength * Math.sin(angle), 0)
            .setRotation({
                x: 0,
                y: 0,
                z: Math.sin(angle / 2),
                w: Math.cos(angle / 2)
            })
    );
}

function moveCharacterIntoSlope(RAPIER, angleDeg, maxSlopeDeg, normalNudgeFactor) {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.createCollider(RAPIER.ColliderDesc.cuboid(10, 0.1, 10).setTranslation(0, -0.1, 0));
    createSlopeCollider(RAPIER, world, angleDeg);

    const body = world.createRigidBody(
        RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(-0.5, 0.9, 0)
    );
    const collider = world.createCollider(RAPIER.ColliderDesc.capsule(0.6, 0.3), body);
    const controller = world.createCharacterController(0.02);
    controller.setUp({ x: 0, y: 1, z: 0 });
    controller.setSlideEnabled(true);
    controller.setMaxSlopeClimbAngle(maxSlopeDeg * Math.PI / 180);
    controller.setMinSlopeSlideAngle(Math.min(89.9, maxSlopeDeg + 2) * Math.PI / 180);
    controller.enableAutostep(0.35, 0.08, true);
    controller.enableSnapToGround(0.2);
    controller.setNormalNudgeFactor(normalNudgeFactor);

    world.step();
    let maxHeight = body.translation().y;
    for (let frame = 0; frame < 240; frame += 1) {
        controller.computeColliderMovement(
            collider,
            { x: 0.04, y: -0.00005, z: 0 },
            RAPIER.QueryFilterFlags.EXCLUDE_SENSORS
        );
        const movement = controller.computedMovement();
        const position = body.translation();
        body.setNextKinematicTranslation({
            x: position.x + movement.x,
            y: position.y + movement.y,
            z: position.z + movement.z
        });
        world.step();
        maxHeight = Math.max(maxHeight, body.translation().y);
    }

    return maxHeight;
}

test('Kinematic Character respects Max Slope without wall-climbing nudge drift', async () => {
    const engineSource = await fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8');
    const configuredNudge = Number(
        engineSource.match(/const KCC_NORMAL_NUDGE_FACTOR = ([0-9.]+);/)?.[1]
    );
    assert.equal(configuredNudge, 0.0001);
    assert.match(engineSource, /setNormalNudgeFactor\(KCC_NORMAL_NUDGE_FACTOR\)/);

    const RAPIER = await loadRapier();
    const initialHeight = 0.9;
    const validSlopeHeight = moveCharacterIntoSlope(RAPIER, 30, 45, configuredNudge);
    const steepSlopeHeight = moveCharacterIntoSlope(RAPIER, 80, 45, configuredNudge);

    assert.ok(validSlopeHeight > initialHeight + 1, 'a slope below Max Slope must remain climbable');
    assert.ok(
        steepSlopeHeight < initialHeight + 0.05,
        `a slope above Max Slope must block ascent (height was ${steepSlopeHeight})`
    );
});
