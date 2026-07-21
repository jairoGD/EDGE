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
const THREE = {};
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
        setVisibility(target, invisible, options) {
            calls.push({ target, invisible, options });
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

    assert.equal(sceneObject.setVisibility(false, { includeChildren: true }), true);
    assert.equal(sceneObject.setVelocity(1, 2, 3, false), true);
    assert.deepEqual(sceneObject.getBone('Head'), { name: 'Head' });
    assert.deepEqual(sceneObject.getBones(), [{ name: 'Root' }, { name: 'Head' }]);
    assert.equal(sceneObject.resetBonePose(), true);
    assert.equal(calls[0].target, sceneObject);
    assert.equal(calls[0].invisible, true);
    assert.deepEqual(calls[0].options, { includeChildren: true });
    assert.deepEqual(calls[1], { target: sceneObject, x: 1, y: 2, z: 3, isGlobal: false });
    assert.deepEqual(calls[2], { target: sceneObject, name: 'Head' });
    assert.deepEqual(calls[3], { target: sceneObject, recursive: true });
    assert.deepEqual(calls[4], { target: sceneObject });
});

test('SceneObject look-at helpers accept a direct focus and preserve options', async () => {
    const { SceneObject } = await loadSceneObject();
    const calls = [];
    const objectAPI = {
        lookAt(target, focus, options) {
            calls.push({ method: 'lookAt', target, focus, options });
            return true;
        },
        lookAt2D(target, focus, options) {
            calls.push({ method: 'lookAt2D', target, focus, options });
            return true;
        }
    };
    const sceneObject = new SceneObject().bindEngine({ logic: { _objects: objectAPI } });
    const enemy = { name: 'Enemy', mesh: {} };

    assert.equal(sceneObject.lookAt(enemy, { front: '-Z Axis', turnSpeed: 180 }), true);
    assert.equal(sceneObject.lookAt2D('Enemy', { front: '+X Axis', influence: 0.5 }), true);
    assert.equal(sceneObject.faceTarget({ x: 4, y: 0, z: 2 }), true);
    assert.deepEqual(calls, [
        {
            method: 'lookAt',
            target: sceneObject,
            focus: enemy,
            options: { front: '-Z Axis', turnSpeed: 180 }
        },
        {
            method: 'lookAt2D',
            target: sceneObject,
            focus: 'Enemy',
            options: { front: '+X Axis', influence: 0.5 }
        },
        {
            method: 'lookAt2D',
            target: sceneObject,
            focus: { x: 4, y: 0, z: 2 },
            options: {}
        }
    ]);
});

test('ObjectAPI normalizes look-at targets, aliases, and 2D mode', async () => {
    const { ObjectAPI } = await loadObjectAPIForLookAtTest();
    const objectAPI = new ObjectAPI({});
    const enemy = { name: 'Enemy', mesh: {} };

    assert.deepEqual(objectAPI._normalizeLookAtOptions(enemy, {
        frontAxis: '+X Axis',
        rotationAxis: 'Y Axis',
        speed: 90
    }), {
        atObject: enemy,
        frontAxis: '+X Axis',
        rotationAxis: 'Y Axis',
        speed: 90,
        front: '+X Axis',
        rotAxis: 'Y Axis',
        turnSpeed: 90
    });
    assert.deepEqual(objectAPI._normalizeLookAtOptions({ x: 1, y: 2, z: 3 }), {
        position: { x: 1, y: 2, z: 3 }
    });
    assert.deepEqual(objectAPI._normalizeLookAtOptions({
        target: 'Enemy',
        influence: 0.75
    }), {
        target: 'Enemy',
        influence: 0.75
    });

    objectAPI._resolveGameObject = () => enemy;
    objectAPI._getObject3D = () => ({});
    let dispatchedOptions = null;
    objectAPI.faceTarget = (_target, options) => {
        dispatchedOptions = options;
        return true;
    };
    assert.equal(objectAPI.lookAt(enemy, 'Player', { mode: '2D', front: '-Z Axis' }), true);
    assert.equal(dispatchedOptions.atObject, 'Player');
    assert.equal(dispatchedOptions.mode, '2D');

    let runnerOptions = null;
    objectAPI.faceTarget = ObjectAPI.prototype.faceTarget;
    objectAPI._resolveFocusPosition = () => ({ x: 0, y: 0, z: 1 });
    objectAPI._getLogicRunner = () => ({
        _faceTarget2D(_target, _focus, options) {
            runnerOptions = options;
            return true;
        }
    });
    assert.equal(objectAPI.lookAt2D(enemy, 'Player', { weight: 0.25 }), true);
    assert.equal(runnerOptions.influence, 0.25);
});

test('look-at and script-context contracts are explicit in JavaScript and Python stubs', async () => {
    const javascriptStub = await fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8');
    const pythonStub = await fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8');

    for (const source of [javascriptStub, pythonStub]) {
        assert.match(source, /lookAt2D/);
        assert.match(source, /getSelf/);
        assert.match(source, /getActiveCamera/);
        assert.match(source, /turnSpeed/);
        assert.match(source, /rotationAxis/);
    }
    assert.match(javascriptStub, /type EdgeLookAtRotationAxis = 'All Axis' \| 'X Axis' \| 'Y Axis' \| 'Z Axis'/);
    assert.match(javascriptStub, /type EdgeLookAt2DFrontAxis = '\+X Axis' \| '-X Axis' \| '\+Z Axis' \| '-Z Axis'/);
    assert.match(pythonStub, /EdgeLookAtMode = Literal\["3D", "2D"\]/);
    assert.match(pythonStub, /class EdgeLookAt2DOptions\(TypedDict, total=False\):/);
});

test('LogicAPI does not expose object mutators at top level', async () => {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/api/LogicAPI.js'), 'utf8');
    const forbiddenMethods = [
        'move',
        'setVisibility',
        'playAction',
        'applyImpulse',
        'setVelocity',
        'getBone'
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
