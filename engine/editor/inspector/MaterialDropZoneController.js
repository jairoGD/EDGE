import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createMaterialDropZoneController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = windowRef ? (windowRef.document || globalThis.document) : globalThis.document;

    if (!windowRef || !documentRef) return null;
    if (windowRef.__materialDropZoneController) return windowRef.__materialDropZoneController;

    const showToast = (...args) => {
        if (typeof options.showToast === 'function') {
            options.showToast(...args);
            return;
        }
        if (typeof windowRef.showToast === 'function') windowRef.showToast(...args);
    };

    const setMaterial = (...args) => {
        if (typeof options.setMaterial === 'function') {
            options.setMaterial(...args);
            return;
        }
        if (typeof windowRef.uiSetMaterial === 'function') windowRef.uiSetMaterial(...args);
    };

    function bindMaterialDropZone(obj) {
        if (!obj || !obj.uuid) return;

        const matInput = documentRef.getElementById('inspector-material-path');
        if (!matInput) return;

        matInput.ondragover = (event) => {
            event.preventDefault();
            event.dataTransfer.dropEffect = 'copy';
            matInput.style.borderColor = 'var(--editor-success)';
        };

        matInput.ondragleave = () => {
            matInput.style.borderColor = 'var(--editor-border-strong)';
        };

        matInput.ondrop = (event) => {
            event.preventDefault();
            event.stopPropagation();
            matInput.style.borderColor = 'var(--editor-border-strong)';
            const data = event.dataTransfer.getData('text/plain');
            if (data && data.toLowerCase().endsWith('.mat')) {
                setMaterial(obj.uuid, data);
            } else {
                showToast('Only .mat files allowed', 'error');
            }
        };
    }

    const controller = {
        bindMaterialDropZone,
        installGlobals() {
            windowRef.bindMaterialDropZone = bindMaterialDropZone;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__materialDropZoneController = controller;
    setEditorContextValue('materialDropZoneController', controller);
    return controller;
}
