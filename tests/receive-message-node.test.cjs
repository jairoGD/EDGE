const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('Receive Message exposes an any-type filter with a distinct output port', async () => {
    const { NodeRegistry } = await loadEsmModuleFromRepo('engine/editor/logic/NodeRegistry.js');
    const registry = new NodeRegistry(null);
    const config = registry.getConfig('EDGE-receive-message');

    const input = config.inputs.find((port) => port.id === 'messageFilter');
    const output = config.outputs.find((port) => port.id === 'messageName');

    assert.ok(input);
    assert.equal(input.type, 'any');
    assert.ok(output);
    assert.equal(output.type, 'string');
    assert.equal(config.outputs.some((port) => port.id === input.id), false);
});

test('Receive Message converts every filter value and received name to string', async () => {
    const { EventNodeExecutionService } = await loadEsmModuleFromRepo(
        'engine/core/services/EventNodeExecutionService.js'
    );
    const service = new EventNodeExecutionService(null);

    const matchingCases = [
        { filter: 10, incoming: '10' },
        { filter: false, incoming: false },
        { filter: ['open', 'door'], incoming: 'open,door' },
        { filter: { toString: () => 'OPEN' }, incoming: 'open' }
    ];

    for (const entry of matchingCases) {
        const node = {
            type: 'EDGE-receive-message',
            data: { messageFilter: entry.filter }
        };
        const followed = [];
        const runtime = {
            context: { message: { name: entry.incoming, content: 42, sender: { id: 'sender' } } },
            resolveData(targetNode, portId) {
                return targetNode.data[portId];
            },
            followExec(portId) {
                followed.push(portId);
            }
        };

        const result = service.handleNode(node, runtime);
        assert.deepEqual(result, { handled: true, stop: true });
        assert.deepEqual(followed, ['execOut']);
        assert.equal(node.data.messageName, String(entry.incoming));
        assert.equal(typeof node.data.messageName, 'string');
    }
});

test('Receive Message preserves an old inline filter while separating its output', async () => {
    const { EventNodeExecutionService } = await loadEsmModuleFromRepo(
        'engine/core/services/EventNodeExecutionService.js'
    );
    const service = new EventNodeExecutionService(null);
    const node = {
        type: 'EDGE-receive-message',
        data: { messageName: 'OPEN' }
    };
    const followed = [];
    const runtime = {
        context: { message: { name: 'open', content: null, sender: null } },
        resolveData(targetNode, portId) {
            return targetNode.data[portId];
        },
        followExec(portId) {
            followed.push(portId);
        }
    };

    service.handleNode(node, runtime);

    assert.equal(node.data.messageFilter, 'OPEN');
    assert.equal(node.data.messageName, 'open');
    assert.deepEqual(followed, ['execOut']);
});

test('Receive Message does not pulse when the converted filter does not match', async () => {
    const { EventNodeExecutionService } = await loadEsmModuleFromRepo(
        'engine/core/services/EventNodeExecutionService.js'
    );
    const service = new EventNodeExecutionService(null);
    const node = {
        type: 'EDGE-receive-message',
        data: { messageFilter: 20 }
    };
    const followed = [];
    const runtime = {
        context: { message: { name: '10' } },
        resolveData(targetNode, portId) {
            return targetNode.data[portId];
        },
        followExec(portId) {
            followed.push(portId);
        }
    };

    service.handleNode(node, runtime);

    assert.deepEqual(followed, []);
});

test('Send Message node uses the same positional bus as scripts', async () => {
    const { EventNodeExecutionService } = await loadEsmModuleFromRepo(
        'engine/core/services/EventNodeExecutionService.js'
    );
    const calls = [];
    const service = new EventNodeExecutionService({
        logic: {
            System: {
                _sendMessage(...args) {
                    calls.push(args);
                }
            }
        }
    });
    const target = { uuid: 'door-id', name: 'Door' };
    const sender = { uuid: 'player-id', name: 'Player' };
    const node = {
        type: 'EDGE-send-message',
        data: {
            targetMode: 'Specific Object',
            target,
            messageName: 'open',
            content: { key: 2 }
        }
    };
    const followed = [];
    const runtime = {
        gameObject: sender,
        resolveData(targetNode, portId) {
            return targetNode.data[portId];
        },
        resolveTargetFromInput(_targetNode, _portId, value) {
            return value;
        },
        followExec(portId) {
            followed.push(portId);
        },
        describeNode() {
            return 'Send Message';
        },
        emitLogicDiagnostic() {}
    };

    service.handleNode(node, runtime);

    assert.equal(calls.length, 1);
    assert.equal(calls[0][0], 'open');
    assert.deepEqual(calls[0][1], { key: 2 });
    assert.equal(calls[0][2], target);
    assert.equal(calls[0][3].sender, sender);
    assert.deepEqual(followed, ['execOut']);
});
