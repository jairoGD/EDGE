const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function element() {
    return {
        style: {}, dataset: {}, children: [],
        clientWidth: 200, clientHeight: 200, scrollWidth: 400, scrollHeight: 400,
        getBoundingClientRect() { return { left: 0, top: 0, width: 200, height: 200 }; },
        classList: { add() {} },
        appendChild(child) { this.children.push(child); return child; },
        addEventListener() {}
    };
}

async function withManager(run) {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const { createWidget } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    const manager = Object.create(GUIManager.prototype);
    manager.widgetRecordsById = new Map();
    manager.widgetRecordsByLogicName = new Map();
    manager.pendingScrollbarSyncRecords = [];
    for (const field of ['animatedColorLayerRecords', 'animatedButtonRecords',
        'animatedSwitchSpriteRecords', 'animatedSpriteWidgetRecords', 'animatedDefaultButtonScaleRecords']) {
        manager[field] = new Set();
    }
    // Only visual rendering is stubbed. The real render, style, pointer-policy,
    // scrollbar setup and position-update paths run in their production order.
    manager.applyWidgetElementTransform = () => {};
    manager.applyWidgetTypography = () => {};
    manager.applyColorLayerBackground = () => {};
    manager.applyPanelScrollbarBinding = () => {};
    const previous = global.document;
    global.document = { createElement: element };
    try { await run(manager, createWidget); }
    finally {
        if (previous === undefined) delete global.document;
        else global.document = previous;
    }
}

function assertPointerPolicy(record, expected) {
    for (const field of ['element', 'contentElement', 'panelScrollViewport', 'panelScrollContent']) {
        assert.equal(record[field].style.pointerEvents, expected, `${field} must stay ${expected}`);
    }
}

for (const type of ['panel', 'grid-layout']) {
    for (const [name, flags, inherited, expected] of [
        ['Xray overlay', { xray: true }, true, 'none'],
        ['non-interactive cursor', { interactive: false }, true, 'none'],
        ['disabled widget', { enabled: false }, true, 'none'],
        ['blocked parent', {}, false, 'none'],
        ['interactive widget without Xray', {}, true, 'auto']
    ]) {
        test(`${type}: ${name} keeps its pointer policy after creation, movement and reopening`, async () => {
            await withManager((manager, createWidget) => {
                const widget = createWidget(type, {
                    id: 'cursor', enabled: true, interactive: true, xray: false,
                    visible: true, panelScrollbarSide: 'none', ...flags
                });
                const ui = { id: 'inventory', widgets: [widget] };
                for (let opening = 0; opening < 3; opening += 1) {
                    manager.renderWidget(ui, widget, 800, 600, null, inherited);
                    const record = manager.widgetRecordsById.get(widget.id);
                    assertPointerPolicy(record, expected);
                    const layout = manager.getWidgetRuntimeLayout(record);
                    // Reopening on the same option must work without movement.
                    manager.applyWidgetOffsetAndSize(record, layout.offset.x, layout.offset.y,
                        layout.localRect.width, layout.localRect.height);
                    assertPointerPolicy(record, expected);
                    manager.applyWidgetOffsetAndSize(record, layout.offset.x, layout.offset.y + 40,
                        layout.localRect.width, layout.localRect.height);
                    assertPointerPolicy(record, expected);
                }
            });
        });
    }
}

test('Xray on/off changes the pointer policy of an interactive Panel at creation', async () => {
    await withManager((manager, createWidget) => {
        const widget = createWidget('panel', {
            id: 'overlay', enabled: true, interactive: true, panelScrollbarSide: 'none'
        });
        const ui = { id: 'inventory', widgets: [widget] };
        for (const xray of [false, true, false, true]) {
            widget.xray = xray;
            manager.renderWidget(ui, widget, 800, 600);
            assertPointerPolicy(manager.widgetRecordsById.get(widget.id), xray ? 'none' : 'auto');
        }
    });
});

test('nested scrollbars cannot intercept clicks through an Xray ancestor after delayed sync', async () => {
    await withManager((manager, createWidget) => {
        const parent = createWidget('panel', { id: 'parent', xray: true, visible: true });
        const child = createWidget('panel', {
            id: 'child', parentId: parent.id, enabled: true, interactive: true,
            xray: false, visible: true, panelScrollbarSide: 'right'
        });
        const grandchild = createWidget('panel', {
            id: 'grandchild', parentId: child.id, enabled: true, interactive: true,
            xray: false, visible: true, panelScrollbarSide: 'right'
        });
        const ui = { id: 'inventory', widgets: [parent, child, grandchild] };
        manager.renderWidget(ui, parent, 800, 600);
        for (const widget of [child, grandchild]) {
            const record = manager.widgetRecordsById.get(widget.id);
            manager.applyPanelScrollbarVisualStyle(record);
            assert.equal(record.panelScrollRoot.style.pointerEvents, 'none');
            assert.equal(record.panelScrollThumb.style.pointerEvents, 'none');
        }
    });
});

test('a scrollable child ignores wheel input while its parent is non-interactive', async () => {
    await withManager((manager, createWidget) => {
        const parent = createWidget('panel', {
            id: 'shop-board', enabled: true, interactive: false, visible: true
        });
        const grid = createWidget('grid-layout', {
            id: 'shop-grid', parentId: parent.id, enabled: true, interactive: true,
            visible: true, panelScrollbarSide: 'right'
        });
        const ui = { id: 'shop', widgets: [parent, grid] };
        manager.renderWidget(ui, parent, 800, 600);

        const record = manager.widgetRecordsById.get(grid.id);
        assert.equal(record.inheritedPointerInteractive, false);
        assert.equal(manager.isScrollableRecordAtPoint(record, 50, 50), false);
        assert.deepEqual(manager.getScrollableWidgetRecordsFromWheelEvent({
            target: null, clientX: 50, clientY: 50, deltaY: 40
        }), []);
        assert.equal(manager.applyWheelToScrollableRecord(record, { deltaY: 40 }), false);
    });
});
