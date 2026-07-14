const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

async function loadSceneObject() {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/SceneObject.js'), 'utf8');
    return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(source)}`);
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
