const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function makeClip() {
    return {
        name: 'Test',
        duration: 1,
        tracks: [
            {
                name: 'Arm.position',
                type: 'vector',
                times: [0, 0.5, 1],
                values: [0, 0, 0, 1, 2, 3, 4, 5, 6]
            },
            {
                name: '.bones[Hand].quaternion',
                type: 'quaternion',
                times: [0, 1],
                values: [0, 0, 0, 1, 0, 1, 0, 0]
            }
        ]
    };
}

test('ActionClipModel builds bone, property, and component hierarchy', async () => {
    const { buildActionHierarchy } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const hierarchy = buildActionHierarchy(makeClip());

    assert.equal(hierarchy[0].name, 'Arm');
    assert.equal(hierarchy[0].tracks[0].name, 'Position');
    assert.deepEqual(hierarchy[0].tracks[0].components.map((entry) => entry.name), ['X', 'Y', 'Z']);
    assert.equal(hierarchy[1].name, 'Hand');
    assert.equal(hierarchy[1].tracks[0].name, 'Rotation');
    assert.deepEqual(hierarchy[1].tracks[0].components.map((entry) => entry.name), ['X', 'Y', 'Z', 'W']);
});

test('ActionClipModel moves keys transactionally and supports undo', async () => {
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const model = new ActionClipModel(makeClip());
    const refs = [{ trackIndex: 0, keyIndex: 1, componentIndex: null }];

    model.beginTransaction();
    model.previewTransaction((clip) => model.moveKeys(refs, 0.25, { snapInterval: 1 / 60, snap: true }, clip));
    model.commitTransaction();

    assert.deepEqual(model.document.tracks[0].times, [0, 0.75, 1]);
    assert.equal(model.isDirty, true);
    assert.equal(model.undo(), true);
    assert.deepEqual(model.document.tracks[0].times, [0, 0.5, 1]);
});

test('Graph Editor moves one vector component without moving the other axes', async () => {
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const { sampleActionTrack } = await loadEsmModuleFromRepo('engine/editor/animation/ActionTargetBinding.js');
    const model = new ActionClipModel(makeClip());
    const ref = { trackIndex: 0, keyIndex: 1, componentIndex: 0 };
    model.beginTransaction();
    let selection = [];
    model.previewTransaction((clip) => {
        selection = model.moveKeys([ref], 0.25, { independentComponents: true }, clip);
        model.setSelection(selection);
    });
    model.commitTransaction();

    const track = model.document.tracks[0];
    assert.deepEqual(track.times, [0, 0.5, 0.75, 1]);
    assert.deepEqual(track.edgeComponentKeyMask, [
        [true, true, true], [false, true, true], [true, false, false], [true, true, true]
    ]);
    assert.deepEqual(model.selection, [{ trackIndex: 0, keyIndex: 2, componentIndex: 0 }]);
    assert.deepEqual(sampleActionTrack(track, 0.5), [2 / 3, 2, 3]);
    assert.deepEqual(sampleActionTrack(track, 0.75), [1, 3.5, 4.5]);
    assert.equal(model.undo(), true);
    assert.deepEqual(model.document.tracks[0].times, [0, 0.5, 1]);
});

test('Graph Editor deletes one component key while preserving the other axes', async () => {
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const { sampleActionTrack } = await loadEsmModuleFromRepo('engine/editor/animation/ActionTargetBinding.js');
    const model = new ActionClipModel(makeClip());
    assert.equal(model.deleteKeys([{ trackIndex: 0, keyIndex: 1, componentIndex: 0 }], {
        independentComponents: true
    }), true);
    const track = model.document.tracks[0];
    assert.deepEqual(track.times, [0, 0.5, 1]);
    assert.deepEqual(track.edgeComponentKeyMask[1], [false, true, true]);
    assert.deepEqual(sampleActionTrack(track, 0.5), [2, 2, 3]);
});

