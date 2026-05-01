import { setEditorContextValue } from '../app/EditorContext.js?v=1';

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
        material.userData.standardTexturePaths = material.userData.standardTexturePaths || {};

        const prevTex = material[prop];
        if (texturePath) {
            const relPath = relativizePath(texturePath);
            const tex = typeof engine.loadManagedTextureAsset === 'function'
                ? engine.loadManagedTextureAsset(relPath, {
                    flipY: !!material.userData.textureFlipY
                })
                : new THREERef.TextureLoader().load(`/fs/read?path=${encodeURIComponent(engine.absolutizePath(relPath))}`);
            tex.name = relPath.replace(/\\/g, '/').split('/').pop();
            tex.flipY = !!material.userData.textureFlipY;

            if (!engine.useMipmaps) {
                tex.generateMipmaps = false;
                tex.minFilter = THREERef.NearestFilter;
                tex.magFilter = THREERef.NearestFilter;
            }

            // NOTE(material-ui): emissiveMap support stays available here on purpose.
            // The current inspector UI still exposes only roughness/metalness pickers;
            // a dedicated emissive map control will be added in a future material pass.
            if (prop === 'map' || prop === 'emissiveMap') {
                if ('colorSpace' in tex) tex.colorSpace = THREERef.SRGBColorSpace;
                if ('encoding' in tex && THREERef.sRGBEncoding !== undefined) tex.encoding = THREERef.sRGBEncoding;
            } else {
                if ('colorSpace' in tex) tex.colorSpace = THREERef.NoColorSpace;
                if ('encoding' in tex && THREERef.LinearEncoding !== undefined) tex.encoding = THREERef.LinearEncoding;
            }

            material.userData.standardTexturePaths[prop] = relPath;
            material[prop] = tex;
        } else {
            delete material.userData.standardTexturePaths[prop];
            material[prop] = null;
            if (Object.keys(material.userData.standardTexturePaths).length === 0) {
                delete material.userData.standardTexturePaths;
            }
        }

        if (prevTex && prevTex !== material[prop] && prevTex.isTexture) {
            prevTex.dispose();
        }

        material.needsUpdate = true;
        material.uniformsNeedUpdate = true;
        material._unsaved = true;
        refreshInspector();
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
