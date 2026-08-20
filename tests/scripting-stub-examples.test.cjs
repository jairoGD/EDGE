const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('JavaScript and Python scripting stubs use safe playSound examples', async () => {
    const [javascriptStub, pythonStub] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8')
    ]);

    assert.match(javascriptStub, /logic\.playSound\('ambience\/wind\.mp3'/);
    assert.match(pythonStub, /logic\.playSound\("ambience\/wind\.mp3"/);
    assert.doesNotMatch(javascriptStub, /fellatio1\.mp3/);
    assert.doesNotMatch(pythonStub, /fellatio1\.mp3/);
});

test('Common scripting APIs include autocomplete examples in both stubs', async () => {
    const [javascriptStub, pythonStub] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8')
    ]);

    assert.match(javascriptStub, /@example\s+\* const player = logic\.getObjectByTag/);
    assert.match(javascriptStub, /@example\s+\* self\.playAction/);
    assert.match(javascriptStub, /Assign directly: `mesh\.visible = false`/);
    assert.match(javascriptStub, /@example\s+\* if \(gui\.widgetClicked/);
    assert.match(pythonStub, /Example: ``player = logic\.getObjectByTag/);
    assert.match(pythonStub, /Example: ``self\.playAction/);
    assert.match(pythonStub, /Example: ``self\.meshes\["Helmet"\]\.visible = False``/);
    assert.match(pythonStub, /Example: ``if gui\.widgetClicked/);
});
