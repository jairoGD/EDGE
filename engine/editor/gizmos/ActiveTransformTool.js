const TRANSFORM_TOOLS = new Set(['translate', 'rotate', 'scale', 'dynamic']);

export function getActiveTransformTool(windowRef) {
    if (windowRef?.isDynamicTransformMode === true) return 'dynamic';
    const mode = String(windowRef?.currentMode || '');
    return TRANSFORM_TOOLS.has(mode) && mode !== 'dynamic' ? mode : 'translate';
}

export function restoreActiveTransformTool(windowRef, tool) {
    if (typeof windowRef?.setMode !== 'function') return false;
    windowRef.setMode(TRANSFORM_TOOLS.has(tool) ? tool : 'translate');
    return true;
}
