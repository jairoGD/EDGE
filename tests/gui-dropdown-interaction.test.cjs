const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function createEventState(manager) {
    manager.widgetEventsById = new Map();
    manager.lastWidgetEventById = new Map();
    manager.lastWidgetEvent = null;
}

test('Dropdown dispatches a nested option click before selecting it and closing', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const dropdown = { id: 'dropdown-actions', type: 'dropdown', enabled: true, activeOptionIndex: -1 };
    const optionLayout = {
        id: 'option-layout', parentId: dropdown.id, type: 'grid-layout', enabled: true, name: 'Actions'
    };
    const option = {
        id: 'option-idle', parentId: optionLayout.id, type: 'button', enabled: true, logicName: 'idle'
    };
    const dropdownRecord = { widget: dropdown, dropdownOptionChildren: [optionLayout] };
    const optionRecord = { widget: option };
    manager.asset = {
        interfaces: [{ id: 'game', name: 'Game', visible: true, widgets: [dropdown, optionLayout, option] }]
    };
    manager.widgetRecordsById = new Map([
        [dropdown.id, dropdownRecord],
        [optionLayout.id, { widget: optionLayout }],
        [option.id, optionRecord]
    ]);
    createEventState(manager);
    manager.expandedPopupWidgetId = dropdown.id;
    manager.createWidgetRef = () => ({ id: option.id });
    let renderCount = 0;
    manager.render = () => { renderCount += 1; };
    let refreshCount = 0;
    manager.refreshDropdownPresentation = () => { refreshCount += 1; };
    let dispatchedEvent = null;
    manager.engine = {
        triggerGUIEvent(event) {
            assert.equal(manager.expandedPopupWidgetId, dropdown.id);
            assert.equal(renderCount, 0);
            dispatchedEvent = event;
        }
    };

    manager.emitWidgetEvent('game', option, optionRecord, 'click');

    assert.equal(dropdown.activeOptionIndex, 0);
    assert.equal(dispatchedEvent.widgetId, option.id);
    assert.equal(manager.hasWidgetEvent(option.id, 'click'), true);
    assert.equal(manager.expandedPopupWidgetId, null);
    assert.equal(renderCount, 0);
    assert.equal(refreshCount, 1);
});

test('Popover dispatches descendant clicks without selecting or closing', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const popover = { id: 'popover-actions', type: 'popover', enabled: true, text: 'Actions' };
    const child = { id: 'action-button', parentId: popover.id, type: 'button', enabled: true };
    const childRecord = { widget: child };
    manager.asset = {
        interfaces: [{ id: 'game', name: 'Game', visible: true, widgets: [popover, child] }]
    };
    manager.widgetRecordsById = new Map([
        [popover.id, { widget: popover, popupChildren: [child] }],
        [child.id, childRecord]
    ]);
    createEventState(manager);
    manager.expandedPopupWidgetId = popover.id;
    manager.createWidgetRef = () => ({ id: child.id });
    let renderCount = 0;
    manager.render = () => { renderCount += 1; };
    let dispatched = false;
    manager.engine = { triggerGUIEvent() { dispatched = true; } };

    manager.emitWidgetEvent('game', child, childRecord, 'click');

    assert.equal(dispatched, true);
    assert.equal(Object.hasOwn(popover, 'activeOptionIndex'), false);
    assert.equal(manager.expandedPopupWidgetId, popover.id);
    assert.equal(renderCount, 0);
});

