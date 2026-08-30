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

test('GUI copies one selected widget variable without copying its siblings', async () => {
    const { ProjectGUIEditor } = await loadEsmModuleFromRepo('engine/editor/gui/GUIEditor.js');
    const editor = createSharedPropertyEditor(ProjectGUIEditor);
    editor.updateWidget('main', 'source', {
        vars: [
            { name: 'sourceItems', type: 'Array', value: ['sword'] },
            { name: 'sourceState', type: 'String', value: 'ready' }
        ]
    });
    editor.updateWidget('overlay', 'target', {
        vars: [
            { name: 'targetCount', type: 'Int', value: 3 },
            { name: 'sourceState', type: 'String', value: 'old' }
        ]
    });

    const updated = editor.applyWidgetSharedPropertyValueAcrossInterfaces(
        'main',
        'source',
        [{ interfaceId: 'overlay', widgetId: 'target' }],
        'variables',
        1
    );

    assert.equal(updated.length, 1);
    const source = editor.getWidgetById('main', 'source');
    const target = editor.getWidgetById('overlay', 'target');
    assert.deepEqual(target.vars.map((entry) => entry.name), ['targetCount', 'sourceState']);
    assert.equal(target.vars.find((entry) => entry.name === 'sourceState').value, 'ready');
    assert.equal(target.vars.some((entry) => entry.name === 'sourceItems'), false);
    target.vars.find((entry) => entry.name === 'sourceState').value = 'changed';
    assert.equal(source.vars[1].value, 'ready');
});

test('GUI copies one selected script or logic while preserving other attachments', async () => {
    const { ProjectGUIEditor } = await loadEsmModuleFromRepo('engine/editor/gui/GUIEditor.js');
    const editor = createSharedPropertyEditor(ProjectGUIEditor);
    editor.updateWidget('main', 'source', {
        scripts: [
            { path: 'scripts/first.js', functionName: 'start' },
            { path: 'scripts/second.py', functionName: 'update' },
            { path: 'logics/first.logic' },
            { path: 'logics/second.logic' }
        ]
    });
    const targetRefs = [{ interfaceId: 'overlay', widgetId: 'target' }];

    editor.applyWidgetSharedPropertyValueAcrossInterfaces('main', 'source', targetRefs, 'scripts', 1);
    editor.applyWidgetSharedPropertyValueAcrossInterfaces('main', 'source', targetRefs, 'logics', 0);

    const targetPaths = editor.getWidgetById('overlay', 'target').scripts.map((entry) => entry.path);
    assert.deepEqual(targetPaths, [
        'scripts/target.py',
        'logics/target.logic',
        'scripts/second.py',
        'logics/first.logic'
    ]);
    assert.equal(targetPaths.includes('scripts/first.js'), false);
    assert.equal(targetPaths.includes('logics/second.logic'), false);
});

