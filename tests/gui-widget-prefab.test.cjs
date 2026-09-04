const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

function findInstanceNode(editor, prefabId, instanceId, nodeId) {
    for (const guiInterface of editor.asset.interfaces) {
        const widget = guiInterface.widgets.find((entry) => (
            entry.prefabId === prefabId
            && entry.prefabInstanceId === instanceId
            && entry.prefabNodeId === nodeId
        ));
        if (widget) return { guiInterface, widget };
    }
    return null;
}

test('GUI assets persist Widget Prefabs and linked instance metadata', async () => {
    const { createDefaultGUIAsset, sanitizeGUIAsset } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    const asset = createDefaultGUIAsset();
    asset.metadata.widgetPrefabs.push({
        id: 'prefab-card',
        name: 'Card',
        rootId: 'node-root',
        widgets: [{ id: 'node-root', type: 'panel', name: 'Card Root' }]
    });
    asset.interfaces[0].widgets.push({
        id: 'card-instance-root',
        type: 'panel',
        name: 'Card Root',
        prefabId: 'prefab-card',
        prefabInstanceId: 'instance-card-1',
        prefabNodeId: 'node-root',
        prefabRoot: true
    });

    const sanitized = sanitizeGUIAsset(asset);
    assert.equal(sanitized.metadata.widgetPrefabs.length, 1);
    assert.equal(sanitized.metadata.widgetPrefabs[0].name, 'Card');
    assert.equal(sanitized.metadata.widgetTemplates, undefined);
    assert.deepEqual(
        {
            prefabId: sanitized.interfaces[0].widgets[0].prefabId,
            instanceId: sanitized.interfaces[0].widgets[0].prefabInstanceId,
            nodeId: sanitized.interfaces[0].widgets[0].prefabNodeId,
            root: sanitized.interfaces[0].widgets[0].prefabRoot
        },
        {
            prefabId: 'prefab-card',
            instanceId: 'instance-card-1',
            nodeId: 'node-root',
            root: true
        }
    );
});

