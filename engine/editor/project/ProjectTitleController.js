import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createProjectTitleController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || (windowRef ? windowRef.document : globalThis.document);

    if (!windowRef || !documentRef) return null;
    if (windowRef.__projectTitleController) return windowRef.__projectTitleController;

    let currentProjectName = options.initialProjectName || 'Untitled Project';
    let currentSceneName = options.initialSceneName || 'Untitled';
    let sceneDirty = !!options.initialSceneDirty;

    const getLayoutManager = () => (typeof options.getLayoutManager === 'function' ? options.getLayoutManager() : windowRef.layoutMgr);
    const getPrefabEditState = () => {
        if (typeof options.getPrefabEditState === 'function') {
            return options.getPrefabEditState() || {};
        }
        return {
            isPrefabEditMode: !!windowRef.isPrefabEditMode,
            editingPrefabPath: windowRef.editingPrefabPath || null
        };
    };

    function getCurrentProjectName() {
        return currentProjectName;
    }

    function getCurrentSceneName() {
        return currentSceneName;
    }

    function isSceneDirty() {
        return sceneDirty;
    }

    function updateTitle() {
        const dirtyIndicator = sceneDirty ? ' (*) ' : '';
        let title = `EDGE: ${currentProjectName} -[${currentSceneName}] ${dirtyIndicator} `;

        const prefabState = getPrefabEditState();
        if (prefabState.isPrefabEditMode && prefabState.editingPrefabPath) {
            const prefabName = String(prefabState.editingPrefabPath).split('/').pop();
            title = `EDITING PREFAB: ${prefabName} (EDGE)`;
        }

        documentRef.title = title;

        const layoutMgr = getLayoutManager();
        const panels = layoutMgr && layoutMgr.panels ? Array.from(layoutMgr.panels) : [];
        panels.forEach((panel) => {
            if (!panel || typeof panel.setInfo !== 'function') return;
            if (panel.type === 'viewport') {
                panel.setInfo(`${currentSceneName}${dirtyIndicator} `);
            } else {
                panel.setInfo('');
            }
        });

        return title;
    }

    function markSceneDirty() {
        if (!sceneDirty) {
            sceneDirty = true;
            updateTitle();
        }
    }

    function markSceneClean() {
        sceneDirty = false;
        updateTitle();
    }

    function setProjectName(name) {
        currentProjectName = name || 'Untitled Project';
        updateTitle();
        return currentProjectName;
    }

    function setCurrentSceneName(name, localOptions = {}) {
        currentSceneName = name || 'Untitled';
        if (localOptions.updateTitle !== false) {
            updateTitle();
        }
        return currentSceneName;
    }

    const controller = {
        updateTitle,
        markSceneDirty,
        markSceneClean,
        setProjectName,
        setCurrentSceneName,
        getCurrentProjectName,
        getCurrentSceneName,
        isSceneDirty,
        installGlobals() {
            windowRef.updateTitle = updateTitle;
            windowRef.markSceneDirty = markSceneDirty;
            windowRef.markSceneClean = markSceneClean;
            windowRef.setProjectName = setProjectName;
            windowRef.setCurrentSceneName = setCurrentSceneName;
            windowRef.getCurrentProjectName = getCurrentProjectName;
            windowRef.getCurrentSceneName = getCurrentSceneName;
            windowRef.getIsSceneDirty = isSceneDirty;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__projectTitleController = controller;
    setEditorContextValue('projectTitleController', controller);
    return controller;
}


