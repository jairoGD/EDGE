const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

async function createService(engine = {}) {
    const mod = await loadEsmModuleFromRepo('engine/core/services/ObjectStateNodeExecutionService.js');
    return new mod.ObjectStateNodeExecutionService(engine);
}

function createRuntime(target) {
    const followedExecPorts = [];
    const diagnostics = [];
    return {
        followedExecPorts,
        diagnostics,
        resolveData(node, fieldId, component) {
            const value = node && node.data ? node.data[fieldId] : undefined;
            if (component && value && typeof value === 'object') return value[component];
            return value;
        },
        resolveTargetFromInput() {
            return target;
        },
        followExec(portId) {
            followedExecPorts.push(portId);
        },
        emitLogicDiagnostic(level, code, payload) {
            diagnostics.push({ level, code, payload });
        },
        describeNode(node) {
            return node && node.type ? node.type : 'Node';
        }
    };
}

test('ObjectStateNodeExecutionService 3D Text updates text and optional color', async () => {
    const service = await createService();
    const target = {
        type: 'Text3D',
        textValue: 'Old',
        textColor: '#ffffff',
        setText(value) {
            this.textValue = value;
        }
    };
    const node = {
        type: 'EDGE-3d-text',
        data: {
            text: 'New Title',
            setColor: true,
            color: { x: 0.25, y: 0.5, z: 1 }
        }
    };
    const runtime = createRuntime(target);

    const result = service.handleNode(node, runtime);

    assert.deepEqual(result, { handled: true, stop: true });
    assert.equal(target.textValue, 'New Title');
    assert.equal(target.textColor, '#4080ff');
    assert.equal(node.data.text, 'New Title');
    assert.equal(node.data.output, 'New Title');
    assert.equal(node.data.success, true);
    assert.deepEqual(runtime.followedExecPorts, ['execOut']);
    assert.deepEqual(runtime.diagnostics, []);
});

test('ObjectStateNodeExecutionService 3D Text leaves color unchanged when disabled', async () => {
    const service = await createService();
    const target = {
        type: 'Text3D',
        textValue: 'Before',
        textColor: '#123456',
        setText(value) {
            this.textValue = value;
        }
    };
    const node = {
        type: 'EDGE-3d-text',
        data: {
            text: 'After',
            setColor: false,
            color: { x: 1, y: 0, z: 0 }
        }
    };
    const runtime = createRuntime(target);

    service.handleNode(node, runtime);

    assert.equal(target.textValue, 'After');
    assert.equal(target.textColor, '#123456');
    assert.equal(node.data.output, 'After');
    assert.equal(node.data.success, true);
});

test('ObjectStateNodeExecutionService passes Include Children as a direct visibility argument', async () => {
    const target = { name: 'Root' };
    const calls = [];
    const service = await createService({
        logic: {
            _objects: {
                setVisibility(...args) {
                    calls.push(args);
                }
            }
        }
    });
    const node = {
        type: 'EDGE-set-visibility',
        data: {
            target,
            visible: false,
            includeChildren: true
        }
    };
    const runtime = createRuntime(target);

    const result = service.handleNode(node, runtime);

    assert.deepEqual(result, { handled: true, stop: true });
    assert.deepEqual(calls, [[target, true, true]]);
    assert.deepEqual(runtime.followedExecPorts, ['execOut']);
});

test('ObjectStateNodeExecutionService keeps material-slot assignment internal to the logic node', async () => {
    const target = { name: 'Root' };
    const calls = [];
    const service = await createService({
        logic: {
            _objects: {
                _setMaterialSlot(...args) {
                    calls.push(args);
                    return Promise.resolve(true);
                }
            }
        }
    });
    const node = {
        type: 'EDGE-set-material',
        data: {
            target,
            slotIndex: 2,
            materialPath: 'materials/metal.mat'
        }
    };
    const runtime = createRuntime(target);

    const result = service.handleNode(node, runtime);

    assert.deepEqual(result, { handled: true, stop: true });
    assert.deepEqual(calls, [[target, 2, 'materials/metal.mat']]);
    assert.deepEqual(runtime.followedExecPorts, ['execOut']);
});
