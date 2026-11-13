const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('separate Vector 3 axis nodes combine character velocity in the same frame', async () => {
    const source = await fs.readFile(path.join(__dirname, '../engine/core/api/ObjectAPI.js'), 'utf8');
    const apiSource = source.replace(/^import[\s\S]*?;\s*/gm, '').replace('export class ObjectAPI', 'class ObjectAPI');
    const THREE = await import(pathToFileURL(path.join(__dirname, '../engine/Core.js')).href);
    const ObjectAPI = new Function('THREE', `${apiSource}\nreturn ObjectAPI;`)(THREE);
    const api = Object.create(ObjectAPI.prototype);
    api._resolveGameObject = (target) => target;
    api._toVector3 = ({ x, y, z }) => new THREE.Vector3(Number(x) || 0, Number(y) || 0, Number(z) || 0);

    const player = {
        physicsType: 'CHARACTER',
        body: { wakeUp() {} },
        mesh: { quaternion: new THREE.Quaternion() },
        _kccDesiredVelocity: new THREE.Vector3()
    };
    const { ObjectStateNodeExecutionService } = await loadEsmModuleFromRepo(
        'engine/core/services/ObjectStateNodeExecutionService.js'
    );
    const service = new ObjectStateNodeExecutionService({ logic: { _objects: api } });
    const runtime = {
        resolveData(node, fieldId, component) {
            const value = node.data[fieldId];
            return component ? value?.[component] : value;
        },
        resolveTargetFromInput() { return player; },
        followExec() {}
    };
    const setAxis = (valueType, axisMode, singleValue) => service.handleNode({
        type: 'EDGE-set-value', data: { valueType, axisMode, singleValue, influence: 1 }
    }, runtime);

    setAxis('World Velocity', 'X', 5);
    setAxis('World Velocity', 'Z', 7);
    assert.deepEqual(player._kccDesiredVelocity.toArray(), [5, 0, 7]);

    player._kccDesiredVelocity.set(0, 0, 0);
    player.mesh.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
    setAxis('Local Velocity', 'X', 2);
    setAxis('Local Velocity', 'Y', 3);
    const localVelocity = player._kccDesiredVelocity.clone().applyQuaternion(player.mesh.quaternion.clone().invert());
    assert.ok(localVelocity.distanceTo(new THREE.Vector3(2, 3, 0)) < 1e-9);

    const writes = [];
    api.getValue = () => ({ x: 4, y: 5, z: 6 });
    api.setValue = (_target, type, value, influence) => writes.push({ type, value, influence });
    api.setValueAxis(player, 'Local Position', 'Y', 9);
    assert.deepEqual(writes.pop(), { type: 'Local Position', value: { x: 4, y: 9, z: 6 }, influence: 1 });
    api.setValueAxis(player, 'World Torque', 'Z', 8);
    assert.deepEqual(writes.pop(), { type: 'World Torque', value: { x: 0, y: 0, z: 8 }, influence: 1 });
});
