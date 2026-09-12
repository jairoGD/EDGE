const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('schema-aware database documents keep Format metadata while runtime reads only items', async () => {
    const {
        extractDatabaseItems,
        parseDatabaseDocument,
        serializeDatabaseDocument
    } = await loadEsmModuleFromRepo('engine/shared/DatabaseDocument.js');

    const schema = [{
        name: 'status',
        type: 'Format',
        format: 'others/item_status.db',
        formatSchema: [
            { name: 'str', type: 'Int' },
            { name: 'vit', type: 'Int' }
        ]
    }];
    const items = [{ id: 0, name: 'Sword', status: { str: 5, vit: 2 } }];
    const serialized = serializeDatabaseDocument(items, schema);
    const document = parseDatabaseDocument(serialized);

    assert.equal(document.legacy, false);
    assert.deepEqual(document.schema, schema);
    assert.deepEqual(document.items, items);
    assert.deepEqual(extractDatabaseItems(serialized), items);
});

test('legacy array-only databases remain readable', async () => {
    const { parseDatabaseDocument } = await loadEsmModuleFromRepo('engine/shared/DatabaseDocument.js');
    const items = [{ id: 0, name: 'Potion', hp: 25 }];
    const document = parseDatabaseDocument(JSON.stringify(items));

    assert.equal(document.legacy, true);
    assert.deepEqual(document.schema, []);
    assert.deepEqual(document.items, items);
});

test('Format fields create and normalize direct nested values from the selected database schema', async () => {
    const {
        DATABASE_EDITOR_FIELD_TYPES,
        createDefaultDatabaseFieldValue,
        normalizeDatabaseFieldValue,
        normalizeDatabaseSchema
    } = await loadEsmModuleFromRepo('engine/editor/ui/DatabaseEditorPanel.js');

    assert.equal(DATABASE_EDITOR_FIELD_TYPES.includes('Format'), true);
    const [field] = normalizeDatabaseSchema([{
        name: 'status',
        type: 'Format',
        database: 'others/item_status.db',
        formatSchema: [
            { name: 'str', type: 'Int' },
            { name: 'vit', type: 'Int' },
            { name: 'enabled', type: 'Boolean' }
        ]
    }]);

    assert.equal(field.format, 'others/item_status.db');
    assert.deepEqual(createDefaultDatabaseFieldValue(field), { str: 0, vit: 0, enabled: false });
    assert.deepEqual(
        normalizeDatabaseFieldValue({ str: '7', enabled: 'true', unused: 99 }, field),
        { str: 7, vit: 0, enabled: true }
    );
});

test('field fallbacks are typed and Format fallbacks inherit defaults from their nested schema', async () => {
    const {
        createDefaultDatabaseFieldValue,
        normalizeDatabaseSchema
    } = await loadEsmModuleFromRepo('engine/editor/ui/DatabaseEditorPanel.js');

    const [amountField, statusField] = normalizeDatabaseSchema([
        { name: 'amount', type: 'Int', fallback: '12' },
        {
            name: 'status',
            type: 'Format',
            format: 'others/item_status.db',
            fallback: { str: '5' },
            formatSchema: [
                { name: 'str', type: 'Int', fallback: 1 },
                { name: 'vit', type: 'Int', fallback: 2 }
            ]
        }
    ]);

    assert.equal(amountField.fallback, 12);
    assert.equal(createDefaultDatabaseFieldValue(amountField), 12);
    assert.deepEqual(statusField.fallback, { str: 5, vit: 2 });
    assert.deepEqual(createDefaultDatabaseFieldValue(statusField), { str: 5, vit: 2 });
});

test('Database Editor documentation covers field types, Format behavior, and Python mutation semantics', async () => {
    const [docs, config, pythonStub, javascriptStub] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/editor/database-editor.md'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/.vitepress/config.mjs'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8')
    ]);

    assert.match(config, /Database Editor'.*\/editor\/database-editor/);
    assert.match(docs, /## Supported Field Types/);
    assert.match(docs, /## Format Fields/);
    assert.match(docs, /## `Database` Versus `Format`/);
    assert.match(docs, /sword\["status"\]\["str"\]/);
    assert.match(docs, /do not rewrite the `\.db` asset on disk/);
    assert.match(pythonStub, /``Format`` fields are nested dictionaries/);
    assert.match(javascriptStub, /Format fields are nested objects/);
});
