import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createAssetPanelsBootstrapController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;

    if (!windowRef || !documentRef) return null;

    const createAssetDirectoryControllerRef = options.createAssetDirectoryController || null;
    const createAssetSidebarControllerRef = options.createAssetSidebarController || null;
    if (!createAssetDirectoryControllerRef || !createAssetSidebarControllerRef) return null;

    const normalizePath = (...args) => (typeof options.normalizePath === 'function' ? options.normalizePath(...args) : args[0]);
    const getProjectRoot = () => (typeof options.getProjectRoot === 'function' ? options.getProjectRoot() : windowRef.projectRoot);
    const getSelectedFilePaths = () => (typeof options.getSelectedFilePaths === 'function' ? options.getSelectedFilePaths() : []);
    const getClipboard = () => (typeof options.getClipboard === 'function' ? options.getClipboard() : null);
    const selectFile = (...args) => (typeof options.selectFile === 'function' ? options.selectFile(...args) : undefined);
    const refreshAssetSidebar = (...args) => {
        if (typeof options.refreshAssetSidebar === 'function') return options.refreshAssetSidebar(...args);
        if (typeof windowRef.refreshAssetSidebar === 'function') return windowRef.refreshAssetSidebar(...args);
        return undefined;
    };
    const showContextMenu = (...args) => {
        if (typeof options.showContextMenu === 'function') return options.showContextMenu(...args);
        if (typeof windowRef.showContextMenu === 'function') return windowRef.showContextMenu(...args);
        return undefined;
    };
    const resolveIsAssetBrowserHidden = (...args) => {
        if (typeof options.resolveIsAssetBrowserHidden === 'function') return options.resolveIsAssetBrowserHidden(...args);
        if (typeof windowRef.isAssetBrowserHidden === 'function') return windowRef.isAssetBrowserHidden(...args);
        return false;
    };
    const uiIcon = (...args) => {
        if (typeof options.uiIcon === 'function') return options.uiIcon(...args);
        if (typeof windowRef.uiIcon === 'function') return windowRef.uiIcon(...args);
        return '';
    };
    const loadScene = (...args) => {
        if (typeof options.loadScene === 'function') return options.loadScene(...args);
        if (typeof windowRef.loadScene === 'function') return windowRef.loadScene(...args);
        return undefined;
    };
    const getExpandedFolders = () => (typeof options.getExpandedFolders === 'function' ? options.getExpandedFolders() : new Set(['.']));

    const assetDirectoryController = createAssetDirectoryControllerRef({
        windowRef,
        documentRef,
        normalizePath: (...args) => normalizePath(...args),
        getProjectRoot: () => getProjectRoot(),
        getSelectedFilePaths: () => getSelectedFilePaths(),
        getClipboard: () => getClipboard(),
        selectFile: (...args) => selectFile(...args),
        refreshAssetSidebar: (...args) => refreshAssetSidebar(...args),
        showContextMenu: (...args) => showContextMenu(...args),
        isAssetBrowserHidden: (...args) => resolveIsAssetBrowserHidden(...args),
        uiIcon: (...args) => uiIcon(...args),
        loadScene: (...args) => loadScene(...args)
    });

    const assetSidebarController = createAssetSidebarControllerRef({
        windowRef,
        documentRef,
        normalizePath: (...args) => normalizePath(...args),
        getProjectRoot: () => getProjectRoot(),
        getExpandedFolders: () => getExpandedFolders(),
        getSelectedFilePaths: () => getSelectedFilePaths(),
        loadDirectory: (...args) => (assetDirectoryController && typeof assetDirectoryController.loadDirectory === 'function'
            ? assetDirectoryController.loadDirectory(...args)
            : undefined),
        isAssetBrowserHidden: (...args) => resolveIsAssetBrowserHidden(...args),
        uiIcon: (...args) => uiIcon(...args)
    });

    const controller = {
        assetDirectoryController,
        assetSidebarController
    };

    windowRef.__assetPanelsBootstrapController = controller;
    setEditorContextValue('assetPanelsBootstrapController', controller);
    return controller;
}
