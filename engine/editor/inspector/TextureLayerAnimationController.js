import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import {
    flattenTextureLayerTree,
    getTextureLayerNodeByPath,
    normalizeTextureLayerTree,
    textureLayerPathToString
} from '../../shared/TextureLayerTree.js?v=1';

export function createTextureLayerAnimationController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;

    if (!windowRef) return null;
    if (windowRef.__textureLayerAnimationController) return windowRef.__textureLayerAnimationController;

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

    function ensureTextureLayerTree(material) {
        if (!material) return [];
        material.userData = material.userData || {};
        if (!material.userData._textureLayerTreeInitialized) {
            material.userData.textureLayers = normalizeTextureLayerTree(material.userData.textureLayers || []);
            material.userData._textureLayerTreeInitialized = true;
        } else if (!Array.isArray(material.userData.textureLayers)) {
            material.userData.textureLayers = [];
        }
        return material.userData.textureLayers;
    }

    function resolveTextureLayerNode(material, layerPath) {
        const tree = ensureTextureLayerTree(material);
        let resolvedPath = '';
        const numericRef = Number(layerPath);
        if (Number.isFinite(numericRef) && Number.isInteger(numericRef) && typeof layerPath !== 'string') {
            const flatEntries = flattenTextureLayerTree(tree, { includeCollapsedChildren: true });
            const entry = flatEntries[numericRef];
            resolvedPath = entry ? entry.path : '';
        } else {
            resolvedPath = textureLayerPathToString(layerPath);
        }
        if (!resolvedPath) return null;
        return getTextureLayerNodeByPath(tree, resolvedPath);
    }

    function uiGetActiveTextureLayerKey(material) {
        if (!material) return null;
        return `activeLayer_${material.uuid}`;
    }

    function uiGetTextureLayerAnimationStateKey(material, layerPath) {
        if (!material) return null;
        const resolved = resolveTextureLayerNode(material, layerPath);
        const resolvedPath = resolved ? resolved.path : '';
        if (!resolvedPath) return null;
        return `activeLayerAnimation_${material.uuid}_${resolvedPath.replace(/\//g, '_')}`;
    }

    function uiGetTextureLayerFrameCount(layer) {
        const columns = Math.max(1, Math.floor(Number(layer && layer.spriteSheetColumns) || 1));
        const rows = Math.max(1, Math.floor(Number(layer && layer.spriteSheetRows) || 1));
        return columns * rows;
    }

    function uiClampTextureLayerFrame(value, totalFrames, fallback = 1) {
        const numericValue = Number(value);
        const safeValue = Number.isFinite(numericValue) ? Math.floor(numericValue) : fallback;
        return Math.min(Math.max(safeValue, 1), Math.max(1, totalFrames));
    }

    function uiNormalizeAnimationFps(value, fallback = 8) {
        const numericValue = Number(value);
        if (!Number.isFinite(numericValue)) return fallback;
        const absValue = Math.abs(numericValue);
        if (absValue >= 0.1) return numericValue;
        if (numericValue < 0) return -0.1;
        if (numericValue > 0) return 0.1;
        return fallback;
    }

    function uiLayerSupportsTextureAnimation(layer) {
        const mappingType = Number(layer && layer.mappingType);
        const blendMode = Number(layer && layer.blendMode);
        return (!Number.isFinite(mappingType) || mappingType < 2) && blendMode !== 5;
    }

    function uiLayerSupportsTextureMotion(layer) {
        const sourceType = Number(layer && layer.sourceType);
        if (sourceType === 5) return true;
        if (Number.isFinite(sourceType) && sourceType !== 0) return false;
        const mappingType = Number(layer && layer.mappingType);
        return !Number.isFinite(mappingType) || mappingType < 2;
    }

    function uiNormalizeTextureLayerAnimations(layer) {
        if (!layer) return;
        layer.syncAnimation = layer.syncAnimation !== false;

        const totalFrames = uiGetTextureLayerFrameCount(layer);
        const rawAnimations = Array.isArray(layer.spriteAnimations) ? layer.spriteAnimations : [];
        layer.spriteAnimations = rawAnimations.map((animation, animationIndex) => {
            const startFrame = uiClampTextureLayerFrame(animation && animation.startFrame, totalFrames, 1);
            const requestedEndFrame = uiClampTextureLayerFrame(animation && animation.endFrame, totalFrames, startFrame);
            return {
                name: (animation && typeof animation.name === 'string' && animation.name.trim()) ? animation.name.trim() : `Animation ${animationIndex + 1}`,
                startFrame,
                endFrame: requestedEndFrame,
                fps: uiNormalizeAnimationFps(animation && animation.fps, 8),
                loop: animation && animation.loop !== undefined ? !!animation.loop : true
            };
        });

        if (layer.spriteAnimations.length === 0) {
            layer.activeAnimationIndex = -1;
            return;
        }

        const rawActiveAnimationIndex = Number(layer.activeAnimationIndex);
        layer.activeAnimationIndex = Math.min(
            Math.max(Number.isFinite(rawActiveAnimationIndex) ? Math.floor(rawActiveAnimationIndex) : 0, 0),
            layer.spriteAnimations.length - 1
        );
    }

    function uiSyncTextureLayerAnimationSelection(material, layerPath) {
        if (!material) return -1;
        const engine = getEngine();
        const resolved = resolveTextureLayerNode(material, layerPath);
        if (!resolved || !resolved.node) return -1;

        const layer = resolved.node;
        uiNormalizeTextureLayerAnimations(layer);
        if (layer.syncAnimation === false &&
            engine &&
            typeof engine.getMaterialTextureLayerRuntimeIndex === 'function' &&
            typeof engine.getMaterialLayerAnimationState === 'function' &&
            typeof windowRef.getSelectedObjects === 'function') {
            const selectedObjects = windowRef.getSelectedObjects();
            if (Array.isArray(selectedObjects) && selectedObjects.length === 1 && selectedObjects[0]) {
                const runtimeLayerIndex = engine.getMaterialTextureLayerRuntimeIndex(material, resolved.path);
                if (Number.isFinite(runtimeLayerIndex) && runtimeLayerIndex >= 0) {
                    const localState = engine.getMaterialLayerAnimationState(material, runtimeLayerIndex, {
                        gameObjectRef: selectedObjects[0]
                    });
                    const localAnimationIndex = Number(localState && localState.selectedAnimationIndex);
                    if (Number.isFinite(localAnimationIndex)) return Math.floor(localAnimationIndex);
                }
            }
        }
        return Number.isFinite(Number(layer.activeAnimationIndex)) ? Math.floor(Number(layer.activeAnimationIndex)) : -1;
    }

    function uiTouchLayerAnimation(material, resetPlayback = true, refreshInspectorUI = false) {
        if (!material) return;
        const engine = getEngine();
        if (engine && typeof engine._setMaterialRuntimeTextureLayers === 'function') {
            engine._setMaterialRuntimeTextureLayers(material, material.userData && material.userData.textureLayers ? material.userData.textureLayers : []);
        }
        if (engine && engine.refreshMaterialLayerAnimationState) {
            engine.refreshMaterialLayerAnimationState(material, resetPlayback);
        }
        material.uniformsNeedUpdate = true;
        if (material.customDepthMaterial) material.customDepthMaterial.uniformsNeedUpdate = true;
        if (material.customDistanceMaterial) material.customDistanceMaterial.uniformsNeedUpdate = true;
        material._unsaved = true;
        markSceneDirty();
        if (refreshInspectorUI) refreshInspector();
    }

    const controller = {
        uiGetActiveTextureLayerKey,
        uiGetTextureLayerAnimationStateKey,
        uiGetTextureLayerFrameCount,
        uiClampTextureLayerFrame,
        uiLayerSupportsTextureAnimation,
        uiLayerSupportsTextureMotion,
        uiNormalizeTextureLayerAnimations,
        uiSyncTextureLayerAnimationSelection,
        uiTouchLayerAnimation,
        installGlobals() {
            windowRef.uiGetActiveTextureLayerKey = uiGetActiveTextureLayerKey;
            windowRef.uiGetTextureLayerAnimationStateKey = uiGetTextureLayerAnimationStateKey;
            windowRef.uiGetTextureLayerFrameCount = uiGetTextureLayerFrameCount;
            windowRef.uiClampTextureLayerFrame = uiClampTextureLayerFrame;
            windowRef.uiLayerSupportsTextureAnimation = uiLayerSupportsTextureAnimation;
            windowRef.uiLayerSupportsTextureMotion = uiLayerSupportsTextureMotion;
            windowRef.uiNormalizeTextureLayerAnimations = uiNormalizeTextureLayerAnimations;
            windowRef.uiSyncTextureLayerAnimationSelection = uiSyncTextureLayerAnimationSelection;
            windowRef.uiTouchLayerAnimation = uiTouchLayerAnimation;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__textureLayerAnimationController = controller;
    setEditorContextValue('textureLayerAnimationController', controller);
    return controller;
}
