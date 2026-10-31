const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('physics debug edges remove repeated terrain triangle edges in either direction', async () => {
    const { removeDuplicateDebugEdges } = await loadEsmModuleFromRepo('engine/core/physics/DebugLineEdges.js');
    const vertices = new Float32Array([
        0, 0, 0, 1, 0, 0,
        1, 0, 0, 0, 1, 0,
        0, 1, 0, 0, 0, 0,
        0, 1, 0, 1, 0, 0, // Reversed shared edge.
        1, 0, 0, 1, 1, 0,
        1, 1, 0, 0, 1, 0
    ]);
    const colors = new Float32Array(12 * 4);
    colors.fill(1);
    const result = removeDuplicateDebugEdges(vertices, colors);
    assert.equal(result.vertexCount, 10);
    assert.equal(result.positions.length, 30);
    assert.equal(result.colors.length, 30);
});

test('physics debug edges preserve overlapping lines with different colors', async () => {
    const { removeDuplicateDebugEdges } = await loadEsmModuleFromRepo('engine/core/physics/DebugLineEdges.js');
    const vertices = new Float32Array([0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0]);
    const colors = new Float32Array([1, 0, 0, 1, 1, 0, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1]);
    const result = removeDuplicateDebugEdges(vertices, colors);
    assert.equal(result.vertexCount, 4);
    assert.deepEqual(Array.from(result.colors), [1, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0]);
});
