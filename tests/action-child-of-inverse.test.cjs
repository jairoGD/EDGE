const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const matrix = (offset) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, offset, 0, 0, 1];

test('Action Sources save separate Child Of inverses and restore them across clip switches', async () => {
    const { ActionSourceModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const { applyActionChildOfInverses } = await loadEsmModuleFromRepo('engine/editor/animation/ActionChildOfInverse.js');
    const first = new ActionSourceModel({ name: 'First' });
    const second = new ActionSourceModel({ name: 'Second' });
    const owner = { editorBoneChildOf: [{ id: 'child-1', boneName: 'Hand', inverseMatrix: matrix(0), inverseSpaceKey: 'same-space' }] };
    const baseline = new Map();

    assert.equal(first.setChildOfInverse('child-1', { inverseMatrix: matrix(3), inverseSpaceKey: 'same-space' }), true);
    assert.equal(first.isDirty, true);
    applyActionChildOfInverses(first.sourceDocument, owner, baseline);
    assert.deepEqual(owner.editorBoneChildOf[0].inverseMatrix, matrix(3));

    applyActionChildOfInverses(second.sourceDocument, owner, baseline);
    assert.deepEqual(owner.editorBoneChildOf[0].inverseMatrix, matrix(0));
    assert.equal(second.setChildOfInverse('child-1', { inverseMatrix: matrix(7), inverseSpaceKey: 'same-space' }), true);
    applyActionChildOfInverses(second.sourceDocument, owner, baseline);
    assert.deepEqual(owner.editorBoneChildOf[0].inverseMatrix, matrix(7));

    const reloadedFirst = new ActionSourceModel(JSON.parse(first.serialize()));
    applyActionChildOfInverses(reloadedFirst.sourceDocument, owner, baseline);
    assert.deepEqual(owner.editorBoneChildOf[0].inverseMatrix, matrix(3));
    assert.equal(reloadedFirst.undo(), false);
    assert.equal(first.undo(), true);
    applyActionChildOfInverses(first.sourceDocument, owner, baseline);
    assert.deepEqual(owner.editorBoneChildOf[0].inverseMatrix, matrix(0));
});

test('an Action Source does not restore a transient IK key after the scene migrates it', async () => {
    const { applyActionChildOfInverses } = await loadEsmModuleFromRepo('engine/editor/animation/ActionChildOfInverse.js');
    const oldKey = 'v2|rig|Hand|ownerFollowsTarget|ikTarget|old-reference-uuid|rig|Weapon|rig';
    const stableKey = 'v2|rig|Hand|ownerFollowsTarget|ikTarget|ik-handle:rig:Hand|rig|Weapon|ik-reference:rig:Root';
    const owner = { editorBoneChildOf: [{ id: 'child-1', boneName: 'Hand', inverseMatrix: matrix(3), inverseSpaceKey: oldKey }] };
    const source = { childOfInverses: [{ constraintId: 'child-1', inverseMatrix: matrix(3), inverseSpaceKey: oldKey }] };
    const baseline = new Map();
    applyActionChildOfInverses(source, owner, baseline);
    owner.editorBoneChildOf[0].inverseSpaceKey = stableKey;
    assert.equal(applyActionChildOfInverses(source, owner, baseline), false);
    assert.equal(owner.editorBoneChildOf[0].inverseSpaceKey, stableKey);
});
