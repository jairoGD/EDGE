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
        spriteStartFrame: 0,
        spriteEndFrame: 7,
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
                    spriteFrame: 999,
                    spriteStartFrame: 999,
                    spriteEndFrame: -1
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
    assert.equal(layers[0].spriteStartFrame, 2);
    assert.equal(layers[0].spriteEndFrame, 2);
});

test('GUI color texture layers normalize position and rotation independently from movement', async () => {
    const { getWidgetColorTextureLayers } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    const layers = getWidgetColorTextureLayers({
        colorTextureLayers: {
            backgroundColor: [createSpriteLayer({
                positionX: 18.5,
                positionY: -7,
                rotation: 45,
                moveRotation: 90
            })]
        }
    }, 'backgroundColor');

    assert.equal(layers[0].positionX, 18.5);
    assert.equal(layers[0].positionY, -7);
    assert.equal(layers[0].rotation, 45);
    assert.equal(layers[0].moveRotation, 90);
});

test('GUI color texture layers normalize an invalid zero scale before mapping or rasterization', async () => {
    const {
        getWidgetColorTextureLayers,
        getWidgetColorTextureLayerStyle
    } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    const widget = {
        colorTextureLayers: {
            spriteLayers: [createSpriteLayer({
                animateTexture: false,
                scaleX: 0,
                scaleY: 0,
                texturePath: 'textures/gui/logo.png'
            })]
        }
    };

    const layers = getWidgetColorTextureLayers(widget, 'spriteLayers');
    const style = getWidgetColorTextureLayerStyle(
        widget,
        'spriteLayers',
        (texturePath) => texturePath,
        { width: 560, height: 526 }
    );

    assert.equal(layers[0].scaleX, 1);
    assert.equal(layers[0].scaleY, 1);
    assert.equal(style.backgroundSize, '100.000% 100.000%');
    assert.equal(style.backgroundPosition, 'center center');
});

test('GUI rotated texture layers expand to cover non-square widgets', async () => {
    const { getRotatedColorLayerCoverMetrics } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    const quarterTurn = getRotatedColorLayerCoverMetrics({ width: 100, height: 300 }, 90);
    const diagonalTurn = getRotatedColorLayerCoverMetrics({ width: 100, height: 300 }, 45);

    assert.ok(Math.abs(quarterTurn.width - 300) < 0.0001);
    assert.ok(Math.abs(quarterTurn.height - 100) < 0.0001);
    assert.ok(diagonalTurn.width > 282 && diagonalTurn.height > 282);
});

test('GUI moving texture rotation adds angular motion without replacing static layer rotation', async () => {
    const {
        getColorTextureLayerRotation,
        getRotatingColorLayerCoverMetrics
    } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');

    assert.equal(getColorTextureLayerRotation({
        rotation: 15,
        moveTexture: true,
        moveRotation: 30
    }, 2), 75);
    assert.equal(getColorTextureLayerRotation({
        rotation: 15,
        moveTexture: false,
        moveRotation: 30
    }, 2), 15);

    const cover = getRotatingColorLayerCoverMetrics({ width: 100, height: 300 });
    assert.ok(Math.abs(cover.width - Math.hypot(100, 300)) < 0.0001);
    assert.equal(cover.height, cover.width);
});

