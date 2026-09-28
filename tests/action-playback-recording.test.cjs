const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('playback recording keeps observed poses and replaces duplicate-time samples', async () => {
    const { appendActionPlaybackSample, buildActionPlaybackRecordingTracks, ActionPlaybackRecorder } = await loadEsmModuleFromRepo(
        'engine/editor/animation/ActionPlaybackRecording.js'
    );
    const samples = [];
    appendActionPlaybackSample(samples, 0, [{ name: 'Band.quaternion', type: 'quaternion', values: [0, 0, 0, 1] }]);
    appendActionPlaybackSample(samples, 1 / 60, [{ name: 'Band.quaternion', type: 'quaternion', values: [0, 0, 0.1, 0.995] }]);
    appendActionPlaybackSample(samples, 1 / 60, [{ name: 'Band.quaternion', type: 'quaternion', values: [0, 0, 0.2, 0.98] }]);
    appendActionPlaybackSample(samples, 1, [{ name: 'Band.quaternion', type: 'quaternion', values: [0, 0, 0, 1] }]);
    assert.equal(samples.length, 3);
    assert.deepEqual(buildActionPlaybackRecordingTracks(samples), [{
        name: 'Band.quaternion', type: 'quaternion', interpolation: 2301,
        times: [0, 1 / 60, 1],
        values: [0, 0, 0, 1, 0, 0, 0.2, 0.98, 0, 0, 0, 1]
    }]);
    let visibleAngle = 0;
    const recorder = new ActionPlaybackRecorder([{
        name: 'Band.quaternion', type: 'quaternion', read: () => [0, 0, visibleAngle, 1]
    }], ['Band']);
    recorder.capture(0);
    visibleAngle = 0.2;
    recorder.completeCycle(1, 0);
    visibleAngle = 0.4;
    recorder.completeCycle(1, 0);
    assert.deepEqual(recorder.completedSamples.map((sample) => sample.entries[0].values[2]), [0.2, 0.4]);
    assert.equal(recorder.samples[0].entries[0].values[2], 0.4);
});

test('recording a constrained hachimaki root includes the simulated child bone', async () => {
    const { collectActionPlaybackRecordingChannels } = await loadEsmModuleFromRepo(
        'engine/editor/animation/ActionPlaybackRecording.js'
    );
    const makeBone = (name, parent = null) => ({ name, isBone: true, parent, children: [] });
    const root = makeBone('hachimaki_L');
    const first = makeBone('hachimaki_L_001', root);
    const second = makeBone('hachimaki_L_002', first);
    const tip = makeBone('hachimaki_L_003', second);
    root.children.push(first);
    first.children.push(second);
    second.children.push(tip);
    const bones = new Map([root, first, second, tip].map((bone) => [bone.name, bone]));
    const channels = [root, first, second, tip].map((bone) => ({
        name: `${bone.name}.quaternion`, type: 'quaternion', property: 'quaternion',
        isTransformChannel: true, transformTarget: bone
    }));
    const owner = {
        mesh: { getObjectByName: (name) => bones.get(name) },
        bonePhysics: [{ boneName: first.name, enabled: true, childDepth: 1 }]
    };
    assert.deepEqual(collectActionPlaybackRecordingChannels(channels, [channels[0]], owner)
        .map((channel) => channel.name), [
        'hachimaki_L.quaternion', 'hachimaki_L_001.quaternion', 'hachimaki_L_002.quaternion'
    ]);
});

test('recorded loop keys and the shortened Action Source block undo together', async () => {
    const { ActionSourceModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const model = new ActionSourceModel({
        name: 'Idle', layers: [{ name: 'Base Layer', clip: {
            name: 'Base Layer', duration: 1, tracks: [{
                name: 'Band.quaternion', type: 'quaternion', times: [0, 1],
                values: [0, 0, 0, 1, 0, 0, 0, 1]
            }]
        }, blocks: [{ type: 'keyframes', start: 0, end: 3, sourceStart: 0, timeScale: 1, enabled: true }] }]
    });
    assert.equal(model.duration, 3);
    assert.equal(model.beginTransaction(), true);
    model.previewTransaction((clip) => {
        clip.tracks[0].times = [0, 0.5, 1];
        clip.tracks[0].values = [0, 0, 0, 1, 0, 0, 0.2, 0.98, 0, 0, 0, 1];
        model.activeLayer.blocks[0].end = 1;
    });
    assert.equal(model.commitTransaction(), true);
    assert.equal(model.duration, 1);
    assert.equal(model.document.tracks[0].times.length, 3);
    assert.equal(model.undo(), true);
    assert.equal(model.duration, 3);
    assert.equal(model.document.tracks[0].times.length, 2);
});
