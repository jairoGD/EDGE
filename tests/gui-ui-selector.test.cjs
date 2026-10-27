const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const ROOT = path.resolve(__dirname, '..');

function record(id, x, y, type = 'button') {
    const contentElement = new EventTarget();
    contentElement.getBoundingClientRect = () => ({ left: x, top: y, width: 40, height: 40 });
    return {
        widget: { id, type, visible: true, enabled: true },
        interfaceId: 'hud',
        pointerHovered: false,
        physicalPointerHovered: false,
        contentElement,
        element: {
            style: {},
            parentElement: {
                offsetWidth: 400,
                offsetHeight: 300,
                getBoundingClientRect: () => ({ left: 0, top: 0, width: 400, height: 300 })
            },
            getBoundingClientRect: () => ({ left: x, top: y, width: 40, height: 40 })
        }
    };
}

test('UI Selector serializes target, mapped actions, and transition speed', async () => {
    const { createWidget, sanitizeWidget } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    const created = createWidget('ui-selector', {
        selectorTargetId: 'grid', selectorRightAction: 'UI Right', selectorConfirmAction: 'Confirm',
        selectorVerticalAxis: 'Vertical', selectorMoveSpeed: 8, texturePath: 'textures/selector.png'
    });
    assert.equal(created.name, 'UI Selector');
    assert.equal(created.interactive, false);
    assert.equal(created.selectorTargetId, 'grid');
    assert.equal(created.selectorRightAction, 'UI Right');
    assert.equal(created.selectorConfirmAction, 'Confirm');
    assert.equal(created.selectorVerticalAxis, 'Vertical');
    assert.equal(created.selectorMoveSpeed, 8);
    assert.equal(created.texturePath, 'textures/selector.png');
    assert.equal(sanitizeWidget(created).selectorTargetId, 'grid');
    assert.equal(sanitizeWidget(created).texturePath, 'textures/selector.png');
});

test('UI Selector navigates spatially, follows new mouse hover, and confirms the selected widget', async () => {
    const { updateUISelectors } = await loadEsmModuleFromRepo('engine/core/gui/UISelectorRuntime.js');
    const selector = record('selector', 0, 0, 'ui-selector');
    Object.assign(selector.widget, {
        selectorTargetId: 'grid', selectorRightAction: 'Right', selectorConfirmAction: 'Confirm', selectorMoveSpeed: 0
    });
    const grid = record('grid', 0, 0, 'grid-layout');
    const first = record('first', 0, 0);
    const second = record('second', 80, 0);
    const third = record('third', 0, 80);
    const records = new Map([selector, grid, first, second, third].map((entry) => [entry.widget.id, entry]));
    const fired = [];
    const moves = [];
    const pressed = new Set();
    const down = new Set();
    for (const child of [first, second, third]) {
        for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'click']) {
            child.contentElement.addEventListener(type, () => fired.push(`${child.widget.id}:${type}`));
        }
    }
    let vertical = 0;
    const manager = {
        engine: { isPlaying: true, input: {
            pressed: (name) => pressed.has(name), down: (name) => down.has(name), axis: () => vertical
        } },
        widgetRecordsById: records,
        getDirectWidgetChildrenFromAsset: () => [first.widget, second.widget, third.widget],
        isWidgetRecordPointerInteractive: () => true,
        getWidgetParent: () => null,
        getWidgetRuntimeLocalRectFromElement: (entry) => {
            const rect = entry.element.getBoundingClientRect();
            return { x: rect.left, y: rect.top, width: rect.width, height: rect.height };
        },
        getWidgetRuntimeLayout: () => ({ offset: { x: 0, y: 0 }, localRect: { x: 0, y: 0, width: 20, height: 20 } }),
        applyWidgetOffsetAndSize: (_entry, ...args) => moves.push(args),
        triggerButtonClickAnimation: () => {},
        applyWidgetStyles: () => {},
        emitWidgetEvent: (_interfaceId, widget, _entry, state) => fired.push(`${widget.id}:${state}`)
    };
    updateUISelectors(manager, 1 / 60);
    assert.equal(manager.uiSelectorStates.get('selector').selectedId, 'first');
    assert.deepEqual(moves.at(-1).slice(0, 2), [10, 10]);

    pressed.add('Right');
    updateUISelectors(manager, 1 / 60);
    assert.equal(manager.uiSelectorStates.get('selector').selectedId, 'second');
    pressed.clear();

    selector.widget.selectorVerticalAxis = 'Vertical';
    vertical = 1;
    updateUISelectors(manager, 1 / 60);
    assert.equal(manager.uiSelectorStates.get('selector').selectedId, 'third');
    vertical = 0;
    updateUISelectors(manager, 1 / 60);

    first.physicalPointerHovered = true;
    updateUISelectors(manager, 1 / 60);
    assert.equal(manager.uiSelectorStates.get('selector').selectedId, 'first');
    assert.equal(first.pointerHovered, true);
    assert.equal(first.buttonHovered, true);
    assert.equal(second.pointerHovered, false);
    down.add('Confirm');
    updateUISelectors(manager, 1 / 60);
    updateUISelectors(manager, 1 / 60);
    assert.deepEqual(fired, ['first:pointerdown', 'first:pointermove']);
    down.delete('Confirm');
    updateUISelectors(manager, 1 / 60);
    assert.deepEqual(fired, ['first:pointerdown', 'first:pointermove', 'first:pointerup', 'first:click']);
    assert.equal(third.pointerHovered, false);

    first.physicalPointerHovered = false;
    down.add('Confirm');
    updateUISelectors(manager, 1 / 60);
    pressed.add('Right');
    updateUISelectors(manager, 1 / 60);
    pressed.clear();
    assert.equal(manager.uiSelectorStates.get('selector').selectedId, 'second');
    assert.equal(first.pointerHovered, false);
    assert.equal(first.buttonHovered, false);
    assert.equal(second.pointerHovered, true);
    assert.equal(second.buttonHovered, true);
    assert.deepEqual(fired.slice(-2), ['first:pointerdown', 'first:pointercancel']);
    updateUISelectors(manager, 1 / 60);
    assert.equal(fired.some((event) => event === 'second:pointerdown'), false);
    down.delete('Confirm');
    updateUISelectors(manager, 1 / 60);
    down.add('Confirm');
    updateUISelectors(manager, 1 / 60);
    assert.equal(fired.at(-1), 'second:pointerdown');
    selector.widget.enabled = false;
    updateUISelectors(manager, 1 / 60);
    assert.equal(selector.element.style.display, '');
    assert.equal(second.pointerHovered, false);
    assert.equal(fired.at(-1), 'second:pointercancel');
    assert.equal(fired.includes('second:click'), false);
});

