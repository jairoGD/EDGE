const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');

async function loadPhysicsObject() {
    const root = path.resolve(__dirname, '..');
    const url = file => pathToFileURL(path.join(root, file)).href;
    // Load the actual GameObject physics methods with the local Three/Rapier
    // implementations; unrelated animation/editor dependencies are not needed.
    const source = (await fs.readFile(path.join(root, 'engine/core/GameObject.js'), 'utf8'))
        .replace(/import\s+[\s\S]*?\s+from\s+['"][^'"]+['"]\s*;?/g, '');
    const prelude = `import * as THREE from '${url('engine/Core.js')}';
        import RAPIER from '${url('engine/libs/rapier.js')}';
        import { simplifyMeshCollider } from '${url('engine/core/physics/MeshColliderSimplifier.js')}';
        import { CollisionLayers, collisionBits, DEFAULT_COLLISION_GROUP, DEFAULT_COLLISION_MASK, rapierCollisionGroups } from '${url('engine/core/physics/CollisionGroups.js')}';
        class SceneObject {}\nexport { THREE, RAPIER };`;
    const module = await import(`data:text/javascript;base64,${Buffer.from(prelude + source).toString('base64')}`);
    await module.RAPIER.init();
    return module;
}

test('editor helper subtrees never enter mesh, convex or primitive collision shapes', async () => {
    const { THREE, RAPIER, GameObject } = await loadPhysicsObject();
    const root = new THREE.Mesh(new THREE.BoxGeometry(1,1,1));
    const realChild = new THREE.Mesh(new THREE.BoxGeometry(0.5,0.5,0.5));
    realChild.position.x = 2; root.add(realChild);
    const object = Object.assign(Object.create(GameObject.prototype), {
        uuid: 'edited-mesh', mesh: root, physicsType: 'STATIC', colliderType: 'BOX',
        colliderScale: new THREE.Vector3(1,1,1), meshColliderReduction: 0
    });
    root.updateMatrixWorld(true);
    const baselineMesh = object.createTrimeshDesc();
    const baselineHull = object.createConvexHullDesc();
    const world = new RAPIER.World({x:0,y:0,z:0});
    const engine = { physicsWorld: world };
    object.initPhysicsBody(engine);
    const baselineSize = object.physicsSize.clone(), baselineOffset = object.physicsOffset.clone();

    // Reproduce the editor's unit screen quad, plus a child without its own
    // helper flag. Exclusion must stop at the marked ancestor, not just meshes.
    const helper = new THREE.Group(); helper.userData.isHelper = true;
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(20,20));
    quad.position.z = 4; helper.add(quad); root.add(helper);
    const directHelper = new THREE.Mesh(new THREE.PlaneGeometry(30,30));
    directHelper.position.z = 6; directHelper.userData.isHelper = true; root.add(directHelper);
    root.updateMatrixWorld(true);
    const actualMesh = object.createTrimeshDesc(), actualHull = object.createConvexHullDesc();
    assert.deepEqual(actualMesh.shape.vertices, baselineMesh.shape.vertices);
    assert.deepEqual(actualMesh.shape.indices, baselineMesh.shape.indices);
    assert.deepEqual(actualHull.shape.vertices, baselineHull.shape.vertices);
    object.initPhysicsBody(engine);
    assert.ok(object.physicsSize.equals(baselineSize));
    assert.ok(object.physicsOffset.equals(baselineOffset));
    assert.ok(object.physicsSize.x > 2, 'Legitimate child geometry still contributes');

    for (const type of ['MESH','CONVEX']) {
        object.colliderType = type;
        object.initPhysicsBody(engine); world.step();
        const hit = world.castRay(new RAPIER.Ray({x:0,y:0,z:10},{x:0,y:0,z:-1}), 20, true);
        assert.ok(hit, `${type} must still collide with the real model`);
        assert.ok(Math.abs(hit.timeOfImpact - 9.5) < 1e-4,
            `${type} must hit the cube at z=0.5, never the invisible helper planes`);
    }
    world.free();
});

test('Sprite Character collider keeps its size across delayed sheet loading and scene restore', async () => {
    const { THREE, RAPIER, GameObject } = await loadPhysicsObject();
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    const engine = { physicsWorld: world };
    const makeSprite = () => {
        const sprite = Object.assign(Object.create(GameObject.prototype), {
            type: 'SpriteObj', uuid: 'hero', mesh: new THREE.Group(),
            physicsType: 'CHARACTER', colliderType: 'BOX',
            colliderScale: new THREE.Vector3(1, 1, 1),
            colliderOffset: new THREE.Vector3(0, 0, 0),
            linearFactor: new THREE.Vector3(1, 1, 1)
        });
        sprite.mesh.scale.set(0.8, 1.8, 1);
        return sprite;
    };
    const sprite = makeSprite();
    sprite.initPhysicsBody(engine); // The texture is still loading; no visual plane exists.
    const initialSize = sprite.physicsSize.clone();
    assert.ok(initialSize.x > 0.5 && initialSize.y > 1.5);
    assert.equal(sprite.colliderType, 'CAPSULE');

    const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1));
    plane.userData.gameObject = sprite;
    sprite.mesh.add(plane);
    sprite.initPhysicsBody(engine);
    assert.ok(sprite.physicsSize.equals(initialSize));

    const restored = makeSprite(); // Stop restores the saved scene before the sheet loads.
    restored.initPhysicsBody(engine);
    assert.ok(restored.physicsSize.equals(initialSize));
    assert.equal(restored.colliderType, 'CAPSULE');
    world.free();
});

test('changing collision layers updates every live collider without rebuilding its body', async () => {
    const { GameObject } = await loadPhysicsObject();
    const values = [[], []];
    const colliders = values.map((record) => ({ setCollisionGroups(value) { record.push(value); } }));
    const body = { numColliders: () => 2, collider: index => colliders[index] };
    const object = Object.assign(Object.create(GameObject.prototype), { body, _collisionGroup: 1, _collisionMask: 0xffff });
    object.collisionGroup = 1 << 15;
    object.collisionMask = 1 << 2;
    assert.deepEqual(values, [[0x8000ffff, 0x80000004], [0x8000ffff, 0x80000004]]);
    assert.equal(object.body, body);
    const maskView = object.collisionMask;
    assert.equal(maskView[2], true);
    assert.equal(maskView[0], false);
    maskView[0] = true;
    assert.equal(object.collisionMask, maskView, 'the indexed view remains stable');
    assert.equal(maskView.bits, 5);
    maskView[2] = false;
    assert.equal(maskView.bits, 1);
    object.collisionGroup[15] = false;
    assert.equal(object.collisionGroup.bits, 0);
    assert.equal(JSON.stringify(maskView), '1');
    assert.deepEqual(values.map((record) => record.slice(-3)), [
        [0x80000005, 0x80000001, 0x00000001],
        [0x80000005, 0x80000001, 0x00000001]
    ]);
    const instancedGroups = [];
    const instancedOwner = Object.assign(Object.create(GameObject.prototype), {
        body: null, _collisionGroup: 1, _collisionMask: 0xffff,
        gpuInstancer: { updateCollisionGroups(value) { instancedGroups.push(value); } }
    });
    instancedOwner.collisionMask = 4;
    assert.deepEqual(instancedGroups, [0x00010004]);
});
