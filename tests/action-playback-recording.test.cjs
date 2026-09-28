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
    }]);
    recorder.capture(0);
    visibleAngle = 0.2;
    recorder.completeCycle(1, 0);
    visibleAngle = 0.4;
    recorder.completeCycle(1, 0);
    assert.deepEqual(recorder.completedSamples.map((sample) => sample.entries[0].values[2]), [0.2, 0.4]);
    assert.equal(recorder.samples[0].entries[0].values[2], 0.4);
});

test('Rec records all transform channels without the filter and only timeline-visible channels with it', async () => {
    const { collectActionPlaybackRecordingChannels, ActionPlaybackRecorder } = await loadEsmModuleFromRepo(
        'engine/editor/animation/ActionPlaybackRecording.js'
    );
    const bones = ['hachimaki_L', 'hachimaki_L_001', 'hachimaki_L_002'];
    const channels = bones.map((name) => ({
        name: `${name}.quaternion`, type: 'quaternion', property: 'quaternion',
        isTransformChannel: true, transformTarget: { name }, read: () => [0, 0, 0, 1]
    }));
    channels.push({ name: 'Bone Physics.enabled', isTransformChannel: false });
    assert.deepEqual(collectActionPlaybackRecordingChannels(channels).map((channel) => channel.name),
        bones.map((name) => `${name}.quaternion`));

    const visibleNames = new Set(['hachimaki_L.quaternion']);
    const visibleChannels = collectActionPlaybackRecordingChannels(channels, visibleNames);
    assert.deepEqual(visibleChannels.map((channel) => channel.name), ['hachimaki_L.quaternion']);
    visibleNames.clear(); // A later selection change cannot alter an active recording.
    const recorder = new ActionPlaybackRecorder(visibleChannels);
    recorder.capture(0);
    assert.deepEqual(recorder.samples[0].entries.map((entry) => entry.name), ['hachimaki_L.quaternion']);
    assert.deepEqual(collectActionPlaybackRecordingChannels(channels, new Set()), []);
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
