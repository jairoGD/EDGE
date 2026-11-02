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
