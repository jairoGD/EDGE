const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('GUI over state reflects the current widget hover state continuously', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const widget = { id: 'btn_hover', enabled: true };
    const record = { widget, buttonHovered: true, contentElement: null };
    manager.widgetEventsById = new Map();
    manager.resolveWidgetHierarchyTarget = () => ({ widget, record });
    manager.resolveWidgetRecord = () => record;

    assert.equal(manager.hasWidgetEvent('btn_hover', 'over'), true);
    record.buttonHovered = false;
    assert.equal(manager.hasWidgetEvent('btn_hover', 'over'), false);
});

test('GUI hover resolves self from an isolated widget script host', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const widget = { id: 'btn_hover', enabled: true };
    const record = { widget, buttonHovered: true, contentElement: null };
    manager.widgetRecordsById = new Map([[widget.id, record]]);
    manager.widgetRecordsByLogicName = new Map();

    const widgetScriptSelf = { _widgetId: widget.id, _widget: widget };
    assert.equal(manager.isWidgetHovered(widgetScriptSelf), true);
    assert.equal(manager.hasWidgetEvent(widgetScriptSelf, 'over'), true);
});

test('GUI button hover polling uses event-backed state without querying CSS', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    let cssHoverQueries = 0;
    const widget = { id: 'btn_hover', type: 'button', enabled: true };
    const record = {
        widget,
        buttonHovered: false,
        contentElement: {
            matches() {
                cssHoverQueries += 1;
                return false;
            }
        }
    };
    manager.resolveWidgetRecord = () => record;

    assert.equal(manager.isWidgetHovered(widget), false);
    assert.equal(cssHoverQueries, 0);
});

test('GUI Sprite hover and click are tracked on the wrapper, including child-covered areas', async () => {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/GUIManager.js'), 'utf8');

    assert.match(source, /wrapper\.addEventListener\('pointerenter',[\s\S]*?record\.physicalPointerHovered = this\.isWidgetPointerInteractive\(widget\)/);
    assert.match(source, /wrapper\.addEventListener\('pointerleave',[\s\S]*?record\.physicalPointerHovered = false/);
    assert.match(source, /record\.pointerHovered = !!record\.uiSelectorHoverOwners\?\.size/);
    assert.match(source, /if \(widget\.type === 'sprite'\) \{[\s\S]*?wrapper\.addEventListener\('click',[\s\S]*?emitWidgetEvent\(guiInterface\.id, widget, record, 'click'\)/);

    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const widget = { id: 'inventory_slot', type: 'sprite', enabled: true, interactive: true, xray: false };
    const record = { widget, pointerHovered: true, contentElement: null };
    manager.resolveWidgetRecord = () => record;

    assert.equal(manager.isWidgetHovered(widget), true);
    widget.interactive = false;
    assert.equal(manager.isWidgetHovered(widget), false);
});

test('interactive GUI Panels emit click and released through child-covered areas', async () => {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/GUIManager.js'), 'utf8');
    const panelBlock = source.match(
        /if \(widget\.type === 'panel'\) \{[\s\S]*?\n        \}/
    )?.[0] || '';

    assert.match(panelBlock, /wrapper\.addEventListener\('click'/);
    assert.match(panelBlock, /emitWidgetEvent\(guiInterface\.id, widget, record, 'click'\)/);
    assert.match(panelBlock, /emitWidgetEvent\(guiInterface\.id, widget, record, 'released'\)/);
    assert.match(panelBlock, /\{ capture: true \}/);
});

test('GUI locked cursor resolves a child widget to its interactive Sprite slot', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const slot = { id: 'slot', type: 'sprite', enabled: true, interactive: true, xray: false, parentId: '' };
    const label = { id: 'amount', type: 'label', enabled: true, interactive: true, xray: false, parentId: slot.id };
    const slotRecord = {
        interfaceId: 'inventory',
        widget: slot,
        pointerHovered: false,
        buttonHovered: false,
        buttonPointersPressed: new Set()
    };
    const labelRecord = { widget: label, pointerHovered: false, buttonHovered: false };
    manager.widgetRecordsById = new Map([[slot.id, slotRecord], [label.id, labelRecord]]);
    manager.isPointerLockedToCanvas = () => true;
    manager.getWidgetRecordAtCursor = () => labelRecord;
    manager.applyWidgetStyles = () => {};

    assert.equal(manager.getPointerInteractionRecord(labelRecord), slotRecord);
    manager.syncLockedPointerHoverState();
    assert.equal(slotRecord.pointerHovered, true);
    assert.equal(labelRecord.pointerHovered, true);
    assert.equal(manager.isWidgetHovered(slot), true);

    const emitted = [];
    manager.activeHoldWidgets = new Map();
    manager.lockedPointerHoldKey = '__locked_pointer__';
    manager.startHoldEventLoop = () => {};
    manager.emitWidgetEvent = (_interfaceId, _widget, _record, state) => emitted.push(state);
    const pointerEvent = { preventDefault() {}, stopPropagation() {} };
    manager.handleLockedCanvasPointerDown(pointerEvent);
    assert.equal(manager.activeHoldWidgets.get(manager.lockedPointerHoldKey)?.kind, 'sprite');
    manager.handleLockedCanvasPointerUp(pointerEvent);
    assert.deepEqual(emitted, ['click', 'released']);
});

test('GUI Panels remain clickable while the game cursor is pointer-locked', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const slot = { id: 'shop_slot', type: 'panel', enabled: true, interactive: true, xray: false, parentId: '' };
    const label = { id: 'shop_name', type: 'label', enabled: true, interactive: true, xray: false, parentId: slot.id };
    const slotRecord = {
        interfaceId: 'shop',
        widget: slot,
        pointerHovered: false,
        buttonPointersPressed: new Set()
    };
    const labelRecord = { interfaceId: 'shop', widget: label, pointerHovered: false };
    manager.widgetRecordsById = new Map([[slot.id, slotRecord], [label.id, labelRecord]]);
    manager.isPointerLockedToCanvas = () => true;
    manager.getWidgetRecordAtCursor = () => labelRecord;
    manager.applyWidgetStyles = () => {};

    assert.equal(manager.getPointerInteractionRecord(labelRecord), slotRecord);

    const emitted = [];
    manager.activeHoldWidgets = new Map();
    manager.lockedPointerHoldKey = '__locked_pointer__';
    manager.startHoldEventLoop = () => {};
    manager.emitWidgetEvent = (_interfaceId, _widget, _record, state) => emitted.push(state);
    const pointerEvent = { preventDefault() {}, stopPropagation() {} };
    manager.handleLockedCanvasPointerDown(pointerEvent);
    assert.equal(manager.activeHoldWidgets.get(manager.lockedPointerHoldKey)?.kind, 'panel');
    manager.handleLockedCanvasPointerUp(pointerEvent);
    assert.deepEqual(emitted, ['click', 'released']);
});

test('GUI over state is exposed in JavaScript and Python autocomplete and docs', async () => {
    const [javascriptStub, pythonStub, pythonDocs, javascriptDocs] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/python/gui.md'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/scripting/api-gui.md'), 'utf8')
    ]);

    assert.match(javascriptStub, /'released' \| 'over'/);
    assert.match(pythonStub, /'released', 'over'/);
    assert.match(pythonDocs, /widgetClicked\("btn_confirm", "over"\)/);
    assert.match(javascriptDocs, /widgetClicked\('btn_confirm', 'over'\)/);
});
