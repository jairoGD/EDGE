const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('GLB model import preserves source normals when they are available', async () => {
    const { ensureImportedGeometryNormals } = await loadEsmModuleFromRepo(
        'engine/editor/project/ImportedGeometryNormals.js'
    );
    let computeCalls = 0;
    const sourceNormals = { count: 3 };
    const geometry = {
        getAttribute(name) {
            return name === 'normal' ? sourceNormals : null;
        },
        computeVertexNormals() {
            computeCalls += 1;
        }
    };

    assert.equal(ensureImportedGeometryNormals(geometry), false);
    assert.equal(computeCalls, 0);
    assert.equal(geometry.getAttribute('normal'), sourceNormals);
});

test('GLB model import generates normals only when the source has none', async () => {
    const { ensureImportedGeometryNormals } = await loadEsmModuleFromRepo(
        'engine/editor/project/ImportedGeometryNormals.js'
    );
    let computeCalls = 0;
    const geometry = {
        getAttribute() {
            return null;
        },
        computeVertexNormals() {
            computeCalls += 1;
        }
    };

    assert.equal(ensureImportedGeometryNormals(geometry), true);
    assert.equal(computeCalls, 1);
});
