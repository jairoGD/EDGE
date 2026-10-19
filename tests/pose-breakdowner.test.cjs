const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function channel(name, type, property, original) {
    return { name, type, property, read: () => original.slice() };
}

test('Pose Breakdowner blends selected bone channels between neighboring keyed poses', async () => {
    const { createPoseBreakdownContext, samplePoseBreakdown } = await loadEsmModuleFromRepo('engine/editor/animation/PoseBreakdowner.js');
    const clip = { tracks: [
        { name: 'Arm.L.position', type: 'vector', times: [0, 2], values: [0, 0, 0, 10, 20, 30] },
        { name: 'Arm.R.position', type: 'vector', times: [0, 2], values: [2, 2, 2, 12, 12, 12] }
    ] };
    const selected = [channel('Arm.L.position', 'vector', 'position', [4, 6, 8])];
    const context = createPoseBreakdownContext({ clip, channels: selected, time: 1 });
    assert.equal(context.previous, 0);
    assert.equal(context.next, 2);
    assert.deepEqual(samplePoseBreakdown(context, 0).map((entry) => entry.values), [[0, 0, 0]]);
    assert.deepEqual(samplePoseBreakdown(context, 0.5).map((entry) => entry.values), [[5, 10, 15]]);
    assert.deepEqual(samplePoseBreakdown(context, 1).map((entry) => entry.values), [[10, 20, 30]]);
    assert.deepEqual(samplePoseBreakdown(context, 0.5, 'G', 'Y').map((entry) => entry.values), [[4, 10, 8]]);
    assert.deepEqual(samplePoseBreakdown(context, 0.5, 'R'), []);
});

test('Pose Breakdowner interpolates rotations by the shortest quaternion arc', async () => {
    const { createPoseBreakdownContext, samplePoseBreakdown } = await loadEsmModuleFromRepo('engine/editor/animation/PoseBreakdowner.js');
    const clip = { tracks: [{
        name: 'Hand.quaternion', type: 'quaternion', times: [0, 2], values: [0, 0, 0, 1, 0, 0, 1, 0]
    }] };
    const selected = [channel('Hand.quaternion', 'quaternion', 'quaternion', [0, 0, 0, 1])];
    const context = createPoseBreakdownContext({ clip, channels: selected, time: 1 });
    const halfway = samplePoseBreakdown(context, 0.5)[0].values;
    assert.ok(Math.abs(halfway[2] - Math.SQRT1_2) < 1e-6);
    assert.ok(Math.abs(halfway[3] - Math.SQRT1_2) < 1e-6);
    const xOnly = samplePoseBreakdown(context, 0.5, 'R', 'X')[0].values;
    assert.ok(Math.abs(xOnly[2]) < 1e-6);
    assert.ok(Math.abs(xOnly[3] - 1) < 1e-6);
});

test('Pose Breakdowner uses composed Action Source values and mapped block times', async () => {
    const { createPoseBreakdownContext, samplePoseBreakdown } = await loadEsmModuleFromRepo('engine/editor/animation/PoseBreakdowner.js');
    const track = { name: 'Arm.position', type: 'vector', times: [0, 2], values: [0, 0, 0, 10, 0, 0] };
    const block = { type: 'keyframes', start: 4, end: 6, sourceStart: 0, timeScale: 1, enabled: true };
    const source = { layers: [
        {
            id: 'base', blendMode: 'override', weight: 1, muted: false, solo: false,
            clip: { duration: 2, tracks: [track] }, blocks: [block]
        },
        {
            id: 'upper', blendMode: 'override', weight: 1, muted: false, solo: false,
            clip: { duration: 2, tracks: [{
                name: 'Arm.position', type: 'vector', times: [0, 2], values: [2, 0, 0, 12, 0, 0]
            }] },
            blocks: [block]
        }
    ] };
    const selected = [channel('Arm.position', 'vector', 'position', [3, 0, 0])];
    const context = createPoseBreakdownContext({ clip: { tracks: [track] }, source, channels: selected, time: 5 });
    assert.equal(context.previous, 4);
    assert.equal(context.next, 6);
    assert.deepEqual(samplePoseBreakdown(context, 0.5)[0].values, [7, 0, 0]);
});

test('Pose Breakdowner requires keys on both sides of the playhead', async () => {
    const { createPoseBreakdownContext } = await loadEsmModuleFromRepo('engine/editor/animation/PoseBreakdowner.js');
    const clip = { tracks: [{ name: 'Arm.position', type: 'vector', times: [0, 2], values: [0, 0, 0, 1, 0, 0] }] };
    const selected = [channel('Arm.position', 'vector', 'position', [0, 0, 0])];
    assert.equal(createPoseBreakdownContext({ clip, channels: selected, time: 0 }), null);
    assert.equal(createPoseBreakdownContext({ clip, channels: selected, time: 3 }), null);
});

test('confirming a breakdown inserts one undoable keyframe edit', async () => {
    const { createPoseBreakdownContext, samplePoseBreakdown } = await loadEsmModuleFromRepo('engine/editor/animation/PoseBreakdowner.js');
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const model = new ActionClipModel({
        name: 'Idle', duration: 2,
        tracks: [{ name: 'Arm.position', type: 'vector', times: [0, 2], values: [0, 0, 0, 10, 0, 0] }]
    });
    const selected = [channel('Arm.position', 'vector', 'position', [0, 0, 0])];
    const context = createPoseBreakdownContext({ clip: model.document, channels: selected, time: 1 });
    const entries = samplePoseBreakdown(context, 0.5).map(({ name, type, values }) => ({ name, type, values }));
    assert.equal(model.insertKeyframes(entries, 1), true);
    assert.equal(model.undoStack.length, 1);
    assert.deepEqual(model.document.tracks[0].times, [0, 1, 2]);
    model.undo();
    assert.deepEqual(model.document.tracks[0].times, [0, 2]);
    model.redo();
    assert.deepEqual(model.document.tracks[0].times, [0, 1, 2]);
});
