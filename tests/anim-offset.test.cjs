const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('Anim Offset applies a gizmo change to a simple object without bones', async () => {
    const { buildActionTargetChannels, getActionKeyingTargetLabelsForSelection, sampleActionTrack } =
        await loadEsmModuleFromRepo('engine/editor/animation/ActionTargetBinding.js');
    const { collectAnimOffsetDeltas, planAnimOffset, applyAnimOffsetPlan } =
        await loadEsmModuleFromRepo('engine/editor/animation/AnimOffset.js');
    const root = {
        uuid: 'cube-mesh', name: 'Cube', type: 'Mesh', children: [],
        position: { x: 4, y: 2, z: 3 },
        quaternion: { x: 0, y: 0, z: 0, w: 1 },
        scale: { x: 1, y: 1, z: 1 }
    };
    const descriptor = { kind: 'object', label: 'Cube', object: { uuid: 'cube-object', mesh: root } };
    const clip = { tracks: [{
        name: '.position', type: 'vector', times: [0, 1], values: [1, 2, 3, 2, 2, 3]
    }] };
    const channels = buildActionTargetChannels(descriptor, clip);
    const labels = new Set(getActionKeyingTargetLabelsForSelection(descriptor, ['cube-object']));
    const tracks = new Map(clip.tracks.map((track) => [track.name, track]));
    const deltas = collectAnimOffsetDeltas(
        channels, labels, tracks,
        (_channel, track) => sampleActionTrack(track, 0),
        (channel) => channel.read()
    );
    assert.deepEqual(deltas.get('.position'), [3, 0, 0]);
    applyAnimOffsetPlan(clip, planAnimOffset(clip, deltas));
    assert.deepEqual(clip.tracks[0].values, [4, 2, 3, 5, 2, 3]);
});

test('Anim Offset shifts keyed vectors and respects a smooth Preview Range fade', async () => {
    const { planAnimOffset, applyAnimOffsetPlan, animOffsetWeight } = await loadEsmModuleFromRepo('engine/editor/animation/AnimOffset.js');
    const clip = { tracks: [{ name: 'Bone.position', type: 'vector', times: [0, 0.5, 1, 1.5, 2],
        values: [0, 0, 0, 1, 0, 0, 2, 0, 0, 3, 0, 0, 4, 0, 0] }] };
    const range = { enabled: true, startFrame: 0, endFrame: 120, fadeInFrames: 60, fadeOutFrames: 60 };
    const plan = planAnimOffset(clip, new Map([['Bone.position', [2, 0, 0]]]), { range, fps: 60 });
    applyAnimOffsetPlan(clip, plan);
    assert.equal(animOffsetWeight(0, range, 60), 0);
    assert.ok(Math.abs(animOffsetWeight(0.5, range, 60) - 0.5) < 1e-9);
    assert.deepEqual([0, 3, 6, 9, 12].map((index) => clip.tracks[0].values[index]), [0, 2, 4, 4, 4]);
});

test('Anim Offset reaches every key of a selected bone when Preview Range is disabled', async () => {
    const { planAnimOffset, applyAnimOffsetPlan, animOffsetWeight } =
        await loadEsmModuleFromRepo('engine/editor/animation/AnimOffset.js');
    const clip = { tracks: [
        { name: 'Selected.position', type: 'vector', times: [0, 1, 2],
            values: [0, 0, 0, 1, 0, 0, 2, 0, 0] },
        { name: 'Other.position', type: 'vector', times: [0, 1, 2],
            values: [4, 0, 0, 5, 0, 0, 6, 0, 0] }
    ] };
    const range = { enabled: false, startFrame: 40, endFrame: 50, fadeInFrames: 5, fadeOutFrames: 5 };
    assert.equal(animOffsetWeight(0, range, 60), 1);
    assert.equal(animOffsetWeight(2, range, 60), 1);
    const plans = planAnimOffset(clip, new Map([['Selected.position', [3, 0, 0]]]), {
        range, fps: 60, currentTime: 1
    });
    applyAnimOffsetPlan(clip, plans);
    assert.deepEqual(clip.tracks[0].values, [3, 0, 0, 4, 0, 0, 5, 0, 0]);
    assert.deepEqual(clip.tracks[1].values, [4, 0, 0, 5, 0, 0, 6, 0, 0]);
});

