import { initializeEditorContext, getEditorContext, setEditorContextValue } from './EditorContext.js?v=1';
import { startEditorBootstrap } from './EditorBootstrap.js?v=386';
import { createEditorFeedbackController } from '../ui/EditorFeedbackController.js?v=1';
import { createDebugDisplayController } from '../ui/DebugDisplayController.js?v=59';
import { createWorkspaceLayoutController } from '../ui/WorkspaceLayoutController.js?v=2';
import { createThemePreferencesBootstrapController } from '../theme/ThemePreferencesBootstrapController.js?v=1';
import {
    getEditorThemeFields,
    getEditorThemePresets,
    normalizeEditorTheme,
    resolveEditorThemeState,
    applyEditorTheme,
    setEditorThemePreset,
    setEditorThemeColor,
    clearEditorThemeColorOverride,
    resetEditorThemeOverrides
} from '../theme/ThemeController.js?v=2';
import { loadEditorPreferences, saveEditorPreferences } from '../state/PreferencesStore.js?v=15';
import {
    getSelectedObjectUUIDs,
    replaceSelectedObjectUUIDs,
    clearSelectedObjectUUIDs,
    isSelectedObjectUUID,
    toggleSelectedObjectUUID,
    getSingleSelectedObjectUUID
} from '../state/SelectionStore.js?v=1';
import { createProjectTitleController } from '../project/ProjectTitleController.js?v=1';
import { createTransformGizmoController } from '../gizmos/TransformGizmoController.js?v=19';
import { SetTransformCommand, CompositeCommand } from '../history/Commands.js?v=22';

export function getEditorCoreBootstrapDependencies() {
    return {
        initializeEditorContext,
        getEditorContext,
        setEditorContextValue,
        startEditorBootstrap,
        createEditorFeedbackController,
        createDebugDisplayController,
        createWorkspaceLayoutController,
        createThemePreferencesBootstrapController,
        getEditorThemeFields,
        getEditorThemePresets,
        normalizeEditorTheme,
        resolveEditorThemeState,
        applyEditorTheme,
        setEditorThemePreset,
        setEditorThemeColor,
        clearEditorThemeColorOverride,
        resetEditorThemeOverrides,
        loadEditorPreferences,
        saveEditorPreferences,
        getSelectedObjectUUIDs,
        replaceSelectedObjectUUIDs,
        clearSelectedObjectUUIDs,
        isSelectedObjectUUID,
        toggleSelectedObjectUUID,
        getSingleSelectedObjectUUID,
        createProjectTitleController,
        createTransformGizmoController,
        SetTransformCommand,
        CompositeCommand
    };
}



