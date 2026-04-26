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

    function appendErrorLine(text) {
        const errorDiv = documentRef.getElementById('error-log');
        if (!errorDiv || !text) return;
        errorDiv.innerHTML += `<div> ${text}</div>`;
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
        windowRef.onerror = function (message, source, lineno, colno) {
            appendErrorLine(`Error: ${message} at ${source}:${lineno}:${colno}`);
        };

        windowRef.addEventListener('unhandledrejection', function (event) {
            appendErrorLine(`Promise Error: ${event.reason}`);
        });
    }

    function install() {
        startCameraPreviewLoop();
        installErrorHandlers();
        return controller;
    }

    function dispose() {
        stopCameraPreviewLoop();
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
