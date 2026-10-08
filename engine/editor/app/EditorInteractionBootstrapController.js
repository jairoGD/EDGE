import { setEditorContextValue } from './EditorContext.js?v=1';

export function createEditorInteractionBootstrapController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;

    if (!windowRef || !documentRef) return null;
    if (windowRef.__editorInteractionBootstrapController) return windowRef.__editorInteractionBootstrapController;

    const createPilotCameraControllerRef = options.createPilotCameraController || null;
    const createRaycastControllerRef = options.createRaycastController || null;
    const createEditorHotkeysControllerRef = options.createEditorHotkeysController || null;
    const createViewportInteractionControllerRef = options.createViewportInteractionController || null;
    const createEditorIKControllerRef = options.createEditorIKController || null;
    const createActionEditorSceneAnimationServiceRef = options.createActionEditorSceneAnimationService || null;
    const createContextActionPanelControllerRef = options.createContextActionPanelController || null;
    const createViewportNavigationGizmoControllerRef = options.createViewportNavigationGizmoController || null;

    if (!createPilotCameraControllerRef
        || !createRaycastControllerRef
        || !createEditorHotkeysControllerRef
        || !createViewportInteractionControllerRef) {
        return null;
    }

    const THREE = options.THREE || globalThis.THREE;
    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getHistory = () => (typeof options.getHistory === 'function' ? options.getHistory() : windowRef.historyRef);
    const getLayoutManager = () => (typeof options.getLayoutManager === 'function' ? options.getLayoutManager() : windowRef.layoutMgr);
    const getCurrentSceneInitialCameraName = () => (typeof options.getCurrentSceneInitialCameraName === 'function' ? options.getCurrentSceneInitialCameraName() : windowRef.currentSceneInitialCamera);
    const getSelectedObjectUUIDs = () => (typeof options.getSelectedObjectUUIDs === 'function' ? options.getSelectedObjectUUIDs() : []);
    const getSelectedFilePaths = () => (typeof options.getSelectedFilePaths === 'function' ? options.getSelectedFilePaths() : []);
    const getClipboard = () => (typeof options.getClipboard === 'function' ? options.getClipboard() : null);
    const getSingleSelectedUUID = () => (typeof options.getSingleSelectedUUID === 'function' ? options.getSingleSelectedUUID() : null);
    const setMode = (...args) => (typeof options.setMode === 'function' ? options.setMode(...args) : (windowRef.setMode ? windowRef.setMode(...args) : undefined));
    const clearSelection = (...args) => (typeof options.clearSelection === 'function' ? options.clearSelection(...args) : (windowRef.clearSelection ? windowRef.clearSelection(...args) : undefined));
    const captureTransform = (...args) => (typeof options.captureTransform === 'function' ? options.captureTransform(...args) : null);
    const getActiveGizmo = () => (typeof options.getActiveGizmo === 'function' ? options.getActiveGizmo() : windowRef.activeGizmo);
    const getIsLocal = () => (typeof options.getIsLocal === 'function' ? options.getIsLocal() : windowRef.isLocal);
    const updateInspectorValues = (...args) => (typeof options.updateInspectorValues === 'function' ? options.updateInspectorValues(...args) : (windowRef.updateInspectorValues ? windowRef.updateInspectorValues(...args) : undefined));
    const refreshOutliner = (...args) => (typeof options.refreshOutliner === 'function' ? options.refreshOutliner(...args) : (windowRef.refreshOutliner ? windowRef.refreshOutliner(...args) : undefined));
    const refreshInspector = (...args) => (typeof options.refreshInspector === 'function' ? options.refreshInspector(...args) : (windowRef.refreshInspector ? windowRef.refreshInspector(...args) : undefined));
    const getSelectedObjects = () => (typeof options.getSelectedObjects === 'function' ? options.getSelectedObjects() : []);
    const showToast = (...args) => (typeof options.showToast === 'function' ? options.showToast(...args) : (windowRef.showToast ? windowRef.showToast(...args) : undefined));
    const alertUser = (...args) => (typeof options.alertUser === 'function' ? options.alertUser(...args) : (windowRef.alert ? windowRef.alert(...args) : undefined));
    const getCanvas = () => (typeof options.getCanvas === 'function' ? options.getCanvas() : documentRef.querySelector('#gl-canvas'));
    const lineThreshold = options.lineThreshold !== undefined ? options.lineThreshold : 0.05;

    const SetTransformCommand = options.SetTransformCommand;
    const CompositeCommand = options.CompositeCommand;
    const DeleteObjectCommand = options.DeleteObjectCommand;
    const DuplicateObjectCommand = options.DuplicateObjectCommand;

    createPilotCameraControllerRef({
        windowRef: windowRef,
        documentRef: documentRef,
        THREE,
        getEngine: () => getEngine(),
        getCurrentSceneInitialCameraName: () => getCurrentSceneInitialCameraName(),
        getSingleSelectedUUID: () => getSingleSelectedUUID(),
        showToast: (...args) => showToast(...args),
        clearSelection: (...args) => clearSelection(...args),
        alertUser: (message) => alertUser(message)
    });

    const raycastController = createRaycastControllerRef({
        windowRef: windowRef,
        documentRef: documentRef,
        THREE,
        getEngine: () => getEngine(),
        getCanvas: () => getCanvas(),
        lineThreshold
    });

    const raycaster = raycastController ? raycastController.raycaster : new THREE.Raycaster();
    const getMouseRay = (event) => {
        if (!raycastController) return false;
        return raycastController.getMouseRay(event);
    };

    const editorIKController = createEditorIKControllerRef
        ? createEditorIKControllerRef({
            windowRef: windowRef,
            documentRef: documentRef,
            THREE,
            getEngine: () => getEngine(),
            getSelectedObjects: () => getSelectedObjects(),
            getCanvas: () => getCanvas()
        })
        : null;

    const actionEditorSceneAnimationService = createActionEditorSceneAnimationServiceRef
        ? createActionEditorSceneAnimationServiceRef({
            windowRef,
            documentRef,
            getEngine: () => getEngine(),
            getProjectRoot: () => windowRef.projectRoot || getEngine()?.projectRoot || ''
        })
        : null;

    createEditorHotkeysControllerRef({
        windowRef: windowRef,
        documentRef: documentRef,
        THREE,
        getHistory: () => getHistory(),
        getEngine: () => getEngine(),
        getLayoutManager: () => getLayoutManager(),
        getSelectedObjectUUIDs: () => getSelectedObjectUUIDs(),
        getSelectedObjects: () => getSelectedObjects(),
        getSelectedFilePaths: () => getSelectedFilePaths(),
        getClipboard: () => getClipboard(),
        getSingleSelectedUUID: () => getSingleSelectedUUID(),
        setMode: (mode) => setMode(mode),
        clearSelection: (pushToHistory) => clearSelection(pushToHistory),
        captureTransform: (go) => captureTransform(go),
        getActiveGizmo: () => getActiveGizmo(),
        getIsLocal: () => getIsLocal(),
        updateInspectorValues: () => updateInspectorValues(),
        refreshOutliner: () => refreshOutliner(),
        refreshInspector: () => refreshInspector(),
        showToast: (...args) => showToast(...args),
        DeleteObjectCommand,
        CompositeCommand,
        DuplicateObjectCommand,
        SetTransformCommand
    });

    createViewportInteractionControllerRef({
        windowRef: windowRef,
        documentRef: documentRef,
        THREE,
        getRaycaster: () => raycaster,
        getMouseRay: (event) => getMouseRay(event),
        getSelectedObjects: () => getSelectedObjects(),
        getSelectedObjectUUIDs: () => getSelectedObjectUUIDs(),
        SetTransformCommand,
        CompositeCommand
    });

    const contextActionPanelController = createContextActionPanelControllerRef
        ? createContextActionPanelControllerRef({
            windowRef: windowRef,
            documentRef: documentRef,
            getViewportHost: () => documentRef.getElementById('panel-viewport-container'),
            getSnapSettings: () => (typeof windowRef.getSnapSettings === 'function'
                ? windowRef.getSnapSettings()
                : (windowRef.snapSettings || null)),
            updateSnapSettings: (partial) => (typeof windowRef.updateSnapSettings === 'function'
                ? windowRef.updateSnapSettings(partial)
                : null)
        })
        : null;

    const viewportNavigationGizmoController = createViewportNavigationGizmoControllerRef
        ? createViewportNavigationGizmoControllerRef({
            windowRef,
            documentRef,
            getEngine: () => getEngine(),
            getViewportHost: () => documentRef.getElementById('panel-viewport-container')
        })
        : null;

    if (typeof windowRef.initMarquee === 'function') {
        windowRef.initMarquee();
    }

    const controller = {
        contextActionPanelController,
        viewportNavigationGizmoController,
        editorIKController,
        raycastController,
        raycaster,
        getMouseRay: (event) => getMouseRay(event)
    };

    windowRef.__editorInteractionBootstrapController = controller;
    setEditorContextValue('editorInteractionBootstrapController', controller);
    return controller;
}


