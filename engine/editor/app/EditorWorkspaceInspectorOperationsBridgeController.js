import { createEditorWorkspaceSelectionStateController } from './EditorWorkspaceSelectionStateController.js?v=1';
import { wireEditorWorkspaceBootstrapController } from './EditorWorkspaceBootstrapWiringController.js?v=1';
import { wireEditorInspectorFacade } from './EditorInspectorWiringController.js?v=2';
import { wireEditorOperations } from './EditorOperationsWiringController.js?v=2';

export function createEditorWorkspaceInspectorOperationsBridgeController(deps) {
    let refreshInspectorImpl = () => undefined;
    let createInspectorSectionImpl = () => '';
    let buildInspectorTabsImpl = () => '';

    const refreshInspector = (...args) => refreshInspectorImpl(...args);
    const createInspectorSection = (...args) => createInspectorSectionImpl(...args);
    const buildInspectorTabs = (...args) => buildInspectorTabsImpl(...args);

    let workspaceWiring = null;
    const refreshOutliner = (...args) => (workspaceWiring ? workspaceWiring.refreshOutliner(...args) : undefined);

    const selectionState = createEditorWorkspaceSelectionStateController({
        windowRef: deps.windowRef,
        getSelectedObjectUUIDs: deps.getSelectedObjectUUIDs,
        isSelectedObjectUUID: deps.isSelectedObjectUUID,
        toggleSelectedObjectUUID: deps.toggleSelectedObjectUUID,
        getSingleSelectedObjectUUID: deps.getSingleSelectedObjectUUID,
        createSelectionHelpersController: deps.createSelectionHelpersController,
        applySelectionState: (...args) => deps.applySelectionState(...args),
        markSceneDirty: (...args) => deps.markSceneDirty(...args),
        refreshOutliner: (...args) => refreshOutliner(...args),
        SelectionCommand: deps.SelectionCommand,
        CreateObjectCommand: deps.CreateObjectCommand
    });

    workspaceWiring = wireEditorWorkspaceBootstrapController({
        THREE: deps.THREE,
        windowRef: deps.windowRef,
        documentRef: deps.documentRef,
        createEditorWorkspaceBootstrapController: deps.createEditorWorkspaceBootstrapController,
        createSelectionController: deps.createSelectionController,
        createAssetBrowserController: deps.createAssetBrowserController,
        createAssetWorkspaceController: deps.createAssetWorkspaceController,
        createAssetFileOperationsController: deps.createAssetFileOperationsController,
        createAssetContextMenuController: deps.createAssetContextMenuController,
        createMarqueeSelectionController: deps.createMarqueeSelectionController,
        createOutlinerRenameController: deps.createOutlinerRenameController,
        createOutlinerController: deps.createOutlinerController,
        replaceSelectedObjectUUIDs: deps.replaceSelectedObjectUUIDs,
        refreshInspector: (...args) => refreshInspector(...args),
        showToast: (...args) => deps.showToast(...args),
        selectionState,
        SelectionCommand: deps.SelectionCommand,
        CreateObjectCommand: deps.CreateObjectCommand,
        DeleteObjectCommand: deps.DeleteObjectCommand,
        DuplicateObjectCommand: deps.DuplicateObjectCommand,
        CompositeCommand: deps.CompositeCommand,
        ReparentCommand: deps.ReparentCommand,
        PropertyChangeCommand: deps.PropertyChangeCommand
    });

    const captureTransform = (go) => {
        if (deps.windowRef.captureTransform && deps.windowRef.captureTransform !== captureTransform) {
            return deps.windowRef.captureTransform(go);
        }
        return {
            position: go.mesh.position.clone(),
            rotation: go.mesh.rotation.clone(),
            scale: go.mesh.scale.clone()
        };
    };

    const inspectorWiringController = wireEditorInspectorFacade({
        createEditorInspectorBootstrapFacadeController: deps.createEditorInspectorBootstrapFacadeController,
        THREE: deps.THREE,
        windowRef: deps.windowRef,
        documentRef: deps.documentRef,
        storage: deps.storage,
        createInspectorShellController: deps.createInspectorShellController,
        createSceneInspectorController: deps.createSceneInspectorController,
        createDataInspectorController: deps.createDataInspectorController,
        createDataInspectorBindingController: deps.createDataInspectorBindingController,
        createCameraRenderInspectorController: deps.createCameraRenderInspectorController,
        createLightRenderInspectorController: deps.createLightRenderInspectorController,
        createParticleEmitterRenderInspectorController: deps.createParticleEmitterRenderInspectorController,
        createSpeakerAudioInspectorController: deps.createSpeakerAudioInspectorController,
        createRenderInspectorBindingController: deps.createRenderInspectorBindingController,
        createSpeakerAudioInspectorBindingController: deps.createSpeakerAudioInspectorBindingController,
        createModelMaterialRenderInspectorController: deps.createModelMaterialRenderInspectorController,
        createPhysicsInspectorController: deps.createPhysicsInspectorController,
        createPhysicsInspectorBindingController: deps.createPhysicsInspectorBindingController,
        createLogicInspectorController: deps.createLogicInspectorController,
        createLogicInspectorBindingController: deps.createLogicInspectorBindingController,
        createModelHierarchyRendererController: deps.createModelHierarchyRendererController,
        createFileInspectorController: deps.createFileInspectorController,
        createLogicScriptAttachmentController: deps.createLogicScriptAttachmentController,
        createInspectorRebuildController: deps.createInspectorRebuildController,
        createInspectorRefreshController: deps.createInspectorRefreshController,
        createInspectorValueSyncController: deps.createInspectorValueSyncController,
        createMaterialDropZoneController: deps.createMaterialDropZoneController,
        createMaterialAssignmentController: deps.createMaterialAssignmentController,
        createMaterialPersistenceController: deps.createMaterialPersistenceController,
        createMaterialRefreshController: deps.createMaterialRefreshController,
        createMaterialSlotController: deps.createMaterialSlotController,
        createMaterialTextureController: deps.createMaterialTextureController,
        createRenderMeshController: deps.createRenderMeshController,
        PropertyChangeCommand: deps.PropertyChangeCommand,
        SetTransformCommand: deps.SetTransformCommand,
        CompositeCommand: deps.CompositeCommand,
        getCurrentSceneName: (...args) => deps.getCurrentSceneName(...args),
        markSceneDirty: (...args) => deps.markSceneDirty(...args),
        refreshOutliner: (...args) => refreshOutliner(...args),
        showToast: (...args) => deps.showToast(...args),
        normalizePath: (...args) => workspaceWiring.normalizePath(...args),
        relativizePath: (...args) => workspaceWiring.relativizePath(...args),
        absolutizePath: (...args) => workspaceWiring.absolutizePath(...args),
        captureTransform: (...args) => captureTransform(...args),
        getSelectedObjectUUIDs: () => selectionState.getSelectedObjectUUIDsState(),
        getSelectedFilePaths: () => selectionState.getSelectedFilePaths(),
        getSelectedFilePath: () => selectionState.getSelectedFilePath(),
        getSelectedObjects: (...args) => selectionState.getSelectedObjects(...args),
        getSingleSelectedUUID: (...args) => (deps.windowRef.getSingleSelectedUUID
            ? deps.windowRef.getSingleSelectedUUID(...args)
            : deps.getSingleSelectedObjectUUID(...args))
    });

    refreshInspectorImpl = (...args) => inspectorWiringController.refreshInspector(...args);
    createInspectorSectionImpl = (...args) => inspectorWiringController.createInspectorSection(...args);
    buildInspectorTabsImpl = (...args) => inspectorWiringController.buildInspectorTabs(...args);

    wireEditorOperations({
        createEditorOperationsBootstrapController: deps.createEditorOperationsBootstrapController,
        THREE: deps.THREE,
        FBXLoader: deps.FBXLoader,
        GLTFLoader: deps.GLTFLoader,
        windowRef: deps.windowRef,
        documentRef: deps.documentRef,
        storage: deps.storage,
        createPrefabActionsController: deps.createPrefabActionsController,
        createPrefabViewportDropController: deps.createPrefabViewportDropController,
        createObjectCreationController: deps.createObjectCreationController,
        createAnchoredPanelController: deps.createAnchoredPanelController,
        createContextMenuController: deps.createContextMenuController,
        createFilePickerController: deps.createFilePickerController,
        createProjectWorkflowBootstrapController: deps.createProjectWorkflowBootstrapController,
        createInspectorToolsBootstrapController: deps.createInspectorToolsBootstrapController,
        createProjectSceneController: deps.createProjectSceneController,
        createProjectAssetCreationController: deps.createProjectAssetCreationController,
        createProjectImportController: deps.createProjectImportController,
        createGameControllerUIController: deps.createGameControllerUIController,
        createGameControllerDataController: deps.createGameControllerDataController,
        createProjectManagerController: deps.createProjectManagerController,
        createProjectLifecycleController: deps.createProjectLifecycleController,
        createProjectSaveController: deps.createProjectSaveController,
        createProjectPlayController: deps.createProjectPlayController,
        createTagController: deps.createTagController,
        createModelPickerController: deps.createModelPickerController,
        createMaterialPickerController: deps.createMaterialPickerController,
        createTexturePickerController: deps.createTexturePickerController,
        createTextureLayerPickerController: deps.createTextureLayerPickerController,
        createTextureLayerAnimationController: deps.createTextureLayerAnimationController,
        createTextureLayerController: deps.createTextureLayerController,
        createTextureLayerAnimationActionsController: deps.createTextureLayerAnimationActionsController,
        createTextureLayerPropertyController: deps.createTextureLayerPropertyController,
        createMaterialInspectorUIController: deps.createMaterialInspectorUIController,
        CreateObjectCommand: deps.CreateObjectCommand,
        getSingleSelectedUUID: (...args) => selectionState.getSingleSelectedUUID(...args),
        normalizePath: (...args) => workspaceWiring.normalizePath(...args),
        relativizePath: (...args) => workspaceWiring.relativizePath(...args),
        markSceneDirty: (...args) => deps.markSceneDirty(...args),
        markSceneClean: (...args) => deps.markSceneClean(...args),
        refreshOutliner: (...args) => refreshOutliner(...args),
        refreshInspector: (...args) => refreshInspector(...args),
        showToast: (...args) => deps.showToast(...args),
        updateTitle: (...args) => deps.updateTitle(...args),
        setProjectName: (...args) => deps.setProjectName(...args),
        setCurrentSceneName: (...args) => deps.setCurrentSceneName(...args),
        getCurrentSceneName: (...args) => deps.getCurrentSceneName(...args),
        loadDirectory: (...args) => workspaceWiring.loadDirectory(...args),
        createInspectorSection: (...args) => createInspectorSection(...args),
        getAssetBrowserController: () => workspaceWiring.getAssetBrowserController()
    });

    return {
        refreshInspector: (...args) => refreshInspector(...args),
        createInspectorSection: (...args) => createInspectorSection(...args),
        buildInspectorTabs: (...args) => buildInspectorTabs(...args),
        loadDirectory: (...args) => workspaceWiring.loadDirectory(...args),
        refreshOutliner: (...args) => workspaceWiring.refreshOutliner(...args),
        normalizePath: (...args) => workspaceWiring.normalizePath(...args),
        relativizePath: (...args) => workspaceWiring.relativizePath(...args),
        absolutizePath: (...args) => workspaceWiring.absolutizePath(...args),
        selectFile: (...args) => workspaceWiring.selectFile(...args),
        setAssetDirectoryController: (value) => workspaceWiring.setAssetDirectoryController(value),
        getAssetBrowserController: () => workspaceWiring.getAssetBrowserController(),
        getSelectedObjectUUIDs: () => selectionState.getSelectedObjectUUIDsState(),
        getSelectedFilePaths: () => selectionState.getSelectedFilePaths(),
        getClipboard: () => selectionState.getClipboard(),
        getExpandedFolders: () => selectionState.getExpandedFolders(),
        getSingleSelectedUUID: (...args) => selectionState.getSingleSelectedUUID(...args),
        getSelectedObjects: (...args) => selectionState.getSelectedObjects(...args),
        captureTransform: (...args) => captureTransform(...args)
    };
}
