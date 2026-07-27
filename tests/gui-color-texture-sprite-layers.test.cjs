const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const root = path.resolve(__dirname, '..');

function createSpriteLayer(overrides = {}) {
    return {
        id: 'sprite-layer',
        texturePath: 'textures/gui/icons.png',
        blendMode: 'color-dodge',
        animateTexture: true,
        spriteColumns: 4,
        spriteRows: 2,
        spritePlayback: 'fixed',
        spriteFps: 8,
        spriteFrame: 5,
        ...overrides
    };
}

test('GUI color texture layers normalize sprite sheet playback settings', async () => {
    const { getWidgetColorTextureLayers } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    const layers = getWidgetColorTextureLayers({
        colorTextureLayers: {
            backgroundColor: [
                createSpriteLayer({
                    spriteColumns: 0,
                    spriteRows: 3.8,
                    spritePlayback: 'invalid',
                    spriteFps: 999,
                    spriteFrame: 999
                })
            ]
        }
    }, 'backgroundColor');

    assert.equal(layers.length, 1);
    assert.equal(layers[0].animateTexture, true);
    assert.equal(layers[0].spriteColumns, 1);
    assert.equal(layers[0].spriteRows, 3);
    assert.equal(layers[0].spritePlayback, 'loop');
    assert.equal(layers[0].spriteFps, 240);
    assert.equal(layers[0].spriteFrame, 2);
});

test('GUI color texture sprite layers crop a fixed zero-based frame', async () => {
    const { getWidgetColorTextureLayerStyle } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    const style = getWidgetColorTextureLayerStyle({
        colorTextureLayers: {
            backgroundColor: [createSpriteLayer()]
        },
        __colorLayerTimeSeconds: 10
    }, 'backgroundColor', (texturePath) => texturePath, { width: 100, height: 50 });

    assert.equal(style.backgroundSize, '400.000px 100.000px');
    assert.equal(style.backgroundPosition, '-100.000px -50.000px');
    assert.equal(style.backgroundRepeat, 'no-repeat');
    assert.equal(style.backgroundBlendMode, 'color-dodge');
    assert.equal(style.animated, false);
});

test('GUI color texture sprite layers advance loop playback by FPS', async () => {
    const { getWidgetColorTextureLayerStyle } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    const style = getWidgetColorTextureLayerStyle({
        colorTextureLayers: {
            backgroundColor: [
                createSpriteLayer({
                    spritePlayback: 'loop',
                    spriteFps: 2
                })
            ]
        },
        __colorLayerTimeSeconds: 1.25
    }, 'backgroundColor', (texturePath) => texturePath, { width: 100, height: 50 });

    assert.equal(style.backgroundPosition, '-200.000px 0.000px');
    assert.equal(style.animated, true);
});

test('GUI color texture layer editor exposes sprite sheet controls', () => {
    const editorSource = fs.readFileSync(
        path.join(root, 'engine', 'editor', 'ui', 'GUIEditorPanel.js'),
        'utf8'
    );
    const runtimeSource = fs.readFileSync(
        path.join(root, 'engine', 'core', 'GUIManager.js'),
        'utf8'
    );

    assert.match(editorSource, /Animate texture/);
    assert.match(editorSource, /Loop playback/);
    assert.match(editorSource, /Animation FPS/);
    assert.match(editorSource, /Frame Index/);
    assert.match(editorSource, /spriteColumns/);
    assert.match(editorSource, /spriteRows/);
    assert.match(runtimeSource, /resolveInterfaceSpriteTextureUrl/);
});
