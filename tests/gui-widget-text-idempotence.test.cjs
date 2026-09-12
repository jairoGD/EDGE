const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('setting unchanged widget text skips the expensive style pass', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const record = { widget: { id: 'details', type: 'label', text: 'Iron Sword' } };
    let stylePasses = 0;

    manager.resolveWidgetRecord = () => record;
    manager.resolveWidgetInAsset = () => null;
    manager.applyWidgetStyles = (receivedRecord) => {
        assert.equal(receivedRecord, record);
        stylePasses += 1;
    };

    assert.equal(manager.setWidgetText('details', 'Iron Sword'), true);
    assert.equal(stylePasses, 0);

    assert.equal(manager.setWidgetText('details', 'Health Potion'), true);
    assert.equal(record.widget.text, 'Health Potion');
    assert.equal(stylePasses, 1);

    assert.equal(manager.setWidgetValue('details', 'Text', 'Health Potion'), true);
    assert.equal(stylePasses, 1);
});
