import { setEditorContextValue } from '../app/EditorContext.js?v=1';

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

    function uiSelectMaterialSlot(uuid, index) {
        const go = getGameObject(uuid);
        if (!go) return;
        go.activeMaterialSlotIndex = index;
        refreshInspector();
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


