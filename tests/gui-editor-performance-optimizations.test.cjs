const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('GUI editor widget indexes stay current after additions and updates', async () => {
    const { ProjectGUIEditor } = await loadEsmModuleFromRepo('engine/editor/gui/GUIEditor.js');
    const editor = new ProjectGUIEditor();
    const interfaceId = editor.selectedInterfaceId;
    const parent = editor.addWidget(interfaceId, 'panel', { name: 'Parent' });
    const child = editor.addWidget(interfaceId, 'button', { name: 'Child' }, parent.id);

    assert.equal(editor.getWidgetById(interfaceId, child.id), child);
    assert.deepEqual(editor.getWidgetChildren(interfaceId, parent.id).map((widget) => widget.id), [child.id]);

    const updated = editor.updateWidget(interfaceId, child.id, { name: 'Updated Child', parentId: null });
    assert.equal(editor.getWidgetById(interfaceId, child.id), updated);
    assert.equal(editor.getWidgetById(interfaceId, child.id).name, 'Updated Child');
    assert.deepEqual(editor.getWidgetChildren(interfaceId, parent.id), []);

    const addedAfterIndexBuild = editor.addWidget(interfaceId, 'label', { name: 'Late Widget' });
    assert.equal(editor.getWidgetById(interfaceId, addedAfterIndexBuild.id), addedAfterIndexBuild);
});

test('GUI canvas selection refreshes decorations without rebuilding the stage', async () => {
    const source = await fs.readFile(
        path.join(REPO_ROOT, 'engine/editor/ui/GUIEditorPanel.js'),
        'utf8'
    );
    const clickStart = source.indexOf("        wrapper.addEventListener('click', (event) => {");
    const pointerStart = source.indexOf("        wrapper.addEventListener('pointerdown', (event) => {", clickStart);
    const pointerEnd = source.indexOf('        this.widgetElementMap.set(widget.id, wrapper);', pointerStart);
    const clickSource = source.slice(clickStart, pointerStart);
    const pointerSource = source.slice(pointerStart, pointerEnd);

    assert.ok(clickStart >= 0 && pointerStart > clickStart && pointerEnd > pointerStart);
    assert.match(clickSource, /selectionUnchanged/);
    assert.match(clickSource, /refreshOutlinerSelectionDecorations\(\)/);
    assert.match(clickSource, /refreshStageSelectionDecorations\(\)/);
    assert.doesNotMatch(clickSource, /renderAll\(\)|renderStage\(\)/);
    assert.match(pointerSource, /refreshStageSelectionDecorations\(\)/);
    assert.doesNotMatch(pointerSource, /renderStage\(\)/);
});

test('GUI transform history and preview observers avoid whole-editor repeated work', async () => {
    const source = await fs.readFile(
        path.join(REPO_ROOT, 'engine/editor/ui/GUIEditorPanel.js'),
        'utf8'
    );

    assert.match(source, /captureWidgetTransformSnapshot\(interfaceId, widgetIds = \[\]\)/);
    assert.match(source, /pushWidgetTransformSnapshot\(/);
    assert.match(source, /widgets\.some\(\(widget\) => widget\.prefabId\)/);
    assert.match(source, /this\.colorLayerResizeObserver = typeof ResizeObserver === 'function'/);
    assert.match(source, /resetColorLayerTargetObservers\(\)/);
    assert.doesNotMatch(source, /colorLayerResizeObserverByTarget/);
    assert.match(source, /refreshStageAnimatedColorLayers\(\)/);
    assert.match(source, /else if \(this\.stageHasAnimatedColorLayers\) \{\s*this\.refreshStageAnimatedColorLayers\(\)/);
    assert.match(source, /getVariableBindingPreviewEntries\(\)/);
    assert.match(source, /if \(this\.widgetDrag \|\| this\.backgroundSelectionDrag \|\| this\.pointerPan \|\| this\.colorLayerEditorDrag\) return 0/);
});
