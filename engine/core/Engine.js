
import * as THREE from 'three';
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { N8AOPass } from './postprocess/passes/N8AO.js?v=4';
import { OutlinePass } from './postprocess/passes/OutlinePass.js';
import { Time } from './Time.js';
import { Loop } from './Loop.js';
import { InputSystem } from './InputSystem.js?v=105'; // Mapping Input System
import { GameObject } from './GameObject.js?v=119';
import { Camera } from './Camera.js?v=106';
import { DirectionalLight } from './DirectionalLight.js?v=105';
import { DirectionalShadowOptimizer } from './DirectionalShadowOptimizer.js?v=104';
import { PointLight } from './PointLight.js?v=104';
import { SpotLight } from './SpotLight.js?v=105';
import { ParticleEmitter } from './ParticleEmitter.js?v=13';
import { EditorCamera } from '../editor/camera/EditorCamera.js?v=106';
import { RapierDebugDrawer } from './RapierDebugDrawer.js?v=103';
import { EDGEAPI } from './api/EDGEAPI.js?v=5'; // EDGE API
import { PrefabActor } from './PrefabActor.js?v=103';
import { Empty } from './Empty.js?v=103';
import { Speaker } from './Speaker.js?v=1';
import { LogicRunner } from './LogicRunner.js?v=190';
import { AssetPreloader } from './AssetPreloader.js?v=3';
import { GUIManager } from './GUIManager.js?v=59';
import { VIGNETTE_POST_SHADER } from './postprocess/shaders/VignettePostShader.js';
import { MONOCHROME_POST_SHADER } from './postprocess/shaders/MonochromePostShader.js';
import { INVERT_POST_SHADER } from './postprocess/shaders/InvertPostShader.js';
import { SOLID_COLOR_POST_SHADER } from './postprocess/shaders/SolidColorPostShader.js';
import {
    MAX_LAYER_RAMP_COLOR_COUNT,
    flattenTextureLayerTree,
    normalizeTextureLayerTree,
    textureLayerPathToString
} from '../shared/TextureLayerTree.js?v=1';

const GIZMO_LAYER = 1;

const DEFAULT_POST_PROCESS_CONFIG = {
    effect: 'none',
    enabled: true,
    aoRadius: 4.0,
    aoIntensity: 1.0,
    aoDistanceFalloff: 1.0,
    vignetteOffset: 1.2,
    vignetteDarkness: 1.2,
    bloomStrength: 1.2,
    bloomRadius: 0.2,
    bloomThreshold: 0.85,
    outlineColor: '#ffffff',
    outlineStrength: 3.0,
    outlineThickness: 1.0,
    outlinePulseSpeed: 0.0,
    outlineObjectNames: [],
    monochromeStrength: 1.0,
    solidColor: '#ff8800',
    solidOpacity: 0.3,
    invertStrength: 1.0
};

export class Engine {
    constructor(canvas, isEditorMode = false, options = {}) {
        this.canvas = canvas;
        this.isEditorMode = isEditorMode;
        this.antialias = options.antialias !== undefined ? options.antialias : true;
        this.useMipmaps = options.useMipmaps !== undefined ? options.useMipmaps : true;
        this.useInterfaceMipmaps = options.useInterfaceMipmaps !== undefined ? options.useInterfaceMipmaps : true;
        this.isPlaying = false;
        this.gravity = -9.8; // User can change this in Scene settings
        this.projectRoot = window.projectRoot || null;
        this.currentScenePath = String(
            window.currentScenePath
            || (typeof window !== 'undefined' && window.location ? new URLSearchParams(window.location.search).get('scene') : '')
            || ''
        );
        this.managedMaterials = new Set();
        this.globalUniforms = {
            uIsLit: { value: true },
            uTime: { value: 0 },
            uLayerSceneDepth: { value: null },
            uLayerSceneDepthAvailable: { value: 0 },
            uLayerSceneDepthSize: { value: new THREE.Vector2(1, 1) },
            uLayerSceneCameraNear: { value: 0.01 },
            uLayerSceneCameraFar: { value: 1000.0 },
            uLayerSceneDepthPerspective: { value: 1 },
            uLayerSceneColor: { value: null },
            uLayerSceneColorAvailable: { value: 0 },
            uLayerSceneColorSize: { value: new THREE.Vector2(1, 1) },
            uLayerOpticsDisabled: { value: 0 },
            uLayerSceneColorCaptureUnlit: { value: 0 }
        };
        this._layerOpticsCaptureFrame = 0;

        this._editorPointerWindowActive = typeof document !== 'undefined' ? document.hasFocus() : true;
        this._editorPointerPageVisible = typeof document === 'undefined' ? true : document.visibilityState !== 'hidden';
        this._boundEditorPointerDown = this._handleEditorPointerDown.bind(this);
        this._boundEditorPointerFocus = this._handleEditorPointerFocus.bind(this);
        this._boundEditorPointerBlur = this._handleEditorPointerBlur.bind(this);
        this._boundEditorPointerVisibilityChange = this._handleEditorPointerVisibilityChange.bind(this);
        this._boundHandleFullscreenChange = this._handleFullscreenChange.bind(this);

        // Modules
        this.time = new Time();
        this.input = new InputSystem(this.canvas); // Bind to canvas
        this.EDGE = new EDGEAPI(this); // Full API (scripts + nodes)
        this.edge = this.EDGE; // Alias for script ergonomics
        this.nodeAPI = this.EDGE;
        this.guiManager = this.isEditorMode ? null : new GUIManager(this);
        if (this.guiManager && this.guiManager.applyInterfaceMipmapSetting) {
            this.guiManager.applyInterfaceMipmapSetting(this.useInterfaceMipmaps);
        }

        this.moduleCache = new Map(); // Script module cache
        this.projectScriptCache = new Map(); // Cache for project .logic/.js assets
        this.pendingProjectScriptLoads = new Map(); // Track in-progress project script loads
        this.logicGroupLibraryCache = null;
        this.logicGroupLibraryPath = null;
        this.pendingLogicGroupLibraryLoad = null;
        this.assetCache = new Map(); // Cache for GLTF/FBX/OBJ
        this.materialCache = new Map(); // Cache for .mat files
        this.pendingMaterials = new Map(); // Race Condition Fix: Track in-progress material loads
        this.pendingLoads = new Map(); // Track in-progress loads
        this.activeMeshOperations = new Set(); // Track active promises
        this.logicRunner = new LogicRunner(this);
        this.preloader = new AssetPreloader(this);
        this.directionalShadowOptimizer = new DirectionalShadowOptimizer(this);
        this.globalLogicHost = this._createGlobalLogicHost();
        this.globalLogicRuntime = null;
        this._globalLogicPath = '';
        this._displayMode = 'windowed';
        this._savedWindowedBounds = null;
        this._activeCollisionPairs = new Map();
        this._activeTriggerPairs = new Map();
        this.physicsEventQueue = null;
        this._logicMessageIdCounter = 0;
        this._animationIntentFrame = 0;
        this._faceOrientationWorldPosition = new THREE.Vector3();
        this._faceOrientationTargetPosition = new THREE.Vector3();
        this._faceOrientationParentWorldQuaternion = new THREE.Quaternion();
        this._faceOrientationLocalQuaternion = new THREE.Quaternion();
        this._faceOrientationWorldQuaternion = new THREE.Quaternion();
        this._faceOrientationLookAtHelper = new THREE.Object3D();
        this._faceOrientationLookAtHelper.up.set(0, 1, 0);
        this._faceOrientationCameraWorldPosition = new THREE.Vector3();
        this._faceOrientationShadowWorldQuaternion = new THREE.Quaternion().setFromEuler(
            new THREE.Euler(-Math.PI * 0.5, 0, 0, 'XYZ')
        );


        // API Registration
        window.EDGE = this.EDGE;
        window.edge = this.EDGE;
        window.syncInputConfigs = () => this.syncInputConfigs();

        // Three.js Setup (Cache Buster: Camera Fix)
        this.renderer = new THREE.WebGLRenderer({
            canvas: this.canvas,
            antialias: this.antialias
        });
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFShadowMap;
        this.renderer.setSize(window.innerWidth, window.innerHeight, false);
        this.renderer.autoClear = false; // To allow multiple scene rendering
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        this.renderer.sortObjects = true; // Keep transparent object sorting enabled.
        this.renderer.info.autoReset = false; // Manually reset in render() to accumulate across passes
        // Keep a predictable color pipeline in editor/runtime previews.
        if ('outputColorSpace' in this.renderer) this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        if ('outputEncoding' in this.renderer) this.renderer.outputEncoding = THREE.sRGBEncoding;
        this.renderer.toneMapping = THREE.NoToneMapping;
        this.renderer.toneMappingExposure = 1.0;

        this.postProcessConfig = { ...DEFAULT_POST_PROCESS_CONFIG };
        this.postProcessEnabled = false;
        this.postProcessComposer = null;
        this.postProcessRenderPass = null;
        this.postProcessOutputPass = null;
        this.postProcessEffectPass = null;
        this.postProcessPassType = 'none';
        this.postProcessVignettePass = null;
        this.postProcessBloomPass = null;
        this.postProcessGTAOPass = null;
        this.postProcessGTAOPostPass = null;
        this.postProcessAODepthTarget = null;
        this.layerDepthFactorTarget = null;
        this.layerSceneColorTarget = null;
        this.postProcessOutlinePass = null;
        this.postProcessMonochromePass = null;
        this.postProcessSolidColorPass = null;
        this.postProcessInvertPass = null;
        this.postProcessEffectPasses = [];
        this.postProcessConfigByEffect = new Map();
        this.postProcessPassByEffect = new Map();
        this.scenePostProcessStack = [];

        this.scene = new THREE.Scene();
        this.sceneBackground = {
            mode: 'solid',
            solidColor: 0x363645,
            gradientTopColor: 0x7d8bb0,
            gradientBottomColor: 0x2b2b40,
            gradientMode: 'dynamic',
            gradientSharpness: 0.35,
            panoramicTexturePath: ''
        };
        this._sceneBackgroundTexture = null;
        this._sceneBackgroundTexturePath = '';
        this._sceneBackgroundLoadToken = 0;
        this.applySceneBackgroundSettings();
        this.gizmoScene = new THREE.Scene(); // Dedicated scene for gizmos (always on top)

        // Lighting System
        this.ambientIntensity = 0.5;
        this.ambientColor = 0xffffff;
        this.ambientLight = new THREE.AmbientLight(this.ambientColor, this.ambientIntensity);
        this.scene.add(this.ambientLight);
        this.isLit = true;
        this.sceneMist = {
            enabled: false,
            falloff: 'quadratic',
            start: 5,
            depth: 25,
            minimumIntensity: 0
        };
        this.sceneDirectionalLight = null;
        this.applySceneMistSettings();

        this.camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.01, 1000);
        this.camera.position.set(0, 0.5, 1);
        this.camera.lookAt(0, 0, 0);

        if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
            document.addEventListener('fullscreenchange', this._boundHandleFullscreenChange);
        }

        // Audio Runtime
        this.audioListener = null;
        this.audioLoader = null;
        this.audioBufferCache = new Map();
        this.pendingAudioBufferLoads = new Map();
        this.activeAudioNodes = new Set();
        this._audioListenerWorldPos = new THREE.Vector3();
        this._audioSoundWorldPos = new THREE.Vector3();
        try {
            this.audioListener = new THREE.AudioListener();
            this.camera.add(this.audioListener);
            this.audioLoader = new THREE.AudioLoader();
        } catch (error) {
            console.warn('[Audio] Failed to initialize audio listener/loader.', error);
        }

        // Editor Camera
        this.editorCamera = new EditorCamera(this.camera, this.canvas, {
            getNavigationPreferences: () => (
                typeof window !== 'undefined' && window.editorPreferences
                    ? window.editorPreferences.viewportNavigation
                    : null
            )
        });
        this.camera.layers.enable(GIZMO_LAYER); // Show gizmos in editor camera

        // Loop
        // Use an arrow function to ensure 'this.update()' is called on the specific instance
        // which allows it to be overridden.
        this.loop = new Loop(
            () => { if (this.update) this.update(); },
            () => { if (this.render) this.render(); }
        );

        // Game Objects
        this.gameObjects = [];
        this._gameObjectLookupByUUID = new Map();
        this._gameObjectLookupByName = new Map();
        this._gameObjectLookupDirty = false;

        // Physics Debug Drawer
        this.debugDrawer = null;

        // Caches
        this.cacheBuster = Date.now();
        this.materialCache = new Map(); // Path -> Material
        this.assetCache = new Map();    // Path -> Loaded Asset (FBX/GLTF)
        this.pendingLoads = new Map();  // Path -> Promise (deduplication)
        this.pendingMaterials = new Map(); // Path -> Promise (material deduplication)
        this.materialDiscoveryCache = new Map(); // Path -> Promise (discovery deduplication)
        this.activeMeshOperations = new Set(); // Track active mesh loading promises
        this.showFPS = false;
        this.fps = 0;
        this._lastFpsUpdate = 0;
        this._framesSinceUpdate = 0;

        this.stats = {
            physics: 0,
            logic: 0,
            scripts: 0,
            animations: 0,
            render: 0,
            total: 0
        };


        // Resize Event
        window.addEventListener('resize', this.onResize.bind(this));

        if (this.isEditorMode) {
            this._ensureEditorPointerLockStyle();
            window.addEventListener('pointerdown', this._boundEditorPointerDown, true);
            window.addEventListener('focus', this._boundEditorPointerFocus);
            window.addEventListener('blur', this._boundEditorPointerBlur);
            document.addEventListener('visibilitychange', this._boundEditorPointerVisibilityChange);
            this._syncEditorPointerLockState();
        }

        // Only add grid and axes in editor mode
        if (this.isEditorMode) {
            const grid = new THREE.GridHelper(16, 16, 0x444444, 0x222222);
            grid.layers.set(GIZMO_LAYER);
            this.scene.add(grid);
            // this.scene.add(new THREE.AxesHelper(1));
        }

        // Optimized Debug Drawing
        this.maxDebugLines = 5000;
        this.debugLinePositions = new Float32Array(this.maxDebugLines * 6);
        this.debugLineColors = new Float32Array(this.maxDebugLines * 6);
        this.debugLineCount = 0;

        const debugGeom = new THREE.BufferGeometry();
        debugGeom.setAttribute('position', new THREE.BufferAttribute(this.debugLinePositions, 3).setUsage(THREE.DynamicDrawUsage));
        debugGeom.setAttribute('color', new THREE.BufferAttribute(this.debugLineColors, 3).setUsage(THREE.DynamicDrawUsage));

        const debugMat = new THREE.LineBasicMaterial({ vertexColors: true, depthTest: false });
        this.debugLineMesh = new THREE.LineSegments(debugGeom, debugMat);
        this.debugLineMesh.layers.set(GIZMO_LAYER);
        this.debugLineMesh.frustumCulled = false;
        this.gizmoScene.add(this.debugLineMesh);
    }

    isAnimatedGifTexturePath(path) {
        const normalizedPath = String(path || '').trim();
        if (!normalizedPath) return false;
        return /\.gif(?:$|[?#])/i.test(normalizedPath);
    }

    loadManagedTextureAsset(path, options = {}) {
        if (!path) return null;
        const normalizedPath = String(path || '').replace(/\\/g, '/').trim();
        if (!normalizedPath) return null;

        const absPath = this.absolutizePath(normalizedPath);
        const tex = new THREE.TextureLoader().load(
            `/fs/read?path=${encodeURIComponent(absPath)}`,
            typeof options.onLoad === 'function' ? options.onLoad : undefined
        );

        tex.name = normalizedPath.split('/').pop();
        tex.flipY = options.flipY === true;

        if (options.repeatWrapping === true) {
            tex.wrapS = THREE.RepeatWrapping;
            tex.wrapT = THREE.RepeatWrapping;
        }

        if (!this.useMipmaps) {
            tex.generateMipmaps = false;
            tex.minFilter = THREE.NearestFilter;
            tex.magFilter = THREE.NearestFilter;
        }

        tex.userData = tex.userData || {};
        tex.userData.isAnimatedGif = this.isAnimatedGifTexturePath(normalizedPath);
        tex.userData.sourcePath = normalizedPath;
        return tex;
    }

    _refreshAnimatedGifTexture(texture) {
        if (!texture || !texture.isTexture) return;
        if (texture.userData?.isAnimatedGif !== true) return;
        const image = texture.image;
        if (!image || image.complete === false) return;
        texture.needsUpdate = true;
    }

    _refreshManagedAnimatedGifTexturesForFrame() {
        const stdProps = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap', 'lightMap', 'bumpMap', 'envMap'];
        if (this.managedMaterials && this.managedMaterials.size > 0) {
            this.managedMaterials.forEach((material) => {
                if (!material) return;
                stdProps.forEach((prop) => this._refreshAnimatedGifTexture(material[prop]));
                const runtimeLayers = material.userData?.layerUniforms?.uLayers?.value;
                if (Array.isArray(runtimeLayers)) {
                    runtimeLayers.forEach((texture) => this._refreshAnimatedGifTexture(texture));
                }
            });
        }

        if (this._sceneBackgroundTexture && this._sceneBackgroundTexture.isTexture) {
            this._refreshAnimatedGifTexture(this._sceneBackgroundTexture);
        }
    }


    async start() {
        if (!this.isPlaying) {
            await this.expandPrefabs();
            this.syncInputConfigs(); // Sync once before playing
            await this._prepareGlobalLogicForPlay(true);
            await this.preloadRuntimeScriptsBeforeLoop();
            this._syncRuntimePhysicsStateBeforePlay();


            // Reset character vertical runtime state on play start.
            // This avoids stale velocity from previous sessions causing spawn sinking.
            this.gameObjects.forEach((go) => {
                if (!go || go.physicsType !== 'CHARACTER') return;
                go._vVel = 0;
                go._kineticActive = false;
                go._jumpCount = 0;
                if (go.body) {
                    const v = go.body.linvel();
                    go.body.setLinvel({ x: v.x, y: 0, z: v.z }, true);
                    go.body.wakeUp();
                }
            });

            this.gameObjects.forEach((go) => {
                if (go && typeof go.resetParticleEmitterRuntime === 'function') {
                    go.resetParticleEmitterRuntime(true);
                }
            });
        }
        this.time.reset();
        this._animationIntentFrame = 0;
        this.isPlaying = true;
        this._startGlobalLogicRuntime();
        this.updateLighting(); // Apply visibility changes
        this._syncEditorPointerLockState();
        this.loop.start();
    }

    _syncRuntimePhysicsStateBeforePlay() {
        if (!this.physicsWorld) return;

        const meshWorldPos = new THREE.Vector3();
        const bodyPos = new THREE.Vector3();
        const meshWorldQuat = new THREE.Quaternion();
        const bodyQuat = new THREE.Quaternion();

        this.gameObjects.forEach((go) => {
            if (!go || !go.body || !go.mesh) return;
            if (!go.physicsType || go.physicsType === 'NONE' || go.physicsType === 'TRIGGER') return;
            if (typeof go.syncPhysicsToMesh !== 'function') return;

            go.mesh.updateMatrixWorld(true);
            go.mesh.getWorldPosition(meshWorldPos);
            go.mesh.getWorldQuaternion(meshWorldQuat);

            if (go.physicsOffset) {
                const worldOffset = go.physicsOffset.clone().applyQuaternion(meshWorldQuat);
                meshWorldPos.add(worldOffset);
            }

            const rawBodyPos = go.body.translation();
            const rawBodyRot = go.body.rotation();
            bodyPos.set(rawBodyPos.x, rawBodyPos.y, rawBodyPos.z);
            bodyQuat.set(rawBodyRot.x, rawBodyRot.y, rawBodyRot.z, rawBodyRot.w);

            const positionDeltaSq = bodyPos.distanceToSquared(meshWorldPos);
            const rotationDot = Math.abs(
                meshWorldQuat.x * bodyQuat.x
                + meshWorldQuat.y * bodyQuat.y
                + meshWorldQuat.z * bodyQuat.z
                + meshWorldQuat.w * bodyQuat.w
            );
            const rotationDelta = Math.abs(1 - rotationDot);
            const requiresSync = positionDeltaSq > 1e-8 || rotationDelta > 1e-6;

            if (requiresSync) {
                go.syncPhysicsToMesh();
            } else if (go.physicsType === 'DYNAMIC' || go.physicsType === 'CHARACTER') {
                go.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
                go.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
            }

            go._standingOn = null;
            go._hasPlatformContact = false;
            go._platformLastPos = null;
            go._platformLastQuat = null;
        });
    }

    startEditor() {
        this.isPlaying = false;
        this._syncEditorPointerLockState();
        this.loop.start();
    }

    _ensureEditorPointerLockStyle() {
        if (typeof document === 'undefined') return;
        let styleTag = document.getElementById('EDGE-editor-pointer-lock-style');
        if (styleTag) return;

        styleTag = document.createElement('style');
        styleTag.id = 'EDGE-editor-pointer-lock-style';
        styleTag.textContent = `
            .EDGE-editor-play-cursor-lock,
            .EDGE-editor-play-cursor-lock * {
                cursor: none !important;
            }
        `;
        document.head.appendChild(styleTag);
    }

    _isEditorPointerLockWanted() {
        return !!(this.isEditorMode && this.isPlaying && this._editorPointerWindowActive && this._editorPointerPageVisible);
    }

    _handleEditorPointerDown(_event) {
        if (!this._isEditorPointerLockWanted()) return;
        if (!this.canvas || typeof this.canvas.requestPointerLock !== 'function') return;
        if (typeof document !== 'undefined' && document.pointerLockElement === this.canvas) return;

        try {
            const lockResult = this.canvas.requestPointerLock();
            if (lockResult && typeof lockResult.catch === 'function') {
                lockResult.catch(() => { /* ignored */ });
            }
        } catch (_error) {
            // ignored
        }
    }

    _handleEditorPointerFocus() {
        this._editorPointerWindowActive = true;
        this._syncEditorPointerLockState();
    }

    _handleEditorPointerBlur() {
        this._editorPointerWindowActive = false;
        this._syncEditorPointerLockState();
    }

    _handleEditorPointerVisibilityChange() {
        this._editorPointerPageVisible = typeof document === 'undefined' ? true : document.visibilityState !== 'hidden';
        this._syncEditorPointerLockState();
    }

    _syncEditorPointerLockState() {
        if (!this.isEditorMode || typeof document === 'undefined') return;

        const wantsLock = this._isEditorPointerLockWanted();
        document.documentElement?.classList.toggle('EDGE-editor-play-cursor-lock', wantsLock);

        if (!wantsLock && typeof document.exitPointerLock === 'function' && document.pointerLockElement === this.canvas) {
            document.exitPointerLock();
        }
    }
    print(message) {
        const normalizedMessage = typeof message === 'object' ? JSON.stringify(message) : String(message);
        let forwardedToEditorConsole = false;

        if (typeof window !== 'undefined') {
            const entry = {
                time: Date.now(),
                level: 'info',
                source: 'Print',
                message: normalizedMessage,
                diagnosticId: '',
                diagnosticKey: '',
                objectName: '',
                scriptPath: '',
                nodeLabel: '',
                details: ''
            };
            if (!this.isEditorMode && typeof BroadcastChannel !== 'undefined') {
                try {
                    const channelName = `EDGE-editor-console:${String(window.projectRoot || 'default').replace(/\\/g, '/').trim().toLowerCase() || 'default'}`;
                    const channel = new BroadcastChannel(channelName);
                    channel.postMessage({ type: 'console-entry', entry });
                    channel.close();
                    forwardedToEditorConsole = true;
                } catch (_error) {
                    // Ignore bridge failures and keep overlay output.
                }
            } else if (typeof window.pushEditorConsoleEntry === 'function') {
                try {
                    window.pushEditorConsoleEntry(entry);
                    forwardedToEditorConsole = true;
                } catch (_error) {
                    // Ignore editor console bridge failures and keep overlay output.
                }
            }
        }

        if (!forwardedToEditorConsole) {
            console.log(normalizedMessage);
        }

        if (!this._printContainer) {
            this._printContainer = document.createElement('div');
            this._printContainer.style.position = 'absolute';
            this._printContainer.style.top = '10px';
            this._printContainer.style.left = '10px';
            this._printContainer.style.zIndex = '9999';
            this._printContainer.style.pointerEvents = 'none';
            this._printContainer.style.display = 'flex';
            this._printContainer.style.flexDirection = 'column';
            this._printContainer.style.gap = '5px';

            if (this.container) {
                if (getComputedStyle(this.container).position === 'static') {
                    this.container.style.position = 'relative';
                }
                this.container.appendChild(this._printContainer);
            } else {
                document.body.appendChild(this._printContainer);
            }
            this._printMessages = [];
        }

        const msgDiv = document.createElement('div');
        msgDiv.textContent = normalizedMessage;
        msgDiv.style.backgroundColor = 'rgba(0, 0, 0, 0.7)';
        msgDiv.style.color = '#fff';
        msgDiv.style.padding = '5px 10px';
        msgDiv.style.borderRadius = '3px';
        msgDiv.style.fontFamily = 'monospace';
        msgDiv.style.fontSize = '12px';
        msgDiv.style.textShadow = '1px 1px 0 #000';
        msgDiv.style.transition = 'opacity 0.5s ease-out, transform 0.2s';
        msgDiv.style.opacity = '1';

        this._printContainer.appendChild(msgDiv);
        this._printMessages.push(msgDiv);

        if (this._printMessages.length > 10) {
            const oldest = this._printMessages.shift();
            if (oldest && oldest.parentNode) {
                oldest.parentNode.removeChild(oldest);
            }
        }

        setTimeout(() => {
            if (msgDiv && msgDiv.parentNode) {
                msgDiv.style.opacity = '0';
                setTimeout(() => {
                    if (msgDiv.parentNode) {
                        msgDiv.parentNode.removeChild(msgDiv);
                        this._printMessages = this._printMessages.filter(m => m !== msgDiv);
                    }
                }, 500);
            }
        }, 3000);
    }

    stop() {
        this.isPlaying = false;
        this.gameObjects.forEach((go) => {
            if (go && typeof go.resetParticleEmitterRuntime === 'function') {
                go.resetParticleEmitterRuntime(true);
            }
        });
        this.updateLighting(); // Restore editor visuals
        if (this.guiManager && this.guiManager.update) {
            this.guiManager.update();
        }
        this.stopAllSounds();
        this._syncEditorPointerLockState();
        this.loop.stop();
    }

    syncInputConfigs() {
        if (window.gcData && this.input.updateConfig) {
            this.input.updateConfig(window.gcData);
        }
    }

    _enqueueLogicMessageForScript(script, message) {
        if (!script) return;
        if (!Array.isArray(script._pendingLogicMessages)) script._pendingLogicMessages = [];
        script._pendingLogicMessages.push(message);
    }

    sendLogicMessage(target, messageName, content, options = {}) {
        const normalizedName = String(messageName == null ? '' : messageName).trim();
        const isBroadcast = !!(options && options.broadcast);
        const sender = options && options.sender ? options.sender : null;
        const senderUuid = sender && sender.uuid ? sender.uuid : null;
        const senderName = sender && sender.name ? sender.name : '';
        const payload = {
            id: ++this._logicMessageIdCounter,
            name: normalizedName,
            content,
            sender: sender || null,
            senderUuid,
            senderName,
            target: target || null,
            targetUuid: target && target.uuid ? target.uuid : null,
            broadcast: isBroadcast,
            time: Date.now()
        };

        const recipients = [];
        if (isBroadcast) {
            (this.gameObjects || []).forEach((gameObject) => {
                if (!gameObject || !Array.isArray(gameObject.scripts) || gameObject.scripts.length === 0) return;
                recipients.push(gameObject);
            });
            if (this.globalLogicRuntime && this.globalLogicHost) {
                recipients.push(this.globalLogicHost);
            }
        } else if (target) {
            recipients.push(target);
        }

        recipients.forEach((gameObject) => {
            if (!gameObject || !Array.isArray(gameObject.scripts)) return;
            gameObject.scripts.forEach((script) => {
                if (!script || !script.enabled || !script.instance) return;
                this._enqueueLogicMessageForScript(script, payload);
                if (typeof script.instance.onMessage === 'function') {
                    try {
                        script.instance.onMessage(payload);
                    } catch (error) {
                        console.error(`Error in onMessage for ${script.path}:`, error);
                    }
                }
            });
        });

        return payload;
    }

    _drainLogicMessages(script) {
        if (!script || !Array.isArray(script._pendingLogicMessages) || script._pendingLogicMessages.length === 0) {
            return [];
        }
        const drained = script._pendingLogicMessages.slice();
        script._pendingLogicMessages.length = 0;
        return drained;
    }

    _ensureAudioListenerAttachment() {
        if (!this.audioListener || !this.camera) return;
        if (this.audioListener.parent === this.camera) return;
        try {
            this.camera.add(this.audioListener);
        } catch (_error) {
            // ignored
        }
    }

    _resolveActiveCameraReference(cameraRef) {
        if (!cameraRef) return null;

        if (cameraRef.userData && cameraRef.userData.gameObject) {
            cameraRef = cameraRef.userData.gameObject;
        }

        if (cameraRef.cameraComponent && cameraRef.type === 'Camera') {
            return { gameObject: cameraRef, camera: cameraRef.cameraComponent };
        }

        if (cameraRef.cameraComponent) {
            return { gameObject: cameraRef, camera: cameraRef.cameraComponent };
        }

        if (cameraRef.isCamera) {
            const gameObject = Array.isArray(this.gameObjects)
                ? this.gameObjects.find((go) => go && go.cameraComponent === cameraRef) || null
                : null;
            return { gameObject, camera: cameraRef };
        }

        if (cameraRef.mesh && cameraRef.mesh.userData && cameraRef.mesh.userData.gameObject && cameraRef.mesh.userData.gameObject.cameraComponent) {
            const gameObject = cameraRef.mesh.userData.gameObject;
            return { gameObject, camera: gameObject.cameraComponent };
        }

        return null;
    }

    _syncActiveCameraDependencies() {
        this._ensureAudioListenerAttachment();

        if (!this.camera) return;

        if (this.postProcessRenderPass) {
            this.postProcessRenderPass.scene = this.scene;
            this.postProcessRenderPass.camera = this.camera;
        }

        const outlinePass = this.postProcessPassByEffect && this.postProcessPassByEffect.get
            ? this.postProcessPassByEffect.get('outline')
            : null;
        if (outlinePass) {
            if ('renderScene' in outlinePass) outlinePass.renderScene = this.scene;
            if ('renderCamera' in outlinePass) outlinePass.renderCamera = this.camera;
        }

        const aoPass = this.postProcessPassByEffect && this.postProcessPassByEffect.get
            ? this.postProcessPassByEffect.get('ambient occlusion')
            : null;
        if (aoPass) {
            if ('scene' in aoPass) aoPass.scene = this.scene;
            if ('camera' in aoPass) aoPass.camera = this.camera;
            if ('renderScene' in aoPass) aoPass.renderScene = this.scene;
            if ('renderCamera' in aoPass) aoPass.renderCamera = this.camera;
        }
    }

    setActiveCamera(cameraRef) {
        const resolved = this._resolveActiveCameraReference(cameraRef);
        if (!resolved || !resolved.camera) return false;

        this.camera = resolved.camera;

        if (this.isEditorMode && this.camera.layers && typeof this.camera.layers.enable === 'function') {
            this.camera.layers.enable(GIZMO_LAYER);
        }

        this._syncActiveCameraDependencies();
        return true;
    }

    _normalizeDisplayMode(mode) {
        const normalized = String(mode || '').trim().toLowerCase();
        if (normalized === 'fullscreen') return 'fullscreen';
        if (normalized === 'borderless') return 'borderless';
        return 'windowed';
    }

    _captureWindowedBounds() {
        if (typeof window === 'undefined') return null;
        const screenX = Number.isFinite(window.screenX) ? window.screenX : (Number.isFinite(window.screenLeft) ? window.screenLeft : 0);
        const screenY = Number.isFinite(window.screenY) ? window.screenY : (Number.isFinite(window.screenTop) ? window.screenTop : 0);
        const outerWidth = Number.isFinite(window.outerWidth) ? window.outerWidth : window.innerWidth;
        const outerHeight = Number.isFinite(window.outerHeight) ? window.outerHeight : window.innerHeight;
        return {
            x: screenX,
            y: screenY,
            width: Math.max(320, Number(outerWidth) || 0),
            height: Math.max(240, Number(outerHeight) || 0)
        };
    }

    _getAvailableScreenBounds() {
        if (typeof window === 'undefined' || !window.screen) {
            return {
                x: 0,
                y: 0,
                width: window.innerWidth || 1280,
                height: window.innerHeight || 720
            };
        }

        const screenRef = window.screen;
        const width = Math.max(320, Number(screenRef.availWidth || screenRef.width || window.innerWidth || 1280));
        const height = Math.max(240, Number(screenRef.availHeight || screenRef.height || window.innerHeight || 720));
        const x = Number.isFinite(screenRef.availLeft) ? Number(screenRef.availLeft) : 0;
        const y = Number.isFinite(screenRef.availTop) ? Number(screenRef.availTop) : 0;

        return { x, y, width, height };
    }

    _applyPopupWindowBounds(bounds) {
        if (typeof window === 'undefined' || !bounds) return false;
        let applied = false;

        try {
            if (typeof window.moveTo === 'function') {
                window.moveTo(Math.round(Number(bounds.x) || 0), Math.round(Number(bounds.y) || 0));
                applied = true;
            }
        } catch (_error) {
            // Browser may block moveTo on regular tabs. This is fine.
        }

        try {
            if (typeof window.resizeTo === 'function') {
                window.resizeTo(
                    Math.max(320, Math.round(Number(bounds.width) || 0)),
                    Math.max(240, Math.round(Number(bounds.height) || 0))
                );
                applied = true;
            }
        } catch (_error) {
            // Browser may block resizeTo on regular tabs. This is fine.
        }

        return applied;
    }

    _handleFullscreenChange() {
        if (typeof document === 'undefined') return;
        if (!document.fullscreenElement && this._displayMode === 'fullscreen') {
            this._displayMode = 'windowed';
        }
        this.onResize();
        if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
            window.requestAnimationFrame(() => this.onResize());
        }
    }

    async setDisplayMode(mode) {
        const normalizedMode = this._normalizeDisplayMode(mode);

        if (this.isEditorMode) {
            this._displayMode = normalizedMode;
            return { success: false, mode: normalizedMode, reason: 'editor-mode' };
        }

        if (typeof document === 'undefined' || typeof window === 'undefined') {
            this._displayMode = normalizedMode;
            return { success: false, mode: normalizedMode, reason: 'window-unavailable' };
        }

        const rootElement = this.canvas || document.documentElement || document.body;
        const fullscreenElement = document.fullscreenElement || null;
        const wasFullscreen = !!fullscreenElement;

        if (normalizedMode === 'windowed' || normalizedMode === 'borderless') {
            if (wasFullscreen && typeof document.exitFullscreen === 'function') {
                try {
                    await document.exitFullscreen();
                } catch (_error) {
                    // Ignore exit failures and continue with resize fallback.
                }
            }
        }

        if (normalizedMode === 'fullscreen') {
            if (fullscreenElement === rootElement) {
                this._displayMode = normalizedMode;
                this.onResize();
                return { success: true, mode: normalizedMode };
            }

            if (!this._savedWindowedBounds) {
                this._savedWindowedBounds = this._captureWindowedBounds();
            }

            if (rootElement && typeof rootElement.requestFullscreen === 'function') {
                await rootElement.requestFullscreen();
                this._displayMode = normalizedMode;
                this.onResize();
                return { success: true, mode: normalizedMode };
            }

            return { success: false, mode: normalizedMode, reason: 'fullscreen-unavailable' };
        }

        if (!this._savedWindowedBounds) {
            this._savedWindowedBounds = this._captureWindowedBounds();
        }

        if (normalizedMode === 'borderless') {
            const screenBounds = this._getAvailableScreenBounds();
            this._applyPopupWindowBounds(screenBounds);
            this._displayMode = normalizedMode;
            this.onResize();
            return { success: true, mode: normalizedMode };
        }

        if (normalizedMode === 'windowed') {
            if (this._savedWindowedBounds) {
                this._applyPopupWindowBounds(this._savedWindowedBounds);
            }
            this._displayMode = normalizedMode;
            this.onResize();
            return { success: true, mode: normalizedMode };
        }

        this._displayMode = normalizedMode;
        this.onResize();
        return { success: true, mode: normalizedMode };
    }

    _updateSpatialAudioCaps() {
        if (!this.audioListener || this.activeAudioNodes.size === 0) return;
        if (!this._audioListenerWorldPos || !this._audioSoundWorldPos) return;

        this.audioListener.getWorldPosition(this._audioListenerWorldPos);
        const sounds = Array.from(this.activeAudioNodes);
        for (let i = 0; i < sounds.length; i++) {
            const sound = sounds[i];
            if (!sound || !sound.userData) continue;

            const meta = sound.userData.__EDGEAudioMeta;
            if (!meta || meta.spatial !== true) continue;

            const maxDistance = Number(meta.maxDistance);
            if (!Number.isFinite(maxDistance) || maxDistance <= 0) continue;

            const baseVolume = Number.isFinite(Number(meta.baseVolume)) ? Number(meta.baseVolume) : 1;
            sound.getWorldPosition(this._audioSoundWorldPos);
            const distance = this._audioListenerWorldPos.distanceTo(this._audioSoundWorldPos);
            const targetVolume = distance > maxDistance ? 0 : baseVolume;

            if (typeof sound.getVolume === 'function' && typeof sound.setVolume === 'function') {
                const currentVolume = sound.getVolume();
                if (Math.abs(currentVolume - targetVolume) > 0.0001) {
                    sound.setVolume(targetVolume);
                }
            }
        }
    }

    update() {
        this.clearDebugLines();
        this.time.update();
        this._ensureAudioListenerAttachment();
        this._updateSpatialAudioCaps();
        if (this.globalUniforms && this.globalUniforms.uTime) {
            this.globalUniforms.uTime.value = this.time.elapsedTime;
        }
        if (this.editorCamera) this.editorCamera.update(this.time.deltaTime);
        if (this.directionalShadowOptimizer) this.directionalShadowOptimizer.update(this.camera);
        this._updateManagedMaterialLayerAnimations(this.time.deltaTime);
        this._updateGameObjectMaterialLayerAnimations(this.time.deltaTime);
        if (this.guiManager && this.guiManager.update) {
            this.guiManager.update();
        }
        this._syncEditorPointerLockState();


        // FPS Calculation
        if (this.showFPS) {
            this._framesSinceUpdate++;
            const now = performance.now();
            if (now - this._lastFpsUpdate > 500) { // Update every 500ms
                this.fps = Math.round((this._framesSinceUpdate * 1000) / (now - this._lastFpsUpdate));

                const frameTime = (now - this._lastFpsUpdate) / this._framesSinceUpdate;

                this._lastFpsUpdate = now;
                this._framesSinceUpdate = 0;

                const fpsEl = document.getElementById('fps-counter');
                if (fpsEl) {
                    const info = this.renderer.info;
                    fpsEl.innerHTML = `
                        <div style="color: #fff; font-weight: bold; margin-bottom: 4px; border-bottom: 1px solid rgba(255,255,255,0.2); padding-bottom: 2px;">Engine Stats</div>
                        <div style="display: grid; grid-template-columns: 80px 1fr; gap: 4px;">
                            <span>Frametime:</span><span style="color: #4ec9b0;">${frameTime.toFixed(2)}ms (${this.fps} fps)</span>
                            <span>Physics:</span><span>${this.stats.physics.toFixed(2)}ms</span>
                            <span>Logic:</span><span>${this.stats.logic.toFixed(2)}ms</span>
                            <span>Scripts:</span><span>${this.stats.scripts.toFixed(2)}ms</span>
                            <span>Anims:</span><span>${this.stats.animations.toFixed(2)}ms</span>
                            <span>Render:</span><span>${this.stats.render.toFixed(2)}ms</span>
                            <div style="grid-column: span 2; margin-top: 4px; border-top: 1px solid rgba(255,255,255,0.1); padding-top: 4px;"></div>
                            <span>DrawCalls:</span><span style="color: #dcb67a;">${info.render.calls}</span>
                            <span>Tris:</span><span>${info.render.triangles}</span>
                            <span>Geometries:</span><span>${info.memory.geometries}</span>
                            <span>Textures:</span><span>${info.memory.textures}</span>
                        </div>
                    `;
                }
            }
        }

        // 1. Script Lifecycle: Load & Start (Not instrumented as it's infrequent)
        if (this.isPlaying) {
            this.gameObjects.forEach(go => {
                if (go.enabled === false) return;
                if (!go.scripts) return;
                go.scripts.forEach(script => {
                    if (!script.enabled) return;

                    // Load if not loaded
                    if (!script.instance && !script._loading) {
                        script._loading = true; // Prevent multiple loads

                        // Engine scripts: still load as modules for convenience? 
                        // No, let's keep it consistent if they are project scripts.
                        if (script.path.startsWith('engine/') || script.path.startsWith('/engine/')) {
                            const importPath = script.path.startsWith('/') ? script.path : '/' + script.path;
                            import(importPath + '?t=' + Date.now())
                                .then(module => {
                                    script.instance = module;
                                    script._loading = false;
                                })
                                .catch(err => {
                                    console.error(`Failed to load engine script ${script.path}:`, err);
                                    script._loading = false;
                                });
                        } else {
                            this.loadProjectScriptAsset(script.path)
                                .then((loadedAsset) => {
                                    if (!loadedAsset) return;
                                    this._applyLoadedProjectScript(go, script, loadedAsset);
                                    this._tryStartScript(go, script);
                                })
                                .catch(err => {
                                    console.error(`Failed to load project script ${script.path}:`, err);
                                })
                                .finally(() => {
                                    script._loading = false;
                                });
                        }
                    }

                    // Start if loaded and not started (and mesh is ready)
                    if (script.instance && !script._started && !go._isMeshLoading) {
                        this._tryStartScript(go, script);
                    }
                });
            });
        }
        // 2. Physics & FixedUpdate
        if (this.physicsWorld && this.isPlaying) {
            const pStart = performance.now();
            const rawDeltaTime = (Number.isFinite(this.time.deltaTime) && this.time.deltaTime > 0)
                ? this.time.deltaTime
                : (1 / 60);
            // Clamp physics delta to avoid solver explosions after stalls/focus changes.
            const deltaTime = Math.min(rawDeltaTime, 1 / 30);

            // Keep Rapier simulation in sync with real frame delta.
            if (this.physicsWorld.integrationParameters) {
                this.physicsWorld.integrationParameters.dt = deltaTime;
            }
            if (Object.prototype.hasOwnProperty.call(this.physicsWorld, 'timestep')) {
                this.physicsWorld.timestep = deltaTime;
            }

            // FixedUpdate for Scripts (before physics step)
            this.gameObjects.forEach(go => {
                if (go.enabled === false) return;
                if (go.scripts) {
                    go.scripts.forEach(script => {
                        if (script.enabled && script.instance && script._started) {
                            this.executeScript(go, script, 'fixedUpdate', { deltaTime: rawDeltaTime });
                        }
                    });
                }
            });

            if (this.globalLogicRuntime && this.globalLogicRuntime.enabled && this.globalLogicRuntime.instance && this.globalLogicRuntime._started) {
                this.executeScript(this.globalLogicHost, this.globalLogicRuntime, 'fixedUpdate', { deltaTime: rawDeltaTime });
            }

            // Step Simulation

            // 2A. Process Character Platform Motion BEFORE Simulation Step
            this.gameObjects.forEach(go => {
                if (go.enabled === false) return;
                // Platform riding compensation is intentionally restricted to CHARACTER.
                // Applying this to generic DYNAMIC bodies injects artificial velocity on regular collisions.
                if (go.physicsType === 'CHARACTER') {
                    if (go._hasPlatformContact && go._standingOn) {
                        const platform = go._standingOn;

                        // Ensure platform world matrix is up to date (might be animated)
                        if (platform.mesh) {
                            // Measure Platform translation and rotation delta since last check
                            const currentPos = new THREE.Vector3();
                            const currentQuat = new THREE.Quaternion();
                            platform.mesh.getWorldPosition(currentPos);
                            platform.mesh.getWorldQuaternion(currentQuat);

                            if (go._platformLastPos && go._platformLastQuat) {
                                // 1. Calculate the rotation delta
                                const lastQuatInv = go._platformLastQuat.clone().invert();
                                const deltaQuat = currentQuat.clone().multiply(lastQuatInv);

                                // 2. Calculate offset of character from platform's LAST position
                                const myPos = new THREE.Vector3();
                                if (go.mesh) go.mesh.getWorldPosition(myPos);
                                const lastOffset = myPos.clone().sub(go._platformLastPos);

                                // 3. Apply the rotation delta to the offset to find the expected new offset
                                const newOffset = lastOffset.clone().applyQuaternion(deltaQuat);

                                // 4. The total expected movement is (expected offset back + pure translation)
                                const pureTranslation = currentPos.clone().sub(go._platformLastPos);
                                const rotationTranslation = newOffset.clone().sub(lastOffset);
                                const totalDelta = pureTranslation.add(rotationTranslation);

                                // Only move if significant delta
                                if (totalDelta.lengthSq() > 0.000001 || Math.abs(deltaQuat.w - 1) > 0.000001) {
                                    if (go.body) {
                                        const currentPos = go.body.translation();
                                        const currentRot = go.body.rotation();

                                        // Apply rotation to body
                                        const bodyQuat = new THREE.Quaternion(currentRot.x, currentRot.y, currentRot.z, currentRot.w);
                                        bodyQuat.premultiply(deltaQuat); // Add platform rotation

                                        if (platform.physicsType === 'STATIC') {
                                            // Teleport logic
                                            const newPos = {
                                                x: currentPos.x + totalDelta.x,
                                                y: currentPos.y + totalDelta.y,
                                                z: currentPos.z + totalDelta.z
                                            };
                                            const newRot = {
                                                x: bodyQuat.x,
                                                y: bodyQuat.y,
                                                z: bodyQuat.z,
                                                w: bodyQuat.w
                                            };

                                            go.body.setTranslation(newPos, true);
                                            go.body.setRotation(newRot, true);
                                        } else {
                                            // Dynamic velocities
                                            const ffps = 1 / (deltaTime || (1 / 60));
                                            const platVel = {
                                                x: totalDelta.x * ffps,
                                                y: totalDelta.y * ffps,
                                                z: totalDelta.z * ffps
                                            };

                                            const currentVel = go.body.linvel();
                                            let finalVelY = currentVel.y;
                                            if (platVel.y > 0) finalVelY += platVel.y;
                                            else if (platVel.y < -0.01) finalVelY = platVel.y;

                                            go.body.setLinvel({
                                                x: currentVel.x + platVel.x,
                                                y: finalVelY,
                                                z: currentVel.z + platVel.z
                                            }, true);

                                            // Still apply rotation instantly
                                            go.body.setRotation({
                                                x: bodyQuat.x,
                                                y: bodyQuat.y,
                                                z: bodyQuat.z,
                                                w: bodyQuat.w
                                            }, true);
                                        }

                                        if (go.updatePhysicsTransform) {
                                            go.updatePhysicsTransform();
                                        }
                                        go.body.wakeUp();
                                    }
                                }
                            }
                            // Store new platform state for next frame
                            go._platformLastPos = currentPos.clone();
                            go._platformLastQuat = currentQuat.clone();
                        }
                    } else {
                        // Lost contact or no platform
                        go._platformLastPos = null;
                        go._platformLastQuat = null;
                        go._standingOn = null;
                    }
                } else {
                    // Lost contact or no platform
                    go._platformLastPos = null;
                    go._standingOn = null;
                }

                // Reset flag for this frame's collision detection to re-verify
                go._hasPlatformContact = false;
            });

            // 2B. Process Kinetic Jumps (Manual Integration)
            this.gameObjects.forEach(go => {
                if (go.enabled === false) return;
                if (go.body && go.physicsType === 'CHARACTER') {
                    const grounded = this.EDGE.isGrounded(go, 0.2);

                    if (grounded && (go._vVel <= 0 || !go._kineticActive)) {
                        // RESET STATE when landing (or if already stationary on ground)
                        go._jumpCount = 0;
                        go._vVel = 0;
                        go._kineticActive = false;

                        // PIN TO SURFACE: Enable scene gravity to allow Rapier to resolve platform pinning
                        go.body.setGravityScale(1.0, true);
                        go.body.wakeUp();

                        // Note: We do NOT manually set velocity here to avoid overriding Rapier's gravity/friction
                    } else {
                        // AIRBORNE or JUMPING: Ignore scene gravity to use custom kinetic arc
                        go.body.setGravityScale(0.0, true);

                        // KINETIC FALL CALCULATION:
                        const gravity = Math.max(0.001, go.fallSpeed !== undefined ? go.fallSpeed : 15.0);
                        const fallDelta = Math.min(deltaTime, 1 / 30);

                        // Only apply gravity if the physical size is valid (prevent first-frame sinkholes)
                        if ((go.physicsSize?.y || 0) > 0.1) {
                            go._vVel -= gravity * fallDelta;
                        } else {
                            go._vVel = 0;
                        }

                        // Apply movement via velocity
                        const v = go.body.linvel();
                        go.body.setLinvel({ x: v.x, y: go._vVel, z: v.z }, true);
                        go.body.wakeUp();
                    }
                }
            });


            if (this.physicsEventQueue) this.physicsWorld.step(this.physicsEventQueue);
            else this.physicsWorld.step();

            // 2C. Anti-spin: When a CHARACTER was actively moving this frame,
            // undo any Y-axis rotation the physics engine applied (wall friction torque).
            // At this point, mesh.quaternion still has the CORRECT pre-step rotation
            // (updatePhysicsTransform hasn't run yet), so we restore body rotation from mesh.
            this.gameObjects.forEach(go => {
                if (go.enabled === false) return;
                if (go.body && go.physicsType === 'CHARACTER') {
                    const av = go.body.angvel();
                    if (go._rotationLockYRequested && go.mesh) {
                        // Zero out Y angular velocity
                        if (Math.abs(av.y) > 0.0001) {
                            go.body.setAngvel({ x: av.x, y: 0, z: av.z }, true);
                        }
                        // Restore body rotation from mesh (undoes spin from this step)
                        const q = go.mesh.quaternion;
                        go.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
                    }
                }
                go._rotationLockYRequested = false;
            });

            // Check for collisions to trigger logic events
            this.checkCollisions();

            // Sync Rigidbody -> Mesh
            for (let i = 0; i < this.gameObjects.length; i++) {
                const go = this.gameObjects[i];
                if (go.enabled === false) continue;
                if (go.updatePhysicsTransform) {
                    go.updatePhysicsTransform();
                }
            }
            this.stats.physics = performance.now() - pStart;
        }

        // 3. Update for Scripts
        if (this.isPlaying) {
            let lTime = 0;
            let aTime = 0;
            let sTime = 0;

            const deltaTime = this.time.deltaTime;
            this._animationIntentFrame = (Number(this._animationIntentFrame) || 0) + 1;
            const animationIntentFrame = this._animationIntentFrame;
            if (this.globalLogicRuntime && this.globalLogicRuntime.enabled && this.globalLogicRuntime.instance && this.globalLogicRuntime._started) {
                const globalStart = performance.now();
                this.executeScript(this.globalLogicHost, this.globalLogicRuntime, 'update', {
                    deltaTime: this.time.deltaTime,
                    elapsedTime: this.time.elapsedTime
                });
                if (this._isLogicScriptPath(this.globalLogicRuntime.path)) {
                    lTime += (performance.now() - globalStart);
                } else {
                    sTime += (performance.now() - globalStart);
                }
            }

            this.gameObjects.forEach(go => {
                if (go.enabled === false) return;
                if (typeof go.beginActionPlaybackFrame === 'function') {
                    go.beginActionPlaybackFrame(animationIntentFrame);
                }
                // Update Animation Mixer
                if (go.mixer) {
                    const aStart = performance.now();
                    go.mixer.update(deltaTime);
                    aTime += (performance.now() - aStart);
                }

                if (go.scripts && !go._isMeshLoading) {
                    go.scripts.forEach(script => {
                        if (script.enabled && script.instance && script._started) {
                            const scStart = performance.now();
                            this.executeScript(go, script, 'update', {
                                deltaTime: this.time.deltaTime,
                                elapsedTime: this.time.elapsedTime
                            });

                            if (this._isLogicScriptPath(script.path)) {
                                lTime += (performance.now() - scStart);
                            } else {
                                sTime += (performance.now() - scStart);
                            }
                        }
                    });
                }

                if (typeof go.finalizeActionPlaybackFrame === 'function') {
                    go.finalizeActionPlaybackFrame(animationIntentFrame);
                }
            });
            this.stats.animations = aTime;
            this.stats.logic = lTime;
            this.stats.scripts = sTime;
        }

        // Editor-Mode Physics Sync (pre-particle):
        // keep collider transforms aligned with edited mesh transforms before particle raycasts.
        if (!this.isPlaying && this.isEditorMode && this.physicsWorld) {
            for (let i = 0; i < this.gameObjects.length; i++) {
                const go = this.gameObjects[i];
                if (go.physicsType && go.physicsType !== 'NONE' && go.syncPhysicsToMesh) {
                    go.syncPhysicsToMesh();
                }
            }
        }

        // Particle emitters are also previewed in editor mode (not only during Play).
        if (this.isPlaying || this.isEditorMode) {
            const dt = (Number.isFinite(this.time.deltaTime) && this.time.deltaTime > 0)
                ? this.time.deltaTime
                : (1 / 60);
            this.gameObjects.forEach((go) => {
                if (!go || go.enabled === false) return;
                if (typeof go.updateParticleEmitter === 'function') {
                    go.updateParticleEmitter(dt, this);
                }
            });
        }

        this.gameObjects.forEach(go => {
            if (typeof go.updateAudioPlayback === 'function') {
                go.updateAudioPlayback(this);
            }
        });

        // Update physics debug visualization
        if (this.debugDrawer) {
            this.debugDrawer.update();
        }

        // 4. Update Editor Helpers (Camera, Lights, etc.)
        if (this.isEditorMode) {
            this.gameObjects.forEach(go => {
                if (go.enabled === false) return;
                if (typeof go.updateEditorViewportSuppression === 'function') {
                    go.updateEditorViewportSuppression(this);
                }

                if (go.editorHelper) {
                    // Safety: Ensure helper is in scene (handles cases where scene wasn't ready during construction)
                    if (!go.editorHelper.parent && this.scene) {
                        this.scene.add(go.editorHelper);
                        // Ensure layer is still correct
                        go.editorHelper.traverse(node => node.layers.set(1));
                    }
                    if (go.editorHelper.update) {
                        go.editorHelper.update();
                    }
                }

                // Update helpers for Prefab instances (e.g. lights within the prefab)
                if (go.type === 'PrefabActor' && go.visualHelpers) {
                    go.visualHelpers.forEach(h => {
                        if (h.update) h.update();
                    });
                }
            });
        }
    }

    executeScript(gameObject, script, methodName, extraContext = {}) {
        if (!script.instance || typeof script.instance[methodName] !== 'function') return;

        // BGE Style: call with gameObject as 'this'
        try {
            // Provide some basics still as arguments if they want them, 
            // but the goal is to use 'this' or globals injected in runScriptSource
            script.instance[methodName].call(gameObject, gameObject);
        } catch (e) {
            console.error(`[EDGE Error] script: ${script.path} [${methodName}]\nObject: ${gameObject.name}\nError:`, e);
        }
    }

    initPhysics() {
        // Rapier is global via window.RAPIER
        const gravity = { x: 0.0, y: this.gravity, z: 0.0 };
        this.physicsWorld = new RAPIER.World(gravity);
        this.physicsEventQueue = (typeof RAPIER.EventQueue === 'function')
            ? new RAPIER.EventQueue(true)
            : null;

        // Initialize Physics Debug Drawer
        this.debugDrawer = new RapierDebugDrawer(this.scene, this.physicsWorld);

        console.log("Physics World Initialized (Rapier)");
    }

    checkCollisions() {
        if (!this.physicsWorld || !this.isPlaying) return;

        const processedPairs = new Set();
        const nextActivePairs = new Map();
        const previousTriggerPairs = this._activeTriggerPairs || new Map();
        const nextActiveTriggerPairs = new Map();
        const allowsTriggerTarget = (go) => {
            const physicsType = String(go && go.physicsType || '').toUpperCase();
            if (!['DYNAMIC', 'CHARACTER'].includes(physicsType)) return false;
            return physicsType === 'CHARACTER' ? true : go && go.triggerDetectionEnabled === true;
        };
        const getTriggerPairKey = (a, b) => {
            const idA = a && a.uuid ? String(a.uuid) : '';
            const idB = b && b.uuid ? String(b.uuid) : '';
            return idA < idB ? `${idA}:${idB}` : `${idB}:${idA}`;
        };
        const computeBodyBounds = (go, targetBox) => {
            if (!go || !targetBox) return false;
            targetBox.makeEmpty();

            if (go.body && typeof go.body.numColliders === 'function' && typeof go.body.collider === 'function') {
                const colliderCount = Math.max(0, Number(go.body.numColliders()) || 0);
                let hasColliderBounds = false;
                for (let i = 0; i < colliderCount; i++) {
                    const collider = go.body.collider(i);
                    if (!collider || typeof collider.computeAABB !== 'function') continue;
                    try {
                        const aabb = collider.computeAABB();
                        if (!aabb) continue;
                        const min = aabb.min || aabb.mins;
                        const max = aabb.max || aabb.maxs;
                        if (!min || !max) continue;
                        const minVec = this._triggerTempMinVec3 || (this._triggerTempMinVec3 = new THREE.Vector3());
                        const maxVec = this._triggerTempMaxVec3 || (this._triggerTempMaxVec3 = new THREE.Vector3());
                        minVec.set(min.x, min.y, min.z);
                        maxVec.set(max.x, max.y, max.z);
                        if (!hasColliderBounds) {
                            targetBox.set(minVec, maxVec);
                            hasColliderBounds = true;
                        } else {
                            targetBox.expandByPoint(minVec);
                            targetBox.expandByPoint(maxVec);
                        }
                    } catch (_error) {
                        // Fall back below if computeAABB is unavailable or fails.
                    }
                }
                if (hasColliderBounds) return true;
            }

            if (go.body && typeof go.body.translation === 'function' && go.physicsSize) {
                const translation = go.body.translation();
                if (translation) {
                    const half = this._triggerTempHalfVec3 || (this._triggerTempHalfVec3 = new THREE.Vector3());
                    const center = this._triggerTempCenterVec3 || (this._triggerTempCenterVec3 = new THREE.Vector3());
                    half.set(
                        Math.max(0.001, Number(go.physicsSize.x) || 0.001) * 0.5,
                        Math.max(0.001, Number(go.physicsSize.y) || 0.001) * 0.5,
                        Math.max(0.001, Number(go.physicsSize.z) || 0.001) * 0.5
                    );
                    center.set(translation.x, translation.y, translation.z);
                    targetBox.min.copy(center).sub(half);
                    targetBox.max.copy(center).add(half);
                    return true;
                }
            }

            if (go.mesh) {
                targetBox.setFromObject(go.mesh);
                return targetBox.isEmpty() === false;
            }
            return false;
        };
        const supportCharacterBounds = this._supportCharacterBounds || (this._supportCharacterBounds = new THREE.Box3());
        const supportSurfaceBounds = this._supportSurfaceBounds || (this._supportSurfaceBounds = new THREE.Box3());
        const isCharacterSupportedBySurface = (characterGo, surfaceGo) => {
            if (!characterGo || !surfaceGo || characterGo === surfaceGo) return false;
            if (String(characterGo.physicsType || '').toUpperCase() !== 'CHARACTER') return false;

            const surfaceType = String(surfaceGo.physicsType || '').toUpperCase();
            if (surfaceType === 'NONE' || surfaceType === 'TRIGGER' || surfaceType === 'CHARACTER') return false;
            if (!computeBodyBounds(characterGo, supportCharacterBounds)) return false;
            if (!computeBodyBounds(surfaceGo, supportSurfaceBounds)) return false;

            const overlapX = Math.min(supportCharacterBounds.max.x, supportSurfaceBounds.max.x) - Math.max(supportCharacterBounds.min.x, supportSurfaceBounds.min.x);
            const overlapZ = Math.min(supportCharacterBounds.max.z, supportSurfaceBounds.max.z) - Math.max(supportCharacterBounds.min.z, supportSurfaceBounds.min.z);
            if (overlapX <= 0.001 || overlapZ <= 0.001) return false;

            const characterBottom = supportCharacterBounds.min.y;
            const characterCenterY = (supportCharacterBounds.min.y + supportCharacterBounds.max.y) * 0.5;
            const surfaceTop = supportSurfaceBounds.max.y;
            const surfaceCenterY = (supportSurfaceBounds.min.y + supportSurfaceBounds.max.y) * 0.5;
            const supportTolerance = 0.18;
            const verticalGap = characterBottom - surfaceTop;

            // Valid support contact:
            // 1) character is not significantly below the support top (reject side contacts),
            // 2) bottom is near the top plane (standing zone),
            // 3) character center is above support center.
            if (verticalGap < -supportTolerance) return false;
            if (verticalGap > supportTolerance) return false;
            if (characterCenterY <= surfaceCenterY) return false;
            return true;
        };

        const getColliderHandleValue = (collider) => {
            if (!collider) return null;
            try {
                if (typeof collider.handle === 'function') return collider.handle();
                if (collider.handle !== undefined) return collider.handle;
            } catch (_error) {
                // Ignore and fallback to null.
            }
            return null;
        };
        const getColliderHandleKey = (collider) => {
            const handleValue = getColliderHandleValue(collider);
            if (handleValue === null || handleValue === undefined) return null;
            return String(handleValue);
        };
        const colliderByHandle = new Map();
        this.physicsWorld.forEachCollider((collider) => {
            const handleKey = getColliderHandleKey(collider);
            if (handleKey !== null) colliderByHandle.set(handleKey, collider);
        });
        const resolveColliderFromCallbackArg = (arg) => {
            if (arg && typeof arg === 'object') return arg;
            if (arg === null || arg === undefined) return null;
            const key = String(arg);
            if (colliderByHandle.has(key)) return colliderByHandle.get(key) || null;
            if (typeof this.physicsWorld.getCollider === 'function') {
                try {
                    const found = this.physicsWorld.getCollider(arg);
                    if (found) return found;
                } catch (_error) {
                    // Ignore, fallback below.
                }
            }
            return null;
        };
        const processCollisionPair = (collider, otherCollider) => {
            const h1 = getColliderHandleKey(collider);
            const h2 = getColliderHandleKey(otherCollider);
            if (h1 === null || h2 === null) return;

            // Deterministic key for the pair to avoid duplicate processing.
            const pairKey = h1 < h2 ? `${h1}-${h2}` : `${h2}-${h1}`;
            if (processedPairs.has(pairKey)) return;
            processedPairs.add(pairKey);

            const body1 = collider.parent();
            const body2 = otherCollider.parent();

            if (!body1 || !body2) return;

            const uuid1 = body1.userData ? body1.userData.uuid : null;
            const uuid2 = body2.userData ? body2.userData.uuid : null;

            if (!uuid1 || !uuid2) return;

            const go1 = this.gameObjects.find(g => g.uuid === uuid1);
            const go2 = this.gameObjects.find(g => g.uuid === uuid2);

            if (!go1 || !go2) return;
            if (go1.enabled === false || go2.enabled === false) return;
            if (go1.physicsType === 'TRIGGER' || go2.physicsType === 'TRIGGER') return;

            const pairMeta = { go1, go2, collision: null };
            nextActivePairs.set(pairKey, pairMeta);
            const isNewPair = !this._activeCollisionPairs.has(pairKey);

            // Trigger Collision Event.
            this.triggerCollision(go1, go2, pairMeta.collision);
            this.triggerCollision(go2, go1, pairMeta.collision);
            if (isNewPair) {
                this.triggerCollisionEnter(go1, go2, pairMeta.collision);
                this.triggerCollisionEnter(go2, go1, pairMeta.collision);
            }

            // Special handling for Character Controllers on platforms.
            if (go1.physicsType === 'CHARACTER' && isCharacterSupportedBySurface(go1, go2)) {
                go1._standingOn = go2;
                go1._hasPlatformContact = true;
            }
            if (go2.physicsType === 'CHARACTER' && isCharacterSupportedBySurface(go2, go1)) {
                go2._standingOn = go1;
                go2._hasPlatformContact = true;
            }
        };

        this.physicsWorld.forEachCollider((collider) => {
            const invokeContactPairs = (queryArg) => {
                if (queryArg === null || queryArg === undefined) return;
                try {
                    this.physicsWorld.narrowPhase.contactPairsWith(queryArg, (otherArg) => {
                        const otherCollider = resolveColliderFromCallbackArg(otherArg);
                        if (!otherCollider) return;
                        processCollisionPair(collider, otherCollider);
                    });
                } catch (_error) {
                    // Ignore unsupported signatures and fallback to the other invocation style.
                }
            };

            // Rapier API compatibility:
            // - old builds: contactPairsWith(colliderObject, callback)
            // - newer builds: contactPairsWith(colliderHandle, callback)
            invokeContactPairs(collider);
            invokeContactPairs(getColliderHandleValue(collider));
        });

        const triggerBoundsA = this._triggerBoundsA || (this._triggerBoundsA = new THREE.Box3());
        const triggerBoundsB = this._triggerBoundsB || (this._triggerBoundsB = new THREE.Box3());
        this.gameObjects.forEach((triggerOwner) => {
            if (!triggerOwner || triggerOwner.enabled === false) return;
            if (String(triggerOwner.physicsType || '').toUpperCase() !== 'TRIGGER') return;
            if (!computeBodyBounds(triggerOwner, triggerBoundsA)) return;

            this.gameObjects.forEach((other) => {
                if (!other || other === triggerOwner || other.enabled === false) return;
                if (!allowsTriggerTarget(other)) return;
                if (!computeBodyBounds(other, triggerBoundsB)) return;
                if (!triggerBoundsA.intersectsBox(triggerBoundsB)) return;

                const pairKey = getTriggerPairKey(triggerOwner, other);
                nextActiveTriggerPairs.set(pairKey, {
                    pairKey,
                    go1: triggerOwner,
                    go2: other,
                    trigger: { objectSet: [triggerOwner, other] }
                });
            });
        });

        const previousPairs = this._activeCollisionPairs;
        previousPairs.forEach((pairMeta, pairKey) => {
            if (nextActivePairs.has(pairKey)) return;
            const go1 = pairMeta && pairMeta.go1 ? pairMeta.go1 : null;
            const go2 = pairMeta && pairMeta.go2 ? pairMeta.go2 : null;
            const collision = pairMeta && pairMeta.collision ? pairMeta.collision : null;
            if (go1 && go2) {
                this.triggerCollisionExit(go1, go2, collision);
                this.triggerCollisionExit(go2, go1, collision);
            }
        });

        this._activeCollisionPairs = nextActivePairs;

        previousTriggerPairs.forEach((pairMeta, pairKey) => {
            if (nextActiveTriggerPairs.has(pairKey)) return;
            const go1 = pairMeta && pairMeta.go1 ? pairMeta.go1 : null;
            const go2 = pairMeta && pairMeta.go2 ? pairMeta.go2 : null;
            const trigger = pairMeta && pairMeta.trigger ? pairMeta.trigger : null;
            if (go1 && go2) {
                if (go1.physicsType === 'TRIGGER') this.triggerTriggerExit(go1, go2, trigger);
                if (go2.physicsType === 'TRIGGER') this.triggerTriggerExit(go2, go1, trigger);
            }
        });

        nextActiveTriggerPairs.forEach((pairMeta, pairKey) => {
            if (!pairMeta || !pairMeta.go1 || !pairMeta.go2) return;
            const isNewPair = !previousTriggerPairs.has(pairKey);
            if (isNewPair) {
                if (pairMeta.go1.physicsType === 'TRIGGER') this.triggerTriggerEnter(pairMeta.go1, pairMeta.go2, pairMeta.trigger);
                if (pairMeta.go2.physicsType === 'TRIGGER') this.triggerTriggerEnter(pairMeta.go2, pairMeta.go1, pairMeta.trigger);
            }
            if (pairMeta.go1.physicsType === 'TRIGGER') this.triggerTrigger(pairMeta.go1, pairMeta.go2, pairMeta.trigger);
            if (pairMeta.go2.physicsType === 'TRIGGER') this.triggerTrigger(pairMeta.go2, pairMeta.go1, pairMeta.trigger);
        });

        this._activeTriggerPairs = nextActiveTriggerPairs;
    }

    triggerCollision(go, other, collision = null) {
        if (go.scripts) {
            go.scripts.forEach(script => {
                if (script.enabled && script.instance) {
                    // Script: onCollision(other)
                    if (script.instance.onCollision) {
                        try {
                            script.instance.onCollision(other);
                        } catch (e) {
                            console.error(`Error in onCollision for ${script.path}:`, e);
                        }
                    }
                    // Logic: Trigger 'on-collision' entry node
                    if (this._isLogicScriptPath(script.path)) {
                        this.logicRunner.execute(go, script.instance._json || {}, 'on-collision', { other, script, collision });
                    }
                }
            });
        }
    }

    triggerCollisionEnter(go, other, collision = null) {
        if (!go || go.enabled === false || !go.scripts) return;
        go.scripts.forEach((script) => {
            if (!script.enabled || !script.instance) return;
            if (typeof script.instance.onCollisionEnter === 'function') {
                try {
                    script.instance.onCollisionEnter(other);
                } catch (e) {
                    console.error(`Error in onCollisionEnter for ${script.path}:`, e);
                }
            }
            if (this._isLogicScriptPath(script.path)) {
                this.logicRunner.execute(go, script.instance._json || {}, 'on-collision-enter', { other, script, collision });
            }
        });
    }

    triggerCollisionExit(go, other, collision = null) {
        if (!go || go.enabled === false || !go.scripts) return;
        go.scripts.forEach((script) => {
            if (!script.enabled || !script.instance) return;
            if (typeof script.instance.onCollisionExit === 'function') {
                try {
                    script.instance.onCollisionExit(other);
                } catch (e) {
                    console.error(`Error in onCollisionExit for ${script.path}:`, e);
                }
            }
            if (this._isLogicScriptPath(script.path)) {
                this.logicRunner.execute(go, script.instance._json || {}, 'on-collision-exit', { other, script, collision });
            }
        });
    }

    triggerTrigger(go, other, trigger = null) {
        if (!go || go.enabled === false || !go.scripts) return;
        go.scripts.forEach((script) => {
            if (!script.enabled || !script.instance) return;
            if (typeof script.instance.onTrigger === 'function') {
                try {
                    script.instance.onTrigger(other);
                } catch (e) {
                    console.error(`Error in onTrigger for ${script.path}:`, e);
                }
            }
            if (this._isLogicScriptPath(script.path)) {
                this.logicRunner.execute(go, script.instance._json || {}, 'on-trigger', { other, script, trigger });
            }
        });
    }

    triggerTriggerEnter(go, other, trigger = null) {
        if (!go || go.enabled === false || !go.scripts) return;
        go.scripts.forEach((script) => {
            if (!script.enabled || !script.instance) return;
            if (typeof script.instance.onTriggerEnter === 'function') {
                try {
                    script.instance.onTriggerEnter(other);
                } catch (e) {
                    console.error(`Error in onTriggerEnter for ${script.path}:`, e);
                }
            }
            if (this._isLogicScriptPath(script.path)) {
                this.logicRunner.execute(go, script.instance._json || {}, 'on-trigger-enter', { other, script, trigger });
            }
        });
    }

    triggerTriggerExit(go, other, trigger = null) {
        if (!go || go.enabled === false || !go.scripts) return;
        go.scripts.forEach((script) => {
            if (!script.enabled || !script.instance) return;
            if (typeof script.instance.onTriggerExit === 'function') {
                try {
                    script.instance.onTriggerExit(other);
                } catch (e) {
                    console.error(`Error in onTriggerExit for ${script.path}:`, e);
                }
            }
            if (this._isLogicScriptPath(script.path)) {
                this.logicRunner.execute(go, script.instance._json || {}, 'on-trigger-exit', { other, script, trigger });
            }
        });
    }

    triggerGUIEvent(guiEvent) {
        this.gameObjects.forEach((go) => {
            if (!go.scripts) return;
            go.scripts.forEach((script) => {
                if (!script.enabled || !script.instance) return;
                if (!guiEvent.logicOnly && typeof script.instance.onGUIClick === 'function') {
                    try {
                        script.instance.onGUIClick(guiEvent);
                    } catch (e) {
                        console.error('Error in onGUIClick for ' + script.path + ':', e);
                    }
                }
                if (this._isLogicScriptPath(script.path)) {
                    this.logicRunner.execute(go, script.instance._json || {}, 'on-gui-click', { guiEvent, script });
                }
            });
        });

        if (this.globalLogicRuntime && this.globalLogicRuntime.enabled && this.globalLogicRuntime.instance) {
            if (!guiEvent.logicOnly && typeof this.globalLogicRuntime.instance.onGUIClick === 'function') {
                try {
                    this.globalLogicRuntime.instance.onGUIClick(guiEvent);
                } catch (e) {
                    console.error('Error in onGUIClick for global logic ' + this.globalLogicRuntime.path + ':', e);
                }
            }
            if (this._isLogicScriptPath(this.globalLogicRuntime.path)) {
                this.logicRunner.execute(this.globalLogicHost, this.globalLogicRuntime.instance._json || {}, 'on-gui-click', {
                    guiEvent,
                    script: this.globalLogicRuntime
                });
            }
        }
    }

    setGravity(y) {
        this.gravity = y;
        if (this.physicsWorld) {
            this.physicsWorld.gravity = { x: 0.0, y: y, z: 0.0 };
        }
    }

    setAmbientLight(intensity, color) {
        if (this.ambientLight) {
            if (intensity !== undefined) {
                this.ambientIntensity = intensity;
                if (this.isLit) this.ambientLight.intensity = intensity;
            }
            if (color !== undefined) {
                this.ambientColor = color;
                if (this.isLit) this.ambientLight.color.set(color);
            }
            this.updateLighting();
        }
    }

    _normalizeSceneBackgroundMode(mode) {
        const normalized = String(mode || '').trim().toLowerCase();
        if (normalized === 'gradient') return 'gradient';
        if (normalized === 'panorama' || normalized === 'panoramic') return 'panorama';
        return 'solid';
    }

    _normalizeSceneBackgroundColor(value, fallback = 0x363645) {
        if (value === undefined || value === null || value === '') return fallback;

        if (typeof value === 'number' && Number.isFinite(value)) {
            return Math.max(0, Math.min(0xffffff, Math.floor(value)));
        }

        if (typeof value === 'string') {
            const trimmed = value.trim();
            if (!trimmed) return fallback;

            if (/^0x[0-9a-f]+$/i.test(trimmed)) {
                const parsedHex = Number.parseInt(trimmed.slice(2), 16);
                if (Number.isFinite(parsedHex)) return parsedHex;
            }

            if (/^#[0-9a-f]+$/i.test(trimmed)) {
                const parsedHex = Number.parseInt(trimmed.slice(1), 16);
                if (Number.isFinite(parsedHex)) return parsedHex;
            }

            const parsedNumeric = Number(trimmed);
            if (Number.isFinite(parsedNumeric)) {
                return Math.max(0, Math.min(0xffffff, Math.floor(parsedNumeric)));
            }
        }

        try {
            return new THREE.Color(value).getHex();
        } catch (_error) {
            return fallback;
        }
    }

    _normalizeSceneBackgroundSharpness(value, fallback = 0.35) {
        if (value === undefined || value === null || value === '') return fallback;
        const numeric = Number(value);
        if (!Number.isFinite(numeric)) return fallback;
        return THREE.MathUtils.clamp(numeric, 0, 1);
    }

    _normalizeSceneBackgroundGradientMode(value, fallback = 'dynamic') {
        if (value === undefined || value === null || value === '') return fallback;
        if (typeof value === 'boolean') return value ? 'fixed' : 'dynamic';
        const normalized = String(value).trim().toLowerCase();
        return normalized === 'fixed' ? 'fixed' : 'dynamic';
    }

    _disposeSceneBackgroundTexture() {
        if (this._sceneBackgroundTexture && typeof this._sceneBackgroundTexture.dispose === 'function') {
            this._sceneBackgroundTexture.dispose();
        }
        this._sceneBackgroundTexture = null;
        this._sceneBackgroundTexturePath = '';
    }

    _getLayerEnvironmentTexture() {
        if (!this._sceneBackgroundTexture || !this.sceneBackground) return null;
        const mode = this._normalizeSceneBackgroundMode(this.sceneBackground.mode);
        if (mode === 'panorama') return this._sceneBackgroundTexture;
        if (mode === 'gradient') {
            const gradientMode = this._normalizeSceneBackgroundGradientMode(this.sceneBackground.gradientMode, 'dynamic');
            return gradientMode === 'fixed' ? this._sceneBackgroundTexture : null;
        }
        return null;
    }

    _getLayerEnvironmentFallbackColor() {
        if (!this.sceneBackground) return new THREE.Color(0x363645);
        const mode = this._normalizeSceneBackgroundMode(this.sceneBackground.mode);
        if (mode === 'gradient') {
            const top = new THREE.Color(this._normalizeSceneBackgroundColor(this.sceneBackground.gradientTopColor, 0x7d8bb0));
            const bottom = new THREE.Color(this._normalizeSceneBackgroundColor(this.sceneBackground.gradientBottomColor, 0x2b2b40));
            return top.lerp(bottom, 0.5);
        }
        return new THREE.Color(this._normalizeSceneBackgroundColor(this.sceneBackground.solidColor, 0x363645));
    }

    _syncLayerEnvironmentUniforms() {
        if (!this.scene) return;
        const environmentTexture = this._getLayerEnvironmentTexture();
        const fallbackColor = this._getLayerEnvironmentFallbackColor();
        this.scene.traverse((node) => {
            if (!node || (!node.isMesh && !node.isSkinnedMesh)) return;
            const materials = Array.isArray(node.material) ? node.material : [node.material];
            materials.forEach((material) => {
                const uniforms = material && material.userData && material.userData.layerUniforms;
                if (!uniforms) return;
                if (uniforms.uLayerEnvironmentMap) uniforms.uLayerEnvironmentMap.value = environmentTexture;
                if (uniforms.uLayerEnvironmentAvailable) uniforms.uLayerEnvironmentAvailable.value = environmentTexture ? 1 : 0;
                if (uniforms.uLayerEnvironmentFallback && uniforms.uLayerEnvironmentFallback.value && typeof uniforms.uLayerEnvironmentFallback.value.copy === 'function') {
                    uniforms.uLayerEnvironmentFallback.value.copy(fallbackColor);
                }
                material.uniformsNeedUpdate = true;
                material.needsUpdate = true;
            });
        });
    }

    _getLayerOpticsSource(layer) {
        return Number(layer && layer.opticsSource) === 1 ? 1 : 0;
    }

    _isLayerOpticsEnabled(layer) {
        if (layer && layer.opticsEnabled !== undefined) return !!layer.opticsEnabled;
        const reflection = Number(layer && layer.opticsReflection) || 0;
        const refraction = Number(layer && layer.opticsRefraction) || 0;
        return Math.max(reflection, refraction) > 0.0001;
    }

    _getLayerOpticsStrength(layer, key) {
        if (!this._isLayerOpticsEnabled(layer)) return 0.0;
        const numeric = Number(layer && layer[key]);
        if (!Number.isFinite(numeric)) return 0.0;
        return THREE.MathUtils.clamp(numeric, 0.0, 1.0);
    }

    _getLayerOpticsReflectionMode(layer) {
        return Number(layer && layer.opticsReflectionMode) === 1 ? 1 : 0;
    }

    _getLayerOpticsSceneResolution(layer) {
        const numeric = Math.floor(Number(layer && layer.opticsSceneResolution) || 128);
        if (numeric <= 64) return 64;
        if (numeric <= 128) return 128;
        if (numeric <= 256) return 256;
        return 512;
    }

    _getLayerOpticsSceneUpdateMode(layer) {
        return Number(layer && layer.opticsSceneUpdateMode) === 1 ? 1 : 0;
    }

    _getLayerOpticsIor(layer) {
        const numeric = Number(layer && layer.opticsIor);
        if (!Number.isFinite(numeric)) return 1.45;
        return THREE.MathUtils.clamp(numeric, 1.0, 4.0);
    }

    _getMaterialLayerOpticsSceneCaptureSettings(material) {
        const tree = Array.isArray(material && material.userData && material.userData.textureLayers)
            ? material.userData.textureLayers
            : [];
        const entries = flattenTextureLayerTree(tree, {
            includeFolders: true,
            includeLayers: true,
            includeCollapsedChildren: true
        });

        let usesSceneCapture = false;
        let usesCubeCapture = false;
        let usesPlanarCapture = false;
        let resolution = 128;
        let updateMode = 1;

        for (let index = 0; index < entries.length; index++) {
            const layer = entries[index] && entries[index].node;
            if (!layer) continue;
            const reflection = this._getLayerOpticsStrength(layer, 'opticsReflection');
            const refraction = this._getLayerOpticsStrength(layer, 'opticsRefraction');
            if (Math.max(reflection, refraction) <= 0.0001) continue;
            if (this._getLayerOpticsSource(layer) !== 1) continue;

            usesSceneCapture = true;
            if (refraction > 0.0001 || this._getLayerOpticsReflectionMode(layer) === 0) usesCubeCapture = true;
            if (reflection > 0.0001 && this._getLayerOpticsReflectionMode(layer) === 1) usesPlanarCapture = true;
            resolution = Math.max(resolution, this._getLayerOpticsSceneResolution(layer));
            updateMode = Math.min(updateMode, this._getLayerOpticsSceneUpdateMode(layer));
        }

        return { usesSceneCapture, usesCubeCapture, usesPlanarCapture, resolution, updateMode };
    }

    _ensureLayerOpticsSceneCaptureBinding(node) {
        if (!node) return;
        node.userData = node.userData || {};
        if (node.userData._layerOpticsSceneCaptureBindingInstalled) return;
        const previousOnBeforeRender = typeof node.onBeforeRender === 'function' ? node.onBeforeRender : null;
        node.userData._layerOpticsSceneCaptureBindingInstalled = true;
        node.userData._layerOpticsSceneCapturePreviousOnBeforeRender = previousOnBeforeRender;
        node.onBeforeRender = (renderer, scene, camera, geometry, material, group) => {
            if (material && material.userData && material.userData.layerUniforms) {
                const uniforms = material.userData.layerUniforms;
                if (uniforms.uLayerSceneCaptureMap && node.userData && node.userData._layerOpticsSceneCaptureRuntime) {
                    uniforms.uLayerSceneCaptureMap.value = node.userData._layerOpticsSceneCaptureRuntime.renderTarget.texture;
                }
                if (uniforms.uLayerSceneCaptureAvailable) {
                    const available = node.userData && node.userData._layerOpticsSceneCaptureRuntime && node.userData._layerOpticsSceneCaptureRuntime.hasCapture ? 1 : 0;
                    uniforms.uLayerSceneCaptureAvailable.value = available;
                }
                if (uniforms.uLayerPlanarReflectionMap && node.userData && node.userData._layerOpticsPlanarCaptureRuntime) {
                    uniforms.uLayerPlanarReflectionMap.value = node.userData._layerOpticsPlanarCaptureRuntime.renderTarget.texture;
                }
                if (uniforms.uLayerPlanarReflectionAvailable) {
                    const available = node.userData && node.userData._layerOpticsPlanarCaptureRuntime && node.userData._layerOpticsPlanarCaptureRuntime.hasCapture ? 1 : 0;
                    uniforms.uLayerPlanarReflectionAvailable.value = available;
                }
                if (uniforms.uLayerPlanarReflectionMatrix && node.userData && node.userData._layerOpticsPlanarCaptureRuntime) {
                    uniforms.uLayerPlanarReflectionMatrix.value.copy(node.userData._layerOpticsPlanarCaptureRuntime.textureMatrix);
                }
            }
            if (previousOnBeforeRender) {
                previousOnBeforeRender.call(node, renderer, scene, camera, geometry, material, group);
            }
        };
    }

    _disposeLayerOpticsSceneCaptureRuntime(node) {
        const runtime = node && node.userData ? node.userData._layerOpticsSceneCaptureRuntime : null;
        if (!runtime) return;
        if (runtime.cubeCamera && runtime.cubeCamera.parent) {
            runtime.cubeCamera.parent.remove(runtime.cubeCamera);
        }
        if (runtime.renderTarget && typeof runtime.renderTarget.dispose === 'function') {
            runtime.renderTarget.dispose();
        }
        if (node && node.userData) {
            delete node.userData._layerOpticsSceneCaptureRuntime;
        }
    }

    _disposeLayerOpticsPlanarCaptureRuntime(node) {
        const runtime = node && node.userData ? node.userData._layerOpticsPlanarCaptureRuntime : null;
        if (!runtime) return;
        if (runtime.renderTarget && typeof runtime.renderTarget.dispose === 'function') {
            runtime.renderTarget.dispose();
        }
        if (node && node.userData) {
            delete node.userData._layerOpticsPlanarCaptureRuntime;
        }
    }

    _ensureLayerOpticsSceneCaptureRuntime(node, resolution = 128) {
        if (!node) return null;
        const desiredResolution = Math.max(16, Math.floor(Number(resolution) || 128));
        const currentRuntime = node.userData ? node.userData._layerOpticsSceneCaptureRuntime : null;
        if (currentRuntime && currentRuntime.resolution === desiredResolution) return currentRuntime;

        if (currentRuntime) this._disposeLayerOpticsSceneCaptureRuntime(node);

        const renderTarget = new THREE.WebGLCubeRenderTarget(desiredResolution, {
            generateMipmaps: true,
            minFilter: THREE.LinearMipmapLinearFilter,
            magFilter: THREE.LinearFilter
        });
        const cubeCamera = new THREE.CubeCamera(0.1, 1000, renderTarget);
        if (this.scene) this.scene.add(cubeCamera);

        const runtime = {
            resolution: desiredResolution,
            renderTarget,
            cubeCamera,
            hasCapture: false,
            updateMode: 0,
            lastCaptureFrame: -1,
            lastWorldPosition: new THREE.Vector3(Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY)
        };
        node.userData = node.userData || {};
        node.userData._layerOpticsSceneCaptureRuntime = runtime;
        return runtime;
    }

    _ensureLayerOpticsPlanarCaptureRuntime(node, resolution = 128) {
        if (!node) return null;
        const desiredResolution = Math.max(16, Math.floor(Number(resolution) || 128));
        const currentRuntime = node.userData ? node.userData._layerOpticsPlanarCaptureRuntime : null;
        if (currentRuntime && currentRuntime.resolution === desiredResolution) return currentRuntime;

        if (currentRuntime) this._disposeLayerOpticsPlanarCaptureRuntime(node);

        const renderTarget = new THREE.WebGLRenderTarget(desiredResolution, desiredResolution, {
            depthBuffer: true,
            stencilBuffer: false
        });

        const runtime = {
            resolution: desiredResolution,
            renderTarget,
            virtualCamera: new THREE.PerspectiveCamera(),
            textureMatrix: new THREE.Matrix4(),
            hasCapture: false,
            updateMode: 0,
            lastCaptureFrame: -1,
            lastWorldPosition: new THREE.Vector3(Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY, Number.POSITIVE_INFINITY)
        };
        node.userData = node.userData || {};
        node.userData._layerOpticsPlanarCaptureRuntime = runtime;
        return runtime;
    }

    _getPlanarReflectionSurface(node, cameraWorldPosition) {
        if (!node || !node.geometry) return null;
        const geometry = node.geometry;
        if (!geometry.boundingBox) geometry.computeBoundingBox();
        const boundingBox = geometry.boundingBox;
        if (!boundingBox) return null;

        const size = new THREE.Vector3();
        const center = new THREE.Vector3();
        boundingBox.getSize(size);
        boundingBox.getCenter(center);

        let axisIndex = 0;
        if (size.y <= size.x && size.y <= size.z) axisIndex = 1;
        else if (size.z <= size.x && size.z <= size.y) axisIndex = 2;

        const localAxis = axisIndex === 0
            ? new THREE.Vector3(1, 0, 0)
            : axisIndex === 1
                ? new THREE.Vector3(0, 1, 0)
                : new THREE.Vector3(0, 0, 1);

        const nodeWorldQuaternion = new THREE.Quaternion();
        const nodeWorldPosition = new THREE.Vector3();
        const nodeWorldScale = new THREE.Vector3();
        node.matrixWorld.decompose(nodeWorldPosition, nodeWorldQuaternion, nodeWorldScale);

        const worldNormal = localAxis.clone().applyQuaternion(nodeWorldQuaternion).normalize();
        const worldCenter = center.clone().applyMatrix4(node.matrixWorld);

        let sign = 1;
        const cameraOffset = cameraWorldPosition.clone().sub(worldCenter);
        if (cameraOffset.dot(worldNormal) < 0) sign = -1;

        const halfThickness = axisIndex === 0 ? size.x * 0.5 : axisIndex === 1 ? size.y * 0.5 : size.z * 0.5;
        const localSurfacePoint = center.clone().add(localAxis.clone().multiplyScalar(sign * halfThickness));
        const worldPoint = localSurfacePoint.applyMatrix4(node.matrixWorld);
        if (sign < 0) worldNormal.negate();

        return { worldNormal, worldPoint, worldCenter };
    }

    _sceneNeedsLayerOpticsCapture() {
        if (!this.scene) return false;
        let needsCapture = false;
        this.scene.traverse((node) => {
            if (needsCapture) return;
            if (!node || !node.visible || !node.isMesh || !node.material) return;
            const materials = Array.isArray(node.material) ? node.material : [node.material];
            for (let index = 0; index < materials.length; index++) {
                const settings = this._getMaterialLayerOpticsSceneCaptureSettings(materials[index]);
                if (settings.usesSceneCapture) {
                    needsCapture = true;
                    break;
                }
            }
        });
        return needsCapture;
    }

    _updateLayerOpticsSceneCaptureUniformsForFrame() {
        if (!this.renderer || !this.scene || !this.camera) return;
        if (!this._sceneNeedsLayerOpticsCapture()) {
            const sceneCaptureNodesToDispose = [];
            const planarNodesToDispose = [];
            this.scene.traverse((node) => {
                if (node && node.userData && node.userData._layerOpticsSceneCaptureRuntime) {
                    sceneCaptureNodesToDispose.push(node);
                }
                if (node && node.userData && node.userData._layerOpticsPlanarCaptureRuntime) {
                    planarNodesToDispose.push(node);
                }
            });
            sceneCaptureNodesToDispose.forEach((node) => this._disposeLayerOpticsSceneCaptureRuntime(node));
            planarNodesToDispose.forEach((node) => this._disposeLayerOpticsPlanarCaptureRuntime(node));
            return;
        }

        this._layerOpticsCaptureFrame += 1;

        const previousTarget = typeof this.renderer.getRenderTarget === 'function'
            ? this.renderer.getRenderTarget()
            : null;
        const previousAutoClear = this.renderer.autoClear;
        const previousXrEnabled = this.renderer.xr ? this.renderer.xr.enabled : undefined;
        const cubeCaptureEntries = [];
        const planarCaptureEntries = [];
        const sceneCaptureNodesToDispose = [];
        const planarNodesToDispose = [];

        this.scene.traverse((node) => {
            if (!node || !node.visible || !node.isMesh || !node.material) return;

            const materials = Array.isArray(node.material) ? node.material : [node.material];
            let usesSceneCapture = false;
            let usesCubeCapture = false;
            let usesPlanarCapture = false;
            let resolution = 128;
            let updateMode = 1;

            for (let index = 0; index < materials.length; index++) {
                const settings = this._getMaterialLayerOpticsSceneCaptureSettings(materials[index]);
                if (!settings.usesSceneCapture) continue;
                usesSceneCapture = true;
                usesCubeCapture = usesCubeCapture || settings.usesCubeCapture;
                usesPlanarCapture = usesPlanarCapture || settings.usesPlanarCapture;
                resolution = Math.max(resolution, settings.resolution);
                updateMode = Math.min(updateMode, settings.updateMode);
            }

            if (!usesSceneCapture) {
                if (node.userData && node.userData._layerOpticsSceneCaptureRuntime) {
                    sceneCaptureNodesToDispose.push(node);
                }
                if (node.userData && node.userData._layerOpticsPlanarCaptureRuntime) {
                    planarNodesToDispose.push(node);
                }
                return;
            }

            this._ensureLayerOpticsSceneCaptureBinding(node);
            if (usesCubeCapture) {
                const runtime = this._ensureLayerOpticsSceneCaptureRuntime(node, resolution);
                if (runtime) {
                    runtime.updateMode = updateMode;
                    cubeCaptureEntries.push({ node, runtime });
                }
            } else if (node.userData && node.userData._layerOpticsSceneCaptureRuntime) {
                sceneCaptureNodesToDispose.push(node);
            }

            if (usesPlanarCapture) {
                const runtime = this._ensureLayerOpticsPlanarCaptureRuntime(node, resolution);
                if (runtime) {
                    runtime.updateMode = updateMode;
                    planarCaptureEntries.push({ node, runtime });
                }
            } else if (node.userData && node.userData._layerOpticsPlanarCaptureRuntime) {
                planarNodesToDispose.push(node);
            }
        });

        sceneCaptureNodesToDispose.forEach((node) => this._disposeLayerOpticsSceneCaptureRuntime(node));
        planarNodesToDispose.forEach((node) => this._disposeLayerOpticsPlanarCaptureRuntime(node));

        try {
            this.renderer.autoClear = true;
            if (this.renderer.xr) this.renderer.xr.enabled = false;

            const captureWorldPosition = new THREE.Vector3();
            for (let index = 0; index < cubeCaptureEntries.length; index++) {
                const entry = cubeCaptureEntries[index];
                const node = entry.node;
                const runtime = entry.runtime;
                if (!node || !runtime || !runtime.cubeCamera) continue;

                node.getWorldPosition(captureWorldPosition);
                const movedSinceCapture = runtime.lastWorldPosition.distanceToSquared(captureWorldPosition) > 0.000001;
                const shouldUpdate = runtime.updateMode === 0 || !runtime.hasCapture || movedSinceCapture;
                if (!shouldUpdate) continue;

                runtime.cubeCamera.position.copy(captureWorldPosition);
                runtime.cubeCamera.updateMatrixWorld(true);

                const hiddenTarget = node.userData && node.userData.gameObject && node.userData.gameObject.mesh
                    ? node.userData.gameObject.mesh
                    : node;
                const previousVisibility = hiddenTarget.visible;
                hiddenTarget.visible = false;
                try {
                    runtime.cubeCamera.update(this.renderer, this.scene);
                    runtime.hasCapture = true;
                    runtime.lastCaptureFrame = this._layerOpticsCaptureFrame;
                    runtime.lastWorldPosition.copy(captureWorldPosition);
                } finally {
                    hiddenTarget.visible = previousVisibility;
                }
            }

            const cameraWorldPosition = new THREE.Vector3();
            const reflectorWorldPosition = new THREE.Vector3();
            const lookAtPosition = new THREE.Vector3();
            const target = new THREE.Vector3();
            const view = new THREE.Vector3();
            const clipBias = 0.003;
            const textureMatrixBase = new THREE.Matrix4().set(
                0.5, 0.0, 0.0, 0.5,
                0.0, 0.5, 0.0, 0.5,
                0.0, 0.0, 0.5, 0.5,
                0.0, 0.0, 0.0, 1.0
            );
            const rotationMatrix = new THREE.Matrix4();
            const clipPlane = new THREE.Vector4();
            const q = new THREE.Vector4();
            const reflectorPlane = new THREE.Plane();
            const normal = new THREE.Vector3();

            for (let index = 0; index < planarCaptureEntries.length; index++) {
                const entry = planarCaptureEntries[index];
                const node = entry.node;
                const runtime = entry.runtime;
                if (!node || !runtime || !runtime.virtualCamera) continue;

                this.camera.getWorldPosition(cameraWorldPosition);
                const surface = this._getPlanarReflectionSurface(node, cameraWorldPosition);
                if (!surface) continue;

                reflectorWorldPosition.copy(surface.worldPoint);
                normal.copy(surface.worldNormal).normalize();

                const movedSinceCapture = runtime.lastWorldPosition.distanceToSquared(reflectorWorldPosition) > 0.000001;
                const shouldUpdate = runtime.updateMode === 0 || !runtime.hasCapture || movedSinceCapture;
                if (!shouldUpdate) continue;

                view.subVectors(reflectorWorldPosition, cameraWorldPosition);
                if (view.dot(normal) > 0) continue;

                view.reflect(normal).negate();
                view.add(reflectorWorldPosition);

                rotationMatrix.extractRotation(this.camera.matrixWorld);
                lookAtPosition.set(0, 0, -1).applyMatrix4(rotationMatrix).add(cameraWorldPosition);
                target.subVectors(reflectorWorldPosition, lookAtPosition);
                target.reflect(normal).negate().add(reflectorWorldPosition);

                const virtualCamera = runtime.virtualCamera;
                virtualCamera.position.copy(view);
                virtualCamera.up.set(0, 1, 0).applyMatrix4(rotationMatrix).reflect(normal);
                virtualCamera.near = this.camera.near;
                virtualCamera.far = this.camera.far;
                virtualCamera.aspect = this.camera.aspect;
                virtualCamera.fov = this.camera.fov;
                virtualCamera.zoom = this.camera.zoom;
                virtualCamera.lookAt(target);
                virtualCamera.updateMatrixWorld();
                virtualCamera.projectionMatrix.copy(this.camera.projectionMatrix);
                virtualCamera.projectionMatrixInverse.copy(this.camera.projectionMatrixInverse);

                runtime.textureMatrix.copy(textureMatrixBase);
                runtime.textureMatrix.multiply(virtualCamera.projectionMatrix);
                runtime.textureMatrix.multiply(virtualCamera.matrixWorldInverse);

                reflectorPlane.setFromNormalAndCoplanarPoint(normal, reflectorWorldPosition);
                reflectorPlane.applyMatrix4(virtualCamera.matrixWorldInverse);
                clipPlane.set(reflectorPlane.normal.x, reflectorPlane.normal.y, reflectorPlane.normal.z, reflectorPlane.constant);

                const projectionMatrix = virtualCamera.projectionMatrix;
                q.x = (Math.sign(clipPlane.x) + projectionMatrix.elements[8]) / projectionMatrix.elements[0];
                q.y = (Math.sign(clipPlane.y) + projectionMatrix.elements[9]) / projectionMatrix.elements[5];
                q.z = -1.0;
                q.w = (1.0 + projectionMatrix.elements[10]) / projectionMatrix.elements[14];

                const clipScale = 2.0 / clipPlane.dot(q);
                clipPlane.multiplyScalar(clipScale);

                projectionMatrix.elements[2] = clipPlane.x;
                projectionMatrix.elements[6] = clipPlane.y;
                projectionMatrix.elements[10] = clipPlane.z + 1.0 - clipBias;
                projectionMatrix.elements[14] = clipPlane.w;

                const hiddenTarget = node.userData && node.userData.gameObject && node.userData.gameObject.mesh
                    ? node.userData.gameObject.mesh
                    : node;
                const previousVisibility = hiddenTarget.visible;
                hiddenTarget.visible = false;
                try {
                    this.renderer.setRenderTarget(runtime.renderTarget);
                    this.renderer.clear(true, true, true);
                    this.renderer.render(this.scene, virtualCamera);
                    runtime.hasCapture = true;
                    runtime.lastCaptureFrame = this._layerOpticsCaptureFrame;
                    runtime.lastWorldPosition.copy(reflectorWorldPosition);
                } finally {
                    hiddenTarget.visible = previousVisibility;
                }
            }
        } finally {
            this.renderer.setRenderTarget(previousTarget || null);
            this.renderer.autoClear = previousAutoClear;
            if (this.renderer.xr && previousXrEnabled !== undefined) this.renderer.xr.enabled = previousXrEnabled;
        }
    }

    _createSceneGradientBackgroundTexture(topColor, bottomColor, sharpness = 0.35, forFixedMode = false) {
        if (typeof document === 'undefined' || !document.createElement) return null;

        const canvas = document.createElement('canvas');
        canvas.width = forFixedMode ? 2048 : 2;
        canvas.height = 1024;
        const context = canvas.getContext('2d');
        if (!context) return null;

        const top = new THREE.Color(topColor);
        const bottom = new THREE.Color(bottomColor);
        const mixed = new THREE.Color();
        const clampedSharpness = THREE.MathUtils.clamp(Number(sharpness) || 0, 0, 1);
        const transitionWidth = THREE.MathUtils.lerp(1.0, 0.08, clampedSharpness);
        const transitionMin = 0.5 - transitionWidth * 0.5;
        const transitionMax = 0.5 + transitionWidth * 0.5;
        const transitionRange = Math.max(0.0001, transitionMax - transitionMin);

        for (let y = 0; y < canvas.height; y += 1) {
            const t = y / Math.max(1, canvas.height - 1);
            let remapped = (t - transitionMin) / transitionRange;
            remapped = THREE.MathUtils.clamp(remapped, 0, 1);
            remapped = remapped * remapped * (3 - 2 * remapped);

            mixed.lerpColors(top, bottom, remapped);
            const r = Math.round(mixed.r * 255);
            const g = Math.round(mixed.g * 255);
            const b = Math.round(mixed.b * 255);
            context.fillStyle = `rgb(${r}, ${g}, ${b})`;
            context.fillRect(0, y, canvas.width, 1);
        }

        const texture = new THREE.CanvasTexture(canvas);
        texture.name = 'SceneGradientBackground';
        if ('colorSpace' in texture) texture.colorSpace = THREE.SRGBColorSpace;
        if ('encoding' in texture) texture.encoding = THREE.sRGBEncoding;
        return texture;
    }

    applySceneBackgroundSettings() {
        if (!this.scene) return;

        if (!this.sceneBackground) {
            this.sceneBackground = {
                mode: 'solid',
                solidColor: 0x363645,
                gradientTopColor: 0x7d8bb0,
                gradientBottomColor: 0x2b2b40,
                gradientMode: 'dynamic',
                gradientSharpness: 0.35,
                panoramicTexturePath: ''
            };
        }

        const sceneBackground = this.sceneBackground;
        sceneBackground.mode = this._normalizeSceneBackgroundMode(sceneBackground.mode);
        sceneBackground.solidColor = this._normalizeSceneBackgroundColor(sceneBackground.solidColor, 0x363645);
        sceneBackground.gradientTopColor = this._normalizeSceneBackgroundColor(sceneBackground.gradientTopColor, 0x7d8bb0);
        sceneBackground.gradientBottomColor = this._normalizeSceneBackgroundColor(sceneBackground.gradientBottomColor, 0x2b2b40);
        sceneBackground.gradientMode = this._normalizeSceneBackgroundGradientMode(sceneBackground.gradientMode, 'dynamic');
        sceneBackground.gradientSharpness = this._normalizeSceneBackgroundSharpness(sceneBackground.gradientSharpness, 0.35);
        sceneBackground.panoramicTexturePath = String(sceneBackground.panoramicTexturePath || '').trim().replace(/\\/g, '/');

        if (sceneBackground.mode === 'solid') {
            this._sceneBackgroundLoadToken += 1;
            this._disposeSceneBackgroundTexture();
            this.scene.background = new THREE.Color(sceneBackground.solidColor);
            this._syncLayerEnvironmentUniforms();
            return;
        }

        if (sceneBackground.mode === 'gradient') {
            this._sceneBackgroundLoadToken += 1;
            const isFixedGradient = sceneBackground.gradientMode === 'fixed';
            const gradientTexture = this._createSceneGradientBackgroundTexture(
                sceneBackground.gradientTopColor,
                sceneBackground.gradientBottomColor,
                sceneBackground.gradientSharpness,
                isFixedGradient
            );
            this._disposeSceneBackgroundTexture();
            if (gradientTexture) {
                gradientTexture.mapping = isFixedGradient ? THREE.EquirectangularReflectionMapping : THREE.UVMapping;
                gradientTexture.wrapS = THREE.ClampToEdgeWrapping;
                gradientTexture.wrapT = THREE.ClampToEdgeWrapping;
                if (isFixedGradient && this.useMipmaps) {
                    gradientTexture.generateMipmaps = true;
                    gradientTexture.minFilter = THREE.LinearMipmapLinearFilter;
                    gradientTexture.magFilter = THREE.LinearFilter;
                } else {
                    gradientTexture.generateMipmaps = false;
                    gradientTexture.minFilter = THREE.LinearFilter;
                    gradientTexture.magFilter = THREE.LinearFilter;
                }
                gradientTexture.needsUpdate = true;
                this._sceneBackgroundTexture = gradientTexture;
                this.scene.background = gradientTexture;
            } else {
                this.scene.background = new THREE.Color(sceneBackground.solidColor);
            }
            this._syncLayerEnvironmentUniforms();
            return;
        }

        const panoramaPath = sceneBackground.panoramicTexturePath;
        if (!panoramaPath) {
            this._sceneBackgroundLoadToken += 1;
            this._disposeSceneBackgroundTexture();
            this.scene.background = new THREE.Color(sceneBackground.solidColor);
            this._syncLayerEnvironmentUniforms();
            return;
        }

        if (this._sceneBackgroundTexture && this._sceneBackgroundTexturePath === panoramaPath) {
            this.scene.background = this._sceneBackgroundTexture;
            this._syncLayerEnvironmentUniforms();
            return;
        }

        const loadToken = ++this._sceneBackgroundLoadToken;
        let absolutePath = panoramaPath;
        try {
            absolutePath = this.absolutizePath(panoramaPath) || panoramaPath;
        } catch (_error) {
            absolutePath = panoramaPath;
        }

        const textureLoader = new THREE.TextureLoader();
        textureLoader.load(
            `/fs/read?path=${encodeURIComponent(absolutePath)}&t=${Date.now()}`,
            (loadedTexture) => {
                if (loadToken !== this._sceneBackgroundLoadToken) {
                    if (loadedTexture && typeof loadedTexture.dispose === 'function') loadedTexture.dispose();
                    return;
                }
                if (!this.sceneBackground || this.sceneBackground.mode !== 'panorama') {
                    if (loadedTexture && typeof loadedTexture.dispose === 'function') loadedTexture.dispose();
                    return;
                }

                if ('colorSpace' in loadedTexture) loadedTexture.colorSpace = THREE.SRGBColorSpace;
                if ('encoding' in loadedTexture) loadedTexture.encoding = THREE.sRGBEncoding;
                loadedTexture.mapping = THREE.EquirectangularReflectionMapping;
                loadedTexture.wrapS = THREE.ClampToEdgeWrapping;
                loadedTexture.wrapT = THREE.ClampToEdgeWrapping;
                if (!this.useMipmaps) {
                    loadedTexture.generateMipmaps = false;
                    loadedTexture.minFilter = THREE.LinearFilter;
                    loadedTexture.magFilter = THREE.LinearFilter;
                } else {
                    loadedTexture.generateMipmaps = true;
                    loadedTexture.minFilter = THREE.LinearMipmapLinearFilter;
                    loadedTexture.magFilter = THREE.LinearFilter;
                }
                loadedTexture.needsUpdate = true;

                const previousTexture = this._sceneBackgroundTexture;
                this._sceneBackgroundTexture = loadedTexture;
                this._sceneBackgroundTexturePath = panoramaPath;
                this.scene.background = loadedTexture;
                this._syncLayerEnvironmentUniforms();

                if (previousTexture && previousTexture !== loadedTexture && typeof previousTexture.dispose === 'function') {
                    previousTexture.dispose();
                }
            },
            undefined,
            (error) => {
                if (loadToken !== this._sceneBackgroundLoadToken) return;
                console.warn('[Scene Background] Failed to load panoramic texture:', absolutePath, error);
                this._disposeSceneBackgroundTexture();
                this.scene.background = new THREE.Color(sceneBackground.solidColor);
                this._syncLayerEnvironmentUniforms();
            }
        );
    }

    setSceneBackgroundSettings(settings = {}) {
        if (!this.sceneBackground) {
            this.sceneBackground = {
                mode: 'solid',
                solidColor: 0x363645,
                gradientTopColor: 0x7d8bb0,
                gradientBottomColor: 0x2b2b40,
                gradientMode: 'dynamic',
                gradientSharpness: 0.35,
                panoramicTexturePath: ''
            };
        }

        const sceneBackground = this.sceneBackground;

        if (settings.mode !== undefined) {
            sceneBackground.mode = this._normalizeSceneBackgroundMode(settings.mode);
        }
        if (settings.solidColor !== undefined) {
            sceneBackground.solidColor = this._normalizeSceneBackgroundColor(settings.solidColor, sceneBackground.solidColor);
        }
        if (settings.gradientTopColor !== undefined) {
            sceneBackground.gradientTopColor = this._normalizeSceneBackgroundColor(settings.gradientTopColor, sceneBackground.gradientTopColor);
        }
        if (settings.gradientBottomColor !== undefined) {
            sceneBackground.gradientBottomColor = this._normalizeSceneBackgroundColor(settings.gradientBottomColor, sceneBackground.gradientBottomColor);
        }
        if (settings.gradientMode !== undefined) {
            sceneBackground.gradientMode = this._normalizeSceneBackgroundGradientMode(settings.gradientMode, sceneBackground.gradientMode);
        } else if (settings.gradientFixed !== undefined) {
            sceneBackground.gradientMode = settings.gradientFixed ? 'fixed' : 'dynamic';
        }
        if (settings.gradientSharpness !== undefined) {
            sceneBackground.gradientSharpness = this._normalizeSceneBackgroundSharpness(settings.gradientSharpness, sceneBackground.gradientSharpness);
        }
        if (settings.panoramicTexturePath !== undefined) {
            sceneBackground.panoramicTexturePath = String(settings.panoramicTexturePath || '').trim().replace(/\\/g, '/');
        }

        this.applySceneBackgroundSettings();

        if (this.postProcessConfigByEffect.has('ambient occlusion')) {
            this._ensurePostProcessComposer();
            this._syncPostProcessEffectPasses();
        }
    }

    _markSceneFogMaterialsDirty() {
        if (!this.scene) return;
        const seen = new Set();
        this.scene.traverse((node) => {
            if (!node.isMesh && !node.isSkinnedMesh) return;
            const materials = Array.isArray(node.material) ? node.material : [node.material];
            materials.forEach((mat) => {
                if (!mat || seen.has(mat)) return;
                seen.add(mat);
                if (mat.fog === true) mat.needsUpdate = true;
            });
        });
    }

    applySceneMistSettings(forceMaterialRefresh = false) {
        if (!this.scene) return;

        const mist = this.sceneMist || {};
        if (mist.enabled !== true) {
            if (this.scene.fog) {
                this.scene.fog = null;
                this._markSceneFogMaterialsDirty();
            }
            return;
        }

        const start = Math.max(0, Number(mist.start) || 0);
        const depth = Math.max(0.001, Number(mist.depth) || 0.001);
        const far = start + depth;
        const minimumIntensity = THREE.MathUtils.clamp(Number(mist.minimumIntensity) || 0, 0, 1);
        const falloff = mist.falloff === 'linear' ? 'linear' : 'quadratic';

        let fog = this.scene.fog;
        if (!fog || !fog.isFog) {
            fog = new THREE.Fog(this.ambientColor !== undefined ? this.ambientColor : 0xffffff, start, far);
            this.scene.fog = fog;
            forceMaterialRefresh = true;
        }

        fog.color.set(this.ambientColor !== undefined ? this.ambientColor : 0xffffff);
        fog.near = start;
        fog.far = far;
        fog.falloff = falloff;
        fog.minimumIntensity = minimumIntensity;

        if (forceMaterialRefresh) {
            this._markSceneFogMaterialsDirty();
        }
    }

    setSceneMistSettings(settings = {}) {
        const mist = this.sceneMist || (this.sceneMist = {});

        if (settings.enabled !== undefined) mist.enabled = !!settings.enabled;
        if (settings.falloff !== undefined) mist.falloff = settings.falloff === 'linear' ? 'linear' : 'quadratic';
        if (settings.start !== undefined) mist.start = Math.max(0, Number(settings.start) || 0);
        if (settings.depth !== undefined) mist.depth = Math.max(0.001, Number(settings.depth) || 0.001);
        if (settings.minimumIntensity !== undefined) {
            mist.minimumIntensity = THREE.MathUtils.clamp(Number(settings.minimumIntensity) || 0, 0, 1);
        }

        this.applySceneMistSettings(settings.enabled !== undefined);
    }

    _createSceneDirectionalLight() {
        const rig = new THREE.Group();
        rig.name = 'SceneDirectionalLightRig';
        rig.rotation.set(-Math.PI / 4, Math.PI / 4, 0);

        const sun = new THREE.DirectionalLight(0xffffff, 1.0);
        sun.position.set(0, 0, 0);
        sun.target.position.set(0, -1, 0);
        sun.castShadow = true;
        sun.shadow.mapSize.width = 2048;
        sun.shadow.mapSize.height = 2048;
        sun.shadow.bias = -0.0001;
        sun.shadow.radius = 1;
        rig.add(sun);
        rig.add(sun.target);

        return {
            type: 'SceneDirectionalLight',
            name: 'Scene Directional Light',
            mesh: rig,
            sunComponent: sun,
            enabled: true,
            color: 0xffffff,
            intensity: 1.0,
            castShadow: true,
            shadowDistance: 120,
            shadowResolution: 2048,
            shadowBias: -0.0001,
            shadowRadius: 1,
            shadowStaticCache: true,
            shadowCasterCulling: true
        };
    }

    applySceneDirectionalLightSettings() {
        const sun = this.sceneDirectionalLight;
        if (!sun || !sun.sunComponent) return;

        sun.sunComponent.color.set(sun.color !== undefined ? sun.color : 0xffffff);
        sun.sunComponent.intensity = (this.isLit !== false && sun.enabled !== false) ? (sun.intensity !== undefined ? sun.intensity : 1.0) : 0;
        sun.sunComponent.visible = sun.enabled !== false;
        sun.sunComponent.castShadow = sun.castShadow === true;
        sun.sunComponent.shadow.bias = sun.shadowBias !== undefined ? sun.shadowBias : -0.0001;
        sun.sunComponent.shadow.radius = sun.shadowRadius !== undefined ? sun.shadowRadius : 1;

        const resolution = Math.max(256, Math.floor(Number(sun.shadowResolution) || 2048));
        if (sun.sunComponent.shadow.mapSize.x !== resolution || sun.sunComponent.shadow.mapSize.y !== resolution) {
            sun.sunComponent.shadow.mapSize.set(resolution, resolution);
            if (sun.sunComponent.shadow.map) {
                sun.sunComponent.shadow.map.dispose();
                sun.sunComponent.shadow.map = null;
            }
        }

        sun.mesh.updateMatrixWorld(true);
        if (this.renderer && this.renderer.shadowMap) {
            this.renderer.shadowMap.needsUpdate = true;
        }
    }

    setSceneDirectionalLightSettings(settings = {}) {
        const sun = this.sceneDirectionalLight;
        if (!sun) return;

        if (settings.enabled !== undefined) sun.enabled = !!settings.enabled;
        if (settings.color !== undefined) sun.color = settings.color;
        if (settings.intensity !== undefined) sun.intensity = Number(settings.intensity) || 0;
        if (settings.castShadow !== undefined) sun.castShadow = !!settings.castShadow;
        if (settings.shadowDistance !== undefined) sun.shadowDistance = Math.max(1, Number(settings.shadowDistance) || 1);
        if (settings.shadowResolution !== undefined) sun.shadowResolution = Math.max(256, Math.floor(Number(settings.shadowResolution) || 256));
        if (settings.shadowBias !== undefined) sun.shadowBias = Number(settings.shadowBias) || 0;
        if (settings.shadowRadius !== undefined) sun.shadowRadius = Math.max(0, Number(settings.shadowRadius) || 0);
        if (settings.shadowStaticCache !== undefined) sun.shadowStaticCache = !!settings.shadowStaticCache;
        if (settings.shadowCasterCulling !== undefined) sun.shadowCasterCulling = !!settings.shadowCasterCulling;
        if (settings.rotation) {
            sun.mesh.rotation.set(
                Number(settings.rotation.x) || 0,
                Number(settings.rotation.y) || 0,
                Number(settings.rotation.z) || 0
            );
        }

        this.applySceneDirectionalLightSettings();
    }

    applyLegacySceneDirectionalLightData(data) {
        if (!data) return;
        const rotation = data.transform && data.transform.rotation
            ? data.transform.rotation
            : { x: -Math.PI / 4, y: Math.PI / 4, z: 0 };

        this.setSceneDirectionalLightSettings({
            enabled: data.enabled !== undefined ? data.enabled : true,
            color: data.color !== undefined ? data.color : 0xffffff,
            intensity: data.intensity !== undefined ? data.intensity : 1.0,
            castShadow: data.castShadow !== undefined ? data.castShadow : true,
            shadowDistance: data.shadowDistance !== undefined ? data.shadowDistance : (data.shadowFar !== undefined ? data.shadowFar : 120),
            shadowResolution: data.shadowResolution !== undefined ? data.shadowResolution : 2048,
            shadowBias: data.shadowBias !== undefined ? data.shadowBias : -0.0001,
            shadowRadius: data.shadowRadius !== undefined ? data.shadowRadius : 1,
            shadowStaticCache: data.shadowStaticCache !== undefined ? data.shadowStaticCache : true,
            shadowCasterCulling: data.shadowCasterCulling !== undefined ? data.shadowCasterCulling : true,
            rotation
        });
    }

    migrateLegacyDirectionalLightsInScene() {
        if (!this.sceneDirectionalLight) return;
        const legacyLights = this.gameObjects.filter((go) =>
            go && go.type === 'GlobalLight'
        );
        if (legacyLights.length === 0) return;

        const selectedUUID = typeof window !== 'undefined' && typeof window.getSingleSelectedUUID === 'function'
            ? window.getSingleSelectedUUID()
            : null;
        const shouldClearSelection = !!selectedUUID && legacyLights.some((go) => go.uuid === selectedUUID);

        const primaryLegacy = legacyLights.find((go) => go && go.sunComponent) || legacyLights[0];
        if (primaryLegacy && typeof primaryLegacy.toJSON === 'function') {
            this.applyLegacySceneDirectionalLightData(primaryLegacy.toJSON());
        }

        legacyLights.forEach((go) => this.removeGameObject(go));

        if (shouldClearSelection && typeof window !== 'undefined' && typeof window.selectGameObject === 'function') {
            window.selectGameObject(null);
        }
    }

    setLightingEnabled(enabled) {
        this.isLit = enabled;
        this.updateLighting();
    }

    updateLighting() {
        this.migrateLegacyDirectionalLightsInScene();

        const isLitValue = (this.isLit !== false);
        if (this.ambientLight) {
            this.ambientLight.color.set(this.ambientColor !== undefined ? this.ambientColor : 0xffffff);
            this.ambientLight.intensity = isLitValue ? (this.ambientIntensity !== undefined ? this.ambientIntensity : 0.5) : 0;
            this.ambientLight.visible = isLitValue;
        }
        this.applySceneMistSettings();
        this.applySceneDirectionalLightSettings();

        // Update the global uniform so all already-patched materials react immediately
        if (this.globalUniforms && this.globalUniforms.uIsLit) {
            this.globalUniforms.uIsLit.value = isLitValue;
        }

        // Traverse ALL scene meshes and patch any material that hasn't been wired to uIsLit yet.
        // This catches GLTF/FBX embedded materials that bypass the managed material pipeline.
        if (this.scene) {
            const seenMats = new Set();
            this.scene.traverse(node => {
                if (!node.isMesh && !node.isSkinnedMesh) return;
                const mats = Array.isArray(node.material) ? node.material : [node.material];
                mats.forEach(mat => {
                    if (!mat || seenMats.has(mat) || mat._isLitPatched) return;
                    seenMats.add(mat);
                    // Only patch materials with lighting calculations
                    if (!(mat.isMeshStandardMaterial || mat.isMeshPhongMaterial || mat.isMeshLambertMaterial)) return;
                    const usesLayerPipeline = !!(
                        mat.userData &&
                        (
                            mat.userData.layerUniforms ||
                            mat.userData._textureLayerTreeInitialized === true ||
                            mat.userData._layerVersion !== undefined
                        )
                    );
                    // Layer pipeline already injects uIsLit logic and maintains its own shader cache key.
                    if (usesLayerPipeline) {
                        mat._isLitPatched = true;
                        return;
                    }

                    const globalUniforms = this.globalUniforms;
                    const prev = mat.onBeforeCompile;
                    const prevCacheKey = (typeof mat.customProgramCacheKey === 'function')
                        ? mat.customProgramCacheKey.bind(mat)
                        : null;
                    mat.onBeforeCompile = (shader, renderer) => {
                        if (prev) prev(shader, renderer);
                        shader.uniforms.uIsLit = globalUniforms.uIsLit;
                        if (!shader.fragmentShader.includes('uniform bool uIsLit')) {
                            shader.fragmentShader = `uniform bool uIsLit;\n` + shader.fragmentShader;
                        }
                        // When unlit: override diffuse to white ONLY if vertex colors are present,
                        // so vColor shows at full brightness. If no vertex colors, keep the actual
                        // base color so material color is visible in unlit mode.
                        shader.fragmentShader = shader.fragmentShader.replace(
                            'vec4 diffuseColor = vec4( diffuse, opacity );',
                            `#ifdef USE_COLOR
                            vec4 diffuseColor = vec4( uIsLit ? diffuse : vec3(1.0), opacity );
                            #else
                            vec4 diffuseColor = vec4( diffuse, opacity );
                            #endif`
                        );
                        // Override outgoingLight before tone mapping/colorspace, matching MeshBasicMaterial exactly
                        shader.fragmentShader = shader.fragmentShader.replace(
                            '#include <opaque_fragment>',
                            `if (!uIsLit) {
                                outgoingLight = diffuseColor.rgb + totalEmissiveRadiance;
                            }
                            #include <opaque_fragment>`
                        );
                    };
                    // Preserve any existing program key component to avoid colliding
                    // with specialized pipelines (e.g. layer-versioned shaders).
                    mat.customProgramCacheKey = () => {
                        const baseKey = prevCacheKey ? String(prevCacheKey()) : mat.uuid;
                        return `${baseKey}_lit_patched`;
                    };
                    mat._isLitPatched = true;
                    mat.needsUpdate = true;
                });
            });
        }

        // --- Editor Visuals Hiding ---
        this.gameObjects.forEach(go => {
            if (go.mesh) {
                go.mesh.traverse(node => {
                    if (node.userData && node.userData.isHelper) {
                        node.visible = !this.isPlaying;
                    }
                });
            }
        });

        // Also check scene root for standalone helpers (e.g. DirectionalLightHelper)
        if (this.scene) {
            this.scene.traverse(node => {
                if (node.userData && node.userData.isHelper) {
                    node.visible = !this.isPlaying;
                }
            });
        }
    }

    debugDrawLine(p1, p2, color = 0x00ff00) {
        if (!this.gizmoScene || this.debugLineCount >= this.maxDebugLines) return;

        const i = this.debugLineCount * 6;
        const c = (typeof color === 'number') ? new THREE.Color(color) : color;

        this.debugLinePositions[i] = p1.x;
        this.debugLinePositions[i + 1] = p1.y;
        this.debugLinePositions[i + 2] = p1.z;
        this.debugLinePositions[i + 3] = p2.x;
        this.debugLinePositions[i + 4] = p2.y;
        this.debugLinePositions[i + 5] = p2.z;

        this.debugLineColors[i] = c.r;
        this.debugLineColors[i + 1] = c.g;
        this.debugLineColors[i + 2] = c.b;
        this.debugLineColors[i + 3] = c.r;
        this.debugLineColors[i + 4] = c.g;
        this.debugLineColors[i + 5] = c.b;

        this.debugLineCount++;
    }

    clearDebugLines() {
        this.debugLineCount = 0;
    }

    // --- POST PROCESSING ---

    _normalizePostProcessEffect(effect) {
        const normalized = String(effect || 'none').trim().toLowerCase();
        switch (normalized) {
            case 'ao':
            case 'ambient occlusion':
                return 'ambient occlusion';
            case 'vignette':
            case 'vinheta':
                return 'vinheta';
            case 'bloom':
                return 'bloom';
            case 'outline':
                return 'outline';
            case 'monochrome':
            case 'grayscale':
                return 'monochrome';
            case 'solid':
            case 'solid color':
            case 'color':
                return 'solid color';
            case 'invert':
            case 'invert color':
                return 'invert color';
            default:
                return 'none';
        }
    }

    _normalizePostProcessNameList(listValue) {
        if (Array.isArray(listValue)) {
            return listValue
                .map((name) => String(name || '').trim())
                .filter((name) => name.length > 0);
        }

        if (typeof listValue === 'string') {
            return listValue
                .split(/[\n,;]+/)
                .map((name) => name.trim())
                .filter((name) => name.length > 0);
        }

        if (listValue == null) return [];
        const single = String(listValue).trim();
        return single ? [single] : [];
    }

    _getPostProcessViewportSize() {
        let width = window.innerWidth || 1;
        let height = window.innerHeight || 1;

        if (this.canvas && this.canvas.parentElement) {
            width = this.canvas.parentElement.clientWidth || width;
            height = this.canvas.parentElement.clientHeight || height;
        }

        return {
            width: Math.max(1, Math.floor(width)),
            height: Math.max(1, Math.floor(height))
        };
    }

    _isPanoramaBackgroundActive() {
        return this._normalizeSceneBackgroundMode(this.sceneBackground && this.sceneBackground.mode) === 'panorama';
    }

    _ensurePostProcessComposerDepthTarget(target, width, height) {
        if (!target || target.depthBuffer === false) return false;

        if (!target.depthTexture) {
            target.depthTexture = new THREE.DepthTexture(width, height, THREE.UnsignedIntType);
        }

        const depthTexture = target.depthTexture;
        if (!depthTexture) return false;

        if ('format' in depthTexture && THREE.DepthFormat !== undefined) depthTexture.format = THREE.DepthFormat;
        if ('type' in depthTexture && THREE.UnsignedIntType !== undefined) depthTexture.type = THREE.UnsignedIntType;

        if (depthTexture.image) {
            depthTexture.image.width = width;
            depthTexture.image.height = height;
        }
        depthTexture.needsUpdate = true;
        return true;
    }

    _ensurePostProcessComposerDepthTextures() {
        if (!this.postProcessComposer) return;

        const { width, height } = this._getPostProcessViewportSize();
        this._ensurePostProcessComposerDepthTarget(this.postProcessComposer.renderTarget1, width, height);
        this._ensurePostProcessComposerDepthTarget(this.postProcessComposer.renderTarget2, width, height);
    }

    _ensurePostProcessAODepthTarget() {
        const { width, height } = this._getPostProcessViewportSize();

        if (!this.postProcessAODepthTarget) {
            this.postProcessAODepthTarget = new THREE.WebGLRenderTarget(width, height, {
                minFilter: THREE.NearestFilter,
                magFilter: THREE.NearestFilter,
                format: THREE.RGBAFormat,
                depthBuffer: true,
                stencilBuffer: false
            });
            this.postProcessAODepthTarget.depthTexture = new THREE.DepthTexture(width, height, THREE.UnsignedIntType);
            if (this.postProcessAODepthTarget.depthTexture) {
                this.postProcessAODepthTarget.depthTexture.format = THREE.DepthFormat;
                this.postProcessAODepthTarget.depthTexture.type = THREE.UnsignedIntType;
            }
        }

        if (typeof this.postProcessAODepthTarget.setSize === 'function') {
            this.postProcessAODepthTarget.setSize(width, height);
        }

        if (this.postProcessAODepthTarget.depthTexture && this.postProcessAODepthTarget.depthTexture.image) {
            this.postProcessAODepthTarget.depthTexture.image.width = width;
            this.postProcessAODepthTarget.depthTexture.image.height = height;
            this.postProcessAODepthTarget.depthTexture.needsUpdate = true;
        }

        return this.postProcessAODepthTarget;
    }

    _renderPostProcessAODepthTexture() {
        if (!this.renderer || !this.scene || !this.camera) return null;

        const depthTarget = this._ensurePostProcessAODepthTarget();
        if (!depthTarget || !depthTarget.depthTexture) return null;

        const previousTarget = typeof this.renderer.getRenderTarget === 'function'
            ? this.renderer.getRenderTarget()
            : null;
        const previousAutoClear = this.renderer.autoClear;
        const previousBackground = this.scene.background;

        this.scene.background = null;
        this.renderer.autoClear = true;
        this.renderer.setRenderTarget(depthTarget);
        this.renderer.clear(true, true, true);
        this.renderer.render(this.scene, this.camera);
        this.renderer.setRenderTarget(previousTarget || null);
        this.renderer.autoClear = previousAutoClear;
        this.scene.background = previousBackground;

        return depthTarget.depthTexture;
    }

    _getLayerDepthFactorViewportSize() {
        if (!this.renderer || typeof this.renderer.getDrawingBufferSize !== 'function') {
            return this._getPostProcessViewportSize();
        }

        const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
        return {
            width: Math.max(1, Math.floor(Number(size && size.x) || 1)),
            height: Math.max(1, Math.floor(Number(size && size.y) || 1))
        };
    }

    _ensureLayerDepthFactorTarget() {
        const { width, height } = this._getLayerDepthFactorViewportSize();

        if (!this.layerDepthFactorTarget) {
            this.layerDepthFactorTarget = new THREE.WebGLRenderTarget(width, height, {
                minFilter: THREE.NearestFilter,
                magFilter: THREE.NearestFilter,
                format: THREE.RGBAFormat,
                depthBuffer: true,
                stencilBuffer: false
            });
            this.layerDepthFactorTarget.depthTexture = new THREE.DepthTexture(width, height, THREE.UnsignedIntType);
            if (this.layerDepthFactorTarget.depthTexture) {
                this.layerDepthFactorTarget.depthTexture.format = THREE.DepthFormat;
                this.layerDepthFactorTarget.depthTexture.type = THREE.UnsignedIntType;
                this.layerDepthFactorTarget.depthTexture.minFilter = THREE.NearestFilter;
                this.layerDepthFactorTarget.depthTexture.magFilter = THREE.NearestFilter;
            }
        }

        if (typeof this.layerDepthFactorTarget.setSize === 'function') {
            this.layerDepthFactorTarget.setSize(width, height);
        }

        if (this.layerDepthFactorTarget.depthTexture && this.layerDepthFactorTarget.depthTexture.image) {
            this.layerDepthFactorTarget.depthTexture.image.width = width;
            this.layerDepthFactorTarget.depthTexture.image.height = height;
            this.layerDepthFactorTarget.depthTexture.needsUpdate = true;
        }

        return this.layerDepthFactorTarget;
    }

    _ensureLayerSceneColorTarget() {
        const { width, height } = this._getLayerDepthFactorViewportSize();

        if (!this.layerSceneColorTarget) {
            this.layerSceneColorTarget = new THREE.WebGLRenderTarget(width, height, {
                minFilter: THREE.LinearFilter,
                magFilter: THREE.LinearFilter,
                format: THREE.RGBAFormat,
                depthBuffer: true,
                stencilBuffer: false
            });
        }

        if (typeof this.layerSceneColorTarget.setSize === 'function') {
            this.layerSceneColorTarget.setSize(width, height);
        }

        return this.layerSceneColorTarget;
    }

    _getLayerSceneColorCaptureMaterial(sourceMaterial) {
        if (!sourceMaterial || sourceMaterial.isMeshBasicMaterial === true) return sourceMaterial;
        const textureLayers = Array.isArray(sourceMaterial.userData && sourceMaterial.userData.textureLayers)
            ? sourceMaterial.userData.textureLayers
            : null;
        if (!textureLayers || textureLayers.length === 0) return null;

        sourceMaterial.userData = sourceMaterial.userData || {};
        const signature = [
            Number(sourceMaterial.userData._layerVersion) || 0,
            sourceMaterial.color && typeof sourceMaterial.color.getHexString === 'function' ? sourceMaterial.color.getHexString() : '',
            Number(sourceMaterial.opacity).toFixed(4),
            Number(sourceMaterial.alphaTest).toFixed(4),
            sourceMaterial.transparent ? 1 : 0,
            sourceMaterial.depthWrite ? 1 : 0,
            sourceMaterial.depthTest ? 1 : 0,
            Number(sourceMaterial.side) || 0,
            sourceMaterial.map ? sourceMaterial.map.uuid : '',
            sourceMaterial.alphaHash ? 1 : 0
        ].join('|');

        // Old projects/backups may still have a serialized stale copy inside userData.
        // Keep runtime cache out of userData so saves cannot persist temporary materials.
        if (Object.prototype.hasOwnProperty.call(sourceMaterial.userData, '_layerSceneColorCaptureMaterial')) {
            delete sourceMaterial.userData._layerSceneColorCaptureMaterial;
        }
        if (Object.prototype.hasOwnProperty.call(sourceMaterial.userData, '_layerSceneColorCaptureMaterialSignature')) {
            delete sourceMaterial.userData._layerSceneColorCaptureMaterialSignature;
        }

        let captureMaterial = sourceMaterial._layerSceneColorCaptureMaterial;
        if (!captureMaterial || sourceMaterial._layerSceneColorCaptureMaterialSignature !== signature) {
            if (captureMaterial && captureMaterial !== sourceMaterial) {
                if (captureMaterial.customDepthMaterial && typeof captureMaterial.customDepthMaterial.dispose === 'function') {
                    captureMaterial.customDepthMaterial.dispose();
                }
                if (captureMaterial.customDistanceMaterial && typeof captureMaterial.customDistanceMaterial.dispose === 'function') {
                    captureMaterial.customDistanceMaterial.dispose();
                }
                if (typeof captureMaterial.dispose === 'function') {
                    captureMaterial.dispose();
                }
            }

            captureMaterial = new THREE.MeshBasicMaterial();
            captureMaterial.copy(sourceMaterial);
            captureMaterial.defines = sourceMaterial.defines ? { ...sourceMaterial.defines } : undefined;
            captureMaterial.userData = {
                ...sourceMaterial.userData,
                textureLayers: normalizeTextureLayerTree(textureLayers),
                _textureLayerTreeInitialized: true
            };
            delete captureMaterial.userData.layerUniforms;
            delete captureMaterial.userData._baseRenderState;
            delete captureMaterial.userData._basePolygonOffsetState;
            delete captureMaterial.userData._layerSceneColorCaptureMaterial;
            delete captureMaterial.userData._layerSceneColorCaptureMaterialSignature;
            this.rebuildMaterialLayers(captureMaterial);

            sourceMaterial._layerSceneColorCaptureMaterial = captureMaterial;
            sourceMaterial._layerSceneColorCaptureMaterialSignature = signature;
        }

        return captureMaterial;
    }

    _sceneNeedsLayerDepthFactorTexture() {
        if (!this.scene) return false;

        let needsDepthTexture = false;
        this.scene.traverse((node) => {
            if (needsDepthTexture) return;
            if (!node || !node.visible || !node.isMesh || !node.material) return;

            const materials = Array.isArray(node.material) ? node.material : [node.material];
            for (let i = 0; i < materials.length; i++) {
                const material = materials[i];
                if (material && material.userData && material.userData._hasDepthFactorLayerSource) {
                    needsDepthTexture = true;
                    break;
                }
            }
        });

        return needsDepthTexture;
    }

    _renderLayerDepthFactorTexture() {
        if (!this.renderer || !this.scene || !this.camera) return null;
        if (!this._sceneNeedsLayerDepthFactorTexture()) return null;

        const depthTarget = this._ensureLayerDepthFactorTarget();
        if (!depthTarget || !depthTarget.depthTexture) return null;

        const hiddenMeshes = [];
        this.scene.traverse((node) => {
            if (!node || !node.visible || !node.isMesh || !node.material) return;

            const materials = Array.isArray(node.material) ? node.material : [node.material];
            const usesDepthFactor = materials.some((material) => material && material.userData && material.userData._hasDepthFactorLayerSource);
            if (!usesDepthFactor) return;

            hiddenMeshes.push(node);
            node.visible = false;
        });

        const previousTarget = typeof this.renderer.getRenderTarget === 'function'
            ? this.renderer.getRenderTarget()
            : null;
        const previousAutoClear = this.renderer.autoClear;
        const previousBackground = this.scene.background;

        try {
            this.scene.background = null;
            this.renderer.autoClear = true;
            this.renderer.setRenderTarget(depthTarget);
            this.renderer.clear(true, true, true);
            this.renderer.render(this.scene, this.camera);
            return depthTarget.depthTexture;
        } finally {
            this.renderer.setRenderTarget(previousTarget || null);
            this.renderer.autoClear = previousAutoClear;
            this.scene.background = previousBackground;
            hiddenMeshes.forEach((node) => {
                if (node) node.visible = true;
            });
        }
    }

    _sceneNeedsLayerSceneColorTexture() {
        if (!this.scene) return false;

        let needsSceneColor = false;
        this.scene.traverse((node) => {
            if (needsSceneColor) return;
            if (!node || !node.visible || !node.isMesh || !node.material) return;

            const materials = Array.isArray(node.material) ? node.material : [node.material];
            for (let i = 0; i < materials.length; i++) {
                const material = materials[i];
                if (material && material.userData && material.userData._hasOpticsRefraction) {
                    needsSceneColor = true;
                    break;
                }
            }
        });

        return needsSceneColor;
    }

    _renderLayerSceneColorTexture() {
        if (!this.renderer || !this.scene || !this.camera) return null;
        if (!this._sceneNeedsLayerSceneColorTexture()) return null;

        const colorTarget = this._ensureLayerSceneColorTarget();
        if (!colorTarget || !colorTarget.texture) return null;

        const hiddenMeshes = [];
        const captureMaterialOverrides = [];
        const captureMaterialSwaps = [];
        this.scene.traverse((node) => {
            if (!node || !node.visible || !node.isMesh || !node.material) return;

            const materials = Array.isArray(node.material) ? node.material : [node.material];
            const usesOpticsRefraction = materials.some((material) => material && material.userData && material.userData._hasOpticsRefraction);
            if (!usesOpticsRefraction) return;

            hiddenMeshes.push(node);
            node.visible = false;
        });

        this.scene.traverse((node) => {
            if (!node || !node.visible || !node.isMesh || !node.material) return;
            const materials = Array.isArray(node.material) ? node.material : [node.material];
            materials.forEach((material) => {
                if (!material || !material.userData || !material.userData.layerUniforms) return;
                if (!material.transparent && material.depthWrite !== false) return;
                captureMaterialOverrides.push({
                    material,
                    transparent: material.transparent,
                    depthWrite: material.depthWrite,
                    depthTest: material.depthTest,
                    blending: material.blending,
                    blendSrc: material.blendSrc,
                    blendDst: material.blendDst,
                    blendEquation: material.blendEquation,
                    blendSrcAlpha: material.blendSrcAlpha,
                    blendDstAlpha: material.blendDstAlpha,
                    blendEquationAlpha: material.blendEquationAlpha
                });
                material.transparent = false;
                material.depthWrite = true;
                material.depthTest = true;
                material.blending = THREE.NormalBlending;
                material.blendSrc = THREE.SrcAlphaFactor;
                material.blendDst = THREE.OneMinusSrcAlphaFactor;
                material.blendEquation = THREE.AddEquation;
                material.blendSrcAlpha = THREE.OneFactor;
                material.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
                material.blendEquationAlpha = THREE.AddEquation;
            });
        });

        this.scene.traverse((node) => {
            if (!node || !node.visible || !node.isMesh || !node.material) return;
            if (Array.isArray(node.material)) {
                const originalMaterials = node.material;
                const swappedMaterials = originalMaterials.map((material) => {
                    const captureMaterial = this._getLayerSceneColorCaptureMaterial(material);
                    return captureMaterial || material;
                });
                const changed = swappedMaterials.some((material, index) => material !== originalMaterials[index]);
                if (changed) {
                    captureMaterialSwaps.push({ node, originalMaterials });
                    node.material = swappedMaterials;
                }
                return;
            }

            const captureMaterial = this._getLayerSceneColorCaptureMaterial(node.material);
            if (captureMaterial && captureMaterial !== node.material) {
                captureMaterialSwaps.push({ node, originalMaterial: node.material });
                node.material = captureMaterial;
            }
        });

        const previousTarget = typeof this.renderer.getRenderTarget === 'function'
            ? this.renderer.getRenderTarget()
            : null;
        const previousAutoClear = this.renderer.autoClear;
        const previousOpticsDisabled = this.globalUniforms.uLayerOpticsDisabled.value;
        const previousCaptureUnlit = this.globalUniforms.uLayerSceneColorCaptureUnlit.value;

        try {
            this.globalUniforms.uLayerOpticsDisabled.value = 1;
            this.globalUniforms.uLayerSceneColorCaptureUnlit.value = 1;
            this.renderer.autoClear = true;
            this.renderer.setRenderTarget(colorTarget);
            this.renderer.clear(true, true, true);
            this.renderer.render(this.scene, this.camera);
            return colorTarget.texture;
        } finally {
            this.globalUniforms.uLayerOpticsDisabled.value = previousOpticsDisabled;
            this.globalUniforms.uLayerSceneColorCaptureUnlit.value = previousCaptureUnlit;
            this.renderer.setRenderTarget(previousTarget || null);
            this.renderer.autoClear = previousAutoClear;
            captureMaterialOverrides.forEach((entry) => {
                if (!entry || !entry.material) return;
                entry.material.transparent = entry.transparent;
                entry.material.depthWrite = entry.depthWrite;
                entry.material.depthTest = entry.depthTest;
                entry.material.blending = entry.blending;
                entry.material.blendSrc = entry.blendSrc;
                entry.material.blendDst = entry.blendDst;
                entry.material.blendEquation = entry.blendEquation;
                entry.material.blendSrcAlpha = entry.blendSrcAlpha;
                entry.material.blendDstAlpha = entry.blendDstAlpha;
                entry.material.blendEquationAlpha = entry.blendEquationAlpha;
            });
            captureMaterialSwaps.forEach((entry) => {
                if (!entry || !entry.node) return;
                if (entry.originalMaterials) {
                    entry.node.material = entry.originalMaterials;
                } else if (entry.originalMaterial) {
                    entry.node.material = entry.originalMaterial;
                }
            });
            hiddenMeshes.forEach((node) => {
                if (node) node.visible = true;
            });
        }
    }

    _updateLayerDepthFactorUniformsForFrame() {
        const depthTexture = this._renderLayerDepthFactorTexture();
        const viewportSize = this._getLayerDepthFactorViewportSize();
        const depthAvailable = !!(depthTexture && this.camera);

        this.globalUniforms.uLayerSceneDepth.value = depthTexture || null;
        this.globalUniforms.uLayerSceneDepthAvailable.value = depthAvailable ? 1 : 0;
        this.globalUniforms.uLayerSceneDepthSize.value.set(viewportSize.width, viewportSize.height);
        this.globalUniforms.uLayerSceneCameraNear.value = Number(this.camera && this.camera.near) || 0.01;
        this.globalUniforms.uLayerSceneCameraFar.value = Number(this.camera && this.camera.far) || 1000.0;
        this.globalUniforms.uLayerSceneDepthPerspective.value = this.camera && this.camera.isPerspectiveCamera ? 1 : 0;
    }

    _updateLayerSceneColorUniformsForFrame() {
        const colorTexture = this._renderLayerSceneColorTexture();
        const viewportSize = this._getLayerDepthFactorViewportSize();
        this.globalUniforms.uLayerSceneColor.value = colorTexture || null;
        this.globalUniforms.uLayerSceneColorAvailable.value = colorTexture ? 1 : 0;
        this.globalUniforms.uLayerSceneColorSize.value.set(viewportSize.width, viewportSize.height);
    }

    _ensurePostProcessComposer() {
        if (!this.postProcessComposer) {
            this.postProcessComposer = new EffectComposer(this.renderer);
            this.postProcessRenderPass = new RenderPass(this.scene, this.camera);
            this.postProcessComposer.addPass(this.postProcessRenderPass);
            this.postProcessOutputPass = new OutputPass();
            this.postProcessComposer.addPass(this.postProcessOutputPass);
        }

        if (this.postProcessRenderPass) {
            this.postProcessRenderPass.scene = this.scene;
            this.postProcessRenderPass.camera = this.camera;
        }
        this._rebuildPostProcessPassChain();

        const { width, height } = this._getPostProcessViewportSize();
        if (typeof this.postProcessComposer.setSize === 'function') {
            this.postProcessComposer.setSize(width, height);
        }
        this._ensurePostProcessComposerDepthTextures();
    }

    _rebuildPostProcessPassChain() {
        if (!this.postProcessComposer || !this.postProcessRenderPass) return;

        const effectPasses = Array.isArray(this.postProcessEffectPasses)
            ? this.postProcessEffectPasses.filter(Boolean)
            : [];
        const hasN8AOInternalBeautyPass = effectPasses.some((pass) => pass instanceof N8AOPass);
        const chain = [];

        // N8AOPass already renders beauty internally; keep RenderPass for all other cases.
        if (!hasN8AOInternalBeautyPass) {
            chain.push(this.postProcessRenderPass);
        }

        for (let i = 0; i < effectPasses.length; i++) {
            chain.push(effectPasses[i]);
        }
        if (this.postProcessOutputPass) chain.push(this.postProcessOutputPass);
        this.postProcessComposer.passes = chain;

    }

    _removePostProcessPass(pass) {
        if (!pass || !this.postProcessComposer) return;

        if (typeof this.postProcessComposer.removePass === 'function') {
            this.postProcessComposer.removePass(pass);
            return;
        }

        const passList = this.postProcessComposer.passes;
        if (!Array.isArray(passList)) return;

        const index = passList.indexOf(pass);
        if (index >= 0) passList.splice(index, 1);
    }

    _setActivePostProcessPass(pass, passType = 'none') {
        this.postProcessEffectPass = pass || null;
        this.postProcessPassType = pass ? passType : 'none';
        this.postProcessEffectPasses = pass ? [pass] : [];
        this.postProcessEnabled = !!pass;
        if (this.postProcessPassByEffect && typeof this.postProcessPassByEffect.clear === 'function') {
            this.postProcessPassByEffect.clear();
            if (pass && passType && passType !== 'none') {
                this.postProcessPassByEffect.set(passType, pass);
            }
        }
        this._rebuildPostProcessPassChain();
    }

    _syncPostProcessEffectPasses() {
        const orderedEffects = [];

        if (this.postProcessConfigByEffect.has('ambient occlusion')) {
            orderedEffects.push('ambient occlusion');
        }

        this.postProcessConfigByEffect.forEach((_cfg, effect) => {
            if (effect === 'ambient occlusion') return;
            orderedEffects.push(effect);
        });

        const passes = [];
        this.postProcessPassByEffect.clear();

        for (let i = 0; i < orderedEffects.length; i++) {
            const effect = orderedEffects[i];
            const cfg = this.postProcessConfigByEffect.get(effect);
            if (!cfg || !cfg.enabled || effect === 'none') continue;

            const pass = this._applyPostProcessPassConfig(effect, cfg);
            if (!pass) continue;

            passes.push(pass);
            this.postProcessPassByEffect.set(effect, pass);
        }

        this.postProcessEffectPasses = passes;
        this.postProcessEffectPass = passes.length > 0 ? passes[0] : null;
        this.postProcessPassType = passes.length > 0
            ? (orderedEffects.find((effect) => this.postProcessPassByEffect.has(effect)) || 'none')
            : 'none';
        this.postProcessEnabled = passes.length > 0;
        this._rebuildPostProcessPassChain();
    }

    _ensureGTAOAlphaCutoutSupport(pass) {
        if (!pass || pass.__EDGEAlphaCutoutPatched) return;
        if (!pass.normalRenderTarget || !pass.gtaoMaterial || !pass.pdMaterial || typeof pass._renderOverride !== 'function') return;

        const makeFlatTexture = (rgba) => {
            const texture = new THREE.DataTexture(new Uint8Array(rgba), 1, 1, THREE.RGBAFormat);
            texture.needsUpdate = true;
            if ('colorSpace' in texture) texture.colorSpace = THREE.NoColorSpace;
            if ('encoding' in texture && THREE.LinearEncoding !== undefined) texture.encoding = THREE.LinearEncoding;
            texture.flipY = false;
            texture.generateMipmaps = false;
            texture.minFilter = THREE.NearestFilter;
            texture.magFilter = THREE.NearestFilter;
            return texture;
        };

        const fallbackWhite = makeFlatTexture([255, 255, 255, 255]);
        const fallbackBlack = makeFlatTexture([0, 0, 0, 0]);

        const markerDepthMaterial = new THREE.MeshDepthMaterial({
            depthPacking: THREE.RGBADepthPacking,
            alphaTest: 0.00001
        });
        markerDepthMaterial.blending = THREE.NoBlending;
        markerDepthMaterial.depthTest = true;
        markerDepthMaterial.depthWrite = true;
        markerDepthMaterial.map = fallbackWhite;
        markerDepthMaterial.alphaMap = fallbackWhite;
        markerDepthMaterial.side = THREE.FrontSide;
        markerDepthMaterial.needsUpdate = true;

        const depthMaterialCache = new WeakMap();
        const createdDepthMaterials = new Set();
        const disposeTrackedDepthMaterials = () => {
            createdDepthMaterials.forEach((mat) => {
                if (mat && typeof mat.dispose === 'function') mat.dispose();
            });
            createdDepthMaterials.clear();
        };

        const ensureFallbackDepthMaterial = (sourceMaterial) => {
            if (!sourceMaterial) return markerDepthMaterial;
            let depthMaterial = depthMaterialCache.get(sourceMaterial);
            if (!depthMaterial) {
                depthMaterial = new THREE.MeshDepthMaterial({
                    depthPacking: THREE.RGBADepthPacking,
                    alphaTest: 0.00001
                });
                depthMaterial.blending = THREE.NoBlending;
                depthMaterial.depthTest = true;
                depthMaterial.depthWrite = true;
                depthMaterial.map = fallbackWhite;
                depthMaterial.alphaMap = fallbackWhite;
                depthMaterial.side = THREE.FrontSide;
                depthMaterial.needsUpdate = true;
                depthMaterialCache.set(sourceMaterial, depthMaterial);
                createdDepthMaterials.add(depthMaterial);
            }
            return depthMaterial;
        };

        const configureDepthMaterialFromSource = (depthMaterial, sourceMaterial) => {
            if (!depthMaterial || !sourceMaterial) return depthMaterial;

            const srcAlphaTest = Number(sourceMaterial.alphaTest);
            const srcOpacity = Number(sourceMaterial.opacity);
            const srcTransparent = !!sourceMaterial.transparent;
            const hasMap = !!sourceMaterial.map;
            const hasAlphaMap = !!sourceMaterial.alphaMap;
            const hasLayerUniforms = !!(sourceMaterial.userData && sourceMaterial.userData.layerUniforms);
            const hasCustomDepth = !!sourceMaterial.customDepthMaterial;
            const hasHardCutout = (Number.isFinite(srcAlphaTest) && srcAlphaTest > 0.0001) || hasAlphaMap;
            const shouldDiscardAll = srcTransparent && !hasHardCutout && !hasLayerUniforms && !hasCustomDepth && (!hasMap || (Number.isFinite(srcOpacity) && srcOpacity < 0.999));

            depthMaterial.map = shouldDiscardAll ? fallbackBlack : (hasMap ? sourceMaterial.map : fallbackWhite);
            depthMaterial.alphaMap = shouldDiscardAll ? fallbackBlack : (hasAlphaMap ? sourceMaterial.alphaMap : fallbackWhite);

            if (shouldDiscardAll) {
                depthMaterial.alphaTest = 0.5;
            } else if (Number.isFinite(srcAlphaTest) && srcAlphaTest > 0.0001) {
                depthMaterial.alphaTest = srcAlphaTest;
            } else if (srcTransparent && hasMap) {
                depthMaterial.alphaTest = 0.15;
            } else {
                depthMaterial.alphaTest = 0.00001;
            }

            depthMaterial.side = (sourceMaterial.side !== undefined) ? sourceMaterial.side : THREE.FrontSide;
            return depthMaterial;
        };

        const resolveDepthMaterialForSource = (sourceMaterial, object3d) => {
            if (!sourceMaterial) return markerDepthMaterial;
            if (sourceMaterial.userData && sourceMaterial.userData.disableAO === true) {
                const depthMaterial = ensureFallbackDepthMaterial(sourceMaterial);
                depthMaterial.map = fallbackBlack;
                depthMaterial.alphaMap = fallbackBlack;
                depthMaterial.alphaTest = 0.5;
                depthMaterial.side = (sourceMaterial.side !== undefined) ? sourceMaterial.side : THREE.FrontSide;
                return depthMaterial;
            }

            if (!Array.isArray(object3d.material) && object3d.customDepthMaterial) {
                return object3d.customDepthMaterial;
            }
            if (sourceMaterial.customDepthMaterial) {
                return sourceMaterial.customDepthMaterial;
            }

            const depthMaterial = ensureFallbackDepthMaterial(sourceMaterial);
            return configureDepthMaterialFromSource(depthMaterial, sourceMaterial);
        };

        pass.normalMaterial = markerDepthMaterial;

        // Reconstruct normals from depth so alpha-cutout depth drives AO shape.
        pass.gtaoMaterial.defines.NORMAL_VECTOR_TYPE = 0;
        pass.gtaoMaterial.needsUpdate = true;
        pass.pdMaterial.defines.NORMAL_VECTOR_TYPE = 0;
        pass.pdMaterial.needsUpdate = true;

        const originalRenderOverride = pass._renderOverride.bind(pass);
        pass._renderOverride = (renderer, overrideMaterial, renderTarget, clearColor, clearAlpha) => {
            if (overrideMaterial !== markerDepthMaterial || !pass.scene || typeof pass.scene.traverse !== 'function') {
                originalRenderOverride(renderer, overrideMaterial, renderTarget, clearColor, clearAlpha);
                return;
            }

            renderer.getClearColor(pass._originalClearColor);
            const originalClearAlpha = renderer.getClearAlpha();
            const originalAutoClear = renderer.autoClear;
            const swappedMaterials = [];

            renderer.setRenderTarget(renderTarget);
            renderer.autoClear = false;

            if ((clearColor !== undefined) && (clearColor !== null)) {
                renderer.setClearColor(clearColor);
                renderer.setClearAlpha(clearAlpha || 0.0);
                renderer.clear();
            }

            pass.scene.traverse((obj) => {
                if (!obj || !obj.isMesh) return;
                const originalMaterial = obj.material;
                let depthReplacement = markerDepthMaterial;

                if (Array.isArray(originalMaterial)) {
                    depthReplacement = originalMaterial.map((sourceMat) => resolveDepthMaterialForSource(sourceMat, obj));
                } else {
                    depthReplacement = resolveDepthMaterialForSource(originalMaterial, obj);
                }

                swappedMaterials.push({ obj, originalMaterial });
                obj.material = depthReplacement;
            });

            try {
                renderer.render(pass.scene, pass.camera);
            } finally {
                for (let i = 0; i < swappedMaterials.length; i++) {
                    const entry = swappedMaterials[i];
                    if (!entry || !entry.obj) continue;
                    entry.obj.material = entry.originalMaterial;
                }
                renderer.autoClear = originalAutoClear;
                renderer.setClearColor(pass._originalClearColor);
                renderer.setClearAlpha(originalClearAlpha);
            }
        };

        const originalDispose = typeof pass.dispose === 'function' ? pass.dispose.bind(pass) : null;
        pass.dispose = () => {
            fallbackWhite.dispose();
            fallbackBlack.dispose();
            markerDepthMaterial.dispose();
            disposeTrackedDepthMaterials();
            if (originalDispose) originalDispose();
        };

        pass.__EDGEAlphaCutoutPatched = true;
    }

    _collectOutlineSelection(targetNames = []) {
        const normalizedNames = this._normalizePostProcessNameList(targetNames)
            .map((name) => name.toLowerCase());
        const matchAll = normalizedNames.length === 0;
        const nameSet = new Set(normalizedNames);
        const selected = [];
        const selectedUUIDs = new Set();

        const addSelection = (object3d) => {
            if (!object3d || !object3d.isObject3D) return;
            if (selectedUUIDs.has(object3d.uuid)) return;
            selectedUUIDs.add(object3d.uuid);
            selected.push(object3d);
        };

        if (matchAll) {
            this.scene.traverse((obj) => {
                if (!obj || !obj.isMesh) return;
                addSelection(obj);
            });
            return selected;
        }

        this.gameObjects.forEach((go) => {
            if (!go || !go.mesh) return;
            const goName = String(go.name || '').trim().toLowerCase();
            const meshName = String(go.mesh.name || '').trim().toLowerCase();
            if (nameSet.has(goName) || nameSet.has(meshName)) {
                addSelection(go.mesh);
            }
        });

        this.scene.traverse((obj) => {
            if (!obj || !obj.isMesh) return;
            const meshName = String(obj.name || '').trim().toLowerCase();
            if (nameSet.has(meshName)) {
                addSelection(obj);
            }
        });

        return selected;
    }

    _refreshOutlineSelection() {
        if (!this.postProcessOutlinePass) return;
        const targetNames = this.postProcessConfig && Array.isArray(this.postProcessConfig.outlineObjectNames)
            ? this.postProcessConfig.outlineObjectNames
            : [];
        this.postProcessOutlinePass.selectedObjects = this._collectOutlineSelection(targetNames);
    }

    _applyPostProcessPassConfig(effect, configOverride = null) {
        const config = configOverride || this.postProcessConfig || DEFAULT_POST_PROCESS_CONFIG;
        const { width, height } = this._getPostProcessViewportSize();
        const asNumber = (value, fallback) => {
            const num = Number(value);
            return Number.isFinite(num) ? num : fallback;
        };
        const asColor = (value, fallback) => {
            const candidate = value == null ? fallback : value;
            try {
                return new THREE.Color(candidate);
            } catch (_error) {
                return new THREE.Color(fallback);
            }
        };

        let pass = null;
        try {
            switch (effect) {
                case 'ambient occlusion': {
                    const aoIntensity = Math.max(0, asNumber(config.aoIntensity, DEFAULT_POST_PROCESS_CONFIG.aoIntensity));
                    const aoRadius = Math.max(0.01, asNumber(config.aoRadius, DEFAULT_POST_PROCESS_CONFIG.aoRadius));
                    const legacyMinDistance = Math.max(0, asNumber(config.aoMinDistance, 0.0));
                    const legacyMaxDistance = Math.max(0.0001, asNumber(config.aoMaxDistance, 1.0));
                    const aoDistanceFalloff = Math.max(
                        0.01,
                        asNumber(
                            config.aoDistanceFalloff,
                            Math.max(0.01, legacyMaxDistance - legacyMinDistance)
                        )
                    );

                    if (!this.postProcessGTAOPass) {
                        this.postProcessGTAOPass = new N8AOPass(this.scene, this.camera, width, height);
                    }
                    pass = this.postProcessGTAOPass;

                    if ('scene' in pass) pass.scene = this.scene;
                    if ('camera' in pass) pass.camera = this.camera;
                    if (typeof pass.setSize === 'function') pass.setSize(width, height);
                    if ('clear' in pass) pass.clear = true;

                    if (!pass.__EDGEN8AOQualityInit && typeof pass.setQualityMode === 'function') {
                        pass.setQualityMode('Performance');
                        pass.__EDGEN8AOQualityInit = true;
                    }

                    if (pass.configuration) {
                        // OutputPass handles final output conversion in our pipeline.
                        pass.configuration.gammaCorrection = false;
                        pass.configuration.screenSpaceRadius = false;
                        pass.configuration.aoRadius = aoRadius;
                        pass.configuration.intensity = aoIntensity;
                        pass.configuration.distanceFalloff = aoDistanceFalloff;
                        pass.configuration.denoiseIterations = 1;
                        pass.configuration.halfRes = true;
                        pass.configuration.depthAwareUpsampling = true;
                        pass.configuration.renderMode = 0;
                    }
                    if (pass.configuration && pass instanceof N8AOPass) {
                        // N8AOPass path renders scene beauty internally.
                        pass.configuration.autoRenderBeauty = true;
                    }

                    if (!pass.__EDGEN8AOTransparencyInit) {
                        if (typeof pass.detectTransparency === 'function') pass.detectTransparency();
                        if ('autoDetectTransparency' in pass) pass.autoDetectTransparency = false;
                        pass.__EDGEN8AOTransparencyInit = true;
                    }

                    if (typeof pass.setDisplayMode === 'function') {
                        pass.setDisplayMode('Combined');
                    }
                    break;
                }
                case 'vinheta': {
                    if (!this.postProcessVignettePass) {
                        this.postProcessVignettePass = new ShaderPass(VIGNETTE_POST_SHADER);
                    }
                    pass = this.postProcessVignettePass;
                    if (pass.uniforms && pass.uniforms.offset) {
                        pass.uniforms.offset.value = asNumber(config.vignetteOffset, DEFAULT_POST_PROCESS_CONFIG.vignetteOffset);
                    }
                    if (pass.uniforms && pass.uniforms.darkness) {
                        pass.uniforms.darkness.value = asNumber(config.vignetteDarkness, DEFAULT_POST_PROCESS_CONFIG.vignetteDarkness);
                    }
                    break;
                }
                case 'bloom': {
                    if (!this.postProcessBloomPass) {
                        this.postProcessBloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 1.2, 0.2, 0.85);
                    }
                    pass = this.postProcessBloomPass;
                    if (typeof pass.setSize === 'function') pass.setSize(width, height);
                    if ('strength' in pass) pass.strength = asNumber(config.bloomStrength, DEFAULT_POST_PROCESS_CONFIG.bloomStrength);
                    if ('radius' in pass) pass.radius = asNumber(config.bloomRadius, DEFAULT_POST_PROCESS_CONFIG.bloomRadius);
                    if ('threshold' in pass) pass.threshold = asNumber(config.bloomThreshold, DEFAULT_POST_PROCESS_CONFIG.bloomThreshold);
                    break;
                }
                case 'outline': {
                    if (!this.postProcessOutlinePass) {
                        this.postProcessOutlinePass = new OutlinePass(new THREE.Vector2(width, height), this.scene, this.camera);
                    }
                    pass = this.postProcessOutlinePass;
                    if ('renderScene' in pass) pass.renderScene = this.scene;
                    if ('renderCamera' in pass) pass.renderCamera = this.camera;
                    if (typeof pass.setSize === 'function') pass.setSize(width, height);
                    if ('edgeStrength' in pass) pass.edgeStrength = asNumber(config.outlineStrength, DEFAULT_POST_PROCESS_CONFIG.outlineStrength);
                    if ('edgeThickness' in pass) pass.edgeThickness = asNumber(config.outlineThickness, DEFAULT_POST_PROCESS_CONFIG.outlineThickness);
                    if ('pulsePeriod' in pass) pass.pulsePeriod = asNumber(config.outlinePulseSpeed, DEFAULT_POST_PROCESS_CONFIG.outlinePulseSpeed);
                    const outlineColor = asColor(config.outlineColor, DEFAULT_POST_PROCESS_CONFIG.outlineColor);
                    if (pass.visibleEdgeColor && typeof pass.visibleEdgeColor.copy === 'function') {
                        pass.visibleEdgeColor.copy(outlineColor);
                    }
                    if (pass.hiddenEdgeColor && typeof pass.hiddenEdgeColor.copy === 'function') {
                        pass.hiddenEdgeColor.copy(outlineColor);
                    }
                    this._refreshOutlineSelection();
                    break;
                }
                case 'monochrome': {
                    if (!this.postProcessMonochromePass) {
                        this.postProcessMonochromePass = new ShaderPass(MONOCHROME_POST_SHADER);
                    }
                    pass = this.postProcessMonochromePass;
                    if (pass.uniforms && pass.uniforms.strength) {
                        pass.uniforms.strength.value = asNumber(config.monochromeStrength, DEFAULT_POST_PROCESS_CONFIG.monochromeStrength);
                    }
                    break;
                }
                case 'solid color': {
                    if (!this.postProcessSolidColorPass) {
                        this.postProcessSolidColorPass = new ShaderPass(SOLID_COLOR_POST_SHADER);
                    }
                    pass = this.postProcessSolidColorPass;
                    if (pass.uniforms && pass.uniforms.filterColor && pass.uniforms.filterColor.value) {
                        pass.uniforms.filterColor.value.copy(asColor(config.solidColor, DEFAULT_POST_PROCESS_CONFIG.solidColor));
                    }
                    if (pass.uniforms && pass.uniforms.opacity) {
                        pass.uniforms.opacity.value = asNumber(config.solidOpacity, DEFAULT_POST_PROCESS_CONFIG.solidOpacity);
                    }
                    break;
                }
                case 'invert color': {
                    if (!this.postProcessInvertPass) {
                        this.postProcessInvertPass = new ShaderPass(INVERT_POST_SHADER);
                    }
                    pass = this.postProcessInvertPass;
                    if (pass.uniforms && pass.uniforms.strength) {
                        pass.uniforms.strength.value = asNumber(config.invertStrength, DEFAULT_POST_PROCESS_CONFIG.invertStrength);
                    }
                    break;
                }
                default:
                    pass = null;
                    break;
            }
        } catch (error) {
            pass = null;
            console.error('[EDGE] Failed to configure post process pass:', error);
        }

        return pass;
    }

    setPostProcessConfig(config = {}) {
        const incoming = (config && typeof config === 'object') ? config : {};
        const normalizedEffect = this._normalizePostProcessEffect(incoming.effect || incoming.filter || 'none');
        const shouldClearAll = normalizedEffect === 'none' && (
            incoming.clearAll === true ||
            incoming.enabled === false ||
            Object.keys(incoming).length <= 2
        );

        if (shouldClearAll) {
            this.postProcessConfigByEffect.clear();
            this.postProcessPassByEffect.clear();
            this.postProcessConfig = {
                ...DEFAULT_POST_PROCESS_CONFIG,
                ...this.postProcessConfig,
                ...incoming,
                effect: 'none',
                enabled: false
            };
            this.postProcessEnabled = false;
            this.postProcessEffectPass = null;
            this.postProcessEffectPasses = [];
            this.postProcessPassType = 'none';
            this._rebuildPostProcessPassChain();
            return;
        }

        if (normalizedEffect === 'none') {
            return;
        }

        const base = this.postProcessConfigByEffect.get(normalizedEffect) || {
            ...DEFAULT_POST_PROCESS_CONFIG,
            effect: normalizedEffect,
            enabled: true
        };

        const next = {
            ...base,
            ...incoming,
            effect: normalizedEffect
        };

        if (incoming.outlineObjectNames !== undefined) {
            next.outlineObjectNames = this._normalizePostProcessNameList(incoming.outlineObjectNames);
        } else if (incoming.outlineObjects !== undefined) {
            next.outlineObjectNames = this._normalizePostProcessNameList(incoming.outlineObjects);
        } else {
            next.outlineObjectNames = this._normalizePostProcessNameList(next.outlineObjectNames);
        }

        next.enabled = incoming.enabled === undefined ? !!base.enabled : !!incoming.enabled;
        this.postProcessConfig = { ...this.postProcessConfig, ...next };

        if (!next.enabled) {
            this.postProcessConfigByEffect.delete(normalizedEffect);
        } else {
            this.postProcessConfigByEffect.set(normalizedEffect, next);
        }

        this._ensurePostProcessComposer();
        this._syncPostProcessEffectPasses();
    }

    _normalizeScenePostProcessEntry(entry, fallbackEffect = 'ambient occlusion') {
        const source = (entry && typeof entry === 'object') ? entry : {};
        const effect = this._normalizePostProcessEffect(source.effect || source.filter || fallbackEffect);
        if (effect === 'none') return null;

        const asNumber = (value, fallback, min = -Infinity, max = Infinity) => {
            const n = Number(value);
            if (!Number.isFinite(n)) return fallback;
            return Math.min(max, Math.max(min, n));
        };
        const asColor = (value, fallback) => {
            try {
                return `#${new THREE.Color(value ?? fallback).getHexString()}`;
            } catch (_error) {
                return `#${new THREE.Color(fallback).getHexString()}`;
            }
        };
        const outlineObjectNames = this._normalizePostProcessNameList(
            source.outlineObjectNames !== undefined ? source.outlineObjectNames : source.outlineObjects
        );

        return {
            effect,
            enabled: source.enabled === undefined ? true : !!source.enabled,
            aoRadius: asNumber(source.aoRadius, DEFAULT_POST_PROCESS_CONFIG.aoRadius, 0.1, 32),
            aoIntensity: asNumber(source.aoIntensity, DEFAULT_POST_PROCESS_CONFIG.aoIntensity, 0, 5),
            aoDistanceFalloff: asNumber(source.aoDistanceFalloff, DEFAULT_POST_PROCESS_CONFIG.aoDistanceFalloff, 0.01, 10),
            vignetteOffset: asNumber(source.vignetteOffset, DEFAULT_POST_PROCESS_CONFIG.vignetteOffset, 0.1, 4),
            vignetteDarkness: asNumber(source.vignetteDarkness, DEFAULT_POST_PROCESS_CONFIG.vignetteDarkness, 0, 3),
            bloomStrength: asNumber(source.bloomStrength, DEFAULT_POST_PROCESS_CONFIG.bloomStrength, 0, 5),
            bloomRadius: asNumber(source.bloomRadius, DEFAULT_POST_PROCESS_CONFIG.bloomRadius, 0, 1),
            bloomThreshold: asNumber(source.bloomThreshold, DEFAULT_POST_PROCESS_CONFIG.bloomThreshold, 0, 1),
            outlineColor: asColor(source.outlineColor, DEFAULT_POST_PROCESS_CONFIG.outlineColor),
            outlineStrength: asNumber(source.outlineStrength, DEFAULT_POST_PROCESS_CONFIG.outlineStrength, 0, 20),
            outlineThickness: asNumber(source.outlineThickness, DEFAULT_POST_PROCESS_CONFIG.outlineThickness, 0, 8),
            outlinePulseSpeed: asNumber(source.outlinePulseSpeed, DEFAULT_POST_PROCESS_CONFIG.outlinePulseSpeed, 0, 10),
            outlineObjectNames,
            // Keep a user-editable string form for inspector input fields.
            outlineObjects: outlineObjectNames.join(', '),
            monochromeStrength: asNumber(source.monochromeStrength, DEFAULT_POST_PROCESS_CONFIG.monochromeStrength, 0, 1),
            solidColor: asColor(source.solidColor, DEFAULT_POST_PROCESS_CONFIG.solidColor),
            solidOpacity: asNumber(source.solidOpacity, DEFAULT_POST_PROCESS_CONFIG.solidOpacity, 0, 1),
            invertStrength: asNumber(source.invertStrength, DEFAULT_POST_PROCESS_CONFIG.invertStrength, 0, 1)
        };
    }

    _cloneScenePostProcessStack(stack = this.scenePostProcessStack) {
        if (!Array.isArray(stack)) return [];
        return stack.map((entry) => ({
            ...entry,
            outlineObjectNames: Array.isArray(entry.outlineObjectNames) ? [...entry.outlineObjectNames] : []
        }));
    }

    _applyScenePostProcessStack() {
        this.setPostProcessConfig({ effect: 'none', enabled: false, clearAll: true });

        if (!Array.isArray(this.scenePostProcessStack) || this.scenePostProcessStack.length === 0) {
            return;
        }

        for (let i = 0; i < this.scenePostProcessStack.length; i++) {
            const entry = this.scenePostProcessStack[i];
            if (!entry || entry.enabled === false) continue;

            const payload = {
                ...entry,
                effect: entry.effect
            };
            if (entry.outlineObjectNames !== undefined) {
                payload.outlineObjectNames = Array.isArray(entry.outlineObjectNames)
                    ? [...entry.outlineObjectNames]
                    : this._normalizePostProcessNameList(entry.outlineObjectNames);
            }
            this.setPostProcessConfig(payload);
        }
    }

    getScenePostProcessStack() {
        return this._cloneScenePostProcessStack();
    }

    setScenePostProcessStack(stack = []) {
        const normalizedStack = Array.isArray(stack)
            ? stack
                .map((entry) => this._normalizeScenePostProcessEntry(entry))
                .filter(Boolean)
            : [];

        this.scenePostProcessStack = normalizedStack;
        this._applyScenePostProcessStack();
        return this.getScenePostProcessStack();
    }

    async loadSceneFromPath(path, options = {}) {
        const requestedPath = String(path || '').trim();
        if (!requestedPath) {
            throw new Error('Scene path is required');
        }

        const normalizedRequestedPath = requestedPath.replace(/\\/g, '/');
        const projectRoot = String((window.projectRoot || this.projectRoot || '')).replace(/\\/g, '/').replace(/\/$/, '');
        const requestedLower = normalizedRequestedPath.toLowerCase();
        const projectRootLower = projectRoot.toLowerCase();
        const normalizedPath = projectRoot
            && (requestedLower === projectRootLower || requestedLower.startsWith(projectRootLower + '/'))
            ? normalizedRequestedPath
            : this.absolutizePath(normalizedRequestedPath);
        const response = await fetch('/fs/read?path=' + encodeURIComponent(normalizedPath));
        if (!response.ok) {
            throw new Error('Scene file not found');
        }

        const content = await response.text();
        const sceneData = JSON.parse(content);
        this.currentScenePath = normalizedPath;
        this.stopAllSounds();
        await this.fromJSON(sceneData);

        if (this.isPlaying) {
            await this.expandPrefabs();
            await this.preloadRuntimeScriptsBeforeLoop();
        }

        const shouldActivateInitialCamera = options.activateInitialCamera !== false;
        let activeCameraObject = null;
        if (shouldActivateInitialCamera) {
            const requestedCameraName = String(sceneData && sceneData.initialCamera || '').trim();
            if (requestedCameraName) {
                activeCameraObject = (this.gameObjects || []).find((go) => (
                    go && go.type === 'Camera' && go.cameraComponent && go.name === requestedCameraName
                )) || null;
            }
            if (!activeCameraObject) {
                activeCameraObject = (this.gameObjects || []).find((go) => (
                    go && go.type === 'Camera' && go.cameraComponent
                )) || null;
            }
            if (activeCameraObject) this.setActiveCamera(activeCameraObject);
            else this._syncActiveCameraDependencies();
        }

        return {
            scenePath: normalizedPath,
            sceneData,
            activeCamera: activeCameraObject
        };
    }

    _renderMainScene() {
        const effectPasses = Array.isArray(this.postProcessEffectPasses)
            ? this.postProcessEffectPasses.filter(Boolean)
            : [];

        if (!this.postProcessEnabled || effectPasses.length === 0) {
            this.renderer.render(this.scene, this.camera);
            return;
        }

        this._ensurePostProcessComposer();

        if (!this.postProcessComposer || !this.postProcessRenderPass) {
            this.renderer.render(this.scene, this.camera);
            return;
        }

        this.postProcessRenderPass.scene = this.scene;
        this.postProcessRenderPass.camera = this.camera;

        const outlinePass = this.postProcessPassByEffect.get('outline');
        if (outlinePass) {
            if ('renderScene' in outlinePass) outlinePass.renderScene = this.scene;
            if ('renderCamera' in outlinePass) outlinePass.renderCamera = this.camera;
            this._refreshOutlineSelection();
        }

        const aoPass = this.postProcessPassByEffect.get('ambient occlusion');
        if (aoPass) {
            if ('scene' in aoPass) aoPass.scene = this.scene;
            if ('camera' in aoPass) aoPass.camera = this.camera;
            if ('renderScene' in aoPass) aoPass.renderScene = this.scene;
            if ('renderCamera' in aoPass) aoPass.renderCamera = this.camera;
        }

        this.postProcessComposer.render();
    }
    render() {
        if (window.isPilotingCamera && window.pilotCameraTarget) {
            const go = window.pilotCameraTarget;
            if (go && go.mesh) {
                // To allow piloting the camera with OrbitControls, we let the user move the editor camera normally,
                // and we force the Scene Camera to match the editor camera. This is correct for "piloting".
                // HOWEVER, if the user modifies the Scene Camera directly (e.g. via transform gizmos),
                // we should let the editor camera follow it instead so they don't fight. 
                // Since this is a "Pilot" mode, the viewport should drive the entity.

                if (window.pilotLockFrames && window.pilotLockFrames > 0) {
                    window.pilotLockFrames--;
                } else {
                    // Keep the Scene Camera stuck to the Editor Camera's current viewpoint
                    go.mesh.position.copy(this.camera.position);

                    // The Scene Camera expects to look down +Z (it has an internal Math.PI flip)
                    // We must apply a 180deg flip on the Y axis to the editor camera's quaternion
                    const flipQuat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
                    const newQuat = this.camera.quaternion.clone().multiply(flipQuat);
                    go.mesh.quaternion.copy(newQuat);
                }

                // If gizmo is currently attached to this camera, force it to follow
                if (window.activeGizmo && window.activeGizmo.target === go.mesh) {
                    if (window.updateGizmoWithTarget) window.updateGizmoWithTarget(go.mesh);
                }
            }
        }

        // Apply object invisibility
        for (let i = 0; i < this.gameObjects.length; i++) {
            const go = this.gameObjects[i];
            if (go.mesh) go.mesh.visible = go.enabled !== false && !go.invisible;
        }

        // Reset stats at the start of the frame (autoReset is false)
        this.renderer.info.reset();

        const rStart = performance.now();
        this._refreshManagedAnimatedGifTexturesForFrame();
        this._updateLayerDepthFactorUniformsForFrame();
        this._updateLayerOpticsSceneCaptureUniformsForFrame();
        this._updateLayerSceneColorUniformsForFrame();
        this.renderer.clear();
        this._renderMainScene();

        // Render gizmos (either in editor mode or if we have debug visuals)
        if (this.isEditorMode || this.debugLineCount > 0) {
            this.renderer.clearDepth();
            // Ensure the camera can see the gizmo layer
            const wasEnabled = this.camera.layers.isEnabled(GIZMO_LAYER);
            this.camera.layers.enable(GIZMO_LAYER);

            // Sync debug line buffer
            if (this.debugLineCount > 0) {
                this.debugLineMesh.geometry.attributes.position.needsUpdate = true;
                this.debugLineMesh.geometry.attributes.color.needsUpdate = true;
                this.debugLineMesh.geometry.setDrawRange(0, this.debugLineCount * 2);
                this.debugLineMesh.visible = true;
            } else {
                this.debugLineMesh.visible = false;
            }

            this.renderer.render(this.gizmoScene, this.camera);
            if (!wasEnabled && !this.isEditorMode) this.camera.layers.disable(GIZMO_LAYER); // Restore if not editor
        }
        this.stats.render = performance.now() - rStart;

        // Post-render cleanup for Input (clear pressed/released sets)
        if (this.input && this.input.postUpdate) {
            this.input.postUpdate();
        }
    }

    /** Enables or disables VSync by switching the loop between rAF (synced) and setTimeout (uncapped). */
    applyVsyncSetting(vsync) {
        if (!this.loop) return;
        const wasRunning = this.loop.isRunning;
        if (wasRunning) this.loop.stop();
        this.loop.vsync = vsync;
        if (wasRunning) this.loop.start();
    }

    /**
     * Toggles anti-aliasing by adjusting the pixel ratio (super-sampling).
     * antialias=true  鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髣鯉ｽ�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陞滂ｽ�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�諛ｶ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隲幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髯晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�諛ｶ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隲幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髯晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�諛ｶ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隲幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髯晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�諛ｶ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隲幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髯晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�諛ｶ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�Erenders at 2鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隲幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髯晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�諛ｶ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隲幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髯晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�諛ｶ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隲幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髯晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�諛ｶ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隲幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髯晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�諛ｶ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隲幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髯晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�諛ｶ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隲幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髯晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�諛ｶ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�Epixel ratio for smooth edges
     * antialias=false 鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髣鯉ｽ�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陞滂ｽ�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�諛ｶ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隲幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髯晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�諛ｶ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隲幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髯晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�諛ｶ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隲幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髯晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�諛ｶ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隲幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髯晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�諛ｶ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�Erenders at 1鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隲幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髯晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�諛ｶ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隲幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髯晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�諛ｶ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隲幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髯晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�諛ｶ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隲幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髯晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�諛ｶ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隲幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髯晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�諛ｶ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隲幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髯晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�諛ｶ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�陝ｷ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬮�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髮懶�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬯�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�蟷�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�髫�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�雜｣・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�鬩幢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�隴趣�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�驛｢譎｢・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�郢晢�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E��E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�繝ｻ・�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�E�Epixel ratio (aliased, faster)
     * This is safe to call at any time without recreating the renderer.
     */
    applyAntialiasSetting(antialias) {
        this.antialias = antialias;
        if (antialias) {
            this.renderer.setPixelRatio(Math.min(window.devicePixelRatio * 2, 4));
        } else {
            this.renderer.setPixelRatio(1);
        }
        // Force resize to flush the new resolution
        this.onResize();
    }

    /**
     * Applies mipmap setting to ALL managed materials and textures, including
     * the custom layered texture system used by .mat files (uLayers uniforms).
     */
    applyMipmapSetting(useMipmaps) {
        this.useMipmaps = useMipmaps;
        const stdProps = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap', 'lightMap', 'bumpMap', 'envMap'];

        const updateTex = (tex) => {
            if (!tex || !tex.isTexture) return;
            if (useMipmaps) {
                tex.generateMipmaps = true;
                tex.minFilter = THREE.LinearMipmapLinearFilter;
                tex.magFilter = THREE.LinearFilter;
            } else {
                tex.generateMipmaps = false;
                tex.minFilter = THREE.NearestFilter;
                tex.magFilter = THREE.NearestFilter;
            }
            // Avoid forcing GPU upload before the image exists (prevents WebGL warning spam).
            const image = tex.image;
            if (image === null || image === undefined) return;
            if (image.complete === false) return;
            tex.needsUpdate = true;
        };

        this.managedMaterials.forEach(mat => {
            // Standard Three.js texture properties
            stdProps.forEach(prop => updateTex(mat[prop]));

            // Custom layered texture system (.mat files): textures live in uLayers uniform
            const layerUniforms = mat.userData && mat.userData.layerUniforms;
            if (layerUniforms && layerUniforms.uLayers && Array.isArray(layerUniforms.uLayers.value)) {
                layerUniforms.uLayers.value.forEach(updateTex);
            }
        });

        if (this._sceneBackgroundTexture && this._sceneBackgroundTexture.isTexture) {
            if (useMipmaps) {
                this._sceneBackgroundTexture.generateMipmaps = true;
                this._sceneBackgroundTexture.minFilter = THREE.LinearMipmapLinearFilter;
                this._sceneBackgroundTexture.magFilter = THREE.LinearFilter;
            } else {
                this._sceneBackgroundTexture.generateMipmaps = false;
                this._sceneBackgroundTexture.minFilter = THREE.LinearFilter;
                this._sceneBackgroundTexture.magFilter = THREE.LinearFilter;
            }
            this._sceneBackgroundTexture.needsUpdate = true;
        }
    }

    applyInterfaceMipmapSetting(useInterfaceMipmaps) {
        this.useInterfaceMipmaps = useInterfaceMipmaps !== false;
        if (this.guiManager && this.guiManager.applyInterfaceMipmapSetting) {
            this.guiManager.applyInterfaceMipmapSetting(this.useInterfaceMipmaps);
        }
    }

    onResize() {
        let width = Math.max(1, Number(window.innerWidth) || 0);
        let height = Math.max(1, Number(window.innerHeight) || 0);
        const docBody = typeof document !== 'undefined' ? document.body : null;
        const docElement = typeof document !== 'undefined' ? document.documentElement : null;

        const applyRectSize = (rect) => {
            if (!rect) return false;
            const nextWidth = Math.round(Number(rect.width) || 0);
            const nextHeight = Math.round(Number(rect.height) || 0);
            if (nextWidth > 0 && nextHeight > 0) {
                width = nextWidth;
                height = nextHeight;
                return true;
            }
            return false;
        };

        if (typeof document !== 'undefined' && document.fullscreenElement && typeof document.fullscreenElement.getBoundingClientRect === 'function') {
            applyRectSize(document.fullscreenElement.getBoundingClientRect());
        } else if (this.canvas && this.canvas.parentElement && typeof this.canvas.parentElement.getBoundingClientRect === 'function') {
            const parentElement = this.canvas.parentElement;
            const isDocumentRootParent = parentElement === docBody || parentElement === docElement;
            if (!isDocumentRootParent) {
                applyRectSize(parentElement.getBoundingClientRect());
            }
        } else if (this.canvas && typeof this.canvas.getBoundingClientRect === 'function') {
            applyRectSize(this.canvas.getBoundingClientRect());
        }

        // Always set the renderer size to the full available area
        this.renderer.setSize(width, height, false);

        // Check if the current camera is a Scene Camera with a fixed aspect ratio
        let isFixedFormat = false;
        let targetAspect = width / height;

        if (this.camera && this.camera.userData && this.camera.userData.gameObject) {
            const camObj = this.camera.userData.gameObject;
            if (camObj.fixedAspect) {
                isFixedFormat = true;
                const fw = camObj.resolutionWidth || 1920;
                const fh = camObj.resolutionHeight || 1080;
                targetAspect = fh !== 0 ? (fw / fh) : (16 / 9);
            }
        }

        if (isFixedFormat) {
            // Calculate letterbox/pillarbox dimensions
            const windowAspect = width / height;
            let viewportWidth = width;
            let viewportHeight = height;
            let viewportX = 0;
            let viewportY = 0;

            if (windowAspect > targetAspect) {
                // Window is wider than target aspect ratio (Pillarbox - black bars on left/right)
                viewportWidth = height * targetAspect;
                viewportX = (width - viewportWidth) / 2;
            } else {
                // Window is taller than target aspect ratio (Letterbox - black bars on top/bottom)
                viewportHeight = width / targetAspect;
                viewportY = (height - viewportHeight) / 2;
            }

            // Apply viewport and scissor to restrict rendering area
            this.renderer.setViewport(viewportX, viewportY, viewportWidth, viewportHeight);
            this.renderer.setScissor(viewportX, viewportY, viewportWidth, viewportHeight);
            this.renderer.setScissorTest(true);

            if (this.camera.userData && this.camera.userData.gameObject && typeof this.camera.userData.gameObject.applyProjectionAspect === 'function') {
                this.camera.userData.gameObject.applyProjectionAspect(targetAspect);
            } else {
                this.camera.aspect = targetAspect;
            }
        } else {
            // Normal stretch behavior (Full screen)
            this.renderer.setViewport(0, 0, width, height);
            this.renderer.setScissorTest(false);

            if (this.camera) {
                if (this.camera.userData && this.camera.userData.gameObject && typeof this.camera.userData.gameObject.applyProjectionAspect === 'function') {
                    this.camera.userData.gameObject.applyProjectionAspect(width / height);
                } else {
                    this.camera.aspect = width / height;
                }
            }
        }

        if (this.camera) {
            // Important: Scene cameras use fixed aspect but projection matrix still needs updating when viewport size changes
            // Actually, for fixed aspect, projection matrix only depends on fov, near, far, and its *own* aspect, not window's.
            // But we update it here just to be safe.
            this.camera.updateProjectionMatrix();
        }

        const ppSize = this._getPostProcessViewportSize();
        if (this.postProcessComposer && typeof this.postProcessComposer.setSize === 'function') {
            this.postProcessComposer.setSize(ppSize.width, ppSize.height);
            this._ensurePostProcessComposerDepthTextures();
        }
        if (this.postProcessBloomPass && typeof this.postProcessBloomPass.setSize === 'function') {
            this.postProcessBloomPass.setSize(ppSize.width, ppSize.height);
        }
        if (this.postProcessOutlinePass && typeof this.postProcessOutlinePass.setSize === 'function') {
            this.postProcessOutlinePass.setSize(ppSize.width, ppSize.height);
        }
        if (this.postProcessGTAOPass && typeof this.postProcessGTAOPass.setSize === 'function') {
            this.postProcessGTAOPass.setSize(ppSize.width, ppSize.height);
        }
        if (this.postProcessGTAOPostPass && typeof this.postProcessGTAOPostPass.setSize === 'function') {
            this.postProcessGTAOPostPass.setSize(ppSize.width, ppSize.height);
        }
        if (this.postProcessAODepthTarget && typeof this.postProcessAODepthTarget.setSize === 'function') {
            this.postProcessAODepthTarget.setSize(ppSize.width, ppSize.height);
            if (this.postProcessAODepthTarget.depthTexture && this.postProcessAODepthTarget.depthTexture.image) {
                this.postProcessAODepthTarget.depthTexture.image.width = ppSize.width;
                this.postProcessAODepthTarget.depthTexture.image.height = ppSize.height;
                this.postProcessAODepthTarget.depthTexture.needsUpdate = true;
            }
        }
    }

    // --- GAME OBJECT MANAGEMENT ---

    normalizeGameObjectName(name, fallback = 'GameObject') {
        const trimmed = String(name ?? '').trim();
        return trimmed || fallback;
    }

    getUniqueNameFromUsedNames(baseName, usedNames = new Set()) {
        const normalizedUsedNames = new Set(
            Array.from(usedNames || [])
                .map((name) => String(name ?? '').trim())
                .filter(Boolean)
        );
        const requestedName = this.normalizeGameObjectName(baseName);
        if (!normalizedUsedNames.has(requestedName)) return requestedName;

        let rootName = requestedName;
        let counter = 1;
        const match = requestedName.match(/^(.*)\.(\d{3})$/);
        if (match) {
            rootName = this.normalizeGameObjectName(match[1]);
            counter = parseInt(match[2], 10) + 1;
        }

        let name = requestedName;
        while (normalizedUsedNames.has(name)) {
            name = `${rootName}.${counter.toString().padStart(3, '0')}`;
            counter++;
        }
        return name;
    }

    getUniqueName(baseName, parent = null, excludeUUID = null, reservedNames = null) {
        // Object names are scene-wide identifiers. The parent argument is kept only
        // for backward compatibility with older call sites.
        const excludedUUIDs = new Set(Array.isArray(excludeUUID) ? excludeUUID : [excludeUUID].filter(Boolean));
        const usedNames = new Set(
            (this.gameObjects || [])
                .filter((go) => go && !excludedUUIDs.has(go.uuid))
                .map((go) => this.normalizeGameObjectName(go.name))
        );
        if (reservedNames) {
            Array.from(reservedNames).forEach((name) => {
                const normalized = String(name ?? '').trim();
                if (normalized) usedNames.add(normalized);
            });
        }
        return this.getUniqueNameFromUsedNames(baseName, usedNames);
    }

    setGameObjectName(go, name) {
        if (!go) return '';
        const normalizedName = this.normalizeGameObjectName(name, go.type || 'GameObject');
        go.name = normalizedName;
        if (go.mesh) go.mesh.name = normalizedName;
        this._markGameObjectLookupDirty();
        return normalizedName;
    }

    ensureUniqueGameObjectName(go, desiredName = null, options = {}) {
        if (!go) return '';
        const baseName = desiredName !== null ? desiredName : go.name;
        const extraExcludedUUIDs = Array.isArray(options.excludeUUIDs) ? options.excludeUUIDs : [];
        const excludedUUIDs = [...new Set([go.uuid, ...extraExcludedUUIDs].filter(Boolean))];
        const uniqueName = this.getUniqueName(baseName, null, excludedUUIDs, options.reservedNames);
        if (go.name !== uniqueName || (go.mesh && go.mesh.name !== uniqueName)) {
            this.setGameObjectName(go, uniqueName);
        }
        return uniqueName;
    }

    ensureUniqueGameObjectNames() {
        const usedNames = new Set();
        let changedCount = 0;

        (this.gameObjects || []).forEach((go) => {
            if (!go) return;
            const desiredName = this.normalizeGameObjectName(go.name, go.type || 'GameObject');
            const uniqueName = this.getUniqueNameFromUsedNames(desiredName, usedNames);
            usedNames.add(uniqueName);

            if (go.name !== uniqueName || (go.mesh && go.mesh.name !== uniqueName)) {
                this.setGameObjectName(go, uniqueName);
                changedCount++;
            }
        });

        if (changedCount > 0) this._markGameObjectLookupDirty();
        return changedCount;
    }

    _initGameObject(go, parent = null) {
        if (parent) {
            go.setParent(parent);
        }
        this.addGameObject(go);
        return go;
    }

    createGameObject(name, uuid = null, parent = null) {
        const uniqueName = this.getUniqueName(name, parent);
        const go = new GameObject(uniqueName, uuid);
        return this._initGameObject(go, parent);
    }

    createPrefabActor(name, prefabPath, uuid = null, parent = null) {
        const uniqueName = this.getUniqueName(name, parent);
        const actor = new PrefabActor(uniqueName, uuid);
        actor.prefabPath = prefabPath;
        return this._initGameObject(actor, parent);
    }

    createEmpty(name, uuid = null, parent = null) {
        const uniqueName = this.getUniqueName(name, parent);
        const obj = new Empty(uniqueName, uuid);
        return this._initGameObject(obj, parent);
    }

    createSpeaker(name, uuid = null, parent = null) {
        const uniqueName = this.getUniqueName(name, parent);
        const obj = new Speaker(uniqueName, uuid);
        return this._initGameObject(obj, parent);
    }

    normalizePrefabData(data) {
        const prefabData = typeof data === 'string' ? JSON.parse(data) : data;

        if (!prefabData || typeof prefabData !== 'object') {
            return {
                metadata: { type: 'EDGEPrefab', version: 1.0, sourceType: 'InvalidPrefabData' },
                roots: []
            };
        }

        if (Array.isArray(prefabData.roots)) {
            return {
                metadata: {
                    type: 'EDGEPrefab',
                    version: prefabData.metadata && prefabData.metadata.version !== undefined ? prefabData.metadata.version : 1.0,
                    sourceType: prefabData.metadata && prefabData.metadata.type ? prefabData.metadata.type : 'UnknownPrefabWrapper'
                },
                roots: prefabData.roots.filter((root) => root && typeof root === 'object')
            };
        }

        return {
            metadata: { type: 'EDGEPrefab', version: 1.0, sourceType: 'LegacySingleRoot' },
            roots: [prefabData]
        };
    }

    _getGameObjectWorldTransformData(go) {
        const worldPosition = new THREE.Vector3();
        const worldQuaternion = new THREE.Quaternion();
        const worldScale = new THREE.Vector3();
        go.mesh.updateMatrixWorld(true);
        go.mesh.matrixWorld.decompose(worldPosition, worldQuaternion, worldScale);
        const worldEuler = new THREE.Euler().setFromQuaternion(worldQuaternion, go.mesh.rotation.order || 'XYZ');

        return {
            position: { x: worldPosition.x, y: worldPosition.y, z: worldPosition.z },
            rotation: { x: worldEuler.x, y: worldEuler.y, z: worldEuler.z },
            scale: { x: worldScale.x, y: worldScale.y, z: worldScale.z }
        };
    }

    _computePrefabRootCenter(rootObjects = []) {
        const combinedBounds = new THREE.Box3();
        const tempBounds = new THREE.Box3();
        let hasBounds = false;

        rootObjects.filter(Boolean).forEach((root) => {
            if (!root.mesh) return;
            root.mesh.updateMatrixWorld(true);
            root.mesh.traverse((obj) => {
                if (!obj || (obj.userData && obj.userData.isHelper) || obj.name === 'EmptyGizmo') return;
                if (!(obj.isMesh || obj.isSkinnedMesh) || !obj.geometry) return;
                if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
                if (!obj.geometry.boundingBox) return;
                tempBounds.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld);
                if (!Number.isFinite(tempBounds.min.x) || !Number.isFinite(tempBounds.max.x)) return;
                if (!hasBounds) {
                    combinedBounds.copy(tempBounds);
                    hasBounds = true;
                } else {
                    combinedBounds.union(tempBounds);
                }
            });
        });

        if (hasBounds) {
            return combinedBounds.getCenter(new THREE.Vector3());
        }

        const fallbackCenter = new THREE.Vector3();
        let count = 0;
        rootObjects.filter(Boolean).forEach((root) => {
            if (!root.mesh) return;
            root.mesh.updateMatrixWorld(true);
            const worldPosition = new THREE.Vector3();
            root.mesh.getWorldPosition(worldPosition);
            fallbackCenter.add(worldPosition);
            count++;
        });

        if (count > 0) fallbackCenter.divideScalar(count);
        return fallbackCenter;
    }

    serializePrefabDefinition(rootObjects = [], options = {}) {
        const settings = {
            recenterRoots: false,
            ...options
        };
        const validRoots = rootObjects.filter(Boolean);
        const rootCenter = settings.recenterRoots ? this._computePrefabRootCenter(validRoots) : null;
        const roots = validRoots.map((root) => {
            const data = typeof root.toPrefabJSON === 'function' ? root.toPrefabJSON() : JSON.parse(JSON.stringify(root));
            data.parentUUID = null;

            if (root.mesh) {
                data.transform = this._getGameObjectWorldTransformData(root);
                if (rootCenter && data.transform && data.transform.position) {
                    data.transform.position.x -= rootCenter.x;
                    data.transform.position.z -= rootCenter.z;
                }
            }

            return data;
        });

        return {
            metadata: {
                type: 'EDGEPrefab',
                version: 1.0,
                pivotMode: settings.recenterRoots ? 'bounds-center-xz' : 'preserve'
            },
            roots
        };
    }

    _collectGameObjectHierarchy(root, result = []) {
        if (!root) return result;
        result.push(root);
        if (Array.isArray(root.children)) {
            root.children.forEach((child) => this._collectGameObjectHierarchy(child, result));
        }
        return result;
    }

    _instantiatePrefabNode(prefabData, position = null, parent = null) {
        if (!prefabData || typeof prefabData !== 'object') return null;

        const name = this.getUniqueName(prefabData.name || "Instance", parent);

        let go;
        if (prefabData.type === 'Camera') {
            go = new Camera(name);
        } else if (prefabData.type === 'DirectionalLight' || prefabData.type === 'GlobalLight') {
            go = new DirectionalLight(name);
        } else if (prefabData.type === 'PointLight') {
            go = new PointLight(name);
        } else if (prefabData.type === 'SpotLight') {
            go = new SpotLight(name);
        } else if (prefabData.type === 'PrefabActor') {
            go = new PrefabActor(name);
        } else if (prefabData.type === 'Empty') {
            go = new Empty(name);
        } else if (prefabData.type === 'Speaker') {
            go = new Speaker(name);
        } else if (prefabData.type === 'ParticleEmitter') {
            go = new ParticleEmitter(name);
        } else {
            go = new GameObject(name);
        }
        go.fromJSON(prefabData);

        go.name = name;
        if (go.mesh) go.mesh.name = name;

        if (!parent && position) {
            go.setPosition(position.x, position.y, position.z);
        }

        if (parent) {
            go.setParent(parent);
        }

        this.addGameObject(go);

        if (prefabData.children && Array.isArray(prefabData.children)) {
            prefabData.children.forEach(childData => {
                this._instantiatePrefabNode(childData, null, go);
            });
        }

        return go;
    }

    instantiatePrefab(data, position = null, parent = null) {
        const normalizedPrefab = this.normalizePrefabData(data);
        const roots = normalizedPrefab.roots || [];

        if (roots.length === 0) return null;

        if (roots.length === 1) {
            let targetPos = null;
            if (!parent && position) {
                if (normalizedPrefab.metadata && normalizedPrefab.metadata.sourceType === 'LegacySingleRoot') {
                    targetPos = position;
                } else {
                    const savedPos = (roots[0].transform && roots[0].transform.position) ? roots[0].transform.position : { x: 0, y: 0, z: 0 };
                    targetPos = {
                        x: position.x + savedPos.x,
                        y: position.y + savedPos.y,
                        z: position.z + savedPos.z
                    };
                }
            }
            return this._instantiatePrefabNode(roots[0], targetPos, parent);
        }

        const instances = [];
        roots.forEach(rootData => {
            let targetPos = null;
            if (!parent && position) {
                const savedPos = (rootData.transform && rootData.transform.position) ? rootData.transform.position : { x: 0, y: 0, z: 0 };
                targetPos = {
                    x: position.x + savedPos.x,
                    y: position.y + savedPos.y,
                    z: position.z + savedPos.z
                };
            }
            const instance = this._instantiatePrefabNode(rootData, targetPos, parent);
            if (instance) instances.push(instance);
        });
        return instances;
    }

    normalizePrefabAssetPath(prefabRef) {
        if (typeof prefabRef !== 'string') return '';

        let normalized = prefabRef.trim().replace(/\\/g, '/');
        if (!normalized) return '';
        if (/^[a-zA-Z]:/.test(normalized) || normalized.startsWith('//')) return normalized;
        if (!normalized.toLowerCase().endsWith('.prefab')) normalized += '.prefab';
        if (!normalized.includes('/')) normalized = 'prefabs/' + normalized;
        return normalized;
    }

    getCachedPrefabDefinition(prefabRef) {
        const normalizedPath = this.normalizePrefabAssetPath(prefabRef);
        if (!normalizedPath || !this.preloader) return null;
        const absolutePath = this.absolutizePath(normalizedPath);
        return this.preloader.getAsset(absolutePath);
    }

    requestPrefabDefinition(prefabRef) {
        const normalizedPath = this.normalizePrefabAssetPath(prefabRef);
        if (!normalizedPath || !this.preloader) return Promise.resolve(null);

        const absolutePath = this.absolutizePath(normalizedPath);
        return this.preloader.loadAsset(
            `/fs/read?path=${encodeURIComponent(absolutePath)}`,
            absolutePath,
            async (res) => {
                const prefabJson = JSON.parse(await res.text());
                await this.preloadPrefabRuntimeAssets(prefabJson);
                return prefabJson;
            }
        );
    }

    _markGameObjectLookupDirty() {
        this._gameObjectLookupDirty = true;
    }

    _rebuildGameObjectLookupMaps() {
        const nextByUUID = new Map();
        const nextByName = new Map();
        const objects = Array.isArray(this.gameObjects) ? this.gameObjects : [];
        objects.forEach((gameObject) => {
            if (!gameObject) return;
            const uuid = typeof gameObject.uuid === 'string' ? gameObject.uuid.trim() : '';
            const name = typeof gameObject.name === 'string' ? gameObject.name.trim() : '';
            if (uuid) nextByUUID.set(uuid, gameObject);
            if (name) nextByName.set(name, gameObject);
        });
        this._gameObjectLookupByUUID = nextByUUID;
        this._gameObjectLookupByName = nextByName;
        this._gameObjectLookupDirty = false;
    }

    _ensureGameObjectLookupMaps() {
        if (this._gameObjectLookupDirty) {
            this.ensureUniqueGameObjectNames();
            this._rebuildGameObjectLookupMaps();
        }
    }

    getGameObjectByUUID(uuid, options = {}) {
        const normalized = typeof uuid === 'string' ? uuid.trim() : '';
        if (!normalized) return null;
        this._ensureGameObjectLookupMaps();
        let found = this._gameObjectLookupByUUID.get(normalized) || null;
        if (!found && options.refreshOnMiss !== false) {
            this._rebuildGameObjectLookupMaps();
            found = this._gameObjectLookupByUUID.get(normalized) || null;
        }
        return found;
    }

    getGameObjectByName(name, options = {}) {
        const normalized = typeof name === 'string' ? name.trim() : '';
        if (!normalized) return null;
        this._ensureGameObjectLookupMaps();
        let found = this._gameObjectLookupByName.get(normalized) || null;
        if (!found && options.refreshOnMiss !== false) {
            this._rebuildGameObjectLookupMaps();
            found = this._gameObjectLookupByName.get(normalized) || null;
        }
        return found;
    }

    getGameObjectByReference(gameObjectRef, options = {}) {
        if (!gameObjectRef) return null;
        if (!Array.isArray(this.gameObjects) || this.gameObjects.length === 0) return null;

        if (typeof gameObjectRef === 'object' && gameObjectRef) {
            if (gameObjectRef.userData && gameObjectRef.userData.gameObject) {
                return this.getGameObjectByReference(gameObjectRef.userData.gameObject, options);
            }
            if (gameObjectRef.isBone) return gameObjectRef;
            if (gameObjectRef.mesh || gameObjectRef.body) {
                const directInstance = this.gameObjects.find((gameObject) => gameObject === gameObjectRef);
                if (directInstance) return directInstance;
            }
        }

        if (typeof gameObjectRef === 'string') {
            const trimmed = gameObjectRef.trim();
            if (!trimmed) return null;
            return this.getGameObjectByUUID(trimmed, options)
                || this.getGameObjectByName(trimmed, options)
                || null;
        }

        if (typeof gameObjectRef === 'object') {
            if (gameObjectRef.uuid) {
                const foundByUuid = this.getGameObjectByUUID(gameObjectRef.uuid, options);
                if (foundByUuid) return foundByUuid;
            }
            if (gameObjectRef.mesh || gameObjectRef.body) {
                const foundByInstance = this.gameObjects.find((gameObject) => gameObject && (
                    (gameObjectRef.mesh && gameObject.mesh === gameObjectRef.mesh) ||
                    (gameObjectRef.body && gameObject.body === gameObjectRef.body)
                ));
                if (foundByInstance) return foundByInstance;
            }
            if (gameObjectRef.name && typeof gameObjectRef.name === 'string') {
                const foundByName = this.getGameObjectByName(gameObjectRef.name, options);
                if (foundByName) return foundByName;
            }
            if (gameObjectRef.mesh || gameObjectRef.body) return gameObjectRef;
        }

        return null;
    }

    addGameObject(go) {
        if (this.gameObjects.find(g => g.uuid === go.uuid)) return;
        this.ensureUniqueGameObjectName(go);
        this.gameObjects.push(go);
        this._markGameObjectLookupDirty();

        // ONLY add to scene root if not naturally parented to another mesh
        if (!go.mesh.parent) {
            this.scene.add(go.mesh);
        }

        if (go.meshPath) this.loadMeshForObject(go);
        if (go.type === 'PrefabActor') this.updatePrefabProxyVisuals(go);

        // Add visual helper for Empty/Prefab objects in editor
        if (this.isEditorMode && (go.type === 'Empty' || go.type === 'PrefabActor')) {
            // Avoid double-adding if it's already there (e.g. from constructor or re-init)
            if (!go.mesh.getObjectByName("EmptyGizmo")) {
                const axesHelper = new THREE.AxesHelper(0.5);
                axesHelper.name = "EmptyGizmo";
                axesHelper.userData.isHelper = true;
                go.mesh.add(axesHelper);
            }
        }

        if (this.physicsWorld && go.initPhysicsBody) go.initPhysicsBody(this);
        // Refresh Inspector/Hierarchy if in editor mode
        if (this.isEditorMode && window.refreshEntityList) window.refreshEntityList();
    }

    _clearCollisionPairsForGameObject(go) {
        if (!go) return;
        if (this._activeCollisionPairs && this._activeCollisionPairs.size > 0) {
            const nextPairs = new Map();
            this._activeCollisionPairs.forEach((pairMeta, pairKey) => {
                if ((pairMeta && pairMeta.go1 === go) || (pairMeta && pairMeta.go2 === go)) return;
                nextPairs.set(pairKey, pairMeta);
            });
            this._activeCollisionPairs = nextPairs;
        }
        if (this._activeTriggerPairs && this._activeTriggerPairs.size > 0) {
            const nextTriggerPairs = new Map();
            this._activeTriggerPairs.forEach((pairMeta, pairKey) => {
                if ((pairMeta && pairMeta.go1 === go) || (pairMeta && pairMeta.go2 === go)) return;
                nextTriggerPairs.set(pairKey, pairMeta);
            });
            this._activeTriggerPairs = nextTriggerPairs;
        }
    }

    setGameObjectEnabled(go, enabled, options = {}) {
        if (typeof go === 'string') go = this.getGameObjectByUUID(go) || this.getGameObjectByName(go);
        if (!go) return false;

        const nextEnabled = !!enabled;
        const includeChildren = !!(options && options.includeChildren);
        const targets = includeChildren ? this._collectGameObjectHierarchy(go) : [go];

        targets.forEach((target) => {
            if (!target) return;
            target.enabled = nextEnabled;

            if (target.mesh) {
                target.mesh.visible = nextEnabled && !target.invisible;
            }

            if (nextEnabled) {
                if (!target.body && this.physicsWorld && target.physicsType && target.physicsType !== 'NONE' && typeof target.initPhysicsBody === 'function') {
                    target.initPhysicsBody(this);
                }
            } else {
                if (this.physicsWorld && target.body) {
                    this.physicsWorld.removeRigidBody(target.body);
                    target.body = null;
                }
                this.stopSounds({ origin: target.mesh });
                this._clearCollisionPairsForGameObject(target);
            }
        });

        return true;
    }

    reparentGameObject(go, newParent = null, options = {}) {
        if (typeof go === 'string') go = this.getGameObjectByUUID(go) || this.getGameObjectByName(go);
        if (typeof newParent === 'string') newParent = this.getGameObjectByUUID(newParent) || this.getGameObjectByName(newParent);
        if (!go || !go.mesh) return false;
        if (newParent === go) return false;

        let cursor = newParent;
        while (cursor) {
            if (cursor === go) return false;
            cursor = cursor.parent || null;
        }

        const nextHost = newParent
            ? ((go.parentBoneName && newParent.mesh && typeof newParent.mesh.getObjectByName === 'function')
                ? (newParent.mesh.getObjectByName(go.parentBoneName) || newParent.mesh)
                : newParent.mesh)
            : this.scene;
        if (!nextHost || typeof nextHost.add !== 'function') return false;

        const keepWorldTransform = options.keepWorldTransform !== false;
        const previousParent = go.parent || null;
        if (previousParent && Array.isArray(previousParent.children)) {
            const previousIndex = previousParent.children.indexOf(go);
            if (previousIndex >= 0) previousParent.children.splice(previousIndex, 1);
        }

        go.parent = newParent || null;
        if (newParent && Array.isArray(newParent.children) && !newParent.children.includes(go)) {
            newParent.children.push(go);
        }

        if (keepWorldTransform && typeof nextHost.attach === 'function') {
            nextHost.attach(go.mesh);
        } else {
            nextHost.add(go.mesh);
        }

        go.mesh.updateMatrixWorld(true);
        if (typeof go.syncPhysicsToMesh === 'function') go.syncPhysicsToMesh();
        return true;
    }

    removeGameObject(go) {
        if (typeof go === 'string') go = this.getGameObjectByUUID(go) || this.getGameObjectByName(go);
        if (!go) return;

        this.stopSounds({ origin: go.mesh });
        this._clearCollisionPairsForGameObject(go);

        // Correct removal from parent/scene
        if (go.parent && go.parent.children) {
            const childIndex = go.parent.children.indexOf(go);
            if (childIndex > -1) {
                go.parent.children.splice(childIndex, 1);
            }
        }

        if (go.mesh.parent) {
            go.mesh.parent.remove(go.mesh);
        } else {
            this.scene.remove(go.mesh);
        }

        const index = this.gameObjects.indexOf(go);
        if (index > -1) {
            this.gameObjects.splice(index, 1);
            this._markGameObjectLookupDirty();
        }

        if (this.physicsWorld && go.body) {
            this.physicsWorld.removeRigidBody(go.body);
        }

        // Call lifecycle cleanup hook
        if (typeof go.onRemove === 'function') {
            go.onRemove();
        }

        // Refresh Inspector/Hierarchy if in editor mode
        if (this.isEditorMode && window.refreshEntityList) window.refreshEntityList();
    }

    removeGameObjectRecursive(go) {
        if (typeof go === 'string') go = this.getGameObjectByUUID(go) || this.getGameObjectByName(go);
        if (!go) return;

        // Clone children array to avoid modification issues during recursion
        const children = [...go.children];
        children.forEach(child => {
            this.removeGameObjectRecursive(child);
        });

        this.removeGameObject(go);
    }

    createCamera(name, uuid = null, parent = null) {
        const uniqueName = this.getUniqueName(name, parent);
        const cam = new Camera(uniqueName, uuid);
        return this._initGameObject(cam, parent);
    }

    createDirectionalLight(name, uuid = null, parent = null) {
        const uniqueName = this.getUniqueName(name, parent);
        const light = new DirectionalLight(uniqueName, uuid);
        return this._initGameObject(light, parent);
    }

    createPointLight(name, uuid = null, parent = null) {
        const uniqueName = this.getUniqueName(name, parent);
        const light = new PointLight(uniqueName, uuid);
        return this._initGameObject(light, parent);
    }

    createSpotLight(name, uuid = null, parent = null) {
        const uniqueName = this.getUniqueName(name, parent);
        const light = new SpotLight(uniqueName, uuid);
        return this._initGameObject(light, parent);
    }

    createParticleEmitter(name, uuid = null, parent = null) {
        const uniqueName = this.getUniqueName(name, parent);
        const emitter = new ParticleEmitter(uniqueName, uuid);
        return this._initGameObject(emitter, parent);
    }

    clearScene() {
        // Correctly remove all GameObjects using removeGameObject to trigger cleanup hooks
        const objectsToRemove = [...this.gameObjects];
        objectsToRemove.forEach(go => {
            this.removeGameObject(go);
        });
        this.gameObjects = [];
        this._gameObjectLookupByUUID = new Map();
        this._gameObjectLookupByName = new Map();
        this._gameObjectLookupDirty = false;
    }

    // --- PREFAB PROXY (STATUE) SYSTEM ---

    async expandPrefabs() {
        // Find all PrefabActors and expand them
        const proxies = this.gameObjects.filter(go => go.type === 'PrefabActor');
        await Promise.all(proxies.map(proxy => this.expandPrefabActor(proxy)));

        // CRITICAL: Wait for ALL mesh operations to finish (Network, Cache, Pending Chain)
        // We must wait here so that any failures result in entries in missingAssets
        if (this.activeMeshOperations.size > 0) {
            await Promise.all(this.activeMeshOperations);
        }



        // FINAL PHYSICS SYNC:
        // Now that all meshes are loaded, parented, and expanded, we must force-sync 
        // the physics bodies one last time to match the visual hierarchy.
        // This fixes the issue where child objects were left behind at (0,0,0) or wrong offsets.
        // DISABLED: This was causing unwanted movement jerk on startup
        // console.log("[EDGE] performing final physics sync...");
        // this.gameObjects.forEach(go => {
        //     if (go.physicsType !== 'NONE' && typeof go.syncPhysicsToMesh === 'function') {
        //         go.syncPhysicsToMesh();
        //     }
        // });
    }

    async expandPrefabActor(actor) {
        if (!actor.prefabPath) return;

        try {
            const absolutePath = this.absolutizePath(actor.prefabPath);
            const res = await fetch('/fs/read?path=' + encodeURIComponent(absolutePath));
            if (!res.ok) console.error(`[EDGE] Failed to fetch prefab: ${absolutePath}, status: ${res.status}`);
            if (res.ok) {
                const content = await res.text();
                const prefabData = JSON.parse(content);
                const normalizedPrefab = this.normalizePrefabData(prefabData);

                // Get actor's world transform once so prefab roots can be composed
                // explicitly with it. This avoids losing the prefab root local scale/rotation
                // during runtime expansion.
                actor.mesh.updateMatrixWorld(true);
                const actorWorldPos = new THREE.Vector3();
                const actorWorldQuat = new THREE.Quaternion();
                const actorWorldScale = new THREE.Vector3();
                actor.mesh.getWorldPosition(actorWorldPos);
                actor.mesh.getWorldQuaternion(actorWorldQuat);
                actor.mesh.getWorldScale(actorWorldScale);

                // Instantiate real objects
                // Note: Engine.instantiatePrefab now returns an array for multi-root or single object
                const instances = this.instantiatePrefab(normalizedPrefab);
                const instanceArray = Array.isArray(instances) ? instances : [instances];

                // Prefab instantiation kicks off async mesh replacement for GameObjects with meshPath.
                // Wait for those replacements before composing the proxy transform, otherwise a late
                // replaceGameObjectMesh() can overwrite the intended prefab scale.
                if (this.activeMeshOperations.size > 0) {
                    await Promise.all(Array.from(this.activeMeshOperations));
                }

                const applyPrefabHierarchyTransform = (instanceNode, prefabNode) => {
                    if (!instanceNode || !prefabNode || !instanceNode.mesh) return;
                    const t = prefabNode.transform || null;
                    if (t) {
                        if (t.position) instanceNode.mesh.position.set(t.position.x, t.position.y, t.position.z);
                        if (t.rotation) instanceNode.mesh.rotation.set(t.rotation.x, t.rotation.y, t.rotation.z);
                        if (t.scale) instanceNode.mesh.scale.set(t.scale.x, t.scale.y, t.scale.z);
                    }

                    const instanceChildren = Array.isArray(instanceNode.children) ? instanceNode.children : [];
                    const prefabChildren = Array.isArray(prefabNode.children) ? prefabNode.children : [];
                    const count = Math.min(instanceChildren.length, prefabChildren.length);
                    for (let i = 0; i < count; i++) {
                        applyPrefabHierarchyTransform(instanceChildren[i], prefabChildren[i]);
                    }
                };

                const prefabRoots = Array.isArray(normalizedPrefab.roots) ? normalizedPrefab.roots : [];
                instanceArray.forEach((instance, index) => {
                    applyPrefabHierarchyTransform(instance, prefabRoots[index] || null);
                });

                const instantiatedObjects = [];
                instanceArray.forEach(instance => {
                    instantiatedObjects.push(...this._collectGameObjectHierarchy(instance));
                    if (instance.mesh) {
                        // 1. Compose the saved prefab-root local transform with the proxy actor
                        //    world transform explicitly. This preserves edit-mode root scale.
                        const localPos = instance.mesh.position.clone();
                        const localQuat = instance.mesh.quaternion.clone();
                        const localScale = instance.mesh.scale.clone();

                        const composedWorldPos = localPos
                            .clone()
                            .multiply(actorWorldScale)
                            .applyQuaternion(actorWorldQuat)
                            .add(actorWorldPos);
                        const composedWorldQuat = actorWorldQuat.clone().multiply(localQuat);
                        const composedWorldScale = actorWorldScale.clone().multiply(localScale);

                        instance.mesh.position.copy(composedWorldPos);
                        instance.mesh.quaternion.copy(composedWorldQuat);
                        instance.mesh.scale.copy(composedWorldScale);

                        // 2. Handle Parenting (if Proxy had a parent)
                        if (actor.parent) {
                            // Capture desired WORLD state before parenting
                            instance.mesh.updateMatrixWorld(true);
                            const worldPos = new THREE.Vector3();
                            const worldQuat = new THREE.Quaternion();
                            const worldScale = new THREE.Vector3();
                            instance.mesh.getWorldPosition(worldPos);
                            instance.mesh.getWorldQuaternion(worldQuat);
                            instance.mesh.getWorldScale(worldScale);

                            // DO Parenting
                            instance.parentBoneName = actor.parentBoneName; // PRESERVE BONE LINK
                            instance.setParent(actor.parent);

                            // Convert back to LOCAL relative to new parent to keep WORLD state
                            const parent = actor.parent.mesh;
                            parent.updateMatrixWorld(true);

                            parent.worldToLocal(worldPos);
                            instance.mesh.position.copy(worldPos);

                            const parentWorldQuat = new THREE.Quaternion();
                            parent.getWorldQuaternion(parentWorldQuat);
                            instance.mesh.quaternion.copy(parentWorldQuat.invert().multiply(worldQuat));

                            const parentWorldScale = new THREE.Vector3();
                            parent.getWorldScale(parentWorldScale);
                            instance.mesh.scale.set(
                                worldScale.x / (parentWorldScale.x || 1),
                                worldScale.y / (parentWorldScale.y || 1),
                                worldScale.z / (parentWorldScale.z || 1)
                            );
                        }

                        // 3. Final update after the composed transform/parenting settles
                        instance.mesh.updateMatrix();
                        instance.mesh.updateMatrixWorld(true);
                    }
                });

                // Remove the proxy actor AFTER all instances are fully configured
                // This prevents onRemove() hooks from affecting the new instances
                this.removeGameObject(actor);

                // Rebuild physics after the final prefab transform/parenting is known.
                instantiatedObjects.forEach((instanceObject) => {
                    if (!instanceObject || instanceObject.physicsType === 'NONE' || !instanceObject.initPhysicsBody) return;
                    instanceObject.initPhysicsBody(this);
                });
            }
        } catch (e) {
            console.error("[EDGE] Failed to expand PrefabActor:", actor.name, e);
        }
    }


    async updatePrefabProxyVisuals(actor) {
        if (!actor.prefabPath) {
            console.error("[EDGE] PrefabActor has no path!", actor);
            return;
        }

        // Increment version to cancel any pending async visuals for this actor
        actor.visualVersion = (actor.visualVersion || 0) + 1;
        const currentVersion = actor.visualVersion;

        try {
            const absolutePath = this.absolutizePath(actor.prefabPath);

            const res = await fetch('/fs/read?path=' + encodeURIComponent(absolutePath));

            // Race condition guard: Is this still the active version of visuals?
            if (actor.visualVersion !== currentVersion || !this.gameObjects.includes(actor)) return;

            if (!res.ok) {
                console.error(`[EDGE] Failed to fetch prefab: ${absolutePath}, status: ${res.status}`);
                if (window.showToast) window.showToast(`Failed to load prefab: ${res.status}`, "error");
            }
            if (res.ok) {
                const content = await res.text();
                const prefabData = JSON.parse(content);
                const normalizedPrefab = this.normalizePrefabData(prefabData);

                // Clear existing visuals
                while (actor.visuals.children.length > 0) {
                    actor.visuals.remove(actor.visuals.children[0]);
                }

                // Clear existing visual helpers
                if (actor.visualHelpers && actor.visualHelpers.length > 0) {
                    actor.visualHelpers.forEach(h => {
                        if (h.parent) h.parent.remove(h);
                    });
                    actor.visualHelpers = [];
                }

                // For Empty-based PrefabActor, we might have a gizmo to hide
                const gizmo = actor.mesh.getObjectByName("EmptyGizmo");
                if (gizmo) gizmo.visible = false;

                // Hide the proxy's default cube once we have real visuals (if it's not Empty-based)
                if (actor.mesh.material) {
                    actor.mesh.material.visible = false;
                }

                // Recursively build visual hierarchy (meshes only)
                const buildVisuals = async (data, p) => {
                    // Race condition guard: Is this still the active version of visuals?
                    if (actor.visualVersion !== currentVersion || !this.gameObjects.includes(actor)) return;

                    const group = new THREE.Group();
                    group.name = data.name || "PrefabPart";

                    if (data.transform) {
                        const t = data.transform;
                        if (t.position) group.position.set(t.position.x, t.position.y, t.position.z);
                        if (t.rotation) group.rotation.set(t.rotation.x, t.rotation.y, t.rotation.z);
                        if (t.scale) group.scale.set(t.scale.x, t.scale.y, t.scale.z);
                    }

                    p.add(group);

                    if (data.meshPath) {
                        const meshPath = data.meshPath;
                        const ext = meshPath.split('.').pop().toLowerCase();

                        let absoluteMeshPath = meshPath;
                        let isEngineResource = false;
                        const normalizedPath = meshPath.replace(/\\/g, '/');

                        if (normalizedPath.includes('/engine/') || normalizedPath.startsWith('engine/')) {
                            isEngineResource = true;
                            const engineMatch = normalizedPath.match(/engine\/.+$/);
                            if (engineMatch) absoluteMeshPath = engineMatch[0];
                        } else {
                            absoluteMeshPath = this.absolutizePath(meshPath);
                        }

                        const url = isEngineResource ? absoluteMeshPath : `/fs/read?path=${encodeURIComponent(absoluteMeshPath)}`;

                        const isProcedural = meshPath.includes('engine/editor/basicGeometry/');
                        if (isProcedural) {
                            const primitiveType = meshPath.split('/').pop().replace('.model', '').toUpperCase();
                            let geometry;
                            switch (primitiveType) {
                                case 'CUBE': case 'BOX': geometry = new THREE.BoxGeometry(1, 1, 1); break;
                                case 'SPHERE': geometry = new THREE.SphereGeometry(0.5, 32, 32); break;
                                case 'CYLINDER': geometry = new THREE.CylinderGeometry(0.5, 0.5, 1, 32); break;
                                case 'CAPSULE': geometry = new THREE.CapsuleGeometry(0.5, 1, 4, 16); break;
                                case 'PLANE': geometry = new THREE.PlaneGeometry(1, 1); break;
                                default: geometry = new THREE.BoxGeometry(1, 1, 1);
                            }
                            const material = new THREE.MeshStandardMaterial({
                                color: 0xcccccc,
                                name: "DefaultMaterial"
                            });

                            const mesh = new THREE.Mesh(geometry, material);
                            const primitiveMaterialPath = (Array.isArray(data.materialSlots) && data.materialSlots.length > 0)
                                ? data.materialSlots[0]
                                : data.materialPath;
                            if (primitiveMaterialPath) {
                                try {
                                    const loadedMaterial = await this.loadMaterial(primitiveMaterialPath, actor);
                                    if (loadedMaterial && actor.visualVersion === currentVersion && this.gameObjects.includes(actor)) {
                                        mesh.material = loadedMaterial;
                                    }
                                } catch (e) {
                                    console.warn("Proxy Primitive Material Error:", primitiveMaterialPath, e);
                                }
                            }
                            mesh.castShadow = true;
                            mesh.receiveShadow = true;
                            group.add(mesh);
                        } else if (ext === 'fbx') {
                            await new Promise((resolve) => {
                                const loader = new FBXLoader();
                                loader.load(url, (fbx) => {
                                    if (actor.visualVersion !== currentVersion || !this.gameObjects.includes(actor)) return resolve();
                                    fbx.scale.multiplyScalar(0.01);
                                    fbx.position.multiplyScalar(0.01);
                                    fbx.traverse(c => {
                                        if (c.isMesh) {
                                            c.castShadow = true;
                                            c.receiveShadow = true;
                                        }
                                    });
                                    group.add(fbx);
                                    resolve();
                                }, undefined, (e) => {
                                    console.warn("Proxy FBX Error:", e);
                                    resolve();
                                });
                            });
                        } else if (ext === 'model') {
                            try {
                                const loadedMaterials = await this.ensureCompanionMaterialsLoaded(absoluteMeshPath);
                                if (actor.visualVersion !== currentVersion || !this.gameObjects.includes(actor)) return;

                                const r = await fetch(url);
                                if (!r.ok) throw new Error(`Status ${r.status}`);
                                if (actor.visualVersion !== currentVersion || !this.gameObjects.includes(actor)) return;

                                const json = await r.json();
                                const loader = new THREE.ObjectLoader();
                                const obj = loader.parse(json);
                                obj.visible = true;
                                if (obj.scale.lengthSq() < 0.0001) obj.scale.set(1, 1, 1);

                                obj.traverse(c => {
                                    if (c.isMesh) {
                                        c.castShadow = true;
                                        c.receiveShadow = true;
                                        c.visible = true;
                                    }
                                });

                                const slotsToUse = (actor.materialSlots && actor.materialSlots.length > 0) ? actor.materialSlots : data.materialSlots;

                                if (slotsToUse && slotsToUse.length > 0) {
                                    let slotIndex = 0;
                                    const loadPromises = [];
                                    obj.traverse(c => {
                                        if (c.isMesh && c.material) {
                                            const isMulti = Array.isArray(c.material);
                                            const count = isMulti ? c.material.length : 1;
                                            for (let i = 0; i < count; i++) {
                                                const path = slotsToUse[slotIndex];
                                                if (path) {
                                                    const p = this.loadMaterial(path, actor).then(mat => {
                                                        if (mat) {
                                                            if (isMulti) c.material[i] = mat;
                                                            else c.material = mat;
                                                        }
                                                    });
                                                    loadPromises.push(p);
                                                }
                                                slotIndex++;
                                            }
                                        }
                                    });
                                    await Promise.all(loadPromises);
                                }
                                group.add(obj);
                            } catch (e) {
                                console.warn("Proxy Model Error:", url, e);
                            }
                        }
                    } else if (data.type === 'PointLight') {
                        const light = new THREE.PointLight(data.color || 0xffffff, data.intensity || 1.0, data.distance || 10, data.decay || 2);
                        light.castShadow = data.castShadow !== undefined ? data.castShadow : false;
                        light.shadow.bias = data.shadowBias !== undefined ? data.shadowBias : -0.0001;
                        light.shadow.radius = data.shadowRadius !== undefined ? data.shadowRadius : 4;
                        const res = data.shadowResolution || 1024;
                        light.shadow.mapSize.set(res, res);
                        light.shadow.camera.near = 0.1;
                        light.shadow.camera.far = 500;
                        light.shadow.camera.updateProjectionMatrix();
                        group.add(light);
                    } else if (data.type === 'DirectionalLight' || data.type === 'GlobalLight') {
                        const light = new THREE.DirectionalLight(data.color || 0xffffff, data.intensity || 1.0);
                        light.castShadow = data.castShadow !== undefined ? data.castShadow : false;
                        light.shadow.bias = data.shadowBias !== undefined ? data.shadowBias : -0.0001;
                        light.shadow.radius = data.shadowRadius !== undefined ? data.shadowRadius : 4;
                        const res = data.shadowResolution || 2048;
                        light.shadow.mapSize.set(res, res);
                        const sSize = data.shadowSize !== undefined ? data.shadowSize : 50;
                        light.shadow.camera.left = -sSize;
                        light.shadow.camera.right = sSize;
                        light.shadow.camera.top = sSize;
                        light.shadow.camera.bottom = -sSize;
                        light.shadow.camera.near = data.shadowNear !== undefined ? data.shadowNear : 0.5;
                        light.shadow.camera.far = data.shadowFar !== undefined ? data.shadowFar : 500;
                        light.shadow.camera.updateProjectionMatrix();
                        light.target.position.set(0, -1, 0);
                        light.add(light.target);
                        group.add(light);
                    } else if (data.type === 'SpotLight') {
                        const light = new THREE.SpotLight(data.color || 0xffffff, data.intensity || 1.0, data.distance || 10, data.angle || Math.PI / 4, data.penumbra || 0.5, data.decay || 2);
                        light.castShadow = data.castShadow !== undefined ? data.castShadow : false;
                        light.shadow.bias = data.shadowBias !== undefined ? data.shadowBias : -0.0001;
                        light.shadow.radius = data.shadowRadius !== undefined ? data.shadowRadius : 4;
                        const res = data.shadowResolution || 1024;
                        light.shadow.mapSize.set(res, res);
                        light.shadow.camera.near = 0.1;
                        light.shadow.camera.far = 500;
                        light.shadow.camera.updateProjectionMatrix();
                        light.target.position.set(0, -1, 0);
                        light.add(light.target);
                        group.add(light);
                    } else if (data.type === 'ParticleEmitter') {
                        const geometry = new THREE.BufferGeometry();
                        geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3));
                        const material = new THREE.PointsMaterial({
                            color: data?.particle?.startColor !== undefined ? data.particle.startColor : 0xffffff,
                            size: 0.25,
                            sizeAttenuation: true,
                            transparent: true,
                            opacity: 0.85,
                            depthWrite: false
                        });
                        const points = new THREE.Points(geometry, material);
                        points.name = `${data.name || 'ParticleEmitter'}_Preview`;
                        group.add(points);
                    }

                    if (data.children) {
                        await Promise.all(data.children.map(c => buildVisuals(c, group)));
                    }
                };

                await Promise.all(normalizedPrefab.roots.map(rootData => buildVisuals(rootData, actor.visuals)));
            }

            // FINAL SYNC Physics once visuals are loaded
            if (this.physicsWorld && actor.initPhysicsBody) actor.initPhysicsBody(this);
            this._initGameObjectAnimation(actor, actor.visuals);

        } catch (e) {
            console.error("[EDGE] Failed to load visuals for PrefabActor:", actor.name, e);
        }
    }

    // --- MESH CHANGE PRE-PROCESSING ---
    prepareMeshChange(go) {
        if (!go || !go.mesh) return;

        // 0. RESET MATERIAL DATA FOR DISCOVERY
        // We only clear if we are NOT in an operation that needs preservation
        // (Like re-loading the same model for gizmo refresh).
        // But for explicit user swaps, clearing is essential to avoid "sticky" materials.
        if (!go.materialSlots) go.materialSlots = [];

        // Collect all children that are parented to bones
        const boneChildren = go.children.filter(child => child.parentBoneName);
        if (boneChildren.length === 0) return;


        boneChildren.forEach(child => {
            if (child.mesh) {
                // 1. CAPTURE WORLD TRANSFORM
                const worldPos = new THREE.Vector3();
                const worldQuat = new THREE.Quaternion();
                const worldScale = new THREE.Vector3();

                child.mesh.updateMatrixWorld(true);
                child.mesh.getWorldPosition(worldPos);
                child.mesh.getWorldQuaternion(worldQuat);
                child.mesh.getWorldScale(worldScale);

                // 2. MOVE TO ROOT of current mesh
                go.mesh.add(child.mesh);
                child.parentBoneName = null;

                // 3. RESTORE WORLD TRANSFORM relative to go.mesh
                go.mesh.updateMatrixWorld(true);

                const localPos = worldPos.clone();
                go.mesh.worldToLocal(localPos);
                child.mesh.position.copy(localPos);

                const parentWorldQuat = new THREE.Quaternion();
                go.mesh.getWorldQuaternion(parentWorldQuat);
                const localQuat = worldQuat.clone().premultiply(parentWorldQuat.invert());
                child.mesh.quaternion.copy(localQuat);

                const parentWorldScale = new THREE.Vector3();
                go.mesh.getWorldScale(parentWorldScale);
                child.mesh.scale.set(
                    worldScale.x / (parentWorldScale.x || 1),
                    worldScale.y / (parentWorldScale.y || 1),
                    worldScale.z / (parentWorldScale.z || 1)
                );

                // 4. UNIQUE RENAME if the child would collide with any scene object
                const uniqueName = this.getUniqueName(child.name, go, child.uuid);
                if (uniqueName !== child.name) {
                    this.setGameObjectName(child, uniqueName);
                }
            }
        });

        if (window.refreshOutliner) window.refreshOutliner();
    }

    /**
     * Scans a mesh hierarchy to discover material slots.
     * @param {GameObject} gameObject 
     * @param {THREE.Object3D} rootNode 
     */
    discoverMaterialSlots(gameObject, rootNode) {
        if (gameObject.type === 'Camera' || gameObject.type === 'GlobalLight') {
            gameObject.materialSlots = [];
            gameObject.materialSlotNames = [];
            return;
        }

        const uniqueNames = [];
        let hasMeshes = false;
        rootNode.traverse(node => {
            if (node.isMesh) {
                // Ignore meshes belonging to child GameObjects
                if (node.userData.gameObject && node.userData.gameObject !== gameObject) return;

                hasMeshes = true;
                if (node.material) {
                    const mats = Array.isArray(node.material) ? node.material : [node.material];
                    mats.forEach(mat => {
                        const mName = mat.name || "DefaultMaterial";
                        if (!uniqueNames.includes(mName)) {
                            uniqueNames.push(mName);
                        }
                    });
                }
            }
        });

        // Ensure at least one slot if we have any meshes
        if (uniqueNames.length === 0 && hasMeshes) {
            uniqueNames.push("DefaultMaterial");
        }

        // RECONCILE: Keep existing material paths if they fit in the new slots
        const oldSlots = gameObject.materialSlots || [];
        const oldNames = gameObject.materialSlotNames || [];

        const newSlots = [];
        const newNames = [];

        uniqueNames.forEach((name) => {
            newNames.push(name);
            // Try to find if we already had a slot for this name
            const oldIdx = oldNames.indexOf(name);
            if (oldIdx !== -1) {
                newSlots.push(oldSlots[oldIdx]);
            } else {
                // If it's a new name, try to preserve by index only if oldNames was empty (backward compat)
                if (oldNames.length === 0 && newNames.length <= oldSlots.length) {
                    newSlots.push(oldSlots[newNames.length - 1]);
                } else {
                    newSlots.push(null);
                }
            }
        });

        gameObject.materialSlots = newSlots;
        gameObject.materialSlotNames = newNames;

        // Build a stable per-mesh slot map so future material swaps do not depend on
        // current material names (which may change after overrides).
        rootNode.traverse(node => {
            if (!node.isMesh || !node.material) return;
            if (node.userData.gameObject && node.userData.gameObject !== gameObject) return;

            const mats = Array.isArray(node.material) ? node.material : [node.material];
            node.userData.__EDGESlotMap = mats.map((mat, idx) => {
                const mName = (mat && mat.name) ? mat.name : "DefaultMaterial";
                const mapped = newNames.indexOf(mName);
                if (mapped !== -1) return mapped;
                return Math.min(idx, Math.max(0, newNames.length - 1));
            });
        });


        // Signal UI refresh if in editor
        if (window.refreshInspector) window.refreshInspector();
    }

    /**
     * Applies materials from gameObject.materialSlots into the mesh hierarchy.
     * @param {GameObject} gameObject 
     */
    async applyMaterialsToMesh(gameObject) {
        if (!gameObject || !gameObject.mesh) return;
        const slots = gameObject.materialSlots || [];
        const defaultMat = new THREE.MeshStandardMaterial({ color: 0xcccccc, name: 'DefaultMaterial' });

        // Inject Unlit Logic into Default Material
        defaultMat.onBeforeCompile = (shader) => {
            shader.uniforms.uIsLit = this.globalUniforms.uIsLit;
            shader.fragmentShader = `uniform bool uIsLit;\n` + shader.fragmentShader;
            shader.fragmentShader = shader.fragmentShader.replace(
                '#include <dithering_fragment>',
                `
                #include <dithering_fragment>
                if (!uIsLit) {
                    gl_FragColor = diffuseColor;
                }
                `
            );
        };
        this.managedMaterials.add(defaultMat);

        const applyNodePriority = () => {
            gameObject.mesh.traverse((node) => {
                if (!node.isMesh || !node.material) return;
                if (node.userData.gameObject && node.userData.gameObject !== gameObject) return;
                this._applyNodeRenderPriorityFromMaterials(node);
            });
        };
        const applyNodeShadowState = () => {
            gameObject.mesh.traverse((node) => {
                if (!node.isMesh || !node.material) return;
                if (node.userData.gameObject && node.userData.gameObject !== gameObject) return;
                this._applyNodeShadowStateFromMaterials(node);
            });
        };
        const applyFaceOrientationBindings = () => {
            gameObject.mesh.traverse((node) => {
                if (!node.isMesh || !node.material) return;
                if (node.userData.gameObject && node.userData.gameObject !== gameObject) return;
                this._ensureMaterialFaceOrientationRenderBinding(node);
            });
        };
        if (slots.length === 0) {
            // Fallback for legacy materialPath if slots are empty
            if (gameObject.materialPath) {
                const mat = await this.loadMaterial(gameObject.materialPath);
                if (mat) {
                    gameObject.mesh.traverse(node => {
                        if (node.isMesh) {
                            // Only apply to meshes owned by this GameObject
                            if (!node.userData.gameObject || node.userData.gameObject === gameObject) {
                                node.material = mat;
                                if (mat.customDepthMaterial) node.customDepthMaterial = mat.customDepthMaterial;
                                else if (node.customDepthMaterial) delete node.customDepthMaterial;
                                if (mat.customDistanceMaterial) node.customDistanceMaterial = mat.customDistanceMaterial;
                                else if (node.customDistanceMaterial) delete node.customDistanceMaterial;
                            }
                        }
                    });
                    applyNodeShadowState();
                    applyNodePriority();
                    applyFaceOrientationBindings();
                    return;
                }
            }

            // Absolute fallback: Gray material so it's not invisible
            gameObject.mesh.traverse(node => {
                if (node.isMesh) {
                    // Only apply to meshes owned by this GameObject
                    if (!node.userData.gameObject || node.userData.gameObject === gameObject) {
                        node.material = defaultMat;
                        if (node.customDepthMaterial) delete node.customDepthMaterial;
                        if (node.customDistanceMaterial) delete node.customDistanceMaterial;
                    }
                }
            });
            applyNodeShadowState();
            applyNodePriority();
            applyFaceOrientationBindings();
            return;
        }

        const loadPromises = [];

        gameObject.mesh.traverse(node => {
            if (node.isMesh && node.material) {
                // Ignore meshes belonging to child GameObjects
                if (node.userData.gameObject && node.userData.gameObject !== gameObject) return;

                const isMulti = Array.isArray(node.material);
                const mats = isMulti ? node.material : [node.material];
                const slotMap = Array.isArray(node.userData.__EDGESlotMap) ? node.userData.__EDGESlotMap : null;


                mats.forEach((meshMat, i) => {
                    let slotIdx = (slotMap && slotMap[i] !== undefined) ? slotMap[i] : -1;
                    if (slotIdx === -1) {
                        const mName = meshMat.name || "DefaultMaterial";
                        const names = gameObject.materialSlotNames || [];
                        slotIdx = names.indexOf(mName);
                        if (slotIdx === -1 && slots.length === mats.length) {
                            slotIdx = i; // fallback positional match when names changed
                        }
                    }

                    if (slotIdx !== -1) {
                        const path = slots[slotIdx];
                        if (path) {
                            const p = this.loadMaterial(path, gameObject).then(mat => {
                                if (mat) {
                                    this.applyMaterialRenderPriority(mat);
                                    if (mat.userData.assetUUID) {
                                        if (!gameObject.materialUUIDs) gameObject.materialUUIDs = [];
                                        gameObject.materialUUIDs[slotIdx] = mat.userData.assetUUID;
                                    }
                                    if (isMulti) {
                                        node.material[i] = mat;
                                        if (mat.needsUpdate !== undefined) mat.needsUpdate = true;
                                    } else {
                                        node.material = mat;
                                        if (node.material && node.material.needsUpdate !== undefined) node.material.needsUpdate = true;
                                    }
                                    if (!Array.isArray(node.userData.__EDGESlotMap)) node.userData.__EDGESlotMap = [];
                                    node.userData.__EDGESlotMap[i] = slotIdx;
                                    if (mat.customDepthMaterial) node.customDepthMaterial = mat.customDepthMaterial;
                                else if (node.customDepthMaterial) delete node.customDepthMaterial;
                                    if (mat.customDistanceMaterial) node.customDistanceMaterial = mat.customDistanceMaterial;
                                else if (node.customDistanceMaterial) delete node.customDistanceMaterial;
                                } else {
                                    if (isMulti) node.material[i] = defaultMat;
                                    else node.material = defaultMat;
                                    if (node.customDepthMaterial) delete node.customDepthMaterial;
                                    if (node.customDistanceMaterial) delete node.customDistanceMaterial;
                                }
                            });
                            loadPromises.push(p);
                        } else {
                            if (isMulti) node.material[i] = defaultMat;
                            else node.material = defaultMat;
                            if (node.customDepthMaterial) delete node.customDepthMaterial;
                            if (node.customDistanceMaterial) delete node.customDistanceMaterial;
                        }
                    } else {
                        if (isMulti) node.material[i] = defaultMat;
                        else node.material = defaultMat;
                        if (node.customDepthMaterial) delete node.customDepthMaterial;
                        if (node.customDistanceMaterial) delete node.customDistanceMaterial;
                    }
                });
            }
        });

        await Promise.all(loadPromises);
        applyNodeShadowState();
        applyNodePriority();
        applyFaceOrientationBindings();
    }

    // --- SERIALIZATION ---

    toJSON() {
        this.ensureUniqueGameObjectNames();
        return {
            metadata: { type: 'EDGEScene', version: 1.0 },
            gravity: this.gravity,
            ambientIntensity: this.ambientIntensity,
            ambientColor: this.ambientColor,
            isLit: this.isLit,
            sceneBackground: this.sceneBackground ? {
                mode: this.sceneBackground.mode,
                solidColor: this.sceneBackground.solidColor,
                gradientTopColor: this.sceneBackground.gradientTopColor,
                gradientBottomColor: this.sceneBackground.gradientBottomColor,
                gradientMode: this.sceneBackground.gradientMode,
                gradientSharpness: this.sceneBackground.gradientSharpness,
                panoramicTexturePath: this.sceneBackground.panoramicTexturePath || ''
            } : null,
            sceneMist: this.sceneMist ? {
                enabled: this.sceneMist.enabled,
                falloff: this.sceneMist.falloff,
                start: this.sceneMist.start,
                depth: this.sceneMist.depth,
                minimumIntensity: this.sceneMist.minimumIntensity
            } : null,
            scenePostProcessStack: this.getScenePostProcessStack(),

            objects: this.gameObjects.filter(go => go.type !== 'GlobalLight').map(go => go.toJSON())
        };
    }

    async fromJSON(json) {
        // Clear existing correctly to trigger cleanup hooks (e.g., removing editor helpers)
        this.clearScene();
        this._activeCollisionPairs = new Map();
        this._activeTriggerPairs = new Map();
        if (typeof window !== 'undefined' && window.currentScenePath) {
            this.currentScenePath = String(window.currentScenePath);
        }
        this.setSceneMistSettings({
            enabled: false,
            falloff: 'quadratic',
            start: 5,
            depth: 25,
            minimumIntensity: 0
        });
        this.setSceneBackgroundSettings({
            mode: 'solid',
            solidColor: 0x363645,
            gradientTopColor: 0x7d8bb0,
            gradientBottomColor: 0x2b2b40,
            gradientMode: 'dynamic',
            gradientSharpness: 0.35,
            panoramicTexturePath: ''
        });
        this.setScenePostProcessStack([]);

        // Global Scene Settings
        if (json.gravity !== undefined) {
            this.setGravity(json.gravity);
        }
        if (json.ambientIntensity !== undefined) this.ambientIntensity = json.ambientIntensity;
        if (json.ambientColor !== undefined) this.ambientColor = json.ambientColor;
        if (json.isLit !== undefined) this.isLit = json.isLit;
        if (json.sceneBackground) this.setSceneBackgroundSettings(json.sceneBackground);
        if (json.sceneMist) this.setSceneMistSettings(json.sceneMist);
        if (json.scenePostProcessStack) this.setScenePostProcessStack(json.scenePostProcessStack);

        this.updateLighting();

        // Recreate GameObjects
        if (json.objects) {
            const meshLoadPromises = [];
            const restoredByUUID = new Map();

            json.objects.forEach(data => {
                let go;
                if (data.type === 'Camera') {
                    go = new Camera(data.name, data.uuid);
                } else if (data.type === 'DirectionalLight' || data.type === 'GlobalLight') {
                    go = new DirectionalLight(data.name, data.uuid);
                } else if (data.type === 'PointLight') {
                    go = new PointLight(data.name, data.uuid);
                } else if (data.type === 'SpotLight') {
                    go = new SpotLight(data.name, data.uuid);
                } else if (data.type === 'PrefabActor') {
                    go = new PrefabActor(data.name, data.uuid);
                } else if (data.type === 'Speaker') {
                    go = new Speaker(data.name, data.uuid);
                } else if (data.type === 'ParticleEmitter') {
                    go = new ParticleEmitter(data.name, data.uuid);
                } else if (data.type === 'Empty') {
                    go = new Empty(data.name, data.uuid);
                } else {
                    go = new GameObject(data.name, data.uuid);
                }
                go.fromJSON(data);
                this.gameObjects.push(go);
                restoredByUUID.set(go.uuid, go);

                if (go.meshPath) {
                    meshLoadPromises.push(this.loadMeshForObject(go));
                }

                if (go.type === 'PrefabActor') {
                    meshLoadPromises.push(this.updatePrefabProxyVisuals(go));
                }

                if (this.isEditorMode && (go.type === 'Empty' || go.type === 'PrefabActor')) {
                    if (!go.mesh.getObjectByName('EmptyGizmo')) {
                        const axesHelper = new THREE.AxesHelper(0.5);
                        axesHelper.name = 'EmptyGizmo';
                        go.mesh.add(axesHelper);
                    }
                }
            });

            this.ensureUniqueGameObjectNames();
            this._rebuildGameObjectLookupMaps();

            if (meshLoadPromises.length > 0) {
                await Promise.all(meshLoadPromises);
            }

            this.updateLighting();

            json.objects.forEach((data) => {
                const child = restoredByUUID.get(data.uuid);
                if (!child) return;
                if (data.parentUUID) {
                    const parent = restoredByUUID.get(data.parentUUID);
                    if (parent && child.setParent) {
                        child.setParent(parent);
                    }
                } else {
                    this.scene.add(child.mesh);
                }
            });
        }

        const hasDirectionalAfterLoad = this.gameObjects.some((go) => go && go.type === 'DirectionalLight');
        if (json.sceneDirectionalLight && !hasDirectionalAfterLoad) {
            const legacySunData = json.sceneDirectionalLight || {};
            const rotation = legacySunData.rotation || { x: -Math.PI / 4, y: Math.PI / 4, z: 0 };
            const migratedLight = new DirectionalLight(this.getUniqueName('Directional Light'), legacySunData.uuid || null);
            migratedLight.fromJSON({
                type: 'DirectionalLight',
                name: migratedLight.name,
                enabled: legacySunData.enabled !== undefined ? legacySunData.enabled : true,
                color: legacySunData.color !== undefined ? legacySunData.color : 0xffffff,
                intensity: legacySunData.intensity !== undefined ? legacySunData.intensity : 1.0,
                castShadow: legacySunData.castShadow !== undefined ? legacySunData.castShadow : true,
                shadowDistance: legacySunData.shadowDistance !== undefined ? legacySunData.shadowDistance : 120,
                shadowResolution: legacySunData.shadowResolution !== undefined ? legacySunData.shadowResolution : 2048,
                shadowBias: legacySunData.shadowBias !== undefined ? legacySunData.shadowBias : -0.0001,
                shadowRadius: legacySunData.shadowRadius !== undefined ? legacySunData.shadowRadius : 1,
                shadowStaticCache: legacySunData.shadowStaticCache !== undefined ? legacySunData.shadowStaticCache : true,
                shadowCasterCulling: legacySunData.shadowCasterCulling !== undefined ? legacySunData.shadowCasterCulling : true,
                transform: {
                    position: { x: 0, y: 0, z: 0 },
                    rotation: {
                        x: Number(rotation.x) || 0,
                        y: Number(rotation.y) || 0,
                        z: Number(rotation.z) || 0
                    },
                    scale: { x: 1, y: 1, z: 1 }
                }
            });
            this.gameObjects.push(migratedLight);
            this.scene.add(migratedLight.mesh);
            this._markGameObjectLookupDirty();
        }

        this.gameObjects.forEach(go => {
            if (go.initPhysicsBody && go.physicsType !== 'NONE') {
                go.initPhysicsBody(this);
            }
        });
    }

    // Wrapper to track active mesh operations (Network + Cache + Pending)
    loadMeshForObject(gameObject, forceReload = false) {
        const p = this._loadMeshInternal(gameObject, forceReload);
        if (p && p instanceof Promise) {
            this.activeMeshOperations.add(p);
            p.finally(() => this.activeMeshOperations.delete(p));
        }
        return p;
    }

    async _loadMeshInternal(gameObject, forceReload = false) {
        this.prepareMeshChange(gameObject);
        gameObject._isMeshLoading = true;

        if (!gameObject.meshPath) {
            // If path is cleared, reset to default procedural box
            const geometry = new THREE.BoxGeometry(1, 1, 1);
            const material = new THREE.MeshStandardMaterial({
                color: 0xcccccc,
                wireframe: true,
                name: "DefaultMaterial"
            });
            const mesh = new THREE.Mesh(geometry, material);
            mesh.userData.gameObject = gameObject;
            mesh.userData.isPrimitive = true;
            this.replaceGameObjectMesh(gameObject, mesh); // This will call discoverMaterialSlots via replaceGameObjectMesh
            gameObject._isMeshLoading = false;
            return;
        }

        let absolutePath = gameObject.meshPath;
        let isEngineResource = false;
        let isProcedural = false;
        let primitiveType = null;

        // Check if path is an engine resource path
        const normalizedPath = gameObject.meshPath.replace(/\\/g, '/');
        if (normalizedPath.includes('/engine/') || normalizedPath.startsWith('engine/')) {
            isEngineResource = true;

            // Map basic geometry to procedural types
            if (normalizedPath.includes('basicGeometry/')) {
                const filename = normalizedPath.split('/').pop().toLowerCase();
                if (filename.includes('cube')) { isProcedural = true; primitiveType = 'BOX'; }
                else if (filename.includes('sphere')) { isProcedural = true; primitiveType = 'SPHERE'; }
                else if (filename.includes('cylinder')) { isProcedural = true; primitiveType = 'CYLINDER'; }
                else if (filename.includes('capsule')) { isProcedural = true; primitiveType = 'CAPSULE'; }
                else if (filename.includes('plane')) { isProcedural = true; primitiveType = 'PLANE'; }
            }

            if (!isProcedural) {
                // Extract the relative part starting from 'engine/'
                const engineMatch = normalizedPath.match(/engine\/.+$/);
                if (engineMatch) {
                    absolutePath = engineMatch[0]; // e.g., "engine/editor/basicGeometry/Cube.model"
                }
            }
        } else {
            // Project resource: use internal absolutizePath to resolve relative to projectRoot
            absolutePath = this.absolutizePath(gameObject.meshPath);
        }

        // --- PROCEDURAL GEOMETRY HANDLING ---
        if (isProcedural) {
            let geometry;
            switch (primitiveType) {
                case 'BOX': geometry = new THREE.BoxGeometry(1, 1, 1); break;
                case 'SPHERE': geometry = new THREE.SphereGeometry(0.5, 32, 32); break;
                case 'CYLINDER': geometry = new THREE.CylinderGeometry(0.5, 0.5, 1, 32); break;
                case 'CAPSULE': geometry = new THREE.CapsuleGeometry(0.5, 1, 4, 16); break;
                case 'PLANE': geometry = new THREE.PlaneGeometry(1, 1); break;
                default: geometry = new THREE.BoxGeometry(1, 1, 1);
            }

            const material = new THREE.MeshStandardMaterial({ color: 0xcccccc });
            const mesh = new THREE.Mesh(geometry, material);
            mesh.castShadow = true;
            mesh.receiveShadow = true;

            // Link to gameObject for selection
            mesh.userData.gameObject = gameObject;
            mesh.userData.isPrimitive = true; // Mark as primitive for inspector/logic

            // Replace the entire mesh hierarchy of the GameObject
            this.discoverMaterialSlots(gameObject, mesh);
            this.replaceGameObjectMesh(gameObject, mesh); // This will call discoverMaterialSlots and applyMaterials
            gameObject._isMeshLoading = false;
            return;
        }

        if (isEngineResource || absolutePath.startsWith('engine/')) {
            // Engine resources: use relative path (browser will load via HTTP directly)
            const meshPath = gameObject.meshPath ? gameObject.meshPath.trim() : null;
            if (!meshPath) {
                isEngineResource = true; // Keep it marked as engine resource if path was empty/whitespace
                // The initial check `if (!gameObject.meshPath)` at the top of this function
                // will handle the case where meshPath is empty or becomes empty after trim.
                // So, we can just return here to avoid further processing with an empty path.
                gameObject._isMeshLoading = false;
                return;
            }
            absolutePath = meshPath; // Use the trimmed path
            isEngineResource = true;
        } else {
            // Project resources: use full file system path
            const root = window.projectRoot || '';
            absolutePath = root + '/' + gameObject.meshPath;
        }


        // Support for .fbx and our professional .model format
        const ext = gameObject.meshPath.toLowerCase().split('.').pop();

        if (ext === 'fbx') {
            // Engine resources: load via direct HTTP, Project resources: load via /fs/read
            const url = isEngineResource
                ? absolutePath
                : `/fs/read?path=${encodeURIComponent(absolutePath)}`;

            // CACHE CHECK
            if (!forceReload && this.assetCache.has(absolutePath)) {
                return new Promise((resolve) => {
                    const cachedModel = this.assetCache.get(absolutePath);
                    const clone = SkeletonUtils.clone(cachedModel); // Deep clone for SkinnedMesh support
                    // Clone animations if necessary (not handled here yet for simplicity)

                    // PHYSICS FIX: Reset clone position to avoid physics offset
                    clone.position.set(0, 0, 0);
                    clone.updateMatrix();

                    const container = new THREE.Group();
                    container.name = "ModelContainer";
                    container.add(clone);

                    // ROBUSTNESS FIX: Force re-bind and disable culling
                    clone.traverse(node => {
                        if (node.isSkinnedMesh) {
                            node.frustumCulled = false; // Prevent culling issues
                            if (node.skeleton && node.bindMatrix) {
                                node.bind(node.skeleton, node.bindMatrix);
                            }
                        }
                    });

                    this.discoverMaterialSlots(gameObject, container);
                    this.replaceGameObjectMesh(gameObject, container);

                    // Fix: Animations must target the clone, not the container
                    // to avoid root motion resetting the container's transform
                    this._initGameObjectAnimation(gameObject, clone);

                    // Re-init physics if it exists to match new mesh bounds and transform
                    if (gameObject.physicsType !== 'NONE') gameObject.initPhysicsBody(this);
                    gameObject._isMeshLoading = false;
                    resolve();
                });
            }

            // PENDING CHECK (Deduplicate requests)
            if (this.pendingLoads.has(absolutePath)) {
                return this.pendingLoads.get(absolutePath).then((cachedModel) => {
                    const clone = SkeletonUtils.clone(cachedModel);

                    // PHYSICS FIX: Reset clone position to avoid physics offset
                    clone.position.set(0, 0, 0);
                    clone.updateMatrix();

                    const container = new THREE.Group();
                    container.name = "ModelContainer";
                    container.add(clone);

                    // ROBUSTNESS FIX: Force re-bind and disable culling
                    clone.traverse(node => {
                        if (node.isMesh) {
                            node.castShadow = true;
                            node.receiveShadow = true;
                        }
                        if (node.isSkinnedMesh) {
                            node.frustumCulled = false; // Prevent culling issues
                            if (node.skeleton && node.bindMatrix) {
                                node.bind(node.skeleton, node.bindMatrix);
                            }
                        }
                    });

                    this.discoverMaterialSlots(gameObject, container);
                    this.replaceGameObjectMesh(gameObject, container);
                    // Fix: Animations must target the clone
                    this._initGameObjectAnimation(gameObject, clone);

                    // Re-init physics
                    if (gameObject.physicsType !== 'NONE') gameObject.initPhysicsBody(this);
                    gameObject._isMeshLoading = false;
                });
            }

            // NEW LOAD
            const loadPromise = new Promise((resolve, reject) => {
                const loader = new FBXLoader();
                loader.load(
                    url,
                    (fbx) => {
                        // PRE-PROCESS MASTER ASSET
                        fbx.scale.multiplyScalar(0.01);
                        fbx.position.multiplyScalar(0.01);
                        fbx.rotation.set(0, 0, 0); // Neutralize rotation



                        // CACHE MASTER
                        this.assetCache.set(absolutePath, fbx);
                        this.pendingLoads.delete(absolutePath);

                        // CLONE FOR INSTANCE
                        const clone = SkeletonUtils.clone(fbx);

                        // PHYSICS FIX: Reset clone position to avoid physics offset
                        clone.position.set(0, 0, 0);
                        clone.updateMatrix();

                        const container = new THREE.Group();
                        container.name = "ModelContainer";
                        container.add(clone);

                        // ROBUSTNESS FIX: Force re-bind and disable culling
                        clone.traverse(node => {
                            if (node.isMesh) {
                                node.castShadow = true;
                                node.receiveShadow = true;
                            }
                            if (node.isSkinnedMesh) {
                                node.frustumCulled = false; // Prevent culling issues
                                // Ensure bind matrix is respected
                                if (node.skeleton && node.bindMatrix) {
                                    node.bind(node.skeleton, node.bindMatrix);
                                }
                            }
                        });

                        // Tag as helper if it's an engine gizmo model
                        if (absolutePath.includes('3DGizmo')) {
                            clone.userData.isHelper = true;
                        }

                        this.discoverMaterialSlots(gameObject, container);
                        this.replaceGameObjectMesh(gameObject, container);
                        this._initGameObjectAnimation(gameObject, clone);
                        gameObject._isMeshLoading = false;
                        resolve(fbx); // Resolve with master for pending listeners
                    },
                    undefined,
                    (error) => {
                        console.error("Error loading FBX:", error);
                        this.pendingLoads.delete(absolutePath); // Clear failure
                        gameObject._isMeshLoading = false;



                        // RESCUE FIX: Resolve with null so we don't break the Promise.all chain
                        resolve(null);
                    }
                );
            });

            this.pendingLoads.set(absolutePath, loadPromise);
            return loadPromise; // Return the master promise (which resolves with master model)
        } else if (ext === 'model') {
            // CACHE CHECK
            if (!forceReload && this.assetCache.has(absolutePath)) {
                const cachedModel = this.assetCache.get(absolutePath);

                // RESTORE MATERIAL SLOTS if empty (from discovery cache)
                if ((!gameObject.materialSlots || gameObject.materialSlots.length === 0) && this.materialDiscoveryCache.has(absolutePath)) {
                    const cached = this.materialDiscoveryCache.get(absolutePath);
                    gameObject.materialSlots = [...cached.slots];
                    gameObject.materialSlotNames = [...cached.names];
                }

                const clone = SkeletonUtils.clone(cachedModel);

                // PHYSICS FIX: Reset clone position to avoid physics offset
                clone.position.set(0, 0, 0);
                clone.updateMatrix();

                const container = new THREE.Group();
                container.name = "ModelContainer";
                container.add(clone);

                // ROBUSTNESS FIX: Force re-bind and disable culling
                clone.traverse(node => {
                    if (node.isMesh) {
                        node.castShadow = true;
                        node.receiveShadow = true;
                    }
                    if (node.isSkinnedMesh) {
                        node.frustumCulled = false; // Prevent culling issues
                        if (node.skeleton && node.bindMatrix) {
                            node.bind(node.skeleton, node.bindMatrix);
                        }
                    }
                });

                this.discoverMaterialSlots(gameObject, container);
                this.replaceGameObjectMesh(gameObject, container);
                this._initGameObjectAnimation(gameObject, clone);
                if (gameObject.physicsType !== 'NONE') gameObject.initPhysicsBody(this);

                await this.applyMaterialsToMesh(gameObject);
                gameObject._isMeshLoading = false;
                if (window.refreshInspector) window.refreshInspector();
                return;
            }

            // PENDING CHECK (Deduplicate requests)
            if (this.pendingLoads.has(absolutePath)) {
                await this.pendingLoads.get(absolutePath);
                // Recursive call after pending load finishes (will hit CACHE CHECK above)
                return this._loadMeshInternal(gameObject);
            }

            // NEW LOAD
            const loadPromise = (async () => {
                let foundSlots = [];
                let foundSlotNames = [];
                try {
                    const url = isEngineResource
                        ? absolutePath
                        : `/fs/read?path=${encodeURIComponent(absolutePath)}`;

                    const response = await fetch(url);
                    if (!response.ok) throw new Error(`HTTP ${response.status} loading .model`);
                    const modelData = await response.json();

                    const loader = new THREE.ObjectLoader();
                    const model = loader.parse(modelData);

                    // Tag as helper if it's an engine gizmo model
                    if (absolutePath.includes('3DGizmo')) {
                        model.userData.isHelper = true;
                    }

                    // Professional Asset Discovery
                    const dirPath = absolutePath.substring(0, absolutePath.lastIndexOf('/'));
                    const dirPathForListing = dirPath.replace(/\/+$/, '');

                    if (!isEngineResource) {
                        try {
                            const listRes = await fetch(`/fs/list?path=${encodeURIComponent(dirPathForListing)}`);
                            if (listRes.ok) {
                                const listData = await listRes.json();
                                const companionFiles = listData.items.filter(item => !item.isDir);

                                // Discover Materials (.mat)
                                const matFiles = companionFiles.filter(f => f.name.toLowerCase().endsWith('.mat'));
                                let hasMeshesForDiscovery = false;

                                model.traverse(node => {
                                    if (node.isMesh) {
                                        hasMeshesForDiscovery = true;
                                        if (node.material) {
                                            const mats = Array.isArray(node.material) ? node.material : [node.material];
                                            mats.forEach(mat => {
                                                const mName = mat.name || "DefaultMaterial";
                                                if (!foundSlotNames.includes(mName)) {
                                                    // CONVENTION: materials/ModelName_MaterialName.mat
                                                    const modelName = absolutePath.split('/').pop().replace('.model', '');
                                                    const expectedMatFilename = `${modelName}_${mName}.mat`;

                                                    foundSlotNames.push(mName);
                                                    foundSlots.push(`materials/${expectedMatFilename}`);
                                                }
                                            });
                                        }
                                    }
                                });

                                // Ensure at least one slot if meshes exist
                                if (foundSlots.length === 0 && hasMeshesForDiscovery) {
                                    foundSlotNames.push("DefaultMaterial");
                                    foundSlots.push(null);
                                }

                                // Only apply discovered slots if user hasn't overridden them yet or we are fresh
                                if (!gameObject.materialSlots || gameObject.materialSlots.length === 0) {
                                    gameObject.materialSlots = foundSlots;
                                    gameObject.materialSlotNames = foundSlotNames;
                                }

                                // Load Animations (.action)
                                const actionFiles = companionFiles.filter(f => f.name.toLowerCase().endsWith('.action'));
                                const clips = [];
                                await Promise.all(actionFiles.map(async (file) => {
                                    try {
                                        const actRes = await fetch(`/fs/read?path=${encodeURIComponent(file.path)}`);
                                        if (actRes.ok) clips.push(THREE.AnimationClip.parse(await actRes.json()));
                                    } catch (e) { }
                                }));
                                if (clips.length > 0) model.animations = clips;
                            }
                        } catch (discoveryError) {
                            console.warn("[Engine] Companion asset discovery failed:", discoveryError);
                        }
                    }

                    this.assetCache.set(absolutePath, model);
                    if (foundSlots.length > 0) {
                        this.materialDiscoveryCache.set(absolutePath, { slots: foundSlots, names: foundSlotNames });
                    }
                    this.pendingLoads.delete(absolutePath);

                    // APPLY TO THIS INSTANCE
                    const container = new THREE.Group();
                    container.name = "ModelContainer";
                    const clone = SkeletonUtils.clone(model);

                    // PHYSICS FIX: Reset clone position to avoid physics offset
                    clone.position.set(0, 0, 0);
                    clone.updateMatrix();

                    container.add(clone);

                    // ROBUSTNESS FIX: Force re-bind and disable culling
                    clone.traverse(node => {
                        if (node.isMesh) {
                            node.castShadow = true;
                            node.receiveShadow = true;
                        }
                        if (node.isSkinnedMesh) {
                            node.frustumCulled = false; // Prevent culling issues
                            if (node.skeleton && node.bindMatrix) {
                                node.bind(node.skeleton, node.bindMatrix);
                            }
                        }
                    });

                    this.discoverMaterialSlots(gameObject, container);
                    this.replaceGameObjectMesh(gameObject, container);

                    // Fix: Animations must target the clone
                    this._initGameObjectAnimation(gameObject, clone);

                    // Re-init physics
                    if (gameObject.physicsType !== 'NONE') gameObject.initPhysicsBody(this);



                    await this.applyMaterialsToMesh(gameObject);
                    gameObject._isMeshLoading = false;
                    if (window.refreshInspector) window.refreshInspector();

                    return model;
                } catch (e) {
                    console.error("Error loading .model:", e);
                    this.pendingLoads.delete(absolutePath);
                    gameObject._isMeshLoading = false;



                    this.pendingLoads.delete(absolutePath); // Clear failure
                    gameObject._isMeshLoading = false;
                    return null;
                }
            })();

            this.pendingLoads.set(absolutePath, loadPromise);
            return loadPromise;
        }
    }

    _initGameObjectAnimation(gameObject, root) {
        if (!root) return;

        // Find animations in the root or its children (common for FBX/expanded models)
        let clips = root.animations || [];
        if (clips.length === 0) {
            root.traverse(n => {
                if (n.animations && n.animations.length > 0) {
                    clips = n.animations;
                }
            });
        }

        if (clips.length === 0) {
            return;
        }


        // Ensure old mixer is cleaned up if replacing mesh
        if (gameObject.mixer) {
            gameObject.mixer.stopAllAction();
            gameObject.mixer = null;
        }

        // We bind the mixer to the visual root (container)
        gameObject.mixer = new THREE.AnimationMixer(root);
        gameObject.actions = {};
        gameObject._mixerFinishedHandler = null;
        gameObject._mixerLoopHandler = null;

        clips.forEach(clip => {
            const action = gameObject.mixer.clipAction(clip);
            gameObject.actions[clip.name] = action;
        });

        if (typeof gameObject._ensureMixerEventHooks === 'function') {
            gameObject._ensureMixerEventHooks();
        }

        // CRITICAL: Clear animation intent when replacing mesh/mixer.
        // This forces the next playAction call (even from a 60fps Update loop)
        // to freshly initialize the animation on the NEW mixer instead of hitting
        // the idempotency guard and failing to play/sample.
        gameObject._activeActionName = null;
        gameObject._activeAction = null;
        gameObject._actionRuntime = new Map();
        gameObject._actionRequestFrameSerial = 0;
        gameObject._actionRequestCount = 0;
        gameObject._manualActionFrameSerial = 0;
    }

    // --- MESH & MATERIAL LOADING ---


    // --- MATERIAL DISCOVERY HELPER ---
    async ensureCompanionMaterialsLoaded(modelPath) {
        if (!modelPath) return Promise.resolve([]);

        // CHECK CACHE (Deduplication)
        if (this.materialDiscoveryCache.has(modelPath)) {
            return this.materialDiscoveryCache.get(modelPath);
        }

        const discoveryPromise = (async () => {
            try {
                // Check if path is an engine resource path
                const normalizedPath = modelPath.replace(/\\/g, '/');
                let isEngineResource = false;
                let absolutePath = modelPath;

                if (normalizedPath.includes('/engine/') || normalizedPath.startsWith('engine/')) {
                    isEngineResource = true;
                    const engineMatch = normalizedPath.match(/engine\/.+$/);
                    if (engineMatch) {
                        absolutePath = engineMatch[0];
                    }
                } else {
                    absolutePath = this.absolutizePath(modelPath);
                }

                // Directory path
                const dirPath = absolutePath.substring(0, absolutePath.lastIndexOf('/'));
                const dirPathForListing = isEngineResource ? dirPath : dirPath;

                // Skip asset discovery for engine resources for now
                if (isEngineResource) return [];

                // List files in the materials/ folder at project root
                const materialsDir = "materials";
                const listRes = await fetch(`/fs/list?path=${encodeURIComponent(materialsDir)}`);
                if (!listRes.ok) return [];

                const listData = await listRes.json();
                const modelName = absolutePath.split('/').pop().replace('.model', '');

                // Filter materials that start with our model's name
                const companionFiles = listData.items.filter(item =>
                    !item.isDir &&
                    item.name.toLowerCase().endsWith('.mat') &&
                    item.name.startsWith(`${modelName}_`)
                );

                const loadedMaterials = [];

                await Promise.all(companionFiles.map(async (file) => {
                    try {
                        const mat = await this.loadMaterial(`materials/${file.name}`);
                        if (mat) {
                            loadedMaterials.push({ file: file, material: mat });
                        }
                    } catch (e) { }
                }));

                return loadedMaterials;
            } catch (e) {
                console.error("[MaterialDiscovery] Error:", e);
                return [];
            }
        })();

        this.materialDiscoveryCache.set(modelPath, discoveryPromise);
        return discoveryPromise;
    }


    

    _clampTextureLayerFrame(value, totalFrames, fallback = 1) {
        const numericValue = Number(value);
        const safeValue = Number.isFinite(numericValue) ? Math.floor(numericValue) : fallback;
        return Math.min(Math.max(safeValue, 1), Math.max(1, totalFrames));
    }

    _sanitizeTextureLayerAnimation(layer) {
        const columns = Math.max(1, Math.floor(Number(layer && layer.spriteSheetColumns) || 1));
        const rows = Math.max(1, Math.floor(Number(layer && layer.spriteSheetRows) || 1));
        const totalFrames = Math.max(1, columns * rows);
        const syncAnimation = !(layer && layer.syncAnimation === false);
        const rawAnimations = Array.isArray(layer && layer.spriteAnimations) ? layer.spriteAnimations : [];
        const animations = rawAnimations.map((anim, index) => {
            const startFrame = this._clampTextureLayerFrame(anim && anim.startFrame, totalFrames, 1);
            const requestedEndFrame = this._clampTextureLayerFrame(anim && anim.endFrame, totalFrames, startFrame);
            const endFrame = Math.max(startFrame, requestedEndFrame);
            const fpsValue = Number(anim && anim.fps);
            return {
                name: (anim && typeof anim.name === 'string' && anim.name.trim()) ? anim.name.trim() : `Animation ${index + 1}`,
                startFrame,
                endFrame,
                fps: Number.isFinite(fpsValue) ? Math.max(0.1, fpsValue) : 8,
                loop: anim && anim.loop !== undefined ? !!anim.loop : true
            };
        });

        const rawActiveAnimationIndex = Number(layer && layer.activeAnimationIndex);
        const activeAnimationIndex = animations.length > 0
            ? Math.min(Math.max(Number.isFinite(rawActiveAnimationIndex) ? Math.floor(rawActiveAnimationIndex) : 0, 0), animations.length - 1)
            : -1;
        const activeAnimation = activeAnimationIndex >= 0 ? animations[activeAnimationIndex] : null;
        const mappingType = Number(layer && layer.mappingType);
        const blendMode = Number(layer && layer.blendMode);
        const supportsSpriteAnimation = (!Number.isFinite(mappingType) || mappingType < 2) && blendMode !== 5;
        const animateTexture = !!(layer && layer.animateTexture);
        const supportsSpriteSampling = supportsSpriteAnimation && totalFrames > 1;
        const usesSpriteSampling = supportsSpriteSampling && (
            animateTexture ||
            (animations.length > 0) ||
            !!(layer && layer.flipX) ||
            !!(layer && layer.flipY)
        );
        const autoPlay = animateTexture && supportsSpriteSampling && activeAnimationIndex >= 0;
        const initialFrame = activeAnimation ? Math.max(0, activeAnimation.startFrame - 1) : 0;
        const signature = JSON.stringify({
            enabled: usesSpriteSampling,
            autoPlay,
            columns,
            rows,
            activeAnimationIndex,
            animations,
            syncAnimation
        });

        return {
            columns,
            rows,
            totalFrames,
            syncAnimation,
            animations,
            activeAnimationIndex,
            activeAnimation,
            animateTexture,
            supportsSpriteAnimation,
            enabled: usesSpriteSampling,
            autoPlay,
            initialFrame,
            signature
        };
    }

    _getTextureLayerAnimationStartFrame(config, animationIndex = null) {
        if (!config) return 0;
        const animations = Array.isArray(config.animations) ? config.animations : [];
        if (animations.length === 0) return 0;
        const rawIndex = animationIndex === null || animationIndex === undefined
            ? config.activeAnimationIndex
            : Number(animationIndex);
        const safeIndex = Math.min(Math.max(Number.isFinite(rawIndex) ? Math.floor(rawIndex) : 0, 0), animations.length - 1);
        const animation = animations[safeIndex];
        return animation ? Math.max(0, this._clampTextureLayerFrame(animation.startFrame, config.totalFrames, 1) - 1) : 0;
    }

    _resolveTextureLayerAnimationIndex(config, animationRef, fallbackIndex = null) {
        const animations = Array.isArray(config && config.animations) ? config.animations : [];
        if (animations.length === 0) return -1;

        if (typeof animationRef === 'string') {
            const trimmedRef = animationRef.trim();
            if (trimmedRef.length > 0) {
                const exactIndex = animations.findIndex((animation) => String(animation && animation.name ? animation.name : '').trim() === trimmedRef);
                if (exactIndex >= 0) return exactIndex;

                const lowerRef = trimmedRef.toLowerCase();
                const insensitiveIndex = animations.findIndex((animation) => String(animation && animation.name ? animation.name : '').trim().toLowerCase() === lowerRef);
                if (insensitiveIndex >= 0) return insensitiveIndex;
            }
        }

        const numericRef = Number(animationRef);
        if (Number.isFinite(numericRef)) {
            return Math.min(Math.max(Math.floor(numericRef), 0), animations.length - 1);
        }

        const numericFallback = Number(fallbackIndex);
        if (Number.isFinite(numericFallback)) {
            return Math.min(Math.max(Math.floor(numericFallback), 0), animations.length - 1);
        }

        return Math.min(Math.max(Number.isFinite(config.activeAnimationIndex) ? Math.floor(config.activeAnimationIndex) : 0, 0), animations.length - 1);
    }

    _touchMaterialLayerAnimationUniforms(material) {
        if (!material) return;
        material.uniformsNeedUpdate = true;
        if (material.customDepthMaterial) material.customDepthMaterial.uniformsNeedUpdate = true;
        if (material.customDistanceMaterial) material.customDistanceMaterial.uniformsNeedUpdate = true;
    }

    _buildTextureLayerAnimationSignature(configs) {
        const safeConfigs = Array.isArray(configs) ? configs : [];
        return safeConfigs.map((config) => (config && typeof config.signature === 'string') ? config.signature : '').join('||');
    }

    _reconcileTextureLayerAnimationRuntime(config, runtime = null, options = {}) {
        if (!config) return null;

        const nextRuntime = runtime || {
            elapsed: 0,
            currentFrame: config.initialFrame,
            signature: '',
            activeAnimationIndex: config.activeAnimationIndex,
            selectedAnimationIndex: config.activeAnimationIndex,
            isPlaying: config.autoPlay === true,
            manualFrame: config.initialFrame,
            useManualFrame: false
        };
        const fallbackSelectionIndex = options.fallbackSelectionIndex;
        const selectedAnimationIndex = this._resolveTextureLayerAnimationIndex(
            config,
            nextRuntime.selectedAnimationIndex,
            fallbackSelectionIndex !== undefined ? fallbackSelectionIndex : config.activeAnimationIndex
        );
        const selectedAnimation = selectedAnimationIndex >= 0 ? config.animations[selectedAnimationIndex] : null;
        const startFrame = this._getTextureLayerAnimationStartFrame(config, selectedAnimationIndex);
        const shouldReset = options.resetPlayback === true || nextRuntime.signature !== config.signature;

        if (shouldReset) {
            nextRuntime.elapsed = 0;
            nextRuntime.currentFrame = startFrame;
            nextRuntime.signature = config.signature;
            nextRuntime.activeAnimationIndex = selectedAnimationIndex;
            nextRuntime.selectedAnimationIndex = selectedAnimationIndex;
            nextRuntime.isPlaying = config.autoPlay === true;
            nextRuntime.manualFrame = startFrame;
            nextRuntime.useManualFrame = false;

            if (options.randomizeStart === true && config.autoPlay === true && selectedAnimation && selectedAnimation.loop) {
                const animationStartFrame = Math.max(0, selectedAnimation.startFrame - 1);
                const animationEndFrame = Math.max(animationStartFrame, selectedAnimation.endFrame - 1);
                const frameCount = Math.max(1, animationEndFrame - animationStartFrame + 1);
                if (frameCount > 1) {
                    const frameOffset = Math.floor(Math.random() * frameCount);
                    const fps = Math.max(0.1, selectedAnimation.fps);
                    nextRuntime.elapsed = frameOffset / fps;
                    nextRuntime.currentFrame = animationStartFrame + frameOffset;
                    nextRuntime.manualFrame = nextRuntime.currentFrame;
                }
            }
        } else {
            const currentFrame = Number(nextRuntime.currentFrame);
            const manualFrame = Number(nextRuntime.manualFrame);
            nextRuntime.signature = config.signature;
            nextRuntime.currentFrame = Number.isFinite(currentFrame)
                ? Math.min(Math.max(Math.floor(currentFrame), 0), Math.max(0, config.totalFrames - 1))
                : startFrame;
            nextRuntime.manualFrame = Number.isFinite(manualFrame)
                ? Math.min(Math.max(Math.floor(manualFrame), 0), Math.max(0, config.totalFrames - 1))
                : nextRuntime.currentFrame;
            nextRuntime.activeAnimationIndex = selectedAnimationIndex;
            nextRuntime.selectedAnimationIndex = selectedAnimationIndex;
            nextRuntime.useManualFrame = nextRuntime.useManualFrame === true;
            nextRuntime.isPlaying = nextRuntime.isPlaying === true && config.enabled && selectedAnimationIndex >= 0;
        }

        return nextRuntime;
    }

    _stepTextureLayerAnimationRuntime(config, runtime, deltaTime) {
        if (!config || !runtime) return 0;

        const safeDeltaTime = Number.isFinite(deltaTime) ? Math.max(0, deltaTime) : 0;
        const selectedAnimationIndex = this._resolveTextureLayerAnimationIndex(
            config,
            runtime.selectedAnimationIndex,
            config.activeAnimationIndex
        );
        const selectedAnimation = selectedAnimationIndex >= 0 ? config.animations[selectedAnimationIndex] : null;
        const startFrame = this._getTextureLayerAnimationStartFrame(config, selectedAnimationIndex);
        runtime.activeAnimationIndex = selectedAnimationIndex;
        runtime.selectedAnimationIndex = selectedAnimationIndex;

        let nextFrame = Number.isFinite(runtime.currentFrame)
            ? Math.min(Math.max(Math.floor(runtime.currentFrame), 0), Math.max(0, config.totalFrames - 1))
            : startFrame;

        if (runtime.useManualFrame === true) {
            nextFrame = Number.isFinite(runtime.manualFrame)
                ? Math.min(Math.max(Math.floor(runtime.manualFrame), 0), Math.max(0, config.totalFrames - 1))
                : nextFrame;
        } else if (config.enabled && selectedAnimation) {
            const animationStartFrame = Math.max(0, selectedAnimation.startFrame - 1);
            const animationEndFrame = Math.max(animationStartFrame, selectedAnimation.endFrame - 1);
            const frameCount = Math.max(1, animationEndFrame - animationStartFrame + 1);
            const fps = Math.max(0.1, selectedAnimation.fps);

            if (runtime.isPlaying) {
                if (frameCount > 1) {
                    runtime.elapsed += safeDeltaTime;
                    const frameStep = Math.floor(runtime.elapsed * fps + 1e-6);
                    let frameOffset = 0;
                    if (selectedAnimation.loop) {
                        frameOffset = frameStep % frameCount;
                    } else {
                        frameOffset = Math.min(frameStep, frameCount - 1);
                        if (frameStep >= frameCount - 1) {
                            runtime.isPlaying = false;
                            runtime.elapsed = (frameCount - 1) / fps;
                        }
                    }
                    nextFrame = animationStartFrame + frameOffset;
                } else {
                    nextFrame = animationStartFrame;
                    if (!selectedAnimation.loop) runtime.isPlaying = false;
                }
            } else {
                nextFrame = Math.min(Math.max(nextFrame, animationStartFrame), animationEndFrame);
            }
        } else if (selectedAnimation) {
            nextFrame = startFrame;
        } else {
            nextFrame = config.initialFrame;
        }

        runtime.currentFrame = nextFrame;
        return nextFrame;
    }

    _getGameObjectMaterialLayerAnimationStore(gameObject) {
        if (!gameObject) return null;
        if (!(gameObject._materialLayerAnimationStore instanceof Map)) {
            gameObject._materialLayerAnimationStore = new Map();
        }
        return gameObject._materialLayerAnimationStore;
    }

    _createMaterialLayerSelectionEntries(count, previousEntries = null) {
        const safeCount = Math.max(0, Math.floor(Number(count) || 0));
        const nextEntries = new Array(safeCount).fill(null);
        if (!Array.isArray(previousEntries)) return nextEntries;

        for (let index = 0; index < Math.min(previousEntries.length, safeCount); index++) {
            const numericValue = Number(previousEntries[index]);
            if (Number.isFinite(numericValue)) nextEntries[index] = Math.floor(numericValue);
        }

        return nextEntries;
    }

    _createMaterialLayerSpriteFlipEntries(count, previousEntries = null) {
        const safeCount = Math.max(0, Math.floor(Number(count) || 0));
        const nextEntries = new Array(safeCount).fill(null);
        if (!Array.isArray(previousEntries)) return nextEntries;

        for (let index = 0; index < Math.min(previousEntries.length, safeCount); index++) {
            const entry = previousEntries[index];
            if (!entry || typeof entry !== 'object') continue;
            nextEntries[index] = {
                flipX: !!entry.flipX,
                flipY: !!entry.flipY
            };
        }

        return nextEntries;
    }

    _resolveGameObjectReference(gameObjectRef) {
        return this.getGameObjectByReference(gameObjectRef);
    }

    _gameObjectUsesMaterial(gameObjectRef, materialRef) {
        const gameObject = this._resolveGameObjectReference(gameObjectRef);
        const material = this._resolveManagedMaterialReference(materialRef) || materialRef;
        if (!gameObject || !gameObject.mesh || !material) return false;

        let usesMaterial = false;
        gameObject.mesh.traverse((node) => {
            if (usesMaterial || !node || (!node.isMesh && !node.isSkinnedMesh) || !node.material) return;
            if (node.userData && node.userData.gameObject && node.userData.gameObject !== gameObject) return;
            const materials = Array.isArray(node.material) ? node.material : [node.material];
            if (materials.includes(material)) usesMaterial = true;
        });
        return usesMaterial;
    }

    setGameObjectMaterialLayerActiveAnimation(gameObjectRef, materialRef, layerIndex, animationRef, options = {}) {
        const gameObject = this._resolveGameObjectReference(gameObjectRef);
        const material = this._resolveManagedMaterialReference(materialRef) || materialRef;
        if (!gameObject || !material || !this._gameObjectUsesMaterial(gameObject, material)) return false;

        const sharedContext = this._getMaterialLayerAnimationContext(material, layerIndex);
        if (!sharedContext || !sharedContext.config || sharedContext.config.enabled !== true) return false;

        const localState = this._ensureGameObjectMaterialLayerAnimationState(gameObject, material, {
            resetPlayback: options.resetPlayback === true,
            forceLayerIndex: sharedContext.layerIndex
        });
        if (!localState || !Array.isArray(localState.runtimeEntries)) return false;

        let runtime = localState.runtimeEntries[sharedContext.layerIndex];
        if (!runtime) {
            const storedSelectionIndex = Array.isArray(localState.selectionEntries)
                ? Number(localState.selectionEntries[sharedContext.layerIndex])
                : NaN;
            runtime = this._reconcileTextureLayerAnimationRuntime(sharedContext.config, null, {
                resetPlayback: true,
                fallbackSelectionIndex: Number.isFinite(storedSelectionIndex)
                    ? Math.floor(storedSelectionIndex)
                    : sharedContext.config.activeAnimationIndex
            });
            localState.runtimeEntries[sharedContext.layerIndex] = runtime;
        }

        const animationIndex = this._resolveTextureLayerAnimationIndex(
            sharedContext.config,
            animationRef,
            runtime.selectedAnimationIndex
        );
        if (animationIndex < 0) return false;

        const startFrame = this._getTextureLayerAnimationStartFrame(sharedContext.config, animationIndex);
        runtime.selectedAnimationIndex = animationIndex;
        runtime.activeAnimationIndex = animationIndex;
        runtime.useManualFrame = false;
        runtime.manualFrame = startFrame;
        if (options.resetPlayback !== false) runtime.elapsed = 0;
        runtime.currentFrame = startFrame;
        runtime.isPlaying = options.play !== false && sharedContext.config.enabled;

        if (!Array.isArray(localState.selectionEntries)) {
            localState.selectionEntries = this._createMaterialLayerSelectionEntries(sharedContext.layerIndex + 1);
        }
        localState.selectionEntries[sharedContext.layerIndex] = animationIndex;
        return true;
    }

    _ensureGameObjectMaterialLayerAnimationState(gameObjectRef, materialRef, options = {}) {
        const gameObject = this._resolveGameObjectReference(gameObjectRef);
        const material = this._resolveManagedMaterialReference(materialRef);
        if (!gameObject || !material || !material.userData || material.userData._hasAnimatedTextureLayers !== true) return null;
        if (!this._gameObjectUsesMaterial(gameObject, material)) return null;

        const configs = Array.isArray(material.userData._layerAnimationConfigs) ? material.userData._layerAnimationConfigs : [];
        const sharedRuntime = Array.isArray(material.userData._layerAnimationRuntime) ? material.userData._layerAnimationRuntime : [];
        if (configs.length === 0 || sharedRuntime.length !== configs.length) {
            this.refreshMaterialLayerAnimationState(material, false);
        }

        const refreshedConfigs = Array.isArray(material.userData._layerAnimationConfigs) ? material.userData._layerAnimationConfigs : [];
        const refreshedSharedRuntime = Array.isArray(material.userData._layerAnimationRuntime) ? material.userData._layerAnimationRuntime : [];
        if (refreshedConfigs.length === 0) return null;

        const store = this._getGameObjectMaterialLayerAnimationStore(gameObject);
        if (!store) return null;

        const signature = this._buildTextureLayerAnimationSignature(refreshedConfigs);
        let localState = store.get(material.uuid);
        const previousSelectionEntries = localState && Array.isArray(localState.selectionEntries)
            ? localState.selectionEntries
            : null;
        const previousSpriteFlipEntries = localState && Array.isArray(localState.spriteFlipEntries)
            ? localState.spriteFlipEntries
            : null;
        const needsReset = options.resetPlayback === true ||
            !localState ||
            localState.signature !== signature ||
            !Array.isArray(localState.runtimeEntries) ||
            localState.runtimeEntries.length !== refreshedConfigs.length;

        if (needsReset) {
            localState = {
                signature,
                runtimeEntries: new Array(refreshedConfigs.length).fill(null),
                selectionEntries: this._createMaterialLayerSelectionEntries(refreshedConfigs.length, previousSelectionEntries),
                spriteFlipEntries: this._createMaterialLayerSpriteFlipEntries(refreshedConfigs.length, previousSpriteFlipEntries)
            };
        } else if (!Array.isArray(localState.selectionEntries) || localState.selectionEntries.length !== refreshedConfigs.length) {
            localState.selectionEntries = this._createMaterialLayerSelectionEntries(refreshedConfigs.length, previousSelectionEntries);
        }
        if (!Array.isArray(localState.spriteFlipEntries) || localState.spriteFlipEntries.length !== refreshedConfigs.length) {
            localState.spriteFlipEntries = this._createMaterialLayerSpriteFlipEntries(refreshedConfigs.length, previousSpriteFlipEntries);
        }

        const forcedLayerIndex = Number(options.forceLayerIndex);
        const hasForcedLayerIndex = Number.isFinite(forcedLayerIndex);
        for (let index = 0; index < refreshedConfigs.length; index++) {
            const config = refreshedConfigs[index];
            const forceLocalForLayer = hasForcedLayerIndex && Math.floor(forcedLayerIndex) === index;
            if (!config || (!forceLocalForLayer && config.syncAnimation !== false) || config.enabled !== true) {
                localState.runtimeEntries[index] = null;
                if (!config || (!forceLocalForLayer && config.syncAnimation !== false)) {
                    localState.selectionEntries[index] = null;
                    localState.spriteFlipEntries[index] = null;
                }
                continue;
            }

            const sharedEntry = refreshedSharedRuntime[index] || null;
            const storedSelectionIndex = Number(localState.selectionEntries[index]);
            const runtime = this._reconcileTextureLayerAnimationRuntime(config, localState.runtimeEntries[index], {
                resetPlayback: needsReset,
                randomizeStart: options.randomizeOnInit !== false && needsReset,
                fallbackSelectionIndex: Number.isFinite(storedSelectionIndex)
                    ? Math.floor(storedSelectionIndex)
                    : (sharedEntry ? sharedEntry.selectedAnimationIndex : config.activeAnimationIndex)
            });
            localState.runtimeEntries[index] = runtime;
            localState.selectionEntries[index] = runtime ? runtime.selectedAnimationIndex : null;
        }

        store.set(material.uuid, localState);
        return localState;
    }

    setGameObjectMaterialLayerSpriteFlip(gameObjectRef, materialRef, layerIndex, flipX = false, flipY = false) {
        const gameObject = this._resolveGameObjectReference(gameObjectRef);
        const material = this._resolveManagedMaterialReference(materialRef) || materialRef;
        if (!gameObject || !material || !this._gameObjectUsesMaterial(gameObject, material)) return false;

        const sharedContext = this._getMaterialLayerAnimationContext(material, layerIndex);
        if (!sharedContext || !sharedContext.layer) return false;

        const localState = this._ensureGameObjectMaterialLayerAnimationState(gameObject, material, {
            forceLayerIndex: sharedContext.layerIndex
        });
        if (!localState) return false;

        if (!Array.isArray(localState.spriteFlipEntries)) {
            localState.spriteFlipEntries = this._createMaterialLayerSpriteFlipEntries(sharedContext.layerIndex + 1);
        }

        localState.spriteFlipEntries[sharedContext.layerIndex] = {
            flipX: !!flipX,
            flipY: !!flipY
        };
        return true;
    }

    _getResolvedMaterialLayerAnimationContext(materialRef, layerIndex, options = {}) {
        const sharedContext = this._getMaterialLayerAnimationContext(materialRef, layerIndex);
        if (!sharedContext) return null;

        const gameObjectRef = options.gameObjectRef !== undefined
            ? options.gameObjectRef
            : (options.targetObject !== undefined ? options.targetObject : options.ownerGameObject);
        const gameObject = this._resolveGameObjectReference(gameObjectRef);
        const forceLocalOverride = options.forceLocalOverride === true;
        if (!gameObject) {
            return {
                ...sharedContext,
                gameObject,
                usesLocalRuntime: false
            };
        }

        if (!this._gameObjectUsesMaterial(gameObject, sharedContext.material)) return null;

        const localState = this._ensureGameObjectMaterialLayerAnimationState(gameObject, sharedContext.material, {
            resetPlayback: options.resetPlayback === true,
            forceLayerIndex: forceLocalOverride ? sharedContext.layerIndex : undefined
        });
        const localRuntime = localState && Array.isArray(localState.runtimeEntries)
            ? localState.runtimeEntries[sharedContext.layerIndex] || null
            : null;
        if (!localRuntime && !forceLocalOverride && sharedContext.config.syncAnimation !== false) {
            return {
                ...sharedContext,
                gameObject,
                usesLocalRuntime: false
            };
        }
        if (!localRuntime) {
            return {
                ...sharedContext,
                gameObject,
                usesLocalRuntime: false
            };
        }

        return {
            ...sharedContext,
            gameObject,
            usesLocalRuntime: true,
            runtime: localRuntime,
            localState
        };
    }

    _resolveNodeSourceMaterial(node, renderMaterial, group = null) {
        if (!node || !node.material) return null;

        if (!Array.isArray(node.material)) {
            return node.material;
        }

        const materialIndex = Number(group && group.materialIndex);
        if (Number.isFinite(materialIndex)) {
            const sourceMaterial = node.material[Math.floor(materialIndex)];
            if (sourceMaterial) return sourceMaterial;
        }

        const directMatch = node.material.find((entry) => entry === renderMaterial);
        if (directMatch) return directMatch;

        const derivedMatch = node.material.find((entry) => entry && (
            entry.customDepthMaterial === renderMaterial ||
            entry.customDistanceMaterial === renderMaterial
        ));
        return derivedMatch || node.material[0] || null;
    }

    _ensureLayerAnimationRenderBinding(node) {
        if (!node) return;
        node.userData = node.userData || {};
        if (node.userData._layerAnimationRenderBindingInstalled) return;

        const previousOnBeforeRender = typeof node.onBeforeRender === 'function' ? node.onBeforeRender : null;
        const previousOnBeforeMaterialDraw = typeof node.onBeforeMaterialDraw === 'function' ? node.onBeforeMaterialDraw : null;
        node.userData._layerAnimationRenderBindingInstalled = true;
        node.userData._layerAnimationPreviousOnBeforeRender = previousOnBeforeRender;
        node.userData._layerAnimationPreviousOnBeforeMaterialDraw = previousOnBeforeMaterialDraw;
        node.onBeforeRender = (renderer, scene, camera, geometry, material, group) => {
            if (previousOnBeforeRender) {
                previousOnBeforeRender.call(node, renderer, scene, camera, geometry, material, group);
            }
        };
        node.onBeforeMaterialDraw = (renderer, scene, camera, geometry, material, group, program) => {
            this._applyGameObjectMaterialLayerAnimationFrameOverrides(node, material, group, renderer, program);
            if (previousOnBeforeMaterialDraw) {
                previousOnBeforeMaterialDraw.call(node, renderer, scene, camera, geometry, material, group, program);
            }
        };
    }

    _assignLayerSpriteFrameUniformBuffer(renderMaterial, spriteFrames, renderer = null, program = null) {
        if (!renderMaterial || !spriteFrames) return;
        renderMaterial.userData = renderMaterial.userData || {};

        if (renderer && renderer.properties && typeof renderer.getContext === 'function') {
            const materialProperties = typeof renderer.properties.get === 'function'
                ? renderer.properties.get(renderMaterial)
                : null;
            const currentProgram = program || (materialProperties && materialProperties.currentProgram);
            if (currentProgram && typeof currentProgram.getUniforms === 'function') {
                const gl = renderer.getContext();
                currentProgram.getUniforms().setValue(gl, 'uLayerSpriteFrames', spriteFrames);
                return;
            }
        }

        const layerShader = renderMaterial.userData._compiledLayerShader;
        if (layerShader && layerShader.uniforms && layerShader.uniforms.uLayerSpriteFrames) {
            layerShader.uniforms.uLayerSpriteFrames.value = spriteFrames;
        }

        renderMaterial.uniformsNeedUpdate = true;
    }

    _assignLayerSpriteFlipUniformBuffer(renderMaterial, spriteFlips, renderer = null, program = null) {
        if (!renderMaterial || !spriteFlips) return;
        renderMaterial.userData = renderMaterial.userData || {};

        if (renderer && renderer.properties && typeof renderer.getContext === 'function') {
            const materialProperties = typeof renderer.properties.get === 'function'
                ? renderer.properties.get(renderMaterial)
                : null;
            const currentProgram = program || (materialProperties && materialProperties.currentProgram);
            if (currentProgram && typeof currentProgram.getUniforms === 'function') {
                const gl = renderer.getContext();
                currentProgram.getUniforms().setValue(gl, 'uLayerSpriteFlips', spriteFlips);
                return;
            }
        }

        const layerShader = renderMaterial.userData._compiledLayerShader;
        if (layerShader && layerShader.uniforms && layerShader.uniforms.uLayerSpriteFlips) {
            layerShader.uniforms.uLayerSpriteFlips.value = spriteFlips;
        }

        renderMaterial.uniformsNeedUpdate = true;
    }

    _getNodeLayerSpriteFrameOverrideBuffer(node, sourceMaterial, sharedSpriteFrames) {
        if (!node || !sourceMaterial || !sharedSpriteFrames) return null;
        node.userData = node.userData || {};
        if (!(node.userData._layerSpriteFrameOverrideBuffers instanceof Map)) {
            node.userData._layerSpriteFrameOverrideBuffers = new Map();
        }

        let overrideBuffer = node.userData._layerSpriteFrameOverrideBuffers.get(sourceMaterial.uuid);
        if (!(overrideBuffer instanceof Float32Array) || overrideBuffer.length !== sharedSpriteFrames.length) {
            overrideBuffer = new Float32Array(sharedSpriteFrames.length);
            node.userData._layerSpriteFrameOverrideBuffers.set(sourceMaterial.uuid, overrideBuffer);
        }
        return overrideBuffer;
    }

    _getNodeLayerSpriteFlipOverrideBuffer(node, sourceMaterial, sharedSpriteFlips) {
        if (!node || !sourceMaterial || !sharedSpriteFlips) return null;
        node.userData = node.userData || {};
        if (!(node.userData._layerSpriteFlipOverrideBuffers instanceof Map)) {
            node.userData._layerSpriteFlipOverrideBuffers = new Map();
        }

        let overrideBuffer = node.userData._layerSpriteFlipOverrideBuffers.get(sourceMaterial.uuid);
        if (!(overrideBuffer instanceof Float32Array) || overrideBuffer.length !== sharedSpriteFlips.length) {
            overrideBuffer = new Float32Array(sharedSpriteFlips.length);
            node.userData._layerSpriteFlipOverrideBuffers.set(sourceMaterial.uuid, overrideBuffer);
        }
        return overrideBuffer;
    }

    _applyGameObjectMaterialLayerAnimationFrameOverrides(node, renderMaterial, group = null, renderer = null, program = null) {
        const gameObject = node && node.userData ? node.userData.gameObject : null;
        if (!gameObject) return;

        const sourceMaterial = this._resolveNodeSourceMaterial(node, renderMaterial, group);
        if (!sourceMaterial || !sourceMaterial.userData || sourceMaterial.userData._hasAnimatedTextureLayers !== true) return;

        const store = this._getGameObjectMaterialLayerAnimationStore(gameObject);
        const localState = store ? store.get(sourceMaterial.uuid) : null;
        const configs = Array.isArray(sourceMaterial.userData._layerAnimationConfigs) ? sourceMaterial.userData._layerAnimationConfigs : [];
        const sharedSpriteFrames = sourceMaterial.userData.layerUniforms && sourceMaterial.userData.layerUniforms.uLayerSpriteFrames
            ? sourceMaterial.userData.layerUniforms.uLayerSpriteFrames.value
            : null;
        const sharedSpriteFlips = sourceMaterial.userData.layerUniforms && sourceMaterial.userData.layerUniforms.uLayerSpriteFlips
            ? sourceMaterial.userData.layerUniforms.uLayerSpriteFlips.value
            : null;
        if (!sharedSpriteFrames || configs.length === 0) return;

        let spriteFramesToApply = sharedSpriteFrames;
        let spriteFlipsToApply = sharedSpriteFlips;
        if (localState && Array.isArray(localState.runtimeEntries)) {
            const overrideBuffer = this._getNodeLayerSpriteFrameOverrideBuffer(node, sourceMaterial, sharedSpriteFrames);
            if (overrideBuffer) {
                overrideBuffer.set(sharedSpriteFrames);
                let hasLocalOverride = false;
                for (let index = 0; index < configs.length; index++) {
                    const runtime = localState.runtimeEntries[index];
                    if (!runtime) continue;
                    overrideBuffer[index] = runtime.currentFrame;
                    hasLocalOverride = true;
                }
                if (hasLocalOverride) {
                    spriteFramesToApply = overrideBuffer;
                }
            }
        }

        if (sharedSpriteFlips && localState && Array.isArray(localState.spriteFlipEntries)) {
            const overrideFlipBuffer = this._getNodeLayerSpriteFlipOverrideBuffer(node, sourceMaterial, sharedSpriteFlips);
            if (overrideFlipBuffer) {
                overrideFlipBuffer.set(sharedSpriteFlips);
                let hasLocalFlipOverride = false;
                for (let index = 0; index < configs.length; index++) {
                    const flipEntry = localState.spriteFlipEntries[index];
                    if (!flipEntry) continue;
                    overrideFlipBuffer[index * 2] = flipEntry.flipX ? 1 : 0;
                    overrideFlipBuffer[index * 2 + 1] = flipEntry.flipY ? 1 : 0;
                    hasLocalFlipOverride = true;
                }
                if (hasLocalFlipOverride) {
                    spriteFlipsToApply = overrideFlipBuffer;
                }
            }
        }

        this._assignLayerSpriteFrameUniformBuffer(renderMaterial, spriteFramesToApply, renderer, program);
        this._assignLayerSpriteFlipUniformBuffer(renderMaterial, spriteFlipsToApply, renderer, program);
    }

    _updateGameObjectMaterialLayerAnimations(deltaTime) {
        const safeDeltaTime = Number.isFinite(deltaTime) ? Math.max(0, deltaTime) : 0;
        if (!Array.isArray(this.gameObjects) || this.gameObjects.length === 0) return;

        const processedPairs = new Set();
        this.gameObjects.forEach((gameObject) => {
            if (!gameObject || !gameObject.mesh) return;

            gameObject.mesh.traverse((node) => {
                if (!node || (!node.isMesh && !node.isSkinnedMesh) || !node.material) return;
                if (node.userData && node.userData.gameObject && node.userData.gameObject !== gameObject) return;

                this._ensureLayerAnimationRenderBinding(node);

                const materials = Array.isArray(node.material) ? node.material : [node.material];
                materials.forEach((material) => {
                    if (!material || !material.userData || material.userData._hasAnimatedTextureLayers !== true) return;

                    const pairKey = `${gameObject.uuid}:${material.uuid}`;
                    if (processedPairs.has(pairKey)) return;
                    processedPairs.add(pairKey);

                    const configs = Array.isArray(material.userData._layerAnimationConfigs) ? material.userData._layerAnimationConfigs : [];
                    const sharedRuntime = Array.isArray(material.userData._layerAnimationRuntime) ? material.userData._layerAnimationRuntime : [];
                    if (configs.length === 0 || sharedRuntime.length !== configs.length) {
                        this.refreshMaterialLayerAnimationState(material, false);
                    }

                    const refreshedConfigs = Array.isArray(material.userData._layerAnimationConfigs) ? material.userData._layerAnimationConfigs : [];
                    const refreshedSharedRuntime = Array.isArray(material.userData._layerAnimationRuntime) ? material.userData._layerAnimationRuntime : [];
                    if (refreshedConfigs.length === 0) return;

                    const store = this._getGameObjectMaterialLayerAnimationStore(gameObject);
                    if (!store) return;

                    const signature = this._buildTextureLayerAnimationSignature(refreshedConfigs);
                    let localState = store.get(material.uuid);
                    const previousSelectionEntries = localState && Array.isArray(localState.selectionEntries)
                        ? localState.selectionEntries
                        : null;
                    const needsReset = !localState ||
                        localState.signature !== signature ||
                        !Array.isArray(localState.runtimeEntries) ||
                        localState.runtimeEntries.length !== refreshedConfigs.length;

                    if (needsReset) {
                        localState = {
                            signature,
                            runtimeEntries: new Array(refreshedConfigs.length).fill(null),
                            selectionEntries: this._createMaterialLayerSelectionEntries(refreshedConfigs.length, previousSelectionEntries)
                        };
                    } else if (!Array.isArray(localState.selectionEntries) || localState.selectionEntries.length !== refreshedConfigs.length) {
                        localState.selectionEntries = this._createMaterialLayerSelectionEntries(refreshedConfigs.length, previousSelectionEntries);
                    }

                    for (let index = 0; index < refreshedConfigs.length; index++) {
                        const config = refreshedConfigs[index];
                        const existingRuntime = localState.runtimeEntries[index] || null;
                        const needsLocalRuntime = !!existingRuntime || (config && config.syncAnimation === false);
                        if (!config || !needsLocalRuntime || config.enabled !== true) {
                            localState.runtimeEntries[index] = null;
                            if (!config || !needsLocalRuntime) {
                                localState.selectionEntries[index] = null;
                            }
                            continue;
                        }

                        const sharedEntry = refreshedSharedRuntime[index] || null;
                        const storedSelectionIndex = Number(localState.selectionEntries[index]);
                        const runtime = this._reconcileTextureLayerAnimationRuntime(config, existingRuntime, {
                            resetPlayback: needsReset,
                            randomizeStart: needsReset,
                            fallbackSelectionIndex: Number.isFinite(storedSelectionIndex)
                                ? Math.floor(storedSelectionIndex)
                                : (sharedEntry ? sharedEntry.selectedAnimationIndex : config.activeAnimationIndex)
                        });
                        this._stepTextureLayerAnimationRuntime(config, runtime, safeDeltaTime);
                        localState.runtimeEntries[index] = runtime;
                        localState.selectionEntries[index] = runtime ? runtime.selectedAnimationIndex : null;
                    }

                    store.set(material.uuid, localState);
                });
            });
        });
    }

    _resolveManagedMaterialReference(materialRef) {
        if (!materialRef) return null;
        if (materialRef.isMaterial === true) return materialRef;
        if (typeof materialRef === 'string') {
            const absolutePath = this.absolutizePath(materialRef);
            return this.materialCache.get(absolutePath) || this.materialCache.get(materialRef) || null;
        }
        return null;
    }

    _normalizeMaterialAssetInput(materialRef) {
        if (materialRef === undefined || materialRef === null) return null;
        let normalized = String(materialRef).trim().replace(/\\/g, '/');
        if (!normalized) return null;

        const basename = normalized.split('/').pop() || normalized;
        const hasExtension = /\.[a-z0-9]+$/i.test(basename);
        if (hasExtension) {
            if (!normalized.toLowerCase().endsWith('.mat')) return null;
        } else {
            normalized += '.mat';
        }

        const isAbsolute = /^[a-zA-Z]:/.test(normalized) || normalized.startsWith('//');
        const hasFolder = normalized.includes('/');
        const isEnginePath = normalized.startsWith('engine/');
        if (!isAbsolute && !hasFolder && !isEnginePath) normalized = 'materials/' + normalized;
        return normalized;
    }

    _collectGameObjectMaterialSlotBindings(gameObjectRef, slotIndex = 0) {
        const gameObject = gameObjectRef || null;
        const safeSlotIndex = Math.max(0, Math.floor(Number(slotIndex) || 0));
        if (!gameObject || !gameObject.mesh || typeof gameObject.mesh.traverse !== 'function') return [];

        if ((!Array.isArray(gameObject.materialSlots) || gameObject.materialSlots.length === 0) && gameObject.mesh) {
            this.discoverMaterialSlots(gameObject, gameObject.mesh);
        }

        const slotNames = Array.isArray(gameObject.materialSlotNames) ? gameObject.materialSlotNames : [];
        const slotCount = Array.isArray(gameObject.materialSlots) ? gameObject.materialSlots.length : 0;
        const bindings = [];

        gameObject.mesh.traverse((node) => {
            if (!node || !node.isMesh || !node.material) return;
            if (node.userData.gameObject && node.userData.gameObject !== gameObject) return;

            const materials = Array.isArray(node.material) ? node.material : [node.material];
            const slotMap = Array.isArray(node.userData.__EDGESlotMap) ? node.userData.__EDGESlotMap : null;

            materials.forEach((material, materialIndex) => {
                let mappedSlotIndex = (slotMap && slotMap[materialIndex] !== undefined) ? slotMap[materialIndex] : -1;
                if (mappedSlotIndex === -1) {
                    const materialName = (material && material.name) ? material.name : 'DefaultMaterial';
                    mappedSlotIndex = slotNames.indexOf(materialName);
                    if (mappedSlotIndex === -1 && slotCount === materials.length) {
                        mappedSlotIndex = materialIndex;
                    } else if (mappedSlotIndex === -1 && materials.length === 1 && safeSlotIndex === 0 && slotCount <= 1) {
                        mappedSlotIndex = 0;
                    }
                }

                if (mappedSlotIndex === safeSlotIndex) {
                    bindings.push({
                        node,
                        materialIndex,
                        isMulti: Array.isArray(node.material),
                        material
                    });
                }
            });
        });

        return bindings;
    }

    _ensureRuntimeEditableSlotMaterial(gameObjectRef, slotIndex = 0) {
        const gameObject = gameObjectRef || null;
        const safeSlotIndex = Math.max(0, Math.floor(Number(slotIndex) || 0));
        if (!gameObject) return null;

        const bindings = this._collectGameObjectMaterialSlotBindings(gameObject, safeSlotIndex);
        if (bindings.length === 0) return null;

        let runtimeMaterial = null;
        for (let i = 0; i < bindings.length; i++) {
            const candidate = bindings[i].material;
            if (
                candidate &&
                candidate.userData &&
                candidate.userData._EDGERuntimeOwner === gameObject.uuid &&
                Number(candidate.userData._EDGERuntimeSlotIndex) === safeSlotIndex
            ) {
                runtimeMaterial = candidate;
                break;
            }
        }

        if (!runtimeMaterial) {
            const sourceMaterial = bindings[0].material;
            if (!sourceMaterial) return null;
            runtimeMaterial = (typeof sourceMaterial.clone === 'function') ? sourceMaterial.clone() : sourceMaterial;
            runtimeMaterial.userData = { ...(runtimeMaterial.userData || {}) };
            runtimeMaterial.userData._EDGERuntimeOwner = gameObject.uuid;
            runtimeMaterial.userData._EDGERuntimeSlotIndex = safeSlotIndex;
            runtimeMaterial.userData._EDGERuntimeSourcePath = Array.isArray(gameObject.materialSlots)
                ? (gameObject.materialSlots[safeSlotIndex] || null)
                : null;

            if (sourceMaterial.customDepthMaterial) {
                runtimeMaterial.customDepthMaterial = (typeof sourceMaterial.customDepthMaterial.clone === 'function')
                    ? sourceMaterial.customDepthMaterial.clone()
                    : sourceMaterial.customDepthMaterial;
            }
            if (sourceMaterial.customDistanceMaterial) {
                runtimeMaterial.customDistanceMaterial = (typeof sourceMaterial.customDistanceMaterial.clone === 'function')
                    ? sourceMaterial.customDistanceMaterial.clone()
                    : sourceMaterial.customDistanceMaterial;
            }

            this.managedMaterials.add(runtimeMaterial);
            this.applyMaterialRenderPriority(runtimeMaterial);
        }

        bindings.forEach((binding) => {
            if (!binding || !binding.node) return;
            if (binding.isMulti) {
                binding.node.material[binding.materialIndex] = runtimeMaterial;
            } else {
                binding.node.material = runtimeMaterial;
            }
            this._ensureMaterialFaceOrientationRenderBinding(binding.node);
            if (runtimeMaterial.customDepthMaterial) binding.node.customDepthMaterial = runtimeMaterial.customDepthMaterial;
            else if (binding.node.customDepthMaterial) delete binding.node.customDepthMaterial;
            if (runtimeMaterial.customDistanceMaterial) binding.node.customDistanceMaterial = runtimeMaterial.customDistanceMaterial;
            else if (binding.node.customDistanceMaterial) delete binding.node.customDistanceMaterial;
        });

        runtimeMaterial.needsUpdate = true;
        return runtimeMaterial;
    }

    async setGameObjectMaterialSlotRuntime(gameObjectRef, slotIndex = 0, materialRef = null) {
        const gameObject = gameObjectRef || null;
        const safeSlotIndex = Math.max(0, Math.floor(Number(slotIndex) || 0));
        if (!gameObject) return false;

        const normalizedPath = this._normalizeMaterialAssetInput(materialRef);
        if (materialRef !== undefined && materialRef !== null && String(materialRef).trim() && !normalizedPath) {
            return false;
        }

        if (!Array.isArray(gameObject.materialSlots)) gameObject.materialSlots = [];
        while (gameObject.materialSlots.length <= safeSlotIndex) gameObject.materialSlots.push(null);
        gameObject.materialSlots[safeSlotIndex] = normalizedPath;
        if (safeSlotIndex === 0) gameObject.materialPath = normalizedPath;

        if (gameObject.mesh) {
            if (!Array.isArray(gameObject.materialSlotNames) || gameObject.materialSlotNames.length === 0) {
                this.discoverMaterialSlots(gameObject, gameObject.mesh);
            }
            await this.applyMaterialsToMesh(gameObject).catch((error) => {
                console.error('[EDGE] Failed to apply runtime material slot:', error);
            });
        }

        return true;
    }

    setGameObjectMaterialSlotColor(gameObjectRef, slotIndex = 0, color = null, options = {}) {
        const gameObject = gameObjectRef || null;
        const safeSlotIndex = Math.max(0, Math.floor(Number(slotIndex) || 0));
        if (!gameObject) return false;

        const influenceRaw = Number(options && options.influence);
        const influence = THREE.MathUtils.clamp(Number.isFinite(influenceRaw) ? influenceRaw : 1, 0, 1);
        const targetColor = new THREE.Color(
            Number(color && color.x) || 0,
            Number(color && color.y) || 0,
            Number(color && color.z) || 0
        );

        const bindings = this._collectGameObjectMaterialSlotBindings(gameObject, safeSlotIndex);
        let changed = false;
        bindings.forEach((binding) => {
            const material = binding && binding.material;
            if (!material || !material.color || typeof material.color.copy !== 'function') return;
            if (influence >= 0.999) {
                material.color.copy(targetColor);
            } else {
                material.color.lerp(targetColor, influence);
            }
            material.needsUpdate = true;
            changed = true;
        });
        if (changed) return true;

        const light = gameObject.mesh || gameObject;
        if (light && light.color && typeof light.color.copy === 'function') {
            if (influence >= 0.999) {
                light.color.copy(targetColor);
            } else {
                light.color.lerp(targetColor, influence);
            }
            return true;
        }

        return false;
    }

    getGameObjectMaterialSlotColor(gameObjectRef, slotIndex = 0) {
        const gameObject = gameObjectRef || null;
        const safeSlotIndex = Math.max(0, Math.floor(Number(slotIndex) || 0));
        if (!gameObject) return { x: 0, y: 0, z: 0 };

        const bindings = this._collectGameObjectMaterialSlotBindings(gameObject, safeSlotIndex);
        for (let i = 0; i < bindings.length; i++) {
            const material = bindings[i] && bindings[i].material;
            if (material && material.color && typeof material.color.r === 'number') {
                return {
                    x: Number(material.color.r) || 0,
                    y: Number(material.color.g) || 0,
                    z: Number(material.color.b) || 0
                };
            }
        }

        const light = gameObject.mesh || gameObject;
        if (light && light.color && typeof light.color.r === 'number') {
            return {
                x: Number(light.color.r) || 0,
                y: Number(light.color.g) || 0,
                z: Number(light.color.b) || 0
            };
        }

        return { x: 0, y: 0, z: 0 };
    }

    _setMaterialRuntimeTextureLayers(material, layerTree) {
        if (!material) return [];
        const tree = normalizeTextureLayerTree(Array.isArray(layerTree) ? layerTree : []);
        const runtimeEntries = flattenTextureLayerTree(tree, {
            includeFolders: false,
            includeLayers: true,
            includeCollapsedChildren: true
        });
        const runtimeFolderEntries = flattenTextureLayerTree(tree, {
            includeFolders: true,
            includeLayers: false,
            includeCollapsedChildren: true
        });
        const runtimePathToIndex = {};
        const runtimeFolderPathToIndex = {};
        runtimeEntries.forEach((entry, index) => {
            runtimePathToIndex[entry.path] = index;
        });
        runtimeFolderEntries.forEach((entry, index) => {
            runtimeFolderPathToIndex[entry.path] = index;
        });

        material.userData = material.userData || {};
        material.userData.textureLayers = tree;
        material.userData._textureLayerTreeInitialized = true;
        material.userData._runtimeTextureLayerEntries = runtimeEntries;
        material.userData._runtimeTextureLayers = runtimeEntries.map((entry) => entry.node);
        material.userData._runtimeLayerPathToIndex = runtimePathToIndex;
        material.userData._runtimeTextureFolderEntries = runtimeFolderEntries;
        material.userData._runtimeTextureFolders = runtimeFolderEntries.map((entry) => entry.node);
        material.userData._runtimeFolderPathToIndex = runtimeFolderPathToIndex;
        return runtimeEntries;
    }

    _getRuntimeTextureLayerEntries(material) {
        if (!material || !material.userData) return [];
        if (Array.isArray(material.userData._runtimeTextureLayerEntries)) {
            return material.userData._runtimeTextureLayerEntries;
        }
        return this._setMaterialRuntimeTextureLayers(material, material.userData.textureLayers || []);
    }

    _getRuntimeTextureLayers(material) {
        return this._getRuntimeTextureLayerEntries(material).map((entry) => entry.node);
    }

    _getRuntimeTextureFolderEntries(material) {
        if (!material || !material.userData) return [];
        if (Array.isArray(material.userData._runtimeTextureFolderEntries)) {
            return material.userData._runtimeTextureFolderEntries;
        }
        this._setMaterialRuntimeTextureLayers(material, material.userData.textureLayers || []);
        return Array.isArray(material.userData._runtimeTextureFolderEntries) ? material.userData._runtimeTextureFolderEntries : [];
    }

    _resolveRuntimeTextureLayerIndex(material, layerRef) {
        if (!material || !material.userData) return -1;
        const runtimeEntries = this._getRuntimeTextureLayerEntries(material);
        if (runtimeEntries.length === 0) return -1;

        const numericRef = Number(layerRef);
        // Important: path refs like "1" or "0/2" come from the layer tree UI as strings.
        // Treat only non-string refs as numeric indexes; string refs must resolve by path.
        if (typeof layerRef !== 'string' && Number.isFinite(numericRef)) {
            const layerIndex = Math.floor(numericRef);
            if (layerIndex >= 0 && layerIndex < runtimeEntries.length) return layerIndex;
        }

        const pathRef = textureLayerPathToString(layerRef);
        if (!pathRef) return -1;

        const map = material.userData._runtimeLayerPathToIndex || {};
        if (Object.prototype.hasOwnProperty.call(map, pathRef)) {
            const mapped = Number(map[pathRef]);
            if (Number.isFinite(mapped)) return mapped;
        }

        const fallbackIndex = runtimeEntries.findIndex((entry) => entry.path === pathRef);
        return fallbackIndex >= 0 ? fallbackIndex : -1;
    }

    _resolveRuntimeTextureFolderIndex(material, layerRef) {
        if (!material || !material.userData) return -1;
        const runtimeEntries = this._getRuntimeTextureFolderEntries(material);
        if (runtimeEntries.length === 0) return -1;

        const numericRef = Number(layerRef);
        // Important: path refs like "1" or "0/2" come from the layer tree UI as strings.
        // Treat only non-string refs as numeric indexes; string refs must resolve by path.
        if (typeof layerRef !== 'string' && Number.isFinite(numericRef)) {
            const layerIndex = Math.floor(numericRef);
            if (layerIndex >= 0 && layerIndex < runtimeEntries.length) return layerIndex;
        }

        const pathRef = textureLayerPathToString(layerRef);
        if (!pathRef) return -1;

        const map = material.userData._runtimeFolderPathToIndex || {};
        if (Object.prototype.hasOwnProperty.call(map, pathRef)) {
            const mapped = Number(map[pathRef]);
            if (Number.isFinite(mapped)) return mapped;
        }

        const fallbackIndex = runtimeEntries.findIndex((entry) => entry.path === pathRef);
        return fallbackIndex >= 0 ? fallbackIndex : -1;
    }

    getMaterialTextureLayerRuntimeIndex(materialRef, layerRef) {
        const material = this._resolveManagedMaterialReference(materialRef);
        if (!material) return -1;
        return this._resolveRuntimeTextureLayerIndex(material, layerRef);
    }

    getMaterialTextureFolderRuntimeIndex(materialRef, layerRef) {
        const material = this._resolveManagedMaterialReference(materialRef);
        if (!material) return -1;
        return this._resolveRuntimeTextureFolderIndex(material, layerRef);
    }

    getMaterialVertexColorAttributeOptions(materialRef) {
        const material = this._resolveManagedMaterialReference(materialRef) || materialRef;
        const optionMap = new Map();
        const normalizeName = (value) => {
            const raw = typeof value === 'string' ? value.trim() : '';
            if (!raw) return '';
            return /^[A-Za-z_][A-Za-z0-9_]*$/.test(raw) ? raw : '';
        };
        const buildLabel = (name, itemSize = 3) => {
            if (name === 'color') return itemSize === 4 ? 'Vertex Color 0 (RGBA)' : 'Vertex Color 0';
            const match = /^color_(\d+)$/i.exec(name);
            if (match) {
                const index = Number(match[1]);
                return itemSize === 4 ? `Vertex Color ${index} (RGBA)` : `Vertex Color ${index}`;
            }
            return itemSize === 4 ? `${name} (RGBA)` : name;
        };
        const registerOption = (name, itemSize = 3) => {
            const normalizedName = normalizeName(name);
            if (!normalizedName) return;
            const lowerName = normalizedName.toLowerCase();
            if (lowerName !== 'color' && !lowerName.startsWith('color_')) return;
            if (!Number.isFinite(Number(itemSize)) || Number(itemSize) < 3 || Number(itemSize) > 4) return;
            const existing = optionMap.get(normalizedName);
            const safeItemSize = Math.max(3, Math.min(4, Math.floor(Number(itemSize) || 3)));
            if (!existing || safeItemSize > existing.itemSize) {
                optionMap.set(normalizedName, {
                    name: normalizedName,
                    itemSize: safeItemSize,
                    label: buildLabel(normalizedName, safeItemSize)
                });
            }
        };
        const visitLayerNodes = (nodes) => {
            if (!Array.isArray(nodes)) return;
            nodes.forEach((node) => {
                if (!node || typeof node !== 'object') return;
                if (Number(node.sourceType) === 2) {
                    registerOption(node.vertexColorAttribute || 'color', 4);
                }
                if (Array.isArray(node.children)) visitLayerNodes(node.children);
            });
        };

        if (material && material.userData && Array.isArray(material.userData.textureLayers)) {
            visitLayerNodes(material.userData.textureLayers);
        }

        if (this.scene && material) {
            this.scene.traverse((node) => {
                if (!node || (!node.isMesh && !node.isSkinnedMesh) || !node.material || !node.geometry || !node.geometry.attributes) return;
                const mats = Array.isArray(node.material) ? node.material : [node.material];
                if (!mats.includes(material)) return;
                const attributes = node.geometry.attributes;
                Object.keys(attributes).forEach((key) => {
                    const attribute = attributes[key];
                    registerOption(key, attribute && attribute.itemSize);
                });
            });
        }

        if (!optionMap.has('color')) {
            optionMap.set('color', { name: 'color', itemSize: 3, label: 'Vertex Color 0' });
        }

        const sortKey = (entry) => {
            if (entry.name === 'color') return [0, 0, entry.name];
            const match = /^color_(\d+)$/i.exec(entry.name);
            if (match) return [0, Number(match[1]), entry.name];
            return [1, 0, entry.name];
        };

        return Array.from(optionMap.values()).sort((a, b) => {
            const keyA = sortKey(a);
            const keyB = sortKey(b);
            if (keyA[0] !== keyB[0]) return keyA[0] - keyB[0];
            if (keyA[1] !== keyB[1]) return keyA[1] - keyB[1];
            return String(keyA[2]).localeCompare(String(keyB[2]));
        });
    }

    _getMaterialLayerAnimationContext(materialRef, layerIndex) {
        const material = this._resolveManagedMaterialReference(materialRef);
        if (!material || !material.userData) return null;

        const layers = this._getRuntimeTextureLayers(material);
        const resolvedLayerIndex = this._resolveRuntimeTextureLayerIndex(material, layerIndex);
        if (resolvedLayerIndex < 0 || resolvedLayerIndex >= layers.length) return null;

        const configs = Array.isArray(material.userData._layerAnimationConfigs) ? material.userData._layerAnimationConfigs : null;
        const runtimeEntries = Array.isArray(material.userData._layerAnimationRuntime) ? material.userData._layerAnimationRuntime : null;
        const needsRefresh = !configs || !runtimeEntries || configs.length !== layers.length || runtimeEntries.length !== layers.length;
        if (needsRefresh) this.refreshMaterialLayerAnimationState(material, false);

        const refreshedConfigs = Array.isArray(material.userData._layerAnimationConfigs) ? material.userData._layerAnimationConfigs : [];
        const refreshedRuntime = Array.isArray(material.userData._layerAnimationRuntime) ? material.userData._layerAnimationRuntime : [];
        const config = refreshedConfigs[resolvedLayerIndex] || null;
        const runtime = refreshedRuntime[resolvedLayerIndex] || null;
        if (!config || !runtime) return null;

        return {
            material,
            layer: layers[resolvedLayerIndex],
            layerIndex: resolvedLayerIndex,
            config,
            runtime
        };
    }

    _setMaterialLayerAnimationFrameValue(material, layerIndex, frame) {
        const spriteFrames = material && material.userData && material.userData.layerUniforms && material.userData.layerUniforms.uLayerSpriteFrames
            ? material.userData.layerUniforms.uLayerSpriteFrames.value
            : null;
        if (spriteFrames && layerIndex >= 0 && layerIndex < spriteFrames.length) {
            spriteFrames[layerIndex] = frame;
        }
        this._touchMaterialLayerAnimationUniforms(material);
    }

    _sanitizeTextureLayerMotion(layer) {
        const mappingType = Number(layer && layer.mappingType);
        const speedXValue = Number(layer && layer.moveSpeedX);
        const speedYValue = Number(layer && layer.moveSpeedY);
        const rotationValue = Number(layer && layer.moveRotation);
        const speedX = Number.isFinite(speedXValue) ? speedXValue : 0;
        const speedY = Number.isFinite(speedYValue) ? speedYValue : 0;
        const rotationDegrees = Number.isFinite(rotationValue) ? rotationValue : 0;
        return {
            supportsTextureMotion: !Number.isFinite(mappingType) || mappingType < 2,
            enabled: !!(layer && layer.moveTexture),
            speedX,
            speedY,
            rotationDegrees,
            rotationRadians: (rotationDegrees * Math.PI) / 180.0
        };
    }

    _getMaterialLayerMotionContext(materialRef, layerIndex) {
        const material = this._resolveManagedMaterialReference(materialRef);
        if (!material || !material.userData) return null;

        const layers = this._getRuntimeTextureLayers(material);
        const resolvedLayerIndex = this._resolveRuntimeTextureLayerIndex(material, layerIndex);
        if (resolvedLayerIndex < 0 || resolvedLayerIndex >= layers.length) return null;

        const configs = Array.isArray(material.userData._layerMotionConfigs) ? material.userData._layerMotionConfigs : null;
        const runtimeEntries = Array.isArray(material.userData._layerMotionRuntime) ? material.userData._layerMotionRuntime : null;
        const needsRefresh = !configs || !runtimeEntries || configs.length !== layers.length || runtimeEntries.length !== layers.length;
        if (needsRefresh) this.refreshMaterialLayerMotionState(material, false);

        const refreshedConfigs = Array.isArray(material.userData._layerMotionConfigs) ? material.userData._layerMotionConfigs : [];
        const refreshedRuntime = Array.isArray(material.userData._layerMotionRuntime) ? material.userData._layerMotionRuntime : [];
        const config = refreshedConfigs[resolvedLayerIndex] || null;
        const runtime = refreshedRuntime[resolvedLayerIndex] || null;
        if (!config || !runtime) return null;

        return {
            material,
            layer: layers[resolvedLayerIndex],
            layerIndex: resolvedLayerIndex,
            config,
            runtime
        };
    }

    refreshMaterialLayerMotionState(material, syncFromLayer = false) {
        if (!material || !material.userData) return;

        const layers = this._getRuntimeTextureLayers(material);
        const layerUniforms = material.userData.layerUniforms;
        if (!layerUniforms || !layerUniforms.uLayerUvMotionEnabled || !layerUniforms.uLayerUvScrollSpeeds || !layerUniforms.uLayerUvRotationSpeeds) {
            material.userData._layerMotionConfigs = [];
            material.userData._layerMotionRuntime = [];
            return;
        }

        const motionEnabled = layerUniforms.uLayerUvMotionEnabled.value;
        const scrollSpeeds = layerUniforms.uLayerUvScrollSpeeds.value;
        const rotationSpeeds = layerUniforms.uLayerUvRotationSpeeds.value;
        const previousRuntime = Array.isArray(material.userData._layerMotionRuntime) ? material.userData._layerMotionRuntime : [];
        const motionConfigs = [];
        const motionRuntime = [];

        for (let i = 0; i < layers.length; i++) {
            const config = this._sanitizeTextureLayerMotion(layers[i]);
            const existingRuntime = previousRuntime[i] || null;
            const runtime = (!existingRuntime || syncFromLayer)
                ? {
                    enabled: config.enabled,
                    speedX: config.speedX,
                    speedY: config.speedY,
                    rotationDegrees: config.rotationDegrees
                }
                : {
                    enabled: existingRuntime.enabled !== undefined ? !!existingRuntime.enabled : config.enabled,
                    speedX: Number.isFinite(Number(existingRuntime.speedX)) ? Number(existingRuntime.speedX) : config.speedX,
                    speedY: Number.isFinite(Number(existingRuntime.speedY)) ? Number(existingRuntime.speedY) : config.speedY,
                    rotationDegrees: Number.isFinite(Number(existingRuntime.rotationDegrees)) ? Number(existingRuntime.rotationDegrees) : config.rotationDegrees
                };

            motionConfigs.push(config);
            motionRuntime.push(runtime);
            motionEnabled[i] = runtime.enabled ? 1 : 0;
            scrollSpeeds[i * 2] = runtime.speedX;
            scrollSpeeds[i * 2 + 1] = runtime.speedY;
            rotationSpeeds[i] = (runtime.rotationDegrees * Math.PI) / 180.0;
        }

        material.userData._layerMotionConfigs = motionConfigs;
        material.userData._layerMotionRuntime = motionRuntime;
        this._touchMaterialLayerAnimationUniforms(material);
    }

    getMaterialLayerTextureMotionState(materialRef, layerIndex) {
        const context = this._getMaterialLayerMotionContext(materialRef, layerIndex);
        if (!context) return null;

        return {
            enabled: context.runtime.enabled === true,
            moveTexture: context.runtime.enabled === true,
            supportsTextureMotion: context.config.supportsTextureMotion,
            speedX: context.runtime.speedX,
            speedY: context.runtime.speedY,
            rotation: context.runtime.rotationDegrees,
            rotationDegrees: context.runtime.rotationDegrees,
            defaultEnabled: context.config.enabled,
            defaultSpeedX: context.config.speedX,
            defaultSpeedY: context.config.speedY,
            defaultRotation: context.config.rotationDegrees
        };
    }

    setMaterialLayerTextureMotion(materialRef, layerIndex, motion = {}, options = {}) {
        const context = this._getMaterialLayerMotionContext(materialRef, layerIndex);
        if (!context) return false;

        const hasEnabled = motion.enabled !== undefined || motion.moveTexture !== undefined;
        const hasSpeedX = motion.speedX !== undefined || motion.x !== undefined || motion.moveSpeedX !== undefined;
        const hasSpeedY = motion.speedY !== undefined || motion.y !== undefined || motion.moveSpeedY !== undefined;
        const hasRotation = motion.rotation !== undefined || motion.rotationDegrees !== undefined || motion.moveRotation !== undefined;

        if (hasEnabled) {
            context.runtime.enabled = motion.enabled !== undefined ? !!motion.enabled : !!motion.moveTexture;
        }
        if (hasSpeedX) {
            const speedXValue = Number(motion.speedX !== undefined ? motion.speedX : (motion.x !== undefined ? motion.x : motion.moveSpeedX));
            context.runtime.speedX = Number.isFinite(speedXValue) ? speedXValue : 0;
        }
        if (hasSpeedY) {
            const speedYValue = Number(motion.speedY !== undefined ? motion.speedY : (motion.y !== undefined ? motion.y : motion.moveSpeedY));
            context.runtime.speedY = Number.isFinite(speedYValue) ? speedYValue : 0;
        }
        if (hasRotation) {
            const rotationValue = Number(motion.rotationDegrees !== undefined ? motion.rotationDegrees : (motion.rotation !== undefined ? motion.rotation : motion.moveRotation));
            context.runtime.rotationDegrees = Number.isFinite(rotationValue) ? rotationValue : 0;
        }

        if (options.persist === true) {
            context.layer.moveTexture = context.runtime.enabled;
            context.layer.moveSpeedX = context.runtime.speedX;
            context.layer.moveSpeedY = context.runtime.speedY;
            context.layer.moveRotation = context.runtime.rotationDegrees;
            context.material._unsaved = true;
        }

        const motionEnabled = context.material.userData.layerUniforms.uLayerUvMotionEnabled.value;
        const scrollSpeeds = context.material.userData.layerUniforms.uLayerUvScrollSpeeds.value;
        const rotationSpeeds = context.material.userData.layerUniforms.uLayerUvRotationSpeeds.value;
        const runtimeLayerIndex = context.layerIndex;
        motionEnabled[runtimeLayerIndex] = context.runtime.enabled ? 1 : 0;
        scrollSpeeds[runtimeLayerIndex * 2] = context.runtime.speedX;
        scrollSpeeds[runtimeLayerIndex * 2 + 1] = context.runtime.speedY;
        rotationSpeeds[runtimeLayerIndex] = (context.runtime.rotationDegrees * Math.PI) / 180.0;
        this._touchMaterialLayerAnimationUniforms(context.material);
        return true;
    }

    getMaterialLayerAnimationState(materialRef, layerIndex, options = {}) {
        const context = this._getResolvedMaterialLayerAnimationContext(materialRef, layerIndex, options);
        if (!context) return null;

        const selectedAnimationIndex = this._resolveTextureLayerAnimationIndex(
            context.config,
            context.runtime.selectedAnimationIndex,
            context.config.activeAnimationIndex
        );
        const selectedAnimation = selectedAnimationIndex >= 0 ? context.config.animations[selectedAnimationIndex] : null;
        const currentFrameZeroBased = Number.isFinite(context.runtime.currentFrame)
            ? Math.min(Math.max(Math.floor(context.runtime.currentFrame), 0), Math.max(0, context.config.totalFrames - 1))
            : this._getTextureLayerAnimationStartFrame(context.config, selectedAnimationIndex);

        return {
            enabled: context.config.enabled,
            supportsSpriteAnimation: context.config.supportsSpriteAnimation,
            animateTexture: context.config.animateTexture,
            syncAnimation: context.config.syncAnimation,
            columns: context.config.columns,
            rows: context.config.rows,
            totalFrames: context.config.totalFrames,
            defaultAnimationIndex: context.config.activeAnimationIndex,
            selectedAnimationIndex,
            selectedAnimationName: selectedAnimation ? selectedAnimation.name : null,
            currentFrame: currentFrameZeroBased + 1,
            currentFrameZeroBased,
            isPlaying: context.runtime.isPlaying === true && context.config.enabled,
            usesLocalRuntime: context.usesLocalRuntime === true,
            hasManualFrameOverride: context.runtime.useManualFrame === true,
            animations: context.config.animations.map((animation, index) => ({
                index,
                name: animation.name,
                startFrame: animation.startFrame,
                endFrame: animation.endFrame,
                fps: animation.fps,
                loop: animation.loop
            }))
        };
    }

    getMaterialLayerSpriteFlipState(materialRef, layerIndex, options = {}) {
        const context = this._getResolvedMaterialLayerAnimationContext(materialRef, layerIndex, options);
        if (!context) return null;

        const localFlipEntry = context.localState && Array.isArray(context.localState.spriteFlipEntries)
            ? context.localState.spriteFlipEntries[context.layerIndex] || null
            : null;

        return {
            flipX: localFlipEntry ? !!localFlipEntry.flipX : !!(context.layer && context.layer.flipX),
            flipY: localFlipEntry ? !!localFlipEntry.flipY : !!(context.layer && context.layer.flipY),
            usesLocalOverride: !!localFlipEntry,
            usesLocalRuntime: context.usesLocalRuntime === true
        };
    }

    setMaterialLayerActiveAnimation(materialRef, layerIndex, animationRef, options = {}) {
        const context = this._getResolvedMaterialLayerAnimationContext(materialRef, layerIndex, options);
        if (!context) return false;

        const animationIndex = this._resolveTextureLayerAnimationIndex(
            context.config,
            animationRef,
            context.runtime.selectedAnimationIndex
        );
        if (animationIndex < 0) return false;

        let targetMaterial = context.material;
        let targetLayer = context.layer;

        if (options.persistSelection === true && context.usesLocalRuntime !== true) {
            targetLayer.activeAnimationIndex = animationIndex;
            targetMaterial._unsaved = true;
            this.refreshMaterialLayerAnimationState(targetMaterial, true);
        }

        const refreshedContext = this._getResolvedMaterialLayerAnimationContext(targetMaterial, layerIndex, options);
        if (!refreshedContext) return false;

        const startFrame = this._getTextureLayerAnimationStartFrame(refreshedContext.config, animationIndex);
        refreshedContext.runtime.selectedAnimationIndex = animationIndex;
        refreshedContext.runtime.activeAnimationIndex = animationIndex;
        refreshedContext.runtime.useManualFrame = false;
        refreshedContext.runtime.manualFrame = startFrame;
        if (options.resetPlayback !== false) {
            refreshedContext.runtime.elapsed = 0;
        }
        refreshedContext.runtime.currentFrame = startFrame;
        refreshedContext.runtime.isPlaying = options.play !== false && refreshedContext.config.enabled;
        if (refreshedContext.usesLocalRuntime === true && refreshedContext.localState && Array.isArray(refreshedContext.localState.selectionEntries)) {
            refreshedContext.localState.selectionEntries[refreshedContext.layerIndex] = animationIndex;
        }
        if (refreshedContext.usesLocalRuntime !== true) {
            this._setMaterialLayerAnimationFrameValue(refreshedContext.material, refreshedContext.layerIndex, startFrame);
        }
        return true;
    }

    setMaterialLayerAnimationPlaying(materialRef, layerIndex, isPlaying = true, options = {}) {
        if (options.animationRef !== undefined) {
            return this.setMaterialLayerActiveAnimation(materialRef, layerIndex, options.animationRef, {
                play: isPlaying,
                resetPlayback: options.restart !== false,
                persistSelection: options.persistSelection === true,
                forceLocalOverride: options.forceLocalOverride === true,
                gameObjectRef: options.gameObjectRef,
                targetObject: options.targetObject,
                ownerGameObject: options.ownerGameObject
            });
        }

        const context = this._getResolvedMaterialLayerAnimationContext(materialRef, layerIndex, options);
        if (!context) return false;

        const animationIndex = this._resolveTextureLayerAnimationIndex(
            context.config,
            context.runtime.selectedAnimationIndex,
            context.config.activeAnimationIndex
        );
        if (animationIndex < 0) return false;

        const startFrame = this._getTextureLayerAnimationStartFrame(context.config, animationIndex);
        context.runtime.selectedAnimationIndex = animationIndex;
        context.runtime.activeAnimationIndex = animationIndex;

        if (isPlaying) {
            context.runtime.useManualFrame = false;
            context.runtime.manualFrame = startFrame;
            if (options.restart === true) {
                context.runtime.elapsed = 0;
                context.runtime.currentFrame = startFrame;
            }
            context.runtime.isPlaying = context.config.enabled;
        } else {
            context.runtime.isPlaying = false;
            if (options.resetToStart === true) {
                context.runtime.elapsed = 0;
                context.runtime.useManualFrame = false;
                context.runtime.manualFrame = startFrame;
                context.runtime.currentFrame = startFrame;
            }
        }

        if (context.usesLocalRuntime === true && context.localState && Array.isArray(context.localState.selectionEntries)) {
            context.localState.selectionEntries[context.layerIndex] = animationIndex;
        }
        if (context.usesLocalRuntime !== true) {
            this._setMaterialLayerAnimationFrameValue(context.material, context.layerIndex, context.runtime.currentFrame);
        }
        return true;
    }

    setMaterialLayerAnimationFrame(materialRef, layerIndex, frame, options = {}) {
        const context = this._getResolvedMaterialLayerAnimationContext(materialRef, layerIndex, options);
        if (!context) return false;

        const totalFrames = Math.max(1, context.config.totalFrames);
        const clampedFrame = options.zeroBased === true
            ? Math.min(Math.max(Math.floor(Number(frame) || 0), 0), totalFrames - 1)
            : Math.max(0, this._clampTextureLayerFrame(frame, totalFrames, 1) - 1);

        context.runtime.useManualFrame = true;
        context.runtime.manualFrame = clampedFrame;
        context.runtime.currentFrame = clampedFrame;
        if (options.pause !== false) {
            context.runtime.isPlaying = false;
        }
        if (options.resetElapsed !== false) {
            context.runtime.elapsed = 0;
        }

        if (context.usesLocalRuntime !== true) {
            this._setMaterialLayerAnimationFrameValue(context.material, context.layerIndex, clampedFrame);
        }
        return true;
    }

    refreshMaterialLayerAnimationState(material, resetPlayback = false) {
        if (!material || !material.userData) return;

        const layers = this._getRuntimeTextureLayers(material);
        const layerUniforms = material.userData.layerUniforms;
        if (!layerUniforms || !layerUniforms.uLayerSpriteEnabled || !layerUniforms.uLayerSpriteGrids || !layerUniforms.uLayerSpriteFrames) {
            material.userData._layerAnimationConfigs = [];
            material.userData._layerAnimationRuntime = [];
            material.userData._hasAnimatedTextureLayers = false;
            material.userData._hasLocalAnimatedTextureLayers = false;
            return;
        }

        const spriteEnabled = layerUniforms.uLayerSpriteEnabled.value;
        const spriteGrids = layerUniforms.uLayerSpriteGrids.value;
        const spriteFlips = layerUniforms.uLayerSpriteFlips ? layerUniforms.uLayerSpriteFlips.value : null;
        const spriteFrames = layerUniforms.uLayerSpriteFrames.value;
        const runtimeEntries = Array.isArray(material.userData._layerAnimationRuntime) ? material.userData._layerAnimationRuntime : [];
        const animationConfigs = [];
        let hasAnimatedTextureLayers = false;
        let hasLocalAnimatedTextureLayers = false;

        for (let i = 0; i < layers.length; i++) {
            const config = this._sanitizeTextureLayerAnimation(layers[i]);
            animationConfigs.push(config);
            spriteEnabled[i] = config.enabled ? 1 : 0;
            spriteGrids[i * 2] = config.columns;
            spriteGrids[i * 2 + 1] = config.rows;
            if (spriteFlips) {
                spriteFlips[i * 2] = layers[i] && layers[i].flipX ? 1 : 0;
                spriteFlips[i * 2 + 1] = layers[i] && layers[i].flipY ? 1 : 0;
            }

            const runtime = this._reconcileTextureLayerAnimationRuntime(config, runtimeEntries[i], {
                resetPlayback
            });

            spriteFrames[i] = runtime.useManualFrame ? runtime.manualFrame : runtime.currentFrame;
            runtimeEntries[i] = runtime;
            if (config.enabled) hasAnimatedTextureLayers = true;
            if (config.enabled && config.syncAnimation === false) hasLocalAnimatedTextureLayers = true;
        }

        runtimeEntries.length = layers.length;
        material.userData._layerAnimationConfigs = animationConfigs;
        material.userData._layerAnimationRuntime = runtimeEntries;
        material.userData._hasAnimatedTextureLayers = hasAnimatedTextureLayers;
        material.userData._hasLocalAnimatedTextureLayers = hasLocalAnimatedTextureLayers;
        this._touchMaterialLayerAnimationUniforms(material);
    }

    _updateManagedMaterialLayerAnimations(deltaTime) {
        const safeDeltaTime = Number.isFinite(deltaTime) ? Math.max(0, deltaTime) : 0;
        if (!this.managedMaterials || this.managedMaterials.size === 0) return;

        this.managedMaterials.forEach((material) => {
            if (!material || !material.userData || material.userData._hasAnimatedTextureLayers !== true) return;

            const layerUniforms = material.userData.layerUniforms;
            const animationConfigs = Array.isArray(material.userData._layerAnimationConfigs) ? material.userData._layerAnimationConfigs : [];
            const runtimeEntries = Array.isArray(material.userData._layerAnimationRuntime) ? material.userData._layerAnimationRuntime : [];
            if (!layerUniforms || !layerUniforms.uLayerSpriteFrames || animationConfigs.length === 0 || runtimeEntries.length !== animationConfigs.length) {
                this.refreshMaterialLayerAnimationState(material, true);
            }

            const spriteFrames = material.userData.layerUniforms && material.userData.layerUniforms.uLayerSpriteFrames
                ? material.userData.layerUniforms.uLayerSpriteFrames.value
                : null;
            const refreshedConfigs = Array.isArray(material.userData._layerAnimationConfigs) ? material.userData._layerAnimationConfigs : [];
            const refreshedRuntime = Array.isArray(material.userData._layerAnimationRuntime) ? material.userData._layerAnimationRuntime : [];
            if (!spriteFrames || refreshedConfigs.length === 0) return;

            let uniformsChanged = false;

            for (let i = 0; i < refreshedConfigs.length; i++) {
                const config = refreshedConfigs[i];
                const runtime = this._reconcileTextureLayerAnimationRuntime(config, refreshedRuntime[i], {
                    resetPlayback: false
                });
                const nextFrame = this._stepTextureLayerAnimationRuntime(config, runtime, safeDeltaTime);

                if (spriteFrames[i] !== nextFrame) {
                    spriteFrames[i] = nextFrame;
                    uniformsChanged = true;
                }

                runtime.currentFrame = nextFrame;
                refreshedRuntime[i] = runtime;
            }

            if (uniformsChanged) {
                this._touchMaterialLayerAnimationUniforms(material);
            }
        });
    }

    _applyLayeredTextures(material, layers, allowLayerInjection = true, loadTextureFn = null) {
        if (!material) return;

        const prevLayerCount = material.userData && material.userData._layerCount;
        const prevDepthMat = material.customDepthMaterial;
        const prevDistanceMat = material.customDistanceMaterial;
        material.userData = material.userData || {};
        const layerTextureCache = material.userData._layerTextureCache instanceof Map
            ? material.userData._layerTextureCache
            : new Map();
        material.userData._layerTextureCache = layerTextureCache;
        let layerTextureRefreshQueued = false;
        const queueLayerTextureRefresh = () => {
            if (layerTextureRefreshQueued) return;
            layerTextureRefreshQueued = true;
            const runRefresh = () => {
                layerTextureRefreshQueued = false;
                material.uniformsNeedUpdate = true;
                material.needsUpdate = true;
                // Editor can be interaction-driven; force a render pass after async texture upload.
                if (this.isEditorMode) this.updateLighting();
            };
            if (typeof queueMicrotask === 'function') queueMicrotask(runRefresh);
            else setTimeout(runRefresh, 0);
        };
        const usingExternalLayerLoader = typeof loadTextureFn === 'function';

        const loadTexture = loadTextureFn || ((path, options = null) => {
            const normalizedPath = String(path || '').replace(/\\/g, '/').trim();
            if (!normalizedPath) return null;
            // Legacy placeholder path used in old texture-layer defaults.
            if (normalizedPath === 'engine/editor/icons/file-icon.png' || normalizedPath === '/engine/editor/icons/file-icon.png') return null;

            const absPath = this.absolutizePath(normalizedPath);
            const asNormalMap = !!(options && options.asNormalMap === true);
            const cacheKey = `${absPath}|${asNormalMap ? 'normal' : 'color'}`;
            if (layerTextureCache.has(cacheKey)) return layerTextureCache.get(cacheKey);

            let tex = null;
            tex = this.loadManagedTextureAsset(normalizedPath, {
                flipY: false,
                repeatWrapping: true,
                onLoad: () => {
                    if (tex) tex.needsUpdate = true;
                    queueLayerTextureRefresh();
                }
            });
            if (asNormalMap) {
                if ('colorSpace' in tex) tex.colorSpace = THREE.NoColorSpace;
                if ('encoding' in tex && THREE.LinearEncoding !== undefined) tex.encoding = THREE.LinearEncoding;
            } else {
                if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
                if ('encoding' in tex) tex.encoding = THREE.sRGBEncoding;
            }
            layerTextureCache.set(cacheKey, tex);
            return tex;
        });

        const sourceLayerTree = Array.isArray(layers) ? layers : [];
        const runtimeLayerEntries = this._setMaterialRuntimeTextureLayers(material, sourceLayerTree);
        const layerTree = Array.isArray(material.userData.textureLayers) ? material.userData.textureLayers : [];
        const runtimeFolderEntries = Array.isArray(material.userData._runtimeTextureFolderEntries)
            ? material.userData._runtimeTextureFolderEntries
            : [];
        const runtimeLayers = runtimeLayerEntries.map((entry) => entry.node);
        const runtimeNodeIndexMap = new WeakMap();
        const runtimeFolderNodeIndexMap = new WeakMap();
        const runtimeLayerPathIndexMap = new Map();
        runtimeLayerEntries.forEach((entry, index) => {
            if (entry && entry.node && typeof entry.node === 'object') runtimeNodeIndexMap.set(entry.node, index);
            if (entry && typeof entry.path === 'string') runtimeLayerPathIndexMap.set(entry.path, index);
        });
        runtimeFolderEntries.forEach((entry, index) => {
            if (entry && entry.node && typeof entry.node === 'object') runtimeFolderNodeIndexMap.set(entry.node, index);
        });
        const runtimeFolderCount = runtimeFolderEntries.length;
        const folderUniformCount = Math.max(1, runtimeFolderCount);
        const renderStateLayers = flattenTextureLayerTree(layerTree, {
            includeFolders: true,
            includeLayers: true,
            includeCollapsedChildren: true
        }).map((entry) => entry.node);

        const getRuntimeBlendMode = (layer) => {
            const value = Number(layer && layer.blendMode);
            return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
        };
        const getRuntimeSourceType = (layer) => {
            const value = Number(layer && layer.sourceType);
            if (!Number.isFinite(value)) return 0;
            const normalized = Math.max(0, Math.floor(value));
            if (normalized === 3) return 0;
            return Math.min(5, normalized);
        };
        const runtimeHasRenderableColorLayer = runtimeLayers.some((layer) => {
            if (!layer || layer.isFolder) return false;
            const blendMode = getRuntimeBlendMode(layer);
            if (blendMode === 5 || blendMode === 6) return false; // control-only layers
            const sourceType = getRuntimeSourceType(layer);
            if (sourceType !== 0) return true; // procedural/fresnel/depth/vertex can still produce color
            const path = typeof layer.path === 'string' ? layer.path.trim() : '';
            return path.length > 0;
        });
        const hasLayers = runtimeLayers.length > 0 && allowLayerInjection && runtimeHasRenderableColorLayer;
        layers = runtimeLayers;

        if (!material.userData._baseRenderState) {
            material.userData._baseRenderState = {
                transparent: material.transparent,
                blending: material.blending,
                depthWrite: material.depthWrite,
                depthTest: material.depthTest,
                alphaToCoverage: material.alphaToCoverage,
                forceSinglePass: material.forceSinglePass,
                alphaTest: material.alphaTest,
                alphaHash: material.alphaHash,
                blendSrc: material.blendSrc,
                blendDst: material.blendDst,
                blendEquation: material.blendEquation,
                blendSrcAlpha: material.blendSrcAlpha,
                blendDstAlpha: material.blendDstAlpha,
                blendEquationAlpha: material.blendEquationAlpha
            };
        } else {
            const rs = material.userData._baseRenderState;
            if (rs.depthTest === undefined) rs.depthTest = material.depthTest;
            if (rs.alphaToCoverage === undefined) rs.alphaToCoverage = material.alphaToCoverage;
            if (rs.forceSinglePass === undefined) rs.forceSinglePass = material.forceSinglePass;
            if (rs.alphaTest === undefined) rs.alphaTest = material.alphaTest;
            if (rs.alphaHash === undefined) rs.alphaHash = material.alphaHash;
        }

        const getBlendMode = (layer) => {
            const mode = Number(layer && layer.blendMode);
            return Number.isFinite(mode) ? mode : 0;
        };
        const getLayerSourceType = (layer) => {
            const sourceType = Number(layer && layer.sourceType);
            if (!Number.isFinite(sourceType)) return 0;
            const normalizedSourceType = Math.max(0, Math.floor(sourceType));
            if (normalizedSourceType === 3) return 0;
            return Math.min(5, normalizedSourceType);
        };
        const getLayerVertexColorAttributeName = (layer) => {
            const raw = typeof (layer && layer.vertexColorAttribute) === 'string'
                ? layer.vertexColorAttribute.trim()
                : '';
            if (!raw) return 'color';
            return /^[A-Za-z_][A-Za-z0-9_]*$/.test(raw) ? raw : 'color';
        };
        const isBitmapLayerSource = (layer) => getLayerSourceType(layer) === 0;
        const isDepthFactorLayerSourceType = (layer) => getLayerSourceType(layer) === 1;
        const isVertexPaintLayerSourceType = (layer) => getLayerSourceType(layer) === 2;
        const isFresnelLayerSourceType = (layer) => getLayerSourceType(layer) === 4;
        const isProceduralTextureLayerSourceType = (layer) => getLayerSourceType(layer) === 5;
        const isProceduralLayerSource = (layer) => getLayerSourceType(layer) !== 0;
        const layerUsesBitmapAlpha = (layer) => isBitmapLayerSource(layer) && !!(layer && layer.useAlpha);
        const layerUsesBlendAlpha = (layer) => {
            if (!layer) return false;
            if (isBitmapLayerSource(layer)) return !!(layer && layer.useAlpha);
            if (isVertexPaintLayerSourceType(layer)) return true;
            if (isDepthFactorLayerSourceType(layer) || isFresnelLayerSourceType(layer) || isProceduralTextureLayerSourceType(layer)) return false;
            return false;
        };
        const colorHexToRgb = (value, fallback = '#ffffff') => {
            const raw = typeof value === 'string' ? value.trim() : '';
            const normalized = raw.startsWith('#') ? raw.slice(1) : raw;
            const colorHex = /^[0-9a-fA-F]{6}$/.test(normalized)
                ? normalized
                : /^[0-9a-fA-F]{3}$/.test(normalized)
                    ? normalized.split('').map((part) => `${part}${part}`).join('')
                    : String(fallback || '#ffffff').replace('#', '');
            return [
                parseInt(colorHex.slice(0, 2), 16) / 255,
                parseInt(colorHex.slice(2, 4), 16) / 255,
                parseInt(colorHex.slice(4, 6), 16) / 255
            ];
        };
        const getLayerProceduralScaleVector = (layer) => {
            const fallbackScale = (() => {
                const numeric = Number(layer && layer.proceduralScale);
                return Number.isFinite(numeric) ? Math.max(numeric, 0.01) : 5.0;
            })();
            const resolveAxis = (value) => {
                const numeric = Number(value);
                return Number.isFinite(numeric) ? Math.max(numeric, 0.01) : fallbackScale;
            };
            return [
                resolveAxis(layer && layer.proceduralScaleX),
                resolveAxis(layer && layer.proceduralScaleY),
                resolveAxis(layer && layer.proceduralScaleZ)
            ];
        };
        const getLayerOpticsSource = (layer) => this._getLayerOpticsSource(layer);
        const isLayerOpticsEnabled = (layer) => this._isLayerOpticsEnabled(layer);
        const getLayerOpticsStrength = (layer, key) => this._getLayerOpticsStrength(layer, key);
        const getLayerOpticsIor = (layer) => this._getLayerOpticsIor(layer);
        const getLayerRampColorHexes = (layer) => {
            const fallbackNear = (() => {
                const colorValue = typeof (layer && (layer.depthFactorNearColor || layer.depthFactorColor)) === 'string'
                    ? (layer.depthFactorNearColor || layer.depthFactorColor)
                    : '#ffffff';
                return colorValue || '#ffffff';
            })();
            const fallbackFar = (() => {
                const colorValue = typeof (layer && layer.depthFactorFarColor) === 'string'
                    ? layer.depthFactorFarColor
                    : '#000000';
                return colorValue || '#000000';
            })();
            const rawColors = Array.isArray(layer && layer.depthFactorRampColors)
                ? layer.depthFactorRampColors
                : [];
            const normalizedColors = rawColors
                .slice(0, MAX_LAYER_RAMP_COLOR_COUNT)
                .map((entry, index) => {
                    const fallback = index === 0 ? fallbackFar : fallbackNear;
                    return colorHexToRgb(entry, fallback);
                })
                .map((rgb) => `#${rgb.map((value) => {
                    const byte = Math.min(255, Math.max(0, Math.round(value * 255)));
                    return byte.toString(16).padStart(2, '0');
                }).join('')}`);

            if (normalizedColors.length === 0) return [fallbackFar, fallbackNear];
            if (normalizedColors.length === 1) return [normalizedColors[0], fallbackNear];
            return normalizedColors;
        };
        const getLayerRampStopPositions = (layer, colorCount = null) => {
            const safeCount = Math.min(
                MAX_LAYER_RAMP_COLOR_COUNT,
                Math.max(2, Math.floor(Number(colorCount) || getLayerRampColorHexes(layer).length || 2))
            );
            const fallbackStops = Array.from({ length: safeCount }, (_value, index) => safeCount <= 1 ? 0 : index / (safeCount - 1));
            const rawStops = Array.isArray(layer && layer.depthFactorRampStops)
                ? layer.depthFactorRampStops.slice(0, safeCount)
                : [];
            if (rawStops.length !== safeCount) return fallbackStops;

            const normalizedStops = rawStops.map((entry, index) => {
                const numeric = Number(entry);
                if (!Number.isFinite(numeric)) return fallbackStops[index];
                return Math.min(1, Math.max(0, numeric));
            });
            for (let index = 0; index < normalizedStops.length; index++) {
                const minPosition = index === 0 ? 0 : normalizedStops[index - 1] + 0.001;
                const maxPosition = index === normalizedStops.length - 1
                    ? 1.0
                    : 1.0 - 0.001 * (normalizedStops.length - 1 - index);
                normalizedStops[index] = Math.min(Math.max(normalizedStops[index], minPosition), maxPosition);
            }
            return normalizedStops;
        };
        const buildRampUniformData = (entryCount, resolveNode) => {
            const counts = new Int32Array(entryCount).fill(2);
            const colors = new Float32Array(entryCount * MAX_LAYER_RAMP_COLOR_COUNT * 3).fill(0.0);
            const stops = new Float32Array(entryCount * MAX_LAYER_RAMP_COLOR_COUNT).fill(1.0);
            for (let entryIndex = 0; entryIndex < entryCount; entryIndex++) {
                const rampColors = getLayerRampColorHexes(resolveNode(entryIndex));
                const rampStops = getLayerRampStopPositions(resolveNode(entryIndex), rampColors.length);
                const lastColor = rampColors[rampColors.length - 1];
                const lastStop = rampStops[rampStops.length - 1];
                counts[entryIndex] = rampColors.length;
                for (let stopIndex = 0; stopIndex < MAX_LAYER_RAMP_COLOR_COUNT; stopIndex++) {
                    const rgb = colorHexToRgb(stopIndex < rampColors.length ? rampColors[stopIndex] : lastColor, lastColor);
                    const colorOffset = entryIndex * MAX_LAYER_RAMP_COLOR_COUNT * 3 + stopIndex * 3;
                    colors[colorOffset] = rgb[0];
                    colors[colorOffset + 1] = rgb[1];
                    colors[colorOffset + 2] = rgb[2];
                    stops[entryIndex * MAX_LAYER_RAMP_COLOR_COUNT + stopIndex] = stopIndex < rampStops.length ? rampStops[stopIndex] : lastStop;
                }
            }
            return { counts, colors, stops };
        };
        const MIN_EFFECTIVE_LAYER_OPACITY = 0.0001;
        const getLayerOpacity = (layer) => {
            const opacity = Number(layer && layer.opacity);
            if (!Number.isFinite(opacity)) return 1.0;
            return Math.min(Math.max(opacity, 0.0), 1.0);
        };
        const getLayerNodeByPathArray = (nodes, pathArray) => {
            let currentNodes = Array.isArray(nodes) ? nodes : [];
            let currentNode = null;
            for (let index = 0; index < pathArray.length; index++) {
                const childIndex = Number(pathArray[index]);
                if (!Number.isInteger(childIndex) || childIndex < 0 || childIndex >= currentNodes.length) return null;
                currentNode = currentNodes[childIndex];
                currentNodes = currentNode && Array.isArray(currentNode.children) ? currentNode.children : [];
            }
            return currentNode;
        };
        const getFolderOpacityChainMultiplier = (parentPathArray) => {
            if (!Array.isArray(parentPathArray) || parentPathArray.length === 0) return 1.0;
            let multiplier = 1.0;
            for (let depth = 1; depth <= parentPathArray.length; depth++) {
                const folderNode = getLayerNodeByPathArray(layerTree, parentPathArray.slice(0, depth));
                if (folderNode && folderNode.isFolder) {
                    multiplier *= getLayerOpacity(folderNode);
                }
            }
            return Math.min(Math.max(multiplier, 0.0), 1.0);
        };
        const hasEffectiveLayerOpacity = (layer) => getLayerOpacity(layer) > MIN_EFFECTIVE_LAYER_OPACITY;
        const isFolderLayer = (layer) => !!(layer && layer.isFolder);
        const isNormalMapLayer = (layer) => getBlendMode(layer) === 5;
        const isMaskLayer = (layer) => getBlendMode(layer) === 6;
        const isControlLayer = (layer) => isNormalMapLayer(layer) || isMaskLayer(layer);
        const shouldEvaluateForRenderState = (layer) => {
            if (!layer) return false;
            const mode = getBlendMode(layer);
            if (mode === 5) return false;
            if (mode !== 4 && !hasEffectiveLayerOpacity(layer)) return false;
            if (isFolderLayer(layer)) {
                const children = Array.isArray(layer.children) ? layer.children : [];
                if (children.length === 0) {
                    if (isProceduralLayerSource(layer)) return true;
                    const useAlpha = layerUsesBlendAlpha(layer);
                    if (useAlpha && mode !== 4 && mode !== 6) return false;
                }
            }
            return true;
        };
        const renderStateEvaluationSource = renderStateLayers.length > 0 ? renderStateLayers : runtimeLayers;
        const evaluationLayers = renderStateEvaluationSource.filter((layer) => shouldEvaluateForRenderState(layer));
        const hasDepthFactorLayerSource = hasLayers && renderStateLayers.some((layer) => isDepthFactorLayerSourceType(layer));
        const hasVertexPaintLayerSource = hasLayers && renderStateLayers.some((layer) => isVertexPaintLayerSourceType(layer));
        const hasSceneCaptureOptics = hasLayers && renderStateLayers.some((layer) => {
            const reflection = getLayerOpticsStrength(layer, 'opticsReflection');
            const refraction = getLayerOpticsStrength(layer, 'opticsRefraction');
            return Math.max(reflection, refraction) > 0.0001 && getLayerOpticsSource(layer) === 1;
        });
        const hasOpticsRefraction = hasLayers && renderStateLayers.some((layer) => {
            const refraction = getLayerOpticsStrength(layer, 'opticsRefraction');
            return refraction > 0.0001;
        });
        material.userData._hasDepthFactorLayerSource = hasDepthFactorLayerSource;
        material.userData._hasVertexPaintLayerSource = hasVertexPaintLayerSource;
        material.userData._hasOpticsSceneCapture = hasSceneCaptureOptics;
        material.userData._hasOpticsRefraction = hasOpticsRefraction;
        if (material.userData._baseVertexColors === undefined) {
            material.userData._baseVertexColors = !!material.vertexColors;
        }
        const hasColorBlendLayers = hasLayers && evaluationLayers.some(l => !isControlLayer(l));
        const hasOnlyAddLayers = hasLayers && hasColorBlendLayers && evaluationLayers.every(l => {
            const mode = getBlendMode(l);
            return mode === 2 || mode === 5 || mode === 6;
        });
        const hasCutoutLayer = hasLayers && evaluationLayers.some(l => getBlendMode(l) === 4);
        const hasTextureAlphaLayer = hasLayers && evaluationLayers.some(l => {
            const mode = getBlendMode(l);
            if (mode === 2 || mode === 4 || mode === 5 || mode === 6) return false;
            return layerUsesBlendAlpha(l);
        });
        const hasExplicitOpacityLayer = hasLayers && evaluationLayers.some(l => {
            const mode = getBlendMode(l);
            if (mode === 2 || mode === 4 || mode === 5 || mode === 6) return false;
            return getLayerOpacity(l) < 0.98;
        });
        const hasMsaaCoverage = !!(this.renderer?.getContext?.().getContextAttributes?.().antialias);

        // --- Transparency tuning knobs ---
        // Increase OPAQUE_EPS to classify more values as "transparent".
        const TRANSPARENCY_OPAQUE_EPS = 0.995;
        // Small edge clipping for alpha-blend cards. Keep 0.0 for full smooth alpha.
        const ALPHA_BLEND_EDGE_CLIP = 0.0;
        // Use a conservative cutout threshold for legacy/classic foliage cards.
        const CLASSIC_CUTOUT_ALPHA_TEST = 0.15;
        // Keep full soft transparency for alpha-blended textures.
        const CLASSIC_BLEND_ALPHA_TEST = 0.0;
        // Transparency strategy for layered materials: "classic", "hash" or "auto".
        // Default is classic blending to match legacy behavior unless the material overrides it.
        const TRANSPARENCY_MODE = (() => {
            const rawMode = String((material.userData && material.userData.layerTransparencyMode) || "classic").toLowerCase();
            if (rawMode === "blend") return "classic";
            if (rawMode === "classic" || rawMode === "hash" || rawMode === "auto") return rawMode;
            return "classic";
        })();
        // Smooth cutout edges when the context supports sample coverage.
        const CUTOUT_ALPHA_TO_COVERAGE = hasMsaaCoverage;

        const hasAlphaBlendLayer = hasLayers && evaluationLayers.some(l => {
            const mode = getBlendMode(l);
            if (mode === 4) return false; // Cutout is alpha-tested (discard), not alpha-blended.
            if (mode === 5 || mode === 6) return false; // Control layers do not contribute to material alpha.
            if (mode === 2) return true;  // Add is blended by definition.
            const layerOpacity = getLayerOpacity(l);
            const useAlpha = layerUsesBlendAlpha(l);
            return useAlpha || layerOpacity < TRANSPARENCY_OPAQUE_EPS;
        });

        const baseOpacityIsTransparent = Number(material.opacity) < TRANSPARENCY_OPAQUE_EPS;
        const baseRenderState = material.userData._baseRenderState;
        // Enable true additive output only when all active layers are Add.
        const useAdditiveRenderState = hasOnlyAddLayers;
        // Keep cutout stable even if base opacity is tweaked.
        const useCutoutRenderState = !useAdditiveRenderState && hasCutoutLayer && !hasAlphaBlendLayer && !baseOpacityIsTransparent;
        const useAlphaBlendRenderState = !useAdditiveRenderState && !useCutoutRenderState && (hasAlphaBlendLayer || baseOpacityIsTransparent);
        // Start from a conservative opaque baseline; only opt-in to transparency when needed.
        material.transparent = hasLayers ? false : baseRenderState.transparent;
        material.blending = hasLayers ? THREE.NormalBlending : baseRenderState.blending;
        material.depthWrite = hasLayers ? true : baseRenderState.depthWrite;
        material.depthTest = hasLayers ? true : baseRenderState.depthTest;
        material.alphaToCoverage = hasLayers ? false : baseRenderState.alphaToCoverage;
        material.alphaHash = hasLayers ? false : !!baseRenderState.alphaHash;
        material.alphaTest = baseRenderState.alphaTest || 0.0;
        material.forceSinglePass = baseRenderState.forceSinglePass;
        material.blendSrc = hasLayers ? THREE.SrcAlphaFactor : baseRenderState.blendSrc;
        material.blendDst = hasLayers ? THREE.OneMinusSrcAlphaFactor : baseRenderState.blendDst;
        material.blendEquation = hasLayers ? THREE.AddEquation : baseRenderState.blendEquation;
        material.blendSrcAlpha = hasLayers ? THREE.OneFactor : baseRenderState.blendSrcAlpha;
        material.blendDstAlpha = hasLayers ? THREE.OneMinusSrcAlphaFactor : baseRenderState.blendDstAlpha;
        material.blendEquationAlpha = hasLayers ? THREE.AddEquation : baseRenderState.blendEquationAlpha;

        if (useAdditiveRenderState) {
            material.transparent = true;
            material.depthWrite = false;
            material.depthTest = true;
            material.alphaToCoverage = false;
            material.alphaHash = false;
            material.alphaTest = 0.0;
            material.blending = THREE.CustomBlending;
            material.blendEquation = THREE.AddEquation;
            material.blendSrc = THREE.OneFactor;
            material.blendDst = THREE.OneFactor;
            material.blendEquationAlpha = THREE.AddEquation;
            material.blendSrcAlpha = THREE.OneFactor;
            material.blendDstAlpha = THREE.OneFactor;
        } else if (useAlphaBlendRenderState) {
            material.depthTest = true;
            material.alphaToCoverage = false;
            const classicUseStableCutout =
                TRANSPARENCY_MODE === "classic" &&
                hasTextureAlphaLayer &&
                !hasExplicitOpacityLayer &&
                !baseOpacityIsTransparent;
            const autoUseA2C =
                TRANSPARENCY_MODE === "auto" &&
                hasMsaaCoverage &&
                hasTextureAlphaLayer &&
                !hasExplicitOpacityLayer &&
                !baseOpacityIsTransparent;
            const autoUseCutoutFallback =
                TRANSPARENCY_MODE === "auto" &&
                !hasMsaaCoverage &&
                hasTextureAlphaLayer &&
                !hasExplicitOpacityLayer &&
                !baseOpacityIsTransparent;

            if (autoUseA2C) {
                material.transparent = false;
                material.alphaHash = false;
                material.alphaToCoverage = true;
                material.depthWrite = true;
                material.alphaTest = Math.max(ALPHA_BLEND_EDGE_CLIP, 0.02);
            } else if (autoUseCutoutFallback) {
                material.transparent = false;
                material.alphaHash = false;
                material.alphaToCoverage = false;
                material.depthWrite = true;
                material.alphaTest = Math.max(ALPHA_BLEND_EDGE_CLIP, 0.2);
            } else if (TRANSPARENCY_MODE === "hash") {
                material.transparent = false;
                material.alphaHash = true;
                material.depthWrite = true;
                material.alphaTest = Math.max(ALPHA_BLEND_EDGE_CLIP, 0.02);
            } else if (classicUseStableCutout) {
                material.transparent = false;
                material.alphaHash = false;
                material.alphaToCoverage = hasMsaaCoverage;
                material.depthWrite = true;
                material.alphaTest = Math.max(ALPHA_BLEND_EDGE_CLIP, CLASSIC_CUTOUT_ALPHA_TEST);
            } else {
                material.transparent = true;
                material.alphaHash = false;
                material.depthWrite = false;
                material.alphaTest = Math.max(ALPHA_BLEND_EDGE_CLIP, CLASSIC_BLEND_ALPHA_TEST);
            }
        } else if (useCutoutRenderState) {
            material.transparent = false;
            material.alphaHash = false;
            material.depthWrite = true;
            material.depthTest = true;
            material.alphaToCoverage = CUTOUT_ALPHA_TO_COVERAGE;
            material.alphaTest = 0.0;
        }

        if (hasLayers) {
            // Layered materials access vertex colors only through explicit Vertex Paint sources.
            // Disable the built-in vertex color path so imported .model flags do not tint/fade everything.
            material.vertexColors = false;
            const layerRampUniformData = buildRampUniformData(layers.length, (index) => layers[index]);
            const folderRampUniformData = buildRampUniformData(folderUniformCount, (index) => runtimeFolderEntries[index] && runtimeFolderEntries[index].node);
            // Initialize Uniforms
            material.userData.layerUniforms = {
                uLayers: { value: [] },
                uLayerSourceTypes: { value: new Int32Array(layers.map((layer) => getLayerSourceType(layer))) },
                uLayerOpacities: { value: new Float32Array(layers.map(l => l.opacity !== undefined ? l.opacity : 1.0)) },
                uLayerBlends: { value: new Int32Array(layers.map(l => l.blendMode || 0)) }, // 0:Mix, 1:Multiply, 2:Add, 3:Overlay, 4:Cutout, 5:Normal Map, 6:Mask
                uLayerMaskInverts: { value: new Int32Array(layers.map(l => l && l.invertMask ? 1 : 0)) },
                uLayerMappings: { value: new Int32Array(layers.map(l => l.mappingType || 0)) }, // 0:UV0, 1:UV1, 2:Triplanar
                uLayerAlphasEnabled: { value: new Int32Array(layers.map(l => l.useAlpha ? 1 : 0)) },
                uLayerAlphaThresholds: { value: new Float32Array(layers.map(l => l.alphaThreshold !== undefined ? l.alphaThreshold : 0.15)) },
                uLayerDepthFactorTransitions: {
                    value: new Float32Array(layers.map((layer) => {
                        const transition = Number(layer && layer.depthFactorTransition);
                        return Number.isFinite(transition) ? Math.max(0.0001, transition) : 0.25;
                    }))
                },
                uLayerDepthFactorRampPositions: {
                    value: new Float32Array(layers.map((layer) => {
                        const rampPosition = Number(layer && layer.depthFactorRampPosition);
                        return Number.isFinite(rampPosition) ? Math.min(Math.max(rampPosition, 0.0), 1.0) : 0.5;
                    }))
                },
                uLayerDepthFactorRampColorCounts: { value: layerRampUniformData.counts },
                uLayerDepthFactorRampColors: { value: layerRampUniformData.colors },
                uLayerDepthFactorRampStopPositions: { value: layerRampUniformData.stops },
                uLayerDepthFactorHardness: {
                    value: new Float32Array(layers.map((layer) => {
                        const hardness = Number(layer && layer.depthFactorHardness);
                        return Number.isFinite(hardness) ? Math.min(Math.max(hardness, 0.0), 1.0) : 0.5;
                    }))
                },
                uLayerDepthFactorOpacities: {
                    value: new Float32Array(layers.map((layer) => {
                        const opacity = Number(layer && layer.depthFactorOpacity);
                        return Number.isFinite(opacity) ? Math.min(Math.max(opacity, 0.0), 1.0) : 1.0;
                    }))
                },
                uLayerDepthFactorNearColors: {
                    value: (() => {
                        const values = new Float32Array(layers.length * 3).fill(1.0);
                        for (let i = 0; i < layers.length; i++) {
                            const rampColors = getLayerRampColorHexes(layers[i]);
                            const rgb = colorHexToRgb(rampColors[rampColors.length - 1], '#ffffff');
                            values[i * 3] = rgb[0];
                            values[i * 3 + 1] = rgb[1];
                            values[i * 3 + 2] = rgb[2];
                        }
                        return values;
                    })()
                },
                uLayerDepthFactorFarColors: {
                    value: (() => {
                        const values = new Float32Array(layers.length * 3).fill(0.0);
                        for (let i = 0; i < layers.length; i++) {
                            const rampColors = getLayerRampColorHexes(layers[i]);
                            const rgb = colorHexToRgb(rampColors[0], '#000000');
                            values[i * 3] = rgb[0];
                            values[i * 3 + 1] = rgb[1];
                            values[i * 3 + 2] = rgb[2];
                        }
                        return values;
                    })()
                },
                uLayerFresnelIors: {
                    value: new Float32Array(layers.map((layer) => {
                        const ior = Number(layer && layer.fresnelIor);
                        return Number.isFinite(ior) ? Math.min(Math.max(ior, 1.0), 4.0) : 1.45;
                    }))
                },
                uLayerOpticsReflection: {
                    value: new Float32Array(layers.map((layer) => {
                        return getLayerOpticsStrength(layer, 'opticsReflection');
                    }))
                },
                uLayerOpticsRefraction: {
                    value: new Float32Array(layers.map((layer) => {
                        return getLayerOpticsStrength(layer, 'opticsRefraction');
                    }))
                },
                uLayerOpticsSources: {
                    value: new Int32Array(layers.map((layer) => getLayerOpticsSource(layer)))
                },
                uLayerOpticsReflectionModes: {
                    value: new Int32Array(layers.map((layer) => this._getLayerOpticsReflectionMode(layer)))
                },
                uLayerOpticsIors: {
                    value: new Float32Array(layers.map((layer) => getLayerOpticsIor(layer)))
                },
                uLayerProceduralTextureTypes: {
                    value: new Int32Array(layers.map((layer) => {
                        const proceduralType = Number(layer && layer.proceduralTextureType);
                        return Number.isFinite(proceduralType) ? Math.min(Math.max(Math.floor(proceduralType), 0), 7) : 0;
                    }))
                },
                uLayerProceduralScales: {
                    value: (() => {
                        const values = new Float32Array(layers.length * 3).fill(5.0);
                        for (let i = 0; i < layers.length; i++) {
                            const scale = getLayerProceduralScaleVector(layers[i]);
                            values[i * 3] = scale[0];
                            values[i * 3 + 1] = scale[1];
                            values[i * 3 + 2] = scale[2];
                        }
                        return values;
                    })()
                },
                uLayerProceduralDetails: {
                    value: new Float32Array(layers.map((layer) => {
                        const detail = Number(layer && layer.proceduralDetail);
                        return Number.isFinite(detail) ? Math.min(Math.max(detail, 0.0), 8.0) : 2.0;
                    }))
                },
                uLayerProceduralDistortions: {
                    value: new Float32Array(layers.map((layer) => {
                        const distortion = Number(layer && layer.proceduralDistortion);
                        return Number.isFinite(distortion) ? Math.min(Math.max(distortion, 0.0), 8.0) : 0.0;
                    }))
                },
                uLayerProceduralRandomness: {
                    value: new Float32Array(layers.map((layer) => {
                        const randomness = Number(layer && layer.proceduralRandomness);
                        return Number.isFinite(randomness) ? Math.min(Math.max(randomness, 0.0), 1.0) : 0.5;
                    }))
                },
                uLayerCount: { value: layers.length },
                uBaseOpacity: { value: material.opacity },
                uFolderOpacities: {
                    value: (() => {
                        const values = new Float32Array(folderUniformCount).fill(1.0);
                        for (let i = 0; i < runtimeFolderCount; i++) {
                            const entry = runtimeFolderEntries[i];
                            const node = entry && entry.node;
                            const opacity = Number(node && node.opacity);
                            values[i] = Number.isFinite(opacity) ? Math.min(Math.max(opacity, 0.0), 1.0) : 1.0;
                        }
                        return values;
                    })()
                },
                uFolderSourceTypes: {
                    value: (() => {
                        const values = new Int32Array(folderUniformCount).fill(0);
                        for (let i = 0; i < runtimeFolderCount; i++) {
                            values[i] = getLayerSourceType(runtimeFolderEntries[i] && runtimeFolderEntries[i].node);
                        }
                        return values;
                    })()
                },
                uFolderDepthFactorTransitions: {
                    value: (() => {
                        const values = new Float32Array(folderUniformCount).fill(0.25);
                        for (let i = 0; i < runtimeFolderCount; i++) {
                            const transition = Number(runtimeFolderEntries[i] && runtimeFolderEntries[i].node && runtimeFolderEntries[i].node.depthFactorTransition);
                            values[i] = Number.isFinite(transition) ? Math.max(0.0001, transition) : 0.25;
                        }
                        return values;
                    })()
                },
                uFolderDepthFactorRampPositions: {
                    value: (() => {
                        const values = new Float32Array(folderUniformCount).fill(0.5);
                        for (let i = 0; i < runtimeFolderCount; i++) {
                            const rampPosition = Number(runtimeFolderEntries[i] && runtimeFolderEntries[i].node && runtimeFolderEntries[i].node.depthFactorRampPosition);
                            values[i] = Number.isFinite(rampPosition) ? Math.min(Math.max(rampPosition, 0.0), 1.0) : 0.5;
                        }
                        return values;
                    })()
                },
                uFolderDepthFactorRampColorCounts: { value: folderRampUniformData.counts },
                uFolderDepthFactorRampColors: { value: folderRampUniformData.colors },
                uFolderDepthFactorRampStopPositions: { value: folderRampUniformData.stops },
                uFolderDepthFactorHardness: {
                    value: (() => {
                        const values = new Float32Array(folderUniformCount).fill(0.5);
                        for (let i = 0; i < runtimeFolderCount; i++) {
                            const hardness = Number(runtimeFolderEntries[i] && runtimeFolderEntries[i].node && runtimeFolderEntries[i].node.depthFactorHardness);
                            values[i] = Number.isFinite(hardness) ? Math.min(Math.max(hardness, 0.0), 1.0) : 0.5;
                        }
                        return values;
                    })()
                },
                uFolderDepthFactorOpacities: {
                    value: (() => {
                        const values = new Float32Array(folderUniformCount).fill(1.0);
                        for (let i = 0; i < runtimeFolderCount; i++) {
                            const opacity = Number(runtimeFolderEntries[i] && runtimeFolderEntries[i].node && runtimeFolderEntries[i].node.depthFactorOpacity);
                            values[i] = Number.isFinite(opacity) ? Math.min(Math.max(opacity, 0.0), 1.0) : 1.0;
                        }
                        return values;
                    })()
                },
                uFolderDepthFactorNearColors: {
                    value: (() => {
                        const values = new Float32Array(folderUniformCount * 3).fill(1.0);
                        for (let i = 0; i < runtimeFolderCount; i++) {
                            const node = runtimeFolderEntries[i] && runtimeFolderEntries[i].node;
                            const rampColors = getLayerRampColorHexes(node);
                            const rgb = colorHexToRgb(rampColors[rampColors.length - 1], '#ffffff');
                            values[i * 3] = rgb[0];
                            values[i * 3 + 1] = rgb[1];
                            values[i * 3 + 2] = rgb[2];
                        }
                        return values;
                    })()
                },
                uFolderDepthFactorFarColors: {
                    value: (() => {
                        const values = new Float32Array(folderUniformCount * 3).fill(0.0);
                        for (let i = 0; i < runtimeFolderCount; i++) {
                            const rampColors = getLayerRampColorHexes(runtimeFolderEntries[i] && runtimeFolderEntries[i].node);
                            const rgb = colorHexToRgb(rampColors[0], '#000000');
                            values[i * 3] = rgb[0];
                            values[i * 3 + 1] = rgb[1];
                            values[i * 3 + 2] = rgb[2];
                        }
                        return values;
                    })()
                },
                uFolderFresnelIors: {
                    value: (() => {
                        const values = new Float32Array(folderUniformCount).fill(1.45);
                        for (let i = 0; i < runtimeFolderCount; i++) {
                            const ior = Number(runtimeFolderEntries[i] && runtimeFolderEntries[i].node && runtimeFolderEntries[i].node.fresnelIor);
                            values[i] = Number.isFinite(ior) ? Math.min(Math.max(ior, 1.0), 4.0) : 1.45;
                        }
                        return values;
                    })()
                },
                uFolderOpticsReflection: {
                    value: (() => {
                        const values = new Float32Array(folderUniformCount).fill(0.0);
                        for (let i = 0; i < runtimeFolderCount; i++) {
                            values[i] = getLayerOpticsStrength(runtimeFolderEntries[i] && runtimeFolderEntries[i].node, 'opticsReflection');
                        }
                        return values;
                    })()
                },
                uFolderOpticsRefraction: {
                    value: (() => {
                        const values = new Float32Array(folderUniformCount).fill(0.0);
                        for (let i = 0; i < runtimeFolderCount; i++) {
                            values[i] = getLayerOpticsStrength(runtimeFolderEntries[i] && runtimeFolderEntries[i].node, 'opticsRefraction');
                        }
                        return values;
                    })()
                },
                uFolderOpticsSources: {
                    value: (() => {
                        const values = new Int32Array(folderUniformCount).fill(0);
                        for (let i = 0; i < runtimeFolderCount; i++) {
                            values[i] = getLayerOpticsSource(runtimeFolderEntries[i] && runtimeFolderEntries[i].node);
                        }
                        return values;
                    })()
                },
                uFolderOpticsReflectionModes: {
                    value: (() => {
                        const values = new Int32Array(folderUniformCount).fill(0);
                        for (let i = 0; i < runtimeFolderCount; i++) {
                            values[i] = this._getLayerOpticsReflectionMode(runtimeFolderEntries[i] && runtimeFolderEntries[i].node);
                        }
                        return values;
                    })()
                },
                uFolderOpticsIors: {
                    value: (() => {
                        const values = new Float32Array(folderUniformCount).fill(1.45);
                        for (let i = 0; i < runtimeFolderCount; i++) {
                            values[i] = getLayerOpticsIor(runtimeFolderEntries[i] && runtimeFolderEntries[i].node);
                        }
                        return values;
                    })()
                },
                uFolderProceduralTextureTypes: {
                    value: (() => {
                        const values = new Int32Array(folderUniformCount).fill(0);
                        for (let i = 0; i < runtimeFolderCount; i++) {
                            const proceduralType = Number(runtimeFolderEntries[i] && runtimeFolderEntries[i].node && runtimeFolderEntries[i].node.proceduralTextureType);
                            values[i] = Number.isFinite(proceduralType) ? Math.min(Math.max(Math.floor(proceduralType), 0), 7) : 0;
                        }
                        return values;
                    })()
                },
                uFolderProceduralScales: {
                    value: (() => {
                        const values = new Float32Array(folderUniformCount * 3).fill(5.0);
                        for (let i = 0; i < runtimeFolderCount; i++) {
                            const scale = getLayerProceduralScaleVector(runtimeFolderEntries[i] && runtimeFolderEntries[i].node);
                            values[i * 3] = scale[0];
                            values[i * 3 + 1] = scale[1];
                            values[i * 3 + 2] = scale[2];
                        }
                        return values;
                    })()
                },
                uFolderProceduralDetails: {
                    value: (() => {
                        const values = new Float32Array(folderUniformCount).fill(2.0);
                        for (let i = 0; i < runtimeFolderCount; i++) {
                            const detail = Number(runtimeFolderEntries[i] && runtimeFolderEntries[i].node && runtimeFolderEntries[i].node.proceduralDetail);
                            values[i] = Number.isFinite(detail) ? Math.min(Math.max(detail, 0.0), 8.0) : 2.0;
                        }
                        return values;
                    })()
                },
                uFolderProceduralDistortions: {
                    value: (() => {
                        const values = new Float32Array(folderUniformCount).fill(0.0);
                        for (let i = 0; i < runtimeFolderCount; i++) {
                            const distortion = Number(runtimeFolderEntries[i] && runtimeFolderEntries[i].node && runtimeFolderEntries[i].node.proceduralDistortion);
                            values[i] = Number.isFinite(distortion) ? Math.min(Math.max(distortion, 0.0), 8.0) : 0.0;
                        }
                        return values;
                    })()
                },
                uFolderProceduralRandomness: {
                    value: (() => {
                        const values = new Float32Array(folderUniformCount).fill(0.5);
                        for (let i = 0; i < runtimeFolderCount; i++) {
                            const randomness = Number(runtimeFolderEntries[i] && runtimeFolderEntries[i].node && runtimeFolderEntries[i].node.proceduralRandomness);
                            values[i] = Number.isFinite(randomness) ? Math.min(Math.max(randomness, 0.0), 1.0) : 0.5;
                        }
                        return values;
                    })()
                },
                uLayerOffsets: { value: new Float32Array(layers.length * 2).fill(0) },
                uLayerScales: { value: new Float32Array(layers.length * 2).fill(1) },
                uLayerUvMotionEnabled: { value: new Int32Array(layers.length).fill(0) },
                uLayerUvScrollSpeeds: { value: new Float32Array(layers.length * 2).fill(0) },
                uLayerUvRotationSpeeds: { value: new Float32Array(layers.length).fill(0) },
                uLayerProceduralMotionEnabled: { value: new Int32Array(layers.length).fill(0) },
                uLayerProceduralScrollSpeeds: { value: new Float32Array(layers.length * 3).fill(0) },
                uLayerSpriteEnabled: { value: new Int32Array(layers.length).fill(0) },
                uLayerSpriteGrids: { value: new Float32Array(layers.length * 2).fill(1) },
                uLayerSpriteFlips: { value: new Float32Array(layers.length * 2).fill(0) },
                uLayerSpriteFrames: { value: new Float32Array(layers.length).fill(0) },
                uLayerEnvironmentMap: { value: this._getLayerEnvironmentTexture() },
                uLayerEnvironmentAvailable: { value: this._getLayerEnvironmentTexture() ? 1 : 0 },
                uLayerEnvironmentFallback: { value: this._getLayerEnvironmentFallbackColor() },
                uLayerSceneCaptureMap: { value: null },
                uLayerSceneCaptureAvailable: { value: 0 },
                uLayerPlanarReflectionMap: { value: null },
                uLayerPlanarReflectionAvailable: { value: 0 },
                uLayerPlanarReflectionMatrix: { value: new THREE.Matrix4() }
            };

            // Load initial values from layers
            layers.forEach((layer, index) => {
                material.userData.layerUniforms.uLayerOffsets.value[index * 2] = layer.offsetX || 0;
                material.userData.layerUniforms.uLayerOffsets.value[index * 2 + 1] = layer.offsetY || 0;
                material.userData.layerUniforms.uLayerScales.value[index * 2] = layer.scaleX !== undefined ? layer.scaleX : 1;
                material.userData.layerUniforms.uLayerScales.value[index * 2 + 1] = layer.scaleY !== undefined ? layer.scaleY : 1;
                material.userData.layerUniforms.uLayerProceduralMotionEnabled.value[index] = layer && layer.moveTexture ? 1 : 0;
                material.userData.layerUniforms.uLayerProceduralScrollSpeeds.value[index * 3] = Number(layer && layer.moveSpeedX) || 0;
                material.userData.layerUniforms.uLayerProceduralScrollSpeeds.value[index * 3 + 1] = Number(layer && layer.moveSpeedY) || 0;
                material.userData.layerUniforms.uLayerProceduralScrollSpeeds.value[index * 3 + 2] = Number(layer && layer.moveSpeedZ) || 0;
                material.userData.layerUniforms.uLayerSpriteFlips.value[index * 2] = layer && layer.flipX ? 1 : 0;
                material.userData.layerUniforms.uLayerSpriteFlips.value[index * 2 + 1] = layer && layer.flipY ? 1 : 0;
            });
            this.refreshMaterialLayerMotionState(material, false);
            this.refreshMaterialLayerAnimationState(material, true);

            // Load each layer texture
            // Use placeholders to avoid WebGL warnings when a layer has no image yet.
            // Transparent placeholder: an empty/new layer should not visibly override existing result.
            const placeholderTex = new THREE.DataTexture(new Uint8Array([255, 255, 255, 0]), 1, 1);
            placeholderTex.needsUpdate = true;
            if ('colorSpace' in placeholderTex) placeholderTex.colorSpace = THREE.SRGBColorSpace;

            const flatNormalPlaceholderTex = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
            flatNormalPlaceholderTex.needsUpdate = true;
            if ('colorSpace' in flatNormalPlaceholderTex) flatNormalPlaceholderTex.colorSpace = THREE.NoColorSpace;

            layers.forEach((layer, index) => {
                const blendMode = getBlendMode(layer);
                const tex = isBitmapLayerSource(layer) ? loadTexture(layer.path, { asNormalMap: blendMode === 5 }) : null;
                let layerTex = tex;

                if (tex) {
                    if (blendMode === 5) {
                        if (usingExternalLayerLoader) {
                            // External loaders may return a shared texture instance regardless of usage.
                            // Keep normal-map isolation to avoid mutating color-layer color space.
                            layerTex = tex.clone();
                            layerTex.name = tex.name;
                            layerTex.wrapS = layerTex.wrapT = THREE.RepeatWrapping;
                            if ('colorSpace' in layerTex) layerTex.colorSpace = THREE.NoColorSpace;
                            if ('encoding' in layerTex && THREE.LinearEncoding !== undefined) layerTex.encoding = THREE.LinearEncoding;
                            layerTex.needsUpdate = true;
                        } else {
                            tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
                            if ('colorSpace' in tex) tex.colorSpace = THREE.NoColorSpace;
                            if ('encoding' in tex && THREE.LinearEncoding !== undefined) tex.encoding = THREE.LinearEncoding;
                        }
                    } else {
                        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
                        if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
                        if ('encoding' in tex && THREE.sRGBEncoding !== undefined) tex.encoding = THREE.sRGBEncoding;
                    }
                }

                material.userData.layerUniforms.uLayers.value[index] = layerTex || (blendMode === 5 ? flatNormalPlaceholderTex : placeholderTex);
            });

            const createSafeShaderIdentifier = (value, prefix = 'layerAttr') => {
                const normalized = String(value || '')
                    .replace(/[^A-Za-z0-9_]/g, '_')
                    .replace(/^[^A-Za-z_]+/, '');
                const safeName = normalized || 'color';
                return `${prefix}_${safeName}`;
            };
            const vertexPaintAttributeBindings = new Map();
            renderStateLayers.forEach((node) => {
                if (!isVertexPaintLayerSourceType(node)) return;
                const attributeName = getLayerVertexColorAttributeName(node);
                if (vertexPaintAttributeBindings.has(attributeName)) return;
                const useBuiltInPrimaryColor = attributeName === 'color' && !!material.vertexColors;
                vertexPaintAttributeBindings.set(attributeName, {
                    attributeName,
                    useBuiltInPrimaryColor,
                    varyingName: useBuiltInPrimaryColor ? '' : createSafeShaderIdentifier(attributeName, 'vLayerVertexColor')
                });
            });
            const customVertexPaintBindings = Array.from(vertexPaintAttributeBindings.values()).filter((binding) => !binding.useBuiltInPrimaryColor);
            const usesBuiltInPrimaryVertexColor = Array.from(vertexPaintAttributeBindings.values()).some((binding) => binding.useBuiltInPrimaryColor);
            const vertexPaintVertexDeclarations = customVertexPaintBindings
                .map((binding) => `attribute vec4 ${binding.attributeName};\nvarying vec4 ${binding.varyingName};`)
                .join('\n');
            const vertexPaintFragmentDeclarations = [
                ...customVertexPaintBindings.map((binding) => `varying vec4 ${binding.varyingName};`),
                ...(usesBuiltInPrimaryVertexColor ? [
                    `vec4 sampleBuiltInLayerVertexColor() {
                        #if defined( USE_COLOR_ALPHA )
                            return vColor;
                        #elif defined( USE_COLOR )
                            return vec4(vColor, 1.0);
                        #else
                            return vec4(0.0, 0.0, 0.0, 0.0);
                        #endif
                    }`
                ] : [])
            ].join('\n');
            const vertexPaintVertexAssignments = customVertexPaintBindings
                .map((binding) => `${binding.varyingName} = ${binding.attributeName};`)
                .join('\n');
            const getVertexPaintSampleExpression = (layerNode) => {
                const attributeName = getLayerVertexColorAttributeName(layerNode);
                const binding = vertexPaintAttributeBindings.get(attributeName);
                if (!binding) return 'vec4(0.0, 0.0, 0.0, 0.0)';
                return binding.useBuiltInPrimaryColor ? 'sampleBuiltInLayerVertexColor()' : binding.varyingName;
            };

            // Inject Shader Logic
            // Define shared shader injection logic to reuse for shadow materials
            const isBasic = material.isMeshBasicMaterial === true;
            const injectLayers = (shader, isDepth = false) => {
                const isDepthPass = (isDepth === true);
                if (this.debugMaterials) { console.warn(`[ENGINE.JS DEBUG] injectLayers CALLED isDepth=${isDepthPass} layers=${layers.length}`); }
                const layerUniforms = material.userData && material.userData.layerUniforms;
                if (!layerUniforms || !layerUniforms.uLayers) {
                    if (this.debugMaterials) {
                        console.warn('[ENGINE.JS DEBUG] injectLayers skipped: missing layer uniforms');
                    }
                    return;
                }
                shader.uniforms.uLayers = layerUniforms.uLayers;
                shader.uniforms.uLayerSourceTypes = layerUniforms.uLayerSourceTypes;
                shader.uniforms.uLayerOpacities = layerUniforms.uLayerOpacities;
                shader.uniforms.uLayerBlends = layerUniforms.uLayerBlends;
                shader.uniforms.uLayerMaskInverts = layerUniforms.uLayerMaskInverts;
                shader.uniforms.uLayerMappings = layerUniforms.uLayerMappings;
                shader.uniforms.uLayerAlphasEnabled = layerUniforms.uLayerAlphasEnabled;
                shader.uniforms.uLayerAlphaThresholds = layerUniforms.uLayerAlphaThresholds;
                shader.uniforms.uLayerDepthFactorTransitions = layerUniforms.uLayerDepthFactorTransitions;
                shader.uniforms.uLayerDepthFactorRampPositions = layerUniforms.uLayerDepthFactorRampPositions;
                shader.uniforms.uLayerDepthFactorRampColorCounts = layerUniforms.uLayerDepthFactorRampColorCounts;
                shader.uniforms.uLayerDepthFactorRampColors = layerUniforms.uLayerDepthFactorRampColors;
                shader.uniforms.uLayerDepthFactorRampStopPositions = layerUniforms.uLayerDepthFactorRampStopPositions;
                shader.uniforms.uLayerDepthFactorHardness = layerUniforms.uLayerDepthFactorHardness;
                shader.uniforms.uLayerDepthFactorOpacities = layerUniforms.uLayerDepthFactorOpacities;
                shader.uniforms.uLayerDepthFactorNearColors = layerUniforms.uLayerDepthFactorNearColors;
                shader.uniforms.uLayerDepthFactorFarColors = layerUniforms.uLayerDepthFactorFarColors;
                shader.uniforms.uLayerFresnelIors = layerUniforms.uLayerFresnelIors;
                shader.uniforms.uLayerOpticsReflection = layerUniforms.uLayerOpticsReflection;
                shader.uniforms.uLayerOpticsRefraction = layerUniforms.uLayerOpticsRefraction;
                shader.uniforms.uLayerOpticsSources = layerUniforms.uLayerOpticsSources;
                shader.uniforms.uLayerOpticsReflectionModes = layerUniforms.uLayerOpticsReflectionModes;
                shader.uniforms.uLayerOpticsIors = layerUniforms.uLayerOpticsIors;
                shader.uniforms.uLayerProceduralTextureTypes = layerUniforms.uLayerProceduralTextureTypes;
                shader.uniforms.uLayerProceduralScales = layerUniforms.uLayerProceduralScales;
                shader.uniforms.uLayerProceduralDetails = layerUniforms.uLayerProceduralDetails;
                shader.uniforms.uLayerProceduralDistortions = layerUniforms.uLayerProceduralDistortions;
                shader.uniforms.uLayerProceduralRandomness = layerUniforms.uLayerProceduralRandomness;
                shader.uniforms.uLayerCount = layerUniforms.uLayerCount;
                shader.uniforms.uBaseOpacity = layerUniforms.uBaseOpacity;
                shader.uniforms.uFolderOpacities = layerUniforms.uFolderOpacities;
                shader.uniforms.uFolderSourceTypes = layerUniforms.uFolderSourceTypes;
                shader.uniforms.uFolderDepthFactorTransitions = layerUniforms.uFolderDepthFactorTransitions;
                shader.uniforms.uFolderDepthFactorRampPositions = layerUniforms.uFolderDepthFactorRampPositions;
                shader.uniforms.uFolderDepthFactorRampColorCounts = layerUniforms.uFolderDepthFactorRampColorCounts;
                shader.uniforms.uFolderDepthFactorRampColors = layerUniforms.uFolderDepthFactorRampColors;
                shader.uniforms.uFolderDepthFactorRampStopPositions = layerUniforms.uFolderDepthFactorRampStopPositions;
                shader.uniforms.uFolderDepthFactorHardness = layerUniforms.uFolderDepthFactorHardness;
                shader.uniforms.uFolderDepthFactorOpacities = layerUniforms.uFolderDepthFactorOpacities;
                shader.uniforms.uFolderDepthFactorNearColors = layerUniforms.uFolderDepthFactorNearColors;
                shader.uniforms.uFolderDepthFactorFarColors = layerUniforms.uFolderDepthFactorFarColors;
                shader.uniforms.uFolderFresnelIors = layerUniforms.uFolderFresnelIors;
                shader.uniforms.uFolderOpticsReflection = layerUniforms.uFolderOpticsReflection;
                shader.uniforms.uFolderOpticsRefraction = layerUniforms.uFolderOpticsRefraction;
                shader.uniforms.uFolderOpticsSources = layerUniforms.uFolderOpticsSources;
                shader.uniforms.uFolderOpticsReflectionModes = layerUniforms.uFolderOpticsReflectionModes;
                shader.uniforms.uFolderOpticsIors = layerUniforms.uFolderOpticsIors;
                shader.uniforms.uFolderProceduralTextureTypes = layerUniforms.uFolderProceduralTextureTypes;
                shader.uniforms.uFolderProceduralScales = layerUniforms.uFolderProceduralScales;
                shader.uniforms.uFolderProceduralDetails = layerUniforms.uFolderProceduralDetails;
                shader.uniforms.uFolderProceduralDistortions = layerUniforms.uFolderProceduralDistortions;
                shader.uniforms.uFolderProceduralRandomness = layerUniforms.uFolderProceduralRandomness;
                shader.uniforms.uLayerOffsets = layerUniforms.uLayerOffsets;
                shader.uniforms.uLayerScales = layerUniforms.uLayerScales;
                shader.uniforms.uLayerUvMotionEnabled = layerUniforms.uLayerUvMotionEnabled;
                shader.uniforms.uLayerUvScrollSpeeds = layerUniforms.uLayerUvScrollSpeeds;
                shader.uniforms.uLayerUvRotationSpeeds = layerUniforms.uLayerUvRotationSpeeds;
                shader.uniforms.uLayerProceduralMotionEnabled = layerUniforms.uLayerProceduralMotionEnabled;
                shader.uniforms.uLayerProceduralScrollSpeeds = layerUniforms.uLayerProceduralScrollSpeeds;
                shader.uniforms.uLayerSpriteEnabled = layerUniforms.uLayerSpriteEnabled;
                shader.uniforms.uLayerSpriteGrids = layerUniforms.uLayerSpriteGrids;
                shader.uniforms.uLayerSpriteFlips = layerUniforms.uLayerSpriteFlips;
                shader.uniforms.uLayerSpriteFrames = layerUniforms.uLayerSpriteFrames;
                shader.uniforms.uLayerEnvironmentMap = layerUniforms.uLayerEnvironmentMap;
                shader.uniforms.uLayerEnvironmentAvailable = layerUniforms.uLayerEnvironmentAvailable;
                shader.uniforms.uLayerEnvironmentFallback = layerUniforms.uLayerEnvironmentFallback;
                shader.uniforms.uLayerSceneCaptureMap = layerUniforms.uLayerSceneCaptureMap;
                shader.uniforms.uLayerSceneCaptureAvailable = layerUniforms.uLayerSceneCaptureAvailable;
                shader.uniforms.uLayerPlanarReflectionMap = layerUniforms.uLayerPlanarReflectionMap;
                shader.uniforms.uLayerPlanarReflectionAvailable = layerUniforms.uLayerPlanarReflectionAvailable;
                shader.uniforms.uLayerPlanarReflectionMatrix = layerUniforms.uLayerPlanarReflectionMatrix;
                shader.uniforms.uLayerSceneDepth = this.globalUniforms.uLayerSceneDepth;
                shader.uniforms.uLayerSceneDepthAvailable = this.globalUniforms.uLayerSceneDepthAvailable;
                shader.uniforms.uLayerSceneDepthSize = this.globalUniforms.uLayerSceneDepthSize;
                shader.uniforms.uLayerSceneCameraNear = this.globalUniforms.uLayerSceneCameraNear;
                shader.uniforms.uLayerSceneCameraFar = this.globalUniforms.uLayerSceneCameraFar;
                shader.uniforms.uLayerSceneDepthPerspective = this.globalUniforms.uLayerSceneDepthPerspective;
                shader.uniforms.uLayerSceneColor = this.globalUniforms.uLayerSceneColor;
                shader.uniforms.uLayerSceneColorAvailable = this.globalUniforms.uLayerSceneColorAvailable;
                shader.uniforms.uLayerSceneColorSize = this.globalUniforms.uLayerSceneColorSize;
                shader.uniforms.uLayerOpticsDisabled = this.globalUniforms.uLayerOpticsDisabled;
                shader.uniforms.uLayerSceneColorCaptureUnlit = this.globalUniforms.uLayerSceneColorCaptureUnlit;
                // uDiffuseBase: direct reference to material.color (vec3 in GLSL).
                // This guarantees we always have the real base color, unaffected by
                // updateLighting diffuseColor override in unlit+vertexColor mode.
                shader.uniforms.uDiffuseBase = { value: material.color };
                shader.uniforms.uTime = this.globalUniforms.uTime;
                if (!isDepthPass) shader.uniforms.uIsLit = this.globalUniforms.uIsLit;

                shader.vertexShader = `
                    varying vec3 vWorldPos;
                    varying vec3 vWorldNormal;
                    ${vertexPaintVertexDeclarations}
                ` + shader.vertexShader;

                shader.vertexShader = shader.vertexShader.replace(
                    "#include <worldpos_vertex>",
                    `
                    #include <worldpos_vertex>
                    vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
                    vWorldNormal = normalize((modelMatrix * vec4(normal, 0.0)).xyz);
                    ${vertexPaintVertexAssignments}
                    `
                );

                shader.fragmentShader = `
                    uniform sampler2D uLayers[${layers.length}];
                    uniform int uLayerSourceTypes[${layers.length}];
                    uniform float uLayerOpacities[${layers.length}];
                    uniform int uLayerBlends[${layers.length}];
                    uniform int uLayerMaskInverts[${layers.length}];
                    uniform int uLayerMappings[${layers.length}];
                    uniform int uLayerAlphasEnabled[${layers.length}];
                    uniform float uLayerAlphaThresholds[${layers.length}];
                    uniform float uLayerDepthFactorTransitions[${layers.length}];
                    uniform float uLayerDepthFactorRampPositions[${layers.length}];
                    uniform int uLayerDepthFactorRampColorCounts[${layers.length}];
                    uniform vec3 uLayerDepthFactorRampColors[${layers.length * MAX_LAYER_RAMP_COLOR_COUNT}];
                    uniform float uLayerDepthFactorRampStopPositions[${layers.length * MAX_LAYER_RAMP_COLOR_COUNT}];
                    uniform float uLayerDepthFactorHardness[${layers.length}];
                    uniform float uLayerDepthFactorOpacities[${layers.length}];
                    uniform vec3 uLayerDepthFactorNearColors[${layers.length}];
                    uniform vec3 uLayerDepthFactorFarColors[${layers.length}];
                    uniform float uLayerFresnelIors[${layers.length}];
                    uniform float uLayerOpticsReflection[${layers.length}];
                    uniform float uLayerOpticsRefraction[${layers.length}];
                    uniform int uLayerOpticsSources[${layers.length}];
                    uniform int uLayerOpticsReflectionModes[${layers.length}];
                    uniform float uLayerOpticsIors[${layers.length}];
                    uniform int uLayerProceduralTextureTypes[${layers.length}];
                    uniform vec3 uLayerProceduralScales[${layers.length}];
                    uniform float uLayerProceduralDetails[${layers.length}];
                    uniform float uLayerProceduralDistortions[${layers.length}];
                    uniform float uLayerProceduralRandomness[${layers.length}];
                    uniform int uLayerCount;
                    uniform float uBaseOpacity;
                    uniform float uFolderOpacities[${folderUniformCount}];
                    uniform int uFolderSourceTypes[${folderUniformCount}];
                    uniform float uFolderDepthFactorTransitions[${folderUniformCount}];
                    uniform float uFolderDepthFactorRampPositions[${folderUniformCount}];
                    uniform int uFolderDepthFactorRampColorCounts[${folderUniformCount}];
                    uniform vec3 uFolderDepthFactorRampColors[${folderUniformCount * MAX_LAYER_RAMP_COLOR_COUNT}];
                    uniform float uFolderDepthFactorRampStopPositions[${folderUniformCount * MAX_LAYER_RAMP_COLOR_COUNT}];
                    uniform float uFolderDepthFactorHardness[${folderUniformCount}];
                    uniform float uFolderDepthFactorOpacities[${folderUniformCount}];
                    uniform vec3 uFolderDepthFactorNearColors[${folderUniformCount}];
                    uniform vec3 uFolderDepthFactorFarColors[${folderUniformCount}];
                    uniform float uFolderFresnelIors[${folderUniformCount}];
                    uniform float uFolderOpticsReflection[${folderUniformCount}];
                    uniform float uFolderOpticsRefraction[${folderUniformCount}];
                    uniform int uFolderOpticsSources[${folderUniformCount}];
                    uniform int uFolderOpticsReflectionModes[${folderUniformCount}];
                    uniform float uFolderOpticsIors[${folderUniformCount}];
                    uniform int uFolderProceduralTextureTypes[${folderUniformCount}];
                    uniform vec3 uFolderProceduralScales[${folderUniformCount}];
                    uniform float uFolderProceduralDetails[${folderUniformCount}];
                    uniform float uFolderProceduralDistortions[${folderUniformCount}];
                    uniform float uFolderProceduralRandomness[${folderUniformCount}];
                    uniform float uTime;
                    uniform vec2 uLayerOffsets[${layers.length}];
                    uniform vec2 uLayerScales[${layers.length}];
                    uniform int uLayerUvMotionEnabled[${layers.length}];
                    uniform vec2 uLayerUvScrollSpeeds[${layers.length}];
                    uniform float uLayerUvRotationSpeeds[${layers.length}];
                    uniform int uLayerProceduralMotionEnabled[${layers.length}];
                    uniform vec3 uLayerProceduralScrollSpeeds[${layers.length}];
                    uniform int uLayerSpriteEnabled[${layers.length}];
                    uniform vec2 uLayerSpriteGrids[${layers.length}];
                    uniform vec2 uLayerSpriteFlips[${layers.length}];
                    uniform float uLayerSpriteFrames[${layers.length}];
                    uniform sampler2D uLayerEnvironmentMap;
                    uniform int uLayerEnvironmentAvailable;
                    uniform vec3 uLayerEnvironmentFallback;
                    uniform samplerCube uLayerSceneCaptureMap;
                    uniform int uLayerSceneCaptureAvailable;
                    uniform sampler2D uLayerPlanarReflectionMap;
                    uniform int uLayerPlanarReflectionAvailable;
                    uniform mat4 uLayerPlanarReflectionMatrix;
                    uniform sampler2D uLayerSceneDepth;
                    uniform int uLayerSceneDepthAvailable;
                    uniform vec2 uLayerSceneDepthSize;
                    uniform float uLayerSceneCameraNear;
                    uniform float uLayerSceneCameraFar;
                    uniform int uLayerSceneDepthPerspective;
                    uniform sampler2D uLayerSceneColor;
                    uniform int uLayerSceneColorAvailable;
                    uniform vec2 uLayerSceneColorSize;
                    uniform int uLayerOpticsDisabled;
                    uniform int uLayerSceneColorCaptureUnlit;
                    uniform vec3 uDiffuseBase;
                    ${!isDepthPass ? "uniform bool uIsLit;" : ""}
                    varying vec3 vWorldPos;
                    varying vec3 vWorldNormal;
                    ${vertexPaintFragmentDeclarations}

                    vec3 blendOverlay(vec3 base, vec3 blend) {
                        return mix(2.0 * base * blend, 1.0 - 2.0 * (1.0 - base) * (1.0 - blend), step(0.5, base));
                    }

                    vec4 triplanarTexture(sampler2D pMap, vec3 pWorldPos, vec3 pWorldNormal, vec2 pOffset, vec2 pScale) {
                        vec3 blending = abs(pWorldNormal);
                        blending /= max(blending.x + blending.y + blending.z, 0.0001);
                        vec4 x = texture2D(pMap, pWorldPos.yz * pScale + pOffset);
                        vec4 y = texture2D(pMap, pWorldPos.xz * pScale + pOffset);
                        vec4 z = texture2D(pMap, pWorldPos.xy * pScale + pOffset);
                        return x * blending.x + y * blending.y + z * blending.z;
                    }

                    vec2 rotateLayerUvTile(vec2 uv, float angle) {
                        vec2 tileOrigin = floor(uv);
                        vec2 localUv = fract(uv) - vec2(0.5);
                        float sine = sin(angle);
                        float cosine = cos(angle);
                        vec2 rotatedUv = vec2(
                            cosine * localUv.x - sine * localUv.y,
                            sine * localUv.x + cosine * localUv.y
                        ) + vec2(0.5);
                        return tileOrigin + rotatedUv;
                    }

                    vec2 applyLayerUvMotion(vec2 uv, vec2 scrollSpeed, float rotationSpeed, float time) {
                        vec2 animatedUv = uv + scrollSpeed * time;
                        if (abs(rotationSpeed) > 0.00001) {
                            return rotateLayerUvTile(animatedUv, rotationSpeed * time);
                        }
                        return animatedUv;
                    }

                    vec2 applyLayerSpriteUv(vec2 uv, vec2 spriteGrid, vec2 spriteFlip, float frame) {
                        vec2 safeGrid = max(spriteGrid, vec2(1.0));
                        float columns = safeGrid.x;
                        float rows = safeGrid.y;
                        float safeFrame = max(frame, 0.0);
                        float column = mod(safeFrame, columns);
                        // Sprite sheets in the editor are authored/read top-to-bottom,
                        // while UV space addresses tiles from the bottom row upward.
                        // Invert the row index here so play mode matches the editor.
                        float row = min(floor(safeFrame / columns), rows - 1.0);
                        vec2 localUv = fract(uv);
                        // With flipY disabled on imported textures, UV space still needs
                        // a local V flip so each selected tile matches the editor preview.
                        localUv.y = fract(1.0 - localUv.y);
                        bool shouldFlipX = (spriteFlip.x > 0.5);
                        if (spriteFlip.y > 0.5) {
                            localUv.y = fract(1.0 - localUv.y);
                        }
                        // When a sprite sheet is viewed from the back side of a double-sided plane,
                        // the image appears mirrored horizontally. Mirror only the local frame U so
                        // the sprite keeps the same readable orientation in play mode.
                        if (!gl_FrontFacing) {
                            shouldFlipX = !shouldFlipX;
                        }
                        if (shouldFlipX) {
                            localUv.x = fract(1.0 - localUv.x);
                        }
                        // Preserve the same tile orientation as the regular layer sample path.
                        return (localUv + vec2(column, row)) / safeGrid;
                    }

                    mat3 getLayerTangentFrame(vec3 eye_pos, vec3 surf_norm, vec2 uv) {
                        vec3 q0 = dFdx(eye_pos.xyz);
                        vec3 q1 = dFdy(eye_pos.xyz);
                        vec2 st0 = dFdx(uv.st);
                        vec2 st1 = dFdy(uv.st);
                        vec3 N = surf_norm;
                        vec3 q1perp = cross(q1, N);
                        vec3 q0perp = cross(N, q0);
                        vec3 T = q1perp * st0.x + q0perp * st1.x;
                        vec3 B = q1perp * st0.y + q0perp * st1.y;
                        float det = max(dot(T, T), dot(B, B));
                        float scale = (det == 0.0) ? 0.0 : inversesqrt(det);
                        return mat3(T * scale, B * scale, N);
                    }

                    vec3 decodeLayerNormal(vec4 texColor) {
                        return normalize(texColor.xyz * 2.0 - 1.0);
                    }

                    float layerDepthToViewDistance(float depthSample) {
                        float clampedDepth = clamp(depthSample, 0.0, 1.0);
                        if (uLayerSceneDepthPerspective == 1) {
                            float zNdc = clampedDepth * 2.0 - 1.0;
                            return (2.0 * uLayerSceneCameraNear * uLayerSceneCameraFar) /
                                max(
                                    uLayerSceneCameraFar + uLayerSceneCameraNear - zNdc * (uLayerSceneCameraFar - uLayerSceneCameraNear),
                                    0.00001
                                );
                        }
                        return mix(uLayerSceneCameraNear, uLayerSceneCameraFar, clampedDepth);
                    }

                    float remapLayerRampFactor(float factor, float rampPosition) {
                        float safeFactor = clamp(factor, 0.0, 1.0);
                        float safeRampPosition = clamp(rampPosition, 0.0, 1.0);
                        return clamp((safeFactor - safeRampPosition) / max(1.0 - safeRampPosition, 0.0001), 0.0, 1.0);
                    }

                    float sampleLayerDepthFactorFactor(float transition, float hardness) {
                        if (uLayerSceneDepthAvailable == 0) return 0.0;

                        vec2 safeDepthSize = max(uLayerSceneDepthSize, vec2(1.0));
                        vec2 screenUv = gl_FragCoord.xy / safeDepthSize;
                        float fragmentDistance = layerDepthToViewDistance(gl_FragCoord.z);
                        float safeTransition = max(transition, 0.0001);
                        vec2 texelSize = 1.0 / safeDepthSize;
                        float bestContactDistance = 1e20;

                        // Sample a tiny neighborhood so contact can spread over the active
                        // surface instead of only following the occluder silhouette.
                        for (int offsetY = -1; offsetY <= 1; offsetY++) {
                            for (int offsetX = -1; offsetX <= 1; offsetX++) {
                                vec2 pixelOffset = vec2(float(offsetX), float(offsetY));
                                vec2 sampleUv = clamp(screenUv + pixelOffset * texelSize, vec2(0.0), vec2(1.0));
                                float sceneDepthSample = texture2D(uLayerSceneDepth, sampleUv).x;
                                if (sceneDepthSample >= 0.999999) continue;

                                float sceneDistance = layerDepthToViewDistance(sceneDepthSample);
                                float depthGap = abs(sceneDistance - fragmentDistance);
                                float pixelDistance = length(pixelOffset);
                                float spatialPenalty = pixelDistance * safeTransition * 0.35;
                                float contactDistance = depthGap + spatialPenalty;
                                bestContactDistance = min(bestContactDistance, contactDistance);
                            }
                        }

                        if (bestContactDistance > 1e10) return 0.0;

                        float factor = 1.0 - smoothstep(0.0, safeTransition, bestContactDistance);
                        float hardnessPower = mix(1.0, 4.0, clamp(hardness, 0.0, 1.0));
                        factor = pow(clamp(factor, 0.0, 1.0), hardnessPower);
                        return factor;
                    }

                    float layerHash12(vec2 p) {
                        vec3 p3 = fract(vec3(p.xyx) * 0.1031);
                        p3 += dot(p3, p3.yzx + 33.33);
                        return fract((p3.x + p3.y) * p3.z);
                    }

                    vec2 layerHash22(vec2 p) {
                        return vec2(
                            layerHash12(p + vec2(17.17, 31.31)),
                            layerHash12(p + vec2(47.47, 11.13))
                        );
                    }

                    float layerValueNoise(vec2 p) {
                        vec2 i = floor(p);
                        vec2 f = fract(p);
                        vec2 u = f * f * (3.0 - 2.0 * f);
                        float a = layerHash12(i + vec2(0.0, 0.0));
                        float b = layerHash12(i + vec2(1.0, 0.0));
                        float c = layerHash12(i + vec2(0.0, 1.0));
                        float d = layerHash12(i + vec2(1.0, 1.0));
                        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
                    }

                    float layerNoiseDetail(vec2 p, float detail) {
                        float detailMix = clamp(detail / 8.0, 0.0, 1.0);
                        float n0 = layerValueNoise(p);
                        float n1 = layerValueNoise(p * 2.0 + vec2(11.7, 3.1));
                        float n2 = layerValueNoise(p * 4.0 + vec2(29.3, 17.5));
                        float n3 = layerValueNoise(p * 8.0 + vec2(47.1, 53.9));
                        float fbm = (n0 + 0.5 * n1 + 0.25 * n2 + 0.125 * n3) / 1.875;
                        return mix(n0, fbm, detailMix);
                    }

                    float layerVoronoiDistance(vec2 p, float randomness) {
                        vec2 cell = floor(p);
                        vec2 local = fract(p);
                        float jitter = clamp(randomness, 0.0, 1.0);
                        float minDist = 8.0;
                        for (int y = -1; y <= 1; y++) {
                            for (int x = -1; x <= 1; x++) {
                                vec2 neighbor = vec2(float(x), float(y));
                                vec2 point = neighbor + mix(vec2(0.5), layerHash22(cell + neighbor), jitter);
                                vec2 delta = point - local;
                                minDist = min(minDist, dot(delta, delta));
                            }
                        }
                        return sqrt(minDist);
                    }

                    float sampleProceduralTextureFactor(int textureType, vec3 coord, vec3 scale, float detail, float distortion, float randomness) {
                        vec3 safeScale = vec3(max(scale.x, 0.01), 1.0, max(scale.z, 0.01));
                        vec3 scaledCoord = vec3(coord.x * safeScale.x, coord.y, coord.z * safeScale.z);
                        vec2 p = vec2(
                            scaledCoord.x + scaledCoord.y * 0.73,
                            scaledCoord.z + scaledCoord.y * 0.57
                        );
                        float vertical = scaledCoord.y;
                        float distortionAmount = max(distortion, 0.0);
                        float randomAmount = clamp(randomness, 0.0, 1.0);

                        if (textureType == 0) {
                            vec2 brickP = p;
                            brickP.y *= 0.5;
                            float row = floor(brickP.y);
                            brickP.x += mod(row, 2.0) * mix(0.0, 0.5, randomAmount);
                            vec2 cell = fract(brickP);
                            float mortar = mix(0.03, 0.28, clamp(detail / 8.0, 0.0, 1.0));
                            float edge = min(min(cell.x, 1.0 - cell.x), min(cell.y, 1.0 - cell.y));
                            float wobble = (layerNoiseDetail(vec2(floor(brickP.x), row) + 7.13, detail) - 0.5) * distortionAmount * 0.05;
                            return smoothstep(mortar, mortar + 0.03 + distortionAmount * 0.02, edge + wobble);
                        }

                        if (textureType == 1) {
                            return mod(floor(p.x) + floor(p.y), 2.0);
                        }

                        if (textureType == 2) {
                            float gradient = fract(p.x + vertical * 0.25 + sin(p.y * 6.2831853) * distortionAmount * 0.15);
                            return clamp(gradient, 0.0, 1.0);
                        }

                        if (textureType == 3) {
                            vec2 q = p;
                            float detailScale = mix(2.0, 10.0, clamp(detail / 8.0, 0.0, 1.0));
                            q += vec2(
                                sin(p.y * detailScale + layerNoiseDetail(p * 0.5 + 3.7, detail) * 6.2831853),
                                cos(p.x * detailScale - layerNoiseDetail(p * 0.5 + 9.1, detail) * 6.2831853)
                            ) * distortionAmount * 0.35;
                            return 0.5 + 0.5 * sin(q.x * 3.1 + sin(q.y * 2.3 + detailScale));
                        }

                        if (textureType == 4) {
                            vec2 noiseP = p;
                            if (distortionAmount > 0.0) {
                                noiseP += vec2(
                                    layerNoiseDetail(p + vec2(17.0 + vertical, 5.0), detail),
                                    layerNoiseDetail(p + vec2(3.0, 29.0 + vertical), detail)
                                ) * distortionAmount;
                            }
                            return layerNoiseDetail(noiseP, detail);
                        }

                        if (textureType == 5) {
                            float dist = layerVoronoiDistance(p, randomAmount);
                            return 1.0 - clamp(dist, 0.0, 1.0);
                        }

                        if (textureType == 6) {
                            float waveCoord = mix(p.x + vertical * 0.2, length(p - vec2(0.5 + vertical * 0.05)), randomAmount);
                            waveCoord += (layerNoiseDetail(p + 13.7, detail) - 0.5) * distortionAmount * 2.0;
                            return 0.5 + 0.5 * sin(waveCoord * 6.2831853);
                        }

                        return layerHash12(floor(p));
                    }

                    float sampleLayerFresnelFactor(float ior, float hardness) {
                        vec3 safeWorldNormal = normalize(vWorldNormal);
                        vec3 viewDir = normalize(cameraPosition - vWorldPos);
                        float cosTheta = clamp(abs(dot(safeWorldNormal, viewDir)), 0.0, 1.0);
                        float safeIor = max(ior, 1.0);
                        float r0 = pow((1.0 - safeIor) / (1.0 + safeIor), 2.0);
                        float factor = r0 + (1.0 - r0) * pow(1.0 - cosTheta, 5.0);
                        float hardnessPower = mix(0.75, 4.0, clamp(hardness, 0.0, 1.0));
                        factor = pow(clamp(factor, 0.0, 1.0), hardnessPower);
                        return factor;
                    }

                    vec2 layerDirectionToEquirectUv(vec3 dir) {
                        vec3 safeDir = normalize(dir);
                        vec2 uv = vec2(atan(safeDir.z, safeDir.x), asin(clamp(safeDir.y, -1.0, 1.0)));
                        uv *= vec2(0.15915494309, 0.31830988618);
                        uv += 0.5;
                        uv.y = 1.0 - uv.y;
                        return uv;
                    }

                    vec3 sampleLayerEnvironmentColor(vec3 dir) {
                        if (uLayerEnvironmentAvailable == 0) return uLayerEnvironmentFallback;
                        return texture2D(uLayerEnvironmentMap, layerDirectionToEquirectUv(dir)).rgb;
                    }
                    vec3 sampleLayerSceneCaptureColor(vec3 dir) {
                        vec3 sampledDir = normalize(dir);
                        vec3 sampledColor = sampleLayerEnvironmentColor(sampledDir);
                        if (uLayerSceneCaptureAvailable != 0) {
                            sampledColor = textureCube(uLayerSceneCaptureMap, sampledDir).rgb;
                        }
                        return sampledColor;
                    }
                    vec3 sampleLayerPlanarReflectionColor(vec3 worldPos, vec2 uvOffset, out float planarMask) {
                        if (uLayerPlanarReflectionAvailable == 0) {
                            planarMask = 0.0;
                            return vec3(0.0);
                        }
                        vec4 projected = uLayerPlanarReflectionMatrix * vec4(worldPos, 1.0);
                        if (projected.w <= 0.0001) {
                            planarMask = 0.0;
                            return vec3(0.0);
                        }
                        vec2 uv = projected.xy / projected.w + uvOffset;
                        planarMask = step(0.0, uv.x) * step(0.0, uv.y) * step(uv.x, 1.0) * step(uv.y, 1.0);
                        if (planarMask <= 0.0) return vec3(0.0);
                        return texture2D(uLayerPlanarReflectionMap, uv).rgb;
                    }
                    vec3 sampleLayerSceneColor(vec2 uv, out float sceneMask) {
                        sceneMask = 0.0;
                        if (uLayerSceneColorAvailable == 0) return vec3(0.0);
                        vec2 safeUv = clamp(uv, vec2(0.001), vec2(0.999));
                        sceneMask = step(0.0, safeUv.x) * step(0.0, safeUv.y) * step(safeUv.x, 1.0) * step(safeUv.y, 1.0);
                        return texture2D(uLayerSceneColor, safeUv).rgb;
                    }

                    float sampleLayerProceduralTextureFactor(int textureType, vec3 coord, vec3 scale, float detail, float distortion, float randomness, float hardness) {
                        float factor = clamp(sampleProceduralTextureFactor(textureType, coord, scale, detail, distortion, randomness), 0.0, 1.0);
                        // Keep the default hardness (0.5) neutral so procedural ramps stay linear.
                        float hardnessPower = exp2((clamp(hardness, 0.0, 1.0) - 0.5) * 4.0);
                        factor = pow(factor, hardnessPower);
                        return factor;
                    }

                    vec3 triplanarNormalTexture(sampler2D pMap, vec3 pWorldPos, vec3 pWorldNormal, vec2 pOffset, vec2 pScale) {
                        vec3 blending = abs(pWorldNormal);
                        blending /= max(blending.x + blending.y + blending.z, 0.0001);

                        float signX = (pWorldNormal.x < 0.0) ? -1.0 : 1.0;
                        float signY = (pWorldNormal.y < 0.0) ? -1.0 : 1.0;
                        float signZ = (pWorldNormal.z < 0.0) ? -1.0 : 1.0;

                        vec3 sampleX = decodeLayerNormal(texture2D(pMap, pWorldPos.yz * pScale + pOffset));
                        vec3 sampleY = decodeLayerNormal(texture2D(pMap, pWorldPos.xz * pScale + pOffset));
                        vec3 sampleZ = decodeLayerNormal(texture2D(pMap, pWorldPos.xy * pScale + pOffset));

                        mat3 basisX = mat3(vec3(0.0, 1.0, 0.0), vec3(0.0, 0.0, signX), vec3(signX, 0.0, 0.0));
                        mat3 basisY = mat3(vec3(1.0, 0.0, 0.0), vec3(0.0, 0.0, -signY), vec3(0.0, signY, 0.0));
                        mat3 basisZ = mat3(vec3(1.0, 0.0, 0.0), vec3(0.0, signZ, 0.0), vec3(0.0, 0.0, signZ));

                        vec3 worldNormal = normalize(
                            normalize(basisX * sampleX) * blending.x +
                            normalize(basisY * sampleY) * blending.y +
                            normalize(basisZ * sampleZ) * blending.z
                        );

                        return normalize((viewMatrix * vec4(worldNormal, 0.0)).xyz);
                    }
                ` + shader.fragmentShader;

                const toFloatLiteral = (value, fallback = 0.0) => {
                    const numeric = Number(value);
                    const safe = Number.isFinite(numeric) ? numeric : fallback;
                    return safe.toFixed(6);
                };
                const toVec3Literal = (values, fallback = [1.0, 1.0, 1.0]) => {
                    const source = Array.isArray(values) ? values : fallback;
                    const safe = [0, 1, 2].map((index) => toFloatLiteral(source[index], fallback[index] !== undefined ? fallback[index] : 1.0));
                    return `vec3(${safe.join(', ')})`;
                };
                const toIntLiteral = (value, fallback = 0) => {
                    const numeric = Number(value);
                    if (!Number.isFinite(numeric)) return String(Math.floor(fallback));
                    return String(Math.floor(numeric));
                };
                const toBoolIntLiteral = (value, fallback = false) => {
                    if (value === undefined) return fallback ? '1' : '0';
                    return value ? '1' : '0';
                };
                const defaultProceduralCoordCode = `
                    vec3 proceduralCoord = vec3(vWorldPos.x, vWorldPos.y, vWorldPos.z);
                    #ifdef USE_UV
                        proceduralCoord = vec3(vUv.x, 0.0, vUv.y);
                    #endif
                    #ifdef USE_MAP
                        proceduralCoord = vec3(vMapUv.x, 0.0, vMapUv.y);
                    #endif
                `;
                const buildRampColorSampleCode = (factorExpr, rampPositionExpr, rampColorExprAt, rampStopExprAt, outVar = 'rampColor', directSample = false) => {
                    let segmentCode = '';
                    for (let segmentIndex = 0; segmentIndex < MAX_LAYER_RAMP_COLOR_COUNT - 1; segmentIndex++) {
                        const segmentStartExpr = segmentIndex === 0 ? 'if' : (segmentIndex === MAX_LAYER_RAMP_COLOR_COUNT - 2 ? 'else' : 'else if');
                        const previousStopExpr = `clamp(${rampStopExprAt(segmentIndex)}, 0.0, 1.0)`;
                        const nextStopExpr = `clamp(${rampStopExprAt(segmentIndex + 1)}, 0.0, 1.0)`;
                        const mixAmountExpr = `clamp((rampSample - ${previousStopExpr}) / max(${nextStopExpr} - ${previousStopExpr}, 0.0001), 0.0, 1.0)`;
                        const conditionExpr = segmentIndex === MAX_LAYER_RAMP_COLOR_COUNT - 2
                            ? ''
                            : ` (rampSample <= ${nextStopExpr})`;
                        segmentCode += `
                            ${segmentStartExpr}${conditionExpr} {
                                ${outVar} = mix(${rampColorExprAt(segmentIndex)}, ${rampColorExprAt(segmentIndex + 1)}, ${mixAmountExpr});
                            }
                        `;
                    }

                    const rampSampleExpr = directSample
                        ? `clamp(${factorExpr}, 0.0, 1.0)`
                        : `remapLayerRampFactor(${factorExpr}, ${rampPositionExpr})`;

                    return `
                        float rampSample = ${rampSampleExpr};
                        vec3 ${outVar} = ${rampColorExprAt(MAX_LAYER_RAMP_COLOR_COUNT - 1)};
                        ${segmentCode}
                    `;
                };
                const buildProceduralSourceSampleCode = (sourceType, sample) => {
                    if (sourceType === 1) {
                        const rampCode = buildRampColorSampleCode(
                            isDepthPass ? sample.rampPosition : 'layerSourceFactor',
                            sample.rampPosition,
                            sample.rampColorAt,
                            sample.rampStopAt,
                            'layerSourceColor',
                            isDepthPass
                        );
                        return `
                            float layerSourceFactor = ${isDepthPass
                                ? 'clamp(' + sample.opacity + ', 0.0, 1.0)'
                                : `sampleLayerDepthFactorFactor(${sample.transition}, ${sample.hardness})`};
                            ${rampCode}
                            vec4 texColor = vec4(layerSourceColor, layerSourceFactor);
                        `;
                    }
                    if (sourceType === 2) {
                        return `vec4 texColor = ${sample.vertexColorExpr};`;
                    }
                    if (sourceType === 4) {
                        return `
                            float layerSourceFactor = sampleLayerFresnelFactor(
                                ${sample.ior},
                                ${sample.hardness}
                            );
                            ${buildRampColorSampleCode(
                                'layerSourceFactor',
                                sample.rampPosition,
                                sample.rampColorAt,
                                sample.rampStopAt,
                                'layerSourceColor'
                            )}
                            vec4 texColor = vec4(layerSourceColor, layerSourceFactor);
                        `;
                    }
                    if (sourceType === 5) {
                        return `
                            ${sample.coordCode || defaultProceduralCoordCode}
                            if (${sample.motionEnabledExpr || '0'} == 1) {
                                vec3 proceduralMotionSpeed = ${sample.motionSpeedExpr || 'vec3(0.0)'};
                                proceduralCoord += vec3(proceduralMotionSpeed.x, 0.0, proceduralMotionSpeed.z) * uTime;
                            }
                            float layerSourceFactor = sampleLayerProceduralTextureFactor(
                                ${sample.proceduralTextureType},
                                proceduralCoord,
                                ${sample.proceduralScale},
                                ${sample.proceduralDetail},
                                ${sample.proceduralDistortion},
                                ${sample.proceduralRandomness},
                                ${sample.hardness}
                            );
                            ${buildRampColorSampleCode(
                                'layerSourceFactor',
                                sample.rampPosition,
                                sample.rampColorAt,
                                sample.rampStopAt,
                                'layerSourceColor',
                                true
                            )}
                            vec4 texColor = vec4(layerSourceColor, layerSourceFactor);
                        `;
                    }
                    return '';
                };
                const buildProceduralLiteralSampleCode = (sourceType, node, fallbackColorExpr = 'vec3(1.0)') => {
                    const rampColors = getLayerRampColorHexes(node);
                    const rampStops = getLayerRampStopPositions(node, rampColors.length);
                    const paddedRampColorLiterals = [];
                    const paddedRampStopLiterals = [];
                    for (let stopIndex = 0; stopIndex < MAX_LAYER_RAMP_COLOR_COUNT; stopIndex++) {
                        const sourceColor = stopIndex < rampColors.length ? rampColors[stopIndex] : rampColors[rampColors.length - 1];
                        const sourceStop = stopIndex < rampStops.length ? rampStops[stopIndex] : rampStops[rampStops.length - 1];
                        paddedRampColorLiterals.push(`vec3(${colorHexToRgb(sourceColor, '#ffffff').map((value) => toFloatLiteral(value)).join(', ')})`);
                        paddedRampStopLiterals.push(toFloatLiteral(sourceStop, 1.0));
                    }
                    if (sourceType === 1) {
                        return `
                            float layerSourceFactor = ${isDepthPass
                                ? `clamp(${toFloatLiteral(node && node.depthFactorOpacity, 1.0)}, 0.0, 1.0)`
                                : `sampleLayerDepthFactorFactor(${toFloatLiteral(node && node.depthFactorTransition, 0.25)}, ${toFloatLiteral(node && node.depthFactorHardness, 0.5)})`};
                            ${buildRampColorSampleCode(
                                isDepthPass ? toFloatLiteral(node && node.depthFactorRampPosition, 0.5) : 'layerSourceFactor',
                                toFloatLiteral(node && node.depthFactorRampPosition, 0.5),
                                (stopIndex) => paddedRampColorLiterals[stopIndex],
                                (stopIndex) => paddedRampStopLiterals[stopIndex],
                                'layerSourceColor',
                                isDepthPass
                            )}
                            vec4 texColor = vec4(layerSourceColor, layerSourceFactor);
                        `;
                    }
                    if (sourceType === 2) {
                        return `vec4 texColor = ${getVertexPaintSampleExpression(node)};`;
                    }
                    if (sourceType === 4) {
                        return `
                            float layerSourceFactor = sampleLayerFresnelFactor(
                                ${toFloatLiteral(node && node.fresnelIor, 1.45)},
                                ${toFloatLiteral(node && node.depthFactorHardness, 0.5)}
                            );
                            ${buildRampColorSampleCode(
                                'layerSourceFactor',
                                toFloatLiteral(node && node.depthFactorRampPosition, 0.5),
                                (stopIndex) => paddedRampColorLiterals[stopIndex],
                                (stopIndex) => paddedRampStopLiterals[stopIndex],
                                'layerSourceColor'
                            )}
                            vec4 texColor = vec4(layerSourceColor, layerSourceFactor);
                        `;
                    }
                    if (sourceType === 5) {
                        return `
                            ${defaultProceduralCoordCode}
                            float layerSourceFactor = sampleLayerProceduralTextureFactor(
                                ${toIntLiteral(node && node.proceduralTextureType, 0)},
                                proceduralCoord,
                                ${toVec3Literal(getLayerProceduralScaleVector(node), [5.0, 5.0, 5.0])},
                                ${toFloatLiteral(node && node.proceduralDetail, 2.0)},
                                ${toFloatLiteral(node && node.proceduralDistortion, 0.0)},
                                ${toFloatLiteral(node && node.proceduralRandomness, 0.5)},
                                ${toFloatLiteral(node && node.depthFactorHardness, 0.5)}
                            );
                            ${buildRampColorSampleCode(
                                'layerSourceFactor',
                                toFloatLiteral(node && node.depthFactorRampPosition, 0.5),
                                (stopIndex) => paddedRampColorLiterals[stopIndex],
                                (stopIndex) => paddedRampStopLiterals[stopIndex],
                                'layerSourceColor',
                                true
                            )}
                            vec4 texColor = vec4(layerSourceColor, layerSourceFactor);
                        `;
                    }
                    return `vec4 texColor = vec4(${fallbackColorExpr}, 1.0);`;
                };
                const getLayerSourceUseAlphaExpr = (sourceType, bitmapExpr) => {
                    if (sourceType === 0) return bitmapExpr;
                    if (sourceType === 2) return '1';
                    return '0';
                };
                const getLayerSourceMaskValueExpr = (sourceType) => {
                    if (sourceType === 1 || sourceType === 4 || sourceType === 5) return 'texColor.a';
                    return 'dot(texColor.rgb, vec3(0.299, 0.587, 0.114))';
                };
                const buildBlendBlock = (resultVar, maskVar, blendExpr, opacityExpr, useAlphaExpr, alphaThresholdExpr, invertMaskExpr, opticsReflectionExpr = "0.0", opticsRefractionExpr = "0.0", opticsSourceExpr = "0", opticsReflectionModeExpr = "0", opticsIorExpr = "1.45", maskValueExpr = "dot(texColor.rgb, vec3(0.299, 0.587, 0.114))") => `
                        float alpha = texColor.a * ${opacityExpr};
                        if (${useAlphaExpr} == 0) alpha = ${opacityExpr};
                        if (${blendExpr} == 6) {
                            float maskValue = ${maskValueExpr};
                            if (${invertMaskExpr} == 1) maskValue = 1.0 - maskValue;
                            float maskStrength = clamp(${opacityExpr}, 0.0, 1.0);
                            ${maskVar} *= mix(1.0, clamp(maskValue, 0.0, 1.0), maskStrength);
                            ${maskVar} = clamp(${maskVar}, 0.0, 1.0);
                        } else {
                            alpha *= ${maskVar};

                            // Only Cutout uses per-layer hard thresholding.
                            // For regular alpha blends we keep smooth opacity to avoid artifacts.
                            float alphaThreshold = (${blendExpr} == 4) ? clamp(${alphaThresholdExpr}, 0.0, 1.0) : 0.0;
                            if (alpha < alphaThreshold) {
                                if (${blendExpr} == 4) discard;
                                else alpha = 0.0;
                            }

                            if (${blendExpr} == 0) {
                                ${resultVar}.rgb = mix(${resultVar}.rgb, texColor.rgb, alpha);
                                ${resultVar}.a = alpha + ${resultVar}.a * (1.0 - alpha);
                            }
                            else if (${blendExpr} == 1) {
                                float bA = alpha;
                                vec3 mulResult = ${resultVar}.rgb * texColor.rgb;
                                ${resultVar}.rgb = mix(${resultVar}.rgb, mulResult, bA);
                                ${resultVar}.a = bA + ${resultVar}.a * (1.0 - bA);
                            }
                            else if (${blendExpr} == 2) {
                                float bA = alpha;
                                ${resultVar}.rgb = ${resultVar}.rgb + texColor.rgb * bA;
                                ${resultVar}.a = max(${resultVar}.a, bA * max(max(texColor.r, texColor.g), texColor.b));
                            }
                            else if (${blendExpr} == 3) ${resultVar}.rgb = mix(${resultVar}.rgb, blendOverlay(${resultVar}.rgb, texColor.rgb), alpha);
                            else if (${blendExpr} == 4) {
                                ${resultVar}.rgb = texColor.rgb;
                                ${resultVar}.a = 1.0;
                            }

                            float layerOpticsReflectionStrength = clamp(${opticsReflectionExpr}, 0.0, 1.0) * alpha * (uLayerOpticsDisabled == 0 ? 1.0 : 0.0);
                            if (layerOpticsReflectionStrength > 0.0001) {
                                if (${opticsSourceExpr} == 1) {
                                    if (${opticsReflectionModeExpr} == 1) {
                                        layerPlanarReflectionTint += texColor.rgb * layerOpticsReflectionStrength;
                                        layerPlanarReflectionWeight += layerOpticsReflectionStrength;
                                        layerPlanarReflectionIor += clamp(${opticsIorExpr}, 1.0, 4.0) * layerOpticsReflectionStrength;
                                    } else {
                                        layerSceneReflectionTint += texColor.rgb * layerOpticsReflectionStrength;
                                        layerSceneReflectionWeight += layerOpticsReflectionStrength;
                                        layerSceneReflectionIor += clamp(${opticsIorExpr}, 1.0, 4.0) * layerOpticsReflectionStrength;
                                    }
                                } else {
                                    layerEnvironmentReflectionTint += texColor.rgb * layerOpticsReflectionStrength;
                                    layerEnvironmentReflectionWeight += layerOpticsReflectionStrength;
                                    layerEnvironmentReflectionIor += clamp(${opticsIorExpr}, 1.0, 4.0) * layerOpticsReflectionStrength;
                                }
                            }

                            float layerOpticsRefractionStrength = clamp(${opticsRefractionExpr}, 0.0, 1.0) * alpha * (uLayerOpticsDisabled == 0 ? 1.0 : 0.0);
                            if (layerOpticsRefractionStrength > 0.0001) {
                                if (${opticsSourceExpr} == 1) {
                                    layerSceneRefractionTint += texColor.rgb * layerOpticsRefractionStrength;
                                    layerSceneRefractionWeight += layerOpticsRefractionStrength;
                                    layerSceneRefractionIor += clamp(${opticsIorExpr}, 1.0, 4.0) * layerOpticsRefractionStrength;
                                } else {
                                    layerEnvironmentRefractionTint += texColor.rgb * layerOpticsRefractionStrength;
                                    layerEnvironmentRefractionWeight += layerOpticsRefractionStrength;
                                    layerEnvironmentRefractionIor += clamp(${opticsIorExpr}, 1.0, 4.0) * layerOpticsRefractionStrength;
                                }
                            }
                        }
                `;
                const shouldEmitColorNode = (node) => {
                    if (!node) return false;
                    const mode = getBlendMode(node);
                    if (mode === 5) return false;
                    if (mode === 6) return hasEffectiveLayerOpacity(node);
                    if (mode !== 4 && !hasEffectiveLayerOpacity(node)) return false;
                    return true;
                };
                const buildLeafColorNodeCode = (layerNode, layerIndex, resultVar, maskVar) => {
                    const sourceType = getLayerSourceType(layerNode);
                    const texColorCode = sourceType === 0
                        ? `
                        vec2 layerUv = vec2(0.5);
                        vec4 texColor = vec4(1.0);
                        int mType = uLayerMappings[${layerIndex}];

                        if (mType == 0) {
                            #ifdef USE_UV
                                layerUv = vUv;
                            #endif
                            #ifdef USE_MAP
                                layerUv = vMapUv;
                            #endif
                        } else if (mType == 1) {
                            #ifdef USE_UV2
                                layerUv = vUv2;
                            #else
                                #ifdef USE_UV
                                    layerUv = vUv;
                                #endif
                            #endif
                        }

                        if (mType < 2) {
                            layerUv = layerUv * uLayerScales[${layerIndex}] + uLayerOffsets[${layerIndex}];
                            vec2 sampledLayerUv = layerUv;
                            if (uLayerUvMotionEnabled[${layerIndex}] == 1) {
                                sampledLayerUv = applyLayerUvMotion(sampledLayerUv, uLayerUvScrollSpeeds[${layerIndex}], uLayerUvRotationSpeeds[${layerIndex}], uTime);
                            }
                            if (uLayerSpriteEnabled[${layerIndex}] == 1) {
                                sampledLayerUv = applyLayerSpriteUv(sampledLayerUv, uLayerSpriteGrids[${layerIndex}], uLayerSpriteFlips[${layerIndex}], uLayerSpriteFrames[${layerIndex}]);
                            }
                            texColor = texture2D(uLayers[${layerIndex}], sampledLayerUv);
                        } else {
                            texColor = triplanarTexture(uLayers[${layerIndex}], vWorldPos, vWorldNormal, uLayerOffsets[${layerIndex}], uLayerScales[${layerIndex}]);
                        }
                        `
                        : buildProceduralSourceSampleCode(sourceType, {
                            transition: `uLayerDepthFactorTransitions[${layerIndex}]`,
                            rampPosition: `uLayerDepthFactorRampPositions[${layerIndex}]`,
                            rampColorAt: (stopIndex) => `uLayerDepthFactorRampColors[${layerIndex * MAX_LAYER_RAMP_COLOR_COUNT + stopIndex}]`,
                            rampStopAt: (stopIndex) => `uLayerDepthFactorRampStopPositions[${layerIndex * MAX_LAYER_RAMP_COLOR_COUNT + stopIndex}]`,
                            hardness: `uLayerDepthFactorHardness[${layerIndex}]`,
                            opacity: `uLayerDepthFactorOpacities[${layerIndex}]`,
                            nearColor: `uLayerDepthFactorNearColors[${layerIndex}]`,
                            farColor: `uLayerDepthFactorFarColors[${layerIndex}]`,
                            vertexColorExpr: getVertexPaintSampleExpression(layerNode),
                            ior: `uLayerFresnelIors[${layerIndex}]`,
                            proceduralTextureType: `uLayerProceduralTextureTypes[${layerIndex}]`,
                            proceduralScale: `uLayerProceduralScales[${layerIndex}]`,
                            proceduralDetail: `uLayerProceduralDetails[${layerIndex}]`,
                            proceduralDistortion: `uLayerProceduralDistortions[${layerIndex}]`,
                            proceduralRandomness: `uLayerProceduralRandomness[${layerIndex}]`,
                            motionEnabledExpr: `uLayerProceduralMotionEnabled[${layerIndex}]`,
                            motionSpeedExpr: `uLayerProceduralScrollSpeeds[${layerIndex}]`
                        });

                    return `
                    {
                        ${texColorCode}

                        ${buildBlendBlock(
                            resultVar,
                            maskVar,
                            `uLayerBlends[${layerIndex}]`,
                            `uLayerOpacities[${layerIndex}]`,
                            getLayerSourceUseAlphaExpr(sourceType, `uLayerAlphasEnabled[${layerIndex}]`),
                            `uLayerAlphaThresholds[${layerIndex}]`,
                            `uLayerMaskInverts[${layerIndex}]`,
                            `uLayerOpticsReflection[${layerIndex}]`,
                            `uLayerOpticsRefraction[${layerIndex}]`,
                            `uLayerOpticsSources[${layerIndex}]`,
                            `uLayerOpticsReflectionModes[${layerIndex}]`,
                            `uLayerOpticsIors[${layerIndex}]`,
                            getLayerSourceMaskValueExpr(sourceType)
                        )}
                    }
                `;
                };
                let folderCodeCounter = 0;
                const buildCompositeColorNodeCode = (nodes, resultVar, maskVar) => {
                    if (!Array.isArray(nodes) || nodes.length === 0) return '';

                    let code = '';
                    nodes.forEach((node) => {
                        if (!shouldEmitColorNode(node)) return;

                        if (node && node.isFolder) {
                            const folderId = folderCodeCounter++;
                            const folderResultVar = `folderCompositeResult_${folderId}`;
                            const folderMaskVar = `folderCompositeMask_${folderId}`;
                            const childNodes = Array.isArray(node.children) ? node.children : [];
                            const childCode = buildCompositeColorNodeCode(childNodes, folderResultVar, folderMaskVar);
                            const folderBlendMode = getBlendMode(node);
                            const folderSourceType = getLayerSourceType(node);
                            const folderUseAlpha = node && node.useAlpha !== undefined ? !!node.useAlpha : true;
                            const folderRuntimeIndex = runtimeFolderNodeIndexMap.get(node);
                            const folderOpacityExpr = (folderRuntimeIndex !== undefined && folderRuntimeIndex >= 0)
                                ? `uFolderOpacities[${folderRuntimeIndex}]`
                                : toFloatLiteral(getLayerOpacity(node), 1.0);
                            const folderTexColorExpr = (folderRuntimeIndex !== undefined && folderRuntimeIndex >= 0)
                                ? (folderSourceType !== 0
                                    ? buildProceduralSourceSampleCode(folderSourceType, {
                                        transition: `uFolderDepthFactorTransitions[${folderRuntimeIndex}]`,
                                        rampPosition: `uFolderDepthFactorRampPositions[${folderRuntimeIndex}]`,
                                        rampColorAt: (stopIndex) => `uFolderDepthFactorRampColors[${folderRuntimeIndex * MAX_LAYER_RAMP_COLOR_COUNT + stopIndex}]`,
                                        rampStopAt: (stopIndex) => `uFolderDepthFactorRampStopPositions[${folderRuntimeIndex * MAX_LAYER_RAMP_COLOR_COUNT + stopIndex}]`,
                                        hardness: `uFolderDepthFactorHardness[${folderRuntimeIndex}]`,
                                        opacity: `uFolderDepthFactorOpacities[${folderRuntimeIndex}]`,
                                        nearColor: `uFolderDepthFactorNearColors[${folderRuntimeIndex}]`,
                                        farColor: `uFolderDepthFactorFarColors[${folderRuntimeIndex}]`,
                                        vertexColorExpr: getVertexPaintSampleExpression(node),
                                        ior: `uFolderFresnelIors[${folderRuntimeIndex}]`,
                                        proceduralTextureType: `uFolderProceduralTextureTypes[${folderRuntimeIndex}]`,
                                        proceduralScale: `uFolderProceduralScales[${folderRuntimeIndex}]`,
                                        proceduralDetail: `uFolderProceduralDetails[${folderRuntimeIndex}]`,
                                        proceduralDistortion: `uFolderProceduralDistortions[${folderRuntimeIndex}]`,
                                        proceduralRandomness: `uFolderProceduralRandomness[${folderRuntimeIndex}]`,
                                        motionEnabledExpr: '0',
                                        motionSpeedExpr: 'vec3(0.0)'
                                    })
                                    : `vec4 texColor = ${folderResultVar};`)
                                : (folderSourceType !== 0
                                    ? buildProceduralLiteralSampleCode(folderSourceType, node)
                                    : `vec4 texColor = ${folderResultVar};`);
                            if (folderSourceType === 0 && !childCode && folderUseAlpha && folderBlendMode !== 4 && folderBlendMode !== 6) return;
                            code += `
                    {
                        vec4 ${folderResultVar} = vec4(0.0);
                        float ${folderMaskVar} = 1.0;
                        ${folderSourceType !== 0 ? '' : childCode}
                        ${folderTexColorExpr}
                        ${buildBlendBlock(
                            resultVar,
                            maskVar,
                            toIntLiteral(folderBlendMode, 0),
                            folderOpacityExpr,
                            getLayerSourceUseAlphaExpr(folderSourceType, toBoolIntLiteral(node && node.useAlpha, true)),
                            toFloatLiteral(node && node.alphaThreshold, 0.15),
                            toBoolIntLiteral(node && node.invertMask, false),
                            (folderRuntimeIndex !== undefined && folderRuntimeIndex >= 0) ? `uFolderOpticsReflection[${folderRuntimeIndex}]` : toFloatLiteral(getLayerOpticsStrength(node, 'opticsReflection'), 0.0),
                            (folderRuntimeIndex !== undefined && folderRuntimeIndex >= 0) ? `uFolderOpticsRefraction[${folderRuntimeIndex}]` : toFloatLiteral(getLayerOpticsStrength(node, 'opticsRefraction'), 0.0),
                            (folderRuntimeIndex !== undefined && folderRuntimeIndex >= 0) ? `uFolderOpticsSources[${folderRuntimeIndex}]` : toIntLiteral(getLayerOpticsSource(node), 0),
                            (folderRuntimeIndex !== undefined && folderRuntimeIndex >= 0) ? `uFolderOpticsReflectionModes[${folderRuntimeIndex}]` : toIntLiteral(this._getLayerOpticsReflectionMode(node), 0),
                            (folderRuntimeIndex !== undefined && folderRuntimeIndex >= 0) ? `uFolderOpticsIors[${folderRuntimeIndex}]` : toFloatLiteral(getLayerOpticsIor(node), 1.45),
                            getLayerSourceMaskValueExpr(folderSourceType)
                        )}
                    }
                            `;
                            return;
                        }

                        const runtimeIndex = runtimeNodeIndexMap.get(node);
                        if (runtimeIndex === undefined) return;
                        code += buildLeafColorNodeCode(node, runtimeIndex, resultVar, maskVar);
                    });
                    return code;
                };
                const buildColorLayerCode = (nodes, resultVar, maskVar) => {
                    if (!Array.isArray(nodes) || nodes.length === 0) return '';

                    let code = '';
                    nodes.forEach((node) => {
                        if (!shouldEmitColorNode(node)) return;

                        if (node && node.isFolder) {
                            const folderId = folderCodeCounter++;
                            const folderResultVar = `folderResult_${folderId}`;
                            const folderMaskVar = `folderMask_${folderId}`;
                            const childNodes = Array.isArray(node.children) ? node.children : [];
                            const childCode = buildColorLayerCode(childNodes, folderResultVar, folderMaskVar);
                            const folderBlendMode = getBlendMode(node);
                            const folderSourceType = getLayerSourceType(node);
                            const folderUseAlpha = node && node.useAlpha !== undefined ? !!node.useAlpha : true;
                            const folderRuntimeIndex = runtimeFolderNodeIndexMap.get(node);
                            const folderOpacityExpr = (folderRuntimeIndex !== undefined && folderRuntimeIndex >= 0)
                                ? `uFolderOpacities[${folderRuntimeIndex}]`
                                : toFloatLiteral(getLayerOpacity(node), 1.0);
                            const folderTexColorExpr = (folderRuntimeIndex !== undefined && folderRuntimeIndex >= 0)
                                ? (folderSourceType !== 0
                                    ? buildProceduralSourceSampleCode(folderSourceType, {
                                        transition: `uFolderDepthFactorTransitions[${folderRuntimeIndex}]`,
                                        rampPosition: `uFolderDepthFactorRampPositions[${folderRuntimeIndex}]`,
                                        rampColorAt: (stopIndex) => `uFolderDepthFactorRampColors[${folderRuntimeIndex * MAX_LAYER_RAMP_COLOR_COUNT + stopIndex}]`,
                                        rampStopAt: (stopIndex) => `uFolderDepthFactorRampStopPositions[${folderRuntimeIndex * MAX_LAYER_RAMP_COLOR_COUNT + stopIndex}]`,
                                        hardness: `uFolderDepthFactorHardness[${folderRuntimeIndex}]`,
                                        opacity: `uFolderDepthFactorOpacities[${folderRuntimeIndex}]`,
                                        nearColor: `uFolderDepthFactorNearColors[${folderRuntimeIndex}]`,
                                        farColor: `uFolderDepthFactorFarColors[${folderRuntimeIndex}]`,
                                        vertexColorExpr: getVertexPaintSampleExpression(node),
                                        ior: `uFolderFresnelIors[${folderRuntimeIndex}]`,
                                        proceduralTextureType: `uFolderProceduralTextureTypes[${folderRuntimeIndex}]`,
                                        proceduralScale: `uFolderProceduralScales[${folderRuntimeIndex}]`,
                                        proceduralDetail: `uFolderProceduralDetails[${folderRuntimeIndex}]`,
                                        proceduralDistortion: `uFolderProceduralDistortions[${folderRuntimeIndex}]`,
                                        proceduralRandomness: `uFolderProceduralRandomness[${folderRuntimeIndex}]`,
                                        motionEnabledExpr: '0',
                                        motionSpeedExpr: 'vec3(0.0)'
                                    })
                                    : `vec4 texColor = ${folderResultVar};`)
                                : (folderSourceType !== 0
                                    ? buildProceduralLiteralSampleCode(folderSourceType, node)
                                    : `vec4 texColor = ${folderResultVar};`);
                            if (folderSourceType === 0 && !childCode && folderUseAlpha && folderBlendMode !== 4 && folderBlendMode !== 6) return;
                            code += `
                    {
                        vec4 ${folderResultVar} = vec4(0.0);
                        float ${folderMaskVar} = 1.0;
                        ${folderSourceType !== 0 ? '' : childCode}
                        ${folderTexColorExpr}
                        ${buildBlendBlock(
                            resultVar,
                            maskVar,
                            toIntLiteral(folderBlendMode, 0),
                            folderOpacityExpr,
                            getLayerSourceUseAlphaExpr(folderSourceType, toBoolIntLiteral(node && node.useAlpha, true)),
                            toFloatLiteral(node && node.alphaThreshold, 0.15),
                            toBoolIntLiteral(node && node.invertMask, false),
                            '0.0',
                            '0.0',
                            '0',
                            '0',
                            '1.45',
                            getLayerSourceMaskValueExpr(folderSourceType)
                        )}
                    }
                            `;
                            return;
                        }

                        const runtimeIndex = runtimeNodeIndexMap.get(node);
                        if (runtimeIndex === undefined) return;
                        code += buildLeafColorNodeCode(node, runtimeIndex, resultVar, maskVar);
                    });
                    return code;
                };

                let layerLoop = `
                    vec3 baseColor = ${useAdditiveRenderState ? "vec3(0.0)" : "uDiffuseBase"};

                    vec4 layerResult = vec4(baseColor, ${useAdditiveRenderState ? "0.0" : "uBaseOpacity"});
                    float layerMask = 1.0;
                    vec3 layerEnvironmentReflectionTint = vec3(0.0);
                    float layerEnvironmentReflectionWeight = 0.0;
                    float layerEnvironmentReflectionIor = 0.0;
                    vec3 layerSceneReflectionTint = vec3(0.0);
                    float layerSceneReflectionWeight = 0.0;
                    float layerSceneReflectionIor = 0.0;
                    vec3 layerPlanarReflectionTint = vec3(0.0);
                    float layerPlanarReflectionWeight = 0.0;
                    float layerPlanarReflectionIor = 0.0;
                    vec3 layerEnvironmentRefractionTint = vec3(0.0);
                    float layerEnvironmentRefractionWeight = 0.0;
                    float layerEnvironmentRefractionIor = 0.0;
                    vec3 layerSceneRefractionTint = vec3(0.0);
                    float layerSceneRefractionWeight = 0.0;
                    float layerSceneRefractionIor = 0.0;
                `;
                layerLoop += buildColorLayerCode(layerTree, 'layerResult', 'layerMask');
                layerLoop += `
                    // Multiply bakes diffuseColor into its own formula above.
                    // Normal-map layers are applied later, after normal_fragment_maps.
                    // Write the color result back to diffuseColor for the rest of the pipeline.
                    diffuseColor = layerResult;
                `;

                let normalLayerLoop = "";
                const normalLayerEntries = flattenTextureLayerTree(layerTree, {
                    includeFolders: true,
                    includeLayers: true,
                    includeCollapsedChildren: true
                })
                    .map((entry) => ({
                        entry,
                        layer: entry && entry.node,
                        runtimeIndex: runtimeLayerPathIndexMap.get(entry.path),
                        runtimeFolderIndex: runtimeFolderNodeIndexMap.get(entry && entry.node),
                        folderOpacityMultiplier: getFolderOpacityChainMultiplier(entry.parentPathArray)
                    }))
                    .filter(({ layer, runtimeIndex, runtimeFolderIndex, folderOpacityMultiplier }) =>
                        getBlendMode(layer) === 5 &&
                        getLayerSourceType(layer) === 0 &&
                        ((layer && layer.isFolder)
                            ? (runtimeFolderIndex !== undefined && runtimeFolderIndex >= 0)
                            : (runtimeIndex !== undefined && runtimeIndex >= 0)) &&
                        (getLayerOpacity(layer) * folderOpacityMultiplier) > MIN_EFFECTIVE_LAYER_OPACITY
                    );

                if (!isDepthPass && !isBasic && normalLayerEntries.length > 0) {
                    normalLayerLoop = `
                    vec3 layeredNormal = normal;
                `;

                    for (const normalEntry of normalLayerEntries) {
                        const layerNode = normalEntry.layer;
                        const folderOpacityMultiplierExpr = toFloatLiteral(normalEntry.folderOpacityMultiplier, 1.0);
                        if (layerNode && layerNode.isFolder) {
                            const folderIndex = normalEntry.runtimeFolderIndex;
                            const folderResultVar = `folderNormalResult_${folderIndex}`;
                            const folderMaskVar = `folderNormalMask_${folderIndex}`;
                            const childNodes = Array.isArray(layerNode.children) ? layerNode.children : [];
                            const compositeCode = buildCompositeColorNodeCode(childNodes, folderResultVar, folderMaskVar);
                            const folderUseAlpha = layerNode && layerNode.useAlpha !== undefined ? !!layerNode.useAlpha : true;
                            normalLayerLoop += `
                        vec4 ${folderResultVar} = vec4(0.5, 0.5, 1.0, 0.0);
                        float ${folderMaskVar} = 1.0;
                        ${compositeCode}
                        {
                            vec4 texColor = ${folderResultVar};
                            vec2 folderNormalUv = vec2(0.5);
                            #ifdef USE_UV
                                folderNormalUv = vUv;
                            #endif
                            #ifdef USE_MAP
                                folderNormalUv = vMapUv;
                            #endif
                            float normalStrength = ${(folderUseAlpha ? `texColor.a` : '1.0')} * uFolderOpacities[${folderIndex}] * ${folderOpacityMultiplierExpr};
                            if (normalStrength > 0.0001) {
                                vec3 mappedNormal = normalize(getLayerTangentFrame(-vViewPosition, layeredNormal, folderNormalUv) * decodeLayerNormal(texColor));
                                layeredNormal = normalize(mix(layeredNormal, mappedNormal, clamp(normalStrength, 0.0, 1.0)));
                            }
                            float normalLayerReflection = clamp(uFolderOpticsReflection[${folderIndex}], 0.0, 1.0) * normalStrength * (uLayerOpticsDisabled == 0 ? 1.0 : 0.0);
                            if (normalLayerReflection > 0.0001) {
                                if (uFolderOpticsSources[${folderIndex}] == 1) {
                                    if (uFolderOpticsReflectionModes[${folderIndex}] == 1) {
                                        layerPlanarReflectionTint += vec3(1.0) * normalLayerReflection;
                                        layerPlanarReflectionWeight += normalLayerReflection;
                                        layerPlanarReflectionIor += clamp(uFolderOpticsIors[${folderIndex}], 1.0, 4.0) * normalLayerReflection;
                                    } else {
                                        layerSceneReflectionTint += vec3(1.0) * normalLayerReflection;
                                        layerSceneReflectionWeight += normalLayerReflection;
                                        layerSceneReflectionIor += clamp(uFolderOpticsIors[${folderIndex}], 1.0, 4.0) * normalLayerReflection;
                                    }
                                } else {
                                    layerEnvironmentReflectionTint += vec3(1.0) * normalLayerReflection;
                                    layerEnvironmentReflectionWeight += normalLayerReflection;
                                    layerEnvironmentReflectionIor += clamp(uFolderOpticsIors[${folderIndex}], 1.0, 4.0) * normalLayerReflection;
                                }
                            }
                            float normalLayerRefraction = clamp(uFolderOpticsRefraction[${folderIndex}], 0.0, 1.0) * normalStrength * (uLayerOpticsDisabled == 0 ? 1.0 : 0.0);
                            if (normalLayerRefraction > 0.0001) {
                                if (uFolderOpticsSources[${folderIndex}] == 1) {
                                    layerSceneRefractionTint += vec3(1.0) * normalLayerRefraction;
                                    layerSceneRefractionWeight += normalLayerRefraction;
                                    layerSceneRefractionIor += clamp(uFolderOpticsIors[${folderIndex}], 1.0, 4.0) * normalLayerRefraction;
                                } else {
                                    layerEnvironmentRefractionTint += vec3(1.0) * normalLayerRefraction;
                                    layerEnvironmentRefractionWeight += normalLayerRefraction;
                                    layerEnvironmentRefractionIor += clamp(uFolderOpticsIors[${folderIndex}], 1.0, 4.0) * normalLayerRefraction;
                                }
                            }
                        }
                    `;
                            continue;
                        }

                        const i = normalEntry.runtimeIndex;
                        normalLayerLoop += `
                        vec2 layerUv = vec2(0.5);
                        vec4 texColor = vec4(0.5, 0.5, 1.0, 1.0);
                        int mType = uLayerMappings[${i}];

                        if (mType == 0) {
                            #ifdef USE_UV
                                layerUv = vUv;
                            #endif
                            #ifdef USE_MAP
                                layerUv = vMapUv;
                            #endif
                        } else if (mType == 1) {
                            #ifdef USE_UV2
                                layerUv = vUv2;
                            #else
                                #ifdef USE_UV
                                    layerUv = vUv;
                                #endif
                            #endif
                        }

                        if (mType < 2) {
                            layerUv = layerUv * uLayerScales[${i}] + uLayerOffsets[${i}];
                            vec2 sampledLayerUv = layerUv;
                            if (uLayerUvMotionEnabled[${i}] == 1) {
                                sampledLayerUv = applyLayerUvMotion(sampledLayerUv, uLayerUvScrollSpeeds[${i}], uLayerUvRotationSpeeds[${i}], uTime);
                            }
                            if (uLayerSpriteEnabled[${i}] == 1) {
                                sampledLayerUv = applyLayerSpriteUv(sampledLayerUv, uLayerSpriteGrids[${i}], uLayerSpriteFlips[${i}], uLayerSpriteFrames[${i}]);
                            }
                            texColor = texture2D(uLayers[${i}], sampledLayerUv);
                            float normalStrength = ((uLayerAlphasEnabled[${i}] == 1) ? texColor.a : 1.0) * uLayerOpacities[${i}] * ${folderOpacityMultiplierExpr};
                            if (normalStrength > 0.0001) {
                                vec3 mappedNormal = normalize(getLayerTangentFrame(-vViewPosition, layeredNormal, sampledLayerUv) * decodeLayerNormal(texColor));
                                layeredNormal = normalize(mix(layeredNormal, mappedNormal, clamp(normalStrength, 0.0, 1.0)));
                            }
                            float normalLayerReflection = clamp(uLayerOpticsReflection[${i}], 0.0, 1.0) * normalStrength * (uLayerOpticsDisabled == 0 ? 1.0 : 0.0);
                            if (normalLayerReflection > 0.0001) {
                                if (uLayerOpticsSources[${i}] == 1) {
                                    if (uLayerOpticsReflectionModes[${i}] == 1) {
                                        layerPlanarReflectionTint += vec3(1.0) * normalLayerReflection;
                                        layerPlanarReflectionWeight += normalLayerReflection;
                                        layerPlanarReflectionIor += clamp(uLayerOpticsIors[${i}], 1.0, 4.0) * normalLayerReflection;
                                    } else {
                                        layerSceneReflectionTint += vec3(1.0) * normalLayerReflection;
                                        layerSceneReflectionWeight += normalLayerReflection;
                                        layerSceneReflectionIor += clamp(uLayerOpticsIors[${i}], 1.0, 4.0) * normalLayerReflection;
                                    }
                                } else {
                                    layerEnvironmentReflectionTint += vec3(1.0) * normalLayerReflection;
                                    layerEnvironmentReflectionWeight += normalLayerReflection;
                                    layerEnvironmentReflectionIor += clamp(uLayerOpticsIors[${i}], 1.0, 4.0) * normalLayerReflection;
                                }
                            }
                            float normalLayerRefraction = clamp(uLayerOpticsRefraction[${i}], 0.0, 1.0) * normalStrength * (uLayerOpticsDisabled == 0 ? 1.0 : 0.0);
                            if (normalLayerRefraction > 0.0001) {
                                if (uLayerOpticsSources[${i}] == 1) {
                                    layerSceneRefractionTint += vec3(1.0) * normalLayerRefraction;
                                    layerSceneRefractionWeight += normalLayerRefraction;
                                    layerSceneRefractionIor += clamp(uLayerOpticsIors[${i}], 1.0, 4.0) * normalLayerRefraction;
                                } else {
                                    layerEnvironmentRefractionTint += vec3(1.0) * normalLayerRefraction;
                                    layerEnvironmentRefractionWeight += normalLayerRefraction;
                                    layerEnvironmentRefractionIor += clamp(uLayerOpticsIors[${i}], 1.0, 4.0) * normalLayerRefraction;
                                }
                            }
                        } else {
                            texColor = triplanarTexture(uLayers[${i}], vWorldPos, vWorldNormal, uLayerOffsets[${i}], uLayerScales[${i}]);
                            float normalStrength = ((uLayerAlphasEnabled[${i}] == 1) ? texColor.a : 1.0) * uLayerOpacities[${i}] * ${folderOpacityMultiplierExpr};
                            if (normalStrength > 0.0001) {
                                vec3 mappedNormal = triplanarNormalTexture(uLayers[${i}], vWorldPos, vWorldNormal, uLayerOffsets[${i}], uLayerScales[${i}]);
                                layeredNormal = normalize(mix(layeredNormal, mappedNormal, clamp(normalStrength, 0.0, 1.0)));
                            }
                            float normalLayerReflection = clamp(uLayerOpticsReflection[${i}], 0.0, 1.0) * normalStrength * (uLayerOpticsDisabled == 0 ? 1.0 : 0.0);
                            if (normalLayerReflection > 0.0001) {
                                if (uLayerOpticsSources[${i}] == 1) {
                                    if (uLayerOpticsReflectionModes[${i}] == 1) {
                                        layerPlanarReflectionTint += vec3(1.0) * normalLayerReflection;
                                        layerPlanarReflectionWeight += normalLayerReflection;
                                        layerPlanarReflectionIor += clamp(uLayerOpticsIors[${i}], 1.0, 4.0) * normalLayerReflection;
                                    } else {
                                        layerSceneReflectionTint += vec3(1.0) * normalLayerReflection;
                                        layerSceneReflectionWeight += normalLayerReflection;
                                        layerSceneReflectionIor += clamp(uLayerOpticsIors[${i}], 1.0, 4.0) * normalLayerReflection;
                                    }
                                } else {
                                    layerEnvironmentReflectionTint += vec3(1.0) * normalLayerReflection;
                                    layerEnvironmentReflectionWeight += normalLayerReflection;
                                    layerEnvironmentReflectionIor += clamp(uLayerOpticsIors[${i}], 1.0, 4.0) * normalLayerReflection;
                                }
                            }
                            float normalLayerRefraction = clamp(uLayerOpticsRefraction[${i}], 0.0, 1.0) * normalStrength * (uLayerOpticsDisabled == 0 ? 1.0 : 0.0);
                            if (normalLayerRefraction > 0.0001) {
                                if (uLayerOpticsSources[${i}] == 1) {
                                    layerSceneRefractionTint += vec3(1.0) * normalLayerRefraction;
                                    layerSceneRefractionWeight += normalLayerRefraction;
                                    layerSceneRefractionIor += clamp(uLayerOpticsIors[${i}], 1.0, 4.0) * normalLayerRefraction;
                                } else {
                                    layerEnvironmentRefractionTint += vec3(1.0) * normalLayerRefraction;
                                    layerEnvironmentRefractionWeight += normalLayerRefraction;
                                    layerEnvironmentRefractionIor += clamp(uLayerOpticsIors[${i}], 1.0, 4.0) * normalLayerRefraction;
                                }
                            }
                        }
                    `;
                    }

                    normalLayerLoop += `
                    normal = normalize(layeredNormal);
                `;
                }

                let opticsApplyLoop = "";
                if (!isDepthPass) {
                    opticsApplyLoop = `
                    {
                        vec3 opticsNormal = normalize(normal);
                        vec3 opticsWorldNormal = normalize(inverseTransformDirection(opticsNormal, viewMatrix));
                        vec3 opticsViewDir = normalize(cameraPosition - vWorldPos);
                        if (layerEnvironmentReflectionWeight > 0.0001) {
                            vec3 reflectionTint = layerEnvironmentReflectionTint / max(layerEnvironmentReflectionWeight, 0.0001);
                            float reflectionIor = layerEnvironmentReflectionIor / max(layerEnvironmentReflectionWeight, 0.0001);
                            float reflectionFresnel = sampleLayerFresnelFactor(reflectionIor, 0.2);
                            float reflectionCenterBias = mix(0.28, 0.58, clamp(layerEnvironmentReflectionWeight, 0.0, 1.0));
                            vec3 reflectionDir = reflect(-opticsViewDir, opticsWorldNormal);
                            vec3 reflectionColor = sampleLayerEnvironmentColor(reflectionDir) * reflectionTint;
                            float reflectionStrength = clamp(layerEnvironmentReflectionWeight * mix(reflectionCenterBias, 1.0, reflectionFresnel), 0.0, 1.0);
                            layerResult.rgb = mix(layerResult.rgb, reflectionColor, reflectionStrength);
                        }
                        if (layerSceneReflectionWeight > 0.0001) {
                            vec3 reflectionTint = layerSceneReflectionTint / max(layerSceneReflectionWeight, 0.0001);
                            float reflectionIor = layerSceneReflectionIor / max(layerSceneReflectionWeight, 0.0001);
                            float reflectionFresnel = sampleLayerFresnelFactor(reflectionIor, 0.2);
                            float reflectionCenterBias = mix(0.28, 0.58, clamp(layerSceneReflectionWeight, 0.0, 1.0));
                            vec3 reflectionDir = reflect(-opticsViewDir, opticsWorldNormal);
                            vec3 reflectionColor = sampleLayerSceneCaptureColor(reflectionDir) * reflectionTint;
                            float reflectionStrength = clamp(layerSceneReflectionWeight * mix(reflectionCenterBias, 1.0, reflectionFresnel), 0.0, 1.0);
                            layerResult.rgb = mix(layerResult.rgb, reflectionColor, reflectionStrength);
                        }
                        if (layerPlanarReflectionWeight > 0.0001) {
                            float planarMask = 0.0;
                            float planarDistortion = mix(0.0, 0.08, clamp(layerPlanarReflectionWeight, 0.0, 1.0));
                            vec2 planarOffset = opticsNormal.xy * planarDistortion;
                            vec3 planarColor = sampleLayerPlanarReflectionColor(vWorldPos, planarOffset, planarMask);
                            if (planarMask > 0.0) {
                                vec3 reflectionTint = layerPlanarReflectionTint / max(layerPlanarReflectionWeight, 0.0001);
                                float reflectionIor = layerPlanarReflectionIor / max(layerPlanarReflectionWeight, 0.0001);
                                float reflectionFresnel = sampleLayerFresnelFactor(reflectionIor, 0.2);
                                float reflectionCenterBias = mix(0.45, 0.85, clamp(layerPlanarReflectionWeight, 0.0, 1.0));
                                float reflectionStrength = clamp(layerPlanarReflectionWeight * mix(reflectionCenterBias, 1.0, reflectionFresnel) * planarMask, 0.0, 1.0);
                                layerResult.rgb = mix(layerResult.rgb, planarColor * reflectionTint, reflectionStrength);
                            }
                        }
                        if (layerEnvironmentRefractionWeight > 0.0001) {
                            vec3 refractionTint = layerEnvironmentRefractionTint / max(layerEnvironmentRefractionWeight, 0.0001);
                            float refractionIor = layerEnvironmentRefractionIor / max(layerEnvironmentRefractionWeight, 0.0001);
                            vec3 refractionDir = refract(-opticsViewDir, opticsWorldNormal, 1.0 / max(refractionIor, 1.0001));
                            if (length(refractionDir) < 0.0001) refractionDir = -opticsViewDir;
                            float sceneMask = 0.0;
                            float refractionOffsetAmount = mix(0.01, 0.08, clamp((refractionIor - 1.0) / 3.0, 0.0, 1.0)) * clamp(layerEnvironmentRefractionWeight, 0.0, 1.0);
                            vec2 sceneUv = gl_FragCoord.xy / max(uLayerSceneColorSize, vec2(1.0));
                            vec3 sceneColor = sampleLayerSceneColor(sceneUv + opticsNormal.xy * refractionOffsetAmount, sceneMask);
                            vec3 refractionColor = mix(sampleLayerEnvironmentColor(refractionDir), sceneColor, sceneMask) * refractionTint;
                            float refractionStrength = clamp(layerEnvironmentRefractionWeight, 0.0, 1.0);
                            layerResult.rgb = mix(layerResult.rgb, refractionColor, refractionStrength);
                        }
                        if (layerSceneRefractionWeight > 0.0001) {
                            vec3 refractionTint = layerSceneRefractionTint / max(layerSceneRefractionWeight, 0.0001);
                            float refractionIor = layerSceneRefractionIor / max(layerSceneRefractionWeight, 0.0001);
                            vec3 refractionDir = refract(-opticsViewDir, opticsWorldNormal, 1.0 / max(refractionIor, 1.0001));
                            if (length(refractionDir) < 0.0001) refractionDir = -opticsViewDir;
                            float sceneMask = 0.0;
                            float refractionOffsetAmount = mix(0.01, 0.08, clamp((refractionIor - 1.0) / 3.0, 0.0, 1.0)) * clamp(layerSceneRefractionWeight, 0.0, 1.0);
                            vec2 sceneUv = gl_FragCoord.xy / max(uLayerSceneColorSize, vec2(1.0));
                            vec3 sceneColor = sampleLayerSceneColor(sceneUv + opticsNormal.xy * refractionOffsetAmount, sceneMask);
                            vec3 refractionColor = mix(sampleLayerSceneCaptureColor(refractionDir), sceneColor, sceneMask) * refractionTint;
                            float refractionStrength = clamp(layerSceneRefractionWeight, 0.0, 1.0);
                            layerResult.rgb = mix(layerResult.rgb, refractionColor, refractionStrength);
                        }
                        diffuseColor = layerResult;
                    }
                `;
                }

                if (isDepthPass) {
                    layerLoop += "if (diffuseColor.a < 0.5) discard;";
                }

                if (shader.fragmentShader.includes("#include <map_fragment>")) {
                    shader.fragmentShader = shader.fragmentShader.replace("#include <map_fragment>", "#include <map_fragment>\n" + layerLoop);
                } else {
                    // Basic injection point if map_fragment is missing (common in DepthMaterials)
                    const injectionPoint = shader.fragmentShader.includes("vec4 diffuseColor =") ?
                        "vec4 diffuseColor =" :
                        "void main() {";

                    if (injectionPoint === "void main() {") {
                        shader.fragmentShader = shader.fragmentShader.replace("void main() {", "void main() {\nvec4 diffuseColor = vec4(1.0);\n" + layerLoop + "\nif (diffuseColor.a < 0.1) discard;\n");
                    } else {
                        shader.fragmentShader = shader.fragmentShader.replace("vec4 diffuseColor = vec4( diffuse, opacity );", "vec4 diffuseColor = vec4( diffuse, opacity );\n" + layerLoop);
                    }
                }

                if ((normalLayerLoop || opticsApplyLoop) && shader.fragmentShader.includes("#include <normal_fragment_maps>")) {
                    shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n" + normalLayerLoop + "\n" + opticsApplyLoop);
                }

                // DEBUG: log the fragment shader so we can verify injection point
                if (this.debugMaterials && !isDepthPass) {
                    const lines = shader.fragmentShader.split("\n");
                    const relevant = lines.map((l, i) => `${i}: ${l}`).filter(l =>
                        l.includes("layerResult") || l.includes("diffuseColor") || l.includes("map_fragment") || l.includes("color_fragment")
                    );
                    console.log("[LayerShader] Key lines:\n" + relevant.join("\n"));
                }

                // Layered materials should only use vertex colors through the explicit
                // Vertex Paint source type. Skip the default color_fragment path.
                shader.fragmentShader = shader.fragmentShader.replace(
                    "#include <color_fragment>",
                    "/* color_fragment skipped: vertex colors are handled only by explicit layer sources */"
                );

                if (!isDepthPass && !isBasic) {
                    // Override outgoingLight to raw diffuse (which includes texture layers)
                    // before tone mapping, so unlit colors match MeshBasicMaterial.
                    shader.fragmentShader = shader.fragmentShader.replace(
                        "#include <opaque_fragment>",
                        `if (!uIsLit || uLayerSceneColorCaptureUnlit != 0) {
                            outgoingLight = diffuseColor.rgb + totalEmissiveRadiance;
                        }
                        #include <opaque_fragment>`
                    );
                }
            };

            material.onBeforeCompile = (shader) => {
                material.userData = material.userData || {};
                material.userData._compiledLayerShader = shader;
                injectLayers(shader, false);
            };
            material.userData._layerVersion = (material.userData._layerVersion || 0) + 1;
            material.customProgramCacheKey = () => `${material.uuid}_layers_${layers.length}_v${material.userData._layerVersion}`;

            // Create Custom Depth Materials for Shadows
            const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, alphaTest: 0.1 });
            depthMat.onBeforeCompile = (shader) => {
                depthMat.userData = depthMat.userData || {};
                depthMat.userData._compiledLayerShader = shader;
                injectLayers(shader, true);
            };
            depthMat.defines = material.defines;
            material.customDepthMaterial = depthMat;

            const distancMat = new THREE.MeshDistanceMaterial({ alphaTest: 0.1 });
            distancMat.onBeforeCompile = (shader) => {
                distancMat.userData = distancMat.userData || {};
                distancMat.userData._compiledLayerShader = shader;
                injectLayers(shader, true);
            };
            distancMat.defines = material.defines;
            material.customDistanceMaterial = distancMat;

            // Force Defines
            material.defines = material.defines || {};
            material.defines.USE_UV = "";
            if (layers.some(l => l.mappingType === 1)) {
                material.defines.USE_UV2 = "";
            } else if (material.defines.USE_UV2) {
                delete material.defines.USE_UV2;
            }
        } else {
            // Standard material (no layers)
            if (material.userData.layerUniforms) delete material.userData.layerUniforms;
            if (material.userData._compiledLayerShader) delete material.userData._compiledLayerShader;
            if (material.userData._layerAnimationConfigs) delete material.userData._layerAnimationConfigs;
            if (material.userData._layerAnimationRuntime) delete material.userData._layerAnimationRuntime;
            material.userData._hasAnimatedTextureLayers = false;
            material.userData._hasLocalAnimatedTextureLayers = false;
            material.userData._hasDepthFactorLayerSource = false;
            material.userData._hasVertexPaintLayerSource = false;
            material.userData._hasOpticsSceneCapture = false;
            material.userData._hasOpticsRefraction = false;
            if (material.userData._baseVertexColors !== undefined) {
                material.vertexColors = !!material.userData._baseVertexColors;
            }
            if (material.customDepthMaterial && material.customDepthMaterial.userData && material.customDepthMaterial.userData._compiledLayerShader) {
                delete material.customDepthMaterial.userData._compiledLayerShader;
            }
            if (material.customDistanceMaterial && material.customDistanceMaterial.userData && material.customDistanceMaterial.userData._compiledLayerShader) {
                delete material.customDistanceMaterial.userData._compiledLayerShader;
            }
            if (material.customDepthMaterial) delete material.customDepthMaterial;
            if (material.customDistanceMaterial) delete material.customDistanceMaterial;

            material.userData._layerVersion = (material.userData._layerVersion || 0) + 1;
            material.customProgramCacheKey = () => `${material.uuid}_nolayers_v${material.userData._layerVersion}`;

            material.onBeforeCompile = (shader) => {
                shader.uniforms.uIsLit = this.globalUniforms.uIsLit;
                shader.fragmentShader = `uniform bool uIsLit;\n` + shader.fragmentShader;

                // Override diffuse base to white in unlit mode ONLY when vertex colors are present,
                // so vColor shows at full brightness without being darkened by gray imports.
                // When no vertex colors, keep the actual diffuse so base color is still visible.
                shader.fragmentShader = shader.fragmentShader.replace(
                    "vec4 diffuseColor = vec4( diffuse, opacity );",
                    `#ifdef USE_COLOR
                    vec4 diffuseColor = vec4( uIsLit ? diffuse : vec3(1.0), opacity );
                    #else
                    vec4 diffuseColor = vec4( diffuse, opacity );
                    #endif`
                );

                // Override outgoingLight before tone mapping so unlit = raw diffuse+vertex color
                if (!material.isMeshBasicMaterial) {
                shader.fragmentShader = shader.fragmentShader.replace(
                    "#include <opaque_fragment>",
                    `if (!uIsLit) {
                        outgoingLight = diffuseColor.rgb + totalEmissiveRadiance;
                    }
                    #include <opaque_fragment>`
                );
                }
            };
        }

        const newLayerCount = Array.isArray(layers) ? layers.length : 0;
        material.userData._layerCount = newLayerCount;

        if (prevLayerCount !== undefined && prevLayerCount !== newLayerCount) {
            material.dispose();
        }
        if (prevDepthMat && prevDepthMat !== material.customDepthMaterial) prevDepthMat.dispose();
        if (prevDistanceMat && prevDistanceMat !== material.customDistanceMaterial) prevDistanceMat.dispose();

        material.uniformsNeedUpdate = true;
        material.needsUpdate = true;
    }

    rebuildMaterialLayers(material) {
        if (!material) return;
        const layers = (material.userData && material.userData.textureLayers) ? material.userData.textureLayers : [];
        this._applyLayeredTextures(material, layers, true, null);
    }

    _normalizeMaterialFaceOrientation(value) {
        const raw = String(value || 'normal').toLowerCase();
        if (raw === 'billboard' || raw === 'halo' || raw === 'shadow') return raw;
        return 'normal';
    }

    _getMaterialFaceOrientation(material) {
        if (!material) return 'normal';
        const fromUserData = material.userData ? material.userData.faceOrientation : undefined;
        const fromMaterial = material.faceOrientation;
        return this._normalizeMaterialFaceOrientation(fromUserData !== undefined ? fromUserData : fromMaterial);
    }

    _applyFaceOrientationToNodeForRender(node, camera, mode) {
        if (!node || !camera || mode === 'normal') return;

        const worldPosition = this._faceOrientationWorldPosition;
        const targetPosition = this._faceOrientationTargetPosition;
        const cameraWorldPosition = this._faceOrientationCameraWorldPosition;
        const parentWorldQuaternion = this._faceOrientationParentWorldQuaternion;
        const localQuaternion = this._faceOrientationLocalQuaternion;
        const worldQuaternion = this._faceOrientationWorldQuaternion;

        node.getWorldPosition(worldPosition);

        if (mode === 'shadow') {
            worldQuaternion.copy(this._faceOrientationShadowWorldQuaternion);
        } else {
            if (typeof camera.getWorldPosition === 'function') {
                camera.getWorldPosition(cameraWorldPosition);
                targetPosition.copy(cameraWorldPosition);
            } else {
                targetPosition.copy(camera.position);
            }
            if (mode === 'billboard') {
                targetPosition.y = worldPosition.y;
                const planarDx = targetPosition.x - worldPosition.x;
                const planarDz = targetPosition.z - worldPosition.z;
                if ((planarDx * planarDx + planarDz * planarDz) < 1e-12) return;
            }

            this._faceOrientationLookAtHelper.position.copy(worldPosition);
            this._faceOrientationLookAtHelper.lookAt(targetPosition);
            worldQuaternion.copy(this._faceOrientationLookAtHelper.quaternion);
        }

        if (node.parent) {
            node.parent.getWorldQuaternion(parentWorldQuaternion);
            localQuaternion.copy(parentWorldQuaternion).invert().multiply(worldQuaternion);
            node.quaternion.copy(localQuaternion);
        } else {
            node.quaternion.copy(worldQuaternion);
        }

        node.updateMatrix();
        node.updateMatrixWorld(true);
    }

    _ensureMaterialFaceOrientationRenderBinding(node) {
        if (!node) return;
        node.userData = node.userData || {};
        if (node.userData._materialFaceOrientationRenderBindingInstalled) return;

        const previousOnBeforeRender = typeof node.onBeforeRender === 'function' ? node.onBeforeRender : null;
        const previousOnAfterRender = typeof node.onAfterRender === 'function' ? node.onAfterRender : null;

        node.userData._materialFaceOrientationRenderBindingInstalled = true;
        node.userData._materialFaceOrientationPreviousOnBeforeRender = previousOnBeforeRender;
        node.userData._materialFaceOrientationPreviousOnAfterRender = previousOnAfterRender;
        node.userData._materialFaceOrientationBackupQuaternion = new THREE.Quaternion();
        node.userData._materialFaceOrientationBackupActive = false;

        node.onBeforeRender = (renderer, scene, camera, geometry, material, group) => {
            const mode = this._getMaterialFaceOrientation(material);
            if (mode !== 'normal') {
                if (!node.userData._materialFaceOrientationBackupActive) {
                    node.userData._materialFaceOrientationBackupQuaternion.copy(node.quaternion);
                    node.userData._materialFaceOrientationBackupActive = true;
                }
                this._applyFaceOrientationToNodeForRender(node, camera, mode);
            }

            if (previousOnBeforeRender) {
                previousOnBeforeRender.call(node, renderer, scene, camera, geometry, material, group);
            }
        };

        node.onAfterRender = (renderer, scene, camera, geometry, material, group) => {
            if (node.userData._materialFaceOrientationBackupActive) {
                node.quaternion.copy(node.userData._materialFaceOrientationBackupQuaternion);
                node.userData._materialFaceOrientationBackupActive = false;
                node.updateMatrix();
                node.updateMatrixWorld(true);
            }

            if (previousOnAfterRender) {
                previousOnAfterRender.call(node, renderer, scene, camera, geometry, material, group);
            }
        };
    }

    refreshMaterialFaceOrientationBindingsInScene(material = null) {
        if (!this.scene) return;
        this.scene.traverse((node) => {
            if (!node || !node.isMesh || !node.material) return;
            const mats = Array.isArray(node.material) ? node.material : [node.material];
            if (material && !mats.includes(material)) return;
            this._ensureMaterialFaceOrientationRenderBinding(node);
        });
    }

    _getMaterialRenderPriority(material) {
        if (!material) return 0;
        const value = Number(material.userData && material.userData.renderPriority);
        return Number.isFinite(value) ? value : 0;
    }

    applyMaterialRenderPriority(material) {
        if (!material) return;
        material.userData = material.userData || {};

        if (!material.userData._basePolygonOffsetState) {
            material.userData._basePolygonOffsetState = {
                polygonOffset: material.polygonOffset,
                polygonOffsetFactor: material.polygonOffsetFactor,
                polygonOffsetUnits: material.polygonOffsetUnits
            };
        }

        const base = material.userData._basePolygonOffsetState;
        const priority = this._getMaterialRenderPriority(material);

        if (Math.abs(priority) < 1e-6) {
            material.polygonOffset = base.polygonOffset;
            material.polygonOffsetFactor = base.polygonOffsetFactor;
            material.polygonOffsetUnits = base.polygonOffsetUnits;
        } else {
            // Use units-only bias so the whole material slot shifts more uniformly.
            // polygonOffsetFactor varies with triangle slope and was causing isolated faces to pop first.
            const biasUnits = -priority * 4.0;
            material.polygonOffset = true;
            material.polygonOffsetFactor = base.polygonOffset ? base.polygonOffsetFactor : 0;
            material.polygonOffsetUnits = (Number(base.polygonOffsetUnits) || 0) + biasUnits;
        }

        material.needsUpdate = true;
    }

    _applyNodeRenderPriorityFromMaterials(node) {
        if (!node || !node.isMesh || !node.material) return;

        const mats = Array.isArray(node.material) ? node.material : [node.material];
        if (!node.userData) node.userData = {};
        if (node.userData._baseRenderOrder === undefined) {
            const base = Number(node.renderOrder);
            node.userData._baseRenderOrder = Number.isFinite(base) ? base : 0;
        }

        if (mats.length === 1) {
            node.renderOrder = node.userData._baseRenderOrder + this._getMaterialRenderPriority(mats[0]);
        } else {
            // Multi-material meshes should not have the entire mesh reordered by one slot's priority.
            node.renderOrder = node.userData._baseRenderOrder;
        }
    }

    _getMaterialShadowFlag(material, key) {
        if (!material || !material.userData) return true;
        const value = material.userData[key];
        return value === undefined ? true : !!value;
    }

    _updateShadowOptimizationBaseState(node) {
        if (!this.directionalShadowOptimizer || !node || (!node.isMesh && !node.isSkinnedMesh)) return;
        this.directionalShadowOptimizer.syncNodeBaseState(node, true);
    }

    _applyNodeShadowStateFromMaterials(node) {
        if (!node || !node.isMesh || !node.material) return;

        const mats = Array.isArray(node.material) ? node.material : [node.material];
        node.castShadow = mats.some((mat) => this._getMaterialShadowFlag(mat, 'materialCastShadow'));
        node.receiveShadow = mats.some((mat) => this._getMaterialShadowFlag(mat, 'materialReceiveShadow'));
        this._updateShadowOptimizationBaseState(node);
    }

    refreshMaterialShadowFlagsInScene(material = null) {
        if (!this.scene) return;

        this.scene.traverse((node) => {
            if (!node.isMesh || !node.material) return;
            const mats = Array.isArray(node.material) ? node.material : [node.material];
            if (material && !mats.includes(material)) return;
            this._applyNodeShadowStateFromMaterials(node);
        });
    }

    refreshMaterialRenderPriorityInScene(material) {
        if (!material || !this.scene) return;

        this.scene.traverse((node) => {
            if (!node.isMesh || !node.material) return;
            const mats = Array.isArray(node.material) ? node.material : [node.material];
            if (mats.includes(material)) {
                this._applyNodeRenderPriorityFromMaterials(node);
            }
        });
    }

    async loadMaterial(path, gameObject = null) {
        if (!path) return null;

        let absolutePath = this.absolutizePath(path);

        // RELATIVIZE PATH FIX: Ensure we are fetching the absolute path on the server/fs

        // Check Cache
        if (this.materialCache.has(absolutePath)) {
            const cached = this.materialCache.get(absolutePath);
            this.applyMaterialRenderPriority(cached);
            return cached;
        }

        // Check Pending Requests (Race Condition Fix)
        if (this.pendingMaterials.has(absolutePath)) {
            return this.pendingMaterials.get(absolutePath);
        }

        const materialPromise = (async () => {
            try {
                // Fetch the JSON file
                const response = await fetch(`/fs/read?path=${encodeURIComponent(absolutePath)}&t=${Date.now()}`);
                if (!response.ok) {
                    throw new Error(`Failed to load material file: ${path}`);
                }
                const json = await response.json();
                const importedTextureLayersVersion = Number(
                    json && json.userData ? json.userData.importedTextureLayersVersion : 0
                );
                if (importedTextureLayersVersion === 1) {
                    const sourceLayerTree = Array.isArray(json.textureLayerTree)
                        ? json.textureLayerTree
                        : (Array.isArray(json.textureLayers) ? json.textureLayers : []);
                    const legacyEmissiveIndex = sourceLayerTree.findIndex((layer) => {
                        if (!layer || layer.isFolder) return false;
                        const layerName = String(layer.name || '').trim().toLowerCase();
                        const layerBlendMode = Number(layer.blendMode);
                        const layerSourceType = Number(layer.sourceType);
                        const layerPath = typeof layer.path === 'string' ? layer.path.trim() : '';
                        return layerName === 'emissive'
                            && layerBlendMode === 2
                            && (layerSourceType === 0 || !Number.isFinite(layerSourceType))
                            && layerPath.length > 0;
                    });
                    if (legacyEmissiveIndex >= 0) {
                        const legacyEmissiveLayer = sourceLayerTree[legacyEmissiveIndex];
                        const legacyEmissivePath = String(legacyEmissiveLayer.path || '').replace(/\\/g, '/').trim();
                        if (legacyEmissivePath && !json.emissiveMap) {
                            json.emissiveMap = legacyEmissivePath;
                        }
                        if (!Number.isFinite(Number(json.emissiveIntensity)) || Number(json.emissiveIntensity) <= 0) {
                            json.emissiveIntensity = 1;
                        }
                        if (json.emissive === undefined) {
                            json.emissive = 0xffffff;
                        }

                        const removeAtIndex = (collection) => (
                            Array.isArray(collection)
                                ? collection.filter((_entry, index) => index !== legacyEmissiveIndex)
                                : collection
                        );
                        json.textureLayerTree = removeAtIndex(json.textureLayerTree);
                        json.textureLayers = removeAtIndex(json.textureLayers);
                        if (json.userData && Array.isArray(json.userData.textureLayers)) {
                            json.userData.textureLayers = removeAtIndex(json.userData.textureLayers);
                        }
                    }
                }
                const normalizeAssetPath = (value) => String(value).replace(/\\/g, '/');
                const isAssetPath = (value) => typeof value === 'string' && value.length > 0 && (value.includes('/') || value.includes('\\') || /\.[a-z0-9]+$/i.test(value));
                const savedStandardTexturePaths = (json.userData && typeof json.userData.standardTexturePaths === 'object' && json.userData.standardTexturePaths)
                    ? json.userData.standardTexturePaths
                    : {};
                const resolvedStandardTexturePaths = {};
                ['roughnessMap', 'metalnessMap'].forEach((prop) => {
                    const rootValue = isAssetPath(json[prop]) ? normalizeAssetPath(json[prop]) : null;
                    const savedValue = isAssetPath(savedStandardTexturePaths[prop]) ? normalizeAssetPath(savedStandardTexturePaths[prop]) : null;
                    if (rootValue || savedValue) {
                        resolvedStandardTexturePaths[prop] = rootValue || savedValue;
                    }
                });

                // 1. Create Base Material
                const loader = new THREE.MaterialLoader();
                const manager = new THREE.LoadingManager();
                const textureFlipY = !!(json.userData && json.userData.textureFlipY);

                // Track textures by path to avoid redundant loads
                const textureCache = new Map();
                const loadTexture = (path) => {
                    if (!path) return null;
                    const absPath = this.absolutizePath(path);
                    if (textureCache.has(absPath)) return textureCache.get(absPath);

                    const tex = this.loadManagedTextureAsset(path, {
                        flipY: textureFlipY
                    });

                    textureCache.set(absPath, tex);
                    return tex;
                };

                const setColorTexture = (tex) => {
                    if (!tex) return;
                    if ('colorSpace' in tex) tex.colorSpace = THREE.SRGBColorSpace;
                    if ('encoding' in tex) tex.encoding = THREE.sRGBEncoding;
                };
                const matType = json.type || 'MeshStandardMaterial';
                if (matType === 'MeshStandardMaterial') {
                    if (resolvedStandardTexturePaths.roughnessMap) json.roughnessMap = resolvedStandardTexturePaths.roughnessMap;
                    if (resolvedStandardTexturePaths.metalnessMap) json.metalnessMap = resolvedStandardTexturePaths.metalnessMap;
                }

                // Inject textures into loader for standard properties (map, normalMap, etc.)
                const textures = {};
                if (json.map) {
                    const tex = loadTexture(json.map);
                    setColorTexture(tex);
                    textures[json.map] = tex;
                }
                if (json.normalMap) textures[json.normalMap] = loadTexture(json.normalMap);
                if (json.roughnessMap) textures[json.roughnessMap] = loadTexture(json.roughnessMap);
                if (json.metalnessMap) textures[json.metalnessMap] = loadTexture(json.metalnessMap);
                if (json.emissiveMap) {
                    const tex = loadTexture(json.emissiveMap);
                    setColorTexture(tex);
                    textures[json.emissiveMap] = tex;
                }
                loader.setTextures(textures);

                // Strip properties incompatible with the target material type before parsing.
                // MaterialLoader uses .fromArray() on several properties that some types don't have,
                // causing crashes (e.g. envMapRotation at line 343, clearcoatNormalScale at line 360).

                // Types without envMap support (no envMapRotation property)
                const noEnvMap = ['MeshLambertMaterial', 'MeshBasicMaterial', 'MeshToonMaterial', 'MeshPhongMaterial'];

                // Types without roughness/metalness
                const noRoughMetal = ['MeshLambertMaterial', 'MeshBasicMaterial', 'MeshToonMaterial'];

                // Types without normal/bump maps
                const noNormal = ['MeshLambertMaterial', 'MeshBasicMaterial', 'MeshToonMaterial'];

                // Types without emissive
                const noEmissive = ['MeshBasicMaterial'];

                // Types without clearcoat
                const noClearcoat = ['MeshLambertMaterial', 'MeshBasicMaterial', 'MeshToonMaterial', 'MeshPhongMaterial'];

                if (noEnvMap.includes(matType)) {
                    delete json.envMapRotation; // envMapRotation.fromArray crashes on Toon/Lambert/Basic
                    delete json.envMap; delete json.envMapIntensity;
                }
                if (noRoughMetal.includes(matType)) {
                    delete json.roughness; delete json.metalness;
                    delete json.roughnessMap; delete json.metalnessMap;
                }
                if (noNormal.includes(matType)) {
                    delete json.normalMap; delete json.normalScale;
                    delete json.bumpMap; delete json.bumpScale;
                }
                if (noEmissive.includes(matType)) {
                    delete json.emissive; delete json.emissiveIntensity; delete json.emissiveMap;
                }
                if (noClearcoat.includes(matType)) {
                    delete json.clearcoatNormalScale; // clearcoatNormalScale.fromArray also crashes
                    delete json.clearcoat; delete json.clearcoatMap;
                    delete json.clearcoatRoughness; delete json.clearcoatRoughnessMap;
                    delete json.clearcoatNormalMap;
                }

                const material = loader.parse(json);
                material.name = json.name || 'CustomMaterial';

                // Vertex Colors Support
                if (json.vertexColors !== undefined) {
                    material.vertexColors = !!json.vertexColors;
                }

                // Double Sided Support
                if (json.side !== undefined) {
                    material.side = json.side;
                }
                // Store the material's UUID for asset rescue
                if (json.uuid) {
                    material.userData.assetUUID = json.uuid;
                }

                const normalizedStandardTexturePaths = {};
                ['roughnessMap', 'metalnessMap'].forEach((prop) => {
                    const savedValue = isAssetPath(savedStandardTexturePaths[prop]) ? normalizeAssetPath(savedStandardTexturePaths[prop]) : null;
                    const resolvedValue = resolvedStandardTexturePaths[prop] || null;
                    const nextValue = resolvedValue || savedValue;
                    if (nextValue) normalizedStandardTexturePaths[prop] = nextValue;
                });
                if (Object.keys(normalizedStandardTexturePaths).length > 0) {
                    material.userData.standardTexturePaths = Object.assign({}, material.userData.standardTexturePaths || {}, normalizedStandardTexturePaths);
                } else if (material.userData.standardTexturePaths) {
                    delete material.userData.standardTexturePaths;
                }
                // 2. Handle Layered Textures System
                const layers = json.textureLayerTree || json.textureLayers || [];
                const allowLayerInjection = true;
                const savedTransparencyMode = String(json.layerTransparencyMode || json.transparencyMode || "classic").toLowerCase();
                const savedRenderPriority = Number(json.renderPriority !== undefined ? json.renderPriority : (json.zOffset !== undefined ? json.zOffset : 0));
                const savedFaceOrientation = this._normalizeMaterialFaceOrientation(
                    json.faceOrientation !== undefined
                        ? json.faceOrientation
                        : (json.userData && json.userData.faceOrientation !== undefined ? json.userData.faceOrientation : 'normal')
                );
                material.userData.textureLayers = normalizeTextureLayerTree(layers); // Persist in memory
                material.userData.layerTransparencyMode = (savedTransparencyMode === "hash" || savedTransparencyMode === "auto") ? savedTransparencyMode : "classic";
                material.userData.renderPriority = Number.isFinite(savedRenderPriority) ? savedRenderPriority : 0;
                material.userData.faceOrientation = savedFaceOrientation;
                material.faceOrientation = savedFaceOrientation;

                this._applyLayeredTextures(material, material.userData.textureLayers, allowLayerInjection, loadTexture);
                this.applyMaterialRenderPriority(material);

                // Global Management
                this.managedMaterials.add(material);
                material.needsUpdate = true;
                material._unsaved = false;

                // Cache it
                this.materialCache.set(absolutePath, material);
                return material;

            } catch (err) {
                const logPath = absolutePath || path;
                console.error(`[Material] Failed to load: ${logPath}`, err);
                return null;
            } finally {
                this.pendingMaterials.delete(absolutePath);
            }
        })();

        this.pendingMaterials.set(absolutePath, materialPromise);
        return materialPromise;
    }



    replaceGameObjectMesh(gameObject, newMesh) {
        if (!gameObject || !newMesh) return;

        // 1. Remove old mesh from parent
        if (gameObject.mesh && gameObject.mesh.parent) {
            gameObject.mesh.parent.remove(gameObject.mesh);
        }

        // 3. Assign new mesh
        const oldMesh = gameObject.mesh;
        gameObject.mesh = newMesh;
        gameObject.mesh.userData.gameObject = gameObject;
        gameObject.mesh.name = gameObject.name;

        // Apply Transforms
        if (oldMesh) {
            gameObject.mesh.position.copy(oldMesh.position);
            gameObject.mesh.rotation.copy(oldMesh.rotation);
            gameObject.mesh.scale.copy(oldMesh.scale);

            // PRESERVE COMPONENTS (Lights, Cameras, Targets, etc.)
            // We move children from oldMesh to newMesh that are NOT part of the model geometry itself.
            const childrenToMove = [];
            for (let i = 0; i < oldMesh.children.length; i++) {
                const child = oldMesh.children[i];

                // KEEP: Child GameObjects (already handled by Logical Children loop later, but good to collect here for unified move)
                // Actually, Logical Children loop creates NEW meshes? No, it just re-parents.
                // Safest broad check: If it's a Light, Camera, or a generic Object3D (container/target), move it.
                if (child.isLight || child.isCamera || child.userData.isHelper || (child.type === 'Object3D' && !child.userData.gameObject)) {
                    childrenToMove.push(child);
                }
            }

            childrenToMove.forEach(child => {
                gameObject.mesh.add(child);
            });
        } else {
            // Fallback to GO properties if no old mesh (should be synced anyway)
            gameObject.mesh.position.copy(gameObject.position);
            gameObject.mesh.rotation.copy(gameObject.rotation);
            gameObject.mesh.scale.copy(gameObject.scale);
        }

        // 4. Re-attach to Parent
        if (gameObject.parent) {
            if (gameObject.parentBoneName) {
                const bone = gameObject.parent.mesh.getObjectByName(gameObject.parentBoneName);
                if (bone) {
                    bone.add(gameObject.mesh);
                } else {
                    gameObject.parent.mesh.add(gameObject.mesh);
                }
            } else {
                gameObject.parent.mesh.add(gameObject.mesh);
            }
        } else {
            // No parent - add to scene root
            this.scene.add(gameObject.mesh);
        }

        // Apply materials to the new mesh
        this.applyMaterialsToMesh(gameObject);

        // Update Gizmo if selected
        if (window.updateGizmoVisibility) {
            window.updateGizmoVisibility();
        } else {
            console.warn(`[Engine] replaceGameObjectMesh: updateGizmoVisibility not found!`);
        }

        // 5. Re-attach Logical Children
        // The children are in gameObject.children. Their meshes need to be added to the new parent mesh.
        gameObject.children.forEach(child => {
            if (child.mesh) {
                // CAPTURE WORLD TRANSFORM to prevent jumping
                const worldPos = new THREE.Vector3();
                const worldQuat = new THREE.Quaternion();
                const worldScale = new THREE.Vector3();

                child.mesh.updateMatrixWorld(true);
                child.mesh.getWorldPosition(worldPos);
                child.mesh.getWorldQuaternion(worldQuat);
                child.mesh.getWorldScale(worldScale);

                let target = gameObject.mesh;

                // If child has a parentBoneName, try to find it in the NEW mesh
                if (child.parentBoneName) {
                    const bone = gameObject.mesh.getObjectByName(child.parentBoneName);
                    if (bone) {
                        target = bone;
                    } else {
                        // FALLBACK: Bone missing in new model
                        console.warn(`[Engine] Bone "${child.parentBoneName}" missing in new model for "${gameObject.name}". Falling back child "${child.name}" to root.`);
                        child.parentBoneName = null;

                        // Ensure name is unique across the scene.
                        const uniqueName = this.getUniqueName(child.name, gameObject, child.uuid);
                        if (uniqueName !== child.name) {
                            this.setGameObjectName(child, uniqueName);
                        }
                    }
                }

                // Perform re-parenting in Three.js
                target.add(child.mesh);

                // RESTORE WORLD TRANSFORM relative to new parent
                target.updateMatrixWorld(true);

                const localPos = worldPos.clone();
                target.worldToLocal(localPos);
                child.mesh.position.copy(localPos);

                const parentWorldQuat = new THREE.Quaternion();
                target.getWorldQuaternion(parentWorldQuat);
                const localQuat = worldQuat.clone().premultiply(parentWorldQuat.invert());
                child.mesh.quaternion.copy(localQuat);

                const parentWorldScale = new THREE.Vector3();
                target.getWorldScale(parentWorldScale);
                child.mesh.scale.set(
                    worldScale.x / (parentWorldScale.x || 1),
                    worldScale.y / (parentWorldScale.y || 1),
                    worldScale.z / (parentWorldScale.z || 1)
                );
            }
        });

        // 6. Recursively link all children to the GameObject for selection/raycasting
        // CRITICAL: Only link nodes that don't already belong to another GameObject!
        gameObject.mesh.traverse((node) => {
            if (!node.userData.gameObject || node.userData.gameObject === gameObject) {
                node.userData.gameObject = gameObject;
            }

            // Enable Shadows
            if (node.isMesh) {
                node.castShadow = true;
                node.receiveShadow = true;
            }
        });

        // 7. Apply Material Overrides (Slots System)
        this.applyMaterialsToMesh(gameObject);

        // (Logical Children and Traverse logic handled above)

        // Link transform properties back to the new mesh
        gameObject.position = gameObject.mesh.position;
        gameObject.rotation = gameObject.mesh.rotation;
        gameObject.scale = gameObject.mesh.scale;

        // CRITICAL: Ensure world matrix is updated AFTER being added to parent/scene
        // and BEFORE physics initialization.
        gameObject.mesh.updateMatrix();
        gameObject.mesh.updateMatrixWorld(true);

        // RE-INITIALIZE PHYSICS (Crucial: The new mesh might have different bounding volumes or pivot)
        if (gameObject.physicsType !== 'NONE' && gameObject.initPhysicsBody) {
            gameObject.initPhysicsBody(this);
        } else if (gameObject.syncPhysicsToMesh) {
            gameObject.syncPhysicsToMesh();
        }

        // Force UI updates
        if (window.updateGizmoVisibility) window.updateGizmoVisibility();
        if (window.refreshInspector) window.refreshInspector();
    }
    _clearMeshHierarchy(mesh) {
        if (!mesh) return;
        const toRemove = [];
        for (let i = 0; i < mesh.children.length; i++) {
            const child = mesh.children[i];
            // Only remove if it's NOT a child GameObject's root mesh
            // (Child GameObjects link their root mesh back to themselves via userData.gameObject)
            if (!child.userData.gameObject || child.userData.gameObject === mesh.userData.gameObject) {
                toRemove.push(child);
            }
        }
        toRemove.forEach(c => mesh.remove(c));
    }

    _createProjectScriptCall(gameObject, script) {
        script._loadedModules = script._loadedModules || new Set();

        return (moduleName) => {
            if (script._loadedModules.has(moduleName)) return;

            const moduleSource = this.moduleCache.get(moduleName);
            if (moduleSource) {
                script._loadedModules.add(moduleName);
                this.runScriptSource(gameObject, script, moduleSource, { call: script._callBridge });
            } else {
                console.error(`[EDGE Error] call("${moduleName}") failed. Module not pre-loaded.`);
            }
        };
    }

    _createGlobalLogicHost() {
        return {
            name: '[Global Logic]',
            uuid: '__global_logic_host__',
            type: 'GlobalLogicHost',
            vars: [],
            tags: [],
            scripts: [],
            children: [],
            parent: null,
            parentBoneName: null,
            physicsType: 'NONE',
            invisible: false,
            _isMeshLoading: false,
            _logicStates: new Map(),
            _EDGE_timers: new Map(),
            _EDGE_node_data: new Map()
        };
    }

    _resetGlobalLogicHostState() {
        if (!this.globalLogicHost) {
            this.globalLogicHost = this._createGlobalLogicHost();
            return this.globalLogicHost;
        }

        const host = this.globalLogicHost;
        host.name = '[Global Logic]';
        host.uuid = '__global_logic_host__';
        host.type = 'GlobalLogicHost';
        if (!Array.isArray(host.vars)) host.vars = [];
        if (!Array.isArray(host.tags)) host.tags = [];
        host.scripts = [];
        host.children = [];
        host.parent = null;
        host.parentBoneName = null;
        host.physicsType = 'NONE';
        host.invisible = false;
        host._isMeshLoading = false;
        host._logicStates = new Map();
        host._EDGE_timers = new Map();
        host._EDGE_node_data = new Map();
        return host;
    }

    _clearGlobalLogicRuntime() {
        if (this.globalLogicHost) {
            this.globalLogicHost.scripts = [];
        }
        this.globalLogicRuntime = null;
    }

    _isLogicScriptPath(scriptPath) {
        const normalized = String(scriptPath || '').trim().toLowerCase();
        return normalized.endsWith('.logic') || normalized.endsWith('.logics');
    }

    _getConfiguredGlobalLogicPath(data = null) {
        const source = (data && typeof data === 'object') ? data : (window.gcData || {});
        return String(source.globalLogicPath || '').trim().replace(/\\/g, '/');
    }

    _coerceLogicVariableBooleanValue(value) {
        if (typeof value === 'boolean') return value;
        if (typeof value === 'number') return Number.isFinite(value) && value !== 0;
        if (typeof value === 'bigint') return value !== 0n;
        if (typeof value === 'string') {
            const token = value.trim().toLowerCase();
            if (!token) return false;
            if (token === 'true' || token === 'yes' || token === 'on') return true;
            if (token === 'false' || token === 'no' || token === 'off' || token === 'null' || token === 'undefined') {
                return false;
            }
            const numeric = Number(token);
            if (Number.isFinite(numeric)) return numeric !== 0;
            return true;
        }
        return !!value;
    }

    _normalizeLogicVariableDescriptor(variable) {
        if (!variable || typeof variable !== 'object') {
            return { name: '', type: 'String', value: '', saveEnabled: false };
        }

        if (Object.prototype.hasOwnProperty.call(variable, 'type') || Object.prototype.hasOwnProperty.call(variable, 'value')) {
            const type = String(variable.type || 'String');
            let value = variable.value;
            if (type === 'Vector2') {
                value = { x: Number(value && value.x) || 0, y: Number(value && value.y) || 0 };
            } else if (type === 'Vector3') {
                value = {
                    x: Number(value && value.x) || 0,
                    y: Number(value && value.y) || 0,
                    z: Number(value && value.z) || 0
                };
            } else if (type === 'Array') {
                value = Array.isArray(value) ? [...value] : [];
            } else if (type === 'Boolean') {
                value = this._coerceLogicVariableBooleanValue(value);
            } else if (type === 'Object') {
                value = value && typeof value === 'object'
                    ? { uuid: value.uuid || '', name: value.name || '' }
                    : null;
            } else if (type === 'Prefab') {
                value = String(value || '').replace(/\\/g, '/');
            } else if (type === 'Float' || type === 'Int') {
                value = Number(value) || 0;
            } else {
                value = value == null ? '' : value;
            }

            return {
                name: String(variable.name || ''),
                type,
                value,
                saveEnabled: !!variable.saveEnabled
            };
        }

        return {
            name: String(variable.name || ''),
            type: 'String',
            value: variable.val == null ? '' : variable.val,
            saveEnabled: false
        };
    }

    _cloneLogicVariableValue(type, value) {
        if (type === 'Vector2') {
            return { x: Number(value && value.x) || 0, y: Number(value && value.y) || 0 };
        }
        if (type === 'Vector3') {
            return {
                x: Number(value && value.x) || 0,
                y: Number(value && value.y) || 0,
                z: Number(value && value.z) || 0
            };
        }
        if (type === 'Array') {
            if (typeof globalThis.structuredClone === 'function') {
                try {
                    return globalThis.structuredClone(Array.isArray(value) ? value : []);
                } catch (_error) {
                    // Fall back to JSON clone below.
                }
            }
            try {
                return JSON.parse(JSON.stringify(Array.isArray(value) ? value : []));
            } catch (_error) {
                return [];
            }
        }
        if (type === 'Boolean') return this._coerceLogicVariableBooleanValue(value);
        if (type === 'Object') {
            return value && typeof value === 'object'
                ? { uuid: String(value.uuid || ''), name: String(value.name || '') }
                : null;
        }
        if (type === 'Prefab') return String(value || '').replace(/\\/g, '/');
        if (type === 'Float' || type === 'Int') return Number(value) || 0;
        return value == null ? '' : value;
    }

    _serializeSavableVariable(variable) {
        const normalized = this._normalizeLogicVariableDescriptor(variable);
        const name = String(normalized.name || '').trim();
        if (!name || !normalized.saveEnabled) return null;
        return {
            name,
            type: normalized.type,
            value: this._cloneLogicVariableValue(normalized.type, normalized.value)
        };
    }

    _collectSavableVariables(variables) {
        if (!Array.isArray(variables)) return [];
        const entries = [];
        variables.forEach((variable) => {
            const serialized = this._serializeSavableVariable(variable);
            if (serialized) entries.push(serialized);
        });
        return entries;
    }

    _getCurrentGlobalLogicVariables() {
        if (this.globalLogicHost && Array.isArray(this.globalLogicHost.vars) && this.globalLogicHost.vars.length > 0) {
            return this.globalLogicHost.vars;
        }
        const gcData = (typeof window !== 'undefined' && window.gcData && typeof window.gcData === 'object')
            ? window.gcData
            : {};
        return Array.isArray(gcData.globalVars) ? gcData.globalVars : [];
    }

    _collectSaveGamePayload() {
        const globals = this._collectSavableVariables(this._getCurrentGlobalLogicVariables());
        const objects = [];

        (this.gameObjects || []).forEach((gameObject) => {
            if (!gameObject) return;
            const vars = this._collectSavableVariables(gameObject.vars);
            if (vars.length === 0) return;
            objects.push({
                uuid: String(gameObject.uuid || ''),
                name: String(gameObject.name || ''),
                vars
            });
        });

        return {
            version: 1,
            globals,
            objects
        };
    }

    _coerceLoadedVariableValue(type, value) {
        return this._normalizeLogicVariableDescriptor({ name: '', type, value }).value;
    }

    _applySavedVariablesToTarget(targetVariables, savedVariables, options = {}) {
        if (!Array.isArray(targetVariables) || !Array.isArray(savedVariables) || savedVariables.length === 0) {
            return 0;
        }

        const createMissing = !!(options && options.createMissing);
        const savedMap = new Map();
        savedVariables.forEach((entry) => {
            if (!entry || typeof entry !== 'object') return;
            const name = String(entry.name || '').trim();
            if (!name) return;
            savedMap.set(name, entry);
        });

        let appliedCount = 0;
        const targetMap = new Map();
        targetVariables.forEach((variable) => {
            const normalized = this._normalizeLogicVariableDescriptor(variable);
            const name = String(normalized.name || '').trim();
            if (!name) return;
            targetMap.set(name, variable);
            if (!normalized.saveEnabled) return;
            const savedEntry = savedMap.get(name);
            if (!savedEntry) return;
            variable.value = this._coerceLoadedVariableValue(normalized.type, savedEntry.value);
            appliedCount += 1;
        });

        if (createMissing) {
            savedMap.forEach((savedEntry, name) => {
                if (targetMap.has(name)) return;
                const normalizedSaved = this._normalizeLogicVariableDescriptor({
                    name,
                    type: savedEntry.type,
                    value: savedEntry.value,
                    saveEnabled: true
                });
                targetVariables.push({
                    name,
                    type: normalizedSaved.type,
                    value: normalizedSaved.value,
                    saveEnabled: true
                });
                appliedCount += 1;
            });
        }

        return appliedCount;
    }

    async _preloadPrefabsFromVariableEntries(variableEntries) {
        if (!Array.isArray(variableEntries) || variableEntries.length === 0) return;
        const prefabPaths = new Set();
        variableEntries.forEach((entry) => {
            if (!entry || entry.type !== 'Prefab') return;
            const normalizedPrefabPath = this.normalizePrefabAssetPath(entry.value);
            if (normalizedPrefabPath) prefabPaths.add(normalizedPrefabPath);
        });
        if (prefabPaths.size === 0) return;

        await Promise.all(Array.from(prefabPaths, (prefabPath) => (
            this.requestPrefabDefinition(prefabPath).catch((error) => {
                console.warn(`[EDGE] Failed to preload loaded save prefab ${prefabPath}:`, error);
                return null;
            })
        )));
    }

    _getSaveStorageRoot() {
        const projectRoot = String(window.projectRoot || this.projectRoot || '').replace(/\\/g, '/').replace(/\/$/, '');
        if (projectRoot) return `${projectRoot}/saves`;
        if (this.currentScenePath) {
            const normalizedScenePath = String(this.currentScenePath).replace(/\\/g, '/');
            const slashIndex = normalizedScenePath.lastIndexOf('/');
            if (slashIndex > 0) return `${normalizedScenePath.slice(0, slashIndex)}/saves`;
        }
        return '';
    }

    _sanitizeSaveBaseName(fileName) {
        const raw = String(fileName || '').trim();
        const sanitized = raw
            .replace(/\.save$/i, '')
            .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
            .replace(/\s+/g, '_')
            .replace(/_+/g, '_')
            .replace(/^_+|_+$/g, '');
        return sanitized || 'savegame';
    }

    _normalizeSaveSlot(slot) {
        const parsed = Number.parseInt(slot, 10);
        return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    }

    _resolveSaveFilePath(fileName, slot) {
        const root = this._getSaveStorageRoot();
        if (!root) return '';
        const baseName = this._sanitizeSaveBaseName(fileName);
        const normalizedSlot = this._normalizeSaveSlot(slot);
        return `${root}/${baseName}_${normalizedSlot}.save`;
    }

    async _writeExternalTextFile(path, content) {
        const response = await fetch('/api/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                path,
                content
            })
        });
        if (!response.ok) {
            const errorText = await response.text().catch(() => '');
            throw new Error(errorText || `Failed to save file (${response.status})`);
        }
        return true;
    }

    async _readExternalTextFile(path) {
        const response = await fetch('/fs/read?path=' + encodeURIComponent(path));
        if (!response.ok) {
            throw new Error(`Failed to read file (${response.status})`);
        }
        return response.text();
    }

    async saveGame(fileName, slot = 0) {
        const savePath = this._resolveSaveFilePath(fileName, slot);
        if (!savePath) {
            throw new Error('Save directory is unavailable.');
        }

        const payload = this._collectSaveGamePayload();
        await this._writeExternalTextFile(savePath, JSON.stringify(payload, null, 2));
        return {
            ok: true,
            path: savePath,
            slot: this._normalizeSaveSlot(slot),
            fileName: this._sanitizeSaveBaseName(fileName)
        };
    }

    async loadGame(fileName, slot = 0) {
        const savePath = this._resolveSaveFilePath(fileName, slot);
        if (!savePath) {
            throw new Error('Save directory is unavailable.');
        }

        const content = await this._readExternalTextFile(savePath);
        const parsed = JSON.parse(content || '{}');
        const savedGlobals = Array.isArray(parsed.globals) ? parsed.globals : [];
        const savedObjects = Array.isArray(parsed.objects) ? parsed.objects : [];

        let appliedGlobals = 0;
        let appliedObjects = 0;

        if (typeof window !== 'undefined') {
            if (!window.gcData || typeof window.gcData !== 'object') window.gcData = {};
            if (!Array.isArray(window.gcData.globalVars)) window.gcData.globalVars = [];
            appliedGlobals += this._applySavedVariablesToTarget(window.gcData.globalVars, savedGlobals, { createMissing: true });
        }

        if (this.globalLogicHost && Array.isArray(this.globalLogicHost.vars)) {
            appliedGlobals += this._applySavedVariablesToTarget(this.globalLogicHost.vars, savedGlobals, { createMissing: true });
        }

        for (const savedObject of savedObjects) {
            if (!savedObject || typeof savedObject !== 'object') continue;
            const target = (savedObject.uuid ? this.getGameObjectByUUID(savedObject.uuid) : null)
                || (savedObject.name ? this.getGameObjectByName(savedObject.name) : null);
            if (!target || !Array.isArray(target.vars)) continue;
            appliedObjects += this._applySavedVariablesToTarget(
                target.vars,
                Array.isArray(savedObject.vars) ? savedObject.vars : [],
                { createMissing: true }
            );
        }

        const prefabPreloadEntries = [...savedGlobals];
        savedObjects.forEach((savedObject) => {
            if (!savedObject || !Array.isArray(savedObject.vars)) return;
            prefabPreloadEntries.push(...savedObject.vars);
        });
        await this._preloadPrefabsFromVariableEntries(prefabPreloadEntries);

        return {
            ok: true,
            path: savePath,
            slot: this._normalizeSaveSlot(slot),
            fileName: this._sanitizeSaveBaseName(fileName),
            appliedGlobals,
            appliedObjects
        };
    }

    _getConfiguredGlobalLogicVars(data = null) {
        const source = (data && typeof data === 'object') ? data : (window.gcData || {});
        const variables = Array.isArray(source.globalVars) ? source.globalVars : [];
        return variables.map((variable) => this._normalizeLogicVariableDescriptor(variable));
    }

    async _prepareGlobalLogicForPlay(forceReload = false, data = null) {
        const configuredPath = this._getConfiguredGlobalLogicPath(data);
        this._globalLogicPath = configuredPath;

        if (!configuredPath) {
            this._clearGlobalLogicRuntime();
            this._resetGlobalLogicHostState();
            return null;
        }

        const sameRuntime = !forceReload
            && this.globalLogicRuntime
            && this.globalLogicRuntime.instance
            && String(this.globalLogicRuntime.path || '') === configuredPath;
        if (sameRuntime) {
            return this.globalLogicRuntime;
        }

        this._clearGlobalLogicRuntime();
        const host = this._resetGlobalLogicHostState();
        host.vars = this._getConfiguredGlobalLogicVars(data);
        const runtimeScript = {
            path: configuredPath,
            enabled: true,
            instance: null,
            _started: false,
            _loading: false,
            _isGlobalLogic: true
        };

        host.scripts = [runtimeScript];
        this.globalLogicRuntime = runtimeScript;

        const normalizedPath = String(configuredPath).replace(/\\/g, '/');
        if (normalizedPath.startsWith('engine/') || normalizedPath.startsWith('/engine/')) {
            runtimeScript._loading = true;
            const importPath = normalizedPath.startsWith('/') ? normalizedPath : '/' + normalizedPath;
            try {
                const module = await import(importPath + '?t=' + Date.now());
                runtimeScript.instance = module;
            } catch (error) {
                console.error(`Failed to preload global logic script ${configuredPath}:`, error);
            } finally {
                runtimeScript._loading = false;
            }
            return runtimeScript.instance ? runtimeScript : null;
        }

        const loadedAsset = await this.loadProjectScriptAsset(normalizedPath, { forceReload });
        if (!loadedAsset) {
            console.warn('[EDGE] Failed to load global logic asset:', configuredPath);
            return null;
        }

        this._applyLoadedProjectScript(host, runtimeScript, loadedAsset);
        return runtimeScript.instance ? runtimeScript : null;
    }

    _startGlobalLogicRuntime() {
        if (!this.globalLogicHost || !this.globalLogicRuntime) return false;
        return this._tryStartScript(this.globalLogicHost, this.globalLogicRuntime);
    }

    async configureGlobalLogicFromGameControllerData(data = null, options = {}) {
        const nextPath = this._getConfiguredGlobalLogicPath(data);
        this._globalLogicPath = nextPath;

        if (!this.isPlaying) return null;

        const runtime = await this._prepareGlobalLogicForPlay(options.forceReload === true, data);
        if (runtime) this._startGlobalLogicRuntime();
        return runtime;
    }

    _createLogicScriptInstance(gameObject, script, logicJson) {
        const perInstanceJson = typeof globalThis.structuredClone === 'function'
            ? globalThis.structuredClone(logicJson)
            : JSON.parse(JSON.stringify(logicJson));

        return {
            _json: perInstanceJson,
            update: () => {
                this.logicRunner.execute(gameObject, perInstanceJson, 'update', { script });
                this.logicRunner.execute(gameObject, perInstanceJson, 'on-timer', { script });
                this.logicRunner.execute(gameObject, perInstanceJson, 'on-input', { script });
                this.logicRunner.execute(gameObject, perInstanceJson, 'on-action-finished', { script });
                const pendingMessages = this._drainLogicMessages(script);
                pendingMessages.forEach((message) => {
                    this.logicRunner.execute(gameObject, perInstanceJson, 'receive-message', {
                        script,
                        message
                    });
                });
                this.logicRunner.execute(gameObject, perInstanceJson, 'mouse', { script });
            },
            start: () => {
                this.logicRunner.execute(gameObject, perInstanceJson, 'start', { script });
            }
        };
    }

    _applyLoadedProjectScript(gameObject, script, loadedAsset) {
        if (!loadedAsset || script.instance) return script.instance || null;

        if (loadedAsset.kind === 'logic') {
            script.instance = this._createLogicScriptInstance(gameObject, script, loadedAsset.data);
            return script.instance;
        }

        script._callBridge = script._callBridge || this._createProjectScriptCall(gameObject, script);
        const module = this.runScriptSource(gameObject, script, loadedAsset.data, { call: script._callBridge });
        if (module) {
            script.instance = module;
        }
        return script.instance || null;
    }

    _tryStartScript(gameObject, script) {
        if (!script || !script.instance || script._started || gameObject._isMeshLoading) return false;
        script._started = true;
        this.executeScript(gameObject, script, 'start');
        return true;
    }

    async preloadRuntimeScriptsBeforeLoop() {
        const runtimeRefs = [];
        const projectScriptPaths = new Set();
        const engineScriptLoads = [];
        const prefabVariablePaths = new Set();

        this.gameObjects.forEach((go) => {
            if (go && Array.isArray(go.vars)) {
                go.vars.forEach((variable) => {
                    if (!variable || variable.type !== 'Prefab') return;
                    const normalizedPrefabPath = this.normalizePrefabAssetPath(variable.value);
                    if (normalizedPrefabPath) {
                        prefabVariablePaths.add(normalizedPrefabPath);
                    }
                });
            }
            if (!go || !Array.isArray(go.scripts)) return;
            go.scripts.forEach((script) => {
                if (!script || !script.enabled || script.instance || script._loading || !script.path) return;

                runtimeRefs.push({ gameObject: go, script });

                const normalizedPath = String(script.path).replace(/\\/g, '/');
                if (normalizedPath.startsWith('engine/') || normalizedPath.startsWith('/engine/')) {
                    script._loading = true;
                    const importPath = normalizedPath.startsWith('/') ? normalizedPath : '/' + normalizedPath;
                    const loadPromise = import(importPath + '?t=' + Date.now())
                        .then((module) => {
                            script.instance = module;
                        })
                        .catch((err) => {
                            console.error(`Failed to preload engine script ${script.path}:`, err);
                        })
                        .finally(() => {
                            script._loading = false;
                        });
                    engineScriptLoads.push(loadPromise);
                    return;
                }

                projectScriptPaths.add(normalizedPath);
            });
        });

        if (projectScriptPaths.size > 0) {
            await Promise.all(Array.from(projectScriptPaths, (scriptPath) => this.loadProjectScriptAsset(scriptPath)));
        }

        if (engineScriptLoads.length > 0) {
            await Promise.all(engineScriptLoads);
        }

        if (this.globalLogicHost && Array.isArray(this.globalLogicHost.vars)) {
            this.globalLogicHost.vars.forEach((variable) => {
                if (!variable || variable.type !== 'Prefab') return;
                const normalizedPrefabPath = this.normalizePrefabAssetPath(variable.value);
                if (normalizedPrefabPath) {
                    prefabVariablePaths.add(normalizedPrefabPath);
                }
            });
        }

        if (prefabVariablePaths.size > 0) {
            await Promise.all(Array.from(prefabVariablePaths, (prefabPath) => (
                this.requestPrefabDefinition(prefabPath).catch((error) => {
                    console.warn(`[EDGE] Failed to preload prefab variable asset ${prefabPath}:`, error);
                    return null;
                })
            )));
        }

        runtimeRefs.forEach(({ gameObject, script }) => {
            if (!script || script.instance || script._loading || !script.path) return;

            const normalizedPath = String(script.path).replace(/\\/g, '/');
            if (normalizedPath.startsWith('engine/') || normalizedPath.startsWith('/engine/')) return;

            const loadedAsset = this.getCachedProjectScriptAsset(normalizedPath);
            if (!loadedAsset) return;

            this._applyLoadedProjectScript(gameObject, script, loadedAsset);
        });
    }

    getCachedProjectScriptAsset(scriptPath) {
        if (!scriptPath) return null;

        const normalizedPath = String(scriptPath).replace(/\\/g, '/');
        const absolutePath = this.absolutizePath(normalizedPath);
        return this.projectScriptCache.get(absolutePath) || null;
    }

    _normalizeLogicGroupLibrary(rawLibrary) {
        const normalized = { version: 1, groups: [] };
        if (!rawLibrary || typeof rawLibrary !== 'object') return normalized;

        const sourceGroups = Array.isArray(rawLibrary.groups) ? rawLibrary.groups : [];
        normalized.version = Number.isFinite(Number(rawLibrary.version)) ? Number(rawLibrary.version) : 1;
        normalized.groups = sourceGroups
            .filter((group) => group && typeof group === 'object')
            .map((group, index) => ({
                id: group.id ? String(group.id) : `grp_${index}`,
                name: group.name ? String(group.name) : `Group ${index + 1}`,
                inputs: Array.isArray(group.inputs) ? group.inputs : [],
                outputs: Array.isArray(group.outputs) ? group.outputs : [],
                nodes: Array.isArray(group.nodes) ? group.nodes : [],
                links: Array.isArray(group.links) ? group.links : []
            }));

        return normalized;
    }

    _getLogicGroupLibraryPath() {
        const root = (window.projectRoot || this.projectRoot || '').replace(/\\/g, '/').replace(/\/$/, '');
        return root ? `${root}/.logicgroups.json` : null;
    }

    async loadLogicGroupLibrary(force = false) {
        const path = this._getLogicGroupLibraryPath();
        if (!path) {
            this.logicGroupLibraryPath = null;
            this.logicGroupLibraryCache = this._normalizeLogicGroupLibrary(null);
            return this.logicGroupLibraryCache;
        }

        if (!force && this.logicGroupLibraryCache && this.logicGroupLibraryPath === path) {
            return this.logicGroupLibraryCache;
        }

        if (!force && this.pendingLogicGroupLibraryLoad && this.logicGroupLibraryPath === path) {
            return this.pendingLogicGroupLibraryLoad;
        }

        this.logicGroupLibraryPath = path;
        const loadPromise = (async () => {
            try {
                const res = await fetch(`/fs/read?path=${encodeURIComponent(path)}`);
                if (!res.ok) {
                    this.logicGroupLibraryCache = this._normalizeLogicGroupLibrary(null);
                    return this.logicGroupLibraryCache;
                }

                const content = await res.text();
                const parsed = content ? JSON.parse(content) : null;
                this.logicGroupLibraryCache = this._normalizeLogicGroupLibrary(parsed);
                return this.logicGroupLibraryCache;
            } catch (err) {
                console.warn('[EDGE Logic] Failed to load .logicgroups.json:', err);
                this.logicGroupLibraryCache = this._normalizeLogicGroupLibrary(null);
                return this.logicGroupLibraryCache;
            } finally {
                this.pendingLogicGroupLibraryLoad = null;
            }
        })();

        this.pendingLogicGroupLibraryLoad = loadPromise;
        return loadPromise;
    }

    async loadProjectScriptAsset(scriptPath, options = {}) {
        if (!scriptPath) return null;
        const forceReload = options && options.forceReload === true;

        const normalizedPath = String(scriptPath).replace(/\\/g, '/');
        const absolutePath = this.absolutizePath(normalizedPath);
        if (!absolutePath) return null;

        const isLogicAsset = this._isLogicScriptPath(normalizedPath);
        if (forceReload && this.projectScriptCache.has(absolutePath)) {
            this.projectScriptCache.delete(absolutePath);
        }

        if (this.projectScriptCache.has(absolutePath)) {
            return this.projectScriptCache.get(absolutePath);
        }
        if (this.pendingProjectScriptLoads.has(absolutePath)) {
            return this.pendingProjectScriptLoads.get(absolutePath);
        }

        const loadPromise = (async () => {
            try {
                const res = await fetch('/fs/read?path=' + encodeURIComponent(absolutePath));
                if (!res.ok) throw new Error('Script not found at ' + absolutePath);

                if (isLogicAsset) {
                    const logicJson = JSON.parse(await res.text());
                    const groupLibrary = await this.loadLogicGroupLibrary(forceReload);
                    const expandedLogic = this.logicRunner.expandGroups(logicJson, groupLibrary);
                    const asset = { kind: 'logic', data: expandedLogic };
                    this.projectScriptCache.set(absolutePath, asset);
                    await this.preloader.preloadFromLogic(expandedLogic);
                    return asset;
                }

                const source = await res.text();
                const asset = { kind: 'script', data: source };
                this.projectScriptCache.set(absolutePath, asset);
                await this.preloadModules(source);
                return asset;
            } catch (e) {
                console.error('[EDGE] Failed to load project script asset ' + normalizedPath + ':', e);
                return null;
            } finally {
                this.pendingProjectScriptLoads.delete(absolutePath);
            }
        })();

        this.pendingProjectScriptLoads.set(absolutePath, loadPromise);
        return loadPromise;
    }

    _collectPrefabDefinitionScriptPaths(prefabNode, result = new Set()) {
        if (!prefabNode || typeof prefabNode !== 'object') return result;

        if (Array.isArray(prefabNode.scripts)) {
            prefabNode.scripts.forEach((script) => {
                if (!script || script.enabled === false || !script.path) return;
                result.add(String(script.path).replace(/\\/g, '/'));
            });
        }

        if (Array.isArray(prefabNode.children)) {
            prefabNode.children.forEach((child) => this._collectPrefabDefinitionScriptPaths(child, result));
        }
        return result;
    }

    async preloadPrefabRuntimeAssets(prefabData) {
        const normalizedPrefab = this.normalizePrefabData(prefabData);
        const scriptPaths = new Set();
        (normalizedPrefab.roots || []).forEach((root) => this._collectPrefabDefinitionScriptPaths(root, scriptPaths));
        if (scriptPaths.size === 0) return normalizedPrefab;

        await Promise.all(Array.from(scriptPaths, (scriptPath) => this.loadProjectScriptAsset(scriptPath)));
        return normalizedPrefab;
    }

    primeRuntimeScriptsForRoots(roots = []) {
        const allObjects = [];
        roots.forEach((root) => this._collectGameObjectHierarchy(root, allObjects));

        allObjects.forEach((go) => {
            if (!go || !Array.isArray(go.scripts)) return;
            go.scripts.forEach((script) => {
                if (!script || !script.enabled || script.instance || script._loading) return;
                if (script.path && (script.path.startsWith('engine/') || script.path.startsWith('/engine/'))) return;

                const loadedAsset = this.getCachedProjectScriptAsset(script.path);
                if (!loadedAsset) return;

                this._applyLoadedProjectScript(go, script, loadedAsset);
                this._tryStartScript(go, script);
            });
        });
    }

    transformBGESource(source) {
        // Transform top-level declarations to bind to 'this' (shared scope)
        let transformed = source;

        // 1. Transform: function Name() { ... }  =>  this.Name = function Name() { ... }
        transformed = transformed.replace(/^(function)\s+([a-zA-Z0-9_]+)/gm, 'this.$2 = $1 $2');

        // 2. Transform: let/const/var Name = ...  =>  this.Name = ...
        transformed = transformed.replace(/^(let|const|var)\s+([a-zA-Z0-9_]+)/gm, 'this.$2');

        // 3. Transform: Name = ...  =>  this.Name = ... (Direct assignment at start of line)
        // Avoid transformations inside blocks or strings by keeping it simple: line starts with identifier =
        transformed = transformed.replace(/^([a-zA-Z0-9_]+)\s*=/gm, 'this.$1 =');

        return transformed;
    }

    async preloadModules(source, visited = new Set()) {
        const callRegex = /call\s*\(\s*["']([^"']+)["']\s*\)/g;
        let match;
        const promises = [];

        while ((match = callRegex.exec(source)) !== null) {
            const moduleName = match[1];
            if (visited.has(moduleName)) continue;
            visited.add(moduleName);

            promises.push(this.loadModuleSource(moduleName, "preloader", "preloader").then(async moduleSource => {
                if (moduleSource) {
                    await this.preloadModules(moduleSource, visited);
                }
            }));
        }
        await Promise.all(promises);
    }

    async loadModuleSource(moduleName, scriptPath, objName) {
        if (this.moduleCache.has(moduleName)) {
            return this.moduleCache.get(moduleName);
        }

        const projectRoot = window.projectRoot || "";
        const modulePath = `${projectRoot}/game/modules/${moduleName}.js`;

        try {
            const res = await fetch(`/fs/read?path=${encodeURIComponent(modulePath)}&t=${Date.now()}`);
            if (!res.ok) throw new Error(`Module not found at ${modulePath}`);
            const text = await res.text();

            this.moduleCache.set(moduleName, text);
            return text;
        } catch (e) {
            console.error(`[EDGE Error] call("${moduleName}") failed.\nScript: ${scriptPath}\nObject: ${objName}\nError: ${e.message}`);
            return null;
        }
    }

    runScriptSource(gameObject, script, source, params = {}) {
        // Initialize persistent scope if not exists
        if (!script._scope) {
            script._scope = {
                EDGE: this.EDGE,
                edge: this.EDGE,
                gameObject: gameObject,
                Input: this.input,
                Time: this.time,
                State: script.state || {},
                deltaTime: this.time.deltaTime
            };
            // Add params to initial scope
            Object.assign(script._scope, params);
        } else {
            // Update dynamic variables in scope
            script._scope.deltaTime = this.time.deltaTime;
        }

        try {
            const transformed = this.transformBGESource(source);

            // We use 'with(this)' so any UNQUALIFIED access (like 'gold') 
            // looks for 'this.gold' first.
            const runner = new Function('EDGE', 'gameObject', 'call', 'with(this) { ' + transformed + ' }');

            // PROXY: Make 'this' refer to gameObject but preserve script scope
            const scopeProxy = new Proxy(script._scope, {
                get: (target, prop) => {
                    // 1. Direct hit in scope (persistent vars, call, EDGE, etc.)
                    if (prop in target) return target[prop];

                    // 2. Delegate to gameObject
                    if (gameObject && prop in gameObject) {
                        const value = gameObject[prop];
                        if (typeof value === 'function') {
                            return value.bind(gameObject);
                        }
                        return value;
                    }
                    return undefined;
                },
                set: (target, prop, value) => {
                    // 1. If property exists in gameObject, update it there
                    if (gameObject && prop in gameObject && !(prop in target)) {
                        gameObject[prop] = value;
                        return true;
                    }
                    // 2. Otherwise update in script-local target
                    target[prop] = value;
                    return true;
                },
                has: (target, prop) => {
                    return (prop in target) || (gameObject && prop in gameObject);
                }
            });

            // Execute with scopeProxy as 'this'
            runner.call(scopeProxy, this.EDGE, gameObject, params.call);

            // Capture start/update from the object scope
            return {
                start: typeof script._scope.start === 'function' ? script._scope.start : null,
                update: typeof script._scope.update === 'function' ? script._scope.update : null
            };
        } catch (e) {
            console.error(`[EDGE Error] Script logic error in ${script.path}:`, e);
            return null;
        }
    }

    _normalizeSoundPath(soundPath) {
        const raw = soundPath == null ? '' : String(soundPath).trim();
        if (!raw) return null;

        const normalized = raw.replace(/\\/g, '/');
        const isExternalUrl = /^(https?:\/\/|data:|blob:)/i.test(normalized);
        if (isExternalUrl) {
            return {
                cacheKey: normalized,
                requestUrl: normalized
            };
        }

        const isEngineResource = normalized.startsWith('/engine/') || normalized.startsWith('engine/');
        if (isEngineResource) {
            const requestUrl = normalized.startsWith('/') ? normalized : ('/' + normalized);
            return {
                cacheKey: requestUrl,
                requestUrl
            };
        }

        const isAbsoluteFs = /^[a-zA-Z]:/.test(normalized) || normalized.startsWith('//');
        let localPath = isAbsoluteFs ? normalized : normalized.replace(/^\.?\//, '');
        if (!isAbsoluteFs && !localPath.toLowerCase().startsWith('sounds/')) {
            localPath = `sounds/${localPath}`;
        }

        const absolutePath = isAbsoluteFs ? localPath : this.absolutizePath(localPath);
        if (!absolutePath) return null;

        return {
            cacheKey: absolutePath,
            requestUrl: `/fs/read?path=${encodeURIComponent(absolutePath)}`
        };
    }

    _resolveSoundHost(origin) {
        if (!origin) return null;
        if (origin.isObject3D) return origin;
        if (origin.mesh && origin.mesh.isObject3D) return origin.mesh;
        return null;
    }

    _disposeManagedSound(sound) {
        if (!sound) return;

        this.activeAudioNodes.delete(sound);

        try {
            if (sound.isPlaying && typeof sound.stop === 'function') {
                sound.stop();
            }
        } catch (_error) {
            // ignored
        }

        try {
            sound.onEnded = () => { };
        } catch (_error) {
            // ignored
        }

        try {
            if (typeof sound.disconnect === 'function') {
                sound.disconnect();
            }
        } catch (_error) {
            // ignored
        }

        try {
            if (typeof sound.removeFromParent === 'function') {
                sound.removeFromParent();
            } else if (sound.parent && typeof sound.parent.remove === 'function') {
                sound.parent.remove(sound);
            }
        } catch (_error) {
            // ignored
        }
    }

    stopSounds(options = {}) {
        const opts = (options && typeof options === 'object') ? options : {};
        const hasOriginFilter = Object.prototype.hasOwnProperty.call(opts, 'origin');
        const hasPathFilter = Object.prototype.hasOwnProperty.call(opts, 'path') || Object.prototype.hasOwnProperty.call(opts, 'soundPath');

        const originHost = hasOriginFilter ? this._resolveSoundHost(opts.origin) : null;
        const hostUuid = originHost && originHost.uuid ? originHost.uuid : null;

        let pathKey = null;
        if (hasPathFilter) {
            const normalizedPath = this._normalizeSoundPath(opts.path ?? opts.soundPath);
            pathKey = normalizedPath ? normalizedPath.cacheKey : null;
        }

        const sounds = Array.from(this.activeAudioNodes);
        for (let i = 0; i < sounds.length; i++) {
            const sound = sounds[i];
            const meta = sound && sound.userData ? sound.userData.__EDGEAudioMeta : null;
            const soundHostUuid = meta && meta.hostUuid ? meta.hostUuid : null;
            const soundPathKey = meta && meta.pathKey ? meta.pathKey : null;

            if (hasOriginFilter && soundHostUuid !== hostUuid) continue;
            if (hasPathFilter && soundPathKey !== pathKey) continue;
            this._disposeManagedSound(sound);
        }
    }

    stopAllSounds() {
        this.stopSounds();
    }

    _loadSoundBuffer(soundPath) {
        const normalized = this._normalizeSoundPath(soundPath);
        if (!normalized) return Promise.resolve(null);

        const { cacheKey, requestUrl } = normalized;
        if (this.audioBufferCache.has(cacheKey)) {
            return Promise.resolve(this.audioBufferCache.get(cacheKey));
        }
        if (this.pendingAudioBufferLoads.has(cacheKey)) {
            return this.pendingAudioBufferLoads.get(cacheKey);
        }

        if (!this.audioLoader) {
            try {
                this.audioLoader = new THREE.AudioLoader();
            } catch (_error) {
                return Promise.resolve(null);
            }
        }

        const loadPromise = new Promise((resolve, reject) => {
            this.audioLoader.load(
                requestUrl,
                (buffer) => {
                    this.audioBufferCache.set(cacheKey, buffer);
                    this.pendingAudioBufferLoads.delete(cacheKey);
                    resolve(buffer);
                },
                undefined,
                (error) => {
                    this.pendingAudioBufferLoads.delete(cacheKey);
                    reject(error);
                }
            );
        }).catch((error) => {
            console.error('[Audio] Failed to load sound:', soundPath, error);
            return null;
        });

        this.pendingAudioBufferLoads.set(cacheKey, loadPromise);
        return loadPromise;
    }

    async playSound(options = {}) {
        const opts = (typeof options === 'string')
            ? { path: options }
            : ((options && typeof options === 'object') ? options : {});

        const rawPath = opts.path ?? opts.soundPath ?? '';
        const normalizedPath = this._normalizeSoundPath(rawPath);
        if (!normalizedPath) return null;

        if (!this.audioListener) {
            try {
                this.audioListener = new THREE.AudioListener();
                if (this.camera) this.camera.add(this.audioListener);
            } catch (error) {
                console.error('[Audio] Could not create AudioListener:', error);
                return null;
            }
        }
        this._ensureAudioListenerAttachment();
        if (!this.audioLoader) {
            try {
                this.audioLoader = new THREE.AudioLoader();
            } catch (error) {
                console.error('[Audio] Could not create AudioLoader:', error);
                return null;
            }
        }

        const buffer = await this._loadSoundBuffer(rawPath);
        if (!buffer) return null;

        const useSpatial = opts.spatial !== undefined ? !!opts.spatial : true;
        const resolvedHost = this._resolveSoundHost(opts.origin);
        const attachmentHost = useSpatial
            ? (resolvedHost || this.camera || this.scene)
            : (this.camera || this.scene);

        if (!attachmentHost || typeof attachmentHost.add !== 'function') {
            console.warn('[Audio] No valid host found for sound:', rawPath);
            return null;
        }

        if (opts.stopPrevious) {
            this.stopSounds({ origin: resolvedHost || attachmentHost, path: rawPath });
        }

        let sound = null;
        try {
            sound = useSpatial
                ? new THREE.PositionalAudio(this.audioListener)
                : new THREE.Audio(this.audioListener);
            attachmentHost.add(sound);
            sound.setBuffer(buffer);
        } catch (error) {
            console.error('[Audio] Failed to create sound instance:', error);
            if (sound && sound.parent) sound.parent.remove(sound);
            return null;
        }

        const parseNumber = (value, fallback) => {
            const number = Number(value);
            return Number.isFinite(number) ? number : fallback;
        };

        const volume = Math.max(0, parseNumber(opts.volume, 1.0));
        const loop = !!opts.loop;
        const playbackRate = Math.max(0.01, parseNumber(opts.playbackRate, 1.0));
        let spatialMaxDistance = null;
        sound.setVolume(volume);
        sound.setLoop(loop);
        sound.setPlaybackRate(playbackRate);

        if (
            useSpatial &&
            typeof sound.setRefDistance === 'function' &&
            typeof sound.setMaxDistance === 'function' &&
            typeof sound.setRolloffFactor === 'function' &&
            typeof sound.setDirectionalCone === 'function'
        ) {
            const refDistance = Math.max(0.01, parseNumber(opts.refDistance, 2.0));
            const maxDistance = Math.max(refDistance, parseNumber(opts.maxDistance, 30.0));
            const rolloffFactor = Math.max(0.01, parseNumber(opts.rolloffFactor, 1.0));
            const distanceModel = ['linear', 'inverse', 'exponential'].includes(String(opts.distanceModel || '').toLowerCase())
                ? String(opts.distanceModel).toLowerCase()
                : 'inverse';
            const coneInner = Math.max(0, Math.min(360, parseNumber(opts.coneInner, 360.0)));
            const coneOuter = Math.max(0, Math.min(360, parseNumber(opts.coneOuter, 360.0)));
            const coneOuterGain = Math.max(0, Math.min(1, parseNumber(opts.coneOuterGain, 0.0)));
            spatialMaxDistance = maxDistance;

            sound.setRefDistance(refDistance);
            sound.setMaxDistance(maxDistance);
            sound.setRolloffFactor(rolloffFactor);
            if (typeof sound.setDistanceModel === 'function') {
                sound.setDistanceModel(distanceModel);
            }
            sound.setDirectionalCone(coneInner, coneOuter, coneOuterGain);

            if (attachmentHost === this.camera) {
                console.warn('[Audio] Spatial sound is attached to the active camera. Distance attenuation may appear constant while moving with the camera.');
            }

            const offset = opts.offset;
            const ox = offset && typeof offset === 'object' ? Number(offset.x) : 0;
            const oy = offset && typeof offset === 'object' ? Number(offset.y) : 0;
            const oz = offset && typeof offset === 'object' ? Number(offset.z) : 0;
            sound.position.set(
                Number.isFinite(ox) ? ox : 0,
                Number.isFinite(oy) ? oy : 0,
                Number.isFinite(oz) ? oz : 0
            );
        }

        sound.userData = sound.userData || {};
        sound.userData.__EDGEAudioMeta = {
            pathKey: normalizedPath.cacheKey,
            hostUuid: attachmentHost && attachmentHost.uuid ? attachmentHost.uuid : null,
            spatial: useSpatial,
            baseVolume: volume,
            maxDistance: useSpatial ? spatialMaxDistance : null
        };

        const previousOnEnded = typeof sound.onEnded === 'function'
            ? sound.onEnded.bind(sound)
            : null;
        sound.onEnded = () => {
            if (previousOnEnded) previousOnEnded();
            if (!sound.loop) this._disposeManagedSound(sound);
        };

        try {
            const audioContext = this.audioListener.context;
            if (audioContext && audioContext.state === 'suspended') {
                await audioContext.resume();
            }
        } catch (_error) {
            // ignored
        }

        try {
            this.activeAudioNodes.add(sound);
            sound.play();
            return sound;
        } catch (error) {
            console.error('[Audio] Failed to play sound:', rawPath, error);
            this._disposeManagedSound(sound);
            return null;
        }
    }



    absolutizePath(path) {
        if (!path) return path;

        // 1. Normalize slashes first
        let p = path.replace(/\\/g, '/');

        // 2. Check if already absolute (Drive letter C:/ or network //)
        if (/^[a-zA-Z]:/.test(p) || p.startsWith('//')) {
            // Collapse multiple slashes but keep leading // if network
            const isNetwork = p.startsWith('//');
            p = p.replace(/\/+/g, '/');
            return isNetwork ? '/' + p : p;
        }

        // 3. Try host-side helper (standardized bridge)
        if (window.absolutizePath) return window.absolutizePath(path);

        // 4. Internal fallback (using this.projectRoot or window.projectRoot)
        const root = (window.projectRoot || this.projectRoot || '').replace(/\\/g, '/').replace(/\/$/, '');
        if (!root) return p.replace(/\/+/g, '/');

        let rel = p;
        if (!rel.startsWith('/')) rel = '/' + rel;

        // Final normalization to prevent double slashes
        const result = (root + rel).replace(/\/+/g, '/');

        // If it was a network path (starting with //), restore the first extra slash
        return (root.startsWith('//') || p.startsWith('//')) ? '/' + result : result;
    }
}





























































































