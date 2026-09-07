const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('Dialogue Editor accepts JavaScript and Python function scripts', async () => {
    const {
        DIALOGUE_SCRIPT_EXTENSIONS,
        isSupportedDialogueScriptPath
    } = await loadEsmModuleFromRepo('engine/editor/ui/DialogueEditorPanel.js');

    assert.deepEqual([...DIALOGUE_SCRIPT_EXTENSIONS], ['.js', '.mjs', '.cjs', '.py']);
    assert.equal(isSupportedDialogueScriptPath('scripts/dialogue.py'), true);
    assert.equal(isSupportedDialogueScriptPath('scripts/dialogue.js'), true);
    assert.equal(isSupportedDialogueScriptPath('scripts/dialogue.txt'), false);
});

test('Dialogue Editor lists top-level Python functions for Call Function', async () => {
    const { extractDialogueScriptFunctionNames } = await loadEsmModuleFromRepo(
        'engine/editor/ui/DialogueEditorPanel.js'
    );

    assert.deepEqual(extractDialogueScriptFunctionNames(`
def show_shop():
    pass

async def finish_dialogue():
    pass

class Internal:
    def hidden_method(self):
        pass
`, 'scripts/dialogue_events.py'), ['finish_dialogue', 'show_shop']);
});
