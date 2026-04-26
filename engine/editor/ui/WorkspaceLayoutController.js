import { setEditorContextValue } from '../app/EditorContext.js?v=1';

const DEFAULT_LAYOUT_STORAGE_KEY = 'EDGE_editor_layout';
const LAYOUT_STORAGE_FORMAT_VERSION = 2;
const AUTO_LAYOUT_PERSISTENCE_ENABLED = false;

export function createWorkspaceLayoutController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const storageRef = options.storage || windowRef?.localStorage;

    if (!windowRef || !storageRef) return null;
    if (windowRef.__workspaceLayoutController) return windowRef.__workspaceLayoutController;

    const getLayoutManager = () => (typeof options.getLayoutManager === 'function' ? options.getLayoutManager() : windowRef.layoutMgr);
    const getEditorModal = () => (typeof options.getEditorModal === 'function' ? options.getEditorModal() : windowRef.EditorModal);
    const getStorageKey = () => options.storageKey || DEFAULT_LAYOUT_STORAGE_KEY;
    const showToast = (...args) => {
        if (typeof options.showToast === 'function') {
            options.showToast(...args);
            return;
        }
        if (typeof windowRef.showToast === 'function') windowRef.showToast(...args);
    };

    function saveLayoutToStorage(options = {}) {
        const layoutMgr = getLayoutManager();
        if (!layoutMgr) return;

        const layoutData = layoutMgr.serializeLayout();
        const includeFloating = options.includeFloating === true;
        if (!includeFloating && layoutData && Array.isArray(layoutData.floating)) {
            layoutData.floating = [];
        }
        storageRef.setItem(getStorageKey(), JSON.stringify({
            version: LAYOUT_STORAGE_FORMAT_VERSION,
            savedManually: options.manual !== false,
            layout: layoutData
        }));
        if (!options || options.silent !== true) {
            showToast('Layout saved to browser storage');
        }
    }

    async function restoreDefaultLayout() {
        const editorModal = getEditorModal();
        const confirmed = editorModal && typeof editorModal.confirm === 'function'
            ? await editorModal.confirm('Restore Layout', 'Are you sure you want to restore the default workspace layout? This will clear your current arrangement.', true)
            : false;

        if (!confirmed) return;

        storageRef.removeItem(getStorageKey());
        const layoutMgr = getLayoutManager();
        if (!layoutMgr) return;

        layoutMgr.resetToDefaultLayout();
        showToast('Default layout restored');
    }

    function installGlobals() {
        windowRef.saveLayoutToStorage = saveLayoutToStorage;
        windowRef.restoreDefaultLayout = restoreDefaultLayout;
    }

    function installListeners() {
        if (!AUTO_LAYOUT_PERSISTENCE_ENABLED) return;
        if (windowRef.__workspaceLayoutPersistenceInstalled) return;
        const persistNow = () => {
            try {
                saveLayoutToStorage({ silent: true, manual: false });
            } catch (_error) {
                // ignored
            }
        };
        windowRef.addEventListener('beforeunload', persistNow);
        windowRef.addEventListener('pagehide', persistNow);
        windowRef.__workspaceLayoutPersistenceInstalled = true;
    }

    const controller = {
        saveLayoutToStorage,
        restoreDefaultLayout,
        installGlobals,
        installListeners
    };

    installGlobals();
    installListeners();
    windowRef.__workspaceLayoutController = controller;
    setEditorContextValue('workspaceLayoutController', controller);
    return controller;
}


