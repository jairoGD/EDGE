import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import { createMaterialShaderGraphFromTexturePaths } from '../../shared/MaterialShaderGraph.js?v=73';
import { captureNodeLocalTransformState, restoreNodeLocalTransformState } from './ImportTransformState.js?v=1';
import { ensureImportedGeometryNormals } from './ImportedGeometryNormals.js?v=1';

export function normalizeImportAssetPrefix(value) {
    return String(value || '')
        .trim()
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_+|_+$/g, '');
}

export function applyImportAssetPrefix(prefix, assetName) {
    const normalizedPrefix = normalizeImportAssetPrefix(prefix);
    const normalizedAssetName = String(assetName || '').trim();
    return normalizedPrefix
        ? `${normalizedPrefix}_${normalizedAssetName}`
        : normalizedAssetName;
}

export function getReimportAssetTarget(assetPath, projectRoot) {
    const normalizedAssetPath = String(assetPath || '').trim().replace(/\\/g, '/').replace(/\/+$/g, '');
    const normalizedProjectRoot = String(projectRoot || '').trim().replace(/\\/g, '/').replace(/\/+$/g, '');
    if (!normalizedAssetPath || !normalizedProjectRoot) return null;

    const rootPrefix = `${normalizedProjectRoot}/`;
    if (!normalizedAssetPath.toLowerCase().startsWith(rootPrefix.toLowerCase())) return null;

    const projectRelativePath = normalizedAssetPath.slice(rootPrefix.length).replace(/^\/+/, '');
    const pathParts = projectRelativePath.split('/').filter(Boolean);
    if (pathParts.length < 2) return null;

    const filename = pathParts[pathParts.length - 1];
    const lowerFilename = filename.toLowerCase();
    const assetType = lowerFilename.endsWith('.model')
        ? 'model'
        : (lowerFilename.endsWith('.action') ? 'action' : '');
    if (!assetType) return null;

    const expectedCategory = assetType === 'model' ? 'models' : 'actions';
    if (pathParts[0].toLowerCase() !== expectedCategory) return null;

    const extensionLength = assetType === 'model' ? '.model'.length : '.action'.length;
    const assetStem = filename.slice(0, -extensionLength);
    if (!assetStem) return null;

    return {
        assetType,
        assetStem,
        assetPrefix: normalizeImportAssetPrefix(assetStem),
        absolutePath: normalizedAssetPath,
        projectRelativePath,
        assetSubfolder: pathParts.slice(1, -1).join('/')
    };
}

export function findReimportAnimationIndex(animationNames, targetStem) {
    const names = Array.isArray(animationNames) ? animationNames : [];
    if (!names.length) return -1;

    const normalizedTarget = normalizeImportAssetPrefix(targetStem).toLowerCase();
    let suffixMatch = -1;
    for (let index = 0; index < names.length; index += 1) {
        const normalizedName = normalizeImportAssetPrefix(names[index] || 'Unnamed_Animation').toLowerCase();
        if (normalizedName === normalizedTarget) return index;
        if (normalizedName && normalizedTarget.endsWith(`_${normalizedName}`)) suffixMatch = index;
    }
    return suffixMatch >= 0 ? suffixMatch : 0;
}

export function getReimportOutputAssetPath(reimportTarget, assetType, generatedPath) {
    return reimportTarget?.assetType === assetType && reimportTarget.projectRelativePath
        ? reimportTarget.projectRelativePath
        : generatedPath;
}

export function normalizeImportedMaterialSide(value) {
    const numericSide = Number(value);
    return numericSide === 1 || numericSide === 2 ? numericSide : 0;
}

export function normalizeSerializedModelMaterialSides(modelData) {
    if (!modelData || typeof modelData !== 'object') return modelData;
    const materials = Array.isArray(modelData.materials) ? modelData.materials : [];
    materials.forEach((materialJson) => {
        if (!materialJson || typeof materialJson !== 'object') return;
        materialJson.side = normalizeImportedMaterialSide(materialJson.side);
    });
    return modelData;
}

