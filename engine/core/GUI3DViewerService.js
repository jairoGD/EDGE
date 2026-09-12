const DEFAULT_MAX_RESOLUTION = 512;
const DEFAULT_RENDER_SCALE = 0.75;
const DEFAULT_RENDER_FPS = 30;

function clamp(value, min, max, fallback = min) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return fallback;
    return Math.max(min, Math.min(max, numeric));
}

function normalizePath(value) {
    return typeof value === 'string' ? value.trim().replace(/\\/g, '/') : '';
}

function normalizeSourceMode(value) {
    return String(value || '').trim().toLowerCase() === 'scene' ? 'scene' : 'asset';
}

function normalizeSceneAnimationMode(value) {
    return String(value || '').trim().toLowerCase() === 'action' ? 'action' : 'scene';
}

function getHierarchySignature(root) {
    if (!root?.traverse) return '';
    const parts = [];
    root.traverse((node) => {
        if (!node) return;
        parts.push([
            node.uuid || '',
            node.type || '',
            node.name || ''
        ].join(':'));
    });
    return parts.join('|');
}

function getWidgetSourceSignature(widget) {
    const sourceMode = normalizeSourceMode(widget?.viewerSourceMode);
    return [
        sourceMode,
        normalizePath(widget?.modelPath),
        String(widget?.sceneObjectId || '').trim(),
        String(widget?.sceneObjectName || '').trim(),
        sourceMode === 'scene' ? normalizeSceneAnimationMode(widget?.viewerSceneAnimationMode) : 'action',
        normalizePath(widget?.actionPath)
    ].join('|');
}

function getAnimationSettingsSignature(widget) {
    return [
        widget?.animationPlaying === false ? 0 : 1,
        widget?.animationLoop === false ? 0 : 1,
        clamp(widget?.animationSpeed, 0, 100, 1)
    ].join('|');
}

function resolveStaticBuildAssetUrl(assetPath) {
    const buildConfig = typeof globalThis !== 'undefined' ? globalThis.__EDGEBuildConfig || null : null;
    if (!buildConfig) return '';
    let normalized = normalizePath(assetPath);
    if (!normalized) return '';
    const absoluteRoot = normalizePath(buildConfig.projectAbsoluteRoot).replace(/\/$/, '');
    const projectRoot = normalizePath(buildConfig.projectRoot).replace(/^\/+|\/+$/g, '');
    if (absoluteRoot && normalized.toLowerCase().startsWith(absoluteRoot.toLowerCase())) {
        normalized = normalized.slice(absoluteRoot.length).replace(/^\/+/, '');
    }
    if (!normalized.toLowerCase().startsWith('engine/') && projectRoot && !normalized.toLowerCase().startsWith(`${projectRoot.toLowerCase()}/`)) {
        normalized = `${projectRoot}/${normalized.replace(/^\/+/, '')}`;
    }
    normalized = normalized.replace(/^\/+/, '');
    let url = `./${normalized.split('/').filter(Boolean).map(encodeURIComponent).join('/')}`;
    const cacheKey = String(buildConfig.assetCacheKey || buildConfig.generatedAt || '').trim();
    if (cacheKey) url += `?v=${encodeURIComponent(cacheKey)}`;
    const bridge = globalThis.__EDGEWebBuildFsBridge;
    return typeof bridge?.resolveAssetUrl === 'function' ? (bridge.resolveAssetUrl(url) || url) : url;
}

function resolveAssetFetchPath(engine, assetPath) {
    const normalized = normalizePath(assetPath);
    if (!normalized) return '';
    if (/^(?:data:|blob:|https?:)/i.test(normalized)) return normalized;
    const staticBuildUrl = resolveStaticBuildAssetUrl(normalized);
    if (staticBuildUrl) return staticBuildUrl;
    if (normalized.startsWith('engine/') || normalized.includes('/engine/')) {
        const match = normalized.match(/engine\/.+$/i);
        return match ? match[0] : normalized;
    }
    const absolute = typeof engine?.absolutizePath === 'function'
        ? engine.absolutizePath(normalized)
        : normalized;
    return `/fs/read?path=${encodeURIComponent(String(absolute || normalized).replace(/\\/g, '/'))}`;
}

