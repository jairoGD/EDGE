import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createEditorRuntimeHooksController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;

    if (!windowRef || !documentRef) return null;
    if (windowRef.__editorRuntimeHooksController) return windowRef.__editorRuntimeHooksController;

    const getUpdateCameraPreview = () => (
        typeof options.getUpdateCameraPreview === 'function'
            ? options.getUpdateCameraPreview()
            : windowRef.updateCameraPreview
    );

    const previewIntervalMs = typeof options.previewIntervalMs === 'number'
        ? options.previewIntervalMs
        : 100;

    let previewIntervalId = null;
    let errorHandlersInstalled = false;

    function isResizeObserverLoopError(message) {
        return /ResizeObserver loop (?:limit exceeded|completed with undelivered notifications)/i.test(String(message || ''));
    }

    function handleWindowError(event) {
        if (!isResizeObserverLoopError(event?.message)) return;
        if (typeof event.preventDefault === 'function') event.preventDefault();
        if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
    }

    function startCameraPreviewLoop() {
        if (previewIntervalId != null) return;
        previewIntervalId = windowRef.setInterval(() => {
            const fn = getUpdateCameraPreview();
            if (typeof fn === 'function') fn();
        }, previewIntervalMs);
    }

    function stopCameraPreviewLoop() {
        if (previewIntervalId == null) return;
        windowRef.clearInterval(previewIntervalId);
        previewIntervalId = null;
    }

    function installErrorHandlers() {
        if (errorHandlersInstalled || typeof windowRef.addEventListener !== 'function') return;
        windowRef.addEventListener('error', handleWindowError, true);
        errorHandlersInstalled = true;
    }

    function install() {
        startCameraPreviewLoop();
        installErrorHandlers();
        return controller;
    }

    function dispose() {
        stopCameraPreviewLoop();
        if (errorHandlersInstalled && typeof windowRef.removeEventListener === 'function') {
            windowRef.removeEventListener('error', handleWindowError, true);
        }
        errorHandlersInstalled = false;
    }

    const controller = {
        install,
        dispose,
        startCameraPreviewLoop,
        stopCameraPreviewLoop,
        installErrorHandlers
    };

    controller.install();
    windowRef.__editorRuntimeHooksController = controller;
    setEditorContextValue('editorRuntimeHooksController', controller);
    return controller;
}
