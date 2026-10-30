const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('assigning a baked Action can disable bone constraints without deleting them', async () => {
    const { disableActiveBoneConstraints } = await loadEsmModuleFromRepo('engine/editor/animation/ActionBoneConstraintActivation.js');
    const owner = {
        editorBoneIK: [{ boneName: 'Arm', enabled: true }],
        editorBoneChildOf: [{ id: 'parent', boneName: 'Arm', enabled: true }],
        editorBoneDampedTrack: [{ id: 'aim', boneName: 'Head', enabled: true }],
        bonePhysics: [{ boneName: 'Hair', active: true, enabled: true }]
    };
    const changed = disableActiveBoneConstraints(owner);
    assert.equal(changed, 4);
    assert.equal(owner.editorBoneIK[0].enabled, false);
    assert.equal(owner.editorBoneChildOf[0].enabled, false);
    assert.equal(owner.editorBoneDampedTrack[0].enabled, false);
    assert.equal(owner.bonePhysics[0].active, false);
    assert.equal(owner.bonePhysics[0].enabled, true);
    assert.equal(disableActiveBoneConstraints(owner), 0);
    owner.editorBoneIK[0].enabled = true;
    assert.equal(owner.editorBoneIK[0].enabled, true);
});