/**
 * Renders every GUI 3D Viewer through one low-cost WebGL context. Each result is
 * copied into a regular 2D canvas so widgets can keep normal DOM stacking,
 * clipping, backgrounds, borders and children.
 */
export class GUI3DViewerService {
    constructor(options = {}) {
        this.getEngine = typeof options.getEngine === 'function'
            ? options.getEngine
            : () => options.engine || null;
        this.entries = new Map();
        this.renderer = null;
        this.renderCanvas = null;
        this.THREE = null;
        this.SkeletonUtils = null;
        this.applyActionCurveHandlesToClip = null;
        this.dependenciesPromise = null;
        this.modelTemplatePromises = new Map();
        this.actionClipPromises = new Map();
        this.rafHandle = null;
        this.lastTimestamp = 0;
        this.active = true;
        this.disposed = false;
        this.resizeObserver = typeof ResizeObserver === 'function'
            ? new ResizeObserver(() => this.requestFrame())
            : null;
        this.boundTick = (timestamp) => this.tick(timestamp);
    }

    async ensureDependencies() {
        if (this.THREE && this.SkeletonUtils) return true;
        if (this.dependenciesPromise) return this.dependenciesPromise;
        this.dependenciesPromise = Promise.all([
            import('three'),
            import('three/addons/utils/SkeletonUtils.js'),
            import('../shared/ActionCurveHandles.js?v=1')
        ]).then(([THREE, SkeletonUtils, actionCurves]) => {
            if (this.disposed) return false;
            this.THREE = THREE;
            this.SkeletonUtils = SkeletonUtils;
            this.applyActionCurveHandlesToClip = actionCurves.applyActionCurveHandlesToClip || null;
            return true;
        }).catch((error) => {
            console.warn('[GUI3DViewer] Failed to initialize Three.js renderer.', error);
            return false;
        });
        return this.dependenciesPromise;
    }

    ensureRenderer() {
        if (this.renderer || !this.THREE || typeof document === 'undefined') return this.renderer;
        this.renderCanvas = document.createElement('canvas');
        this.renderer = new this.THREE.WebGLRenderer({
            canvas: this.renderCanvas,
            alpha: true,
            antialias: false,
            depth: true,
            stencil: false,
            powerPreference: 'low-power',
            preserveDrawingBuffer: true
        });
        this.renderer.setPixelRatio(1);
        this.renderer.autoClear = false;
        this.renderer.shadowMap.enabled = false;
        if ('outputColorSpace' in this.renderer && this.THREE.SRGBColorSpace) {
            this.renderer.outputColorSpace = this.THREE.SRGBColorSpace;
        }
        const engineRenderer = this.getEngine()?.renderer;
        if (engineRenderer) {
            if ('toneMapping' in engineRenderer) this.renderer.toneMapping = engineRenderer.toneMapping;
            if ('toneMappingExposure' in engineRenderer) this.renderer.toneMappingExposure = engineRenderer.toneMappingExposure;
        }
        return this.renderer;
    }

    register(canvas, widget, options = {}) {
        if (!canvas || !widget || this.disposed) return null;
        let entry = this.entries.get(canvas);
        if (!entry) {
            entry = {
                canvas,
                widget,
                options,
                sourceSignature: '',
                animationSettingsSignature: '',
                sourceToken: 0,
                visualGeneration: 0,
                sceneActionLoadingGeneration: -1,
                sourceObject: null,
                sourceHierarchySignature: '',
                visualRoot: null,
                visualNodes: [],
                sourceNodes: [],
                scene: null,
                camera: null,
                modelGroup: null,
                mixer: null,
                action: null,
                loadState: 'idle',
                error: '',
                boundsRadius: 1,
                needsRender: true,
                lastRenderTime: -Infinity,
                lastAnimationUpdateTime: 0,
                lastRotationUpdateTime: 0,
                lastSceneSyncTime: 0,
                lastHierarchyCheckTime: 0,
                rotationAngle: 0,
                lastWidth: 0,
                lastHeight: 0
            };
            this.entries.set(canvas, entry);
            this.resizeObserver?.observe(canvas);
        } else {
            entry.widget = widget;
            entry.options = options;
            entry.needsRender = true;
        }
        canvas.dataset.edgeGui3dViewer = widget.id || '';
        this.requestFrame();
        return entry;
    }

