import { setEditorContextValue } from './EditorContext.js?v=1';

export function createEditorOperationsBootstrapController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;

    if (!windowRef || !documentRef) return null;
    if (windowRef.__editorOperationsBootstrapController) return windowRef.__editorOperationsBootstrapController;

    const createPrefabActionsControllerRef = options.createPrefabActionsController || null;
    const createPrefabViewportDropControllerRef = options.createPrefabViewportDropController || null;
    const createObjectCreationControllerRef = options.createObjectCreationController || null;
    const createAnchoredPanelControllerRef = options.createAnchoredPanelController || null;
    const createContextMenuControllerRef = options.createContextMenuController || null;
    const createFilePickerControllerRef = options.createFilePickerController || null;
    const createProjectWorkflowBootstrapControllerRef = options.createProjectWorkflowBootstrapController || null;
    const createInspectorToolsBootstrapControllerRef = options.createInspectorToolsBootstrapController || null;

    if (!createPrefabActionsControllerRef
        || !createPrefabViewportDropControllerRef
        || !createObjectCreationControllerRef
        || !createAnchoredPanelControllerRef
        || !createContextMenuControllerRef
        || !createFilePickerControllerRef
        || !createProjectWorkflowBootstrapControllerRef
        || !createInspectorToolsBootstrapControllerRef) {
        return null;
    }

    const THREE = options.THREE || globalThis.THREE;
    const FBXLoader = options.FBXLoader || globalThis.FBXLoader;
    const GLTFLoader = options.GLTFLoader || globalThis.GLTFLoader;

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getHistory = () => (typeof options.getHistory === 'function' ? options.getHistory() : windowRef.historyRef);
    const getProjectRoot = () => (typeof options.getProjectRoot === 'function' ? options.getProjectRoot() : windowRef.projectRoot);
    const getEditorModal = () => (typeof options.getEditorModal === 'function' ? options.getEditorModal() : windowRef.EditorModal);

    const normalizePath = (...args) => (typeof options.normalizePath === 'function' ? options.normalizePath(...args) : args[0]);
    const relativizePath = (...args) => (typeof options.relativizePath === 'function' ? options.relativizePath(...args) : args[0]);
    const markSceneDirty = (...args) => (typeof options.markSceneDirty === 'function' ? options.markSceneDirty(...args) : undefined);
    const markSceneClean = (...args) => (typeof options.markSceneClean === 'function' ? options.markSceneClean(...args) : undefined);
    const refreshOutliner = (...args) => (typeof options.refreshOutliner === 'function' ? options.refreshOutliner(...args) : undefined);
    const refreshInspector = (...args) => (typeof options.refreshInspector === 'function' ? options.refreshInspector(...args) : undefined);
    const showToast = (...args) => (typeof options.showToast === 'function' ? options.showToast(...args) : undefined);
    const updateTitle = (...args) => (typeof options.updateTitle === 'function' ? options.updateTitle(...args) : undefined);
    const setProjectName = (...args) => (typeof options.setProjectName === 'function' ? options.setProjectName(...args) : undefined);
    const setCurrentSceneName = (...args) => (typeof options.setCurrentSceneName === 'function' ? options.setCurrentSceneName(...args) : undefined);
    const getCurrentSceneName = (...args) => (typeof options.getCurrentSceneName === 'function' ? options.getCurrentSceneName(...args) : 'Untitled');
    const loadDirectory = (...args) => (typeof options.loadDirectory === 'function' ? options.loadDirectory(...args) : undefined);

    const getSelectedObjectUUID = () => (typeof options.getSelectedObjectUUID === 'function' ? options.getSelectedObjectUUID() : windowRef.selectedObjectUUID);
    const getSingleSelectedUUID = () => (typeof options.getSingleSelectedUUID === 'function' ? options.getSingleSelectedUUID() : null);

    const getProjectTags = () => (typeof options.getProjectTags === 'function' ? options.getProjectTags() : (windowRef.projectTags || []));
    const addProjectTag = (...args) => (typeof options.addProjectTag === 'function' ? options.addProjectTag(...args) : undefined);
    const removeProjectTag = (...args) => (typeof options.removeProjectTag === 'function' ? options.removeProjectTag(...args) : undefined);
    const getInspectorSectionState = () => (typeof options.getInspectorSectionState === 'function' ? options.getInspectorSectionState() : windowRef.inspectorSectionState);
    const createInspectorSection = (...args) => (typeof options.createInspectorSection === 'function' ? options.createInspectorSection(...args) : '');
    const getAssetBrowserController = () => (typeof options.getAssetBrowserController === 'function' ? options.getAssetBrowserController() : null);

    const CreateObjectCommand = options.CreateObjectCommand;

    createPrefabActionsControllerRef({
        windowRef: windowRef,
        CreateObjectCommand,
        getEngine: () => getEngine(),
        getProjectRoot: () => getProjectRoot(),
        getHistory: () => getHistory(),
        getEditorModal: () => getEditorModal(),
        relativizePath: (...args) => relativizePath(...args),
        showToast: (...args) => showToast(...args),
        refreshOutliner: (...args) => refreshOutliner(...args),
        markSceneDirty: (...args) => markSceneDirty(...args),
        selectGameObject: (...args) => (windowRef.selectGameObject ? windowRef.selectGameObject(...args) : undefined),
        loadDirectory: (...args) => (windowRef.loadDirectory ? windowRef.loadDirectory(...args) : undefined)
    });

    createPrefabViewportDropControllerRef({
        windowRef: windowRef,
        documentRef: documentRef,
        THREE,
        getEngine: () => getEngine(),
        getViewportContainer: () => documentRef.getElementById('panel-viewport-container'),
        uiCreatePrefabProxy: (...args) => (windowRef.uiCreatePrefabProxy ? windowRef.uiCreatePrefabProxy(...args) : undefined),
        uiCreateGameObjectFromModel: (...args) => (windowRef.uiCreateGameObjectFromModel ? windowRef.uiCreateGameObjectFromModel(...args) : undefined)
    });

    createObjectCreationControllerRef({
        windowRef: windowRef,
        THREE,
        CreateObjectCommand,
        getEngine: () => getEngine(),
        getHistory: () => getHistory(),
        getSelectedObjectUUID: () => getSelectedObjectUUID(),
        getSingleSelectedUUID: () => getSingleSelectedUUID(),
        getEditorModal: () => getEditorModal(),
        relativizePath: (...args) => relativizePath(...args)
    });

    const anchoredPanelController = createAnchoredPanelControllerRef({ windowRef: windowRef });
    const uiPositionAnchoredPanel = (...args) => anchoredPanelController && anchoredPanelController.uiPositionAnchoredPanel
        ? anchoredPanelController.uiPositionAnchoredPanel(...args)
        : undefined;
    windowRef.uiPositionAnchoredPanel = uiPositionAnchoredPanel;

    createContextMenuControllerRef({
        windowRef: windowRef,
        documentRef: documentRef,
        menuId: 'context-menu',
        hideOutsideSelector: '#asset-browser'
    });

    const filePickerController = createFilePickerControllerRef({
        windowRef: windowRef,
        documentRef: documentRef,
        storage: options.storage || windowRef.localStorage,
        normalizePath: (...args) => normalizePath(...args),
        uiIcon: (...args) => (windowRef.uiIcon ? windowRef.uiIcon(...args) : '')
    });

    const showPicker = (...args) => {
        if (filePickerController && typeof filePickerController.showPicker === 'function') {
            return filePickerController.showPicker(...args);
        }
        if (typeof windowRef.showPicker === 'function') return windowRef.showPicker(...args);
        return undefined;
    };

    createProjectWorkflowBootstrapControllerRef({
        windowRef: windowRef,
        documentRef: documentRef,
        THREE,
        FBXLoader,
        GLTFLoader,
        createProjectSceneController: options.createProjectSceneController,
        createProjectAssetCreationController: options.createProjectAssetCreationController,
        createProjectImportController: options.createProjectImportController,
        createGameControllerUIController: options.createGameControllerUIController,
        createGameControllerDataController: options.createGameControllerDataController,
        createProjectManagerController: options.createProjectManagerController,
        createProjectLifecycleController: options.createProjectLifecycleController,
        createProjectSaveController: options.createProjectSaveController,
        createProjectPlayController: options.createProjectPlayController,
        normalizePath: (...args) => normalizePath(...args),
        setCurrentSceneName: (...args) => setCurrentSceneName(...args),
        getCurrentSceneName: (...args) => getCurrentSceneName(...args),
        markSceneClean: (...args) => markSceneClean(...args),
        markSceneDirty: (...args) => markSceneDirty(...args),
        updateTitle: (...args) => updateTitle(...args),
        refreshOutliner: (...args) => refreshOutliner(...args),
        refreshInspector: (...args) => refreshInspector(...args),
        loadDirectory: (...args) => loadDirectory(...args),
        showToast: (...args) => showToast(...args),
        showPicker: (...args) => showPicker(...args),
        setProjectName: (...args) => setProjectName(...args)
    });

    createInspectorToolsBootstrapControllerRef({
        windowRef: windowRef,
        documentRef: documentRef,
        createTagController: options.createTagController,
        createModelPickerController: options.createModelPickerController,
        createMaterialPickerController: options.createMaterialPickerController,
        createTexturePickerController: options.createTexturePickerController,
        createTextureLayerPickerController: options.createTextureLayerPickerController,
        createTextureLayerAnimationController: options.createTextureLayerAnimationController,
        createTextureLayerController: options.createTextureLayerController,
        createTextureLayerAnimationActionsController: options.createTextureLayerAnimationActionsController,
        createTextureLayerPropertyController: options.createTextureLayerPropertyController,
        createMaterialInspectorUIController: options.createMaterialInspectorUIController,
        getEngine: () => getEngine(),
        getProjectRoot: () => getProjectRoot(),
        getProjectTags: () => getProjectTags(),
        addProjectTag: (...args) => addProjectTag(...args),
        removeProjectTag: (...args) => removeProjectTag(...args),
        refreshInspector: (...args) => refreshInspector(...args),
        showToast: (...args) => showToast(...args),
        positionAnchoredPanel: (...args) => uiPositionAnchoredPanel(...args),
        getEditorModal: () => getEditorModal(),
        normalizePath: (...args) => normalizePath(...args),
        relativizePath: (...args) => relativizePath(...args),
        markSceneDirty: (...args) => markSceneDirty(...args),
        getInspectorSectionState: () => getInspectorSectionState(),
        createInspectorSection: (...args) => createInspectorSection(...args),
        getAssetBrowserController: () => getAssetBrowserController()
    });

    const controller = {
        filePickerController,
        uiPositionAnchoredPanel: (...args) => uiPositionAnchoredPanel(...args),
        showPicker: (...args) => showPicker(...args),
        closePicker: (...args) => (filePickerController && filePickerController.closePicker ? filePickerController.closePicker(...args) : undefined),
        confirmPicker: (...args) => (filePickerController && filePickerController.confirmPicker ? filePickerController.confirmPicker(...args) : undefined),
        loadPicker: (...args) => (filePickerController && filePickerController.loadPicker ? filePickerController.loadPicker(...args) : undefined)
    };

    windowRef.__editorOperationsBootstrapController = controller;
    setEditorContextValue('editorOperationsBootstrapController', controller);
    return controller;
}
