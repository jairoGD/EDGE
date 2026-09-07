const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

async function read(relativePath) {
    return fs.readFile(path.join(REPO_ROOT, relativePath), 'utf8');
}

async function loadSceneQueryService() {
    const source = await read('engine/core/services/SceneQueryService.js');
    const sourceWithoutImports = source.replace(/^import .*?;\s*/gm, '');
    return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(`const THREE = {};\n${sourceWithoutImports}`)}`);
}

function createService(SceneQueryService, engine, target) {
    return new SceneQueryService(engine, {
        resolveGameObject(reference) {
            return reference === target || reference === target.name ? target : null;
        },
        getObject3D(object) {
            return object.mesh || null;
        },
        getWorldPositionVector(object) {
            return { ...object.position };
        }
    });
}

test('isMoving reads physics velocity with positional threshold and axis filters', async () => {
    const { SceneQueryService } = await loadSceneQueryService();
    const target = {
        name: 'Player',
        position: { x: 0, y: 0, z: 0 },
        body: {
            linvel() {
                return { x: -2, y: 0.05, z: 0 };
            }
        }
    };
    const service = createService(SceneQueryService, { time: { elapsedTime: 1, deltaTime: 1 / 60 } }, target);

    assert.equal(service.isMoving(target), true);
    assert.equal(service.isMoving(target, 1, 'X'), true);
    assert.equal(service.isMoving(target, 1, '+X'), false);
    assert.equal(service.isMoving(target, 1, '-X Axis'), true);
    assert.equal(service.isMoving(target, 0.1, 'Y'), false);
});

test('isMoving detects transform movement without physics and is stable within one frame', async () => {
    const { SceneQueryService } = await loadSceneQueryService();
    const engine = { time: { elapsedTime: 0, deltaTime: 0.1 } };
    const target = {
        name: 'Platform',
        position: { x: 0, y: 0, z: 0 },
        mesh: { getWorldPosition() {} }
    };
    const service = createService(SceneQueryService, engine, target);

    assert.equal(service.isMoving(target, 1, 'X'), false);

    target.position.x = 0.2;
    engine.time.elapsedTime = 0.1;
    assert.equal(service.isMoving(target, 1, 'X'), true);
    assert.equal(service.isMoving(target, 1, 'X'), true);
    assert.equal(service.isMoving(target, 1, '-X'), false);

    engine.time.elapsedTime = 0.2;
    assert.equal(service.isMoving(target, 1, 'X'), false);
});

test('public runtime, stubs, and docs expose isMoving without motionSensor dictionaries', async () => {
    const sources = await Promise.all([
        read('engine/core/services/SceneQueryService.js'),
        read('engine/core/api/ObjectAPI.js'),
        read('engine/core/api/LogicAPI.js'),
        read('engine/core/SceneObject.js'),
        read('Documentation/types/edge.d.ts'),
        read('Documentation/types/edge.pyi'),
        read('Documentation/site/docs/scripting/api-gameobject.md')
    ]);

    sources.forEach((source) => assert.doesNotMatch(source, /motionSensor|EdgeMotionSensorOptions/));
    assert.match(sources[2], /^\s{4}isMoving\(target, threshold = 0\.1, axis = 'All'\)/m);
    assert.match(sources[3], /^\s{4}isMoving\(threshold = 0\.1, axis = 'All'\)/m);
    assert.match(sources[4], /isMoving\(target: EdgeTargetRef, threshold\?: number, axis\?: EdgeMovementAxis\): boolean/);
    assert.match(sources[5], /def isMoving\(self, target: EdgeTargetRef, threshold: float = 0\.1, axis: EdgeMovementAxis = "All"\) -> bool/);
    assert.match(sources[4], /logic\.isMoving\(player, 0\.5, '\+X'\)/);
    assert.match(sources[4], /self\.isMoving\(0\.5, '\+X'\)/);
    assert.match(sources[5], /logic\.isMoving\(player, 0\.5, "\+X"\)/);
    assert.match(sources[5], /self\.isMoving\(0\.5, "\+X"\)/);
    assert.match(sources[5], /Minimum speed in world units per second/);
    assert.match(sources[5], /first call records its position and returns ``False``/);
});
