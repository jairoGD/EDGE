const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('additive position action follows movement without replacing its other axes', async () => {
    const THREE = await import(pathToFileURL(path.join(__dirname, '../engine/Runtime.js')).href);
    const { updateActionMixerWithAdditiveMotion, getAdditiveObjectMotionOffset } =
        await loadEsmModuleFromRepo('engine/core/animation/AdditiveObjectMotion.js');
    const mesh = new THREE.Group();
    const mixer = new THREE.AnimationMixer(mesh);
    const clip = new THREE.AnimationClip('bob', 1, [
        new THREE.VectorKeyframeTrack('.position', [0, 1], [0, 0, 0, 0, 2, 0])
    ]);
    const action = mixer.clipAction(clip, undefined, THREE.AdditiveAnimationBlendMode);
    const object = { mesh, mixer, actions: { bob: action }, physicsType: 'NONE' };
    action.play();

    updateActionMixerWithAdditiveMotion(object, 0.25);
    assert.ok(Math.abs(mesh.position.y - 0.5) < 1e-8);
    mesh.position.x += 1; // Apply Movement after Play Action.
    updateActionMixerWithAdditiveMotion(object, 0.25);
    assert.ok(Math.abs(mesh.position.x - 1) < 1e-8);
    assert.ok(Math.abs(mesh.position.y - 1) < 1e-8);

    mesh.position.z = 3; // A position value set by another node.
    updateActionMixerWithAdditiveMotion(object, 0.25);
    assert.ok(Math.abs(mesh.position.x - 1) < 1e-8);
    assert.ok(Math.abs(mesh.position.y - 1.5) < 1e-8);
    assert.ok(Math.abs(mesh.position.z - 3) < 1e-8);
    assert.ok(Math.abs(getAdditiveObjectMotionOffset(object).y - 1.5) < 1e-8);
});

test('additive position action uses the current physics pose as its base', async () => {
    const THREE = await import(pathToFileURL(path.join(__dirname, '../engine/Runtime.js')).href);
    const { updateActionMixerWithAdditiveMotion, saveAdditiveObjectMotionBase } =
        await loadEsmModuleFromRepo('engine/core/animation/AdditiveObjectMotion.js');
    const mesh = new THREE.Group();
    const mixer = new THREE.AnimationMixer(mesh);
    const clip = new THREE.AnimationClip('bob', 1, [
        new THREE.VectorKeyframeTrack('.position', [0, 1], [0, 0, 0, 0, 2, 0])
    ]);
    const action = mixer.clipAction(clip, undefined, THREE.AdditiveAnimationBlendMode);
    const body = {
        position: { x: 0, y: 0, z: 0 },
        translation() { return this.position; },
        setTranslation(position) { this.position = { ...position }; }
    };
    const object = { mesh, mixer, actions: { bob: action }, physicsType: 'CHARACTER', body };
    action.play();

    updateActionMixerWithAdditiveMotion(object, 0.25);
    assert.ok(Math.abs(body.position.y - 0.5) < 1e-8);
    mesh.position.set(2, 0.5, 3); // Physics moved the collider while retaining the animated offset.
    updateActionMixerWithAdditiveMotion(object, 0.25);
    assert.ok(Math.abs(mesh.position.x - 2) < 1e-8);
    assert.ok(Math.abs(mesh.position.y - 1) < 1e-8);
    assert.ok(Math.abs(mesh.position.z - 3) < 1e-8);
    assert.ok(Math.abs(body.position.y - 1) < 1e-8);

    updateActionMixerWithAdditiveMotion(object, 0.25);
    assert.ok(Math.abs(body.position.y - 1.5) < 1e-8);

    mesh.position.x = 4; // Physics changed position before Stop Action runs.
    saveAdditiveObjectMotionBase(object);
    action.stop();
    assert.ok(Math.abs(mesh.position.x - 4) < 1e-8);
    assert.ok(Math.abs(mesh.position.y) < 1e-8);
    updateActionMixerWithAdditiveMotion(object, 0);
    assert.ok(Math.abs(body.position.x - 4) < 1e-8);
    assert.ok(Math.abs(body.position.y) < 1e-8);
});

