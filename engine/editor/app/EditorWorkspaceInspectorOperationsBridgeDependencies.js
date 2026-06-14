import {
    getSelectedObjectUUIDs,
    replaceSelectedObjectUUIDs,
    isSelectedObjectUUID,
    toggleSelectedObjectUUID,
    getSingleSelectedObjectUUID
} from '../state/SelectionStore.js?v=1';
import { createSelectionHelpersController } from '../selection/SelectionHelpersController.js?v=1';
import { createEditorWorkspaceBootstrapController } from './EditorWorkspaceBootstrapController.js?v=5';
import { createEditorInspectorBootstrapFacadeController } from '../inspector/EditorInspectorBootstrapFacadeController.js?v=2';
import { createEditorOperationsBootstrapController } from './EditorOperationsBootstrapController.js?v=1';
import { createSelectionController } from '../selection/SelectionController.js?v=3';
import { createAssetBrowserController } from '../assets/AssetBrowserController.js?v=1';
import { createAssetWorkspaceController } from '../assets/AssetWorkspaceController.js?v=2';
import { createAssetFileOperationsController } from '../assets/AssetFileOperationsController.js?v=5';
import { createAssetContextMenuController } from '../assets/AssetContextMenuController.js?v=6';
import { createMarqueeSelectionController } from '../assets/MarqueeSelectionController.js?v=1';
import { createOutlinerRenameController } from '../outliner/OutlinerRenameController.js?v=3';
import { createOutlinerController } from '../outliner/OutlinerController.js?v=23';
import { createInspectorShellController } from '../inspector/InspectorShellController.js?v=9';
import { createSceneInspectorController } from '../inspector/SceneInspectorController.js?v=10';
import { createDataInspectorController } from '../inspector/DataInspectorController.js?v=3';
import { createDataInspectorBindingController } from '../inspector/DataInspectorBindingController.js?v=3';
import { createCameraRenderInspectorController } from '../inspector/CameraRenderInspectorController.js?v=1';
import { createLightRenderInspectorController } from '../inspector/LightRenderInspectorController.js?v=2';
import { createParticleEmitterRenderInspectorController } from '../inspector/ParticleEmitterRenderInspectorController.js?v=5';
import { createSpeakerAudioInspectorController } from '../inspector/SpeakerAudioInspectorController.js?v=1';
import { createRenderInspectorBindingController } from '../inspector/RenderInspectorBindingController.js?v=8';
import { createSpeakerAudioInspectorBindingController } from '../inspector/SpeakerAudioInspectorBindingController.js?v=1';
import { createModelMaterialRenderInspectorController } from '../inspector/ModelMaterialRenderInspectorController.js?v=1';
import { createPhysicsInspectorController } from '../inspector/PhysicsInspectorController.js?v=2';
import { createPhysicsInspectorBindingController } from '../inspector/PhysicsInspectorBindingController.js?v=2';
import { createLogicInspectorController } from '../inspector/LogicInspectorController.js?v=4';
import { createLogicInspectorBindingController } from '../inspector/LogicInspectorBindingController.js?v=4';
import { createModelHierarchyRendererController } from '../inspector/ModelHierarchyRendererController.js?v=1';
import { createFileInspectorController } from '../inspector/FileInspectorController.js?v=1';
import { createLogicScriptAttachmentController } from '../inspector/LogicScriptAttachmentController.js?v=3';
import { createInspectorRebuildController } from '../inspector/InspectorRebuildController.js?v=10';
import { createInspectorRefreshController } from '../inspector/InspectorRefreshController.js?v=2';
import { createInspectorValueSyncController } from '../inspector/InspectorValueSyncController.js?v=2';
import { createMaterialDropZoneController } from '../inspector/MaterialDropZoneController.js?v=1';
import { createMaterialAssignmentController } from '../inspector/MaterialAssignmentController.js?v=1';
import { createMaterialPersistenceController } from '../inspector/MaterialPersistenceController.js?v=28';
import { createMaterialRefreshController } from '../inspector/MaterialRefreshController.js?v=2';
import { createMaterialSlotController } from '../inspector/MaterialSlotController.js?v=1';
import { createMaterialTextureController } from '../inspector/MaterialTextureController.js?v=24';
import { createRenderMeshController } from '../inspector/RenderMeshController.js?v=1';
import { createPrefabActionsController } from '../prefabs/PrefabActionsController.js?v=5';
import { createPrefabViewportDropController } from '../prefabs/PrefabViewportDropController.js?v=3';
import { createObjectCreationController } from '../ui/ObjectCreationController.js?v=1';
import { createAnchoredPanelController } from '../ui/AnchoredPanelController.js?v=1';
import { createContextMenuController } from '../ui/ContextMenuController.js?v=2';
import { createFilePickerController } from '../ui/FilePickerController.js?v=11';
import { createProjectWorkflowBootstrapController } from '../project/ProjectWorkflowBootstrapController.js?v=22';
import { createInspectorToolsBootstrapController } from '../inspector/InspectorToolsBootstrapController.js?v=1';
import { createProjectSceneController } from '../project/ProjectSceneController.js?v=4';
import { createProjectAssetCreationController } from '../project/ProjectAssetCreationController.js?v=2';
import { createProjectImportController } from '../project/ProjectImportController.js?v=13';
import { createGameControllerUIController } from '../project/GameControllerUIController.js?v=6';
import { createGameControllerDataController } from '../project/GameControllerDataController.js?v=5';
import { createProjectManagerController } from '../project/ProjectManagerController.js?v=1';
import { createProjectLifecycleController } from '../project/ProjectLifecycleController.js?v=15';
import { createProjectSaveController } from '../project/ProjectSaveController.js?v=3';
import { createProjectPlayController } from '../project/ProjectPlayController.js?v=3';
import { createTagController } from '../inspector/TagController.js?v=2';
import { createModelPickerController } from '../inspector/ModelPickerController.js?v=1';
import { createMaterialPickerController } from '../inspector/MaterialPickerController.js?v=1';
import { createTexturePickerController } from '../inspector/TexturePickerController.js?v=2';
import { createTextureLayerPickerController } from '../inspector/TextureLayerPickerController.js?v=1';
import { createTextureLayerAnimationController } from '../inspector/TextureLayerAnimationController.js?v=1';
import { createTextureLayerController } from '../inspector/TextureLayerController.js?v=2';
import { createTextureLayerAnimationActionsController } from '../inspector/TextureLayerAnimationActionsController.js?v=1';
import { createTextureLayerPropertyController } from '../inspector/TextureLayerPropertyController.js?v=1';
import { createMaterialInspectorUIController } from '../inspector/MaterialInspectorUIController.js?v=28';
import {
    CreateObjectCommand,
    DeleteObjectCommand,
    DuplicateObjectCommand,
    ReparentCommand,
    PropertyChangeCommand,
    SelectionCommand,
    SetTransformCommand,
    CompositeCommand
} from '../history/Commands.js?v=13';

