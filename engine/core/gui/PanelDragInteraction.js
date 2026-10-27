// Runtime-only pointer interaction for movable GUI Panels.
export function createPanelDragState(manager, record, clientX, clientY) {
    const layout = manager.getWidgetRuntimeLayout(record);
    const parent = record.element.parentElement;
    if (!layout || !parent || record.layoutOverride) return null;
    const parentRect = parent.getBoundingClientRect();
    const scaleX = parentRect.width / (parent.offsetWidth || record.containerWidth);
    const scaleY = parentRect.height / (parent.offsetHeight || record.containerHeight);
    if (!(scaleX > 0) || !(scaleY > 0)) return null;
    return {
        clientX,
        clientY,
        offsetX: layout.offset.x,
        offsetY: layout.offset.y,
        width: layout.localRect.width,
        height: layout.localRect.height,
        scaleX,
        scaleY,
        moved: false
    };
}

export function updatePanelDrag(manager, record, drag, clientX, clientY) {
    const dx = clientX - drag.clientX;
    const dy = clientY - drag.clientY;
    if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true;
    if (!drag.moved) return;
    manager.applyWidgetOffsetAndSize(
        record,
        drag.offsetX + dx / drag.scaleX,
        drag.offsetY + dy / drag.scaleY,
        drag.width,
        drag.height
    );
}

export function attachPanelDragInteraction(manager, record) {
    const { element, widget } = record;
    let drag = null;
    let suppressClick = false;

    element.addEventListener('pointerdown', (event) => {
        if (drag || widget.panelDraggable !== true || !manager.isWidgetRecordPointerInteractive(record)) return;
        if (event.pointerType === 'mouse' && event.button !== 0) return;
        if (event.target?.closest?.('[data-widget-id]') !== element) return;
        if (record.panelScrollRoot?.contains(event.target)) return;

        drag = createPanelDragState(manager, record, event.clientX, event.clientY);
        if (!drag) return;
        drag.pointerId = event.pointerId;
        suppressClick = false;
        try {
            element.setPointerCapture?.(event.pointerId);
        } catch (_error) {
            // Drag still works while the pointer remains over the Panel.
        }
        event.preventDefault();
        event.stopPropagation();
    }, true);

    element.addEventListener('pointermove', (event) => {
        if (!drag || event.pointerId !== drag.pointerId) return;
        updatePanelDrag(manager, record, drag, event.clientX, event.clientY);
        if (!drag.moved) return;
        event.preventDefault();
        event.stopPropagation();
    }, true);

    const finish = (event) => {
        if (!drag || event.pointerId !== drag.pointerId) return;
        if (event.type === 'pointerup') updatePanelDrag(manager, record, drag, event.clientX, event.clientY);
        suppressClick = event.type === 'pointerup' && drag.moved;
        drag = null;
        if (element.hasPointerCapture?.(event.pointerId)) element.releasePointerCapture(event.pointerId);
        if (suppressClick) {
            event.preventDefault();
            event.stopPropagation();
        }
    };
    element.addEventListener('pointerup', finish, true);
    element.addEventListener('pointercancel', finish, true);
    element.addEventListener('click', (event) => {
        if (!suppressClick) return;
        suppressClick = false;
        event.preventDefault();
        event.stopImmediatePropagation();
    }, true);
}
