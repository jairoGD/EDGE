const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');

const root = path.resolve(__dirname, '..');

async function loadClipboard() {
    const source = fs.readFileSync(path.join(root, 'engine/editor/objects/WorldTransformClipboard.js'), 'utf8');
    return import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
}

test('World Transform clipboard pastes object transforms across different parents', async () => {
    const [{ Object3D, Vector3 }, clipboard] = await Promise.all([
        import(pathToFileURL(path.join(root, 'engine/Runtime.js')).href),
        loadClipboard()
    ]);
    const sourceParent = new Object3D();
    sourceParent.position.set(4, 1, -2);
    sourceParent.rotation.set(0, Math.PI / 4, 0);
    const source = new Object3D();
    source.position.set(2, 3, 1);
    source.rotation.set(0.2, -0.3, 0.1);
    source.scale.set(1.5, 2, 0.75);
    sourceParent.add(source);

    const destinationParent = new Object3D();
    destinationParent.position.set(-3, 2, 5);
    destinationParent.rotation.set(0, -Math.PI / 3, 0);
    const destination = new Object3D();
    destinationParent.add(destination);

    assert.equal(clipboard.copyWorldTransform(source), true);
    assert.equal(clipboard.pasteWorldTransform(destination), true);
    assert.ok(source.getWorldPosition(new Vector3()).distanceTo(destination.getWorldPosition(new Vector3())) < 1e-6);
    assert.ok(source.getWorldQuaternion(destination.quaternion.clone()).angleTo(destination.getWorldQuaternion(destination.quaternion.clone())) < 1e-6);
    assert.ok(source.getWorldScale(new Vector3()).distanceTo(destination.getWorldScale(new Vector3())) < 1e-6);
});

test('World Transform clipboard pastes only copied location into a bone', async () => {
    const [{ Bone, Object3D, Vector3 }, clipboard] = await Promise.all([
        import(pathToFileURL(path.join(root, 'engine/Runtime.js')).href),
        loadClipboard()
    ]);
    const source = new Object3D();
    source.position.set(7, 8, 9);
    source.rotation.set(0.4, 0.2, -0.1);
    const parent = new Bone();
    parent.position.set(2, -1, 3);
    parent.rotation.set(0, Math.PI / 6, 0);
    const destination = new Bone();
    destination.rotation.set(0.3, 0.1, 0.2);
    destination.scale.set(2, 3, 4);
    parent.add(destination);
    const initialRotation = destination.getWorldQuaternion(destination.quaternion.clone());
    const initialScale = destination.getWorldScale(new Vector3());

    assert.equal(clipboard.copyWorldTransform(source, { rotation: false, scale: false }), true);
    assert.equal(clipboard.pasteWorldTransform(destination), true);
    assert.ok(destination.getWorldPosition(new Vector3()).distanceTo(source.getWorldPosition(new Vector3())) < 1e-6);
    assert.ok(destination.getWorldQuaternion(destination.quaternion.clone()).angleTo(initialRotation) < 1e-6);
    assert.ok(destination.getWorldScale(new Vector3()).distanceTo(initialScale) < 1e-6);
});
