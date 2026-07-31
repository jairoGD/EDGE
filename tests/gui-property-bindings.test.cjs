const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('GUI property bindings are sanitized and persisted with widgets', async () => {
    const { sanitizeWidget } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    const widget = sanitizeWidget({
        type: 'button',
        propertyBindings: [{
            targetKind: 'texture-layer',
            targetPath: 'spriteFrame',
            textureBindingKey: 'buttonStates.normal.backgroundColor',
            textureLayerIndex: 0,
            sourceScope: 'global',
            variableName: 'iconFrame'
        }]
    });

    assert.equal(widget.propertyBindings.length, 1);
    assert.equal(widget.propertyBindings[0].targetPath, 'spriteFrame');
    assert.equal(widget.propertyBindings[0].sourceScope, 'global');
    assert.equal(widget.propertyBindings[0].variableName, 'iconFrame');
});

test('GUI property bindings reject incompatible variable types', async () => {
    const {
        getWidgetPropertyBindingTargetValue,
        isWidgetPropertyBindingVariableCompatible
    } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    const widget = {
        opacity: 1,
        visible: true,
        backgroundColor: '#ffffff',
        colorTextureLayers: {
            backgroundColor: [{
                texturePath: 'textures/icons.png',
                spriteFrame: 2,
                spritePlayback: 'fixed',
                nineSliceBorders: [1, 2, 3, 4]
            }]
        }
    };
    const propertyBinding = (targetPath) => ({ targetKind: 'property', targetPath });
    const layerBinding = (targetPath) => ({
        targetKind: 'texture-layer',
        targetPath,
        textureBindingKey: 'backgroundColor',
        textureLayerIndex: 0
    });

    assert.equal(isWidgetPropertyBindingVariableCompatible(
        widget,
        propertyBinding('opacity'),
        { type: 'Float', value: 0.5 }
    ), true);
    assert.equal(isWidgetPropertyBindingVariableCompatible(
        widget,
        propertyBinding('opacity'),
        { type: 'String', value: '0.5' }
    ), false);
    assert.equal(isWidgetPropertyBindingVariableCompatible(
        widget,
        propertyBinding('visible'),
        { type: 'Boolean', value: false }
    ), true);
    assert.equal(isWidgetPropertyBindingVariableCompatible(
        widget,
        propertyBinding('backgroundColor'),
        { type: 'Color', value: '#ff0000' }
    ), true);
    assert.equal(isWidgetPropertyBindingVariableCompatible(
        widget,
        propertyBinding('backgroundColor'),
        { type: 'Int', value: 1 }
    ), false);
    assert.equal(isWidgetPropertyBindingVariableCompatible(
        widget,
        layerBinding('spriteFrame'),
        { type: 'Int', value: 7 }
    ), true);
    assert.equal(isWidgetPropertyBindingVariableCompatible(
        widget,
        layerBinding('loopPlayback'),
        { type: 'Float', value: 1 }
    ), false);
    assert.equal(getWidgetPropertyBindingTargetValue(
        widget,
        layerBinding('nineSliceBorders.2')
    ), 3);
});

