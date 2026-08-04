const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const root = path.resolve(__dirname, '..');

function read(relativePath) {
    return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

test('GUI Empty is a persisted non-interactive widget container', async () => {
    const { createWidget, sanitizeWidget } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    const empty = createWidget('empty', { interactive: true });

    assert.equal(empty.type, 'empty');
    assert.equal(empty.name, 'Empty');
    assert.equal(empty.interactive, false);
    assert.equal(empty.backgroundColor, 'transparent');
    assert.equal(empty.borderWidth, 0);
    assert.equal(sanitizeWidget({ ...empty, interactive: true }).interactive, false);
});

test('GUI Empty is visible only in the editor and preserves child interaction at runtime', () => {
    const editor = read('engine/editor/ui/GUIEditorPanel.js');
    const runtime = read('engine/core/GUIManager.js');

    assert.match(editor, /empty:\s*'engine\/editor\/ui\/icons\/group\.svg'/);
    assert.match(editor, /if \(widget\.type === 'empty'\) \{[\s\S]*?border = '1px dashed/);
    assert.match(runtime, /const isEmptyWidget = widget\.type === 'empty'/);
    assert.match(runtime, /const childPointerInteractive = isEmptyWidget \? inheritedPointerInteractive : acceptsPointer/);
    assert.match(runtime, /if \(widget\.type === 'empty'\) \{[\s\S]*?contentElement\.style\.display = 'none'/);
});

test('Widget context menu opens the shared Add Widget list instead of expanding it inline', () => {
    const source = read('engine/editor/ui/GUIEditorPanel.js');
    const methodStart = source.indexOf('showWidgetContextMenu(clientX, clientY, interfaceId, widgetId)');
    const methodEnd = source.indexOf('\n    getSnapSettings()', methodStart);
    const methodSource = source.slice(methodStart, methodEnd);

    assert.match(source, /const WIDGET_TYPES = \['empty',/);
    assert.match(methodSource, /label: 'Add Widget'/);
    assert.match(methodSource, /openAddWidgetMenu\(clientX \+ 184, clientY, interfaceId, widgetId\)/);
    assert.doesNotMatch(methodSource, /\.\.\.this\.getAddWidgetMenuItems/);
    assert.doesNotMatch(methodSource.slice(0, methodSource.indexOf("label: 'Copy Widget")), /iconPath:/);
});
