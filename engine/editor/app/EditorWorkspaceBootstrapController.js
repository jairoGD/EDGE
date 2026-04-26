import { setEditorContextValue } from './EditorContext.js?v=1';

export function createEditorWorkspaceBootstrapController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;

    if (!windowRef || !documentRef) return null;
    if (windowRef.__editorWorkspaceBootstrapController) return windowRef.__editorWorkspaceBootstrapController;

    const createSelectionControllerRef = options.createSelectionController || null;
    const createAssetBrowserControllerRef = options.createAssetBrowserController || null;
    const createAssetWorkspaceControllerRef = options.createAssetWorkspaceController || null;
    const createAssetFileOperationsControllerRef = options.createAssetFileOperationsController || null;
    const createAssetContextMenuControllerRef = options.createAssetContextMenuController || null;
    const createMarqueeSelectionControllerRef = options.createMarqueeSelectionController || null;
    const createOutlinerRenameControllerRef = options.createOutlinerRenameController || null;
    const createOutlinerControllerRef = options.createOutlinerController || null;

    if (!createSelectionControllerRef
        || !createAssetBrowserControllerRef
        || !createAssetWorkspaceControllerRef
        || !createAssetFileOperationsControllerRef
        || !createAssetContextMenuControllerRef
        || !createMarqueeSelectionControllerRef
        || !createOutlinerRenameControllerRef
        || !createOutlinerControllerRef) {
        return null;
    }

    const THREE = options.THREE || globalThis.THREE;

    let assetBrowserController = null;
    let assetDirectoryController = null;
    let outlinerController = null;

    function refreshInspector(...args) {
        if (typeof options.refreshInspector === 'function') return options.refreshInspector(...args);
        return undefined;
    }

    function refreshAssetSelection(...args) {
        if (!assetBrowserController || typeof assetBrowserController.refreshAssetSelection !== 'function') return undefined;
        return assetBrowserController.refreshAssetSelection(...args);
    }

    function selectFile(...args) {
        if (!assetBrowserController || typeof assetBrowserController.selectFile !== 'function') return undefined;
        return assetBrowserController.selectFile(...args);
    }

    function normalizePath(...args) {
        if (assetBrowserController && typeof assetBrowserController.normalizePath === 'function') {
            return assetBrowserController.normalizePath(...args);
        }
        return args[0];
    }

    function relativizePath(...args) {
        if (assetBrowserController && typeof assetBrowserController.relativizePath === 'function') {
            return assetBrowserController.relativizePath(...args);
        }
        return args[0];
    }

    function absolutizePath(...args) {
        if (assetBrowserController && typeof assetBrowserController.absolutizePath === 'function') {
            return assetBrowserController.absolutizePath(...args);
        }
        return args[0];
    }

    function loadDirectory(...args) {
        if (!assetDirectoryController || typeof assetDirectoryController.loadDirectory !== 'function') return undefined;
        return assetDirectoryController.loadDirectory(...args);
    }

    function refreshOutliner(...args) {
        if (!outlinerController || typeof outlinerController.refreshOutliner !== 'function') return undefined;
        return outlinerController.refreshOutliner(...args);
    }

    createSelectionControllerRef({
        THREE,
        windowRef: windowRef,
        getEngine: () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef),
        getHistory: () => (typeof options.getHistory === 'function' ? options.getHistory() : windowRef.historyRef),
        getCurrentMode: () => (typeof options.getCurrentMode === 'function' ? options.getCurrentMode() : windowRef.currentMode),
        getSelectedUUIDs: () => (typeof options.getSelectedObjectUUIDs === 'function' ? options.getSelectedObjectUUIDs() : []),
        getSelectedObjects: () => (typeof options.getSelectedObjects === 'function' ? options.getSelectedObjects() : []),
        getLockedInspectorUUID: () => (typeof options.getLockedInspectorUUID === 'function' ? options.getLockedInspectorUUID() : windowRef.lockedInspectorUUID),
        setLockedInspectorUUID: (value) => {
            if (typeof options.setLockedInspectorUUID === 'function') {
                options.setLockedInspectorUUID(value);
                return;
            }
            windowRef.lockedInspectorUUID = value;
        },
        replaceSelectedObjectUUIDs: (...args) => (typeof options.replaceSelectedObjectUUIDs === 'function' ? options.replaceSelectedObjectUUIDs(...args) : args[0]),
        refreshAssetSelection: () => refreshAssetSelection(),
        refreshOutliner: () => refreshOutliner(),
        refreshInspector: () => refreshInspector(),
        updateCameraPreview: () => (typeof options.updateCameraPreview === 'function' ? options.updateCameraPreview() : undefined),
        updateGizmoWithTarget: (...args) => (typeof options.updateGizmoWithTarget === 'function' ? options.updateGizmoWithTarget(...args) : undefined),
        updateGizmoForMultiSelection: (...args) => (typeof options.updateGizmoForMultiSelection === 'function' ? options.updateGizmoForMultiSelection(...args) : undefined),
        refreshTransformToolbarButtons: () => (typeof options.refreshTransformToolbarButtons === 'function' ? options.refreshTransformToolbarButtons() : undefined),
        setMode: (...args) => (typeof options.setMode === 'function' ? options.setMode(...args) : undefined),
        SelectionCommand: options.SelectionCommand,
        clearFileSelection: (...args) => (typeof options.clearFileSelection === 'function' ? options.clearFileSelection(...args) : undefined)
    });

    assetBrowserController = createAssetBrowserControllerRef({
        windowRef: windowRef,
        documentRef: documentRef,
        getProjectRoot: () => (typeof options.getProjectRoot === 'function' ? options.getProjectRoot() : windowRef.projectRoot),
        getSelectedFilePaths: () => (typeof options.getSelectedFilePaths === 'function' ? options.getSelectedFilePaths() : []),
        setSelectedFilePaths: (value) => (typeof options.setSelectedFilePaths === 'function' ? options.setSelectedFilePaths(value) : value),
        getSelectedFilePath: () => (typeof options.getSelectedFilePath === 'function' ? options.getSelectedFilePath() : null),
        setSelectedFilePath: (value) => (typeof options.setSelectedFilePath === 'function' ? options.setSelectedFilePath(value) : value),
        getLastSelectedFilePath: () => (typeof options.getLastSelectedFilePath === 'function' ? options.getLastSelectedFilePath() : null),
        setLastSelectedFilePath: (value) => (typeof options.setLastSelectedFilePath === 'function' ? options.setLastSelectedFilePath(value) : value),
        clearObjectSelection: (...args) => (typeof options.clearObjectSelection === 'function' ? options.clearObjectSelection(...args) : undefined),
        clearGizmoTarget: (...args) => (typeof options.clearGizmoTarget === 'function' ? options.clearGizmoTarget(...args) : undefined),
        refreshOutliner: () => refreshOutliner(),
        refreshInspector: () => refreshInspector(),
        getLockedInspectorUUID: () => (typeof options.getLockedInspectorUUID === 'function' ? options.getLockedInspectorUUID() : windowRef.lockedInspectorUUID)
    });

    createAssetWorkspaceControllerRef({
        windowRef: windowRef,
        documentRef: documentRef,
        createAssetFileOperationsController: createAssetFileOperationsControllerRef,
        createAssetContextMenuController: createAssetContextMenuControllerRef,
        createMarqueeSelectionController: createMarqueeSelectionControllerRef,
        normalizePath: (...args) => normalizePath(...args),
        loadDirectory: (...args) => loadDirectory(...args),
        selectFile: (...args) => selectFile(...args),
        refreshAssetSelection: (...args) => refreshAssetSelection(...args),
        getSelectedFilePaths: () => (typeof options.getSelectedFilePaths === 'function' ? options.getSelectedFilePaths() : []),
        getSelectedFilePath: () => (typeof options.getSelectedFilePath === 'function' ? options.getSelectedFilePath() : null),
        getProjectRoot: () => (typeof options.getProjectRoot === 'function' ? options.getProjectRoot() : windowRef.projectRoot),
        getClipboard: () => (typeof options.getClipboard === 'function' ? options.getClipboard() : null),
        setClipboard: (value) => (typeof options.setClipboard === 'function' ? options.setClipboard(value) : value),
        setSelectedFilePaths: (value) => (typeof options.setSelectedFilePaths === 'function' ? options.setSelectedFilePaths(value) : value),
        setSelectedFilePath: (value) => (typeof options.setSelectedFilePath === 'function' ? options.setSelectedFilePath(value) : value),
        getEditorModal: () => (typeof options.getEditorModal === 'function' ? options.getEditorModal() : windowRef.EditorModal),
        refreshAssetSidebar: (...args) => (typeof options.refreshAssetSidebar === 'function' ? options.refreshAssetSidebar(...args) : undefined),
        showContextMenu: (...args) => (typeof options.showContextMenu === 'function' ? options.showContextMenu(...args) : undefined),
        showToast: (...args) => (typeof options.showToast === 'function' ? options.showToast(...args) : undefined)
    });

    if (!windowRef.hierarchyExpandedState || typeof windowRef.hierarchyExpandedState !== 'object') {
        windowRef.hierarchyExpandedState = {};
    }

    createOutlinerRenameControllerRef({
        windowRef: windowRef,
        documentRef: documentRef,
        getSingleSelectedUUID: () => (typeof options.getSingleSelectedUUID === 'function' ? options.getSingleSelectedUUID() : null),
        getSelectedObjectUUIDs: () => (typeof options.getSelectedObjectUUIDs === 'function' ? options.getSelectedObjectUUIDs() : []),
        getEngine: () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef),
        getHistory: () => (typeof options.getHistory === 'function' ? options.getHistory() : windowRef.historyRef),
        refreshOutliner: () => refreshOutliner(),
        PropertyChangeCommand: options.PropertyChangeCommand,
        CompositeCommand: options.CompositeCommand
    });

    outlinerController = createOutlinerControllerRef({
        windowRef: windowRef,
        documentRef: documentRef,
        CreateObjectCommand: options.CreateObjectCommand,
        DeleteObjectCommand: options.DeleteObjectCommand,
        DuplicateObjectCommand: options.DuplicateObjectCommand,
        CompositeCommand: options.CompositeCommand,
        SelectionCommand: options.SelectionCommand,
        ReparentCommand: options.ReparentCommand
    });

    const controller = {
        get assetBrowserController() {
            return assetBrowserController;
        },
        normalizePath: (...args) => normalizePath(...args),
        relativizePath: (...args) => relativizePath(...args),
        absolutizePath: (...args) => absolutizePath(...args),
        refreshAssetSelection: (...args) => refreshAssetSelection(...args),
        selectFile: (...args) => selectFile(...args),
        loadDirectory: (...args) => loadDirectory(...args),
        refreshOutliner: (...args) => refreshOutliner(...args),
        setAssetDirectoryController(value) {
            assetDirectoryController = value || null;
            return assetDirectoryController;
        },
        getAssetDirectoryController() {
            return assetDirectoryController;
        }
    };

    windowRef.__editorWorkspaceBootstrapController = controller;
    setEditorContextValue('editorWorkspaceBootstrapController', controller);
    return controller;
}