    unregister(canvas) {
        const entry = this.entries.get(canvas);
        if (!entry) return false;
        this.resizeObserver?.unobserve(canvas);
        this.releaseEntry(entry);
        this.entries.delete(canvas);
        return true;
    }

    pruneDisconnected() {
        this.entries.forEach((entry, canvas) => {
            if (canvas?.isConnected) return;
            this.unregister(canvas);
        });
    }

    requestFrame() {
        if (this.disposed || !this.active || this.rafHandle !== null || typeof requestAnimationFrame !== 'function') return;
        this.rafHandle = requestAnimationFrame(this.boundTick);
    }

    setActive(active = true) {
        this.active = active !== false;
        if (!this.active && this.rafHandle !== null && typeof cancelAnimationFrame === 'function') {
            cancelAnimationFrame(this.rafHandle);
            this.rafHandle = null;
        }
        if (this.active) this.requestFrame();
    }

    resolveSceneObject(widget) {
        const engine = this.getEngine();
        const objects = Array.isArray(engine?.gameObjects) ? engine.gameObjects : [];
        const objectId = String(widget?.sceneObjectId || '').trim();
        const objectName = String(widget?.sceneObjectName || '').trim();
        if (objectId) {
            const match = objects.find((entry) => String(entry?.uuid || entry?.id || '') === objectId);
            if (match) return match;
        }
        return objectName ? objects.find((entry) => String(entry?.name || '') === objectName) || null : null;
    }

    createEntryScene(entry) {
        if (entry.scene || !this.THREE) return;
        const THREE = this.THREE;
        entry.scene = new THREE.Scene();
        entry.camera = new THREE.PerspectiveCamera(35, 1, 0.01, 10000);
        entry.camera.layers.enableAll();
        entry.modelGroup = new THREE.Group();
        entry.scene.add(entry.modelGroup);

        const ambient = new THREE.AmbientLight(0xffffff, 1.15);
        const key = new THREE.DirectionalLight(0xffffff, 2.1);
        key.position.set(3, 4, 5);
        const fill = new THREE.DirectionalLight(0x9fc5ff, 0.65);
        fill.position.set(-4, 1, -2);
        entry.scene.add(ambient, key, fill);
        entry.ambientLight = ambient;
        entry.keyLight = key;
        entry.fillLight = fill;
    }

    releaseVisual(entry) {
        entry.visualGeneration += 1;
        entry.sceneActionLoadingGeneration = -1;
        if (entry.action) entry.action.stop();
        if (entry.mixer) {
            entry.mixer.stopAllAction();
            if (entry.visualRoot) entry.mixer.uncacheRoot(entry.visualRoot);
        }
        entry.action = null;
        entry.mixer = null;
        if (entry.visualRoot?.parent) entry.visualRoot.parent.remove(entry.visualRoot);
        entry.visualRoot = null;
        entry.visualNodes = [];
        entry.sourceNodes = [];
        entry.sourceObject = null;
        entry.sourceHierarchySignature = '';
        entry.animationSettingsSignature = '';
        entry.lastAnimationUpdateTime = 0;
        entry.lastRotationUpdateTime = 0;
        entry.lastSceneSyncTime = 0;
        entry.lastHierarchyCheckTime = 0;
        const context = entry.canvas?.getContext?.('2d');
        context?.clearRect(0, 0, entry.canvas.width || 0, entry.canvas.height || 0);
    }

    releaseEntry(entry) {
        entry.sourceToken += 1;
        this.releaseVisual(entry);
        entry.scene = null;
        entry.camera = null;
        entry.modelGroup = null;
    }

