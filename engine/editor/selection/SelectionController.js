import { setEditorContextValue } from '../app/EditorContext.js?v=1';

function isScaleRestrictedType(type) {
    return type === 'Camera' || type === 'GlobalLight' || type === 'DirectionalLight';
}

export function createSelectionController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const THREERef = options.THREE || globalThis.THREE;

    if (!windowRef || !THREERef) return null;
    if (windowRef.__selectionController) return windowRef.__selectionController;

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getHistory = () => (typeof options.getHistory === 'function' ? options.getHistory() : windowRef.historyRef);
    const getSelectedUUIDs = () => (typeof options.getSelectedUUIDs === 'function' ? options.getSelectedUUIDs() : []);
    const getSelectedObjects = () => (typeof options.getSelectedObjects === 'function' ? options.getSelectedObjects() : []);
    const getLockedInspectorUUID = () => (typeof options.getLockedInspectorUUID === 'function' ? options.getLockedInspectorUUID() : windowRef.lockedInspectorUUID);
    const setLockedInspectorUUID = (value) => {
        if (typeof options.setLockedInspectorUUID === 'function') {
            options.setLockedInspectorUUID(value);
            return;
        }
        windowRef.lockedInspectorUUID = value;
    };

    function refreshAssetSelection() {
        if (typeof options.refreshAssetSelection === 'function') options.refreshAssetSelection();
    }

    function refreshOutliner() {
        if (typeof options.refreshOutliner === 'function') options.refreshOutliner();
    }

    function refreshInspector() {
        if (typeof options.refreshInspector === 'function') options.refreshInspector();
    }

    function refreshTransformToolbarButtons() {
        if (typeof options.refreshTransformToolbarButtons === 'function') {
            options.refreshTransformToolbarButtons();
        } else if (windowRef.refreshTransformToolbarButtons) {
            windowRef.refreshTransformToolbarButtons();
        }
    }

    function updateCameraPreview() {
        if (typeof options.updateCameraPreview === 'function') options.updateCameraPreview();
    }

    function updateGizmoWithTarget(target) {
        if (typeof options.updateGizmoWithTarget === 'function') {
            options.updateGizmoWithTarget(target);
        } else if (windowRef.updateGizmoWithTarget) {
            windowRef.updateGizmoWithTarget(target);
        }
    }

    function updateGizmoForMultiSelection(objects) {
        if (typeof options.updateGizmoForMultiSelection === 'function') {
            options.updateGizmoForMultiSelection(objects);
        } else if (windowRef.updateGizmoForMultiSelection) {
            windowRef.updateGizmoForMultiSelection(objects);
        }
    }

    function setMode(mode) {
        if (typeof options.setMode === 'function') {
            options.setMode(mode);
        } else if (windowRef.setMode) {
            windowRef.setMode(mode);
        }
    }

    function replaceSelectedObjectUUIDs(uuids) {
        if (typeof options.replaceSelectedObjectUUIDs === 'function') {
            return options.replaceSelectedObjectUUIDs(uuids);
        }
        return uuids;
    }

    function clearFileSelection() {
        if (typeof options.clearFileSelection === 'function') options.clearFileSelection();
    }

    function disposeSelectionSkeletonHelper() {
        const helper = windowRef.selectionSkeletonHelper;
        if (!helper) return;

        const engine = getEngine();
        if (engine && engine.gizmoScene) engine.gizmoScene.remove(helper);
        helper.dispose();
        windowRef.selectionSkeletonHelper = null;
    }

    function updateSelectionSkeletonHelper(selectedObjects) {
        disposeSelectionSkeletonHelper();

        if (!selectedObjects || selectedObjects.length !== 1) return;

        const selectedObject = selectedObjects[0];
        if (!selectedObject.isVirtual || selectedObject.type !== 'Bone') return;

        const owner = selectedObject.parent;
        const engine = getEngine();
        if (!owner || !owner.mesh || !engine || !engine.gizmoScene) return;

        const helper = new THREERef.SkeletonHelper(owner.mesh);
        helper.material.depthTest = false;
        helper.renderOrder = 1000;
        engine.gizmoScene.add(helper);
        windowRef.selectionSkeletonHelper = helper;
    }

    function disposeSelectionOutlineHelpers() {
        const engine = getEngine();
        if (engine && typeof engine.setEditorSelectionOutlineTargets === 'function') {
            engine.setEditorSelectionOutlineTargets([]);
        }

        const entries = Array.isArray(windowRef.selectionOutlineHelpers) ? windowRef.selectionOutlineHelpers : [];

        entries.forEach((entry) => {
            const helper = entry && entry.helper;
            if (!helper) return;
            if (helper.parent) helper.parent.remove(helper);
            const material = helper.material;
            if (Array.isArray(material)) {
                material.forEach((mat) => {
                    if (mat && typeof mat.dispose === 'function') mat.dispose();
                });
            } else if (material && typeof material.dispose === 'function') {
                material.dispose();
            }
        });

        windowRef.selectionOutlineHelperGroup = null;
        windowRef.selectionOutlineHelpers = [];
    }

    function rebuildSelectionOutlineHelpers(selectedObjects) {
        disposeSelectionOutlineHelpers();

        const engine = getEngine();
        if (!engine || typeof engine.setEditorSelectionOutlineTargets !== 'function') return;

        const targets = [];
        const seen = new Set();
        (Array.isArray(selectedObjects) ? selectedObjects : []).forEach((selectedObject) => {
            if (!selectedObject) return;
            if (selectedObject.isVirtual && selectedObject.type === 'Bone') return;
            const target = selectedObject.mesh || selectedObject;
            if (!target || !target.isObject3D) return;
            if (seen.has(target)) return;
            seen.add(target);
            targets.push(target);
        });
        engine.setEditorSelectionOutlineTargets(targets);
    }

    function updateSelectionOutlineHelper() {
        const engine = getEngine();
        if (!engine || typeof engine.refreshEditorSelectionOutline !== 'function') return;
        engine.refreshEditorSelectionOutline();
    }

    function refreshInspectorForSelection() {
        const engine = getEngine();
        const lockedUUID = getLockedInspectorUUID();

        if (!lockedUUID) {
            refreshInspector();
            return;
        }

        const lockedGameObject = engine && engine.gameObjects
            ? engine.gameObjects.find((gameObject) => gameObject.uuid === lockedUUID)
            : null;

        if (lockedGameObject) {
            updateCameraPreview();
            return;
        }

        setLockedInspectorUUID(null);
        refreshInspector();
    }

    function applySelectionState(uuids) {
        replaceSelectedObjectUUIDs(uuids);
        refreshAssetSelection();

        const selectedObjects = getSelectedObjects();
        const editableObjects = selectedObjects.filter((object) => !(object.isVirtual && object.type !== 'Bone'));

        if (editableObjects.length === 0) {
            updateGizmoWithTarget(null);
        } else if (editableObjects.length === 1) {
            const object = editableObjects[0];
            const currentMode = typeof options.getCurrentMode === 'function' ? options.getCurrentMode() : windowRef.currentMode;
            if (currentMode === 'scale' && isScaleRestrictedType(object.type)) {
                setMode('translate');
            }
            updateGizmoWithTarget(object.mesh || object);
        } else {
            updateGizmoForMultiSelection(editableObjects);
        }

        refreshTransformToolbarButtons();
        refreshOutliner();
        refreshInspectorForSelection();
        updateSelectionSkeletonHelper(selectedObjects);
        rebuildSelectionOutlineHelpers(selectedObjects);
        updateSelectionOutlineHelper();
    }

    function selectGameObject(uuid, shiftKey = false, pushToHistory = true) {
        clearFileSelection();
        refreshAssetSelection();

        const oldState = [...getSelectedUUIDs()];
        let newState = [...getSelectedUUIDs()];

        if (shiftKey) {
            const index = newState.indexOf(uuid);
            if (index > -1) {
                newState.splice(index, 1);
            } else {
                newState.push(uuid);
            }
        } else {
            newState = [uuid];
        }

        if (!pushToHistory) {
            applySelectionState(newState);
            return;
        }

        const isChanged = JSON.stringify([...oldState].sort()) !== JSON.stringify([...newState].sort());
        if (!isChanged) {
            applySelectionState(newState);
            return;
        }

        const engine = getEngine();
        const history = getHistory();
        const SelectionCommand = options.SelectionCommand;

        if (!engine || !history || !SelectionCommand) {
            applySelectionState(newState);
            return;
        }

        history.execute(new SelectionCommand(engine, newState, oldState));
    }

    const controller = {
        applySelectionState,
        selectGameObject,
        disposeSelectionSkeletonHelper,
        updateSelectionSkeletonHelper,
        disposeSelectionOutlineHelpers,
        rebuildSelectionOutlineHelpers,
        updateSelectionOutlineHelper,
        installGlobals() {
            windowRef.applySelectionState = applySelectionState;
            windowRef.selectGameObject = selectGameObject;
            windowRef.selectionSkeletonHelper = windowRef.selectionSkeletonHelper || null;
            windowRef.selectionOutlineHelperGroup = windowRef.selectionOutlineHelperGroup || null;
            windowRef.selectionOutlineHelpers = Array.isArray(windowRef.selectionOutlineHelpers) ? windowRef.selectionOutlineHelpers : [];
            windowRef.updateSelectionOutlineHelper = updateSelectionOutlineHelper;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__selectionController = controller;
    setEditorContextValue('selectionController', controller);
    return controller;
}
