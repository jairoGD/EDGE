let order = 0;
let generation = 0;

export function recordHistoryEdit() {
    generation += 1;
    order += 1;
    return order;
}

export function currentHistoryGeneration() {
    return generation;
}

export function chooseUndoHistory(model, sceneHistory) {
    const modelOrder = model?.undoOrders?.at(-1) || 0;
    const sceneOrder = sceneHistory?.undoStack?.at(-1)?.historyOrder || 0;
    if (sceneOrder > modelOrder) return 'scene';
    return modelOrder ? 'action' : null;
}

export function chooseRedoHistory(model, sceneHistory) {
    const generationNow = currentHistoryGeneration();
    const modelOrder = model?.redoGeneration === generationNow
        ? model.redoOrders?.at(-1) || 0 : 0;
    const sceneOrder = sceneHistory?.redoGeneration === generationNow
        ? sceneHistory.redoStack?.at(-1)?.historyOrder || 0 : 0;
    if (modelOrder && sceneOrder) return modelOrder < sceneOrder ? 'action' : 'scene';
    if (modelOrder) return 'action';
    return sceneOrder ? 'scene' : null;
}
