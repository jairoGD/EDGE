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

test('Mouse button sensors evaluate Pressed, Hold and Released for the selected button and hit', async () => {
    const { LogicRunner } = await loadLogicRunnerWithStubbedServices();
    const mouse = {
        buttons: new Map(),
        buttonsPressed: new Set(),
        buttonsReleased: new Set()
    };
    const runner = new LogicRunner({ input: { mouse } });
    runner.resolveData = (node, fieldId) => node.data[fieldId];
    const object = { name: 'Target' };
    let match = true;
    runner._pickGameObjectAtPointer = (filterType, filterValue) => {
        assert.equal(filterType, 'Name');
        assert.equal(filterValue, 'Target');
        return match ? { object, point: { x: 3, y: 0, z: 2 } } : null;
    };
    for (const [sensor, button] of [['Left Click', 0], ['Middle Button Click', 1], ['Right Click', 2]]) {
        const node = { type: 'EDGE-mouse', data: { sensor, filterType: 'Name', filterValue: 'Target' } };
        const evaluate = (state) => {
            node.data.buttonState = state;
            const result = runner._calculateMouseResult(node, {}, {});
            assert.equal(node.data.output, result.triggered);
            return result;
        };

        mouse.buttons.set(button, true);
        mouse.buttonsPressed.add(button);
        assert.equal(evaluate(undefined).triggered, true);
        assert.equal(evaluate('Pressed').triggered, true);
        assert.equal(evaluate('Released').triggered, false);
        mouse.buttonsPressed.clear();
        assert.equal(evaluate('Pressed').triggered, false);
        match = false;
        assert.equal(evaluate('Hold').triggered, false);
        match = true;
        for (let frame = 0; frame < 2; frame++) {
            const result = evaluate('Hold');
            assert.equal(result.triggered, true);
            assert.deepEqual(result.point, { x: 3, y: 0, z: 2 });
        }

        mouse.buttons.set(button, false);
        mouse.buttonsReleased.add(button);
        assert.equal(evaluate('Hold').triggered, false);
        assert.equal(evaluate('Released').triggered, true);
        assert.equal(evaluate('Pressed').triggered, false);
        mouse.buttonsReleased.clear();
        assert.equal(evaluate('Released').triggered, false);

        const other = (button + 1) % 3;
        mouse.buttons.set(other, true);
        mouse.buttonsPressed.add(other);
        mouse.buttonsReleased.add(other);
        for (const state of ['Pressed', 'Hold', 'Released']) assert.equal(evaluate(state).triggered, false);
        mouse.buttons.clear();
        mouse.buttonsPressed.clear();
        mouse.buttonsReleased.clear();
    }
});

test('Mouse node exposes the state dropdown only for button sensors', async () => {
    const { NodeRegistry } = await loadEsmModuleFromRepo('engine/editor/logic/NodeRegistry.js');
    const config = new NodeRegistry().getConfig('EDGE-mouse');
    const [sensor, state] = config.inputs;
    assert.equal(sensor.id, 'sensor');
    assert.equal(state.id, 'buttonState');
    assert.deepEqual(state.options, ['Pressed', 'Hold', 'Released']);
    assert.equal(state.defaultValue, 'Pressed');
    assert.deepEqual(state.visibleFor, {
        field: 'sensor',
        values: ['Left Click', 'Right Click', 'Middle Button Click']
    });
});

