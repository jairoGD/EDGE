import { createInspectorBootstrapController } from './InspectorBootstrapController.js?v=55';

export function createEditorInspectorBootstrapFacadeController({
    THREE,
    windowRef,
    documentRef,
    storage,
    createInspectorShellController,
    createSceneInspectorController,
    createDataInspectorController,
    createDataInspectorBindingController,
    createCameraRenderInspectorController,
    createLightRenderInspectorController,
    createParticleEmitterRenderInspectorController,
    createSpeakerAudioInspectorController,
    createRenderInspectorBindingController,
    createSpeakerAudioInspectorBindingController,
    createModelMaterialRenderInspectorController,
    createPhysicsInspectorController,
    createPhysicsInspectorBindingController,
    createLogicInspectorController,
    createLogicInspectorBindingController,
    createModelHierarchyRendererController,
    createFileInspectorController,
    createLogicScriptAttachmentController,
    createInspectorRebuildController,
    createInspectorRefreshController,
    createInspectorValueSyncController,
    createMaterialDropZoneController,
    createMaterialAssignmentController,
    createMaterialPersistenceController,
    createMaterialRefreshController,
    createMaterialSlotController,
    createMaterialTextureController,
    createRenderMeshController,
    PropertyChangeCommand,
    SetTransformCommand,
    CompositeCommand,
    getHistory,
    getEngine,
    getProjectRoot,
    getCurrentSceneName,
    markSceneDirty,
    refreshOutliner,
    showToast,
    normalizePath,
    relativizePath,
    absolutizePath,
    showPicker,
    captureTransform,
    getSelectedObjectUUIDs,
    getSelectedFilePaths,
    getSelectedFilePath,
    getSelectedObjects,
    getSingleSelectedUUID
}) {
    let inspectorBootstrapController = null;

    function refreshInspector(...args) {
        if (!inspectorBootstrapController) return undefined;
        return inspectorBootstrapController.refreshInspector(...args);
    }

    function createInspectorSection(...args) {
        if (!inspectorBootstrapController) return '';
        return inspectorBootstrapController.createInspectorSection(...args);
    }

    function buildInspectorTabs(...args) {
        if (!inspectorBootstrapController) return '';
        return inspectorBootstrapController.buildInspectorTabs(...args);
    }

    inspectorBootstrapController = createInspectorBootstrapController({
        THREE,
        windowRef,
        documentRef,
        storage,
        createInspectorShellController,
        createSceneInspectorController,
        createDataInspectorController,
        createDataInspectorBindingController,
        createCameraRenderInspectorController,
        createLightRenderInspectorController,
        createParticleEmitterRenderInspectorController,
        createSpeakerAudioInspectorController,
        createRenderInspectorBindingController,
        createSpeakerAudioInspectorBindingController,
        createModelMaterialRenderInspectorController,
        createPhysicsInspectorController,
        createPhysicsInspectorBindingController,
        createLogicInspectorController,
        createLogicInspectorBindingController,
        createModelHierarchyRendererController,
        createFileInspectorController,
        createLogicScriptAttachmentController,
        createInspectorRebuildController,
        createInspectorRefreshController,
        createInspectorValueSyncController,
        createMaterialDropZoneController,
        createMaterialAssignmentController,
        createMaterialPersistenceController,
        createMaterialRefreshController,
        createMaterialSlotController,
        createMaterialTextureController,
        createRenderMeshController,
        PropertyChangeCommand,
        SetTransformCommand,
        CompositeCommand,
        getHistory,
        getEngine,
        getProjectRoot,
        getCurrentSceneName,
        markSceneDirty,
        refreshOutliner,
        showToast,
        normalizePath,
        relativizePath,
        absolutizePath,
        showPicker,
        captureTransform,
        getSelectedObjectUUIDs,
        getSelectedFilePaths,
        getSelectedFilePath,
        getSelectedObjects,
        getSingleSelectedUUID
    });

    return {
        refreshInspector,
        createInspectorSection,
        buildInspectorTabs
    };
}