test('Widget inspector shows the widget type and visually marks Prefab instances', async () => {
    const source = await fs.readFile(
        path.join(REPO_ROOT, 'engine/editor/ui/GUIEditorPanel.js'),
        'utf8'
    );
    assert.match(source, /createInspectorInfoRow\(\s*'Type',\s*widgetTypeLabel,/);
    assert.match(source, /widget\.prefabId \? '\(Prefab\)' : ''/);
    assert.match(source, /label: 'Unpack Prefab'/);
    assert.match(source, /unpackWidgetPrefabInstance\(interfaceId, widgetId\)/);
});

test('Widget Prefab instances synchronize properties and keep root placement independent', async () => {
    const { ProjectGUIEditor } = await loadEsmModuleFromRepo('engine/editor/gui/GUIEditor.js');
    const editor = new ProjectGUIEditor();
    const interfaceId = editor.asset.interfaces[0].id;
    const root = editor.addWidget(interfaceId, 'panel', { name: 'Card', x: 100, y: 80, width: 320, height: 180 });
    const child = editor.addWidget(interfaceId, 'label', { name: 'Title', text: 'Original' }, root.id);
    const prefab = editor.createWidgetPrefab('Card Prefab', interfaceId, root.id);
    assert.ok(prefab);
    assert.equal(editor.getWidgetPrefabInstanceCount(prefab.id), 1);

    const secondRoot = editor.instantiateWidgetPrefab(prefab.id, interfaceId, null, { offsetX: 420, offsetY: 0 });
    assert.ok(secondRoot);
    assert.equal(editor.getWidgetPrefabInstanceCount(prefab.id), 2);
    const secondInstanceId = secondRoot.prefabInstanceId;
    const secondChildNodeId = child.prefabNodeId;

    editor.updateWidget(interfaceId, child.id, { text: 'Synchronized', color: '#ff00ff' });
    const secondChild = findInstanceNode(editor, prefab.id, secondInstanceId, secondChildNodeId).widget;
    assert.equal(secondChild.text, 'Synchronized');
    assert.equal(secondChild.color, '#ff00ff');
    assert.equal(prefab.widgets.find((entry) => entry.id === child.prefabNodeId).text, 'Synchronized');

    const secondOffsetBefore = editor.getWidgetOffset(interfaceId, secondRoot.id);
    editor.setWidgetOffset(interfaceId, root.id, 180, 140);
    assert.deepEqual(editor.getWidgetOffset(interfaceId, secondRoot.id), secondOffsetBefore);

    editor.updateWidget(interfaceId, root.id, { backgroundColor: '#112233' });
    assert.equal(editor.getWidgetById(interfaceId, secondRoot.id).backgroundColor, '#112233');
});

test('Widget Prefab child additions and deletions propagate to every instance', async () => {
    const { ProjectGUIEditor } = await loadEsmModuleFromRepo('engine/editor/gui/GUIEditor.js');
    const editor = new ProjectGUIEditor();
    const interfaceId = editor.asset.interfaces[0].id;
    const root = editor.addWidget(interfaceId, 'panel', { name: 'Inventory Slot' });
    const prefab = editor.createWidgetPrefab('Inventory Slot', interfaceId, root.id);
    const secondRoot = editor.instantiateWidgetPrefab(prefab.id, interfaceId, null, { offsetX: 350 });

    const added = editor.addWidget(interfaceId, 'label', { name: 'Amount', text: '1' }, root.id);
    assert.ok(added.prefabNodeId);
    const secondAdded = findInstanceNode(editor, prefab.id, secondRoot.prefabInstanceId, added.prefabNodeId)?.widget;
    assert.ok(secondAdded);
    assert.equal(secondAdded.text, '1');
    assert.equal(prefab.widgets.some((entry) => entry.id === added.prefabNodeId), true);

    assert.equal(editor.deleteWidget(interfaceId, added.id), true);
    assert.equal(findInstanceNode(editor, prefab.id, secondRoot.prefabInstanceId, added.prefabNodeId), null);
    assert.equal(prefab.widgets.some((entry) => entry.id === added.prefabNodeId), false);
});

test('Widget Prefab hierarchy order and reparenting stay synchronized', async () => {
    const { ProjectGUIEditor } = await loadEsmModuleFromRepo('engine/editor/gui/GUIEditor.js');
    const editor = new ProjectGUIEditor();
    const interfaceId = editor.asset.interfaces[0].id;
    const root = editor.addWidget(interfaceId, 'panel', { name: 'Menu' });
    const first = editor.addWidget(interfaceId, 'panel', { name: 'First' }, root.id);
    editor.addWidget(interfaceId, 'label', { name: 'Nested Label' }, first.id);
    const second = editor.addWidget(interfaceId, 'button', { name: 'Second' }, root.id);
    const prefab = editor.createWidgetPrefab('Menu', interfaceId, root.id);
    const secondRoot = editor.instantiateWidgetPrefab(prefab.id, interfaceId, null, { offsetX: 400 });

    assert.equal(editor.reorderWidget(interfaceId, first.id, 'front'), true);
    const secondInstanceChildren = editor.getWidgetChildren(interfaceId, secondRoot.id);
    assert.deepEqual(
        secondInstanceChildren.map((widget) => widget.prefabNodeId),
        [second.prefabNodeId, first.prefabNodeId]
    );

    assert.equal(editor.reparentWidget(interfaceId, second.id, first.id), true);
    const mirroredFirst = findInstanceNode(editor, prefab.id, secondRoot.prefabInstanceId, first.prefabNodeId).widget;
    const mirroredSecond = findInstanceNode(editor, prefab.id, secondRoot.prefabInstanceId, second.prefabNodeId).widget;
    assert.equal(mirroredSecond.parentId, mirroredFirst.id);

    editor.updateWidget(interfaceId, mirroredSecond.id, { text: 'Changed from second instance' });
    assert.equal(editor.getWidgetById(interfaceId, second.id).text, 'Changed from second instance');
});

test('Unpacking from any Prefab child detaches only that complete instance', async () => {
    const { ProjectGUIEditor } = await loadEsmModuleFromRepo('engine/editor/gui/GUIEditor.js');
    const editor = new ProjectGUIEditor();
    const interfaceId = editor.asset.interfaces[0].id;
    const root = editor.addWidget(interfaceId, 'panel', { name: 'Card' });
    const child = editor.addWidget(interfaceId, 'label', { name: 'Title', text: 'Original' }, root.id);
    const prefab = editor.createWidgetPrefab('Card', interfaceId, root.id);
    const secondRoot = editor.instantiateWidgetPrefab(prefab.id, interfaceId, null, { offsetX: 350 });
    const secondChild = findInstanceNode(
        editor,
        prefab.id,
        secondRoot.prefabInstanceId,
        child.prefabNodeId
    ).widget;

    assert.equal(editor.unpackWidgetPrefabInstance(interfaceId, secondChild.id), true);
    const unpackedRoot = editor.getWidgetById(interfaceId, secondRoot.id);
    const unpackedChild = editor.getWidgetById(interfaceId, secondChild.id);
    [unpackedRoot, unpackedChild].forEach((widget) => {
        assert.equal(widget.prefabId, '');
        assert.equal(widget.prefabInstanceId, '');
        assert.equal(widget.prefabNodeId, '');
        assert.equal(widget.prefabRoot, false);
    });
    assert.equal(editor.getWidgetPrefabInstanceCount(prefab.id), 1);

    editor.updateWidget(interfaceId, child.id, { text: 'Still linked' });
    assert.equal(editor.getWidgetById(interfaceId, secondChild.id).text, 'Original');
});

test('Selecting a widget activates the interface that owns it', async () => {
    const { ProjectGUIEditor } = await loadEsmModuleFromRepo('engine/editor/gui/GUIEditor.js');
    const editor = new ProjectGUIEditor();
    const firstInterface = editor.asset.interfaces[0];
    const firstWidget = editor.addWidget(firstInterface.id, 'button', { name: 'First' });
    const secondInterface = editor.addInterface();
    const secondWidget = editor.addWidget(secondInterface.id, 'button', { name: 'Second' });

    editor.selectWidget(firstInterface.id, firstWidget.id);
    assert.equal(editor.selectedInterfaceId, firstInterface.id);
    editor.selectWidget(secondInterface.id, secondWidget.id);
    assert.equal(editor.selectedInterfaceId, secondInterface.id);
    assert.equal(editor.getSelectedWidget().id, secondWidget.id);
});

test('Widget Prefabs can be instantiated by name in standalone runtime', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const guiInterface = { id: 'runtime-interface', widgets: [] };
    manager.asset = {
        metadata: {
            widgetPrefabs: [{
                id: 'prefab-runtime-card',
                name: 'Runtime Card',
                rootId: 'prefab-root',
                widgets: [
                    { id: 'prefab-child', parentId: 'prefab-root', type: 'label', name: 'Child' },
                    { id: 'prefab-root', parentId: null, type: 'panel', name: 'Root' }
                ]
            }]
        }
    };
    manager.resolveWidgetHierarchyTarget = () => null;
    manager.resolveInterface = () => null;
    manager.getDefaultRuntimeInterface = () => guiInterface;
    manager.prepareRuntimeWidgetClone = (sourceWidget, options) => ({
        ...sourceWidget,
        id: `${options.idPrefix}-created`,
        parentId: options.parentId,
        runtimeData: {},
        _runtimeCreated: true
    });
    manager.render = () => {};
    manager.emitWidgetLifecycleEvent = () => {};
    manager.createWidgetRuntimeRef = (widget) => ({ id: widget.id });

    const created = manager.instantiateWidgetPrefabRuntime('Runtime Card', { idPrefix: 'runtime-card' });
    assert.equal(created.root.id, 'runtime-card-0-created');
    assert.equal(created.widgets.length, 2);
    assert.equal(guiInterface.widgets[1].parentId, guiInterface.widgets[0].id);
});

