const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('Editor console keeps the error cause while removing JavaScript stack frames', async () => {
    const { conciseEditorConsoleText } = await loadEsmModuleFromRepo('engine/editor/ui/EditorConsoleFormatting.js');
    const message = 'Asset not found: actions/Run.anmtr\n    at AnimatorRuntime.prepare (http://127.0.0.1:8080/engine/core/AnimatorRuntime.js:42:5)';
    assert.equal(conciseEditorConsoleText(message), 'Asset not found: actions/Run.anmtr');
    assert.equal(conciseEditorConsoleText('First detail\nSecond detail'), 'First detail | Second detail');
    assert.equal(conciseEditorConsoleText('A'.repeat(700)).length, 600);
});
