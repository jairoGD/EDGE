const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function createCurveNode(playMode = 'Play Stop') {
    return {
        id: 'curve',
        type: 'EDGE-animation-curve',
        data: {
            duration: 1,
            playMode,
            curveData: {
                keys: [
                    { time: 0, value: 0 },
                    { time: 1, value: 1 }
                ]
            }
        }
    };
}

function createRuntime(node, state) {
    return {
        frame: 1,
        elapsedTime: 0,
        deltaTime: 1 / 60,
        triggeredPort: 'execIn',
        skipFollow: false,
        pulses: [],
        resolveData(sourceNode, fieldId) {
            return sourceNode.data[fieldId];
        },
        getRuntimeNodeState() {
            return state;
        },
        getActiveStateId() {
            return 'main';
        },
        getElapsedTime() {
            return this.elapsedTime;
        },
        getDeltaTime() {
            return this.deltaTime;
        },
        getCurrentFrame() {
            return this.frame;
        },
        followExec(portId) {
            this.pulses.push({ frame: this.frame, portId });
        }
    };
}

test('Animation Curve emits Out every frame while a one-shot animation runs', async () => {
    const { DataNodeExecutionService } = await loadEsmModuleFromRepo('engine/core/services/DataNodeExecutionService.js');
    const service = new DataNodeExecutionService(null);
    const node = createCurveNode('Play Stop');
    const state = {};
    const runtime = createRuntime(node, state);

    service.handleNode(node, runtime);
    assert.deepEqual(runtime.pulses, [{ frame: 1, portId: 'execOut' }]);

    runtime.triggeredPort = null;
    runtime.frame = 2;
    runtime.elapsedTime = 0.4;
    service.handleNode(node, runtime);
    service.handleNode(node, runtime);
    assert.deepEqual(runtime.pulses, [
        { frame: 1, portId: 'execOut' },
        { frame: 2, portId: 'execOut' }
    ]);

    runtime.frame = 3;
    runtime.elapsedTime = 1;
    service.handleNode(node, runtime);
    assert.equal(node.data.finished, true);
    assert.deepEqual(runtime.pulses.at(-1), { frame: 3, portId: 'execOut' });

    runtime.frame = 4;
    runtime.elapsedTime = 1.2;
    service.handleNode(node, runtime);
    assert.equal(runtime.pulses.length, 3);
});

test('Animation Curve keeps Loop Out active and stops Play when its signal ends', async () => {
    const { DataNodeExecutionService } = await loadEsmModuleFromRepo('engine/core/services/DataNodeExecutionService.js');
    const service = new DataNodeExecutionService(null);

    const loopNode = createCurveNode('Loop');
    const loopRuntime = createRuntime(loopNode, {});
    service.handleNode(loopNode, loopRuntime);
    loopRuntime.triggeredPort = null;
    loopRuntime.frame = 2;
    loopRuntime.elapsedTime = 1.25;
    service.handleNode(loopNode, loopRuntime);
    assert.equal(loopRuntime.pulses.length, 2);
    assert.equal(loopNode.data.finished, true);

    const playNode = createCurveNode('Play');
    const playRuntime = createRuntime(playNode, {});
    service.handleNode(playNode, playRuntime);
    playRuntime.triggeredPort = null;
    playRuntime.frame = 2;
    playRuntime.elapsedTime = 0.25;
    service.handleNode(playNode, playRuntime);
    assert.equal(playRuntime.pulses.length, 1);
});

test('Animation Curve keeps Loop End Out active through its final cycle', async () => {
    const { DataNodeExecutionService } = await loadEsmModuleFromRepo('engine/core/services/DataNodeExecutionService.js');
    const service = new DataNodeExecutionService(null);
    const node = createCurveNode('Loop End');
    const runtime = createRuntime(node, {});

    service.handleNode(node, runtime);

    runtime.triggeredPort = null;
    runtime.frame = 2;
    runtime.elapsedTime = 0.4;
    service.handleNode(node, runtime);
    assert.equal(runtime.pulses.length, 2);

    runtime.frame = 3;
    runtime.elapsedTime = 1;
    service.handleNode(node, runtime);
    assert.equal(node.data.finished, true);
    assert.equal(runtime.pulses.length, 3);

    runtime.frame = 4;
    runtime.elapsedTime = 1.2;
    service.handleNode(node, runtime);
    assert.equal(runtime.pulses.length, 3);
});
