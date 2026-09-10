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

test('Grid inspector preserves the live value of the opposite axis', async () => {
    const source = await fs.readFile(
        path.join(REPO_ROOT, 'engine/editor/ui/GUIEditorPanel.js'),
        'utf8'
    );

    assert.match(source, /typeof patchOrFactory === 'function'/);
    assert.match(source, /getWidgetOffsetXY,\s*normalizeGridLayoutSettings,/);
    assert.match(source, /normalizeGridLayoutSettings\(liveWidget, liveWidget\)\.gridSpacing/);
    assert.match(source, /gridSpacing: \[Math\.max\(0, value\), current\[1\]\]/);
    assert.match(source, /gridSpacing: \[current\[0\], Math\.max\(0, value\)\]/);
    assert.doesNotMatch(source, /gridSpacing: \[Math\.max\(0, value\), gridSpacing\[1\]\]/);
    assert.doesNotMatch(source, /gridSpacing: \[gridSpacing\[0\], Math\.max\(0, value\)\]/);
});

test('Grid Layout can anchor contained children at the bottom without reversing their order', async () => {
    const { getGridLayoutChildLocalRects } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    const children = createChildren(3);
    const commonSettings = {
        gridConstraint: 'fixed-columns',
        gridConstraintCount: 1,
        gridStartAxis: 'horizontal',
        gridChildSizing: 'contain',
        gridContainWidth: 80,
        gridContainHeight: 20,
        gridPadding: [10, 10, 10, 10],
        gridSpacing: [0, 5]
    };
    const topRects = getGridLayoutChildLocalRects({
        ...commonSettings,
        gridStartCorner: 'top-left'
    }, children, 100, 100);
    const bottomRects = getGridLayoutChildLocalRects({
        ...commonSettings,
        gridStartCorner: 'bottom-left'
    }, children, 100, 100);

    assert.deepEqual(
        children.map((child) => topRects.get(child.id).y),
        [10, 35, 60],
        'top-to-bottom should begin at the top padding'
    );
    assert.deepEqual(
        children.map((child) => bottomRects.get(child.id).y),
        [20, 45, 70],
        'bottom-to-top should preserve child order inside the bottom-aligned block'
    );
    assertNear(bottomRects.get('child-2').y + bottomRects.get('child-2').height, 90, 'bottom edge');
});

