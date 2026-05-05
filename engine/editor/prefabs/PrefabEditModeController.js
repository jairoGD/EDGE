import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createPrefabEditModeController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;
    const THREE = options.THREE || globalThis.THREE;

    if (!windowRef || !documentRef || !THREE) return null;
    if (windowRef.__prefabEditModeController) return windowRef.__prefabEditModeController;

    const showToast = (...args) => {
        if (typeof options.showToast === 'function') return options.showToast(...args);
        if (typeof windowRef.showToast === 'function') return windowRef.showToast(...args);
        return undefined;
    };
    const refreshOutliner = (...args) => {
        if (typeof options.refreshOutliner === 'function') return options.refreshOutliner(...args);
        if (typeof windowRef.refreshOutliner === 'function') return windowRef.refreshOutliner(...args);
        return undefined;
    };
    const refreshInspector = (...args) => {
        if (typeof options.refreshInspector === 'function') return options.refreshInspector(...args);
        if (typeof windowRef.refreshInspector === 'function') return windowRef.refreshInspector(...args);
        return undefined;
    };
    const updateTitle = (...args) => {
        if (typeof options.updateTitle === 'function') return options.updateTitle(...args);
        if (typeof windowRef.updateTitle === 'function') return windowRef.updateTitle(...args);
        return undefined;
    };
    const relativizePath = (...args) => {
        if (typeof options.relativizePath === 'function') return options.relativizePath(...args);
        if (typeof windowRef.relativizePath === 'function') return windowRef.relativizePath(...args);
        return String(args[0] || '').replace(/\\/g, '/');
    };

    const EditorModal = typeof options.getEditorModal === 'function' ? options.getEditorModal() : windowRef.EditorModal;
    const window = windowRef;
    const document = documentRef;
    const runSceneConsistencyPasses = () => {
        const delays = [0, 50, 250, 1000];
        delays.forEach((delayMs) => {
            setTimeout(() => {
                if (!window.engineRef) return;
                if (typeof window.engineRef.pruneDetachedSceneNodes === 'function') {
                    window.engineRef.pruneDetachedSceneNodes();
                }
                if (typeof window.engineRef.enforceSceneGraphConsistency === 'function') {
                    window.engineRef.enforceSceneGraphConsistency();
                }
            }, delayMs);
        });
    };
    const validatePrefabGraphBeforeSave = async (prefabData, targetPrefabPath) => {
        if (!window.engineRef || typeof window.engineRef.validatePrefabReferenceGraph !== 'function') {
            return { ok: true, warningMessage: '' };
        }

        const validation = await window.engineRef.validatePrefabReferenceGraph(prefabData, {
            targetPath: targetPrefabPath
        });

        if (validation && validation.hasCycle) {
            const cycleText = validation.cyclePathDisplay || 'cyclic prefab reference';
            return {
                ok: false,
                errorMessage: `Could not save prefab because it creates a cycle: ${cycleText}`
            };
        }

        if (validation && Array.isArray(validation.missingReferences) && validation.missingReferences.length > 0) {
            const warningText = validation.missingReferences.join(', ');
            return {
                ok: true,
                warningMessage: `Prefab references missing assets: ${warningText}`
            };
        }

        return { ok: true, warningMessage: '' };
    };

        // Prefab Editing Mode State
        window.isPrefabEditMode = false;
        window.editingPrefabPath = null;
        let suspendedMainSceneState = null;
        window.editorLights = null; // Store reference to temporary lights

        const resetEngineLookupMaps = (engine) => {
            if (!engine) return;
            if (typeof engine._markGameObjectLookupDirty === 'function') {
                engine._markGameObjectLookupDirty();
                if (typeof engine._rebuildGameObjectLookupMaps === 'function') {
                    engine._rebuildGameObjectLookupMaps();
                }
                return;
            }
            engine._gameObjectLookupByUUID = new Map();
            engine._gameObjectLookupByName = new Map();
            engine._gameObjectLookupDirty = false;
        };

        const detachEditorArtifacts = (engine, objects = []) => {
            objects.forEach((go) => {
                if (!go) return;
                if (go.editorHelper && go.editorHelper.parent) {
                    go.editorHelper.parent.remove(go.editorHelper);
                }
                if (Array.isArray(go.visualHelpers)) {
                    go.visualHelpers.forEach((helper) => {
                        if (helper && helper.parent) helper.parent.remove(helper);
                    });
                }
            });
        };

        const reattachEditorArtifacts = (engine, objects = []) => {
            if (!engine || !engine.scene) return;
            objects.forEach((go) => {
                if (!go) return;
                if (go.editorHelper && !go.editorHelper.parent) {
                    engine.scene.add(go.editorHelper);
                }
                if (Array.isArray(go.visualHelpers)) {
                    go.visualHelpers.forEach((helper) => {
                        if (!helper || helper.parent) return;
                        engine.scene.add(helper);
                    });
                }
            });
        };

        const suspendMainSceneForPrefabEdit = () => {
            const engine = window.engineRef;
            if (!engine || suspendedMainSceneState) return;

            const preservedObjects = Array.isArray(engine.gameObjects) ? [...engine.gameObjects] : [];
            const preservedRoots = preservedObjects.filter((go) => go && !go.parent && go.mesh);

            detachEditorArtifacts(engine, preservedObjects);
            preservedRoots.forEach((root) => {
                if (root.mesh && root.mesh.parent) root.mesh.parent.remove(root.mesh);
            });

            engine.gameObjects = [];
            resetEngineLookupMaps(engine);

            suspendedMainSceneState = {
                objects: preservedObjects,
                roots: preservedRoots
            };
        };

        const restoreMainSceneAfterPrefabEdit = async () => {
            const engine = window.engineRef;
            if (!engine || !suspendedMainSceneState) return;

            // Remove temporary prefab-edit objects first.
            if (typeof engine.clearScene === 'function') {
                engine.clearScene();
            } else {
                engine.gameObjects = [];
            }

            const restoredObjects = Array.isArray(suspendedMainSceneState.objects)
                ? suspendedMainSceneState.objects
                : [];
            const restoredRoots = Array.isArray(suspendedMainSceneState.roots)
                ? suspendedMainSceneState.roots
                : [];

            engine.gameObjects = restoredObjects;
            resetEngineLookupMaps(engine);

            restoredRoots.forEach((root) => {
                if (!root || !root.mesh) return;
                if (root.mesh.parent !== engine.scene) {
                    engine.scene.add(root.mesh);
                }
            });
            reattachEditorArtifacts(engine, restoredObjects);

            runSceneConsistencyPasses();
            suspendedMainSceneState = null;
        };

        window.uiEditPrefab = async function (path) {
            if (!window.engineRef) return;
            if (window.engineRef.isPlaying) {
                showToast("Stop simulation before editing a prefab", "error");
                return;
            }
            if (window.isPrefabEditMode) {
                const confirmed = await EditorModal.confirm("Exit Edit Mode", "Exit current prefab edit without saving?");
                if (!confirmed) return;
                await window.uiExitPrefabEdit(false);
            }

            try {
                const res = await fetch('/fs/read?path=' + encodeURIComponent(path));
                if (!res.ok) throw new Error("Could not read prefab file");
                const content = await res.text();
                const prefabData = JSON.parse(content);

                // 1. Suspend main scene objects (no JSON snapshot/restore)
                suspendMainSceneForPrefabEdit();

                // 2. Load prefab into isolated edit session
                // When editing a prefab, we load it without a global offset (null)
                // so roots keep their absolute saved positions.
                window.engineRef.instantiatePrefab(prefabData, null);

                // 3. Set state
                window.isPrefabEditMode = true;
                window.editingPrefabPath = path;

                // 4. UI Updates
                const filename = path.split('/').pop();

                // Ensure viewport panel is open
                if (window.layoutMgr && !window.layoutMgr.hasPanelType('viewport')) {
                    window.layoutMgr.openPanel('viewport');
                }

                // Show GLOBAL overlay
                const overlay = document.getElementById('prefab-edit-overlay');
                if (overlay) {
                    overlay.style.display = 'flex';
                    const titleEl = document.getElementById('prefab-edit-title');
                    if (titleEl) titleEl.innerText = `Editing Prefab: ${filename} `;
                }

                updateTitle();
                refreshOutliner();
                refreshInspector();
                showToast(`Entered Edit Mode: ${filename} `, "info");

                // 5. Add Editor Lighting
                if (window.editorLights) {
                    window.engineRef.scene.remove(window.editorLights);
                }
                window.editorLights = new THREE.Group();
                window.editorLights.name = "EditorLighting";

                const ambient = new THREE.AmbientLight(0xffffff, 0.5);
                window.editorLights.add(ambient);

                const direct = new THREE.DirectionalLight(0xffffff, 1.0);
                // Position to achieve ~45 degrees (DirectionalLight points to 0,0,0 by default)
                direct.position.set(10, 10, 10);
                window.editorLights.add(direct);

                window.engineRef.scene.add(window.editorLights);

                // Focus on the root object
                setTimeout(() => window.focusOnSelected(), 100);

            } catch (e) {
                console.error("Error entering prefab edit mode:", e);
                // Ensure we never leave the editor with suspended scene on failed entry.
                if (suspendedMainSceneState) {
                    await restoreMainSceneAfterPrefabEdit();
                }
                showToast("Failed to edit prefab", "error");
            }
        };

        window.uiExitPrefabEdit = async function (apply) {
            if (!window.isPrefabEditMode) return;

            if (apply) {
                // Save changes to prefab file
                const rootObjects = window.engineRef.gameObjects.filter(go => !go.parent);
                if (rootObjects.length === 0) {
                    alert("Prefab must have at least one object!");
                    return;
                }

                // Multi-Root format: Save ALL objects that don't have parents
                const prefabData = window.engineRef.serializePrefabDefinition(rootObjects);
                const targetPrefabPath = relativizePath(window.editingPrefabPath || '');
                const graphValidation = await validatePrefabGraphBeforeSave(prefabData, targetPrefabPath);
                if (!graphValidation.ok) {
                    showToast(graphValidation.errorMessage, "error");
                    return;
                }

                try {
                    const saveRes = await fetch('/api/save', {
                        method: 'POST',
                        body: JSON.stringify({
                            path: window.editingPrefabPath,
                            content: JSON.stringify(prefabData, null, 2)
                        })
                    });
                    if (!saveRes.ok) {
                        const failMsg = await saveRes.text();
                        throw new Error(failMsg || `HTTP ${saveRes.status}`);
                    }
                    if (graphValidation.warningMessage) {
                        showToast(graphValidation.warningMessage, "warning");
                    }
                    showToast("Prefab Apply Successful");
                } catch (e) {
                    alert("Failed to save prefab: " + e);
                    return;
                }
            }
            const appliedPrefabPath = apply && window.editingPrefabPath ? relativizePath(window.editingPrefabPath) : null;

            // Exit mode before restore to avoid prefab-edit specific UI logic affecting reload.
            window.isPrefabEditMode = false;

            // Remove temporary editor lights before restoring the main scene session.
            if (window.editorLights) {
                window.engineRef.scene.remove(window.editorLights);
                window.editorLights = null;
            }

            await restoreMainSceneAfterPrefabEdit();

            if (appliedPrefabPath && window.engineRef) {
                if (typeof window.engineRef.notifyPrefabDefinitionChanged === 'function') {
                    await window.engineRef.notifyPrefabDefinitionChanged(appliedPrefabPath, {
                        prewarm: true,
                        refreshProxyVisuals: true
                    });
                } else {
                    const matchingPrefabs = window.engineRef.gameObjects.filter(go =>
                        go && go.type === 'PrefabActor' && relativizePath(go.prefabPath || '') === appliedPrefabPath
                    );
                    if (matchingPrefabs.length > 0) {
                        await Promise.all(matchingPrefabs.map(go => window.engineRef.updatePrefabProxyVisuals(go)));
                    }
                }
            }

            // Reset state
            window.isPrefabEditMode = false;
            window.editingPrefabPath = null;
            suspendedMainSceneState = null;

            // UI Updates
            const overlay = document.getElementById('prefab-edit-overlay');
            if (overlay) overlay.style.display = 'none';

            updateTitle();
            refreshOutliner();
            refreshInspector();
            showToast("Returned to Scene", "info");

            // Editor lighting was already removed before restore (when active).
        };


    const controller = {
        uiEditPrefab: (...args) => windowRef.uiEditPrefab(...args),
        uiExitPrefabEdit: (...args) => windowRef.uiExitPrefabEdit(...args),
        installGlobals() {
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__prefabEditModeController = controller;
    setEditorContextValue('prefabEditModeController', controller);
    return controller;
}
