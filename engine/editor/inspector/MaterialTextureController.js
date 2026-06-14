import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import {
    applyShaderGraphMaterialState,
    syncMaterialTextureNode
} from '../../shared/MaterialShaderGraph.js?v=28';

export function createMaterialTextureController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const THREERef = options.THREE || windowRef.THREE || globalThis.THREE;

    if (!windowRef || !THREERef) return null;
    if (windowRef.__materialTextureController) return windowRef.__materialTextureController;

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const relativizePath = (value) => {
        if (typeof options.relativizePath === 'function') return options.relativizePath(value);
        if (typeof windowRef.relativizePath === 'function') return windowRef.relativizePath(value);
        return value == null ? null : String(value).replace(/\\/g, '/');
    };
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
    const saveMaterial = async (...args) => {
        if (typeof options.saveMaterial === 'function') return options.saveMaterial(...args);
        if (typeof windowRef.saveMaterial === 'function') return windowRef.saveMaterial(...args);
        return undefined;
    };

    async function uiSetMaterialTexture(matPath, prop, texturePath = null) {
        const engine = getEngine();
        if (!engine || !engine.materialCache) return;

        const absMatPath = engine.absolutizePath(matPath);
        const material = engine.materialCache.get(absMatPath) || engine.materialCache.get(matPath);
        if (!material) return;

        material.userData = material.userData || {};
        const relPath = texturePath ? relativizePath(texturePath) : null;
        syncMaterialTextureNode(material, prop, relPath);
        applyShaderGraphMaterialState(material, {
            THREE: THREERef,
            disposeTextures: false,
            loadTexture: (path, _mapProp, textureOptions = {}) => {
                if (!path) return null;
                const tex = typeof engine.loadManagedTextureAsset === 'function'
                    ? engine.loadManagedTextureAsset(path, {
                        flipY: !!material.userData.textureFlipY,
                        textureRole: _mapProp,
                        onLoad: textureOptions.onLoad
                    })
                    : new THREERef.TextureLoader().load(
                        `/fs/read?path=${encodeURIComponent(engine.absolutizePath(path))}`,
                        textureOptions.onLoad
                    );
                tex.name = path.replace(/\\/g, '/').split('/').pop();
                tex.flipY = !!material.userData.textureFlipY;

                if (!engine.useMipmaps) {
                    tex.generateMipmaps = false;
                    tex.minFilter = THREERef.NearestFilter;
                    tex.magFilter = THREERef.NearestFilter;
                }
                return tex;
            }
        });
        if (typeof engine.syncMaterialAssetInstancesInScene === 'function') {
            engine.syncMaterialAssetInstancesInScene(matPath, material, {
                THREE: THREERef,
                disposeTextures: false
            });
        }
        material._unsaved = true;
        refreshInspector();
        if (typeof windowRef.refreshShaderEditorPanel === 'function') {
            windowRef.refreshShaderEditorPanel(matPath);
        }
        markSceneDirty();

        try {
            await saveMaterial(matPath, material, true);
            material._unsaved = false;
        } catch (error) {
            console.warn('[MaterialTexture] Failed to auto-save material texture change:', error);
        }
    }

    const controller = {
        uiSetMaterialTexture,
        installGlobals() {
            windowRef.uiSetMaterialTexture = uiSetMaterialTexture;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__materialTextureController = controller;
    setEditorContextValue('materialTextureController', controller);
    return controller;
}
