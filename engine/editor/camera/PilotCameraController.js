import { setEditorContextValue } from '../app/EditorContext.js?v=1';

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
    const clearSelection = () => {
        if (typeof options.clearSelection === 'function') {
            options.clearSelection();
            return;
        }
        if (typeof windowRef.clearSelection === 'function') windowRef.clearSelection();
    };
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

    function getSelectedCamera(engine) {
        const selectedUUID = getSingleSelectedUUID();
        if (!selectedUUID) return null;

        const selectedGO = engine.gameObjects.find((g) => g.uuid === selectedUUID);
        if (!selectedGO) return null;
        if (selectedGO.type !== 'Camera') return null;
        if (!selectedGO.mesh) return null;
        return selectedGO;
    }

    function alignPilotViewToCamera(go) {
        const engine = getEngine();
        const ec = engine?.editorCamera;
        if (!go?.mesh || !ec) return false;
        const sceneCamPos = new THREERef.Vector3();
        go.mesh.getWorldPosition(sceneCamPos);
        const flipQuat = new THREERef.Quaternion().setFromAxisAngle(new THREERef.Vector3(0, 1, 0), Math.PI);
        const sceneCamQuat = new THREERef.Quaternion();
        go.mesh.getWorldQuaternion(sceneCamQuat);
        sceneCamQuat.multiply(flipQuat);
        const forward = new THREERef.Vector3(0, 0, -1).applyQuaternion(sceneCamQuat);
        const newTarget = sceneCamPos.clone().add(forward.multiplyScalar(10));
        ec.targetEnd.copy(newTarget);
        ec.target.copy(newTarget);
        const offset = new THREERef.Vector3().copy(sceneCamPos).sub(newTarget);
        ec.sphericalEnd.setFromVector3(offset);
        ec.spherical.copy(ec.sphericalEnd);
        ec.update();
        windowRef.pilotLockFrames = 2;
        syncPilotCameraProjection();
        return true;
    }

    function togglePilotCamera(enabled) {
        const engine = getEngine();
        if (!engine || !engine.camera || !engine.editorCamera) return;

        const chk = getPilotCheckbox();
        const ec = engine.editorCamera;

        if (enabled) {
            const go = getSelectedCamera(engine);
            if (!go) {
                notifyUser('Select a Camera first.', 'error');
                if (chk) chk.checked = false;
                return;
            }

            const fovInput = getFovInput();
            windowRef.prePilotCameraState = {
                target: ec.targetEnd.clone(),
                spherical: ec.sphericalEnd.clone(),
                fov: engine.camera.fov,
                fovInputDisabled: fovInput ? fovInput.disabled : false
            };

            windowRef.pilotCameraTarget = go;
            windowRef.isPilotingCamera = true;
            alignPilotViewToCamera(go);

            windowRef.prePilotCameraState.pilotedGO = go;

            if (typeof go.setEditorPilotViewSuppressed === 'function') {
                go.setEditorPilotViewSuppressed(true);
            } else if (go.editorHelper) {
                go.editorHelper.visible = false;
            }

            clearSelection();
            windowRef.uiActionEditorRefreshCameraMarkerPreview?.();

            if (engine.transformControls) engine.transformControls.update();

            console.log(`Started selected camera view: ${go.name || 'Camera'}`);
            return;
        }

        windowRef.isPilotingCamera = false;
        windowRef.pilotCameraTarget = null;
        windowRef.cameraMarkerPreviewTarget = null;
        windowRef.uiActionEditorRefreshCameraMarkerPreview?.();

        if (windowRef.prePilotCameraState) {
            ec.targetEnd.copy(windowRef.prePilotCameraState.target);
            ec.target.copy(windowRef.prePilotCameraState.target);
            ec.sphericalEnd.copy(windowRef.prePilotCameraState.spherical);
            ec.spherical.copy(windowRef.prePilotCameraState.spherical);

            if (Number.isFinite(windowRef.prePilotCameraState.fov)) {
                engine.camera.fov = windowRef.prePilotCameraState.fov;
                engine.camera.updateProjectionMatrix();

                const fovInput = getFovInput();
                if (fovInput) {
                    fovInput.value = windowRef.prePilotCameraState.fov;
                    fovInput.disabled = windowRef.prePilotCameraState.fovInputDisabled === true;
                }
            }

            ec.update();
        }

        if (windowRef.prePilotCameraState && windowRef.prePilotCameraState.pilotedGO) {
            if (typeof windowRef.prePilotCameraState.pilotedGO.setEditorPilotViewSuppressed === 'function') {
                windowRef.prePilotCameraState.pilotedGO.setEditorPilotViewSuppressed(false);
            } else if (windowRef.prePilotCameraState.pilotedGO.editorHelper) {
                windowRef.prePilotCameraState.pilotedGO.editorHelper.visible = true;
            }
        }
        windowRef.prePilotCameraState = null;

        console.log('Stopped selected camera view.');
    }

    const controller = {
        togglePilotCamera,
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



