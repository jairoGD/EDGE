const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

function createChildren(count) {
    return Array.from({ length: count }, (_, index) => ({
        id: `child-${index}`,
        width: 16,
        height: 16
    }));
}

function assertNear(actual, expected, message) {
    assert.ok(Math.abs(actual - expected) <= 1e-9, `${message}: expected ${expected}, received ${actual}`);
}

test('Grid Layout keeps horizontal and vertical spacing equal', async () => {
    const { getGridLayoutChildLocalRects } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    const children = createChildren(4);
    const rects = getGridLayoutChildLocalRects({
        gridConstraint: 'fixed-columns',
        gridConstraintCount: 2,
        gridStartAxis: 'horizontal',
        gridChildSizing: 'stretch',
        gridPadding: [0, 0, 0, 0],
        gridSpacing: [2, 2]
    }, children, 101, 99);

    const first = rects.get('child-0');
    const right = rects.get('child-1');
    const below = rects.get('child-2');
    assertNear(right.x - (first.x + first.width), 2, 'horizontal gap');
    assertNear(below.y - (first.y + first.height), 2, 'vertical gap');
});

test('Virtual Grid Layout slot geometry uses the same exact spacing', async () => {
    const { getGridLayoutChildLocalRects, normalizeVirtualGridLayoutSettings } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    const virtualWidget = {
        type: 'virtual-grid-layout',
        gridConstraint: 'fixed-columns',
        gridConstraintCount: 3,
        gridStartAxis: 'horizontal',
        gridChildSizing: 'stretch',
        gridPadding: [1, 1, 1, 1],
        gridSpacing: [2, 2],
        virtualItemCount: 100,
        virtualSlotCount: 6
    };
    const virtual = normalizeVirtualGridLayoutSettings(virtualWidget, virtualWidget);
    const children = createChildren(virtual.virtualSlotCount);
    const rects = getGridLayoutChildLocalRects(virtualWidget, children, 103, 69);

    const first = rects.get('child-0');
    const right = rects.get('child-1');
    const below = rects.get('child-3');
    assertNear(right.x - (first.x + first.width), 2, 'virtual horizontal gap');
    assertNear(below.y - (first.y + first.height), 2, 'virtual vertical gap');
});

test('Grid inspector preserves the live value of the opposite axis', async () => {
    const source = await fs.readFile(
        path.join(REPO_ROOT, 'engine/editor/ui/GUIEditorPanel.js'),
        'utf8'
    );

    assert.match(source, /typeof patchOrFactory === 'function'/);
    assert.match(source, /getWidgetOffsetXY,\s*normalizeGridLayoutSettings,\s*normalizeVirtualGridLayoutSettings,/);
    assert.match(source, /normalizeGridLayoutSettings\(liveWidget, liveWidget\)\.gridSpacing/);
    assert.match(source, /gridSpacing: \[Math\.max\(0, value\), current\[1\]\]/);
    assert.match(source, /gridSpacing: \[current\[0\], Math\.max\(0, value\)\]/);
    assert.match(source, /normalizeVirtualGridLayoutSettings\(liveWidget, liveWidget\)/);
    assert.doesNotMatch(source, /gridSpacing: \[Math\.max\(0, value\), gridSpacing\[1\]\]/);
    assert.doesNotMatch(source, /gridSpacing: \[gridSpacing\[0\], Math\.max\(0, value\)\]/);
});
