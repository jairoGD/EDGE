const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function makeSource() {
    return {
        assetType: 'edge-action-source',
        version: 1,
        name: 'Layered Motion',
        fps: 30,
        layers: [
            {
                id: 'base',
                name: 'Base',
                blendMode: 'override',
                weight: 1,
                clip: {
                    name: 'Base',
                    duration: 1,
                    tracks: [{
                        name: 'Object.position',
                        type: 'vector',
                        times: [0, 1],
                        values: [0, 0, 0, 2, 0, 0]
                    }]
                },
                blocks: [{ id: 'base-block', type: 'keyframes', start: 0, end: null, sourceStart: 0, timeScale: 1 }]
            },
            {
                id: 'detail',
                name: 'Detail',
                blendMode: 'additive',
                weight: 0.5,
                referencePose: { 'Object.position': [0, 0, 0] },
                clip: {
                    name: 'Detail',
                    duration: 1,
                    tracks: [{
                        name: 'Object.position',
                        type: 'vector',
                        times: [0, 1],
                        values: [0, 0, 0, 0, 4, 0]
                    }]
                },
                blocks: [{ id: 'detail-block', type: 'keyframes', start: 0, end: null, sourceStart: 0, timeScale: 1 }]
            }
        ],
        constraints: []
    };
}

