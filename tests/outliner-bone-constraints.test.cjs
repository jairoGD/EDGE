const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('bone context menu copies a chosen constraint to earlier bones and clears selection with undo and redo', async () => {
    const { createOutlinerController } = await loadEsmModuleFromRepo('engine/editor/outliner/OutlinerController.js');
    const owner = {
        uuid: 'rig',
        editorBoneIK: [{ boneName: 'Source', enabled: true, parentDepth: 3 }],
        editorBoneChildOf: [
            { id: 'first', boneName: 'Source', targetObjectId: 'driver-1' },
            { id: 'second', boneName: 'Source', targetObjectId: 'driver-2', inverseMatrix: Array(16).fill(1), inverseSpaceKey: 'old' }
        ],
        editorBoneDampedTrack: [{ id: 'track', boneName: 'TargetA', targetObjectId: 'old-target' }],
        bonePhysics: [{ boneName: 'TargetB', enabled: true, preset: 'hair' }],
        editorBoneConstraintOrder: { Source: ['second', 'first', 'inverseKinematics:Source'] }
    };
    const selected = ['TargetA', 'TargetB', 'Source'].map((name) => ({
        uuid: `rig_node_${name}`, name, type: 'Bone', isVirtual: true, mesh: { isBone: true }, parent: owner
    }));
    const commands = [];
    let menu = [];
    const windowRef = {
        engineRef: { gameObjects: [owner] },
        hierarchyExpandedState: {},
        getSelectedObjects: () => selected,
        historyRef: { execute(command) { commands.push(command); command.execute(); } },
        showContextMenu(_event, items) { menu = items; },
        markSceneDirty() {}, updateInspectorValues() {},
        refreshOutliner() {}
    };
    const controller = createOutlinerController({ windowRef, documentRef: { querySelectorAll: () => [] } });
    controller.showGameObjectContextMenu({ preventDefault() {} }, { ...selected[2] });
    const actions = menu.find((item) => item.label === 'Constraints').submenu;
    assert.deepEqual(actions.map((item) => item.label),
        ['Enable', 'Disable', 'Copy', 'Clear']);
    assert.deepEqual(actions[2].submenu.map((item) => item.label), ['Child Of 1', 'Child Of 2', 'Inverse Kinematics']);
    actions[2].submenu[0].action();
    assert.equal(commands.length, 1);
    assert.equal(owner.editorBoneChildOf.filter((item) => item.boneName === 'TargetA').length, 1);
    assert.equal(owner.editorBoneChildOf.filter((item) => item.boneName === 'TargetB').length, 1);
    assert.equal(owner.editorBoneChildOf.find((item) => item.boneName === 'TargetA').targetObjectId, 'driver-2');
    assert.notEqual(owner.editorBoneChildOf.find((item) => item.boneName === 'TargetA').id, 'second');
    assert.equal(owner.editorBoneChildOf.find((item) => item.boneName === 'TargetA').inverseMatrix, null);
    commands[0].undo();
    assert.equal(owner.editorBoneChildOf.length, 2);
    commands[0].execute();
    assert.equal(owner.editorBoneChildOf.length, 4);

    actions[3].action();
    assert.equal(commands.length, 2);
    assert.deepEqual(owner.editorBoneIK, []);
    assert.deepEqual(owner.editorBoneChildOf, []);
    assert.deepEqual(owner.editorBoneDampedTrack, []);
    assert.deepEqual(owner.bonePhysics, []);
    assert.deepEqual(owner.editorBoneConstraintOrder, {});
    commands[1].undo();
    assert.equal(owner.editorBoneChildOf.length, 4);
    assert.equal(owner.editorBoneIK.length, 1);
    commands[1].execute();
    assert.equal(owner.editorBoneChildOf.length, 0);

});