test('LOCAL VAR is scoped to one .logic instance and survives state changes', async () => {
    const { LogicRunner } = await loadLogicRunnerWithStubbedServices();
    const { DataNodeExecutionService } = await loadEsmModuleFromRepo('engine/core/services/DataNodeExecutionService.js');
    const runner = new LogicRunner({});
    runner.dataNodeExecution = new DataNodeExecutionService(null);
    runner.gameObject = {};
    runner.context = { script: { state: { activeStateId: 'first' } } };
    const graph = {};
    const declare = { id: 'new', type: 'EDGE-local-var', data: { mode: 'New', varName: ' score ', varType: 'Int', value: '7.8' } };
    const set = { id: 'set', type: 'EDGE-local-var', data: { mode: 'Set', localName: 'score', value: '11.9' } };
    const get = { id: 'get', type: 'EDGE-local-var', data: { mode: 'Get', localName: 'score' } };
    const next = { id: 'next', data: {} };
    const index = {
        nodes: new Map([[get.id, get], [declare.id, declare], [set.id, set]]),
        linksByTarget: new Map([[next.id, new Map([['input', { sNode: get.id, sPort: 'output' }]])]])
    };
    const followed = [];
    runner._followExec = (_node, port) => followed.push(port);
    const read = (logic = graph) => runner.resolveData(next, 'input', logic, null, index);
    assert.equal(read(), null);
    runner.executeNode(declare, graph, index, true);
    assert.equal(read(), null);
    runner.executeNode(set, graph, index);
    assert.equal(read(), null);
    runner.executeNode(declare, graph, index);
    runner.context.script.state.activeStateId = 'second';
    assert.equal(read(), 7);
    runner.executeNode(set, graph, index);
    assert.equal(read(), 11);
    runner.executeNode(declare, graph, index);
    assert.equal(read(), 11);
    assert.deepEqual(followed, ['execOut', 'execOut', 'execOut', 'execOut']);
    assert.equal(read({}), null);
    runner.context.script = { state: {} };
    assert.equal(read(), null);
});

test('LOCAL VAR Set and Get list New declarations from live edits, Main and other states', async () => {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/editor/logic/LogicSystem.js'), 'utf8');
    const code = source.replace(/^import .*;\r?\n/gm, '');
    const { LogicSystem } = await import('data:text/javascript;base64,' + Buffer.from(code).toString('base64'));
    const { NodeRegistry } = await loadEsmModuleFromRepo('engine/editor/logic/NodeRegistry.js');
    const editor = Object.create(LogicSystem.prototype);
    const localVar = (varName, mode = 'New') => ({ type: 'EDGE-local-var', data: { varName, mode, varType: 'Int' } });
    editor.globalState = { nodes: [localVar('Main value')] };
    editor.states = [{ id: 'a', nodes: [localVar('Old name')] },
        { id: 'b', nodes: [localVar('Other state'), localVar('Main value'), localVar('Ignore Get', 'Get'), localVar('Ignore Set', 'Set')] }];
    editor.activeStateId = 'a';
    editor.viewContext = { mode: 'state' };
    editor.nodes = [localVar(' Live name ')];
    editor.links = [];
    const declarations = editor._getLocalVariableDeclarations();
    assert.deepEqual([...declarations.keys()].sort(), ['Live name', 'Main value', 'Other state']);
    assert.equal(declarations.get('Live name'), 'Int');
    const config = new NodeRegistry().getConfig('EDGE-local-var');
    const declaration = editor._getNodeRenderablePorts(localVar('a'), config);
    const set = editor._getNodeRenderablePorts(localVar('a', 'Set'), config);
    const get = editor._getNodeRenderablePorts(localVar('a', 'Get'), config);
    assert.deepEqual(declaration.inputs.map(port => port.id), ['execIn', 'mode', 'varName', 'varType', 'value']);
    assert.deepEqual(declaration.outputs.map(port => port.id), ['execOut']);
    assert.deepEqual(set.inputs.map(port => port.id), ['execIn', 'mode', 'localName', 'value']);
    assert.deepEqual(set.outputs.map(port => port.id), ['execOut']);
    assert.equal(set.inputs.find(port => port.id === 'localName').localVariablePicker, true);
    assert.equal(get.inputs.find(port => port.id === 'localName').localVariablePicker, true);
    assert.deepEqual(get.outputs.map(port => port.id), ['output']);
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