test('UI Selector cancels its virtual press and hover when its target changes', async () => {
    const { updateUISelectors } = await loadEsmModuleFromRepo('engine/core/gui/UISelectorRuntime.js');
    const selector = record('selector', 0, 0, 'ui-selector');
    Object.assign(selector.widget, { selectorTargetId: 'grid', selectorConfirmAction: 'Confirm' });
    const grid = record('grid', 0, 0, 'grid-layout');
    const child = record('child', 0, 0);
    const outside = record('outside', 80, 0);
    const events = [];
    for (const entry of [child, outside]) {
        for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'click']) {
            entry.contentElement.addEventListener(type, () => events.push(`${entry.widget.id}:${type}`));
        }
    }
    let confirming = true;
    const manager = {
        engine: { isPlaying: true, input: { pressed: () => false, down: () => confirming } },
        widgetRecordsById: new Map([selector, grid, child, outside].map((entry) => [entry.widget.id, entry])),
        getDirectWidgetChildrenFromAsset: () => [child.widget],
        isWidgetRecordPointerInteractive: () => true,
        getWidgetRuntimeLayout: () => null,
        applyWidgetStyles: () => {}
    };
    updateUISelectors(manager);
    assert.equal(child.pointerHovered, true);
    assert.equal(outside.pointerHovered, false);
    assert.deepEqual(events, ['child:pointerdown']);
    selector.widget.selectorTargetId = 'missing';
    confirming = false;
    updateUISelectors(manager);
    assert.equal(child.pointerHovered, false);
    assert.deepEqual(events, ['child:pointerdown', 'child:pointercancel']);
    selector.widget.enabled = false;
    updateUISelectors(manager);
    assert.equal(selector.element.style.display, '');
});

test('UI Selector converts a nested target’s global position into its own container space', async () => {
    const { getSelectorTargetLocalPosition, updateUISelectors } = await loadEsmModuleFromRepo('engine/core/gui/UISelectorRuntime.js');
    const selector = record('selector', 0, 0, 'ui-selector');
    selector.widget.selectorTargetId = 'grid';
    selector.widget.selectorMoveSpeed = 0;
    selector.element.parentElement = {
        offsetWidth: 400,
        offsetHeight: 300,
        getBoundingClientRect: () => ({ left: 100, top: 50, width: 800, height: 600 })
    };
    const nestedTarget = record('nested', 300, 250);
    const layout = { containerWidth: 400, containerHeight: 300, localRect: { x: 0, y: 0, width: 20, height: 20 } };
    assert.deepEqual(getSelectorTargetLocalPosition(selector, nestedTarget, layout), { x: 100, y: 100 });
    const grid = record('grid', 200, 150, 'grid-layout');
    const moves = [];
    updateUISelectors({
        engine: { isPlaying: true, input: { pressed: () => false } },
        widgetRecordsById: new Map([selector, grid, nestedTarget].map((entry) => [entry.widget.id, entry])),
        getDirectWidgetChildrenFromAsset: () => [nestedTarget.widget],
        isWidgetRecordPointerInteractive: () => true,
        getWidgetRuntimeLayout: () => ({ ...layout, offset: { x: 0, y: 0 } }),
        applyWidgetOffsetAndSize: (_record, ...values) => moves.push(values)
    }, 1 / 60);
    assert.deepEqual(moves[0].slice(0, 2), [100, 100]);
});

test('UI Selector appears in the editor with target and Game Controller action pickers', async () => {
    const source = await fs.readFile(path.join(ROOT, 'engine/editor/ui/GUIEditorPanel.js'), 'utf8');
    assert.match(source, /types: Object\.freeze\(\['directional-pad', 'gesture-pad', 'ui-selector'\]\)/);
    assert.match(source, /renderUISelectorInspector\(widget, typeTab\)/);
    assert.match(source, /getGCDataFromUI/);
    assert.match(source, /addAction\('Confirm', 'selectorConfirmAction'\)/);
    assert.match(source, /createSelectField\('Children Of'/);
});
