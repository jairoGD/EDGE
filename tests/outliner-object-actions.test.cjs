const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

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
