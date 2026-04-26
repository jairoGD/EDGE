import { setEditorContextValue } from '../app/EditorContext.js?v=1';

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

    function rebuildSceneLayeredMaterials(engine) {
        if (!engine || !engine.scene || typeof engine.scene.traverse !== 'function') return 0;

        const refreshedMaterials = new Set();
        engine.scene.traverse((node) => {
            if (!node || !node.isMesh || !node.material) return;
            const materials = Array.isArray(node.material) ? node.material : [node.material];
            materials.forEach((material) => {
                if (!material || refreshedMaterials.has(material)) return;
                const hasLayerTree = !!(
                    material.userData
                    && Array.isArray(material.userData.textureLayers)
                    && material.userData.textureLayers.length > 0
                );
                if (!hasLayerTree) return;

                refreshedMaterials.add(material);
                if (typeof engine.rebuildMaterialLayers === 'function') {
                    engine.rebuildMaterialLayers(material);
                }
                if (typeof engine.applyMaterialRenderPriority === 'function') {
                    engine.applyMaterialRenderPriority(material);
                }
                material.uniformsNeedUpdate = true;
                material.needsUpdate = true;
            });
        });

        if (refreshedMaterials.size > 0 && typeof engine.updateLighting === 'function') {
            engine.updateLighting();
        }
        return refreshedMaterials.size;
    }

    function alertUser(message) {
        if (typeof options.alertUser === 'function') {
            options.alertUser(message);
            return;
        }
        if (typeof windowRef.alert === 'function') windowRef.alert(message);
    }

    async function saveProject() {
        const engine = getEngine();
        if (!engine) {
            alertUser('Engine not ready');
            return;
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
            return;
        }

        const projectRoot = getProjectRoot();
        if (!projectRoot) {
            alertUser('No project open!');
            return;
        }

        let materialsSaved = 0;
        if (engine.materialCache) {
            for (const [materialPath, material] of engine.materialCache.entries()) {
                if (material && material._unsaved) {
                    try {
                        await saveMaterial(materialPath, material, true);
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

        const rebuiltLayeredMaterials = rebuildSceneLayeredMaterials(engine);
        if (rebuiltLayeredMaterials > 0) {
            console.log('[SaveProject] Rebuilt layered runtime state for ' + rebuiltLayeredMaterials + ' scene materials.');
        }

        const sceneJson = engine.toJSON();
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

            if (success.ok) {
                console.log('[SaveProject] SUCCESSFUL save to: ' + savePath);
                markSceneClean();
                showToast('Project Saved');
            }

            await saveGameControllerData({ silentToast: true });
            await saveProjectGUI();
        } catch (error) {
            console.error(error);
            showToast('Error saving: ' + error);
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
