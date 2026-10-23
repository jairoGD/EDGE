const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

test('Save As Action lists active bone constraint types and restores the scene after selective sampling', async () => {
    const {
        collectActiveActionConstraintTypes,
        resolveActionConstraintBakeTypes,
        withActionConstraintBakeSelection
    } = await loadEsmModuleFromRepo('engine/editor/animation/ActionConstraintBake.js');
    const owner = {
        editorBoneIK: [{ boneName: 'Hand', enabled: true }],
        editorBoneChildOf: [{ id: 'carry', boneName: 'Hand', enabled: true, affect: 'auto', targetObjectId: 'weapon', influence: 1 }],
        editorBoneDampedTrack: [{ id: 'aim', boneName: 'Head', enabled: true, targetObjectId: 'look', influence: 1 }],
        bonePhysics: [{ boneName: 'Hair', enabled: true, active: true }]
    };
    const original = JSON.parse(JSON.stringify(owner));
    const bones = ['Hand', 'Head', 'Hair'].map((name) => ({ name, isBone: true }));
    assert.deepEqual(collectActiveActionConstraintTypes(owner, bones).map((entry) => entry.type), [
        'inverseKinematics', 'childOf', 'dampedTrack', 'bonePhysics'
    ]);
    const selected = resolveActionConstraintBakeTypes(owner, new Set(['childOf']));
    assert.deepEqual([...selected], ['childOf', 'inverseKinematics']);
    assert.throws(() => withActionConstraintBakeSelection(owner, selected, (mask) => {
        assert.equal(owner.editorBoneIK[0].enabled, true);
        assert.equal(owner.editorBoneChildOf[0].enabled, true);
        assert.equal(owner.editorBoneDampedTrack[0].enabled, false);
        assert.equal(owner.bonePhysics[0].enabled, false);
        owner.editorBoneDampedTrack[0].enabled = true;
        mask();
        assert.equal(owner.editorBoneDampedTrack[0].enabled, false);
        throw new Error('sampling failed');
    }), /sampling failed/);
    assert.deepEqual(owner, original);
});

test('selecting Child Of changes the baked bone track while preserving the live constraint', async () => {
    const rootPath = path.resolve(__dirname, '..');
    const THREE = await import(pathToFileURL(path.join(rootPath, 'engine/Runtime.js')).href);
    const { createEditorIKController } = await import(`${pathToFileURL(path.join(rootPath,
        'engine/editor/constraints/EditorIKController.js')).href}?action-constraint-bake`);
    const { bakeActionSourceBones } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceBake.js');
    const { withActionConstraintBakeSelection } = await loadEsmModuleFromRepo('engine/editor/animation/ActionConstraintBake.js');
    const mesh = new THREE.Group();
    const root = new THREE.Bone(); root.name = 'Root';
    const driver = new THREE.Bone(); driver.name = 'Driver';
    const hand = new THREE.Bone(); hand.name = 'Hand'; hand.position.x = 1;
    mesh.add(root); root.add(driver, hand);
    const owner = {
        uuid: 'rig', mesh, editorBoneIK: [], editorBoneDampedTrack: [], bonePhysics: [],
        editorBoneChildOf: [{
            id: 'carry', boneName: 'Hand', enabled: true, direction: 'ownerFollowsTarget',
            affect: 'bone', targetObjectId: 'rig', targetBoneName: 'Driver', influence: 1
        }]
    };
    const engine = { isEditorMode: true, isPlaying: false, gameObjects: [owner], gizmoScene: new THREE.Group(), camera: new THREE.PerspectiveCamera() };
    const controller = createEditorIKController({
        windowRef: { markSceneDirty() {} }, documentRef: {}, THREE,
        getEngine: () => engine, getSelectedObjects: () => []
    });
    controller.update();
    const originalSettings = JSON.parse(JSON.stringify(owner.editorBoneChildOf));
    const bake = (types) => withActionConstraintBakeSelection(owner, types, (mask) => bakeActionSourceBones({
        bones: [driver, hand], duration: 1, fps: 2,
        sampleAtTime(time) {
            controller.beginAuthoredWrite();
            try {
                driver.position.x = time * 2;
                hand.position.x = 1;
                mesh.updateMatrixWorld(true);
                mask();
                controller.update({ skipBonePhysics: true });
            } finally {
                controller.endAuthoredWrite();
            }
        }
    }));
    try {
        const raw = bake(new Set());
        assert.deepEqual(owner.editorBoneChildOf, originalSettings);
        const constrained = bake(new Set(['childOf']));
        const rawHand = raw.tracks.find((track) => track.name === 'Hand.position');
        const bakedHand = constrained.tracks.find((track) => track.name === 'Hand.position');
        assert.equal(rawHand.values.at(-3), 1);
        assert.notEqual(bakedHand.values.at(-3), 1);
        assert.deepEqual(owner.editorBoneChildOf, originalSettings);
    } finally {
        controller.dispose();
    }
});
