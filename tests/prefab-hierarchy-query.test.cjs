const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function createRuntime(data = {}) {
    return {
        resolveData(node, fieldId) {
            return data[fieldId] ?? (node && node.data ? node.data[fieldId] : undefined);
        }
    };
}

test('object query nodes find tagged objects inside prefab hierarchies', async () => {
    const { ObjectQueryNodeExecutionService } = await loadEsmModuleFromRepo('engine/core/services/ObjectQueryNodeExecutionService.js');

    const prefabCamera = {
        name: 'Prefab Camera',
        uuid: 'prefab-camera',
        enabled: true,
        tags: ['PlayerCamera'],
        children: []
    };
    const prefabRoot = {
        name: 'Player Prefab',
        uuid: 'prefab-root',
        enabled: true,
        tags: [],
        children: [prefabCamera]
    };
    const engine = {
        gameObjects: [prefabRoot],
        getAllGameObjects() {
            return [prefabRoot, prefabCamera];
        }
    };

    const service = new ObjectQueryNodeExecutionService(engine);
    const byTagNode = { type: 'EDGE-get-object-by-tag', data: { tag: 'PlayerCamera' } };
    service.handleNode(byTagNode, createRuntime());
    assert.equal(byTagNode.data.output, prefabCamera);

    const allNode = { type: 'EDGE-get-objects', data: {} };
    service.handleNode(allNode, createRuntime());
    assert.deepEqual(allNode.data.output, [prefabRoot, prefabCamera]);
});