test('GUI moving texture scroll axes remain independent from angular speed', async () => {
    const { getWidgetColorTextureLayerStyle } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    const style = getWidgetColorTextureLayerStyle({
        colorTextureLayers: {
            backgroundColor: [createSpriteLayer({
                animateTexture: false,
                moveTexture: true,
                moveSpeedX: 10,
                moveSpeedY: 5,
                moveRotation: 90
            })]
        },
        __colorLayerTimeSeconds: 2
    }, 'backgroundColor', (texturePath) => texturePath, { width: 100, height: 50 });

    assert.equal(style.backgroundPosition, '20.000px 10.000px');
    assert.equal(style.animated, true);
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

test('GUI color texture sprite layers include the configured position offset', async () => {
    const { getWidgetColorTextureLayerStyle } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    const style = getWidgetColorTextureLayerStyle({
        colorTextureLayers: {
            backgroundColor: [createSpriteLayer({ positionX: 12, positionY: -4 })]
        }
    }, 'backgroundColor', (texturePath) => texturePath, { width: 100, height: 50 });

    assert.equal(style.backgroundPosition, '-88.000px -54.000px');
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

test('GUI color texture sprite layers loop inside the configured frame range', async () => {
    const { getWidgetColorTextureLayerStyle } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    const style = getWidgetColorTextureLayerStyle({
        colorTextureLayers: {
            backgroundColor: [
                createSpriteLayer({
                    spritePlayback: 'loop',
                    spriteFps: 2,
                    spriteStartFrame: 3,
                    spriteEndFrame: 5
                })
            ]
        },
        __colorLayerTimeSeconds: 1.25
    }, 'backgroundColor', (texturePath) => texturePath, { width: 100, height: 50 });

    assert.equal(style.backgroundPosition, '-100.000px -50.000px');
    assert.equal(style.animated, true);
});

test('GUI color texture layers render a solid RGB source', async () => {
    const {
        getWidgetColorTextureLayers,
        getWidgetColorTextureLayerStyle
    } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    const widget = {
        colorTextureLayers: {
            backgroundColor: [{
                sourceType: 'rgb',
                rgbColor: '#ff3366',
                opacity: 0.5,
                blendMode: 'multiply'
            }]
        }
    };
    const layers = getWidgetColorTextureLayers(widget, 'backgroundColor');
    const style = getWidgetColorTextureLayerStyle(widget, 'backgroundColor');

    assert.equal(layers[0].sourceType, 'rgb');
    assert.equal(layers[0].rgbColor, '#ff3366');
    assert.match(style.backgroundImage, /linear-gradient/);
    assert.match(style.backgroundImage, /#ff3366/);
    assert.equal(style.backgroundSize, '100% 100%');
    assert.equal(style.backgroundPosition, 'center center');
    assert.equal(style.backgroundRepeat, 'no-repeat');
    assert.equal(style.backgroundBlendMode, 'multiply');
});

test('GUI texture layer appearance copy includes every frame control', async () => {
    const {
        copyColorTextureLayerAppearance,
        pasteColorTextureLayerAppearance
    } = await loadEsmModuleFromRepo('engine/editor/gui/ColorTextureLayerAppearance.js');
    const copied = copyColorTextureLayerAppearance([
        createSpriteLayer({
            id: 'source-layer',
            texturePath: 'textures/gui/source.png',
            spriteFrame: 6,
            spriteStartFrame: 2,
            spriteEndFrame: 7
        })
    ]);

    assert.equal(copied[0].id, 'source-layer');
    assert.equal(copied[0].spriteFrame, 6);
    assert.equal(copied[0].spriteStartFrame, 2);
    assert.equal(copied[0].spriteEndFrame, 7);

    const pasted = pasteColorTextureLayerAppearance(copied, [{
        id: 'target-layer',
        spriteFrame: 1,
        spriteStartFrame: 3,
        spriteEndFrame: 4
    }]);
    assert.equal(pasted[0].id, 'source-layer');
    assert.equal(pasted[0].texturePath, 'textures/gui/source.png');
    assert.equal(pasted[0].spriteFrame, 6);
    assert.equal(pasted[0].spriteStartFrame, 2);
    assert.equal(pasted[0].spriteEndFrame, 7);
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
    assert.match(editorSource, /addTransformInput\('Position', 'X', 'positionX'/);
    assert.match(editorSource, /addTransformInput\('Rotation', 'Z', 'rotation'/);
    assert.match(editorSource, /Rotation \(deg\/s\)/);
    assert.match(editorSource, /Loop playback/);
    assert.match(editorSource, /Animation FPS/);
    assert.match(editorSource, /Frame Index/);
    assert.match(editorSource, /Start Frame/);
    assert.match(editorSource, /End Frame/);
    assert.match(editorSource, /Copy Appearance/);
    assert.match(editorSource, /Paste Appearance/);
    assert.match(editorSource, /Composite Preview/);
    assert.match(editorSource, /refreshColorLayerEditorCompositePreview\(\)/);
    assert.match(editorSource, /getWidgetComputedLocalRect/);
    assert.match(editorSource, /Use a solid RGB color layer/);
    assert.match(editorSource, /RGB Color/);
    assert.match(editorSource, /\{ trackAnimation: false \}/);
    assert.match(editorSource, /addEventListener\('contextmenu'/);
    assert.match(editorSource, /spriteColumns/);
    assert.match(editorSource, /spriteRows/);
    assert.match(runtimeSource, /resolveInterfaceSpriteTextureUrl/);
    assert.match(runtimeSource, /overflow: 'hidden'/);
    assert.match(runtimeSource, /getColorTextureLayerRotation/);
});