export function getEditorWorkspaceInspectorOperationsBridgeDependencies() {
    return {
        getSelectedObjectUUIDs,
        replaceSelectedObjectUUIDs,
        isSelectedObjectUUID,
        toggleSelectedObjectUUID,
        getSingleSelectedObjectUUID,
        createSelectionHelpersController,
        createEditorWorkspaceBootstrapController,
        createEditorInspectorBootstrapFacadeController,
        createEditorOperationsBootstrapController,
        createSelectionController,
        createAssetBrowserController,
        createAssetWorkspaceController,
        createAssetFileOperationsController,
        createAssetContextMenuController,
        createMarqueeSelectionController,
        createOutlinerRenameController,
        createOutlinerController,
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
        createPrefabActionsController,
        createPrefabViewportDropController,
        createObjectCreationController,
        createAnchoredPanelController,
        createContextMenuController,
        createFilePickerController,
        createProjectWorkflowBootstrapController,
        createInspectorToolsBootstrapController,
        createProjectSceneController,
        createProjectAssetCreationController,
        createProjectImportController,
        createGameControllerUIController,
        createGameControllerDataController,
        createProjectManagerController,
        createProjectLifecycleController,
        createProjectSaveController,
        createProjectPlayController,
        createTagController,
        createModelPickerController,
        createMaterialPickerController,
        createTexturePickerController,
        createTextureLayerPickerController,
        createTextureLayerAnimationController,
        createTextureLayerController,
        createTextureLayerAnimationActionsController,
        createTextureLayerPropertyController,
        createMaterialInspectorUIController,
        CreateObjectCommand,
        DeleteObjectCommand,
        DuplicateObjectCommand,
        ReparentCommand,
        PropertyChangeCommand,
        SelectionCommand,
        SetTransformCommand,
        CompositeCommand
    };
}




