import { setEditorContextValue } from '../app/EditorContext.js?v=1';

import { getActionEditorWorkingSet } from '../animation/ActionEditorWorkingSet.js?v=1';

export function createProjectSaveController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;

    if (!windowRef) return null;
    if (windowRef.__projectSaveController) return windowRef.__projectSaveController;

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getLogicSystem = () => (typeof options.getLogicSystem === 'function' ? options.getLogicSystem() : windowRef.logicSystemInstance);
    const getProjectRoot = () => (typeof options.getProjectRoot === 'function' ? options.getProjectRoot() : windowRef.projectRoot || '');
    const getCurrentSceneName = () => (typeof options.getCurrentSceneName === 'function' ? options.getCurrentSceneName() : (windowRef.getCurrentSceneName ? windowRef.getCurrentSceneName() : 'Untitled'));
    const getCurrentScenePath = () => (typeof options.getCurrentScenePath === 'function' ? options.getCurrentScenePath() : windowRef.currentScenePath || '');
    const getCurrentSceneInitialCamera = () => (typeof options.getCurrentSceneInitialCamera === 'function' ? options.getCurrentSceneInitialCamera() : windowRef.currentSceneInitialCamera || '');
    const getPrefabEditState = () => {
        if (typeof options.getPrefabEditState === 'function') return options.getPrefabEditState() || {};
        return {
            isPrefabEditMode: !!windowRef.isPrefabEditMode,
            editingPrefabPath: windowRef.editingPrefabPath || null
        };
    };
    const showToast = (...args) => {
        if (typeof options.showToast === 'function') {
            options.showToast(...args);
            return;
        }
        if (typeof windowRef.showToast === 'function') windowRef.showToast(...args);
    };
    const markSceneClean = (...args) => {
        if (typeof options.markSceneClean === 'function') {
            options.markSceneClean(...args);
            return;
        }
        if (typeof windowRef.markSceneClean === 'function') windowRef.markSceneClean(...args);
    };
    const saveMaterial = async (...args) => {
        if (typeof options.saveMaterial === 'function') return options.saveMaterial(...args);
        if (typeof windowRef.saveMaterial === 'function') return windowRef.saveMaterial(...args);
        return undefined;
    };
    const saveGameControllerData = async (...args) => {
        if (typeof options.saveGameControllerData === 'function') return options.saveGameControllerData(...args);
        if (typeof windowRef.saveGameControllerData === 'function') return windowRef.saveGameControllerData(...args);
        return undefined;
    };
    const saveProjectGUI = async (...args) => {
        if (typeof options.saveProjectGUI === 'function') return options.saveProjectGUI(...args);
        if (typeof windowRef.uiSaveProjectGUI === 'function') return windowRef.uiSaveProjectGUI(...args);
        return undefined;
    };

    function alertUser(message) {
        if (typeof options.alertUser === 'function') {
            options.alertUser(message);
            return;
        }
        if (typeof windowRef.alert === 'function') windowRef.alert(message);
    }

    async function saveProject({ silentToast = false } = {}) {
        const engine = getEngine();
        if (!engine) {
            alertUser('Engine not ready');
            return false;
        }

        const logicSystem = getLogicSystem();
        if (logicSystem && typeof logicSystem.save === 'function') {
            try {
                await logicSystem.save({ silentToast: true });
                console.log('[SaveProject] Auto-saved active logic graph.');
            } catch (error) {
                console.warn('[SaveProject] Failed to auto-save active logic graph:', error);
            }
        }

        const prefabState = getPrefabEditState();
        if (prefabState.isPrefabEditMode) {
            const rootObjects = engine.gameObjects.filter((go) => !go.parent);
            if (rootObjects.length > 0) {
                const prefabData = engine.serializePrefabDefinition(rootObjects);
                try {
                    await windowRef.fetch('/api/save', {
                        method: 'POST',
                        body: JSON.stringify({
                            path: prefabState.editingPrefabPath,
                            content: JSON.stringify(prefabData, null, 2)
                        })
                    });
                    showToast('Prefab Saved');
                } catch (error) {
                    showToast('Error saving prefab: ' + error, 'error');
                }
            }
            return false;
        }

        const projectRoot = getProjectRoot();
        if (!projectRoot) {
            alertUser('No project open!');
            return false;
        }

        if (typeof windowRef.uiAnimatorEditorSave === 'function') {
            try {
                const saved = await windowRef.uiAnimatorEditorSave({ silentToast: true, onlyIfDirty: true });
                if (saved === false) return false;
            } catch (error) {
                console.error('[SaveProject] Failed to auto-save Animator:', error);
                showToast('Error saving Animator: ' + error.message, 'error');
                return false;
            }
        }

        const actionSaveResult = await getActionEditorWorkingSet(windowRef).saveAll(
            windowRef.fetch.bind(windowRef),
            { projectRoot }
        );
        if (actionSaveResult.failed.length > 0) {
            const firstFailure = actionSaveResult.failed[0];
            console.error('[SaveProject] Failed to auto-save Action:', firstFailure.error);
            showToast(`Error saving Action: ${firstFailure.entry.path}`, 'error');
            return false;
        }
        if (actionSaveResult.saved.length > 0) {
            console.log(`[SaveProject] Auto-saved ${actionSaveResult.saved.length} Action asset(s).`);
        }

        // Terrain density is intentionally stored outside the scene. Each Terrain owns
        // one compact asset in models/, keeping .scene files small even for large maps.
        const terrainAssetPaths = new Set();
        const terrains = (engine.gameObjects || []).filter((object) => (
            object && object.type === 'Terrain' && typeof object.saveTerrainAsset === 'function'
        ));
        if (terrains.length > 0) {
            try {
                await windowRef.fetch('/api/create_folder', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ path: `${String(projectRoot).replace(/\\/g, '/').replace(/\/$/, '')}/models` })
                });
            } catch (_error) {
                // The folder normally already exists; the asset save below is authoritative.
            }
        }
        for (const terrain of terrains) {
            let assetPath = String(terrain.terrainAssetPath || '').replace(/\\/g, '/');
            if (!assetPath || terrainAssetPaths.has(assetPath.toLowerCase())) {
                const safeName = String(terrain.name || 'Terrain')
                    .replace(/[^a-zA-Z0-9_-]+/g, '_')
                    .replace(/^_+|_+$/g, '') || 'Terrain';
                assetPath = `models/${safeName}_${String(terrain.uuid || '').slice(0, 8)}.terrain.model`;
                terrain.terrainAssetPath = assetPath;
            }
            terrainAssetPaths.add(assetPath.toLowerCase());
            try {
                await terrain.saveTerrainAsset(projectRoot, windowRef.fetch.bind(windowRef));
            } catch (error) {
                console.error('[SaveProject] Failed to save Terrain asset:', error);
                showToast('Error saving Terrain asset: ' + error.message, 'error');
                return false;
            }
        }

        let materialsSaved = 0;
        if (engine.materialCache) {
            for (const [materialPath, material] of engine.materialCache.entries()) {
                if (material && material._unsaved) {
                    try {
                        await saveMaterial(materialPath, material, true, {
                            skipShaderGraphApply: true,
                            skipPreviewRefresh: true,
                            suppressAssetHotReload: true
                        });
                        material._unsaved = false;
                        materialsSaved++;
                    } catch (error) {
                        console.warn('Failed to auto-save material:', materialPath, error);
                    }
                }
            }
            if (materialsSaved > 0) {
                console.log('[SaveProject] Auto-saved ' + materialsSaved + ' materials.');
            }
        }

        // Child Of parenting inserts editor proxy nodes, so serialize with them
        // removed: the scene keeps the elements' own transforms and real parents.
        const childOfController = windowRef.editorIKController;
        const serializeScene = () => typeof childOfController?.withChildOfProxiesDetached === 'function'
            ? childOfController.withChildOfProxiesDetached(() => engine.toJSON())
            : engine.toJSON();
        const sceneJson = typeof childOfController?.withDampedTrackRestored === 'function'
            ? childOfController.withDampedTrackRestored(serializeScene)
            : serializeScene();
        const currentSceneName = getCurrentSceneName();
        const currentScenePath = getCurrentScenePath();
        let savePath;
        if (currentScenePath && currentScenePath.startsWith(projectRoot)) {
            savePath = currentScenePath;
        } else {
            const safeName = currentSceneName === 'Untitled' ? 'scene' : currentSceneName;
            savePath = projectRoot + '/' + safeName + '.scene';
        }
        console.log('[SaveProject] Attempting save to: ' + savePath + ' (SceneName: ' + currentSceneName + ')');

        try {
            let existingData = {};
            try {
                const res = await windowRef.fetch('/fs/read?path=' + encodeURIComponent(savePath));
                if (res.ok) {
                    const content = await res.text();
                    existingData = JSON.parse(content);
                }
            } catch (error) {
                console.log('No existing scene file to preserve fields from');
            }

            if (existingData.initialCamera) {
                sceneJson.initialCamera = existingData.initialCamera;
            } else {
                const currentSceneInitialCamera = getCurrentSceneInitialCamera();
                if (currentSceneInitialCamera) {
                    sceneJson.initialCamera = currentSceneInitialCamera;
                }
            }

            const success = await windowRef.fetch('/api/save', {
                method: 'POST',
                body: JSON.stringify({ path: savePath, content: JSON.stringify(sceneJson, null, 2) })
            });

            if (!success.ok) throw new Error(`Scene save failed (${success.status || 'unknown error'})`);

            await saveGameControllerData({ silentToast: true });
            await saveProjectGUI();
            const workspaceLayoutController = windowRef.__workspaceLayoutController;
            if (workspaceLayoutController && typeof workspaceLayoutController.saveProjectLayout === 'function') {
                await workspaceLayoutController.saveProjectLayout(projectRoot);
            }
            console.log('[SaveProject] SUCCESSFUL save to: ' + savePath);
            markSceneClean();
            if (!silentToast) showToast('Project Saved');
            return true;
        } catch (error) {
            console.error(error);
            showToast('Error saving: ' + error);
            return false;
        }
    }

    const controller = {
        saveProject,
        installGlobals() {
            windowRef.saveProject = saveProject;
            windowRef.uiSaveScene = saveProject;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__projectSaveController = controller;
    setEditorContextValue('projectSaveController', controller);
    return controller;
}
