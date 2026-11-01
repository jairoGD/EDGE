const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');

test('mesh walls cannot become Kinematic Character ground at any friction', async () => {
    const root = path.resolve(__dirname, '..');
    const RAPIER = (await import(pathToFileURL(path.join(root, 'engine/libs/rapier.js')).href)).default;
    const { probeCharacterGroundSupport } = await import(pathToFileURL(path.join(root, 'engine/core/character/CharacterGroundSupport.js')).href);
    await RAPIER.init();

    for (const friction of [0, 1, 4]) {
        const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
        const wallBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
        wallBody.userData = { uuid: 'wall' };
        world.createCollider(RAPIER.ColliderDesc.trimesh(
            new Float32Array([0, 0, -2, 0, 4, -2, 0, 4, 2, 0, 0, 2]),
            new Uint32Array([0, 2, 1, 0, 3, 2])
        ).setFriction(friction), wallBody);
        const characterBody = world.createRigidBody(
            RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(-0.4, 1.5, 0)
        );
        const character = {
            uuid: 'character', physicsType: 'CHARACTER', body: characterBody,
            physicsSize: { x: 0.6, y: 1.8, z: 0.6 }, characterMaxSlopeAngleDeg: 60
        };
        world.createCollider(RAPIER.ColliderDesc.capsule(0.6, 0.3), characterBody);
        const wall = { uuid: 'wall', physicsType: 'STATIC', body: wallBody, friction };
        const engine = { physicsWorld: world, gameObjects: [character, wall] };
        world.step();
        assert.equal(probeCharacterGroundSupport(engine, character, RAPIER), null);

        const floorBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
        floorBody.userData = { uuid: 'floor' };
        world.createCollider(RAPIER.ColliderDesc.cuboid(10, 0.1, 10).setTranslation(0, -0.1, 0), floorBody);
        const floor = { uuid: 'floor', physicsType: 'STATIC', body: floorBody };
        engine.gameObjects.push(floor);
        world.step();
        assert.equal(probeCharacterGroundSupport(engine, character, RAPIER, { x: -0.4, y: 0.9, z: 0 }), floor);
        assert.equal(probeCharacterGroundSupport(engine, character, RAPIER, { x: -0.4, y: 1.3, z: 0 }, true), null);
        world.free();
    }
});

test('ground support requires a normal within the character Max Slope', async () => {
    const root = path.resolve(__dirname, '..');
    const { probeCharacterGroundSupport } = await import(pathToFileURL(path.join(root, 'engine/core/character/CharacterGroundSupport.js')).href);
    const body = { userData: { uuid: 'steep' } };
    const collider = { parent: () => body, isSensor: () => false };
    let normalY = 0.3;
    const engine = {
        gameObjects: [{ uuid: 'steep', body, physicsType: 'STATIC' }],
        physicsWorld: { castRayAndGetNormal: () => ({ collider, normal: { y: normalY }, toi: 0.05 }) }
    };
    const character = {
        body: { translation: () => ({ x: 0, y: 0.9, z: 0 }) },
        physicsSize: { x: 0.6, y: 1.8, z: 0.6 },
        characterMaxSlopeAngleDeg: 60
    };
    const RAPIER = { Ray: class { constructor(origin, direction) { this.origin = origin; this.direction = direction; } } };
    assert.equal(probeCharacterGroundSupport(engine, character, RAPIER), null);
    normalY = 0.8;
    assert.equal(probeCharacterGroundSupport(engine, character, RAPIER), engine.gameObjects[0]);
});

test('terrain-like triangle slopes support walking only below Max Slope', async () => {
    const root = path.resolve(__dirname, '..');
    const RAPIER = (await import(pathToFileURL(path.join(root, 'engine/libs/rapier.js')).href)).default;
    const { probeCharacterGroundSupport } = await import(pathToFileURL(path.join(root, 'engine/core/character/CharacterGroundSupport.js')).href);
    await RAPIER.init();

    for (const angle of [30, 80]) {
        const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
        const height = 4 * Math.tan(angle * Math.PI / 180);
        const terrainBody = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
        terrainBody.userData = { uuid: 'terrain' };
        world.createCollider(RAPIER.ColliderDesc.trimesh(
            new Float32Array([0, 0, -2, 4, height, -2, 4, height, 2, 0, 0, 2]),
            new Uint32Array([0, 2, 1, 0, 3, 2])
        ).setFriction(1), terrainBody);
        const characterBody = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased()
            .setTranslation(2, height * 0.5 + 0.9, 0));
        world.createCollider(RAPIER.ColliderDesc.capsule(0.6, 0.3), characterBody);
        const character = {
            body: characterBody, physicsSize: { x: 0.6, y: 1.8, z: 0.6 },
            characterMaxSlopeAngleDeg: 60
        };
        const terrain = { uuid: 'terrain', body: terrainBody, physicsType: 'STATIC' };
        const engine = { physicsWorld: world, gameObjects: [character, terrain] };
        world.step();
        assert.equal(probeCharacterGroundSupport(engine, character, RAPIER), angle === 30 ? terrain : null);
        world.free();
    }
});
