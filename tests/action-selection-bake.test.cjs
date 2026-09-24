const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('selected Action bake samples Frame Step and always includes End Frame', async () => {
    const { collectActionBakeTracks, makeActionBakeFrames } = await loadEsmModuleFromRepo(
        'engine/editor/animation/ActionSelectionBake.js'
    );
    const frames = makeActionBakeFrames(10, 17, 3);
    assert.deepEqual(frames, [10, 13, 16, 17]);
    const visited = [];
    const tracks = collectActionBakeTracks(frames, 24, (frame) => {
        visited.push(frame);
        return [{ name: 'Hand.position', type: 'vector', values: [frame, 1, 2] }];
    });
    assert.deepEqual(visited, frames);
    assert.equal(tracks.length, 1);
    assert.deepEqual(tracks[0].times, frames.map((frame) => frame / 24));
    assert.deepEqual(tracks[0].values, frames.flatMap((frame) => [frame, 1, 2]));
});

test('selected Action bake replaces only the active source layer and supports undo', async () => {
    const { ActionSourceModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const { replaceBakedActionTrackRange } = await loadEsmModuleFromRepo('engine/editor/animation/ActionEditorPanel.js');
    const model = new ActionSourceModel({ name: 'Carry', fps: 24 });
    const lowerLayerId = model.activeLayerId;
    const upper = model.addLayer('Hand Adjustments');
    const baked = [{ name: 'Hand.position', type: 'vector', times: [0, 1], values: [0, 0, 0, 2, 0, 0] }];

    assert.equal(model.beginTransaction(), true);
    model.previewTransaction((clip) => replaceBakedActionTrackRange(clip, baked, 0, 1));
    assert.equal(model.commitTransaction(), true);
    assert.equal(model.layers.find((layer) => layer.id === lowerLayerId).clip.tracks.length, 0);
    assert.deepEqual(model.layers.find((layer) => layer.id === upper.id).clip.tracks[0].values, baked[0].values);
    assert.equal(model.undo(), true);
    assert.equal(model.activeLayerId, upper.id);
    assert.equal(model.layers.find((layer) => layer.id === upper.id).clip.tracks.length, 0);
});

test('Global Transform bake preserves a Child Of carried object after removing the proxy', async () => {
    const THREE = await import(pathToFileURL(path.resolve(__dirname, '../engine/Runtime.js')).href);
    const { readGlobalActionBakeTransform } = await loadEsmModuleFromRepo(
        'engine/editor/animation/ActionSelectionBake.js'
    );
    const sceneParent = new THREE.Group();
    sceneParent.position.set(10, 0, 0);
    const proxy = new THREE.Group();
    proxy.userData.isEditorConstraintProxy = true;
    proxy.position.set(2, 3, 0);
    sceneParent.add(proxy);
    const ball = new THREE.Group();
    ball.position.set(1, 0, 0);
    proxy.add(ball);
    const before = ball.getWorldPosition(new THREE.Vector3()).toArray();

    const baked = readGlobalActionBakeTransform(THREE, ball);
    assert.deepEqual(baked.position, [3, 3, 0]);
    sceneParent.add(ball);
    ball.position.fromArray(baked.position);
    ball.quaternion.fromArray(baked.quaternion);
    ball.scale.fromArray(baked.scale);
    assert.deepEqual(ball.getWorldPosition(new THREE.Vector3()).toArray(), before);
});

test('Global Transform bake includes the proxy rotation and scale', async () => {
    const THREE = await import(pathToFileURL(path.resolve(__dirname, '../engine/Runtime.js')).href);
    const { readGlobalActionBakeTransform } = await loadEsmModuleFromRepo(
        'engine/editor/animation/ActionSelectionBake.js'
    );
    const scene = new THREE.Scene();
    const proxy = new THREE.Group();
    proxy.userData.isEditorConstraintProxy = true;
    proxy.position.set(2, 1, 0);
    proxy.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.4);
    proxy.scale.set(2, 2, 2);
    scene.add(proxy);
    const object = new THREE.Group();
    object.position.set(1, 0, 0);
    object.scale.set(0.5, 0.5, 0.5);
    proxy.add(object);
    const beforePosition = object.getWorldPosition(new THREE.Vector3()).clone();
    const beforeRotation = object.getWorldQuaternion(new THREE.Quaternion()).clone();
    const beforeScale = object.getWorldScale(new THREE.Vector3()).clone();

    const baked = readGlobalActionBakeTransform(THREE, object);
    scene.add(object);
    object.position.fromArray(baked.position);
    object.quaternion.fromArray(baked.quaternion);
    object.scale.fromArray(baked.scale);

    assert.ok(object.getWorldPosition(new THREE.Vector3()).distanceTo(beforePosition) < 1e-6);
    assert.ok(Math.abs(object.getWorldQuaternion(new THREE.Quaternion()).dot(beforeRotation)) > 1 - 1e-6);
    assert.ok(object.getWorldScale(new THREE.Vector3()).distanceTo(beforeScale) < 1e-6);
});
