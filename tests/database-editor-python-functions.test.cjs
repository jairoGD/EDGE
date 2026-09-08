const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('Database Func fields accept JavaScript and Python scripts', async () => {
    const {
        DATABASE_FUNCTION_SCRIPT_EXTENSIONS,
        isSupportedDatabaseFunctionScriptPath
    } = await loadEsmModuleFromRepo('engine/editor/ui/DatabaseEditorPanel.js');

    assert.deepEqual([...DATABASE_FUNCTION_SCRIPT_EXTENSIONS], ['.js', '.mjs', '.cjs', '.py']);
    assert.equal(isSupportedDatabaseFunctionScriptPath('scripts/item_actions.py'), true);
    assert.equal(isSupportedDatabaseFunctionScriptPath('scripts/itemActions.js'), true);
    assert.equal(isSupportedDatabaseFunctionScriptPath('scripts/itemActions.txt'), false);
});

test('Database Func fields list top-level Python functions', async () => {
    const { extractDatabaseScriptFunctionNames } = await loadEsmModuleFromRepo(
        'engine/editor/ui/DatabaseEditorPanel.js'
    );

    assert.deepEqual(extractDatabaseScriptFunctionNames(`
def consume_item(item_id):
    pass

async def equip_item(item_id):
    pass

class Internal:
    def hidden_method(self):
        pass
`, 'scripts/item_actions.py'), ['consume_item', 'equip_item']);
});

test('Database Func fields keep listing top-level JavaScript functions', async () => {
    const { extractDatabaseScriptFunctionNames } = await loadEsmModuleFromRepo(
        'engine/editor/ui/DatabaseEditorPanel.js'
    );

    assert.deepEqual(extractDatabaseScriptFunctionNames(`
function consumeItem(itemId) {}
const equipItem = (itemId) => {};

class Internal {
    hiddenMethod() {}
}
`, 'scripts/itemActions.js'), ['consumeItem', 'equipItem']);
});
