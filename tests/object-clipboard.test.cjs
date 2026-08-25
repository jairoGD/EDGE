const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function createObject(uuid, name, parent = null, children = []) {
    const object = {
        uuid,
        name,
        parent,
        children,
        toJSON() {
            return {
                uuid: this.uuid,
                name: this.name,
                children: this.children.map((child) => child.toJSON())
            };
        },
        toPrefabJSON() {
            const data = this.toJSON();
            delete data.uuid;
            data.children.forEach((child) => delete child.uuid);
            return data;
        }
    };
    children.forEach((child) => { child.parent = object; });
    return object;
}

function createFakeEngine(initialObjects) {
    let nextUUID = 1;
    const engine = {
        gameObjects: [...initialObjects],
        getGameObjectByUUID(uuid) {
            return this.gameObjects.find((object) => object.uuid === uuid) || null;
        },
        instantiatePrefab(data, _position, parent) {
            const instantiate = (nodeData, nodeParent) => {
                const uuid = nodeData.uuid || `pasted-${nextUUID++}`;
                const object = createObject(uuid, nodeData.name, nodeParent, []);
                this.gameObjects.push(object);
                (nodeData.children || []).forEach((childData) => {
                    object.children.push(instantiate(childData, object));
                });
                return object;
            };
            return instantiate(data, parent || null);
        },
        removeGameObjectRecursive(object) {
            [...object.children].forEach((child) => this.removeGameObjectRecursive(child));
            if (object.parent) {
                object.parent.children = object.parent.children.filter((child) => child !== object);
            }
            this.gameObjects = this.gameObjects.filter((candidate) => candidate !== object);
        }
    };
    return engine;
}

test('object clipboard copies a selected hierarchy only once', async () => {
    const clipboard = await loadEsmModuleFromRepo('engine/editor/objects/ObjectClipboard.js');
    clipboard.clearGameObjectClipboard();

    const child = createObject('child', 'Child');
    const parent = createObject('parent', 'Parent', null, [child]);
    const engine = createFakeEngine([parent, child]);

    assert.equal(clipboard.copyGameObjectsToClipboard(engine, ['parent', 'child']), 1);
    assert.equal(clipboard.getGameObjectClipboardSnapshot().entries.length, 1);
    assert.equal(clipboard.getGameObjectClipboardSnapshot().entries[0].prefabData.children.length, 1);
});

test('object clipboard pastes multiple objects as one undoable action', async () => {
    const clipboard = await loadEsmModuleFromRepo('engine/editor/objects/ObjectClipboard.js');
    clipboard.clearGameObjectClipboard();

    const first = createObject('first', 'First');
    const second = createObject('second', 'Second');
    const engine = createFakeEngine([first, second]);
    const history = {
        command: null,
        execute(command) {
            this.command = command;
            command.execute();
        }
    };

    assert.equal(clipboard.copyGameObjectsToClipboard(engine, ['first', 'second']), 2);
    const pastedUUIDs = clipboard.pasteGameObjectsFromClipboard(engine, history);
    assert.equal(pastedUUIDs.length, 2);
    assert.equal(engine.gameObjects.length, 4);

    history.command.undo();
    assert.equal(engine.gameObjects.length, 2);

    history.command.execute();
    assert.equal(engine.gameObjects.length, 4);
    assert.deepEqual(
        history.command.createdObjectUUIDs,
        pastedUUIDs,
        'redo keeps the UUIDs created by the original paste'
    );
});

test('viewport Ctrl+V pastes objects instead of an existing asset clipboard', async () => {
    const { createEditorHotkeysController } = await loadEsmModuleFromRepo(
        'engine/editor/input/EditorHotkeysController.js'
    );
    const source = createObject('source', 'Source');
    const engine = createFakeEngine([source]);
    let assetPasteCount = 0;
    const windowRef = {
        addEventListener() {},
        removeEventListener() {},
        layoutMgr: { hoveredPanel: { type: 'viewport' } },
        uiPaste: () => { assetPasteCount += 1; }
    };
    const documentRef = {
        activeElement: null,
        getElementById: () => ({ dataset: { currentPath: 'models' } }),
        querySelector: () => null
    };
    const history = { execute: (command) => command.execute() };
    const controller = createEditorHotkeysController({
        windowRef,
        documentRef,
        THREE: {},
        getEngine: () => engine,
        getHistory: () => history,
        getLayoutManager: () => windowRef.layoutMgr,
        getSelectedObjectUUIDs: () => ['source'],
        getSelectedFilePaths: () => [],
        getClipboard: () => ({ type: 'copy', paths: ['models/asset.model'] })
    });
    const createEvent = (key) => ({
        key,
        code: `Key${key.toUpperCase()}`,
        ctrlKey: true,
        metaKey: false,
        altKey: false,
        shiftKey: false,
        repeat: false,
        preventDefault() {},
        stopPropagation() {}
    });

    controller.handleKeyDown(createEvent('c'));
    controller.handleKeyDown(createEvent('v'));

    assert.equal(assetPasteCount, 0);
    assert.equal(engine.gameObjects.length, 2);
});
