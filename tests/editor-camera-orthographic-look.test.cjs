const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

async function loadEditorCamera() {
    const filePath = path.join(REPO_ROOT, 'engine/editor/camera/EditorCamera.js');
    const source = await fs.readFile(filePath, 'utf8');
    const moduleSource = source.replace(
        "import * as THREE from 'three';",
        'const THREE = globalThis.__EDITOR_CAMERA_TEST_THREE__;'
    );
    const sourceUrl = pathToFileURL(filePath).href;
    const moduleUrl = `data:text/javascript;base64,${Buffer.from(`${moduleSource}\n//# sourceURL=${sourceUrl}`, 'utf8').toString('base64')}`;
    globalThis.__EDITOR_CAMERA_TEST_THREE__ = {};
    try {
        return await import(moduleUrl);
    } finally {
        delete globalThis.__EDITOR_CAMERA_TEST_THREE__;
    }
}

function createMouseEvent(overrides = {}) {
    return {
        button: 2,
        clientX: 20,
        clientY: 30,
        preventDefault() { this.defaultPrevented = true; },
        stopPropagation() {},
        ...overrides
    };
}

function createController(EditorCamera, isOrthographicCamera) {
    const controller = Object.create(EditorCamera.prototype);
    controller.camera = { isOrthographicCamera };
    controller.isRightMouseNavigationButtonDown = false;
    controller._lookNavigationMouseButton = null;
    controller._navigationPulseActions = new Set();
    controller._lastMouse = { set() {} };
    controller._setMouseButtonPressed = () => {};
    controller._refreshNavigationActionState = () => {};
    controller._findNavigationActions = () => [];
    controller._collectSpecialActionsForEvent = () => [];
    controller._isViewportMouseActionTriggered = (_event, action) => action === 'look_view';
    controller._cancelSmoothing = () => { controller.cancelledSmoothing = true; };
    return controller;
}

test('right-mouse look is disabled only while the editor camera is orthographic', async () => {
    const { EditorCamera } = await loadEditorCamera();

    const orthographic = createController(EditorCamera, true);
    const blockedEvent = createMouseEvent();
    orthographic._onMouseDown(blockedEvent);
    assert.equal(blockedEvent.defaultPrevented, true);
    assert.equal(orthographic.isRightMouseNavigationButtonDown, false);
    assert.equal(orthographic._lookNavigationMouseButton, null);
    assert.equal(orthographic.cancelledSmoothing, undefined);

    const perspective = createController(EditorCamera, false);
    const allowedEvent = createMouseEvent();
    perspective._onMouseDown(allowedEvent);
    assert.equal(allowedEvent.defaultPrevented, true);
    assert.equal(perspective.isRightMouseNavigationButtonDown, true);
    assert.equal(perspective._lookNavigationMouseButton, 2);
    assert.equal(perspective.cancelledSmoothing, true);
});

test('switching to orthographic projection cancels an active right-mouse look drag', async () => {
    const { EditorCamera } = await loadEditorCamera();
    const controller = createController(EditorCamera, true);
    controller.isRightMouseNavigationButtonDown = true;
    controller._lookNavigationMouseButton = 2;

    controller._onMouseMove(createMouseEvent({ clientX: 100, clientY: 100 }));

    assert.equal(controller.isRightMouseNavigationButtonDown, false);
    assert.equal(controller._lookNavigationMouseButton, null);
});

test('axis views enter orthographic projection and retain the selected orientation', async () => {
    const { EditorCamera } = await loadEditorCamera();
    const controller = Object.create(EditorCamera.prototype);
    controller.camera = { isOrthographicCamera: false, up: { set() {} } };
    controller.sphericalEnd = { phi: 0, theta: 0 };
    controller.spherical = { copy(source) { this.phi = source.phi; this.theta = source.theta; } };
    controller.targetEnd = {};
    controller.target = { copy() {} };
    controller._cancelSmoothing = () => {};
    controller.update = () => {};
    let projectionSwitches = 0;
    controller.toggleProjection = () => { projectionSwitches += 1; controller.camera.isOrthographicCamera = true; return true; };

    assert.equal(controller.setAxisView('top'), true);
    assert.equal(projectionSwitches, 1);
    assert.ok(controller.sphericalEnd.phi < 0.001);
    assert.equal(controller.setAxisView('bottom'), true);
    assert.equal(projectionSwitches, 1);
    assert.ok(controller.sphericalEnd.phi > 3);
});
