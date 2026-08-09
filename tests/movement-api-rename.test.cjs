const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '..');

async function read(relativePath) {
    return fs.readFile(path.join(REPO_ROOT, relativePath), 'utf8');
}

test('direct movement API is exposed as applyMovement', async () => {
    const [sceneObject, objectAPI, jsStub, pythonStub] = await Promise.all([
        read('engine/core/SceneObject.js'),
        read('engine/core/api/ObjectAPI.js'),
        read('Documentation/types/edge.d.ts'),
        read('Documentation/types/edge.pyi')
    ]);

    assert.match(sceneObject, /applyMovement\(x, y, z, isGlobal = true\)/);
    assert.doesNotMatch(sceneObject, /\n\s*move\(x, y, z, isGlobal = true\)/);
    assert.match(objectAPI, /applyMovement\(targetReference, x, y, z, isGlobal = true\)/);
    assert.match(jsStub, /applyMovement\(x: number, y: number, z: number, isGlobal\?: boolean\): boolean/);
    assert.match(pythonStub, /def applyMovement\(self, x: float, y: float, z: float, isGlobal: bool = \.\.\.\) -> bool/);
});

test('Apply Movement logic node uses the renamed runtime method', async () => {
    const [registry, service, runner] = await Promise.all([
        read('engine/editor/logic/NodeRegistry.js'),
        read('engine/core/services/MovementNodeExecutionService.js'),
        read('engine/core/LogicRunner.js')
    ]);

    assert.match(registry, /title: 'APPLY MOVEMENT'/);
    assert.doesNotMatch(registry, /title: 'TRANSLATE'/);
    assert.match(service, /_objects\.applyMovement\(/);
    assert.match(runner, /logic\._objects\.applyMovement\(/);
});
