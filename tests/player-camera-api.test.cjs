const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('playerCamera is the shared runtime and documented camera API name', async () => {
    const files = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/core/api/CharacterAPI.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/api/LogicAPI.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/LogicRunner.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/scripting/api-camera.md'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/scripting/api-character.md'), 'utf8')
    ]);
    const combined = files.join('\n');

    assert.match(files[0], /playerCamera\(cameraReference, playerReference, options = \{\}\)/);
    assert.match(files[1], /playerCamera\(camera, player, options = \{\}\)/);
    assert.match(files[2], /engine\.logic\.playerCamera\(/);
    assert.match(files[3], /playerCamera\(camera: EdgeTargetRef, player: EdgeTargetRef, options\?: EdgePlayerCameraOptions\)/);
    assert.match(files[4], /def playerCamera\(self, camera: EdgeTargetRef, player: EdgeTargetRef/);
    assert.match(files[0], /const startAngle = opts\.startAngle/);
    assert.match(files[0], /_readAxisValue\(opts\.axisX, 'mouseX'\)/);
    assert.match(files[0], /_readAxisValue\(opts\.axisY, 'mouseY'\)/);
    assert.match(files[5], /default uses `mouseX`/);
    assert.match(files[6], /default `mouseY`/);
    assert.match(files[3], /startAngle\?: \[number, number, number\] \| EdgeVector3/);
    assert.match(files[4], /startAngle: Union\[Tuple\[float, float, float\], EdgeVector3\]/);
    assert.match(files[0], /startPitchDegrees \* degreesToRadians/);
    assert.match(files[1], /_mouseLookStates\.clear\(\)/);
    assert.match(files[0], /delete gameObject\._camState/);
    assert.doesNotMatch(combined, /thirdPersonCamera|EdgeThirdPersonCameraOptions/);
});

test('engine clears script camera controller state on stop and before play', async () => {
    const engineSource = await fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8');
    const resetCalls = engineSource.match(/this\.logic\?\._resetCameraControllerStates\?\.\(\)/g) || [];

    assert.equal(resetCalls.length, 2);
});

test('playerCamera preserves the camera up direction across lateral orbit angles', async () => {
    const characterApiPath = path.join(REPO_ROOT, 'engine/core/api/CharacterAPI.js');
    const runtimeUrl = pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href;
    const characterApiSource = await fs.readFile(characterApiPath, 'utf8');
    const sourceWithoutImports = characterApiSource.replace(/^import[\s\S]*?;\s*/gm, '');
    const moduleSource = `
        import * as THREE from '${runtimeUrl}';
        const getCameraCollisionService = () => ({ resolve() {} });
        ${sourceWithoutImports}
    `;
    const { CharacterAPI } = await import(`data:text/javascript;base64,${Buffer.from(moduleSource).toString('base64')}`);
    const THREE = await import(runtimeUrl);
    const player = { mesh: new THREE.Object3D() };
    const engine = {
        input: { axis: () => 0 },
        time: { deltaTime: 1 / 60 },
        resolveCameraGameObject: (reference) => reference
    };
    const api = new CharacterAPI(engine);

    [0, 45, 90, 180, 270, 315].forEach((yaw) => {
        const camera = { mesh: new THREE.Object3D() };
        const applied = api.playerCamera(camera, player, {
            startAngle: [-15, yaw, 0],
            baseDist: 5,
            minDist: 2,
            maxDist: 10
        });
        const cameraUp = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.mesh.quaternion);

        assert.equal(applied, true);
        assert.ok(cameraUp.y > 0.9, `camera must remain upright at yaw ${yaw}, received up.y=${cameraUp.y}`);
    });
    assert.doesNotMatch(characterApiSource, /lookAt\(lookTarget[\s\S]{0,240}?camGo\.mesh\.rotation\.z\s*=/);
});

test('playerCamera height changes the camera follow pivot height', async () => {
    const characterApiPath = path.join(REPO_ROOT, 'engine/core/api/CharacterAPI.js');
    const runtimeUrl = pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href;
    const characterApiSource = await fs.readFile(characterApiPath, 'utf8');
    const sourceWithoutImports = characterApiSource.replace(/^import[\s\S]*?;\s*/gm, '');
    const moduleSource = `
        import * as THREE from '${runtimeUrl}';
        const getCameraCollisionService = () => ({ resolve() {} });
        ${sourceWithoutImports}
    `;
    const { CharacterAPI } = await import(`data:text/javascript;base64,${Buffer.from(moduleSource).toString('base64')}`);
    const THREE = await import(runtimeUrl);
    const player = { mesh: new THREE.Object3D() };
    const camera = { mesh: new THREE.Object3D() };
    const engine = {
        input: { axis: () => 0 },
        time: { deltaTime: 1 / 60 },
        resolveCameraGameObject: (reference) => reference
    };
    const api = new CharacterAPI(engine);
    const options = {
        startAngle: [0, 0, 0],
        baseDist: 5,
        minDist: 2,
        maxDist: 10,
        height: 1
    };

    assert.equal(api.playerCamera(camera, player, options), true);
    assert.ok(Math.abs(camera.mesh.position.y - 1) < 1e-8);

    options.height = 3.5;
    assert.equal(api.playerCamera(camera, player, options), true);
    assert.ok(Math.abs(camera.mesh.position.y - 3.5) < 1e-8);
});

