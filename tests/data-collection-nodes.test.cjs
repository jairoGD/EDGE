const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

async function loadGuiNodeExecutionServiceForTest() {
    const absolutePath = path.join(REPO_ROOT, 'engine/core/services/GuiNodeExecutionService.js');
    const source = await fs.readFile(absolutePath, 'utf8');
    const testSource = source.replace(/^import\s+\*\s+as\s+THREE\s+from\s+['"]three['"];\s*/m, 'const THREE = {};\n');
    return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(testSource)}`);
}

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

function createWidgetVariableRuntime(overrides = {}) {
    return {
        followed: [],
        context: overrides.context || null,
        resolveData(node, fieldId) {
            return node && node.data ? node.data[fieldId] : undefined;
        },
        resolveWidgetRef(widgetRef, widgetIdRaw) {
            const widgetId = widgetIdRaw == null ? '' : String(widgetIdRaw).trim();
            if (widgetId) return widgetId;
            if (widgetRef) return widgetRef;
            const contextWidget = this.context && (this.context.widgetRef || this.context.widget);
            if (!contextWidget) return '';
            if (typeof contextWidget === 'object') {
                return contextWidget.id || contextWidget.logicName || contextWidget.name || '';
            }
            return contextWidget;
        },
        normalizeLogicVariableTypeName(typeName) {
            const lower = String(typeName == null ? '' : typeName).trim().toLowerCase();
            if (lower === 'int' || lower === 'integer') return 'Int';
            if (lower === 'string' || lower === 'text') return 'String';
            if (lower === 'boolean' || lower === 'bool') return 'Boolean';
            if (lower === 'array' || lower === 'list') return 'Array';
            if (lower === 'object' || lower === 'dict' || lower === 'dictionary') return 'Object';
            if (lower === 'vector2' || lower === 'vec2') return 'Vector2';
            if (lower === 'vector3' || lower === 'vec3') return 'Vector3';
            if (lower === 'prefab') return 'Prefab';
            return 'Float';
        },
        coerceLogicVariableValue(typeName, value) {
            const type = this.normalizeLogicVariableTypeName(typeName);
            if (type === 'Boolean') return value === true || value === 1 || String(value).trim().toLowerCase() === 'true';
            if (type === 'String' || type === 'Prefab') return value == null ? '' : String(value).replace(/\\/g, '/');
            if (type === 'Array') return Array.isArray(value) ? value.slice() : [];
            if (type === 'Object') return value && typeof value === 'object' && !Array.isArray(value) ? { ...value } : {};
            const numberValue = Number(value);
            if (type === 'Int') return Number.isFinite(numberValue) ? Math.trunc(numberValue) : 0;
            return Number.isFinite(numberValue) ? numberValue : 0;
        },
        applyLogicVariableOperation(variable, value, operation = 'Assign', options = {}) {
            this.lastVariableOperationOptions = options;
            const mode = String(operation || 'Assign').trim().toLowerCase();
            if (mode === 'add') {
                const currentValue = this.coerceLogicVariableValue(variable.type, variable.value);
                if (this.normalizeLogicVariableTypeName(variable.type) === 'String') {
                    variable.value = String(currentValue) + String(value == null ? '' : value);
                } else {
                    variable.value = this.coerceLogicVariableValue(variable.type, Number(currentValue) + Number(value));
                }
                return true;
            }
            if (mode === 'toggle') {
                variable.value = !this.coerceLogicVariableValue('Boolean', variable.value);
                return true;
            }
            variable.value = this.coerceLogicVariableValue(variable.type, value);
            return true;
        },
        followExec(portId) {
            this.followed.push(portId);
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

    const getNode = { type: 'EDGE-array-get', data: { array: ['zero', 'one', 'two'], index: 1 } };
    dataService.handleNode(getNode, createRuntime());
    assert.equal(getNode.data.output, 'one');

    const outOfRangeNode = { type: 'EDGE-array-get', data: { array: ['zero', 'one', 'two'], index: 99 } };
    dataService.handleNode(outOfRangeNode, createRuntime());
    assert.equal(outOfRangeNode.data.output, undefined);

    const negativeIndexNode = { type: 'EDGE-array-get', data: { array: ['zero', 'one', 'two'], index: -1 } };
    dataService.handleNode(negativeIndexNode, createRuntime());
    assert.equal(negativeIndexNode.data.output, undefined);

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

test('Run logic flow node delegates to runtime and follows execution', async () => {
    const { FlowNodeExecutionService } = await loadEsmModuleFromRepo('engine/core/services/FlowNodeExecutionService.js');
    const flowService = new FlowNodeExecutionService(null);
    const target = { name: 'Target' };
    const node = {
        type: 'EDGE-run-logic',
        data: {
            logicPath: 'logics/pickup.logic',
            target
        }
    };
    const runtime = {
        ...createRuntime(),
        gameObject: { name: 'Fallback' },
        resolveTargetFromInput(sourceNode, fieldId, value) {
            assert.equal(sourceNode, node);
            assert.equal(fieldId, 'target');
            assert.equal(value, target);
            return value;
        },
        runLogicAsset(sourceNode, logicPath, resolvedTarget) {
            assert.equal(sourceNode, node);
            assert.equal(logicPath, 'logics/pickup.logic');
            assert.equal(resolvedTarget, target);
            return true;
        }
    };

    const result = flowService.handleNode(node, runtime);

    assert.equal(result.handled, true);
    assert.equal(result.stop, true);
    assert.equal(node.data.success, true);
    assert.equal(node.data.output, true);
    assert.deepEqual(runtime.followed, ['execOut']);
});

test('Run script flow node delegates method to runtime and follows execution', async () => {
    const { FlowNodeExecutionService } = await loadEsmModuleFromRepo('engine/core/services/FlowNodeExecutionService.js');
    const flowService = new FlowNodeExecutionService(null);
    const node = {
        type: 'EDGE-run-script',
        data: {
            scriptPath: 'scripts/pickup.js',
            methodName: 'collect'
        }
    };
    const runtime = {
        ...createRuntime(),
        gameObject: { name: 'Runner' },
        resolveTargetFromInput(sourceNode, fieldId, value) {
            assert.equal(sourceNode, node);
            assert.equal(fieldId, 'target');
            assert.equal(value, undefined);
            return runtime.gameObject;
        },
        runScriptAsset(sourceNode, scriptPath, methodName, resolvedTarget) {
            assert.equal(sourceNode, node);
            assert.equal(scriptPath, 'scripts/pickup.js');
            assert.equal(methodName, 'collect');
            assert.equal(resolvedTarget, runtime.gameObject);
            return true;
        }
    };

    const result = flowService.handleNode(node, runtime);

    assert.equal(result.handled, true);
    assert.equal(result.stop, true);
    assert.equal(node.data.success, true);
    assert.equal(node.data.output, true);
    assert.deepEqual(runtime.followed, ['execOut']);
});

test('Get current widget reads widget identity from GUI context', async () => {
    const { GuiNodeExecutionService } = await loadGuiNodeExecutionServiceForTest();
    const widgetRef = {
        id: 'slot_1_icon',
        name: 'Slot Icon 1',
        logicName: 'inventorySlotIcon',
        type: 'sprite'
    };
    const service = new GuiNodeExecutionService({
        logic: {
            getWidget(ref) {
                return ref && ref.id === widgetRef.id ? widgetRef : null;
            }
        }
    });
    const node = { type: 'EDGE-get-current-widget', data: {} };
    const runtime = {
        context: { widgetRef },
        resolveData() {
            return undefined;
        }
    };

    service.handleNode(node, runtime);

    assert.equal(node.data.widget, widgetRef);
    assert.equal(node.data.id, 'slot_1_icon');
    assert.equal(node.data.name, 'Slot Icon 1');
    assert.equal(node.data.logicName, 'inventorySlotIcon');
    assert.equal(node.data.type, 'sprite');
});

test('GUI widget nodes do not fall back to current widget when a connected widget ref is empty', async () => {
    const { GuiNodeExecutionService } = await loadGuiNodeExecutionServiceForTest();
    const calls = [];
    const service = new GuiNodeExecutionService({
        logic: {
            getWidget(ref) {
                return ref === 'slot_0' ? { id: 'slot_0', type: 'panel' } : null;
            },
            setWidgetVisible(ref, visible) {
                calls.push({ ref, visible });
                return !!ref;
            }
        }
    });
    const node = { type: 'EDGE-set-widget-visible', data: { visible: false } };
    const runtime = {
        context: { widgetRef: { id: 'slot_0' } },
        resolveData(sourceNode, fieldId) {
            if (fieldId === 'widget') return null;
            return sourceNode && sourceNode.data ? sourceNode.data[fieldId] : undefined;
        },
        hasInputLink(sourceNode, fieldId) {
            return fieldId === 'widget';
        },
        resolveWidgetRef(widgetRef) {
            return widgetRef || 'slot_0';
        },
        resolveWidgetRefWithLegacy(sourceNode, widgetRef) {
            return widgetRef || 'slot_0';
        },
        followExec() {}
    };

    service.handleNode(node, runtime);

    assert.deepEqual(calls, [{ ref: '', visible: false }]);
});

test('Get and Set Widget Value nodes use the public gui namespace', async () => {
    const { GuiNodeExecutionService } = await loadGuiNodeExecutionServiceForTest();
    const calls = [];
    const service = new GuiNodeExecutionService({
        logic: {
            gui: {
                getWidgetValue(ref, valueType) {
                    calls.push(['getWidgetValue', ref, valueType]);
                    return 0.65;
                },
                setWidgetValue(ref, valueType, value) {
                    calls.push(['setWidgetValue', ref, valueType, value]);
                    return true;
                }
            }
        }
    });

    const getNode = {
        type: 'EDGE-get-widget-value',
        data: { widgetId: 'fade', valueType: 'Opacity' }
    };
    const getRuntime = createWidgetVariableRuntime();
    service.handleNode(getNode, getRuntime);

    const setNode = {
        type: 'EDGE-set-widget-value',
        data: { widgetId: 'fade', valueType: 'Opacity', value: 0.25 }
    };
    const setRuntime = createWidgetVariableRuntime();
    service.handleNode(setNode, setRuntime);

    assert.equal(getNode.data.value, 0.65);
    assert.deepEqual(setRuntime.followed, ['execOut']);
    assert.deepEqual(calls, [
        ['getWidgetValue', 'fade', 'Opacity'],
        ['setWidgetValue', 'fade', 'Opacity', 0.25]
    ]);

    const legacyCalls = [];
    const legacyService = new GuiNodeExecutionService({
        logic: {
            gui: {},
            setWidgetValue(ref, valueType, value) {
                legacyCalls.push([ref, valueType, value]);
                return true;
            }
        }
    });
    legacyService.handleNode(setNode, createWidgetVariableRuntime());
    assert.deepEqual(legacyCalls, [['fade', 'Opacity', 0.25]]);
});

test('Widget variable nodes read, update, and create widget vars', async () => {
    const { GuiNodeExecutionService } = await loadGuiNodeExecutionServiceForTest();
    const widget = {
        id: 'slot_1',
        name: 'Slot 1',
        logicName: 'inventorySlot',
        type: 'panel',
        vars: [
            { name: 'count', type: 'Int', value: 2, saveEnabled: false, debugEnabled: true },
            { name: 'label', type: 'String', value: 'Potion', saveEnabled: false, debugEnabled: false }
        ]
    };
    const engine = {
        guiManager: {
            resolveWidgetHierarchyTarget(ref) {
                const key = typeof ref === 'object' ? (ref.id || ref.logicName || ref.name) : ref;
                return ['slot_1', 'inventorySlot', 'Slot 1'].includes(String(key)) ? { widget } : null;
            }
        },
        logic: {
            getWidget(ref) {
                const key = typeof ref === 'object' ? (ref.id || ref.logicName || ref.name) : ref;
                return ['slot_1', 'inventorySlot', 'Slot 1'].includes(String(key)) ? widget : null;
            }
        }
    };
    const service = new GuiNodeExecutionService(engine);

    const getByContextNode = {
        type: 'EDGE-get-widget-var',
        data: { varName: 'count', defaultValue: -1 }
    };
    service.handleNode(getByContextNode, createWidgetVariableRuntime({ context: { widgetRef: { id: 'slot_1' } } }));
    assert.equal(getByContextNode.data.value, 2);
    assert.equal(getByContextNode.data.found, true);
    assert.equal(getByContextNode.data.type, 'Int');

    const setNode = {
        type: 'EDGE-set-widget-var',
        data: { widgetId: 'inventorySlot', varName: 'count', operation: 'Add', value: '3' }
    };
    const setRuntime = createWidgetVariableRuntime();
    service.handleNode(setNode, setRuntime);
    assert.equal(widget.vars[0].value, 5);
    assert.equal(setNode.data.success, true);
    assert.equal(setNode.data.found, true);
    assert.equal(setNode.data.created, false);
    assert.equal(setNode.data.value, '3');
    assert.equal(setNode.data.result, 5);
    assert.deepEqual(setRuntime.followed, ['execOut']);
    assert.equal(setRuntime.lastVariableOperationOptions.target, widget);
    assert.equal(setRuntime.lastVariableOperationOptions.varName, 'count');
    assert.equal(setRuntime.lastVariableOperationOptions.scope, 'object');

    const createNode = {
        type: 'EDGE-set-widget-var',
        data: {
            widget: { id: 'slot_1' },
            varName: 'equipped',
            operation: 'Assign',
            value: true,
            createMissing: 'true',
            varType: 'Boolean'
        }
    };
    service.handleNode(createNode, createWidgetVariableRuntime());
    const createdVar = widget.vars.find((entry) => entry.name === 'equipped');
    assert.equal(createNode.data.success, true);
    assert.equal(createNode.data.found, false);
    assert.equal(createNode.data.created, true);
    assert.equal(createNode.data.type, 'Boolean');
    assert.equal(createdVar.value, true);

    const missingNode = {
        type: 'EDGE-get-widget-var',
        data: { widgetId: 'slot_1', varName: 'missing', defaultValue: 'empty' }
    };
    service.handleNode(missingNode, createWidgetVariableRuntime());
    assert.equal(missingNode.data.value, 'empty');
    assert.equal(missingNode.data.found, false);
    assert.equal(missingNode.data.type, '');
});

test('GUI and variable nodes keep input and output port IDs unique', async () => {
    const { NodeRegistry } = await loadEsmModuleFromRepo('engine/editor/logic/NodeRegistry.js');
    const registry = new NodeRegistry();
    const configs = registry.configs || {};
    const conflicts = [];

    for (const config of Object.values(configs)) {
        if (!config || !['GUI', 'Variables'].includes(config.category)) continue;
        const inputIds = new Set((config.inputs || []).map((port) => port.id));
        for (const output of config.outputs || []) {
            if (inputIds.has(output.id)) conflicts.push(`${config.type}:${output.id}`);
        }
    }

    assert.deepEqual(conflicts, []);
});
