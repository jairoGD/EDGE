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

        // Prefab Editing Mode State
        window.isPrefabEditMode = false;
        window.editingPrefabPath = null;
        let cachedSceneData = null;
        window.editorLights = null; // Store reference to temporary lights

        window.uiEditPrefab = async function (path) {
            if (!window.engineRef) return;
            if (window.engineRef.isPlaying) {
                showToast("Stop simulation before editing a prefab", "error");
                return;
            }
            if (window.isPrefabEditMode) {
                const confirmed = await EditorModal.confirm("Exit Edit Mode", "Exit current prefab edit without saving?");
                if (!confirmed) return;
            }

            try {
                const res = await fetch('/fs/read?path=' + encodeURIComponent(path));
                if (!res.ok) throw new Error("Could not read prefab file");
                const content = await res.text();
                const prefabData = JSON.parse(content);

                // 1. Backup current scene
                cachedSceneData = window.engineRef.toJSON();

                // 2. Clear engine and load prefab
                await window.engineRef.fromJSON({ objects: [] }); // Clear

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

                try {
                    await fetch('/api/save', {
                        method: 'POST',
                        body: JSON.stringify({
                            path: window.editingPrefabPath,
                            content: JSON.stringify(prefabData, null, 2)
                        })
                    });
                    showToast("Prefab Apply Successful");
                } catch (e) {
                    alert("Failed to save prefab: " + e);
                    return;
                }
            }
            const appliedPrefabPath = apply && window.editingPrefabPath ? relativizePath(window.editingPrefabPath) : null;

            // Restore scene
            if (cachedSceneData) {
                await window.engineRef.fromJSON(cachedSceneData);

                if (appliedPrefabPath && window.engineRef) {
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
            cachedSceneData = null;

            // UI Updates
            const overlay = document.getElementById('prefab-edit-overlay');
            if (overlay) overlay.style.display = 'none';

            updateTitle();
            refreshOutliner();
            refreshInspector();
            showToast("Returned to Scene", "info");

            // Remove Editor Lighting
            if (window.editorLights) {
                window.engineRef.scene.remove(window.editorLights);
                window.editorLights = null;
            }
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
