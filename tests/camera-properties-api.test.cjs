const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

async function read(relativePath) {
    return fs.readFile(path.join(REPO_ROOT, relativePath), 'utf8');
}

test('Camera API forwards direct properties to the active camera object', async () => {
    const { CameraAPI } = await loadEsmModuleFromRepo('engine/core/api/CameraAPI.js');
    const activeCamera = {
        projection: 'perspective',
        projectionType: 'perspective',
        fov: 75,
        near: 0.1,
        far: 1000,
        aspect: 16 / 9,
        zoom: 1,
        focalLength: 35,
        orthographicSize: 10,
        fisheyeFov: 180,
        fisheyeZoom: 1,
        fisheyeEdgeFeather: 0.015,
        fisheyeResolution: 512,
        fixedAspect: true,
        resolutionWidth: 1920,
        resolutionHeight: 1080
    };
    const cameraComponent = { userData: { gameObject: activeCamera } };
    const cameraApi = new CameraAPI({ camera: cameraComponent });

    cameraApi.projection = 2;
    cameraApi.fov = 68;
    cameraApi.near = 0.05;
    cameraApi.far = 2500;
    cameraApi.zoom = 1.25;
    cameraApi.orthographicSize = 24;
    cameraApi.fisheyeFov = 220;
    cameraApi.fixedAspect = false;
    cameraApi.showFOV = true;

    assert.equal(activeCamera.projection, 2);
    assert.equal(cameraApi.fov, 68);
    assert.equal(cameraApi.near, 0.05);
    assert.equal(cameraApi.far, 2500);
    assert.equal(cameraApi.zoom, 1.25);
    assert.equal(cameraApi.orthographicSize, 24);
    assert.equal(cameraApi.fisheyeFov, 220);
    assert.equal(cameraApi.fixedAspect, false);
    assert.equal(cameraApi.showFOV, true);
});

test('Camera activation uses ordered scalar arguments', async () => {
    const { CameraAPI } = await loadEsmModuleFromRepo('engine/core/api/CameraAPI.js');
    const calls = [];
    const target = { name: 'Cinematic Camera' };
    const cameraApi = new CameraAPI({
        getGameObjectByName(name) {
            return name === target.name ? target : null;
        },
        setActiveCamera(camera, options) {
            calls.push({ camera, options });
            return true;
        }
    });

    assert.equal(cameraApi.setActive(target.name, 'cutscene', 'intro', false), true);
    assert.deepEqual(calls, [{
        camera: target,
        options: { source: 'cutscene', controlId: 'intro', explicit: false }
    }]);

    const pythonKeywords = {
        __kwargtrans__: null,
        source: 'python-script',
        controlId: 'python-camera',
        explicit: false
    };
    assert.equal(cameraApi.setActive(target.name, pythonKeywords), true);
    assert.deepEqual(calls[1], {
        camera: target,
        options: { source: 'python-script', controlId: 'python-camera', explicit: false }
    });
});

test('Camera scene object exposes named and numeric projection assignments', async () => {
    const source = await read('engine/core/Camera.js');

    assert.match(source, /if \(value === 0\) return 'perspective'/);
    assert.match(source, /if \(value === 1\) return 'orthographic'/);
    assert.match(source, /if \(value === 2\) return 'fisheye'/);
    assert.match(source, /get projection\(\) \{ return this\._projectionType; \}/);
    assert.match(source, /set projection\(value\) \{ this\.projectionType = value; \}/);
    assert.match(source, /fov: this\.fov/);
    assert.match(source, /zoom: this\.zoom/);
    assert.match(source, /near: this\.near/);
    assert.match(source, /far: this\.far/);
    assert.match(source, /engine\._syncActiveCameraDependencies\(\)/);
});

test('JavaScript and Python camera types document direct properties without a config function', async () => {
    const [javascriptStub, pythonStub, docs] = await Promise.all([
        read('Documentation/types/edge.d.ts'),
        read('Documentation/types/edge.pyi'),
        read('Documentation/site/docs/scripting/api-camera.md')
    ]);

    assert.match(javascriptStub, /type EdgeCameraProjection = 'perspective' \| 'orthographic' \| 'fisheye' \| 0 \| 1 \| 2/);
    assert.match(javascriptStub, /interface EdgeCamera extends EdgeGameObject/);
    assert.match(javascriptStub, /getActiveCamera\(\): EdgeCamera \| null/);
    assert.match(pythonStub, /EdgeCameraProjection = Literal\["perspective", "orthographic", "fisheye", 0, 1, 2\]/);
    assert.match(pythonStub, /class EdgeCamera\(EdgeGameObject, Protocol\)/);
    assert.match(pythonStub, /def getActiveCamera\(self\) -> Optional\[EdgeCamera\]/);
    const javascriptCameraApi = javascriptStub.match(/interface EdgeCameraAPI \{[\s\S]*?\n\}/)?.[0] || '';
    const pythonCameraApi = pythonStub.match(/class EdgeCameraAPI\(Protocol\):[\s\S]*?\n\nclass /)?.[0] || '';
    assert.doesNotMatch(javascriptCameraApi, /Record<string, any>/);
    assert.doesNotMatch(pythonCameraApi, /EdgeOptions|Dict\[/);
    assert.match(javascriptCameraApi, /setActive\(target: EdgeTargetRef, source\?: string, controlId\?: string, explicit\?: boolean\): boolean/);
    assert.match(pythonCameraApi, /def setActive\(self, target: EdgeTargetRef, source: str = \.\.\., controlId: str = \.\.\., explicit: bool = \.\.\.\) -> bool/);
    for (const source of [javascriptStub, pythonStub]) {
        assert.match(source, /projection/);
        assert.match(source, /orthographicSize/);
        assert.match(source, /fisheyeFov/);
        assert.match(source, /focalLength/);
    }
    assert.match(docs, /camera\.projection = "fisheye"/);
    assert.match(docs, /logic\.Camera\.projection = 1/);
    assert.doesNotMatch(docs, /setProjection\([^)]*\{/);
});
