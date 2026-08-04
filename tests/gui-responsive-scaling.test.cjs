const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('GUI responsive scaling stays proportional and preserves anchor pivots', async () => {
    const {
        getGUIResponsiveLayoutSpace,
        getWidgetLocalRectFromOffsetXY,
        resolveWidgetAnchorPreset
    } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    const space = getGUIResponsiveLayoutSpace(1000, 360, 1280, 720);

    assert.equal(space.scaleX, 0.5);
    assert.equal(space.scaleY, 0.5);
    assert.equal(space.layoutWidth, 2000);
    assert.equal(space.layoutHeight, 720);

    [
        'top-left', 'top-center', 'top-right',
        'center-left', 'center', 'center-right',
        'bottom-left', 'bottom-center', 'bottom-right'
    ].forEach((presetName) => {
        const preset = resolveWidgetAnchorPreset(presetName);
        const rect = getWidgetLocalRectFromOffsetXY(
            preset,
            space.layoutWidth,
            space.layoutHeight,
            0,
            0,
            200,
            80
        );
        const scaledPivotX = (rect.x + rect.width * preset.pivot[0]) * space.scaleX;
        const scaledPivotY = (rect.y + rect.height * preset.pivot[1]) * space.scaleY;
        assert.ok(Math.abs(scaledPivotX - (1000 * preset.anchor[0])) < 0.0001, presetName);
        assert.ok(Math.abs(scaledPivotY - (360 * preset.anchor[1])) < 0.0001, presetName);
        assert.equal(rect.width * space.scaleX, 100);
        assert.equal(rect.height * space.scaleY, 40);
    });
});

test('GUI version 1 constant-size assets migrate once to responsive scaling', async () => {
    const { sanitizeGUIAsset } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    const migrated = sanitizeGUIAsset({
        metadata: {
            version: 1,
            viewportWidth: 1280,
            viewportHeight: 720,
            viewportScaleMode: 'constant-pixel-size'
        },
        interfaces: []
    });
    const explicitConstant = sanitizeGUIAsset({
        metadata: {
            version: 2,
            viewportWidth: 1280,
            viewportHeight: 720,
            viewportScaleMode: 'constant-pixel-size'
        },
        interfaces: []
    });

    assert.equal(migrated.metadata.viewportScaleMode, 'scale-with-screen');
    assert.equal(explicitConstant.metadata.viewportScaleMode, 'constant-pixel-size');
});
