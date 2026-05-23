import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createMaterialPersistenceController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;

    if (!windowRef) return null;
    if (windowRef.__materialPersistenceController) return windowRef.__materialPersistenceController;

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const showToast = (...args) => {
        if (typeof options.showToast === 'function') {
            options.showToast(...args);
            return;
        }
        if (typeof windowRef.showToast === 'function') windowRef.showToast(...args);
    };

    function alertUser(message) {
        if (typeof windowRef.alert === 'function') windowRef.alert(message);
    }

    const MATERIAL_RUNTIME_USERDATA_KEYS = [
        'layerUniforms',
        '_runtimeTextureLayerEntries',
        '_runtimeTextureLayers',
        '_runtimeLayerPathToIndex',
        '_runtimeTextureFolderEntries',
        '_runtimeTextureFolders',
        '_runtimeFolderPathToIndex',
        '_layerTextureCache',
        '_textureLayerTreeInitialized',
        '_layerAnimationConfigs',
        '_layerAnimationRuntime',
        '_layerMotionConfigs',
        '_layerMotionRuntime',
        '_hasAnimatedTextureLayers',
        '_hasDepthFactorLayerSource',
        '_baseRenderState',
        '_basePolygonOffsetState',
        '_layerCount',
        '_layerVersion',
        '_layerSceneColorCaptureMaterial',
        '_layerSceneColorCaptureMaterialSignature'
    ];
    const STANDARD_TEXTURE_PATH_PROPS = [
        'map',
        'normalMap',
        'roughnessMap',
        'metalnessMap',
        'emissiveMap',
        'aoMap',
        'alphaMap',
        'lightMap',
        'bumpMap'
    ];

    function shouldMinifyJsonAsset(path) {
        const normalized = String(path || '').trim().toLowerCase();
        if (!normalized) return false;
        return normalized.endsWith('.model')
            || normalized.endsWith('.action')
            || normalized.endsWith('.mat');
    }

    async function saveMaterial(path, providedMaterial = null, silent = false) {
        const engine = getEngine();
        if (!engine || !path) return;

        const absPath = engine.absolutizePath(path);
        let material = providedMaterial;
        if (!material) {
            material = engine.materialCache.get(absPath) || engine.materialCache.get(path);
        }
        if (!material) return;

        material.userData = material.userData || {};
        const removedRuntimeUserData = new Map();
        MATERIAL_RUNTIME_USERDATA_KEYS.forEach((runtimeKey) => {
            if (Object.prototype.hasOwnProperty.call(material.userData, runtimeKey)) {
                removedRuntimeUserData.set(runtimeKey, material.userData[runtimeKey]);
                delete material.userData[runtimeKey];
            }
        });

        let json;
        try {
            json = material.toJSON();
        } finally {
            removedRuntimeUserData.forEach((value, runtimeKey) => {
                material.userData[runtimeKey] = value;
            });
        }
        json.roughness = material.roughness;
        json.metalness = material.metalness;
        json.vertexColors = material.vertexColors;
        json.side = material.side;

        if (material.type === 'MeshToonMaterial') {
            json.toonLightThreshold = material.toonLightThreshold;
        } else {
            delete json.toonLightThreshold;
        }

        const standardTexturePaths = {};
        const savedStandardTexturePaths = (material.userData && material.userData.standardTexturePaths) || {};
        STANDARD_TEXTURE_PATH_PROPS.forEach((prop) => {
            const value = savedStandardTexturePaths[prop];
            if (typeof value === 'string' && value) {
                standardTexturePaths[prop] = value.replace(/\\/g, '/');
            }
        });

        json.userData = json.userData || {};
        MATERIAL_RUNTIME_USERDATA_KEYS.forEach((runtimeKey) => {
            if (Object.prototype.hasOwnProperty.call(json.userData, runtimeKey)) {
                delete json.userData[runtimeKey];
            }
        });
        if (Object.keys(standardTexturePaths).length > 0) {
            json.userData.standardTexturePaths = standardTexturePaths;
        } else if (json.userData.standardTexturePaths) {
            delete json.userData.standardTexturePaths;
        }

        const applySavedTexturePath = (prop) => {
            if (standardTexturePaths[prop]) {
                json[prop] = standardTexturePaths[prop];
            } else if (!material[prop]) {
                delete json[prop];
            }
        };

        STANDARD_TEXTURE_PATH_PROPS.forEach((prop) => applySavedTexturePath(prop));

        if (material.type !== 'MeshStandardMaterial') {
            delete json.roughnessMap;
            delete json.metalnessMap;
        }

        if (material.userData.textureLayers) {
            json.textureLayers = material.userData.textureLayers;
        }
        json.layerTransparencyMode = (material.userData && (material.userData.layerTransparencyMode === 'hash' || material.userData.layerTransparencyMode === 'auto'))
            ? material.userData.layerTransparencyMode
            : 'classic';
        json.faceOrientation = (() => {
            const raw = String(
                (material.userData && material.userData.faceOrientation)
                || material.faceOrientation
                || 'normal'
            ).toLowerCase();
            if (raw === 'srinkwrap') return 'shrinkwrap';
            if (raw === 'billboard' || raw === 'halo' || raw === 'shadow' || raw === 'shrinkwrap') return raw;
            return 'normal';
        })();
        json.userData.faceOrientation = json.faceOrientation;
        const shrinkwrapRayDistance = Number(material.userData && material.userData.shrinkwrapRayDistance);
        if (Number.isFinite(shrinkwrapRayDistance)) {
            const clampedDistance = Math.max(0.001, shrinkwrapRayDistance);
            json.shrinkwrapRayDistance = clampedDistance;
            json.userData.shrinkwrapRayDistance = clampedDistance;
        } else {
            delete json.shrinkwrapRayDistance;
            if (json.userData && Object.prototype.hasOwnProperty.call(json.userData, 'shrinkwrapRayDistance')) {
                delete json.userData.shrinkwrapRayDistance;
            }
        }
        const shrinkwrapOffset = Number(
            (material.userData && material.userData.shrinkwrapOffset) !== undefined
                ? material.userData.shrinkwrapOffset
                : material.shrinkwrapOffset
        );
        if (Number.isFinite(shrinkwrapOffset)) {
            json.shrinkwrapOffset = shrinkwrapOffset;
            json.userData.shrinkwrapOffset = shrinkwrapOffset;
        } else {
            delete json.shrinkwrapOffset;
            if (json.userData && Object.prototype.hasOwnProperty.call(json.userData, 'shrinkwrapOffset')) {
                delete json.userData.shrinkwrapOffset;
            }
        }
        const shrinkwrapTag = String(
            (material.userData && material.userData.shrinkwrapTag) !== undefined
                ? material.userData.shrinkwrapTag
                : (material.shrinkwrapTag || '')
        ).trim();
        if (shrinkwrapTag) {
            json.shrinkwrapTag = shrinkwrapTag;
            json.userData.shrinkwrapTag = shrinkwrapTag;
        } else {
            delete json.shrinkwrapTag;
            if (json.userData && Object.prototype.hasOwnProperty.call(json.userData, 'shrinkwrapTag')) {
                delete json.userData.shrinkwrapTag;
            }
        }
        json.renderPriority = Number(material.userData && material.userData.renderPriority);
        if (!Number.isFinite(json.renderPriority)) json.renderPriority = 0;

        try {
            const serializedContent = shouldMinifyJsonAsset(absPath)
                ? JSON.stringify(json)
                : JSON.stringify(json, null, 2);
            const res = await windowRef.fetch('/api/save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    path: absPath,
                    content: serializedContent
                })
            });
            console.log(`[SaveMaterial] Server response: ${res.status} for ${absPath}`);
            if (res.ok) {
                if (typeof windowRef.invalidateMaterialAssetPreview === 'function') {
                    windowRef.invalidateMaterialAssetPreview(absPath, { refreshVisible: true, delayMs: 20 });
                } else if (typeof windowRef.refreshVisibleMaterialAssetPreviews === 'function') {
                    windowRef.refreshVisibleMaterialAssetPreviews({ force: true, delayMs: 20 });
                }
                if (!silent) showToast('Material saved!');
            } else if (!silent) {
                alertUser('Failed to save material.');
            }
        } catch (error) {
            console.error('Error saving material:', error);
            alertUser('Error saving material.');
        }
    }

    const controller = {
        saveMaterial,
        installGlobals() {
            windowRef.saveMaterial = saveMaterial;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__materialPersistenceController = controller;
    setEditorContextValue('materialPersistenceController', controller);
    return controller;
}
