const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function transformPoint(rect, point, options = {}) {
    const pivotX = Number(options.pivotX ?? 0.5);
    const pivotY = Number(options.pivotY ?? 0.5);
    const scaleX = Number(options.scaleX ?? 1);
    const scaleY = Number(options.scaleY ?? 1);
    const radians = Number(options.rotation ?? 0) * (Math.PI / 180);
    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    const localX = (point.x - pivotX) * rect.width * scaleX;
    const localY = (point.y - pivotY) * rect.height * scaleY;
    return {
        x: rect.x + rect.width * pivotX + localX * cos - localY * sin,
        y: rect.y + rect.height * pivotY + localX * sin + localY * cos
    };
}

function assertPointNear(actual, expected) {
    assert.ok(Math.abs(actual.x - expected.x) < 1e-7, `expected x ${actual.x} near ${expected.x}`);
    assert.ok(Math.abs(actual.y - expected.y) < 1e-7, `expected y ${actual.y} near ${expected.y}`);
}

test('shift resize keeps the rotated opposite corner fixed', async () => {
    const { getWidgetResizeRectFromOpposite } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    const transform = { pivotX: 0.5, pivotY: 0.5, rotation: 90, scaleX: 1, scaleY: 1 };
    const startRect = { x: 100, y: 200, width: 100, height: 40 };
    const nextRect = getWidgetResizeRectFromOpposite({
        startX: startRect.x,
        startY: startRect.y,
        startWidth: startRect.width,
        startHeight: startRect.height,
        nextWidth: 140,
        nextHeight: 80,
        handle: 'se',
        ...transform
    });

    assertPointNear(
        transformPoint(nextRect, { x: 0, y: 0 }, transform),
        transformPoint(startRect, { x: 0, y: 0 }, transform)
    );
});

test('shift resize keeps a rotated opposite edge fixed with a custom pivot', async () => {
    const { getWidgetResizeRectFromOpposite } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    const transform = { pivotX: 0.2, pivotY: 0.75, rotation: 90, scaleX: 1.4, scaleY: 0.8 };
    const startRect = { x: 25, y: 60, width: 80, height: 120 };
    const nextRect = getWidgetResizeRectFromOpposite({
        startX: startRect.x,
        startY: startRect.y,
        startWidth: startRect.width,
        startHeight: startRect.height,
        nextWidth: 80,
        nextHeight: 170,
        handle: 'n',
        ...transform
    });

    assertPointNear(
        transformPoint(nextRect, { x: 0.5, y: 1 }, transform),
        transformPoint(startRect, { x: 0.5, y: 1 }, transform)
    );
});
