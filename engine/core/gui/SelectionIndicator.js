/** Position a decorative widget over the selected GUI widget. */
export function selectionIndicator(manager, indicatorRef, selectedRef = null, reveal = false, scrollParent = null) {
    const indicator = manager.resolveWidgetHierarchyTarget(indicatorRef)?.widget;
    if (!indicator) return false;

    const indicatorWidget = manager.createWidgetRef(indicator);
    const selected = selectedRef ? manager.resolveWidgetHierarchyTarget(selectedRef)?.widget : null;
    const indicatorInterface = manager.getInterfaceContainingWidget(indicator);
    const sameInterface = selected && indicatorInterface
        && indicatorInterface.id === manager.getInterfaceContainingWidget(selected)?.id;
    if (!sameInterface || selected.visible === false) {
        indicatorWidget.visible = false;
        return false;
    }

    if (reveal === true) {
        const container = scrollParent || manager.getWidgetParent(selected);
        if (container) manager.scrollWidgetToChild(container, selected);
    }

    // An invisible indicator has no useful DOM rectangle. Show it before
    // measuring; the selected widget still owns the logical selection.
    indicatorWidget.interactive = false;
    indicatorWidget.visible = true;
    // Visibility and interactivity changes can rebuild GUI records.
    const selectedRecord = manager.resolveWidgetRecord(selected);
    const indicatorRecord = manager.resolveWidgetRecord(indicator);
    if (!selectedRecord?.element || !indicatorRecord?.element) {
        indicatorWidget.visible = false;
        return false;
    }
    const parent = manager.getWidgetParent(indicator);
    const selectedRect = manager.getWidgetRuntimeLocalRectFromElement(selectedRecord, parent);
    const indicatorRect = manager.getWidgetRuntimeLocalRectFromElement(indicatorRecord, parent);
    const deltaX = selectedRect.x + selectedRect.width / 2 - indicatorRect.x - indicatorRect.width / 2;
    const deltaY = selectedRect.y + selectedRect.height / 2 - indicatorRect.y - indicatorRect.height / 2;
    if (!Number.isFinite(deltaX) || !Number.isFinite(deltaY)) {
        indicatorWidget.visible = false;
        return false;
    }
    indicatorWidget.x += deltaX;
    indicatorWidget.y += deltaY;
    return true;
}
