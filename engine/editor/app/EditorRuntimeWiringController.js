import { createEditorStartupInteractionBootstrapController } from './EditorStartupInteractionBootstrapController.js?v=4';
import { getEditorStartupInteractionBootstrapDependencies } from './EditorStartupInteractionBootstrapDependencies.js?v=100';

export function wireEditorRuntimeStartup({
    THREE,
    windowRef,
    documentRef,
    editorWorkspaceInspectorOperationsController,
    showToast,
    updateTitle
}) {
    const refreshInspector = (...args) => editorWorkspaceInspectorOperationsController.refreshInspector(...args);
    const loadDirectory = (...args) => editorWorkspaceInspectorOperationsController.loadDirectory(...args);
    const refreshOutliner = (...args) => editorWorkspaceInspectorOperationsController.refreshOutliner(...args);
    const normalizePath = (...args) => editorWorkspaceInspectorOperationsController.normalizePath(...args);
    const relativizePath = (...args) => editorWorkspaceInspectorOperationsController.relativizePath(...args);
    const selectFile = (...args) => editorWorkspaceInspectorOperationsController.selectFile(...args);
    const assetBrowserController = editorWorkspaceInspectorOperationsController.getAssetBrowserController();

    windowRef.uiShowModelSelector = function (uuid, targetElement) {
        console.warn('uiShowModelSelector is deprecated.');
    };

    createEditorStartupInteractionBootstrapController({
        THREE,
        windowRef,
        documentRef,
        ...getEditorStartupInteractionBootstrapDependencies(),
        previewIntervalMs: 100,
        getEditorModal: () => windowRef.EditorModal,
        showToast: (...args) => showToast(...args),
        refreshOutliner: (...args) => refreshOutliner(...args),
        refreshInspector: (...args) => refreshInspector(...args),
        updateTitle: (...args) => updateTitle(...args),
        relativizePath: (...args) => relativizePath(...args),
        normalizePath: (...args) => normalizePath(...args),
        getProjectRoot: () => windowRef.projectRoot,
        getSelectedFilePaths: () => editorWorkspaceInspectorOperationsController.getSelectedFilePaths(),
        getClipboard: () => editorWorkspaceInspectorOperationsController.getClipboard(),
        selectFile: (...args) => selectFile(...args),
        refreshAssetSidebar: (...args) => windowRef.refreshAssetSidebar && windowRef.refreshAssetSidebar(...args),
        showContextMenu: (...args) => windowRef.showContextMenu && windowRef.showContextMenu(...args),
        resolveIsAssetBrowserHidden: (...args) => (
            (assetBrowserController && typeof assetBrowserController.isAssetBrowserHidden === 'function')
                ? assetBrowserController.isAssetBrowserHidden(...args)
                : ((windowRef.isAssetBrowserHidden && typeof windowRef.isAssetBrowserHidden === 'function')
                    ? windowRef.isAssetBrowserHidden(...args)
                    : false)
        ),
        uiIcon: (...args) => windowRef.uiIcon(...args),
        loadScene: (...args) => windowRef.loadScene && windowRef.loadScene(...args),
        getExpandedFolders: () => editorWorkspaceInspectorOperationsController.getExpandedFolders(),
        loadDirectory: (...args) => loadDirectory(...args),
        setAssetDirectoryController: (value) => editorWorkspaceInspectorOperationsController.setAssetDirectoryController(value),
        getEngine: () => windowRef.engineRef,
        getHistory: () => windowRef.historyRef,
        getLayoutManager: () => windowRef.layoutMgr,
        getCurrentSceneInitialCameraName: () => windowRef.currentSceneInitialCamera,
        getSelectedObjectUUIDs: () => editorWorkspaceInspectorOperationsController.getSelectedObjectUUIDs(),
        getSingleSelectedUUID: () => editorWorkspaceInspectorOperationsController.getSingleSelectedUUID(),
        setMode: (mode) => windowRef.setMode && windowRef.setMode(mode),
        clearSelection: (pushToHistory) => windowRef.clearSelection && windowRef.clearSelection(pushToHistory),
        captureTransform: (go) => editorWorkspaceInspectorOperationsController.captureTransform(go),
        getActiveGizmo: () => windowRef.activeGizmo,
        getIsLocal: () => windowRef.isLocal,
        updateInspectorValues: () => windowRef.updateInspectorValues && windowRef.updateInspectorValues(),
        getSelectedObjects: () => editorWorkspaceInspectorOperationsController.getSelectedObjects(),
        alertUser: (message) => alert(message),
        getCanvas: () => documentRef.querySelector('#gl-canvas'),
        lineThreshold: 0.05
    });
}