    async loadActionClip(path, visualRoot) {
        const actionPath = normalizePath(path);
        if (!actionPath || !this.THREE) return null;
        let clipPromise = this.actionClipPromises.get(actionPath);
        if (!clipPromise) {
            clipPromise = fetch(resolveAssetFetchPath(this.getEngine(), actionPath)).then(async (response) => {
                if (!response.ok) throw new Error(`HTTP ${response.status} loading ${actionPath}`);
                const actionData = await response.json();
                let loadedClip = this.THREE.AnimationClip.parse(actionData);
                if (this.applyActionCurveHandlesToClip) {
                    loadedClip = this.applyActionCurveHandlesToClip(this.THREE, loadedClip, actionData);
                }
                return loadedClip;
            }).catch((error) => {
                this.actionClipPromises.delete(actionPath);
                throw error;
            });
            this.actionClipPromises.set(actionPath, clipPromise);
        }
        const clip = await clipPromise;
        if (!clip || !Array.isArray(clip.tracks) || clip.tracks.length === 0) {
            throw new Error('The .action has no animation tracks.');
        }

        const compatibleTracks = clip.tracks.filter((track) => {
            try {
                const parsed = this.THREE.PropertyBinding.parseTrackName(track.name);
                return !!this.THREE.PropertyBinding.findNode(visualRoot, parsed.nodeName);
            } catch (_error) {
                return false;
            }
        });
        if (compatibleTracks.length === 0) {
            throw new Error('The .action has no targets compatible with this model.');
        }
        if (compatibleTracks.length === clip.tracks.length) return clip;
        // Keep the original track objects so custom EDGE Bezier interpolants
        // installed by applyActionCurveHandlesToClip remain intact.
        return new this.THREE.AnimationClip(clip.name, -1, compatibleTracks, clip.blendMode);
    }

    async loadAssetSource(entry, token) {
        const engine = this.getEngine();
        const modelPath = normalizePath(entry.widget?.modelPath);
        if (!modelPath) throw new Error('Select a .model asset.');
        if (!modelPath.toLowerCase().endsWith('.model')) throw new Error('Only .model assets are supported.');
        if (typeof engine?._preloadModelAssetForRuntime !== 'function') {
            throw new Error('The engine model loader is unavailable.');
        }
        let modelPromise = this.modelTemplatePromises.get(modelPath);
        if (!modelPromise) {
            modelPromise = Promise.resolve(engine._preloadModelAssetForRuntime(modelPath)).catch((error) => {
                this.modelTemplatePromises.delete(modelPath);
                throw error;
            });
            this.modelTemplatePromises.set(modelPath, modelPromise);
        }
        const template = await modelPromise;
        if (token !== entry.sourceToken || !template) return null;
        const visualRoot = this.SkeletonUtils.clone(template);
        visualRoot.visible = true;
        visualRoot.position.set(0, 0, 0);
        visualRoot.quaternion.identity();
        visualRoot.updateMatrixWorld(true);

        const actionPath = normalizePath(entry.widget?.actionPath);
        let clip = null;
        let actionError = '';
        if (actionPath) {
            try {
                clip = await this.loadActionClip(actionPath, visualRoot);
            } catch (error) {
                actionError = error?.message || `Could not play ${actionPath}.`;
                console.warn('[GUI3DViewer]', actionError);
            }
        }
        if (token !== entry.sourceToken) return null;
        return { visualRoot, clip, actionError };
    }

    cloneSceneSource(entry, sourceObject) {
        const sourceRoot = sourceObject?.mesh || sourceObject;
        if (!sourceRoot?.traverse || !this.SkeletonUtils) return null;
        const visualRoot = this.SkeletonUtils.clone(sourceRoot);
        visualRoot.visible = true;
        const sourceNodes = [];
        const visualNodes = [];
        sourceRoot.traverse((node) => sourceNodes.push(node));
        visualRoot.traverse((node) => visualNodes.push(node));
        if (normalizeSceneAnimationMode(entry.widget?.viewerSceneAnimationMode) === 'action') {
            visualNodes.forEach((node) => {
                if (node?.isSkinnedMesh && node.skeleton?.pose) node.skeleton.pose();
            });
        }
        visualRoot.position.set(0, 0, 0);
        visualRoot.quaternion.identity();
        visualRoot.updateMatrixWorld(true);
        return {
            visualRoot,
            sourceNodes,
            visualNodes,
            sourceHierarchySignature: getHierarchySignature(sourceRoot)
        };
    }

