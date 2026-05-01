import { setEditorContextValue } from './EditorContext.js?v=1';

export function createEditorStartupBootstrapController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;

    if (!windowRef || !documentRef) return null;
    if (windowRef.__editorStartupBootstrapController) return windowRef.__editorStartupBootstrapController;

    const createEditorRuntimeHooksControllerRef = options.createEditorRuntimeHooksController || null;
    const createPrefabEditModeControllerRef = options.createPrefabEditModeController || null;
    const createAssetPanelsBootstrapControllerRef = options.createAssetPanelsBootstrapController || null;

    if (!createEditorRuntimeHooksControllerRef
        || !createPrefabEditModeControllerRef
        || !createAssetPanelsBootstrapControllerRef) {
        return null;
    }

    const THREE = options.THREE || globalThis.THREE;

    const refreshOutliner = (...args) => (typeof options.refreshOutliner === 'function' ? options.refreshOutliner(...args) : undefined);
    const refreshInspector = (...args) => (typeof options.refreshInspector === 'function' ? options.refreshInspector(...args) : undefined);
    const updateTitle = (...args) => (typeof options.updateTitle === 'function' ? options.updateTitle(...args) : undefined);
    const relativizePath = (...args) => (typeof options.relativizePath === 'function' ? options.relativizePath(...args) : args[0]);
    const normalizePath = (...args) => (typeof options.normalizePath === 'function' ? options.normalizePath(...args) : args[0]);
    const loadDirectory = (...args) => (typeof options.loadDirectory === 'function' ? options.loadDirectory(...args) : undefined);
    const selectFile = (...args) => (typeof options.selectFile === 'function' ? options.selectFile(...args) : undefined);
    const showToast = (...args) => (typeof options.showToast === 'function' ? options.showToast(...args) : undefined);

    createEditorRuntimeHooksControllerRef({
        windowRef: windowRef,
        documentRef: documentRef,
        getUpdateCameraPreview: () => windowRef.updateCameraPreview,
        previewIntervalMs: options.previewIntervalMs !== undefined ? options.previewIntervalMs : 100
    });

    if (typeof windowRef.setMode !== 'function') windowRef.setMode = () => { };
    if (typeof windowRef.toggleLocal !== 'function') windowRef.toggleLocal = () => { };
    if (typeof windowRef.toggleSnap !== 'function') windowRef.toggleSnap = () => { };
    if (typeof windowRef.loadDirectory !== 'function') windowRef.loadDirectory = () => { };

    windowRef.projectRoot = null;
    setEditorContextValue('projectRoot', null);

    createPrefabEditModeControllerRef({
        windowRef: windowRef,
        documentRef: documentRef,
        THREE,
        getEditorModal: () => (typeof options.getEditorModal === 'function' ? options.getEditorModal() : windowRef.EditorModal),
        showToast: (...args) => showToast(...args),
        refreshOutliner: (...args) => refreshOutliner(...args),
        refreshInspector: (...args) => refreshInspector(...args),
        updateTitle: (...args) => updateTitle(...args),
        relativizePath: (...args) => relativizePath(...args)
    });

    const assetPanelsBootstrap = createAssetPanelsBootstrapControllerRef({
        windowRef: windowRef,
        documentRef: documentRef,
        createAssetDirectoryController: options.createAssetDirectoryController,
        createAssetSidebarController: options.createAssetSidebarController,
        normalizePath: (...args) => normalizePath(...args),
        getProjectRoot: () => (typeof options.getProjectRoot === 'function' ? options.getProjectRoot() : windowRef.projectRoot),
        getSelectedFilePaths: () => (typeof options.getSelectedFilePaths === 'function' ? options.getSelectedFilePaths() : []),
        getClipboard: () => (typeof options.getClipboard === 'function' ? options.getClipboard() : null),
        selectFile: (...args) => selectFile(...args),
        refreshAssetSidebar: (...args) => (typeof options.refreshAssetSidebar === 'function' ? options.refreshAssetSidebar(...args) : undefined),
        showContextMenu: (...args) => (typeof options.showContextMenu === 'function' ? options.showContextMenu(...args) : undefined),
        resolveIsAssetBrowserHidden: (...args) => {
            if (typeof options.resolveIsAssetBrowserHidden === 'function') {
                return options.resolveIsAssetBrowserHidden(...args);
            }
            return false;
        },
        uiIcon: (...args) => (typeof options.uiIcon === 'function' ? options.uiIcon(...args) : ''),
        loadScene: (...args) => (typeof options.loadScene === 'function' ? options.loadScene(...args) : undefined),
        getExpandedFolders: () => (typeof options.getExpandedFolders === 'function' ? options.getExpandedFolders() : new Set(['.'])),
        loadDirectory: (...args) => loadDirectory(...args)
    });

    if (assetPanelsBootstrap
        && assetPanelsBootstrap.assetDirectoryController
        && typeof options.setAssetDirectoryController === 'function') {
        options.setAssetDirectoryController(assetPanelsBootstrap.assetDirectoryController);
    }

    windowRef.refreshOutliner = (...args) => refreshOutliner(...args);

    updateTitle();
    if (windowRef.showProjectManager) windowRef.showProjectManager();

    const controller = {
        assetPanelsBootstrap,
        refreshOutliner: (...args) => refreshOutliner(...args),
        loadDirectory: (...args) => loadDirectory(...args)
    };

    windowRef.__editorStartupBootstrapController = controller;
    setEditorContextValue('editorStartupBootstrapController', controller);
    return controller;
}
