const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

async function loadSceneObject() {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/SceneObject.js'), 'utf8');
    return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(source)}`);
}

async function loadObjectAPIForLookAtTest() {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/api/ObjectAPI.js'), 'utf8');
    const sourceWithoutImports = source.replace(/^import[\s\S]*?;\s*/gm, '');
    const stubs = `
class TestVector3 {
    constructor(x = 0, y = 0, z = 0) {
        this.x = x;
        this.y = y;
        this.z = z;
    }
    clone() {
        return new TestVector3(this.x, this.y, this.z);
    }
    set(x, y, z) {
        this.x = x;
        this.y = y;
        this.z = z;
        return this;
    }
    distanceTo(other) {
        return Math.hypot(this.x - other.x, this.y - other.y, this.z - other.z);
    }
}
const THREE = { Vector3: TestVector3 };
class SceneQueryService { constructor() {} }
class TransformOpsService { constructor() {} }
class BoneObject {}
`;
    return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(`${stubs}\n${sourceWithoutImports}`)}`);
}

async function loadSceneQueryService() {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/services/SceneQueryService.js'), 'utf8');
    const sourceWithoutImports = source.replace(/^import .*?;\s*/gm, '');
    const stubs = 'const THREE = {};';
    return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(`${stubs}\n${sourceWithoutImports}`)}`);
}

test('SceneObject delegates object effects to the bound engine API', async () => {
    const { SceneObject } = await loadSceneObject();
    const calls = [];
    const objectAPI = {
        setVisibility(target, invisible, includeChildren) {
            calls.push({ target, invisible, includeChildren });
            return true;
        },
        setEnabled(target, enabled) {
            calls.push({ target, enabled });
            target._setEnabledState(enabled);
            return true;
        },
        setVelocity(target, x, y, z, isGlobal) {
            calls.push({ target, x, y, z, isGlobal });
            return true;
        },
        getBone(target, name) {
            calls.push({ target, name });
            return { name };
        },
        getBones(target, recursive) {
            calls.push({ target, recursive });
            return [{ name: 'Root' }, { name: 'Head' }];
        },
        resetBonePose(target) {
            calls.push({ target });
            return true;
        }
    };
    const sceneObject = new SceneObject().bindEngine({ logic: { _objects: objectAPI } });

    assert.equal(sceneObject.setVisibility(false, true), true);
    sceneObject.visible = false;
    sceneObject.enabled = false;
    assert.equal(sceneObject.setVelocity(1, 2, 3, false), true);
    assert.deepEqual(sceneObject.getBone('Head'), { name: 'Head' });
    assert.deepEqual(sceneObject.getBones(), [{ name: 'Root' }, { name: 'Head' }]);
    assert.equal(sceneObject.resetBonePose(), true);
    assert.equal(calls[0].target, sceneObject);
    assert.equal(calls[0].invisible, true);
    assert.equal(calls[0].includeChildren, true);
    assert.deepEqual(calls[1], { target: sceneObject, invisible: true, includeChildren: undefined });
    assert.deepEqual(calls[2], { target: sceneObject, enabled: false });
    assert.deepEqual(calls[3], { target: sceneObject, x: 1, y: 2, z: 3, isGlobal: false });
    assert.deepEqual(calls[4], { target: sceneObject, name: 'Head' });
    assert.deepEqual(calls[5], { target: sceneObject, recursive: true });
    assert.deepEqual(calls[6], { target: sceneObject });
    assert.equal(sceneObject.enabled, false);
});

test('SceneObject look-at helpers expose regular ordered parameters', async () => {
    const { SceneObject } = await loadSceneObject();
    const calls = [];
    const objectAPI = {
        lookAt(target, focus, front, rotationAxis, influence, turnSpeed, mode) {
            calls.push({ method: 'lookAt', target, focus, front, rotationAxis, influence, turnSpeed, mode });
            return true;
        },
        lookAt2D(target, focus, front, influence, turnSpeed) {
            calls.push({ method: 'lookAt2D', target, focus, front, influence, turnSpeed });
            return true;
        }
    };
    const sceneObject = new SceneObject().bindEngine({ logic: { _objects: objectAPI } });
    const enemy = { name: 'Enemy', mesh: {} };

    assert.equal(sceneObject.lookAt(enemy, '-Z Axis', 'Y Axis', 0.75, 180, '3D'), true);
    assert.equal(sceneObject.lookAt2D('Enemy', '+X Axis', 0.5, 90), true);
    assert.equal(sceneObject.lookAt(enemy, {
        __kwargtrans__: null,
        rotationAxis: 'Z Axis',
        influence: 0.25,
        turnSpeed: 45
    }), true);
    assert.equal(sceneObject.lookAt2D(enemy, {
        __kwargtrans__: null,
        front: '-X Axis',
        turnSpeed: 120
    }), true);
    assert.deepEqual(calls, [
        {
            method: 'lookAt',
            target: sceneObject,
            focus: enemy,
            front: '-Z Axis',
            rotationAxis: 'Y Axis',
            influence: 0.75,
            turnSpeed: 180,
            mode: '3D'
        },
        {
            method: 'lookAt2D',
            target: sceneObject,
            focus: 'Enemy',
            front: '+X Axis',
            influence: 0.5,
            turnSpeed: 90
        },
        {
            method: 'lookAt',
            target: sceneObject,
            focus: enemy,
            front: '-Z Axis',
            rotationAxis: 'Z Axis',
            influence: 0.25,
            turnSpeed: 45,
            mode: '3D'
        },
        {
            method: 'lookAt2D',
            target: sceneObject,
            focus: enemy,
            front: '-X Axis',
            influence: 1,
            turnSpeed: 120
        }
    ]);
});

test('SceneObject setVisibility exposes includeChildren as a regular parameter', async () => {
    const { SceneObject } = await loadSceneObject();
    const calls = [];
    const objectAPI = {
        setVisibility(target, invisible, includeChildren) {
            calls.push({ target, invisible, includeChildren });
            return true;
        }
    };
    const sceneObject = new SceneObject().bindEngine({ logic: { _objects: objectAPI } });

    assert.equal(sceneObject.setVisibility(false, true), true);
    assert.equal(sceneObject.setVisibility({
        __kwargtrans__: null,
        visible: true,
        includeChildren: true
    }), true);
    assert.deepEqual(calls, [
        { target: sceneObject, invisible: true, includeChildren: true },
        { target: sceneObject, invisible: false, includeChildren: true }
    ]);
});

test('SceneObject exposes spatial queries directly on object instances', async () => {
    const { SceneObject } = await loadSceneObject();
    const calls = [];
    const objectAPI = {
        getAxisVector(target, axisName) {
            calls.push({ method: 'getAxisVector', target, axisName });
            return { x: 0, y: 0, z: 1 };
        },
        getScreenPosition(target) {
            calls.push({ method: 'getScreenPosition', target });
            return { x: 320, y: 180 };
        },
        isOnScreen(target, options) {
            calls.push({ method: 'isOnScreen', target, options });
            return true;
        },
        isMoving(target, threshold, axis) {
            calls.push({ method: 'isMoving', target, threshold, axis });
            return true;
        },
        getDistance(target, other, is2D) {
            calls.push({ method: 'getDistance', target, other, is2D });
            return 4.25;
        },
        getAngleBy(target, other, options) {
            calls.push({ method: 'getAngleBy', target, other, options });
            return 90;
        }
    };
    const sceneObject = new SceneObject().bindEngine({ logic: { _objects: objectAPI } });
    const target = { x: 4, y: 2, z: 1 };

    assert.deepEqual(sceneObject.getAxisVector('+Z Axis'), { x: 0, y: 0, z: 1 });
    assert.deepEqual(sceneObject.getScreenPosition(), { x: 320, y: 180 });
    assert.equal(sceneObject.isOnScreen({ margin: 12 }), true);
    assert.equal(sceneObject.isMoving(0.25, '+X'), true);
    assert.equal(sceneObject.getDistance(target, true), 4.25);
    assert.equal(sceneObject.getAngleBy('Enemy', { front: '+X Axis' }), 90);
    assert.deepEqual(calls, [
        { method: 'getAxisVector', target: sceneObject, axisName: '+Z Axis' },
        { method: 'getScreenPosition', target: sceneObject },
        { method: 'isOnScreen', target: sceneObject, options: { margin: 12 } },
        { method: 'isMoving', target: sceneObject, threshold: 0.25, axis: '+X' },
        { method: 'getDistance', target: sceneObject, other: target, is2D: true },
        { method: 'getAngleBy', target: sceneObject, other: 'Enemy', options: { front: '+X Axis' } }
    ]);
});

test('ObjectAPI getDistance supports objects, vectors, arrays, and 2D distance', async () => {
    const { ObjectAPI } = await loadObjectAPIForLookAtTest();
    const objectAPI = new ObjectAPI({});
    const makeObject = (x, y, z) => ({
        mesh: {
            isObject3D: true,
            getWorldPosition(out) {
                return out.set(x, y, z);
            }
        }
    });
    const origin = makeObject(1, 2, 3);
    const other = makeObject(1, 2, 8);

    assert.equal(objectAPI.getDistance(origin, other), 5);
    assert.equal(objectAPI.getDistance(origin, { x: 4, y: 6, z: 3 }), 5);
    assert.equal(objectAPI.getDistance(origin, { x: 4, y: 100, z: 3 }, true), 3);
    assert.equal(objectAPI.getDistance(origin, [1, 5, 7]), 5);
});

test('ObjectAPI look-at uses direct parameters and dispatches 2D mode', async () => {
    const { ObjectAPI } = await loadObjectAPIForLookAtTest();
    const objectAPI = new ObjectAPI({});
    const enemy = { name: 'Enemy', mesh: {} };

    objectAPI._resolveGameObject = () => enemy;
    objectAPI._getObject3D = () => ({});
    let dispatchedParameters = null;
    objectAPI.faceTarget = (...args) => {
        dispatchedParameters = args;
        return true;
    };
    assert.equal(objectAPI.lookAt(enemy, 'Player', '-Z Axis', 'Y Axis', 0.75, 180, '2D'), true);
    assert.deepEqual(dispatchedParameters, [enemy, 'Player', '-Z Axis', 0.75, 180]);

    let runnerOptions = null;
    objectAPI.faceTarget = ObjectAPI.prototype.faceTarget;
    objectAPI._resolveWorldPositionReference = () => ({ x: 0, y: 0, z: 1 });
    objectAPI._getLogicRunner = () => ({
        _faceTarget2D(_target, _focus, options) {
            runnerOptions = options;
            return true;
        }
    });
    assert.equal(objectAPI.lookAt2D(enemy, 'Player', '+X Axis', 0.25, 120), true);
    assert.equal(runnerOptions.influence, 0.25);
    assert.equal(runnerOptions.turnSpeed, 120);
    assert.equal(runnerOptions.frontAxis, '+X Axis');
});

test('look-at and script-context contracts are explicit in JavaScript and Python stubs', async () => {
    const javascriptStub = await fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8');
    const pythonStub = await fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8');

    for (const source of [javascriptStub, pythonStub]) {
        assert.match(source, /lookAt2D/);
        assert.doesNotMatch(source, /(?:function|def) getSelf/);
        assert.match(source, /getActiveCamera/);
        assert.match(source, /turnSpeed/);
        assert.match(source, /rotationAxis/);
        assert.doesNotMatch(source, /EdgeLookAtOptions/);
    }
    assert.match(javascriptStub, /type EdgeLookAtRotationAxis = 'All Axis' \| 'X Axis' \| 'Y Axis' \| 'Z Axis'/);
    assert.match(javascriptStub, /type EdgeLookAt2DFrontAxis = '\+X Axis' \| '-X Axis' \| '\+Z Axis' \| '-Z Axis'/);
    assert.match(javascriptStub, /setVisibility\(visible\?: boolean, includeChildren\?: boolean\): boolean/);
    assert.doesNotMatch(javascriptStub, /setVisibility\(visible\?: boolean, options\?/);
    assert.match(pythonStub, /EdgeLookAtMode = Literal\["3D", "2D"\]/);
    assert.match(pythonStub, /def lookAt\(self, target: EdgeLookAtTarget, front: EdgeAxisName = \.\.\., rotationAxis: EdgeLookAtRotationAxis = \.\.\., influence: float = \.\.\., turnSpeed: float = \.\.\., mode: EdgeLookAtMode = \.\.\.\) -> bool:/);
    assert.match(pythonStub, /def setVisibility\(self, visible: bool = \.\.\., includeChildren: bool = \.\.\.\) -> bool:/);
    assert.doesNotMatch(pythonStub, /def setVisibility\(self, visible: bool = \.\.\., options:/);
});

test('spatial object shortcuts are explicit in JavaScript and Python stubs', async () => {
    const javascriptStub = await fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8');
    const pythonStub = await fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8');

    assert.match(javascriptStub, /getDistance\(targetOrPosition: EdgeTargetRef \| EdgeVector3, is2D\?: boolean\): number;/);
    assert.match(javascriptStub, /getAngleBy\(target: EdgeTargetRef, options\?: Record<string, any>\): number;/);
    assert.match(javascriptStub, /getScreenPosition\(\): EdgeVector2 \| null;/);
    assert.match(pythonStub, /def getDistance\(self, targetOrPosition: Union\[EdgeTargetRef, EdgeVector3\], is2D: bool = \.\.\.\) -> float:/);
    assert.match(pythonStub, /def getAngleBy\(self, target: EdgeTargetRef, options: Optional\[EdgeOptions\] = \.\.\.\) -> float:/);
    assert.match(pythonStub, /def getScreenPosition\(self\) -> Optional\[EdgeVector2\]:/);
});

test('LogicAPI does not expose object mutators at top level', async () => {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/api/LogicAPI.js'), 'utf8');
    const forbiddenMethods = [
        'move',
        'setVisibility',
        'playAction',
        'applyImpulse',
        'setVelocity',
        'getBone',
        'setMaterial'
    ];

    forbiddenMethods.forEach((methodName) => {
        assert.doesNotMatch(source, new RegExp(`^\\s{4}${methodName}\\(`, 'm'));
    });
});

test('tag queries include runtime-invisible objects', async () => {
    const { SceneQueryService } = await loadSceneQueryService();
    const visible = { name: 'Visible', tags: ['target'], invisible: false };
    const hidden = { name: 'Hidden', tags: ['censor'], invisible: true };
    const service = new SceneQueryService({ gameObjects: [visible, hidden] });

    assert.equal(service.getObjectByTag('censor'), hidden);
    assert.deepEqual(service.getObjectsByTag('censor'), [hidden]);
});

test('Bone API exposes transforms, hierarchy, dimensions, and attachments', async () => {
    const boneSource = await fs.readFile(path.join(REPO_ROOT, 'engine/core/BoneObject.js'), 'utf8');
    const objectSource = await fs.readFile(path.join(REPO_ROOT, 'engine/core/api/ObjectAPI.js'), 'utf8');
    const pythonStub = await fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8');

    const boneMethods = [
        'getLocalPosition',
        'setWorldPosition',
        'getLocalRotation',
        'setWorldRotation',
        'getLocalScale',
        'setWorldScale',
        'getLength',
        'setLength',
        'getRootPosition',
        'setHeadPosition',
        'getParentBone',
        'getChildBones',
        'getAttachedObjects',
        'attachObject',
        'detachObject',
        'getBindMatrix',
        'resetPose'
    ];
    boneMethods.forEach((methodName) => {
        assert.match(boneSource, new RegExp(`^\\s{4}${methodName}\\(`, 'm'));
    });

    const objectMethods = ['getBone', 'getBoneByIndex', 'getBones', 'getRootBones', 'getBoneCount', 'hasBone', 'resetBonePose'];
    objectMethods.forEach((methodName) => {
        assert.match(objectSource, new RegExp(`^\\s{4}${methodName}\\(`, 'm'));
    });

    assert.match(pythonStub, /^class EdgeBone\(Protocol\):/m);
    assert.match(pythonStub, /^\s{4}def getBone\(self, name: str\) -> Optional\[EdgeBone\]:/m);
    assert.match(pythonStub, /^\s{4}def setWorldRotation\(/m);
    assert.match(pythonStub, /^\s{4}def getAttachedObjects\(/m);
});
