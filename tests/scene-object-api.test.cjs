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
        }
    };
    const sceneObject = new SceneObject().bindEngine({ logic: { _objects: objectAPI } });

    assert.equal(sceneObject.setVisibility(false, { includeChildren: true }), true);
    assert.equal(sceneObject.setVelocity(1, 2, 3, false), true);
    assert.equal(calls[0].target, sceneObject);
    assert.equal(calls[0].invisible, true);
    assert.deepEqual(calls[0].options, { includeChildren: true });
    assert.deepEqual(calls[1], { target: sceneObject, x: 1, y: 2, z: 3, isGlobal: false });
});

test('LogicAPI does not expose object mutators at top level', async () => {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/api/LogicAPI.js'), 'utf8');
    const forbiddenMethods = [
        'move',
        'setVisibility',
        'playAction',
        'applyImpulse',
        'setVelocity'
    ];

    forbiddenMethods.forEach((methodName) => {
        assert.doesNotMatch(source, new RegExp(`^\\s{4}${methodName}\\(`, 'm'));
    });
});
