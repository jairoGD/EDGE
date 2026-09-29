import { createEditorStartupBootstrapController } from './EditorStartupBootstrapController.js?v=1';
import { createEditorRuntimeHooksController } from '../ui/EditorRuntimeHooksController.js?v=2';
import { createPrefabEditModeController } from '../prefabs/PrefabEditModeController.js?v=9';
import { createAssetPanelsBootstrapController } from '../assets/AssetPanelsBootstrapController.js?v=3';
import { createAssetDirectoryController } from '../assets/AssetDirectoryController.js?v=32';
import { createAssetSidebarController } from '../assets/AssetSidebarController.js?v=12';
import { createEditorInteractionBootstrapController } from './EditorInteractionBootstrapController.js?v=7';
import { createPilotCameraController } from '../camera/PilotCameraController.js?v=4';
import { createRaycastController } from '../selection/RaycastController.js?v=1';
import { createEditorHotkeysController } from '../input/EditorHotkeysController.js?v=31';
import { createViewportInteractionController } from '../gizmos/ViewportInteractionController.js?v=76';
import { createEditorIKController } from '../constraints/EditorIKController.js?v=39';
import { createActionEditorSceneAnimationService } from '../animation/ActionEditorSceneAnimationService.js?v=12';
import { createContextActionPanelController } from '../ui/ContextActionPanelController.js?v=3';
import {
    DeleteObjectCommand,
    CompositeCommand,
    DuplicateObjectCommand,
    SetTransformCommand
} from '../history/Commands.js?v=24';

export function getEditorStartupInteractionBootstrapDependencies() {
    return {
        createEditorStartupBootstrapController,
        createEditorRuntimeHooksController,
        createPrefabEditModeController,
        createAssetPanelsBootstrapController,
        createAssetDirectoryController,
        createAssetSidebarController,
        createEditorInteractionBootstrapController,
        createPilotCameraController,
        createRaycastController,
        createEditorHotkeysController,
        createViewportInteractionController,
        createEditorIKController,
        createActionEditorSceneAnimationService,
        createContextActionPanelController,
        DeleteObjectCommand,
        CompositeCommand,
        DuplicateObjectCommand,
        SetTransformCommand
    };
}