test('Popup stays expanded when a locked virtual cursor presses a nested child', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const popover = { id: 'popover-actions', type: 'popover', enabled: true };
    const child = { id: 'child', parentId: popover.id, type: 'button', enabled: true };
    const childRecord = { widget: child };
    manager.asset = {
        interfaces: [{ id: 'game', name: 'Game', visible: true, widgets: [popover, child] }]
    };
    manager.widgetRecordsById = new Map([
        [popover.id, { widget: popover, popupChildren: [child] }],
        [child.id, childRecord]
    ]);
    manager.expandedPopupWidgetId = popover.id;
    manager.isPointerLockedToCanvas = () => true;
    manager.getWidgetRecordAtCursor = () => childRecord;
    manager.viewportFrame = null;
    let renderCount = 0;
    manager.render = () => { renderCount += 1; };

    manager.handlePointerDown({ target: null });

    assert.equal(manager.expandedPopupWidgetId, popover.id);
    assert.equal(renderCount, 0);
});

test('Expanded Popover toggles closed when its header is pressed again', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const popover = { id: 'popover-actions', type: 'popover', enabled: true };
    const popoverRecord = { interfaceId: 'game', widget: popover };
    manager.asset = {
        interfaces: [{ id: 'game', name: 'Game', visible: true, widgets: [popover] }]
    };
    manager.widgetRecordsById = new Map([[popover.id, popoverRecord]]);
    createEventState(manager);
    manager.expandedPopupWidgetId = popover.id;
    manager.isPointerLockedToCanvas = () => true;
    manager.getWidgetRecordAtCursor = () => popoverRecord;
    manager.createWidgetRef = () => ({ id: popover.id });
    manager.engine = { triggerGUIEvent() {} };
    let renderCount = 0;
    manager.render = () => { renderCount += 1; };

    manager.handleLockedCanvasPointerDown({ preventDefault() {}, stopPropagation() {} });

    assert.equal(manager.expandedPopupWidgetId, null);
    assert.equal(renderCount, 1);
});

test('Expanded Dropdown toggles closed when its header is pressed', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const dropdown = { id: 'dropdown-actions', type: 'dropdown', enabled: true };
    const dropdownRecord = { interfaceId: 'game', widget: dropdown };
    manager.asset = {
        interfaces: [{ id: 'game', name: 'Game', visible: true, widgets: [dropdown] }]
    };
    manager.widgetRecordsById = new Map([[dropdown.id, dropdownRecord]]);
    createEventState(manager);
    manager.expandedPopupWidgetId = dropdown.id;
    manager.isPointerLockedToCanvas = () => true;
    manager.getWidgetRecordAtCursor = () => dropdownRecord;
    manager.createWidgetRef = () => ({ id: dropdown.id });
    manager.engine = { triggerGUIEvent() {} };
    let renderCount = 0;
    manager.render = () => { renderCount += 1; };
    let refreshCount = 0;
    manager.refreshDropdownPresentation = () => { refreshCount += 1; };

    manager.handleLockedCanvasPointerDown({ preventDefault() {}, stopPropagation() {} });

    assert.equal(manager.expandedPopupWidgetId, null);
    assert.equal(renderCount, 0);
    assert.equal(refreshCount, 1);
});

test('Expanded popup closes when the pointer presses outside it', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    manager.widgetRecordsById = new Map();
    manager.expandedPopupWidgetId = 'popover-actions';
    manager.asset = {
        interfaces: [{
            id: 'game',
            visible: true,
            widgets: [{ id: 'popover-actions', type: 'popover', enabled: true }]
        }]
    };
    manager.isPointerLockedToCanvas = () => false;
    manager.getWidgetRecordFromTarget = () => null;
    manager.viewportFrame = null;
    let renderCount = 0;
    manager.render = () => { renderCount += 1; };

    manager.handlePointerDown({ target: null });

    assert.equal(manager.expandedPopupWidgetId, null);
    assert.equal(renderCount, 1);
});