    startSceneActionLoad(entry) {
        if (normalizeSceneAnimationMode(entry.widget?.viewerSceneAnimationMode) !== 'action') return;
        const actionPath = normalizePath(entry.widget?.actionPath);
        if (!actionPath || !entry.visualRoot || entry.action) return;
        const generation = entry.visualGeneration;
        if (entry.sceneActionLoadingGeneration === generation) return;
        const visualRoot = entry.visualRoot;
        entry.sceneActionLoadingGeneration = generation;
        entry.loadState = 'loading';
        return this.loadActionClip(actionPath, visualRoot).then((clip) => {
            if (
                entry.visualGeneration !== generation
                || entry.visualRoot !== visualRoot
                || !entry.canvas?.isConnected
            ) return;
            this.configureAnimation(entry, clip);
            entry.loadState = entry.action ? 'ready' : 'error';
            if (!entry.action) {
                entry.error = `Could not start ${actionPath}.`;
                return;
            }
            entry.error = '';
            entry.needsRender = true;
        }).catch((error) => {
            if (entry.visualGeneration !== generation || entry.visualRoot !== visualRoot) return;
            entry.error = error?.message || `Could not play ${actionPath}.`;
            entry.loadState = 'error';
            console.warn('[GUI3DViewer]', entry.error);
        }).finally(() => {
            this.requestFrame();
        });
    }

    syncSceneSource(entry, timestamp = performance.now()) {
        const sourceObject = this.resolveSceneObject(entry.widget);
        const sourceRoot = sourceObject?.mesh || sourceObject;
        if (!sourceRoot?.traverse) {
            if (entry.visualRoot) this.releaseVisual(entry);
            entry.error = 'Scene object not found.';
            entry.loadState = 'error';
            return false;
        }

        const shouldCheckHierarchy = !entry.visualRoot
            || entry.sourceObject !== sourceObject
            || timestamp - entry.lastHierarchyCheckTime >= 250;
        const hierarchySignature = shouldCheckHierarchy
            ? getHierarchySignature(sourceRoot)
            : entry.sourceHierarchySignature;
        if (shouldCheckHierarchy) entry.lastHierarchyCheckTime = timestamp;
        if (
            entry.sourceObject !== sourceObject
            || !entry.visualRoot
            || entry.sourceHierarchySignature !== hierarchySignature
        ) {
            this.releaseVisual(entry);
            const cloned = this.cloneSceneSource(entry, sourceObject);
            if (!cloned) return false;
            Object.assign(entry, cloned);
            entry.sourceObject = sourceObject;
            entry.modelGroup.add(entry.visualRoot);
            this.frameVisual(entry);
            const waitsForAction = normalizeSceneAnimationMode(entry.widget?.viewerSceneAnimationMode) === 'action'
                && !!normalizePath(entry.widget?.actionPath);
            entry.loadState = waitsForAction ? 'loading' : 'ready';
            entry.error = '';
            this.startSceneActionLoad(entry);
        }

        const mirrorSceneAnimation = normalizeSceneAnimationMode(entry.widget?.viewerSceneAnimationMode) === 'scene';
        const count = Math.min(entry.sourceNodes.length, entry.visualNodes.length);
        for (let index = 0; index < count; index += 1) {
            const source = entry.sourceNodes[index];
            const target = entry.visualNodes[index];
            if (mirrorSceneAnimation && index > 0) {
                target.position.copy(source.position);
                target.quaternion.copy(source.quaternion);
            }
            if (mirrorSceneAnimation) target.scale.copy(source.scale);
            // The viewer is independent from world visibility (inventory menus
            // often hide the player), while child visibility still mirrors
            // equipment/outfit changes from the live source.
            target.visible = index === 0 ? true : source.visible;
            if (source.isMesh && target.isMesh) {
                target.geometry = source.geometry;
                target.material = source.material;
                if (mirrorSceneAnimation && Array.isArray(source.morphTargetInfluences) && Array.isArray(target.morphTargetInfluences)) {
                    const morphCount = Math.min(source.morphTargetInfluences.length, target.morphTargetInfluences.length);
                    for (let morphIndex = 0; morphIndex < morphCount; morphIndex += 1) {
                        target.morphTargetInfluences[morphIndex] = source.morphTargetInfluences[morphIndex];
                    }
                }
            }
        }
        entry.visualRoot.updateMatrixWorld(true);
        entry.lastSceneSyncTime = timestamp;
        entry.needsRender = true;
        return true;
    }