export function createProjectImportController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || (windowRef ? windowRef.document : globalThis.document);
    const THREERef = options.THREE || windowRef?.THREE || globalThis.THREE;

    if (!windowRef) return null;
    if (windowRef.__projectImportController) return windowRef.__projectImportController;

    const FBXLoaderCtor = options.FBXLoader || windowRef.FBXLoader;
    const GLTFLoaderCtor = options.GLTFLoader || windowRef.GLTFLoader;
    const TEXTURE_IMPORT_EXTENSIONS = Object.freeze(['png', 'jpg', 'jpeg', 'tga', 'bmp', 'webp', 'gif', 'svg', 'avif', 'hdr', 'mp4', 'webm', 'ogv', 'm4v', 'mov']);

    const getProjectRoot = () => (typeof options.getProjectRoot === 'function' ? options.getProjectRoot() : (windowRef.projectRoot || ''));
    const showPicker = (...args) => {
        if (typeof options.showPicker === 'function') return options.showPicker(...args);
        if (typeof windowRef.showPicker === 'function') return windowRef.showPicker(...args);
        return undefined;
    };
    const loadDirectory = (...args) => {
        if (typeof options.loadDirectory === 'function') return options.loadDirectory(...args);
        if (typeof windowRef.loadDirectory === 'function') return windowRef.loadDirectory(...args);
        return undefined;
    };
    const updateModelList = async (...args) => {
        if (typeof options.updateModelList === 'function') return options.updateModelList(...args);
        if (typeof windowRef.updateModelList === 'function') return windowRef.updateModelList(...args);
        return undefined;
    };
    const normalizePath = (...args) => {
        if (typeof options.normalizePath === 'function') return options.normalizePath(...args);
        if (typeof windowRef.normalizePath === 'function') return windowRef.normalizePath(...args);
        return String(args[0] || '').replace(/\\/g, '/');
    };
    const showToast = (...args) => {
        if (typeof options.showToast === 'function') {
            options.showToast(...args);
            return;
        }
        if (typeof windowRef.showToast === 'function') windowRef.showToast(...args);
    };
    const fetchRef = (...args) => {
        if (typeof options.fetchFn === 'function') return options.fetchFn(...args);
        return windowRef.fetch(...args);
    };

    function alertUser(message) {
        if (typeof options.alertUser === 'function') {
            options.alertUser(message);
            return;
        }
        if (typeof windowRef.alert === 'function') windowRef.alert(message);
    }

    function ensureProjectRoot() {
        const projectRoot = getProjectRoot();
        if (!projectRoot) {
            alertUser('Please open or create a project first.');
            return null;
        }
        return projectRoot;
    }

    function stripTextures(root) {
        if (!root || typeof root.traverse !== 'function') return;

        root.traverse((node) => {
            if (!node.isMesh || !node.material) return;
            const mats = Array.isArray(node.material) ? node.material : [node.material];
            mats.forEach((mat) => {
                if (mat.map) { if (typeof mat.map.dispose === 'function') mat.map.dispose(); mat.map = null; }
                if (mat.normalMap) { if (typeof mat.normalMap.dispose === 'function') mat.normalMap.dispose(); mat.normalMap = null; }
                if (mat.roughnessMap) { if (typeof mat.roughnessMap.dispose === 'function') mat.roughnessMap.dispose(); mat.roughnessMap = null; }
                if (mat.metalnessMap) { if (typeof mat.metalnessMap.dispose === 'function') mat.metalnessMap.dispose(); mat.metalnessMap = null; }
                if (mat.aoMap) { if (typeof mat.aoMap.dispose === 'function') mat.aoMap.dispose(); mat.aoMap = null; }
                if (mat.emissiveMap) { if (typeof mat.emissiveMap.dispose === 'function') mat.emissiveMap.dispose(); mat.emissiveMap = null; }
                if (mat.displacementMap) { if (typeof mat.displacementMap.dispose === 'function') mat.displacementMap.dispose(); mat.displacementMap = null; }
                if (mat.alphaMap) { if (typeof mat.alphaMap.dispose === 'function') mat.alphaMap.dispose(); mat.alphaMap = null; }
                if (mat.envMap) { if (typeof mat.envMap.dispose === 'function') mat.envMap.dispose(); mat.envMap = null; }
                mat.needsUpdate = true;
            });
        });
    }

    function shouldMinifyImportedAsset(filename) {
        const normalized = String(filename || '').trim().toLowerCase();
        if (!normalized) return false;
        return normalized.endsWith('.model')
            || normalized.endsWith('.action')
            || normalized.endsWith('.mat');
    }

    async function saveAsset(filename, data) {
        const projectRoot = ensureProjectRoot();
        if (!projectRoot) return;

        const minify = shouldMinifyImportedAsset(filename);
        const content = minify
            ? JSON.stringify(data)
            : JSON.stringify(data, null, 2);
        const path = normalizePath(projectRoot) + '/' + filename;
        const res = await fetchRef('/api/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                path,
                content
            })
        });

        if (!res.ok) throw new Error(`Failed to save ${filename}`);
        console.log(`Saved asset: ${filename}`);
    }

    const MATERIAL_TEXTURE_PROPERTIES = [
        'map',
        'normalMap',
        'roughnessMap',
        'metalnessMap',
        'aoMap',
        'emissiveMap',
        'displacementMap',
        'alphaMap'
    ];

    const IMPORTED_MATERIAL_LEGACY_USERDATA_KEYS = [
        'materialEditorMode',
        'textureLayers',
        'textureLayerTree',
        'layerTransparencyMode',
        'importedTextureLayers',
        'importedTextureLayersVersion',
        '_textureLayerTreeInitialized',
        '_runtimeTextureLayerEntries',
        '_runtimeTextureLayers',
        '_runtimeLayerPathToIndex',
        '_runtimeTextureFolderEntries',
        '_runtimeTextureFolders',
        '_runtimeFolderPathToIndex',
        '_layerTextureCache',
        '_layerAnimationConfigs',
        '_layerAnimationRuntime',
        '_layerMotionConfigs',
        '_layerMotionRuntime',
        '_hasAnimatedTextureLayers',
        '_hasDepthFactorLayerSource',
        '_baseRenderState',
        '_basePolygonOffsetState',
        '_layerCount',
        '_layerVersion'
    ];

    function getExtensionFromMimeType(mimeType) {
        const normalized = String(mimeType || '').toLowerCase();
        if (normalized.includes('png')) return 'png';
        if (normalized.includes('jpeg') || normalized.includes('jpg')) return 'jpg';
        if (normalized.includes('webp')) return 'webp';
        if (normalized.includes('gif')) return 'gif';
        if (normalized.includes('bmp')) return 'bmp';
        if (normalized.includes('avif')) return 'avif';
        if (normalized.includes('svg')) return 'svg';
        return 'png';
    }

    function getDataUrlMimeType(dataUrl) {
        const match = String(dataUrl || '').match(/^data:([^;]+);base64,/i);
        return match ? match[1] : '';
    }

    let saveBase64ChunkEndpointAvailable = null;
    let saveBase64EndpointAvailable = null;
    let saveBinaryEndpointAvailable = null;
    let didWarnMissingTextureSaveApi = false;

    function warnMissingTextureSaveApi() {
        if (didWarnMissingTextureSaveApi) return;
        didWarnMissingTextureSaveApi = true;
        showToast('Texture import API is unavailable. Restart the engine server to apply new backend routes.', 'warning');
    }

    function dataUrlToBlob(dataUrl) {
        const payload = dataUrlToBase64Payload(dataUrl);
        if (!payload || typeof windowRef.atob !== 'function' || typeof windowRef.Uint8Array !== 'function' || typeof windowRef.Blob !== 'function') return null;
        try {
            const binary = windowRef.atob(payload.contentBase64);
            const bytes = new windowRef.Uint8Array(binary.length);
            for (let index = 0; index < binary.length; index += 1) {
                bytes[index] = binary.charCodeAt(index);
            }
            return new windowRef.Blob([bytes], { type: payload.mimeType || 'application/octet-stream' });
        } catch (_error) {
            return null;
        }
    }

    async function uploadBinaryAsset(absolutePath, blob) {
        if (!absolutePath || !blob) return { ok: false, unsupported: false };
        try {
            const response = await fetchRef(`/api/save_binary?path=${encodeURIComponent(absolutePath)}`, {
                method: 'POST',
                headers: { 'Content-Type': blob.type || 'application/octet-stream' },
                body: blob
            });
            if (!response) return { ok: false, unsupported: false };
            if (response.status === 404) return { ok: false, unsupported: true };
            return { ok: !!response.ok, unsupported: false };
        } catch (_error) {
            return { ok: false, unsupported: false };
        }
    }

    async function uploadBase64AssetSingle(absolutePath, mimeType, contentBase64) {
        try {
            const response = await fetchRef('/api/save_base64', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    path: absolutePath,
                    contentBase64,
                    mimeType
                })
            });
            if (!response) return { ok: false, unsupported: false };
            if (response.status === 404) return { ok: false, unsupported: true };
            return { ok: !!response.ok, unsupported: false };
        } catch (_error) {
            return { ok: false, unsupported: false };
        }
    }

    async function uploadBase64AssetChunked(absolutePath, mimeType, contentBase64) {
        const chunkSize = 196608; // 192 KB of base64 text, divisible by 4
        let append = false;
        for (let index = 0; index < contentBase64.length; index += chunkSize) {
            const chunk = contentBase64.slice(index, index + chunkSize);
            let response = null;
            try {
                response = await fetchRef('/api/save_base64_chunk', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        path: absolutePath,
                        contentBase64Chunk: chunk,
                        mimeType,
                        append
                    })
                });
            } catch (_error) {
                return { ok: false, unsupported: false };
            }
            if (!response) return { ok: false, unsupported: false };
            if (response.status === 404) return { ok: false, unsupported: true };
            if (!response.ok) return { ok: false, unsupported: false };
            append = true;
        }
        return { ok: true, unsupported: false };
    }

    function dataUrlToBase64Payload(dataUrl) {
        const match = String(dataUrl || '').match(/^data:([^;]+);base64,(.+)$/);
        if (!match) return null;
        return { mimeType: match[1], contentBase64: match[2] };
    }

    async function createResizedDataUrl(dataUrl, maxDimension, outputMimeType, quality) {
        if (!documentRef || typeof documentRef.createElement !== 'function' || typeof windowRef.Image !== 'function') return null;
        return new Promise((resolve) => {
            const image = new windowRef.Image();
            image.onload = () => {
                try {
                    const sourceWidth = Number(image.naturalWidth || image.width || 0);
                    const sourceHeight = Number(image.naturalHeight || image.height || 0);
                    if (!sourceWidth || !sourceHeight) {
                        resolve(null);
                        return;
                    }
                    const longestSide = Math.max(sourceWidth, sourceHeight);
                    const scale = Math.min(1, Number(maxDimension) / longestSide);
                    const targetWidth = Math.max(1, Math.round(sourceWidth * scale));
                    const targetHeight = Math.max(1, Math.round(sourceHeight * scale));

                    const canvas = documentRef.createElement('canvas');
                    canvas.width = targetWidth;
                    canvas.height = targetHeight;
                    const ctx = canvas.getContext('2d');
                    if (!ctx) {
                        resolve(null);
                        return;
                    }
                    ctx.drawImage(image, 0, 0, targetWidth, targetHeight);
                    if (outputMimeType === 'image/jpeg' || outputMimeType === 'image/webp') {
                        resolve(canvas.toDataURL(outputMimeType, quality));
                        return;
                    }
                    resolve(canvas.toDataURL(outputMimeType));
                } catch (_error) {
                    resolve(null);
                }
            };
            image.onerror = () => resolve(null);
            image.src = dataUrl;
        });
    }

    async function createUploadDataUrlVariants(dataUrl) {
        const variants = [];
        const seen = new Set();
        const pushVariant = (value) => {
            if (!value || typeof value !== 'string') return;
            if (seen.has(value)) return;
            seen.add(value);
            variants.push(value);
        };

        pushVariant(dataUrl);
        const png2048 = await createResizedDataUrl(dataUrl, 2048, 'image/png');
        pushVariant(png2048);
        const jpg2048 = await createResizedDataUrl(dataUrl, 2048, 'image/jpeg', 0.9);
        pushVariant(jpg2048);
        const jpg1024 = await createResizedDataUrl(dataUrl, 1024, 'image/jpeg', 0.82);
        pushVariant(jpg1024);
        const jpg512 = await createResizedDataUrl(dataUrl, 512, 'image/jpeg', 0.75);
        pushVariant(jpg512);
        return variants;
    }

    async function saveBase64Asset(projectRoot, relativePath, dataUrl) {
        if (!projectRoot || !relativePath || !dataUrl) return false;
        const payload = dataUrlToBase64Payload(dataUrl);
        if (!payload) return false;
        try {
            const absolutePath = normalizePath(projectRoot) + '/' + relativePath;

            if (saveBinaryEndpointAvailable !== false) {
                const blob = dataUrlToBlob(dataUrl);
                if (blob) {
                    const binaryResult = await uploadBinaryAsset(absolutePath, blob);
                    if (binaryResult.ok) {
                        saveBinaryEndpointAvailable = true;
                        return true;
                    }
                    if (binaryResult.unsupported) saveBinaryEndpointAvailable = false;
                }
            }

            if (saveBase64ChunkEndpointAvailable !== false) {
                const chunkResult = await uploadBase64AssetChunked(absolutePath, payload.mimeType, payload.contentBase64);
                if (chunkResult.ok) {
                    saveBase64ChunkEndpointAvailable = true;
                    return true;
                }
                if (chunkResult.unsupported) {
                    saveBase64ChunkEndpointAvailable = false;
                }
            }

            if (saveBase64EndpointAvailable !== false) {
                const directResult = await uploadBase64AssetSingle(absolutePath, payload.mimeType, payload.contentBase64);
                if (directResult.ok) {
                    saveBase64EndpointAvailable = true;
                    return true;
                }
                if (directResult.unsupported) saveBase64EndpointAvailable = false;
            }

            if (saveBinaryEndpointAvailable === false && saveBase64ChunkEndpointAvailable === false && saveBase64EndpointAvailable === false) {
                warnMissingTextureSaveApi();
                return false;
            }

            const candidates = await createUploadDataUrlVariants(dataUrl);
            for (const candidate of candidates) {
                if (candidate === dataUrl) continue;
                const candidatePayload = dataUrlToBase64Payload(candidate);
                if (!candidatePayload) continue;
                if (saveBinaryEndpointAvailable !== false) {
                    const candidateBlob = dataUrlToBlob(candidate);
                    if (candidateBlob) {
                        const binaryResult = await uploadBinaryAsset(absolutePath, candidateBlob);
                        if (binaryResult.ok) {
                            saveBinaryEndpointAvailable = true;
                            return true;
                        }
                        if (binaryResult.unsupported) saveBinaryEndpointAvailable = false;
                    }
                }
                if (saveBase64EndpointAvailable !== false) {
                    const savedResult = await uploadBase64AssetSingle(absolutePath, candidatePayload.mimeType, candidatePayload.contentBase64);
                    if (savedResult.ok) {
                        saveBase64EndpointAvailable = true;
                        return true;
                    }
                    if (savedResult.unsupported) saveBase64EndpointAvailable = false;
                }
            }
            return false;
        } catch (error) {
            console.warn('Failed to save embedded texture asset:', relativePath, error);
            return false;
        }
    }

    function blobToDataUrl(blob) {
        return new Promise((resolve) => {
            if (!blob || typeof FileReader === 'undefined') {
                resolve(null);
                return;
            }
            const reader = new FileReader();
            reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
            reader.onerror = () => resolve(null);
            reader.readAsDataURL(blob);
        });
    }

    async function textureToDataUrl(texture) {
        if (!texture) return null;
        const sourceImage = texture.image || texture.source?.data || null;
        if (!sourceImage) return null;

        if (typeof sourceImage.toDataURL === 'function') {
            try {
                return sourceImage.toDataURL('image/png');
            } catch (_error) {
                // fallback strategies below
            }
        }

        const sourceUrl = String(
            sourceImage.currentSrc ||
            sourceImage.src ||
            texture.source?.uri ||
            ''
        ).trim();
        if (sourceUrl) {
            try {
                const fetched = await fetchRef(sourceUrl);
                if (fetched && fetched.ok) {
                    const blob = await fetched.blob();
                    const encoded = await blobToDataUrl(blob);
                    if (encoded) return encoded;
                }
            } catch (_error) {
                // keep trying with canvas fallback
            }
        }

        const width = Number(sourceImage.width || sourceImage.videoWidth || sourceImage.naturalWidth || 0);
        const height = Number(sourceImage.height || sourceImage.videoHeight || sourceImage.naturalHeight || 0);
        if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) return null;

        const canvas = documentRef && typeof documentRef.createElement === 'function'
            ? documentRef.createElement('canvas')
            : null;
        if (!canvas) return null;
        canvas.width = width;
        canvas.height = height;

        const ctx = canvas.getContext('2d');
        if (!ctx) return null;

        try {
            ctx.drawImage(sourceImage, 0, 0, width, height);
            return canvas.toDataURL('image/png');
        } catch (_error) {
            // Typed-array fallback (DataTexture-like source)
        }

        const rawData = sourceImage && sourceImage.data;
        if (!(rawData instanceof Uint8Array) && !(rawData instanceof Uint8ClampedArray)) return null;
        if (rawData.length !== (width * height * 4)) return null;

        try {
            const clamped = rawData instanceof Uint8ClampedArray ? rawData : new Uint8ClampedArray(rawData);
            const imageData = new ImageData(clamped, width, height);
            ctx.putImageData(imageData, 0, 0);
            return canvas.toDataURL('image/png');
        } catch (_error) {
            return null;
        }
    }

    async function exportMaterialTexturesToProject(materialEntries, baseName, projectRoot, onTextureExported = null, assetSubfolder = '') {
        if (!Array.isArray(materialEntries) || !materialEntries.length || !projectRoot) return 0;

        const exportedTexturePathByUuid = new Map();
        let exportedCount = 0;
        let generatedIndex = 1;

        for (const entry of materialEntries) {
            const material = entry && entry.material;
            if (!material) continue;
            let materialJson = null;
            try {
                materialJson = material.toJSON();
            } catch (_error) {
                materialJson = null;
            }

            for (const propName of MATERIAL_TEXTURE_PROPERTIES) {
                try {
                    const texture = material[propName];
                    if (!texture || typeof texture !== 'object') continue;

                    const textureKey = String(texture.uuid || texture.id || '');
                    const cachedPath = textureKey ? exportedTexturePathByUuid.get(textureKey) : null;
                    if (cachedPath) {
                        material[propName] = cachedPath;
                        continue;
                    }

                    let dataUrl = getEmbeddedDataUrlFromMaterialJson(materialJson, propName);
                    if (!dataUrl) {
                        dataUrl = await textureToDataUrl(texture);
                    }
                    if (!dataUrl) continue;

                    const rawTextureName = String(texture.name || (texture.source && texture.source.name) || `Texture_${generatedIndex}`);
                    const safeTextureName = sanitizeAssetName(rawTextureName, `Texture_${generatedIndex}`);
                    const extension = getExtensionFromMimeType(getDataUrlMimeType(dataUrl));
                    const textureStem = applyImportAssetPrefix(baseName, `${safeTextureName}_${generatedIndex}`);
                    const relativeTexturePath = getImportAssetPath('textures', `${textureStem}.${extension}`, assetSubfolder);
                    const saved = await saveBase64Asset(projectRoot, relativeTexturePath, dataUrl);
                    if (!saved) continue;

                    generatedIndex += 1;
                    exportedCount += 1;
                    if (typeof onTextureExported === 'function') {
                        try { onTextureExported(relativeTexturePath, exportedCount); } catch (_error) { /* ignored */ }
                    }
                    if (textureKey) exportedTexturePathByUuid.set(textureKey, relativeTexturePath);
                    material[propName] = relativeTexturePath;
                } catch (error) {
                    console.warn('Failed to export embedded texture for material property:', propName, error);
                }
            }
        }

        return exportedCount;
    }

    function getEmbeddedDataUrlFromMaterialJson(materialJson, propName) {
        if (!materialJson || !propName) return null;
        const textureRef = materialJson[propName];
        if (!textureRef) return null;

        const textureList = Array.isArray(materialJson.textures) ? materialJson.textures : [];
        const imageList = Array.isArray(materialJson.images) ? materialJson.images : [];
        const textureEntry = textureList.find((entry) => entry && entry.uuid === textureRef);
        if (!textureEntry || !textureEntry.image) return null;

        const imageEntry = imageList.find((entry) => entry && entry.uuid === textureEntry.image);
        const url = imageEntry && typeof imageEntry.url === 'string' ? imageEntry.url : '';
        if (!url || !/^data:[^;]+;base64,/i.test(url)) return null;
        return url;
    }

    function countMaterialTextureBindings(materialEntries) {
        if (!Array.isArray(materialEntries) || !materialEntries.length) return 0;
        let total = 0;
        for (const entry of materialEntries) {
            const material = entry && entry.material;
            if (!material) continue;
            for (const propName of MATERIAL_TEXTURE_PROPERTIES) {
                if (material[propName]) total += 1;
            }
        }
        return total;
    }

    function countUniqueMaterialTextures(materialEntries) {
        if (!Array.isArray(materialEntries) || !materialEntries.length) return 0;
        const textureKeys = new Set();
        for (const entry of materialEntries) {
            const material = entry && entry.material;
            if (!material) continue;
            for (const propName of MATERIAL_TEXTURE_PROPERTIES) {
                const texture = material[propName];
                if (!texture || typeof texture !== 'object') continue;
                const key = String(texture.uuid || texture.id || `${entry.assetPath || 'mat'}:${propName}`);
                textureKeys.add(key);
            }
        }
        return textureKeys.size;
    }

    function sanitizeAssetName(value, fallback = 'Asset') {
        const safe = normalizeImportAssetPrefix(value);
        return safe || fallback;
    }

    function getImportAssetSubfolder(baseName, organizeAssets) {
        return organizeAssets ? sanitizeAssetName(baseName, 'ImportedAsset') : '';
    }

    function getImportCategoryFolder(category, assetSubfolder = '') {
        const normalizedCategory = normalizePath(category || '').replace(/^\/+|\/+$/g, '');
        const normalizedSubfolder = normalizePath(assetSubfolder || '').replace(/^\/+|\/+$/g, '');
        return normalizedSubfolder ? `${normalizedCategory}/${normalizedSubfolder}` : normalizedCategory;
    }

    function getImportAssetPath(category, filename, assetSubfolder = '') {
        return `${getImportCategoryFolder(category, assetSubfolder)}/${filename}`;
    }

    function createUniqueStem(stem, usedStems) {
        let candidate = stem;
        let index = 2;
        while (usedStems.has(candidate)) {
            candidate = `${stem}_${index}`;
            index += 1;
        }
        usedStems.add(candidate);
        return candidate;
    }

    function collectUniqueSceneMaterials(root) {
        const materials = new Map();
        if (!root || typeof root.traverse !== 'function') return materials;
        root.traverse((node) => {
            if (!node || !node.isMesh || !node.material) return;
            const mats = Array.isArray(node.material) ? node.material : [node.material];
            mats.forEach((mat) => {
                if (!mat || materials.has(mat.uuid)) return;
                materials.set(mat.uuid, mat);
            });
        });
        return materials;
    }

    function normalizeImportedMaterialNames(root) {
        const materials = collectUniqueSceneMaterials(root);
        const usedNames = new Set();
        materials.forEach((mat, uuid) => {
            mat.name = createUniqueStem(
                sanitizeAssetName(mat.name || `Material_${uuid}`, 'Material'),
                usedNames
            );
        });
        return materials;
    }

    function getPrimaryUvTextureFromMaterial(material) {
        if (!material) return null;
        const textureCandidates = [
            material.map,
            material.emissiveMap,
            material.normalMap,
            material.roughnessMap,
            material.metalnessMap,
            material.alphaMap,
            material.displacementMap,
            material.aoMap
        ];
        for (const texture of textureCandidates) {
            if (texture) return texture;
        }
        return null;
    }

    function getTextureTransformSignature(texture) {
        if (!texture) return '';
        if (typeof texture.updateMatrix === 'function') texture.updateMatrix();
        const matrix = texture.matrix;
        const elements = Array.isArray(matrix?.elements) ? matrix.elements : null;
        if (!elements || elements.length < 9) return '';
        return elements.map((value) => Number(value).toFixed(6)).join(',');
    }

    function textureHasNonIdentityUvTransform(texture) {
        if (!texture) return false;
        const signature = getTextureTransformSignature(texture);
        if (!signature) return false;
        return signature !== '1.000000,0.000000,0.000000,0.000000,1.000000,0.000000,0.000000,0.000000,1.000000';
    }

    function resolveConsistentUvBakeTexture(materialOrArray) {
        const materials = Array.isArray(materialOrArray) ? materialOrArray.filter(Boolean) : [materialOrArray].filter(Boolean);
        if (!materials.length) return null;

        let chosenTexture = null;
        let chosenSignature = '';
        for (const material of materials) {
            const texture = getPrimaryUvTextureFromMaterial(material);
            if (!texture || !textureHasNonIdentityUvTransform(texture)) continue;
            const signature = getTextureTransformSignature(texture);
            if (!chosenTexture) {
                chosenTexture = texture;
                chosenSignature = signature;
                continue;
            }
            if (signature !== chosenSignature) return null;
        }

        return chosenTexture;
    }

    function bakeTextureTransformIntoGeometryUvs(geometry, texture) {
        if (!geometry || !texture || !THREERef?.Vector2) return false;
        const uvAttribute = geometry.getAttribute?.('uv');
        if (!uvAttribute || typeof uvAttribute.getX !== 'function' || typeof uvAttribute.getY !== 'function' || typeof uvAttribute.setXY !== 'function') {
            return false;
        }

        if (typeof texture.updateMatrix === 'function') texture.updateMatrix();
        const matrix = texture.matrix;
        const elements = Array.isArray(matrix?.elements) ? matrix.elements : null;
        if (!elements || elements.length < 9) return false;

        const uv = new THREERef.Vector2();
        for (let index = 0; index < uvAttribute.count; index += 1) {
            uv.set(uvAttribute.getX(index), uvAttribute.getY(index));
            const nextX = (elements[0] * uv.x) + (elements[3] * uv.y) + elements[6];
            const nextY = (elements[1] * uv.x) + (elements[4] * uv.y) + elements[7];
            uv.set(nextX, nextY);
            uvAttribute.setXY(index, uv.x, uv.y);
        }
        uvAttribute.needsUpdate = true;
        return true;
    }

    function invertGeometryUvYAxis(geometry, attributeName = 'uv') {
        if (!geometry) return false;
        const uvAttribute = geometry.getAttribute?.(attributeName);
        if (!uvAttribute || typeof uvAttribute.getX !== 'function' || typeof uvAttribute.getY !== 'function' || typeof uvAttribute.setXY !== 'function') {
            return false;
        }

        for (let index = 0; index < uvAttribute.count; index += 1) {
            uvAttribute.setXY(index, uvAttribute.getX(index), 1 - uvAttribute.getY(index));
        }
        uvAttribute.needsUpdate = true;
        return true;
    }

    function bakeFbxTextureTransformsIntoGeometry(root) {
        if (!root || typeof root.traverse !== 'function') return;

        root.traverse((node) => {
            if (!node?.isMesh || !node.geometry) return;

            const texture = node.material ? resolveConsistentUvBakeTexture(node.material) : null;
            const hasUv = !!node.geometry.getAttribute?.('uv');
            const hasUv2 = !!node.geometry.getAttribute?.('uv2');
            if (!texture && !hasUv && !hasUv2) return;

            node.geometry = node.geometry.clone();
            if (texture) bakeTextureTransformIntoGeometryUvs(node.geometry, texture);
            invertGeometryUvYAxis(node.geometry, 'uv');
            invertGeometryUvYAxis(node.geometry, 'uv2');
        });
    }

    function getMaterialExportEntries(root, baseName, assetSubfolder = '') {
        const materials = normalizeImportedMaterialNames(root);
        const entries = [];
        materials.forEach((mat) => {
            entries.push({
                material: mat,
                assetPath: getImportAssetPath('materials', `${applyImportAssetPrefix(baseName, mat.name)}.mat`, assetSubfolder)
            });
        });
        return entries;
    }

    function persistModelMaterialSlots(modelData, sourceRoot, materialEntries) {
        if (!modelData || !sourceRoot || typeof sourceRoot.traverse !== 'function') return modelData;
        normalizeSerializedModelMaterialSides(modelData);

        const exportPathByMaterial = new Map();
        (materialEntries || []).forEach((entry) => {
            if (entry?.material && entry.assetPath) {
                exportPathByMaterial.set(entry.material, normalizePath(entry.assetPath));
            }
        });

        const slotPaths = [];
        const slotNames = [];
        const visitedMaterials = new Set();
        sourceRoot.traverse((node) => {
            if (!node || (!node.isMesh && !node.isSkinnedMesh) || !node.material) return;
            const materials = Array.isArray(node.material) ? node.material : [node.material];
            materials.forEach((material) => {
                if (!material || visitedMaterials.has(material)) return;
                visitedMaterials.add(material);
                const assetPath = exportPathByMaterial.get(material);
                if (!assetPath) return;
                slotPaths.push(assetPath);
                slotNames.push(material.name || 'DefaultMaterial');
            });
        });

        if (slotPaths.length > 0) {
            modelData.edgeMaterialSlots = { slotPaths, slotNames };
        }
        return modelData;
    }

    function stripImportedMaterialLegacyUserData(userData) {
        if (!userData || typeof userData !== 'object') return userData || {};
        IMPORTED_MATERIAL_LEGACY_USERDATA_KEYS.forEach((key) => {
            if (Object.prototype.hasOwnProperty.call(userData, key)) {
                delete userData[key];
            }
        });
        return userData;
    }

    function getMaterialExportTexturePaths(material) {
        const texturePaths = {};
        if (!material) return texturePaths;
        for (const propName of MATERIAL_TEXTURE_PROPERTIES) {
            const value = material[propName];
            if (typeof value === 'string' && value.trim()) {
                texturePaths[propName] = normalizePath(value);
            }
        }
        return texturePaths;
    }

    function getFiniteMaterialNumber(value, fallbackValue) {
        const numberValue = Number(value);
        return Number.isFinite(numberValue) ? numberValue : fallbackValue;
    }

    function isNonBlackMaterialColor(color) {
        if (!color || typeof color !== 'object') return false;
        const red = getFiniteMaterialNumber(color.r ?? color.x, 0);
        const green = getFiniteMaterialNumber(color.g ?? color.y, 0);
        const blue = getFiniteMaterialNumber(color.b ?? color.z, 0);
        return Math.max(Math.abs(red), Math.abs(green), Math.abs(blue)) > 0.0001;
    }

    function getImportedMaterialTransparencyMode(material) {
        if (!material) return 'blended';
        if (material.alphaHash === true) return 'dithered';
        const alphaTest = Number(material.alphaTest);
        if (Number.isFinite(alphaTest) && alphaTest > 0) return 'cutout';
        return 'blended';
    }

    function buildMaterialShaderGraphOptions(material) {
        return {
            baseColor: material && material.color ? material.color : undefined,
            emissive: material && isNonBlackMaterialColor(material.emissive) ? material.emissive : undefined,
            roughness: getFiniteMaterialNumber(material && material.roughness, 1),
            metalness: getFiniteMaterialNumber(material && material.metalness, 0),
            alpha: getFiniteMaterialNumber(material && material.opacity, 1),
            transparencyMode: getImportedMaterialTransparencyMode(material),
            alphaThreshold: getFiniteMaterialNumber(material && material.alphaTest, 0.5)
        };
    }

    function buildMaterialExportJson(material, options = {}) {
        const json = material.toJSON();
        // Material.toJSON() omits FrontSide because it is Three.js' default. Keep
        // the value explicit in .mat assets so no importer/runtime fallback can
        // reinterpret an absent side as DoubleSide.
        json.side = normalizeImportedMaterialSide(material.side);
        json.userData = json.userData || {};
        stripImportedMaterialLegacyUserData(json.userData);
        delete json.textureLayerTree;
        delete json.textureLayers;
        delete json.layerTransparencyMode;

        if (typeof options.textureFlipY === 'boolean') {
            json.userData.textureFlipY = options.textureFlipY;
        }
        const texturePaths = getMaterialExportTexturePaths(material);
        for (const propName of MATERIAL_TEXTURE_PROPERTIES) {
            if (texturePaths[propName]) {
                json[propName] = texturePaths[propName];
            }
        }
        if (Object.keys(texturePaths).length > 0) {
            json.userData.standardTexturePaths = texturePaths;
        } else if (json.userData.standardTexturePaths) {
            delete json.userData.standardTexturePaths;
        }
        json.userData.shaderGraph = createMaterialShaderGraphFromTexturePaths(
            texturePaths,
            buildMaterialShaderGraphOptions(material)
        );
        return json;
    }

    function sanitizeMaterialTextureReferencesForExport(materialEntries) {
        if (!Array.isArray(materialEntries) || !materialEntries.length) return;
        for (const entry of materialEntries) {
            const material = entry && entry.material;
            if (!material) continue;
            for (const propName of MATERIAL_TEXTURE_PROPERTIES) {
                const value = material[propName];
                if (typeof value === 'string') {
                    material[propName] = normalizePath(value);
                    continue;
                }
                if (value && typeof value === 'object') {
                    material[propName] = null;
                }
            }
        }
    }

    function isArmatureNode(node) {
        if (!node) return false;
        if (node.isBone) return true;
        const typeLabel = String(node.type || '');
        const nameLabel = String(node.name || '');
        return /bone/i.test(typeLabel) || /armature/i.test(typeLabel) || /bone/i.test(nameLabel) || /armature/i.test(nameLabel);
    }

    function countArmatureNodes(root) {
        let total = 0;
        if (!root || typeof root.traverse !== 'function') return total;
        root.traverse((node) => {
            if (isArmatureNode(node)) total += 1;
        });
        return total;
    }

    function countSkinnedMeshes(root) {
        let total = 0;
        if (!root || typeof root.traverse !== 'function') return total;
        root.traverse((node) => {
            if (node && node.isSkinnedMesh) total += 1;
        });
        return total;
    }

    function extractAnimationTrackBinding(trackName) {
        const raw = String(trackName || '').trim();
        if (!raw) return { nodeName: '', propertyName: '' };

        if (THREERef?.PropertyBinding && typeof THREERef.PropertyBinding.parseTrackName === 'function') {
            try {
                const parsed = THREERef.PropertyBinding.parseTrackName(raw);
                return {
                    nodeName: String(parsed?.nodeName || ''),
                    propertyName: String(parsed?.propertyName || '')
                };
            } catch (_error) {
                // Fallback parsing below.
            }
        }

        let end = raw.length;
        const dotIndex = raw.indexOf('.');
        const bracketIndex = raw.indexOf('[');
        const slashIndex = raw.indexOf('/');
        if (dotIndex !== -1) end = Math.min(end, dotIndex);
        if (bracketIndex !== -1) end = Math.min(end, bracketIndex);
        if (slashIndex !== -1) end = Math.min(end, slashIndex);
        const propertyName = dotIndex !== -1 ? raw.slice(dotIndex + 1).replace(/\[.*$/, '') : '';
        return {
            nodeName: raw.slice(0, end),
            propertyName
        };
    }

    function extractAnimationTrackTargetName(trackName) {
        return extractAnimationTrackBinding(trackName).nodeName;
    }

    function collectArmatureNodeNames(root, target = new Set()) {
        if (!root || typeof root.traverse !== 'function') return target;
        root.traverse((node) => {
            if (isArmatureNode(node) && node.name) target.add(String(node.name));
        });
        return target;
    }

    function filterAnimationClipsExcludingTargets(clips, excludedNodeNames) {
        if (!Array.isArray(clips) || clips.length === 0) return [];
        if (!(excludedNodeNames instanceof Set) || excludedNodeNames.size === 0) {
            return clips.map((clip) => (typeof clip?.clone === 'function' ? clip.clone() : clip)).filter(Boolean);
        }

        return clips.map((clip) => {
            if (!clip || !Array.isArray(clip.tracks)) return null;
            const filteredTracks = clip.tracks.filter((track) => !excludedNodeNames.has(extractAnimationTrackTargetName(track?.name)));
            if (!filteredTracks.length) return null;
            const nextClip = clip.clone();
            nextClip.tracks = filteredTracks.map((track) => (typeof track?.clone === 'function' ? track.clone() : track));
            if (typeof nextClip.resetDuration === 'function') nextClip.resetDuration();
            return nextClip;
        }).filter(Boolean);
    }

    function normalizeQuaternionComponents(x, y, z, w) {
        const lengthSq = (x * x) + (y * y) + (z * z) + (w * w);
        if (!Number.isFinite(lengthSq) || lengthSq <= 1e-20) {
            return [0, 0, 0, 1];
        }
        const invLength = 1 / Math.sqrt(lengthSq);
        return [x * invLength, y * invLength, z * invLength, w * invLength];
    }

    function stabilizeQuaternionTrack(track) {
        if (!track || !track.values || track.values.length < 8) return false;
        if (!String(track.name || '').toLowerCase().endsWith('.quaternion')) return false;

        const values = track.values;
        if (!Number.isFinite(values.length) || values.length % 4 !== 0) return false;

        let changed = false;
        let prevX = 0;
        let prevY = 0;
        let prevZ = 0;
        let prevW = 1;

        for (let index = 0; index < values.length; index += 4) {
            let x = Number(values[index]);
            let y = Number(values[index + 1]);
            let z = Number(values[index + 2]);
            let w = Number(values[index + 3]);

            if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z) || !Number.isFinite(w)) {
                x = 0; y = 0; z = 0; w = 1;
            }

            [x, y, z, w] = normalizeQuaternionComponents(x, y, z, w);

            if (index > 0) {
                const dot = (prevX * x) + (prevY * y) + (prevZ * z) + (prevW * w);
                if (dot < 0) {
                    x = -x;
                    y = -y;
                    z = -z;
                    w = -w;
                }
            }

            if (values[index] !== x || values[index + 1] !== y || values[index + 2] !== z || values[index + 3] !== w) {
                values[index] = x;
                values[index + 1] = y;
                values[index + 2] = z;
                values[index + 3] = w;
                changed = true;
            }

            prevX = x;
            prevY = y;
            prevZ = z;
            prevW = w;
        }

        return changed;
    }

    function stabilizeAnimationClipRotations(clip) {
        if (!clip || !Array.isArray(clip.tracks)) return false;
        let changed = false;
        clip.tracks.forEach((track) => {
            if (stabilizeQuaternionTrack(track)) changed = true;
        });
        return changed;
    }

    function stabilizeAnimationClipList(clips) {
        if (!Array.isArray(clips) || clips.length === 0) return 0;
        let stabilizedCount = 0;
        clips.forEach((clip) => {
            if (stabilizeAnimationClipRotations(clip)) stabilizedCount += 1;
        });
        return stabilizedCount;
    }

    function resetSkinnedSkeletonPose(root) {
        if (!root || typeof root.traverse !== 'function') return;
        root.traverse((node) => {
            if (node?.isSkinnedMesh && node.skeleton && typeof node.skeleton.pose === 'function') {
                node.skeleton.pose();
            }
        });
        if (typeof root.updateMatrixWorld === 'function') root.updateMatrixWorld(true);
    }

    function isNumericTrackNearlyConstant(values, stride, epsilon = 1e-6) {
        if (!values || !Number.isFinite(values.length) || values.length <= stride) return true;
        const base = [];
        for (let i = 0; i < stride; i += 1) base.push(Number(values[i]) || 0);
        for (let index = stride; index < values.length; index += stride) {
            for (let channel = 0; channel < stride; channel += 1) {
                if (Math.abs((Number(values[index + channel]) || 0) - base[channel]) > epsilon) {
                    return false;
                }
            }
        }
        return true;
    }

    function resolveClipDuration(clip) {
        const duration = Number(clip?.duration);
        if (Number.isFinite(duration) && duration > 0) return duration;
        if (!clip || !Array.isArray(clip.tracks)) return 0;
        let maxTime = 0;
        clip.tracks.forEach((track) => {
            const times = track?.times;
            if (!times || !Number.isFinite(times.length) || times.length === 0) return;
            const candidate = Number(times[times.length - 1]);
            if (Number.isFinite(candidate) && candidate > maxTime) maxTime = candidate;
        });
        return maxTime;
    }

    function rebakeClipTransformTracks(root, clip, sampleFps = 60) {
        if (!THREERef?.AnimationMixer || !THREERef?.VectorKeyframeTrack || !THREERef?.QuaternionKeyframeTrack || !THREERef?.AnimationClip) {
            return clip;
        }
        if (!root || !clip || !Array.isArray(clip.tracks) || clip.tracks.length === 0) return clip;

        const duration = resolveClipDuration(clip);
        if (!Number.isFinite(duration) || duration <= 0) return clip;

        const nodeByName = new Map();
        const allBoneNames = new Set();
        if (typeof root.traverse === 'function') {
            root.traverse((node) => {
                if (!node || !node.name) return;
                if (!nodeByName.has(node.name)) nodeByName.set(String(node.name), node);
                if (node.isBone) allBoneNames.add(String(node.name));
            });
        }

        const originalTrackedPropertiesByNode = new Map();
        const originalInterpolationByTrack = new Map();
        clip.tracks.forEach((track) => {
            const binding = extractAnimationTrackBinding(track?.name);
            const nodeName = String(binding.nodeName || '');
            const propertyName = String(binding.propertyName || '').toLowerCase();
            if (!nodeName) return;
            if (propertyName !== 'position' && propertyName !== 'quaternion' && propertyName !== 'scale') return;
            if (!originalTrackedPropertiesByNode.has(nodeName)) originalTrackedPropertiesByNode.set(nodeName, new Set());
            originalTrackedPropertiesByNode.get(nodeName).add(propertyName);
            if (typeof track?.getInterpolation === 'function') {
                try {
                    const interpolation = track.getInterpolation();
                    if (interpolation !== undefined && interpolation !== null) {
                        originalInterpolationByTrack.set(`${nodeName}.${propertyName}`, interpolation);
                    }
                } catch (_error) {
                    // Keep the track constructor default when interpolation is unavailable.
                }
            }
        });

        if (originalTrackedPropertiesByNode.size === 0) return clip;

        const hasBoneTrack = Array.from(originalTrackedPropertiesByNode.keys()).some((name) => allBoneNames.has(name));
        if (hasBoneTrack && allBoneNames.size > 0) {
            allBoneNames.forEach((boneName) => {
                if (!originalTrackedPropertiesByNode.has(boneName)) originalTrackedPropertiesByNode.set(boneName, new Set());
                const propertySet = originalTrackedPropertiesByNode.get(boneName);
                propertySet.add('position');
                propertySet.add('quaternion');
                propertySet.add('scale');
            });
        }

        const targetNodes = [];
        originalTrackedPropertiesByNode.forEach((propertySet, nodeName) => {
            const node = nodeByName.get(nodeName);
            if (!node) return;
            targetNodes.push({ nodeName, node, propertySet });
        });
        if (targetNodes.length === 0) return clip;

        const fpsValue = Number(sampleFps);
        const safeFps = Number.isFinite(fpsValue) && fpsValue > 1 ? Math.min(120, fpsValue) : 60;
        const sampleCount = Math.max(2, Math.ceil(duration * safeFps) + 1);
        const times = new Float32Array(sampleCount);
        const sampleDenominator = Math.max(1, sampleCount - 1);
        for (let index = 0; index < sampleCount; index += 1) {
            times[index] = index === sampleCount - 1 ? duration : (duration * (index / sampleDenominator));
        }

        const sampledValues = new Map();
        targetNodes.forEach(({ nodeName, propertySet }) => {
            const sample = {};
            if (propertySet.has('position')) sample.position = new Float32Array(sampleCount * 3);
            if (propertySet.has('quaternion')) sample.quaternion = new Float32Array(sampleCount * 4);
            if (propertySet.has('scale')) sample.scale = new Float32Array(sampleCount * 3);
            sampledValues.set(nodeName, sample);
        });

        const transformSnapshot = captureNodeLocalTransformState(root);
        let mixer = null;
        let action = null;
        try {
            resetSkinnedSkeletonPose(root);
            mixer = new THREERef.AnimationMixer(root);
            action = mixer.clipAction(clip);
            action.enabled = true;
            action.setEffectiveWeight(1);
            action.setEffectiveTimeScale(1);
            if (typeof action.setLoop === 'function') action.setLoop(THREERef.LoopOnce, 0);
            action.clampWhenFinished = true;
            action.play();

            const previousQuaternionByNode = new Map();
            for (let sampleIndex = 0; sampleIndex < sampleCount; sampleIndex += 1) {
                mixer.setTime(times[sampleIndex]);
                if (typeof root.updateMatrixWorld === 'function') root.updateMatrixWorld(true);

                targetNodes.forEach(({ nodeName, node, propertySet }) => {
                    const sample = sampledValues.get(nodeName);
                    if (!sample) return;

                    if (propertySet.has('position') && sample.position) {
                        const offset = sampleIndex * 3;
                        sample.position[offset] = Number(node.position?.x) || 0;
                        sample.position[offset + 1] = Number(node.position?.y) || 0;
                        sample.position[offset + 2] = Number(node.position?.z) || 0;
                    }

                    if (propertySet.has('scale') && sample.scale) {
                        const offset = sampleIndex * 3;
                        sample.scale[offset] = Number(node.scale?.x) || 0;
                        sample.scale[offset + 1] = Number(node.scale?.y) || 0;
                        sample.scale[offset + 2] = Number(node.scale?.z) || 0;
                    }

                    if (propertySet.has('quaternion') && sample.quaternion) {
                        let x = Number(node.quaternion?.x);
                        let y = Number(node.quaternion?.y);
                        let z = Number(node.quaternion?.z);
                        let w = Number(node.quaternion?.w);
                        [x, y, z, w] = normalizeQuaternionComponents(x, y, z, w);

                        const previousQuaternion = previousQuaternionByNode.get(nodeName);
                        if (previousQuaternion) {
                            const dot = (previousQuaternion[0] * x) + (previousQuaternion[1] * y) + (previousQuaternion[2] * z) + (previousQuaternion[3] * w);
                            if (dot < 0) {
                                x = -x; y = -y; z = -z; w = -w;
                            }
                        }
                        previousQuaternionByNode.set(nodeName, [x, y, z, w]);

                        const offset = sampleIndex * 4;
                        sample.quaternion[offset] = x;
                        sample.quaternion[offset + 1] = y;
                        sample.quaternion[offset + 2] = z;
                        sample.quaternion[offset + 3] = w;
                    }
                });
            }

            const rebakedTracks = [];
            clip.tracks.forEach((track) => {
                const binding = extractAnimationTrackBinding(track?.name);
                const propertyName = String(binding.propertyName || '').toLowerCase();
                if (propertyName === 'position' || propertyName === 'quaternion' || propertyName === 'scale') return;
                rebakedTracks.push(typeof track?.clone === 'function' ? track.clone() : track);
            });

            targetNodes.forEach(({ nodeName, propertySet }) => {
                const sample = sampledValues.get(nodeName);
                const originalPropertySet = originalTrackedPropertiesByNode.get(nodeName);
                const addTrackIfNeeded = (propertyName, values, stride, TrackCtor) => {
                    if (!values || !TrackCtor) return;
                    const originallyTracked = originalPropertySet?.has(propertyName);
                    const nearlyConstant = isNumericTrackNearlyConstant(values, stride, propertyName === 'quaternion' ? 1e-6 : 1e-5);
                    if (!originallyTracked && nearlyConstant) return;
                    const interpolation = originalInterpolationByTrack.get(`${nodeName}.${propertyName}`);
                    rebakedTracks.push(interpolation === undefined
                        ? new TrackCtor(`${nodeName}.${propertyName}`, times, values)
                        : new TrackCtor(`${nodeName}.${propertyName}`, times, values, interpolation));
                };

                if (propertySet.has('position')) addTrackIfNeeded('position', sample?.position, 3, THREERef.VectorKeyframeTrack);
                if (propertySet.has('quaternion')) addTrackIfNeeded('quaternion', sample?.quaternion, 4, THREERef.QuaternionKeyframeTrack);
                if (propertySet.has('scale')) addTrackIfNeeded('scale', sample?.scale, 3, THREERef.VectorKeyframeTrack);
            });

            const rebakedClip = new THREERef.AnimationClip(clip.name, duration, rebakedTracks, clip.blendMode);
            if (typeof rebakedClip.resetDuration === 'function') rebakedClip.resetDuration();
            if (clip?.userData && typeof clip.userData === 'object') {
                try {
                    rebakedClip.userData = JSON.parse(JSON.stringify(clip.userData));
                } catch (_error) {
                    rebakedClip.userData = { ...clip.userData };
                }
            }
            return rebakedClip;
        } finally {
            if (action && typeof action.stop === 'function') {
                try { action.stop(); } catch (_error) { /* ignored */ }
            }
            if (mixer && typeof mixer.stopAllAction === 'function') {
                try { mixer.stopAllAction(); } catch (_error) { /* ignored */ }
            }
            restoreNodeLocalTransformState(transformSnapshot);
            if (typeof root.updateMatrixWorld === 'function') root.updateMatrixWorld(true);
        }
    }

    function rebakeAnimationClipList(root, clips, sampleFps = 60) {
        if (!Array.isArray(clips) || clips.length === 0) return [];
        return clips.map((clip) => {
            if (!clip) return null;
            const sourceClip = typeof clip.clone === 'function' ? clip.clone() : clip;
            const rebaked = rebakeClipTransformTracks(root, sourceClip, sampleFps);
            stabilizeAnimationClipRotations(rebaked);
            return rebaked;
        }).filter(Boolean);
    }

    function replaceNodeAtParent(parent, sourceNode, replacementNode) {
        if (!parent || !sourceNode || !replacementNode) return;
        const index = parent.children.indexOf(sourceNode);
        parent.remove(sourceNode);
        parent.add(replacementNode);
        const insertedIndex = parent.children.indexOf(replacementNode);
        if (index !== -1 && insertedIndex !== -1 && insertedIndex !== index) {
            parent.children.splice(insertedIndex, 1);
            parent.children.splice(index, 0, replacementNode);
            replacementNode.parent = parent;
        }
    }

    function convertSkinnedMeshesToStaticMeshes(root, preserveVertexGroups = false) {
        if (!root || typeof root.traverse !== 'function' || !THREERef?.Mesh || !THREERef?.Vector3) return;

        const skinnedMeshes = [];
        root.traverse((node) => {
            if (node?.isSkinnedMesh && node.parent) skinnedMeshes.push(node);
        });

        skinnedMeshes.forEach((node) => {
            const bakedGeometry = node.geometry?.clone ? node.geometry.clone() : node.geometry;
            if (bakedGeometry?.getAttribute && bakedGeometry?.deleteAttribute) {
                const bakedPosition = bakedGeometry.getAttribute('position');
                if (bakedPosition && typeof bakedPosition.setXYZ === 'function') {
                    const vertex = new THREERef.Vector3();
                    for (let index = 0; index < bakedPosition.count; index += 1) {
                        node.getVertexPosition(index, vertex);
                        bakedPosition.setXYZ(index, vertex.x, vertex.y, vertex.z);
                    }
                    bakedPosition.needsUpdate = true;
                }

                if (!preserveVertexGroups) {
                    bakedGeometry.deleteAttribute('skinIndex');
                    bakedGeometry.deleteAttribute('skinWeight');
                }

                ensureImportedGeometryNormals(bakedGeometry);
                if (typeof bakedGeometry.computeBoundingBox === 'function') bakedGeometry.computeBoundingBox();
                if (typeof bakedGeometry.computeBoundingSphere === 'function') bakedGeometry.computeBoundingSphere();
            }

            const replacement = new THREERef.Mesh(bakedGeometry, node.material);
            replacement.name = node.name;
            replacement.position.copy(node.position);
            replacement.quaternion.copy(node.quaternion);
            replacement.scale.copy(node.scale);
            replacement.rotation.copy(node.rotation);
            replacement.up.copy(node.up);
            replacement.matrix.copy(node.matrix);
            replacement.matrixWorld.copy(node.matrixWorld);
            replacement.matrixAutoUpdate = node.matrixAutoUpdate;
            replacement.visible = node.visible;
            replacement.castShadow = node.castShadow;
            replacement.receiveShadow = node.receiveShadow;
            replacement.frustumCulled = node.frustumCulled;
            replacement.renderOrder = node.renderOrder;
            replacement.userData = { ...(node.userData || {}) };
            replacement.layers.mask = node.layers.mask;
            if (typeof replacement.updateMorphTargets === 'function') replacement.updateMorphTargets();
            if (Array.isArray(node.morphTargetInfluences)) replacement.morphTargetInfluences = node.morphTargetInfluences.slice();
            if (node.morphTargetDictionary) replacement.morphTargetDictionary = { ...node.morphTargetDictionary };

            if (preserveVertexGroups) {
                replacement.userData = {
                    ...(replacement.userData || {}),
                    EDGEVertexGroups: {
                        boneNames: Array.isArray(node?.skeleton?.bones)
                            ? node.skeleton.bones.map((bone) => String(bone?.name || ''))
                            : []
                    }
                };
            }

            const childrenToReparent = Array.isArray(node.children) ? node.children.slice() : [];
            childrenToReparent.forEach((child) => replacement.add(child));

            const materialList = Array.isArray(replacement.material) ? replacement.material : [replacement.material];
            materialList.forEach((material) => {
                if (material && Object.prototype.hasOwnProperty.call(material, 'skinning')) {
                    material.skinning = false;
                    material.needsUpdate = true;
                }
            });

            replaceNodeAtParent(node.parent, node, replacement);
        });
    }

    function removeArmatureNodes(root) {
        if (!root) return;
        for (let index = root.children.length - 1; index >= 0; index -= 1) {
            const child = root.children[index];
            removeArmatureNodes(child);
            if (isArmatureNode(child)) {
                const adoptedChildren = Array.isArray(child.children) ? child.children.slice() : [];
                root.remove(child);
                adoptedChildren.forEach((grandChild) => root.add(grandChild));
            }
        }
    }

    async function ensureAssetFolders(projectRoot, folderNames) {
        const uniqueFolders = Array.from(new Set((folderNames || []).filter(Boolean)));
        if (!uniqueFolders.length) return;
        await Promise.all(uniqueFolders.map((folder) =>
            fetchRef('/api/create_folder', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path: `${projectRoot}/${folder}` })
            })
        ));
    }

    function normalizeImportRotationDegrees(value) {
        const source = Array.isArray(value) ? value : [];
        return [0, 1, 2].map((index) => {
            const numeric = Number(source[index]);
            return Number.isFinite(numeric) ? numeric : 0;
        });
    }

    function createImportRotationEuler(rotationDegrees) {
        const degrees = normalizeImportRotationDegrees(rotationDegrees);
        if (!THREERef || typeof THREERef.Euler !== 'function') return null;
        const toRadians = Math.PI / 180;
        return new THREERef.Euler(
            degrees[0] * toRadians,
            degrees[1] * toRadians,
            degrees[2] * toRadians,
            'XYZ'
        );
    }

    function createSerializedGroup(name) {
        if (!THREERef || typeof THREERef.Group !== 'function') return null;
        const group = new THREERef.Group();
        group.name = name;
        group.updateMatrix();
        return group.toJSON().object;
    }

    function createSerializedImportTransform(scaleValue, rotationDegrees) {
        if (!THREERef || typeof THREERef.Group !== 'function') return null;
        const transform = new THREERef.Group();
        transform.name = 'ImportTransform';

        const scale = Number(scaleValue);
        if (Number.isFinite(scale) && scale > 0) {
            transform.scale.setScalar(scale);
        }

        const rotationEuler = createImportRotationEuler(rotationDegrees);
        if (rotationEuler) transform.rotation.copy(rotationEuler);
        transform.updateMatrix();
        return transform.toJSON().object;
    }

    function applySerializedImportTransform(modelData, scaleValue, rotationDegrees) {
        if (!modelData || !modelData.object) return modelData;
        const importTransform = createSerializedImportTransform(scaleValue, rotationDegrees);
        if (!importTransform) return modelData;

        const sourceObject = modelData.object;
        if (sourceObject.type === 'Scene') {
            importTransform.children = Array.isArray(sourceObject.children) ? sourceObject.children : [];
            sourceObject.children = [importTransform];
            return modelData;
        }

        const exportRoot = createSerializedGroup('ImportedModelRoot');
        if (!exportRoot) return modelData;
        importTransform.children = [sourceObject];
        exportRoot.children = [importTransform];
        modelData.object = exportRoot;
        return modelData;
    }

    function objectTreeContainsMesh(root) {
        let containsMesh = false;
        if (!root || typeof root.traverse !== 'function') return containsMesh;
        root.traverse((node) => {
            if (node && (node.isMesh || node.isSkinnedMesh)) containsMesh = true;
        });
        return containsMesh;
    }

    function objectTreeHasExternalSkeletonDependency(root) {
        if (!root || typeof root.traverse !== 'function') return false;
        const descendants = new Set();
        root.traverse((node) => descendants.add(node));

        let hasExternalDependency = false;
        root.traverse((node) => {
            if (hasExternalDependency || !node || !node.isSkinnedMesh || !node.skeleton) return;
            const bones = Array.isArray(node.skeleton.bones) ? node.skeleton.bones : [];
            if (bones.some((bone) => bone && !descendants.has(bone))) {
                hasExternalDependency = true;
            }
        });
        return hasExternalDependency;
    }

    function gltfNodeDefinesMesh(gltf, object) {
        if (!object) return false;
        if (object.isMesh || object.isSkinnedMesh) return true;

        const associations = gltf && gltf.parser && gltf.parser.associations;
        const association = associations && typeof associations.get === 'function'
            ? associations.get(object)
            : null;
        const nodeIndexValue = association && association.nodes;
        const nodeIndex = nodeIndexValue === undefined || nodeIndexValue === null
            ? Number.NaN
            : Number(nodeIndexValue);
        const nodes = gltf && gltf.parser && gltf.parser.json && Array.isArray(gltf.parser.json.nodes)
            ? gltf.parser.json.nodes
            : [];
        return Number.isInteger(nodeIndex)
            && nodeIndex >= 0
            && !!nodes[nodeIndex]
            && nodes[nodeIndex].mesh !== undefined;
    }

    function collectGltfObjectRootsBelow(gltf, object, visited) {
        if (!object || visited.has(object) || !objectTreeContainsMesh(object)) return [];
        visited.add(object);

        const containsRig = countSkinnedMeshes(object) > 0 || countArmatureNodes(object) > 0;
        if (gltfNodeDefinesMesh(gltf, object) || containsRig) return [object];

        const childRoots = Array.isArray(object.children)
            ? object.children.flatMap((child) => collectGltfObjectRootsBelow(gltf, child, visited))
            : [];
        return childRoots.length > 0 ? childRoots : [object];
    }

    function collectGltfModelObjectRoots(gltf) {
        const scene = gltf && gltf.scene ? gltf.scene : gltf;
        if (!scene || !Array.isArray(scene.children)) return [];
        const visited = new Set();
        return scene.children.flatMap((child) => collectGltfObjectRootsBelow(gltf, child, visited));
    }

    function canSafelySplitGltfModelObjects(roots) {
        return Array.isArray(roots)
            && roots.length > 1
            && !roots.some((root) => objectTreeHasExternalSkeletonDependency(root));
    }

    function createGltfModelExportEntries(gltf, assetPrefix, splitObjects, assetSubfolder = '', fallbackModelName = 'ImportedModel') {
        const scene = gltf && gltf.scene ? gltf.scene : gltf;
        const roots = collectGltfModelObjectRoots(gltf);
        if (!splitObjects || !canSafelySplitGltfModelObjects(roots)) {
            const modelName = assetPrefix || sanitizeAssetName(fallbackModelName, 'ImportedModel');
            return [{ root: scene, assetPath: getImportAssetPath('models', `${modelName}.model`, assetSubfolder) }];
        }

        const usedNames = new Set();
        return roots.map((root, index) => {
            const rootName = sanitizeAssetName(root.name || `Object_${index + 1}`, `Object_${index + 1}`);
            const uniqueName = createUniqueStem(rootName, usedNames);
            return {
                root,
                assetPath: getImportAssetPath('models', `${applyImportAssetPrefix(assetPrefix, uniqueName)}.model`, assetSubfolder)
            };
        });
    }

    function serializeGltfModelExportRoot(root, scene, scaleValue, rotationDegrees) {
        if (!root || typeof root.toJSON !== 'function') return null;
        if (root === scene) {
            return applySerializedImportTransform(root.toJSON(), scaleValue, rotationDegrees);
        }

        if (root.matrixAutoUpdate !== false && typeof root.updateMatrix === 'function') {
            root.updateMatrix();
        }
        const modelData = root.toJSON();
        const rootMatrix = modelData?.object?.matrix;
        if (Array.isArray(rootMatrix) && rootMatrix.length === 16) {
            rootMatrix[12] = 0;
            rootMatrix[13] = 0;
            rootMatrix[14] = 0;
        }
        return applySerializedImportTransform(modelData, scaleValue, rotationDegrees);
    }

    function toFsReadUrl(pathValue) {
        const normalizedPath = normalizePath(pathValue || '');
        return `/fs/read?path=${encodeURIComponent(normalizedPath)}`;
    }

    function resolveGltfExternalResourcePath(baseFilePath, resourcePath) {
        const raw = String(resourcePath || '').trim();
        if (!raw) return '';
        if (/^(data:|blob:|https?:|file:)/i.test(raw)) return raw;
        if (raw.startsWith('/fs/read?path=')) return raw;

        if (/^[A-Za-z]:[\\/]/.test(raw) || raw.startsWith('//')) {
            return toFsReadUrl(raw);
        }

        const normalizedBase = normalizePath(baseFilePath || '');
        const baseDir = normalizedBase.replace(/\/[^/]*$/, '');
        const resolvedAbsolutePath = normalizePath(`${baseDir}/${raw}`);
        return toFsReadUrl(resolvedAbsolutePath);
    }

    function normalizePickerSelection(value) {
        if (Array.isArray(value)) {
            return value
                .map((entry) => normalizePath(entry || ''))
                .filter((entry) => !!entry);
        }
        const single = normalizePath(value || '');
        return single ? [single] : [];
    }

    function createImportQueueProgressDialog({ title = 'Importing Assets', totalCount = 1 }) {
        if (!documentRef?.body || typeof documentRef.createElement !== 'function') return null;

        const previous = documentRef.getElementById('asset-import-queue-overlay');
        if (previous) previous.remove();

        const overlay = documentRef.createElement('div');
        overlay.id = 'asset-import-queue-overlay';
        Object.assign(overlay.style, {
            position: 'fixed',
            right: '18px',
            bottom: '18px',
            width: 'min(420px, 90vw)',
            background: 'var(--editor-bg, #1e1e1e)',
            border: '1px solid var(--editor-border, #3b3b3b)',
            borderRadius: '10px',
            boxShadow: '0 16px 36px rgba(0,0,0,0.45)',
            zIndex: '21500',
            padding: '12px 14px',
            display: 'none',
            flexDirection: 'column',
            gap: '8px',
            pointerEvents: 'none'
        });

        const titleEl = documentRef.createElement('div');
        titleEl.textContent = title;
        Object.assign(titleEl.style, {
            fontWeight: '700',
            fontSize: '13px',
            color: 'var(--editor-text, #f0f0f0)'
        });
        overlay.appendChild(titleEl);

        const queueEl = documentRef.createElement('div');
        queueEl.textContent = `0/${Math.max(1, Number(totalCount) || 1)}`;
        Object.assign(queueEl.style, {
            color: 'var(--editor-text-soft, #b4b4b4)',
            fontSize: '12px'
        });
        overlay.appendChild(queueEl);

        const itemEl = documentRef.createElement('div');
        itemEl.textContent = '';
        Object.assign(itemEl.style, {
            color: 'var(--editor-text, #f0f0f0)',
            fontSize: '12px',
            minHeight: '18px',
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis'
        });
        overlay.appendChild(itemEl);

        const barTrack = documentRef.createElement('div');
        Object.assign(barTrack.style, {
            width: '100%',
            height: '8px',
            borderRadius: '999px',
            background: 'rgba(255,255,255,0.08)',
            overflow: 'hidden'
        });
        const barFill = documentRef.createElement('div');
        Object.assign(barFill.style, {
            width: '0%',
            height: '100%',
            background: 'var(--editor-accent, #2d8cff)',
            transition: 'width 140ms ease'
        });
        barTrack.appendChild(barFill);
        overlay.appendChild(barTrack);

        const statusEl = documentRef.createElement('div');
        statusEl.textContent = '';
        Object.assign(statusEl.style, {
            color: 'var(--editor-text-soft, #b4b4b4)',
            fontSize: '11px',
            minHeight: '16px'
        });
        overlay.appendChild(statusEl);

        documentRef.body.appendChild(overlay);

        const clampPercent = (value) => {
            const numeric = Number(value);
            if (!Number.isFinite(numeric)) return 0;
            if (numeric < 0) return 0;
            if (numeric > 100) return 100;
            return numeric;
        };

        return {
            update({ index = 0, total = totalCount, itemLabel = '', percent = 0, status = '' } = {}) {
                overlay.style.display = 'flex';
                queueEl.textContent = `${Math.max(0, index)}/${Math.max(1, Number(total) || 1)}`;
                itemEl.textContent = itemLabel || '';
                barFill.style.width = `${clampPercent(percent)}%`;
                statusEl.textContent = status || '';
            },
            close() {
                if (overlay.isConnected) overlay.remove();
            }
        };
    }

    async function runImportQueue(paths, options = {}) {
        const queue = normalizePickerSelection(paths);
        if (!queue.length) return { imported: 0, failed: 0, cancelled: false, total: 0 };

        const progressUi = createImportQueueProgressDialog({
            title: options.title || 'Import Queue',
            totalCount: queue.length
        });
        let imported = 0;
        let failed = 0;
        let cancelled = false;

        for (let index = 0; index < queue.length; index += 1) {
            const srcPath = queue[index];
            const fileName = srcPath.replace(/\\/g, '/').split('/').pop() || srcPath;
            const updateProgress = (percent, statusText) => {
                progressUi?.update({
                    index: index + 1,
                    total: queue.length,
                    itemLabel: fileName,
                    percent,
                    status: statusText || ''
                });
            };

            try {
                const result = await options.processItem(srcPath, { updateProgress, index, total: queue.length });
                if (result && result.cancelled) {
                    cancelled = true;
                    break;
                }
                if (result && result.failed) {
                    failed += 1;
                } else {
                    imported += 1;
                }
            } catch (error) {
                failed += 1;
                console.error('Import queue item failed:', error);
                alertUser(`Failed to import ${fileName}: ${error?.message || error}`);
            }
        }

        if (progressUi) {
            progressUi.update({
                index: cancelled ? imported + failed : queue.length,
                total: queue.length,
                itemLabel: cancelled ? 'Import cancelled' : 'Import completed',
                percent: 100,
                status: cancelled ? 'The queue was interrupted by user cancel.' : 'Done'
            });
            windowRef.setTimeout(() => progressUi.close(), 380);
        }

        return { imported, failed, cancelled, total: queue.length };
    }

    function openModelImportSettingsDialog({
        title = 'Model Import Settings',
        baseName,
        materialCount,
        textureCount = 0,
        allowTextureImport = false,
        allowObjectSplit = false,
        objectSplitCount = 0,
        animationCount,
        animationNames = [],
        armatureCount,
        skinnedMeshCount,
        reimportTarget = null
    }) {
        if (!documentRef?.body) return Promise.resolve(null);

        const isReimport = !!reimportTarget;
        const isModelReimport = reimportTarget?.assetType === 'model';
        const isActionReimport = reimportTarget?.assetType === 'action';
        const lockedPrefix = isReimport
            ? String(reimportTarget.assetPrefix || reimportTarget.assetStem || '')
            : String(baseName || '');

        const previous = documentRef.getElementById('model-import-overlay');
        if (previous) previous.remove();

        return new Promise((resolve) => {
            const overlay = documentRef.createElement('div');
            overlay.id = 'model-import-overlay';
            Object.assign(overlay.style, {
                position: 'fixed',
                inset: '0',
                background: 'rgba(0,0,0,0.78)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: '22000'
            });

            const panel = documentRef.createElement('div');
            Object.assign(panel.style, {
                width: 'min(560px, 92vw)',
                maxHeight: '88vh',
                background: 'var(--editor-bg, #1e1e1e)',
                color: 'var(--editor-text, #f0f0f0)',
                border: '1px solid var(--editor-border, #3b3b3b)',
                borderRadius: '10px',
                boxShadow: '0 18px 44px rgba(0,0,0,0.45)',
                display: 'flex',
                flexDirection: 'column',
                overflow: 'hidden'
            });
            overlay.appendChild(panel);

            const header = documentRef.createElement('div');
            Object.assign(header.style, {
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '16px',
                padding: '16px 18px',
                borderBottom: '1px solid var(--editor-border, #3b3b3b)',
                background: 'var(--editor-panel-bg, rgba(255,255,255,0.02))'
            });
            header.innerHTML = `
                <div style="display:flex;flex-direction:column;gap:4px;min-width:0;">
                    <div style="font-size:18px;font-weight:700;">${title}</div>
                    <div style="font-size:12px;color:var(--editor-text-soft, #a8a8a8);word-break:break-all;">${baseName}</div>
                </div>
            `;
            const closeBtn = documentRef.createElement('button');
            closeBtn.textContent = 'X';
            Object.assign(closeBtn.style, {
                width: '32px',
                height: '32px',
                borderRadius: '6px',
                border: '1px solid var(--editor-border-strong, #555)',
                background: 'transparent',
                color: 'var(--editor-text, #fff)',
                cursor: 'pointer',
                fontWeight: '700'
            });
            header.appendChild(closeBtn);
            panel.appendChild(header);

            const body = documentRef.createElement('div');
            Object.assign(body.style, {
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
                padding: '18px',
                overflowY: 'auto',
                minHeight: '0'
            });
            panel.appendChild(body);

            const sectionTitle = documentRef.createElement('div');
            sectionTitle.textContent = 'Assets';
            sectionTitle.style.fontWeight = '700';
            body.appendChild(sectionTitle);

            const prefixRow = documentRef.createElement('label');
            Object.assign(prefixRow.style, {
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
                fontSize: '13px',
                color: 'var(--editor-text, #f0f0f0)'
            });
            const prefixLabel = documentRef.createElement('span');
            prefixLabel.textContent = isReimport ? 'Asset Prefix (locked)' : 'Asset Prefix';
            const prefixInput = documentRef.createElement('input');
            prefixInput.type = 'text';
            prefixInput.value = lockedPrefix;
            prefixInput.placeholder = 'Asset prefix';
            prefixInput.readOnly = isReimport;
            prefixInput.setAttribute('aria-readonly', isReimport ? 'true' : 'false');
            if (isReimport) {
                prefixInput.title = 'The prefix is locked so the selected asset is replaced.';
            }
            Object.assign(prefixInput.style, {
                width: '100%',
                height: '34px',
                borderRadius: '6px',
                border: '1px solid var(--editor-border, #3b3b3b)',
                background: 'var(--editor-surface-1, rgba(255,255,255,0.02))',
                color: 'var(--editor-text, #f0f0f0)',
                padding: '0 10px',
                outline: 'none',
                boxSizing: 'border-box',
                opacity: isReimport ? '0.7' : '1',
                cursor: isReimport ? 'not-allowed' : 'text'
            });
            prefixRow.appendChild(prefixLabel);
            prefixRow.appendChild(prefixInput);
            body.appendChild(prefixRow);

            const importModelCheckbox = documentRef.createElement('input');
            importModelCheckbox.type = 'checkbox';
            importModelCheckbox.checked = !isActionReimport;
            importModelCheckbox.disabled = isModelReimport;

            const splitObjectsCheckbox = documentRef.createElement('input');
            splitObjectsCheckbox.type = 'checkbox';
            splitObjectsCheckbox.checked = allowObjectSplit && objectSplitCount > 1;
            splitObjectsCheckbox.disabled = isReimport || !allowObjectSplit || objectSplitCount <= 1;

            const organizeAssetsCheckbox = documentRef.createElement('input');
            organizeAssetsCheckbox.type = 'checkbox';
            organizeAssetsCheckbox.checked = false;
            organizeAssetsCheckbox.disabled = isReimport;

            const importMaterialsCheckbox = documentRef.createElement('input');
            importMaterialsCheckbox.type = 'checkbox';
            importMaterialsCheckbox.checked = !isActionReimport;

            const importTexturesCheckbox = documentRef.createElement('input');
            importTexturesCheckbox.type = 'checkbox';
            importTexturesCheckbox.checked = !isActionReimport && allowTextureImport && textureCount > 0;
            importTexturesCheckbox.disabled = !allowTextureImport || textureCount <= 0;

            const importAnimationsCheckbox = documentRef.createElement('input');
            importAnimationsCheckbox.type = 'checkbox';
            importAnimationsCheckbox.checked = isActionReimport || animationCount > 0;
            importAnimationsCheckbox.disabled = isActionReimport;

            const importArmatureCheckbox = documentRef.createElement('input');
            importArmatureCheckbox.type = 'checkbox';
            importArmatureCheckbox.checked = isActionReimport || armatureCount > 0;
            importArmatureCheckbox.disabled = isActionReimport || armatureCount === 0;

            const importVertexGroupsCheckbox = documentRef.createElement('input');
            importVertexGroupsCheckbox.type = 'checkbox';
            importVertexGroupsCheckbox.checked = skinnedMeshCount > 0;
            importVertexGroupsCheckbox.disabled = skinnedMeshCount === 0;

            const assetRows = [
                [importModelCheckbox, 'Generate .model'],
                [
                    organizeAssetsCheckbox,
                    'Create asset subfolders',
                    'Creates a folder named after the imported file inside models, materials, textures, and actions.'
                ],
                [importMaterialsCheckbox, `Materials (${materialCount})`],
                [importTexturesCheckbox, `Textures (${textureCount})`],
                [importAnimationsCheckbox, `Animations (${animationCount})`],
                [importArmatureCheckbox, `Armature (${armatureCount})`],
                [importVertexGroupsCheckbox, `Vertex Groups (${skinnedMeshCount})`]
            ];
            if (allowObjectSplit) {
                assetRows.splice(1, 0, [
                    splitObjectsCheckbox,
                    `Separate root objects (${objectSplitCount})`,
                    'Creates one .model per top-level GLTF object that contains meshes. Child meshes and material parts remain grouped.'
                ]);
            }
            assetRows.forEach(([checkbox, labelText, description = '']) => {
                const label = documentRef.createElement('label');
                Object.assign(label.style, {
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    fontSize: '13px',
                    color: 'var(--editor-text, #f0f0f0)',
                    cursor: checkbox.disabled ? 'default' : 'pointer',
                    opacity: checkbox.disabled ? '0.55' : '1'
                });
                label.appendChild(checkbox);
                if (description) label.title = description;
                const text = documentRef.createElement('span');
                text.textContent = labelText;
                label.appendChild(text);
                body.appendChild(label);
            });

            let animationSourceSelect = null;
            if (isActionReimport) {
                const animationSourceRow = documentRef.createElement('label');
                Object.assign(animationSourceRow.style, {
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px',
                    fontSize: '13px',
                    color: 'var(--editor-text, #f0f0f0)'
                });
                const animationSourceLabel = documentRef.createElement('span');
                animationSourceLabel.textContent = 'Source Animation';
                animationSourceSelect = documentRef.createElement('select');
                Object.assign(animationSourceSelect.style, {
                    width: '100%',
                    height: '34px',
                    borderRadius: '6px',
                    border: '1px solid var(--editor-border, #3b3b3b)',
                    background: 'var(--editor-surface-1, rgba(255,255,255,0.02))',
                    color: 'var(--editor-text, #f0f0f0)',
                    padding: '0 10px',
                    outline: 'none',
                    boxSizing: 'border-box'
                });
                const safeAnimationNames = Array.isArray(animationNames) ? animationNames : [];
                safeAnimationNames.forEach((name, index) => {
                    const option = documentRef.createElement('option');
                    option.value = String(index);
                    option.textContent = String(name || `Animation ${index + 1}`);
                    animationSourceSelect.appendChild(option);
                });
                if (!safeAnimationNames.length) {
                    const option = documentRef.createElement('option');
                    option.value = '-1';
                    option.textContent = 'No animations found';
                    animationSourceSelect.appendChild(option);
                    animationSourceSelect.disabled = true;
                } else {
                    animationSourceSelect.value = String(findReimportAnimationIndex(safeAnimationNames, reimportTarget.assetStem));
                }
                animationSourceRow.appendChild(animationSourceLabel);
                animationSourceRow.appendChild(animationSourceSelect);
                body.appendChild(animationSourceRow);
            }

            const scaleRow = documentRef.createElement('label');
            Object.assign(scaleRow.style, {
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
                fontSize: '13px',
                color: 'var(--editor-text, #f0f0f0)',
                marginTop: '4px'
            });
            const scaleLabel = documentRef.createElement('span');
            scaleLabel.textContent = 'Scale';
            const scaleInput = documentRef.createElement('input');
            scaleInput.type = 'number';
            scaleInput.value = '1.0';
            scaleInput.step = '0.01';
            scaleInput.min = '0.0001';
            Object.assign(scaleInput.style, {
                width: '120px',
                height: '34px',
                borderRadius: '6px',
                border: '1px solid var(--editor-border, #3b3b3b)',
                background: 'var(--editor-surface-1, rgba(255,255,255,0.02))',
                color: 'var(--editor-text, #f0f0f0)',
                padding: '0 10px',
                outline: 'none'
            });
            scaleRow.appendChild(scaleLabel);
            scaleRow.appendChild(scaleInput);

            const rotationRow = documentRef.createElement('label');
            Object.assign(rotationRow.style, {
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
                fontSize: '13px',
                color: 'var(--editor-text, #f0f0f0)',
                flex: '1 1 auto'
            });
            const rotationLabel = documentRef.createElement('span');
            rotationLabel.textContent = 'Rotation (degrees)';
            const rotationInputs = [0, 1, 2].map((index) => {
                const axisNames = ['X', 'Y', 'Z'];
                const input = documentRef.createElement('input');
                input.type = 'number';
                input.value = '0';
                input.step = '1';
                input.placeholder = axisNames[index];
                input.title = `${axisNames[index]} rotation in degrees`;
                Object.assign(input.style, {
                    width: '86px',
                    height: '34px',
                    borderRadius: '6px',
                    border: '1px solid var(--editor-border, #3b3b3b)',
                    background: 'var(--editor-surface-1, rgba(255,255,255,0.02))',
                    color: 'var(--editor-text, #f0f0f0)',
                    padding: '0 10px',
                    outline: 'none',
                    boxSizing: 'border-box'
                });
                return input;
            });
            const rotationInputsRow = documentRef.createElement('div');
            Object.assign(rotationInputsRow.style, {
                display: 'flex',
                gap: '8px'
            });
            rotationInputs.forEach((input) => rotationInputsRow.appendChild(input));
            rotationRow.appendChild(rotationLabel);
            rotationRow.appendChild(rotationInputsRow);

            const transformRow = documentRef.createElement('div');
            Object.assign(transformRow.style, {
                display: 'flex',
                alignItems: 'flex-end',
                gap: '18px',
                marginTop: '4px'
            });
            transformRow.appendChild(scaleRow);
            transformRow.appendChild(rotationRow);
            body.appendChild(transformRow);

            const syncVertexGroupsState = () => {
                if (importArmatureCheckbox.checked) {
                    importVertexGroupsCheckbox.checked = true;
                    importVertexGroupsCheckbox.disabled = true;
                } else {
                    importVertexGroupsCheckbox.disabled = skinnedMeshCount === 0;
                }
            };

            const syncModelDependentState = () => {
                const modelEnabled = !!importModelCheckbox.checked;
                if (!modelEnabled && !isActionReimport) {
                    importArmatureCheckbox.checked = false;
                    importVertexGroupsCheckbox.checked = false;
                } else if (armatureCount > 0 || isActionReimport) {
                    importArmatureCheckbox.checked = true;
                }
                importArmatureCheckbox.disabled = isActionReimport || !modelEnabled || armatureCount === 0;
                splitObjectsCheckbox.disabled = isReimport || !modelEnabled || !allowObjectSplit || objectSplitCount <= 1;
                if (splitObjectsCheckbox.disabled) splitObjectsCheckbox.checked = false;
                syncVertexGroupsState();
            };

            importModelCheckbox.addEventListener('change', syncModelDependentState);
            importArmatureCheckbox.addEventListener('change', syncVertexGroupsState);
            syncModelDependentState();

            const footer = documentRef.createElement('div');
            Object.assign(footer.style, {
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '16px',
                padding: '14px 18px',
                borderTop: '1px solid var(--editor-border, #3b3b3b)'
            });
            panel.appendChild(footer);

            const footerHint = documentRef.createElement('div');
            Object.assign(footerHint.style, {
                fontSize: '12px',
                color: 'var(--editor-text-soft, #a8a8a8)'
            });
            footerHint.textContent = isReimport
                ? `Replaces ${reimportTarget.projectRelativePath}; optional checked assets are imported too.`
                : 'Only the checked asset types are imported.';
            footer.appendChild(footerHint);

            const footerButtons = documentRef.createElement('div');
            Object.assign(footerButtons.style, {
                display: 'flex',
                gap: '10px'
            });
            footer.appendChild(footerButtons);

            const cancelBtn = documentRef.createElement('button');
            cancelBtn.textContent = 'Cancel';
            const importBtn = documentRef.createElement('button');
            importBtn.textContent = 'Import';
            [cancelBtn, importBtn].forEach((button, index) => {
                Object.assign(button.style, {
                    minWidth: '96px',
                    height: '36px',
                    borderRadius: '6px',
                    border: index === 0 ? '1px solid var(--editor-border-strong, #555)' : '1px solid transparent',
                    background: index === 0 ? 'var(--editor-surface-2, rgba(255,255,255,0.06))' : 'var(--editor-accent, #2d8cff)',
                    color: 'white',
                    cursor: 'pointer',
                    fontWeight: '700'
                });
                footerButtons.appendChild(button);
            });

            function cleanup(result) {
                documentRef.removeEventListener('keydown', onKeyDown, true);
                if (overlay.isConnected) overlay.remove();
                resolve(result);
            }

            function submitImport() {
                if (!importModelCheckbox.checked && !importMaterialsCheckbox.checked && !importTexturesCheckbox.checked && !importAnimationsCheckbox.checked) {
                    showToast('Select at least one asset type to import.', 'warning');
                    return;
                }
                const selectedAnimationIndex = animationSourceSelect
                    ? Number(animationSourceSelect.value)
                    : -1;
                if (isActionReimport && (!Number.isInteger(selectedAnimationIndex) || selectedAnimationIndex < 0)) {
                    showToast('The selected source does not contain an animation to reimport.', 'warning');
                    return;
                }
                const parsedScale = Number(scaleInput.value);
                if (!Number.isFinite(parsedScale) || parsedScale <= 0) {
                    showToast('Scale must be greater than 0.', 'warning');
                    scaleInput.focus();
                    return;
                }
                cleanup({
                    assetPrefix: prefixInput.value.trim(),
                    includeModel: importModelCheckbox.checked,
                    splitObjects: splitObjectsCheckbox.checked,
                    organizeAssets: organizeAssetsCheckbox.checked,
                    includeMaterials: importMaterialsCheckbox.checked,
                    includeTextures: importTexturesCheckbox.checked,
                    includeAnimations: importAnimationsCheckbox.checked,
                    includeArmature: importArmatureCheckbox.checked,
                    includeVertexGroups: importVertexGroupsCheckbox.checked,
                    selectedAnimationIndex,
                    rotation: rotationInputs.map((input) => Number(input.value) || 0),
                    scale: parsedScale
                });
            }

            function onKeyDown(event) {
                if (event.key === 'Escape') {
                    event.preventDefault();
                    cleanup(null);
                }
            }

            cancelBtn.onclick = () => cleanup(null);
            closeBtn.onclick = () => cleanup(null);
            importBtn.onclick = submitImport;
            overlay.addEventListener('mousedown', (event) => {
                if (event.target === overlay) cleanup(null);
            });
            documentRef.addEventListener('keydown', onKeyDown, true);
            documentRef.body.appendChild(overlay);
        });
    }

    async function loadFbxFromPath(srcPath) {
        const url = toFsReadUrl(srcPath);
        const loader = new FBXLoaderCtor();
        return new Promise((resolve, reject) => {
            loader.load(url, (fbx) => resolve(fbx), undefined, (error) => reject(error));
        });
    }

    async function loadGltfFromPath(srcPath) {
        const normalizedPath = normalizePath(srcPath || '');
        const isGltf = normalizedPath.toLowerCase().endsWith('.gltf');
        const url = toFsReadUrl(normalizedPath);

        let loader = null;
        if (isGltf && THREERef && typeof THREERef.LoadingManager === 'function') {
            const loadingManager = new THREERef.LoadingManager();
            loadingManager.setURLModifier((resourceUrl) => resolveGltfExternalResourcePath(normalizedPath, resourceUrl));
            loader = new GLTFLoaderCtor(loadingManager);
        } else {
            loader = new GLTFLoaderCtor();
        }

        if (isGltf) {
            const gltfResponse = await fetchRef(url);
            if (!gltfResponse.ok) {
                throw new Error(`Failed to read .gltf source (HTTP ${gltfResponse.status})`);
            }
            const gltfJsonText = await gltfResponse.text();
            const sourceDir = normalizedPath.replace(/\/[^/]*$/, '');
            const resourceBaseUrl = `/fs/read?path=${encodeURIComponent(`${sourceDir}/`)}`;
            return new Promise((resolve, reject) => {
                loader.parse(gltfJsonText, resourceBaseUrl, (gltf) => resolve(gltf), (error) => reject(error));
            });
        }

        return new Promise((resolve, reject) => {
            loader.load(url, (gltf) => resolve(gltf), undefined, (error) => reject(error));
        });
    }

    async function importSingleFbx(srcPath, projectRoot, progress, runtimeOptions = {}) {
        const normalizedPath = normalizePath(srcPath || '');
        if (!normalizedPath || !normalizedPath.toLowerCase().endsWith('.fbx')) {
            return { failed: true };
        }

        const filename = normalizedPath.split('/').pop() || normalizedPath;
        const baseName = filename.substring(0, filename.lastIndexOf('.'));
        const reimportTarget = runtimeOptions.reimportTarget || null;

        const fbx = await loadFbxFromPath(normalizedPath);

        bakeFbxTextureTransformsIntoGeometry(fbx);
        let materialEntries = getMaterialExportEntries(fbx, baseName);
        const textureCount = countUniqueMaterialTextures(materialEntries);

        const importOptions = await openModelImportSettingsDialog({
            title: reimportTarget ? `Reimport ${reimportTarget.assetStem}` : 'FBX Import Settings',
            baseName,
            materialCount: collectUniqueSceneMaterials(fbx).size,
            textureCount,
            allowTextureImport: true,
            animationCount: Array.isArray(fbx.animations) ? fbx.animations.length : 0,
            animationNames: Array.isArray(fbx.animations) ? fbx.animations.map((clip) => clip?.name || '') : [],
            armatureCount: countArmatureNodes(fbx),
            skinnedMeshCount: countSkinnedMeshes(fbx),
            reimportTarget
        });
        if (!importOptions) return { cancelled: true };

        const {
            assetPrefix: requestedAssetPrefix = baseName,
            includeModel = true,
            organizeAssets = false,
            includeMaterials = true,
            includeTextures = true,
            includeAnimations = true,
            includeArmature = true,
            includeVertexGroups = true,
            selectedAnimationIndex = -1,
            rotation = [0, 0, 0],
            scale = 1
        } = importOptions;

        const assetPrefix = normalizeImportAssetPrefix(requestedAssetPrefix);
        const modelAssetName = assetPrefix || sanitizeAssetName(baseName, 'ImportedAsset');
        const assetSubfolder = reimportTarget
            ? reimportTarget.assetSubfolder
            : getImportAssetSubfolder(baseName, organizeAssets);
        materialEntries = getMaterialExportEntries(fbx, assetPrefix, assetSubfolder);

        progress?.(30, 'Creating target folders...');
        const foldersToEnsure = [];
        if (includeAnimations) foldersToEnsure.push(getImportCategoryFolder('actions', assetSubfolder));
        if (includeMaterials) foldersToEnsure.push(getImportCategoryFolder('materials', assetSubfolder));
        if (includeModel) foldersToEnsure.push(getImportCategoryFolder('models', assetSubfolder));
        if (includeTextures) foldersToEnsure.push(getImportCategoryFolder('textures', assetSubfolder));
        await ensureAssetFolders(projectRoot, foldersToEnsure);

        let clipsToSave = Array.isArray(fbx.animations) ? fbx.animations.slice() : [];
        if (reimportTarget?.assetType === 'action') {
            const selectedClip = clipsToSave[selectedAnimationIndex];
            if (!selectedClip) throw new Error('The selected animation is unavailable in the source file.');
            clipsToSave = [selectedClip];
        }
        if (!includeArmature) {
            const excludedNodeNames = collectArmatureNodeNames(fbx);
            clipsToSave = filterAnimationClipsExcludingTargets(clipsToSave, excludedNodeNames);
            if (countSkinnedMeshes(fbx) > 0) {
                convertSkinnedMeshesToStaticMeshes(fbx, includeVertexGroups);
            }
            removeArmatureNodes(fbx);
        }
        if (includeAnimations && includeArmature) {
            clipsToSave = rebakeAnimationClipList(fbx, clipsToSave, 60);
        } else {
            stabilizeAnimationClipList(clipsToSave);
        }

        const totalWorkUnits =
            (includeAnimations ? clipsToSave.length : 0) +
            (includeTextures ? countMaterialTextureBindings(materialEntries) : 0) +
            (includeMaterials ? materialEntries.length : 0) +
            (includeModel ? 1 : 0);
        let completedWorkUnits = 0;
        const advanceProgress = (status) => {
            if (totalWorkUnits <= 0) {
                progress?.(95, status);
                return;
            }
            const ratio = completedWorkUnits / totalWorkUnits;
            progress?.(35 + Math.round(ratio * 60), status);
        };

        if (includeAnimations) {
            for (const clip of clipsToSave) {
                const actionName = clip.name || 'Unnamed_Animation';
                const safeActionName = sanitizeAssetName(actionName, 'Animation');
                const actionAssetPath = getReimportOutputAssetPath(
                    reimportTarget,
                    'action',
                    getImportAssetPath('actions', `${applyImportAssetPrefix(assetPrefix, safeActionName)}.action`, assetSubfolder)
                );
                await saveAsset(actionAssetPath, clip.toJSON());
                completedWorkUnits += 1;
                advanceProgress('Saving animations...');
            }
        }

        if (includeTextures) {
            try {
                const exportedCount = await exportMaterialTexturesToProject(
                    materialEntries,
                    assetPrefix,
                    projectRoot,
                    () => {
                        completedWorkUnits += 1;
                        advanceProgress('Exporting textures...');
                    },
                    assetSubfolder
                );
                if (exportedCount === 0) {
                    advanceProgress('No embedded textures found');
                }
            } catch (error) {
                console.warn('FBX texture export failed; continuing without extracted textures.', error);
                advanceProgress('Embedded texture export failed');
            }
        }

        if (includeMaterials) {
            sanitizeMaterialTextureReferencesForExport(materialEntries);
        }

        if (includeMaterials) {
            for (const entry of materialEntries) {
                await saveAsset(entry.assetPath, buildMaterialExportJson(entry.material, { textureFlipY: false }));
                completedWorkUnits += 1;
                advanceProgress('Saving materials...');
            }
        }

        if (includeModel) {
            const modelData = persistModelMaterialSlots(
                applySerializedImportTransform(fbx.toJSON(), scale, rotation),
                fbx,
                includeMaterials ? materialEntries : []
            );
            const modelAssetPath = getReimportOutputAssetPath(
                reimportTarget,
                'model',
                getImportAssetPath('models', `${modelAssetName}.model`, assetSubfolder)
            );
            await saveAsset(modelAssetPath, modelData);
            completedWorkUnits += 1;
            advanceProgress('Saving model...');
        }

        progress?.(100, reimportTarget ? 'FBX reimported' : 'FBX imported');
        return { failed: false };
    }

    async function importSingleGltf(srcPath, projectRoot, progress, runtimeOptions = {}) {
        const normalizedPath = normalizePath(srcPath || '');
        const isGlb = normalizedPath.toLowerCase().endsWith('.glb');
        const isGltf = normalizedPath.toLowerCase().endsWith('.gltf');
        if (!normalizedPath || (!isGlb && !isGltf)) {
            return { failed: true };
        }

        const filename = normalizedPath.split('/').pop() || normalizedPath;
        const baseName = filename.substring(0, filename.lastIndexOf('.'));
        const reimportTarget = runtimeOptions.reimportTarget || null;

        const gltf = await loadGltfFromPath(normalizedPath);
        let materialEntries = getMaterialExportEntries(gltf.scene, baseName);
        const textureCount = countUniqueMaterialTextures(materialEntries);
        const gltfObjectRoots = collectGltfModelObjectRoots(gltf);
        const allowObjectSplit = canSafelySplitGltfModelObjects(gltfObjectRoots);

        const importOptions = await openModelImportSettingsDialog({
            title: reimportTarget ? `Reimport ${reimportTarget.assetStem}` : 'GLB/GLTF Import Settings',
            baseName,
            materialCount: collectUniqueSceneMaterials(gltf.scene).size,
            textureCount,
            allowTextureImport: true,
            allowObjectSplit,
            objectSplitCount: gltfObjectRoots.length,
            animationCount: Array.isArray(gltf.animations) ? gltf.animations.length : 0,
            animationNames: Array.isArray(gltf.animations) ? gltf.animations.map((clip) => clip?.name || '') : [],
            armatureCount: countArmatureNodes(gltf.scene),
            skinnedMeshCount: countSkinnedMeshes(gltf.scene),
            reimportTarget
        });
        if (!importOptions) return { cancelled: true };

        const {
            assetPrefix: requestedAssetPrefix = baseName,
            includeModel = true,
            splitObjects = false,
            organizeAssets = false,
            includeMaterials = true,
            includeTextures = true,
            includeAnimations = true,
            includeArmature = true,
            includeVertexGroups = true,
            selectedAnimationIndex = -1,
            rotation = [0, 0, 0],
            scale = 1
        } = importOptions;

        const assetPrefix = normalizeImportAssetPrefix(requestedAssetPrefix);
        const assetSubfolder = reimportTarget
            ? reimportTarget.assetSubfolder
            : getImportAssetSubfolder(baseName, organizeAssets);
        materialEntries = getMaterialExportEntries(gltf.scene, assetPrefix, assetSubfolder);

        progress?.(30, 'Creating target folders...');
        const foldersToEnsure = [];
        if (includeAnimations) foldersToEnsure.push(getImportCategoryFolder('actions', assetSubfolder));
        if (includeMaterials) foldersToEnsure.push(getImportCategoryFolder('materials', assetSubfolder));
        if (includeModel) foldersToEnsure.push(getImportCategoryFolder('models', assetSubfolder));
        if (includeTextures) foldersToEnsure.push(getImportCategoryFolder('textures', assetSubfolder));
        await ensureAssetFolders(projectRoot, foldersToEnsure);

        let clipsToSave = Array.isArray(gltf.animations) ? gltf.animations.slice() : [];
        if (reimportTarget?.assetType === 'action') {
            const selectedClip = clipsToSave[selectedAnimationIndex];
            if (!selectedClip) throw new Error('The selected animation is unavailable in the source file.');
            clipsToSave = [selectedClip];
        }
        const shouldStripArmatureData = includeModel && !includeArmature;
        if (shouldStripArmatureData) {
            const excludedNodeNames = collectArmatureNodeNames(gltf.scene);
            clipsToSave = filterAnimationClipsExcludingTargets(clipsToSave, excludedNodeNames);
            if (countSkinnedMeshes(gltf.scene) > 0) {
                convertSkinnedMeshesToStaticMeshes(gltf.scene, includeVertexGroups);
            }
            removeArmatureNodes(gltf.scene);
        }
        if (includeAnimations && includeArmature) {
            clipsToSave = rebakeAnimationClipList(gltf.scene, clipsToSave, 60);
        } else {
            stabilizeAnimationClipList(clipsToSave);
        }

        const modelExportEntries = includeModel
            ? (reimportTarget?.assetType === 'model'
                ? [{ root: gltf.scene, assetPath: reimportTarget.projectRelativePath }]
                : createGltfModelExportEntries(gltf, assetPrefix, splitObjects, assetSubfolder, baseName))
            : [];

        const totalWorkUnits =
            (includeAnimations ? clipsToSave.length : 0) +
            (includeTextures ? countMaterialTextureBindings(materialEntries) : 0) +
            (includeMaterials ? materialEntries.length : 0) +
            modelExportEntries.length;
        let completedWorkUnits = 0;
        const advanceProgress = (status) => {
            if (totalWorkUnits <= 0) {
                progress?.(95, status);
                return;
            }
            const ratio = completedWorkUnits / totalWorkUnits;
            progress?.(35 + Math.round(ratio * 60), status);
        };

        if (includeAnimations) {
            for (const clip of clipsToSave) {
                const actionName = clip.name || 'Unnamed_Animation';
                const safeActionName = sanitizeAssetName(actionName, 'Animation');
                const actionAssetPath = getReimportOutputAssetPath(
                    reimportTarget,
                    'action',
                    getImportAssetPath('actions', `${applyImportAssetPrefix(assetPrefix, safeActionName)}.action`, assetSubfolder)
                );
                await saveAsset(actionAssetPath, clip.toJSON());
                completedWorkUnits += 1;
                advanceProgress('Saving animations...');
            }
        }

        if (includeTextures) {
            try {
                const exportedCount = await exportMaterialTexturesToProject(
                    materialEntries,
                    assetPrefix,
                    projectRoot,
                    () => {
                        completedWorkUnits += 1;
                        advanceProgress('Exporting textures...');
                    },
                    assetSubfolder
                );
                if (exportedCount === 0) {
                    advanceProgress('No embedded textures found');
                }
            } catch (error) {
                console.warn('Embedded texture export failed; continuing without extracted textures.', error);
                advanceProgress('Embedded texture export failed');
            }
        }

        if (includeMaterials) {
            sanitizeMaterialTextureReferencesForExport(materialEntries);
        }

        if (includeMaterials) {
            for (const entry of materialEntries) {
                await saveAsset(entry.assetPath, buildMaterialExportJson(entry.material, {
                    textureFlipY: false
                }));
                completedWorkUnits += 1;
                advanceProgress('Saving materials...');
            }
        }

        stripTextures(gltf.scene);

        if (includeModel) {
            for (const entry of modelExportEntries) {
                const modelData = persistModelMaterialSlots(
                    serializeGltfModelExportRoot(entry.root, gltf.scene, scale, rotation),
                    entry.root,
                    includeMaterials ? materialEntries : []
                );
                await saveAsset(entry.assetPath, modelData);
                completedWorkUnits += 1;
                advanceProgress(splitObjects ? 'Saving separated models...' : 'Saving model...');
            }
        }

        progress?.(100, reimportTarget ? 'GLB/GLTF reimported' : 'GLB/GLTF imported');
        return { failed: false };
    }

    async function importSingleTextureAsset(srcPath, projectRoot, progress) {
        const normalizedPath = normalizePath(srcPath || '');
        if (!normalizedPath) return { failed: true };

        const ext = normalizedPath.split('.').pop().toLowerCase();
        if (!TEXTURE_IMPORT_EXTENSIONS.includes(ext)) {
            return { failed: true };
        }

        const filename = normalizedPath.split('/').pop() || normalizedPath;
        const destDir = normalizePath(projectRoot) + '/textures';
        const destPath = destDir + '/' + filename;

        progress?.(20, 'Preparing textures folder...');
        await fetchRef('/api/create_folder', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: destDir })
        });

        progress?.(60, 'Copying texture asset...');
        const res = await fetchRef('/api/copy', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                sourcePath: normalizedPath,
                destinationPath: destPath
            })
        });

        if (!res.ok) {
            const err = await res.text();
            throw new Error(err || 'Copy failed');
        }

        progress?.(100, 'Texture asset imported');
        return { failed: false };
    }

    function getImportModelType(pathValue) {
        const normalizedPath = normalizePath(pathValue || '').toLowerCase();
        if (!normalizedPath) return '';
        if (normalizedPath.endsWith('.fbx')) return 'fbx';
        if (normalizedPath.endsWith('.glb') || normalizedPath.endsWith('.gltf')) return 'gltf';
        return '';
    }

    async function importModelPaths(selection, runtimeOptions = {}) {
        const projectRoot = ensureProjectRoot();
        if (!projectRoot) return { imported: 0, failed: 0, cancelled: false, total: 0, skippedUnsupported: 0 };

        const normalizedPaths = normalizePickerSelection(selection);
        const modelPaths = normalizedPaths.filter((path) => !!getImportModelType(path));
        if (!modelPaths.length) return { imported: 0, failed: 0, cancelled: false, total: 0, skippedUnsupported: 0 };

        const requiresFbx = modelPaths.some((path) => getImportModelType(path) === 'fbx');
        const requiresGltf = modelPaths.some((path) => getImportModelType(path) === 'gltf');
        const canImportFbx = !requiresFbx || !!FBXLoaderCtor;
        const canImportGltf = !requiresGltf || !!GLTFLoaderCtor;

        const importablePaths = modelPaths.filter((path) => {
            const type = getImportModelType(path);
            if (type === 'fbx') return canImportFbx;
            if (type === 'gltf') return canImportGltf;
            return false;
        });
        const skippedUnsupported = Math.max(0, modelPaths.length - importablePaths.length);

        if (requiresFbx && !FBXLoaderCtor) {
            showToast('FBX loader is unavailable. FBX files were skipped.', 'warning');
        }
        if (requiresGltf && !GLTFLoaderCtor) {
            showToast('GLTF loader is unavailable. GLB/GLTF files were skipped.', 'warning');
        }

        if (!importablePaths.length) {
            return { imported: 0, failed: 0, cancelled: false, total: modelPaths.length, skippedUnsupported };
        }

        const result = await runImportQueue(importablePaths, {
            title: runtimeOptions.title || 'Model Import Queue',
            processItem: async (srcPath, ctx) => {
                const type = getImportModelType(srcPath);
                if (type === 'fbx') return importSingleFbx(srcPath, projectRoot, ctx.updateProgress, runtimeOptions);
                if (type === 'gltf') return importSingleGltf(srcPath, projectRoot, ctx.updateProgress, runtimeOptions);
                return { failed: true };
            }
        });

        if (result.imported > 0 && runtimeOptions.refreshAfterImport !== false) {
            if (windowRef.refreshAssetBrowser) windowRef.refreshAssetBrowser();
            else loadDirectory(projectRoot + '/models');
            await updateModelList();
        }

        return {
            imported: result.imported,
            failed: result.failed,
            cancelled: result.cancelled,
            total: modelPaths.length,
            skippedUnsupported
        };
    }

    function uiReimportAsset(assetPath) {
        const projectRoot = ensureProjectRoot();
        if (!projectRoot) return;

        const reimportTarget = getReimportAssetTarget(normalizePath(assetPath || ''), normalizePath(projectRoot));
        if (!reimportTarget) {
            showToast('Reimport is only available for .model assets inside models and .action assets inside actions.', 'warning');
            return;
        }

        showPicker(
            `Select GLB or FBX source for ${reimportTarget.assetStem}`,
            'C:/',
            async (selection) => {
                const sourcePath = normalizePickerSelection(selection)
                    .find((path) => /\.(?:glb|fbx)$/i.test(path));
                if (!sourcePath) return;

                const result = await importModelPaths([sourcePath], {
                    title: `Reimport ${reimportTarget.assetStem}`,
                    reimportTarget,
                    refreshAfterImport: false
                });

                if (result.imported > 0) {
                    if (windowRef.refreshAssetBrowser) windowRef.refreshAssetBrowser();
                    else loadDirectory(reimportTarget.absolutePath.slice(0, reimportTarget.absolutePath.lastIndexOf('/')));
                    await updateModelList();

                    const preloader = windowRef.engineRef?.preloader || windowRef.logic?.engine?.preloader;
                    if (preloader && typeof preloader.invalidateAsset === 'function') {
                        preloader.invalidateAsset(reimportTarget.absolutePath, { clearPending: true });
                    }
                    showToast(`${reimportTarget.assetStem}.${reimportTarget.assetType} reimported successfully.`, 'success');
                } else if (result.failed > 0) {
                    showToast(`Could not reimport ${reimportTarget.assetStem}.${reimportTarget.assetType}.`, 'error');
                }
            },
            ['.glb', '.fbx'],
            { multiSelect: false, confirmLabel: 'Reimport' }
        );
    }

    function uiImportFBX() {
        const projectRoot = ensureProjectRoot();
        if (!projectRoot) return;

        if (!FBXLoaderCtor) {
            alertUser('FBX loader is unavailable.');
            return;
        }

        showPicker('Select FBX to Import', 'C:/', async (selection) => {
            const paths = normalizePickerSelection(selection)
                .filter((path) => path.toLowerCase().endsWith('.fbx'));
            if (!paths.length) return;

            const result = await runImportQueue(paths, {
                title: 'FBX Import Queue',
                processItem: async (srcPath, ctx) => importSingleFbx(srcPath, projectRoot, ctx.updateProgress)
            });

            if (result.imported > 0) {
                loadDirectory(projectRoot + '/models');
                await updateModelList();
            }

            const skipped = Math.max(0, result.total - result.imported - result.failed);
            if (result.cancelled) {
                showToast(`FBX import cancelled. Imported: ${result.imported}, failed: ${result.failed}, skipped: ${skipped}.`, 'warning');
            } else if (result.failed > 0) {
                showToast(`FBX import finished. Imported: ${result.imported}, failed: ${result.failed}.`, 'warning');
            } else {
                showToast(`FBX import finished. Imported ${result.imported} file(s).`, 'success');
            }
        }, ['.fbx'], { multiSelect: true });
    }

    function uiImportGLB() {
        const projectRoot = ensureProjectRoot();
        if (!projectRoot) return;

        if (!GLTFLoaderCtor) {
            alertUser('GLTF loader is unavailable.');
            return;
        }

        showPicker('Select GLB/GLTF to Import', 'C:/', async (selection) => {
            const paths = normalizePickerSelection(selection)
                .filter((path) => path.toLowerCase().endsWith('.glb') || path.toLowerCase().endsWith('.gltf'));
            if (!paths.length) return;

            const result = await runImportQueue(paths, {
                title: 'GLB/GLTF Import Queue',
                processItem: async (srcPath, ctx) => importSingleGltf(srcPath, projectRoot, ctx.updateProgress)
            });

            if (result.imported > 0) {
                loadDirectory(projectRoot + '/models');
                await updateModelList();
            }

            const skipped = Math.max(0, result.total - result.imported - result.failed);
            if (result.cancelled) {
                showToast(`GLB/GLTF import cancelled. Imported: ${result.imported}, failed: ${result.failed}, skipped: ${skipped}.`, 'warning');
            } else if (result.failed > 0) {
                showToast(`GLB/GLTF import finished. Imported: ${result.imported}, failed: ${result.failed}.`, 'warning');
            } else {
                showToast(`GLB/GLTF import finished. Imported ${result.imported} file(s).`, 'success');
            }
        }, ['.glb', '.gltf'], { multiSelect: true });
    }

    function uiImportTexture() {
        const projectRoot = ensureProjectRoot();
        if (!projectRoot) return;

        showPicker('Select Texture or Video to Import', 'C:/', async (selection) => {
            const paths = normalizePickerSelection(selection);
            if (!paths.length) return;

            const validPaths = paths.filter((path) => {
                const ext = path.split('.').pop().toLowerCase();
                return TEXTURE_IMPORT_EXTENSIONS.includes(ext);
            });
            if (!validPaths.length) return;

            const result = await runImportQueue(validPaths, {
                title: 'Texture / Video Import Queue',
                processItem: async (srcPath, ctx) => importSingleTextureAsset(srcPath, projectRoot, ctx.updateProgress)
            });

            if (result.imported > 0) {
                if (windowRef.refreshAssetBrowser) windowRef.refreshAssetBrowser();
                else loadDirectory(projectRoot + '/textures');
            }

            const skipped = Math.max(0, result.total - result.imported - result.failed);
            if (result.cancelled) {
                showToast(`Texture / video import cancelled. Imported: ${result.imported}, failed: ${result.failed}, skipped: ${skipped}.`, 'warning');
            } else if (result.failed > 0) {
                showToast(`Texture / video import finished. Imported: ${result.imported}, failed: ${result.failed}.`, 'warning');
            } else {
                showToast(`Texture / video import finished. Imported ${result.imported} file(s).`, 'success');
            }
        }, TEXTURE_IMPORT_EXTENSIONS.map((extension) => `.${extension}`), { multiSelect: true });
    }

    function installGlobals() {
        windowRef.stripTextures = stripTextures;
        windowRef.saveAsset = saveAsset;
        windowRef.importModelPaths = importModelPaths;
        windowRef.uiImportFBX = uiImportFBX;
        windowRef.uiImportGLB = uiImportGLB;
        windowRef.uiImportTexture = uiImportTexture;
        windowRef.uiReimportAsset = uiReimportAsset;
    }

    const controller = {
        stripTextures,
        saveAsset,
        importModelPaths,
        uiImportFBX,
        uiImportGLB,
        uiImportTexture,
        uiReimportAsset,
        installGlobals
    };

    installGlobals();
    windowRef.__projectImportController = controller;
    setEditorContextValue('projectImportController', controller);
    return controller;
}


