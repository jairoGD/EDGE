const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const root = path.resolve(__dirname, '..');

function aimedAxis(THREE, object, axis) {
    return axis.clone().applyQuaternion(object.getWorldQuaternion(new THREE.Quaternion())).normalize();
}

async function makeScene(direction = 'ownerFollowsTarget', trackAxis = 'Y') {
    const THREE = await import(pathToFileURL(path.join(root, 'engine/Runtime.js')).href);
    const ik = await import(`${pathToFileURL(path.join(root, 'engine/editor/constraints/EditorIKController.js')).href}?damped-track-test`);
    const rigMesh = new THREE.Group();
    const bone = new THREE.Bone();
    bone.name = 'Head';
    bone.position.y = 1;
    rigMesh.add(bone);
    const rig = { uuid: 'rig', mesh: rigMesh, children: [], editorBoneIK: [], editorBoneChildOf: [], editorBoneDampedTrack: [{
        id: 'aim', boneName: 'Head', enabled: true, direction, targetObjectId: 'target', trackAxis, influence: 1
    }] };
    const targetMesh = new THREE.Group();
    targetMesh.position.set(4, 1, 0);
    const target = { uuid: 'target', mesh: targetMesh, children: [] };
    const engine = { isEditorMode: true, isPlaying: false, gameObjects: [rig, target], gizmoScene: new THREE.Group(), camera: new THREE.PerspectiveCamera() };
    const controller = ik.createEditorIKController({ windowRef: {}, documentRef: {}, THREE, getEngine: () => engine, getSelectedObjects: () => [] });
    return { THREE, rig, bone, target, targetMesh, controller };
}

test('Damped Track uses shortest swing, supports negative axes and influence', async () => {
    const THREE = await import(pathToFileURL(path.join(root, 'engine/Runtime.js')).href);
    const { solveDampedTrackWorldQuaternion } = await loadEsmModuleFromRepo('engine/shared/DampedTrackSolver.js');
    const origin = new THREE.Vector3();
    const target = new THREE.Vector3(1, 0, 0);
    const base = new THREE.Quaternion();
    const aimed = solveDampedTrackWorldQuaternion(THREE, base, origin, target, 'Y', 1);
    assert.ok(new THREE.Vector3(0, 1, 0).applyQuaternion(aimed).distanceTo(target) < 1e-6);
    const reversed = solveDampedTrackWorldQuaternion(THREE, base, origin, target, '-Y', 1);
    assert.ok(new THREE.Vector3(0, -1, 0).applyQuaternion(reversed).distanceTo(target) < 1e-6);
    const halfway = solveDampedTrackWorldQuaternion(THREE, base, origin, target, 'Y', 0.5);
    assert.ok(Math.abs(base.angleTo(halfway) - base.angleTo(aimed) / 2) < 1e-6);
    assert.ok(solveDampedTrackWorldQuaternion(THREE, base, origin, origin, 'Y', 1).angleTo(base) < 1e-6);
});

test('Damped Track aims either the owner bone or target object without accumulating rotation', async () => {
    const forward = await makeScene();
    forward.controller.update();
    const x = new forward.THREE.Vector3(1, 0, 0);
    assert.ok(aimedAxis(forward.THREE, forward.bone, new forward.THREE.Vector3(0, 1, 0)).distanceTo(x) < 1e-6);
    const first = forward.bone.quaternion.clone();
    forward.controller.update();
    forward.controller.update();
    assert.ok(forward.bone.quaternion.angleTo(first) < 1e-6);
    // A keyed local rotation replaces the prior solved pose; the constraint
    // should aim from that new authored orientation instead of compounding it.
    forward.bone.quaternion.setFromAxisAngle(new forward.THREE.Vector3(0, 0, 1), 0.25);
    forward.controller.update();
    assert.ok(aimedAxis(forward.THREE, forward.bone, new forward.THREE.Vector3(0, 1, 0)).distanceTo(x) < 1e-6);
    forward.rig.editorBoneDampedTrack[0].enabled = false;
    forward.controller.update();
    assert.ok(forward.bone.quaternion.angleTo(new forward.THREE.Quaternion().setFromAxisAngle(new forward.THREE.Vector3(0, 0, 1), 0.25)) < 1e-6);
    forward.controller.dispose();

    const reverse = await makeScene('targetFollowsOwner', '-X');
    reverse.controller.update();
    const direction = reverse.bone.getWorldPosition(new reverse.THREE.Vector3())
        .sub(reverse.targetMesh.getWorldPosition(new reverse.THREE.Vector3())).normalize();
    assert.ok(aimedAxis(reverse.THREE, reverse.targetMesh, new reverse.THREE.Vector3(-1, 0, 0)).distanceTo(direction) < 1e-6);
    reverse.controller.withDampedTrackRestored(() => {
        assert.ok(reverse.targetMesh.quaternion.angleTo(new reverse.THREE.Quaternion()) < 1e-6);
    });
    reverse.controller.dispose();
});

