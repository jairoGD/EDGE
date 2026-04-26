export function createEditorWorkspaceSelectionStateController({
    windowRef,
    getSelectedObjectUUIDs,
    isSelectedObjectUUID,
    toggleSelectedObjectUUID,
    getSingleSelectedObjectUUID,
    createSelectionHelpersController,
    applySelectionState,
    markSceneDirty,
    refreshOutliner,
    SelectionCommand,
    CreateObjectCommand
}) {
    let selectedObjectUUIDs = getSelectedObjectUUIDs();
    let selectedFilePaths = [];
    let selectedFilePath = null;
    let lastSelectedFilePath = null;
    let clipboard = null;
    const expandedFolders = new Set(['.']);

    windowRef.selectionSkeletonHelper = null;

    const selectionHelpersController = createSelectionHelpersController({
        windowRef,
        getSelectedUUIDs: () => selectedObjectUUIDs,
        isSelectedUUID: (uuid) => isSelectedObjectUUID(uuid),
        toggleSelectedUUID: (uuid) => toggleSelectedObjectUUID(uuid),
        applySelectionState: (uuids) => applySelectionState(uuids),
        getSingleSelectedUUID: () => getSingleSelectedObjectUUID(),
        getEngine: () => windowRef.engineRef,
        getHistory: () => windowRef.historyRef,
        markSceneDirty: () => markSceneDirty(),
        refreshOutliner: (...args) => refreshOutliner(...args),
        SelectionCommand,
        CreateObjectCommand
    });

    return {
        getSelectedObjectUUIDsState: () => selectedObjectUUIDs,
        getSelectedFilePaths: () => selectedFilePaths,
        setSelectedFilePaths: (value) => { selectedFilePaths = value; return value; },
        getSelectedFilePath: () => selectedFilePath,
        setSelectedFilePath: (value) => { selectedFilePath = value; return value; },
        getLastSelectedFilePath: () => lastSelectedFilePath,
        setLastSelectedFilePath: (value) => { lastSelectedFilePath = value; return value; },
        clearFileSelection: () => {
            selectedFilePaths = [];
            selectedFilePath = null;
            lastSelectedFilePath = null;
        },
        getClipboard: () => clipboard,
        setClipboard: (value) => { clipboard = value; return value; },
        getExpandedFolders: () => expandedFolders,
        getSelectedObjects: (...args) => selectionHelpersController.getSelectedObjects(...args),
        getSingleSelectedUUID: (...args) => selectionHelpersController.getSingleSelectedUUID(...args)
    };
}
