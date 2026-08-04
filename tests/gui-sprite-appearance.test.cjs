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

test('sprite layers and widget-specific tab labels are wired in editor and runtime', () => {
    const editorSource = fs.readFileSync(path.join(root, 'engine/editor/ui/GUIEditorPanel.js'), 'utf8');
    const runtimeSource = fs.readFileSync(path.join(root, 'engine/core/GUIManager.js'), 'utf8');

    assert.match(editorSource, /createWidgetInspectorTabs\(widget\.type\)/);
    assert.match(editorSource, /entry\.key === 'type' \? \{ \.\.\.entry, label: widgetTypeLabel \} : entry/);
    assert.doesNotMatch(editorSource, /renderSpriteAppearanceInspector\(widget, appearanceTab\)/);
    assert.match(editorSource, /createInspectorSectionCard\('Sprite', 'widget-sprite-settings'\)/);
    assert.match(editorSource, /this\.appendSpriteVisualControls\(widget, groupBody\)/);
    assert.doesNotMatch(editorSource, /Edit Sprite Layers/);
    assert.doesNotMatch(editorSource, /Texture, blend mode and sprite-sheet playback are configured independently/);
    assert.match(editorSource, /applyColorLayerBackground\(wrapper, widget, 'spriteLayers'/);
    assert.match(runtimeSource, /applyColorLayerBackground\(contentElement, widget, 'spriteLayers'/);
    assert.match(runtimeSource, /getSpriteSilhouetteFilter\(widget\)/);
});
