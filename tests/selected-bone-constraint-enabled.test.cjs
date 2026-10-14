const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function bone(owner, name) {
    return { uuid: `${owner.uuid}_node_${name}`, isVirtual: true, type: 'Bone', parent: owner, name, mesh: {} };
}

test('Bone Physics presets start enabled and include zero-weight materials', async () => {
    const { BONE_PHYSICS_PRESETS, createBonePhysicsPresetSettings } = await loadEsmModuleFromRepo('engine/core/BonePhysicsRuntime.js');
    for (const preset of ['hair', 'cloth', 'spring', 'silk', 'weightless', 'jelly', 'rubber']) {
        assert.equal(createBonePhysicsPresetSettings(preset, { boneName: 'Tail' }).enabled, true);
        assert.equal(createBonePhysicsPresetSettings(preset).preset, preset);
    }
    assert.equal(BONE_PHYSICS_PRESETS.silk.weight, 0);
    assert.equal(BONE_PHYSICS_PRESETS.weightless.weight, 0);
    assert.equal(createBonePhysicsPresetSettings('silk', { enabled: false }).enabled, false);
});

test('zero-weight silk stays still at rest and bends when the rig moves', async () => {
    const THREE = await import(pathToFileURL(path.resolve(__dirname, '../engine/Runtime.js')).href);
    const { BonePhysicsRuntime, createBonePhysicsPresetSettings } = await loadEsmModuleFromRepo('engine/core/BonePhysicsRuntime.js');
    const mesh = new THREE.Group();
    const root = new THREE.Bone();
    root.name = 'Silk';
    const tip = new THREE.Bone();
    tip.position.y = 1;
    root.add(tip);
    mesh.add(root);
    const owner = { uuid: 'silk-rig', mesh };
    const settings = [createBonePhysicsPresetSettings('silk', { boneName: 'Silk' })];
    const runtime = new BonePhysicsRuntime(THREE);
    for (let frame = 0; frame < 10; frame++) {
        runtime.prepare();
        runtime.update(owner, 1 / 60, settings);
    }
    assert.ok(root.quaternion.angleTo(new THREE.Quaternion()) < 1e-6);
    runtime.prepare();
    mesh.position.x = 1;
    mesh.updateMatrixWorld(true);
    runtime.update(owner, 1 / 60, settings);
    assert.ok(root.quaternion.angleTo(new THREE.Quaternion()) > 0.01);
});

test('enabling or disabling a bone constraint applies only to selected bones with that type', async () => {
    const { setSelectedBoneConstraintEnabled } = await loadEsmModuleFromRepo('engine/editor/inspector/SelectedBoneConstraintEnabled.js');
    const owner = {
        uuid: 'rig',
        bonePhysics: [
            { boneName: 'A', enabled: true },
            { boneName: 'B', enabled: true },
            { boneName: 'Unselected', enabled: true }
        ],
        editorBoneIK: [
            { boneName: 'A', enabled: true },
            { boneName: 'B', enabled: true }
        ],
        resetBonePhysicsRuntime() { this.resets = (this.resets || 0) + 1; }
    };
    const a = bone(owner, 'A');
    const b = bone(owner, 'B');
    const missing = bone(owner, 'Missing');
    const selected = [a, b, missing];
    assert.equal(setSelectedBoneConstraintEnabled(a, selected, 'bonePhysics', '', false), 2);
    assert.equal(owner.bonePhysics.find((entry) => entry.boneName === 'A').enabled, false);
    assert.equal(owner.bonePhysics.find((entry) => entry.boneName === 'B').enabled, false);
    assert.equal(owner.bonePhysics.find((entry) => entry.boneName === 'Unselected').enabled, true);
    assert.equal(owner.resets, 2);
    assert.equal(setSelectedBoneConstraintEnabled(a, selected, 'bonePhysics', '', false), 0);
    assert.equal(setSelectedBoneConstraintEnabled(a, selected, 'bonePhysics', '', true), 2);
    assert.equal(setSelectedBoneConstraintEnabled(a, selected, 'inverseKinematics', '', false), 2);
    assert.equal(owner.editorBoneIK.find((entry) => entry.boneName === 'B').enabled, false);
});

