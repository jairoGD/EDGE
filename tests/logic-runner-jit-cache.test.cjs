const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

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
class SpriteNodeExecutionService { constructor() {} }
class AudioNodeExecutionService { constructor() {} }
class SystemControlNodeExecutionService { constructor() {} }
class ControllerCameraNodeExecutionService { constructor() {} }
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

test('LogicRunner enables wire tracing only for an active editor subscription', async () => {
    const { LogicRunner } = await loadLogicRunnerWithStubbedServices();
    const previousWindow = global.window;
    global.window = {
        __EDGELogicWireTraceEnabled: false,
        localStorage: { getItem: () => null }
    };

    try {
        const runner = new LogicRunner({ isEditorMode: true });
        assert.equal(runner._isLogicWireTraceEnabled(), false);
        global.window.__EDGELogicWireTraceEnabled = true;
        assert.equal(runner._isLogicWireTraceEnabled(), true);
    } finally {
        if (previousWindow === undefined) delete global.window;
        else global.window = previousWindow;
    }
});

test('LogicRunner directly dispatches hot interpreted nodes to their owning service', async () => {
    const { LogicRunner } = await loadLogicRunnerWithStubbedServices();
    const runner = new LogicRunner({});
    const calls = [];
    const serviceMethods = [
        '_executeInputNode', '_executeEventNode', '_executeFlowNode', '_executeDataNode',
        '_executeObjectQueryNode', '_executeObjectStateNode', '_executeGuiNode'
    ];
    serviceMethods.forEach((methodName) => {
        runner[methodName] = () => {
            calls.push(methodName);
            return { handled: true, stop: false };
        };
    });
    const index = {};

    runner.executeNode({ type: 'EDGE-compare' }, {}, index);
    assert.deepEqual(calls.splice(0), ['_executeDataNode']);

    runner.executeNode({ type: 'EDGE-set-widget-var' }, {}, index);
    assert.deepEqual(calls.splice(0), ['_executeGuiNode']);

    runner.executeNode({ type: 'EDGE-set-var' }, {}, index);
    assert.deepEqual(calls.splice(0), ['_executeObjectStateNode']);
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
            playerCamera(camera, player, options) {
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
            mode: 'Fixed Angle',
            lookAtPlayer: false,
            baseDist: 5,
            smooth: 0.4,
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
    assert.equal(calls[0].options.smooth, 0.4);
    assert.equal(calls[0].options.mode, 'Fixed Angle');
    assert.equal(calls[0].options.lookAtPlayer, false);
    assert.equal('minDist' in calls[0].options, false);
});

test('LogicRunner JIT passes the character root motion bone to CharacterAPI', async () => {
    const { LogicRunner } = await loadLogicRunnerWithStubbedServices();
    const calls = [];
    const character = {
        mesh: { position: { y: 0 }, rotation: {}, quaternion: { x: 0, y: 0, z: 0, w: 1 } },
        body: {}
    };
    const engine = {
        logic: { _character: { setRootMotionBone(target, name) { calls.push([target, name]); } } },
        input: { axis() { return 0; } },
        time: { deltaTime: 1 / 60 },
        getGameObjectByName(name) { return name === 'Player' ? character : null; }
    };
    const runner = new LogicRunner(engine);
    const node = {
        id: 'controller', type: 'EDGE-character-controller',
        data: { target: 'Player', horizontal: 0, vertical: 0, moveSpeed: 5,
            relativeBy: '', forwardAxis: '+Z', turnSpeed: 10, rootMotionBone: 'Root' }
    };
    const index = {
        nodes: new Map([[node.id, node]]), linksBySource: new Map(), linksByTarget: new Map(),
        entryNodesByEvent: new Map([['update', [node]]])
    };
    const logicData = {};
    runner._ensureIndex = () => ({ states: new Map([['main', index]]) });
    const compiled = runner.compile(logicData, 'update', 'main');
    assert.equal(typeof compiled, 'function');
    const previousThree = global.THREE;
    global.THREE = { Vector3: class {
        constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); }
        set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
        lengthSq() { return this.x * this.x + this.y * this.y + this.z * this.z; }
    } };
    try {
        compiled(engine, character, { logicData });
    } finally {
        if (previousThree === undefined) delete global.THREE;
        else global.THREE = previousThree;
    }
    assert.deepEqual(calls, [[character, 'Root']]);
});

