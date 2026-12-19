const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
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

test('System framing clamps the center and keeps the same viewport state across camera switches', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Core.js')).href);
    const { beginGameplayCameraFrame } = await loadEsmModuleFromRepo('engine/core/camera/GameplayCameraFrame.js');
    const { SystemAPI } = await loadEsmModuleFromRepo('engine/core/api/SystemAPI.js');
    const camera = new THREE.PerspectiveCamera(50, 16/9, 0.1, 100);
    const engine = { camera, isPlaying: true };
    const api = new SystemAPI(engine);
    const viewport = { x: 100, y: 0, width: 800, height: 450, canvasWidth: 1000, canvasHeight: 450, aspect: 16/9, fixedAspect: true };
    const projection = camera.projectionMatrix.clone(), inverse = camera.projectionMatrixInverse.clone();

    assert.equal(api.zoom(-1), false);
    assert.equal(api.centerOn(NaN, 0), false);
    assert.equal(api.centerOn({ __kwargtrans__: null, y: 0, x: 1 }), true);
    assert.equal(api.zoom({ __kwargtrans__: null, factor: 2 }), true);
    assert.deepEqual(api._getViewportFrame(), { scale: 2, panX: -1, panY: -1 });
    assert.deepEqual(api._toViewportCameraNdc(0, 0), { x: 0.5, y: 0.5 });
    const scope = beginGameplayCameraFrame(THREE, camera, api._getViewportFrame(), viewport);
    assert.equal(scope.viewport, viewport);
    const corner = new THREE.Vector4(1, 1, 0, 1).applyMatrix4(inverse).applyMatrix4(camera.projectionMatrix);
    assert.ok(corner.toArray().every((value,index) => Math.abs(value - [1,1,0,1][index]) < 1e-12));
    assert.equal(camera.zoom, 1);
    scope.restore();
    assert.ok(camera.projectionMatrix.equals(projection));
    assert.ok(camera.projectionMatrixInverse.equals(inverse));
    assert.equal(camera.userData.gameplayCameraFrame, undefined);

    engine.camera = new THREE.OrthographicCamera();
    assert.deepEqual(api._getViewportFrame(), { scale: 2, panX: -1, panY: -1 });
    assert.equal(api.zoom(0.5), true);
    const zoomedOut = beginGameplayCameraFrame(THREE, engine.camera, api._getViewportFrame(), viewport);
    assert.deepEqual(zoomedOut.viewport, { ...viewport, x: 300, y: 112, width: 400, height: 225 });
    assert.equal(api._toViewportCameraNdc(0.7, 0), null);
    assert.ok(camera.projectionMatrix.equals(projection));
    zoomedOut.restore();
    engine.camera = camera;
    assert.equal(api._getViewportFrame().scale, 0.5);
    api._resetViewportFrame();
    assert.equal(api._getViewportFrame(), null);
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

test('Set Viewport Framing can change both values or either value on its own', async () => {
    const { SystemAPI } = await loadEsmModuleFromRepo('engine/core/api/SystemAPI.js');
    const { NodeRegistry } = await loadEsmModuleFromRepo('engine/editor/logic/NodeRegistry.js');
    const { SystemControlNodeExecutionService } = await loadEsmModuleFromRepo(
        'engine/core/services/SystemControlNodeExecutionService.js');
    const engine = { isPlaying: true };
    const system = new SystemAPI(engine);
    engine.logic = { System: system };
    const service = new SystemControlNodeExecutionService(engine);
    const config = new NodeRegistry().getConfig('EDGE-set-viewport-framing');
    assert.equal(config.category, 'Game');
    const pulses = [];
    function run(data) {
        assert.deepEqual(service.handleNode({ type: config.type, data }, {
            resolveData: (node, port) => node.data[port],
            followExec: port => pulses.push(port)
        }), { handled: true, stop: true });
    }
    run({ mode: 'Zoom and Center', zoom: 2, center: { x: 0.75, y: 0.25 } });
    assert.deepEqual(system._getViewportFrame(), { scale: 2, panX: -1, panY: -1 });
    run({ mode: 'Zoom', zoom: 4, center: { x: 0, y: 0 } });
    assert.deepEqual(system._getViewportFrame(), { scale: 4, panX: -2, panY: -2 });
    run({ mode: 'Center', zoom: 1, center: { x: 0.25, y: 0.75 } });
    assert.deepEqual(system._getViewportFrame(), { scale: 4, panX: 2, panY: 2 });
    assert.deepEqual(pulses, ['execOut', 'execOut', 'execOut']);
});

test('Viewport Framing follows an object after one pulse and smooths within the original frame', async () => {
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Core.js')).href);
    const { SystemAPI } = await loadEsmModuleFromRepo('engine/core/api/SystemAPI.js');
    const { NodeRegistry } = await loadEsmModuleFromRepo('engine/editor/logic/NodeRegistry.js');
    const { SystemControlNodeExecutionService } = await loadEsmModuleFromRepo(
        'engine/core/services/SystemControlNodeExecutionService.js');
    const player = { mesh: new THREE.Object3D() };
    player.mesh.position.set(2, -2, -5);
    const engine = { isPlaying: true, camera: new THREE.OrthographicCamera() };
    const system = new SystemAPI(engine);
    engine.logic = { System: system };
    const service = new SystemControlNodeExecutionService(engine);
    const config = new NodeRegistry().getConfig('EDGE-set-viewport-framing');
    assert.equal(config.inputs.find(port => port.id === 'target').type, 'object');
    assert.equal(config.inputs.find(port => port.id === 'smoothing').fieldType, 'slider');

    function run(data) {
        const pulses = [];
        service.handleNode({ type: config.type, data }, {
            resolveData: (node, port) => node.data[port],
            resolveTargetFromInput: (node, port, value, fallback) => {
                assert.equal(port, 'target');
                assert.equal(fallback, false);
                return value === 'Player' ? player : null;
            },
            followExec: port => pulses.push(port)
        });
        assert.deepEqual(pulses, ['execOut']);
    }

    run({ mode: 'Zoom and Follow', zoom: 2, target: 'Player', smoothing: 0.5 });
    system._updateViewportFollow(1 / 60);
    const firstPan = system._getViewportFrame();
    assert.ok(firstPan.panX < 0 && firstPan.panX > -1);
    assert.ok(firstPan.panY > 0 && firstPan.panY < 1);
    for (let frame = 0; frame < 600; frame++) system._updateViewportFollow(1 / 60);
    assert.ok(Math.abs(system._getViewportFrame().panX + 1) < 1e-9);
    player.mesh.position.x = 0;
    system._updateViewportFollow(1 / 60);
    assert.ok(system._getViewportFrame().panX > -0.99);

    run({ mode: 'Follow Object', target: 'Player', smoothing: 0 });
    engine.camera = new THREE.OrthographicCamera();
    engine.camera.position.x = -0.25;
    system._updateViewportFollow(1 / 60);
    assert.deepEqual(system._getViewportFrame(), { scale: 2, panX: -0.5, panY: 1 });
    player.mesh.position.set(-2, -2, 5);
    system._updateViewportFollow(1 / 60);
    assert.equal(system._getViewportFrame().panX, -0.5);
    player.mesh.position.z = -5;
    run({ mode: 'Zoom', zoom: 4 });
    system._updateViewportFollow(1 / 60);
    assert.deepEqual(system._getViewportFrame(), { scale: 4, panX: 3, panY: 3 });

    run({ mode: 'Center', center: { x: 0.5, y: 0.5 } });
    system._updateViewportFollow(1 / 60);
    assert.deepEqual(system._getViewportFrame(), { scale: 4, panX: 0, panY: 0 });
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