test('GUI property bindings apply initially and react only to matching variable changes', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const sourceObject = {
        uuid: 'source-object',
        name: 'Source Object',
        vars: [{ name: 'frame', type: 'Int', value: 7 }]
    };
    const widget = {
        id: 'button-id',
        name: 'Button',
        vars: [{ name: 'accent', type: 'Color', value: '#ff2200' }],
        propertyBindings: [
            {
                targetKind: 'property',
                targetPath: 'opacity',
                sourceScope: 'global',
                variableName: 'uiOpacity'
            },
            {
                targetKind: 'property',
                targetPath: 'visible',
                sourceScope: 'global',
                variableName: 'uiOpacity'
            },
            {
                targetKind: 'property',
                targetPath: 'buttonStates.normal.backgroundColor',
                sourceScope: 'widget',
                sourceWidgetId: 'button-id',
                variableName: 'accent'
            },
            {
                targetKind: 'texture-layer',
                targetPath: 'spriteFrame',
                textureBindingKey: 'buttonStates.normal.backgroundColor',
                textureLayerIndex: 0,
                sourceScope: 'object',
                sourceObjectId: 'source-object',
                sourceObjectName: 'Source Object',
                variableName: 'frame'
            }
        ]
    };
    manager.asset = {
        interfaces: [{ id: 'hud', widgets: [widget] }]
    };
    manager.engine = {
        _getCurrentGlobalLogicVariables: () => [
            { name: 'uiOpacity', type: 'Float', value: 0.65 }
        ],
        logic: {
            _objects: {
                _resolveGameObject: (reference) => (
                    reference === sourceObject.uuid || reference === sourceObject.name ? sourceObject : null
                )
            }
        }
    };
    manager.propertyBindingsBySourceKey = new Map();
    const applied = [];
    manager.setWidgetValue = (widgetId, valueType, value) => {
        applied.push({ kind: 'value', widgetId, valueType, value });
        return true;
    };
    manager.setWidgetAppearance = (widgetId, targetPath, value) => {
        applied.push({ kind: 'property', widgetId, targetPath, value });
        return true;
    };
    manager.setWidgetVisible = (widgetId, value) => {
        applied.push({ kind: 'visible', widgetId, value });
        return true;
    };
    manager.setWidgetTextureLayerProperty = (
        widgetId,
        textureBindingKey,
        textureLayerIndex,
        targetPath,
        value
    ) => {
        applied.push({
            kind: 'texture-layer',
            widgetId,
            textureBindingKey,
            textureLayerIndex,
            targetPath,
            value
        });
        return true;
    };

    assert.equal(manager.rebuildPropertyBindingIndex(), 3);
    assert.equal(manager.applyAllPropertyBindings(), 3);
    assert.equal(applied.length, 3);
    assert.ok(applied.some((entry) => entry.kind === 'value' && entry.value === 0.65));
    assert.ok(applied.some((entry) => entry.kind === 'property' && entry.value === '#ff2200'));
    assert.ok(applied.some((entry) => entry.kind === 'texture-layer' && entry.value === 7));
    assert.equal(applied.some((entry) => entry.kind === 'visible'), false);

    applied.length = 0;
    assert.equal(manager.handleVariableChanged({
        scope: 'object',
        target: sourceObject,
        varName: 'frame',
        value: 12
    }), 1);
    assert.deepEqual(applied.map((entry) => entry.value), [12]);

    applied.length = 0;
    assert.equal(manager.handleVariableChanged({
        scope: 'object',
        target: sourceObject,
        varName: 'unrelated',
        value: 99
    }), 0);
    assert.equal(applied.length, 0);
});

test('GUI property binding editor and runtime use event-driven integration', async () => {
    const [logicRunner, guiManager, guiEditor, guiAsset] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/core/LogicRunner.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/GUIManager.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/ui/GUIEditorPanel.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/shared/GUIAsset.js'), 'utf8')
    ]);

    assert.match(logicRunner, /guiManager\.handleVariableChanged\(change\)/);
    assert.match(guiManager, /rebuildPropertyBindingIndex\(\)/);
    assert.match(guiManager, /handleVariableChanged\(change = \{\}\)/);
    assert.doesNotMatch(guiManager, /update\(\)[\s\S]{0,900}applyAllPropertyBindings/);
    assert.match(guiEditor, /label: currentBinding \? 'Edit Variable Binding\.\.\.' : 'Set Variable\.\.\.'/);
    assert.match(guiEditor, /createDetailsField\('Frame Index', spriteFrameInput, 'spriteFrame'\)/);
    assert.match(guiEditor, /createDetailsField\('Speed X', speedXInput, 'moveSpeedX'\)/);
    assert.match(guiEditor, /`nineSliceBorders\.\$\{borderIndex\}`/);
    assert.match(guiEditor, /onInspectorPropertyContextMenu\(event\)/);
    assert.match(guiEditor, /zIndex: '50000'/);
    assert.match(guiEditor, /renderWidgetPropertyBindingsInspector\(widget, body\)/);
    assert.match(guiEditor, /refreshEditorPropertyBindingPreview\(\)/);
    assert.match(guiEditor, /isWidgetPropertyBindingVariableCompatible\(widget, selectedDescriptor, variable\)/);
    assert.match(guiEditor, /applyEditorPropertyBindingValue\(/);
    assert.match(guiEditor, /No compatible variables\. This property expects/);
    assert.match(guiAsset, /propertyBindings: normalizeWidgetPropertyBindings\(raw\.propertyBindings\)/);
    assert.match(guiAsset, /isWidgetPropertyBindingVariableCompatible/);
});