test('Runtime Widget Prefab copies are detached and deeply independent', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const guiInterface = { id: 'runtime-interface', name: 'HUD', widgets: [] };
    const prefabRoot = {
        id: 'prefab-root',
        parentId: null,
        type: 'panel',
        name: 'Inventory Slot',
        logicName: 'inventory_slot',
        text: 'Empty',
        vars: [{ name: 'item', type: 'Object', value: { id: 'empty', amount: 0 } }],
        runtimeData: { nested: { selected: false } },
        // Simulate legacy or malformed saved data carrying editor linkage.
        prefabId: 'legacy-prefab-link',
        prefabInstanceId: 'legacy-instance-link',
        prefabNodeId: 'legacy-node-link',
        prefabRoot: true
    };
    const prefabChild = {
        id: 'prefab-label',
        parentId: 'prefab-root',
        type: 'label',
        name: 'Amount',
        logicName: 'amount',
        text: '0'
    };
    manager.asset = {
        metadata: {
            widgetPrefabs: [{
                id: 'inventory-slot',
                name: 'Inventory Slot',
                rootId: 'prefab-root',
                widgets: [prefabRoot, prefabChild]
            }]
        },
        interfaces: [guiInterface]
    };
    manager.resolveWidgetHierarchyTarget = () => null;
    manager.resolveInterface = () => null;
    manager.getDefaultRuntimeInterface = () => guiInterface;
    manager.resolveWidgetInAsset = (ref) => guiInterface.widgets.find((widget) => widget.id === String(ref)) || null;
    manager.render = () => {};
    manager.emitWidgetLifecycleEvent = () => {};
    manager.createWidgetRuntimeRef = (widget) => ({ id: widget.id, name: widget.name, _widget: widget });

    const first = manager.instantiateWidgetPrefabRuntime('Inventory Slot', { idPrefix: 'slot-0' });
    const second = manager.instantiateWidgetPrefabRuntime('Inventory Slot', { idPrefix: 'slot-1' });
    assert.ok(first);
    assert.ok(second);

    first.root._widget.text = 'Health Potion';
    first.root._widget.vars[0].value.id = 'health-potion';
    first.root._widget.runtimeData.nested.selected = true;
    first.widgets[1]._widget.text = '3';

    assert.equal(prefabRoot.text, 'Empty');
    assert.deepEqual(prefabRoot.vars[0].value, { id: 'empty', amount: 0 });
    assert.equal(prefabRoot.runtimeData.nested.selected, false);
    assert.equal(prefabChild.text, '0');
    assert.equal(second.root._widget.text, 'Empty');
    assert.deepEqual(second.root._widget.vars[0].value, { id: 'empty', amount: 0 });
    assert.equal(second.root._widget.runtimeData.nested.selected, false);
    assert.equal(second.widgets[1]._widget.text, '0');

    for (const widget of [...first.widgets, ...second.widgets].map((ref) => ref._widget)) {
        assert.equal(widget.prefabId, '');
        assert.equal(widget.prefabInstanceId, '');
        assert.equal(widget.prefabNodeId, '');
        assert.equal(widget.prefabRoot, false);
    }
});

test('Deleting a Widget Prefab detaches its resolved instances for standalone use', async () => {
    const { ProjectGUIEditor } = await loadEsmModuleFromRepo('engine/editor/gui/GUIEditor.js');
    const editor = new ProjectGUIEditor();
    const interfaceId = editor.asset.interfaces[0].id;
    const root = editor.addWidget(interfaceId, 'button', { name: 'Play', text: 'Play' });
    const prefab = editor.createWidgetPrefab('Play Button', interfaceId, root.id);
    editor.instantiateWidgetPrefab(prefab.id, interfaceId);

    assert.equal(editor.deleteWidgetPrefab(prefab.id), true);
    assert.equal(editor.getWidgetPrefabs().length, 0);
    editor.asset.interfaces[0].widgets.forEach((widget) => {
        assert.equal(widget.prefabId, '');
        assert.equal(widget.prefabInstanceId, '');
        assert.equal(widget.prefabNodeId, '');
        assert.equal(widget.prefabRoot, false);
        assert.equal(widget.text, 'Play');
    });
});