test('additive position moves a dynamic collider without resetting its velocity', async () => {
    const THREE = await import(pathToFileURL(path.join(__dirname, '../engine/Runtime.js')).href);
    const { updateActionMixerWithAdditiveMotion } =
        await loadEsmModuleFromRepo('engine/core/animation/AdditiveObjectMotion.js');
    const mesh = new THREE.Group();
    const mixer = new THREE.AnimationMixer(mesh);
    const clip = new THREE.AnimationClip('bob', 1, [
        new THREE.VectorKeyframeTrack('.position', [0, 1], [0, 0, 0, 0, 2, 0])
    ]);
    const action = mixer.clipAction(clip, undefined, THREE.AdditiveAnimationBlendMode);
    let velocityReset = false;
    const body = {
        position: { x: 0, y: 0, z: 0 },
        translation() { return this.position; },
        setTranslation(position) { this.position = { ...position }; },
        setLinvel() { velocityReset = true; }
    };
    const object = { mesh, mixer, actions: { bob: action }, physicsType: 'DYNAMIC',
        physicsOffset: new THREE.Vector3(0, 0.25, 0), body };
    action.play();
    updateActionMixerWithAdditiveMotion(object, 0.25);
    assert.deepEqual(body.position, { x: 0, y: 0.75, z: 0 });
    assert.equal(object._additiveColliderPoseDirty, true);
    assert.equal(velocityReset, false);
});

test('Apply Movement keeps the collider aligned with additive animation', async () => {
    const THREE = await import(pathToFileURL(path.join(__dirname, '../engine/Runtime.js')).href);
    const { updateActionMixerWithAdditiveMotion, getAdditiveObjectMotionOffset,
        saveAdditiveObjectMotionBase, syncAdditiveObjectMotionCollider } =
        await loadEsmModuleFromRepo('engine/core/animation/AdditiveObjectMotion.js');
    const source = fs.readFileSync(path.join(__dirname, '../engine/core/api/ObjectAPI.js'), 'utf8');
    const apiSource = source.replace(/^import[\s\S]*?;\s*/gm, '').replace('export class ObjectAPI', 'class ObjectAPI');
    const ObjectAPI = new Function('THREE', 'getAdditiveObjectMotionOffset', 'saveAdditiveObjectMotionBase',
        'syncAdditiveObjectMotionCollider', `${apiSource}\nreturn ObjectAPI;`)(
        THREE, getAdditiveObjectMotionOffset, saveAdditiveObjectMotionBase, syncAdditiveObjectMotionCollider
    );
    const mesh = new THREE.Group();
    const mixer = new THREE.AnimationMixer(mesh);
    const clip = new THREE.AnimationClip('bob', 1, [
        new THREE.VectorKeyframeTrack('.position', [0, 1], [0, 0, 0, 0, 2, 0])
    ]);
    const action = mixer.clipAction(clip, undefined, THREE.AdditiveAnimationBlendMode);
    const body = {
        position: { x: 0, y: 0, z: 0 },
        translation() { return this.position; },
        setTranslation(position) { this.position = { ...position }; }
    };
    const target = { mesh, mixer, actions: { bob: action }, physicsType: 'CHARACTER', body };
    action.play();
    updateActionMixerWithAdditiveMotion(target, 0.25);

    let physicsPosition = null;
    const api = Object.create(ObjectAPI.prototype);
    api.engine = { time: { deltaTime: 1 } };
    api._resolveGameObject = (object) => object;
    api._getObject3D = (object) => object.mesh;
    api._toVector3 = (value) => new THREE.Vector3(value.x, value.y, value.z);
    api._syncPhysics = (object) => { physicsPosition = object.mesh.position.clone(); };
    assert.equal(api.applyMovement(target, 2, 0, 0), true);
    assert.deepEqual(physicsPosition.toArray(), [2, 0.5, 0]);
    assert.deepEqual(mesh.position.toArray(), [2, 0.5, 0]);
    assert.deepEqual(body.position, { x: 2, y: 0.5, z: 0 });
    action.stop();
    assert.deepEqual(mesh.position.toArray(), [2, 0, 0]);
    updateActionMixerWithAdditiveMotion(target, 0);
    assert.deepEqual(body.position, { x: 2, y: 0, z: 0 });
});
