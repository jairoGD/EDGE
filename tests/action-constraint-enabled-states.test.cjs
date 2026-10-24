const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('Action Sources save independent IK and Child Of enabled states and leave them unchanged for Action or None', async () => {
    const { ActionSourceModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const { applyActionConstraintEnabledStates } = await loadEsmModuleFromRepo('engine/editor/animation/ActionConstraintEnabledStates.js');
    const owner = {
        editorBoneIK: [{ boneName: 'Arm', enabled: true }],
        editorBoneChildOf: [{ id: 'hand-parent', boneName: 'Hand', enabled: true }]
    };
    const first = new ActionSourceModel({ name: 'First' });
    const second = new ActionSourceModel({ name: 'Second' });
    assert.equal(first.ensureConstraintEnabledStates(owner), true);
    assert.equal(second.ensureConstraintEnabledStates(owner), true);
    assert.equal(second.setConstraintEnabledState('inverseKinematics', 'Arm', false), true);
    assert.equal(second.setConstraintEnabledState('childOf', 'hand-parent', false), true);

    assert.equal(applyActionConstraintEnabledStates(second.sourceDocument, owner), true);
    assert.deepEqual([owner.editorBoneIK[0].enabled, owner.editorBoneChildOf[0].enabled], [false, false]);
    assert.equal(applyActionConstraintEnabledStates(null, owner), false);
    assert.equal(applyActionConstraintEnabledStates({ tracks: [] }, owner), false);
    assert.deepEqual([owner.editorBoneIK[0].enabled, owner.editorBoneChildOf[0].enabled], [false, false]);

    const restoredFirst = new ActionSourceModel(JSON.parse(first.serialize()));
    assert.equal(applyActionConstraintEnabledStates(restoredFirst.sourceDocument, owner), true);
    assert.deepEqual([owner.editorBoneIK[0].enabled, owner.editorBoneChildOf[0].enabled], [true, true]);
    assert.deepEqual(JSON.parse(second.serialize()).constraintEnabledStates, [
        { type: 'inverseKinematics', key: 'Arm', enabled: false },
        { type: 'childOf', key: 'hand-parent', enabled: false }
    ]);
});

test('Inspector records IK and Child Of checkbox changes for the open Action Source', async () => {
    const { setSelectedBoneConstraintEnabled } = await loadEsmModuleFromRepo('engine/editor/inspector/SelectedBoneConstraintEnabled.js');
    const owner = {
        uuid: 'rig',
        editorBoneIK: [{ boneName: 'Arm', enabled: true }],
        editorBoneChildOf: [{ id: 'hand-parent', boneName: 'Hand', enabled: true }]
    };
    const arm = { isVirtual: true, type: 'Bone', parent: owner, name: 'Arm' };
    const hand = { isVirtual: true, type: 'Bone', parent: owner, name: 'Hand' };
    const recorded = [];
    const context = { windowRef: { uiActionEditorRecordConstraintEnabled: (...args) => recorded.push(args) } };
    assert.equal(setSelectedBoneConstraintEnabled(arm, [arm], 'inverseKinematics', '', false, context), 1);
    assert.equal(setSelectedBoneConstraintEnabled(hand, [hand], 'childOf', 'hand-parent', false, context), 1);
    assert.deepEqual(recorded, [
        [owner, 'inverseKinematics', 'Arm', false],
        [owner, 'childOf', 'hand-parent', false]
    ]);
});