test('Bone Physics hard Enable applies to every selected constrained bone', async () => {
    const { applySelectedBoneConstraintPatch } = await loadEsmModuleFromRepo('engine/editor/inspector/SelectedBoneConstraintEnabled.js');
    const owner = {
        uuid: 'rig', bonePhysics: [
            { boneName: 'A', active: true, enabled: false },
            { boneName: 'B', active: true, enabled: true },
            { boneName: 'Unselected', active: true, enabled: true }
        ],
        resetBonePhysicsRuntime() { this.resets = (this.resets || 0) + 1; }
    };
    const a = bone(owner, 'A');
    const b = bone(owner, 'B');
    assert.equal(applySelectedBoneConstraintPatch(a, [a, b], 'bonePhysics', '', { active: false }), 2);
    assert.equal(owner.bonePhysics.find((entry) => entry.boneName === 'A').active, false);
    assert.equal(owner.bonePhysics.find((entry) => entry.boneName === 'B').active, false);
    assert.equal(owner.bonePhysics.find((entry) => entry.boneName === 'Unselected').active, true);
    assert.equal(owner.bonePhysics.find((entry) => entry.boneName === 'A').enabled, false);
    assert.equal(owner.bonePhysics.find((entry) => entry.boneName === 'B').enabled, true);
    assert.equal(owner.resets, 2);
});

test('multiple Child Of and Damped Track constraints match their selected stack instance', async () => {
    const { setSelectedBoneConstraintEnabled } = await loadEsmModuleFromRepo('engine/editor/inspector/SelectedBoneConstraintEnabled.js');
    const owner = {
        uuid: 'rig',
        editorBoneChildOf: [
            { id: 'ca1', boneName: 'A', enabled: true },
            { id: 'ca2', boneName: 'A', enabled: true },
            { id: 'cb1', boneName: 'B', enabled: true },
            { id: 'cb2', boneName: 'B', enabled: true },
            { id: 'cc1', boneName: 'C', enabled: true }
        ],
        editorBoneDampedTrack: [
            { id: 'ta1', boneName: 'A', enabled: true },
            { id: 'ta2', boneName: 'A', enabled: true },
            { id: 'tb1', boneName: 'B', enabled: true },
            { id: 'tb2', boneName: 'B', enabled: true }
        ]
    };
    const selected = ['A', 'B', 'C'].map((name) => bone(owner, name));
    assert.equal(setSelectedBoneConstraintEnabled(selected[0], selected, 'childOf', 'ca2', false), 2);
    assert.equal(owner.editorBoneChildOf.find((entry) => entry.id === 'ca1').enabled, true);
    assert.equal(owner.editorBoneChildOf.find((entry) => entry.id === 'cb1').enabled, true);
    assert.equal(owner.editorBoneChildOf.find((entry) => entry.id === 'cb2').enabled, false);
    assert.equal(owner.editorBoneChildOf.find((entry) => entry.id === 'cc1').enabled, true);
    assert.equal(setSelectedBoneConstraintEnabled(selected[0], selected, 'dampedTrack', 'ta2', false), 2);
    assert.equal(owner.editorBoneDampedTrack.find((entry) => entry.id === 'tb1').enabled, true);
    assert.equal(owner.editorBoneDampedTrack.find((entry) => entry.id === 'tb2').enabled, false);
});

