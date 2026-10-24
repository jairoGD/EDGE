import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import { getActiveTransformTool, restoreActiveTransformTool } from '../gizmos/ActiveTransformTool.js?v=1';

const PROJECT_LAYOUT_PATH = '.edge-editor/workspace-layout.json';
const PROJECT_LAYOUT_VERSION = 1;

export function createWorkspaceLayoutController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    if (!windowRef) return null;
    if (windowRef.__workspaceLayoutController) return windowRef.__workspaceLayoutController;

    const getLayoutManager = () => (typeof options.getLayoutManager === 'function' ? options.getLayoutManager() : windowRef.layoutMgr);
    const getEditorModal = () => (typeof options.getEditorModal === 'function' ? options.getEditorModal() : windowRef.EditorModal);
    const getProjectRoot = () => String(windowRef.projectRoot || '').replace(/\\/g, '/').replace(/\/$/, '');
    const getLayoutPath = (projectRoot) => `${String(projectRoot).replace(/\\/g, '/').replace(/\/$/, '')}/${PROJECT_LAYOUT_PATH}`;
    const showToast = (...args) => {
        if (typeof options.showToast === 'function') {
            options.showToast(...args);
            return;
        }
        if (typeof windowRef.showToast === 'function') windowRef.showToast(...args);
    };

    async function saveProjectLayout(projectRoot = getProjectRoot()) {
        const layoutMgr = getLayoutManager();
        if (!projectRoot || !layoutMgr) return false;

        const layout = layoutMgr.serializeLayout();
        // Floating windows are session-only; only the docked tree belongs to the project.
        const content = JSON.stringify({
            version: PROJECT_LAYOUT_VERSION,
            activeTransformTool: getActiveTransformTool(windowRef),
            actionEditorOnlyShowSelectedChannels: windowRef.actionEditorOnlyShowSelectedChannels === true,
            layout: { docked: layout.docked, floating: [] }
        }, null, 2);
        const response = await windowRef.fetch('/api/save', {
            method: 'POST',
            body: JSON.stringify({ path: getLayoutPath(projectRoot), content })
        });
        if (!response.ok) throw new Error(`Could not save project layout (${response.status || 'unknown error'})`);
        return true;
    }

    async function loadProjectLayout(projectRoot = getProjectRoot()) {
        const layoutMgr = getLayoutManager();
        if (!projectRoot || !layoutMgr) return false;

        const response = await windowRef.fetch('/fs/read?path=' + encodeURIComponent(getLayoutPath(projectRoot)), {
            cache: 'no-store'
        });
        if (!response.ok) {
            if (response.status !== 404) console.warn('[WorkspaceLayout] Could not load project layout:', response.status);
            windowRef.actionEditorOnlyShowSelectedChannels = false;
            windowRef.uiActionEditorSetSelectionFilter?.(false);
            restoreActiveTransformTool(windowRef, 'translate');
            return false;
        }
        try {
            const saved = JSON.parse(await response.text());
            if (saved?.version !== PROJECT_LAYOUT_VERSION || !saved.layout?.docked) {
                throw new Error('Invalid project layout file');
            }
            windowRef.actionEditorOnlyShowSelectedChannels = saved.actionEditorOnlyShowSelectedChannels === true;
            layoutMgr.applyLayout({ docked: saved.layout.docked, floating: [] });
            windowRef.uiActionEditorSetSelectionFilter?.(windowRef.actionEditorOnlyShowSelectedChannels);
            restoreActiveTransformTool(windowRef, saved.activeTransformTool);
            return true;
        } catch (error) {
            console.warn('[WorkspaceLayout] Could not restore project layout:', error);
            windowRef.actionEditorOnlyShowSelectedChannels = false;
            windowRef.uiActionEditorSetSelectionFilter?.(false);
            restoreActiveTransformTool(windowRef, 'translate');
            return false;
        }
    }

    async function saveLayoutToStorage(options = {}) {
        try {
            const saved = await saveProjectLayout();
            if (!options.silent) showToast(saved ? 'Project layout saved' : 'Open a project to save its layout', saved ? undefined : 'error');
            return saved;
        } catch (error) {
            console.error('[WorkspaceLayout] Failed to save project layout:', error);
            if (!options.silent) showToast('Error saving project layout', 'error');
            return false;
        }
    }

    async function restoreDefaultLayout() {
        const editorModal = getEditorModal();
        const confirmed = editorModal && typeof editorModal.confirm === 'function'
            ? await editorModal.confirm('Restore Layout', 'Are you sure you want to restore the default workspace layout? This will clear your current arrangement.', true)
            : false;

        if (!confirmed) return;

        const layoutMgr = getLayoutManager();
        if (!layoutMgr) return;

        layoutMgr.resetToDefaultLayout();
        try {
            await saveProjectLayout();
            showToast('Default layout restored');
        } catch (error) {
            console.error('[WorkspaceLayout] Failed to save default project layout:', error);
            showToast('Default layout restored, but could not be saved', 'error');
        }
    }

    const controller = {
        saveProjectLayout,
        loadProjectLayout,
        saveLayoutToStorage,
        restoreDefaultLayout
    };

    windowRef.saveLayoutToStorage = saveLayoutToStorage;
    windowRef.restoreDefaultLayout = restoreDefaultLayout;
    windowRef.__workspaceLayoutController = controller;
    setEditorContextValue('workspaceLayoutController', controller);
    return controller;
}


