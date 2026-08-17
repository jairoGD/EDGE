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
    assert.match(panelSource, /ref\.interfaceId === interfaceId && ref\.widgetId === widgetId/);
    assert.match(panelSource, /getWidgetById\(ref\.interfaceId, ref\.widgetId\)\?\.type === widget\.type/);
    assert.match(panelSource, /copyWidgetAppearanceAcrossInterfaces\(interfaceId, widgetId, appearanceTargetRefs\)/);
    assert.match(editorSource, /targetWidget\.type !== sourceWidget\.type/);
    assert.match(editorSource, /updateWidget\(interfaceId, widgetId, cloneValue\(appearancePatch\)\)/);
});

function createSharedPropertyEditor(ProjectGUIEditor) {
    const editor = new ProjectGUIEditor();
    editor.asset = {
        viewport: { width: 1280, height: 720 },
        interfaces: [
            { id: 'main', name: 'Main', layer: 0, widgets: [] },
            { id: 'overlay', name: 'Overlay', layer: 1, widgets: [] }
        ]
    };
    editor.addWidget('main', 'button', {
        id: 'source',
        vars: [{ name: 'sourceItems', type: 'Array', value: ['sword'] }],
        scripts: [
            { path: 'scripts/source.js', functionName: 'onClick' },
            { path: 'logics/source.logic' }
        ]
    });
    editor.addWidget('overlay', 'label', {
        id: 'target',
        vars: [{ name: 'targetCount', type: 'Int', value: 3 }],
        scripts: [
            { path: 'scripts/target.py', functionName: 'update' },
            { path: 'logics/target.logic' }
        ]
    });
    return editor;
}

test('GUI shared-property Copy appends variables, scripts, and logics across widget types', async () => {
    const { ProjectGUIEditor } = await loadEsmModuleFromRepo('engine/editor/gui/GUIEditor.js');
    const editor = createSharedPropertyEditor(ProjectGUIEditor);
    const targetRefs = [{ interfaceId: 'overlay', widgetId: 'target' }];

    editor.applyWidgetSharedPropertiesAcrossInterfaces('main', 'source', targetRefs, 'variables', 'copy');
    editor.applyWidgetSharedPropertiesAcrossInterfaces('main', 'source', targetRefs, 'scripts', 'copy');
    editor.applyWidgetSharedPropertiesAcrossInterfaces('main', 'source', targetRefs, 'logics', 'copy');

    const source = editor.getWidgetById('main', 'source');
    const target = editor.getWidgetById('overlay', 'target');
    assert.deepEqual(target.vars.map((entry) => entry.name), ['targetCount', 'sourceItems']);
    assert.deepEqual(target.scripts.map((entry) => entry.path), [
        'scripts/target.py',
        'logics/target.logic',
        'scripts/source.js',
        'logics/source.logic'
    ]);

    target.vars[1].value.push('shield');
    assert.deepEqual(source.vars[0].value, ['sword']);
});

test('GUI variable Copy updates matching names without discarding unrelated target variables', async () => {
    const { ProjectGUIEditor } = await loadEsmModuleFromRepo('engine/editor/gui/GUIEditor.js');
    const editor = createSharedPropertyEditor(ProjectGUIEditor);
    editor.updateWidget('overlay', 'target', {
        vars: [
            { name: 'targetCount', type: 'Int', value: 3 },
            { name: 'sourceItems', type: 'Array', value: ['old'] }
        ]
    });

    editor.applyWidgetSharedPropertiesAcrossInterfaces(
        'main',
        'source',
        [{ interfaceId: 'overlay', widgetId: 'target' }],
        'variables',
        'copy'
    );

    const target = editor.getWidgetById('overlay', 'target');
    assert.deepEqual(target.vars.map((entry) => entry.name), ['targetCount', 'sourceItems']);
    assert.deepEqual(target.vars.find((entry) => entry.name === 'sourceItems').value, ['sword']);
});

test('GUI shared-property Replace replaces only the selected category and preserves the others', async () => {
    const { ProjectGUIEditor } = await loadEsmModuleFromRepo('engine/editor/gui/GUIEditor.js');
    const editor = createSharedPropertyEditor(ProjectGUIEditor);
    const targetRefs = [{ interfaceId: 'overlay', widgetId: 'target' }];

    editor.applyWidgetSharedPropertiesAcrossInterfaces('main', 'source', targetRefs, 'scripts', 'replace');
    let target = editor.getWidgetById('overlay', 'target');
    assert.deepEqual(target.scripts.map((entry) => entry.path), [
        'logics/target.logic',
        'scripts/source.js'
    ]);

    editor.applyWidgetSharedPropertiesAcrossInterfaces('main', 'source', targetRefs, 'logics', 'replace');
    editor.applyWidgetSharedPropertiesAcrossInterfaces('main', 'source', targetRefs, 'variables', 'replace');
    target = editor.getWidgetById('overlay', 'target');
    assert.deepEqual(target.scripts.map((entry) => entry.path), [
        'scripts/source.js',
        'logics/source.logic'
    ]);
    assert.deepEqual(target.vars.map((entry) => entry.name), ['sourceItems']);
    assert.equal(target.type, 'label');
});

test('GUI shared-property Clear removes only the requested category from every selected widget', async () => {
    const { ProjectGUIEditor } = await loadEsmModuleFromRepo('engine/editor/gui/GUIEditor.js');
    const editor = createSharedPropertyEditor(ProjectGUIEditor);
    const selectedRefs = [
        { interfaceId: 'main', widgetId: 'source' },
        { interfaceId: 'overlay', widgetId: 'target' }
    ];

    editor.clearWidgetSharedPropertiesAcrossInterfaces(selectedRefs, 'scripts');
    selectedRefs.forEach((ref) => {
        const widget = editor.getWidgetById(ref.interfaceId, ref.widgetId);
        assert.equal(widget.scripts.every((entry) => entry.path.endsWith('.logic')), true);
        assert.equal(widget.vars.length, 1);
    });

    editor.clearWidgetSharedPropertiesAcrossInterfaces(selectedRefs, 'logics');
    editor.clearWidgetSharedPropertiesAcrossInterfaces(selectedRefs, 'variables');
    selectedRefs.forEach((ref) => {
        const widget = editor.getWidgetById(ref.interfaceId, ref.widgetId);
        assert.deepEqual(widget.scripts, []);
        assert.deepEqual(widget.vars, []);
    });
});

test('GUI widget context menu exposes organized transfer and clear submenus', async () => {
    const panelSource = await fs.readFile(
        path.join(REPO_ROOT, 'engine/editor/ui/GUIEditorPanel.js'),
        'utf8'
    );

    assert.match(panelSource, /createWidgetSharedPropertyTransferMenuItem\([\s\S]*'Variables'[\s\S]*'Scripts'[\s\S]*'Logics'/);
    assert.match(panelSource, /label: 'Clear'[\s\S]*label: 'Variables'[\s\S]*label: 'Logics'[\s\S]*label: 'Scripts'/);
    assert.match(panelSource, /submenu: \[[\s\S]*label: 'Copy'[\s\S]*label: 'Replace'/);
    assert.match(panelSource, /const sharedPropertyTargetRefs = isSourceSelected[\s\S]*selectedWidgetRefs\.filter/);
    assert.match(panelSource, /Array\.isArray\(item\.submenu\)/);
});