test('Expanded Popover closes on an outside Android touch handled by an Xray pad', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    manager.widgetRecordsById = new Map();
    manager.expandedPopupWidgetId = 'popover-actions';
    manager.asset = {
        interfaces: [{
            id: 'game',
            visible: true,
            widgets: [{ id: 'popover-actions', type: 'popover', enabled: true }]
        }]
    };
    manager.engine = {};
    manager.viewportFrame = { contains: () => true };
    manager.isPointerLockedToCanvas = () => false;
    manager.getWidgetRecordFromTarget = () => null;
    manager.startXrayDirectionalPadPointer = () => false;
    let xrayGestureStarted = false;
    manager.startXrayGesturePadPointer = () => {
        xrayGestureStarted = true;
        return true;
    };
    let renderCount = 0;
    manager.render = () => { renderCount += 1; };

    manager.handlePointerDown({
        target: {},
        pointerId: 7,
        pointerType: 'touch',
        clientX: 600,
        clientY: 400
    });

    assert.equal(xrayGestureStarted, true);
    assert.equal(manager.expandedPopupWidgetId, null);
    assert.equal(renderCount, 1);
});

test('Dropdown options use a root portal and preserve the trigger screen layout', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const dropdown = { id: 'language', type: 'dropdown', width: 240, height: 40 };
    const first = { id: 'english', parentId: dropdown.id, type: 'button', visible: true, height: 36 };
    const second = { id: 'japanese', parentId: dropdown.id, type: 'button', visible: true, height: 36 };
    const record = {
        widget: dropdown,
        element: {},
        layoutRect: { x: 20, y: 30, width: 240, height: 40 },
        containerWidth: 1280,
        containerHeight: 720,
        dropdownOptionChildren: [first, second]
    };
    manager.getWidgetRuntimeLocalRectFromElement = () => ({ x: 400, y: 260, width: 240, height: 40 });

    const layout = manager.getDropdownPortalLayout(record);

    assert.deepEqual(layout.rects.get(first.id), { x: 400, y: 302, width: 240, height: 36 });
    assert.deepEqual(layout.rects.get(second.id), { x: 400, y: 340, width: 240, height: 36 });
});

test('Dropdown runtime avoids full GUI renders for toggle, selection, and portal children', async () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const source = fs.readFileSync(path.join(__dirname, '..', 'engine', 'core', 'GUIManager.js'), 'utf8');

    assert.match(source, /zIndex:\s*'2147483000'/);
    assert.match(source, /orderedChildren = widget\.type === 'dropdown'\s*\? \[\]/);
    assert.match(source, /setExpandedPopupAndRefresh\(expanded \? null : widget\.id\)/);
    assert.match(source, /if \(record\) this\.applyWidgetStyles\(record\);\s*return true;/);
});

test('Closing a Dropdown removes only portal records and keeps unrelated animation state', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const logoRecord = { widget: { id: 'logo', type: 'sprite' } };
    const optionRecord = { widget: { id: 'option', type: 'button', logicName: 'option' } };
    manager.widgetRecordsById = new Map([
        ['logo', logoRecord],
        ['option', optionRecord]
    ]);
    manager.widgetRecordsByLogicName = new Map([['option', optionRecord]]);
    manager.dropdownPortalWidgetIds = new Set(['option']);
    manager.dropdownPortalEntries = [{ widget: optionRecord.widget, element: {} }];
    manager.dropdownPortalElement = { textContent: 'option' };
    manager.animatedButtonRecords = new Set([optionRecord]);
    manager.animatedSwitchSpriteRecords = new Set();
    manager.animatedSpriteWidgetRecords = new Set([logoRecord]);
    manager.animatedDefaultButtonScaleRecords = new Set();
    manager.animatedColorLayerRecords = new Set();
    manager.alwaysTextInputRecords = new Set();
    manager.activeHoldWidgets = new Map();
    manager.pendingScrollbarSyncRecords = [];
    manager.focusedWidgetId = '';

    manager.clearDropdownPortal();

    assert.equal(manager.widgetRecordsById.get('logo'), logoRecord);
    assert.equal(manager.widgetRecordsById.has('option'), false);
    assert.equal(manager.animatedSpriteWidgetRecords.has(logoRecord), true);
    assert.equal(manager.animatedButtonRecords.has(optionRecord), false);
});