test('property edits reach existing matching constraints without creating missing ones', async () => {
    const { applySelectedBoneConstraintPatch } = await loadEsmModuleFromRepo('engine/editor/inspector/SelectedBoneConstraintEnabled.js');
    const owner = {
        uuid: 'rig',
        bonePhysics: [
            { boneName: 'A', enabled: true, preset: 'hair', stiffness: 0.28 },
            { boneName: 'B', enabled: false, preset: 'cloth', stiffness: 0.18 }
        ],
        editorBoneIK: [
            { boneName: 'A', enabled: true, poleAngle: 0 },
            { boneName: 'B', enabled: true, poleAngle: 0 }
        ],
        editorBoneChildOf: [
            { id: 'ca', boneName: 'A', influence: 1 },
            { id: 'cb', boneName: 'B', influence: 1 }
        ],
        editorBoneDampedTrack: [
            { id: 'da', boneName: 'A', trackAxis: 'Y' },
            { id: 'db', boneName: 'B', trackAxis: 'Y' }
        ]
    };
    const selected = ['B', 'Missing', 'A'].map((name) => bone(owner, name));
    const primary = selected[2];
    assert.equal(applySelectedBoneConstraintPatch(primary, selected, 'bonePhysics', '', {
        preset: 'silk', stiffness: 0.12, weight: 0
    }), 2);
    assert.equal(owner.bonePhysics.length, 2);
    assert.equal(owner.bonePhysics.find((entry) => entry.boneName === 'B').enabled, false);
    assert.equal(owner.bonePhysics.find((entry) => entry.boneName === 'B').preset, 'silk');
    assert.equal(applySelectedBoneConstraintPatch(primary, selected, 'inverseKinematics', '', { poleAngle: 23 }), 2);
    assert.equal(owner.editorBoneIK.find((entry) => entry.boneName === 'B').poleAngle, 23);
    assert.equal(applySelectedBoneConstraintPatch(primary, selected, 'childOf', 'ca', { influence: 0.4 }), 2);
    assert.equal(owner.editorBoneChildOf.find((entry) => entry.id === 'cb').influence, 0.4);
    assert.equal(applySelectedBoneConstraintPatch(primary, selected, 'dampedTrack', 'da', { trackAxis: '-Z' }), 2);
    assert.equal(owner.editorBoneDampedTrack.find((entry) => entry.id === 'db').trackAxis, '-Z');
});

test('editing Bone Physics Weight in the inspector updates selected matching bones', async () => {
    const { createLogicInspectorBindingController } = await loadEsmModuleFromRepo('engine/editor/inspector/LogicInspectorBindingController.js');
    const previousDocument = globalThis.document;
    const weightInput = {
        value: '0.6', dataset: { key: 'weight' },
        addEventListener(type, callback) { if (type === 'change') this.onChange = callback; }
    };
    const panel = {
        querySelector() { return null; },
        querySelectorAll(selector) { return selector === '.bone-physics-field' ? [weightInput] : []; }
    };
    const owner = {
        uuid: 'rig', bonePhysics: [
            { boneName: 'A', enabled: true, weight: 0.1 },
            { boneName: 'B', enabled: true, weight: 0.2 }
        ]
    };
    const selected = ['A', 'Missing', 'B'].map((name) => bone(owner, name));
    let dirty = 0;
    globalThis.document = { getElementById: () => panel };
    try {
        const binding = createLogicInspectorBindingController({
            windowRef: {}, getSelectedObjects: () => selected, markSceneDirty: () => dirty++
        });
        binding.bindBonePhysicsControls(selected[2]);
        weightInput.onChange();
        assert.equal(owner.bonePhysics.find((entry) => entry.boneName === 'A').weight, 0.6);
        assert.equal(owner.bonePhysics.find((entry) => entry.boneName === 'B').weight, 0.6);
        assert.equal(owner.bonePhysics.length, 2);
        assert.equal(dirty, 1);
    } finally {
        globalThis.document = previousDocument;
    }
});

test('multi-bone inspector can open Logic while retaining Data access', async () => {
    const { createInspectorRebuildController } = await loadEsmModuleFromRepo('engine/editor/inspector/InspectorRebuildController.js');
    const owner = { uuid: 'rig', mesh: {}, bonePhysics: [{ boneName: 'B', enabled: true }] };
    const selected = [bone(owner, 'A'), bone(owner, 'B')];
    const content = { innerHTML: '' };
    const calls = [];
    const windowRef = { engineRef: { gameObjects: [] }, inspectorTab: 'logic' };
    const controller = createInspectorRebuildController({
        windowRef,
        documentRef: { activeElement: null, querySelectorAll: () => [content] },
        getSelectedObjectUUIDs: () => ['a', 'b'],
        getSelectedObjects: () => selected,
        buildInspectorTabs: () => '<tabs>',
        buildLogicInspectorContent: (activeBone) => `<logic:${activeBone.name}>`,
        bindLogicInspectorControls: () => calls.push('logic'),
        buildDataInspectorContent: () => '<data>',
        bindDataInspectorControls: () => calls.push('data')
    });
    controller.rebuildInspector();
    assert.equal(windowRef.inspectorTab, 'logic');
    assert.equal(content.innerHTML, '<tabs><logic:B></div>');
    assert.deepEqual(calls, ['logic']);
    windowRef.inspectorTab = 'data';
    controller.rebuildInspector();
    assert.equal(content.innerHTML, '<tabs><data></div>');
    assert.deepEqual(calls, ['logic', 'data']);
});