class FakeVector3 {
    constructor(x = 0, y = 0, z = 0) {
        this.x = x;
        this.y = y;
        this.z = z;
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

    subVectors(a, b) {
        this.x = (Number(a && a.x) || 0) - (Number(b && b.x) || 0);
        this.y = (Number(a && a.y) || 0) - (Number(b && b.y) || 0);
        this.z = (Number(a && a.z) || 0) - (Number(b && b.z) || 0);
        return this;
    }

    length() {
        return Math.sqrt((this.x * this.x) + (this.y * this.y) + (this.z * this.z));
    }

    divideScalar(value) {
        const divisor = Number(value) || 1;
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

    set(x = 0, y = 0, z = 0) {
        this.x = Number(x) || 0;
        this.y = Number(y) || 0;
        this.z = Number(z) || 0;
        return this;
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

test('target resolver finds character bodies inside prefab target hierarchies', async () => {
    const { TargetResolverService } = await loadEsmModuleFromRepo('engine/core/services/TargetResolverService.js');

    const playerBody = {
        name: 'Player Body',
        type: 'GameObject',
        physicsType: 'CHARACTER',
        mesh: {},
        body: {},
        children: []
    };
    const prefabRoot = {
        name: 'Player Prefab',
        type: 'Empty',
        mesh: {},
        children: [playerBody]
    };
    const engine = {
        getGameObjectByUUID() {
            return null;
        },
        getGameObjectByName(name) {
            return name === 'Player Prefab' ? prefabRoot : null;
        },
        resolveGameObjectTarget(reference, options = {}) {
            const capability = String(options.capability || '');
            const seeds = Array.isArray(reference) ? reference : [reference];
            for (const seed of seeds) {
                const hierarchy = seed === prefabRoot ? [prefabRoot, playerBody] : [seed];
                const match = hierarchy.find((entry) => (
                    capability === 'character'
                        ? !!(entry && entry.mesh && entry.body && entry.physicsType === 'CHARACTER')
                        : !!entry
                ));
                if (match) return match;
            }
            return null;
        }
    };

    const resolver = new TargetResolverService(engine);
    const result = resolver.resolveTargetFromInput(
        { type: 'EDGE-character-controller', id: 'controller' },
        'target',
        [prefabRoot],
        null,
        { fallbackToSelfWhenUnset: true }
    );

    assert.equal(result.resolved, playerBody);
});

test('transform-capable node targets preserve explicit bones instead of owner objects', async () => {
    const { TargetResolverService } = await loadEsmModuleFromRepo('engine/core/services/TargetResolverService.js');

    const owner = { name: 'Character', type: 'GameObject', mesh: {}, children: [] };
    const bone = {
        name: 'spine',
        uuid: 'bone-spine',
        isBone: true,
        isObject3D: true,
        userData: { gameObject: owner },
        updateMatrixWorld() {},
        getWorldPosition() {}
    };
    const engine = {
        getGameObjectByUUID() {
            return null;
        },
        getGameObjectByName() {
            return null;
        },
        resolveGameObjectTarget(reference, options = {}) {
            const capability = String(options.capability || '').trim().toLowerCase();
            if (capability === 'transform' && reference === bone) return bone;
            if (reference && reference.userData && reference.userData.gameObject) return reference.userData.gameObject;
            return reference || null;
        }
    };

    const resolver = new TargetResolverService(engine);
    const result = resolver.resolveTargetFromInput(
        { type: 'EDGE-set-value', id: 'set-rotation', data: { valueType: 'Local Angle' } },
        'target',
        bone,
        null,
        { fallbackToSelfWhenUnset: false }
    );

    assert.equal(result.resolved, bone);
});

test('3rd person camera node activates cameras resolved from prefab hierarchies', async () => {
    const { ControllerCameraNodeExecutionService } = await loadEsmModuleFromRepo('engine/core/services/ControllerCameraNodeExecutionService.js');

    const cameraComponent = { isCamera: true };
    const cameraObject = {
        name: 'Prefab Camera',
        type: 'Camera',
        cameraComponent,
        mesh: {
            position: new FakeVector3(0, 2, -4),
            lookAt() {}
        }
    };
    const playerObject = {
        name: 'Player',
        mesh: {
            position: new FakeVector3(0, 0, 0)
        }
    };
    const playerPrefabRoot = {
        name: 'Player Prefab',
        children: [cameraObject],
        mesh: {
            position: new FakeVector3(0, 0, 0)
        }
    };
    const engine = {
        camera: { isCamera: true, name: 'Default Camera' },
        time: { deltaTime: 1 / 60 },
        input: { axis() { return 0; } },
        resolveCameraGameObject(reference) {
            if (reference === playerPrefabRoot || reference === cameraObject || reference === 'Player Prefab') {
                return cameraObject;
            }
            return null;
        },
        setActiveCamera(target) {
            const cameraTarget = this.resolveCameraGameObject(target);
            if (!cameraTarget) return false;
            this.camera = cameraTarget.cameraComponent;
            return true;
        }
    };
    const runtime = {
        three: { Vector3: FakeVector3 },
        resolveData(node, fieldId, component = null) {
            const value = node.data[fieldId];
            if (component && value && typeof value === 'object') return value[component];
            return value;
        },
        resolveTargetFromInput(_node, fieldId) {
            return fieldId === 'target' ? playerPrefabRoot : playerObject;
        },
        followExec() {}
    };

    const node = {
        type: 'EDGE-3rd-person-camera',
        data: {
            target: 'Prefab Camera',
            player: 'Player',
            axisX: 0,
            axisY: 0,
            minDist: 2,
            maxDist: 10,
            baseDist: 5,
            sensX: 1,
            sensY: 1,
            yOffset: 1,
            camOffset: { x: 0, y: 0 },
            invX: false,
            invY: false,
            colTag: ''
        }
    };

    const service = new ControllerCameraNodeExecutionService(engine);
    service.handleNode(node, runtime);
    assert.equal(engine.camera, cameraComponent);
});

test('3rd person camera node accepts camera arrays from get objects by tag', async () => {
    const { ControllerCameraNodeExecutionService } = await loadEsmModuleFromRepo('engine/core/services/ControllerCameraNodeExecutionService.js');

    const cameraComponent = { isCamera: true };
    const cameraObject = {
        name: 'playerCamera',
        type: 'Camera',
        cameraComponent,
        mesh: {
            position: new FakeVector3(0, 2, -4),
            lookAt() {}
        }
    };
    const playerObject = {
        name: 'Player',
        mesh: {
            position: new FakeVector3(0, 0, 0)
        }
    };
    const engine = {
        camera: { isCamera: true, name: 'Default Camera' },
        time: { deltaTime: 1 / 60 },
        input: { axis() { return 0; } },
        resolveCameraGameObject(reference) {
            if (Array.isArray(reference)) return reference.find((entry) => entry && entry.type === 'Camera') || null;
            if (reference === cameraObject) return cameraObject;
            return null;
        },
        setActiveCamera(target) {
            const cameraTarget = this.resolveCameraGameObject(target);
            if (!cameraTarget) return false;
            this.camera = cameraTarget.cameraComponent;
            return true;
        }
    };
    const runtime = {
        three: { Vector3: FakeVector3 },
        resolveData(node, fieldId, component = null) {
            if (fieldId === 'target') return [cameraObject];
            const value = node.data[fieldId];
            if (component && value && typeof value === 'object') return value[component];
            return value;
        },
        resolveTargetFromInput(_node, fieldId) {
            return fieldId === 'target' ? null : playerObject;
        },
        followExec() {}
    };

    const node = {
        type: 'EDGE-3rd-person-camera',
        data: {
            target: '',
            player: 'Player',
            axisX: 0,
            axisY: 0,
            minDist: 2,
            maxDist: 10,
            baseDist: 5,
            sensX: 1,
            sensY: 1,
            yOffset: 1,
            camOffset: { x: 0, y: 0 },
            invX: false,
            invY: false,
            colTag: ''
        }
    };

    const service = new ControllerCameraNodeExecutionService(engine);
    service.handleNode(node, runtime);
    assert.equal(engine.camera, cameraComponent);
    assert.notEqual(cameraObject.mesh.position.z, -4);
});

test('set camera node can activate a camera from unresolved string/tag input', async () => {
    const { CameraAPI } = await loadEsmModuleFromRepo('engine/core/api/CameraAPI.js');
    const { SystemControlNodeExecutionService } = await loadEsmModuleFromRepo('engine/core/services/SystemControlNodeExecutionService.js');

    const cameraComponent = { isCamera: true };
    const engine = {
        camera: null,
        resolveCameraGameObject(reference) {
            if (reference === 'PlayerCamera') {
                return { type: 'Camera', cameraComponent };
            }
            return null;
        },
        setActiveCamera(reference) {
            const cameraTarget = this.resolveCameraGameObject(reference);
            if (!cameraTarget) return false;
            this.camera = cameraTarget.cameraComponent;
            return true;
        }
    };
    engine.logic = { Camera: new CameraAPI(engine) };

    const diagnostics = [];
    const runtime = {
        resolveData() {
            return 'PlayerCamera';
        },
        resolveTargetFromInput() {
            return null;
        },
        describeNode() {
            return 'SET CAMERA';
        },
        emitLogicDiagnostic(level, key) {
            diagnostics.push({ level, key });
        },
        followExec() {}
    };

    const service = new SystemControlNodeExecutionService(engine);
    service.handleNode({ type: 'EDGE-set-camera', data: { target: 'PlayerCamera' } }, runtime);
    assert.equal(engine.camera, cameraComponent);
    assert.deepEqual(diagnostics, []);
});

test('active camera getter is exposed only through logic.getActiveCamera', async () => {
    const { CameraAPI } = await loadEsmModuleFromRepo('engine/core/api/CameraAPI.js');
    const cameraObject = { name: 'Main Camera' };
    const cameraComponent = { isCamera: true, userData: { gameObject: cameraObject } };
    const cameraAPI = new CameraAPI({ camera: cameraComponent });

    assert.equal(cameraAPI._getActive(), cameraObject);
    assert.equal(cameraAPI.getActive, undefined);
    assert.equal(cameraAPI.getActiveCamera, undefined);
});

test('set camera node keeps control after third person camera was active', async () => {
    const { CameraAPI } = await loadEsmModuleFromRepo('engine/core/api/CameraAPI.js');
    const { ControllerCameraNodeExecutionService } = await loadEsmModuleFromRepo('engine/core/services/ControllerCameraNodeExecutionService.js');
    const { SystemControlNodeExecutionService } = await loadEsmModuleFromRepo('engine/core/services/SystemControlNodeExecutionService.js');

    const followCameraComponent = { isCamera: true, name: 'Follow Camera Component' };
    const cutsceneCameraComponent = { isCamera: true, name: 'Cutscene Camera Component' };
    const followCamera = {
        name: 'FollowCamera',
        type: 'Camera',
        cameraComponent: followCameraComponent,
        mesh: {
            position: new FakeVector3(0, 2, -4),
            lookAt() {}
        }
    };
    const cutsceneCamera = {
        name: 'CutsceneCamera',
        type: 'Camera',
        cameraComponent: cutsceneCameraComponent,
        mesh: {
            position: new FakeVector3(5, 5, 5),
            lookAt() {}
        }
    };
    const playerObject = {
        name: 'Player',
        mesh: {
            position: new FakeVector3(0, 0, 0)
        }
    };
    const objects = [followCamera, cutsceneCamera, playerObject];
    const engine = {
        camera: null,
        _activeCameraSwitchInfo: { explicit: false, source: 'engine-default', controlId: '' },
        time: { deltaTime: 1 / 60 },
        input: { axis() { return 0; } },
        getAllGameObjects() {
            return objects;
        },
        resolveCameraGameObject(reference) {
            if (reference === followCamera || reference === followCameraComponent || reference === 'FollowCamera') return followCamera;
            if (reference === cutsceneCamera || reference === cutsceneCameraComponent || reference === 'CutsceneCamera') return cutsceneCamera;
            return null;
        },
        setActiveCamera(reference, options = {}) {
            const cameraTarget = this.resolveCameraGameObject(reference);
            if (!cameraTarget) return false;
            this.camera = cameraTarget.cameraComponent;
            this._activeCameraSwitchInfo = {
                source: options.source || 'unknown',
                controlId: options.controlId || options.nodeId || '',
                explicit: options.explicit === true
            };
            return true;
        },
        canCameraControllerAutoActivate(_controlId, reference) {
            const cameraTarget = this.resolveCameraGameObject(reference);
            if (!cameraTarget) return false;
            if (this.camera === cameraTarget.cameraComponent) return true;
            return this._activeCameraSwitchInfo.explicit !== true;
        }
    };
    engine.logic = { Camera: new CameraAPI(engine) };

    const thirdPersonRuntime = {
        three: { Vector3: FakeVector3 },
        resolveData(node, fieldId, component = null) {
            const value = node.data[fieldId];
            if (component && value && typeof value === 'object') return value[component];
            return value;
        },
        resolveTargetFromInput(_node, fieldId) {
            if (fieldId === 'target') return followCamera;
            if (fieldId === 'player') return playerObject;
            return null;
        },
        followExec() {}
    };
    const thirdPersonNode = {
        type: 'EDGE-3rd-person-camera',
        id: 'follow-camera-node',
        data: {
            target: 'FollowCamera',
            player: 'Player',
            axisX: 0,
            axisY: 0,
            minDist: 2,
            maxDist: 10,
            baseDist: 5,
            sensX: 1,
            sensY: 1,
            yOffset: 1,
            camOffset: { x: 0, y: 0 },
            invX: false,
            invY: false,
            colTag: ''
        }
    };

    const controllerService = new ControllerCameraNodeExecutionService(engine);
    controllerService.handleNode(thirdPersonNode, thirdPersonRuntime);
    assert.equal(engine.camera, followCameraComponent);

    const systemService = new SystemControlNodeExecutionService(engine);
    systemService.handleNode({ type: 'EDGE-set-camera', id: 'set-cutscene-camera', data: { target: 'CutsceneCamera' } }, {
        resolveData() {
            return 'CutsceneCamera';
        },
        resolveTargetFromInput() {
            return null;
        },
        describeNode() {
            return 'SET CAMERA';
        },
        emitLogicDiagnostic() {
            assert.fail('Set Camera should resolve the cutscene camera.');
        },
        followExec() {}
    });
    assert.equal(engine.camera, cutsceneCameraComponent);

    controllerService.handleNode(thirdPersonNode, thirdPersonRuntime);
    assert.equal(engine.camera, cutsceneCameraComponent);
});
