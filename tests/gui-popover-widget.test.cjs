const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('Popover and Dropdown have separate serialized state', async () => {
    const { createWidget, sanitizeWidget } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');

    const popover = sanitizeWidget(createWidget('popover', { text: 'Actions' }));
    const dropdown = sanitizeWidget(createWidget('dropdown'));

    assert.equal(popover.type, 'popover');
    assert.equal(popover.text, 'Actions');
    assert.equal(Object.hasOwn(popover, 'activeOptionIndex'), false);
    assert.equal(popover.popoverArrowColor, '#dce8ff');

    assert.equal(dropdown.type, 'dropdown');
    assert.equal(dropdown.text, 'Select...');
    assert.equal(dropdown.activeOptionIndex, -1);
    assert.equal(dropdown.dropdownArrowColor, '#dce8ff');
});

test('GUI Editor exposes Popover and Dropdown as distinct widget types', () => {
    const source = fs.readFileSync(path.join(__dirname, '..', 'engine', 'editor', 'ui', 'GUIEditorPanel.js'), 'utf8');

    assert.match(source, /'text-input', 'popover', 'dropdown'/);
    assert.match(source, /renderPopoverWidgetInspector\(widget/);
    assert.match(source, /createTextField\('Popover Name'/);
    assert.match(source, /createSelectField\('Active Option'/);
});