test('Damped Track settings preserve both directions through normalization', async () => {
    const settings = await loadEsmModuleFromRepo('engine/shared/EditorBoneDampedTrack.js');
    const owner = { editorBoneDampedTrack: [] };
    const added = settings.addEditorBoneDampedTrackSettings(owner, 'Head', { direction: 'targetFollowsOwner', trackAxis: '-Z' });
    assert.equal(settings.findEditorBoneDampedTrackSettings(owner, added.id).trackAxis, '-Z');
    settings.updateEditorBoneDampedTrackSettings(owner, added.id, { influence: 0.3 });
    assert.equal(settings.getEditorBoneDampedTrackSettings(owner, 'Head')[0].influence, 0.3);
    assert.equal(settings.removeEditorBoneDampedTrackSettings(owner, added.id), true);
    assert.deepEqual(owner.editorBoneDampedTrack, []);
});

test('Damped Track can aim a bone at a sibling in its own armature', async () => {
    const scene = await makeScene();
    const sibling = new scene.THREE.Bone();
    sibling.name = 'Hand';
    sibling.position.set(3, 1, 0);
    scene.rig.mesh.add(sibling);
    scene.rig.editorBoneDampedTrack[0].targetObjectId = 'rig';
    scene.rig.editorBoneDampedTrack[0].targetBoneName = 'Hand';
    scene.controller.update();
    const direction = sibling.getWorldPosition(new scene.THREE.Vector3())
        .sub(scene.bone.getWorldPosition(new scene.THREE.Vector3())).normalize();
    assert.ok(aimedAxis(scene.THREE, scene.bone, new scene.THREE.Vector3(0, 1, 0)).distanceTo(direction) < 1e-6);
    scene.controller.dispose();
});

test('Damped Track inspector and animation strips expose the selected instance', async () => {
    const { createLogicInspectorController } = await loadEsmModuleFromRepo('engine/editor/inspector/LogicInspectorController.js');
    const registry = await loadEsmModuleFromRepo('engine/editor/animation/BoneConstraintPropertyRegistry.js');
    const owner = {
        uuid: 'rig', name: 'Rig', children: [], editorBoneIK: [], editorBoneChildOf: [], bonePhysics: [],
        editorBoneDampedTrack: [{ id: 'aim', boneName: 'Head', targetObjectId: 'target', trackAxis: '-Z' }],
        mesh: { traverse() {} }
    };
    const target = { uuid: 'target', name: 'Target', children: [], mesh: { traverse() {} } };
    const inspector = createLogicInspectorController({
        windowRef: { inspectorSectionState: {} },
        getEngine: () => ({ gameObjects: [owner, target] })
    });
    const html = inspector.buildLogicInspectorContent({ isVirtual: true, type: 'Bone', name: 'Head', parent: owner });
    assert.match(html, /Damped Track/);
    assert.match(html, /bone-damped-track-enabled-strip/);
    assert.match(html, /bone-damped-track-target-eyedrop/);
    assert.match(html, /value="-Z" selected/);
    const property = { kind: 'bone-constraint', constraintType: 'dampedTrack', constraintId: 'aim', boneName: 'Head', property: 'influence' };
    assert.equal(registry.applyBoneConstraintAnimatedProperty(owner, property, 0.25, { windowRef: {} }), true);
    assert.equal(registry.readBoneConstraintAnimatedProperty(owner, property).value, 0.25);
});

test('Damped Track settings survive GameObject scene serialization', async () => {
    const source = fs.readFileSync(path.join(root, 'engine/core/GameObject.js'), 'utf8');
    const save = fs.readFileSync(path.join(root, 'engine/editor/project/ProjectSaveController.js'), 'utf8');
    assert.match(source, /editorBoneDampedTrack: normalizeEditorBoneDampedTrackSettingsList\(this\.editorBoneDampedTrack\)/);
    assert.match(source, /this\.editorBoneDampedTrack = normalizeEditorBoneDampedTrackSettingsList\(data\.editorBoneDampedTrack\)/);
    assert.match(save, /withDampedTrackRestored\(serializeScene\)/);
});
