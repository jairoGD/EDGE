import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import {
    collectTextureLayerLeafEntries,
    flattenTextureLayerTree,
    getTextureLayerNodeByPath,
    normalizeTextureLayerTree,
    textureLayerPathToString
} from '../../shared/TextureLayerTree.js?v=1';

export function createTextureLayerAnimationActionsController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;

    if (!windowRef) return null;
    if (windowRef.__textureLayerAnimationActionsController) return windowRef.__textureLayerAnimationActionsController;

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
    const getTextureLayerFrameCount = (...args) => {
        if (typeof options.getTextureLayerFrameCount === 'function') return options.getTextureLayerFrameCount(...args);
        if (typeof windowRef.uiGetTextureLayerFrameCount === 'function') return windowRef.uiGetTextureLayerFrameCount(...args);
        return 1;
    };
    const clampTextureLayerFrame = (...args) => {
        if (typeof options.clampTextureLayerFrame === 'function') return options.clampTextureLayerFrame(...args);
        if (typeof windowRef.uiClampTextureLayerFrame === 'function') return windowRef.uiClampTextureLayerFrame(...args);
        return 1;
    };
    const normalizeTextureLayerAnimations = (...args) => {
        if (typeof options.normalizeTextureLayerAnimations === 'function') return options.normalizeTextureLayerAnimations(...args);
        if (typeof windowRef.uiNormalizeTextureLayerAnimations === 'function') return windowRef.uiNormalizeTextureLayerAnimations(...args);
        return undefined;
    };
    const touchLayerAnimation = (...args) => {
        if (typeof options.touchLayerAnimation === 'function') return options.touchLayerAnimation(...args);
        if (typeof windowRef.uiTouchLayerAnimation === 'function') return windowRef.uiTouchLayerAnimation(...args);
        return undefined;
    };
    const updateLayerProperty = (...args) => {
        if (typeof options.updateLayerProperty === 'function') return options.updateLayerProperty(...args);
        if (typeof windowRef.uiUpdateLayerProperty === 'function') return windowRef.uiUpdateLayerProperty(...args);
        return undefined;
    };

    function getMaterial(matPath) {
        const engine = getEngine();
        if (!engine || !engine.materialCache) return null;
        return engine.materialCache.get(engine.absolutizePath(matPath));
    }

    function normalizeAnimationFps(value, fallback = 8) {
        const numericValue = Number(value);
        if (!Number.isFinite(numericValue)) return fallback;
        const absValue = Math.abs(numericValue);
        if (absValue >= 0.1) return numericValue;
        if (numericValue < 0) return -0.1;
        if (numericValue > 0) return 0.1;
        return fallback;
    }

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

    function resolveLayerNode(material, layerPath) {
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

    function resolveRuntimeLayerIndex(engine, material, layerPath) {
        const path = textureLayerPathToString(layerPath);
        if (!path || !material) return -1;

        if (engine && typeof engine.getMaterialTextureLayerRuntimeIndex === 'function') {
            const resolved = engine.getMaterialTextureLayerRuntimeIndex(material, path);
            if (Number.isFinite(resolved)) return resolved;
        }

        const leaves = collectTextureLayerLeafEntries(material.userData.textureLayers || []);
        const index = leaves.findIndex((entry) => entry.path === path);
        return index >= 0 ? index : -1;
    }

    function getSelectedPreviewObject(engine, material) {
        if (!engine || !material || typeof windowRef.getSelectedObjects !== 'function') return null;
        const selectedObjects = windowRef.getSelectedObjects();
        if (!Array.isArray(selectedObjects) || selectedObjects.length !== 1) return null;
        const selectedObject = selectedObjects[0];
        if (!selectedObject) return null;
        if (typeof engine._gameObjectUsesMaterial === 'function' && !engine._gameObjectUsesMaterial(selectedObject, material)) {
            return null;
        }
        return selectedObject;
    }

    function uiSelectLayerAnimation(matPath, layerPath, animationIndex) {
        const engine = getEngine();
        const material = getMaterial(matPath);
        if (!material) return;
        const animationListEl = document.getElementById('texture-layer-animation-list');
        const preservedScrollTop = animationListEl ? animationListEl.scrollTop : 0;

        const nodeRef = resolveLayerNode(material, layerPath);
        if (!nodeRef || !nodeRef.node || nodeRef.node.isFolder) return;

        const layer = nodeRef.node;
        normalizeTextureLayerAnimations(layer);
        if (!Array.isArray(layer.spriteAnimations) || layer.spriteAnimations.length === 0) return;

        const safeAnimationIndex = Math.min(Math.max(Math.floor(Number(animationIndex) || 0), 0), layer.spriteAnimations.length - 1);
        const runtimeLayerIndex = resolveRuntimeLayerIndex(engine, material, nodeRef.path);
        if (runtimeLayerIndex < 0) return;
        const previewObject = layer.syncAnimation === false ? getSelectedPreviewObject(engine, material) : null;

        let applied = false;
        if (engine && engine.setMaterialLayerActiveAnimation) {
            if (previewObject) {
                applied = engine.setMaterialLayerActiveAnimation(material, runtimeLayerIndex, safeAnimationIndex, {
                    resetPlayback: true,
                    play: true,
                    persistSelection: false,
                    forceLocalOverride: true,
                    gameObjectRef: previewObject
                }) === true;
            } else {
                layer.activeAnimationIndex = safeAnimationIndex;
                applied = engine.setMaterialLayerActiveAnimation(material, runtimeLayerIndex, safeAnimationIndex, {
                    resetPlayback: true,
                    play: true,
                    persistSelection: true
                }) === true;
            }
        }

        if (!applied && !previewObject) {
            touchLayerAnimation(material, true, false);
        }

        if (!previewObject) {
            material._unsaved = true;
            markSceneDirty();
        }
        refreshInspector();
        if (typeof requestAnimationFrame === 'function') {
            requestAnimationFrame(() => {
                const rebuiltAnimationListEl = document.getElementById('texture-layer-animation-list');
                if (rebuiltAnimationListEl) rebuiltAnimationListEl.scrollTop = preservedScrollTop;
            });
        } else {
            const rebuiltAnimationListEl = document.getElementById('texture-layer-animation-list');
            if (rebuiltAnimationListEl) rebuiltAnimationListEl.scrollTop = preservedScrollTop;
        }
    }

    function uiAddLayerAnimation(matPath, layerPath) {
        const material = getMaterial(matPath);
        if (!material) return;

        const nodeRef = resolveLayerNode(material, layerPath);
        if (!nodeRef || !nodeRef.node || nodeRef.node.isFolder) return;

        const layer = nodeRef.node;
        if (!Array.isArray(layer.spriteAnimations)) layer.spriteAnimations = [];

        const nextAnimationIndex = layer.spriteAnimations.length;
        layer.spriteAnimations.push({
            name: `Animation ${nextAnimationIndex + 1}`,
            startFrame: 1,
            endFrame: getTextureLayerFrameCount(layer),
            fps: 8,
            loop: true
        });
        layer.activeAnimationIndex = nextAnimationIndex;
        normalizeTextureLayerAnimations(layer);
        touchLayerAnimation(material, true, true);
    }

    function uiRemoveLayerAnimation(matPath, layerPath, animationIndex) {
        const material = getMaterial(matPath);
        if (!material) return;

        const nodeRef = resolveLayerNode(material, layerPath);
        if (!nodeRef || !nodeRef.node || nodeRef.node.isFolder) return;

        const layer = nodeRef.node;
        if (!Array.isArray(layer.spriteAnimations)) return;
        if (animationIndex < 0 || animationIndex >= layer.spriteAnimations.length) return;

        layer.spriteAnimations.splice(animationIndex, 1);
        normalizeTextureLayerAnimations(layer);
        touchLayerAnimation(material, true, true);
    }

    function uiUpdateLayerAnimationMeta(matPath, layerPath, prop, value, refreshInspectorUI = false) {
        updateLayerProperty(matPath, layerPath, prop, value);
        if (refreshInspectorUI) refreshInspector();
    }

    function uiUpdateLayerAnimationProperty(matPath, layerPath, animationIndex, prop, value) {
        const material = getMaterial(matPath);
        if (!material) return;

        const nodeRef = resolveLayerNode(material, layerPath);
        if (!nodeRef || !nodeRef.node || nodeRef.node.isFolder) return;

        const layer = nodeRef.node;
        normalizeTextureLayerAnimations(layer);
        if (!Array.isArray(layer.spriteAnimations)) return;
        if (animationIndex < 0 || animationIndex >= layer.spriteAnimations.length) return;

        const animation = layer.spriteAnimations[animationIndex];
        const totalFrames = getTextureLayerFrameCount(layer);

        if (prop === 'name') {
            const nextName = String(value || '').trim();
            animation.name = nextName || `Animation ${animationIndex + 1}`;
            material._unsaved = true;
            markSceneDirty();
            refreshInspector();
            return;
        }

        if (prop === 'startFrame') {
            animation.startFrame = clampTextureLayerFrame(value, totalFrames, 1);
        } else if (prop === 'endFrame') {
            const startFrame = clampTextureLayerFrame(animation.startFrame, totalFrames, 1);
            animation.startFrame = startFrame;
            animation.endFrame = clampTextureLayerFrame(value, totalFrames, startFrame);
        } else if (prop === 'fps') {
            animation.fps = normalizeAnimationFps(value, 8);
        } else if (prop === 'loop') {
            animation.loop = !!value;
        }

        normalizeTextureLayerAnimations(layer);
        touchLayerAnimation(material, true, false);
    }

    const controller = {
        uiSelectLayerAnimation,
        uiAddLayerAnimation,
        uiRemoveLayerAnimation,
        uiUpdateLayerAnimationMeta,
        uiUpdateLayerAnimationProperty,
        installGlobals() {
            windowRef.uiSelectLayerAnimation = uiSelectLayerAnimation;
            windowRef.uiAddLayerAnimation = uiAddLayerAnimation;
            windowRef.uiRemoveLayerAnimation = uiRemoveLayerAnimation;
            windowRef.uiUpdateLayerAnimationMeta = uiUpdateLayerAnimationMeta;
            windowRef.uiUpdateLayerAnimationProperty = uiUpdateLayerAnimationProperty;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__textureLayerAnimationActionsController = controller;
    setEditorContextValue('textureLayerAnimationActionsController', controller);
    return controller;
}
