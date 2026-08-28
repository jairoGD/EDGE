export function createEditorCoreBootstrapController({
    THREE,
    windowRef,
    documentRef,
    storage,
    onStartupProgress,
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
}) {
    const reportStartupProgress = (value) => {
        const numeric = Number(value);
        if (!Number.isFinite(numeric)) return;
        if (typeof onStartupProgress === 'function') {
            onStartupProgress(numeric);
            return;
        }
        if (windowRef && typeof windowRef.__setStartupLoadingProgress === 'function') {
            windowRef.__setStartupLoadingProgress(numeric);
        }
    };

    reportStartupProgress(6);
    initializeEditorContext();
    reportStartupProgress(10);

    const editorFeedbackController = createEditorFeedbackController({
        windowRef,
        documentRef
    });
    const showToast = (...args) => editorFeedbackController.showToast(...args);
    reportStartupProgress(14);

    createDebugDisplayController({
        windowRef,
        documentRef,
        getEngine: () => windowRef.engineRef,
        getLayoutManager: () => windowRef.layoutMgr,
        getViewportHost: () => {
            const layoutMgr = windowRef.layoutMgr;
            if (layoutMgr && layoutMgr.panels && typeof layoutMgr.panels.forEach === 'function') {
                let resolved = null;
                layoutMgr.panels.forEach((panel) => {
                    if (resolved) return;
                    if (!panel || panel.type !== 'viewport') return;
                    const host = panel.content && typeof panel.content.querySelector === 'function'
                        ? panel.content.querySelector('#panel-viewport-container')
                        : null;
                    if (host) resolved = host;
                });
                if (resolved) return resolved;
            }
            return documentRef.getElementById('panel-viewport-container');
        },
        refreshDebugPanel: () => windowRef.refreshDebugPanel && windowRef.refreshDebugPanel()
    });

    createWorkspaceLayoutController({
        windowRef,
        storage,
        getLayoutManager: () => windowRef.layoutMgr,
        getEditorModal: () => windowRef.EditorModal,
        showToast: (...args) => showToast(...args)
    });

    createThemePreferencesBootstrapController({
        windowRef,
        getEditorContext: () => getEditorContext(),
        getEditorThemePresets: () => getEditorThemePresets(),
        getEditorThemeFields: () => getEditorThemeFields(),
        resolveEditorThemeState: (prefs) => resolveEditorThemeState(prefs),
        applyEditorTheme: (prefs, options) => applyEditorTheme(prefs, options),
        setEditorThemePreset: (prefs, themeId, options) => setEditorThemePreset(prefs, themeId, options),
        setEditorThemeColor: (prefs, fieldKey, value, options) => setEditorThemeColor(prefs, fieldKey, value, options),
        clearEditorThemeColorOverride: (prefs, fieldKey, options) => clearEditorThemeColorOverride(prefs, fieldKey, options),
        resetEditorThemeOverrides: (prefs, options) => resetEditorThemeOverrides(prefs, options),
        loadEditorPreferences: (prefs, options) => loadEditorPreferences(prefs, options),
        saveEditorPreferences: (prefs, options) => saveEditorPreferences(prefs, options),
        normalizeEditorTheme: (...args) => normalizeEditorTheme(...args)
    });

    const editorSelectionStore = {
        getSelectedObjectUUIDs,
        replaceSelectedObjectUUIDs,
        clearSelectedObjectUUIDs,
        isSelectedObjectUUID,
        toggleSelectedObjectUUID,
        getSingleSelectedObjectUUID
    };
    setEditorContextValue('selectionStore', editorSelectionStore);

    const projectTitleController = createProjectTitleController({
        windowRef,
        documentRef,
        getLayoutManager: () => windowRef.layoutMgr,
        getPrefabEditState: () => ({
            isPrefabEditMode: !!windowRef.isPrefabEditMode,
            editingPrefabPath: windowRef.editingPrefabPath || null
        }),
        initialProjectName: 'Untitled Project',
        initialSceneName: 'Untitled',
        initialSceneDirty: false
    });

    createTransformGizmoController({
        THREE,
        windowRef,
        documentRef,
        getEngine: () => windowRef.engineRef,
        getSelectedUUIDs: () => getSelectedObjectUUIDs(),
        getSingleSelectedUUID: () => windowRef.getSingleSelectedUUID ? windowRef.getSingleSelectedUUID() : getSingleSelectedObjectUUID(),
        getSelectedObjects: () => windowRef.getSelectedObjects ? windowRef.getSelectedObjects() : [],
        getPreviewTargetUUID: () => windowRef.lockedInspectorUUID || (windowRef.getSingleSelectedUUID ? windowRef.getSingleSelectedUUID() : getSingleSelectedObjectUUID()),
        SetTransformCommand,
        CompositeCommand
    });
    reportStartupProgress(18);

    startEditorBootstrap({
        onMarkSceneDirty: () => windowRef.markSceneDirty && windowRef.markSceneDirty(),
        onRefreshDebugPanel: () => windowRef.refreshDebugPanel && windowRef.refreshDebugPanel(),
        onInitGizmos: () => windowRef.initGizmos && windowRef.initGizmos(),
        getGameControllerData: () => windowRef.gcData || {},
        onProgress: (value) => reportStartupProgress(value)
    });

    return {
        showToast: (...args) => showToast(...args),
        updateTitle: (...args) => projectTitleController.updateTitle(...args),
        markSceneDirty: (...args) => projectTitleController.markSceneDirty(...args),
        markSceneClean: (...args) => projectTitleController.markSceneClean(...args),
        setProjectName: (...args) => projectTitleController.setProjectName(...args),
        setCurrentSceneName: (...args) => projectTitleController.setCurrentSceneName(...args),
        getCurrentSceneName: (...args) => projectTitleController.getCurrentSceneName(...args)
    };
}