test('Anim Offset uses quaternion rotation deltas instead of component addition', async () => {
    const { makeAnimOffsetDelta, applyAnimOffsetDelta } = await loadEsmModuleFromRepo('engine/editor/animation/AnimOffset.js');
    const quarterTurn = [0, 0, Math.SQRT1_2, Math.SQRT1_2];
    const delta = makeAnimOffsetDelta('quaternion', [0, 0, 0, 1], quarterTurn);
    const halfway = applyAnimOffsetDelta('quaternion', [0, 0, 0, 1], delta, 0.5);
    assert.ok(Math.abs(halfway[2] - Math.sin(Math.PI / 8)) < 1e-6);
    assert.ok(Math.abs(Math.hypot(...halfway) - 1) < 1e-6);
});

test('Anim Offset remaps a visual delta into a weighted additive layer without touching the base', async () => {
    const { ActionSourceModel, evaluateActionSource } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const { planAnimOffset, applyAnimOffsetPlan } = await loadEsmModuleFromRepo('engine/editor/animation/AnimOffset.js');
    const model = new ActionSourceModel({ layers: [
        { id: 'base', name: 'Base', blendMode: 'override', weight: 1,
            clip: { tracks: [{ name: 'Bone.position', type: 'vector', times: [0, 1], values: [1, 0, 0, 2, 0, 0] }] } },
        { id: 'detail', name: 'Detail', blendMode: 'additive', weight: 0.5,
            clip: { tracks: [{ name: 'Bone.position', type: 'vector', times: [0, 1], values: [0, 0, 0, 0, 0, 0] }] } }
    ] });
    model.setActiveLayer('detail');
    assert.equal(model.beginTransaction(), true);
    const plans = planAnimOffset(model.document, new Map([['Bone.position', [1, 0, 0]]]), {
        source: model.sourceDocument, layer: model.activeLayer, currentTime: 0.5
    });
    model.previewTransaction((clip) => applyAnimOffsetPlan(clip, plans));
    assert.equal(model.commitTransaction(), true);
    assert.deepEqual(model.layers[0].clip.tracks[0].values, [1, 0, 0, 2, 0, 0]);
    assert.ok(Math.abs(evaluateActionSource(model.sourceDocument, 0).get('Bone.position')[0] - 2) < 1e-6);
    assert.equal(model.undo(), true);
    assert.ok(Math.abs(evaluateActionSource(model.sourceDocument, 0).get('Bone.position')[0] - 1) < 1e-6);
});

test('Anim Offset compensates for an upper layer while editing the lower active layer', async () => {
    const { ActionSourceModel, evaluateActionSource } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const { planAnimOffset, applyAnimOffsetPlan } = await loadEsmModuleFromRepo('engine/editor/animation/AnimOffset.js');
    const model = new ActionSourceModel({ layers: [
        { id: 'base', name: 'Base', blendMode: 'override', weight: 1,
            clip: { tracks: [{ name: 'Bone.position', type: 'vector', times: [0, 1], values: [1, 0, 0, 2, 0, 0] }] } },
        { id: 'upper', name: 'Upper', blendMode: 'override', weight: 0.5,
            clip: { tracks: [{ name: 'Bone.position', type: 'vector', times: [0, 1], values: [5, 0, 0, 5, 0, 0] }] } }
    ] });
    model.setActiveLayer('base');
    const before = evaluateActionSource(model.sourceDocument, 0).get('Bone.position')[0];
    model.beginTransaction();
    const plans = planAnimOffset(model.document, new Map([['Bone.position', [1, 0, 0]]]), {
        source: model.sourceDocument, layer: model.activeLayer, currentTime: 0
    });
    model.previewTransaction((clip) => applyAnimOffsetPlan(clip, plans));
    model.commitTransaction();
    const after = evaluateActionSource(model.sourceDocument, 0).get('Bone.position')[0];
    assert.ok(Math.abs(after - before - 1) < 1e-6);
    assert.deepEqual(model.layers[1].clip.tracks[0].values, [5, 0, 0, 5, 0, 0]);
});

