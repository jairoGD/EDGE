const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function makeMesh(rotation = {}) {
    return {
        rotation: {
            x: Number(rotation.x) || 0,
            y: Number(rotation.y) || 0,
            z: Number(rotation.z) || 0,
            order: rotation.order || 'XYZ'
        },
        updateMatrixWorldCalled: false,
        updateMatrixWorld() {
            this.updateMatrixWorldCalled = true;
        }
    };
}

function makeRuntime(node, targets = {}, options = {}) {
    const followed = [];
    return {
        followed,
        skipFollow: !!options.skipFollow,
        three: options.three || null,
        resolveData(sourceNode, fieldId) {
            return sourceNode && sourceNode.data ? sourceNode.data[fieldId] : undefined;
        },
        resolveTargetFromInput(_sourceNode, fieldId) {
            return targets[fieldId] || null;
        },
        getDeltaTime() {
            return Number(options.deltaTime) || 0;
        },
        followExec(portId) {
            followed.push(portId);
        }
    };
}

class FakeVector3 {
    constructor(x = 0, y = 0, z = 0) {
        this.x = x;
        this.y = y;
        this.z = z;
        this.isVector3 = true;
    }

    set(x = 0, y = 0, z = 0) {
        this.x = Number(x) || 0;
        this.y = Number(y) || 0;
        this.z = Number(z) || 0;
        return this;
    }

    copy(value) {
        this.x = Number(value && value.x) || 0;
        this.y = Number(value && value.y) || 0;
        this.z = Number(value && value.z) || 0;
        return this;
    }

    clone() {
        return new FakeVector3(this.x, this.y, this.z);
    }

    add(value) {
        this.x += Number(value && value.x) || 0;
        this.y += Number(value && value.y) || 0;
        this.z += Number(value && value.z) || 0;
        return this;
    }

    subVectors(a, b) {
        this.x = (Number(a && a.x) || 0) - (Number(b && b.x) || 0);
        this.y = (Number(a && a.y) || 0) - (Number(b && b.y) || 0);
        this.z = (Number(a && a.z) || 0) - (Number(b && b.z) || 0);
        return this;
    }

    multiplyScalar(scale) {
        this.x *= scale;
        this.y *= scale;
        this.z *= scale;
        return this;
    }

    divideScalar(scale) {
        const divisor = Number(scale) || 1;
        this.x /= divisor;
        this.y /= divisor;
        this.z /= divisor;
        return this;
    }

    addScaledVector(vector, scale) {
        this.x += (Number(vector && vector.x) || 0) * scale;
        this.y += (Number(vector && vector.y) || 0) * scale;
        this.z += (Number(vector && vector.z) || 0) * scale;
        return this;
    }

    crossVectors(a, b) {
        const ax = Number(a && a.x) || 0;
        const ay = Number(a && a.y) || 0;
        const az = Number(a && a.z) || 0;
        const bx = Number(b && b.x) || 0;
        const by = Number(b && b.y) || 0;
        const bz = Number(b && b.z) || 0;
        this.x = ay * bz - az * by;
        this.y = az * bx - ax * bz;
        this.z = ax * by - ay * bx;
        return this;
    }

    length() {
        return Math.sqrt(this.lengthSq());
    }

    lengthSq() {
        return (this.x * this.x) + (this.y * this.y) + (this.z * this.z);
    }

    normalize() {
        const length = this.length();
        if (length > 1e-8) this.divideScalar(length);
        return this;
    }
}

class FakeRaycaster {
    set(origin, direction) {
        this.origin = origin.clone();
        this.direction = direction.clone();
    }

    intersectObjects(objects) {
        return Array.isArray(objects) && objects.length > 0
            ? [{ distance: 2 }]
            : [];
    }
}

const FAKE_THREE = {
    Vector3: FakeVector3,
    Raycaster: FakeRaycaster
};

