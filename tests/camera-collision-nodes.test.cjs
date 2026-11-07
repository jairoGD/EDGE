const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

class FakeVector3 {
    constructor(x = 0, y = 0, z = 0) {
        this.x = x;
        this.y = y;
        this.z = z;
    }

    set(x, y, z) {
        this.x = x;
        this.y = y;
        this.z = z;
        return this;
    }

    copy(value) {
        this.x = value.x;
        this.y = value.y;
        this.z = value.z;
        return this;
    }

    clone() {
        return new FakeVector3(this.x, this.y, this.z);
    }

    add(value) {
        this.x += value.x;
        this.y += value.y;
        this.z += value.z;
        return this;
    }

    addScaledVector(value, scale) {
        this.x += value.x * scale;
        this.y += value.y * scale;
        this.z += value.z * scale;
        return this;
    }

    subVectors(a, b) {
        this.x = a.x - b.x;
        this.y = a.y - b.y;
        this.z = a.z - b.z;
        return this;
    }

    multiplyScalar(scale) {
        this.x *= scale;
        this.y *= scale;
        this.z *= scale;
        return this;
    }

    divideScalar(scale) {
        this.x /= scale;
        this.y /= scale;
        this.z /= scale;
        return this;
    }

    crossVectors(a, b) {
        this.x = (a.y * b.z) - (a.z * b.y);
        this.y = (a.z * b.x) - (a.x * b.z);
        this.z = (a.x * b.y) - (a.y * b.x);
        return this;
    }

    lengthSq() {
        return (this.x * this.x) + (this.y * this.y) + (this.z * this.z);
    }

    length() {
        return Math.sqrt(this.lengthSq());
    }

    normalize() {
        const length = this.length();
        if (length > 1e-8) this.divideScalar(length);
        return this;
    }
}

class FakeRaycaster {
    constructor() {
        FakeRaycaster.instances++;
    }

    set() {}

    intersectObjects(objects, _recursive, target) {
        FakeRaycaster.lastObjects = objects;
        if (!Array.isArray(objects) || objects.length === 0) return target || [];
        const hit = { distance: 2 };
        if (Array.isArray(target)) {
            target.push(hit);
            return target;
        }
        return [hit];
    }
}

FakeRaycaster.instances = 0;
FakeRaycaster.lastObjects = [];

const FAKE_THREE = {
    Vector3: FakeVector3,
    Raycaster: FakeRaycaster
};

test('camera collision distance controls surface clearance and reuses runtime buffers', async () => {
    const { getCameraCollisionService } = await loadEsmModuleFromRepo('engine/core/services/CameraCollisionService.js');
    let objectQueries = 0;
    const wall = { tags: ['wall'], mesh: {} };
    const engine = {
        getAllGameObjects() {
            objectQueries++;
            return [wall];
        }
    };
    const service = getCameraCollisionService(engine, FAKE_THREE);

    const closeTarget = new FakeVector3(0, 0, -5);
    assert.equal(service.resolve({
        originPosition: new FakeVector3(),
        targetPosition: closeTarget,
        collisionTag: 'wall',
        collisionDistance: 0.1
    }), true);
    assert.ok(Math.abs(closeTarget.z + 1.9) < 1e-8);

    const wideTarget = new FakeVector3(0, 0, -5);
    service.resolve({
        originPosition: new FakeVector3(),
        targetPosition: wideTarget,
        collisionTag: 'wall',
        collisionDistance: 0.75
    });
    assert.ok(Math.abs(wideTarget.z + 1.25) < 1e-8);
    assert.equal(FakeRaycaster.instances, 1);
    assert.equal(objectQueries, 1);
    assert.equal(getCameraCollisionService(engine, FAKE_THREE), service);
});