test('ActionClipModel restores selected key indices on undo and redo after reordering', async () => {
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const model = new ActionClipModel({
        name: 'Selected undo', duration: 2,
        tracks: [{ name: '.x', type: 'number', times: [0, 1, 2], values: [0, 1, 2] }]
    });
    const selected = [{ trackIndex: 0, keyIndex: 0, componentIndex: 0 }];
    model.setSelection(selected);
    assert.equal(model.beginTransaction(), true);
    model.previewTransaction((clip) => model.setSelection(model.moveKeys(selected, 3, {}, clip)));
    assert.equal(model.commitTransaction(), true);
    assert.deepEqual(model.selection, [{ trackIndex: 0, keyIndex: 2, componentIndex: 0 }]);
    assert.equal(model.undo(), true);
    assert.deepEqual(model.selection, selected);
    assert.equal(model.redo(), true);
    assert.deepEqual(model.selection, [{ trackIndex: 0, keyIndex: 2, componentIndex: 0 }]);
});

test('ActionClipModel replaces overlapping keys and rebuilds their Bezier handles', async () => {
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const { getActionCurveControlPoint } = await loadEsmModuleFromRepo('engine/shared/ActionCurveHandles.js');
    const { sampleActionTrack } = await loadEsmModuleFromRepo('engine/editor/animation/ActionTargetBinding.js');
    const makeModel = () => new ActionClipModel({
        name: 'Overlap',
        duration: 3,
        tracks: [{
            name: '.x', type: 'number', interpolation: 2302,
            times: [0, 1, 2, 3], values: [0, 10, 20, 30],
            edgeBezierHandles: [
                null,
                { in: [{ time: -0.5, value: 50 }], out: [{ time: 0.5, value: 50 }] },
                { in: [{ time: -0.5, value: -50 }], out: [{ time: 0.5, value: -50 }] },
                null
            ]
        }]
    });
    const movedRef = [{ trackIndex: 0, keyIndex: 1, componentIndex: null }];

    for (const edit of [
        (model, clip) => model.moveKeys(movedRef, 1, {}, clip),
        (model, clip) => model.scaleKeys(movedRef, 2, 0, {}, clip)
    ]) {
        const model = makeModel();
        model.beginTransaction();
        model.previewTransaction((clip) => model.setSelection(edit(model, clip)));
        assert.equal(model.commitTransaction(), true);
        const track = model.document.tracks[0];
        assert.deepEqual(track.times, [0, 2, 3]);
        assert.deepEqual(track.values, [0, 10, 30]);
        assert.deepEqual(model.selection, [{ trackIndex: 0, keyIndex: 1, componentIndex: null }]);
        assert.equal(track.edgeBezierHandles?.[1] ?? null, null);
        assert.equal(getActionCurveControlPoint(track, 1, 0, 'in').time, 2 - 2 / 2.5614);
        assert.equal(getActionCurveControlPoint(track, 1, 0, 'out').time, 2 + 1 / 2.5614);
        assert.ok(Number.isFinite(sampleActionTrack(track, 2.5)[0]));
        assert.equal(model.undo(), true);
        assert.deepEqual(model.document.tracks[0].times, [0, 1, 2, 3]);
    }

    const duplicated = makeModel();
    const duplicateRefs = duplicated.duplicateKeys(movedRef);
    duplicated.moveKeys(duplicateRefs, 1);
    assert.deepEqual(duplicated.document.tracks[0].times, [0, 1, 2, 3]);
    assert.deepEqual(duplicated.document.tracks[0].values, [0, 10, 10, 30]);
});

test('ActionClipModel permits inserting, moving, and pasting keys before frame zero', async () => {
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const model = new ActionClipModel(makeClip());

    assert.equal(model.insertKeyframes([{ name: '.opacity', type: 'number', values: [0.5] }], -1), true);
    assert.deepEqual(model.document.tracks[2].times, [-1]);

    const firstPositionKey = [{ trackIndex: 0, keyIndex: 0, componentIndex: null }];
    model.beginTransaction();
    model.previewTransaction((clip) => model.moveKeys(firstPositionKey, -0.5, {
        snap: true,
        snapInterval: 0.25
    }, clip));
    assert.equal(model.commitTransaction(), true);
    assert.equal(model.document.tracks[0].times[0], -0.5);

    model.setSelection([{ trackIndex: 0, keyIndex: 0, componentIndex: null }]);
    model.copyKeys();
    assert.equal(model.pasteKeys(-2), true);
    assert.equal(model.document.tracks[0].times[0], -2);
    assert.equal(model.document.duration, 1);
});