test('Mouse Look applies locked mouse delta to a pivot object', async () => {
    const { InputNodeExecutionService } = await loadEsmModuleFromRepo('engine/core/services/InputNodeExecutionService.js');
    const pivot = { name: 'Pivot', mesh: makeMesh() };
    const engine = {
        input: {
            mouse: {
                dx: 10,
                dy: -5,
                locked: true
            }
        },
        time: { deltaTime: 1 / 60 }
    };
    const node = {
        type: 'EDGE-mouse-look',
        data: {
            mouseEnabled: true,
            requireLock: true,
            stickEnabled: false,
            mouseSensitivity: 0.002,
            invertX: false,
            invertY: false,
            minPitch: -1,
            maxPitch: 1
        }
    };
    const runtime = makeRuntime(node, { target: pivot });

    const service = new InputNodeExecutionService(engine);
    service.handleNode(node, runtime);

    assert.equal(runtime.followed[0], 'execOut');
    assert.equal(pivot.mesh.rotation.order, 'YXZ');
    assert.equal(pivot.mesh.rotation.y, 0.02);
    assert.equal(pivot.mesh.rotation.x, 0.01);
    assert.equal(node.data.deltaX, 0.02);
    assert.equal(node.data.deltaY, -0.01);
    assert.equal(node.data.active, true);
});

test('Mouse Look splits yaw to pivot and pitch to camera', async () => {
    const { InputNodeExecutionService } = await loadEsmModuleFromRepo('engine/core/services/InputNodeExecutionService.js');
    const pivot = { name: 'Pivot', mesh: makeMesh() };
    const camera = { name: 'Camera', type: 'Camera', cameraComponent: makeMesh() };
    const engine = {
        input: { mouse: { dx: 0, dy: 0, locked: false } },
        time: { deltaTime: 0.5 }
    };
    const node = {
        type: 'EDGE-mouse-look',
        data: {
            axisX: 1,
            axisY: 1,
            mouseEnabled: false,
            stickEnabled: true,
            stickSensitivity: 2,
            deadzone: 0,
            invertX: false,
            invertY: false,
            minPitch: -2,
            maxPitch: 2
        }
    };
    const runtime = makeRuntime(node, { target: pivot, camera }, { deltaTime: 0.5 });

    const service = new InputNodeExecutionService(engine);
    service.handleNode(node, runtime);

    assert.equal(pivot.mesh.rotation.y, 1);
    assert.equal(pivot.mesh.rotation.x, 0);
    assert.equal(camera.cameraComponent.rotation.x, -1);
    assert.equal(camera.cameraComponent.rotation.y, 0);
    assert.equal(node.data.yaw, 1);
    assert.equal(node.data.pitch, -1);
});

test('Mouse Look reads Axis X and Axis Y from input mappings', async () => {
    const { InputNodeExecutionService } = await loadEsmModuleFromRepo('engine/core/services/InputNodeExecutionService.js');
    const pivot = { name: 'Pivot', mesh: makeMesh() };
    const engine = {
        input: {
            mouse: { dx: 0, dy: 0, locked: false },
            axis(name) {
                if (name === 'Look Horizontal') return 0.5;
                if (name === 'Look Vertical') return -0.5;
                return 0;
            }
        },
        time: { deltaTime: 1 }
    };
    const node = {
        type: 'EDGE-mouse-look',
        data: {
            axisX: 'Look Horizontal',
            axisY: 'Look Vertical',
            mouseEnabled: false,
            stickEnabled: true,
            stickSensitivity: 2,
            deadzone: 0,
            invertX: false,
            invertY: false,
            minPitch: -2,
            maxPitch: 2
        }
    };
    const runtime = makeRuntime(node, { target: pivot }, { deltaTime: 1 });

    const service = new InputNodeExecutionService(engine);
    service.handleNode(node, runtime);

    assert.equal(pivot.mesh.rotation.y, 1);
    assert.equal(pivot.mesh.rotation.x, 1);
    assert.equal(node.data.deltaX, 1);
    assert.equal(node.data.deltaY, -1);
});

test('Mouse Look ignores mouse movement when pointer lock is required but inactive', async () => {
    const { InputNodeExecutionService } = await loadEsmModuleFromRepo('engine/core/services/InputNodeExecutionService.js');
    const pivot = { name: 'Pivot', mesh: makeMesh() };
    const engine = {
        input: {
            mouse: {
                dx: 100,
                dy: 100,
                locked: false
            }
        },
        time: { deltaTime: 1 / 60 }
    };
    const node = {
        type: 'EDGE-mouse-look',
        data: {
            mouseEnabled: true,
            requireLock: true,
            stickEnabled: false,
            mouseSensitivity: 1,
            minPitch: -1,
            maxPitch: 1
        }
    };
    const runtime = makeRuntime(node, { target: pivot });

    const service = new InputNodeExecutionService(engine);
    service.handleNode(node, runtime);

    assert.equal(pivot.mesh.rotation.y, 0);
    assert.equal(pivot.mesh.rotation.x, 0);
    assert.equal(node.data.active, false);
    assert.equal(runtime.followed[0], 'execOut');
});

