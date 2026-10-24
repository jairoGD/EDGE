const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('switching Action Sources updates the IK reference before each source writes its handler keys', async () => {
    const { applyActionSourceTargetPreview } = await loadEsmModuleFromRepo(
        'engine/editor/animation/ActionSourceModel.js'
    );
    let bonePosition = 0;
    let ikReference = 0;
    const handlerWrites = [];
    const channels = [
        {
            name: 'Root.position', previewOrder: 0,
            updateRoot: { updateMatrixWorld() {} },
            write(values) { bonePosition = values[0]; return true; }
        },
        {
            name: '.ik[Hand][target].position', previewOrder: 100,
            beforeBatchWrite() { ikReference = bonePosition; },
            write(values) { handlerWrites.push({ reference: ikReference, position: values[0] }); return true; }
        }
    ];
    const source = (bone, handle) => ({
        layers: [{
            weight: 1, blendMode: 'override',
            clip: { duration: 1, tracks: [
                { name: '.ik[Hand][target].position', type: 'vector', times: [0], values: [handle, 0, 0] },
                { name: 'Root.position', type: 'vector', times: [0], values: [bone, 0, 0] }
            ] },
            blocks: [{ type: 'keyframes', start: 0, end: null, sourceStart: 0, timeScale: 1, enabled: true }]
        }]
    });

    applyActionSourceTargetPreview(source(1, 10), channels, 0);
    applyActionSourceTargetPreview(source(2, 20), channels, 0);
    assert.deepEqual(handlerWrites, [
        { reference: 1, position: 10 },
        { reference: 2, position: 20 }
    ]);
});

test('IK handler channels request a solver refresh before their keyed transforms are written', async () => {
    const { buildActionTargetChannels } = await loadEsmModuleFromRepo(
        'engine/editor/animation/ActionTargetBinding.js'
    );
    let refreshes = 0;
    const handle = {
        uuid: 'editor-ik-handle:rig:Hand:target', isEditorIKHandle: true,
        editorIKBoneName: 'Hand', editorIKHandleType: 'target', mesh: {}
    };
    const descriptor = {
        kind: 'object', label: 'Rig', object: { mesh: { name: 'Rig', children: [] } },
        getEditorIKHandles: () => [handle], updateEditorIK: () => { refreshes += 1; }
    };
    const channels = buildActionTargetChannels(descriptor, {
        tracks: [{ name: '.ik[Hand][target].position', type: 'vector', times: [0], values: [1, 2, 3] }]
    });
    const channel = channels.find((entry) => entry.name === '.ik[Hand][target].position');
    assert.equal(channel.ikHandle, handle);
    channel.beforeBatchWrite();
    assert.equal(refreshes, 1);
});

test('Action clips also refresh the IK reference after bone keys and before handler keys', async () => {
    const { applyActionTargetPreview } = await loadEsmModuleFromRepo(
        'engine/editor/animation/ActionTargetBinding.js'
    );
    const writes = [];
    let reference = 0;
    const channels = [
        { name: 'Root.position', write(values) { reference = values[0]; return true; } },
        {
            name: '.ik[Hand][target].position', previewOrder: 100,
            beforeBatchWrite() { writes.push(`refresh:${reference}`); },
            write(values) { writes.push(`handle:${values[0]}`); return true; }
        }
    ];
    applyActionTargetPreview({ tracks: [
        { name: '.ik[Hand][target].position', type: 'vector', times: [0], values: [8, 0, 0] },
        { name: 'Root.position', type: 'vector', times: [0], values: [4, 0, 0] }
    ] }, channels, 0);
    assert.deepEqual(writes, ['refresh:4', 'handle:8']);
});

test('switching sources updates disabled IK target and pole values before the constraint is enabled', async () => {
    const { buildActionTargetChannels } = await loadEsmModuleFromRepo(
        'engine/editor/animation/ActionTargetBinding.js'
    );
    const { applyActionSourceTargetPreview } = await loadEsmModuleFromRepo(
        'engine/editor/animation/ActionSourceModel.js'
    );
    const bone = { name: 'foot_L', isBone: true, children: [] };
    const mesh = { name: 'Rig', children: [bone], traverse(callback) { callback(this); callback(bone); } };
    const owner = { mesh, editorBoneIK: [{ boneName: 'foot_L', enabled: false }] };
    const descriptor = { kind: 'object', label: 'Rig', object: owner, getEditorIKHandles: () => [] };
    const source = (target, pole) => ({
        layers: [{
            weight: 1, blendMode: 'override',
            clip: { duration: 1, tracks: [
                { name: '.ik[foot_L][target].position', type: 'vector', times: [0], values: target },
                { name: '.ik[foot_L][pole].position', type: 'vector', times: [0], values: pole }
            ] },
            blocks: [{ type: 'keyframes', start: 0, end: null, sourceStart: 0, timeScale: 1, enabled: true }]
        }]
    });
    const channels = buildActionTargetChannels(descriptor, source([1, 2, 3], [4, 5, 6]).layers[0].clip);
    applyActionSourceTargetPreview(source([1, 2, 3], [4, 5, 6]), channels, 0);
    applyActionSourceTargetPreview(source([7, 8, 9], [10, 11, 12]), channels, 0);
    assert.deepEqual(owner.editorBoneIK[0].targetPosition, { x: 7, y: 8, z: 9 });
    assert.deepEqual(owner.editorBoneIK[0].polePosition, { x: 10, y: 11, z: 12 });
    assert.equal(owner.editorBoneIK[0].enabled, false);
});
