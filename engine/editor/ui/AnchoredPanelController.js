import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createAnchoredPanelController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = windowRef ? (windowRef.document || globalThis.document) : globalThis.document;

    if (!windowRef || !documentRef) return null;
    if (windowRef.__anchoredPanelController) return windowRef.__anchoredPanelController;

    function uiPositionAnchoredPanel(panel, targetElement, options = {}) {
        if (!panel || !targetElement) return;

        const margin = Number.isFinite(options.margin) ? options.margin : 8;
        const offsetX = Number.isFinite(options.offsetX) ? options.offsetX : 0;
        const offsetY = Number.isFinite(options.offsetY) ? options.offsetY : 4;
        const alignX = options.alignX === 'right' ? 'right' : 'left';
        const preferY = options.preferY === 'above' ? 'above' : 'below';
        const viewportWidth = windowRef.innerWidth || documentRef.documentElement.clientWidth || 0;
        const viewportHeight = windowRef.innerHeight || documentRef.documentElement.clientHeight || 0;
        const clamp = (value, min, max) => Math.min(Math.max(value, min), max);

        const parsedMaxHeight = Number.parseFloat(panel.dataset.baseMaxHeight || panel.style.maxHeight);
        const baseMaxHeight = Number.isFinite(options.maxHeight)
            ? options.maxHeight
            : (Number.isFinite(parsedMaxHeight) ? parsedMaxHeight : null);

        if (baseMaxHeight) panel.dataset.baseMaxHeight = String(baseMaxHeight);
        panel.style.maxWidth = Math.max(180, viewportWidth - margin * 2) + 'px';

        const anchorRect = targetElement.getBoundingClientRect();
        const panelRect = panel.getBoundingClientRect();

        let left = (alignX === 'right' ? anchorRect.right - panelRect.width : anchorRect.left) + offsetX;
        left = clamp(left, margin, Math.max(margin, viewportWidth - panelRect.width - margin));

        const belowTop = anchorRect.bottom + offsetY;
        const aboveTop = anchorRect.top - panelRect.height - offsetY;
        const fitsBelow = belowTop + panelRect.height <= viewportHeight - margin;
        const fitsAbove = aboveTop >= margin;

        let top;
        if (preferY === 'above') {
            top = fitsAbove
                ? aboveTop
                : (fitsBelow ? belowTop : clamp(belowTop, margin, Math.max(margin, viewportHeight - panelRect.height - margin)));
        } else {
            top = fitsBelow
                ? belowTop
                : (fitsAbove ? aboveTop : clamp(belowTop, margin, Math.max(margin, viewportHeight - panelRect.height - margin)));
        }

        panel.style.left = Math.round(left) + 'px';
        panel.style.top = Math.round(top) + 'px';

        if (baseMaxHeight) {
            const availableHeight = Math.max(120, viewportHeight - margin - top);
            panel.style.maxHeight = Math.floor(Math.min(baseMaxHeight, availableHeight)) + 'px';
        }
    }

    const controller = {
        uiPositionAnchoredPanel,
        installGlobals() {
            windowRef.uiPositionAnchoredPanel = uiPositionAnchoredPanel;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__anchoredPanelController = controller;
    setEditorContextValue('anchoredPanelController', controller);
    return controller;
}
