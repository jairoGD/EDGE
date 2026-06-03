const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('GUI widget variables are normalized, unique, and safely cloned', async () => {
    const { createWidget, normalizeWidgetVariables, sanitizeWidget } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    const sourceArray = [{ id: 'potion', qty: 2 }];
    const sourceObject = { label: 'Potion' };

    const normalized = normalizeWidgetVariables([
        { name: 'count', type: 'Int', value: 3.8, saveEnabled: true },
        { name: 'count', type: 'String', value: 25, debugEnabled: true },
        { name: '2 bad-name', type: 'bool', value: 'true' },
        { name: 'items', type: 'Array', value: sourceArray },
        { name: 'meta', type: 'Object', value: sourceObject },
        { name: 'pos', type: 'Vector3', value: { x: '8', y: null, z: 2.4 } },
        { name: 'prefab', type: 'Prefab', value: '/prefabs/Item.prefab' }
    ]);

    assert.deepEqual(normalized.map((variable) => variable.name), [
        'count',
        'count_1',
        'badname',
        'items',
        'meta',
        'pos',
        'prefab'
    ]);
    assert.equal(normalized[0].value, 3);
    assert.equal(normalized[1].value, '25');
    assert.equal(normalized[2].value, true);
    assert.deepEqual(normalized[5].value, { x: 8, y: 0, z: 2.4 });
    assert.equal(normalized[6].value, 'prefabs/Item.prefab');

    sourceArray[0].qty = 99;
    sourceObject.label = 'Changed';
    assert.equal(normalized[3].value[0].qty, 2);
    assert.equal(normalized[4].value.label, 'Potion');

    const widget = createWidget('panel', { vars: normalized });
    assert.deepEqual(widget.vars, normalized);
    assert.deepEqual(createWidget('button').vars, []);

    const sanitized = sanitizeWidget({ type: 'label', vars: [{ name: '', type: 'unknown', value: '4' }] });
    assert.deepEqual(sanitized.vars, [{ name: 'var', type: 'Float', value: 4, saveEnabled: false, debugEnabled: false }]);
});
