import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createAssetWorkspaceController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;

    if (!windowRef || !documentRef) return null;
    if (windowRef.__assetWorkspaceController) return windowRef.__assetWorkspaceController;

    const createAssetFileOperationsControllerRef = options.createAssetFileOperationsController || null;
    const createAssetContextMenuControllerRef = options.createAssetContextMenuController || null;
    const createMarqueeSelectionControllerRef = options.createMarqueeSelectionController || null;

    if (!createAssetFileOperationsControllerRef || !createAssetContextMenuControllerRef || !createMarqueeSelectionControllerRef) {
        return null;
    }

    const normalizePath = (...args) => (typeof options.normalizePath === 'function' ? options.normalizePath(...args) : args[0]);
    const loadDirectory = (...args) => (typeof options.loadDirectory === 'function' ? options.loadDirectory(...args) : undefined);
    const selectFile = (...args) => (typeof options.selectFile === 'function' ? options.selectFile(...args) : undefined);
    const refreshAssetSelection = (...args) => (typeof options.refreshAssetSelection === 'function' ? options.refreshAssetSelection(...args) : undefined);

    const getSelectedFilePaths = () => (typeof options.getSelectedFilePaths === 'function' ? options.getSelectedFilePaths() : []);
    const getSelectedFilePath = () => (typeof options.getSelectedFilePath === 'function' ? options.getSelectedFilePath() : null);
    const getClipboard = () => (typeof options.getClipboard === 'function' ? options.getClipboard() : null);
    const getProjectRoot = () => (typeof options.getProjectRoot === 'function' ? options.getProjectRoot() : (windowRef.projectRoot || ''));

    const setClipboard = (value) => {
        if (typeof options.setClipboard === 'function') return options.setClipboard(value);
        return value;
    };

    const setSelectedFilePaths = (value) => {
        if (typeof options.setSelectedFilePaths === 'function') return options.setSelectedFilePaths(value);
        return value;
    };

    const setSelectedFilePath = (value) => {
        if (typeof options.setSelectedFilePath === 'function') return options.setSelectedFilePath(value);
        return value;
    };

    const showContextMenu = (...args) => {
        if (typeof options.showContextMenu === 'function') return options.showContextMenu(...args);
        if (typeof windowRef.showContextMenu === 'function') return windowRef.showContextMenu(...args);
        return undefined;
    };

    const refreshAssetSidebar = (...args) => {
        if (typeof options.refreshAssetSidebar === 'function') return options.refreshAssetSidebar(...args);
        if (typeof windowRef.refreshAssetSidebar === 'function') return windowRef.refreshAssetSidebar(...args);
        return undefined;
    };

    const showToast = (...args) => {
        if (typeof options.showToast === 'function') return options.showToast(...args);
        if (typeof windowRef.showToast === 'function') return windowRef.showToast(...args);
        return undefined;
    };

    const getEditorModal = () => {
        if (typeof options.getEditorModal === 'function') return options.getEditorModal();
        return windowRef.EditorModal;
    };

    const assetFileOperationsController = createAssetFileOperationsControllerRef({
        windowRef,
        documentRef,
        normalizePath: (...args) => normalizePath(...args),
        getSelectedFilePaths: () => getSelectedFilePaths(),
        getSelectedFilePath: () => getSelectedFilePath(),
        getProjectRoot: () => getProjectRoot(),
        getClipboard: () => getClipboard(),
        setClipboard: (value) => setClipboard(value),
        getEditorModal: () => getEditorModal(),
        loadDirectory: (...args) => loadDirectory(...args),
        selectFile: (...args) => selectFile(...args),
        refreshAssetSelection: () => refreshAssetSelection(),
        refreshAssetSidebar: (...args) => refreshAssetSidebar(...args),
        showToast: (...args) => showToast(...args)
    });

    const assetContextMenuController = createAssetContextMenuControllerRef({
        windowRef,
        normalizePath: (...args) => normalizePath(...args),
        getSelectedFilePaths: () => getSelectedFilePaths(),
        getProjectRoot: () => getProjectRoot(),
        selectFile: (...args) => selectFile(...args),
        showContextMenu: (...args) => showContextMenu(...args)
    });

    const marqueeSelectionController = createMarqueeSelectionControllerRef({
        windowRef,
        documentRef,
        getSelectedFilePaths: () => getSelectedFilePaths(),
        setSelectedFilePaths: (value) => setSelectedFilePaths(value),
        setSelectedFilePath: (value) => setSelectedFilePath(value),
        selectFile: (...args) => selectFile(...args),
        refreshAssetSelection: () => refreshAssetSelection()
    });

    const controller = {
        assetFileOperationsController,
        assetContextMenuController,
        marqueeSelectionController,
        installGlobals() {
            windowRef.showFileContextMenu = (...args) => assetContextMenuController.showFileContextMenu(...args);
            windowRef.selectFile = (...args) => selectFile(...args);
            windowRef.refreshAssetSelection = (...args) => refreshAssetSelection(...args);
            windowRef.initMarquee = (...args) => marqueeSelectionController.initMarquee(...args);
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__assetWorkspaceController = controller;
    setEditorContextValue('assetWorkspaceController', controller);
    return controller;
}
