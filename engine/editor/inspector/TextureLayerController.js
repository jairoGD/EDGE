import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import {
    createDefaultTextureFolder,
    createDefaultTextureLayer,
    flattenTextureLayerTree,
    getTextureLayerNodeByPath,
    indentTextureLayerNodeByPath,
    insertTextureLayerNode,
    moveTextureLayerNodeByPath,
    normalizeTextureLayerTree,
    outdentTextureLayerNodeByPath,
    removeTextureLayerNodeByPath,
    textureLayerPathToString
} from '../../shared/TextureLayerTree.js?v=1';

export function createTextureLayerController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;

    if (!windowRef) return null;
    if (windowRef.__textureLayerController) return windowRef.__textureLayerController;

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
    const getActiveTextureLayerKey = (...args) => {
        if (typeof options.getActiveTextureLayerKey === 'function') return options.getActiveTextureLayerKey(...args);
        if (typeof windowRef.uiGetActiveTextureLayerKey === 'function') return windowRef.uiGetActiveTextureLayerKey(...args);
        return null;
    };
    const getInspectorSectionState = () => {
        if (typeof options.getInspectorSectionState === 'function') return options.getInspectorSectionState();
        return windowRef.inspectorSectionState || {};
    };

    function getMaterial(matPath) {
        const engine = getEngine();
        if (!engine || !engine.materialCache) return null;
        return engine.materialCache.get(engine.absolutizePath(matPath));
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

    function resolveLayerPathRef(layers, layerRef) {
        if (!Array.isArray(layers)) return '';

        const numericRef = Number(layerRef);
        if (Number.isFinite(numericRef) && Number.isInteger(numericRef) && typeof layerRef !== 'string') {
            const flatEntries = flattenTextureLayerTree(layers, { includeCollapsedChildren: true });
            const entry = flatEntries[numericRef];
            return entry ? entry.path : '';
        }

        const directPath = textureLayerPathToString(layerRef);
        return (directPath && getTextureLayerNodeByPath(layers, directPath)) ? directPath : '';
    }

    function getActivePathState(material, layers = null) {
        if (!material) return '';
        const resolvedLayers = Array.isArray(layers) ? layers : ensureTextureLayerTree(material);
        const key = getActiveTextureLayerKey(material);
        const state = getInspectorSectionState();
        let activePath = key ? textureLayerPathToString(state[key]) : '';

        if (!activePath || !getTextureLayerNodeByPath(resolvedLayers, activePath)) {
            const firstEntry = flattenTextureLayerTree(resolvedLayers, { includeCollapsedChildren: true })[0];
            activePath = firstEntry ? firstEntry.path : '';
            if (key) state[key] = activePath;
        }

        return activePath;
    }

    function setActivePathState(material, path) {
        const key = getActiveTextureLayerKey(material);
        if (!key) return;
        getInspectorSectionState()[key] = textureLayerPathToString(path);
    }

    function refreshLayerTreeMaterial(material) {
        const engine = getEngine();
        if (!material || !engine) return;

        if (typeof engine.rebuildMaterialLayers === 'function') {
            engine.rebuildMaterialLayers(material);
        }
        if (typeof engine.applyMaterialRenderPriority === 'function') {
            engine.applyMaterialRenderPriority(material);
        }
        if (typeof engine.refreshMaterialRenderPriorityInScene === 'function') {
            engine.refreshMaterialRenderPriorityInScene(material);
        }
        if (typeof engine.refreshMaterialShadowFlagsInScene === 'function') {
            engine.refreshMaterialShadowFlagsInScene(material);
        }

        material.uniformsNeedUpdate = true;
        material.needsUpdate = true;

        if (typeof engine.render === 'function') {
            engine.render();
            if (typeof windowRef.requestAnimationFrame === 'function') {
                windowRef.requestAnimationFrame(() => {
                    if (typeof engine.render === 'function') engine.render();
                });
            }
        }
    }

    function uiSelectTextureLayer(matPath, layerPath) {
        const material = getMaterial(matPath);
        if (!material) return;

        const layers = ensureTextureLayerTree(material);
        const resolvedPath = resolveLayerPathRef(layers, layerPath);
        if (!resolvedPath || !getTextureLayerNodeByPath(layers, resolvedPath)) return;

        setActivePathState(material, resolvedPath);
        refreshInspector();
    }

    function uiAddTextureLayer(matPath) {
        const material = getMaterial(matPath);
        if (!material) return;

        const layers = ensureTextureLayerTree(material);
        const activePath = getActivePathState(material, layers);
        const insertion = insertTextureLayerNode(layers, activePath, createDefaultTextureLayer());
        if (!insertion) return;

        setActivePathState(material, insertion.path);
        material.userData.textureLayers = layers;

        refreshLayerTreeMaterial(material);
        refreshInspector();
        material._unsaved = true;
        markSceneDirty();
    }

    function uiAddTextureFolder(matPath) {
        const material = getMaterial(matPath);
        if (!material) return;

        const layers = ensureTextureLayerTree(material);
        const activePath = getActivePathState(material, layers);
        const insertion = insertTextureLayerNode(layers, activePath, createDefaultTextureFolder());
        if (!insertion) return;

        setActivePathState(material, insertion.path);
        material.userData.textureLayers = layers;

        refreshLayerTreeMaterial(material);
        refreshInspector();
        material._unsaved = true;
        markSceneDirty();
    }

    function uiRemoveTextureLayer(matPath, layerPath) {
        const material = getMaterial(matPath);
        if (!material) return;

        const layers = ensureTextureLayerTree(material);
        const resolvedPath = resolveLayerPathRef(layers, layerPath);
        const removed = removeTextureLayerNodeByPath(layers, resolvedPath);
        if (!removed) return;

        let nextPath = '';
        if (removed.siblingCount > 0) {
            const nextIndex = Math.min(Math.max(removed.removedIndex, 0), removed.siblingCount - 1);
            const parentPrefix = removed.parentPath ? `${removed.parentPath}/` : '';
            const candidatePath = `${parentPrefix}${nextIndex}`;
            if (getTextureLayerNodeByPath(layers, candidatePath)) nextPath = candidatePath;
        }
        if (!nextPath && removed.parentPath && getTextureLayerNodeByPath(layers, removed.parentPath)) {
            nextPath = removed.parentPath;
        }
        if (!nextPath) {
            const firstEntry = flattenTextureLayerTree(layers, { includeCollapsedChildren: true })[0];
            nextPath = firstEntry ? firstEntry.path : '';
        }

        setActivePathState(material, nextPath);
        material.userData.textureLayers = layers;

        refreshLayerTreeMaterial(material);
        refreshInspector();
        material._unsaved = true;
        markSceneDirty();
    }

    function uiMoveTextureLayer(matPath, layerPath, direction) {
        const material = getMaterial(matPath);
        if (!material) return;

        const layers = ensureTextureLayerTree(material);
        const resolvedPath = resolveLayerPathRef(layers, layerPath);
        const moved = moveTextureLayerNodeByPath(layers, resolvedPath, direction);
        if (!moved) return;

        setActivePathState(material, moved.path);
        material.userData.textureLayers = layers;

        refreshLayerTreeMaterial(material);
        refreshInspector();
        material._unsaved = true;
        markSceneDirty();
    }

    function uiIndentTextureLayer(matPath, layerPath) {
        const material = getMaterial(matPath);
        if (!material) return;

        const layers = ensureTextureLayerTree(material);
        const resolvedPath = resolveLayerPathRef(layers, layerPath);
        const moved = indentTextureLayerNodeByPath(layers, resolvedPath);
        if (!moved) return;

        setActivePathState(material, moved.path);
        material.userData.textureLayers = layers;

        refreshLayerTreeMaterial(material);
        refreshInspector();
        material._unsaved = true;
        markSceneDirty();
    }

    function uiOutdentTextureLayer(matPath, layerPath) {
        const material = getMaterial(matPath);
        if (!material) return;

        const layers = ensureTextureLayerTree(material);
        const resolvedPath = resolveLayerPathRef(layers, layerPath);
        const moved = outdentTextureLayerNodeByPath(layers, resolvedPath);
        if (!moved) return;

        setActivePathState(material, moved.path);
        material.userData.textureLayers = layers;

        refreshLayerTreeMaterial(material);
        refreshInspector();
        material._unsaved = true;
        markSceneDirty();
    }

    function uiToggleTextureFolderCollapse(matPath, layerPath) {
        const material = getMaterial(matPath);
        if (!material) return;

        const layers = ensureTextureLayerTree(material);
        const resolvedPath = resolveLayerPathRef(layers, layerPath);
        const resolved = getTextureLayerNodeByPath(layers, resolvedPath);
        if (!resolved || !resolved.node || !resolved.node.isFolder) return;

        resolved.node.collapsed = !resolved.node.collapsed;
        setActivePathState(material, resolved.path);
        material.userData.textureLayers = layers;
        refreshInspector();
    }

    const controller = {
        uiSelectTextureLayer,
        uiAddTextureLayer,
        uiAddTextureFolder,
        uiRemoveTextureLayer,
        uiMoveTextureLayer,
        uiIndentTextureLayer,
        uiOutdentTextureLayer,
        uiToggleTextureFolderCollapse,
        installGlobals() {
            windowRef.uiSelectTextureLayer = uiSelectTextureLayer;
            windowRef.uiAddTextureLayer = uiAddTextureLayer;
            windowRef.uiAddTextureFolder = uiAddTextureFolder;
            windowRef.uiRemoveTextureLayer = uiRemoveTextureLayer;
            windowRef.uiMoveTextureLayer = uiMoveTextureLayer;
            windowRef.uiIndentTextureLayer = uiIndentTextureLayer;
            windowRef.uiOutdentTextureLayer = uiOutdentTextureLayer;
            windowRef.uiToggleTextureFolderCollapse = uiToggleTextureFolderCollapse;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__textureLayerController = controller;
    setEditorContextValue('textureLayerController', controller);
    return controller;
}
