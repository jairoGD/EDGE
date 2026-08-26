const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

async function read(relativePath) {
    return fs.readFile(path.join(REPO_ROOT, relativePath), 'utf8');
}

test('Fisheye is serialized as a camera projection with dedicated lens settings', async () => {
    const cameraSource = await read('engine/core/Camera.js');
    const inspectorSource = await read('engine/editor/inspector/CameraRenderInspectorController.js');

    assert.match(cameraSource, /if \(value === 'fisheye'\) return 'fisheye'/);
    assert.match(cameraSource, /fisheyeFov: this\.fisheyeFov/);
    assert.match(cameraSource, /fisheyeZoom: this\.fisheyeZoom/);
    assert.match(cameraSource, /fisheyeResolution: this\.fisheyeResolution/);
    assert.match(cameraSource, /data\.fisheyeFov !== undefined/);
    assert.match(inspectorSource, /value: 'fisheye', label: 'Fisheye'/);
    assert.match(inspectorSource, /Capture Quality/);
});

test('Fisheye camera captures a cubemap and applies an equidistant lens projection', async () => {
    const rendererSource = await read('engine/core/camera/FisheyeCameraRenderer.js');
    const engineSource = await read('engine/core/Engine.js');

    assert.match(rendererSource, /new THREE\.WebGLCubeRenderTarget/);
    assert.match(rendererSource, /new THREE\.CubeCamera/);
    assert.match(rendererSource, /this\._cubeCamera\.update\(renderer, scene\)/);
    assert.match(rendererSource, /theta = radius \* uFieldOfView \* 0\.5/);
    assert.match(rendererSource, /textureCube\(tCube, direction\)/);
    assert.match(engineSource, /projectionType === 'fisheye'/);
    assert.match(engineSource, /new FisheyeCameraRenderer\(\)/);
});

test('Camera inspector preview uses the same fisheye renderer as runtime', async () => {
    const previewSource = await read('engine/editor/inspector/InspectorRefreshController.js');
    assert.match(previewSource, /selectedObject\.projectionType === 'fisheye'/);
    assert.match(previewSource, /previewFisheyeRenderer\.renderScene/);
});