test('Mouse Look applies camera collision by tag for a child camera', async () => {
    const { InputNodeExecutionService } = await loadEsmModuleFromRepo('engine/core/services/InputNodeExecutionService.js');
    const pivotMesh = {
        name: 'PivotMesh',
        position: new FakeVector3(0, 0, 0),
        rotation: { x: 0, y: 0, z: 0, order: 'XYZ' },
        updateMatrixWorld() {},
        getWorldPosition(out) {
            return out.copy(this.position);
        },
        worldToLocal(vector) {
            vector.x -= this.position.x;
            vector.y -= this.position.y;
            vector.z -= this.position.z;
            return vector;
        }
    };
    const cameraMesh = {
        name: 'ChildCamera',
        isCamera: true,
        near: 0.1,
        fov: 60,
        aspect: 16 / 9,
        position: new FakeVector3(0, 0, -5),
        rotation: { x: 0, y: 0, z: 0, order: 'XYZ' },
        parent: pivotMesh,
        updateMatrixWorld() {},
        getWorldPosition(out) {
            return out.copy(this.position).add(this.parent.position);
        }
    };
    const wallMesh = { name: 'WallMesh' };

    const cameraObject = {
        name: 'Camera',
        type: 'Camera',
        cameraComponent: cameraMesh,
        mesh: cameraMesh,
        children: []
    };
    const pivot = {
        name: 'Pivot',
        mesh: pivotMesh,
        children: [cameraObject]
    };
    const wall = {
        name: 'Wall',
        mesh: wallMesh,
        tags: ['wall']
    };
    const engine = {
        input: { mouse: { dx: 0, dy: 0, locked: false } },
        time: { deltaTime: 1 / 60 },
        getAllGameObjects() {
            return [pivot, cameraObject, wall];
        }
    };
    const node = {
        type: 'EDGE-mouse-look',
        data: {
            mouseEnabled: false,
            stickEnabled: false,
            minPitch: -1,
            maxPitch: 1,
            colTag: 'wall'
        }
    };
    const runtime = makeRuntime(node, { target: pivot }, { three: FAKE_THREE });

    const service = new InputNodeExecutionService(engine);
    service.handleNode(node, runtime);

    const cameraWorld = new FakeVector3();
    cameraMesh.getWorldPosition(cameraWorld);
    assert.equal(node.data.collision, true);
    assert.ok(cameraWorld.z > -2, `expected camera before wall, got z=${cameraWorld.z}`);
    assert.ok(cameraWorld.z < -0.1, `expected camera still behind pivot, got z=${cameraWorld.z}`);
});

test('Mouse Look applies rotation to a bone target instead of its owner object', async () => {
    const { InputNodeExecutionService } = await loadEsmModuleFromRepo('engine/core/services/InputNodeExecutionService.js');
    const owner = { name: 'Character', mesh: makeMesh() };
    const bone = {
        name: 'spine',
        isBone: true,
        isObject3D: true,
        userData: { gameObject: owner },
        rotation: { x: 0, y: 0, z: 0, order: 'XYZ' },
        position: new FakeVector3(),
        updateMatrixWorld() {}
    };
    const engine = {
        input: { mouse: { dx: 20, dy: 10, locked: true } },
        time: { deltaTime: 1 / 60 }
    };
    const node = {
        type: 'EDGE-mouse-look',
        data: {
            mouseEnabled: true,
            requireLock: true,
            stickEnabled: false,
            mouseSensitivity: 0.01,
            minPitch: -2,
            maxPitch: 2
        }
    };
    const runtime = makeRuntime(node, { target: bone });

    const service = new InputNodeExecutionService(engine);
    service.handleNode(node, runtime);

    assert.equal(bone.rotation.order, 'YXZ');
    assert.equal(bone.rotation.y, 0.2);
    assert.equal(bone.rotation.x, -0.1);
    assert.equal(owner.mesh.rotation.y, 0);
    assert.equal(owner.mesh.rotation.x, 0);
});
