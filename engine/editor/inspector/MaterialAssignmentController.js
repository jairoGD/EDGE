import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createMaterialAssignmentController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const PropertyChangeCommandRef = options.PropertyChangeCommand || windowRef.PropertyChangeCommand;

    if (!windowRef) return null;
    if (windowRef.__materialAssignmentController) return windowRef.__materialAssignmentController;

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getHistory = () => (typeof options.getHistory === 'function' ? options.getHistory() : windowRef.historyRef);
    const relativizePath = (value) => {
        if (typeof options.relativizePath === 'function') return options.relativizePath(value);
        if (typeof windowRef.relativizePath === 'function') return windowRef.relativizePath(value);
        return value == null ? null : String(value).replace(/\\/g, '/');
    };
    const refreshInspector = () => {
        if (typeof options.refreshInspector === 'function') {
            options.refreshInspector();
            return;
        }
        if (typeof windowRef.refreshInspector === 'function') windowRef.refreshInspector();
    };
    const markSceneDirty = () => {
        if (typeof options.markSceneDirty === 'function') {
            options.markSceneDirty();
            return;
        }
        if (typeof windowRef.markSceneDirty === 'function') windowRef.markSceneDirty();
    };

    function uiSetMaterial(uuid, path) {
        const engine = getEngine();
        const history = getHistory();
        const go = engine && engine.gameObjects ? engine.gameObjects.find((gameObject) => gameObject.uuid === uuid) : null;
        if (!go || !engine || !history || !PropertyChangeCommandRef) return;

        const oldPath = go.materialPath;
        const relPath = path == null ? null : relativizePath(path);
        const cmd = new PropertyChangeCommandRef(engine, go.uuid, 'materialPath', oldPath, relPath);
        history.execute(cmd);
        refreshInspector();
        markSceneDirty();
    }

    function uiClearMaterial(uuid) {
        uiSetMaterial(uuid, null);
    }

    const controller = {
        uiSetMaterial,
        uiClearMaterial,
        installGlobals() {
            windowRef.uiSetMaterial = uiSetMaterial;
            windowRef.uiClearMaterial = uiClearMaterial;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__materialAssignmentController = controller;
    setEditorContextValue('materialAssignmentController', controller);
    return controller;
}