test('camera collision fallback never raycasts GPU instance visuals', async () => {
    const { getCameraCollisionService } = await loadEsmModuleFromRepo('engine/core/services/CameraCollisionService.js');
    const solidMesh = { isMesh: true, children: [], userData: {} };
    const gpuMesh = { isMesh: true, children: [], userData: { isGPUInstance: true } };
    const gpuGroup = { children: [gpuMesh], userData: { isGPUInstancerRuntime: true } };
    const root = { children: [solidMesh, gpuGroup], userData: {} };
    const obstacle = { tags: ['wall'], mesh: root };
    const engine = { getAllGameObjects() { return [obstacle]; } };
    const service = getCameraCollisionService(engine, FAKE_THREE);

    service.resolve({
        originPosition: new FakeVector3(),
        targetPosition: new FakeVector3(0, 0, -5),
        collisionTag: 'wall',
        collisionDistance: 0
    });

    assert.deepEqual(FakeRaycaster.lastObjects, [solidMesh]);
    assert.equal(FakeRaycaster.lastObjects.includes(gpuMesh), false);
});

test('camera collision uses streamed Rapier colliders without visual instance raycasts', async () => {
    const previousRapier = globalThis.RAPIER;
    class FakeRapierRay {
        constructor(origin, direction) {
            this.origin = origin;
            this.direction = direction;
        }
    }
    globalThis.RAPIER = { Ray: FakeRapierRay };
    try {
        const { getCameraCollisionService } = await loadEsmModuleFromRepo('engine/core/services/CameraCollisionService.js');
        const obstacle = {
            uuid: 'tree-surface', tags: ['wall'], mesh: { children: [], userData: {} },
            gpuInstancer: { hasActiveCollisionBodies: () => true }
        };
        const body = { userData: { uuid: obstacle.uuid } };
        const collider = { parent: () => body };
        const engine = {
            getAllGameObjects() { return [obstacle]; },
            physicsWorld: {
                intersectionsWithRay(_ray, _distance, _solid, callback) {
                    callback({ collider, timeOfImpact: 2 });
                }
            }
        };
        const service = getCameraCollisionService(engine, FAKE_THREE);
        const target = new FakeVector3(0, 0, -5);
        FakeRaycaster.lastObjects = [];

        assert.equal(service.resolve({
            originPosition: new FakeVector3(), targetPosition: target,
            collisionTag: 'wall', collisionDistance: 0.25
        }), true);
        assert.ok(Math.abs(target.z + 1.75) < 1e-8);
        assert.deepEqual(FakeRaycaster.lastObjects, []);
    } finally {
        globalThis.RAPIER = previousRapier;
    }
});

test('camera collision reads timeOfImpact from the bundled Rapier runtime', async () => {
    const previousRapier = globalThis.RAPIER;
    const rapier = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/libs/rapier.js')).href);
    await rapier.init();
    globalThis.RAPIER = rapier;

    const world = new rapier.World({ x: 0, y: 0, z: 0 });
    try {
        const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
        const { CameraCollisionService } = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/core/services/CameraCollisionService.js')).href);
        const body = world.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(0, 0, -2));
        body.userData = { uuid: 'rapier-wall' };
        world.createCollider(rapier.ColliderDesc.cuboid(1, 1, 0.2), body);
        world.step();

        const wall = {
            uuid: 'rapier-wall',
            tags: ['wall'],
            body,
            mesh: { children: [], userData: {} }
        };
        const engine = {
            physicsWorld: world,
            getAllGameObjects() { return [wall]; }
        };
        const target = new THREE.Vector3(0, 0, -5);
        const collided = new CameraCollisionService(engine, THREE).resolve({
            originPosition: new THREE.Vector3(),
            targetPosition: target,
            collisionTag: 'wall',
            collisionDistance: 0.3
        });

        assert.equal(collided, true);
        assert.ok(Math.abs(target.z + 1.5) < 1e-5, `expected Rapier clearance at z=-1.5, got z=${target.z}`);
    } finally {
        world.free();
        globalThis.RAPIER = previousRapier;
    }
});