test('WAIT Interval pulses immediately and then at the configured interval in interpreted flow', async () => {
    const { FlowNodeExecutionService } = await loadEsmModuleFromRepo('engine/core/services/FlowNodeExecutionService.js');
    const engine = { time: { deltaTime: 0.05, elapsedTime: 0 } };
    const service = new FlowNodeExecutionService(engine);
    const owner = {};
    const pulses = [];
    const node = { id: 'wait', type: 'EDGE-wait', data: { time: 200, repeat: true, holdTrigger: false, once: false } };
    const runtime = {
        gameObject: owner,
        getActiveStateId: () => 'main',
        resolveData: (source, field) => source.data[field],
        followExec: (port) => pulses.push(port)
    };

    service.handleNode(node, runtime);
    assert.equal(node.data.output, true);
    assert.equal(pulses.length, 1);
    for (let index = 0; index < 3; index++) {
        engine.time.elapsedTime += 0.05;
        service.handleNode(node, runtime);
        assert.equal(node.data.output, false);
    }
    engine.time.elapsedTime += 0.05;
    service.handleNode(node, runtime);
    assert.equal(node.data.output, true);
    assert.equal(pulses.length, 2);

    const delayed = { id: 'delayed', type: 'EDGE-wait', data: { time: 200, repeat: false, holdTrigger: false, once: false } };
    service.handleNode(delayed, runtime);
    assert.equal(delayed.data.output, false);
});

test('WAIT Interval counts idle time between separate interpreted input pulses', async () => {
    const { FlowNodeExecutionService } = await loadEsmModuleFromRepo('engine/core/services/FlowNodeExecutionService.js');
    const engine = { time: { deltaTime: 0.016, elapsedTime: 0 } };
    const service = new FlowNodeExecutionService(engine);
    const node = { id: 'shot', type: 'EDGE-wait', data: { time: 200, repeat: true, holdTrigger: false, once: false } };
    const pulses = [];
    const runtime = { gameObject: {}, getActiveStateId: () => 'main',
        resolveData: (source, field) => source.data[field], followExec: port => pulses.push(port) };

    const values = [];
    service.handleNode(node, runtime);
    values.push(node.data.output);
    engine.time.elapsedTime = 0.3; // No calls to the node while the button is released.
    service.handleNode(node, runtime);
    values.push(node.data.output);
    engine.time.elapsedTime = 0.35;
    service.handleNode(node, runtime);
    values.push(node.data.output);
    engine.time.elapsedTime = 0.51;
    service.handleNode(node, runtime);
    values.push(node.data.output);
    assert.deepEqual(values, [true, true, false, true]);
    assert.equal(pulses.length, 3);
});

test('WAIT Interval with Hold Trigger pulses now and continues without new input', async () => {
    const { FlowNodeExecutionService } = await loadEsmModuleFromRepo('engine/core/services/FlowNodeExecutionService.js');
    const { LogicRunner } = await loadLogicRunnerWithStubbedServices();
    const engine = { time: { deltaTime: 0.05 } };
    const service = new FlowNodeExecutionService(engine);
    const runner = new LogicRunner(engine);
    const owner = {};
    const pulses = [];
    const node = { id: 'held', type: 'EDGE-wait', data: { time: 200, repeat: true, holdTrigger: true, once: false } };
    const runtime = {
        gameObject: owner,
        getActiveStateId: () => 'main',
        resolveData: (source, field) => source.data[field],
        followExec: (port) => pulses.push(port)
    };
    runner.resolveData = (source, field) => source.data[field];
    runner._followExec = () => pulses.push('execOut');
    const index = { nodes: new Map([[node.id, node]]) };

    service.handleNode(node, runtime);
    assert.equal(pulses.length, 1);
    for (let tick = 0; tick < 4; tick++) runner._processHeldWaitTimers(owner, {}, index, 'main');
    assert.equal(pulses.length, 2);
    for (let tick = 0; tick < 4; tick++) runner._processHeldWaitTimers(owner, {}, index, 'main');
    assert.equal(pulses.length, 3);

    const onceNode = { id: 'once', type: 'EDGE-wait', data: { time: 200, repeat: true, holdTrigger: true, once: true } };
    index.nodes.set(onceNode.id, onceNode);
    service.handleNode(onceNode, runtime);
    assert.equal(pulses.length, 4);
    for (let tick = 0; tick < 5; tick++) runner._processHeldWaitTimers(owner, {}, index, 'main');
    assert.equal(owner._EDGE_timers.get('once').holdRunning, false);
});

