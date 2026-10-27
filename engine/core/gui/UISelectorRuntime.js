const DIRECTIONS = [
    ['up', 'selectorUpAction'],
    ['down', 'selectorDownAction'],
    ['left', 'selectorLeftAction'],
    ['right', 'selectorRightAction']
];
let nextVirtualPointerId = -1;

function getEligibleChildren(manager, selector, target) {
    const widgets = manager.getDirectWidgetChildrenFromAsset(target.widget);
    return widgets
        .filter((widget) => widget.id !== selector.widget.id && widget.type !== 'ui-selector')
        .map((widget) => manager.widgetRecordsById.get(widget.id))
        .filter((record) => record?.element && record.widget.visible !== false
            && manager.isWidgetRecordPointerInteractive(record));
}

function centerOf(record) {
    const rect = record.element.getBoundingClientRect();
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

export function getSelectorTargetLocalPosition(selector, selected, layout) {
    const parent = selector.element?.parentElement;
    if (!parent?.getBoundingClientRect || !selected.element?.getBoundingClientRect || !layout) return null;
    const parentRect = parent.getBoundingClientRect();
    const targetRect = selected.element.getBoundingClientRect();
    const parentWidth = Number(parent.offsetWidth) || Number(layout.containerWidth) || 0;
    const parentHeight = Number(parent.offsetHeight) || Number(layout.containerHeight) || 0;
    const scaleX = Number(parentRect.width) / parentWidth;
    const scaleY = Number(parentRect.height) / parentHeight;
    if (!(scaleX > 0) || !(scaleY > 0)) return null;
    return {
        x: (targetRect.left + targetRect.width / 2 - parentRect.left) / scaleX - layout.localRect.width / 2,
        y: (targetRect.top + targetRect.height / 2 - parentRect.top) / scaleY - layout.localRect.height / 2
    };
}

export function findSelectorNeighbor(records, selectedId, direction) {
    const current = records.find((record) => record.widget.id === selectedId);
    if (!current) return records[0] || null;
    const origin = centerOf(current);
    let best = null;
    let bestScore = Infinity;
    for (const candidate of records) {
        if (candidate === current) continue;
        const point = centerOf(candidate);
        const dx = point.x - origin.x;
        const dy = point.y - origin.y;
        const primary = direction === 'left' ? -dx : direction === 'right' ? dx : direction === 'up' ? -dy : dy;
        if (primary <= 1) continue;
        const secondary = direction === 'left' || direction === 'right' ? Math.abs(dy) : Math.abs(dx);
        const score = primary + secondary * 2;
        if (score < bestScore) {
            best = candidate;
            bestScore = score;
        }
    }
    return best;
}

function setVirtualHover(manager, state, record, selectorId) {
    if (state.hoverRecord === record) return;
    const update = (entry, hovered) => {
        if (!entry) return;
        if (!(entry.uiSelectorHoverOwners instanceof Set)) entry.uiSelectorHoverOwners = new Set();
        if (hovered) entry.uiSelectorHoverOwners.add(selectorId);
        else entry.uiSelectorHoverOwners.delete(selectorId);
        entry.pointerHovered = !!entry.physicalPointerHovered || entry.uiSelectorHoverOwners.size > 0;
        if (entry.widget.type === 'button') {
            entry.buttonHovered = !!entry.physicalButtonHovered || entry.uiSelectorHoverOwners.size > 0;
            manager.applyWidgetStyles?.(entry);
        }
    };
    update(state.hoverRecord, false);
    state.hoverRecord = record || null;
    update(state.hoverRecord, true);
}

function dispatchVirtualPointer(record, type, pointerId) {
    const target = record.contentElement?.dispatchEvent ? record.contentElement : record.element;
    if (!target?.dispatchEvent) return false;
    const rect = target.getBoundingClientRect?.() || record.element?.getBoundingClientRect?.();
    const options = {
        bubbles: true, cancelable: true, pointerId, pointerType: 'mouse', isPrimary: true,
        button: 0, buttons: type === 'pointerdown' || type === 'pointermove' ? 1 : 0,
        clientX: rect ? rect.left + rect.width / 2 : 0,
        clientY: rect ? rect.top + rect.height / 2 : 0
    };
    const EventClass = type === 'click' ? globalThis.MouseEvent || globalThis.Event
        : globalThis.PointerEvent || globalThis.MouseEvent || globalThis.Event;
    const event = new EventClass(type, options);
    if (event.pointerId === undefined) Object.defineProperty(event, 'pointerId', { value: pointerId });
    target.dispatchEvent(event);
    return true;
}

function endVirtualPress(state, cancelled = false, keepConfirmHeld = false) {
    const record = state.pressedRecord;
    state.pressedRecord = null;
    state.confirmHeld = keepConfirmHeld;
    if (!record) return;
    dispatchVirtualPointer(record, cancelled ? 'pointercancel' : 'pointerup', state.pointerId);
    if (!cancelled) dispatchVirtualPointer(record, 'click', state.pointerId);
}

function beginVirtualPress(state, record) {
    state.pointerId ||= nextVirtualPointerId--;
    state.pressedRecord = record;
    state.confirmHeld = true;
    dispatchVirtualPointer(record, 'pointerdown', state.pointerId);
}

export function updateUISelectors(manager, deltaTime = 0) {
    if (!manager.engine?.isPlaying || !(manager.widgetRecordsById instanceof Map)) return;
    if (!(manager.uiSelectorStates instanceof Map)) manager.uiSelectorStates = new Map();
    const input = manager.engine.input;
    const liveIds = new Set();

    const selectors = [...manager.widgetRecordsById.values()].filter((record) => record?.widget?.type === 'ui-selector');
    selectors.forEach((selector) => {
        if (manager.widgetRecordsById.get(selector.widget.id) !== selector) return;
        if (selector?.widget?.type !== 'ui-selector') return;
        const widget = selector.widget;
        liveIds.add(widget.id);
        const target = manager.widgetRecordsById.get(widget.selectorTargetId);
        const state = manager.uiSelectorStates.get(widget.id) || { selectedId: '', targetId: '', hoverId: '', positioned: false };
        manager.uiSelectorStates.set(widget.id, state);
        if (state.targetId !== widget.selectorTargetId) {
            endVirtualPress(state, true, !!(state.targetId && widget.selectorConfirmAction
                && input?.down?.(widget.selectorConfirmAction)));
            setVirtualHover(manager, state, null, widget.id);
            state.selectedId = '';
            state.hoverId = '';
            state.positioned = false;
            state.revealedId = '';
            state.axisDirection = '';
            state.axisTimer = 0;
            state.targetId = widget.selectorTargetId;
        }
        const children = target && target.interfaceId === selector.interfaceId
            ? getEligibleChildren(manager, selector, target)
            : [];
        if (widget.visible === false || (widget.enabled !== false && children.length === 0)) {
            endVirtualPress(state, true, !!(widget.selectorConfirmAction && input?.down?.(widget.selectorConfirmAction)));
            setVirtualHover(manager, state, null, widget.id);
            selector.element.style.display = 'none';
            state.selectedId = '';
            state.hoverId = '';
            state.positioned = false;
            return;
        }
        if (widget.enabled === false) {
            endVirtualPress(state, true, !!(widget.selectorConfirmAction && input?.down?.(widget.selectorConfirmAction)));
            setVirtualHover(manager, state, null, widget.id);
            selector.element.style.display = '';
            state.hoverId = '';
            return;
        }
        selector.element.style.display = '';
        if (!children.some((child) => child.widget.id === state.selectedId)) {
            state.selectedId = children[0].widget.id;
            state.positioned = false;
        }

        const hovered = children.find((child) => child.physicalPointerHovered === true);
        const hoverId = hovered?.widget.id || '';
        if (hoverId && hoverId !== state.hoverId) state.selectedId = hoverId;
        state.hoverId = hoverId;

        let navigated = false;
        for (const [direction, property] of DIRECTIONS) {
            const action = String(widget[property] || '').trim();
            if (!action || !input?.pressed?.(action)) continue;
            const next = findSelectorNeighbor(children, state.selectedId, direction);
            if (next) state.selectedId = next.widget.id;
            navigated = true;
            break;
        }

        const horizontal = widget.selectorHorizontalAxis ? Number(input?.axis?.(widget.selectorHorizontalAxis)) || 0 : 0;
        const vertical = widget.selectorVerticalAxis ? Number(input?.axis?.(widget.selectorVerticalAxis)) || 0 : 0;
        const axisDirection = Math.max(Math.abs(horizontal), Math.abs(vertical)) < 0.5
            ? ''
            : Math.abs(horizontal) >= Math.abs(vertical)
                ? (horizontal > 0 ? 'right' : 'left')
                : (vertical > 0 ? 'down' : 'up');
        if (!axisDirection) {
            state.axisDirection = '';
            state.axisTimer = 0;
        } else {
            state.axisTimer = Math.max(0, (state.axisTimer || 0) - Math.max(0, deltaTime));
            if (!navigated && (axisDirection !== state.axisDirection || state.axisTimer === 0)) {
                const next = findSelectorNeighbor(children, state.selectedId, axisDirection);
                if (next) state.selectedId = next.widget.id;
                state.axisTimer = axisDirection === state.axisDirection ? 0.16 : 0.35;
            }
            state.axisDirection = axisDirection;
        }

        const selected = children.find((child) => child.widget.id === state.selectedId);
        if (!selected) return;
        setVirtualHover(manager, state, selected, widget.id);
        if (state.pressedRecord && state.pressedRecord !== selected) {
            endVirtualPress(state, true, true);
        }
        if (state.revealedId !== state.selectedId) {
            manager.scrollWidgetToChild?.(target.widget, selected.widget);
            state.revealedId = state.selectedId;
        }
        const layout = manager.getWidgetRuntimeLayout(selector);
        const targetPosition = getSelectorTargetLocalPosition(selector, selected, layout);
        if (layout && targetPosition) {
            const currentRect = layout.localRect;
            const speed = Math.max(0, Number(widget.selectorMoveSpeed) || 0);
            const alpha = !state.positioned || speed === 0 ? 1 : 1 - Math.exp(-speed * Math.max(0, deltaTime));
            const nextX = currentRect.x + (targetPosition.x - currentRect.x) * alpha;
            const nextY = currentRect.y + (targetPosition.y - currentRect.y) * alpha;
            manager.applyWidgetOffsetAndSize(selector, layout.offset.x + nextX - currentRect.x,
                layout.offset.y + nextY - currentRect.y, layout.localRect.width, layout.localRect.height);
            state.positioned = true;
        }

        const confirm = String(widget.selectorConfirmAction || '').trim();
        const confirmDown = !!(confirm && input?.down?.(confirm));
        if (state.pressedRecord && !children.includes(state.pressedRecord)) {
            endVirtualPress(state, true, confirmDown);
        }
        if (confirmDown && !state.confirmHeld) beginVirtualPress(state, selected);
        else if (confirmDown && state.pressedRecord) {
            dispatchVirtualPointer(state.pressedRecord, 'pointermove', state.pointerId);
        } else if (!confirmDown && state.confirmHeld) {
            endVirtualPress(state);
        }
    });

    for (const [id, state] of manager.uiSelectorStates) {
        if (!liveIds.has(id)) {
            endVirtualPress(state, true);
            setVirtualHover(manager, state, null, id);
            manager.uiSelectorStates.delete(id);
        }
    }
}
