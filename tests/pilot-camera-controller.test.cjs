const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

class CopyableValue {
    clone() { return new CopyableValue(); }
    copy() { return this; }
    add() { return this; }
    sub() { return this; }
    multiplyScalar() { return this; }
    applyQuaternion() { return this; }
    setFromVector3() { return this; }
}

class Quaternion extends CopyableValue {
    setFromAxisAngle() { return this; }
    multiply() { return this; }
}

test('Camera View mirrors the scene camera FOV, restores it on exit, and does not lock selection', async () => {
    const { createPilotCameraController } = await loadEsmModuleFromRepo('engine/editor/camera/PilotCameraController.js');
    const fovInput = { value: 75, disabled: false };
    const pilotCheckbox = { checked: true };
    const documentRef = {
        getElementById(id) {
            if (id === 'inp-editor-fov') return fovInput;
            if (id === 'chk-pilot') return pilotCheckbox;
            return null;
        }
    };
    const editorCamera = {
        targetEnd: new CopyableValue(),
        target: new CopyableValue(),
        sphericalEnd: new CopyableValue(),
        spherical: new CopyableValue(),
        update() {}
    };
    let projectionUpdates = 0;
    const viewportCamera = {
        fov: 75,
        position: new CopyableValue(),
        quaternion: new Quaternion(),
        updateProjectionMatrix() { projectionUpdates += 1; }
    };
    let helperSuppressed = false;
    const sceneCamera = {
        uuid: 'camera-1',
        name: 'Test Camera',
        type: 'Camera',
        editorUnpickable: false,
        cameraComponent: { isPerspectiveCamera: true, fov: 42 },
        mesh: {
            getWorldPosition() {},
            getWorldQuaternion() {}
        },
        setEditorPilotViewSuppressed(value) { helperSuppressed = value; }
    };
    const engine = {
        camera: viewportCamera,
        editorCamera,
        gameObjects: [sceneCamera],
        transformControls: { update() {} }
    };
    const windowRef = {};
    const controller = createPilotCameraController({
        windowRef,
        documentRef,
        THREE: { Vector3: CopyableValue, Quaternion },
        getEngine: () => engine,
        getSingleSelectedUUID: () => sceneCamera.uuid,
        clearSelection() {}
    });

    controller.togglePilotCamera(true);

    assert.equal(viewportCamera.fov, 42);
    assert.equal(fovInput.value, 42);
    assert.equal(fovInput.disabled, true);
    assert.equal(sceneCamera.editorUnpickable, false);
    assert.equal(helperSuppressed, true);

    sceneCamera.cameraComponent.fov = 58;
    assert.equal(controller.syncPilotCameraProjection(), true);
    assert.equal(viewportCamera.fov, 58);

    controller.togglePilotCamera(false);

    assert.equal(viewportCamera.fov, 75);
    assert.equal(fovInput.value, 75);
    assert.equal(fovInput.disabled, false);
    assert.equal(sceneCamera.editorUnpickable, false);
    assert.equal(helperSuppressed, false);
    assert.equal(windowRef.prePilotCameraState, null);
    assert.equal(projectionUpdates, 3);
});