    frameVisual(entry) {
        if (!entry.visualRoot || !this.THREE) return;
        entry.visualRoot.updateMatrixWorld(true);
        const box = new this.THREE.Box3().setFromObject(entry.visualRoot);
        if (box.isEmpty()) {
            entry.boundsRadius = 1;
            return;
        }
        const center = box.getCenter(new this.THREE.Vector3());
        const size = box.getSize(new this.THREE.Vector3());
        entry.visualRoot.position.sub(center);
        entry.visualRoot.updateMatrixWorld(true);
        entry.boundsRadius = Math.max(0.001, size.length() * 0.5);
    }

    configureAnimation(entry, clip) {
        if (!clip || !entry.visualRoot || !this.THREE) return;
        entry.mixer = new this.THREE.AnimationMixer(entry.visualRoot);
        entry.action = entry.mixer.clipAction(clip);
        entry.action.enabled = true;
        entry.action.clampWhenFinished = entry.widget?.animationLoop === false;
        entry.action.setLoop(
            entry.widget?.animationLoop === false ? this.THREE.LoopOnce : this.THREE.LoopRepeat,
            entry.widget?.animationLoop === false ? 1 : Infinity
        );
        entry.action.setEffectiveTimeScale(clamp(entry.widget?.animationSpeed, 0, 100, 1));
        entry.action.play();
        if (entry.widget?.animationPlaying === false) entry.action.paused = true;
        entry.animationSettingsSignature = getAnimationSettingsSignature(entry.widget);
    }

    syncAnimationSettings(entry) {
        if (!entry.action || !this.THREE) return;
        const signature = getAnimationSettingsSignature(entry.widget);
        if (signature === entry.animationSettingsSignature) return;
        const wasPaused = entry.action.paused;
        const playing = entry.widget?.animationPlaying !== false;
        entry.action.clampWhenFinished = entry.widget?.animationLoop === false;
        entry.action.setLoop(
            entry.widget?.animationLoop === false ? this.THREE.LoopOnce : this.THREE.LoopRepeat,
            entry.widget?.animationLoop === false ? 1 : Infinity
        );
        entry.action.setEffectiveTimeScale(clamp(entry.widget?.animationSpeed, 0, 100, 1));
        entry.action.paused = !playing;
        if (playing && (wasPaused || !entry.action.isRunning())) entry.action.reset().play();
        entry.animationSettingsSignature = signature;
        entry.needsRender = true;
    }

    async refreshEntrySource(entry) {
        const signature = getWidgetSourceSignature(entry.widget);
        if (signature === entry.sourceSignature) return;
        entry.sourceSignature = signature;
        entry.sourceToken += 1;
        const token = entry.sourceToken;
        this.releaseVisual(entry);
        entry.error = '';
        entry.loadState = 'loading';
        entry.needsRender = true;
        const mode = normalizeSourceMode(entry.widget?.viewerSourceMode);
        if (mode === 'scene') {
            entry.loadState = 'idle';
            this.requestFrame();
            return;
        }
        try {
            const loaded = await this.loadAssetSource(entry, token);
            if (!loaded || token !== entry.sourceToken || !entry.canvas?.isConnected) return;
            entry.visualRoot = loaded.visualRoot;
            entry.modelGroup.add(entry.visualRoot);
            this.frameVisual(entry);
            this.configureAnimation(entry, loaded.clip);
            entry.loadState = 'ready';
            entry.error = loaded.actionError || '';
            entry.needsRender = true;
        } catch (error) {
            if (token !== entry.sourceToken) return;
            entry.loadState = 'error';
            entry.error = error?.message || 'Failed to load 3D viewer source.';
            console.warn('[GUI3DViewer]', entry.error);
        }
        this.requestFrame();
    }

    updateEntrySceneSettings(entry) {
        const widget = entry.widget || {};
        const ambientColor = widget.viewerAmbientColor || '#ffffff';
        const lightColor = widget.viewerLightColor || '#ffffff';
        entry.ambientLight.color.set(ambientColor);
        entry.ambientLight.intensity = clamp(widget.viewerAmbientIntensity, 0, 20, 1.15);
        entry.keyLight.color.set(lightColor);
        entry.keyLight.intensity = clamp(widget.viewerLightIntensity, 0, 20, 2.1);
        entry.fillLight.intensity = Math.max(0, entry.keyLight.intensity * 0.28);
    }

