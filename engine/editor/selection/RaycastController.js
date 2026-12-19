import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createRaycastController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;
    const THREERef = options.THREE || windowRef.THREE;

    if (!windowRef || !documentRef || !THREERef) return null;
    if (windowRef.__raycastController) return windowRef.__raycastController;

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getCanvas = () => {
        if (typeof options.getCanvas === 'function') return options.getCanvas();
        return documentRef.querySelector(options.canvasSelector || '#gl-canvas');
    };

    const raycaster = new THREERef.Raycaster();
    raycaster.params.Line.threshold = typeof options.lineThreshold === 'number' ? options.lineThreshold : 0.05;

    function getMouseRay(event) {
        const engine = getEngine();
        if (!engine || !engine.camera || !event) return false;

        const canvas = getCanvas();
        if (!canvas) return false;

        const rect = canvas.getBoundingClientRect();
        const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
        const y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera({ x, y }, engine.getEditorViewportCamera?.() || engine.camera);

        // Layer 1 is used by gizmos/helpers in viewport interaction.
        raycaster.layers.set(1);
        return true;
    }

    const controller = {
        raycaster,
        getMouseRay
    };

    windowRef.__raycastController = controller;
    setEditorContextValue('raycastController', controller);
    return controller;
}
