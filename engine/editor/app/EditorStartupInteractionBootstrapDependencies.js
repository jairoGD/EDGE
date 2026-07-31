import { createEditorStartupBootstrapController } from './EditorStartupBootstrapController.js?v=1';
import { createEditorRuntimeHooksController } from '../ui/EditorRuntimeHooksController.js?v=2';
import { createPrefabEditModeController } from '../prefabs/PrefabEditModeController.js?v=8';
import { createAssetPanelsBootstrapController } from '../assets/AssetPanelsBootstrapController.js?v=3';
import { createAssetDirectoryController } from '../assets/AssetDirectoryController.js?v=29';
import { createAssetSidebarController } from '../assets/AssetSidebarController.js?v=12';
import { createEditorInteractionBootstrapController } from './EditorInteractionBootstrapController.js?v=3';
import { createPilotCameraController } from '../camera/PilotCameraController.js?v=2';
import { createRaycastController } from '../selection/RaycastController.js?v=1';
import { createEditorHotkeysController } from '../input/EditorHotkeysController.js?v=14';
import { createViewportInteractionController } from '../gizmos/ViewportInteractionController.js?v=32';
import { createContextActionPanelController } from '../ui/ContextActionPanelController.js?v=3';
import {
    DeleteObjectCommand,
    CompositeCommand,
    DuplicateObjectCommand,
    SetTransformCommand
} from '../history/Commands.js?v=13';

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
        createContextActionPanelController,
        DeleteObjectCommand,
        CompositeCommand,
        DuplicateObjectCommand,
        SetTransformCommand
    };
}
