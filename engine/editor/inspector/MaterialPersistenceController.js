import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import {
    applyShaderGraphMaterialState,
    clearMaterialShaderGraphRuntimeUserData,
    ensureMaterialShaderGraph,
    getMaterialShaderGraphNativeTexturePaths
} from '../../shared/MaterialShaderGraph.js?v=73';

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
        '_compiledLayerShader',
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
        '_layerSceneColorCaptureMaterialSignature',
        '_isLitPatched',
        'textureLayers',
        'layerTransparencyMode',
        'importedTextureLayers',
        'importedTextureLayersVersion',
        '_shaderGraphGpuBackend',
        '_shaderGraphGpuProgram',
        '_compiledShaderGraphGpuShader',
        '_shaderGraphGpuAddedUseUv',
        '_shaderGraphGpuSuppressedMap'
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

    function cloneSerializableMaterialSnapshot(material) {
        if (!material || typeof material.clone !== 'function') return null;
        const snapshot = material.clone();
        snapshot.userData = JSON.parse(JSON.stringify(material.userData || {}));
        if ('name' in material) snapshot.name = material.name;
        if ('type' in material) snapshot.type = material.type;
        STANDARD_TEXTURE_PATH_PROPS.forEach((prop) => {
            if (Object.prototype.hasOwnProperty.call(snapshot, prop)) {
                snapshot[prop] = null;
            }
        });
        return snapshot;
    }

    function stripRuntimeUserDataForSerialization(userData) {
        if (!userData || typeof userData !== 'object') return userData;
        MATERIAL_RUNTIME_USERDATA_KEYS.forEach((runtimeKey) => {
            if (Object.prototype.hasOwnProperty.call(userData, runtimeKey)) {
                delete userData[runtimeKey];
            }
        });
        clearMaterialShaderGraphRuntimeUserData(userData);
        delete userData.materialEditorMode;
        return userData;
    }

    function shouldMinifyJsonAsset(path) {
        const normalized = String(path || '').trim().toLowerCase();
        if (!normalized) return false;
        return normalized.endsWith('.model')
            || normalized.endsWith('.action')
            || normalized.endsWith('.mat');
    }

    async function saveMaterial(path, providedMaterial = null, silent = false, saveOptions = {}) {
        const engine = getEngine();
        if (!engine || !path) return;
        const skipShaderGraphApply = !!(saveOptions && saveOptions.skipShaderGraphApply);
        const skipPreviewRefresh = !!(saveOptions && saveOptions.skipPreviewRefresh);
        const suppressAssetHotReload = !!(saveOptions && saveOptions.suppressAssetHotReload);

        const absPath = engine.absolutizePath(path);
        let material = providedMaterial;
        if (!material) {
            material = engine.materialCache.get(absPath) || engine.materialCache.get(path);
        }
        if (!material) return;

        material.userData = material.userData || {};
        ensureMaterialShaderGraph(material);
        if (!skipShaderGraphApply) {
            applyShaderGraphMaterialState(material, {
                THREE: windowRef.THREE || globalThis.THREE,
                disposeTextures: false,
                loadTexture: (texturePath, _mapProp = '', textureOptions = {}) => {
                    if (!texturePath || !engine || typeof engine.loadManagedTextureAsset !== 'function') return null;
                    return engine.loadManagedTextureAsset(texturePath, {
                        ...textureOptions,
                        flipY: !!material.userData.textureFlipY,
                        textureRole: _mapProp
                    });
                }
            });
        }
        let json;
        const materialSnapshot = cloneSerializableMaterialSnapshot(material);
        if (materialSnapshot && typeof materialSnapshot.toJSON === 'function') {
            stripRuntimeUserDataForSerialization(materialSnapshot.userData);
            json = materialSnapshot.toJSON();
        } else {
            const removedRuntimeUserData = new Map();
            MATERIAL_RUNTIME_USERDATA_KEYS.forEach((runtimeKey) => {
                if (Object.prototype.hasOwnProperty.call(material.userData, runtimeKey)) {
                    removedRuntimeUserData.set(runtimeKey, material.userData[runtimeKey]);
                    delete material.userData[runtimeKey];
                }
            });
            try {
                json = material.toJSON();
            } finally {
                removedRuntimeUserData.forEach((value, runtimeKey) => {
                    material.userData[runtimeKey] = value;
                });
            }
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
        const savedStandardTexturePaths = material.userData && material.userData.shaderGraph
            ? getMaterialShaderGraphNativeTexturePaths(material)
            : ((material.userData && material.userData.standardTexturePaths) || {});
        STANDARD_TEXTURE_PATH_PROPS.forEach((prop) => {
            const value = savedStandardTexturePaths[prop];
            if (typeof value === 'string' && value) {
                standardTexturePaths[prop] = value.replace(/\\/g, '/');
            }
        });

        json.userData = stripRuntimeUserDataForSerialization(json.userData || {}) || {};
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
        const supportsNormalMap = material.type === 'MeshStandardMaterial' || material.type === 'MeshPhongMaterial';
        if (supportsNormalMap && (standardTexturePaths.normalMap || material.normalMap)) {
            const normalScale = material.normalScale;
            const normalScaleX = normalScale && Number.isFinite(Number(normalScale.x)) ? Number(normalScale.x) : 1;
            const normalScaleY = normalScale && Number.isFinite(Number(normalScale.y)) ? Number(normalScale.y) : 1;
            json.normalScale = [normalScaleX, normalScaleY];
        } else {
            delete json.normalMap;
            delete json.normalScale;
            delete json.bumpMap;
            delete json.bumpScale;
            if (json.userData && json.userData.standardTexturePaths) {
                delete json.userData.standardTexturePaths.normalMap;
                delete json.userData.standardTexturePaths.bumpMap;
                if (Object.keys(json.userData.standardTexturePaths).length === 0) {
                    delete json.userData.standardTexturePaths;
                }
            }
        }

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
        json.renderPriorityStateVersion = 2;

        // Render Priority temporarily changes polygon offset at runtime. Persist the
        // captured base values instead of baking that temporary bias into the asset.
        const storedPolygonOffsetBase = material.userData && material.userData._basePolygonOffsetState;
        const polygonOffsetBase = storedPolygonOffsetBase || {
            polygonOffset: material.polygonOffset,
            polygonOffsetFactor: material.polygonOffsetFactor,
            polygonOffsetUnits: material.polygonOffsetUnits
        };
        const basePolygonOffsetFactor = Number(polygonOffsetBase.polygonOffsetFactor);
        const basePolygonOffsetUnits = Number(polygonOffsetBase.polygonOffsetUnits);
        if (polygonOffsetBase.polygonOffset === true) json.polygonOffset = true;
        else delete json.polygonOffset;
        if (Number.isFinite(basePolygonOffsetFactor) && basePolygonOffsetFactor !== 0) {
            json.polygonOffsetFactor = basePolygonOffsetFactor;
        } else {
            delete json.polygonOffsetFactor;
        }
        if (Number.isFinite(basePolygonOffsetUnits) && basePolygonOffsetUnits !== 0) {
            json.polygonOffsetUnits = basePolygonOffsetUnits;
        } else {
            delete json.polygonOffsetUnits;
        }

        try {
            const serializedContent = shouldMinifyJsonAsset(absPath)
                ? JSON.stringify(json)
                : JSON.stringify(json, null, 2);
            if (
                suppressAssetHotReload
                && windowRef.__projectAssetHotReloadController
                && typeof windowRef.__projectAssetHotReloadController.markInternalAssetSave === 'function'
            ) {
                windowRef.__projectAssetHotReloadController.markInternalAssetSave(absPath);
            }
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
                if (!skipPreviewRefresh && typeof windowRef.invalidateMaterialAssetPreview === 'function') {
                    windowRef.invalidateMaterialAssetPreview(absPath, { refreshVisible: true, delayMs: 20 });
                } else if (!skipPreviewRefresh && typeof windowRef.refreshVisibleMaterialAssetPreviews === 'function') {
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