test('ActionClipModel scales selected keys in time around their midpoint', async () => {
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const clip = makeClip();
    clip.tracks[0].edgeBezierHandles = [
        null,
        { in: [{ time: -0.1, value: 0 }, null, null], out: [{ time: 0.2, value: 1 }, null, null] },
        null
    ];
    const model = new ActionClipModel(clip);
    const refs = [
        { trackIndex: 0, keyIndex: 0, componentIndex: null },
        { trackIndex: 0, keyIndex: 1, componentIndex: null },
        { trackIndex: 0, keyIndex: 2, componentIndex: null }
    ];

    model.beginTransaction();
    let nextSelection = [];
    model.previewTransaction((document) => {
        nextSelection = model.scaleKeys(refs, 2, 0.5, { snapInterval: 1 / 60, snap: true }, document);
    });
    model.setSelection(nextSelection);
    assert.equal(model.commitTransaction(), true);

    assert.deepEqual(model.document.tracks[0].times, [-0.5, 0.5, 1.5]);
    assert.equal(model.document.tracks[0].edgeBezierHandles[1].in[0].time, -0.2);
    assert.equal(model.document.tracks[0].edgeBezierHandles[1].out[0].time, 0.4);
    assert.equal(model.selection.length, 3);
});

test('ActionClipModel restores key selection indices when a modal edit is cancelled', async () => {
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const model = new ActionClipModel(makeClip());
    const originalSelection = [{ trackIndex: 0, keyIndex: 0, componentIndex: null }];
    model.setSelection(originalSelection);
    model.beginTransaction();
    let movedSelection = [];
    model.previewTransaction((document) => {
        movedSelection = model.moveKeys(originalSelection, 2, { snapInterval: 1 / 60, snap: true }, document);
    });
    model.setSelection(movedSelection);

    assert.notDeepEqual(model.selection, originalSelection);
    assert.equal(model.cancelTransaction(), true);
    assert.deepEqual(model.document.tracks[0].times, [0, 0.5, 1]);
    assert.deepEqual(model.selection, originalSelection);
});

test('ActionClipModel shrinks duration when the final keyframe moves earlier', async () => {
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const model = new ActionClipModel({
        name: 'Move final key',
        duration: 2,
        tracks: [{ name: '.x', type: 'number', times: [0, 2], values: [0, 10] }]
    });
    const finalKey = [{ trackIndex: 0, keyIndex: 1, componentIndex: null }];

    model.beginTransaction();
    model.previewTransaction((clip) => model.moveKeys(finalKey, -1, { snapInterval: 1 / 60, snap: true }, clip));
    assert.equal(model.commitTransaction(), true);

    assert.deepEqual(model.document.tracks[0].times, [0, 1]);
    assert.equal(model.document.duration, 1);
});

test('ActionClipModel copies and pastes only the selected graph component', async () => {
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const model = new ActionClipModel(makeClip());
    model.setSelection([{ trackIndex: 0, keyIndex: 1, componentIndex: 0 }]);

    model.copyKeys();
    assert.equal(model.pasteKeys(1.5), true);
    assert.deepEqual(model.document.tracks[0].times, [0, 0.5, 1, 1.5]);
    assert.deepEqual(model.document.tracks[0].values.slice(-3), [1, 5, 6]);
    assert.deepEqual(model.document.tracks[0].edgeComponentKeyMask.at(-1), [true, false, false]);
    model.setSelection([{ trackIndex: 0, keyIndex: 0, componentIndex: 1 }]);
    model.copyKeys();
    assert.equal(model.pasteKeys(1.5), true);
    assert.deepEqual(model.document.tracks[0].edgeComponentKeyMask.at(-1), [true, true, false]);
    assert.deepEqual(model.document.tracks[0].values.slice(-3), [1, 0, 6]);
    assert.equal(model.deleteKeys(), true);
    assert.deepEqual(model.document.tracks[0].times, [0, 0.5, 1]);
});

