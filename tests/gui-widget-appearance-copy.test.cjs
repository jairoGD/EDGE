const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('GUI widget appearance patches copy visual settings without layout, content, or logic', async () => {
    const { createWidgetAppearancePatch } = await loadEsmModuleFromRepo('engine/editor/gui/WidgetAppearance.js');
    const source = {
        id: 'source',
        type: 'button',
        name: 'Source Button',
        text: 'Keep target text',
        x: 100,
        y: 200,
        width: 300,
        scripts: [{ path: 'scripts/source.js' }],
        color: '#ff0000',
        fontPath: 'fonts/ui.ttf',
        appearanceMode: 'sprite',
        clickScale: 0.8,
        buttonStates: {
            normal: { backgroundColor: '#112233' },
            over: { backgroundColor: '#223344' }
        },
        spriteSheet: {
            texturePath: 'textures/button.png',
            columns: 3,
            rows: 1
        },
        colorTextureLayers: {
            'buttonStates.normal.backgroundColor': [{ texturePath: 'textures/layer.png' }]
        }
    };

    const patch = createWidgetAppearancePatch(source);

    assert.equal(patch.color, '#ff0000');
    assert.equal(patch.fontPath, 'fonts/ui.ttf');
    assert.equal(patch.appearanceMode, 'sprite');
    assert.equal(patch.clickScale, 0.8);
    assert.deepEqual(patch.buttonStates, source.buttonStates);
    assert.deepEqual(patch.spriteSheet, source.spriteSheet);
    assert.deepEqual(patch.colorTextureLayers, source.colorTextureLayers);
    assert.equal(Object.hasOwn(patch, 'name'), false);
    assert.equal(Object.hasOwn(patch, 'text'), false);
    assert.equal(Object.hasOwn(patch, 'x'), false);
    assert.equal(Object.hasOwn(patch, 'y'), false);
    assert.equal(Object.hasOwn(patch, 'width'), false);
    assert.equal(Object.hasOwn(patch, 'scripts'), false);

    patch.buttonStates.normal.backgroundColor = '#ffffff';
    patch.spriteSheet.columns = 9;
    patch.colorTextureLayers['buttonStates.normal.backgroundColor'][0].texturePath = 'changed.png';
    assert.equal(source.buttonStates.normal.backgroundColor, '#112233');
    assert.equal(source.spriteSheet.columns, 3);
    assert.equal(source.colorTextureLayers['buttonStates.normal.backgroundColor'][0].texturePath, 'textures/layer.png');
});

test('GUI widget context menu copies appearance from the right-clicked selected widget', async () => {
    const panelSource = await fs.readFile(
        path.join(REPO_ROOT, 'engine/editor/ui/GUIEditorPanel.js'),
        'utf8'
    );
    const editorSource = await fs.readFile(
        path.join(REPO_ROOT, 'engine/editor/gui/GUIEditor.js'),
        'utf8'
    );

    assert.match(panelSource, /label: 'Copy Appearance'/);
    assert.match(panelSource, /selectedWidgetIds\.includes\(widgetId\)/);
    assert.match(panelSource, /selectedWidgetId === widgetId/);
    assert.match(panelSource, /getWidgetById\(interfaceId, selectedWidgetId\)\?\.type === widget\.type/);
    assert.match(panelSource, /copyWidgetAppearance\(interfaceId, widgetId, appearanceTargetIds\)/);
    assert.match(editorSource, /targetWidget\.type !== sourceWidget\.type/);
    assert.match(editorSource, /updateWidget\(interfaceId, targetWidgetId, cloneValue\(appearancePatch\)\)/);
});
