export function wireEditorWorkspaceBootstrapController({
    THREE,
    windowRef,
    documentRef,
    createEditorWorkspaceBootstrapController,
    createSelectionController,
    createAssetBrowserController,
    createAssetWorkspaceController,
    createAssetFileOperationsController,
    createAssetContextMenuController,
    createMarqueeSelectionController,
    createOutlinerRenameController,
    createOutlinerController,
    replaceSelectedObjectUUIDs,
    refreshInspector,
    showToast,
    selectionState,
    SelectionCommand,
    CreateObjectCommand,
    DeleteObjectCommand,
    DuplicateObjectCommand,
    CompositeCommand,
    ReparentCommand,
    PropertyChangeCommand
}) {
    let editorWorkspaceBootstrapController = null;

    function loadDirectory(...args) {
        if (!editorWorkspaceBootstrapController) return undefined;
        return editorWorkspaceBootstrapController.loadDirectory(...args);
    }

    function refreshOutliner(...args) {
        if (!editorWorkspaceBootstrapController) return undefined;
        return editorWorkspaceBootstrapController.refreshOutliner(...args);
    }

    editorWorkspaceBootstrapController = createEditorWorkspaceBootstrapController({
        THREE,
        windowRef,
        documentRef,
        createSelectionController,
        createAssetBrowserController,
        createAssetWorkspaceController,
        createAssetFileOperationsController,
        createAssetContextMenuController,
        createMarqueeSelectionController,
        createOutlinerRenameController,
        createOutlinerController,
        getEngine: () => windowRef.engineRef,
        getHistory: () => windowRef.historyRef,
        getCurrentMode: () => windowRef.currentMode,
        getSelectedObjectUUIDs: () => selectionState.getSelectedObjectUUIDsState(),
        replaceSelectedObjectUUIDs,
        getSelectedObjects: () => windowRef.getSelectedObjects ? windowRef.getSelectedObjects() : [],
        getLockedInspectorUUID: () => windowRef.lockedInspectorUUID,
        setLockedInspectorUUID: (value) => { windowRef.lockedInspectorUUID = value; },
        refreshInspector: (...args) => refreshInspector(...args),
        updateCameraPreview: () => windowRef.updateCameraPreview && windowRef.updateCameraPreview(),
        updateGizmoWithTarget: (target) => windowRef.updateGizmoWithTarget && windowRef.updateGizmoWithTarget(target),
        updateGizmoForMultiSelection: (objects) => windowRef.updateGizmoForMultiSelection && windowRef.updateGizmoForMultiSelection(objects),
        refreshTransformToolbarButtons: () => windowRef.refreshTransformToolbarButtons && windowRef.refreshTransformToolbarButtons(),
        setMode: (...args) => windowRef.setMode && windowRef.setMode(...args),
        SelectionCommand,
        clearFileSelection: () => selectionState.clearFileSelection(),
        getProjectRoot: () => windowRef.projectRoot,
        getSelectedFilePaths: () => selectionState.getSelectedFilePaths(),
        setSelectedFilePaths: (value) => selectionState.setSelectedFilePaths(value),
        getSelectedFilePath: () => selectionState.getSelectedFilePath(),
        setSelectedFilePath: (value) => selectionState.setSelectedFilePath(value),
        getLastSelectedFilePath: () => selectionState.getLastSelectedFilePath(),
        setLastSelectedFilePath: (value) => selectionState.setLastSelectedFilePath(value),
        clearObjectSelection: () => windowRef.clearSelection && windowRef.clearSelection(),
        clearGizmoTarget: () => windowRef.updateGizmoWithTarget && windowRef.updateGizmoWithTarget(null),
        getClipboard: () => selectionState.getClipboard(),
        setClipboard: (value) => selectionState.setClipboard(value),
        getEditorModal: () => windowRef.EditorModal,
        refreshAssetSidebar: (...args) => windowRef.refreshAssetSidebar && windowRef.refreshAssetSidebar(...args),
        showContextMenu: (...args) => windowRef.showContextMenu && windowRef.showContextMenu(...args),
        showToast: (...args) => showToast(...args),
        getSingleSelectedUUID: (...args) => selectionState.getSingleSelectedUUID(...args),
        CreateObjectCommand,
        DeleteObjectCommand,
        DuplicateObjectCommand,
        CompositeCommand,
        ReparentCommand,
        PropertyChangeCommand
    });

    const assetBrowserController = editorWorkspaceBootstrapController.assetBrowserController;

    return {
        loadDirectory: (...args) => loadDirectory(...args),
        refreshOutliner: (...args) => refreshOutliner(...args),
        normalizePath: (...args) => editorWorkspaceBootstrapController.normalizePath(...args),
        relativizePath: (...args) => editorWorkspaceBootstrapController.relativizePath(...args),
        absolutizePath: (...args) => editorWorkspaceBootstrapController.absolutizePath(...args),
        selectFile: (...args) => editorWorkspaceBootstrapController.selectFile(...args),
        getAssetBrowserController: () => assetBrowserController,
        setAssetDirectoryController: (value) => editorWorkspaceBootstrapController && editorWorkspaceBootstrapController.setAssetDirectoryController(value)
    };
}