test('keying a complete vector after a graph edit keeps component masks aligned', async () => {
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const model = new ActionClipModel(makeClip());
    model.moveKeys([{ trackIndex: 0, keyIndex: 1, componentIndex: 0 }], 0.25, {
        independentComponents: true
    });
    assert.equal(model.insertKeyframes([{ name: 'Arm.position', values: [7, 8, 9] }], 0.6), true);
    const track = model.document.tracks[0];
    const insertedIndex = track.times.indexOf(0.6);
    assert.deepEqual(track.edgeComponentKeyMask[insertedIndex], [true, true, true]);
    assert.deepEqual(track.values.slice(insertedIndex * 3, insertedIndex * 3 + 3), [7, 8, 9]);
});

test('ActionClipModel Mix paste replaces the shared frame of repeated Bezier cycles', async () => {
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const { sampleActionCurveSegment, getActionCurveHandleOffset } = await loadEsmModuleFromRepo('engine/shared/ActionCurveHandles.js');
    const model = new ActionClipModel({
        name: 'Bone bob',
        tracks: [{
            name: '.bones[Root].position',
            type: 'vector',
            interpolation: 2302,
            times: [0, 0.25, 0.5, 0.75, 1],
            values: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, -1, 0, 0, 0, 0]
        }]
    });
    model.setSelection([0, 1, 2, 3, 4].map((keyIndex) => ({ trackIndex: 0, keyIndex, componentIndex: null })));
    model.copyKeys();
    assert.equal(model.pasteKeys(1), true);

    const track = model.document.tracks[0];
    assert.deepEqual(track.times, [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]);
    assert.equal(track.values[4 * 3 + 1], 0);
    assert.equal(getActionCurveHandleOffset(track, 4, 1, 'in').value, -1 / 2.5614);
    assert.equal(getActionCurveHandleOffset(track, 4, 1, 'out').value, 1 / 2.5614);
    assert.equal(sampleActionCurveSegment(track, 3, 4, 1, 1), 0);
    assert.equal(sampleActionCurveSegment(track, 4, 5, 1, 1), 0);
    assert.deepEqual(model.selection.map(({ keyIndex }) => keyIndex), [4, 5, 6, 7, 8]);
});

test('ActionClipModel Mix paste replaces key handles and interpolation at the target frame', async () => {
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const pastedHandle = { time: 0.2, value: 0.5 };
    const model = new ActionClipModel({
        name: 'Handle paste',
        tracks: [{
            name: '.position',
            type: 'number',
            interpolation: 2302,
            times: [0, 1],
            values: [2, 3],
            edgeBezierHandles: [{ in: [null], out: [pastedHandle] }, { in: [null], out: [null] }],
            edgeKeyInterpolations: [2301, 2302]
        }]
    });
    model.setSelection([{ trackIndex: 0, keyIndex: 0, componentIndex: null }]);
    model.copyKeys();
    assert.equal(model.pasteKeys(1), true);
    assert.deepEqual(model.document.tracks[0].times, [0, 1]);
    assert.deepEqual(model.document.tracks[0].values, [2, 2]);
    assert.deepEqual(model.document.tracks[0].edgeBezierHandles[1].out[0], pastedHandle);
    assert.equal(model.document.tracks[0].edgeKeyInterpolations[1], 2301);
});

test('ActionClipModel duplicates selected keys as independently movable copies', async () => {
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const model = new ActionClipModel(makeClip());
    const sourceRefs = [{ trackIndex: 0, keyIndex: 1, componentIndex: null }];

    model.beginTransaction();
    let duplicateRefs = [];
    model.previewTransaction((clip) => {
        duplicateRefs = model.duplicateKeys(sourceRefs, clip);
        duplicateRefs = model.moveKeys(duplicateRefs, 0.25, { snapInterval: 1 / 60, snap: true }, clip);
    });
    model.setSelection(duplicateRefs);
    assert.equal(model.commitTransaction(), true);

    assert.deepEqual(model.document.tracks[0].times, [0, 0.5, 0.75, 1]);
    assert.deepEqual(model.document.tracks[0].values.slice(6, 9), [1, 2, 3]);
    assert.deepEqual(model.selection, [{ trackIndex: 0, keyIndex: 2, componentIndex: null }]);
});