test('Anim Offset edits a Combine layer as a correction to the visible pose', async () => {
    const { ActionSourceModel, evaluateActionSource } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const { planAnimOffset, applyAnimOffsetPlan } = await loadEsmModuleFromRepo('engine/editor/animation/AnimOffset.js');
    const model = new ActionSourceModel({ layers: [
        { id: 'base', blendMode: 'override', weight: 1,
            clip: { tracks: [{ name: 'Bone.position', type: 'vector', times: [0, 1], values: [1, 0, 0, 2, 0, 0] }] } },
        { id: 'correction', blendMode: 'combine', weight: 0.5,
            referencePose: { 'Bone.position': [0, 0, 0] },
            clip: { tracks: [{ name: 'Bone.position', type: 'vector', times: [0, 1], values: [0, 0, 0, 0, 0, 0] }] } }
    ] });
    model.setActiveLayer('correction');
    const before = evaluateActionSource(model.sourceDocument, 0).get('Bone.position')[0];
    model.beginTransaction();
    const plans = planAnimOffset(model.document, new Map([['Bone.position', [1, 0, 0]]]), {
        source: model.sourceDocument, layer: model.activeLayer, currentTime: 0
    });
    model.previewTransaction((clip) => applyAnimOffsetPlan(clip, plans));
    model.commitTransaction();
    assert.ok(Math.abs(evaluateActionSource(model.sourceDocument, 0).get('Bone.position')[0] - before - 1) < 1e-6);
    assert.deepEqual(model.layers[0].clip.tracks[0].values, [1, 0, 0, 2, 0, 0]);
});

test('Ctrl-drag on the Preview Range ruler sets a visible fade width', async () => {
    const { ActionTimelineView } = await loadEsmModuleFromRepo('engine/editor/animation/ActionTimelineView.js');
    const view = Object.create(ActionTimelineView.prototype);
    view.fps = 60;
    view.pixelsPerSecond = 180;
    view.previewRange = { enabled: true, fadeEnabled: true, startFrame: 0, endFrame: 120, fadeInFrames: 0, fadeOutFrames: 0 };
    view.ruler = { style: {}, setPointerCapture() {}, hasPointerCapture() { return true; }, releasePointerCapture() {} };
    view._previewRangeEventFrame = (event) => event.frame;
    view.renderCanvas = () => {};
    let recorded = null;
    view.onPreviewRangeFadeChange = (fadeIn, fadeOut) => { recorded = [fadeIn, fadeOut]; };
    const event = (frame) => ({ button: 0, ctrlKey: true, pointerId: 3, frame, preventDefault() {} });
    view._onRulerPointerDown(event(35));
    assert.equal(view.drag?.kind, 'preview-fade');
    view._onRulerPointerMove(event(30));
    assert.equal(view._visiblePreviewRange().fadeInFrames, 30);
    view._onPointerUp(event(30));
    assert.deepEqual(recorded, [30, 0]);
});

test('Disabling Anim Offset hides fades and disables Ctrl fade dragging', async () => {
    const { ActionTimelineView } = await loadEsmModuleFromRepo('engine/editor/animation/ActionTimelineView.js');
    const view = Object.create(ActionTimelineView.prototype);
    view.fps = 60;
    view.pixelsPerSecond = 180;
    view.previewRange = { enabled: true, fadeEnabled: false, startFrame: 0, endFrame: 120,
        fadeInFrames: 12, fadeOutFrames: 8 };
    view.ruler = {};
    view._previewRangeEventFrame = (event) => event.frame;
    assert.equal(view._visiblePreviewRange().fadeInFrames, 0);
    assert.equal(view._visiblePreviewRange().fadeOutFrames, 0);
    assert.equal(view._previewFadeEdge({ ctrlKey: true, button: 0, frame: 15 }, view.ruler), null);
});