test('Camera marker changes align Camera View once and follow the marked camera', async () => {
    const { createPilotCameraController } = await loadEsmModuleFromRepo('engine/editor/camera/PilotCameraController.js');
    let viewUpdates = 0;
    const camera = (uuid, fov) => ({
        uuid, type: 'Camera', cameraComponent: { isPerspectiveCamera: true, fov },
        mesh: { getWorldPosition() {}, getWorldQuaternion() {} }
    });
    const selectedCamera = camera('selected', 40);
    const markedCamera = camera('marked', 65);
    const engine = {
        camera: { fov: 75, updateProjectionMatrix() {} },
        editorCamera: {
            targetEnd: new CopyableValue(), target: new CopyableValue(),
            sphericalEnd: new CopyableValue(), spherical: new CopyableValue(),
            update() { viewUpdates++; }
        },
        gameObjects: [selectedCamera, markedCamera]
    };
    const windowRef = {};
    const controller = createPilotCameraController({
        windowRef, documentRef: { getElementById() { return null; } },
        THREE: { Vector3: CopyableValue, Quaternion }, getEngine: () => engine,
        getSingleSelectedUUID: () => selectedCamera.uuid, clearSelection() {}
    });
    controller.togglePilotCamera(true);
    windowRef.cameraMarkerPreviewTarget = markedCamera;
    controller.alignPilotViewToCamera(markedCamera);
    assert.equal(viewUpdates, 2);
    assert.equal(engine.camera.fov, 65);

    const source = fs.readFileSync(path.join(__dirname, '..', 'engine/core/Engine.js'), 'utf8');
    assert.match(source, /window\.__pilotCameraController\?\.updateCameraView\(\)/);
});

test('Camera View uses the scene default and unlocked navigation exits from the current view', async () => {
    const { createPilotCameraController } = await loadEsmModuleFromRepo('engine/editor/camera/PilotCameraController.js');
    const THREE = await import(pathToFileURL(path.join(__dirname, '..', 'engine/Core.js')).href);
    const makeCamera = (uuid, fov) => ({ uuid, type: 'Camera',
        cameraComponent: new THREE.PerspectiveCamera(fov), mesh: new THREE.Object3D() });
    const first = makeCamera('first', 40), second = makeCamera('second', 60);
    const engine = {
        camera: new THREE.PerspectiveCamera(75),
        canvas: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 500 }) },
        editorCamera: {
            targetEnd: new THREE.Vector3(), target: new THREE.Vector3(),
            sphericalEnd: new THREE.Spherical(), spherical: new THREE.Spherical(),
            syncOrbitPose() {
                engine.camera.position.setFromSpherical(this.spherical).add(this.target);
                engine.camera.lookAt(this.target);
            }
        },
        gameObjects: [first, second]
    };
    const windowRef = { currentSceneInitialCamera: first.uuid };
    const controller = createPilotCameraController({
        windowRef, documentRef: { getElementById: () => null }, THREE,
        getEngine: () => engine, getSingleSelectedUUID: () => second.uuid
    });
    assert.equal(controller.togglePilotCamera(true), true);
    assert.equal(windowRef.pilotCameraTarget, first);
    assert.equal(controller.setSelectedAsDefault(), true);
    assert.equal(windowRef.pilotCameraTarget, second);
    assert.equal(windowRef.currentSceneInitialCamera, second.uuid);
    assert.equal(engine.currentSceneInitialCamera, second.uuid);

    const parent = new THREE.Object3D();
    parent.position.set(10, 0, 0);
    parent.add(second.mesh);
    controller.alignPilotViewToCamera(second);
    const savedPosition = second.mesh.getWorldPosition(new THREE.Vector3());
    const projection = second.cameraComponent.projectionMatrix.clone();
    const viewport = { width: 1000, height: 500 };
    const preview = controller.getFramedCamera(second.cameraComponent, viewport);
    assert.equal(preview.userData.editorCameraFrame.scaleX, 0.4);
    assert.equal(preview.userData.editorCameraFrame.scaleY, 0.8);
    const worldPoint = new THREE.Vector3(0, 0, -3);
    const before = worldPoint.clone().project(preview);
    assert.equal(controller.beginNavigation({ type: 'pan', dx: 100, dy: 25 }), true);
    controller.getFramedCamera(second.cameraComponent, viewport);
    const panned = worldPoint.clone().project(preview);
    assert.ok(Math.abs((panned.x - before.x) - 0.2) < 1e-9);
    assert.ok(Math.abs((panned.y - before.y) + 0.1) < 1e-9);
    assert.equal(controller.beginNavigation({ type: 'zoom', deltaY: -100, clientX: 600, clientY: 275 }), true);
    controller.getFramedCamera(second.cameraComponent, viewport);
    assert.ok(Math.abs(preview.userData.editorCameraFrame.scaleX - 0.46) < 1e-9);
    assert.ok(Math.abs(preview.userData.editorCameraFrame.panX - 0.2) < 1e-9);
    for (let step = 0; step < 24; step++) {
        controller.beginNavigation({ type: 'zoom', deltaY: -100, clientX: 500, clientY: 250 });
    }
    for (const direction of [1, -1]) {
        controller.beginNavigation({ type: 'pan', dx: direction * 10000, dy: direction * 10000 });
        const { scaleX, scaleY, panX, panY } = controller.getFramedCamera(second.cameraComponent, viewport).userData.editorCameraFrame;
        assert.ok(scaleX > 1 && scaleY > 1);
        assert.ok(direction * panX > scaleX && direction * panX < scaleX + 1);
        assert.ok(-direction * panY > scaleY && -direction * panY < scaleY + 1);
    }
    assert.ok(second.cameraComponent.projectionMatrix.equals(projection));
    assert.equal(windowRef.isPilotingCamera, true);
    assert.ok(second.mesh.getWorldPosition(new THREE.Vector3()).equals(savedPosition));
    assert.equal(controller.updateCameraView(), false);
    second.lockViewToCamera = true;
    assert.equal(controller.beginNavigation({ type: 'pan', dx: 100, dy: 25 }), false);
    assert.equal(windowRef.isPilotingCamera, true);
    engine.camera.position.y += 2;
    assert.equal(controller.updateCameraView(), true);
    const movedPosition = second.mesh.getWorldPosition(new THREE.Vector3());
    assert.ok(movedPosition.distanceTo(savedPosition.clone().add(new THREE.Vector3(0, 2, 0))) < 1e-9);
    second.lockViewToCamera = false;
    controller.beginNavigation();
    assert.equal(windowRef.isPilotingCamera, false);
    assert.equal(controller.updateCameraView(), false);
    assert.ok(engine.camera.position.distanceTo(movedPosition) < 1e-9);
    assert.ok(second.mesh.getWorldPosition(new THREE.Vector3()).distanceTo(movedPosition) < 1e-9);
    assert.equal(engine.camera.fov, 60);
});

