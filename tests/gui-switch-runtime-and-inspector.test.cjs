const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('Switch keeps state in its type tab and renders visual controls in Appearance', async () => {
    const source = await fs.readFile(
        path.join(REPO_ROOT, 'engine/editor/ui/GUIEditorPanel.js'),
        'utf8'
    );

    assert.match(source, /renderSwitchWidgetInspector\(widget, typeTab, appearanceTab\)/);
    assert.match(source, /createInspectorSectionCard\('Switch', 'widget-switch-settings'\)/);
    assert.match(source, /appearanceContainer\.appendChild\(appearanceSection\.section\)/);
    assert.match(source, /createInspectorSectionCard\('Switch Appearance', 'widget-switch-appearance-settings'\)/);

    const method = source.match(
        /renderSwitchWidgetInspector\([\s\S]*?\n    renderTabsWidgetInspector\(/
    )?.[0] || '';
    const checkedIndex = method.indexOf("createCheckboxField('Checked'");
    const appearanceSectionIndex = method.indexOf("createInspectorSectionCard('Switch Appearance'");
    const appearanceSelectIndex = method.indexOf("createSelectField(\n            'Appearance'");

    assert.ok(checkedIndex >= 0, 'Switch tab must expose Checked');
    assert.ok(appearanceSectionIndex > checkedIndex, 'appearance section must be separate from state');
    assert.ok(appearanceSelectIndex > appearanceSectionIndex, 'appearance mode belongs to Appearance');
});

test('every user interaction path emits Switch change after toggling checked', async () => {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/GUIManager.js'), 'utf8');
    const toggleBlocks = [...source.matchAll(
        /(?:record\.widget|widget)\.checked = !(?:record\.widget|widget)\.checked;[\s\S]{0,350}?emitWidgetEvent\([^;]+, 'change'\);/g
    )];

    assert.equal(toggleBlocks.length, 2);
});
