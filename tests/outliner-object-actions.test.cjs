const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('Merge Objects appears for a primitive selection in the shared viewport object menu', async () => {
    const { createOutlinerController } = await loadEsmModuleFromRepo('engine/editor/outliner/OutlinerController.js');
    const objects = ['first', 'last', 'model'].map((uuid,index) => ({
        uuid, mesh: { userData: { isPrimitive: index < 2 } }
    }));
    let selection = ['first','last'], menu;
    const windowRef = {
        engineRef: { gameObjects: objects },
        getSelectedObjectUUIDs: () => selection,
        showContextMenu: (_event, items) => { menu = items; }
    };
    const controller = createOutlinerController({ windowRef, documentRef: {} });
    const open = () => controller.showGameObjectContextMenu({ preventDefault() {} }, objects[0], { selectOnOpen: false });
    open();
    assert.ok(menu.find(item => item.label === 'Merge Objects'));
    selection = ['first','model'];
    open();
    assert.ok(!menu.find(item => item.label === 'Merge Objects'));
    selection = ['first'];
    open();
    assert.ok(!menu.find(item => item.label === 'Merge Objects'));
});

test('Outliner Delete Selected executes one command for every selected object', async () => {
    const { createOutlinerController } = await loadEsmModuleFromRepo(
        'engine/editor/outliner/OutlinerController.js'
    );

    const first = { uuid: 'first', name: 'First' };
    const second = { uuid: 'second', name: 'Second' };
    const engine = { gameObjects: [first, second] };
    let menuItems = [];

    class DeleteObjectCommand {
        constructor(targetEngine, uuid) {
            this.engine = targetEngine;
            this.uuid = uuid;
        }

        execute() {
            this.engine.gameObjects = this.engine.gameObjects.filter((object) => object.uuid !== this.uuid);
        }

        undo() {}
    }

    class CompositeCommand {
        constructor(name, commands) {
            this.name = name;
            this.commands = commands;
        }

        execute() {
            this.commands.forEach((command) => command.execute());
        }

        undo() {}
    }

    const windowRef = {
        engineRef: engine,
        historyRef: { execute: (command) => command.execute() },
        hierarchyExpandedState: {},
        getSelectedObjectUUIDs: () => ['first', 'second'],
        showContextMenu: (_event, items) => { menuItems = items; },
        applySelectionState: () => {},
        uiIcon: () => '',
        isObjectSelected: () => false
    };
    const controller = createOutlinerController({
        windowRef,
        documentRef: {},
        DeleteObjectCommand,
        CompositeCommand
    });

    assert.equal(controller.showGameObjectContextMenu({ preventDefault() {} }, first), true);
    const deleteItem = menuItems.find((item) => item.label === 'Delete Selected');
    assert.ok(deleteItem);
    const savePrefabIndex = menuItems.findIndex((item) => item.label === 'Save Selected as Prefab');
    const exportGeometryIndex = menuItems.findIndex((item) => item.label === 'Export Selected Geometry (.glb)');
    assert.ok(savePrefabIndex >= 0);
    assert.equal(exportGeometryIndex, savePrefabIndex + 1);
    deleteItem.action();
    assert.deepEqual(engine.gameObjects, []);
});

test('Outliner Unparent detaches an object from a bone through history', async () => {
    const { createOutlinerController } = await loadEsmModuleFromRepo(
        'engine/editor/outliner/OutlinerController.js'
    );
    const owner = { uuid: 'owner', name: 'Rig', children: [] };
    const camera = { uuid: 'camera', name: 'Camera', parent: owner, parentBoneName: 'VirtualBone', children: [] };
    owner.children.push(camera);
    const engine = { gameObjects: [owner, camera] };
    let menuItems = [];
    let executedCommand = null;
    class ReparentCommand {
        constructor(_engine, uuid, newParentUUID, oldParentUUID, newBoneName, oldBoneName) {
            Object.assign(this, { uuid, newParentUUID, oldParentUUID, newBoneName, oldBoneName });
        }
        execute() {
            camera.parent = null;
            camera.parentBoneName = null;
        }
        undo() {
            camera.parent = owner;
            camera.parentBoneName = this.oldBoneName;
        }
    }
    const windowRef = {
        engineRef: engine,
        historyRef: { execute(command) { executedCommand = command; command.execute(); } },
        hierarchyExpandedState: {},
        getSelectedObjectUUIDs: () => ['camera'],
        showContextMenu: (_event, items) => { menuItems = items; }
    };
    const controller = createOutlinerController({
        windowRef, documentRef: { querySelectorAll: () => [] }, ReparentCommand
    });

    controller.showGameObjectContextMenu({ preventDefault() {} }, camera);
    const unparent = menuItems.find((item) => item.label === 'Unparent');
    assert.ok(unparent);
    assert.equal(unparent.disabled, false);
    unparent.action();
    assert.equal(camera.parent, null);
    assert.equal(camera.parentBoneName, null);
    executedCommand.undo();
    assert.equal(camera.parent, owner);
    assert.equal(camera.parentBoneName, 'VirtualBone');
});
