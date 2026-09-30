const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('widget Action Sources bake to runtime widget tracks', async () => {
    const { normalizeActionSourceData } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const { bakeWidgetActionSource } = await loadEsmModuleFromRepo('engine/editor/animation/ActionWidgetBake.js');
    const source = normalizeActionSourceData({
        name: 'Notice',
        fps: 10,
        layers: [{
            name: 'Base',
            clip: {
                duration: 1,
                tracks: [
                    { name: '.x', type: 'number', times: [0, 1], values: [0, 100], interpolation: 2301 },
                    { name: '.visible', type: 'bool', times: [0, 1], values: [false, true], interpolation: 2300 }
                ]
            }
        }]
    });
    const baked = bakeWidgetActionSource(source, {
        name: 'Notice',
        fps: 10,
        channels: [{ name: '.x', type: 'number' }, { name: '.visible', type: 'bool' }]
    });
    assert.equal(baked.name, 'Notice');
    assert.equal(baked.duration, 1);
    assert.equal(baked.tracks.length, 2);
    assert.equal(baked.tracks[0].values[5], 50);
    assert.equal(baked.tracks[1].interpolation, 2300);
    assert.equal(baked.tracks[1].values.at(-1), true);
});
