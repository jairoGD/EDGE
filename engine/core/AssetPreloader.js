import * as THREE from 'three';
import { applyActionCurveHandlesToClip } from '../shared/ActionCurveHandles.js?v=6';

export class AssetPreloader {
    constructor(engine) {
        this.engine = engine;
        this.handlers = new Map(); // Maps node type to extraction function
        this.cache = new Map(); // Maps absolute URL to parsed asset
        this.pendingRequests = new Map(); // Maps URL to Promise

        // Register default handlers
        this.registerDefaultHandlers();
    }

    registerDefaultHandlers() {
        // Register EDGE-play-action to fetch the .action file
        this.registerHandler('EDGE-play-action', (node) => {
            if (node && node.data && node.data.actionName) {
                const actionName = node.data.actionName;
                const engineRoot = this.engine && this.engine.projectRoot ? String(this.engine.projectRoot) : '';
                const windowRoot = (typeof window !== 'undefined' && window.projectRoot) ? String(window.projectRoot) : '';
                const projectRoot = (windowRoot || engineRoot).replace(/\\/g, '/').replace(/\/+$/, '');
                if (projectRoot) {
                    const actionPath = projectRoot + '/actions/' + actionName + '.action';
                    return [{
                        url: `/fs/read?path=${encodeURIComponent(actionPath)}`,
                        cacheKey: actionPath,
                        parser: async (res) => {
                            const json = await res.json();
                            const clip = applyActionCurveHandlesToClip(THREE, THREE.AnimationClip.parse(json), json);
                            clip.name = actionName;
                            return clip;
                        }
                    }];
                }
            }
            return [];
        });
        this.registerHandler('EDGE-add-objects', (node) => {
            const prefabRef = node && node.data ? node.data.prefabPath : '';
            const normalizedPath = this.engine.normalizePrefabAssetPath(prefabRef);
            if (!normalizedPath) return [];

            const absolutePath = this.engine.absolutizePath(normalizedPath);
            return [{
                url: `/fs/read?path=${encodeURIComponent(absolutePath)}`,
                cacheKey: absolutePath,
                parser: async (res) => {
                    const prefabJson = JSON.parse(await res.text());
                    await this.engine.preloadPrefabRuntimeAssets(prefabJson);
                    return prefabJson;
                }
            }];
        });
        this.registerHandler('EDGE-get-database', (node) => {
            const databaseRef = node && node.data ? node.data.path : '';
            const normalizedPath = this.engine.normalizeDatabaseAssetPath(databaseRef);
            if (!normalizedPath) return [];

            const absolutePath = this.engine.absolutizePath(normalizedPath);
            return [{
                url: `/fs/read?path=${encodeURIComponent(absolutePath)}`,
                cacheKey: absolutePath,
                parser: async (res) => {
                    const text = await res.text();
                    const content = String(text || '').trim();
                    if (!content) return [];
                    let parsed = null;
                    try {
                        parsed = JSON.parse(content);
                    } catch (_jsonError) {
                        parsed = Function('"use strict"; return (' + content + ');')();
                    }
                    return Array.isArray(parsed) ? parsed : [];
                }
            }];
        });
        const normalizeCallablePath = (rawPath, extension, defaultFolder) => {
            const ext = String(extension || '').trim().toLowerCase();
            const folder = String(defaultFolder || '').trim().replace(/^\/+|\/+$/g, '');
            let normalized = String(rawPath == null ? '' : rawPath).trim().replace(/\\/g, '/');
            if (!normalized) return '';
            const lowerNormalized = normalized.toLowerCase();
            const acceptsPythonScript = ext === '.js' && lowerNormalized.endsWith('.py');
            if (!acceptsPythonScript && !lowerNormalized.endsWith(ext)) normalized += ext;
            if (!/^[a-zA-Z]:\//.test(normalized) && !normalized.startsWith('/') && folder && !normalized.includes('/')) {
                normalized = `${folder}/${normalized}`;
            }
            return normalized.replace(/^\.?\//, '');
        };
        const registerCallableScriptHandler = (nodeType, fieldId, extension, defaultFolder) => {
            this.registerHandler(nodeType, (node) => {
                const assetRef = node && node.data ? node.data[fieldId] : '';
                const normalizedPath = normalizeCallablePath(assetRef, extension, defaultFolder);
                if (!normalizedPath || !this.engine || typeof this.engine.loadProjectScriptAsset !== 'function') return [];
                const absolutePath = typeof this.engine.absolutizePath === 'function'
                    ? this.engine.absolutizePath(normalizedPath)
                    : normalizedPath;
                return [{
                    cacheKey: absolutePath || normalizedPath,
                    promise: async () => this.engine.loadProjectScriptAsset(normalizedPath)
                }];
            });
        };
        registerCallableScriptHandler('EDGE-run-logic', 'logicPath', '.logic', 'logics');
        registerCallableScriptHandler('EDGE-run-script', 'scriptPath', '.js', 'scripts');
    }

    /**
     * Registers a modular extractor for a particular logic node type.
     * @param {string} nodeType - e.g., 'EDGE-play-action'
     * @param {Function} extractor - A function that takes a node object and returns an array of { url, cacheKey, parser }
     */
    registerHandler(nodeType, extractor) {
        this.handlers.set(nodeType, extractor);
    }

    /**
     * Retrieves an asset from the synchronous cache.
     * @param {string} cacheKey - The absolute path / key of the asset.
     * @returns {any} The parsed asset (e.g., AnimationClip), or null if not loaded.
     */
    getAsset(cacheKey) {
        return this.cache.get(cacheKey) || null;
    }

    invalidateAsset(cacheKey, options = {}) {
        const clearPending = options && options.clearPending === true;
        let changed = false;

        if (this.cache.delete(cacheKey)) changed = true;
        if (clearPending && this.pendingRequests.delete(cacheKey)) changed = true;

        return changed;
    }

    /**
     * Iterates through a logic graph JSON and finds required assets.
     * @param {Object} logicJson - The logic graph graph data.
     * @returns {Promise<void>} Resolves when all discovered assets are preloaded.
     */
    async preloadFromLogic(logicJson) {
        if (!logicJson) return;

        // Support both states array (new format) and flat nodes (old format)
        let allNodes = [];
        if (logicJson.states && Array.isArray(logicJson.states)) {
            logicJson.states.forEach(state => {
                if (state.nodes) allNodes = allNodes.concat(state.nodes);
            });
        } else if (logicJson.nodes) {
            allNodes = logicJson.nodes;
        }

        const loadPromises = [];

        for (const node of allNodes) {
            const handler = this.handlers.get(node.type);
            if (handler) {
                try {
                    const assetRequests = handler(node);
                    if (assetRequests && Array.isArray(assetRequests)) {
                        for (const req of assetRequests) {
                            if (req && typeof req.promise === 'function') {
                                const requestPromise = Promise.resolve()
                                    .then(() => req.promise())
                                    .then((asset) => {
                                        if (req.cacheKey && asset) this.cache.set(req.cacheKey, asset);
                                        return asset;
                                    });
                                loadPromises.push(requestPromise);
                            } else {
                                loadPromises.push(this.loadAsset(req.url, req.cacheKey, req.parser));
                            }
                        }
                    }
                } catch (e) {
                    console.error(`[AssetPreloader] Error in handler for ${node.type}:`, e);
                }
            }
        }

        if (loadPromises.length > 0) {
            await Promise.allSettled(loadPromises);
        }
    }

    /**
     * Handles the fetching and caching of a singular asset.
     */
    async loadAsset(url, cacheKey, parser, options = {}) {
        const forceReload = options && options.forceReload === true;

        if (!forceReload && this.cache.has(cacheKey)) {
            return this.cache.get(cacheKey);
        }

        // Deduplicate requests
        if (!forceReload && this.pendingRequests.has(cacheKey)) {
            return this.pendingRequests.get(cacheKey);
        }

        const loadPromise = (async () => {
            let httpStatus = 0;
            try {
                const response = await fetch(url);
                if (!response.ok) {
                    httpStatus = response.status;
                    throw new Error(`HTTP ${response.status}`);
                }
                const parsedObject = await parser(response);
                this.cache.set(cacheKey, parsedObject);
                return parsedObject;
            } catch (e) {
                const root = String(this.engine?.projectRoot || '').replace(/\\/g, '/').replace(/\/+$/, '');
                const path = String(cacheKey || url || '').replace(/\\/g, '/');
                const label = root && path.toLowerCase().startsWith(`${root.toLowerCase()}/`)
                    ? path.slice(root.length + 1) : path;
                const reason = httpStatus === 404 ? 'Asset not found'
                    : httpStatus ? `Could not load asset (HTTP ${httpStatus})`
                        : `Could not load asset: ${e?.message || String(e)}`;
                console.error(`[AssetPreloader] ${reason}: ${label}`);
                return null;
            } finally {
                this.pendingRequests.delete(cacheKey);
            }
        })();

        this.pendingRequests.set(cacheKey, loadPromise);
        return loadPromise;
    }
}