test('Copy uses the last selected bone as source when the viewport hit differs', async () => {
    const { createOutlinerController } = await loadEsmModuleFromRepo('engine/editor/outliner/OutlinerController.js');
    const owner = { uuid: 'rig', bonePhysics: [{ boneName: 'Bone B', enabled: true, preset: 'rubber' }] };
    const selected = ['Bone A', 'Bone B'].map((name) => ({
        uuid: `rig_node_${name}`, name, type: 'Bone', isVirtual: true, mesh: { isBone: true }, parent: owner
    }));
    let menu = [];
    const commands = [];
    const windowRef = {
        engineRef: { gameObjects: [owner] }, hierarchyExpandedState: {},
        getSelectedObjects: () => selected,
        historyRef: { execute(command) { commands.push(command); command.execute(); } },
        showContextMenu(_event, items) { menu = items; },
        markSceneDirty() {}, updateInspectorValues() {}
    };
    const controller = createOutlinerController({ windowRef, documentRef: { querySelectorAll: () => [] } });
    controller.showGameObjectContextMenu({ preventDefault() {} }, selected[0]);
    const copy = menu.find((item) => item.label === 'Constraints').submenu[2];
    assert.equal(copy.disabled, false);
    assert.deepEqual(copy.submenu.map((item) => item.label), ['Bone Physics']);
    copy.submenu[0].action();
    assert.deepEqual(owner.bonePhysics.map((item) => [item.boneName, item.preset]),
        [['Bone B', 'rubber'], ['Bone A', 'rubber']]);
    commands[0].undo();
    assert.deepEqual(owner.bonePhysics.map((item) => item.boneName), ['Bone B']);
    commands[0].execute();
    assert.deepEqual(owner.bonePhysics.map((item) => item.boneName), ['Bone B', 'Bone A']);
});

test('clicking the nested Bone Physics menu item creates the constraint', async () => {
    const { createOutlinerController } = await loadEsmModuleFromRepo('engine/editor/outliner/OutlinerController.js');
    const { createContextMenuController } = await loadEsmModuleFromRepo('engine/editor/ui/ContextMenuController.js');
    const makeElement = () => ({
        children: [], style: {}, className: '', textContent: '',
        appendChild(child) { this.children.push(child); return child; },
        set innerHTML(_value) { this.children = []; },
        getBoundingClientRect() { return { right: 0, bottom: 0, width: 0, height: 0 }; }
    });
    const menu = makeElement();
    const documentRef = {
        getElementById: () => menu,
        createElement: () => makeElement(),
        querySelectorAll: () => []
    };
    const owner = { uuid: 'rig', bonePhysics: [{ boneName: 'Bone B', enabled: true, preset: 'rubber' }] };
    const selected = ['Bone A', 'Bone B'].map((name) => ({
        uuid: `rig_node_${name}`, name, type: 'Bone', isVirtual: true, mesh: { isBone: true }, parent: owner
    }));
    const windowRef = {
        engineRef: { gameObjects: [owner] }, hierarchyExpandedState: {},
        getSelectedObjects: () => selected,
        historyRef: { execute(command) { command.execute(); } },
        addEventListener() {}, innerWidth: 1000, innerHeight: 1000,
        markSceneDirty() {}, updateInspectorValues() {}
    };
    createContextMenuController({ windowRef, documentRef });
    const outliner = createOutlinerController({ windowRef, documentRef });
    outliner.showGameObjectContextMenu({ clientX: 0, clientY: 0, preventDefault() {}, stopPropagation() {} }, selected[1]);

    const constraints = menu.children.find((item) => item.textContent === 'Constraints');
    const copy = constraints.children.find((item) => item.className === 'menu-submenu').children[2];
    const bonePhysics = copy.children.find((item) => item.className === 'menu-submenu').children[0];
    assert.equal(bonePhysics.textContent, 'Bone Physics');
    bonePhysics.onclick({ stopPropagation() {} });
    assert.deepEqual(owner.bonePhysics.map((item) => [item.boneName, item.preset]),
        [['Bone B', 'rubber'], ['Bone A', 'rubber']]);
});

