const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('GUI assets persist the interface Keep option', async () => {
    const { createInterface, sanitizeInterface } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    const { ProjectGUIEditor } = await loadEsmModuleFromRepo('engine/editor/gui/GUIEditor.js');

    assert.equal(createInterface({ name: 'Default' }).keep, false);
    assert.equal(sanitizeInterface({ name: 'Fade', keep: true }).keep, true);

    const editor = new ProjectGUIEditor();
    const interfaceId = editor.selectedInterfaceId;
    editor.updateInterface(interfaceId, { keep: true });
    assert.equal(editor.getInterfaceById(interfaceId).keep, true);
});

test('setInterface preserves visible and hidden Keep interfaces', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    manager.asset = {
        interfaces: [
            { id: 'menu', name: 'Menu', visible: true, keep: false, widgets: [] },
            { id: 'game', name: 'Game', visible: false, keep: false, widgets: [] },
            { id: 'fade', name: 'Fade', visible: true, keep: true, widgets: [] },
            { id: 'hidden-overlay', name: 'Hidden Overlay', visible: false, keep: true, widgets: [] }
        ]
    };
    manager.renderCount = 0;
    manager.render = () => { manager.renderCount += 1; };

    assert.equal(manager.setInterface('Game'), true);
    assert.equal(manager.isInterfaceVisible('Menu'), false);
    assert.equal(manager.isInterfaceVisible('Game'), true);
    assert.equal(manager.isInterfaceVisible('Fade'), true);
    assert.equal(manager.isInterfaceVisible('Hidden Overlay'), false);
    assert.equal(manager.getInterface('Fade').keep, true);
    assert.equal(manager.renderCount, 1);

    assert.equal(manager.setInterfaceVisible('Fade', false), true);
    assert.equal(manager.isInterfaceVisible('Fade'), false);
    assert.equal(manager.setInterface('Menu'), true);
    assert.equal(manager.isInterfaceVisible('Menu'), true);
    assert.equal(manager.isInterfaceVisible('Game'), false);
    assert.equal(manager.isInterfaceVisible('Fade'), false);
    assert.equal(manager.renderCount, 3);
});
