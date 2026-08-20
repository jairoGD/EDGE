const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('Animation Curve exposes researched, normalized game presets', async () => {
    const [{ ANIMATION_CURVE_PRESETS }, { DataNodeExecutionService }] = await Promise.all([
        loadEsmModuleFromRepo('engine/editor/logic/LogicSystem.js'),
        loadEsmModuleFromRepo('engine/core/services/DataNodeExecutionService.js')
    ]);
    const sampler = new DataNodeExecutionService(null);
    const ids = ANIMATION_CURVE_PRESETS.map((preset) => preset.id);

    assert.deepEqual(ids, [
        'linear',
        'ease-in',
        'ease-out',
        'ease-in-out',
        'smooth-rise-fall',
        'bounce-out',
        'squash-stretch',
        'anticipation-follow-through',
        'recoil-kick'
    ]);

    ANIMATION_CURVE_PRESETS.forEach((preset) => {
        assert.ok(preset.label);
        assert.ok(preset.description);
        assert.doesNotMatch(preset.label, /\bUI\b|\b3D\b/i);
        assert.doesNotMatch(preset.description, /\bUI\b|interface|object|weapon|camera/i);
        assert.ok(preset.keys.length >= 2);
        assert.equal(preset.keys[0].time, 0);
        assert.equal(preset.keys.at(-1).time, 1);
        preset.keys.forEach((key, index) => {
            assert.ok(key.value >= 0 && key.value <= 1, `${preset.id} value ${index}`);
            if (index > 0) assert.ok(key.time >= preset.keys[index - 1].time, `${preset.id} time ${index}`);
        });
        for (let index = 0; index <= 100; index += 1) {
            const value = sampler._sampleAnimationCurve({ keys: preset.keys }, index / 100);
            assert.ok(Number.isFinite(value), `${preset.id} sample ${index}`);
            assert.ok(value >= 0 && value <= 1, `${preset.id} sample range ${index}`);
        }
    });

    const easeInOut = ANIMATION_CURVE_PRESETS.find((preset) => preset.id === 'ease-in-out');
    assert.deepEqual(easeInOut.keys[0].outHandle, { time: 0.42, value: 0 });
    assert.deepEqual(easeInOut.keys[1].inHandle, { time: -0.42, value: 0 });

    const sine = ANIMATION_CURVE_PRESETS.find((preset) => preset.id === 'smooth-rise-fall');
    assert.equal(sine.keys[0].value, 0);
    assert.equal(sine.keys[4].value, 1);
    assert.equal(sine.keys.at(-1).value, 0);

    const bounce = ANIMATION_CURVE_PRESETS.find((preset) => preset.id === 'bounce-out');
    assert.equal(bounce.keys.length, 15);
    assert.equal(bounce.keys[4].value, 1);
    assert.equal(bounce.keys.at(-1).value, 1);
});

test('Animation Curve preset dropdown replaces keys and notifies the editor', async () => {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/editor/logic/LogicSystem.js'), 'utf8');

    assert.match(source, /presetPlaceholder\.textContent = 'Load preset\.\.\.'/);
    assert.match(source, /ANIMATION_CURVE_PRESETS\.forEach/);
    assert.match(source, /node\.data\[port\.id\] = this\._normalizeAnimationCurveValue\(\{ keys, selectedKeyIndex: 0 \}\)/);
    assert.match(source, /presetSelect\.value = ''/);
    assert.match(source, /this\.notifyNodeDataChanged\(node\)/);
});

test('Animation Curve exposes Start and End fields and keeps its keyframe toolbar clear of Value', async () => {
    const [registrySource, logicSystemSource] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/logic/NodeRegistry.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/logic/LogicSystem.js'), 'utf8')
    ]);

    assert.match(registrySource, /id: 'start',[\s\S]*?label: 'Start'[\s\S]*?defaultValue: 0/);
    assert.match(registrySource, /id: 'end',[\s\S]*?label: 'End'[\s\S]*?defaultValue: 1/);
    assert.match(logicSystemSource, /toolbar\.style\.marginRight = "34px"/);
});