test('GUI property binding transfer remaps self variables and matching texture layers', async () => {
    const { ProjectGUIEditor } = await loadEsmModuleFromRepo('engine/editor/gui/GUIEditor.js');
    const editor = createSharedPropertyEditor(ProjectGUIEditor);
    editor.addWidget('main', 'button', {
        id: 'bound-source',
        vars: [
            { name: 'alpha', type: 'Float', value: 0.75 },
            { name: 'frame', type: 'Int', value: 2 }
        ],
        colorTextureLayers: {
            backgroundColor: [
                { id: 'source-a', texturePath: 'textures/a.png' },
                { id: 'source-b', texturePath: 'textures/b.png' }
            ],
            hoverColor: [
                { id: 'source-hover-rgb', sourceType: 'rgb' },
                { id: 'source-hover-icon', texturePath: 'textures/icons.png' }
            ]
        },
        propertyBindings: [
            {
                targetKind: 'property',
                targetPath: 'opacity',
                sourceScope: 'widget',
                sourceWidgetId: 'bound-source',
                variableName: 'alpha'
            },
            {
                targetKind: 'texture-layer',
                targetPath: 'spriteFrame',
                textureBindingKey: 'backgroundColor',
                textureLayerId: 'source-b',
                textureLayerIndex: 1,
                sourceScope: 'widget',
                sourceWidgetId: 'bound-source',
                variableName: 'frame'
            },
            {
                targetKind: 'texture-layer',
                targetPath: 'spriteFrame',
                textureBindingKey: 'hoverColor',
                textureLayerId: 'source-hover-icon',
                textureLayerIndex: 1,
                sourceScope: 'widget',
                sourceWidgetId: 'bound-source',
                variableName: 'frame'
            }
        ]
    });
    editor.addWidget('overlay', 'button', {
        id: 'bound-target',
        vars: [
            { name: 'alpha', type: 'Float', value: 0.25 },
            { name: 'frame', type: 'Int', value: 0 }
        ],
        colorTextureLayers: {
            backgroundColor: [
                { id: 'target-b', texturePath: 'textures/b.png' },
                { id: 'target-a', texturePath: 'textures/a.png' }
            ],
            hoverColor: [
                { id: 'target-hover-rgb', sourceType: 'rgb' },
                { id: 'target-hover-icon', texturePath: 'textures/icons.png' }
            ]
        },
        propertyBindings: [{
            targetKind: 'property',
            targetPath: 'visible',
            sourceScope: 'widget',
            variableName: 'visible'
        }]
    });
    editor.addWidget('overlay', 'button', {
        id: 'wrong-layers',
        colorTextureLayers: {
            backgroundColor: [{ id: 'wrong-a', texturePath: 'textures/a.png' }],
            hoverColor: [
                { id: 'partial-hover-rgb', sourceType: 'rgb' },
                { id: 'partial-hover-icon', texturePath: 'textures/icons.png' }
            ]
        }
    });

    const source = editor.getWidgetById('main', 'bound-source');
    const target = editor.getWidgetById('overlay', 'bound-target');
    const wrongLayers = editor.getWidgetById('overlay', 'wrong-layers');
    const wrongType = editor.getWidgetById('overlay', 'target');
    assert.equal(editor.isWidgetPropertyBindingTransferCompatible(source, target), true);
    assert.equal(editor.isWidgetPropertyBindingTransferCompatible(source, wrongLayers), true);
    assert.equal(editor.isWidgetPropertyBindingTransferCompatible(source, wrongType), false);
    assert.equal(editor.isWidgetPropertyBindingTransferCompatible(
        { ...source, propertyBindings: source.propertyBindings.filter((binding) => binding.targetKind === 'texture-layer') },
        { ...wrongLayers, colorTextureLayers: { backgroundColor: wrongLayers.colorTextureLayers.backgroundColor } }
    ), false);

    const updated = editor.applyWidgetSharedPropertiesAcrossInterfaces(
        'main',
        'bound-source',
        [
            { interfaceId: 'overlay', widgetId: 'bound-target' },
            { interfaceId: 'overlay', widgetId: 'wrong-layers' },
            { interfaceId: 'overlay', widgetId: 'target' }
        ],
        'bindings',
        'copy'
    );
    assert.equal(updated.length, 2);

    let transferred = editor.getWidgetById('overlay', 'bound-target').propertyBindings;
    assert.deepEqual(transferred.map((binding) => binding.targetPath).sort(), ['opacity', 'spriteFrame', 'spriteFrame', 'visible']);
    assert.equal(transferred.find((binding) => binding.targetPath === 'opacity').sourceWidgetId, '');
    const textureBinding = transferred.find((binding) => binding.textureBindingKey === 'backgroundColor');
    assert.equal(textureBinding.textureLayerId, 'target-b');
    assert.equal(textureBinding.textureLayerIndex, 0);
    const partialBindings = editor.getWidgetById('overlay', 'wrong-layers').propertyBindings;
    assert.deepEqual(partialBindings.map((binding) => binding.targetPath).sort(), ['opacity', 'spriteFrame']);
    assert.equal(partialBindings.find((binding) => binding.targetKind === 'texture-layer').textureLayerId, 'partial-hover-icon');

    editor.applyWidgetSharedPropertiesAcrossInterfaces(
        'main',
        'bound-source',
        [{ interfaceId: 'overlay', widgetId: 'bound-target' }],
        'bindings',
        'replace'
    );
    transferred = editor.getWidgetById('overlay', 'bound-target').propertyBindings;
    assert.deepEqual(transferred.map((binding) => binding.targetPath).sort(), ['opacity', 'spriteFrame', 'spriteFrame']);
    assert.deepEqual(editor.getWidgetById('overlay', 'bound-target').vars.map((variable) => variable.name), ['alpha', 'frame']);

    editor.clearWidgetSharedPropertiesAcrossInterfaces(
        [{ interfaceId: 'overlay', widgetId: 'bound-target' }],
        'bindings'
    );
    assert.deepEqual(editor.getWidgetById('overlay', 'bound-target').propertyBindings, []);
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

    assert.match(panelSource, /createWidgetSharedPropertyTransferMenuItem\([\s\S]*'Variables'[\s\S]*'Scripts'[\s\S]*'Logics'[\s\S]*'Property Bindings'/);
    assert.match(panelSource, /label: 'Clear'[\s\S]*label: 'Variables'[\s\S]*label: 'Logics'[\s\S]*label: 'Scripts'[\s\S]*label: 'Property Bindings'/);
    assert.match(panelSource, /submenu: \[[\s\S]*label: 'Copy'[\s\S]*label: 'Replace'/);
    assert.match(panelSource, /supportsIndividualCopy = \['variables', 'scripts', 'logics'\]\.includes\(category\)/);
    assert.match(panelSource, /individualItems\.length > 0[\s\S]*type: 'separator'[\s\S]*\.\.\.individualItems/);
    assert.match(panelSource, /applyWidgetSharedPropertyValueAcrossInterfaces/);
    assert.match(panelSource, /const sharedPropertyTargetRefs = isSourceSelected[\s\S]*selectedWidgetRefs\.filter/);
    assert.match(panelSource, /isWidgetPropertyBindingTransferCompatible\(widget, targetWidget\)/);
    assert.match(panelSource, /Array\.isArray\(item\.submenu\)/);
});
