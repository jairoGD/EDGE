const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function createRuntime(state, startClosed = false) {
    return {
        frame: 1,
        triggeredPort: 'execIn',
        pulses: [],
        resolveData(node, fieldId) {
            return fieldId === 'startClosed' ? startClosed : node.data[fieldId];
        },
        getRuntimeFlowState() {
            return state;
        },
        getCurrentFrame() {
            return this.frame;
        },
        followExec(portId) {
            this.pulses.push({ frame: this.frame, portId });
        }
    };
}

test('Do Once flow node fires once per continuous pulse sequence', async () => {
    const { FlowNodeExecutionService } = await loadEsmModuleFromRepo('engine/core/services/FlowNodeExecutionService.js');
    const service = new FlowNodeExecutionService(null);
    const node = { id: 'once', type: 'EDGE-do-once', data: {} };
    const state = {};
    const runtime = createRuntime(state);

    service.handleNode(node, runtime);
    service.handleNode(node, runtime);
    runtime.frame = 2;
    service.handleNode(node, runtime);
    runtime.frame = 4;
    service.handleNode(node, runtime);

    assert.deepEqual(runtime.pulses, [
        { frame: 1, portId: 'execOut' },
        { frame: 4, portId: 'execOut' }
    ]);
});

test('Do Once flow node reset and Start Closed match script doOnce behavior', async () => {
    const { FlowNodeExecutionService } = await loadEsmModuleFromRepo('engine/core/services/FlowNodeExecutionService.js');
    const service = new FlowNodeExecutionService(null);
    const node = { id: 'once', type: 'EDGE-do-once', data: { startClosed: true } };
    const state = {};
    const runtime = createRuntime(state, true);

    service.handleNode(node, runtime);
    runtime.frame = 3;
    service.handleNode(node, runtime);
    runtime.triggeredPort = 'reset';
    service.handleNode(node, runtime);
    runtime.frame = 4;
    runtime.triggeredPort = 'execIn';
    service.handleNode(node, runtime);
    runtime.frame = 6;
    service.handleNode(node, runtime);

    assert.deepEqual(runtime.pulses, [
        { frame: 3, portId: 'execOut' },
        { frame: 6, portId: 'execOut' }
    ]);
});
