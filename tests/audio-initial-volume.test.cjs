const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

function createAudioFixture() {
    const calls = [];
    const gainParam = {
        value: 1,
        cancelScheduledValues(time) {
            calls.push(['cancel', time]);
        },
        setValueAtTime(value, time) {
            this.value = value;
            calls.push(['immediate', value, time]);
        },
        setTargetAtTime(value, time, constant) {
            this.value = value;
            calls.push(['target', value, time, constant]);
        }
    };
    const gainNode = {
        gain: gainParam,
        connect() {}
    };
    const context = {
        currentTime: 12.5,
        createGain: () => gainNode
    };
    const listener = {
        context,
        getInput: () => ({})
    };
    return { calls, gainParam, listener };
}

test('new audio applies a zero initial volume immediately before playback', async () => {
    const { Audio } = await loadEsmModuleFromRepo('engine/audio/Audio.js');
    const fixture = createAudioFixture();
    const sound = new Audio(fixture.listener);

    sound.setVolume(0);

    assert.equal(sound.isPlaying, false);
    assert.equal(fixture.gainParam.value, 0);
    assert.deepEqual(fixture.calls, [
        ['cancel', 12.5],
        ['immediate', 0, 12.5]
    ]);
});

test('volume changes keep a short smoothing ramp while audio is playing', async () => {
    const { Audio } = await loadEsmModuleFromRepo('engine/audio/Audio.js');
    const fixture = createAudioFixture();
    const sound = new Audio(fixture.listener);
    sound.isPlaying = true;

    sound.setVolume(0.25);

    assert.deepEqual(fixture.calls, [
        ['target', 0.25, 12.5, 0.01]
    ]);
});

test('Engine configures sound volume before starting the audio source', async () => {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8');
    const playSoundStart = source.indexOf('    async playSound(options = {}) {');
    const playSoundEnd = source.indexOf('    relativizePath(path)', playSoundStart);
    const playSoundSource = source.slice(playSoundStart, playSoundEnd);
    const volumeIndex = playSoundSource.indexOf('sound.setVolume(volume);');
    const playIndex = playSoundSource.indexOf('sound.play();');

    assert.ok(volumeIndex >= 0, 'sound volume setup was not found');
    assert.ok(playIndex > volumeIndex, 'sound must receive its initial volume before play()');
});
