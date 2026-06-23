import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createObjectCreationController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const THREERef = options.THREE || windowRef.THREE;

    if (!windowRef || !THREERef) return null;
    if (windowRef.__objectCreationController) return windowRef.__objectCreationController;

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getHistory = () => (typeof options.getHistory === 'function' ? options.getHistory() : windowRef.historyRef);
    const getSelectedObjectUUID = () => (
        typeof options.getSelectedObjectUUID === 'function'
            ? options.getSelectedObjectUUID()
            : windowRef.selectedObjectUUID
    );
    const getSingleSelectedUUID = () => (
        typeof options.getSingleSelectedUUID === 'function'
            ? options.getSingleSelectedUUID()
            : (typeof windowRef.getSingleSelectedUUID === 'function' ? windowRef.getSingleSelectedUUID() : null)
    );
    const getEditorModal = () => (
        typeof options.getEditorModal === 'function' ? options.getEditorModal() : windowRef.EditorModal
    );
    const relativizePath = (...args) => {
        if (typeof options.relativizePath === 'function') return options.relativizePath(...args);
        if (typeof windowRef.relativizePath === 'function') return windowRef.relativizePath(...args);
        return args[0];
    };

    const CreateObjectCommandRef = options.CreateObjectCommand || windowRef.CreateObjectCommand;
    const OBJECT_TYPE_LABELS = Object.freeze({
        Text3D: '3D Text'
    });

    async function uiAddGameObject(type = 'GameObject') {
        const engine = getEngine();
        const history = getHistory();
        const editorModal = getEditorModal();
        if (!engine || !history || !editorModal || !CreateObjectCommandRef) return;

        const label = OBJECT_TYPE_LABELS[type] || type;
        const name = await editorModal.prompt(`${label} Name:`, `New ${label}`);
        if (!name) return;

        const cmd = new CreateObjectCommandRef(engine, name, type);
        const parentUUID = getSelectedObjectUUID();
        if (parentUUID) cmd.parentUUID = parentUUID;
        history.execute(cmd);
    }

    async function uiAddPrimitive(primitive) {
        const engine = getEngine();
        const history = getHistory();
        const editorModal = getEditorModal();
        if (!engine || !history || !editorModal || !CreateObjectCommandRef) return;

        const name = await editorModal.prompt(`${primitive} Name:`, `New ${primitive}`);
        if (!name) return;

        const path = `engine/editor/basicGeometry/${primitive}.model`;
        const cmd = new CreateObjectCommandRef(engine, name, 'GameObject', path);
        const parentUUID = getSelectedObjectUUID();
        if (parentUUID) cmd.parentUUID = parentUUID;
        history.execute(cmd);
    }

    function uiCreateGameObjectFromModel(modelPath, position = null) {
        const engine = getEngine();
        const history = getHistory();
        if (!engine || !history || !CreateObjectCommandRef || !modelPath) return null;

        const normalizedPath = String(modelPath).replace(/\\/g, '/');
        const relativePath = relativizePath(normalizedPath) || normalizedPath;
        const fileName = normalizedPath.split('/').pop() || 'Model';
        const objectName = fileName.replace(/\.model$/i, '') || 'Model';
        const initialPosition = position && typeof position === 'object'
            ? {
                x: Number(position.x) || 0,
                y: Number(position.y) || 0,
                z: Number(position.z) || 0
            }
            : null;

        const cmd = new CreateObjectCommandRef(engine, objectName, 'GameObject', relativePath, initialPosition);
        history.execute(cmd);
        return cmd.createdObjectUUID || null;
    }

    function focusOnSelected() {
        const engine = getEngine();
        if (!engine) return;

        const singleSelected = getSingleSelectedUUID();
        if (!singleSelected) return;

        const go = engine.gameObjects && engine.gameObjects.find((g) => g.uuid === singleSelected);
        if (!go || !go.mesh || !engine.editorCamera) return;

        const box = new THREERef.Box3().setFromObject(go.mesh);
        const center = box.getCenter(new THREERef.Vector3());
        const size = box.getSize(new THREERef.Vector3());

        const maxDim = Math.max(size.x, size.y, size.z);
        const distance = maxDim * 2.5;
        const cameraOffset = new THREERef.Vector3(0, 0, distance);
        cameraOffset.applyQuaternion(engine.editorCamera.quaternion);

        engine.editorCamera.position.copy(center).add(cameraOffset);
        engine.editorCamera.lookAt(center);
        if (typeof engine.editorCamera.updateProjectionMatrix === 'function') {
            engine.editorCamera.updateProjectionMatrix();
        }
    }

    const controller = {
        uiAddGameObject,
        uiAddPrimitive,
        uiCreateGameObjectFromModel,
        focusOnSelected,
        installGlobals() {
            windowRef.uiAddGameObject = uiAddGameObject;
            windowRef.uiAddPrimitive = uiAddPrimitive;
            windowRef.uiCreateGameObjectFromModel = uiCreateGameObjectFromModel;
            windowRef.focusOnSelected = focusOnSelected;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__objectCreationController = controller;
    setEditorContextValue('objectCreationController', controller);
    return controller;
}
