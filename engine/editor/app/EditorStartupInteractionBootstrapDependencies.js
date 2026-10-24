import { createEditorStartupBootstrapController } from './EditorStartupBootstrapController.js?v=1';
import { createEditorRuntimeHooksController } from '../ui/EditorRuntimeHooksController.js?v=2';
import { createPrefabEditModeController } from '../prefabs/PrefabEditModeController.js?v=9';
import { createAssetPanelsBootstrapController } from '../assets/AssetPanelsBootstrapController.js?v=3';
import { createAssetDirectoryController } from '../assets/AssetDirectoryController.js?v=34';
import { createAssetSidebarController } from '../assets/AssetSidebarController.js?v=13';
import { createEditorInteractionBootstrapController } from './EditorInteractionBootstrapController.js?v=8';
import { createPilotCameraController } from '../camera/PilotCameraController.js?v=4';
import { createRaycastController } from '../selection/RaycastController.js?v=1';
import { createEditorHotkeysController } from '../input/EditorHotkeysController.js?v=36';
import { createViewportInteractionController } from '../gizmos/ViewportInteractionController.js?v=81';
import { createEditorIKController } from '../constraints/EditorIKController.js?v=48';
import { createActionEditorSceneAnimationService } from '../animation/ActionEditorSceneAnimationService.js?v=19';
import { createContextActionPanelController } from '../ui/ContextActionPanelController.js?v=4';
import { createViewportNavigationGizmoController } from '../camera/ViewportNavigationGizmoController.js?v=1';
import {
    DeleteObjectCommand,
    CompositeCommand,
    DuplicateObjectCommand,
    SetTransformCommand
} from '../history/Commands.js?v=28';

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
        createViewportNavigationGizmoController,
        DeleteObjectCommand,
        CompositeCommand,
        DuplicateObjectCommand,
        SetTransformCommand
    };
}
