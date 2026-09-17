import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createSelectionHelpersController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;

    if (!windowRef) return null;
    if (windowRef.__selectionHelpersController) return windowRef.__selectionHelpersController;

    const getSelectedUUIDs = () => (typeof options.getSelectedUUIDs === 'function' ? (options.getSelectedUUIDs() || []) : []);
    const isSelectedUUID = (uuid) => (typeof options.isSelectedUUID === 'function' ? !!options.isSelectedUUID(uuid) : false);
    const toggleSelectedUUID = (uuid) => {
        if (typeof options.toggleSelectedUUID === 'function') options.toggleSelectedUUID(uuid);
    };
    const applySelectionState = (uuids) => {
        if (typeof options.applySelectionState === 'function') options.applySelectionState(uuids);
    };
    const getSingleSelectedUUIDFromStore = () => (typeof options.getSingleSelectedUUID === 'function' ? options.getSingleSelectedUUID() : null);
    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getHistory = () => (typeof options.getHistory === 'function' ? options.getHistory() : windowRef.historyRef);
    const markSceneDirty = () => {
        if (typeof options.markSceneDirty === 'function') {
            options.markSceneDirty();
            return;
        }
        if (typeof windowRef.markSceneDirty === 'function') windowRef.markSceneDirty();
    };
    const refreshOutliner = () => {
        if (typeof options.refreshOutliner === 'function') {
            options.refreshOutliner();
            return;
        }
        if (typeof windowRef.refreshOutliner === 'function') windowRef.refreshOutliner();
    };

    const SelectionCommandRef = options.SelectionCommand || null;
    const CreateObjectCommandRef = options.CreateObjectCommand || null;

    function isObjectSelected(uuid) {
        return isSelectedUUID(uuid);
    }

    function getSelectedObjectUUIDs() {
        return getSelectedUUIDs();
    }

    function toggleSelection(uuid) {
        toggleSelectedUUID(uuid);
    }

    function clearSelection(pushToHistory = true) {
        const selectedObjectUUIDs = getSelectedUUIDs();
        if (selectedObjectUUIDs.length === 0) return;

        if (pushToHistory && SelectionCommandRef) {
            const oldState = [...selectedObjectUUIDs];
            const engine = getEngine();
            const history = getHistory();
            if (engine && history && typeof history.execute === 'function') {
                const cmd = new SelectionCommandRef(engine, [], oldState);
                history.execute(cmd);
                return;
            }
        }

        applySelectionState([]);
    }

    function createNewObject() {
        const engine = getEngine();
        const history = getHistory();
        if (!engine || !history || !CreateObjectCommandRef) return;

        const cmd = new CreateObjectCommandRef(engine, 'New Object');
        history.execute(cmd);
        refreshOutliner();
        markSceneDirty();
    }

    function createEmptyObject() {
        const engine = getEngine();
        const history = getHistory();
        if (!engine || !history || !CreateObjectCommandRef) return;

        const cmd = new CreateObjectCommandRef(engine, 'Empty', 'Empty');
        history.execute(cmd);
        refreshOutliner();
        markSceneDirty();
    }

    function isVirtualNodeId(id) {
        return typeof id === 'string' && id.includes('_node_');
    }

    function parseVirtualNodeId(id) {
        if (!isVirtualNodeId(id)) return null;
        const parts = id.split('_node_');
        return { ownerUuid: parts[0], nodeName: parts.slice(1).join('_node_') };
    }

    function getSelectedObjects() {
        const engine = getEngine();
        if (!engine) return [];

        const selectedObjectUUIDs = getSelectedUUIDs();
        return selectedObjectUUIDs.map((uuid) => {
            const gameObject = engine.gameObjects.find((go) => go.uuid === uuid);
            if (gameObject) return gameObject;

            const editorVirtualObject = typeof windowRef.resolveEditorIKSelectionObject === 'function'
                ? windowRef.resolveEditorIKSelectionObject(uuid)
                : null;
            if (editorVirtualObject) return editorVirtualObject;

            const parsed = parseVirtualNodeId(uuid);
            if (!parsed) return null;

            const owner = engine.gameObjects.find((go) => go.uuid === parsed.ownerUuid);
            if (!owner || !owner.mesh) return null;

            let targetNode = null;
            owner.mesh.traverse((node) => {
                if (node.name === parsed.nodeName) targetNode = node;
            });
            if (!targetNode) return null;

            return {
                uuid,
                name: parsed.nodeName,
                type: targetNode.isBone ? 'Bone' : (targetNode.isMesh ? 'Mesh' : 'ModelNode'),
                mesh: targetNode,
                isVirtual: true,
                parent: owner
            };
        }).filter(Boolean);
    }

    function getSingleSelectedUUID() {
        return getSingleSelectedUUIDFromStore();
    }

    const controller = {
        isObjectSelected,
        getSelectedObjectUUIDs,
        toggleSelection,
        clearSelection,
        createNewObject,
        createEmptyObject,
        isVirtualNodeId,
        parseVirtualNodeId,
        getSelectedObjects,
        getSingleSelectedUUID,
        installGlobals() {
            windowRef.isObjectSelected = isObjectSelected;
            windowRef.getSelectedObjectUUIDs = getSelectedObjectUUIDs;
            windowRef.toggleSelection = toggleSelection;
            windowRef.clearSelection = clearSelection;
            windowRef.createNewObject = createNewObject;
            windowRef.createEmptyObject = createEmptyObject;
            windowRef.isVirtualNodeId = isVirtualNodeId;
            windowRef.parseVirtualNodeId = parseVirtualNodeId;
            windowRef.getSelectedObjects = getSelectedObjects;
            windowRef.getSingleSelectedUUID = getSingleSelectedUUID;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__selectionHelpersController = controller;
    setEditorContextValue('selectionHelpersController', controller);
    return controller;
}
