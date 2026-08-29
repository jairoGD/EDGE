const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const PANEL_PATH = path.resolve(__dirname, '..', 'engine/editor/ui/GUIEditorPanel.js');

test('GUI Editor cut stores every selected root hierarchy and preserves names on the first paste', async () => {
    const source = await fs.readFile(PANEL_PATH, 'utf8');

    assert.match(source, /getClipboardRootWidgetRefs\(widgetRefs = \[\]\)/);
    assert.match(source, /isDescendantWidget\(ref\.interfaceId, candidate\.widgetId, ref\.widgetId\)/);
    assert.match(source, /cloneWidgetClipboardEntries\(widgetRefs = \[\]\)/);
    assert.match(source, /cutWidgetsToClipboard\(widgetRefs = \[\]\)[\s\S]*?deleteSelectedWidgets\(rootRefs\)/);
    assert.match(source, /operation: 'cut'/);
    assert.match(source, /entries,/);
    assert.match(source, /clipboard\.entries[\s\S]*?instantiateWidgetSnapshot/);
    assert.match(source, /clipboard\.operation === 'cut'[\s\S]*?clipboard\.pasteCount/);
    assert.match(source, /Cut Selected \(Ctrl\+X\)/);
    assert.match(source, /positionWidgetGroupAtVisibleCenter/);
});

test('GUI Editor owns Ctrl+X, Ctrl+C, and Ctrl+V only inside its active non-text scope', async () => {
    const source = await fs.readFile(PANEL_PATH, 'utf8');
    const handler = source.slice(
        source.indexOf('    onRootKeyDown(event) {'),
        source.indexOf('    deleteSelectedWidgets(', source.indexOf('    onRootKeyDown(event) {'))
    );

    assert.match(handler, /if \(!this\.activeScope\) return;/);
    assert.match(handler, /if \(isTextEditingTarget\(event\.target\)\) return;/);
    assert.match(handler, /key === 'c' \|\| key === 'x' \|\| key === 'v'/);
    assert.match(handler, /event\.preventDefault\(\)/);
    assert.match(handler, /event\.stopPropagation\(\)/);
    assert.match(handler, /event\.stopImmediatePropagation/);
    assert.match(handler, /GUI: Cut Widget/);
    assert.match(handler, /cutWidgetsToClipboard\(selectedRefs\)/);
    assert.match(handler, /targetParentId = selectedWidget \? selectedWidget\.id : null/);
});

test('GUI Editor pastes below the selected widget and selects every pasted root', async () => {
    const source = await fs.readFile(PANEL_PATH, 'utf8');

    assert.match(source, /pasteWidgetFromClipboard\(interfaceId, widget\.id\)/);
    assert.match(source, /const createdRefs = createdRoots\.map/);
    assert.match(source, /setWidgetSelectionRefs\(createdRefs, preferredRef\)/);
});
