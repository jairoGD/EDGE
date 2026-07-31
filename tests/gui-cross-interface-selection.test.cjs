const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('GUI editor preserves widget selection across interfaces', async () => {
    const { ProjectGUIEditor } = await loadEsmModuleFromRepo('engine/editor/gui/GUIEditor.js');
    const editor = new ProjectGUIEditor();
    const firstInterfaceId = editor.selectedInterfaceId;
    const firstWidget = editor.addWidget(firstInterfaceId, 'button', { name: 'First' });
    const secondInterface = editor.addInterface();
    const secondWidget = editor.addWidget(secondInterface.id, 'button', { name: 'Second' });

    editor.setSelectedWidgetRefs([
        { interfaceId: firstInterfaceId, widgetId: firstWidget.id },
        { interfaceId: secondInterface.id, widgetId: secondWidget.id }
    ], {
        interfaceId: secondInterface.id,
        widgetId: secondWidget.id
    });

    assert.deepEqual(editor.getSelectedWidgetRefs(), [
        { interfaceId: firstInterfaceId, widgetId: firstWidget.id },
        { interfaceId: secondInterface.id, widgetId: secondWidget.id }
    ]);
    assert.deepEqual(editor.getSelectedWidgetIds(), [secondWidget.id]);
    assert.equal(editor.isWidgetSelected(firstInterfaceId, firstWidget.id), true);
    assert.equal(editor.isWidgetSelected(secondInterface.id, secondWidget.id), true);

    editor.selectInterface(firstInterfaceId);
    assert.equal(editor.selectedWidgetId, firstWidget.id);
    assert.deepEqual(editor.getSelectedWidgetIds(), [firstWidget.id]);
    assert.equal(editor.getSelectedWidgetRefs().length, 2);
});

test('GUI editor copies appearance and deletes selections across interfaces', async () => {
    const { ProjectGUIEditor } = await loadEsmModuleFromRepo('engine/editor/gui/GUIEditor.js');
    const editor = new ProjectGUIEditor();
    const firstInterfaceId = editor.selectedInterfaceId;
    const source = editor.addWidget(firstInterfaceId, 'button', {
        name: 'Source',
        color: '#123456'
    });
    const secondInterface = editor.addInterface();
    const target = editor.addWidget(secondInterface.id, 'button', {
        name: 'Target',
        color: '#ffffff'
    });

    const copied = editor.copyWidgetAppearanceAcrossInterfaces(
        firstInterfaceId,
        source.id,
        [{ interfaceId: secondInterface.id, widgetId: target.id }]
    );
    assert.equal(copied.length, 1);
    assert.equal(editor.getWidgetById(secondInterface.id, target.id).color, '#123456');

    editor.setSelectedWidgetRefs([
        { interfaceId: firstInterfaceId, widgetId: source.id },
        { interfaceId: secondInterface.id, widgetId: target.id }
    ]);
    assert.equal(editor.deleteWidget(firstInterfaceId, source.id), true);
    assert.deepEqual(editor.getSelectedWidgetRefs(), [
        { interfaceId: secondInterface.id, widgetId: target.id }
    ]);
});
