const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const ROOT = path.resolve(__dirname, '..');

function createPointerHarness() {
    const listeners = new Map();
    const element = {
        parentElement: { offsetWidth: 400, offsetHeight: 200, getBoundingClientRect: () => ({ width: 800, height: 400 }) },
        addEventListener(type, handler) {
            const handlers = listeners.get(type) || [];
            handlers.push(handler);
            listeners.set(type, handlers);
        },
        setPointerCapture() {},
        hasPointerCapture: () => false
    };
    const event = (type, target = element, extra = {}) => ({
        type,
        target,
        pointerId: 1,
        pointerType: 'mouse',
        button: 0,
        clientX: 100,
        clientY: 80,
        preventDefault() {},
        stopPropagation() {},
        stopImmediatePropagation() {},
        ...extra
    });
    element.closest = () => element;
    return { element, event, dispatch(type, value) { for (const handler of listeners.get(type) || []) handler(value); } };
}

test('Panel drag setting survives widget creation and sanitization', async () => {
    const { createWidget, sanitizeWidget } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    assert.equal(createWidget('panel').panelDraggable, false);
    assert.equal(createWidget('panel', { panelDraggable: true }).panelDraggable, true);
    assert.equal(sanitizeWidget({ type: 'panel', panelDraggable: true }).panelDraggable, true);
    assert.equal(sanitizeWidget({ type: 'panel' }).panelDraggable, false);
});

test('dragging a Panel moves it in GUI units and ignores children and scrollbar', async () => {
    const { attachPanelDragInteraction } = await loadEsmModuleFromRepo('engine/core/gui/PanelDragInteraction.js');
    const pointer = createPointerHarness();
    const moves = [];
    const record = {
        element: pointer.element,
        widget: { type: 'panel', panelDraggable: true },
        containerWidth: 400,
        containerHeight: 200,
        panelScrollRoot: { contains: (target) => target?.scrollbar === true }
    };
    const manager = {
        isWidgetRecordPointerInteractive: () => true,
        getWidgetRuntimeLayout: () => ({ offset: { x: 10, y: 20 }, localRect: { width: 100, height: 50 } }),
        applyWidgetOffsetAndSize: (_record, ...values) => moves.push(values)
    };
    attachPanelDragInteraction(manager, record);

    const child = { closest: () => ({ dataset: { widgetId: 'child' } }) };
    pointer.dispatch('pointerdown', pointer.event('pointerdown', child));
    pointer.dispatch('pointermove', pointer.event('pointermove', child, { clientX: 140, clientY: 120 }));
    assert.equal(moves.length, 0);

    const scrollbar = { scrollbar: true, closest: () => pointer.element };
    pointer.dispatch('pointerdown', pointer.event('pointerdown', scrollbar));
    pointer.dispatch('pointermove', pointer.event('pointermove', scrollbar, { clientX: 140, clientY: 120 }));
    assert.equal(moves.length, 0);

    pointer.dispatch('pointerdown', pointer.event('pointerdown'));
    pointer.dispatch('pointermove', pointer.event('pointermove', pointer.element, { clientX: 140, clientY: 120 }));
    assert.deepEqual(moves.at(-1), [30, 40, 100, 50]);
    pointer.dispatch('pointerup', pointer.event('pointerup', pointer.element, { clientX: 140, clientY: 120 }));
});

test('pointer-locked play can drag a Panel with its default scrollbar enabled', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const pointer = createPointerHarness();
    const events = [];
    const moves = [];
    const record = {
        element: pointer.element,
        widget: { id: 'panel', type: 'panel', panelDraggable: true, panelScrollbarSide: 'right' },
        interfaceId: 'hud',
        containerWidth: 400,
        containerHeight: 200,
        buttonPointersPressed: new Set()
    };
    const manager = Object.create(GUIManager.prototype);
    manager.activeHoldWidgets = new Map();
    manager.lockedPointerHoldKey = 'locked';
    manager.isPointerLockedToCanvas = () => true;
    manager.getWidgetRecordAtCursor = () => record;
    manager.getPointerInteractionRecord = (hit) => hit;
    manager.isWidgetRecordPointerInteractive = () => true;
    manager.getPanelScrollbarHit = () => null;
    manager.getLockedCursorClientPoint = () => manager.cursor;
    manager.getWidgetRuntimeLayout = () => ({ offset: { x: 10, y: 20 }, localRect: { width: 100, height: 50 } });
    manager.applyWidgetOffsetAndSize = (_record, ...values) => moves.push(values);
    manager.emitWidgetEvent = (_interfaceId, _widget, _record, state) => events.push(state);
    manager.startHoldEventLoop = () => {};
    manager.cursor = { x: 100, y: 80 };

    manager.handleLockedCanvasPointerDown(pointer.event('pointerdown'));
    assert.ok(manager.activeHoldWidgets.get('locked')?.drag);
    manager.cursor = { x: 140, y: 120 };
    manager.handleLockedCanvasPointerUp(pointer.event('pointerup'));
    assert.deepEqual(moves.at(-1), [30, 40, 100, 50]);
    assert.deepEqual(events, ['released']);
});

test('Panel drag belongs to Panel tab and Scrollbar belongs to Appearance', async () => {
    const source = await fs.readFile(path.join(ROOT, 'engine/editor/ui/GUIEditorPanel.js'), 'utf8');
    assert.match(source, /renderPanelWidgetInspector\(widget, typeTab\)/);
    const method = source.match(/    renderPanelWidgetInspector\([\s\S]*?\n    renderGridLayoutInspector\(/)?.[0] || '';
    assert.match(method, /typeContainer\.appendChild\(panelSection\.section\)/);
    assert.match(method, /createCheckboxField\('Drag and Drop', widget\.panelDraggable/);
    assert.doesNotMatch(method, /createInspectorSectionCard\('Appearance'/);
    const styleMethod = source.match(/    createScrollbarStyleInspectorBlock\([\s\S]*?\n    renderPanelWidgetInspector\(/)?.[0] || '';
    assert.match(styleMethod, /createInspectorSubgroup\('Scrollbar'/);
    assert.match(styleMethod, /styleBlock\.body\.appendChild\(this\.compactifyField\(this\.createSelectField\(\s*'Scrollbar'/);
    assert.match(source, /styleBody\.appendChild\(scrollbarStyleBlock\)/);
});
