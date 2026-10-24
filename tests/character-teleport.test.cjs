const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('teleporting a character updates Rapier before the next controller step', async () => {
    const { syncCharacterKinematicPose } = await loadEsmModuleFromRepo('engine/core/character/CharacterTeleport.js');
    const RAPIER = (await import(pathToFileURL(path.resolve(__dirname, '../engine/libs/rapier.js')).href)).default;
    await RAPIER.init();

    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    world.createCollider(RAPIER.ColliderDesc.cuboid(10, 0.1, 10).setTranslation(0, -0.1, 0));
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(0, -11, 0));
    const collider = world.createCollider(RAPIER.ColliderDesc.capsule(0.6, 0.3), body);
    const controller = world.createCharacterController(0.02);
    world.step();

    syncCharacterKinematicPose(body, { x: 0, y: 3, z: 0 }, { x: 0, y: 0, z: 0, w: 1 }, true);
    assert.equal(body.translation().y, 3);

    controller.computeColliderMovement(collider, { x: 0, y: -0.1, z: 0 });
    const movement = controller.computedMovement();
    body.setNextKinematicTranslation({ x: 0, y: body.translation().y + movement.y, z: 0 });
    world.step();
    assert.ok(body.translation().y < 3 && body.translation().y > 2.8);
});
