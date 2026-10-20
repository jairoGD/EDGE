const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function createObject(uuid, name, parent = null, children = []) {
    const object = {
        uuid,
        name,
        mesh: {},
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
        reparentGameObject(object, parent) {
            if (object.parent) {
                object.parent.children = object.parent.children.filter((child) => child !== object);
            }
            object.parent = parent || null;
            if (parent) parent.children.push(object);
            return true;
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

test('cut moves the same objects to another parent and undo restores their original parents', async () => {
    const clipboard = await loadEsmModuleFromRepo('engine/editor/objects/ObjectClipboard.js');
    clipboard.clearGameObjectClipboard();

    const sourceParent = createObject('source-parent', 'Source Parent');
    const destination = createObject('destination', 'Destination');
    const child = createObject('child', 'Child', sourceParent);
    sourceParent.children.push(child);
    child.parentBoneName = 'OldBone';
    const engine = createFakeEngine([sourceParent, destination, child]);
    let command = null;
    const history = { execute(next) { command = next; next.execute(); } };

    assert.equal(clipboard.cutGameObjectsToClipboard(engine, ['child']), 1);
    assert.equal(clipboard.hasCutGameObjectsInClipboard(), true);
    assert.deepEqual(clipboard.pasteGameObjectsFromClipboard(engine, history, {
        parentUUID: destination.uuid
    }), ['child']);
    assert.equal(engine.gameObjects.length, 3);
    assert.equal(child.parent, destination);
    assert.equal(child.parentBoneName, null);
    assert.equal(clipboard.hasGameObjectsInClipboard(), false);

    command.undo();
    assert.equal(child.parent, sourceParent);
    assert.equal(child.parentBoneName, 'OldBone');
    command.execute();
    assert.equal(child.parent, destination);
});

test('cut cannot move an object into itself or one of its descendants', async () => {
    const clipboard = await loadEsmModuleFromRepo('engine/editor/objects/ObjectClipboard.js');
    clipboard.clearGameObjectClipboard();
    const descendant = createObject('descendant', 'Descendant');
    const parent = createObject('parent', 'Parent', null, [descendant]);
    const engine = createFakeEngine([parent, descendant]);
    let executed = false;
    const history = { execute() { executed = true; } };

    clipboard.cutGameObjectsToClipboard(engine, ['parent']);
    assert.deepEqual(clipboard.pasteGameObjectsFromClipboard(engine, history, { parentUUID: descendant.uuid }), []);
    assert.equal(executed, false);
    assert.equal(clipboard.hasCutGameObjectsInClipboard(), true);
    assert.equal(descendant.parent, parent);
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

test('Outliner Ctrl+X then Ctrl+V moves an object under the selected bone', async () => {
    const clipboard = await loadEsmModuleFromRepo('engine/editor/objects/ObjectClipboard.js');
    clipboard.clearGameObjectClipboard();
    const { createEditorHotkeysController } = await loadEsmModuleFromRepo('engine/editor/input/EditorHotkeysController.js');
    const camera = createObject('camera', 'Camera');
    const owner = createObject('owner', 'Rig');
    owner.mesh = { getObjectByName: (name) => name === 'VirtualBone' ? { name } : null };
    const engine = createFakeEngine([camera, owner]);
    let selection = [camera];
    const history = { execute(command) { command.execute(); } };
    const windowRef = {
        addEventListener() {}, removeEventListener() {},
        layoutMgr: { hoveredPanel: { type: 'outliner' } }
    };
    const controller = createEditorHotkeysController({
        windowRef, documentRef: { activeElement: null }, THREE: {},
        getEngine: () => engine, getHistory: () => history,
        getLayoutManager: () => windowRef.layoutMgr,
        getSelectedObjectUUIDs: () => selection.map((object) => object.uuid),
        getSelectedObjects: () => selection,
        getSelectedFilePaths: () => []
    });
    const keyEvent = (key) => ({
        key, code: `Key${key.toUpperCase()}`, ctrlKey: true, metaKey: false,
        altKey: false, shiftKey: false, repeat: false,
        preventDefault() {}, stopPropagation() {}
    });

    controller.handleKeyDown(keyEvent('x'));
    assert.equal(clipboard.hasCutGameObjectsInClipboard(), true);
    selection = [{ uuid: 'owner_node_VirtualBone', type: 'Bone', isVirtual: true,
        parent: owner, mesh: { name: 'VirtualBone' } }];
    controller.handleKeyDown(keyEvent('v'));
    assert.equal(camera.parent, owner);
    assert.equal(camera.parentBoneName, 'VirtualBone');
    assert.equal(engine.gameObjects.length, 2);
    assert.equal(clipboard.hasGameObjectsInClipboard(), false);
});
