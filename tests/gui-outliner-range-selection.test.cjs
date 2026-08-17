const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('GUI outliner Shift selection includes every visible widget in the range', async () => {
    const { buildGUIOutlinerRangeSelection } = await loadEsmModuleFromRepo(
        'engine/editor/ui/GUIOutlinerSelection.js'
    );
    const visible = [
        { interfaceId: 'hud', widgetId: 'a' },
        { interfaceId: 'hud', widgetId: 'b' },
        { interfaceId: 'hud', widgetId: 'c' },
        { interfaceId: 'menu', widgetId: 'd' }
    ];

    assert.deepEqual(
        buildGUIOutlinerRangeSelection(visible, visible[0], visible[2]),
        visible.slice(0, 3)
    );
    assert.deepEqual(
        buildGUIOutlinerRangeSelection(visible, visible[2], visible[0]),
        visible.slice(0, 3)
    );
    assert.deepEqual(
        buildGUIOutlinerRangeSelection(visible, { interfaceId: 'hud', widgetId: 'hidden' }, visible[1]),
        [visible[1]]
    );
});

test('GUI outliner Ctrl+Shift adds the visible range to the current selection', async () => {
    const { buildGUIOutlinerRangeSelection } = await loadEsmModuleFromRepo(
        'engine/editor/ui/GUIOutlinerSelection.js'
    );
    const visible = [
        { interfaceId: 'hud', widgetId: 'a' },
        { interfaceId: 'hud', widgetId: 'b' },
        { interfaceId: 'hud', widgetId: 'c' }
    ];
    const existing = [{ interfaceId: 'menu', widgetId: 'outside' }];

    assert.deepEqual(
        buildGUIOutlinerRangeSelection(visible, visible[0], visible[2], existing, true),
        [...existing, ...visible]
    );
});

test('GUI editor records rendered outliner rows and gives Shift its own range path', async () => {
    const source = await fs.readFile(
        path.join(REPO_ROOT, 'engine/editor/ui/GUIEditorPanel.js'),
        'utf8'
    );

    assert.match(source, /this\.outlinerVisibleWidgetRefs\.push\(\{ interfaceId, widgetId: widget\.id \}\)/);
    assert.match(source, /if \(event\.shiftKey\) \{\s*this\.selectOutlinerWidgetRange\(interfaceId, widget\.id, commandSelection\)/);
    assert.match(source, /else if \(commandSelection\) \{\s*this\.toggleWidgetSelection\(interfaceId, widget\.id\)/);
});
