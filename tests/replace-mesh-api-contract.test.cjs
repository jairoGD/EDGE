const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('replaceMesh exposes positional parameters in runtime, stubs, and documentation', async () => {
    const read = (relativePath) => fs.readFile(path.join(REPO_ROOT, relativePath), 'utf8');
    const [objectApi, sceneObject, typeScriptStub, pythonStub, docs] = await Promise.all([
        read('engine/core/api/ObjectAPI.js'),
        read('engine/core/SceneObject.js'),
        read('Documentation/types/edge.d.ts'),
        read('Documentation/types/edge.pyi'),
        read('Documentation/site/docs/scripting/api-gameobject.md')
    ]);

    assert.match(objectApi, /replaceMesh\(targetReference, srcModelRef, srcMeshName, targetMeshName, targetModelRef = ''\)/);
    assert.match(sceneObject, /replaceMesh\(srcModelRef, srcMeshName, targetMeshName, targetModelRef = ''\)/);
    assert.doesNotMatch(objectApi, /replaceMesh\([^\n]*options/);
    assert.doesNotMatch(sceneObject, /replaceMesh\([^\n]*options/);

    assert.match(typeScriptStub, /replaceMesh\(srcModelRef: string, srcMeshName: string, targetMeshName: string, targetModelRef\?: string\)/);
    assert.match(typeScriptStub, /replaceMesh\(target: EdgeTargetRef, srcModelRef: string, srcMeshName: string, targetMeshName: string, targetModelRef\?: string\)/);
    assert.match(pythonStub, /def replaceMesh\(self, srcModelRef: str, srcMeshName: str, targetMeshName: str, targetModelRef: str = \.\.\.\)/);
    assert.match(pythonStub, /def replaceMesh\(self, target: EdgeTargetRef, srcModelRef: str, srcMeshName: str, targetMeshName: str, targetModelRef: str = \.\.\.\)/);
    assert.doesNotMatch(typeScriptStub, /replaceMesh\([^\n]*options/);
    assert.doesNotMatch(pythonStub, /replaceMesh\([^\n]*options/);

    assert.match(docs, /self\.replaceMesh\(srcModelRef, srcMeshName, targetMeshName, targetModelRef = ""\)/);
    assert.match(docs, /Child mesh counts must match|must contain exactly\s+the same number of meshes/i);
    assert.doesNotMatch(docs, /replaceMesh\([^\n]*options/);
});
