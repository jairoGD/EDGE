import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createProjectAssetHotReloadController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    if (!windowRef) return null;
    if (windowRef.__projectAssetHotReloadController) return windowRef.__projectAssetHotReloadController;

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const loadDirectory = (...args) => {
        if (typeof options.loadDirectory === 'function') return options.loadDirectory(...args);
        if (typeof windowRef.loadDirectory === 'function') return windowRef.loadDirectory(...args);
        return undefined;
    };
    const showToast = (...args) => {
        if (typeof options.showToast === 'function') return options.showToast(...args);
        if (typeof windowRef.showToast === 'function') return windowRef.showToast(...args);
        return undefined;
    };

    let activeProjectRoot = '';
    let source = null;
    let reconnectTimer = null;
    let reconnectDelayMs = 500;
    let streamSessionId = 0;
    let disposed = false;

    let processTimer = null;
    let processInFlight = false;
    let processAgain = false;
    const queuedChanges = new Map(); // path -> type
    const internallySavedAssetPaths = new Map(); // normalized path -> expiresAt

    let refreshBrowserTimer = null;
    let lastErrorToastMs = 0;

    function normalizeFsPath(value) {
        let normalized = String(value || '').trim();
        if (!normalized) return '';
        normalized = normalized.replace(/^\\\\\?\\/, '');
        normalized = normalized.replace(/^\/\/\?\//, '');
        normalized = normalized.replace(/\\/g, '/');
        normalized = normalized.replace(/\/+/g, '/');
        if (/^[A-Za-z]:\/$/.test(normalized)) return normalized;
        return normalized.replace(/\/+$/g, '');
    }

    function pathExtname(path) {
        const normalized = String(path || '').trim().toLowerCase();
        const index = normalized.lastIndexOf('.');
        if (index < 0) return '';
        const slashIndex = normalized.lastIndexOf('/');
        if (slashIndex > index) return '';
        return normalized.slice(index);
    }

    function isSameOrDescendantPath(candidatePath, rootPath) {
        const target = normalizeFsPath(candidatePath).toLowerCase();
        const root = normalizeFsPath(rootPath).toLowerCase();
        if (!target || !root) return false;
        return target === root || target.startsWith(root + '/');
    }

    function closeStream() {
        if (source) {
            try { source.close(); } catch (_error) { }
            source = null;
        }
    }

    function clearReconnectTimer() {
        if (reconnectTimer) {
            windowRef.clearTimeout(reconnectTimer);
            reconnectTimer = null;
        }
    }

    function scheduleReconnect(sessionId) {
        if (disposed) return;
        if (!activeProjectRoot) return;
        if (sessionId !== streamSessionId) return;
        clearReconnectTimer();

        const delay = Math.max(250, Math.min(4000, reconnectDelayMs));
        reconnectTimer = windowRef.setTimeout(() => {
            reconnectTimer = null;
            if (disposed) return;
            if (sessionId !== streamSessionId) return;
            connectStream(sessionId);
        }, delay);
        reconnectDelayMs = Math.min(4000, Math.floor(reconnectDelayMs * 1.6));
    }

    function buildAssetEventUrl(projectRoot) {
        const root = normalizeFsPath(projectRoot);
        return `/api/asset_events?root=${encodeURIComponent(root)}&intervalMs=350`;
    }

    function queueChange(path, type = 'modified') {
        const normalizedPath = normalizeFsPath(path);
        if (!normalizedPath) return;
        if (!activeProjectRoot || !isSameOrDescendantPath(normalizedPath, activeProjectRoot)) return;
        if (consumeInternalAssetSave(normalizedPath)) return;
        if (pathExtname(normalizedPath) === '.action' || pathExtname(normalizedPath) === '.actionsrc') {
            const EventConstructor = windowRef.CustomEvent || globalThis.CustomEvent;
            if (typeof EventConstructor === 'function') {
                windowRef.dispatchEvent(new EventConstructor('edge-action-asset-changed', {
                    detail: { path: normalizedPath, type }
                }));
            }
        }
        queuedChanges.set(normalizedPath, type);

        if (processTimer) return;
        processTimer = windowRef.setTimeout(() => {
            processTimer = null;
            processQueuedChanges();
        }, 120);
    }

    function markInternalAssetSave(path, options = {}) {
        const normalizedPath = normalizeFsPath(path);
        if (!normalizedPath) return false;
        const ttlMsRaw = Number(options.ttlMs);
        const ttlMs = Number.isFinite(ttlMsRaw) ? Math.max(250, ttlMsRaw) : 5000;
        internallySavedAssetPaths.set(normalizedPath.toLowerCase(), Date.now() + ttlMs);
        return true;
    }

    function consumeInternalAssetSave(path) {
        const normalizedPath = normalizeFsPath(path);
        if (!normalizedPath) return false;
        const key = normalizedPath.toLowerCase();
        const expiresAt = Number(internallySavedAssetPaths.get(key)) || 0;
        if (!expiresAt) return false;
        if (expiresAt >= Date.now()) return true;
        internallySavedAssetPaths.delete(key);
        return false;
    }

    function scheduleAssetBrowserRefresh() {
        if (refreshBrowserTimer) return;
        refreshBrowserTimer = windowRef.setTimeout(() => {
            refreshBrowserTimer = null;
            const browserElement = windowRef.document && windowRef.document.getElementById
                ? windowRef.document.getElementById('browser-content')
                : null;
            const currentPath = browserElement && browserElement.dataset ? browserElement.dataset.currentPath : '';
            const normalizedCurrent = normalizeFsPath(currentPath);
            if (!normalizedCurrent) return;
            if (typeof loadDirectory === 'function') {
                try {
                    loadDirectory(normalizedCurrent);
                } catch (_error) {
                    // Keep hot-reload non-blocking.
                }
            }
        }, 220);
    }

    function shouldThrottleErrorToast() {
        const now = Date.now();
        if (now - lastErrorToastMs < 4000) return true;
        lastErrorToastMs = now;
        return false;
    }

    function materialUsesTexturePath(engine, material, changedAbsoluteTexturePath) {
        if (!engine || !material || !changedAbsoluteTexturePath) return false;
        const targetAbs = normalizeFsPath(changedAbsoluteTexturePath);
        if (!targetAbs) return false;

        const compareAssetPath = (pathValue) => {
            if (!pathValue || typeof pathValue !== 'string') return false;
            const absPath = normalizeFsPath(engine.absolutizePath(pathValue));
            return absPath && absPath.toLowerCase() === targetAbs.toLowerCase();
        };

        const standardTexturePaths = material.userData && material.userData.standardTexturePaths
            ? material.userData.standardTexturePaths
            : null;
        if (standardTexturePaths && typeof standardTexturePaths === 'object') {
            const values = Object.values(standardTexturePaths);
            for (let i = 0; i < values.length; i++) {
                if (compareAssetPath(values[i])) return true;
            }
        }

        const shaderGraph = material.userData && material.userData.shaderGraph;
        if (shaderGraph && Array.isArray(shaderGraph.nodes)) {
            for (let i = 0; i < shaderGraph.nodes.length; i++) {
                const node = shaderGraph.nodes[i];
                if (!node || typeof node !== 'object') continue;
                if (String(node.type || '').trim() !== 'imageTexture') continue;
                if (compareAssetPath(node.path)) return true;
            }
        }

        return false;
    }

    async function refreshMaterialPaths(engine, absoluteMaterialPaths = []) {
        if (!engine || !Array.isArray(absoluteMaterialPaths) || absoluteMaterialPaths.length === 0) return;

        const uniquePaths = Array.from(new Set(absoluteMaterialPaths
            .map((path) => normalizeFsPath(path))
            .filter(Boolean)));
        if (uniquePaths.length === 0) return;

        uniquePaths.forEach((absPath) => {
            if (engine.materialCache && typeof engine.materialCache.delete === 'function') {
                engine.materialCache.delete(absPath);
            }
            if (engine.pendingMaterials && typeof engine.pendingMaterials.delete === 'function') {
                engine.pendingMaterials.delete(absPath);
            }
        });

        const affectedObjects = [];
        const affectedSet = new Set();
        const isUsingMaterial = (gameObject, absMatPath) => {
            if (!gameObject || !absMatPath) return false;
            if (gameObject.materialPath && normalizeFsPath(engine.absolutizePath(gameObject.materialPath)).toLowerCase() === absMatPath.toLowerCase()) {
                return true;
            }
            if (Array.isArray(gameObject.materialSlots)) {
                for (let i = 0; i < gameObject.materialSlots.length; i++) {
                    const slotPath = gameObject.materialSlots[i];
                    if (!slotPath) continue;
                    const absSlotPath = normalizeFsPath(engine.absolutizePath(slotPath));
                    if (absSlotPath.toLowerCase() === absMatPath.toLowerCase()) return true;
                }
            }
            return false;
        };

        if (Array.isArray(engine.gameObjects)) {
            engine.gameObjects.forEach((gameObject) => {
                for (let i = 0; i < uniquePaths.length; i++) {
                    if (isUsingMaterial(gameObject, uniquePaths[i])) {
                        if (!affectedSet.has(gameObject.uuid)) {
                            affectedSet.add(gameObject.uuid);
                            affectedObjects.push(gameObject);
                        }
                        break;
                    }
                }
            });
        }

        if (affectedObjects.length > 0 && typeof engine.applyMaterialsToMesh === 'function') {
            await Promise.all(affectedObjects.map((go) => engine.applyMaterialsToMesh(go).catch(() => null)));
        }

        if (Array.isArray(engine.gameObjects)) {
            engine.gameObjects.forEach((gameObject) => {
                const instancer = gameObject?.gpuInstancer;
                if (!instancer || typeof instancer.usesMaterialPath !== 'function') return;
                if (uniquePaths.some((absPath) => instancer.usesMaterialPath(absPath))) {
                    instancer.requestRebuild('source-material-change');
                }
            });
        }

        if (typeof engine.updateLighting === 'function') {
            engine.updateLighting();
        }
    }

    async function reloadModelPaths(engine, absoluteModelPaths = []) {
        if (!engine || !Array.isArray(absoluteModelPaths) || absoluteModelPaths.length === 0) return;
        const uniquePaths = Array.from(new Set(absoluteModelPaths
            .map((path) => normalizeFsPath(path))
            .filter(Boolean)));
        if (uniquePaths.length === 0) return;

        uniquePaths.forEach((absPath) => {
            if (engine.assetCache && typeof engine.assetCache.delete === 'function') engine.assetCache.delete(absPath);
            if (engine.pendingLoads && typeof engine.pendingLoads.delete === 'function') engine.pendingLoads.delete(absPath);
            if (engine.materialDiscoveryCache && typeof engine.materialDiscoveryCache.delete === 'function') {
                engine.materialDiscoveryCache.delete(absPath);
            }
            if (engine.modelRenderableCountCache && typeof engine.modelRenderableCountCache.delete === 'function') {
                engine.modelRenderableCountCache.delete(absPath);
            }
        });

        const affectedObjects = [];
        const affectedSet = new Set();
        const affectedInstancers = [];
        const affectedInstancerSet = new Set();
        const objectUsesModelPath = (gameObject, absModelPath) => {
            if (!gameObject || !gameObject.meshPath) return false;
            const absPath = normalizeFsPath(engine.absolutizePath(gameObject.meshPath));
            return absPath.toLowerCase() === absModelPath.toLowerCase();
        };
        const instancerUsesModelPath = (gameObject, absModelPath) => {
            const layers = gameObject?.gpuInstancer?.layers;
            if (!Array.isArray(layers)) return false;
            return layers.some((layer) => {
                if (!layer?.modelPath) return false;
                const absPath = normalizeFsPath(engine.absolutizePath(layer.modelPath));
                return absPath.toLowerCase() === absModelPath.toLowerCase();
            });
        };

        if (Array.isArray(engine.gameObjects)) {
            engine.gameObjects.forEach((gameObject) => {
                for (let i = 0; i < uniquePaths.length; i++) {
                    if (objectUsesModelPath(gameObject, uniquePaths[i])) {
                        if (!affectedSet.has(gameObject.uuid)) {
                            affectedSet.add(gameObject.uuid);
                            affectedObjects.push(gameObject);
                        }
                    }
                    if (instancerUsesModelPath(gameObject, uniquePaths[i]) && !affectedInstancerSet.has(gameObject.uuid)) {
                        affectedInstancerSet.add(gameObject.uuid);
                        affectedInstancers.push(gameObject.gpuInstancer);
                    }
                }
            });
        }

        if (affectedObjects.length > 0 && typeof engine.loadMeshForObject === 'function') {
            await Promise.all(affectedObjects.map((go) => engine.loadMeshForObject(go, true)));
        }
        affectedInstancers.forEach((instancer) => instancer.requestRebuild('source-model-change'));
    }

    async function reloadAudioPaths(engine, absoluteAudioPaths = []) {
        if (!engine || !Array.isArray(absoluteAudioPaths) || absoluteAudioPaths.length === 0) return;
        const uniquePaths = Array.from(new Set(absoluteAudioPaths
            .map((path) => normalizeFsPath(path))
            .filter(Boolean)));
        if (uniquePaths.length === 0) return;

        const normalizeSound = (pathValue) => {
            if (!engine || typeof engine._normalizeSoundPath !== 'function') return null;
            return engine._normalizeSoundPath(pathValue);
        };

        const keysToClear = new Set();
        uniquePaths.forEach((absPath) => {
            const normalized = normalizeSound(absPath);
            if (normalized && normalized.cacheKey) keysToClear.add(normalized.cacheKey);
        });

        keysToClear.forEach((cacheKey) => {
            if (engine.audioBufferCache && typeof engine.audioBufferCache.delete === 'function') {
                engine.audioBufferCache.delete(cacheKey);
            }
            if (engine.pendingAudioBufferLoads && typeof engine.pendingAudioBufferLoads.delete === 'function') {
                engine.pendingAudioBufferLoads.delete(cacheKey);
            }
        });

        if (!Array.isArray(engine.gameObjects)) return;
        for (let i = 0; i < engine.gameObjects.length; i++) {
            const gameObject = engine.gameObjects[i];
            if (!gameObject || gameObject.type !== 'Speaker' || !gameObject.soundPath) continue;
            const normalized = normalizeSound(gameObject.soundPath);
            if (!normalized || !normalized.cacheKey || !keysToClear.has(normalized.cacheKey)) continue;

            if (typeof gameObject.stopRuntimeSound === 'function') {
                gameObject.stopRuntimeSound(engine);
            }
            if (typeof gameObject.updateAudioPlayback === 'function') {
                gameObject.updateAudioPlayback(engine);
            }
        }
    }

    async function reloadPrefabPaths(engine, absolutePrefabPaths = []) {
        if (!engine || !Array.isArray(absolutePrefabPaths) || absolutePrefabPaths.length === 0) return;
        if (typeof engine.notifyPrefabDefinitionChanged !== 'function') return;

        const uniquePaths = Array.from(new Set(absolutePrefabPaths
            .map((path) => normalizeFsPath(path))
            .filter(Boolean)));
        if (uniquePaths.length === 0) return;

        await Promise.all(uniquePaths.map((prefabPath) => (
            engine.notifyPrefabDefinitionChanged(prefabPath, {
                prewarm: true,
                refreshProxyVisuals: true,
                runtimeWarmup: true
            }).catch(() => null)
        )));
    }

    async function processAssetChanges(changes) {
        const engine = getEngine();
        if (!engine || !Array.isArray(changes) || changes.length === 0) return;

        const materialPaths = new Set();
        const modelPaths = new Set();
        const texturePaths = new Set();
        const audioPaths = new Set();
        const prefabPaths = new Set();

        for (let i = 0; i < changes.length; i++) {
            const entry = changes[i];
            const absPath = normalizeFsPath(entry && entry.path);
            if (!absPath) continue;
            if (!isSameOrDescendantPath(absPath, activeProjectRoot)) continue;

            const ext = pathExtname(absPath);
            if (ext === '.mat') {
                materialPaths.add(absPath);
            } else if (ext === '.model' || ext === '.fbx' || ext === '.glb' || ext === '.gltf' || ext === '.obj') {
                modelPaths.add(absPath);
            } else if (ext === '.prefab') {
                prefabPaths.add(absPath);
            } else if (ext === '.png' || ext === '.jpg' || ext === '.jpeg' || ext === '.webp' || ext === '.gif' || ext === '.bmp' || ext === '.tga' || ext === '.ktx' || ext === '.ktx2' || ext === '.avif') {
                texturePaths.add(absPath);
            } else if (ext === '.wav' || ext === '.ogg' || ext === '.mp3' || ext === '.m4a' || ext === '.aac' || ext === '.flac') {
                audioPaths.add(absPath);
            }
        }

        // Bump texture version so TextureLoader request URL changes and cannot reuse stale URL cache.
        if (texturePaths.size > 0 && typeof engine.setManagedTextureAssetVersion === 'function') {
            const nextVersion = Date.now();
            texturePaths.forEach((texturePath) => {
                try {
                    engine.setManagedTextureAssetVersion(texturePath, nextVersion);
                } catch (_error) {
                    // Keep hot-reload resilient.
                }
            });
        }

        if (texturePaths.size > 0 && engine.guiManager && typeof engine.guiManager.invalidateTextureAsset === 'function') {
            texturePaths.forEach((texturePath) => {
                try {
                    engine.guiManager.invalidateTextureAsset(texturePath);
                } catch (_error) {
                    // A GUI texture refresh must not block other asset reloads.
                }
            });
        }

        if (texturePaths.size > 0 && typeof windowRef.uiInvalidateProjectGUITexture === 'function') {
            texturePaths.forEach((texturePath) => {
                try {
                    windowRef.uiInvalidateProjectGUITexture(texturePath);
                } catch (_error) {
                    // Keep the visual GUI editor independent from runtime GUI refreshes.
                }
            });
        }

        if (texturePaths.size > 0 && engine.materialCache && typeof engine.materialCache.forEach === 'function') {
            const affectedMaterials = new Set();
            const textureArray = Array.from(texturePaths);
            engine.materialCache.forEach((material, materialAbsPath) => {
                for (let i = 0; i < textureArray.length; i++) {
                    if (materialUsesTexturePath(engine, material, textureArray[i])) {
                        affectedMaterials.add(normalizeFsPath(materialAbsPath));
                        break;
                    }
                }
            });
            affectedMaterials.forEach((path) => materialPaths.add(path));
        }

        await refreshMaterialPaths(engine, Array.from(materialPaths));
        await reloadModelPaths(engine, Array.from(modelPaths));
        await reloadAudioPaths(engine, Array.from(audioPaths));
        await reloadPrefabPaths(engine, Array.from(prefabPaths));

        if ((materialPaths.size + modelPaths.size + texturePaths.size + audioPaths.size + prefabPaths.size) > 0) {
            scheduleAssetBrowserRefresh();
        }
    }

    async function processQueuedChanges() {
        if (processInFlight) {
            processAgain = true;
            return;
        }
        processInFlight = true;
        try {
            do {
                processAgain = false;
                const batch = Array.from(queuedChanges.entries()).map(([path, type]) => ({ path, type }));
                queuedChanges.clear();
                if (batch.length > 0) {
                    await processAssetChanges(batch);
                }
            } while (processAgain || queuedChanges.size > 0);
        } catch (error) {
            if (!shouldThrottleErrorToast()) {
                showToast(`Asset hot reload failed: ${error && error.message ? error.message : error}`, 'error');
            }
        } finally {
            processInFlight = false;
        }
    }

    function connectStream(sessionId) {
        if (disposed) return;
        if (!activeProjectRoot) return;
        if (typeof windowRef.EventSource !== 'function') {
            if (!shouldThrottleErrorToast()) {
                showToast('Asset hot reload is not supported in this browser.', 'warning');
            }
            return;
        }

        closeStream();
        const url = buildAssetEventUrl(activeProjectRoot);
        const eventSource = new windowRef.EventSource(url);
        source = eventSource;

        eventSource.addEventListener('ready', () => {
            if (sessionId !== streamSessionId) return;
            reconnectDelayMs = 500;
        });

        eventSource.addEventListener('asset-change-batch', (event) => {
            if (sessionId !== streamSessionId) return;
            let payload = null;
            try {
                payload = event && event.data ? JSON.parse(event.data) : null;
            } catch (_error) {
                payload = null;
            }
            const changes = payload && Array.isArray(payload.changes) ? payload.changes : [];
            for (let i = 0; i < changes.length; i++) {
                const change = changes[i];
                if (!change || typeof change !== 'object') continue;
                queueChange(change.path, change.type || 'modified');
            }
        });

        eventSource.onerror = () => {
            if (sessionId !== streamSessionId) return;
            closeStream();
            scheduleReconnect(sessionId);
        };
    }

    function startWatching(projectRoot) {
        const normalizedRoot = normalizeFsPath(projectRoot);
        if (!normalizedRoot) {
            stopWatching();
            return false;
        }
        if (activeProjectRoot.toLowerCase() === normalizedRoot.toLowerCase() && source) {
            return true;
        }

        activeProjectRoot = normalizedRoot;
        streamSessionId += 1;
        reconnectDelayMs = 500;
        clearReconnectTimer();
        connectStream(streamSessionId);
        return true;
    }

    function stopWatching() {
        activeProjectRoot = '';
        streamSessionId += 1;
        clearReconnectTimer();
        closeStream();
        queuedChanges.clear();
        internallySavedAssetPaths.clear();
        processAgain = false;

        if (processTimer) {
            windowRef.clearTimeout(processTimer);
            processTimer = null;
        }
        if (refreshBrowserTimer) {
            windowRef.clearTimeout(refreshBrowserTimer);
            refreshBrowserTimer = null;
        }
    }

    function getState() {
        return {
            activeProjectRoot,
            connected: !!source
        };
    }

    function dispose() {
        disposed = true;
        stopWatching();
    }

    const controller = {
        markInternalAssetSave,
        startWatching,
        stopWatching,
        getState,
        dispose,
        installGlobals() {
            windowRef.startProjectAssetHotReload = startWatching;
            windowRef.stopProjectAssetHotReload = stopWatching;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__projectAssetHotReloadController = controller;
    setEditorContextValue('projectAssetHotReloadController', controller);
    return controller;
}
