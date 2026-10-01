import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import { createProjectAssetHotReloadController } from './ProjectAssetHotReloadController.js?v=5';
import { createDefaultGameControllerData } from './GameControllerDefaults.js?v=2';

export function createProjectLifecycleController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;

    if (!windowRef) return null;
    if (windowRef.__projectLifecycleController) return windowRef.__projectLifecycleController;

    const showProjectManager = () => {
        if (typeof options.showProjectManager === 'function') {
            options.showProjectManager();
            return;
        }
        if (typeof windowRef.showProjectManager === 'function') windowRef.showProjectManager();
    };
    const hideProjectManager = () => {
        if (typeof options.hideProjectManager === 'function') {
            options.hideProjectManager();
            return;
        }
        if (typeof windowRef.hideProjectManager === 'function') windowRef.hideProjectManager();
    };
    const setProjectName = (...args) => {
        if (typeof options.setProjectName === 'function') return options.setProjectName(...args);
        if (typeof windowRef.setProjectName === 'function') return windowRef.setProjectName(...args);
        return undefined;
    };
    const addRecentProject = (...args) => {
        if (typeof options.addRecentProject === 'function') return options.addRecentProject(...args);
        if (typeof windowRef.addRecentProject === 'function') return windowRef.addRecentProject(...args);
        return undefined;
    };
    const loadDirectory = (...args) => {
        if (typeof options.loadDirectory === 'function') return options.loadDirectory(...args);
        if (typeof windowRef.loadDirectory === 'function') return windowRef.loadDirectory(...args);
        return undefined;
    };
    const loadScene = (...args) => {
        if (typeof options.loadScene === 'function') return options.loadScene(...args);
        if (typeof windowRef.loadScene === 'function') return windowRef.loadScene(...args);
        return undefined;
    };
    const loadGameControllerData = async (...args) => {
        if (typeof options.loadGameControllerData === 'function') return options.loadGameControllerData(...args);
        if (typeof windowRef.loadGameControllerData === 'function') return windowRef.loadGameControllerData(...args);
        return undefined;
    };
    const ensureProjectGUIAsset = async (...args) => {
        if (typeof options.ensureProjectGUIAsset === 'function') return options.ensureProjectGUIAsset(...args);
        if (typeof windowRef.uiEnsureProjectGUIAsset === 'function') return windowRef.uiEnsureProjectGUIAsset(...args);
        return undefined;
    };
    const reloadProjectGUIEditors = async (...args) => {
        if (typeof options.reloadProjectGUIEditors === 'function') return options.reloadProjectGUIEditors(...args);
        if (typeof windowRef.uiReloadProjectGUIEditors === 'function') return windowRef.uiReloadProjectGUIEditors(...args);
        return undefined;
    };
    const resetLogicEditor = async (...args) => {
        if (typeof options.resetLogicEditor === 'function') return options.resetLogicEditor(...args);
        if (typeof windowRef.uiLogicEditorReset === 'function') return windowRef.uiLogicEditorReset(...args);
        return undefined;
    };
    const resetWorkspaceLayout = async (...args) => {
        if (typeof options.resetWorkspaceLayout === 'function') return options.resetWorkspaceLayout(...args);
        if (windowRef.layoutMgr && typeof windowRef.layoutMgr.resetToDefaultLayout === 'function') {
            return windowRef.layoutMgr.resetToDefaultLayout(...args);
        }
        return undefined;
    };
    const updateModelList = (...args) => {
        if (typeof options.updateModelList === 'function') return options.updateModelList(...args);
        if (typeof windowRef.updateModelList === 'function') return windowRef.updateModelList(...args);
        return undefined;
    };
    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const showPicker = (...args) => {
        if (typeof options.showPicker === 'function') return options.showPicker(...args);
        if (typeof windowRef.showPicker === 'function') return windowRef.showPicker(...args);
        return undefined;
    };
    const getEditorModal = () => (typeof options.getEditorModal === 'function' ? options.getEditorModal() : windowRef.EditorModal);
    const getGameControllerData = () => (typeof options.getGameControllerData === 'function' ? options.getGameControllerData() : (windowRef.gcData || {}));
    const setGameControllerData = (data) => {
        if (typeof options.setGameControllerData === 'function') {
            options.setGameControllerData(data);
            return;
        }
        windowRef.gcData = data;
    };
    const createProjectAssetHotReloadControllerRef =
        options.createProjectAssetHotReloadController || createProjectAssetHotReloadController;
    const projectAssetHotReloadController =
        typeof createProjectAssetHotReloadControllerRef === 'function'
            ? createProjectAssetHotReloadControllerRef({
                windowRef,
                getEngine: () => getEngine(),
                loadDirectory: (...args) => loadDirectory(...args),
                showToast: (...args) => (typeof windowRef.showToast === 'function' ? windowRef.showToast(...args) : undefined)
            })
            : null;

    function normalizeFsPath(pathValue) {
        let normalized = String(pathValue || '').trim();
        if (!normalized) return '';
        normalized = normalized.replace(/^\\\\\?\\/, '');
        normalized = normalized.replace(/^\/\/\?\//, '');
        normalized = normalized.replace(/\\/g, '/');
        normalized = normalized.replace(/\/+/g, '/');
        if (/^[A-Za-z]:\/$/.test(normalized)) return normalized;
        return normalized.replace(/\/+$/g, '');
    }

    function alertUser(message, title = 'Notice') {
        const editorModal = getEditorModal();
        if (editorModal && typeof editorModal.alert === 'function') {
            return editorModal.alert(title, message);
        }
        if (editorModal && typeof editorModal.confirm === 'function') {
            return editorModal.confirm(title, message);
        }
        if (typeof options.alertUser === 'function') {
            return options.alertUser(message);
        }
        if (typeof windowRef.alert === 'function') windowRef.alert(message);
        return undefined;
    }

    function buildDefaultGlobalLogicAsset() {
        const stateId = 'state_' + Math.random().toString(36).slice(2, 9);
        const globalStartNodeId = 'node_' + Math.random().toString(36).slice(2, 9);
        const globalUpdateNodeId = 'node_' + Math.random().toString(36).slice(2, 9);
        const startNodeId = 'node_' + Math.random().toString(36).slice(2, 9);
        const updateNodeId = 'node_' + Math.random().toString(36).slice(2, 9);
        return {
            globalState: {
                id: '__global_main__',
                name: 'Main',
                color: '#1f7a3f',
                nodes: [
                    { id: globalStartNodeId, type: 'EDGE-start', x: 50, y: 50, data: {} },
                    { id: globalUpdateNodeId, type: 'EDGE-update', x: 50, y: 150, data: {} }
                ],
                links: [],
                comment: ''
            },
            states: [{
                id: stateId,
                name: 'Idle',
                color: '#1f5f8b',
                nodes: [
                    { id: startNodeId, type: 'EDGE-start', x: 50, y: 50, data: {} },
                    { id: updateNodeId, type: 'EDGE-update', x: 50, y: 150, data: {} }
                ],
                links: [],
                comment: ''
            }],
            activeStateId: stateId,
            startupStateId: stateId,
            transform: { x: 0, y: 0, zoom: 1 }
        };
    }

    async function openProjectInternal(path) {
        const normalizedProjectPath = normalizeFsPath(path);
        try {
            const projectFilePath = normalizedProjectPath + '/projectData.vv';
            const res = await windowRef.fetch('/fs/read?path=' + encodeURIComponent(projectFilePath));
            if (!res.ok) {
                alertUser('This folder does not contain a valid EDGE project.\n\nPlease select a valid project folder or create a new project.');
                showProjectManager();
                return;
            }
        } catch (error) {
                alertUser('This folder does not contain a valid EDGE project.\n\nPlease select a valid project folder or create a new project.');
            showProjectManager();
            return;
        }

        windowRef.projectRoot = normalizedProjectPath;
        setEditorContextValue('projectRoot', normalizedProjectPath);
        const currentEngine = getEngine();
        if (currentEngine) currentEngine.projectRoot = normalizedProjectPath;
        if (
            projectAssetHotReloadController
            && typeof projectAssetHotReloadController.startWatching === 'function'
        ) {
            projectAssetHotReloadController.startWatching(normalizedProjectPath);
        }
        if (typeof windowRef.reloadProjectTagsForCurrentProject === 'function') {
            windowRef.reloadProjectTagsForCurrentProject();
        }

        const projectName = normalizedProjectPath.split('/').filter(Boolean).pop() || 'Project';
        setProjectName(projectName);
        addRecentProject(projectName, normalizedProjectPath);

        loadDirectory(normalizedProjectPath + '/logics');
        await resetWorkspaceLayout();

        await loadGameControllerData();
        await resetLogicEditor({ refreshPicker: true, openPreferred: true });

        const mainScenePath = normalizedProjectPath + '/scenes/mainScene.scene';
        const legacyScenePath = normalizedProjectPath + '/scene.scene';
        const gcData = getGameControllerData() || {};
        const configuredInitialScene = typeof gcData.initialScene === 'string'
            ? gcData.initialScene.replace(/\\/g, '/').replace(/^\/+/, '')
            : '';
        const configuredScenePath = configuredInitialScene ? (normalizedProjectPath + '/' + configuredInitialScene) : '';

        const sceneCandidates = [configuredScenePath, mainScenePath, legacyScenePath].filter(Boolean);
        let resolvedScenePath = null;
        for (const candidatePath of sceneCandidates) {
            try {
                const sceneRes = await windowRef.fetch('/fs/read?path=' + encodeURIComponent(candidatePath));
                if (sceneRes.ok) {
                    resolvedScenePath = candidatePath;
                    break;
                }
            } catch (_error) {
                // Try next candidate.
            }
        }
        await loadScene(resolvedScenePath || mainScenePath);
        await ensureProjectGUIAsset(normalizedProjectPath);
        await reloadProjectGUIEditors({ resetView: true });
        updateModelList();

        const workspaceLayoutController = windowRef.__workspaceLayoutController;
        if (workspaceLayoutController && typeof workspaceLayoutController.loadProjectLayout === 'function') {
            try {
                await workspaceLayoutController.loadProjectLayout(normalizedProjectPath);
            } catch (error) {
                console.warn('[ProjectLifecycle] Could not load project layout:', error);
            }
        }

        hideProjectManager();
        const engine = getEngine();
        if (engine && engine.guiManager && typeof engine.guiManager.loadProjectGUI === 'function') {
            try {
                await engine.guiManager.loadProjectGUI(normalizedProjectPath);
            } catch (_error) {
                // Runtime GUI may be unavailable in editor mode.
            }
        }
        if (engine && typeof engine.startEditor === 'function') engine.startEditor();
    }

    function uiNewProject() {
        showPicker('Select Parent Folder', 'C:/', async (parentPath) => {
            if (!parentPath) return;
            const normalizedParentPath = normalizeFsPath(parentPath);
            const editorModal = getEditorModal();
            let name = '';
            let fullPath = '';
            let suggestedName = 'NewGame';

            while (true) {
                const typedName = editorModal && typeof editorModal.prompt === 'function'
                    ? await editorModal.prompt('Project Name:', suggestedName)
                    : null;
                if (typedName === null || typedName === undefined) return;

                name = String(typedName || '').trim();
                if (!name) return;

                fullPath = normalizedParentPath.replace(/\/$/, '') + '/' + name;
                const createProjectFolderRes = await windowRef.fetch('/api/create_folder', {
                    method: 'POST',
                    body: JSON.stringify({ path: fullPath })
                });

                if (createProjectFolderRes.ok) break;

                if (createProjectFolderRes.status === 409) {
                    await alertUser(
                        `A project or folder named "${name}" already exists in this location.\n\nPlease choose another project name.`,
                        'Project Already Exists'
                    );
                    suggestedName = name;
                    continue;
                }

                await alertUser('Failed to create project folder: ' + await createProjectFolderRes.text(), 'Create Project Failed');
                return;
            }

            try {
                const folders = ['materials', 'models', 'actions', 'prefabs', 'scenes', 'scripts', 'logics', 'textures', 'sounds', 'others'];
                const folderResponses = await Promise.all(folders.map((folder) => windowRef.fetch('/api/create_folder', {
                    method: 'POST',
                    body: JSON.stringify({ path: fullPath + '/' + folder })
                })));
                const failedFolderResponse = folderResponses.find((response) => !response.ok);
                if (failedFolderResponse) {
                    await alertUser('Failed to create project folders: ' + await failedFolderResponse.text(), 'Create Project Failed');
                    return;
                }

                const defaultScene = { metadata: { type: 'EDGEScene', version: 1.0 }, objects: [] };
                let sceneContent = JSON.stringify(defaultScene, null, 2);

                try {
                    const templateRes = await windowRef.fetch('/fs/read?path=' + encodeURIComponent('engine/editor/templates/mainScene.scene'));
                    if (templateRes.ok) {
                        const templateContent = await templateRes.text();
                        JSON.parse(templateContent);
                        sceneContent = templateContent;
                    }
                } catch (_error) {
                    // Fallback to generated empty scene.
                }

                await windowRef.fetch('/api/save', {
                    method: 'POST',
                    body: JSON.stringify({
                        path: fullPath + '/scenes/mainScene.scene',
                        content: sceneContent
                    })
                });

                const projectMetadata = {
                    name,
                    version: '1.0',
                    engine: 'EDGE (Easy Design Game Engine)',
                    createdAt: new Date().toISOString(),
                    lastModified: new Date().toISOString()
                };
                await windowRef.fetch('/api/save', {
                    method: 'POST',
                    body: JSON.stringify({
                        path: fullPath + '/projectData.vv',
                        content: JSON.stringify(projectMetadata, null, 2)
                    })
                });

                await windowRef.fetch('/api/save', {
                    method: 'POST',
                    body: JSON.stringify({
                        path: fullPath + '/logics/global.logic',
                        content: JSON.stringify(buildDefaultGlobalLogicAsset(), null, 4)
                    })
                });

                const defaultGlobalScriptPath = 'scripts/global.py';
                let globalScriptContent = `from edge import logic, input, Time, State, self


def start():
    # Runs once when the project starts.
    pass


def update():
    # Runs once per rendered frame in every scene.
    pass
`;

                try {
                    const templateRes = await windowRef.fetch(
                        '/fs/read?path=' + encodeURIComponent('engine/editor/templates/python/global.py')
                    );
                    if (templateRes.ok) globalScriptContent = await templateRes.text();
                } catch (_error) {
                    // Fallback to the embedded template.
                }

                await windowRef.fetch('/api/save', {
                    method: 'POST',
                    body: JSON.stringify({
                        path: fullPath + '/' + defaultGlobalScriptPath,
                        content: globalScriptContent
                    })
                });

                const newProjectGcData = createDefaultGameControllerData({
                    globalLogicPath: 'logics/global.logic',
                    globalScripts: [{ path: defaultGlobalScriptPath, enabled: true }]
                });
                setGameControllerData(newProjectGcData);
                await windowRef.fetch('/api/save', {
                    method: 'POST',
                    body: JSON.stringify({
                        path: fullPath + '/gameController.json',
                        content: JSON.stringify(newProjectGcData, null, 2)
                    })
                });
                alertUser('Project Created!');
                await openProjectInternal(fullPath);
            } catch (error) {
                alertUser('Error: ' + error);
            }
        });
    }

    function uiOpenProject() {
        showPicker('Select Project Folder', 'C:/', async (path) => {
            if (!path) return;
            await openProjectInternal(path);
        });
    }

    const controller = {
        openProjectInternal,
        uiNewProject,
        uiOpenProject,
        installGlobals() {
            windowRef.openProjectInternal = openProjectInternal;
            windowRef.uiNewProject = uiNewProject;
            windowRef.uiOpenProject = uiOpenProject;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__projectLifecycleController = controller;
    setEditorContextValue('projectLifecycleController', controller);
    return controller;
}



