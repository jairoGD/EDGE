import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import { FisheyeCameraRenderer } from '../../core/camera/FisheyeCameraRenderer.js?v=2';
import { prepareSecondarySceneShadows } from '../camera/SecondarySceneShadows.js?v=1';

export function createInspectorRefreshController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const THREERef = options.THREE || globalThis.THREE;

    if (!windowRef || !THREERef) return null;
    if (windowRef.__inspectorRefreshController) return windowRef.__inspectorRefreshController;

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getSingleSelectedUUID = () => {
        if (typeof options.getSingleSelectedUUID === 'function') return options.getSingleSelectedUUID();
        if (typeof windowRef.getSingleSelectedUUID === 'function') return windowRef.getSingleSelectedUUID();
        return null;
    };

    function refreshOutliner() {
        if (typeof options.refreshOutliner === 'function') options.refreshOutliner();
    }

    function rebuildInspector() {
        if (typeof options.rebuildInspector === 'function') options.rebuildInspector();
    }

    if (windowRef.lastSelectedUUID === undefined) windowRef.lastSelectedUUID = null;
    if (windowRef.lockedInspectorUUID === undefined) windowRef.lockedInspectorUUID = null;

    let previewRenderer = null;
    let previewRendererCanvas = null;
    let previewFisheyeRenderer = null;

    function disposePreviewRenderer() {
        if (previewFisheyeRenderer) {
            previewFisheyeRenderer.dispose();
            previewFisheyeRenderer = null;
        }
        if (!previewRenderer) return;
        try {
            previewRenderer.dispose();
            if (typeof previewRenderer.forceContextLoss === 'function') {
                previewRenderer.forceContextLoss();
            }
        } catch (_error) {
            // Ignore disposal errors during inspector teardown/rebuild.
        }
        previewRenderer = null;
        previewRendererCanvas = null;
    }

    function ensurePreviewRenderer(canvas) {
        if (!canvas) return null;

        if (previewRenderer && previewRendererCanvas !== canvas) {
            disposePreviewRenderer();
        }

        if (!previewRenderer) {
            try {
                previewRenderer = new THREERef.WebGLRenderer({
                    canvas,
                    antialias: true,
                    alpha: false,
                    preserveDrawingBuffer: false
                });
                previewRenderer.setPixelRatio(1);
                previewRendererCanvas = canvas;
            } catch (error) {
                console.warn('[Inspector] Failed to create camera preview renderer:', error);
                previewRenderer = null;
                previewRendererCanvas = null;
                return null;
            }
        }

        return previewRenderer;
    }

    function findGameObject(uuid) {
        const engine = getEngine();
        if (!engine || !engine.gameObjects || !uuid) return null;
        return engine.gameObjects.find((gameObject) => gameObject.uuid === uuid) || null;
    }

    function updateCameraPreview() {
        const canvas = document.getElementById('camera-preview-canvas');
        const engine = getEngine();
        if (!canvas || !engine) return;

        const renderer = ensurePreviewRenderer(canvas);
        if (!renderer) return;

        const targetUUID = windowRef.lockedInspectorUUID || getSingleSelectedUUID();
        if (!targetUUID) return;

        const selectedObject = findGameObject(targetUUID);
        if (!selectedObject || selectedObject.type !== 'Camera' || !selectedObject.cameraComponent) return;

        selectedObject.cameraComponent.updateMatrixWorld(true);

        const container = document.getElementById('camera-preview-container');
        if (!container) return;

        const targetAspect = selectedObject.fixedAspect && selectedObject.resolutionHeight
            ? selectedObject.resolutionWidth / selectedObject.resolutionHeight
            : 1.5;

        container.style.aspectRatio = `${targetAspect.toFixed(5)}`;

        const renderWidth = container.clientWidth;
        const renderHeight = container.clientHeight;
        if (renderWidth <= 0 || renderHeight <= 0) return;

        if (canvas.width !== renderWidth || canvas.height !== renderHeight) {
            canvas.width = renderWidth;
            canvas.height = renderHeight;
            renderer.setSize(renderWidth, renderHeight, false);
        }

        const previousVisibility = selectedObject.mesh ? selectedObject.mesh.visible : true;
        const previousProjectionState = typeof selectedObject.captureProjectionState === 'function'
            ? selectedObject.captureProjectionState()
            : null;
        let restoreShadows = () => {};

        try {
            if (selectedObject.mesh) selectedObject.mesh.visible = false;

            if (typeof selectedObject.applyProjectionAspect === 'function') {
                selectedObject.applyProjectionAspect(targetAspect);
            } else {
                selectedObject.cameraComponent.aspect = targetAspect;
                selectedObject.cameraComponent.updateProjectionMatrix();
            }

            restoreShadows = prepareSecondarySceneShadows(engine, renderer, selectedObject.cameraComponent);

            renderer.setClearColor(0x333333, 1);
            renderer.clear();
            if (selectedObject.projectionType === 'fisheye') {
                if (!previewFisheyeRenderer) previewFisheyeRenderer = new FisheyeCameraRenderer();
                previewFisheyeRenderer.renderScene(
                    renderer,
                    engine.scene,
                    selectedObject.cameraComponent,
                    selectedObject,
                    null
                );
            } else {
                renderer.render(engine.scene, selectedObject.cameraComponent);
            }
        } finally {
            restoreShadows();
            if (selectedObject.mesh) selectedObject.mesh.visible = previousVisibility;
            if (typeof selectedObject.restoreProjectionState === 'function') {
                selectedObject.restoreProjectionState(previousProjectionState);
            } else if (previousProjectionState && Number.isFinite(previousProjectionState.aspect)) {
                selectedObject.cameraComponent.aspect = previousProjectionState.aspect;
                selectedObject.cameraComponent.updateProjectionMatrix();
            }
        }
    }

    function refreshInspector() {
        if (windowRef.lockedInspectorUUID) {
            const lockedGameObject = findGameObject(windowRef.lockedInspectorUUID);
            if (lockedGameObject) {
                updateCameraPreview();
                refreshOutliner();
                return;
            }
            windowRef.lockedInspectorUUID = null;
        }

        rebuildInspector();
        refreshOutliner();
    }

    const controller = {
        findGameObject,
        refreshInspector,
        updateCameraPreview,
        getLockedInspectorUUID() {
            return windowRef.lockedInspectorUUID || null;
        },
        setLockedInspectorUUID(value) {
            windowRef.lockedInspectorUUID = value || null;
            return windowRef.lockedInspectorUUID;
        },
        getLastSelectedUUID() {
            return windowRef.lastSelectedUUID || null;
        },
        setLastSelectedUUID(value) {
            windowRef.lastSelectedUUID = value || null;
            return windowRef.lastSelectedUUID;
        },
        installGlobals() {
            windowRef.refreshInspector = refreshInspector;
            windowRef.updateCameraPreview = updateCameraPreview;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__inspectorRefreshController = controller;
    setEditorContextValue('inspectorRefreshController', controller);
    return controller;
}
