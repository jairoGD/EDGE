const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('a grouped Bone Physics strip switches every constrained bone together', async () => {
    const { evaluateActionSourcePropertyStrips } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const { applyBoneConstraintAnimatedProperty } = await loadEsmModuleFromRepo('engine/editor/animation/BoneConstraintPropertyRegistry.js');
    const owner = { uuid: 'rig', bonePhysics: [
        { boneName: 'Hair.L', enabled: false }, { boneName: 'Hair.R', enabled: false }
    ] };
    const source = { constraints: [{ type: 'property-strip', defaultValue: false,
        target: { kind: 'bone-constraint-group', ownerId: 'rig', boneNames: ['Hair.L', 'Hair.R'],
            constraintType: 'bonePhysics', property: 'enabled' },
        strips: [{ start: 1, end: 2, value: true }] }] };
    const applyAt = (time) => evaluateActionSourcePropertyStrips(source, time).forEach((entry) => {
        assert.equal(applyBoneConstraintAnimatedProperty(owner, entry.target, entry.value), true);
    });
    applyAt(1.5);
    assert.deepEqual(owner.bonePhysics.map((settings) => settings.enabled), [true, true]);
    applyAt(0);
    assert.deepEqual(owner.bonePhysics.map((settings) => settings.enabled), [false, false]);
});

test('Bone Physics strip selection keeps only constrained bones on the same owner', async () => {
    const { getSelectedBonePhysicsBones } = await loadEsmModuleFromRepo('engine/editor/inspector/SelectedBonePhysicsStrip.js');
    const owner = { bonePhysics: [{ boneName: 'Hair.L' }, { boneName: 'Hair.R' }] };
    const otherOwner = { bonePhysics: [{ boneName: 'Hair.Other' }] };
    const bone = (name, parent = owner) => ({ isVirtual: true, type: 'Bone', name, parent });
    const primary = bone('Hair.L');
    const selected = [primary, bone('Hair.R'), bone('Hair.R'), bone('Other'), bone('Hair.Other', otherOwner)];
    assert.deepEqual(getSelectedBonePhysicsBones(primary, selected).map((entry) => entry.name), ['Hair.L', 'Hair.R']);
});

test('Bone Physics strip button shows the number of constrained selected bones', async () => {
    const { createLogicInspectorController } = await loadEsmModuleFromRepo('engine/editor/inspector/LogicInspectorController.js');
    const owner = { uuid: 'rig', bonePhysics: [{ boneName: 'Hair.L', enabled: true }, { boneName: 'Hair.R', enabled: true }] };
    const primary = { isVirtual: true, type: 'Bone', name: 'Hair.L', parent: owner };
    const second = { isVirtual: true, type: 'Bone', name: 'Hair.R', parent: owner };
    const inspector = createLogicInspectorController({
        windowRef: { inspectorSectionState: {} }, getSelectedObjects: () => [primary, second]
    });
    const html = inspector.buildBonePhysicsInspectorContent(primary);
    assert.match(html, /Set Animation Strip <span class="bone-physics-strip-count">x2<\/span>/);
    assert.match(html, /id="bone-physics-simulation-rate"/);
    assert.match(html, /id="bone-physics-active"[^>]*checked/);
    owner.bonePhysics[0].active = false;
    assert.doesNotMatch(inspector.buildBonePhysicsInspectorContent(primary), /id="bone-physics-active"[^>]*checked/);
});

test('Bone Physics strip button creates one group target for selected constraints', async () => {
    const { createLogicInspectorBindingController } = await loadEsmModuleFromRepo('engine/editor/inspector/LogicInspectorBindingController.js');
    const owner = { uuid: 'rig', bonePhysics: [{ boneName: 'Hair.L' }, { boneName: 'Hair.R' }] };
    const primary = { isVirtual: true, type: 'Bone', name: 'Hair.L', parent: owner };
    const second = { isVirtual: true, type: 'Bone', name: 'Hair.R', parent: owner };
    const listeners = {};
    const input = { checked: true, addEventListener(type, callback) { listeners[`input:${type}`] = callback; } };
    const activeInput = { checked: true, addEventListener(type, callback) { listeners[`active:${type}`] = callback; } };
    const button = { addEventListener(type, callback) { listeners[`button:${type}`] = callback; } };
    const panel = {
        querySelector(selector) { return selector === '#bone-physics-active' ? activeInput
            : selector === '#bone-physics-enabled' ? input
            : selector === '.bone-physics-enabled-strip' ? button : null; },
        querySelectorAll() { return []; }
    };
    const previousDocument = global.document;
    global.document = { getElementById(id) { return id === 'bone-physics-panel' ? panel : null; } };
    const definitions = [];
    try {
        const controller = createLogicInspectorBindingController({
            windowRef: { uiActionEditorSetPropertyStrip(definition) { definitions.push(definition); } },
            getSelectedObjects: () => [primary, second]
        });
        controller.bindBonePhysicsControls(primary);
        listeners['button:click']({ preventDefault() {}, stopPropagation() {} });
        assert.equal(definitions.length, 1);
        assert.equal(definitions[0].target.kind, 'bone-constraint-group');
        assert.deepEqual(definitions[0].target.boneNames, ['Hair.L', 'Hair.R']);
        assert.equal(definitions[0].value, true);
        assert.equal(definitions[0].defaultValue, false);
        activeInput.checked = false;
        listeners['active:change']({ currentTarget: activeInput });
        assert.deepEqual(owner.bonePhysics.map((settings) => settings.active), [false, false]);
    } finally {
        if (previousDocument === undefined) delete global.document;
        else global.document = previousDocument;
    }
});