test('playerCamera smooth delays only player follow position while orbit turns immediately', async () => {
    const characterApiSource = await fs.readFile(path.join(REPO_ROOT, 'engine/core/api/CharacterAPI.js'), 'utf8');
    const runtimeUrl = pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href;
    const sourceWithoutImports = characterApiSource.replace(/^import[\s\S]*?;\s*/gm, '');
    const moduleSource = `
        import * as THREE from '${runtimeUrl}';
        const getCameraCollisionService = () => ({ resolve() {} });
        ${sourceWithoutImports}
    `;
    const { CharacterAPI } = await import(`data:text/javascript;base64,${Buffer.from(moduleSource).toString('base64')}`);
    const THREE = await import(runtimeUrl);
    const player = { mesh: new THREE.Object3D() };
    const camera = { mesh: new THREE.Object3D() };
    const engine = {
        input: { axis: () => 0 },
        time: { deltaTime: 0.1 },
        resolveCameraGameObject: reference => reference
    };
    const api = new CharacterAPI(engine);
    const options = { startAngle: [0, 0, 0], baseDist: 5, minDist: 2, maxDist: 10, smooth: 0.5, axisX: 0 };

    assert.equal(api.playerCamera(camera, player, options), true);
    assert.equal(camera._camState.followPosition.x, 0);
    player.mesh.position.x = 10;
    options.axisX = 0.1;
    assert.equal(api.playerCamera(camera, player, options), true);
    const followedX = 10 * (1 - Math.exp(-0.1 / 0.5));
    assert.ok(Math.abs(camera._camState.followPosition.x - followedX) < 1e-8);
    assert.ok(Math.abs(camera._camState.yaw + 0.5) < 1e-8);
    assert.ok(Math.abs(camera.mesh.position.x - (followedX + 5 * Math.sin(-0.5))) < 1e-8);

    options.axisX = 0;
    options.smooth = 0;
    assert.equal(api.playerCamera(camera, player, options), true);
    assert.equal(camera._camState.followPosition.x, 10);
    assert.ok(Math.abs(camera.mesh.position.x - (10 + 5 * Math.sin(-0.5))) < 1e-8);
});

test('Fixed Angle follows movement without orbit input and can preserve the initial viewing direction', async () => {
    const characterApiSource = await fs.readFile(path.join(REPO_ROOT, 'engine/core/api/CharacterAPI.js'), 'utf8');
    const runtimeUrl = pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href;
    const sourceWithoutImports = characterApiSource.replace(/^import[\s\S]*?;\s*/gm, '');
    const { CharacterAPI } = await import(`data:text/javascript;base64,${Buffer.from(`
        import * as THREE from '${runtimeUrl}';
        const getCameraCollisionService = () => ({ resolve() {} });
        ${sourceWithoutImports}
    `).toString('base64')}`);
    const THREE = await import(runtimeUrl);
    const player = { mesh: new THREE.Object3D() };
    const camera = { mesh: new THREE.Object3D() };
    camera.mesh.rotation.set(0.2, 0.7, 0);
    const initialQuaternion = camera.mesh.quaternion.clone();
    let axisReads = 0;
    const engine = {
        input: { axis: () => { axisReads++; return 1; } },
        time: { deltaTime: 1 / 60 },
        resolveCameraGameObject: reference => reference
    };
    const api = new CharacterAPI(engine);
    const options = { mode: 'Fixed Angle', lookAtPlayer: false, baseDist: 25, axisX: 'mouseX', axisY: 'mouseY' };

    assert.equal(api.playerCamera(camera, player, options), true);
    const firstPosition = camera.mesh.position.clone();
    assert.ok(camera.mesh.quaternion.angleTo(initialQuaternion) < 1e-6);
    assert.equal(axisReads, 0);
    assert.ok(Math.abs(firstPosition.distanceTo(new THREE.Vector3(0, 1, 0)) - 25) < 1e-8);

    player.mesh.position.x = 4;
    assert.equal(api.playerCamera(camera, player, options), true);
    assert.ok(Math.abs(camera.mesh.position.x - firstPosition.x - 4) < 1e-8);
    assert.ok(camera.mesh.quaternion.angleTo(initialQuaternion) < 1e-6);
    assert.equal(camera._camState.yaw, 0);
    assert.equal(axisReads, 0);
});

test('Look at Player remains enabled by default and Base Distance has no hidden distance clamp', async () => {
    const characterApiSource = await fs.readFile(path.join(REPO_ROOT, 'engine/core/api/CharacterAPI.js'), 'utf8');
    const runtimeUrl = pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href;
    const sourceWithoutImports = characterApiSource.replace(/^import[\s\S]*?;\s*/gm, '');
    const { CharacterAPI } = await import(`data:text/javascript;base64,${Buffer.from(`
        import * as THREE from '${runtimeUrl}';
        const getCameraCollisionService = () => ({ resolve() {} });
        ${sourceWithoutImports}
    `).toString('base64')}`);
    const THREE = await import(runtimeUrl);
    const player = { mesh: new THREE.Object3D() };
    const camera = { mesh: new THREE.Object3D() };
    const initialQuaternion = camera.mesh.quaternion.clone();
    const api = new CharacterAPI({ time: { deltaTime: 1 / 60 }, resolveCameraGameObject: reference => reference });

    assert.equal(api.playerCamera(camera, player, { mode: 'Fixed Angle', baseDist: 25, startAngle: [0, 0, 0] }), true);
    assert.equal(camera._camState.distance, 25);
    assert.ok(camera.mesh.quaternion.angleTo(initialQuaternion) > 0.1);
});