test('ActionClipModel shrinks duration after deleting the final keyframe', async () => {
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const model = new ActionClipModel({
        name: 'Shrinking action',
        duration: 2,
        tracks: [
            { name: '.position', type: 'vector', times: [0, 2], values: [0, 0, 0, 2, 2, 2] },
            { name: '.scale', type: 'vector', times: [0, 1], values: [1, 1, 1, 2, 2, 2] }
        ]
    });

    assert.equal(model.deleteKeys([{ trackIndex: 0, keyIndex: 1, componentIndex: null }]), true);
    assert.equal(model.document.duration, 1);
});

test('ActionClipModel preserves uncommon external animation sample rates', async () => {
    const { estimateActionFrameRate } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const times = Array.from({ length: 14 }, (_entry, index) => Math.fround(index / 65));

    assert.equal(estimateActionFrameRate({ tracks: [{ times }] }), 65);
});

test('ActionClipModel removes consecutive duplicate keys from selected tracks with undo support', async () => {
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const model = new ActionClipModel({
        name: 'Duplicates',
        duration: 1,
        tracks: [
            {
                name: 'Arm.position',
                type: 'vector',
                times: [0, 0.25, 0.5, 1],
                values: [0, 0, 0, 0, 0, 0, 1, 2, 3, 1, 2, 3]
            },
            {
                name: 'Hand.scale',
                type: 'vector',
                times: [0, 1],
                values: [1, 1, 1, 1, 1, 1]
            }
        ]
    });

    assert.equal(model.removeConsecutiveDuplicateKeys([0]), 2);
    assert.deepEqual(model.document.tracks[0].times, [0, 0.5]);
    assert.deepEqual(model.document.tracks[0].values, [0, 0, 0, 1, 2, 3]);
    assert.deepEqual(model.document.tracks[1].times, [0, 1]);
    assert.equal(model.undo(), true);
    assert.deepEqual(model.document.tracks[0].times, [0, 0.25, 0.5, 1]);
});

test('ActionClipModel serializes supported Three.js interpolation modes', async () => {
    const { ActionClipModel, getTrackInterpolation, getSupportedTrackInterpolations } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const model = new ActionClipModel(makeClip());

    assert.equal(model.setInterpolation([0], 'constant'), true);
    assert.equal(model.document.tracks[0].interpolation, 2300);
    assert.equal(getTrackInterpolation(model.document.tracks[0]), 'constant');
    assert.equal(model.setInterpolation([0], 'linear'), true);
    assert.equal(Object.hasOwn(model.document.tracks[0], 'interpolation'), false);
    assert.deepEqual(getSupportedTrackInterpolations(model.document.tracks[1]), ['constant', 'linear', 'smooth']);
    assert.equal(model.setInterpolation([1], 'smooth'), true);
    assert.equal(getTrackInterpolation(model.document.tracks[1]), 'smooth');
    assert.doesNotThrow(() => JSON.parse(model.serialize()));
});

test('ActionClipModel applies Bezier to vector and quaternion bone channels together', async () => {
    const { ActionClipModel, getTrackInterpolation } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const model = new ActionClipModel(makeClip());

    assert.equal(model.setInterpolation([0, 1], 'smooth'), true);
    assert.equal(getTrackInterpolation(model.document.tracks[0]), 'smooth');
    assert.equal(getTrackInterpolation(model.document.tracks[1]), 'smooth');
});

