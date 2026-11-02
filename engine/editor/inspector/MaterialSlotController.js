import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import { removePrimitiveMaterialSlot } from './PrimitiveMaterialSlotRemoval.js?v=1';

export function createMaterialSlotController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;

    if (!windowRef) return null;
    if (windowRef.__materialSlotController) return windowRef.__materialSlotController;

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const refreshInspector = () => {
        if (typeof options.refreshInspector === 'function') {
            options.refreshInspector();
            return;
        }
        if (typeof windowRef.refreshInspector === 'function') windowRef.refreshInspector();
    };
    const markSceneDirty = () => {
        if (typeof options.markSceneDirty === 'function') {
            options.markSceneDirty();
            return;
        }
        if (typeof windowRef.markSceneDirty === 'function') windowRef.markSceneDirty();
    };

    function getGameObject(uuid) {
        const engine = getEngine();
        return engine && engine.gameObjects ? engine.gameObjects.find((g) => g.uuid === uuid) : null;
    }

    function normalizeProjectMaterialPath(rawPath, engine) {
        if (typeof rawPath !== 'string') return null;
        let normalized = rawPath.trim().replace(/\\/g, '/');
        if (!normalized) return null;

        const projectRoot = String((windowRef.projectRoot || engine.projectRoot || '')).replace(/\\/g, '/').replace(/\/$/, '');
        const lower = normalized.toLowerCase();
        const rootLower = projectRoot.toLowerCase();

        if (projectRoot && (lower === rootLower || lower.startsWith(rootLower + '/'))) {
            normalized = normalized.slice(projectRoot.length).replace(/^\/+/, '');
        } else {
            normalized = normalized.replace(/^\.\/+/, '');
            if (!/^[a-zA-Z]:\//.test(normalized) && !normalized.startsWith('//')) {
                normalized = normalized.replace(/^\/+/, '');
            }
        }

        return normalized || null;
    }

    function shouldMinifyJsonAsset(path) {
        const normalized = String(path || '').trim().toLowerCase();
        if (!normalized) return false;
        return normalized.endsWith('.model') || normalized.endsWith('.action');
    }

    async function persistModelMaterialSlotReferences(go, engine) {
        if (!go || !engine || !go.meshPath) return;

        const normalizedMeshPath = String(go.meshPath).replace(/\\/g, '/').trim();
        if (!normalizedMeshPath.toLowerCase().endsWith('.model')) return;

        // Engine resources are shared editor assets and should not be rewritten by project edits.
        if (normalizedMeshPath.startsWith('engine/') || normalizedMeshPath.includes('/engine/')) return;

        const absoluteModelPath = engine.absolutizePath(normalizedMeshPath);
        if (!absoluteModelPath) return;

        const readResponse = await windowRef.fetch(`/fs/read?path=${encodeURIComponent(absoluteModelPath)}&t=${Date.now()}`);
        if (!readResponse.ok) {
            throw new Error(`Failed to read model file (${readResponse.status})`);
        }

        const modelText = await readResponse.text();
        let modelData;
        try {
            modelData = JSON.parse(modelText);
        } catch (_error) {
            throw new Error('Model file is not valid JSON.');
        }
        const slotPaths = Array.isArray(go.materialSlots)
            ? go.materialSlots.map((slotPath) => normalizeProjectMaterialPath(slotPath, engine))
            : [];
        const slotNames = Array.isArray(go.materialSlotNames)
            ? go.materialSlotNames.map((name) => (typeof name === 'string' ? name : null))
            : [];

        const slotCount = Math.max(slotPaths.length, slotNames.length);
        const persistedSlotPaths = [];
        for (let i = 0; i < slotCount; i++) {
            persistedSlotPaths.push(slotPaths[i] ?? null);
        }
        const hasCompleteSlotNames = slotCount > 0 && slotNames.length >= slotCount && slotNames.slice(0, slotCount).every((name) => typeof name === 'string' && name.trim());
        const persistedSlotNames = hasCompleteSlotNames
            ? slotNames.slice(0, slotCount).map((name) => name.trim())
            : [];

        if (slotCount > 0) {
            modelData.edgeMaterialSlots = {
                version: 1,
                slotPaths: persistedSlotPaths,
                slotNames: persistedSlotNames
            };
        } else if (modelData.edgeMaterialSlots) {
            delete modelData.edgeMaterialSlots;
        }

        const serializedModelContent = shouldMinifyJsonAsset(absoluteModelPath)
            ? JSON.stringify(modelData)
            : JSON.stringify(modelData, null, 2);

        const saveResponse = await windowRef.fetch('/api/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                path: absoluteModelPath,
                content: serializedModelContent
            })
        });

        if (!saveResponse.ok) {
            throw new Error(`Failed to save model file (${saveResponse.status})`);
        }

        const normalizedAbsoluteModelPath = String(absoluteModelPath).replace(/\\/g, '/');
        if (engine.assetCache && typeof engine.assetCache.delete === 'function') {
            engine.assetCache.delete(absoluteModelPath);
            engine.assetCache.delete(normalizedAbsoluteModelPath);
        }

        if (engine.materialDiscoveryCache && typeof engine.materialDiscoveryCache.set === 'function') {
            const cacheEntry = {
                slots: [...persistedSlotPaths],
                names: [...persistedSlotNames]
            };
            engine.materialDiscoveryCache.set(absoluteModelPath, cacheEntry);
            engine.materialDiscoveryCache.set(normalizedAbsoluteModelPath, cacheEntry);
        }
    }

    function uiSelectMaterialSlot(uuid, index) {
        const go = getGameObject(uuid);
        if (!go) return;
        go.activeMaterialSlotIndex = index;
        refreshInspector();
    }

    function uiRemoveMaterialSlot(uuid, index) {
        return removePrimitiveMaterialSlot(getGameObject(uuid), index, windowRef);
    }

    async function uiSetMaterialSlot(uuid, slotIndex, matPath) {
        const engine = getEngine();
        if (!engine) {
            console.error('Engine ref missing');
            return;
        }
        const go = getGameObject(uuid);
        if (!go) {
            console.error('GameObject not found');
            return;
        }

        if (!go.materialSlots) go.materialSlots = [];
        while (go.materialSlots.length <= slotIndex) go.materialSlots.push(null);
        go.materialSlots[slotIndex] = matPath;

        if (go.type === 'Terrain' && typeof go.setTerrainMaterialAsset === 'function') {
            await go.setTerrainMaterialAsset(matPath, engine);
            if (engine.renderer && engine.scene && engine.camera) {
                engine.renderer.clear();
                engine.renderer.render(engine.scene, engine.camera);
            }
            refreshInspector();
            markSceneDirty();
            return;
        }

        try {
            await persistModelMaterialSlotReferences(go, engine);
        } catch (error) {
            console.warn('[MaterialSlots] Failed to persist slot references into model:', error);
        }

        if (go.mesh) {
            // Material edits do not change geometry. Keep the existing mesh and its
            // slot map so Child Of proxies, bone parents, and local transforms stay intact.
            if (!Array.isArray(go.materialSlotNames) || go.materialSlotNames.length === 0) {
                engine.discoverMaterialSlots(go, go.mesh);
            }
            await engine.applyMaterialsToMesh(go).catch((error) => {
                console.error('Failed to apply material slot:', error);
            });
        }

        if (engine.renderer && engine.scene && engine.camera) {
            engine.renderer.clear();
            engine.renderer.render(engine.scene, engine.camera);
        }
        refreshInspector();
        markSceneDirty();
    }

    const controller = {
        uiSelectMaterialSlot,
        uiRemoveMaterialSlot,
        uiSetMaterialSlot,
        installGlobals() {
            windowRef.uiSelectMaterialSlot = uiSelectMaterialSlot;
            windowRef.uiRemoveMaterialSlot = uiRemoveMaterialSlot;
            windowRef.uiSetMaterialSlot = uiSetMaterialSlot;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__materialSlotController = controller;
    setEditorContextValue('materialSlotController', controller);
    return controller;
}


