const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('Mesh API exposes inspection and isolated vertex editing contracts', async () => {
    const [objectApiSource, logicApiSource, sceneObjectSource, engineSource, javascriptStub, pythonStub, docsSource] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/core/api/ObjectAPI.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/api/LogicAPI.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/SceneObject.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/scripting/api-gameobject.md'), 'utf8')
    ]);

    ['getMeshes', 'getMesh', 'getMeshNames', 'getMeshVertices', 'getMeshIndices', 'setMeshVisible', 'setMeshVertex', 'setMeshVertices'].forEach((methodName) => {
        assert.match(objectApiSource, new RegExp(`^\\s{4}${methodName}\\(`, 'm'));
        assert.match(sceneObjectSource, new RegExp(`^\\s{4}${methodName}\\(`, 'm'));
    });
    ['getMeshes', 'getMesh', 'getMeshNames', 'getMeshVertices', 'getMeshIndices'].forEach((methodName) => {
        assert.match(logicApiSource, new RegExp(`^\\s{4}${methodName}\\(`, 'm'));
    });

    assert.match(objectApiSource, /node\.geometry = node\.geometry\.clone\(\)/);
    assert.match(objectApiSource, /worldToLocal/);
    assert.match(objectApiSource, /__edgeRuntimeMeshVisible/);
    assert.match(engineSource, /node\.userData\?\.__edgeRuntimeMeshVisible !== false/);
    assert.match(javascriptStub, /interface EdgeMeshInfo/);
    assert.match(javascriptStub, /type EdgeMeshSpace = 'local' \| 'world'/);
    assert.match(javascriptStub, /exact `name` or `uuid` returned by `getMeshes\(\)`/);
    assert.match(pythonStub, /class EdgeMeshInfo\(TypedDict\):/);
    assert.match(pythonStub, /EdgeMeshSpace = Literal\["local", "world"\]/);
    assert.match(pythonStub, /exact EdgeMeshInfo name or uuid returned by getMeshes\(\)\/getMeshNames\(\)/);
    assert.match(docsSource, /hero\.getMeshes\(\)/);
    assert.match(docsSource, /hero\.setMeshVertex\('Body', 0/);
});
