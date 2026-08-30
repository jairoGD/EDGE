const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

async function read(relativePath) {
    return fs.readFile(path.join(REPO_ROOT, relativePath), 'utf8');
}

test('Fisheye is serialized as a camera projection with dedicated lens settings', async () => {
    const cameraSource = await read('engine/core/Camera.js');
    const inspectorSource = await read('engine/editor/inspector/CameraRenderInspectorController.js');

    assert.match(cameraSource, /normalizedValue === '2' \|\| normalizedValue === 'fisheye'/);
    assert.match(cameraSource, /fisheyeFov: this\.fisheyeFov/);
    assert.match(cameraSource, /fisheyeZoom: this\.fisheyeZoom/);
    assert.match(cameraSource, /fisheyeResolution: this\.fisheyeResolution/);
    assert.match(cameraSource, /data\.fisheyeFov !== undefined/);
    assert.match(inspectorSource, /value: 'fisheye', label: 'Fisheye'/);
    assert.match(inspectorSource, /Capture Quality/);
    assert.match(inspectorSource, /value: '640', label: '640 \(Balanced\+\)'/);
    assert.match(inspectorSource, /value: '768', label: '768 \(Quality\)'/);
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
    assert.match(engineSource, /_postProcessChainFisheyeCameraObject/);
    assert.match(engineSource, /this\._rebuildPostProcessPassChain\(\)/);
    assert.match(engineSource, /this\._syncActiveCameraDependencies\(\);\s*if \(this\.postProcessComposer && this\.postProcessRenderPass\)/);
});

test('Fisheye capture keeps intermediate resolutions instead of rounding to powers of two', async () => {
    const { normalizeFisheyeResolution } = await loadEsmModuleFromRepo('engine/core/camera/fisheyeResolution.js');

    assert.equal(normalizeFisheyeResolution(512), 512);
    assert.equal(normalizeFisheyeResolution(640), 640);
    assert.equal(normalizeFisheyeResolution(768), 768);
    assert.equal(normalizeFisheyeResolution(1024), 1024);
    assert.equal(normalizeFisheyeResolution(12), 128);
    assert.equal(normalizeFisheyeResolution(9999), 2048);
});

test('Camera inspector preview uses the same fisheye renderer as runtime', async () => {
    const previewSource = await read('engine/editor/inspector/InspectorRefreshController.js');
    assert.match(previewSource, /selectedObject\.projectionType === 'fisheye'/);
    assert.match(previewSource, /previewFisheyeRenderer\.renderScene/);
});

test('Fisheye Toon Line captures normals, radial depth, and material selection together', async () => {
    const rendererSource = await read('engine/core/camera/FisheyeToonLineBufferRenderer.js');
    const engineSource = await read('engine/core/Engine.js');

    assert.match(rendererSource, /encodeOctahedralNormal/);
    assert.match(rendererSource, /length\(vEdgeWorldPosition - cameraPosition\)/);
    assert.match(rendererSource, /gl_FragColor = vec4\(encodedNormal, radialDepth, uSelectionCode\)/);
    assert.match(rendererSource, /sourceSide === THREE\.BackSide \|\| sourceSide === THREE\.DoubleSide/);
    assert.match(rendererSource, /side,/);
    assert.match(rendererSource, /depthTest: true/);
    assert.match(rendererSource, /#ifndef DOUBLE_SIDED/);
    assert.match(rendererSource, /dot\(worldNormal, cameraPosition - vEdgeWorldPosition\) <= 0\.0/);
    assert.match(rendererSource, /_shaderGraphGpuBackend/);
    assert.match(rendererSource, /program\.expressions\.alpha/);
    assert.match(rendererSource, /coverage \*= clamp\( \$\{shaderGraphAlpha\.code\}, 0\.0, 1\.0 \)/);
    assert.match(rendererSource, /_compiledShaderGraphGpuShader/);
    assert.match(rendererSource, /new THREE\.WebGLCubeRenderTarget/);
    assert.match(engineSource, /_renderPostProcessFisheyeToonGeometry/);
});