test('camera collision respects visible faces when the camera starts inside a solid room collider', async () => {
    const previousRapier = globalThis.RAPIER;
    const rapier = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/libs/rapier.js')).href);
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const { CameraCollisionService } = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/core/services/CameraCollisionService.js')).href);
    await rapier.init();
    globalThis.RAPIER = rapier;
    const world = new rapier.World({ x: 0, y: 0, z: 0 });
    try {
        const body = world.createRigidBody(rapier.RigidBodyDesc.fixed());
        body.userData = { uuid: 'room' };
        world.createCollider(rapier.ColliderDesc.cuboid(5, 5, 5), body);
        world.step();
        const material = new THREE.MeshBasicMaterial({ side: THREE.FrontSide });
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), material);
        mesh.updateMatrixWorld(true);
        const room = { uuid: 'room', tags: ['wall'], mesh, body };
        const service = new CameraCollisionService({ physicsWorld: world, gameObjects: [room] }, THREE);
        const origin = new THREE.Vector3();
        let visualRaycasts = 0;
        const originalRaycast = mesh.raycast.bind(mesh);
        mesh.raycast = (...args) => { visualRaycasts++; return originalRaycast(...args); };
        const safeTarget = new THREE.Vector3(0, 0, 2);
        assert.equal(service.resolve({ originPosition: origin, targetPosition: safeTarget, collisionTag: 'wall', collisionDistance: 0.3 }), false);
        assert.equal(visualRaycasts, 0);
        const outwardTarget = new THREE.Vector3(0, 0, 4.8);

        assert.equal(service.resolve({ originPosition: origin, targetPosition: outwardTarget, collisionTag: 'wall', collisionDistance: 0.3 }), false);
        assert.ok(Math.abs(outwardTarget.z - 4.8) < 1e-6);

        material.side = THREE.BackSide;
        const inwardTarget = new THREE.Vector3(0, 0, 4.8);
        assert.equal(service.resolve({ originPosition: origin, targetPosition: inwardTarget, collisionTag: 'wall', collisionDistance: 0.3 }), true);
        assert.ok(Math.abs(inwardTarget.z - 4.7) < 1e-6, `expected z=4.7, got ${inwardTarget.z}`);

        material.side = THREE.FrontSide;
        const index = mesh.geometry.index;
        for (let offset = 0; offset < index.count; offset += 3) {
            const second = index.getX(offset + 1);
            index.setX(offset + 1, index.getX(offset + 2));
            index.setX(offset + 2, second);
        }
        index.needsUpdate = true;
        const invertedTarget = new THREE.Vector3(0, 0, 4.8);
        assert.equal(service.resolve({ originPosition: origin, targetPosition: invertedTarget, collisionTag: 'wall', collisionDistance: 0.3 }), true);
        assert.ok(Math.abs(invertedTarget.z - 4.7) < 1e-6);
        mesh.geometry.dispose();
        material.dispose();
    } finally {
        world.free();
        globalThis.RAPIER = previousRapier;
    }
});

test('camera collision uses rendered face direction for a trimesh room', async () => {
    const previousRapier = globalThis.RAPIER;
    const rapier = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/libs/rapier.js')).href);
    const THREE = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const { CameraCollisionService } = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/core/services/CameraCollisionService.js')).href);
    await rapier.init();
    globalThis.RAPIER = rapier;
    const world = new rapier.World({ x: 0, y: 0, z: 0 });
    try {
        const geometry = new THREE.BoxGeometry(10, 10, 10).toNonIndexed();
        const positions = geometry.getAttribute('position');
        const indices = Uint32Array.from({ length: positions.count }, (_entry, index) => index);
        const body = world.createRigidBody(rapier.RigidBodyDesc.fixed());
        body.userData = { uuid: 'trimesh-room' };
        world.createCollider(rapier.ColliderDesc.trimesh(new Float32Array(positions.array), indices), body);
        world.step();
        const material = new THREE.MeshBasicMaterial({ side: THREE.FrontSide });
        const mesh = new THREE.Mesh(geometry, material);
        mesh.updateMatrixWorld(true);
        const room = { uuid: 'trimesh-room', tags: ['wall'], mesh, body };
        const service = new CameraCollisionService({ physicsWorld: world, gameObjects: [room] }, THREE);
        const origin = new THREE.Vector3();
        const outwardTarget = new THREE.Vector3(0, 0, 4.8);
        assert.equal(service.resolve({ originPosition: origin, targetPosition: outwardTarget, collisionTag: 'wall', collisionDistance: 0.3 }), false);

        material.side = THREE.BackSide;
        const inwardTarget = new THREE.Vector3(0, 0, 4.8);
        assert.equal(service.resolve({ originPosition: origin, targetPosition: inwardTarget, collisionTag: 'wall', collisionDistance: 0.3 }), true);
        assert.ok(Math.abs(inwardTarget.z - 4.7) < 1e-6);
        geometry.dispose();
        material.dispose();
    } finally {
        world.free();
        globalThis.RAPIER = previousRapier;
    }
});

