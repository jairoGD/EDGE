const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('label Parent Scale is persisted and disabled by default', async () => {
    const { createWidget, sanitizeWidget } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    assert.equal(createWidget('label').parentScale, false);

    const label = sanitizeWidget({
        type: 'label',
        parentScale: true,
        parentScaleReferenceWidth: 80,
        parentScaleReferenceHeight: 40
    });
    assert.equal(label.parentScale, true);
    assert.equal(label.parentScaleReferenceWidth, 80);
    assert.equal(label.parentScaleReferenceHeight, 40);
});

test('label Parent Scale follows animated parent dimensions', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const parent = { id: 'root', width: 200, height: 90 };
    const label = {
        id: 'points',
        type: 'label',
        parentId: parent.id,
        parentScale: true,
        parentScaleReferenceWidth: 100,
        parentScaleReferenceHeight: 30,
        pivot: [0.5, 0.5],
        scaleX: 1,
        scaleY: 1,
        rotation: 0
    };
    const style = {};
    manager.widgetRecordsById = new Map([
        [parent.id, { widget: parent }],
        [label.id, { widget: label, element: { style } }]
    ]);
    manager.resolveWidgetInAsset = () => null;

    manager.refreshParentScaleLabelTransforms(parent.id);
    assert.match(style.transform, /scale\(2, 3\)/);
});

test('Label inspector exposes Parent Scale in the Label tab', async () => {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/editor/ui/GUIEditorPanel.js'), 'utf8');
    assert.match(source, /createCheckboxField\('Parent Scale'/);
    assert.match(source, /GUI: Toggle Label Parent Scale/);
});
