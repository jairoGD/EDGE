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
        if (!go?.mesh || !ec) return false;
        const component = go.cameraComponent;
        if (component && ec.camera) {
            if (!!component.isOrthographicCamera !== !!ec.camera.isOrthographicCamera) ec.toggleProjection?.({ navigation: false });
            if (component.isOrthographicCamera && ec.camera.isOrthographicCamera) {
                ec._orthographicHalfHeight = (component.top - component.bottom) / (2 * component.zoom);
                ec.setProjectionAspect(ec.camera.aspect);
            }
        }
        const sceneCamPos = new THREERef.Vector3();
        go.mesh.getWorldPosition(sceneCamPos);
        const flipQuat = new THREERef.Quaternion().setFromAxisAngle(new THREERef.Vector3(0, 1, 0), Math.PI);
        const sceneCamQuat = new THREERef.Quaternion();
        go.mesh.getWorldQuaternion(sceneCamQuat);
        sceneCamQuat.multiply(flipQuat);
        ec.camera?.up?.copy(new THREERef.Vector3(0, 1, 0).applyQuaternion(sceneCamQuat));
        const forward = new THREERef.Vector3(0, 0, -1).applyQuaternion(sceneCamQuat);
        const newTarget = sceneCamPos.clone().add(forward.multiplyScalar(10));
        ec.targetEnd.copy(newTarget);
        ec.target.copy(newTarget);
        const offset = new THREERef.Vector3().copy(sceneCamPos).sub(newTarget);
        ec.sphericalEnd.setFromVector3(offset);
        ec.spherical.copy(ec.sphericalEnd);
        ec.enableSmoothing = false;
        if (ec.syncOrbitPose) ec.syncOrbitPose();
        else ec.update();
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
                up: engine.camera.up?.clone(),
                orthographic: !!engine.camera.isOrthographicCamera,
                orthographicHalfHeight: ec._orthographicHalfHeight,
                fovInputDisabled: fovInput ? fovInput.disabled : false
            };

            if (previous?.pilotedGO && previous.pilotedGO !== go) suppressHelper(previous.pilotedGO, false);
            windowRef.pilotCameraTarget = go;
            windowRef.isPilotingCamera = true;
            navigationPending = false;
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
            if (previous.up) engine.camera.up.copy(previous.up);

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
        if (go?.lockViewToCamera) navigationPending = true;
        else if (go?.cameraComponent && (gesture?.type === 'pan' || gesture?.type === 'zoom')
            && frame.navigate(gesture, engine?.canvas)) return true;
        else togglePilotCamera(false, { keepView: true });
        return false;
    }

    function updateCameraView() {
        const engine = getEngine();
        const go = windowRef.cameraMarkerPreviewTarget || windowRef.pilotCameraTarget;
        if (!windowRef.isPilotingCamera || engine?.isPlaying || !engine?.camera || !go?.mesh) return false;

        syncPilotCameraProjection();
        const moveCamera = go.lockViewToCamera && (navigationPending || engine.editorCamera?.enableSmoothing);
        navigationPending = false;
        if (!moveCamera) return false;

        const view = engine.camera;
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
        if (view.isOrthographicCamera && go.cameraComponent?.isOrthographicCamera) {
            const size = (view.top - view.bottom) * go.cameraComponent.zoom;
            if (Math.abs(size - go.orthographicSize) > 1e-6) go.orthographicSize = size;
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



