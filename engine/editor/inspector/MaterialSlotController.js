import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createMaterialSlotController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const historyCommandName = 'Set Material Slot';

    if (!windowRef) return null;
    if (windowRef.__materialSlotController) return windowRef.__materialSlotController;

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getHistory = () => (typeof options.getHistory === 'function' ? options.getHistory() : windowRef.historyRef);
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

    function uiSelectMaterialSlot(uuid, index) {
        const go = getGameObject(uuid);
        if (!go) return;
        go.activeMaterialSlotIndex = index;
        refreshInspector();
    }

    function normalizeSlotIndex(slotIndex) {
        const parsed = Number(slotIndex);
        if (!Number.isFinite(parsed)) return 0;
        return Math.max(0, Math.floor(parsed));
    }

    function normalizeMaterialPath(matPath) {
        if (matPath == null || matPath === '') return null;
        return String(matPath).replace(/\\/g, '/');
    }

    function createMaterialSlotCommand(uuid, slotIndex, oldPath, newPath, options = {}) {
        let skipFirstExecute = options.alreadyApplied === true;
        return {
            name: historyCommandName,
            execute: () => {
                if (skipFirstExecute) {
                    skipFirstExecute = false;
                    return;
                }
                void uiSetMaterialSlot(uuid, slotIndex, newPath, { skipHistory: true });
            },
            undo: () => {
                void uiSetMaterialSlot(uuid, slotIndex, oldPath, { skipHistory: true });
            }
        };
    }

    async function uiSetMaterialSlot(uuid, slotIndex, matPath, commandOptions = {}) {
        const engine = getEngine();
        if (!engine) {
            console.error('Engine ref missing');
            return;
        }
        const safeSlotIndex = normalizeSlotIndex(slotIndex);
        const normalizedPath = normalizeMaterialPath(matPath);
        const go = getGameObject(uuid);
        if (!go) {
            console.error('GameObject not found');
            return;
        }

        if (!commandOptions || commandOptions.skipHistory !== true) {
            const history = getHistory();
            if (history && typeof history.execute === 'function') {
                const existingPath = normalizeMaterialPath(
                    Array.isArray(go.materialSlots) ? go.materialSlots[safeSlotIndex] : null
                );
                if (existingPath !== normalizedPath) {
                    await uiSetMaterialSlot(go.uuid, safeSlotIndex, normalizedPath, { skipHistory: true });
                    history.execute(createMaterialSlotCommand(go.uuid, safeSlotIndex, existingPath, normalizedPath, {
                        alreadyApplied: true
                    }));
                }
                return;
            }
        }

        if (!go.materialSlots) go.materialSlots = [];
        while (go.materialSlots.length <= safeSlotIndex) go.materialSlots.push(null);
        go.materialSlots[safeSlotIndex] = normalizedPath;
        if (safeSlotIndex === 0) {
            // Keep legacy path aligned for old code paths/serialization.
            go.materialPath = normalizedPath;
        }

        if (go.mesh) {
            go.mesh.traverse((node) => {
                if (node.userData && node.userData.__EDGESlotMap) delete node.userData.__EDGESlotMap;
            });
            if (go.meshPath) {
                await engine.loadMeshForObject(go, true).catch((error) => {
                    console.error('Failed to reload mesh after material slot change:', error);
                });
            } else {
                engine.discoverMaterialSlots(go, go.mesh);
                engine.replaceGameObjectMesh(go, go.mesh);
                await engine.applyMaterialsToMesh(go).catch((error) => {
                    console.error('Failed to apply material slot:', error);
                });
            }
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
        uiSetMaterialSlot,
        installGlobals() {
            windowRef.uiSelectMaterialSlot = uiSelectMaterialSlot;
            windowRef.uiSetMaterialSlot = uiSetMaterialSlot;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__materialSlotController = controller;
    setEditorContextValue('materialSlotController', controller);
    return controller;
}


