const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('GUI canvas Ctrl+click toggles widgets without replacing the current selection', async () => {
    const source = await fs.readFile(
        path.join(REPO_ROOT, 'engine/editor/ui/GUIEditorPanel.js'),
        'utf8'
    );
    const widgetClickStart = source.indexOf("        wrapper.addEventListener('click', (event) => {");
    const widgetPointerStart = source.indexOf("        wrapper.addEventListener('pointerdown', (event) => {", widgetClickStart);
    const widgetClickSource = source.slice(widgetClickStart, widgetPointerStart);

    assert.ok(widgetClickStart >= 0 && widgetPointerStart > widgetClickStart, 'canvas widget click handler was not found');
    assert.match(widgetClickSource, /event\.ctrlKey \|\| event\.metaKey/);
    assert.match(widgetClickSource, /if \(additiveSelection\) \{\s*this\.toggleWidgetSelection\(interfaceId, interactionOwnerId\)/);
    assert.match(widgetClickSource, /else \{[\s\S]*selectionUnchanged[\s\S]*this\.selectWidgetAndSyncTabs\(interfaceId, interactionOwnerId\)/);
});

test('GUI canvas selection visuals preserve widget hit-test stacking order', async () => {
    const source = await fs.readFile(
        path.join(REPO_ROOT, 'engine/editor/ui/GUIEditorPanel.js'),
        'utf8'
    );
    const renderStart = source.indexOf('    renderWidgetElement(interfaceId, widget, forcedLocalRect = null) {');
    const renderEnd = source.indexOf('    renderStageInspector', renderStart);
    const renderSource = source.slice(renderStart, renderEnd > renderStart ? renderEnd : undefined);

    assert.match(renderSource, /zIndex: String\(siblingZIndex\)/);
    assert.doesNotMatch(renderSource, /isPrimarySelected \? ['"]1000['"] : ['"]995['"]/);
    assert.doesNotMatch(renderSource, /this\.isWidgetSelected\(interfaceId, widget\.id\) \? ['"]1000['"] : ['"]950['"]/);
    assert.match(renderSource, /if \(popupExpanded\) \{\s*wrapper\.style\.overflow = ['"]visible['"];\s*wrapper\.style\.zIndex = ['"]950['"]/);
});
