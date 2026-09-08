const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '..');

test('loadDatabase forwards a relative database path and positional forceReload', async () => {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/api/LogicAPI.js'), 'utf8');
    const match = source.match(/    loadDatabase\(databasePath, forceReload = false\) \{[\s\S]*?\n    \}\n\n    \/\*\*/);
    assert.ok(match, 'loadDatabase implementation must remain available');
    const method = match[0].replace(/\n\n    \/\*\*[\s\S]*$/, '');
    const LogicAPI = new Function(`return class LogicAPI {\nconstructor(engine) { this.engine = engine; }\n_preparePythonVariableValue(value) { return value; }\n${method}\n}`)();
    const calls = [];
    const expected = [{ id: 1, name: 'Potion' }];
    const engine = {
        input: {},
        requestDatabaseAsset(databasePath, options) {
            calls.push({ databasePath, options });
            return Promise.resolve(expected);
        }
    };
    const logic = new LogicAPI(engine);

    assert.deepEqual(await logic.loadDatabase('items/item_db'), expected);
    assert.deepEqual(await logic.loadDatabase('item_db', true), expected);
    assert.deepEqual(calls, [
        { databasePath: 'items/item_db', options: { forceReload: false } },
        { databasePath: 'item_db', options: { forceReload: true } }
    ]);
});

test('loadPrefab preloads a relative prefab path with positional forceReload', async () => {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/api/LogicAPI.js'), 'utf8');
    const match = source.match(/    loadPrefab\(prefabPath, forceReload = false\) \{[\s\S]*?\n    \}\n\n    \/\*\*/);
    assert.ok(match, 'loadPrefab implementation must remain available');
    const method = match[0].replace(/\n\n    \/\*\*[\s\S]*$/, '');
    const LogicAPI = new Function(`return class LogicAPI {\nconstructor(engine) { this.engine = engine; }\n${method}\n}`)();
    const calls = [];
    const engine = {
        ensurePrefabRuntimeReady(prefabPath, options) {
            calls.push({ prefabPath, options });
            return Promise.resolve({ objects: [] });
        }
    };
    const logic = new LogicAPI(engine);

    assert.equal(await logic.loadPrefab('physical_item'), true);
    assert.equal(await logic.loadPrefab('items/chest', true), true);
    assert.deepEqual(calls, [
        { prefabPath: 'physical_item', options: { forceReload: false } },
        { prefabPath: 'items/chest', options: { forceReload: true } }
    ]);
});

test('category asset paths accept category-relative files and subfolders', async () => {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8');
    const match = source.match(/    _normalizeCategoryAssetPath\(assetRef, folderName, extension = ''\) \{[\s\S]*?\n    \}\n\n    normalizePrefabAssetPath/);
    assert.ok(match, 'category path normalizer must remain available');

    const body = match[0].replace(/\n\n    normalizePrefabAssetPath[\s\S]*$/, '');
    const factory = new Function(`return class TestEngine {${body}\n}`);
    const engine = new (factory())();

    assert.equal(engine._normalizeCategoryAssetPath('item_db', 'others', '.db'), 'others/item_db.db');
    assert.equal(engine._normalizeCategoryAssetPath('items/weapons', 'others', '.db'), 'others/items/weapons.db');
    assert.equal(engine._normalizeCategoryAssetPath('/others/items.db', 'others', '.db'), 'others/items.db');
    assert.equal(engine._normalizeCategoryAssetPath('equipment/sword', 'prefabs', '.prefab'), 'prefabs/equipment/sword.prefab');
    assert.equal(engine._normalizeCategoryAssetPath('items_icon/potion.png', 'textures'), 'textures/items_icon/potion.png');
    assert.equal(engine._normalizeCategoryAssetPath('data:image/png;base64,abc', 'textures'), 'data:image/png;base64,abc');
    assert.equal(engine._normalizeCategoryAssetPath('../outside', 'others', '.db'), '');
});

test('database API is documented in JavaScript and Python stubs', async () => {
    const [tsStub, pyStub, docs] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/scripting/api-system.md'), 'utf8')
    ]);

    assert.match(tsStub, /loadDatabase\(databasePath: string, forceReload\?: boolean\): Promise<Record<string, any>\[]>/);
    assert.match(pyStub, /def loadDatabase\(self, databasePath: str, forceReload: bool = \.\.\.\) -> Awaitable\[List\[Dict\[str, Any\]\]\]/);
    assert.match(docs, /await logic\.loadDatabase\("item_db"\)/);
    assert.match(tsStub, /loadPrefab\(prefabPath: string, forceReload\?: boolean\): Promise<boolean>/);
    assert.match(pyStub, /def loadPrefab\(self, prefabPath: str, forceReload: bool = \.\.\.\) -> Awaitable\[bool\]/);
    assert.match(docs, /await logic\.loadPrefab\("physical_item"\)/);
});