    getOutputSize(entry) {
        const rect = entry.canvas?.getBoundingClientRect?.();
        const cssWidth = Math.max(1, Number(rect?.width) || Number(entry.canvas?.clientWidth) || Number(entry.widget?.width) || 1);
        const cssHeight = Math.max(1, Number(rect?.height) || Number(entry.canvas?.clientHeight) || Number(entry.widget?.height) || 1);
        const scale = clamp(entry.widget?.viewerRenderScale, 0.1, 1, DEFAULT_RENDER_SCALE);
        const maxResolution = clamp(entry.widget?.viewerMaxResolution, 64, 2048, DEFAULT_MAX_RESOLUTION);
        const downscale = Math.min(1, maxResolution / Math.max(cssWidth, cssHeight));
        return {
            width: Math.max(1, Math.round(cssWidth * scale * downscale)),
            height: Math.max(1, Math.round(cssHeight * scale * downscale))
        };
    }

    isEntryVisible(entry) {
        const canvas = entry.canvas;
        if (!canvas?.isConnected || entry.widget?.visible === false) return false;
        const rect = canvas.getBoundingClientRect?.();
        if (!rect || rect.width <= 0 || rect.height <= 0) return false;
        return rect.bottom > 0 && rect.right > 0 && rect.top < window.innerHeight && rect.left < window.innerWidth;
    }

    renderEntry(entry, width, height) {
        if (!entry.visualRoot || !entry.scene || !entry.camera || !this.renderer) return false;
        const widget = entry.widget || {};
        const fov = clamp(widget.viewerFov, 10, 100, 35);
        const zoom = clamp(widget.viewerZoom, 0.05, 20, 1);
        const padding = clamp(widget.viewerPadding, 0, 0.9, 0.12);
        const radius = Math.max(0.001, entry.boundsRadius || 1);
        const distance = (radius / Math.sin((fov * Math.PI / 180) * 0.5)) * (1 + padding) / zoom;

        entry.camera.fov = fov;
        entry.camera.aspect = width / Math.max(1, height);
        entry.camera.near = Math.max(0.001, distance - radius * 2.5);
        entry.camera.far = Math.max(entry.camera.near + 1, distance + radius * 4);
        entry.camera.position.set(0, 0, distance);
        entry.camera.lookAt(0, 0, 0);
        entry.camera.updateProjectionMatrix();

        const yaw = clamp(widget.viewerYaw, -360000, 360000, 0) * Math.PI / 180;
        const pitch = clamp(widget.viewerPitch, -89, 89, 0) * Math.PI / 180;
        entry.modelGroup.position.set(
            clamp(widget.viewerPanX, -10, 10, 0) * radius,
            clamp(widget.viewerPanY, -10, 10, 0) * radius,
            0
        );
        entry.modelGroup.rotation.set(pitch, yaw + entry.rotationAngle, 0, 'YXZ');
        this.updateEntrySceneSettings(entry);

        this.renderer.setViewport(0, 0, width, height);
        this.renderer.setScissor(0, 0, width, height);
        this.renderer.setScissorTest(true);
        this.renderer.setClearColor(0x000000, 0);
        this.renderer.clear(true, true, true);
        this.renderer.render(entry.scene, entry.camera);

        if (entry.canvas.width !== width) entry.canvas.width = width;
        if (entry.canvas.height !== height) entry.canvas.height = height;
        const context = entry.canvas.getContext('2d', { alpha: true, desynchronized: true });
        if (!context) return false;
        context.clearRect(0, 0, width, height);
        context.imageSmoothingEnabled = true;
        const sourceY = Math.max(0, this.renderCanvas.height - height);
        context.drawImage(this.renderCanvas, 0, sourceY, width, height, 0, 0, width, height);
        return true;
    }