test('camera logic nodes expose collision distance and Game Camera title', async () => {
    const { NodeRegistry } = await loadEsmModuleFromRepo('engine/editor/logic/NodeRegistry.js');
    const registry = new NodeRegistry();
    const mouseLook = registry.getConfig('EDGE-mouse-look');
    const gameCamera = registry.getConfig('EDGE-3rd-person-camera');

    assert.equal(gameCamera.title, 'GAME CAMERA');
    assert.equal(mouseLook.inputs.find((input) => input.id === 'collisionDistance').defaultValue, 0.3);
    assert.equal(gameCamera.inputs.find((input) => input.id === 'collisionDistance').defaultValue, 0.3);
    assert.equal(gameCamera.inputs.find((input) => input.id === 'smooth').defaultValue, 0);
    assert.deepEqual(gameCamera.inputs.find((input) => input.id === 'mode').options, ['Dynamic', 'Fixed Angle']);
    assert.equal(gameCamera.inputs.find((input) => input.id === 'mode').inline, true);
    assert.equal(gameCamera.inputs.find((input) => input.id === 'lookAtPlayer').defaultValue, true);
    assert.equal(gameCamera.inputs.some((input) => input.id === 'minDist' || input.id === 'maxDist'), false);
    for (const id of ['axisX', 'axisY', 'sensX', 'sensY', 'invX', 'invY']) {
        assert.equal(gameCamera.inputs.find((input) => input.id === id).visibleFor.field, 'mode');
    }
});

test('Game Camera forwards follow smoothing and collision settings to the shared camera API', async () => {
    const { ControllerCameraNodeExecutionService } = await loadEsmModuleFromRepo('engine/core/services/ControllerCameraNodeExecutionService.js');
    const cameraMesh = {
        position: new FakeVector3(0, 0, -5),
        lookAt() {}
    };
    const cameraObject = { name: 'Camera', mesh: cameraMesh };
    const playerObject = { name: 'Player', mesh: { position: new FakeVector3() } };
    const calls = [];
    const engine = {
        logic: { playerCamera(camera, player, options) { calls.push({ camera, player, options }); } }
    };
    const data = {
        target: 'Camera',
        player: 'Player',
        axisX: 0,
        axisY: 0,
        mode: 'Fixed Angle',
        lookAtPlayer: false,
        baseDist: 5,
        smooth: 0.25,
        sensX: 1,
        sensY: 1,
        yOffset: 0,
        camOffset: { x: 0, y: 0 },
        invX: false,
        invY: false,
        colTag: 'wall',
        collisionDistance: 0.2
    };
    const runtime = {
        three: FAKE_THREE,
        resolveData(_node, fieldId, component = null) {
            const value = data[fieldId];
            return component && value ? value[component] : value;
        },
        resolveTargetFromInput(_node, fieldId) {
            return fieldId === 'target' ? cameraObject : playerObject;
        },
        followExec() {}
    };

    new ControllerCameraNodeExecutionService(engine).handleNode({ type: 'EDGE-3rd-person-camera', data }, runtime);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].camera, cameraObject);
    assert.equal(calls[0].player, playerObject);
    assert.equal(calls[0].options.smooth, 0.25);
    assert.equal(calls[0].options.collisionDistance, 0.2);
    assert.equal(calls[0].options.mode, 'Fixed Angle');
    assert.equal(calls[0].options.lookAtPlayer, false);
    assert.equal('minDist' in calls[0].options, false);
});
