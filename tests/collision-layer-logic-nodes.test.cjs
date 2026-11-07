const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

async function loadObjectAPI() {
    const source = await fs.readFile(path.join(__dirname, '../engine/core/api/ObjectAPI.js'), 'utf8');
    const withoutImports = source.replace(/^import[\s\S]*?;\s*/gm, '');
    const stubs = `
const THREE = {};
class SceneQueryService { constructor() {} }
class TransformOpsService { constructor() {} }
class BoneObject {}
`;
    return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(stubs + withoutImports)}`);
}

test('collision layer logic nodes call the shared Object API and update one layer', async () => {
    const [{ NodeRegistry }, { ObjectStateNodeExecutionService }, { ObjectAPI }, { CollisionLayers }] = await Promise.all([
        loadEsmModuleFromRepo('engine/editor/logic/NodeRegistry.js'),
        loadEsmModuleFromRepo('engine/core/services/ObjectStateNodeExecutionService.js'),
        loadObjectAPI(),
        loadEsmModuleFromRepo('engine/core/physics/CollisionGroups.js')
    ]);
    const registry = new NodeRegistry({});
    for (const type of ['EDGE-set-collision-mask', 'EDGE-set-collision-group']) {
        const config = registry.configs[type];
        assert.equal(config.category, 'Object');
        assert.equal(config.inputs.find((input) => input.id === 'target').selfFallback, true);
        assert.equal(config.inputs.find((input) => input.id === 'layer').max, 15);
    }

    const changes = [];
    const target = {
        _collisionMask: 0xffff,
        _collisionGroup: 1,
        get collisionMask() { return this._maskView ||= new CollisionLayers(this, 'collisionMask'); },
        set collisionMask(bits) { this._collisionMask = Number(bits); changes.push(['mask', bits]); },
        get collisionGroup() { return this._groupView ||= new CollisionLayers(this, 'collisionGroup'); },
        set collisionGroup(bits) { this._collisionGroup = Number(bits); changes.push(['group', bits]); }
    };
    const api = new ObjectAPI({});
    const service = new ObjectStateNodeExecutionService({ logic: { _objects: api } });
    const followed = [];
    const runtime = {
        resolveData: (node, port) => node.data[port],
        resolveTargetFromInput: () => target,
        followExec: (port) => followed.push(port)
    };

    service.handleNode({ type: 'EDGE-set-collision-mask', data: { target: null, layer: 0, enabled: false } }, runtime);
    service.handleNode({ type: 'EDGE-set-collision-group', data: { target: null, layer: 15, enabled: true } }, runtime);
    assert.equal(target.collisionMask.bits, 0xfffe);
    assert.equal(target.collisionGroup.bits, 0x8001);
    assert.deepEqual(changes, [['mask', 0xfffe], ['group', 0x8001]]);
    assert.deepEqual(followed, ['execOut', 'execOut']);

    assert.equal(api.setCollisionMask(target, 16, false), false);
    assert.equal(target.collisionMask.bits, 0xfffe);
});
