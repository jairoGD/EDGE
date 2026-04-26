import { setEditorContextValue } from '../app/EditorContext.js?v=1';

const DEFORMATION_PRESETS = new Set(['none', 'wind', 'water', 'gust']);
const DEFORMATION_VERTEX_ATTRIBUTES = new Set(['color', 'color_1', 'color_2', 'color_3']);

function clamp(value, min, max, fallback) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return fallback;
    return Math.max(min, Math.min(max, numeric));
}

function sanitizePreset(value) {
    const normalized = String(value || '').trim().toLowerCase();
    return DEFORMATION_PRESETS.has(normalized) ? normalized : 'none';
}

function sanitizeVertexAttribute(value) {
    const normalized = String(value || '').trim().toLowerCase();
    return DEFORMATION_VERTEX_ATTRIBUTES.has(normalized) ? normalized : 'color';
}

export function createModelDeformationController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;

    if (!windowRef) return null;
    if (windowRef.__modelDeformationController) return windowRef.__modelDeformationController;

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
        return engine && Array.isArray(engine.gameObjects)
            ? engine.gameObjects.find((entry) => entry && entry.uuid === uuid)
            : null;
    }

    function refreshViewport() {
        const engine = getEngine();
        if (!engine || !engine.renderer || !engine.scene || !engine.camera) return;
        try {
            engine.renderer.clear();
            engine.renderer.render(engine.scene, engine.camera);
        } catch (_error) {
            // Ignore one-off render errors from transient editor states.
        }
    }

    function flagGameObjectMaterialsForUpdate(gameObject) {
        if (!gameObject || !gameObject.mesh || typeof gameObject.mesh.traverse !== 'function') return;
        gameObject.mesh.traverse((node) => {
            if (!node || (!node.isMesh && !node.isSkinnedMesh) || !node.material) return;
            if (node.userData && node.userData.gameObject && node.userData.gameObject !== gameObject) return;
            const materials = Array.isArray(node.material) ? node.material : [node.material];
            materials.forEach((material) => {
                if (!material) return;
                material.needsUpdate = true;
                if (material.customDepthMaterial) material.customDepthMaterial.needsUpdate = true;
                if (material.customDistanceMaterial) material.customDistanceMaterial.needsUpdate = true;
            });
        });
    }

    function applyGameObjectDeformationPatch(uuid, patch = {}, optionsOverride = {}) {
        const engine = getEngine();
        if (!engine) return false;
        const gameObject = getGameObject(uuid);
        if (!gameObject) return false;

        const shouldRefreshInspector = optionsOverride.refreshInspector === true;
        const shouldMarkMaterials = optionsOverride.markMaterials === true;

        if (typeof engine.setGameObjectDeformationSettings === 'function') {
            engine.setGameObjectDeformationSettings(gameObject, patch);
        } else {
            const current = (gameObject.deformation && typeof gameObject.deformation === 'object')
                ? gameObject.deformation
                : {};
            gameObject.deformation = { ...current, ...patch };
        }

        if (shouldMarkMaterials) {
            flagGameObjectMaterialsForUpdate(gameObject);
        }

        refreshViewport();
        markSceneDirty();
        if (shouldRefreshInspector) refreshInspector();
        return true;
    }

    function uiSetGameObjectDeformationPreset(uuid, preset) {
        return applyGameObjectDeformationPatch(uuid, {
            preset: sanitizePreset(preset)
        }, { markMaterials: true, refreshInspector: true });
    }

    function uiSetGameObjectDeformationVertexAttribute(uuid, attributeName) {
        return applyGameObjectDeformationPatch(uuid, {
            vertexAttribute: sanitizeVertexAttribute(attributeName)
        }, { markMaterials: true, refreshInspector: true });
    }

    function uiSetGameObjectDeformationNumber(uuid, key, value) {
        const allowedKeys = {
            strength: () => clamp(value, 0, 8, 0.25),
            frequency: () => clamp(value, 0, 16, 1.25),
            speed: () => clamp(value, 0, 16, 1.0),
            maskContrast: () => clamp(value, 0.05, 8, 1.0)
        };
        if (!Object.prototype.hasOwnProperty.call(allowedKeys, key)) return false;
        const numericValue = allowedKeys[key]();
        return applyGameObjectDeformationPatch(uuid, { [key]: numericValue }, { markMaterials: false, refreshInspector: false });
    }

    function uiSetSceneDeformationNumber(key, value) {
        const engine = getEngine();
        if (!engine) return false;

        const allowedKeys = {
            directionX: () => clamp(value, -1, 1, 1),
            directionZ: () => clamp(value, -1, 1, 0),
            speed: () => clamp(value, 0, 8, 1),
            strength: () => clamp(value, 0, 8, 1)
        };
        if (!Object.prototype.hasOwnProperty.call(allowedKeys, key)) return false;

        const nextValue = allowedKeys[key]();
        if (typeof engine.setGlobalDeformationSettings === 'function') {
            engine.setGlobalDeformationSettings({ [key]: nextValue });
        } else {
            const current = (engine.globalDeformationSettings && typeof engine.globalDeformationSettings === 'object')
                ? engine.globalDeformationSettings
                : {};
            engine.globalDeformationSettings = { ...current, [key]: nextValue };
        }

        refreshViewport();
        markSceneDirty();
        return true;
    }

    const controller = {
        uiSetGameObjectDeformationPreset,
        uiSetGameObjectDeformationVertexAttribute,
        uiSetGameObjectDeformationNumber,
        uiSetSceneDeformationNumber,
        installGlobals() {
            windowRef.uiSetGameObjectDeformationPreset = uiSetGameObjectDeformationPreset;
            windowRef.uiSetGameObjectDeformationVertexAttribute = uiSetGameObjectDeformationVertexAttribute;
            windowRef.uiSetGameObjectDeformationNumber = uiSetGameObjectDeformationNumber;
            windowRef.uiSetSceneDeformationNumber = uiSetSceneDeformationNumber;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__modelDeformationController = controller;
    setEditorContextValue('modelDeformationController', controller);
    return controller;
}
