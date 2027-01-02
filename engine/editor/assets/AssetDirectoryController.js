import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import * as THREE from 'three';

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
import { isExternallyOpenableAsset, openAssetWithConfiguredProgram } from './AssetOpenService.js?v=1';
import { dataTransferHasExternalFiles, installWorkspaceAssetDrop } from './WorkspaceAssetDrop.js';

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
    const VIDEO_EXTENSIONS = new Set(['mp4', 'webm', 'ogv', 'm4v', 'mov']);
    const AUDIO_EXTENSIONS = new Set(['wav', 'mp3', 'ogg', 'm4a', 'aac', 'flac', 'opus', 'weba', 'webm']);
    const MODEL_SOURCE_EXTENSIONS = new Set(['fbx', 'glb', 'gltf']);
    const THREERef = options.THREE || windowRef.THREE || globalThis.THREE || THREE;
    const MATERIAL_PREVIEW_CACHE = new Map();
    const MATERIAL_PREVIEW_REVALIDATE_MS = 45000;
    const MATERIAL_PREVIEW_RENDER_SIZE = 96;
    const MATERIAL_PREVIEW_RENDER_QUEUE = [];
    const MODEL_PREVIEW_CACHE = new Map();
    const MODEL_PREVIEW_REVALIDATE_MS = 120000;
    const MODEL_PREVIEW_EMPTY_RETRY_MS = 1800;
    const MODEL_PREVIEW_FALLBACK_ICON = 'engine/editor/ui/icons/model.svg';
    const MODEL_PREVIEW_PIPELINE_VERSION = 9;
    let materialPreviewRenderQueueBusy = false;
    let materialPreviewRendererState = null;
    let modelPreviewRefreshTimeout = null;
    let modelPreviewLifecycleInstalled = false;
    let materialPreviewRefreshTimeout = null;
    let materialPreviewLifecycleInstalled = false;
    const pendingPreviewInvalidation = new Set();

    function getAssetFilePreviewUrl(pathValue) {
        const normalizedPath = String(pathValue || '').replace(/\\/g, '/');
        if (!normalizedPath) return '';
        const isWindowsAbsolute = /^[A-Za-z]:\//.test(normalizedPath);
        const isPosixAbsolute = normalizedPath.startsWith('/') && !/^\/[A-Za-z]:\//.test(normalizedPath);
        const isAbsolute = isWindowsAbsolute || isPosixAbsolute;
        let absolutePath = normalizedPath;
        if (!isAbsolute) {
            if (windowRef.engineRef && typeof windowRef.engineRef.absolutizePath === 'function') {
                absolutePath = windowRef.engineRef.absolutizePath(normalizedPath);
            } else {
                const projectRoot = normalizePath(getProjectRoot() || '');
                if (projectRoot) {
                    absolutePath = normalizePath(`${projectRoot}/${normalizedPath.replace(/^\/+/, '')}`);
                }
            }
        }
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

    function extractMaterialPreviewTexturePath(materialData) {
        if (!materialData || typeof materialData !== 'object') return '';

        const fallbackMap = normalizeMaterialAssetPath(materialData.map || '');
        if (fallbackMap) return fallbackMap;
        const standardTexturePaths = materialData.userData && typeof materialData.userData === 'object'
            ? materialData.userData.standardTexturePaths
            : null;
        const standardMap = normalizeMaterialAssetPath(standardTexturePaths && standardTexturePaths.map);
        if (standardMap) return standardMap;
        const emissiveMap = normalizeMaterialAssetPath(materialData.emissiveMap || '');
        if (emissiveMap) return emissiveMap;
        const standardEmissiveMap = normalizeMaterialAssetPath(standardTexturePaths && standardTexturePaths.emissiveMap);
        if (standardEmissiveMap) return standardEmissiveMap;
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
        const standardTexturePaths = (userData.standardTexturePaths && typeof userData.standardTexturePaths === 'object')
            ? userData.standardTexturePaths
            : {};
        const shaderGraph = (userData.shaderGraph && typeof userData.shaderGraph === 'object')
            ? userData.shaderGraph
            : null;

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
            standardTexturePaths,
            shaderGraphNodeCount: Array.isArray(shaderGraph && shaderGraph.nodes) ? shaderGraph.nodes.length : 0,
            shaderGraphLinkCount: Array.isArray(shaderGraph && shaderGraph.links) ? shaderGraph.links.length : 0,
            previewVersion: Number(userData._materialPreviewVersion),
            unsaved: !!material._unsaved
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

    function sanitizeModelPreviewJson(modelData) {
        if (!modelData || typeof modelData !== 'object') return modelData;
        const sanitized = { ...modelData };
        if (Array.isArray(modelData.images)) sanitized.images = [];
        if (Array.isArray(modelData.textures)) sanitized.textures = [];
        if (Array.isArray(modelData.materials)) {
            sanitized.materials = modelData.materials.map((material) => {
                if (!material || typeof material !== 'object') return material;
                const stripped = { ...material };
                [
                    'map',
                    'alphaMap',
                    'aoMap',
                    'bumpMap',
                    'displacementMap',
                    'emissiveMap',
                    'envMap',
                    'lightMap',
                    'metalnessMap',
                    'normalMap',
                    'roughnessMap',
                    'specularMap',
                    'clearcoatMap',
                    'clearcoatNormalMap',
                    'clearcoatRoughnessMap',
                    'sheenColorMap',
                    'sheenRoughnessMap',
                    'transmissionMap',
                    'thicknessMap',
                    'iridescenceMap',
                    'iridescenceThicknessMap',
                    'anisotropyMap',
                    'gradientMap'
                ].forEach((key) => {
                    if (key in stripped) delete stripped[key];
                });
                return stripped;
            });
        }
        return sanitized;
    }

    function clearObjectChildren(object3D) {
        if (!object3D) return;
        if (typeof object3D.clear === 'function') {
            object3D.clear();
            return;
        }
        while (object3D.children && object3D.children.length) {
            object3D.remove(object3D.children[0]);
        }
    }

    function clampPreviewNumber(value, minValue, maxValue) {
        const numeric = Number(value);
        if (!Number.isFinite(numeric)) return minValue;
        return Math.min(maxValue, Math.max(minValue, numeric));
    }

    function computeRenderableBounds(root, options = {}) {
        if (!root || !THREERef || typeof root.traverse !== 'function' || typeof THREERef.Box3 !== 'function') {
            return null;
        }

        const includeLinesAndPoints = options.includeLinesAndPoints !== false;
        const preferMeshOnly = !!options.preferMeshOnly;
        const box = new THREERef.Box3();
        box.makeEmpty();
        const tempBox = new THREERef.Box3();
        let hasBounds = false;
        let hasRenderable = false;

        root.traverse((child) => {
            if (!child) return;
            const isMeshLike = !!(child.isMesh || child.isSkinnedMesh);
            const isLineOrPoints = !!(includeLinesAndPoints && (child.isLine || child.isPoints));
            if (!isMeshLike && !isLineOrPoints) return;
            if (preferMeshOnly && !isMeshLike) return;
            hasRenderable = true;

            const geometry = child.geometry;
            if (!geometry || typeof geometry !== 'object') return;
            if (!geometry.boundingBox && typeof geometry.computeBoundingBox === 'function') {
                try {
                    geometry.computeBoundingBox();
                } catch (_error) {
                    // ignore invalid geometry bounds and keep traversing
                }
            }
            if (!geometry.boundingBox) return;

            tempBox.copy(geometry.boundingBox);
            tempBox.applyMatrix4(child.matrixWorld);
            if (tempBox.isEmpty()) return;

            if (!hasBounds) {
                box.copy(tempBox);
                hasBounds = true;
            } else {
                box.union(tempBox);
            }
        });

        if (hasBounds && !box.isEmpty()) return box;
        if (!hasRenderable) return null;

        const fallback = new THREERef.Box3().setFromObject(root);
        return fallback.isEmpty() ? null : fallback;
    }

    function measureModelPreviewCoverage(renderer, pixelBuffer = null) {
        if (!renderer || typeof renderer.getContext !== 'function') return null;
        const gl = renderer.getContext();
        if (!gl || typeof gl.readPixels !== 'function') return null;

        const size = MATERIAL_PREVIEW_RENDER_SIZE;
        const requiredLength = size * size * 4;
        const pixels = (pixelBuffer && pixelBuffer.length >= requiredLength)
            ? pixelBuffer
            : new Uint8Array(requiredLength);

        try {
            gl.readPixels(0, 0, size, size, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        } catch (_error) {
            return null;
        }

        let minX = size;
        let minY = size;
        let maxX = -1;
        let maxY = -1;
        let filledPixels = 0;
        for (let y = 0; y < size; y += 1) {
            for (let x = 0; x < size; x += 1) {
                const alpha = pixels[(y * size + x) * 4 + 3];
                if (alpha <= 12) continue;
                filledPixels += 1;
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
            }
        }

        if (maxX < minX || maxY < minY) {
            return {
                width: 0,
                height: 0,
                maxDim: 0,
                area: 0,
                filledPixels: 0
            };
        }

        const width = (maxX - minX) + 1;
        const height = (maxY - minY) + 1;
        return {
            width,
            height,
            maxDim: Math.max(width, height),
            area: width * height,
            filledPixels
        };
    }

    function disposeModelPreviewObject(root) {
        if (!root || typeof root.traverse !== 'function') return;
        root.traverse((child) => {
            if (!child || (!child.isMesh && !child.isSkinnedMesh && !child.isPoints && !child.isLine)) return;
            if (child.geometry && typeof child.geometry.dispose === 'function') {
                child.geometry.dispose();
            }
            const materials = Array.isArray(child.material) ? child.material : [child.material];
            materials.forEach((material) => {
                if (!material || typeof material !== 'object') return;
                [
                    'map',
                    'alphaMap',
                    'aoMap',
                    'bumpMap',
                    'displacementMap',
                    'emissiveMap',
                    'envMap',
                    'lightMap',
                    'metalnessMap',
                    'normalMap',
                    'roughnessMap',
                    'specularMap'
                ].forEach((key) => {
                    const texture = material[key];
                    if (texture && typeof texture.dispose === 'function') texture.dispose();
                });
                if (typeof material.dispose === 'function') material.dispose();
            });
        });
    }

    async function parseModelObjectForPreview(modelData) {
        if (!THREERef || typeof THREERef.ObjectLoader !== 'function') return null;
        const loader = new THREERef.ObjectLoader();
        const sanitized = sanitizeModelPreviewJson(modelData);
        if (typeof loader.parseAsync === 'function') {
            return loader.parseAsync(sanitized);
        }
        return loader.parse(sanitized);
    }

    async function renderModelPreviewThumbnail(modelRoot) {
        if (!modelRoot || typeof modelRoot.traverse !== 'function') return '';
        return enqueueMaterialPreviewRender(async () => {
            if (!THREERef || !documentRef || typeof THREERef.WebGLRenderer !== 'function') return '';

            const subject = modelRoot;
            let hasRenderableGeometry = false;
            subject.traverse((child) => {
                if (hasRenderableGeometry) return;
                if (child && (child.isMesh || child.isSkinnedMesh || child.isPoints || child.isLine)) {
                    hasRenderableGeometry = true;
                }
            });
            if (!hasRenderableGeometry) return '';

            let previewMaterial = null;
            let lineMaterial = null;
            let pointsMaterial = null;
            const swappedMaterials = [];
            let renderer = null;
            let scene = null;
            let camera = null;
            let pivot = null;
            let scaleGroup = null;
            let centerGroup = null;
            let canvas = null;
            try {
                canvas = documentRef.createElement('canvas');
                canvas.width = MATERIAL_PREVIEW_RENDER_SIZE;
                canvas.height = MATERIAL_PREVIEW_RENDER_SIZE;
                renderer = new THREERef.WebGLRenderer({
                    canvas,
                    alpha: true,
                    antialias: false,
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
                renderer.setClearColor(0x000000, 0);

                scene = new THREERef.Scene();
                camera = new THREERef.PerspectiveCamera(34, 1, 0.01, 200);
                const ambient = new THREERef.AmbientLight(0xffffff, 1);
                scene.add(ambient);

                pivot = new THREERef.Group();
                scaleGroup = new THREERef.Group();
                centerGroup = new THREERef.Group();
                scaleGroup.add(centerGroup);
                pivot.add(scaleGroup);
                scene.add(pivot);

                clearObjectChildren(pivot);
                clearObjectChildren(scaleGroup);
                clearObjectChildren(centerGroup);
                pivot.position.set(0, 0, 0);
                pivot.rotation.set(0, 0, 0);
                scaleGroup.position.set(0, 0, 0);
                scaleGroup.scale.set(1, 1, 1);
                centerGroup.position.set(0, 0, 0);
                centerGroup.rotation.set(0, 0, 0);
                centerGroup.scale.set(1, 1, 1);
                centerGroup.add(subject);
                scaleGroup.add(centerGroup);
                pivot.add(scaleGroup);
                subject.updateMatrixWorld(true);

                previewMaterial = new THREERef.MeshBasicMaterial({
                    color: 0xd5deea,
                    side: THREERef.DoubleSide
                });
                lineMaterial = new THREERef.LineBasicMaterial({
                    color: 0x8ec6ff
                });
                pointsMaterial = new THREERef.PointsMaterial({
                    color: 0x8ec6ff,
                    size: 0.025,
                    sizeAttenuation: true
                });
                subject.traverse((child) => {
                    if (!child) return;
                    if (child.isMesh || child.isSkinnedMesh || child.isLine || child.isPoints) {
                        child.frustumCulled = false;
                    }
                    if (child.isMesh || child.isSkinnedMesh) {
                        swappedMaterials.push({ child, original: child.material });
                        child.material = previewMaterial;
                    } else if (child.isLine) {
                        swappedMaterials.push({ child, original: child.material });
                        child.material = lineMaterial;
                    } else if (child.isPoints) {
                        swappedMaterials.push({ child, original: child.material });
                        child.material = pointsMaterial;
                    }
                });

                const box = computeRenderableBounds(subject, { includeLinesAndPoints: true, preferMeshOnly: true })
                    || computeRenderableBounds(subject, { includeLinesAndPoints: true, preferMeshOnly: false });
                if (!box || box.isEmpty()) return '';

                const size = new THREERef.Vector3();
                const center = new THREERef.Vector3();
                box.getSize(size);
                box.getCenter(center);

                centerGroup.position.set(-center.x, -center.y, -center.z);
                scaleGroup.scale.setScalar(1);
                scaleGroup.updateMatrixWorld(true);

                const maxDim = Math.max(size.x, size.y, size.z, 0.0001);
                const radius = Math.max(maxDim * 0.5, 0.0001);
                const fovRadians = (THREERef.MathUtils && typeof THREERef.MathUtils.degToRad === 'function')
                    ? THREERef.MathUtils.degToRad(camera.fov)
                    : (camera.fov * Math.PI / 180);
                const distance = Math.max((radius / Math.sin(Math.max(0.0001, fovRadians * 0.5))) * 1.42, 0.6);
                camera.near = Math.max(0.001, distance / 1024);
                camera.far = Math.max(48, distance * 20);
                camera.updateProjectionMatrix();
                const cameraDirection = new THREERef.Vector3(1.2, 0.8, 1.5).normalize();
                const candidateRotations = [
                    [-0.2, 0.55],
                    [-0.2, -0.55],
                    [0.0, 0.0],
                    [0.22, 0.0],
                    [0.22, 1.05],
                    [0.22, -1.05],
                    [-0.35, 1.35],
                    [-0.35, -1.35]
                ];
                const pixelBuffer = new Uint8Array(MATERIAL_PREVIEW_RENDER_SIZE * MATERIAL_PREVIEW_RENDER_SIZE * 4);
                let bestRotation = candidateRotations[0];
                let bestCoverage = null;
                let bestCoverageArea = -1;
                const renderForCoverage = (rotationX, rotationY, scaleScalar = 1) => {
                    pivot.rotation.set(rotationX, rotationY, 0);
                    scaleGroup.scale.setScalar(scaleScalar);
                    pivot.updateMatrixWorld(true);
                    camera.position.copy(cameraDirection).multiplyScalar(distance);
                    camera.lookAt(0, 0, 0);
                    renderer.clear();
                    renderer.render(scene, camera);
                    return measureModelPreviewCoverage(renderer, pixelBuffer);
                };

                for (let index = 0; index < candidateRotations.length; index += 1) {
                    const [rotX, rotY] = candidateRotations[index];
                    const coverage = renderForCoverage(rotX, rotY, 1);
                    const area = coverage && Number.isFinite(coverage.area) ? coverage.area : 0;
                    if (area > bestCoverageArea) {
                        bestCoverageArea = area;
                        bestCoverage = coverage;
                        bestRotation = [rotX, rotY];
                    }
                }

                let scaleScalar = 1;
                const targetCoverageRatio = 0.34;
                const targetCoverageArea = MATERIAL_PREVIEW_RENDER_SIZE * MATERIAL_PREVIEW_RENDER_SIZE * targetCoverageRatio;
                const currentCoverageArea = bestCoverage && Number.isFinite(bestCoverage.area) ? bestCoverage.area : 0;
                if (currentCoverageArea > 0) {
                    const fitScale = Math.sqrt(targetCoverageArea / currentCoverageArea);
                    scaleScalar = clampPreviewNumber(fitScale, 0.9, 18);
                }

                // Rescue pass for very tiny/empty renders: aggressively zoom by scaling the subject.
                if (!bestCoverage || currentCoverageArea < 24) {
                    const rescueScales = [2, 4, 8, 12, 16];
                    for (let index = 0; index < rescueScales.length; index += 1) {
                        const rescueScale = rescueScales[index];
                        const coverage = renderForCoverage(bestRotation[0], bestRotation[1], rescueScale);
                        const area = coverage && Number.isFinite(coverage.area) ? coverage.area : 0;
                        if (area > bestCoverageArea) {
                            bestCoverageArea = area;
                            bestCoverage = coverage;
                            scaleScalar = rescueScale;
                        }
                        if (area >= 80) break;
                    }
                }

                // One more fit after rescue to keep icons consistent across different models.
                if (bestCoverage && Number.isFinite(bestCoverage.area) && bestCoverage.area > 0) {
                    const fitScale = Math.sqrt(targetCoverageArea / bestCoverage.area);
                    scaleScalar = clampPreviewNumber(scaleScalar * fitScale, 0.9, 18);
                }

                pivot.rotation.set(bestRotation[0], bestRotation[1], 0);
                scaleGroup.scale.setScalar(scaleScalar);
                pivot.updateMatrixWorld(true);
                camera.position.copy(cameraDirection).multiplyScalar(distance);
                camera.lookAt(0, 0, 0);

                renderer.clear();
                renderer.render(scene, camera);
                try {
                    const gl = renderer.getContext();
                    if (gl && typeof gl.finish === 'function') gl.finish();
                } catch (_error) {
                    // ignore sync errors and still attempt data extraction
                }
                return canvas.toDataURL('image/png');
            } catch (_error) {
                return '';
            } finally {
                swappedMaterials.forEach(({ child, original }) => {
                    if (child) child.material = original;
                });
                if (previewMaterial && typeof previewMaterial.dispose === 'function') previewMaterial.dispose();
                if (lineMaterial && typeof lineMaterial.dispose === 'function') lineMaterial.dispose();
                if (pointsMaterial && typeof pointsMaterial.dispose === 'function') pointsMaterial.dispose();
                try { if (centerGroup) centerGroup.remove(subject); } catch (_error) { /* no-op */ }
                try { if (centerGroup) clearObjectChildren(centerGroup); } catch (_error) { /* no-op */ }
                try { if (scaleGroup) clearObjectChildren(scaleGroup); } catch (_error) { /* no-op */ }
                try { if (pivot) clearObjectChildren(pivot); } catch (_error) { /* no-op */ }
                try { if (renderer) renderer.dispose(); } catch (_error) { /* no-op */ }
                try { if (renderer && typeof renderer.forceContextLoss === 'function') renderer.forceContextLoss(); } catch (_error) { /* no-op */ }
                disposeModelPreviewObject(subject);
            }
        });
    }

    async function resolveModelPreview(filePath, options = {}) {
        const normalizedPath = normalizePath(filePath || '');
        if (!normalizedPath) return { thumbnailUrl: '' };

        const now = Date.now();
        const forceRefresh = !!(options && options.force);
        const cached = MODEL_PREVIEW_CACHE.get(normalizedPath);
        const cacheVersionMatches = !!(cached && Number(cached.pipelineVersion || 0) === MODEL_PREVIEW_PIPELINE_VERSION);
        const cachedPreviewUrl = cached && cached.ready && cached.preview && typeof cached.preview.thumbnailUrl === 'string'
            ? cached.preview.thumbnailUrl
            : '';
        const freshnessWindowMs = cachedPreviewUrl ? MODEL_PREVIEW_REVALIDATE_MS : MODEL_PREVIEW_EMPTY_RETRY_MS;
        const cacheIsFresh = !!(cached && cached.ready && (now - Number(cached.checkedAt || 0) < freshnessWindowMs));
        if (!forceRefresh && cached && cached.ready && cacheIsFresh && cacheVersionMatches) return cached.preview;
        if (cached && cached.promise) return cached.promise;

        const promise = (async () => {
            let sourceSignature = '';
            try {
                const response = await windowRef.fetch(getAssetFilePreviewUrl(normalizedPath));
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                const text = await response.text();
                sourceSignature = hashTextFNV1a(text);

                const previous = MODEL_PREVIEW_CACHE.get(normalizedPath);
                const previousReady = previous && previous.ready ? previous : null;
                const previousVersionMatches = !!(previousReady && Number(previousReady.pipelineVersion || 0) === MODEL_PREVIEW_PIPELINE_VERSION);
                const previousPreviewUrl = previousReady && previousReady.preview && typeof previousReady.preview.thumbnailUrl === 'string'
                    ? previousReady.preview.thumbnailUrl
                    : '';
                if (!forceRefresh && previousReady && previousVersionMatches && previousReady.sourceSignature === sourceSignature && !!previousPreviewUrl) {
                    const preview = previousReady.preview || { thumbnailUrl: '' };
                    MODEL_PREVIEW_CACHE.set(normalizedPath, {
                        ready: true,
                        checkedAt: Date.now(),
                        pipelineVersion: MODEL_PREVIEW_PIPELINE_VERSION,
                        sourceSignature,
                        preview
                    });
                    return preview;
                }

                const modelData = JSON.parse(text);
                const parsedModel = await parseModelObjectForPreview(modelData);
                const thumbnailUrl = parsedModel ? await renderModelPreviewThumbnail(parsedModel) : '';
                const preview = { thumbnailUrl: thumbnailUrl || '' };

                MODEL_PREVIEW_CACHE.set(normalizedPath, {
                    ready: true,
                    checkedAt: Date.now(),
                    pipelineVersion: MODEL_PREVIEW_PIPELINE_VERSION,
                    sourceSignature,
                    preview
                });
                return preview;
            } catch (_error) {
                const fallback = { thumbnailUrl: '' };
                MODEL_PREVIEW_CACHE.set(normalizedPath, {
                    ready: true,
                    checkedAt: Date.now(),
                    pipelineVersion: MODEL_PREVIEW_PIPELINE_VERSION,
                    sourceSignature: sourceSignature || '',
                    preview: fallback
                });
                return fallback;
            }
        })();

        MODEL_PREVIEW_CACHE.set(normalizedPath, { ready: false, promise });
        return promise;
    }

    function applyModelIconPreview(item, filePath) {
        if (!item) return;
        const iconImage = item.querySelector('.file-icon-model-preview');
        if (!iconImage) return;
        installModelPreviewLifecycleHooks();

        const normalizedPath = normalizePath(filePath || '');
        if (!normalizedPath) return;

        const applyPreview = (previewData) => {
            if (!iconImage.isConnected) return;
            const previewUrl = previewData && typeof previewData.thumbnailUrl === 'string'
                ? previewData.thumbnailUrl
                : '';
            iconImage.src = previewUrl || MODEL_PREVIEW_FALLBACK_ICON;
            iconImage.classList.toggle('is-model-preview-ready', !!previewUrl);
        };

        const cached = MODEL_PREVIEW_CACHE.get(normalizedPath);
        if (cached && cached.ready) {
            applyPreview(cached.preview);
            const previewUrl = cached.preview && typeof cached.preview.thumbnailUrl === 'string'
                ? cached.preview.thumbnailUrl
                : '';
            resolveModelPreview(normalizedPath, previewUrl ? {} : { force: true }).then((previewData) => {
                applyPreview(previewData);
            });
            return;
        }

        resolveModelPreview(normalizedPath).then((previewData) => {
            applyPreview(previewData);
        });
    }

    function getVisibleModelPreviewTargets() {
        const content = documentRef.getElementById('browser-content');
        if (!content) return [];
        const items = Array.from(content.querySelectorAll('.file-item[data-path]'));
        return items.filter((item) => {
            const pathValue = String(item.dataset.path || '').toLowerCase();
            return pathValue.endsWith('.model') && !!item.querySelector('.file-icon-model-preview');
        });
    }

    function refreshVisibleModelPreviews(options = {}) {
        const force = !!(options && options.force);
        const targets = getVisibleModelPreviewTargets();
        if (!targets.length) return;

        targets.forEach((target) => {
            const pathValue = normalizePath(target.dataset.path || '');
            if (!pathValue) return;
            const iconImage = target.querySelector('.file-icon-model-preview');
            if (!iconImage) return;

            resolveModelPreview(pathValue, force ? { force: true } : {}).then((previewData) => {
                if (!iconImage.isConnected) return;
                const previewUrl = previewData && typeof previewData.thumbnailUrl === 'string'
                    ? previewData.thumbnailUrl
                    : '';
                iconImage.src = previewUrl || MODEL_PREVIEW_FALLBACK_ICON;
                iconImage.classList.toggle('is-model-preview-ready', !!previewUrl);
            });
        });
    }

    function scheduleVisibleModelPreviewRefresh(options = {}) {
        const force = !!(options && options.force);
        const delayMs = Math.max(0, Number(options && options.delayMs) || 140);
        if (force && modelPreviewRefreshTimeout && typeof windowRef.clearTimeout === 'function') {
            windowRef.clearTimeout(modelPreviewRefreshTimeout);
            modelPreviewRefreshTimeout = null;
        }
        if (modelPreviewRefreshTimeout || typeof windowRef.setTimeout !== 'function') return;
        modelPreviewRefreshTimeout = windowRef.setTimeout(() => {
            modelPreviewRefreshTimeout = null;
            refreshVisibleModelPreviews({ force });
        }, delayMs);
    }

    function installModelPreviewLifecycleHooks() {
        if (modelPreviewLifecycleInstalled) return;
        modelPreviewLifecycleInstalled = true;

        if (typeof windowRef.addEventListener === 'function') {
            windowRef.addEventListener('focus', () => {
                scheduleVisibleModelPreviewRefresh({ force: true, delayMs: 80 });
            });
            windowRef.addEventListener('asset-model-preview-invalidate', (event) => {
                const detail = event && event.detail && typeof event.detail === 'object' ? event.detail : {};
                const normalizedPath = normalizePath(detail.path || '');
                if (normalizedPath) MODEL_PREVIEW_CACHE.delete(normalizedPath);
                scheduleVisibleModelPreviewRefresh({
                    force: true,
                    delayMs: Number(detail.delayMs) || 60
                });
            });
        }

        if (typeof documentRef.addEventListener === 'function') {
            documentRef.addEventListener('visibilitychange', () => {
                if (documentRef.visibilityState !== 'visible') return;
                scheduleVisibleModelPreviewRefresh({ force: true, delayMs: 80 });
            });
        }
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
            toggleWrap.classList.toggle('is-current-category', checked);
        }
        if (icon) {
            icon.classList.toggle('is-current-category', checked);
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
            actions: {
                label: 'New Action',
                action: `window.uiAddAction && window.uiAddAction('${escapedTargetPath}')`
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

    function getCategoryCreateActionInfos(categoryName, targetPath) {
        const normalizedCategory = String(categoryName || '').trim().toLowerCase();
        const escapedTargetPath = escapePathForOnClick(targetPath);
        if (normalizedCategory === 'others') {
            return [
                {
                    label: 'New Database',
                    action: `window.uiAddDatabase && window.uiAddDatabase('${escapedTargetPath}')`
                },
                {
                    label: 'New Dialogue',
                    action: `window.uiAddDialogue && window.uiAddDialogue('${escapedTargetPath}')`
                }
            ];
        }
        if (normalizedCategory === 'scripts') {
            return [
                {
                    label: 'New JavaScript',
                    action: `window.uiAddScriptAsset && window.uiAddScriptAsset('${escapedTargetPath}')`
                },
                {
                    label: 'New Python Script',
                    action: `window.uiAddPythonScriptAsset && window.uiAddPythonScriptAsset('${escapedTargetPath}')`
                },
                {
                    label: 'New HTML Interface',
                    action: `window.uiAddHTMLInterface && window.uiAddHTMLInterface('${escapedTargetPath}')`
                }
            ];
        }
        if (normalizedCategory === 'actions') {
            return [
                {
                    label: 'New Animator',
                    action: `window.uiAddAnimator && window.uiAddAnimator('${escapedTargetPath}')`
                },
                {
                    label: 'New Action Source',
                    action: `window.uiAddActionSource && window.uiAddActionSource('${escapedTargetPath}')`
                },
                {
                    label: 'New Action',
                    action: `window.uiAddAction && window.uiAddAction('${escapedTargetPath}')`
                }
            ];
        }
        const actionInfo = getCategoryCreateActionInfo(categoryName, targetPath);
        return actionInfo ? [actionInfo] : [];
    }

    function getCategoryCreateMenuItems(categoryName, targetPath) {
        const normalizedCategory = String(categoryName || '').trim().toLowerCase();
        const menuItems = [];

        if (normalizedCategory === 'materials') {
            menuItems.push({ label: 'New Material', action: () => windowRef.uiAddMaterial && windowRef.uiAddMaterial(targetPath) });
        } else if (normalizedCategory === 'scenes') {
            menuItems.push({ label: 'New Scene', action: () => windowRef.uiAddScene && windowRef.uiAddScene(targetPath) });
        } else if (normalizedCategory === 'logics') {
            menuItems.push({ label: 'New Logic', action: () => windowRef.uiAddLogic && windowRef.uiAddLogic(targetPath) });
        } else if (normalizedCategory === 'actions') {
            menuItems.push({ label: 'New Animator', action: () => windowRef.uiAddAnimator && windowRef.uiAddAnimator(targetPath) });
            menuItems.push({ label: 'New Action Source', action: () => windowRef.uiAddActionSource && windowRef.uiAddActionSource(targetPath) });
            menuItems.push({ label: 'New Action', action: () => windowRef.uiAddAction && windowRef.uiAddAction(targetPath) });
        } else if (normalizedCategory === 'scripts') {
            menuItems.push({ label: 'New JavaScript', action: () => windowRef.uiAddScriptAsset && windowRef.uiAddScriptAsset(targetPath) });
            menuItems.push({ label: 'New Python Script', action: () => windowRef.uiAddPythonScriptAsset && windowRef.uiAddPythonScriptAsset(targetPath) });
            menuItems.push({ label: 'New HTML Interface', action: () => windowRef.uiAddHTMLInterface?.(targetPath) });
        } else if (normalizedCategory === 'others') {
            menuItems.push({ label: 'New Database', action: () => windowRef.uiAddDatabase && windowRef.uiAddDatabase(targetPath) });
            menuItems.push({ label: 'New Dialogue', action: () => windowRef.uiAddDialogue && windowRef.uiAddDialogue(targetPath) });
        }

        menuItems.push({ label: 'New Folder', action: () => windowRef.uiCreateFolder && windowRef.uiCreateFolder(targetPath) });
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
            actions: { message: 'No actions here yet.', hint: 'Create, import, or move action assets into this library.' },
            materials: { message: 'No materials here yet.', hint: 'Create a material or organize this library with folders.' },
            models: { message: 'No models here yet.', hint: 'Import models into this library to see them here.' },
            others: { message: 'Nothing stored here yet.', hint: 'This library is for uncategorized project assets like databases and dialogue files.' },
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
        const actionInfos = getCategoryCreateActionInfos(resolvedCategory, targetPath);
        const hintTitle = emptyState.hint ? escapeHtmlAttribute(emptyState.hint) : '';
        const actionButton = actionInfos.length > 0
            ? `<div style="display:flex; gap:8px; justify-content:center; flex-wrap:wrap; margin-top:10px;">${actionInfos.map((info) => (
                `<button type="button" class="gc-btn-small" onclick="${info.action}">${info.label}</button>`
            )).join('')}</div>`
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
        if (VIDEO_EXTENSIONS.has(ext)) return 'textures';
        if (AUDIO_EXTENSIONS.has(ext)) return 'sounds';
        if (['js', 'mjs', 'html', 'htm', 'css'].includes(ext)) return 'scripts';
        if (ext === 'logic') return 'logics';
        if (ext === 'mat') return 'materials';
        if (ext === 'scene') return 'scenes';
        if (ext === 'prefab') return 'prefabs';
        if (ext === 'action' || ext === 'actionsrc' || ext === 'anmtr') return 'actions';
        if (ext === 'model' || MODEL_SOURCE_EXTENSIONS.has(ext)) return 'models';
        return 'others';
    }

    function getExternalAssetCategoryFromMimeType(mimeType) {
        const normalized = String(mimeType || '').trim().toLowerCase();
        if (!normalized) return '';
        if (normalized.startsWith('image/')) return 'textures';
        if (normalized.startsWith('video/')) return 'textures';
        if (normalized.startsWith('audio/')) return 'sounds';
        if (normalized.includes('javascript') || normalized === 'text/html' || normalized === 'text/css') return 'scripts';
        if (normalized.includes('json')) return 'others';
        return '';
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
            const categoryByExtension = getExternalAssetCategoryFromExtension(ext);
            return {
                name: name || (sourcePath ? String(sourcePath).split('/').pop() : ''),
                ext,
                sourcePath,
                file,
                category: categoryByMime || categoryByExtension || 'others'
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

    let clipboardTexturePasteInFlight = null;
    function pasteClipboardTexture(path = '') {
        if (clipboardTexturePasteInFlight) return clipboardTexturePasteInFlight;
        const projectRoot = getProjectRoot();
        const textureRoot = getProjectAssetCategoryPath(projectRoot, 'textures');
        const targetDirectory = getContainingProjectAssetCategory(path, projectRoot) === 'textures'
            ? normalizePath(path)
            : normalizePath(textureRoot);

        clipboardTexturePasteInFlight = (async () => {
            try {
                const result = await saveClipboardImageToTextures(targetDirectory);
                if (!result?.saved) return result;
                await loadDirectory(targetDirectory);
                refreshAssetSidebar();
                selectFile(result.destinationPath);
                showToast(`Texture pasted: ${result.fileName}`, 'success');
                return result;
            } catch (error) {
                console.error('Failed to paste texture from clipboard:', error);
                showToast(`Failed to paste texture from clipboard: ${error}`, 'error');
                return { saved: false };
            } finally {
                clipboardTexturePasteInFlight = null;
            }
        })();
        return clipboardTexturePasteInFlight;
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

    async function importWorkspaceDrop(event) {
        if (!getProjectRoot()) {
            showToast('Open a project before importing files.', 'warning');
            return;
        }
        const currentPath = documentRef.getElementById('browser-content')?.dataset.currentPath;
        try {
            const result = await handleExternalAssetDrop(event, clampAssetBrowserPath(currentPath));
            if (!result.handled) showToast('Could not read dropped files from the system. Try dropping again.', 'warning');
        } catch (error) {
            console.error('Workspace asset import failed:', error);
            showToast(`Failed to import dropped files: ${error.message || error}`, 'error');
        }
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
        const createActionInfos = getCategoryCreateActionInfos(currentCategory, normalizedPath);

        const pathLabel = relativeWithinCategory
            ? `${currentCategory} / ${relativeWithinCategory}`
            : currentCategory;
        const pathHtml = isCategoryRoot
            ? `<span id="browser-path-label">${pathLabel}</span>`
            : `<span id="browser-path-label" class="is-clickable" onclick="window.loadDirectory && window.loadDirectory('${escapedParentPath}')">.. ${pathLabel}</span>`;
        const createButtonHtml = createActionInfos.length > 0
            ? createActionInfos.map((info) => (
                `<button type="button" class="gc-btn-small browser-create-btn" onclick="${info.action}" title="${pathLabel}">${info.label}</button>`
            )).join('')
            : '';
        const searchScopeClass = currentAssetSearchCurrentCategoryOnly ? 'is-current-category' : '';

        header.innerHTML = `
            <div class="browser-header-main">
                ${pathHtml}
            </div>
            <div class="browser-header-actions">
                ${createButtonHtml}
                <input type="text" id="browser-search-input" placeholder="${searchPlaceholder}" 
                       oninput="window.filterAssetBrowserFiles && window.filterAssetBrowserFiles(this.value)">
                <label for="browser-search-scope-toggle"
                    id="browser-search-scope-toggle-wrap"
                    title="Search only current category"
                    class="${searchScopeClass}">
                    <input type="checkbox" id="browser-search-scope-toggle"
                        aria-label="Search only current category"
                        onchange="window.setAssetBrowserSearchCurrentCategoryOnly && window.setAssetBrowserSearchCurrentCategoryOnly(this.checked, { refreshSearch: true });">
                    <span id="browser-search-scope-icon"
                        class="${searchScopeClass}"></span>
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
            const response = await windowRef.fetch('/fs/list?path=' + encodeURIComponent(normalizedPath), {
                cache: 'no-store'
            });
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
                item.setAttribute('data-is-dir', file.isDir ? '1' : '0');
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
                        actionsrc: 'engine/editor/ui/icons/actionsrc.svg',
                        anmtr: 'engine/editor/ui/icons/animator.svg',
                        scene: 'engine/editor/ui/icons/scene.svg',
                        prefab: 'engine/editor/ui/icons/prefab.svg',
                        logic: 'engine/editor/ui/icons/node.svg',
                        js: 'engine/editor/ui/icons/Javascript.svg',
                        py: 'engine/editor/ui/icons/Python.svg',
                        db: 'engine/editor/ui/icons/storage.svg',
                        dialogue: 'engine/editor/ui/icons/dialogue.svg'
                    };
                    if (TEXTURE_EXTENSIONS.has(ext)) {
                        const previewUrl = getAssetFilePreviewUrl(filePath);
                        if (previewUrl) {
                            iconHTML = `<div class="file-icon file-icon-texture"><img src="${previewUrl}" class="file-icon-img" loading="lazy" decoding="async" alt="texture"></div>`;
                        }
                    } else if (ext === 'model') {
                        iconHTML = `<div class="file-icon file-icon-texture"><img src="${MODEL_PREVIEW_FALLBACK_ICON}" class="file-icon-img file-icon-model-preview" loading="lazy" decoding="async" alt="model"></div>`;
                    } else if (AUDIO_EXTENSIONS.has(ext)) {
                        iconHTML = buildMaskedAssetIcon('engine/editor/ui/icons/sound.svg');
                    } else if (ext === 'mat') {
                        iconHTML = '<div class="file-icon file-icon-material"><span class="file-material-sphere"></span></div>';
                    } else if (customIcons[ext]) {
                        iconHTML = buildMaskedAssetIcon(customIcons[ext]);
                    }
                }

                item.innerHTML = `${iconHTML}<div class="file-name">${file.name}</div>`;
                item.onclick = (event) => {
                    event.stopPropagation();
                    if (file.isDir && !event.ctrlKey && !event.metaKey && !event.shiftKey) {
                        loadDirectory(filePath);
                        return;
                    }
                    selectFile(filePath, event.ctrlKey || event.metaKey, event.shiftKey);
                };

                item.ondblclick = async (event) => {
                    if (event) {
                        event.preventDefault();
                        event.stopPropagation();
                    }
                    if (file.isDir) {
                        loadDirectory(file.path);
                        return;
                    }

                    if (isExternallyOpenableAsset(filePath)) {
                        const result = await openAssetWithConfiguredProgram(windowRef, filePath);
                        if (result.ok) return;
                        if (!result.useBuiltInEditor) {
                            showToast(`Could not open ${file.name}: ${result.error || 'unknown error'}`, 'error');
                            return;
                        }
                    }

                    if (ext === 'anmtr') {
                        windowRef.layoutMgr?.openPanel?.('animatoreditor', { openAnimatorPath: filePath });
                        windowRef.uiAnimatorEditorLoad?.(filePath);
                    } else if (ext === 'action' || ext === 'actionsrc') {
                        if (windowRef.layoutMgr && typeof windowRef.layoutMgr.openPanel === 'function') {
                            windowRef.layoutMgr.openPanel('actioneditor', {
                                fixedTitle: 'Action Editor',
                                openActionPath: filePath
                            });
                        }
                        if (typeof windowRef.uiActionEditorLoad === 'function') {
                            windowRef.uiActionEditorLoad(filePath);
                        }
                    } else if (ext === 'scene') {
                        openScene(file.path);
                    } else if (ext === 'mat') {
                        if (typeof windowRef.uiOpenMaterialShaderEditor === 'function') {
                            windowRef.uiOpenMaterialShaderEditor(filePath);
                        }
                    } else if (ext === 'prefab') {
                        if (typeof windowRef.uiEditPrefab === 'function') windowRef.uiEditPrefab(file.path);
                    } else if (['js', 'mjs', 'py', 'html', 'htm', 'css'].includes(ext)) {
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
                    } else if (ext === 'dialogue') {
                        if (windowRef.layoutMgr && typeof windowRef.layoutMgr.openPanel === 'function') {
                            windowRef.layoutMgr.openPanel('dialogueeditor', {
                                fixedTitle: 'Dialogue Editor'
                            });
                        }
                        if (typeof windowRef.uiDialogueEditorLoad === 'function') {
                            windowRef.uiDialogueEditorLoad(filePath);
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
                if (ext === 'mat' && !file.isDir) {
                    applyMaterialSpherePreview(item, filePath);
                } else if (ext === 'model' && !file.isDir) {
                    applyModelIconPreview(item, filePath);
                }
                renderedItemCount += 1;
            };

            contentDiv.renderFileItem = renderFileItem;
            data.items.forEach((file) => renderFileItem(file));
            scheduleVisibleMaterialPreviewRefresh({ force: false, delayMs: 30 });
            scheduleVisibleModelPreviewRefresh({ force: true, delayMs: 40 });
            scheduleVisibleModelPreviewRefresh({ force: true, delayMs: 420 });
            scheduleVisibleModelPreviewRefresh({ force: true, delayMs: 1200 });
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

                menuItems.push(...getCategoryCreateMenuItems(categoryName, normalizedResponsePath));

                const clipboardProbe = await readClipboardImage({ probeOnly: true });
                if (clipboardProbe.available) {
                    menuItems.push({ separator: true });
                    menuItems.push({
                        label: 'Paste From Clipboard (Ctrl+Shift+V)',
                        action: () => pasteClipboardTexture(normalizedResponsePath)
                    });
                }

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
        pasteClipboardTexture,
        invalidateMaterialPreview,
        refreshVisibleMaterialPreviews,
        refreshVisibleModelPreviews,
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
            windowRef.refreshVisibleModelAssetPreviews = (refreshOptions = {}) => scheduleVisibleModelPreviewRefresh(refreshOptions);
            return controller;
        }
    };

    controller.installGlobals();
    if (typeof windowRef.addEventListener === 'function') {
        installWorkspaceAssetDrop(windowRef, documentRef, importWorkspaceDrop);
    }
    windowRef.__assetDirectoryController = controller;
    setEditorContextValue('assetDirectoryController', controller);
    return controller;
}




