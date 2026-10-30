const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('Animator edit history restores states, transitions, and redo branches', async () => {
    const { AnimatorEditHistory } = await loadEsmModuleFromRepo('engine/editor/animation/AnimatorEditHistory.js');
    const document = { layers: [{ states: [], transitions: [] }] };
    const history = new AnimatorEditHistory(document);
    document.layers[0].states.push({ id: 'idle' });
    history.record(document);
    document.layers[0].transitions.push({ id: 'go' });
    history.record(document);
    assert.deepEqual(history.undo().layers[0].transitions, []);
    assert.deepEqual(history.undo().layers[0].states, []);
    assert.deepEqual(history.redo().layers[0].states, [{ id: 'idle' }]);
    history.record({ layers: [{ states: [{ id: 'run' }], transitions: [] }] });
    assert.equal(history.canRedo, false);
});