test('C toggles Camera View, Shift+C assigns the default, and bone selection keeps Circle Select', async () => {
    const { createEditorHotkeysController } = await loadEsmModuleFromRepo('engine/editor/input/EditorHotkeysController.js');
    let assignCount = 0, circleCount = 0, hasSelectedBone = false;
    const windowRef = {
        layoutMgr: { hoveredPanel: { type: 'viewport' } },
        engineRef: {},
        addEventListener() {},
        startViewportBoneCircleSelect() {
            if (!hasSelectedBone) return false;
            circleCount += 1;
            return true;
        },
        __pilotCameraController: {
            togglePilotCamera(enabled) { windowRef.isPilotingCamera = enabled; },
            setSelectedAsDefault() { assignCount += 1; return true; }
        }
    };
    const controller = createEditorHotkeysController({
        windowRef, documentRef: { getElementById: () => null }, THREE: {}
    });
    const key = (code, shiftKey = false) => controller.handleKeyDown({
        code, key: code.slice(-1), shiftKey, preventDefault() {}, stopPropagation() {}
    });
    key('KeyC');
    assert.equal(windowRef.isPilotingCamera, true);
    hasSelectedBone = true;
    key('KeyC');
    assert.equal(windowRef.isPilotingCamera, false);
    assert.equal(circleCount, 0);
    key('KeyC');
    assert.equal(circleCount, 1);
    key('KeyC', true);
    assert.equal(assignCount, 1);
    key('KeyF', true);
    assert.equal(windowRef.isPilotingCamera, false);
});
