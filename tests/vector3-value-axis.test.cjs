const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('Vector 3 value nodes expose one vector or one float and replace duplicate setters', async () => {
    const { NodeRegistry } = await loadEsmModuleFromRepo('engine/editor/logic/NodeRegistry.js');
    const registry = new NodeRegistry(null);
    for (const type of ['EDGE-set-position', 'EDGE-set-rotation', 'EDGE-set-scale', 'EDGE-set-velocity']) {
        assert.equal(registry.getConfig(type), undefined, `${type} should be removed`);
    }
    for (const type of ['EDGE-set-value', 'EDGE-get-value']) {
        const config = registry.getConfig(type);
        assert.deepEqual(config.inputs.find((port) => port.id === 'axisMode').options, ['XYZ', 'X', 'Y', 'Z']);
    }
    const setter = registry.getConfig('EDGE-set-value');
    const getter = registry.getConfig('EDGE-get-value');
    assert.deepEqual(setter.inputs.find((port) => port.id === 'value').visibleFor.values, ['XYZ']);
    assert.deepEqual(setter.inputs.find((port) => port.id === 'singleValue').visibleFor.values, ['X', 'Y', 'Z']);
    assert.deepEqual(getter.outputs.find((port) => port.id === 'value').visibleFor.values, ['XYZ']);
    assert.equal(getter.outputs.find((port) => port.id === 'singleValue').type, 'float');
    assert.ok(setter.inputs.find((port) => port.id === 'valueType').options.includes('Local Angle'));
    assert.ok(setter.inputs.find((port) => port.id === 'valueType').options.includes('World Velocity'));
});

test('Vector 3 value nodes read and set individual axes without changing the others', async () => {
    const { ObjectStateNodeExecutionService } = await loadEsmModuleFromRepo(
        'engine/core/services/ObjectStateNodeExecutionService.js'
    );
    const target = { id: 'player' };
    const current = { x: 2, y: 3, z: 4 };
    const writes = [];
    const service = new ObjectStateNodeExecutionService({ logic: { _objects: {
        getValue() { return { ...current }; },
        setValue(_target, valueType, value, influence) {
            writes.push({ valueType, value, influence });
        },
        setValueAxis(_target, valueType, axis, value, influence) {
            writes.push({ valueType, axis, value, influence });
        }
    } } });
    const runtime = {
        resolveData(node, fieldId, component) {
            const value = node.data[fieldId];
            return component ? value?.[component] : value;
        },
        resolveTargetFromInput() { return target; },
        followExec() {}
    };

    for (const axis of ['X', 'Y', 'Z']) {
        const setNode = { type: 'EDGE-set-value', data: {
            valueType: 'Local Position', axisMode: axis, singleValue: 9,
            value: { x: 0, y: 0, z: 0 }, influence: 0.5
        } };
        service.handleNode(setNode, runtime);
        assert.deepEqual(writes.pop(), { valueType: 'Local Position', axis, value: 9, influence: 0.5 });

        const getNode = { type: 'EDGE-get-value', data: { valueType: 'Local Position', axisMode: axis } };
        service.handleNode(getNode, runtime);
        assert.equal(getNode.data.singleValue, current[axis.toLowerCase()]);
    }

    const xyzNode = { type: 'EDGE-set-value', data: {
        valueType: 'Scale', axisMode: 'XYZ', value: { x: 5, y: 6, z: 7 }, influence: 1
    } };
    service.handleNode(xyzNode, runtime);
    assert.deepEqual(writes.pop().value, { x: 5, y: 6, z: 7 });
    const getXyzNode = { type: 'EDGE-get-value', data: { valueType: 'Scale', axisMode: 'XYZ' } };
    service.handleNode(getXyzNode, runtime);
    assert.deepEqual(getXyzNode.data.value, current);
});

test('Vector 3 value target resolution matches the selected operation', async () => {
    const { TargetResolverService } = await loadEsmModuleFromRepo(
        'engine/core/services/TargetResolverService.js'
    );
    const resolver = new TargetResolverService({});
    for (const type of ['EDGE-set-value', 'EDGE-get-value']) {
        assert.equal(resolver.inferTargetCapability({ type, data: { valueType: 'Local Angle' } }, 'target'), 'transform');
        assert.equal(resolver.inferTargetCapability({ type, data: { valueType: 'World Velocity' } }, 'target'), 'body');
        assert.equal(resolver.inferTargetCapability({ type, data: { valueType: 'Color' } }, 'target'), 'mesh');
    }
});