test('ActionClipModel applies and resets interpolation on individual selected keyframes', async () => {
    const { ActionClipModel, getKeyframeInterpolation } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const model = new ActionClipModel(makeClip());
    assert.equal(model.setInterpolation([0], 'smooth'), true);
    model.setCurveHandle(
        { trackIndex: 0, keyIndex: 1, componentIndex: 0 },
        'out',
        { time: 0.1, value: 2 }
    );

    const refs = [
        { trackIndex: 0, keyIndex: 0, componentIndex: 0 },
        { trackIndex: 0, keyIndex: 1, componentIndex: 0 },
        { trackIndex: 0, keyIndex: 1, componentIndex: 1 }
    ];
    assert.equal(model.setKeyframeInterpolation(refs, 'constant'), true);
    assert.deepEqual(model.document.tracks[0].edgeKeyInterpolations, [2300, 2300, null]);
    assert.equal(getKeyframeInterpolation(model.document.tracks[0], 0), 'constant');
    assert.equal(getKeyframeInterpolation(model.document.tracks[0], 1), 'constant');
    assert.equal(getKeyframeInterpolation(model.document.tracks[0], 2), 'smooth');
    assert.equal(model.document.tracks[0].edgeBezierHandles, undefined);

    assert.equal(model.setKeyframeInterpolation([refs[0]], 'linear'), true);
    assert.equal(getKeyframeInterpolation(model.document.tracks[0], 0), 'linear');
    assert.match(model.serialize(), /"edgeKeyInterpolations"/);

    model.beginTransaction();
    model.previewTransaction((clip) => model.moveKeys([refs[0]], 0.75, { snap: false }, clip));
    assert.equal(model.commitTransaction(), true);
    assert.deepEqual(model.document.tracks[0].times, [0.5, 0.75, 1]);
    assert.deepEqual(model.document.tracks[0].edgeKeyInterpolations, [2300, 2301, null]);

    assert.equal(model.setInterpolation([0], 'smooth'), true);
    assert.equal(model.document.tracks[0].edgeKeyInterpolations, undefined);
    assert.equal(getKeyframeInterpolation(model.document.tracks[0], 0), 'smooth');
});

test('ActionClipModel treats bool and string tracks as constant-only', async () => {
    const { ActionClipModel, getTrackInterpolation, getSupportedTrackInterpolations } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const clip = makeClip();
    clip.tracks.push({ name: 'Arm.visible', type: 'bool', times: [0, 1], values: [true, false] });
    const model = new ActionClipModel(clip);
    const boolTrack = model.document.tracks[2];

    assert.equal(getTrackInterpolation(boolTrack), 'constant');
    assert.deepEqual(getSupportedTrackInterpolations(boolTrack), ['constant']);
    assert.equal(model.setInterpolation([2], 'linear'), false);
});

test('ActionClipModel persists free Bezier handles with keyframe edits', async () => {
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const model = new ActionClipModel(makeClip());
    const ref = { trackIndex: 0, keyIndex: 1, componentIndex: 0 };

    model.beginTransaction();
    model.previewTransaction((clip) => model.setCurveHandle(ref, 'out', { time: 0.2, value: 3 }, clip));
    assert.equal(model.commitTransaction(), true);
    assert.deepEqual(model.document.tracks[0].edgeBezierHandles[1].out[0], { time: 0.2, value: 3 });

    model.beginTransaction();
    model.previewTransaction((clip) => model.moveKeys([ref], 0.25, { fps: 60, snap: true }, clip));
    model.commitTransaction();
    assert.deepEqual(model.document.tracks[0].edgeBezierHandles[1].out[0], { time: 0.2, value: 3 });
    assert.match(model.serialize(), /"edgeBezierHandles"/);
});

test('ActionClipModel exposes virtual target channels without changing the action', async () => {
    const { buildActionHierarchy } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const clip = { name: 'Empty', duration: 0, tracks: [] };
    const hierarchy = buildActionHierarchy(clip, [{
        name: '.position',
        label: 'Position',
        type: 'vector',
        targetLabel: 'Cube'
    }]);

    assert.equal(clip.tracks.length, 0);
    assert.equal(hierarchy[0].name, 'Cube');
    assert.equal(hierarchy[0].tracks[0].virtual, true);
    assert.deepEqual(hierarchy[0].tracks[0].components.map((entry) => entry.name), ['X', 'Y', 'Z']);
});

test('ActionClipModel groups stored and virtual channels under the bound target', async () => {
    const { buildActionHierarchy } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const clip = {
        name: 'Cube Action',
        duration: 0,
        tracks: [{ name: '.position', type: 'vector', times: [0], values: [0, 0, 0] }]
    };
    const channels = [
        { name: '.position', label: 'Position', type: 'vector', targetLabel: 'Cube' },
        { name: '.scale', label: 'Scale', type: 'vector', targetLabel: 'Cube' }
    ];
    const hierarchy = buildActionHierarchy(clip, channels);

    assert.equal(hierarchy.length, 1);
    assert.equal(hierarchy[0].name, 'Cube');
    assert.deepEqual(hierarchy[0].tracks.map((track) => track.name), ['Position', 'Scale']);
});