test('copying singleton and stack constraints replaces or appends appropriately', async () => {
    const { createBoneConstraintCommand } = await loadEsmModuleFromRepo('engine/editor/outliner/BoneConstraintActions.js');
    const source = {
        editorBoneIK: [{ boneName: 'Source', enabled: true, parentDepth: 4 }],
        bonePhysics: [{ boneName: 'Source', enabled: true, preset: 'rubber' }],
        editorBoneDampedTrack: [{ id: 'source-track', boneName: 'Source', targetObjectId: 'focus' }]
    };
    const target = {
        editorBoneIK: [{ boneName: 'Target', enabled: false, parentDepth: 1 }],
        bonePhysics: [{ boneName: 'Target', enabled: false, preset: 'hair' }]
    };
    const destination = [{ owner: target, boneName: 'Target' }];
    for (const entry of [
        { type: 'inverseKinematics', id: 'inverseKinematics:Source' },
        { type: 'bonePhysics', id: 'bonePhysics:Source' },
        { type: 'dampedTrack', id: 'source-track' }
    ]) {
        const command = createBoneConstraintCommand({
            source: { owner: source, boneName: 'Source' }, entry, targets: destination
        });
        command.execute();
        command.undo();
        command.execute();
    }
    assert.deepEqual(target.editorBoneIK.map((item) => [item.boneName, item.parentDepth]), [['Target', 4]]);
    assert.deepEqual(target.bonePhysics.map((item) => [item.boneName, item.preset]), [['Target', 'rubber']]);
    assert.equal(target.editorBoneDampedTrack.length, 1);
    assert.equal(target.editorBoneDampedTrack[0].targetObjectId, 'focus');
    assert.notEqual(target.editorBoneDampedTrack[0].id, 'source-track');
});

test('bone context menu toggles every selected bone constraint with undo and action source recording', async () => {
    const { createOutlinerController } = await loadEsmModuleFromRepo('engine/editor/outliner/OutlinerController.js');
    const { shouldSimulateBonePhysics } = await loadEsmModuleFromRepo('engine/core/BonePhysicsRuntime.js');
    const owner = {
        uuid: 'rig',
        editorBoneIK: [{ boneName: 'A', enabled: true }, { boneName: 'B', enabled: true }],
        editorBoneChildOf: [
            { id: 'child-a', boneName: 'A', enabled: true },
            { id: 'child-b', boneName: 'B', enabled: true }
        ],
        editorBoneDampedTrack: [{ id: 'track-a', boneName: 'A', enabled: true }],
        bonePhysics: [{ boneName: 'B', enabled: true }]
    };
    const selected = ['A', 'B'].map((name) => ({
        uuid: `rig_${name}`, name, type: 'Bone', isVirtual: true, mesh: { isBone: true }, parent: owner
    }));
    const commands = [];
    const recorded = [];
    const refreshed = [];
    let menu = [];
    const windowRef = {
        engineRef: { gameObjects: [owner] }, hierarchyExpandedState: {},
        getSelectedObjects: () => selected,
        historyRef: { execute(command) { commands.push(command); command.execute(); } },
        showContextMenu(_event, items) { menu = items; },
        uiActionEditorRecordConstraintEnabled: (...args) => recorded.push(args),
        uiActionEditorRefreshConstraintPreview: (owners) => refreshed.push(owners),
        markSceneDirty() {}, updateInspectorValues() {}, refreshOutliner() {}
    };
    const controller = createOutlinerController({ windowRef, documentRef: { querySelectorAll: () => [] } });
    const openMenu = () => {
        controller.showGameObjectContextMenu({ preventDefault() {} }, selected[0]);
        return menu.find((item) => item.label === 'Constraints').submenu;
    };
    openMenu()[1].action();
    assert.equal(commands.length, 1);
    for (const field of ['editorBoneIK', 'editorBoneChildOf', 'editorBoneDampedTrack']) {
        assert.ok(owner[field].every((entry) => entry.enabled === false), field);
    }
    assert.equal(owner.bonePhysics[0].active, false);
    assert.equal(owner.bonePhysics[0].enabled, true);
    assert.equal(shouldSimulateBonePhysics(owner.bonePhysics[0], true), false);
    assert.equal(recorded.length, 4);
    assert.deepEqual(refreshed, [[owner]]);
    commands[0].undo();
    assert.deepEqual(refreshed, [[owner], [owner]]);
    for (const field of ['editorBoneIK', 'editorBoneChildOf', 'editorBoneDampedTrack']) {
        assert.ok(owner[field].every((entry) => entry.enabled === true), field);
    }
    assert.equal(owner.bonePhysics[0].active, true);
    assert.equal(shouldSimulateBonePhysics(owner.bonePhysics[0], true), true);
    openMenu()[1].action();
    openMenu()[0].action();
    for (const field of ['editorBoneIK', 'editorBoneChildOf', 'editorBoneDampedTrack']) {
        assert.ok(owner[field].every((entry) => entry.enabled === true), field);
    }
    assert.equal(owner.bonePhysics[0].active, true);
    assert.equal(owner.bonePhysics[0].enabled, true);
});
