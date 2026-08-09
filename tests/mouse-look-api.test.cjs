const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

function makeMesh() {
    return {
        uuid: Math.random().toString(36),
        rotation: { x: 0, y: 0, z: 0, order: 'XYZ' },
        updateMatrixWorld() {}
    };
}

test('Mouse Look service API reuses node behavior and preserves state', async () => {
    const { InputNodeExecutionService } = await loadEsmModuleFromRepo(
        'engine/core/services/InputNodeExecutionService.js'
    );
    const pivot = { name: 'Pivot', mesh: makeMesh() };
    const camera = { name: 'Camera', cameraComponent: makeMesh() };
    const engine = {
        input: { mouse: { dx: 10, dy: 5, locked: true } },
        time: { deltaTime: 1 / 60 }
    };
    const service = new InputNodeExecutionService(engine);
    const state = {};
    const options = {
        mouseEnabled: true,
        requireLock: true,
        stickEnabled: false,
        mouseSensitivity: 0.01,
        minPitch: -1,
        maxPitch: 1
    };

    const first = service.applyMouseLook(pivot, camera, options, state, null);
    const second = service.applyMouseLook(pivot, camera, options, state, null);

    assert.equal(first.yaw, 0.1);
    assert.equal(first.pitch, -0.05);
    assert.equal(second.yaw, 0.2);
    assert.equal(second.pitch, -0.1);
    assert.equal(pivot.mesh.rotation.y, 0.2);
    assert.equal(camera.cameraComponent.rotation.x, -0.1);
    assert.equal(second.active, true);
});

test('Mouse Look service leaves camera local rotation untouched in root-only mode', async () => {
    const { InputNodeExecutionService } = await loadEsmModuleFromRepo(
        'engine/core/services/InputNodeExecutionService.js'
    );
    const pivot = { name: 'Pivot', mesh: makeMesh() };
    const camera = makeMesh();
    camera.rotation.x = 0.35;
    pivot.mesh.children = [camera];
    const engine = {
        input: { mouse: { dx: 10, dy: 5, locked: true } },
        time: { deltaTime: 1 / 60 }
    };
    const service = new InputNodeExecutionService(engine);

    service.applyMouseLook(pivot, null, {
        mouseEnabled: true,
        requireLock: true,
        stickEnabled: false,
        mouseSensitivity: 0.01
    }, {}, null);

    assert.equal(pivot.mesh.rotation.y, 0.1);
    assert.equal(pivot.mesh.rotation.x, -0.05);
    assert.equal(camera.rotation.x, 0.35);
});

test('Mouse Look applies startAngle once and preserves it as controller state', async () => {
    const { InputNodeExecutionService } = await loadEsmModuleFromRepo(
        'engine/core/services/InputNodeExecutionService.js'
    );
    const pivot = { name: 'Pivot', mesh: makeMesh() };
    const engine = {
        input: { mouse: { dx: 0, dy: 0, locked: true } },
        time: { deltaTime: 1 / 60 }
    };
    const service = new InputNodeExecutionService(engine);
    const state = {};
    const options = {
        mouseEnabled: false,
        stickEnabled: false,
        startAngle: [45, 90, 15]
    };

    service.applyMouseLook(pivot, null, {
        mouseEnabled: false,
        stickEnabled: false
    }, state, null);
    const first = service.applyMouseLook(pivot, null, options, state, null);
    const second = service.applyMouseLook(pivot, null, options, state, null);

    assert.ok(Math.abs(first.pitch - Math.PI / 4) < 1e-10);
    assert.ok(Math.abs(first.yaw - Math.PI / 2) < 1e-10);
    assert.ok(Math.abs(first.roll - Math.PI / 12) < 1e-10);
    assert.equal(second.pitch, first.pitch);
    assert.equal(second.yaw, first.yaw);
    assert.equal(second.roll, first.roll);
    assert.equal(pivot.mesh.rotation.x, first.pitch);
    assert.equal(pivot.mesh.rotation.y, first.yaw);
    assert.equal(pivot.mesh.rotation.z, first.roll);
});

test('mouseLook is exposed in JS and Python stubs with explicit options and result', async () => {
    const [logicSource, dts, pyi] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/core/api/LogicAPI.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8')
    ]);

    assert.match(logicSource, /mouseLook\(pivot, options = \{\}\)/);
    assert.match(dts, /interface EdgeMouseLookOptions/);
    assert.match(dts, /startAngle\?: \[number, number, number\] \| EdgeVector3/);
    assert.match(dts, /mouseLook\(root: EdgeTargetRef, options\?: EdgeMouseLookOptions\): EdgeMouseLookResult \| null/);
    assert.match(pyi, /class EdgeMouseLookOptions\(TypedDict, total=False\)/);
    assert.match(pyi, /startAngle: Union\[Tuple\[float, float, float\], EdgeVector3\]/);
    assert.match(pyi, /def mouseLook\(self, root: EdgeTargetRef, options: Optional\[EdgeMouseLookOptions\]/);
});

test('mouseLook ignores legacy camera arguments and always runs root-only', async () => {
    const logicSource = await fs.readFile(path.join(REPO_ROOT, 'engine/core/api/LogicAPI.js'), 'utf8');

    assert.match(logicSource, /_isMouseLookCameraTarget\(firstTarget\)/);
    assert.match(logicSource, /Camera arguments are ignored/);
    assert.match(logicSource, /applyMouseLook\([\s\S]*?pivotObject,[\s\S]*?null,/);
});
