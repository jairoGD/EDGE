const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('sphere and torus bone shapes stay round and centered on the bone pivot', async () => {
    const THREE = await import(pathToFileURL(path.join(__dirname, '../engine/Runtime.js')).href);
    const { computeBoneShapeLayout } = await loadEsmModuleFromRepo(
        'engine/editor/selection/BoneShapeLayout.js'
    );
    const start = new THREE.Vector3(1, 2, 3);
    const end = new THREE.Vector3(1, 4, 3);
    for (const shape of ['SPHERE', 'TORUS']) {
        const layout = computeBoneShapeLayout(shape, start, end, 3, 0.4);
        assert.ok(layout.position.equals(start));
        assert.equal(layout.scale.x, layout.scale.y);
        assert.equal(layout.scale.y, layout.scale.z);
        assert.ok(layout.scale.x > 0);
    }
    const stick = computeBoneShapeLayout('STICK', start, end, 1, 1);
    assert.equal(stick.position.y, 3);
});

test('a lateral control child cannot define its parent bone shape span', async () => {
    const { findBoneShapeChild } = await loadEsmModuleFromRepo(
        'engine/editor/selection/SelectionController.js'
    );
    const hipsControl = { isBone: true, name: 'hipsControl', children: [] };
    const hips = { isBone: true, name: 'hips', parent: hipsControl,
        position: { x: 0, y: 0, z: 0 } };
    const scabbard = { isBone: true, name: 'scabbard', parent: hipsControl,
        position: { x: -0.25559, y: -0.17802, z: -0.03342 }, children: [] };
    const weapon = { isBone: true, name: 'weapon', parent: scabbard,
        position: { x: 0, y: -0.28177, z: 0 } };
    hipsControl.children = [hips, scabbard];
    scabbard.children = [weapon];

    assert.equal(findBoneShapeChild(hipsControl), null);
    assert.equal(findBoneShapeChild(scabbard), weapon);
});

test('a terminal bone keeps its local forward shape direction across animation poses', async () => {
    const THREE = await import(pathToFileURL(path.join(__dirname, '../engine/Runtime.js')).href);
    const { computeBoneShapeFallbackLocalEnd } = await loadEsmModuleFromRepo(
        'engine/editor/selection/BoneShapeLayout.js'
    );
    const parent = new THREE.Bone();
    const bone = new THREE.Bone();
    parent.add(bone);
    bone.position.set(0.1604096, -0.0783657, -0.0269639);

    bone.rotation.z = -0.395;
    const idleAlignment = bone.localToWorld(new THREE.Vector3(0, 1, 0))
        .sub(bone.getWorldPosition(new THREE.Vector3())).dot(bone.position);
    const idleEnd = computeBoneShapeFallbackLocalEnd(bone, THREE.Vector3);
    bone.rotation.z = -0.6;
    const runAlignment = bone.localToWorld(new THREE.Vector3(0, 1, 0))
        .sub(bone.getWorldPosition(new THREE.Vector3())).dot(bone.position);
    const runEnd = computeBoneShapeFallbackLocalEnd(bone, THREE.Vector3);

    assert.ok(idleAlignment < 0);
    assert.ok(runAlignment > 0);
    assert.ok(idleEnd.y > 0);
    assert.ok(runEnd.y > 0);
    assert.ok(idleEnd.distanceTo(runEnd) < 1e-9);
    bone.userData.edgeBoneLength = 0.25;
    assert.equal(computeBoneShapeFallbackLocalEnd(bone, THREE.Vector3).y, 0.25);
});
