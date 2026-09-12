const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const root = path.resolve(__dirname, '..');

test('sprite appearance preserves layers and silhouette effects', async () => {
    const {
        createWidget,
        sanitizeWidget,
        getSpriteSilhouetteFilter,
        getWidgetColorTextureLayers
    } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    const sprite = sanitizeWidget(createWidget('sprite', {
        spriteOutlineColor: '#ff0000',
        spriteOutlineWidth: 2,
        spriteShadowColor: 'rgba(0,0,0,0.5)',
        spriteShadowX: 3,
        spriteShadowY: 4,
        spriteShadowBlur: 5,
        colorTextureLayers: {
            spriteLayers: [{
                sourceType: 'texture',
                texturePath: 'textures/gui/icon.png',
                blendMode: 'multiply'
            }]
        }
    }));

    assert.equal(getWidgetColorTextureLayers(sprite, 'spriteLayers').length, 1);
    assert.equal(sprite.spriteOutlineWidth, 2);
    assert.match(getSpriteSilhouetteFilter(sprite), /drop-shadow\(2px 0px 0 #ff0000\)/);
    assert.match(getSpriteSilhouetteFilter(sprite), /drop-shadow\(3px 4px 5px rgba\(0,0,0,0\.5\)\)/);
});

test('simple sprite texture override updates the widget without deleting its layers', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const layers = [{ texturePath: 'textures/gui/empty-slot.png' }];
    const runtime = { signature: 'old', elapsed: 7 };
    const target = {
        widget: {
            texturePath: '',
            colorTextureLayers: { spriteLayers: layers }
        }
    };
    let refreshCount = 0;

    manager.resolveSpriteWidgetControlTarget = () => target;
    manager.resolveAssetPath = (value) => value;
    manager.ensureSpriteWidgetRuntime = () => runtime;
    manager.refreshSpriteWidgetTarget = (receivedTarget) => {
        assert.equal(receivedTarget, target);
        refreshCount += 1;
        return true;
    };

    assert.equal(manager.setSpriteWidgetSimpleTexture('slot_head', 'textures/items/helmet.png'), true);
    assert.equal(target.widget.texturePath, 'textures/items/helmet.png');
    assert.equal(target.widget.colorTextureLayers.spriteLayers, layers);
    assert.equal(runtime.signature, '');
    assert.equal(runtime.elapsed, 0);

    assert.equal(manager.setSpriteWidgetSimpleTexture('slot_head', ''), true);
    assert.equal(target.widget.texturePath, '');
    assert.equal(target.widget.colorTextureLayers.spriteLayers, layers);
    assert.equal(refreshCount, 2);
});

test('sprite layers, simple texture precedence, and widget-specific tab labels are wired in editor and runtime', () => {
    const editorSource = fs.readFileSync(path.join(root, 'engine/editor/ui/GUIEditorPanel.js'), 'utf8');
    const runtimeSource = fs.readFileSync(path.join(root, 'engine/core/GUIManager.js'), 'utf8');
    const logicApiSource = fs.readFileSync(path.join(root, 'engine/core/api/LogicAPI.js'), 'utf8');
    const guiApiSource = fs.readFileSync(path.join(root, 'engine/core/api/GuiAPI.js'), 'utf8');
    const pythonStub = fs.readFileSync(path.join(root, 'Documentation/types/edge.pyi'), 'utf8');
    const javascriptStub = fs.readFileSync(path.join(root, 'Documentation/types/edge.d.ts'), 'utf8');

    assert.match(editorSource, /createWidgetInspectorTabs\(widget\.type\)/);
    assert.match(editorSource, /entry\.key === 'type' \? \{ \.\.\.entry, label: widgetTypeLabel \} : entry/);
    assert.doesNotMatch(editorSource, /renderSpriteAppearanceInspector\(widget, appearanceTab\)/);
    assert.match(editorSource, /createInspectorSectionCard\('Sprite', 'widget-sprite-settings'\)/);
    assert.match(editorSource, /this\.appendSpriteVisualControls\(widget, groupBody\)/);
    assert.match(editorSource, /createInspectorSubgroup\('Texture'/);
    assert.match(editorSource, /simpleTexturePicker\.firstElementChild\?\.remove\(\)/);
    assert.match(editorSource, /!simpleTexturePath && spriteLayers\.length > 0/);
    assert.doesNotMatch(editorSource, /Edit Sprite Layers/);
    assert.doesNotMatch(editorSource, /Texture, blend mode and sprite-sheet playback are configured independently/);
    assert.match(editorSource, /applyColorLayerBackground\(wrapper, widget, 'spriteLayers'/);
    assert.match(runtimeSource, /!simpleTexturePath && spriteLayers\.length > 0/);
    assert.match(runtimeSource, /applyColorLayerBackground\(contentElement, widget, 'spriteLayers'/);
    assert.match(runtimeSource, /getSpriteSilhouetteFilter\(widget\)/);
    assert.match(runtimeSource, /setSpriteWidgetSimpleTexture\(ref, texturePath = ''\)/);
    assert.match(logicApiSource, /setSpriteWidgetSimpleTexture\(ref, texturePath\)/);
    assert.match(guiApiSource, /'setSpriteWidgetSimpleTexture'/);
    assert.match(pythonStub, /def setSpriteWidgetSimpleTexture\(self, ref: EdgeWidgetRef, texturePath: str\)/);
    assert.match(javascriptStub, /setSpriteWidgetSimpleTexture\(ref: EdgeWidgetRef, texturePath: string\)/);
});
