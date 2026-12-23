import { setEditorContextValue } from '../app/EditorContext.js?v=1';

import { createCameraViewFrame } from './CameraViewFrame.js?v=2';

export function createPilotCameraController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;
    const THREERef = options.THREE || windowRef.THREE;

    if (!windowRef || !documentRef || !THREERef) return null;
    if (windowRef.__pilotCameraController) return windowRef.__pilotCameraController;

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getSingleSelectedUUID = () => (
        typeof options.getSingleSelectedUUID === 'function'
            ? options.getSingleSelectedUUID()
            : (typeof windowRef.getSingleSelectedUUID === 'function' ? windowRef.getSingleSelectedUUID() : (windowRef.selectedObjectUUID || null))
    );
    const notifyUser = (message, type = 'error') => {
        if (typeof options.showToast === 'function') {
            options.showToast(message, type);
            return;
        }
        if (typeof windowRef.showToast === 'function') {
            windowRef.showToast(message, type);
            return;
        }
        if (typeof options.alertUser === 'function') {
            options.alertUser(message);
            return;
        }
        if (typeof windowRef.alert === 'function') windowRef.alert(message);
    };

    function getPilotCheckbox() {
        return documentRef.getElementById('chk-pilot');
    }

    function getFovInput() {
        return documentRef.getElementById('inp-editor-fov');
    }

    function getCameraFov(go) {
        if (!go) return null;

        const cameraComponent = go.cameraComponent;
        if (cameraComponent && cameraComponent.isPerspectiveCamera) {
            return Number.isFinite(cameraComponent.fov) ? cameraComponent.fov : null;
        }

        const fov = Number(go.fov);
        return Number.isFinite(fov) ? fov : null;
    }

    function syncPilotCameraProjection() {
        if (!windowRef.isPilotingCamera || !windowRef.pilotCameraTarget) return false;

        const engine = getEngine();
        if (!engine || !engine.camera) return false;

        const sceneFov = getCameraFov(windowRef.cameraMarkerPreviewTarget || windowRef.pilotCameraTarget);
        if (!Number.isFinite(sceneFov)) return false;

        if (engine.camera.fov !== sceneFov) {
            engine.camera.fov = sceneFov;
            if (typeof engine.camera.updateProjectionMatrix === 'function') {
                engine.camera.updateProjectionMatrix();
            }
        }

        const fovInput = getFovInput();
        if (fovInput) {
            fovInput.value = sceneFov;
            fovInput.disabled = true;
        }
        return true;
    }

    if (typeof windowRef.isPilotingCamera !== 'boolean') windowRef.isPilotingCamera = false;
    if (typeof windowRef.pilotCameraTarget === 'undefined') windowRef.pilotCameraTarget = null;
    if (typeof windowRef.prePilotCameraState === 'undefined') windowRef.prePilotCameraState = null;
    let navigationPending = false;
    let projectionPending = false;
    let lockedCamera = null;
    const frame = createCameraViewFrame(THREERef, documentRef);

    function getSelectedCamera(engine) {
        const selectedUUID = getSingleSelectedUUID();
        if (!selectedUUID) return null;

        const selectedGO = (engine.getAllGameObjects?.() || engine.gameObjects).find((g) => g.uuid === selectedUUID);
        if (!selectedGO) return null;
        if (selectedGO.type !== 'Camera') return null;
        if (!selectedGO.mesh) return null;
        return selectedGO;
    }

    function getDefaultCamera(engine) {
        const ref = options.getCurrentSceneInitialCameraName?.() ?? windowRef.currentSceneInitialCamera ?? engine.currentSceneInitialCamera;
        const objects = engine.getAllGameObjects?.() || engine.gameObjects || [];
        return engine.resolveCameraGameObject?.(ref, { allowTagLookup: false })
            || objects.find(go => go.type === 'Camera' && go.mesh && (go.uuid === ref || go.name === ref))
            || objects.find(go => go.type === 'Camera' && go.mesh);
    }

    function alignPilotViewToCamera(go) {
        const engine = getEngine();
        const ec = engine?.editorCamera;
        const component = go?.cameraComponent;
        if (!component || !ec?.camera) return false;
        const orthographic = !!component.isOrthographicCamera;
        if (orthographic !== !!ec.camera.isOrthographicCamera && !ec.toggleProjection({ navigation: false })) {
            return false;
        }
        if (orthographic) {
            ec._orthographicHalfHeight = (component.top - component.bottom) / (2 * component.zoom);
            ec.setProjectionAspect(ec.camera.aspect);
        }
        ec.setOrbitPoseFromCamera(component);
        syncPilotCameraProjection();
        return true;
    }

    function togglePilotCamera(enabled, { camera = null, keepView = false } = {}) {
        const engine = getEngine();
        if (!engine || engine.isPlaying || !engine.camera || !engine.editorCamera) return false;

        const chk = getPilotCheckbox();
        const ec = engine.editorCamera;

        if (enabled) {
            const go = camera || getDefaultCamera(engine);
            if (!go) {
                notifyUser('This scene has no camera.', 'error');
                if (chk) chk.checked = false;
                return false;
            }

            const fovInput = getFovInput();
            const previous = windowRef.prePilotCameraState;
            windowRef.prePilotCameraState ??= {
                target: ec.targetEnd.clone(),
                spherical: ec.sphericalEnd.clone(),
                fov: engine.camera.fov,
                roll: ec.orbitRoll,
                orthographic: !!engine.camera.isOrthographicCamera,
                orthographicHalfHeight: ec._orthographicHalfHeight,
                fovInputDisabled: fovInput ? fovInput.disabled : false
            };

            if (previous?.pilotedGO && previous.pilotedGO !== go) suppressHelper(previous.pilotedGO, false);
            windowRef.pilotCameraTarget = go;
            windowRef.isPilotingCamera = true;
            navigationPending = false;
            projectionPending = false;
            lockedCamera = go.lockViewToCamera ? go : null;
            frame.reset();
            alignPilotViewToCamera(go);

            windowRef.prePilotCameraState.pilotedGO = go;
            suppressHelper(go, true);
            if (chk) chk.checked = true;

            windowRef.uiActionEditorRefreshCameraMarkerPreview?.();

            if (engine.transformControls) engine.transformControls.update();

            return true;
        }

        if (keepView) alignPilotViewToCamera(windowRef.cameraMarkerPreviewTarget || windowRef.pilotCameraTarget);
        windowRef.isPilotingCamera = false;
        navigationPending = false;
        projectionPending = false;
        lockedCamera = null;
        frame.reset();
        windowRef.pilotCameraTarget = null;
        windowRef.cameraMarkerPreviewTarget = null;
        windowRef.uiActionEditorRefreshCameraMarkerPreview?.();

        if (!keepView && windowRef.prePilotCameraState) {
            const previous = windowRef.prePilotCameraState;
            if (previous.orthographic !== !!engine.camera.isOrthographicCamera) ec.toggleProjection?.({ navigation: false });
            if (previous.orthographic && Number.isFinite(previous.orthographicHalfHeight)) {
                ec._orthographicHalfHeight = previous.orthographicHalfHeight;
                ec.setProjectionAspect(engine.camera.aspect);
            }
            ec.targetEnd.copy(windowRef.prePilotCameraState.target);
            ec.target.copy(windowRef.prePilotCameraState.target);
            ec.sphericalEnd.copy(windowRef.prePilotCameraState.spherical);
            ec.spherical.copy(windowRef.prePilotCameraState.spherical);
            ec.orbitRoll = previous.roll;

            if (Number.isFinite(windowRef.prePilotCameraState.fov)) {
                engine.camera.fov = windowRef.prePilotCameraState.fov;
                engine.camera.updateProjectionMatrix();

                const fovInput = getFovInput();
                if (fovInput) {
                    fovInput.value = windowRef.prePilotCameraState.fov;
                    fovInput.disabled = windowRef.prePilotCameraState.fovInputDisabled === true;
                }
            }

            ec.enableSmoothing = false;
            if (ec.syncOrbitPose) ec.syncOrbitPose();
            else ec.update();
        }

        if (windowRef.prePilotCameraState?.pilotedGO) {
            suppressHelper(windowRef.prePilotCameraState.pilotedGO, false);
            const fovInput = getFovInput();
            if (fovInput) fovInput.disabled = windowRef.prePilotCameraState.fovInputDisabled;
        }
        windowRef.prePilotCameraState = null;
        if (chk) chk.checked = false;
        return true;
    }

    function suppressHelper(go, suppressed) {
        if (typeof go.setEditorPilotViewSuppressed === 'function') go.setEditorPilotViewSuppressed(suppressed);
        else if (go.editorHelper) go.editorHelper.visible = !suppressed;
    }

    function beginNavigation(gesture) {
        const engine = getEngine();
        if (!windowRef.isPilotingCamera || engine?.isPlaying) return false;
        const go = windowRef.cameraMarkerPreviewTarget || windowRef.pilotCameraTarget;
        if (go?.lockViewToCamera) {
            lockedCamera = go;
            navigationPending = true;
            if (gesture?.type === 'axis-view' || gesture?.type === 'projection') projectionPending = true;
        } else if (lockedCamera === go) {
            togglePilotCamera(false, { keepView: true });
        } else if (go?.cameraComponent && (gesture?.type === 'pan' || gesture?.type === 'zoom')
            && frame.navigate(gesture, engine?.canvas)) {
            return true;
        } else {
            togglePilotCamera(false, { keepView: true });
        }
        return false;
    }

    function updateCameraView() {
        const engine = getEngine();
        const go = windowRef.cameraMarkerPreviewTarget || windowRef.pilotCameraTarget;
        if (!windowRef.isPilotingCamera || engine?.isPlaying || !engine?.camera || !go?.mesh) return false;

        if (lockedCamera === go && !go.lockViewToCamera) {
            togglePilotCamera(false, { keepView: true });
            return false;
        }
        lockedCamera = go.lockViewToCamera ? go : null;

        const moveCamera = go.lockViewToCamera && (navigationPending || engine.editorCamera?.enableSmoothing);
        const applyProjection = projectionPending;
        navigationPending = false;
        projectionPending = false;
        syncPilotCameraProjection();
        if (!moveCamera) return false;

        const view = engine.editorCamera.camera;
        // The camera component faces the opposite direction from its owning mesh.
        const flip = new THREERef.Quaternion().setFromAxisAngle(new THREERef.Vector3(0, 1, 0), Math.PI);
        const rotation = view.quaternion.clone().multiply(flip);
        const position = view.position.clone();
        const parent = go.mesh.parent;
        if (parent) {
            parent.worldToLocal(position);
            const parentRotation = parent.getWorldQuaternion(new THREERef.Quaternion());
            rotation.premultiply(parentRotation.invert());
        }
        go.mesh.position.copy(position);
        go.mesh.quaternion.copy(rotation);
        const orthographic = !!view.isOrthographicCamera;
        const projectionChanged = applyProjection && orthographic !== !!go.cameraComponent?.isOrthographicCamera;
        if (projectionChanged) go.projectionType = orthographic ? 'orthographic' : 'perspective';
        if (orthographic && go.cameraComponent?.isOrthographicCamera) {
            const size = (view.top - view.bottom) * go.cameraComponent.zoom / view.zoom;
            if (Math.abs(size - go.orthographicSize) > 1e-6) go.orthographicSize = size;
        }
        if (projectionChanged) {
            syncPilotCameraProjection();
            windowRef.refreshInspector?.();
        }
        if (windowRef.activeGizmo?.target === go.mesh) windowRef.updateGizmoWithTarget?.(go.mesh);
        windowRef.markSceneDirty?.();
        return true;
    }

    function setSelectedAsDefault() {
        const engine = getEngine();
        const selected = engine && !engine.isPlaying && getSelectedCamera(engine);
        if (!selected) {
            notifyUser('Select a Camera first.');
            return false;
        }
        const ref = selected.uuid;
        windowRef.currentSceneInitialCamera = ref;
        engine.currentSceneInitialCamera = ref;
        windowRef.markSceneDirty?.();
        return togglePilotCamera(true, { camera: selected });
    }

    const controller = {
        togglePilotCamera,
        beginNavigation,
        getFramedCamera(source, viewport) {
            if (!source) {
                frame.hide();
                return null;
            }
            const go = windowRef.cameraMarkerPreviewTarget || windowRef.pilotCameraTarget;
            const engine = getEngine();
            const preview = frame.update(source, engine.canvas, viewport, !!go?.lockViewToCamera);
            preview.userData.editorCameraFrame.backgroundColor = engine.sceneBackground?.solidColor ?? 0x363645;
            return preview;
        },
        updateCameraView,
        setSelectedAsDefault,
        alignPilotViewToCamera,
        syncPilotCameraProjection,
        installGlobals() {
            windowRef.togglePilotCamera = togglePilotCamera;
            windowRef.alignPilotViewToCamera = alignPilotViewToCamera;
            windowRef.syncPilotCameraProjection = syncPilotCameraProjection;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__pilotCameraController = controller;
    setEditorContextValue('pilotCameraController', controller);
    return controller;
}



