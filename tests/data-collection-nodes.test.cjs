const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function createRuntime() {
    return {
        followed: [],
        resolveData(node, fieldId) {
            return node && node.data ? node.data[fieldId] : undefined;
        },
        followExec(portId) {
            this.followed.push(portId);
        },
        toComparableNumber(value) {
            const numberValue = Number(value);
            return Number.isFinite(numberValue) ? numberValue : null;
        },
        toComparableString(value) {
            return value == null ? '' : String(value);
        }
    };
}

test('Data collection nodes find, safely read, upsert, and increment dictionaries', async () => {
    const { DataNodeExecutionService } = await loadEsmModuleFromRepo('engine/core/services/DataNodeExecutionService.js');
    const { FlowNodeExecutionService } = await loadEsmModuleFromRepo('engine/core/services/FlowNodeExecutionService.js');
    const dataService = new DataNodeExecutionService(null);
    const flowService = new FlowNodeExecutionService(null);

    const list = [
        { id: 'apple', qty: 2 },
        { id: 'potion', qty: 1 }
    ];

    const findNode = { type: 'EDGE-array-find-by-key', data: { array: list, key: 'id', value: 'apple' } };
    dataService.handleNode(findNode, createRuntime());
    assert.equal(findNode.data.found, true);
    assert.equal(findNode.data.index, 0);
    assert.equal(findNode.data.item, list[0]);

    const safeMissNode = { type: 'EDGE-array-get-safe', data: { array: list, index: 99 } };
    dataService.handleNode(safeMissNode, createRuntime());
    assert.equal(safeMissNode.data.found, false);
    assert.equal(safeMissNode.data.index, -1);
    assert.equal(safeMissNode.data.item, undefined);

    const incrementNode = { type: 'EDGE-dict-increment', data: { dict: list[0], key: 'qty', amount: 3 } };
    const incrementRuntime = createRuntime();
    flowService.handleNode(incrementNode, incrementRuntime);
    assert.equal(list[0].qty, 5);
    assert.equal(incrementNode.data.value, 5);
    assert.deepEqual(incrementRuntime.followed, ['execOut']);

    const upsertExistingNode = {
        type: 'EDGE-array-upsert-by-key',
        data: { array: list, key: 'id', value: 'potion', item: { id: 'potion', qty: 4, icon: 'potion.png' }, merge: true }
    };
    flowService.handleNode(upsertExistingNode, createRuntime());
    assert.equal(upsertExistingNode.data.found, true);
    assert.equal(upsertExistingNode.data.created, false);
    assert.equal(list.length, 2);
    assert.deepEqual(list[1], { id: 'potion', qty: 4, icon: 'potion.png' });

    const upsertNewNode = {
        type: 'EDGE-array-upsert-by-key',
        data: { array: list, key: 'id', value: 'sword', item: { id: 'sword', qty: 1 }, merge: true }
    };
    flowService.handleNode(upsertNewNode, createRuntime());
    assert.equal(upsertNewNode.data.found, false);
    assert.equal(upsertNewNode.data.created, true);
    assert.equal(upsertNewNode.data.index, 2);
    assert.equal(list.length, 3);
});

test('Concat text joins dynamic inputs in order', async () => {
    const { DataNodeExecutionService } = await loadEsmModuleFromRepo('engine/core/services/DataNodeExecutionService.js');
    const dataService = new DataNodeExecutionService(null);
    const concatNode = {
        type: 'EDGE-concat-text',
        data: {
            _dynamicPortCount: 5,
            dyn_0: 'slot_',
            dyn_1: 3,
            dyn_2: '_count',
            dyn_3: null,
            dyn_4: '!'
        }
    };

    dataService.handleNode(concatNode, createRuntime());

    assert.equal(concatNode.data.output, 'slot_3_count!');
});