test('keyframes copy between Action Sources and Actions without changing the source', async () => {
    const { ActionSourceModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const sourceData = makeSource();
    sourceData.layers[0].clip.tracks = [
        { name: '.bones[Hand.L].position', type: 'vector', times: [0.25], values: [1, 2, 3] },
        { name: '.bones[Hand.R].position', type: 'vector', times: [0.75], values: [4, 5, 6] }
    ];
    const source = new ActionSourceModel(sourceData);
    const selected = [0, 1].map((trackIndex) => ({ trackIndex, keyIndex: 0 }));
    const copied = source.copyKeys(selected);
    const action = new ActionClipModel({ name: 'Destination', duration: 0, tracks: [] });
    assert.equal(action.pasteKeys(2, { clipboard: copied }), true);
    assert.deepEqual(action.document.tracks.map((track) => track.times), [[2], [2.5]]);
    assert.deepEqual(action.document.tracks.map((track) => track.values), [[1, 2, 3], [4, 5, 6]]);
    assert.deepEqual(source.document.tracks.map((track) => track.times), [[0.25], [0.75]]);

    const copiedBack = action.copyKeys(selected);
    const targetData = makeSource();
    targetData.layers.forEach((layer) => { layer.clip.tracks = []; });
    const target = new ActionSourceModel(targetData);
    assert.equal(target.pasteKeys(3, { clipboard: copiedBack }), true);
    assert.deepEqual(target.document.tracks.map((track) => track.times), [[3], [3.5]]);
    assert.equal(target.undo(), true);
    assert.deepEqual(target.document.tracks, []);
});

test('ActionSource normalizes non-destructive layers and builds a binding clip', async () => {
    const { normalizeActionSourceData, buildActionSourceBindingClip } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const source = normalizeActionSourceData(makeSource());
    const bindingClip = buildActionSourceBindingClip(source);

    assert.equal(source.assetType, 'edge-action-source');
    assert.equal(source.version, 1);
    assert.equal(source.layers.length, 2);
    assert.equal(source.duration, 1);
    assert.equal(bindingClip.tracks.length, 1);
    assert.equal(bindingClip.tracks[0].name, 'Object.position');

    const defaultModes = normalizeActionSourceData({
        layers: [{ name: 'Base' }, { name: 'Layer 2' }]
    }).layers.map((layer) => layer.blendMode);
    assert.deepEqual(defaultModes, ['override', 'combine']);
});

test('ActionSource saves and evaluates independent component key times', async () => {
    const { ActionSourceModel, evaluateActionSource } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const source = makeSource();
    source.layers = [source.layers[0]];
    source.layers[0].clip.tracks[0] = {
        name: 'Object.position', type: 'vector', times: [0, 0.5, 0.75, 1],
        values: [0, 0, 0, 0, 2, 3, 1, 2, 3, 4, 5, 6],
        edgeComponentKeyMask: [
            [true, true, true], [false, true, true], [true, false, false], [true, true, true]
        ]
    };
    const reloaded = new ActionSourceModel(JSON.parse(new ActionSourceModel(source).serialize()));
    assert.deepEqual(reloaded.sourceDocument.layers[0].clip.tracks[0].edgeComponentKeyMask[2], [true, false, false]);
    assert.deepEqual(evaluateActionSource(reloaded.sourceDocument, 0.75).get('Object.position'), [1, 3.5, 4.5]);
});

test('IK keys survive a disabled constraint and are removed only with the constraint', async () => {
    const { ActionSourceModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const source = makeSource();
    for (const layer of source.layers) {
        layer.clip.tracks.push({
            name: '.ik[foot_L][target].position', type: 'vector', times: [0, 1],
            values: [1, 2, 3, 4, 5, 6]
        });
        layer.clip.tracks.push({
            name: '.ik[foot_R][pole].position', type: 'vector', times: [0], values: [7, 8, 9]
        });
    }
    const model = new ActionSourceModel(source);
    const savedWhileDisabled = new ActionSourceModel(JSON.parse(model.serialize()));
    assert.equal(savedWhileDisabled.layers.every((layer) => layer.clip.tracks
        .some((track) => track.name === '.ik[foot_L][target].position')), true);

    assert.equal(savedWhileDisabled.removeIKTracks('foot_L'), true);
    const reloaded = new ActionSourceModel(JSON.parse(savedWhileDisabled.serialize()));
    assert.equal(reloaded.layers.every((layer) => layer.clip.tracks
        .every((track) => track.name !== '.ik[foot_L][target].position')), true);
    assert.equal(reloaded.layers.every((layer) => layer.clip.tracks
        .some((track) => track.name === '.ik[foot_R][pole].position')), true);
    assert.equal(savedWhileDisabled.removeIKTracks('foot_L'), false);
});

test('ActionSource evaluates override and additive layers together', async () => {
    const { evaluateActionSource, normalizeActionSourceData } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const source = normalizeActionSourceData(makeSource());
    const values = evaluateActionSource(source, 1, new Map([['Object.position', [10, 0, 0]]]));

    assert.deepEqual(values.get('Object.position').map((value) => Number(value.toFixed(6))), [2, 2, 0]);
    source.layers[1].muted = true;
    assert.deepEqual(evaluateActionSource(source, 1).get('Object.position'), [2, 0, 0]);
});

test('Keying a lower layer does not bake the upper layer into its keys', async () => {
    const { ActionSourceModel, evaluateActionSource } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const model = new ActionSourceModel({
        layers: [
            {
                id: 'base', name: 'Base', blendMode: 'override', weight: 1,
                clip: { tracks: [{ name: 'Bone.position', type: 'vector', times: [0, 1], values: [1, 0, 0, 3, 0, 0] }] }
            },
            {
                id: 'correction', name: 'Correction', blendMode: 'combine', weight: 1,
                referencePose: { 'Bone.position': [0, 0, 0] },
                clip: { tracks: [{ name: 'Bone.position', type: 'vector', times: [0, 1], values: [0.2, 0, 0, 0.2, 0, 0] }] }
            }
        ]
    });
    const baseValues = new Map([['Bone.position', [0, 0, 0]]]);
    const poseBefore = evaluateActionSource(model.sourceDocument, 0.5, baseValues).get('Bone.position');
    assert.ok(Math.abs(poseBefore[0] - 2.2) < 1e-6);
    assert.equal(model.insertKeyframes([{ name: 'Bone.position', type: 'vector', values: poseBefore }], 0.5, baseValues, { fromComposedPose: true }), true);
    assert.ok(Math.abs(model.document.tracks[0].values[3] - 2) < 1e-6);
    assert.ok(Math.abs(evaluateActionSource(model.sourceDocument, 0.5, baseValues).get('Bone.position')[0] - 2.2) < 1e-6);

    assert.equal(model.insertKeyframes([{ name: 'Bone.position', type: 'vector', values: [4.2, 0, 0] }], 0.5, baseValues, { fromComposedPose: true }), true);
    assert.ok(Math.abs(model.document.tracks[0].values[3] - 4) < 1e-6);
    assert.ok(Math.abs(evaluateActionSource(model.sourceDocument, 0.5, baseValues).get('Bone.position')[0] - 4.2) < 1e-6);
    assert.equal(model.undo(), true);
    assert.ok(Math.abs(model.document.tracks[0].values[3] - 2) < 1e-6);
});

test('Keying beneath a partially weighted Override layer preserves the visible pose', async () => {
    const { ActionSourceModel, evaluateActionSource } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const model = new ActionSourceModel({ layers: [
        { id: 'base', blendMode: 'override', weight: 1,
            clip: { tracks: [{ name: 'Bone.position', type: 'vector', times: [0, 1], values: [1, 0, 0, 3, 0, 0] }] } },
        { id: 'top', blendMode: 'override', weight: 0.5,
            clip: { tracks: [{ name: 'Bone.position', type: 'vector', times: [0, 1], values: [6, 0, 0, 6, 0, 0] }] } }
    ] });
    const baseValues = new Map([['Bone.position', [0, 0, 0]]]);
    const visible = evaluateActionSource(model.sourceDocument, 0.5, baseValues).get('Bone.position');
    assert.equal(visible[0], 4);
    assert.equal(model.insertKeyframes([{ name: 'Bone.position', type: 'vector', values: visible }], 0.5, baseValues, { fromComposedPose: true }), true);
    assert.equal(model.document.tracks[0].values[3], 2);
    assert.equal(model.insertKeyframes([{ name: 'Bone.position', type: 'vector', values: [5, 0, 0] }], 0.5, baseValues, { fromComposedPose: true }), true);
    assert.equal(model.document.tracks[0].values[3], 4);
    assert.equal(evaluateActionSource(model.sourceDocument, 0.5, baseValues).get('Bone.position')[0], 5);
});

test('Keying a lower bone rotation removes the upper Combine rotation', async () => {
    const { ActionSourceModel, evaluateActionSource } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const sine = Math.sin(Math.PI / 12);
    const cosine = Math.cos(Math.PI / 12);
    const correction = [0, sine, 0, cosine];
    const model = new ActionSourceModel({ layers: [
        { id: 'base', blendMode: 'override', weight: 1,
            clip: { tracks: [{ name: 'Bone.quaternion', type: 'quaternion', times: [0, 1], values: [0, 0, 0, 1, 0, 0, 0, 1] }] } },
        { id: 'top', blendMode: 'combine', weight: 1,
            clip: { tracks: [{ name: 'Bone.quaternion', type: 'quaternion', times: [0, 1], values: [...correction, ...correction] }] } }
    ] });
    const visible = evaluateActionSource(model.sourceDocument, 0.5).get('Bone.quaternion');
    assert.equal(model.insertKeyframes([{ name: 'Bone.quaternion', type: 'quaternion', values: visible }], 0.5, new Map(), { fromComposedPose: true }), true);
    assert.deepEqual(model.document.tracks[0].values.slice(4, 8), [0, 0, 0, 1]);
    const desired = [0, 0, Math.sin(Math.PI / 6), Math.cos(Math.PI / 6)];
    assert.equal(model.insertKeyframes([{ name: 'Bone.quaternion', type: 'quaternion', values: desired }], 0.5, new Map(), { fromComposedPose: true }), true);
    const result = evaluateActionSource(model.sourceDocument, 0.5).get('Bone.quaternion');
    const dot = Math.abs(result.reduce((sum, value, index) => sum + value * desired[index], 0));
    assert.ok(dot > 1 - 1e-7);
});

test('Keying below an Additive layer keeps that layer out of the authored key', async () => {
    const { ActionSourceModel, evaluateActionSource } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const model = new ActionSourceModel(makeSource());
    const visible = evaluateActionSource(model.sourceDocument, 0.5).get('Object.position');
    assert.deepEqual(visible, [1, 1, 0]);
    assert.equal(model.insertKeyframes([{ name: 'Object.position', type: 'vector', values: visible }], 0.5, new Map(), { fromComposedPose: true }), true);
    assert.deepEqual(model.document.tracks[0].values.slice(3, 6), [1, 0, 0]);
    assert.equal(model.insertKeyframes([{ name: 'Object.position', type: 'vector', values: [3, 2, 0] }], 0.5, new Map(), { fromComposedPose: true }), true);
    assert.deepEqual(model.document.tracks[0].values.slice(3, 6), [3, 1, 0]);
    assert.deepEqual(evaluateActionSource(model.sourceDocument, 0.5).get('Object.position'), [3, 2, 0]);
});

test('ActionSource property strips evaluate independently and edit as one undoable operation', async () => {
    const {
        ActionSourceModel,
        evaluateActionSourcePropertyStrips
    } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const model = new ActionSourceModel(makeSource());
    const target = {
        kind: 'bone-constraint',
        ownerId: 'rig-1',
        boneName: 'Foot.R',
        constraintType: 'inverseKinematics',
        property: 'enabled'
    };
    const ref = model.addPropertyStrip({
        label: 'Foot.R (Enable IK)',
        valueType: 'boolean',
        value: true,
        defaultValue: false,
        target
    }, 2, 1);

    assert.ok(ref);
    assert.equal(model.duration, 3);
    assert.equal(evaluateActionSourcePropertyStrips(model.sourceDocument, 1)[0].value, false);
    assert.equal(evaluateActionSourcePropertyStrips(model.sourceDocument, 2.5)[0].value, true);

    assert.equal(model.beginPropertyStripTransaction(), true);
    const moved = model.previewPropertyStripTransform([ref], {
        kind: 'move',
        deltaTime: 1,
        snap: false
    });
    assert.deepEqual(moved, [ref]);
    assert.equal(model.commitPropertyStripTransaction(), true);
    assert.equal(model.getPropertyStripChannels()[0].strips[0].start, 3);
    assert.equal(model.undo(), true);
    assert.equal(model.getPropertyStripChannels()[0].strips[0].start, 2);
    assert.equal(model.redo(), true);
    assert.equal(model.getPropertyStripChannels()[0].strips[0].start, 3);

    assert.equal(model.beginPropertyStripTransaction(), true);
    const duplicates = model.previewPropertyStripTransform([ref], {
        kind: 'move',
        duplicate: true,
        deltaTime: 2,
        snap: false
    });
    assert.equal(duplicates.length, 1);
    assert.notEqual(duplicates[0].stripId, ref.stripId);
    assert.equal(model.commitPropertyStripTransaction(), true);
    assert.equal(model.getPropertyStripChannels()[0].strips.length, 2);
    assert.equal(model.deletePropertyStrips(duplicates), true);
    assert.equal(model.getPropertyStripChannels()[0].strips.length, 1);

    model.addPropertyStrip({
        label: 'Hand (Child Of A)',
        valueType: 'boolean',
        value: true,
        defaultValue: false,
        target: { ...target, constraintType: 'childOf', constraintId: 'child-a' }
    }, 0, 1);
    model.addPropertyStrip({
        label: 'Hand (Child Of B)',
        valueType: 'boolean',
        value: true,
        defaultValue: false,
        target: { ...target, constraintType: 'childOf', constraintId: 'child-b' }
    }, 0, 1);
    assert.equal(model.getPropertyStripChannels().length, 3);
});

test('one Bone Physics strip channel evaluates all selected bones', async () => {
    const { ActionSourceModel, evaluateActionSourcePropertyStrips } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const model = new ActionSourceModel(makeSource());
    const group = {
        kind: 'bone-constraint-group', ownerId: 'rig-1', boneNames: ['Hair.L', 'Hair.R'],
        constraintType: 'bonePhysics', property: 'enabled'
    };
    model.addPropertyStrip({ label: 'Hair.L +1 (Enable Simulation)', valueType: 'boolean',
        value: true, defaultValue: false, target: group }, 1, 1);
    assert.equal(model.getPropertyStripChannels().length, 1);
    assert.deepEqual(evaluateActionSourcePropertyStrips(model.sourceDocument, 0).map((entry) =>
        [entry.target.boneName, entry.value]), [['Hair.L', false], ['Hair.R', false]]);
    assert.deepEqual(evaluateActionSourcePropertyStrips(model.sourceDocument, 1.5).map((entry) =>
        [entry.target.boneName, entry.value]), [['Hair.L', true], ['Hair.R', true]]);
    model.addPropertyStrip({ label: 'Same group', value: true, target: { ...group, boneNames: ['Hair.R', 'Hair.L'] } }, 3, 1);
    assert.equal(model.getPropertyStripChannels().length, 1);
    assert.equal(model.getPropertyStripChannels()[0].strips.length, 2);
});

test('Constraint strip edge resizing changes one boundary, snaps, and remains undoable', async () => {
    const { ActionSourceModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const model = new ActionSourceModel(makeSource());
    const ref = model.addPropertyStrip({
        label: 'Child Of',
        valueType: 'boolean',
        value: true,
        defaultValue: false,
        target: { kind: 'bone-constraint', ownerId: 'rig', boneName: 'Hand', constraintType: 'childOf', property: 'enabled' }
    }, 2, 2);
    const strip = () => model.getPropertyStripChannels()[0].strips[0];

    assert.equal(model.beginPropertyStripTransaction(), true);
    model.previewPropertyStripTransform([ref], { kind: 'resize-start', deltaTime: 0.53, snap: true, snapInterval: 0.5 });
    assert.equal(strip().start, 2.5);
    assert.equal(strip().end, 4);
    assert.equal(model.commitPropertyStripTransaction(), true);

    assert.equal(model.beginPropertyStripTransaction(), true);
    model.previewPropertyStripTransform([ref], { kind: 'resize-end', deltaTime: -10, snap: false });
    assert.equal(strip().start, 2.5);
    assert.equal(strip().end, 2.5 + 1 / 30);
    assert.equal(model.commitPropertyStripTransaction(), true);
    assert.equal(model.undo(), true);
    assert.equal(strip().end, 4);
    assert.equal(model.redo(), true);
    assert.equal(strip().end, 2.5 + 1 / 30);
});

test('ActionSource Combine uses delta, proportional scale, and quaternion composition', async () => {
    const { evaluateActionSource, normalizeActionSourceData } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const source = normalizeActionSourceData({
        name: 'Combine Motion',
        layers: [
            {
                id: 'base',
                name: 'Base',
                blendMode: 'override',
                clip: {
                    duration: 1,
                    tracks: [
                        { name: 'Object.position', type: 'vector', times: [0], values: [10, 0, 0] },
                        { name: 'Object.scale', type: 'vector', times: [0], values: [2, 2, 2] },
                        { name: 'Object.quaternion', type: 'quaternion', times: [0], values: [0, 0, 0, 1] }
                    ]
                }
            },
            {
                id: 'detail',
                name: 'Detail',
                blendMode: 'combine',
                weight: 0.5,
                referencePose: {
                    'Object.position': [2, 0, 0],
                    'Object.scale': [2, 2, 2]
                },
                clip: {
                    duration: 1,
                    tracks: [
                        { name: 'Object.position', type: 'vector', times: [0], values: [4, 0, 0] },
                        { name: 'Object.scale', type: 'vector', times: [0], values: [8, 8, 8] },
                        { name: 'Object.quaternion', type: 'quaternion', times: [0], values: [0, 0, 1, 0] }
                    ]
                }
            }
        ]
    });
    const values = evaluateActionSource(source, 0);

    assert.deepEqual(values.get('Object.position'), [11, 0, 0]);
    assert.deepEqual(values.get('Object.scale'), [4, 4, 4]);
    assert.ok(Math.abs(values.get('Object.quaternion')[2] - Math.SQRT1_2) < 1e-6);
    assert.ok(Math.abs(values.get('Object.quaternion')[3] - Math.SQRT1_2) < 1e-6);

    source.layers[1].blendMode = 'additive';
    assert.deepEqual(evaluateActionSource(source, 0).get('Object.position'), [12, 0, 0]);
});

test('ActionSource remaps inserted Combine keys to corrections over the lower stack', async () => {
    const { ActionSourceModel, evaluateActionSource, normalizeActionSourceData } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const source = normalizeActionSourceData({
        name: 'Combine Keying',
        layers: [
            {
                id: 'base',
                name: 'Base',
                blendMode: 'override',
                clip: {
                    duration: 1,
                    tracks: [
                        { name: 'Object.position', type: 'vector', times: [0], values: [10, 0, 0] },
                        { name: 'Object.scale', type: 'vector', times: [0], values: [2, 2, 2] },
                        { name: 'Object.quaternion', type: 'quaternion', times: [0], values: [0, 0, Math.SQRT1_2, Math.SQRT1_2] }
                    ]
                }
            },
            {
                id: 'detail',
                name: 'Detail',
                blendMode: 'combine',
                weight: 0.5,
                referencePose: {
                    'Object.position': [2, 0, 0],
                    'Object.scale': [2, 2, 2]
                },
                clip: { duration: 0, tracks: [] }
            }
        ]
    });
    const model = new ActionSourceModel(source);
    model.setActiveLayer('detail');

    assert.equal(model.insertKeyframes([
        { name: 'Object.position', type: 'vector', values: [13, 0, 0] },
        { name: 'Object.scale', type: 'vector', values: [8, 8, 8] },
        { name: 'Object.quaternion', type: 'quaternion', values: [0, 0, 1, 0] }
    ], 0), true);

    assert.deepEqual(model.document.tracks[0].values, [8, 0, 0]);
    assert.deepEqual(model.document.tracks[1].values, [32, 32, 32]);
    const evaluated = evaluateActionSource(model.sourceDocument, 0);
    assert.deepEqual(evaluated.get('Object.position'), [13, 0, 0]);
    assert.deepEqual(evaluated.get('Object.scale'), [8, 8, 8]);
    assert.ok(Math.abs(evaluated.get('Object.quaternion')[2] - 1) < 1e-6);
    assert.ok(Math.abs(evaluated.get('Object.quaternion')[3]) < 1e-6);
});

test('ActionSourceModel edits the active layer and supports source-wide undo', async () => {
    const { ActionSourceModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const model = new ActionSourceModel(makeSource());

    assert.equal(model.activeLayer.name, 'Base');
    const added = model.addLayer('Upper Body');
    assert.equal(model.layers.length, 3);
    assert.equal(model.activeLayerId, added.id);
    assert.equal(added.blendMode, 'combine');
    assert.equal(model.insertKeyframes([{ name: 'Object.position', type: 'vector', values: [4, 5, 6] }], 0.5), true);
    assert.equal(model.document.tracks[0].times[0], 0.5);
    assert.equal(model.undo(), true);
    assert.equal(model.document.tracks.length, 0);
    assert.equal(model.undo(), true);
    assert.equal(model.layers.length, 2);
});

test('ActionSourceModel merges the active layer down as one undoable baked result', async () => {
    const { ActionSourceModel, evaluateActionSource } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const model = new ActionSourceModel(makeSource());
    model.setActiveLayer('detail');
    const sampleTimes = Array.from({ length: 31 }, (_entry, frame) => frame / 30);
    const before = sampleTimes.map((time) => (
        evaluateActionSource(model.sourceDocument, time).get('Object.position')
    ));

    assert.equal(model.canMergeActiveLayerDown(), true);
    assert.equal(model.mergeActiveLayerDown({ fps: 30 }), true);
    assert.equal(model.layers.length, 1);
    assert.equal(model.activeLayerId, 'base');
    assert.equal(model.activeLayer.blendMode, 'override');
    assert.equal(model.activeLayer.weight, 1);
    assert.equal(model.activeLayer.clip.tracks[0].times.length, 2);
    sampleTimes.forEach((time, index) => {
        const after = evaluateActionSource(model.sourceDocument, time).get('Object.position');
        assert.deepEqual(
            after.map((value) => Number(value.toFixed(7))),
            before[index].map((value) => Number(value.toFixed(7)))
        );
    });

    assert.equal(model.undo(), true);
    assert.equal(model.layers.length, 2);
    assert.equal(model.activeLayerId, 'detail');
    assert.equal(model.redo(), true);
    assert.equal(model.layers.length, 1);
    assert.equal(model.activeLayerId, 'base');
});

test('ActionSourceModel merge bake honors smart reduction and frame sampling interval', async () => {
    const { ActionSourceModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const fullBake = new ActionSourceModel(makeSource());
    fullBake.setActiveLayer('detail');

    assert.equal(fullBake.mergeActiveLayerDown({
        fps: 30,
        simplify: false,
        sampleIntervalFrames: 2
    }), true);
    assert.equal(fullBake.activeLayer.clip.tracks[0].times.length, 16);
    assert.deepEqual(fullBake.activeLayer.clip.tracks[0].times.slice(0, 3), [0, 0.066666667, 0.133333333]);
    assert.equal(fullBake.activeLayer.clip.tracks[0].times.at(-1), 1);

    const smartBake = new ActionSourceModel(makeSource());
    smartBake.setActiveLayer('detail');
    assert.equal(smartBake.mergeActiveLayerDown({
        fps: 30,
        simplify: true,
        relativeTolerance: 0.001,
        sampleIntervalFrames: 2
    }), true);
    assert.equal(smartBake.activeLayer.clip.tracks[0].times.length, 2);
});

test('ActionSourceModel Available Keys preserves lower-only keyframes and full bake remains optional', async () => {
    const { ActionSourceModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const source = makeSource();
    source.layers[0].clip.tracks.push({
        name: 'Foot.position', type: 'vector', interpolation: 2302,
        times: [0, 0.4, 1],
        values: [0, 0, 0, 1, 0, 0, 2, 0, 0],
        edgeKeyInterpolations: [2302, 2301, null]
    });

    const available = new ActionSourceModel(source);
    available.setActiveLayer('detail');
    const originalFoot = structuredClone(available.layers[0].clip.tracks.find((track) => track.name === 'Foot.position'));
    assert.equal(available.mergeActiveLayerDown({ fps: 30, simplify: false }), true);
    const retainedFoot = available.activeLayer.clip.tracks.find((track) => track.name === 'Foot.position');
    const bakedObject = available.activeLayer.clip.tracks.find((track) => track.name === 'Object.position');
    assert.deepEqual(retainedFoot, originalFoot);
    assert.equal(bakedObject.times.length, 31);

    const full = new ActionSourceModel(source);
    full.setActiveLayer('detail');
    assert.equal(full.mergeActiveLayerDown({ fps: 30, simplify: false, availableKeys: false }), true);
    assert.equal(full.activeLayer.clip.tracks.find((track) => track.name === 'Foot.position').times.length, 31);
});

test('ActionSourceModel prevents merge-down on the base layer and across locked layers', async () => {
    const { ActionSourceModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const model = new ActionSourceModel(makeSource());
    assert.equal(model.canMergeActiveLayerDown(), false);
    assert.equal(model.mergeActiveLayerDown(), false);

    model.setActiveLayer('detail');
    model.layers[0].locked = true;
    assert.equal(model.canMergeActiveLayerDown(), false);
    assert.equal(model.mergeActiveLayerDown(), false);
    assert.equal(model.layers.length, 2);
});

test('merging a full base layer keeps its block open for later keyframes', async () => {
    const { ActionSourceModel, evaluateActionSource } = await loadEsmModuleFromRepo(
        'engine/editor/animation/ActionSourceModel.js'
    );
    const model = new ActionSourceModel(makeSource());
    model.setActiveLayer('detail');
    assert.equal(model.mergeActiveLayerDown({ fps: 30 }), true);
    assert.equal(model.activeLayer.blocks[0].end, null);
    assert.equal(model.insertKeyframes([
        { name: 'Object.position', type: 'vector', values: [9, 0, 0] }
    ], 3), true);
    assert.equal(model.duration, 3);
    assert.deepEqual(evaluateActionSource(model.sourceDocument, 3).get('Object.position'), [9, 0, 0]);
});

test('ActionSource merge-down preserves offset blocks, scale, and quaternion composition', async () => {
    const { ActionSourceModel, evaluateActionSource } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const source = makeSource();
    source.layers[0].clip.tracks.push(
        { name: 'Object.scale', type: 'vector', times: [0, 1], values: [1, 1, 1, 2, 2, 2] },
        { name: 'Object.quaternion', type: 'quaternion', times: [0, 1], values: [0, 0, 0, 1, 0, 0, Math.SQRT1_2, Math.SQRT1_2] }
    );
    source.layers[1].blendMode = 'combine';
    source.layers[1].referencePose['Object.scale'] = [1, 1, 1];
    source.layers[1].clip.tracks.push(
        { name: 'Object.scale', type: 'vector', times: [0, 1], values: [1, 1, 1, 1.5, 1.5, 1.5] },
        { name: 'Object.quaternion', type: 'quaternion', times: [0, 1], values: [0, 0, 0, 1, Math.SQRT1_2, 0, 0, Math.SQRT1_2] }
    );
    source.layers[0].blocks[0].start = 0.5;
    source.layers[1].blocks[0].start = 1;
    const model = new ActionSourceModel(source);
    model.setActiveLayer('detail');
    const sampleTimes = Array.from({ length: 16 }, (_entry, frame) => 0.5 + frame / 10);
    const before = sampleTimes.map((time) => evaluateActionSource(model.sourceDocument, time));

    assert.equal(model.mergeActiveLayerDown({ fps: 10 }), true);
    sampleTimes.forEach((time, timeIndex) => {
        const after = evaluateActionSource(model.sourceDocument, time);
        ['Object.position', 'Object.scale', 'Object.quaternion'].forEach((name) => {
            const expected = before[timeIndex].get(name);
            const actual = after.get(name);
            if (name === 'Object.quaternion') {
                const dot = Math.abs(actual.reduce((sum, value, index) => sum + value * expected[index], 0));
                const angularError = 2 * Math.acos(Math.max(-1, Math.min(1, dot)));
                assert.ok(angularError <= (0.1 * Math.PI / 180) + 1e-7);
                return;
            }
            const error = Math.sqrt(actual.reduce((sum, value, index) => {
                const delta = value - expected[index];
                return sum + delta * delta;
            }, 0));
            assert.ok(error <= 0.003);
        });
    });
    model.activeLayer.clip.tracks.forEach((track) => {
        assert.ok(track.times.length < sampleTimes.length);
    });
    assert.ok(model.activeLayer.clip.tracks.find((track) => track.name === 'Object.quaternion').times.length > 2);
    assert.equal(evaluateActionSource(model.sourceDocument, 0.25).size, 0);
    assert.equal(evaluateActionSource(model.sourceDocument, 2.25).size, 0);
});

test('ActionSourceModel keeps a clicked key selected when a drag transaction is cancelled', async () => {
    const { ActionSourceModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const model = new ActionSourceModel(makeSource());
    const selection = [{ trackIndex: 0, keyIndex: 1, componentIndex: null }];

    model.setSelection(selection);
    assert.equal(model.beginTransaction(), true);
    assert.equal(model.cancelTransaction(), true);

    assert.deepEqual(model.selection, selection);
});

test('ActionSourceModel restores selected keys on undo and redo of a layer edit', async () => {
    const { ActionSourceModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const model = new ActionSourceModel(makeSource());
    const selected = [{ trackIndex: 0, keyIndex: 0, componentIndex: 0 }];
    model.setSelection(selected);
    assert.equal(model.beginTransaction(), true);
    model.previewTransaction((clip) => model.setSelection(model.moveKeys(selected, 2, {}, clip)));
    assert.equal(model.commitTransaction(), true);
    assert.deepEqual(model.selection, [{ trackIndex: 0, keyIndex: 1, componentIndex: 0 }]);
    assert.equal(model.undo(), true);
    assert.deepEqual(model.selection, selected);
    assert.equal(model.redo(), true);
    assert.deepEqual(model.selection, [{ trackIndex: 0, keyIndex: 1, componentIndex: 0 }]);
});

test('ActionSourceModel stores per-keyframe interpolation and supports undo', async () => {
    const { ActionSourceModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const model = new ActionSourceModel(makeSource());
    const refs = [
        { trackIndex: 0, keyIndex: 0, componentIndex: 0 },
        { trackIndex: 0, keyIndex: 1, componentIndex: 0 }
    ];

    assert.equal(model.setKeyframeInterpolation(refs, 'constant'), true);
    assert.deepEqual(model.document.tracks[0].edgeKeyInterpolations, [2300, 2300]);
    assert.deepEqual(model.activeLayer.clip.edgeKeyInterpolations, undefined);
    assert.deepEqual(model.activeLayer.clip.tracks[0].edgeKeyInterpolations, [2300, 2300]);
    assert.equal(model.undo(), true);
    assert.equal(model.document.tracks[0].edgeKeyInterpolations, undefined);
});

test('ActionSource preview writes the composed pose to object and bone channels', async () => {
    const { applyActionSourceTargetPreview, normalizeActionSourceData } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const source = normalizeActionSourceData(makeSource());
    const target = { value: [0, 0, 0] };
    let afterWrites = 0;
    let afterBatchWrites = 0;
    const channel = {
        name: 'Object.position',
        afterWrite() { afterWrites += 1; },
        afterBatchWrite() { afterBatchWrites += 1; },
        write(values) {
            target.value = values.slice();
            return true;
        }
    };
    const applied = applyActionSourceTargetPreview(source, [channel], 1, [{ channel, values: [0, 0, 0] }]);

    assert.equal(applied.length, 1);
    assert.equal(afterWrites, 1);
    assert.equal(afterBatchWrites, 1);
    assert.deepEqual(target.value.map((value) => Number(value.toFixed(6))), [2, 2, 0]);

    source.layers.forEach((layer) => { layer.blocks[0].end = 0.5; });
    target.value = [7, 8, 9];
    applyActionSourceTargetPreview(source, [channel], 0.75, [{ channel, values: [7, 8, 9] }]);
    assert.deepEqual(target.value, [7, 8, 9]);
});

test('ActionSource preview keeps the live pose when no layer contributes at the current time', async () => {
    const { applyActionSourceTargetPreview, normalizeActionSourceData } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const source = normalizeActionSourceData(makeSource());
    source.layers.forEach((layer) => { layer.clip.tracks = []; });
    let writes = 0;
    const target = { value: [4, 5, 6] };
    const channel = {
        name: 'Object.position',
        write(values) {
            writes += 1;
            target.value = values.slice();
            return true;
        }
    };

    const applied = applyActionSourceTargetPreview(source, [channel], 10, [{ channel, values: [0, 0, 0] }]);

    assert.deepEqual(applied, []);
    assert.equal(writes, 0);
    assert.deepEqual(target.value, [4, 5, 6]);
});

test('ActionSource preview composes root motion before applying IK in its reference space', async () => {
    const { applyActionSourceTargetPreview, normalizeActionSourceData } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const source = normalizeActionSourceData(makeSource());
    source.layers[0].clip.tracks = [
        { name: 'Foot.ik.position', type: 'vector', times: [0], values: [3, 0, 0] }
    ];
    source.layers[1].clip.tracks = [
        { name: 'Root.position', type: 'vector', times: [0], values: [8, 0, 0] }
    ];
    source.layers[1].blendMode = 'override';
    source.layers[1].weight = 1;
    const events = [];
    const state = { root: 0 };
    const rootUpdate = { updateMatrixWorld() { events.push('root-matrix'); } };
    const ikChannel = {
        name: 'Foot.ik.position',
        previewOrder: 100,
        write(values) {
            assert.equal(state.root, 8);
            events.push('ik-write');
            assert.deepEqual(values, [3, 0, 0]);
            return true;
        },
        afterWrite() { events.push('ik-sync'); },
        afterBatchWrite() { events.push('ik-solve'); }
    };
    const rootChannel = {
        name: 'Root.position',
        updateRoot: rootUpdate,
        write(values) {
            state.root = values[0];
            return true;
        }
    };

    const applied = applyActionSourceTargetPreview(source, [ikChannel, rootChannel], 0, [
        { channel: ikChannel, values: [0, 0, 0] },
        { channel: rootChannel, values: [0, 0, 0] }
    ]);

    assert.equal(applied.length, 2);
    assert.deepEqual(events, ['root-matrix', 'ik-write', 'ik-sync', 'ik-solve']);
});
