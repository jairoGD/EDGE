import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createMaterialRefreshController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;

    if (!windowRef) return null;
    if (windowRef.__materialRefreshController) return windowRef.__materialRefreshController;

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const markSceneDirty = () => {
        if (typeof options.markSceneDirty === 'function') {
            options.markSceneDirty();
            return;
        }
        if (typeof windowRef.markSceneDirty === 'function') windowRef.markSceneDirty();
    };
    const refreshInspector = () => {
        if (typeof options.refreshInspector === 'function') {
            options.refreshInspector();
            return;
        }
        if (typeof windowRef.refreshInspector === 'function') windowRef.refreshInspector();
    };
    const saveMaterial = async (...args) => {
        if (typeof options.saveMaterial === 'function') return options.saveMaterial(...args);
        if (typeof windowRef.saveMaterial === 'function') return windowRef.saveMaterial(...args);
        return undefined;
    };

    async function uiRefreshMaterial(matPath) {
        const engine = getEngine();
        if (!engine || !engine.materialCache) return;

        const absPath = engine.absolutizePath(matPath);
        const material = engine.materialCache.get(absPath);
        if (!material) return;

        if (engine.rebuildMaterialLayers) {
            engine.rebuildMaterialLayers(material);
        }
        if (engine.applyMaterialRenderPriority) {
            engine.applyMaterialRenderPriority(material);
        }
        if (engine.refreshMaterialRenderPriorityInScene) {
            engine.refreshMaterialRenderPriorityInScene(material);
        }
        if (engine.refreshMaterialShadowFlagsInScene) {
            engine.refreshMaterialShadowFlagsInScene(material);
        }

        material.needsUpdate = true;
        material.uniformsNeedUpdate = true;
        material._unsaved = true;
        markSceneDirty();

        const affectedObjects = [];
        engine.gameObjects.forEach((go) => {
            let uses = false;
            if (go.materialPath && engine.absolutizePath(go.materialPath) === absPath) uses = true;
            if (!uses && Array.isArray(go.materialSlots)) {
                for (const slot of go.materialSlots) {
                    if (slot && engine.absolutizePath(slot) === absPath) {
                        uses = true;
                        break;
                    }
                }
            }
            if (uses) affectedObjects.push(go);
        });

        if (affectedObjects.length > 0) {
            await Promise.all(affectedObjects.map((go) => engine.applyMaterialsToMesh(go)));
        }

        await saveMaterial(matPath, material, true);
        if (typeof windowRef.invalidateMaterialAssetPreview === 'function') {
            windowRef.invalidateMaterialAssetPreview(absPath, { refreshVisible: true, delayMs: 20 });
        } else if (typeof windowRef.refreshVisibleMaterialAssetPreviews === 'function') {
            windowRef.refreshVisibleMaterialAssetPreviews({ force: true, delayMs: 20 });
        }
        refreshInspector();
        engine.updateLighting();
    }

    const controller = {
        uiRefreshMaterial,
        installGlobals() {
            windowRef.uiRefreshMaterial = uiRefreshMaterial;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__materialRefreshController = controller;
    setEditorContextValue('materialRefreshController', controller);
    return controller;
}
