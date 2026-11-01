import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createRenderMeshController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;

    if (!windowRef) return null;
    if (windowRef.__renderMeshController) return windowRef.__renderMeshController;

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getProjectRoot = () => (typeof options.getProjectRoot === 'function' ? options.getProjectRoot() : windowRef.projectRoot);
    const normalizePath = (value) => {
        if (typeof options.normalizePath === 'function') return options.normalizePath(value);
        if (typeof windowRef.normalizePath === 'function') return windowRef.normalizePath(value);
        return String(value || '').replace(/\\/g, '/');
    };
    const markSceneDirty = () => {
        if (typeof options.markSceneDirty === 'function') {
            options.markSceneDirty();
            return;
        }
        if (typeof windowRef.markSceneDirty === 'function') windowRef.markSceneDirty();
    };
    const refreshInspector = () => {
        if (typeof options.refreshInspector === 'function') {
            options.refreshInspector();
            return;
        }
        if (typeof windowRef.refreshInspector === 'function') windowRef.refreshInspector();
    };
    const showPicker = (...args) => {
        if (typeof options.showPicker === 'function') return options.showPicker(...args);
        if (typeof windowRef.showPicker === 'function') return windowRef.showPicker(...args);
        return null;
    };

    function alertUser(message) {
        if (typeof windowRef.alert === 'function') windowRef.alert(message);
    }

    async function applyMeshPath(go, selectedPath) {
        const engine = getEngine();
        if (!engine || !go) return;

        let finalPath = null;
        if (typeof selectedPath === 'string' && selectedPath.trim() !== '') {
            finalPath = normalizePath(selectedPath);
            const projectRoot = getProjectRoot();
            if (projectRoot) {
                const normalizedRoot = normalizePath(projectRoot);
                if (finalPath.toLowerCase().startsWith(normalizedRoot.toLowerCase())) {
                    finalPath = finalPath.substring(normalizedRoot.length).replace(/^\//, '');
                }
            }
        }

        go.meshPath = finalPath || null;
        go.editableMesh = null;
        go.materialSlots = [];
        go.meshVisibilityOverrides = [];
        go.blendShapeOverrides = {};

        if (engine.loadMeshForObject) {
            await engine.loadMeshForObject(go);
        }

        markSceneDirty();
        refreshInspector();
    }

    function uiSetRenderMesh(uuid, path = undefined) {
        const engine = getEngine();
        const go = engine && engine.gameObjects ? engine.gameObjects.find((gameObject) => gameObject.uuid === uuid) : null;
        if (!go) return;

        const pathProvided = arguments.length >= 2;
        if (pathProvided) {
            applyMeshPath(go, path);
            return;
        }

        showPicker('Select Mesh (.model)', getProjectRoot() || 'C:/', (pickedPath) => {
            if (pickedPath && pickedPath.toLowerCase().endsWith('.model')) {
                applyMeshPath(go, pickedPath);
            } else if (pickedPath) {
                alertUser('Please select a valid .model file.');
            }
        }, ['.model']);
    }

    function uiClearRenderMesh(uuid) {
        const engine = getEngine();
        const go = engine && engine.gameObjects ? engine.gameObjects.find((gameObject) => gameObject.uuid === uuid) : null;
        if (!go) return;
        applyMeshPath(go, null);
    }

    const controller = {
        uiSetRenderMesh,
        uiClearRenderMesh,
        installGlobals() {
            windowRef.uiSetRenderMesh = uiSetRenderMesh;
            windowRef.uiClearRenderMesh = uiClearRenderMesh;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__renderMeshController = controller;
    setEditorContextValue('renderMeshController', controller);
    return controller;
}
