import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import { getProjectAssetCategoryPath } from '../assets/AssetProtectedFolders.js?v=4';

export function createPrefabActionsController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;

    if (!windowRef) return null;
    if (windowRef.__prefabActionsController) return windowRef.__prefabActionsController;

    const CreateObjectCommandRef = options.CreateObjectCommand || windowRef.CreateObjectCommand;
    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getProjectRoot = () => (typeof options.getProjectRoot === 'function' ? options.getProjectRoot() : windowRef.projectRoot);
    const getHistory = () => (typeof options.getHistory === 'function' ? options.getHistory() : windowRef.historyRef);
    const getEditorModal = () => (typeof options.getEditorModal === 'function' ? options.getEditorModal() : windowRef.EditorModal);
    const relativizePath = (value) => {
        if (typeof options.relativizePath === 'function') return options.relativizePath(value);
        if (typeof windowRef.relativizePath === 'function') return windowRef.relativizePath(value);
        return String(value || '').replace(/\\/g, '/');
    };
    const showToast = (...args) => {
        if (typeof options.showToast === 'function') {
            options.showToast(...args);
            return;
        }
        if (typeof windowRef.showToast === 'function') windowRef.showToast(...args);
    };
    const refreshOutliner = () => {
        if (typeof options.refreshOutliner === 'function') {
            options.refreshOutliner();
            return;
        }
        if (typeof windowRef.refreshOutliner === 'function') windowRef.refreshOutliner();
    };
    const markSceneDirty = () => {
        if (typeof options.markSceneDirty === 'function') {
            options.markSceneDirty();
            return;
        }
        if (typeof windowRef.markSceneDirty === 'function') windowRef.markSceneDirty();
    };
    const selectGameObject = (...args) => {
        if (typeof options.selectGameObject === 'function') {
            options.selectGameObject(...args);
            return;
        }
        if (typeof windowRef.selectGameObject === 'function') windowRef.selectGameObject(...args);
    };
    const loadDirectory = (...args) => {
        if (typeof options.loadDirectory === 'function') {
            options.loadDirectory(...args);
            return;
        }
        if (typeof windowRef.loadDirectory === 'function') windowRef.loadDirectory(...args);
    };

    function alertUser(message) {
        if (typeof windowRef.alert === 'function') windowRef.alert(message);
    }

    async function validatePrefabGraphBeforeSave(engine, prefabData, targetPrefabPath) {
        if (!engine || typeof engine.validatePrefabReferenceGraph !== 'function') {
            return { ok: true, warningMessage: '' };
        }

        const validation = await engine.validatePrefabReferenceGraph(prefabData, {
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
    }

    async function uiSaveAsPrefab(targetUUIDs) {
        const engine = getEngine();
        const projectRoot = getProjectRoot();
        const editorModal = getEditorModal();
        if (!engine || !projectRoot || !editorModal || typeof editorModal.prompt !== 'function') return;

        const uuidList = Array.isArray(targetUUIDs) ? targetUUIDs : [targetUUIDs];
        const uniqueUUIDs = [...new Set(
            uuidList
                .map((uuid) => (typeof uuid === 'string' ? uuid.trim() : ''))
                .filter((uuid) => uuid.length > 0)
        )];
        const rootObjects = uniqueUUIDs
            .map((uuid) => engine.gameObjects.find((gameObject) => gameObject.uuid === uuid))
            .filter(Boolean);
        if (!rootObjects.length) return;

        const defaultName = rootObjects.length === 1
            ? rootObjects[0].name
            : `${(rootObjects[0].name || 'Selection').trim() || 'Selection'}_Group`;

        const name = await editorModal.prompt('Prefab Name:', defaultName);
        if (!name) return;

        const filename = name.endsWith('.prefab') ? name : `${name}.prefab`;
        const directory = getProjectAssetCategoryPath(projectRoot, 'prefabs') || `${projectRoot.replace(/\/+$/, '')}/prefabs`;
        const fullPath = directory.replace(/\/$/, '') + '/' + filename;
        const targetPrefabPath = relativizePath(fullPath);

        try {
            await windowRef.fetch('/api/create_folder', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path: directory })
            });

            const prefabData = engine.serializePrefabDefinition(rootObjects, { recenterRoots: true });
            const graphValidation = await validatePrefabGraphBeforeSave(engine, prefabData, targetPrefabPath);
            if (!graphValidation.ok) {
                showToast(graphValidation.errorMessage, 'error');
                return;
            }

            const res = await windowRef.fetch('/api/save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    path: fullPath,
                    content: JSON.stringify(prefabData, null, 2)
                })
            });

            if (!res.ok) {
                alertUser(`Failed to save prefab: ${await res.text()}`);
                return;
            }

            if (engine && typeof engine.notifyPrefabDefinitionChanged === 'function') {
                try {
                    await engine.notifyPrefabDefinitionChanged(fullPath, {
                        prewarm: true,
                        refreshProxyVisuals: true
                    });
                } catch (cacheError) {
                    console.warn('Prefab cache refresh failed after save:', cacheError);
                }
            }

            if (graphValidation.warningMessage) {
                showToast(graphValidation.warningMessage, 'warning');
            }
            showToast(`Prefab saved: ${filename}`);
            loadDirectory(directory);
        } catch (error) {
            console.error('Error saving prefab:', error);
            alertUser(`Error saving prefab: ${error.message}`);
        }
    }

    async function uiInstantiatePrefab(path, position = null) {
        const engine = getEngine();
        if (!engine) return;

        try {
            const res = await windowRef.fetch('/fs/read?path=' + encodeURIComponent(path));
            if (!res.ok) return;

            const content = await res.text();
            const data = JSON.parse(content);
            const created = engine.instantiatePrefab(data, position);
            const createdRoots = Array.isArray(created) ? created.filter(Boolean) : (created ? [created] : []);
            if (!createdRoots.length) return;

            const label = createdRoots.length > 1
                ? `Instantiated prefab: ${path.split('/').pop()} (${createdRoots.length} roots)`
                : `Instantiated prefab: ${path.split('/').pop()}`;
            showToast(label);
            refreshOutliner();
            markSceneDirty();
            selectGameObject(createdRoots[0].uuid);
        } catch (error) {
            console.error('Error instantiating prefab:', error);
            showToast('Error instantiating prefab', 'error');
        }
    }

    async function uiUnpackPrefab(targetUUIDs) {
        const engine = getEngine();
        if (!engine || typeof engine.expandPrefabActor !== 'function' || !Array.isArray(engine.gameObjects)) return;

        const uuidList = Array.isArray(targetUUIDs) ? targetUUIDs : [targetUUIDs];
        const uniqueUUIDs = [...new Set(
            uuidList
                .map((uuid) => (typeof uuid === 'string' ? uuid.trim() : ''))
                .filter((uuid) => uuid.length > 0)
        )];
        const prefabActors = uniqueUUIDs
            .map((uuid) => engine.gameObjects.find((gameObject) => gameObject && gameObject.uuid === uuid))
            .filter((gameObject) => gameObject && gameObject.type === 'PrefabActor' && gameObject.prefabPath);
        if (!prefabActors.length) return;

        const createdRootUUIDs = [];
        let unpackedCount = 0;

        for (const actor of prefabActors) {
            if (!actor || !engine.gameObjects.includes(actor)) continue;

            const beforeUUIDs = new Set(engine.gameObjects.map((gameObject) => gameObject.uuid));
            const expanded = await engine.expandPrefabActor(actor);
            if (!expanded) continue;

            unpackedCount++;
            const newRoots = engine.gameObjects.filter((gameObject) => {
                if (!gameObject || beforeUUIDs.has(gameObject.uuid)) return false;
                const parent = gameObject.parent;
                return !parent || beforeUUIDs.has(parent.uuid);
            });
            newRoots.forEach((gameObject) => createdRootUUIDs.push(gameObject.uuid));
        }

        if (unpackedCount === 0) {
            showToast('Could not unpack selected prefab(s)', 'warning');
            return;
        }

        const uniqueCreatedRoots = [...new Set(createdRootUUIDs)];
        if (uniqueCreatedRoots.length > 0 && typeof windowRef.applySelectionState === 'function') {
            windowRef.applySelectionState(uniqueCreatedRoots);
        } else if (uniqueCreatedRoots.length > 0) {
            selectGameObject(uniqueCreatedRoots[0]);
        }

        refreshOutliner();
        markSceneDirty();
        showToast(unpackedCount > 1 ? `Unpacked ${unpackedCount} prefabs` : 'Prefab unpacked');
    }

    function uiCreatePrefabProxy(path, position = null) {
        const engine = getEngine();
        const history = getHistory();
        if (!engine || !history || !CreateObjectCommandRef) return;

        const relPath = relativizePath(path);
        const name = relPath.split('/').pop().replace('.prefab', '');
        const cmd = new CreateObjectCommandRef(engine, name, 'PrefabActor', relPath);
        history.execute(cmd);

        const actor = engine.gameObjects.find((gameObject) => gameObject.uuid === cmd.createdObjectUUID);
        if (actor && position) {
            actor.setPosition(position.x, position.y, position.z);
        }

        showToast(`Created proxy for: ${name}`);
        refreshOutliner();
        markSceneDirty();
    }

    const controller = {
        uiSaveAsPrefab,
        uiInstantiatePrefab,
        uiUnpackPrefab,
        uiCreatePrefabProxy,
        installGlobals() {
            windowRef.uiSaveAsPrefab = uiSaveAsPrefab;
            windowRef.uiInstantiatePrefab = uiInstantiatePrefab;
            windowRef.uiUnpackPrefab = uiUnpackPrefab;
            windowRef.uiCreatePrefabProxy = uiCreatePrefabProxy;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__prefabActionsController = controller;
    setEditorContextValue('prefabActionsController', controller);
    return controller;
}