test('Grid inspector exposes only top-to-bottom and bottom-to-top', async () => {
    const source = await fs.readFile(
        path.join(REPO_ROOT, 'engine/editor/ui/GUIEditorPanel.js'),
        'utf8'
    );

    assert.match(source, /const GRID_LAYOUT_DIRECTION_OPTIONS = \[/);
    assert.match(source, /value: 'top-to-bottom', label: 'Top to Bottom'/);
    assert.match(source, /value: 'bottom-to-top', label: 'Bottom to Top'/);
    assert.match(source, /'Direction',\s*gridDirection,\s*GRID_LAYOUT_DIRECTION_OPTIONS/);
    assert.match(source, /gridStartAxis: 'horizontal'/);
    assert.match(source, /value === 'bottom-to-top' \? 'bottom-left' : 'top-left'/);
    assert.doesNotMatch(source, /Top Right:|Bottom Right:|then Right|then Left/);
});

test('runtime relayout preserves Grid Layout scroll position', async () => {
    const source = await fs.readFile(
        path.join(REPO_ROOT, 'engine/core/GUIManager.js'),
        'utf8'
    );
    const renderBlock = source.match(/    render\(\) \{[\s\S]*?\n    schedulePanelScrollbarSync/)?.[0] || '';

    assert.match(source, /captureWidgetScrollPositions\(\)/);
    assert.match(source, /getRenderScrollPositions\(\)/);
    assert.match(source, /queueMicrotask\(release\)/);
    assert.match(source, /restoreWidgetScrollPositions\(positions\)/);
    assert.match(source, /viewport\.scrollLeft = Math\.max\(0, Number\(position\?\.x\) \|\| 0\)/);
    assert.match(source, /viewport\.scrollTop = Math\.max\(0, Number\(position\?\.y\) \|\| 0\)/);
    assert.ok(
        renderBlock.indexOf('getRenderScrollPositions()') < renderBlock.indexOf("this.viewportFrame.innerHTML = ''"),
        'scroll must be captured before the DOM is rebuilt'
    );
    assert.ok(
        renderBlock.indexOf('restoreWidgetScrollPositions(preservedScrollPositions)') > renderBlock.indexOf('interfaces.forEach'),
        'scroll must be restored after the widgets are rendered'
    );

    const helperMethods = source.match(
        /    captureWidgetScrollPositions\(\) \{[\s\S]*?\n    render\(\) \{/
    )?.[0].replace(/\n    render\(\) \{$/, '') || '';
    const TestManager = new Function(`return class TestManager {\n${helperMethods}\n}`)();
    const manager = new TestManager();
    manager.widgetRecordsById = new Map([
        ['inventory-grid', { panelScrollViewport: { scrollLeft: 4, scrollTop: 138 } }]
    ]);
    const positions = manager.captureWidgetScrollPositions();
    const replacementViewport = { scrollLeft: 0, scrollTop: 0 };
    manager.widgetRecordsById = new Map([
        ['inventory-grid', { panelScrollViewport: replacementViewport }]
    ]);
    manager.restoreWidgetScrollPositions(positions);

    assert.deepEqual(replacementViewport, { scrollLeft: 4, scrollTop: 138 });
});

test('runtime keeps the original Grid Layout scroll through a synchronous rebuild burst', async () => {
    const source = await fs.readFile(
        path.join(REPO_ROOT, 'engine/core/GUIManager.js'),
        'utf8'
    );
    const helperMethods = source.match(
        /    captureWidgetScrollPositions\(\) \{[\s\S]*?\n    render\(\) \{/
    )?.[0].replace(/\n    render\(\) \{$/, '') || '';
    const TestManager = new Function(`return class TestManager {\n${helperMethods}\n}`)();
    const manager = new TestManager();
    manager.renderScrollPositions = null;
    manager.renderScrollReleaseScheduled = false;
    manager.widgetRecordsById = new Map([
        ['inventory-grid', {
            widget: { id: 'inventory-grid' },
            panelScrollViewport: { scrollLeft: 0, scrollTop: 138 }
        }]
    ]);

    const firstSnapshot = manager.getRenderScrollPositions();
    manager.widgetRecordsById = new Map([
        ['inventory-grid', {
            widget: { id: 'inventory-grid' },
            panelScrollViewport: { scrollLeft: 0, scrollTop: 0 }
        }]
    ]);
    const rebuildSnapshot = manager.getRenderScrollPositions();

    assert.equal(rebuildSnapshot, firstSnapshot);
    assert.equal(rebuildSnapshot.get('inventory-grid').y, 138);
});

test('scrollWidgetToChild converts screen-space distance into scaled layout scroll units', async () => {
    const source = await fs.readFile(
        path.join(REPO_ROOT, 'engine/core/GUIManager.js'),
        'utf8'
    );
    const methodStart = source.indexOf('    scrollWidgetToChild(ref, childRef, options = {}) {');
    const methodEnd = source.indexOf('\n    getVisibleChildRange(ref)', methodStart);
    const method = methodStart >= 0 && methodEnd > methodStart
        ? source.slice(methodStart, methodEnd)
        : '';
    assert.ok(method, 'scrollWidgetToChild method should be extractable');

    const TestManager = new Function(`return class TestManager {\n${method}\n}`)();
    const manager = new TestManager();
    const viewport = {
        clientWidth: 450,
        clientHeight: 259,
        scrollLeft: 0,
        scrollTop: 0,
        getBoundingClientRect: () => ({
            left: 229.5,
            top: 100,
            right: 454.5,
            bottom: 229.5,
            width: 225,
            height: 129.5
        })
    };
    const childRecord = {
        element: {
            getBoundingClientRect: () => ({
                left: 233.5,
                top: 478,
                right: 453.5,
                bottom: 508,
                width: 220,
                height: 30
            })
        }
    };
    manager.resolveScrollableWidgetRecord = () => ({ panelScrollViewport: viewport });
    manager.resolveWidgetRecord = () => childRecord;
    manager.setWidgetScroll = (_ref, position) => {
        viewport.scrollLeft = position.x;
        viewport.scrollTop = position.y;
        return true;
    };

    assert.equal(manager.scrollWidgetToChild('shop-grid', 'last-slot'), true);
    assert.equal(viewport.scrollTop, 557);
});