    tick(timestamp = performance.now()) {
        this.rafHandle = null;
        if (this.disposed || !this.active) return;
        this.pruneDisconnected();
        if (this.entries.size === 0) return;
        if (!this.THREE || !this.SkeletonUtils) {
            this.ensureDependencies().then((ready) => {
                if (ready) this.requestFrame();
            });
            return;
        }
        if (!this.ensureRenderer()) return;

        const time = Number(timestamp) || performance.now();
        const deltaSeconds = Math.min(0.1, Math.max(0, (time - (this.lastTimestamp || time)) / 1000));
        this.lastTimestamp = time;
        const visibleEntries = [];
        let keepAnimating = false;

        this.entries.forEach((entry) => {
            this.createEntryScene(entry);
            this.refreshEntrySource(entry);
            if (!this.isEntryVisible(entry)) return;
            const mode = normalizeSourceMode(entry.widget?.viewerSourceMode);
            const fps = clamp(entry.widget?.viewerRenderFps, 1, 60, DEFAULT_RENDER_FPS);
            const interval = 1000 / fps;
            const updateDue = entry.needsRender || time - entry.lastRenderTime >= interval;
            let continuous = false;
            if (mode === 'scene') {
                if (updateDue) this.syncSceneSource(entry, time);
                keepAnimating = true;
                continuous = true;
            }
            // A scene-backed viewer configured with a specific .action keeps
            // its output canvas clear until that clip has loaded and started.
            // This prevents the bind/T-pose from flashing for a few frames.
            if (entry.loadState !== 'ready') return;
            if (entry.mixer && entry.widget?.animationPlaying !== false) {
                this.syncAnimationSettings(entry);
                const speed = clamp(entry.widget?.animationSpeed, 0, 100, 1);
                if (speed > 0 && entry.action?.isRunning()) {
                    if (updateDue) {
                        const animationDelta = entry.lastAnimationUpdateTime > 0
                            ? Math.min(1, Math.max(0, (time - entry.lastAnimationUpdateTime) / 1000))
                            : deltaSeconds;
                        entry.mixer.update(animationDelta);
                        entry.lastAnimationUpdateTime = time;
                        entry.needsRender = true;
                    }
                    keepAnimating = true;
                    continuous = true;
                }
            } else if (entry.action) {
                this.syncAnimationSettings(entry);
            }
            if (entry.visualRoot && entry.widget?.viewerAutoRotate === true) {
                if (updateDue) {
                    const rotationDelta = entry.lastRotationUpdateTime > 0
                        ? Math.min(1, Math.max(0, (time - entry.lastRotationUpdateTime) / 1000))
                        : deltaSeconds;
                    entry.rotationAngle += clamp(entry.widget?.viewerAutoRotateSpeed, -720, 720, 20) * Math.PI / 180 * rotationDelta;
                    entry.lastRotationUpdateTime = time;
                    entry.needsRender = true;
                }
                keepAnimating = true;
                continuous = true;
            }
            const size = this.getOutputSize(entry);
            if (size.width !== entry.lastWidth || size.height !== entry.lastHeight) entry.needsRender = true;
            visibleEntries.push({ entry, continuous, ...size });
        });

        if (visibleEntries.length === 0) {
            if (keepAnimating) this.requestFrame();
            return;
        }
        const maxWidth = Math.max(...visibleEntries.map((item) => item.width));
        const maxHeight = Math.max(...visibleEntries.map((item) => item.height));
        if (this.renderCanvas.width !== maxWidth || this.renderCanvas.height !== maxHeight) {
            this.renderer.setSize(maxWidth, maxHeight, false);
            visibleEntries.forEach((item) => { item.entry.needsRender = true; });
        }

        visibleEntries.forEach(({ entry, continuous, width, height }) => {
            const fps = clamp(entry.widget?.viewerRenderFps, 1, 60, DEFAULT_RENDER_FPS);
            const interval = 1000 / fps;
            if (!entry.needsRender && !continuous) return;
            if (continuous && time - entry.lastRenderTime < interval) return;
            if (this.renderEntry(entry, width, height)) {
                entry.lastRenderTime = time;
                entry.lastWidth = width;
                entry.lastHeight = height;
                entry.needsRender = false;
            }
        });

        if (keepAnimating || Array.from(this.entries.values()).some((entry) => entry.needsRender && entry.loadState !== 'loading')) {
            this.requestFrame();
        }
    }

    dispose() {
        if (this.disposed) return;
        this.disposed = true;
        if (this.rafHandle !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(this.rafHandle);
        this.rafHandle = null;
        this.resizeObserver?.disconnect();
        this.entries.forEach((entry) => this.releaseEntry(entry));
        this.entries.clear();
        this.modelTemplatePromises.clear();
        this.actionClipPromises.clear();
        this.renderer?.dispose();
        this.renderer = null;
        this.renderCanvas = null;
    }
}

export function createGUI3DViewerService(options = {}) {
    return new GUI3DViewerService(options);
}
