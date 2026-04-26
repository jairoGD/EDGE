import { setEditorContextValue } from '../app/EditorContext.js?v=1';

import {
    DEFAULT_PROJECT_ASSET_CATEGORY,
    getAssetProjectRoot,
    getContainingProjectAssetCategory,
    getProjectAssetCategoryLabel,
    getProjectAssetCategoryPath,
    splitCompatibleAssetPaths,
    isInsideProjectAssetCategory,
    isRequiredProjectRootFolder
} from './AssetProtectedFolders.js?v=4';

export function createAssetDirectoryController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;

    if (!windowRef || !documentRef) return null;

    function sanitizePath(value) {
        let normalized = String(value || '').replace(/\\/g, '/');
        normalized = normalized.replace(/\/+/g, '/');
        if (/^[A-Za-z]:\/$/.test(normalized)) return normalized;
        return normalized.replace(/\/+$/g, '');
    }

    const normalizePath = (...args) => {
        if (typeof options.normalizePath === 'function') return sanitizePath(options.normalizePath(...args));
        if (typeof windowRef.normalizePath === 'function') return sanitizePath(windowRef.normalizePath(...args));
        return sanitizePath(args[0]);
    };

    const getProjectRoot = () => (typeof options.getProjectRoot === 'function' ? options.getProjectRoot() : windowRef.projectRoot);
    const getSelectedFilePaths = () => (typeof options.getSelectedFilePaths === 'function' ? options.getSelectedFilePaths() : []);
    const getClipboard = () => (typeof options.getClipboard === 'function' ? options.getClipboard() : null);

    const selectFile = (...args) => {
        if (typeof options.selectFile === 'function') return options.selectFile(...args);
        if (typeof windowRef.selectFile === 'function') return windowRef.selectFile(...args);
        return undefined;
    };

    const refreshAssetSidebar = (...args) => {
        if (typeof options.refreshAssetSidebar === 'function') return options.refreshAssetSidebar(...args);
        if (typeof windowRef.refreshAssetSidebar === 'function') return windowRef.refreshAssetSidebar(...args);
        return undefined;
    };
    const showToast = (...args) => {
        if (typeof options.showToast === 'function') return options.showToast(...args);
        if (typeof windowRef.showToast === 'function') return windowRef.showToast(...args);
        return undefined;
    };

    function isAssetBrowserHidden(name, path, isDir) {
        const rawName = String(name || '').trim();
        const fromPath = String(path || '').replace(/\\/g, '/').split('/').pop().trim();
        const normalizedName = (rawName || fromPath).toLowerCase();

        if (normalizedName) {
            if (normalizedName.startsWith('.')) return true;
            if (normalizedName === '.project.gui') return true;
            if (normalizedName === 'projectdata.vv') return true;
            if (normalizedName === 'gamecontroller.json') return true;
            if (isDir && ['node_modules', '.git', 'engine', '.gemini'].includes(normalizedName)) return true;
        }

        if (typeof options.isAssetBrowserHidden === 'function') {
            const result = options.isAssetBrowserHidden(name, path, isDir);
            if (typeof result === 'boolean') return result;
        }
        if (typeof windowRef.isAssetBrowserHidden === 'function') return windowRef.isAssetBrowserHidden(name, path, isDir);
        return false;
    }

    function uiIcon(name) {
        if (typeof options.uiIcon === 'function') return options.uiIcon(name);
        if (typeof windowRef.uiIcon === 'function') return windowRef.uiIcon(name);
        return '';
    }

    function openContextMenu(event, items) {
        if (typeof options.showContextMenu === 'function') return options.showContextMenu(event, items);
        if (typeof windowRef.showContextMenu === 'function') return windowRef.showContextMenu(event, items);
        return undefined;
    }

    function openScene(path) {
        if (typeof options.loadScene === 'function') return options.loadScene(path);
        if (typeof windowRef.loadScene === 'function') return windowRef.loadScene(path);
        return undefined;
    }

    const TEXTURE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'tga', 'svg', 'avif']);
    const AUDIO_EXTENSIONS = new Set(['wav', 'mp3', 'ogg', 'm4a', 'aac', 'flac', 'opus', 'weba', 'webm']);
    const MODEL_SOURCE_EXTENSIONS = new Set(['fbx', 'glb', 'gltf']);
    const THREERef = options.THREE || windowRef.THREE || globalThis.THREE;
    const MATERIAL_PREVIEW_CACHE = new Map();
    const MATERIAL_PREVIEW_REVALIDATE_MS = 45000;
    const MATERIAL_PREVIEW_RENDER_SIZE = 96;
    const MATERIAL_PREVIEW_RENDER_QUEUE = [];
    let materialPreviewRenderQueueBusy = false;
    let materialPreviewRendererState = null;
    let materialPreviewRefreshTimeout = null;
    let materialPreviewLifecycleInstalled = false;
    const pendingPreviewInvalidation = new Set();

    function getAssetFilePreviewUrl(pathValue) {
        const normalizedPath = String(pathValue || '').replace(/\\/g, '/');
        if (!normalizedPath) return '';
        const isAbsolute = /^[A-Za-z]:\//.test(normalizedPath);
        const absolutePath = isAbsolute
            ? normalizedPath
            : (windowRef.engineRef && typeof windowRef.engineRef.absolutizePath === 'function'
                ? windowRef.engineRef.absolutizePath(normalizedPath)
                : normalizedPath);
        return `/fs/read?path=${encodeURIComponent(absolutePath)}`;
    }

    function colorNumberToHex(value) {
        const numeric = Number(value);
        if (!Number.isFinite(numeric)) return '#bdbdbd';
        const clamped = Math.max(0, Math.min(0xffffff, Math.floor(numeric)));
        return '#' + clamped.toString(16).padStart(6, '0');
    }

    function normalizeHexColor(value) {
        if (typeof value !== 'string') return null;
        const trimmed = value.trim();
        if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
        if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
            const r = trimmed[1];
            const g = trimmed[2];
            const b = trimmed[3];
            return `#${r}${r}${g}${g}${b}${b}`.toLowerCase();
        }
        return null;
    }

    function parseHexColor(hex) {
        const normalized = normalizeHexColor(hex);
        if (!normalized) return null;
        return {
            r: parseInt(normalized.slice(1, 3), 16),
            g: parseInt(normalized.slice(3, 5), 16),
            b: parseInt(normalized.slice(5, 7), 16)
        };
    }

    function adjustHexColor(hex, amount = 0) {
        const rgb = parseHexColor(hex);
        if (!rgb) return '#bdbdbd';
        const factor = Number.isFinite(amount) ? amount : 0;
        const transformChannel = (channel) => {
            const target = factor >= 0 ? 255 : 0;
            const mixed = channel + ((target - channel) * Math.abs(factor));
            return Math.max(0, Math.min(255, Math.round(mixed)));
        };
        const r = transformChannel(rgb.r).toString(16).padStart(2, '0');
        const g = transformChannel(rgb.g).toString(16).padStart(2, '0');
        const b = transformChannel(rgb.b).toString(16).padStart(2, '0');
        return `#${r}${g}${b}`;
    }

    function extractMaterialPreviewColor(materialData) {
        if (!materialData || typeof materialData !== 'object') return '#bdbdbd';

        const primary = materialData.color;
        if (typeof primary === 'number') return colorNumberToHex(primary);
        if (typeof primary === 'string') {
            const normalized = normalizeHexColor(primary);
            if (normalized) return normalized;
        }

        const userData = materialData.userData && typeof materialData.userData === 'object'
            ? materialData.userData
            : null;
        if (userData) {
            if (typeof userData.color === 'number') return colorNumberToHex(userData.color);
            if (typeof userData.color === 'string') {
                const normalized = normalizeHexColor(userData.color);
                if (normalized) return normalized;
            }
        }

        return '#bdbdbd';
    }

    function normalizeMaterialAssetPath(pathValue) {
        const normalized = String(pathValue || '').trim().replace(/\\/g, '/');
        if (!normalized) return '';
        return normalized;
    }

    function isTextureLayerFolderNode(node) {
        if (!node || typeof node !== 'object') return false;
        if (node.isFolder === true) return true;
        if (typeof node.type === 'string' && node.type.toLowerCase() === 'folder') return true;
        return Array.isArray(node.children);
    }

    function flattenTextureLayerNodes(nodes, out = []) {
        if (!Array.isArray(nodes)) return out;
        nodes.forEach((node) => {
            if (!node || typeof node !== 'object') return;
            out.push(node);
            if (Array.isArray(node.children) && node.children.length > 0) {
                flattenTextureLayerNodes(node.children, out);
            }
        });
        return out;
    }

    function extractMaterialPreviewTexturePath(materialData) {
        if (!materialData || typeof materialData !== 'object') return '';

        const layerTree = Array.isArray(materialData.textureLayerTree)
            ? materialData.textureLayerTree
            : (Array.isArray(materialData.textureLayers)
                ? materialData.textureLayers
                : (materialData.userData && Array.isArray(materialData.userData.textureLayers)
                    ? materialData.userData.textureLayers
                    : []));

        const flatLayers = flattenTextureLayerNodes(layerTree, []);
        for (let index = 0; index < flatLayers.length; index += 1) {
            const layer = flatLayers[index];
            if (!layer || isTextureLayerFolderNode(layer)) continue;
            const layerPath = normalizeMaterialAssetPath(layer.path || layer.texturePath || '');
            if (layerPath) return layerPath;
        }

        const fallbackMap = normalizeMaterialAssetPath(materialData.map || '');
        if (fallbackMap) return fallbackMap;
        const emissiveMap = normalizeMaterialAssetPath(materialData.emissiveMap || '');
        if (emissiveMap) return emissiveMap;
        return '';
    }

    function buildMaterialPreviewData(materialData) {
        const color = extractMaterialPreviewColor(materialData);
        const texturePath = extractMaterialPreviewTexturePath(materialData);
        const textureUrl = texturePath ? getAssetFilePreviewUrl(texturePath) : '';
        return {
            color,
            texturePath,
            textureUrl,
            thumbnailUrl: ''
        };
    }

    function hashTextFNV1a(value) {
        const input = String(value || '');
        let hash = 2166136261;
        for (let index = 0; index < input.length; index += 1) {
            hash ^= input.charCodeAt(index);
            hash = Math.imul(hash, 16777619);
        }
        return (hash >>> 0).toString(16).padStart(8, '0');
    }

    function serializePreviewValue(value) {
        try {
            return JSON.stringify(value);
        } catch (_error) {
            return String(value);
        }
    }

    function getLiveMaterialFromCache(filePath) {
        const engine = windowRef.engineRef;
        if (!engine || !engine.materialCache) return null;
        const normalizedPath = normalizePath(filePath || '');
        if (!normalizedPath) return null;
        const absolutePath = typeof engine.absolutizePath === 'function'
            ? normalizePath(engine.absolutizePath(normalizedPath))
            : normalizedPath;
        return engine.materialCache.get(absolutePath) || engine.materialCache.get(normalizedPath) || null;
    }

    function getLiveMaterialRuntimeSignature(filePath, materialRef = null) {
        const material = materialRef || getLiveMaterialFromCache(filePath);
        if (!material) return '';

        const userData = (material.userData && typeof material.userData === 'object') ? material.userData : {};
        const layerUniforms = userData.layerUniforms && typeof userData.layerUniforms === 'object'
            ? userData.layerUniforms
            : null;
        const runtimeLayerTextures = layerUniforms && layerUniforms.uLayers && Array.isArray(layerUniforms.uLayers.value)
            ? layerUniforms.uLayers.value
            : [];
        const runtimeLayerTextureKey = runtimeLayerTextures.map((tex, index) => {
            if (!tex) return `none:${index}`;
            const image = tex.image && typeof tex.image === 'object' ? tex.image : null;
            const source = image ? (image.currentSrc || image.src || image.data?.src || '') : '';
            return tex.uuid || source || `tex:${index}`;
        }).join('|');

        return hashTextFNV1a(serializePreviewValue({
            type: material.type || '',
            color: material.color && typeof material.color.getHexString === 'function' ? material.color.getHexString() : '',
            emissive: material.emissive && typeof material.emissive.getHexString === 'function' ? material.emissive.getHexString() : '',
            roughness: Number(material.roughness),
            metalness: Number(material.metalness),
            opacity: Number(material.opacity),
            transparent: !!material.transparent,
            map: material.map && material.map.uuid ? material.map.uuid : '',
            emissiveMap: material.emissiveMap && material.emissiveMap.uuid ? material.emissiveMap.uuid : '',
            layerMode: userData.layerTransparencyMode ? String(userData.layerTransparencyMode) : '',
            layerVersion: Number(userData._layerVersion),
            previewVersion: Number(userData._materialPreviewVersion),
            unsaved: !!material._unsaved,
            runtimeLayerTextureKey
        }));
    }

    function enqueueMaterialPreviewRender(task) {
        return new Promise((resolve) => {
            MATERIAL_PREVIEW_RENDER_QUEUE.push(async () => {
                try {
                    const result = await task();
                    resolve(result);
                } catch (_error) {
                    resolve('');
                }
            });
            processMaterialPreviewRenderQueue();
        });
    }

    async function processMaterialPreviewRenderQueue() {
        if (materialPreviewRenderQueueBusy) return;
        materialPreviewRenderQueueBusy = true;
        try {
            while (MATERIAL_PREVIEW_RENDER_QUEUE.length > 0) {
                const task = MATERIAL_PREVIEW_RENDER_QUEUE.shift();
                if (typeof task === 'function') {
                    await task();
                }
                await new Promise((resolve) => windowRef.setTimeout(resolve, 0));
            }
        } finally {
            materialPreviewRenderQueueBusy = false;
        }
    }

    function getMaterialPreviewRendererState() {
        if (materialPreviewRendererState) return materialPreviewRendererState;
        if (!THREERef || !documentRef) return null;
        if (typeof THREERef.WebGLRenderer !== 'function') return null;

        try {
            const canvas = documentRef.createElement('canvas');
            canvas.width = MATERIAL_PREVIEW_RENDER_SIZE;
            canvas.height = MATERIAL_PREVIEW_RENDER_SIZE;

            const renderer = new THREERef.WebGLRenderer({
                canvas,
                alpha: true,
                antialias: true,
                preserveDrawingBuffer: true,
                powerPreference: 'low-power'
            });
            renderer.setPixelRatio(1);
            renderer.setSize(MATERIAL_PREVIEW_RENDER_SIZE, MATERIAL_PREVIEW_RENDER_SIZE, false);
            if ('outputColorSpace' in renderer && THREERef.SRGBColorSpace !== undefined) {
                renderer.outputColorSpace = THREERef.SRGBColorSpace;
            } else if ('outputEncoding' in renderer && THREERef.sRGBEncoding !== undefined) {
                renderer.outputEncoding = THREERef.sRGBEncoding;
            }
            renderer.shadowMap.enabled = false;

            const scene = new THREERef.Scene();
            const camera = new THREERef.PerspectiveCamera(24, 1, 0.1, 10);
            camera.position.set(0, 0, 2.35);

            const ambientLight = new THREERef.AmbientLight(0xffffff, 0.56);
            const keyLight = new THREERef.DirectionalLight(0xffffff, 1.18);
            keyLight.position.set(1.25, 1.4, 2.1);
            const rimLight = new THREERef.DirectionalLight(0xffffff, 0.42);
            rimLight.position.set(-1.5, -0.6, 1.4);
            scene.add(ambientLight, keyLight, rimLight);

            const geometry = new THREERef.SphereGeometry(0.75, 56, 44);
            const fallbackMaterial = new THREERef.MeshStandardMaterial({
                color: 0xbdbdbd,
                roughness: 0.45,
                metalness: 0.04
            });
            const mesh = new THREERef.Mesh(geometry, fallbackMaterial);
            mesh.rotation.set(-0.27, 0.68, 0);
            scene.add(mesh);

            materialPreviewRendererState = {
                renderer,
                canvas,
                scene,
                camera,
                mesh,
                fallbackMaterial
            };
            return materialPreviewRendererState;
        } catch (error) {
            console.warn('[AssetBrowser] Material preview renderer unavailable:', error);
            materialPreviewRendererState = null;
            return null;
        }
    }

    async function loadMaterialForPreview(filePath, options = {}) {
        const engine = windowRef.engineRef;
        if (!engine || typeof engine.loadMaterial !== 'function') return null;

        const normalizedPath = normalizePath(filePath || '');
        if (!normalizedPath) return null;
        const absolutePath = typeof engine.absolutizePath === 'function'
            ? normalizePath(engine.absolutizePath(normalizedPath))
            : normalizedPath;

        const forceReload = !!(options && options.forceReload);
        if (forceReload && engine.materialCache && typeof engine.materialCache.delete === 'function') {
            engine.materialCache.delete(absolutePath);
            engine.materialCache.delete(normalizedPath);
        }

        try {
            return await engine.loadMaterial(absolutePath);
        } catch (_error) {
            return null;
        }
    }

    async function renderMaterialPreviewThumbnail(materialRef) {
        const sourceMaterial = materialRef || null;
        if (!sourceMaterial) return '';

        return enqueueMaterialPreviewRender(async () => {
            const state = getMaterialPreviewRendererState();
            if (!state) return '';

            const previewMaterial = sourceMaterial;
            if (!previewMaterial) return '';

            const previousMaterial = state.mesh.material;
            const previousSide = previewMaterial.side;
            const previousNeedsUpdate = previewMaterial.needsUpdate;
            try {
                state.mesh.material = previewMaterial;
                if (previewMaterial.side !== undefined) {
                    previewMaterial.side = (THREERef && THREERef.FrontSide !== undefined) ? THREERef.FrontSide : 0;
                }
                if (previewMaterial.needsUpdate !== undefined) previewMaterial.needsUpdate = true;
                state.renderer.render(state.scene, state.camera);
                return state.canvas.toDataURL('image/png');
            } catch (_error) {
                return '';
            } finally {
                state.mesh.material = previousMaterial || state.fallbackMaterial;
                if (previewMaterial.side !== undefined) previewMaterial.side = previousSide;
                if (previewMaterial.needsUpdate !== undefined) previewMaterial.needsUpdate = previousNeedsUpdate;
            }
        });
    }

    function applyPreviewToSphereElement(sphere, previewData) {
        if (!sphere) return;
        const base = normalizeHexColor(previewData && previewData.color) || '#bdbdbd';
        sphere.style.setProperty('--mat-color-base', base);
        sphere.style.setProperty('--mat-color-light', adjustHexColor(base, 0.38));
        sphere.style.setProperty('--mat-color-dark', adjustHexColor(base, -0.42));
        const thumbnailUrl = previewData && previewData.thumbnailUrl ? String(previewData.thumbnailUrl) : '';
        const textureUrl = previewData && previewData.textureUrl ? String(previewData.textureUrl) : '';
        const previewUrl = thumbnailUrl || textureUrl;
        sphere.style.setProperty('--mat-preview-image', previewUrl ? `url("${previewUrl}")` : 'none');
    }

    async function resolveMaterialPreview(filePath, options = {}) {
        const normalizedPath = normalizePath(filePath || '');
        if (!normalizedPath) {
            return {
                color: '#bdbdbd',
                texturePath: '',
                textureUrl: '',
                thumbnailUrl: ''
            };
        }

        const now = Date.now();
        const forceRefresh = !!(options && options.force);
        const liveMaterial = getLiveMaterialFromCache(normalizedPath);
        const runtimeSignature = getLiveMaterialRuntimeSignature(normalizedPath, liveMaterial);
        const cached = MATERIAL_PREVIEW_CACHE.get(normalizedPath);
        const cacheIsFresh = !!(cached && cached.ready && (now - Number(cached.checkedAt || 0) < MATERIAL_PREVIEW_REVALIDATE_MS));
        const cacheRuntimeMatches = !!(cached && cached.ready && String(cached.runtimeSignature || '') === String(runtimeSignature || ''));
        if (!forceRefresh && cached && cached.ready && cacheIsFresh && cacheRuntimeMatches) return cached.preview;
        if (cached && cached.promise) return cached.promise;

        const promise = (async () => {
            let sourceSignature = '';
            let parsed = null;
            try {
                const response = await windowRef.fetch(getAssetFilePreviewUrl(normalizedPath));
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                const text = await response.text();
                sourceSignature = hashTextFNV1a(text);
                parsed = JSON.parse(text);

                const previous = MATERIAL_PREVIEW_CACHE.get(normalizedPath);
                const previousReady = previous && previous.ready ? previous : null;
                const sourceChanged = !!(previousReady && previousReady.sourceSignature && previousReady.sourceSignature !== sourceSignature);
                const runtimeChanged = !!(previousReady && previousReady.runtimeSignature && previousReady.runtimeSignature !== runtimeSignature);

                const basePreview = buildMaterialPreviewData(parsed);
                let previewMaterial = liveMaterial;
                if (!previewMaterial || sourceChanged) {
                    previewMaterial = await loadMaterialForPreview(normalizedPath, { forceReload: sourceChanged });
                }

                const thumbnailUrl = previewMaterial ? await renderMaterialPreviewThumbnail(previewMaterial) : '';
                const preview = {
                    ...basePreview,
                    thumbnailUrl: thumbnailUrl || (previousReady && previousReady.preview ? previousReady.preview.thumbnailUrl || '' : '')
                };

                MATERIAL_PREVIEW_CACHE.set(normalizedPath, {
                    ready: true,
                    checkedAt: Date.now(),
                    sourceSignature,
                    runtimeSignature: runtimeSignature || '',
                    changed: sourceChanged || runtimeChanged,
                    preview
                });
                return preview;
            } catch (_error) {
                const fallback = {
                    color: '#bdbdbd',
                    texturePath: '',
                    textureUrl: '',
                    thumbnailUrl: ''
                };
                MATERIAL_PREVIEW_CACHE.set(normalizedPath, {
                    ready: true,
                    checkedAt: Date.now(),
                    sourceSignature: sourceSignature || '',
                    runtimeSignature: runtimeSignature || '',
                    preview: fallback
                });
                return fallback;
            }
        })();

        MATERIAL_PREVIEW_CACHE.set(normalizedPath, { ready: false, promise });
        return promise;
    }

    function getVisibleMaterialPreviewTargets() {
        const content = documentRef.getElementById('browser-content');
        if (!content) return [];
        const items = Array.from(content.querySelectorAll('.file-item[data-path]'));
        return items.filter((item) => {
            const pathValue = String(item.dataset.path || '').toLowerCase();
            return pathValue.endsWith('.mat') && !!item.querySelector('.file-material-sphere');
        });
    }

    function refreshVisibleMaterialPreviews(options = {}) {
        const force = !!(options && options.force);
        const targets = getVisibleMaterialPreviewTargets();
        if (!targets.length) return;

        targets.forEach((target) => {
            if (!target) return;
            const pathValue = normalizePath(target.dataset.path || '');
            const sphere = target.querySelector('.file-material-sphere');
            if (!pathValue || !sphere) return;

            const forceForPath = force || pendingPreviewInvalidation.has(pathValue);
            resolveMaterialPreview(pathValue, forceForPath ? { force: true } : {}).then((previewData) => {
                if (!sphere.isConnected) return;
                pendingPreviewInvalidation.delete(pathValue);
                applyPreviewToSphereElement(sphere, previewData);
            });
        });
    }

    function scheduleVisibleMaterialPreviewRefresh(options = {}) {
        const force = !!(options && options.force);
        const delayMs = Math.max(0, Number(options && options.delayMs) || 120);
        if (force && materialPreviewRefreshTimeout && typeof windowRef.clearTimeout === 'function') {
            windowRef.clearTimeout(materialPreviewRefreshTimeout);
            materialPreviewRefreshTimeout = null;
        }
        if (materialPreviewRefreshTimeout || typeof windowRef.setTimeout !== 'function') return;
        materialPreviewRefreshTimeout = windowRef.setTimeout(() => {
            materialPreviewRefreshTimeout = null;
            refreshVisibleMaterialPreviews({ force });
        }, delayMs);
    }

    function installMaterialPreviewLifecycleHooks() {
        if (materialPreviewLifecycleInstalled) return;
        materialPreviewLifecycleInstalled = true;

        if (typeof windowRef.addEventListener === 'function') {
            windowRef.addEventListener('focus', () => {
                scheduleVisibleMaterialPreviewRefresh({ force: false, delayMs: 80 });
            });
            windowRef.addEventListener('asset-material-preview-invalidate', (event) => {
                const detail = event && event.detail && typeof event.detail === 'object' ? event.detail : {};
                const normalizedPath = normalizePath(detail.path || '');
                if (normalizedPath) pendingPreviewInvalidation.add(normalizedPath);
                scheduleVisibleMaterialPreviewRefresh({
                    force: !!detail.force,
                    delayMs: Number(detail.delayMs) || 80
                });
            });
        }

        if (typeof documentRef.addEventListener === 'function') {
            documentRef.addEventListener('visibilitychange', () => {
                if (documentRef.visibilityState !== 'visible') return;
                scheduleVisibleMaterialPreviewRefresh({ force: false, delayMs: 80 });
            });
        }
    }

    function invalidateMaterialPreview(filePath, options = {}) {
        const normalizedPath = normalizePath(filePath || '');
        if (!normalizedPath) return;
        MATERIAL_PREVIEW_CACHE.delete(normalizedPath);
        pendingPreviewInvalidation.add(normalizedPath);
        if (options && options.refreshVisible) {
            scheduleVisibleMaterialPreviewRefresh({
                force: true,
                delayMs: Number(options.delayMs) || 80
            });
        }
    }

    function applyMaterialSpherePreview(item, filePath) {
        if (!item) return;
        const sphere = item.querySelector('.file-material-sphere');
        if (!sphere) return;
        installMaterialPreviewLifecycleHooks();

        const normalizedPath = normalizePath(filePath || '');

        const cached = MATERIAL_PREVIEW_CACHE.get(normalizedPath);
        if (cached && cached.ready) {
            applyPreviewToSphereElement(sphere, cached.preview);
            // Revalidate asynchronously for smart, on-demand updates.
            resolveMaterialPreview(normalizedPath).then((previewData) => {
                if (!sphere.isConnected) return;
                applyPreviewToSphereElement(sphere, previewData);
            });
            return;
        }

        resolveMaterialPreview(normalizedPath).then((previewData) => {
            if (!sphere.isConnected) return;
            applyPreviewToSphereElement(sphere, previewData);
        });
    }

    const ASSET_VIEW_MODES = ['large', 'medium', 'list'];
    const ASSET_VIEW_MODE_STORAGE_KEY = 'EDGE_asset_browser_view_mode';
    const ASSET_SEARCH_SCOPE_STORAGE_KEY = 'EDGE_asset_browser_search_current_category_only';
    const ASSET_VIEW_MODE_META = {
        large: {
            icon: 'engine/editor/ui/icons/gridA.svg',
            label: 'Large grid'
        },
        medium: {
            icon: 'engine/editor/ui/icons/gridB.svg',
            label: 'Medium grid'
        },
        list: {
            icon: 'engine/editor/ui/icons/list.svg',
            label: 'List view'
        }
    };

    function sanitizeAssetViewMode(mode) {
        const normalized = String(mode || '').trim().toLowerCase();
        return ASSET_VIEW_MODES.includes(normalized) ? normalized : 'large';
    }

    function getAssetViewModeMeta(mode) {
        const normalized = sanitizeAssetViewMode(mode);
        return ASSET_VIEW_MODE_META[normalized] || ASSET_VIEW_MODE_META.large;
    }

    function getNextAssetViewMode(mode) {
        const normalized = sanitizeAssetViewMode(mode);
        const currentIndex = ASSET_VIEW_MODES.indexOf(normalized);
        if (currentIndex < 0) return 'large';
        return ASSET_VIEW_MODES[(currentIndex + 1) % ASSET_VIEW_MODES.length];
    }

    let currentAssetViewMode = (() => {
        const fromWindow = sanitizeAssetViewMode(windowRef.__assetBrowserViewMode);
        if (fromWindow !== 'large' || windowRef.__assetBrowserViewMode) return fromWindow;
        try {
            return sanitizeAssetViewMode(windowRef.localStorage?.getItem(ASSET_VIEW_MODE_STORAGE_KEY));
        } catch (_error) {
            return 'large';
        }
    })();
    windowRef.__assetBrowserViewMode = currentAssetViewMode;

    function sanitizeAssetSearchScope(value) {
        return value !== false;
    }

    let currentAssetSearchCurrentCategoryOnly = (() => {
        if (typeof windowRef.__assetBrowserSearchCurrentCategoryOnly === 'boolean') {
            return sanitizeAssetSearchScope(windowRef.__assetBrowserSearchCurrentCategoryOnly);
        }
        try {
            const stored = windowRef.localStorage?.getItem(ASSET_SEARCH_SCOPE_STORAGE_KEY);
            if (stored === '0') return false;
            if (stored === '1') return true;
        } catch (_error) {
            // ignored
        }
        return true;
    })();
    windowRef.__assetBrowserSearchCurrentCategoryOnly = currentAssetSearchCurrentCategoryOnly;

    function applyAssetBrowserViewMode(contentDiv = null) {
        const browserContent = contentDiv || documentRef.getElementById('browser-content');
        if (!browserContent) return;
        const normalized = sanitizeAssetViewMode(currentAssetViewMode);
        browserContent.classList.remove('asset-view-large', 'asset-view-medium', 'asset-view-list');
        browserContent.classList.add(`asset-view-${normalized}`);
        browserContent.dataset.viewMode = normalized;
    }

    function updateAssetBrowserViewButton() {
        const button = documentRef.getElementById('browser-view-cycle-btn');
        if (!button) return;
        const normalized = sanitizeAssetViewMode(currentAssetViewMode);
        const meta = getAssetViewModeMeta(normalized);
        button.dataset.mode = normalized;
        button.title = `Asset view: ${meta.label} (click to switch)`;
        button.setAttribute('aria-label', `Asset view: ${meta.label}`);
        const icon = button.querySelector('.browser-view-icon');
        if (icon) {
            icon.style.setProperty('--asset-view-icon', `url('${meta.icon}')`);
        }
    }

    function updateAssetBrowserSearchScopeButton() {
        const toggle = documentRef.getElementById('browser-search-scope-toggle');
        if (!toggle) return;
        const toggleWrap = documentRef.getElementById('browser-search-scope-toggle-wrap');
        const icon = documentRef.getElementById('browser-search-scope-icon');
        const checked = sanitizeAssetSearchScope(currentAssetSearchCurrentCategoryOnly);

        toggle.checked = checked;
        toggle.title = checked ? 'Search only current category' : 'Search all project assets';
        toggle.setAttribute('aria-label', checked ? 'Search only current category' : 'Search all project assets');
        if (toggleWrap) {
            toggleWrap.title = checked ? 'Search only current category' : 'Search all project assets';
            toggleWrap.style.background = checked ? '#1b1b1c' : 'var(--editor-input-bg)';
            toggleWrap.style.borderColor = checked ? '#444' : 'var(--editor-border-strong)';
        }
        if (icon) {
            icon.style.background = checked ? 'var(--editor-text-muted)' : 'var(--editor-text-soft)';
            icon.style.opacity = checked ? '1' : '0.72';
        }
    }

    function setAssetBrowserViewMode(mode) {
        const normalized = sanitizeAssetViewMode(mode);
        currentAssetViewMode = normalized;
        windowRef.__assetBrowserViewMode = normalized;
        try {
            if (windowRef.localStorage) {
                windowRef.localStorage.setItem(ASSET_VIEW_MODE_STORAGE_KEY, normalized);
            }
        } catch (_error) {
            // ignored
        }

        applyAssetBrowserViewMode();
        updateAssetBrowserViewButton();
    }

    function cycleAssetBrowserViewMode() {
        const nextMode = getNextAssetViewMode(currentAssetViewMode);
        setAssetBrowserViewMode(nextMode);
    }

    function setAssetBrowserSearchCurrentCategoryOnly(value, options = {}) {
        const normalized = sanitizeAssetSearchScope(value);
        currentAssetSearchCurrentCategoryOnly = normalized;
        windowRef.__assetBrowserSearchCurrentCategoryOnly = normalized;
        try {
            if (windowRef.localStorage) {
                windowRef.localStorage.setItem(ASSET_SEARCH_SCOPE_STORAGE_KEY, normalized ? '1' : '0');
            }
        } catch (_error) {
            // ignored
        }

        updateAssetBrowserSearchScopeButton();
        const shouldRefreshSearch = options && options.refreshSearch !== false;
        if (shouldRefreshSearch && typeof windowRef.filterAssetBrowserFiles === 'function') {
            const input = documentRef.getElementById('browser-search-input');
            if (input && String(input.value || '').trim().length > 0) {
                windowRef.filterAssetBrowserFiles(input.value);
            }
        }
    }

    function getAssetBrowserSearchCurrentCategoryOnly() {
        return sanitizeAssetSearchScope(currentAssetSearchCurrentCategoryOnly);
    }

    function escapePathForOnClick(pathValue) {
        return String(pathValue || '').replace(/\\/g, '/').replace(/'/g, "\\'");
    }

    function escapeHtmlAttribute(value) {
        return String(value || '')
            .replace(/&/g, '&amp;')
            .replace(/"/g, '&quot;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }

    function isAbsoluteFsPath(pathValue) {
        const normalized = normalizePath(pathValue || '');
        return /^[A-Za-z]:\//.test(normalized) || normalized.startsWith('//') || normalized.startsWith('/');
    }

    function resolveAssetPathSegments(pathValue) {
        const normalized = normalizePath(pathValue || '');
        if (!normalized) return normalized;

        const hasDrive = /^[A-Za-z]:/.test(normalized);
        const drivePrefix = hasDrive ? normalized.slice(0, 2) : '';
        const withoutDrive = hasDrive ? normalized.slice(2) : normalized;
        const hasLeadingSlash = withoutDrive.startsWith('/');
        const parts = withoutDrive.split('/').filter((part) => part.length > 0);
        const resolvedParts = [];

        for (const part of parts) {
            if (part === '.') continue;
            if (part === '..') {
                if (resolvedParts.length > 0) resolvedParts.pop();
                continue;
            }
            resolvedParts.push(part);
        }

        const rebuiltPath = resolvedParts.join('/');
        if (drivePrefix) {
            return `${drivePrefix}/${rebuiltPath}`.replace(/\/+$/g, '');
        }
        if (hasLeadingSlash) {
            return `/${rebuiltPath}`.replace(/\/+$/g, '') || '/';
        }
        return rebuiltPath.replace(/\/+$/g, '');
    }

    function getDefaultAssetCategoryPath(projectRoot = getProjectRoot()) {
        return getProjectAssetCategoryPath(projectRoot, DEFAULT_PROJECT_ASSET_CATEGORY);
    }

    function normalizeAssetCategoryName(categoryName) {
        const normalizedCategory = String(categoryName || '').trim().toLowerCase();
        return getProjectAssetCategoryPath(getProjectRoot(), normalizedCategory) ? normalizedCategory : '';
    }

    function getCategoryCreateActionInfo(categoryName, targetPath) {
        const normalizedCategory = String(categoryName || '').trim().toLowerCase();
        const escapedTargetPath = escapePathForOnClick(targetPath);
        const actionMap = {
            materials: {
                label: 'New Material',
                action: `window.uiAddMaterial && window.uiAddMaterial('${escapedTargetPath}')`
            },
            scenes: {
                label: 'New Scene',
                action: `window.uiAddScene && window.uiAddScene('${escapedTargetPath}')`
            },
            logics: {
                label: 'New Logic',
                action: `window.uiAddLogic && window.uiAddLogic('${escapedTargetPath}')`
            },
            scripts: {
                label: 'New Script',
                action: `window.uiAddScriptAsset && window.uiAddScriptAsset('${escapedTargetPath}')`
            },
            others: {
                label: 'New Database',
                action: `window.uiAddDatabase && window.uiAddDatabase('${escapedTargetPath}')`
            }
        };
        return actionMap[normalizedCategory] || null;
    }

    function getCategoryCreateMenuItems(categoryName, targetPath) {
        const normalizedCategory = String(categoryName || '').trim().toLowerCase();
        const menuItems = [
            { label: 'New Folder', action: () => windowRef.uiCreateFolder && windowRef.uiCreateFolder(targetPath) }
        ];

        if (normalizedCategory === 'materials') {
            menuItems.push({ label: 'New Material', action: () => windowRef.uiAddMaterial && windowRef.uiAddMaterial(targetPath) });
        } else if (normalizedCategory === 'scenes') {
            menuItems.push({ label: 'New Scene', action: () => windowRef.uiAddScene && windowRef.uiAddScene(targetPath) });
        } else if (normalizedCategory === 'logics') {
            menuItems.push({ label: 'New Logic', action: () => windowRef.uiAddLogic && windowRef.uiAddLogic(targetPath) });
        } else if (normalizedCategory === 'scripts') {
            menuItems.push({ label: 'New Script', action: () => windowRef.uiAddScriptAsset && windowRef.uiAddScriptAsset(targetPath) });
        } else if (normalizedCategory === 'others') {
            menuItems.push({ label: 'New Database', action: () => windowRef.uiAddDatabase && windowRef.uiAddDatabase(targetPath) });
        }

        return menuItems;
    }

    function getContextualSearchPlaceholder(categoryName) {
        const categoryLabel = getProjectAssetCategoryLabel(categoryName);
        return `Search ${categoryLabel.toLowerCase()}...`;
    }

    function resolveAssetCategoryForPath(pathValue, fallbackCategory = '') {
        const projectRoot = getProjectRoot();
        const resolvedByPath = getContainingProjectAssetCategory(pathValue, projectRoot);
        if (resolvedByPath) return resolvedByPath;

        const currentPath = documentRef.getElementById('browser-content')?.dataset.currentPath || '';
        const resolvedByCurrentPath = getContainingProjectAssetCategory(currentPath, projectRoot);
        if (resolvedByCurrentPath) return resolvedByCurrentPath;

        const normalizedFallback = String(fallbackCategory || '').trim().toLowerCase();
        return normalizedFallback || DEFAULT_PROJECT_ASSET_CATEGORY;
    }

    function getEmptyStateConfig(categoryName, targetPath) {
        const normalizedCategory = resolveAssetCategoryForPath(targetPath, categoryName);
        const actionInfo = getCategoryCreateActionInfo(normalizedCategory, targetPath);
        const label = getProjectAssetCategoryLabel(normalizedCategory);
        const configs = {
            logics: { message: 'No logics here yet.', hint: 'Create a logic file or add a subfolder to organize your graphs.' },
            actions: { message: 'No actions here yet.', hint: 'Import or move action assets into this library.' },
            materials: { message: 'No materials here yet.', hint: 'Create a material or organize this library with folders.' },
            models: { message: 'No models here yet.', hint: 'Import models into this library to see them here.' },
            others: { message: 'Nothing stored here yet.', hint: 'This library is for uncategorized project assets like databases.' },
            prefabs: { message: 'No prefabs here yet.', hint: 'Create or save prefabs to this library.' },
            scenes: { message: 'No scenes here yet.', hint: 'Create a scene to start building a level.' },
            scripts: { message: 'No scripts here yet.', hint: 'Create a script or organize your scripts with folders.' },
            sounds: { message: 'No sounds here yet.', hint: 'Import sound files into this library.' },
            textures: { message: 'No textures here yet.', hint: 'Import texture files into this library.' }
        };
        return {
            label,
            actionInfo,
            ...(configs[normalizedCategory] || { message: `No assets in ${label.toLowerCase()} yet.`, hint: 'This library is empty.' })
        };
    }

    function renderEmptyState(contentDiv, categoryName, targetPath) {
        if (!contentDiv) return;
        const resolvedCategory = resolveAssetCategoryForPath(targetPath, categoryName);
        const emptyState = getEmptyStateConfig(resolvedCategory, targetPath);
        const hintTitle = emptyState.hint ? escapeHtmlAttribute(emptyState.hint) : '';
        const actionButton = emptyState.actionInfo
            ? `<button type="button" class="gc-btn-small" onclick="${emptyState.actionInfo.action}" style="margin-top:10px;">${emptyState.actionInfo.label}</button>`
            : '';
        contentDiv.innerHTML = `
            <div style="display:flex; align-items:center; justify-content:center; min-height:220px; padding:24px 32px; width:100%; grid-column:1 / -1;">
                <div title="${hintTitle}" style="text-align:center; width:min(560px, 100%); max-width:560px; margin:0 auto; line-height:1.45;">
                    <div style="font-size:14px; color:var(--editor-text); margin-bottom:4px;">${emptyState.message}</div>
                    ${actionButton}
                </div>
            </div>
        `;
    }

    function getDraggedAssetPaths(fallbackPath = '') {
        const dragPaths = Array.isArray(windowRef.__assetDragPaths) ? windowRef.__assetDragPaths.filter(Boolean) : [];
        if (dragPaths.length > 0) return dragPaths;
        return fallbackPath ? [normalizePath(fallbackPath)] : [];
    }

    function canTransferAssetPathsToTarget(paths, targetPath) {
        const projectRoot = getProjectRoot();
        const { compatiblePaths, incompatiblePaths } = splitCompatibleAssetPaths(paths, targetPath, projectRoot);
        return {
            compatiblePaths,
            incompatiblePaths,
            isValid: compatiblePaths.length > 0 && incompatiblePaths.length === 0
        };
    }

    function setDropTargetState(element, state = 'clear') {
        if (!element) return;
        element.classList.remove('drag-over');
        element.style.boxShadow = '';
        element.style.backgroundColor = '';
        if (state === 'valid') {
            element.classList.add('drag-over');
        } else if (state === 'invalid') {
            element.style.boxShadow = 'inset 0 0 0 1px var(--editor-danger)';
            element.style.backgroundColor = 'rgba(160, 44, 44, 0.18)';
        }
    }

    function getFileExtension(fileName) {
        const normalized = String(fileName || '').trim();
        if (!normalized || !normalized.includes('.')) return '';
        return normalized.split('.').pop().toLowerCase();
    }

    function getExternalAssetCategoryFromExtension(ext) {
        if (!ext) return 'others';
        if (TEXTURE_EXTENSIONS.has(ext)) return 'textures';
        if (AUDIO_EXTENSIONS.has(ext)) return 'sounds';
        if (ext === 'js') return 'scripts';
        if (ext === 'logic') return 'logics';
        if (ext === 'mat') return 'materials';
        if (ext === 'scene') return 'scenes';
        if (ext === 'prefab') return 'prefabs';
        if (ext === 'action') return 'actions';
        if (ext === 'model' || MODEL_SOURCE_EXTENSIONS.has(ext)) return 'models';
        return 'others';
    }

    function getExternalAssetCategoryFromMimeType(mimeType) {
        const normalized = String(mimeType || '').trim().toLowerCase();
        if (!normalized) return '';
        if (normalized.startsWith('image/')) return 'textures';
        if (normalized.startsWith('audio/')) return 'sounds';
        if (normalized.includes('javascript')) return 'scripts';
        if (normalized.includes('json')) return 'others';
        return '';
    }

    function dataTransferHasExternalFiles(dataTransfer) {
        if (!dataTransfer) return false;
        if (dataTransfer.files && dataTransfer.files.length > 0) return true;
        const items = Array.from(dataTransfer.items || []);
        if (items.some((item) => String(item?.kind || '').toLowerCase() === 'file')) return true;
        const types = Array.from(dataTransfer.types || []).map((type) => String(type || '').toLowerCase());
        return types.includes('files');
    }

    function decodeFileUriToPath(uriValue) {
        const raw = String(uriValue || '').trim();
        if (!raw || !raw.toLowerCase().startsWith('file://')) return '';
        try {
            const parsed = new URL(raw);
            let pathname = decodeURIComponent(parsed.pathname || '');
            if (/^\/[A-Za-z]:/.test(pathname)) pathname = pathname.slice(1);
            return normalizePath(pathname);
        } catch (_error) {
            return '';
        }
    }

    function extractFileUriPathsFromTransfer(dataTransfer) {
        if (!dataTransfer || typeof dataTransfer.getData !== 'function') return [];
        const rawList = String(dataTransfer.getData('text/uri-list') || '');
        if (!rawList) return [];
        return rawList
            .split(/\r?\n/)
            .map((entry) => entry.trim())
            .filter((entry) => entry && !entry.startsWith('#'))
            .map((entry) => decodeFileUriToPath(entry))
            .filter((entry) => !!entry);
    }

    function getExternalDropEntries(event) {
        const dataTransfer = event && event.dataTransfer ? event.dataTransfer : null;
        if (!dataTransfer) return [];

        const files = Array.from(dataTransfer.files || []);
        const itemFiles = Array.from(dataTransfer.items || [])
            .filter((item) => String(item?.kind || '').toLowerCase() === 'file')
            .map((item) => {
                try {
                    return item.getAsFile ? item.getAsFile() : null;
                } catch (_error) {
                    return null;
                }
            })
            .filter(Boolean);
        const dropFiles = files.length > 0 ? files : itemFiles;
        const uriPaths = extractFileUriPathsFromTransfer(dataTransfer);
        const uriPathsByName = new Map();
        uriPaths.forEach((pathValue) => {
            const baseName = String(pathValue).split('/').pop() || '';
            if (!baseName) return;
            const key = baseName.toLowerCase();
            if (!uriPathsByName.has(key)) uriPathsByName.set(key, []);
            uriPathsByName.get(key).push(pathValue);
        });

        const consumedUriPaths = new Set();
        const entries = dropFiles.map((file) => {
            const name = String(file?.name || '').trim();
            const ext = getFileExtension(name);
            const directPath = normalizePath(file?.path || '');
            let sourcePath = directPath;
            if (!sourcePath && name) {
                const key = name.toLowerCase();
                const queue = uriPathsByName.get(key);
                if (Array.isArray(queue) && queue.length > 0) {
                    sourcePath = normalizePath(queue.shift());
                    if (sourcePath) consumedUriPaths.add(sourcePath);
                }
            }
            const categoryByMime = getExternalAssetCategoryFromMimeType(file?.type || '');
            return {
                name: name || (sourcePath ? String(sourcePath).split('/').pop() : ''),
                ext,
                sourcePath,
                file,
                category: getExternalAssetCategoryFromExtension(ext) || categoryByMime || 'others'
            };
        }).filter((entry) => !!entry.name);

        uriPaths.forEach((pathValue) => {
            const normalizedPath = normalizePath(pathValue);
            if (!normalizedPath || consumedUriPaths.has(normalizedPath)) return;
            const name = normalizedPath.split('/').pop() || '';
            const ext = getFileExtension(name);
            entries.push({
                name,
                ext,
                sourcePath: normalizedPath,
                file: null,
                category: getExternalAssetCategoryFromExtension(ext)
            });
        });

        const deduped = [];
        const seen = new Set();
        entries.forEach((entry) => {
            const key = `${entry.sourcePath || ''}::${entry.name}::${entry.ext}`;
            if (seen.has(key)) return;
            seen.add(key);
            deduped.push(entry);
        });
        return deduped;
    }

    function evaluateExternalDrop(entries, targetPath) {
        const targetCategory = resolveAssetCategoryForPath(targetPath);
        const accepted = [];
        const rejected = [];
        (Array.isArray(entries) ? entries : []).forEach((entry) => {
            if (!entry || !entry.name) return;
            const hasPayload = !!entry.sourcePath || !!entry.file;
            if (!hasPayload) {
                rejected.push(entry);
                return;
            }
            const destinationPath = resolveDropDestinationPath(entry, targetPath);
            const destinationCategory = resolveAssetCategoryForPath(destinationPath);
            accepted.push({
                ...entry,
                destinationPath,
                destinationCategory,
                redirected: destinationCategory !== targetCategory
            });
        });
        return {
            targetCategory,
            accepted,
            rejected,
            hasAnyAcceptable: accepted.length > 0,
            isValid: accepted.length > 0
        };
    }

    function resolveDropDestinationPath(entry, targetPath) {
        const normalizedTargetPath = normalizePath(targetPath || '');
        const projectRoot = getProjectRoot();
        const targetCategory = resolveAssetCategoryForPath(normalizedTargetPath);
        const entryCategory = normalizeAssetCategoryName(String(entry?.category || '').toLowerCase()) || 'others';

        if (entryCategory && entryCategory === targetCategory) return normalizedTargetPath;
        const categoryRoot = getProjectAssetCategoryPath(projectRoot, entryCategory);
        return normalizePath(categoryRoot || normalizedTargetPath);
    }

    async function ensureDirectoryExists(pathValue) {
        const normalizedPath = normalizePath(pathValue || '');
        if (!normalizedPath) return false;
        try {
            const response = await windowRef.fetch('/api/create_folder', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path: normalizedPath })
            });
            return response.ok || response.status === 409;
        } catch (_error) {
            return false;
        }
    }

    function getClipboardApi() {
        return windowRef.navigator && windowRef.navigator.clipboard
            ? windowRef.navigator.clipboard
            : null;
    }

    function getDesktopClipboardReader() {
        const host = windowRef.EDGEHost;
        if (!host || typeof host.readClipboardImagePngDataUrl !== 'function') return null;
        return host.readClipboardImagePngDataUrl;
    }

    function getFirstClipboardImageType(clipboardItem) {
        const types = Array.isArray(clipboardItem?.types) ? clipboardItem.types : [];
        if (types.length === 0) return '';

        const normalized = types.map((type) => String(type || '').toLowerCase());
        const pngIndex = normalized.indexOf('image/png');
        if (pngIndex >= 0) return types[pngIndex];
        const genericIndex = normalized.findIndex((type) => type.startsWith('image/'));
        if (genericIndex >= 0) return types[genericIndex];
        return '';
    }

    async function dataUrlToBlob(dataUrl) {
        const value = String(dataUrl || '').trim();
        if (!value.startsWith('data:')) return null;
        try {
            const response = await windowRef.fetch(value);
            if (!response.ok) return null;
            return await response.blob();
        } catch (_error) {
            return null;
        }
    }

    async function readClipboardImage(options = {}) {
        const desktopClipboardReader = getDesktopClipboardReader();
        const probeOnly = !!options.probeOnly;

        if (desktopClipboardReader) {
            try {
                const dataUrl = await desktopClipboardReader();
                if (!dataUrl) return { available: false, reason: 'no-image' };
                if (probeOnly) return { available: true, mimeType: 'image/png' };
                const blob = await dataUrlToBlob(dataUrl);
                if (!blob) return { available: false, reason: 'decode-failed' };
                return { available: true, mimeType: blob.type || 'image/png', blob };
            } catch (error) {
                return { available: false, reason: 'error', error };
            }
        }

        const clipboardApi = getClipboardApi();
        if (!clipboardApi || typeof clipboardApi.read !== 'function') {
            return { available: false, reason: 'unsupported' };
        }

        try {
            const items = await clipboardApi.read();
            for (const item of items || []) {
                const imageType = getFirstClipboardImageType(item);
                if (!imageType) continue;
                if (probeOnly) return { available: true, mimeType: imageType };
                const blob = await item.getType(imageType);
                if (!blob) continue;
                return { available: true, mimeType: imageType, blob };
            }
            return { available: false, reason: 'no-image' };
        } catch (error) {
            return { available: false, reason: 'error', error };
        }
    }

    async function canvasToPngBlob(canvas) {
        if (!canvas || typeof canvas.toBlob !== 'function') {
            throw new Error('Canvas conversion is not available.');
        }
        return new Promise((resolve, reject) => {
            canvas.toBlob((blob) => {
                if (blob) resolve(blob);
                else reject(new Error('Failed to encode PNG blob.'));
            }, 'image/png');
        });
    }

    async function convertImageBlobToPng(blob) {
        if (!blob) throw new Error('Clipboard image is empty.');
        if (String(blob.type || '').toLowerCase() === 'image/png') return blob;

        let bitmap = null;
        if (typeof windowRef.createImageBitmap === 'function') {
            try {
                bitmap = await windowRef.createImageBitmap(blob);
            } catch (_error) {
                bitmap = null;
            }
        }

        if (bitmap) {
            try {
                const width = Math.max(1, Number(bitmap.width) || 1);
                const height = Math.max(1, Number(bitmap.height) || 1);
                const canvas = documentRef.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const context = canvas.getContext('2d');
                if (!context) throw new Error('Could not create 2D canvas context.');
                context.drawImage(bitmap, 0, 0);
                return await canvasToPngBlob(canvas);
            } finally {
                if (typeof bitmap.close === 'function') bitmap.close();
            }
        }

        const objectUrl = windowRef.URL && typeof windowRef.URL.createObjectURL === 'function'
            ? windowRef.URL.createObjectURL(blob)
            : '';
        if (!objectUrl) throw new Error('Could not decode clipboard image.');

        try {
            const image = await new Promise((resolve, reject) => {
                const img = new windowRef.Image();
                img.onload = () => resolve(img);
                img.onerror = () => reject(new Error('Failed to decode clipboard image.'));
                img.src = objectUrl;
            });
            const width = Math.max(1, Number(image.naturalWidth || image.width) || 1);
            const height = Math.max(1, Number(image.naturalHeight || image.height) || 1);
            const canvas = documentRef.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const context = canvas.getContext('2d');
            if (!context) throw new Error('Could not create 2D canvas context.');
            context.drawImage(image, 0, 0);
            return await canvasToPngBlob(canvas);
        } finally {
            if (windowRef.URL && typeof windowRef.URL.revokeObjectURL === 'function') {
                windowRef.URL.revokeObjectURL(objectUrl);
            }
        }
    }

    function buildIndexedTextureFileName(index) {
        const safeIndex = Math.max(0, Number(index) || 0);
        if (safeIndex <= 0) return 'New Texture.png';
        return `New Texture ${String(safeIndex).padStart(3, '0')}.png`;
    }

    async function getUniqueClipboardTextureName(targetDirectoryPath) {
        const normalizedDirectory = normalizePath(targetDirectoryPath || '');
        if (!normalizedDirectory) throw new Error('Invalid destination for clipboard texture.');

        const response = await windowRef.fetch('/fs/list?path=' + encodeURIComponent(normalizedDirectory));
        if (!response.ok) {
            throw new Error(`Failed to list destination folder (HTTP ${response.status}).`);
        }

        const payload = await response.json();
        const existingNames = new Set(
            Array.isArray(payload?.items)
                ? payload.items.map((item) => String(item?.name || '').toLowerCase())
                : []
        );

        if (!existingNames.has('new texture.png')) return 'New Texture.png';
        for (let index = 1; index < 10000; index += 1) {
            const candidate = buildIndexedTextureFileName(index);
            if (!existingNames.has(candidate.toLowerCase())) return candidate;
        }
        throw new Error('Could not allocate a unique texture name.');
    }

    async function saveClipboardImageToTextures(targetDirectoryPath) {
        const normalizedTargetDirectory = normalizePath(targetDirectoryPath || '');
        if (!normalizedTargetDirectory) {
            showToast('Could not resolve destination folder for clipboard paste.', 'warning');
            return { saved: false };
        }

        const readResult = await readClipboardImage({ probeOnly: false });
        if (!readResult.available || !readResult.blob) {
            showToast('Clipboard does not contain an image.', 'warning');
            return { saved: false };
        }

        let pngBlob = null;
        try {
            pngBlob = await convertImageBlobToPng(readResult.blob);
        } catch (error) {
            console.warn('Clipboard image conversion failed:', error);
            showToast('Failed to convert clipboard image to PNG.', 'error');
            return { saved: false };
        }

        const fileName = await getUniqueClipboardTextureName(normalizedTargetDirectory);
        const destinationPath = normalizePath(`${normalizedTargetDirectory}/${fileName}`);

        const response = await windowRef.fetch(`/api/save_binary?path=${encodeURIComponent(destinationPath)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'image/png' },
            body: pngBlob
        });

        if (!response.ok) {
            const message = await response.text().catch(() => '');
            throw new Error(message || `Failed to save clipboard texture (HTTP ${response.status}).`);
        }

        return {
            saved: true,
            fileName,
            destinationPath
        };
    }

    async function copyExternalFileEntry(entry, destinationPath) {
        const normalizedDestination = normalizePath(destinationPath || '');
        if (!normalizedDestination || !entry) return false;

        const normalizedSource = normalizePath(entry.sourcePath || '');
        if (normalizedSource) {
            if (normalizedSource.toLowerCase() === normalizedDestination.toLowerCase()) return true;
            const response = await windowRef.fetch('/api/copy', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    sourcePath: normalizedSource,
                    destinationPath: normalizedDestination
                })
            });
            return !!response.ok;
        }

        if (!entry.file) return false;
        const response = await windowRef.fetch(`/api/save_binary?path=${encodeURIComponent(normalizedDestination)}`, {
            method: 'POST',
            headers: { 'Content-Type': entry.file.type || 'application/octet-stream' },
            body: entry.file
        });
        return !!response.ok;
    }

    async function handleExternalAssetDrop(event, targetPath) {
        const entries = getExternalDropEntries(event);
        if (!entries.length) return { handled: false };

        const normalizedTargetPath = normalizePath(targetPath || '');
        const dropState = evaluateExternalDrop(entries, normalizedTargetPath);
        if (!dropState.accepted.length) {
            showToast('Dropped files could not be resolved for import.', 'warning');
            return { handled: true };
        }

        if (dropState.rejected.length > 0) {
            showToast(`${dropState.rejected.length} file(s) were ignored because they could not be read.`, 'warning');
        }

        const modelEntries = dropState.accepted.filter((entry) => MODEL_SOURCE_EXTENSIONS.has(entry.ext));
        const copyEntries = dropState.accepted.filter((entry) => !MODEL_SOURCE_EXTENSIONS.has(entry.ext));

        let copied = 0;
        let copyFailed = 0;
        for (const entry of copyEntries) {
            const targetDir = normalizePath(entry.destinationPath || normalizedTargetPath);
            const destinationPath = normalizePath(`${targetDir}/${entry.name}`);
            try {
                const copiedOk = await copyExternalFileEntry(entry, destinationPath);
                if (copiedOk) copied += 1;
                else copyFailed += 1;
            } catch (_error) {
                copyFailed += 1;
            }
        }

        let modelImported = 0;
        let modelFailed = 0;
        let modelCancelled = false;
        if (modelEntries.length > 0) {
            const projectRoot = getProjectRoot();
            const stageRoot = normalizePath(`${projectRoot}/others/__drop_model_stage_${Date.now()}`);
            const modelPaths = [];
            let stagedAny = false;

            for (const entry of modelEntries) {
                if (entry.sourcePath) {
                    modelPaths.push(entry.sourcePath);
                    continue;
                }
                if (!entry.file || !projectRoot) {
                    modelFailed += 1;
                    continue;
                }
                if (!stagedAny) {
                    const created = await ensureDirectoryExists(stageRoot);
                    if (!created) {
                        modelFailed += 1;
                        continue;
                    }
                    stagedAny = true;
                }
                const stagedPath = normalizePath(`${stageRoot}/${entry.name}`);
                try {
                    const saved = await copyExternalFileEntry({ ...entry, sourcePath: '' }, stagedPath);
                    if (saved) modelPaths.push(stagedPath);
                    else modelFailed += 1;
                } catch (_error) {
                    modelFailed += 1;
                }
            }

            if (modelPaths.length > 0) {
                const importer = windowRef.__projectImportController;
                if (importer && typeof importer.importModelPaths === 'function') {
                    const result = await importer.importModelPaths(modelPaths, {
                        title: 'Model Import Queue',
                        refreshAfterImport: false
                    });
                    modelImported += Number(result?.imported || 0);
                    modelFailed += Number(result?.failed || 0) + Number(result?.skippedUnsupported || 0);
                    modelCancelled = !!result?.cancelled;
                } else {
                    modelFailed += modelPaths.length;
                    showToast('Model importer is unavailable.', 'error');
                }
            }

            if (stagedAny) {
                try {
                    await windowRef.fetch('/api/delete', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ path: stageRoot })
                    });
                } catch (_error) {
                    // ignore cleanup failures
                }
            }
        }

        await loadDirectory(normalizedTargetPath);
        refreshAssetSidebar();

        const totalImported = copied + modelImported;
        const totalFailed = copyFailed + modelFailed;
        const redirectedCount = dropState.accepted.filter((entry) => entry.redirected).length;
        const routedMessage = redirectedCount > 0 ? ` ${redirectedCount} file(s) were routed to matching categories.` : '';
        if (modelCancelled) {
            showToast(`Drop import cancelled. Imported: ${totalImported}, failed: ${totalFailed}.`, 'warning');
        } else if (totalImported > 0 && totalFailed === 0) {
            showToast(`Imported ${totalImported} file(s).${routedMessage}`, 'success');
        } else if (totalImported > 0) {
            showToast(`Imported ${totalImported} file(s), failed ${totalFailed}.${routedMessage}`, 'warning');
        } else {
            showToast('No dropped files were imported.', 'warning');
        }
        return { handled: true };
    }

    function clampAssetBrowserPath(pathValue, projectRoot = getProjectRoot()) {
        const normalizedProjectRoot = resolveAssetPathSegments(projectRoot || '');
        const fallbackPath = normalizePath(getDefaultAssetCategoryPath(normalizedProjectRoot) || normalizedProjectRoot || pathValue || '');
        const normalizedInputPath = resolveAssetPathSegments(pathValue || '');

        if (!normalizedProjectRoot) return normalizePath(pathValue || '');
        if (!normalizedInputPath || normalizedInputPath === '.' || normalizedInputPath === normalizedProjectRoot) {
            return fallbackPath;
        }

        let candidatePath = normalizedInputPath;
        if (!isAbsoluteFsPath(candidatePath)) {
            candidatePath = resolveAssetPathSegments(`${normalizedProjectRoot}/${candidatePath.replace(/^\/+/, '')}`);
        }
        candidatePath = resolveAssetPathSegments(candidatePath);

        if (!candidatePath.toLowerCase().startsWith(normalizedProjectRoot.toLowerCase())) {
            return fallbackPath;
        }

        if (!isInsideProjectAssetCategory(candidatePath, normalizedProjectRoot)) {
            return fallbackPath;
        }

        return candidatePath;
    }

    function renderBrowserHeader(pathValue, isCategoryRoot) {
        const header = documentRef.getElementById('browser-header');
        if (!header) return;

        const normalizedPath = normalizePath(pathValue || '.');
        const projectRoot = normalizePath(getProjectRoot() || '');
        const currentCategory = getContainingProjectAssetCategory(normalizedPath, projectRoot) || DEFAULT_PROJECT_ASSET_CATEGORY;
        const currentCategoryRoot = normalizePath(getProjectAssetCategoryPath(projectRoot, currentCategory) || normalizedPath);
        const relativeWithinCategory = normalizedPath.toLowerCase() === currentCategoryRoot.toLowerCase()
            ? ''
            : normalizedPath.slice(currentCategoryRoot.length).replace(/^\/+/, '');
        const parentPath = normalizePath(`${normalizedPath}/..`);
        const clampedParentPath = clampAssetBrowserPath(parentPath, projectRoot);
        const escapedParentPath = escapePathForOnClick(clampedParentPath);
        const activeMode = sanitizeAssetViewMode(currentAssetViewMode);
        const modeMeta = getAssetViewModeMeta(activeMode);
        const searchPlaceholder = getContextualSearchPlaceholder(currentCategory);
        const createActionInfo = getCategoryCreateActionInfo(currentCategory, normalizedPath);

        const pathLabel = relativeWithinCategory
            ? `${currentCategory} / ${relativeWithinCategory}`
            : currentCategory;
        const pathHtml = isCategoryRoot
            ? `<span id="browser-path-label" style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-transform: capitalize;">${pathLabel}</span>`
            : `<span id="browser-path-label" onclick="window.loadDirectory && window.loadDirectory('${escapedParentPath}')" style="cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-transform: capitalize;">.. ${pathLabel}</span>`;
        const createButtonHtml = createActionInfo
            ? `<button type="button" class="gc-btn-small" onclick="${createActionInfo.action}" title="${pathLabel}" style="white-space:nowrap;">${createActionInfo.label}</button>`
            : '';

        header.innerHTML = `
            <div style="display: flex; align-items: center; gap: 10px; flex: 1; min-width: 0;">
                ${pathHtml}
            </div>
            <div style="display: flex; align-items: center; gap: 6px; flex-shrink: 0;">
                ${createButtonHtml}
                <input type="text" id="browser-search-input" placeholder="${searchPlaceholder}" 
                       oninput="window.filterAssetBrowserFiles && window.filterAssetBrowserFiles(this.value)">
                <label for="browser-search-scope-toggle"
                    id="browser-search-scope-toggle-wrap"
                    title="Search only current category"
                    style="width: 28px; height: 28px; margin: 0; padding: 0; border-radius: 4px; border: 1px solid var(--editor-border-strong); background: var(--editor-input-bg); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; position: relative;">
                    <input type="checkbox" id="browser-search-scope-toggle"
                        aria-label="Search only current category"
                        onchange="window.setAssetBrowserSearchCurrentCategoryOnly && window.setAssetBrowserSearchCurrentCategoryOnly(this.checked, { refreshSearch: true });"
                        style="position:absolute; inset:0; opacity:0; margin:0; cursor:pointer;">
                    <span id="browser-search-scope-icon"
                        style="width: 13px; height: 13px; display: inline-block; background: var(--editor-text-soft); opacity: 0.72; -webkit-mask-image: url('engine/editor/ui/icons/filter.svg'); -webkit-mask-repeat: no-repeat; -webkit-mask-position: center; -webkit-mask-size: contain; mask-image: url('engine/editor/ui/icons/filter.svg'); mask-repeat: no-repeat; mask-position: center; mask-size: contain;"></span>
                </label>
                <button type="button" id="browser-view-cycle-btn" class="browser-view-cycle-btn" data-mode="${activeMode}"
                    title="Asset view: ${modeMeta.label} (click to switch)"
                    aria-label="Asset view: ${modeMeta.label}"
                    onclick="window.cycleAssetBrowserViewMode && window.cycleAssetBrowserViewMode()">
                    <span class="browser-view-icon" style="--asset-view-icon: url('${modeMeta.icon}')"></span>
                </button>
            </div>
        `;
        updateAssetBrowserSearchScopeButton();
    }

    async function loadDirectory(path, loadOptions = null) {
        const contentDiv = documentRef.getElementById('browser-content');
        if (!contentDiv) return;

        applyAssetBrowserViewMode(contentDiv);

        const projectRoot = getProjectRoot();
        const forcedCategory = normalizeAssetCategoryName(loadOptions && loadOptions.category);
        const forcedCategoryPath = forcedCategory ? getProjectAssetCategoryPath(projectRoot, forcedCategory) : '';
        const normalizedPath = forcedCategoryPath || clampAssetBrowserPath(path, projectRoot);

        contentDiv.dataset.currentPath = normalizedPath;

        contentDiv.innerHTML = 'Loading...';

        try {
            const response = await windowRef.fetch('/fs/list?path=' + encodeURIComponent(normalizedPath));
            const data = await response.json();

            const requestedCategory = forcedCategory || getContainingProjectAssetCategory(normalizedPath, projectRoot) || DEFAULT_PROJECT_ASSET_CATEGORY;
            const responsePath = typeof data.path === 'string' && data.path.trim()
                ? data.path
                : normalizedPath;
            const clampedResponsePath = clampAssetBrowserPath(responsePath, projectRoot);
            const responseCategory = getContainingProjectAssetCategory(clampedResponsePath, projectRoot);
            const normalizedResponsePath = responseCategory === requestedCategory
                ? clampedResponsePath
                : (forcedCategoryPath || normalizedPath);
            contentDiv.dataset.currentPath = normalizedResponsePath;
            const currentPath = normalizePath(normalizedResponsePath).toLowerCase();
            const categoryName = getContainingProjectAssetCategory(normalizedResponsePath, projectRoot) || DEFAULT_PROJECT_ASSET_CATEGORY;
            const categoryRootPath = normalizePath(getProjectAssetCategoryPath(projectRoot, categoryName) || normalizedResponsePath).toLowerCase();
            const isCategoryRoot = currentPath === categoryRootPath;
            renderBrowserHeader(normalizedResponsePath, isCategoryRoot);
            applyAssetBrowserViewMode(contentDiv);

            contentDiv.innerHTML = '';
            contentDiv.onclick = () => selectFile(null);
            contentDiv.ondragover = (event) => {
                const hasExternalFiles = dataTransferHasExternalFiles(event.dataTransfer);
                const externalEntries = getExternalDropEntries(event);
                if (hasExternalFiles) {
                    if (!externalEntries.length) {
                        event.preventDefault();
                        setDropTargetState(contentDiv, 'valid');
                        if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
                        return;
                    }
                    const externalState = evaluateExternalDrop(externalEntries, normalizedResponsePath);
                    event.preventDefault();
                    setDropTargetState(contentDiv, externalState.hasAnyAcceptable ? 'valid' : 'invalid');
                    if (event.dataTransfer) event.dataTransfer.dropEffect = externalState.hasAnyAcceptable ? 'copy' : 'none';
                    return;
                }

                const sourcePath = event.dataTransfer ? event.dataTransfer.getData('text/plain') : '';
                const draggedPaths = getDraggedAssetPaths(sourcePath);
                if (!draggedPaths.length) {
                    event.preventDefault();
                    setDropTargetState(contentDiv, 'valid');
                    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
                    return;
                }
                const transferState = canTransferAssetPathsToTarget(draggedPaths, normalizedResponsePath);
                event.preventDefault();
                setDropTargetState(contentDiv, transferState.isValid ? 'valid' : 'invalid');
                if (event.dataTransfer) event.dataTransfer.dropEffect = transferState.isValid ? 'move' : 'none';
            };
            contentDiv.ondragleave = (event) => {
                if (event.currentTarget && event.relatedTarget && event.currentTarget.contains(event.relatedTarget)) return;
                setDropTargetState(contentDiv, 'clear');
            };
            contentDiv.ondrop = async (event) => {
                event.preventDefault();
                setDropTargetState(contentDiv, 'clear');

                const externalResult = await handleExternalAssetDrop(event, normalizedResponsePath);
                if (externalResult && externalResult.handled) {
                    windowRef.__assetDragPaths = [];
                    return;
                }
                if (dataTransferHasExternalFiles(event.dataTransfer)) {
                    showToast('Could not read dropped files from the system. Try dropping again.', 'warning');
                    windowRef.__assetDragPaths = [];
                    return;
                }

                const sourcePath = event.dataTransfer ? event.dataTransfer.getData('text/plain') : '';
                const draggedPaths = getDraggedAssetPaths(sourcePath);
                if (!draggedPaths.length) {
                    windowRef.__assetDragPaths = [];
                    return;
                }
                const transferState = canTransferAssetPathsToTarget(draggedPaths, normalizedResponsePath);
                if (!transferState.isValid) {
                    showToast(`Assets can only be moved inside the ${getProjectAssetCategoryLabel(categoryName)} library.`, 'warning');
                    windowRef.__assetDragPaths = [];
                    return;
                }
                if (sourcePath && sourcePath !== normalizedResponsePath && typeof windowRef.uiMoveFile === 'function') {
                    windowRef.uiMoveFile(sourcePath, normalizedResponsePath);
                }
                windowRef.__assetDragPaths = [];
            };
            let renderedItemCount = 0;

            const renderFileItem = (file) => {
                const filePath = normalizePath(file.path);
                if (isAssetBrowserHidden(file.name, filePath, file.isDir)) return;
                const isProtectedDefaultFolder = !!file.isDir && isRequiredProjectRootFolder(
                    filePath,
                    getAssetProjectRoot(windowRef, getProjectRoot())
                );

                const item = documentRef.createElement('div');
                item.className = 'file-item';
                item.setAttribute('data-path', filePath);
                item.draggable = !isProtectedDefaultFolder;

                const selectedFilePaths = getSelectedFilePaths();
                if (selectedFilePaths.includes(filePath)) item.classList.add('selected');

                const clipboard = getClipboard();
                if (clipboard && clipboard.paths && clipboard.paths.includes(filePath) && clipboard.type === 'cut') {
                    item.classList.add('cut');
                }

                const ext = file.name.split('.').pop().toLowerCase();
                let iconHTML = `<div class="file-icon ${file.isDir ? 'file-type-dir' : 'file-type-file'}">${file.isDir ? uiIcon('folder') : uiIcon('file')}</div>`;
                const buildMaskedAssetIcon = (iconPath) => (
                    `<div class="file-icon"><span class="file-icon-mask" style="--asset-icon-mask: url('${iconPath}');"></span></div>`
                );

                if (!file.isDir) {
                    const customIcons = {
                        action: 'engine/editor/ui/icons/action.svg',
                        model: 'engine/editor/ui/icons/model.svg',
                        scene: 'engine/editor/ui/icons/scene.svg',
                        prefab: 'engine/editor/ui/icons/prefab.svg',
                        logic: 'engine/editor/ui/icons/node.svg',
                        js: 'engine/editor/ui/icons/Javascript.svg',
                        db: 'engine/editor/ui/icons/storage.svg'
                    };
                    if (TEXTURE_EXTENSIONS.has(ext)) {
                        const previewUrl = getAssetFilePreviewUrl(filePath);
                        if (previewUrl) {
                            iconHTML = `<div class="file-icon file-icon-texture"><img src="${previewUrl}" class="file-icon-img" loading="lazy" decoding="async" alt="texture"></div>`;
                        }
                    } else if (AUDIO_EXTENSIONS.has(ext)) {
                        iconHTML = buildMaskedAssetIcon('engine/editor/ui/icons/sound.svg');
                    } else if (ext === 'mat') {
                        iconHTML = '<div class="file-icon file-icon-material"><span class="file-material-sphere"></span></div>';
                    } else if (customIcons[ext]) {
                        iconHTML = buildMaskedAssetIcon(customIcons[ext]);
                    }
                }

                item.innerHTML = `${iconHTML}<div class="file-name">${file.name}</div>`;
                if (ext === 'mat' && !file.isDir) {
                    applyMaterialSpherePreview(item, filePath);
                }
                item.onclick = (event) => {
                    event.stopPropagation();
                    if (file.isDir && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
                        loadDirectory(filePath);
                        return;
                    }
                    selectFile(filePath, event.ctrlKey || event.metaKey, event.shiftKey);
                };

                item.ondblclick = (event) => {
                    if (event) {
                        event.preventDefault();
                        event.stopPropagation();
                    }
                    if (file.isDir) {
                        loadDirectory(file.path);
                        return;
                    }

                    if (ext === 'scene') {
                        openScene(file.path);
                    } else if (ext === 'prefab') {
                        if (typeof windowRef.uiEditPrefab === 'function') windowRef.uiEditPrefab(file.path);
                    } else if (ext === 'js') {
                        if (windowRef.layoutMgr && typeof windowRef.layoutMgr.openPanel === 'function') {
                            windowRef.layoutMgr.openPanel('scripteditor');
                        }
                        if (typeof windowRef.uiScriptEditorLoad === 'function') {
                            windowRef.uiScriptEditorLoad(filePath);
                        }
                    } else if (ext === 'logic') {
                        if (windowRef.layoutMgr && typeof windowRef.layoutMgr.openPanel === 'function') {
                            windowRef.layoutMgr.openPanel('logiceditor');
                        }
                        if (typeof windowRef.uiLogicEditorLoad === 'function') {
                            windowRef.uiLogicEditorLoad(filePath);
                        }
                    } else if (ext === 'db') {
                        if (windowRef.layoutMgr && typeof windowRef.layoutMgr.openPanel === 'function') {
                            windowRef.layoutMgr.openPanel('databaseeditor', {
                                fixedTitle: 'Data Base Editor'
                            });
                        }
                        if (typeof windowRef.uiDatabaseEditorLoad === 'function') {
                            windowRef.uiDatabaseEditorLoad(filePath);
                        }
                    }
                };

                item.ondragstart = (event) => {
                    if (isProtectedDefaultFolder) {
                        event.preventDefault();
                        return;
                    }
                    const dragPath = normalizePath(file.path);
                    const selected = getSelectedFilePaths();
                    if (!selected.includes(dragPath)) {
                        selectFile(dragPath);
                    }
                    const selectedNow = getSelectedFilePaths();

                    event.dataTransfer.setData('text/plain', dragPath);
                    event.dataTransfer.effectAllowed = 'move';
                    windowRef.__assetDragPaths = selectedNow.length > 1 ? selectedNow.slice() : [dragPath];

                    if (selectedNow.length > 1) {
                        const dragIcon = documentRef.createElement('div');
                        dragIcon.style.padding = '5px 10px';
                        dragIcon.style.background = 'var(--editor-accent)';
                        dragIcon.style.color = 'white';
                        dragIcon.style.borderRadius = '4px';
                        dragIcon.style.position = 'absolute';
                        dragIcon.style.top = '-1000px';
                        dragIcon.innerText = `Moving ${selectedNow.length} items`;
                        documentRef.body.appendChild(dragIcon);
                        event.dataTransfer.setDragImage(dragIcon, 0, 0);
                        setTimeout(() => dragIcon.remove(), 100);
                    }
                };
                item.ondragend = () => {
                    windowRef.__assetDragPaths = [];
                };

                item.ondragover = (event) => {
                    if (!file.isDir) return;
                    const hasExternalFiles = dataTransferHasExternalFiles(event.dataTransfer);
                    const externalEntries = getExternalDropEntries(event);
                    if (hasExternalFiles) {
                        if (!externalEntries.length) {
                            event.preventDefault();
                            setDropTargetState(item, 'valid');
                            if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
                            return;
                        }
                        const externalState = evaluateExternalDrop(externalEntries, filePath);
                        event.preventDefault();
                        setDropTargetState(item, externalState.hasAnyAcceptable ? 'valid' : 'invalid');
                        if (event.dataTransfer) event.dataTransfer.dropEffect = externalState.hasAnyAcceptable ? 'copy' : 'none';
                        return;
                    }
                    const sourcePath = event.dataTransfer ? event.dataTransfer.getData('text/plain') : '';
                    const draggedPaths = getDraggedAssetPaths(sourcePath);
                    if (!draggedPaths.length) {
                        event.preventDefault();
                        setDropTargetState(item, 'valid');
                        if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
                        return;
                    }
                    const transferState = canTransferAssetPathsToTarget(draggedPaths, filePath);
                    event.preventDefault();
                    setDropTargetState(item, transferState.isValid ? 'valid' : 'invalid');
                    if (event.dataTransfer) event.dataTransfer.dropEffect = transferState.isValid ? 'move' : 'none';
                };

                item.ondragleave = () => {
                    setDropTargetState(item, 'clear');
                };

                item.ondrop = async (event) => {
                    if (!file.isDir) return;
                    event.preventDefault();
                    event.stopPropagation();
                    setDropTargetState(item, 'clear');

                    const externalResult = await handleExternalAssetDrop(event, filePath);
                    if (externalResult && externalResult.handled) {
                        windowRef.__assetDragPaths = [];
                        return;
                    }
                    if (dataTransferHasExternalFiles(event.dataTransfer)) {
                        showToast('Could not read dropped files from the system. Try dropping again.', 'warning');
                        windowRef.__assetDragPaths = [];
                        return;
                    }

                    const sourcePath = event.dataTransfer.getData('text/plain');
                    const draggedPaths = getDraggedAssetPaths(sourcePath);
                    if (!draggedPaths.length) {
                        windowRef.__assetDragPaths = [];
                        return;
                    }
                    const transferState = canTransferAssetPathsToTarget(draggedPaths, filePath);
                    if (!transferState.isValid) {
                        showToast(`Assets can only be moved inside the ${getProjectAssetCategoryLabel(categoryName)} library.`, 'warning');
                        windowRef.__assetDragPaths = [];
                        return;
                    }
                    if (sourcePath && sourcePath !== filePath && typeof windowRef.uiMoveFile === 'function') {
                        windowRef.uiMoveFile(sourcePath, filePath);
                    }
                    windowRef.__assetDragPaths = [];
                };

                item.oncontextmenu = (event) => {
                    if (typeof windowRef.showFileContextMenu === 'function') {
                        windowRef.showFileContextMenu(event, file.path, file.name, file.isDir);
                    }
                };

                contentDiv.appendChild(item);
                renderedItemCount += 1;
            };

            contentDiv.renderFileItem = renderFileItem;
            data.items.forEach((file) => renderFileItem(file));
            scheduleVisibleMaterialPreviewRefresh({ force: false, delayMs: 30 });
            if (renderedItemCount === 0) {
                renderEmptyState(contentDiv, categoryName, normalizedResponsePath);
            }

            contentDiv.oncontextmenu = async (event) => {
                if (event.target && event.target.closest('.file-item')) return;
                event.preventDefault();
                event.stopPropagation();
                const menuItems = [];
                const clipboard = getClipboard();
                const canPaste = !!(clipboard && Array.isArray(clipboard.paths) && clipboard.paths.length > 0 && windowRef.canPastePathsIntoTarget && windowRef.canPastePathsIntoTarget(clipboard.paths, normalizedResponsePath));
                if (canPaste) {
                    const clipboardCount = clipboard.paths.length;
                    menuItems.push({ label: clipboardCount > 1 ? `Paste ${clipboardCount} Items` : 'Paste', action: () => windowRef.uiPaste && windowRef.uiPaste(normalizedResponsePath) });
                    menuItems.push({ separator: true });
                }

                const resolvedCategory = resolveAssetCategoryForPath(normalizedResponsePath, categoryName);
                if (resolvedCategory === 'textures') {
                    const clipboardProbe = await readClipboardImage({ probeOnly: true });
                    if (clipboardProbe.available) {
                        menuItems.push({
                            label: 'Paste From Clipboard',
                            action: async () => {
                                try {
                                    const result = await saveClipboardImageToTextures(normalizedResponsePath);
                                    if (!result || !result.saved) return;
                                    await loadDirectory(normalizedResponsePath);
                                    refreshAssetSidebar();
                                    selectFile(result.destinationPath);
                                    showToast(`Texture pasted: ${result.fileName}`, 'success');
                                } catch (error) {
                                    console.error('Failed to paste texture from clipboard:', error);
                                    showToast(`Failed to paste texture from clipboard: ${error}`, 'error');
                                }
                            }
                        });
                        menuItems.push({ separator: true });
                    }
                }

                menuItems.push(...getCategoryCreateMenuItems(categoryName, normalizedResponsePath));
                openContextMenu(event, menuItems);
            };

            refreshAssetSidebar();
        } catch (error) {
            console.error('Error loading directory:', error);
            contentDiv.innerHTML = 'Error loading directory: ' + error;
        }
    }

    const controller = {
        loadDirectory,
        invalidateMaterialPreview,
        refreshVisibleMaterialPreviews,
        setAssetBrowserViewMode,
        cycleAssetBrowserViewMode,
        setAssetBrowserSearchCurrentCategoryOnly,
        getAssetBrowserSearchCurrentCategoryOnly,
        getAssetBrowserViewMode: () => sanitizeAssetViewMode(currentAssetViewMode),
        installGlobals() {
            windowRef.loadDirectory = loadDirectory;
            windowRef.setAssetBrowserViewMode = setAssetBrowserViewMode;
            windowRef.cycleAssetBrowserViewMode = cycleAssetBrowserViewMode;
            windowRef.setAssetBrowserSearchCurrentCategoryOnly = setAssetBrowserSearchCurrentCategoryOnly;
            windowRef.getAssetBrowserSearchCurrentCategoryOnly = getAssetBrowserSearchCurrentCategoryOnly;
            windowRef.getAssetBrowserViewMode = () => sanitizeAssetViewMode(currentAssetViewMode);
            windowRef.invalidateMaterialAssetPreview = (pathValue, invalidateOptions = {}) => invalidateMaterialPreview(pathValue, invalidateOptions);
            windowRef.refreshVisibleMaterialAssetPreviews = (refreshOptions = {}) => scheduleVisibleMaterialPreviewRefresh(refreshOptions);
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__assetDirectoryController = controller;
    setEditorContextValue('assetDirectoryController', controller);
    return controller;
}