test('WAIT Interval pulses immediately and then at the configured interval in JIT flow', async () => {
    const { LogicRunner } = await loadLogicRunnerWithStubbedServices();
    const engine = { time: { deltaTime: 0.05, elapsedTime: 0 }, logic: {} };
    const runner = new LogicRunner(engine);
    const node = { id: 'wait', type: 'EDGE-wait', data: { time: 200, repeat: true, holdTrigger: false, once: false } };
    const index = {
        nodes: new Map([[node.id, node]]), linksBySource: new Map(), linksByTarget: new Map(),
        entryNodesByEvent: new Map([['update', [node]]])
    };
    const logicData = {};
    runner._ensureIndex = () => ({ states: new Map([['main', index]]) });
    const compiled = runner.compile(logicData, 'update', 'main');
    assert.equal(typeof compiled, 'function');
    const owner = {};
    const values = [];
    for (let tick = 0; tick < 5; tick++) {
        engine.time.elapsedTime = tick * 0.05;
        compiled(engine, owner, { logicData });
        values.push(owner._EDGE_node_data.get('wait').output);
    }
    assert.deepEqual(values, [true, false, false, false, true]);
});

test('WAIT Interval counts idle time between separate JIT input pulses', async () => {
    const { LogicRunner } = await loadLogicRunnerWithStubbedServices();
    const engine = { time: { deltaTime: 0.016, elapsedTime: 0 }, logic: {} };
    const runner = new LogicRunner(engine);
    const node = { id: 'shot', type: 'EDGE-wait', data: { time: 200, repeat: true, holdTrigger: false, once: false } };
    const index = { nodes: new Map([[node.id, node]]), linksBySource: new Map(), linksByTarget: new Map(),
        entryNodesByEvent: new Map([['update', [node]]]) };
    const logicData = {};
    runner._ensureIndex = () => ({ states: new Map([['main', index]]) });
    const compiled = runner.compile(logicData, 'update', 'main');
    const owner = {};
    const pulse = at => {
        engine.time.elapsedTime = at;
        compiled(engine, owner, { logicData });
        return owner._EDGE_node_data.get('shot').output;
    };
    assert.deepEqual([pulse(0), pulse(0.3), pulse(0.35), pulse(0.51)], [true, true, false, true]);
});

test('WAIT Interval and Once pulse immediately only once in JIT flow', async () => {
    const { LogicRunner } = await loadLogicRunnerWithStubbedServices();
    const engine = { time: { deltaTime: 0.05 }, logic: {} };
    const runner = new LogicRunner(engine);
    const node = { id: 'wait', type: 'EDGE-wait', data: { time: 200, repeat: true, holdTrigger: true, once: true } };
    const index = {
        nodes: new Map([[node.id, node]]), linksBySource: new Map(), linksByTarget: new Map(),
        entryNodesByEvent: new Map([['update', [node]]])
    };
    const logicData = {};
    runner._ensureIndex = () => ({ states: new Map([['main', index]]) });
    const compiled = runner.compile(logicData, 'update', 'main');
    assert.equal(typeof compiled, 'function');
    const owner = {};
    compiled(engine, owner, { logicData });
    assert.equal(owner._EDGE_node_data.get('wait').output, true);
    assert.equal(owner._EDGE_timers.get('wait').holdRunning, false);
    compiled(engine, owner, { logicData });
    assert.equal(owner._EDGE_node_data.get('wait').output, false);
});

test('JIT supports multiple WAIT nodes in the same graph', async () => {
    const { LogicRunner } = await loadLogicRunnerWithStubbedServices();
    const engine = { time: { deltaTime: 0.05 }, logic: {} };
    const runner = new LogicRunner(engine);
    const first = { id: 'first', type: 'EDGE-wait', data: { time: 200, repeat: true, holdTrigger: false, once: false } };
    const second = { id: 'second', type: 'EDGE-wait', data: { time: 200, repeat: true, holdTrigger: false, once: false } };
    const index = {
        nodes: new Map([[first.id, first], [second.id, second]]),
        linksBySource: new Map(), linksByTarget: new Map(),
        entryNodesByEvent: new Map([['update', [first, second]]])
    };
    const logicData = {};
    runner._ensureIndex = () => ({ states: new Map([['main', index]]) });
    const compiled = runner.compile(logicData, 'update', 'main');
    assert.equal(typeof compiled, 'function');
    const owner = {};
    compiled(engine, owner, { logicData });
    assert.equal(owner._EDGE_node_data.get('first').output, true);
    assert.equal(owner._EDGE_node_data.get('second').output, true);
});
