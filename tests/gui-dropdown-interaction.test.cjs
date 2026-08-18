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
    assert.equal(renderCount, 1);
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

test('Expanded Popover ignores another press on its header', async () => {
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

    assert.equal(manager.expandedPopupWidgetId, popover.id);
    assert.equal(renderCount, 0);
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

    manager.handleLockedCanvasPointerDown({ preventDefault() {}, stopPropagation() {} });

    assert.equal(manager.expandedPopupWidgetId, null);
    assert.equal(renderCount, 1);
});

test('Expanded popup closes when the pointer presses outside it', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    manager.widgetRecordsById = new Map();
    manager.expandedPopupWidgetId = 'popover-actions';
    manager.isPointerLockedToCanvas = () => false;
    manager.getWidgetRecordFromTarget = () => null;
    manager.viewportFrame = null;
    let renderCount = 0;
    manager.render = () => { renderCount += 1; };

    manager.handlePointerDown({ target: null });

    assert.equal(manager.expandedPopupWidgetId, null);
    assert.equal(renderCount, 1);
});
