const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const root = path.resolve(__dirname, '..');

test('Bone physics previews in edit mode and restores authored pose when disabled or suspended', async () => {
    const THREE = await import(pathToFileURL(path.join(root, 'engine/Runtime.js')).href);
    const { BonePhysicsRuntime } = await loadEsmModuleFromRepo('engine/core/BonePhysicsRuntime.js');
    const { createEditorIKController } = await import(
        `${pathToFileURL(path.join(root, 'engine/editor/constraints/EditorIKController.js')).href}?bone-physics-preview-test`
    );
    const mesh = new THREE.Group();
    const bone = new THREE.Bone();
    bone.name = 'Hair';
    const tip = new THREE.Bone();
    tip.name = 'HairTip';
    tip.position.x = 1;
    bone.add(tip);
    mesh.add(bone);

    const runtime = new BonePhysicsRuntime(THREE);
    const owner = {
        uuid: 'rig', mesh, children: [], editorBoneIK: [], editorBoneChildOf: [], editorBoneDampedTrack: [],
        bonePhysics: [{ boneName: 'Hair', enabled: true, preset: 'hair', childDepth: 0,
            intensity: 1, stiffness: 0, damping: 0, weight: 2, maxAngle: 90 }],
        _bonePhysicsRuntime: runtime,
        prepareBonePhysicsFrame(preserveExternalChanges) { runtime.prepare(preserveExternalChanges); },
        updateBonePhysics(dt) { return runtime.update(this, dt, this.bonePhysics); },
        resetBonePhysicsRuntime(restore) { runtime.reset(restore); }
    };
    const engine = {
        isEditorMode: true, isPlaying: false, time: { deltaTime: 1 / 60 },
        gameObjects: [owner], gizmoScene: new THREE.Group(), camera: new THREE.PerspectiveCamera()
    };
    const controller = createEditorIKController({
        windowRef: {}, documentRef: {}, THREE, getEngine: () => engine, getSelectedObjects: () => []
    });
    const rest = bone.quaternion.clone();
    for (let i = 0; i < 45; i++) controller.update();
    assert.ok(bone.quaternion.angleTo(rest) > 0.01, 'editor preview should visibly bend the bone');

    const editedPose = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.3);
    bone.quaternion.copy(editedPose);
    controller.update();

    owner.bonePhysics[0].enabled = false;
    controller.update();
    assert.ok(bone.quaternion.angleTo(editedPose) < 1e-6, 'disabling restores the edited pose');

    owner.bonePhysics[0].enabled = true;
    for (let i = 0; i < 20; i++) controller.update();
    assert.ok(bone.quaternion.angleTo(editedPose) > 0.01);
    controller.suspend();
    assert.ok(bone.quaternion.angleTo(editedPose) < 1e-6, 'Play transition restores the edited pose');
    engine.isPlaying = true;
    controller.update();
    assert.ok(bone.quaternion.angleTo(editedPose) < 1e-6, 'editor preview stays inactive during Play');
    controller.dispose();
});
