const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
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

test('Camera marker changes align Camera View once and pilot the marked camera', async () => {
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
    assert.equal(windowRef.pilotLockFrames, 2);
    assert.equal(engine.camera.fov, 65);

    const source = fs.readFileSync(path.join(__dirname, '..', 'engine/core/Engine.js'), 'utf8');
    assert.match(source, /if \(window\.isPilotingCamera && window\.pilotCameraTarget\) \{\s*const go = window\.cameraMarkerPreviewTarget \|\| window\.pilotCameraTarget;/);
});
