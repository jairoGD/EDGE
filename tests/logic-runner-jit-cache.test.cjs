const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

async function loadLogicRunnerWithStubbedServices() {
    const absolutePath = path.join(REPO_ROOT, 'engine/core/LogicRunner.js');
    const source = await fs.readFile(absolutePath, 'utf8');
    const stubs = `
const THREE = {};
class TargetResolverService { constructor() {} }
class ActionPlaybackService { constructor() {} }
class LogicDiagnosticsService { constructor() {} }
class GuiWidgetService { constructor() {} }
class GuiNodeExecutionService { constructor() {} }
class InputNodeExecutionService { constructor() {} }
class EventNodeExecutionService { constructor() {} }
class FlowNodeExecutionService { constructor() {} }
class DataNodeExecutionService { constructor() {} }
class ObjectQueryNodeExecutionService { constructor() {} }
class ObjectStateNodeExecutionService { constructor() {} }
class LookAtNodeExecutionService { constructor() {} }
class RuntimeInteractionNodeExecutionService { constructor() {} }
class MovementNodeExecutionService { constructor() {} }
class ActionNodeExecutionService { constructor() {} }
class AudioNodeExecutionService { constructor() {} }
class SystemControlNodeExecutionService { constructor() {} }
class ControllerCameraNodeExecutionService { constructor() {} }
class Transform2DNodeExecutionService { constructor() {} }
class SpawnStateNodeExecutionService { constructor() {} }
class RaycastNodeExecutionService { constructor() {} }
`;
    const testSource = `${stubs}\n${source.replace(/^import[\s\S]*?;\s*/gm, '')}`;
    return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(testSource)}`);
}

test('LogicRunner caches graphs that require the interpreter', async () => {
    const { LogicRunner } = await loadLogicRunnerWithStubbedServices();
    const runner = new LogicRunner({});
    const logicData = {};
    const index = {
        nodes: new Map([
            ['input', { id: 'input', type: 'EDGE-on-input', data: {} }]
        ])
    };
    let indexReads = 0;

    runner._ensureIndex = () => {
        indexReads += 1;
        return { states: new Map([['main', index]]) };
    };

    assert.equal(runner.compile(logicData, 'update', 'main'), null);
    assert.equal(runner.compile(logicData, 'update', 'main'), null);
    assert.equal(indexReads, 1);
});

test('LogicRunner ticks running Animation Curve nodes after update flow', async () => {
    const { LogicRunner } = await loadLogicRunnerWithStubbedServices();
    const runner = new LogicRunner({});
    const curveNode = { id: 'curve', type: 'EDGE-animation-curve', data: {} };
    const idleCurveNode = { id: 'idle', type: 'EDGE-animation-curve', data: {} };
    const otherNode = { id: 'other', type: 'EDGE-print', data: {} };
    runner.gameObject = {
        _EDGE_node_data: new Map([
            ['curve', { _animationCurveRunning: true }],
            ['idle', { _animationCurveRunning: false }]
        ])
    };
    const executed = [];
    runner._executeNodeSafely = (node, logicData, index, skipFollow, triggeredPort) => {
        executed.push({ node, logicData, index, skipFollow, triggeredPort });
    };
    const logicData = {};
    const index = {
        nodes: new Map([
            ['curve', curveNode],
            ['idle', idleCurveNode],
            ['other', otherNode]
        ])
    };

    runner._processRunningAnimationCurves(logicData, index);

    assert.equal(executed.length, 1);
    assert.equal(executed[0].node, curveNode);
    assert.equal(executed[0].skipFollow, false);
    assert.equal(executed[0].triggeredPort, null);
});

test('LogicRunner skips scene picking for mouse wheel sensors', async () => {
    const { LogicRunner } = await loadLogicRunnerWithStubbedServices();
    const runner = new LogicRunner({
        input: {
            mouse: {
                x: 0,
                y: 0,
                dx: 0,
                dy: 0,
                buttonsPressed: new Set(),
                buttonsReleased: new Set(),
                wheelUp: true,
                wheelDown: false
            }
        }
    });
    let pickCount = 0;
    runner.resolveData = (node, fieldId) => node.data[fieldId];
    runner._pickGameObjectAtPointer = () => {
        pickCount += 1;
        return null;
    };

    const result = runner._calculateMouseResult({
        type: 'EDGE-mouse',
        data: { sensor: 'Wheel Up', filterType: 'Any' }
    }, {}, {});

    assert.equal(result.triggered, true);
    assert.equal(result.value, 1);
    assert.equal(pickCount, 0);
});

test('LogicRunner keeps scene picking for click sensors', async () => {
    const { LogicRunner } = await loadLogicRunnerWithStubbedServices();
    const runner = new LogicRunner({
        input: {
            mouse: {
                x: 0,
                y: 0,
                dx: 0,
                dy: 0,
                buttonsPressed: new Set([0]),
                buttonsReleased: new Set(),
                wheelUp: false,
                wheelDown: false
            }
        }
    });
    const hitObject = { name: 'Target' };
    let pickCount = 0;
    runner.resolveData = (node, fieldId) => node.data[fieldId];
    runner._pickGameObjectAtPointer = () => {
        pickCount += 1;
        return { object: hitObject, point: null, normal: null, distance: 1 };
    };

    const result = runner._calculateMouseResult({
        type: 'EDGE-mouse',
        data: { sensor: 'Left Click', filterType: 'Any' }
    }, {}, {});

    assert.equal(result.triggered, true);
    assert.equal(result.object, hitObject);
    assert.equal(pickCount, 1);
});

test('LogicRunner JIT delegates Game Camera to the shared Character API path', async () => {
    const { LogicRunner } = await loadLogicRunnerWithStubbedServices();
    const calls = [];
    const engine = {
        logic: {
            thirdPersonCamera(camera, player, options) {
                calls.push({ camera, player, options });
            }
        },
        input: {}
    };
    const runner = new LogicRunner(engine);
    const cameraNode = {
        id: 'game-camera',
        type: 'EDGE-3rd-person-camera',
        data: {
            target: 'Main Camera',
            player: 'Player',
            axisX: 0,
            axisY: 0,
            minDist: 2,
            maxDist: 8,
            baseDist: 5,
            sensX: 1,
            sensY: 1,
            yOffset: 1.5,
            camOffset: { x: 0, y: 0 },
            invX: false,
            invY: false,
            colTag: 'wall',
            collisionDistance: 0.18
        }
    };
    const index = {
        nodes: new Map([[cameraNode.id, cameraNode]]),
        linksBySource: new Map(),
        linksByTarget: new Map(),
        entryNodesByEvent: new Map([['update', [cameraNode]]])
    };
    const logicData = {};
    runner._ensureIndex = () => ({ states: new Map([['main', index]]) });

    const compiled = runner.compile(logicData, 'update', 'main');
    assert.equal(typeof compiled, 'function');
    compiled(engine, { name: 'Owner' }, { logicData });

    assert.equal(calls.length, 1);
    assert.equal(calls[0].camera, 'Main Camera');
    assert.equal(calls[0].player, 'Player');
    assert.equal(calls[0].options.collisionDistance, 0.18);
});
