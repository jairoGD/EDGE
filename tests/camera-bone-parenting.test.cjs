const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');

async function loadCamera() {
    const THREE = await import(pathToFileURL(path.join(__dirname, '../engine/Runtime.js')).href);
    const source = fs.readFileSync(path.join(__dirname, '../engine/core/Camera.js'), 'utf8')
        .replace(/^import .*;\r?\n/gm, '')
        .replace('export class Camera', 'class Camera');
    const Camera = new Function('THREE', 'SceneObject', 'normalizeFisheyeResolution', 'window',
        `${source}\nreturn Camera;`
    )(THREE, class {}, (value) => value, { engineRef: null });
    return { THREE, Camera };
}

function worldPosition(THREE, object) {
    return object.getWorldPosition(new THREE.Vector3());
}

test('Camera follows an ordinary parent and a bone, including after scene serialization', async () => {
    const { THREE, Camera } = await loadCamera();
    const root = new THREE.Group();
    const owner = { uuid: 'owner', mesh: new THREE.Group(), children: [] };
    root.add(owner.mesh);
    const bone = new THREE.Bone();
    bone.name = 'Virtual_Camera_Bone';
    owner.mesh.add(bone);

    const camera = new Camera('Combat Camera');
    camera.setPosition(1, 0, 0);
    camera.setParent(owner);
    assert.equal(camera.mesh.parent, owner.mesh);
    owner.mesh.position.x = 3;
    assert.equal(worldPosition(THREE, camera.mesh).x, 4);

    camera.parentBoneName = bone.name;
    camera.setParent(owner);
    assert.equal(camera.mesh.parent, bone);
    assert.deepEqual(owner.children, [camera]);
    bone.position.y = 5;
    assert.equal(worldPosition(THREE, camera.cameraComponent).y, 5);

    const saved = camera.toJSON();
    assert.equal(saved.parentBoneName, bone.name);
    const restored = new Camera();
    restored.fromJSON(saved);
    restored.setParent(owner);
    assert.equal(restored.mesh.parent, bone);
    bone.position.y = 8;
    assert.equal(worldPosition(THREE, restored.cameraComponent).y, 8);

    const clip = new THREE.AnimationClip('Camera Bone Move', 1, [
        new THREE.VectorKeyframeTrack(`${bone.name}.position`, [0, 1], [0, 8, 0, 0, 11, 0])
    ]);
    const mixer = new THREE.AnimationMixer(owner.mesh);
    const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    mixer.update(1);
    assert.equal(worldPosition(THREE, restored.cameraComponent).y, 11);
});

test('ReparentCommand preserves the camera world transform when attaching to a bone', async () => {
    const { THREE, Camera } = await loadCamera();
    const commandsSource = fs.readFileSync(path.join(__dirname, '../engine/editor/history/Commands.js'), 'utf8');
    const classSource = commandsSource.slice(commandsSource.indexOf('export class ReparentCommand'), commandsSource.indexOf('export class PropertyChangeCommand'))
        .replace('export class ReparentCommand', 'class ReparentCommand');
    const ReparentCommand = new Function('window', `${classSource}\nreturn ReparentCommand;`)({});
    const engineSource = fs.readFileSync(path.join(__dirname, '../engine/core/Engine.js'), 'utf8');
    const methodSource = engineSource.slice(engineSource.indexOf('    reparentGameObject(go, newParent = null, options = {}) {'), engineSource.indexOf('    removeGameObject(go) {'));
    const reparentGameObject = new Function(`return ({${methodSource}}).reparentGameObject;`)();

    const scene = new THREE.Scene();
    const owner = { uuid: 'owner', mesh: new THREE.Group(), children: [] };
    scene.add(owner.mesh);
    owner.mesh.position.set(4, 2, -1);
    owner.mesh.rotation.y = Math.PI / 4;
    const bone = new THREE.Bone();
    bone.name = 'Hand';
    bone.position.set(2, 0, 0);
    owner.mesh.add(bone);
    const camera = new Camera();
    camera.mesh.position.set(6, 3, 2);
    camera.mesh.rotation.set(0.2, 0.3, 0.1);
    camera.mesh.scale.set(1.2, 1.2, 1.2);
    scene.add(camera.mesh);
    const engine = { scene, gameObjects: [owner, camera], reparentGameObject };
    camera.mesh.updateWorldMatrix(true, false);
    const before = camera.mesh.matrixWorld.clone();

    const command = new ReparentCommand(engine, camera.uuid, owner.uuid, null, bone.name, null);
    command.execute();
    assert.equal(camera.mesh.parent, bone);
    assert.equal(camera.parentBoneName, bone.name);
    camera.mesh.updateWorldMatrix(true, false);
    for (let index = 0; index < 16; index++) {
        assert.ok(Math.abs(camera.mesh.matrixWorld.elements[index] - before.elements[index]) < 1e-6);
    }
    bone.position.y += 2;
    assert.ok(Math.abs(worldPosition(THREE, camera.mesh).y - 5) < 1e-6);

    command.undo();
    assert.equal(camera.mesh.parent, scene);
    assert.equal(camera.parentBoneName, null);
});