test('ActionClipModel inserts and replaces sampled target keyframes transactionally', async () => {
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const model = new ActionClipModel({ name: 'Object Action', duration: 0, tracks: [] });

    assert.equal(model.insertKeyframes([{ name: '.position', type: 'vector', values: [1, 2, 3] }], 0.5), true);
    assert.deepEqual(model.document.tracks[0], {
        name: '.position',
        type: 'vector',
        interpolation: 2302,
        times: [0.5],
        values: [1, 2, 3]
    });
    assert.equal(model.insertKeyframes([{ name: '.position', type: 'vector', values: [4, 5, 6] }], 0.5), true);
    assert.deepEqual(model.document.tracks[0].times, [0.5]);
    assert.deepEqual(model.document.tracks[0].values, [4, 5, 6]);
    assert.equal(model.undo(), true);
    assert.deepEqual(model.document.tracks[0].values, [1, 2, 3]);
});

test('inserting a key inside a constant segment keeps the outgoing segment constant', async () => {
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const { sampleActionTrack } = await loadEsmModuleFromRepo('engine/editor/animation/ActionTargetBinding.js');
    const model = new ActionClipModel({
        name: 'Ball', duration: 1,
        tracks: [{
            name: '.position', type: 'vector', interpolation: 2302,
            times: [0.48333333333333334, 1],
            values: [-1, 0, 0, -2, 1, 0],
            edgeKeyInterpolations: [2300, null]
        }]
    });
    assert.equal(model.insertKeyframes([{
        name: '.position', type: 'vector', values: [-1, 0, 0]
    }], 0.7666666666666666), true);
    const track = model.document.tracks[0];
    assert.deepEqual(track.edgeKeyInterpolations, [2300, 2300, null]);
    assert.deepEqual(sampleActionTrack(track, 0.9), [-1, 0, 0]);
});

test('ActionClipModel defaults every new transform track to Bezier', async () => {
    const { ActionClipModel, getTrackInterpolation } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const model = new ActionClipModel({ name: 'Transform defaults', duration: 0, tracks: [] });

    model.insertKeyframes([
        { name: '.position', type: 'vector', values: [1, 2, 3] },
        { name: '.quaternion', type: 'quaternion', values: [0, 0, 0, 1] }
    ], 0);

    assert.equal(getTrackInterpolation(model.document.tracks[0]), 'smooth');
    assert.equal(getTrackInterpolation(model.document.tracks[1]), 'smooth');
});

test('ActionClipModel stabilizes recorded quaternion signs and keeps the change undoable', async () => {
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const model = new ActionClipModel({ name: 'Quaternion continuity', duration: 0, tracks: [] });
    const halfRootThree = Math.sqrt(3) / 2;

    model.insertKeyframes([{ name: '.bones[Root].quaternion', type: 'quaternion', values: [0, halfRootThree, 0, 0.5] }], 1);
    model.insertKeyframes([{ name: '.bones[Root].quaternion', type: 'quaternion', values: [0, -halfRootThree, 0, 0.5] }], 2);

    const track = model.document.tracks[0];
    assert.ok(track.values[5] > 0);
    assert.ok(track.values[7] < 0);
    assert.equal(model.undo(), true);
    assert.deepEqual(model.document.tracks[0].times, [1]);
    assert.equal(model.redo(), true);
    assert.ok(model.document.tracks[0].values[5] > 0);
});

test('ActionClipModel changes an existing transform track to Bezier when a new key is inserted', async () => {
    const { ActionClipModel, getTrackInterpolation } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const model = new ActionClipModel({
        name: 'Legacy linear transform',
        duration: 0,
        tracks: [{ name: '.position', type: 'vector', times: [0], values: [0, 0, 0] }]
    });

    assert.equal(getTrackInterpolation(model.document.tracks[0]), 'linear');
    assert.equal(model.insertKeyframes([{ name: '.position', type: 'vector', values: [1, 2, 3] }], 1), true);
    assert.equal(getTrackInterpolation(model.document.tracks[0]), 'smooth');
});
