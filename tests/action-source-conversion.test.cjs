const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('converting an Action preserves its editable keys and leaves the original untouched', async () => {
    const { createActionSourceFromClip } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceConversion.js');
    const clip = {
        name: 'Walk',
        duration: 3,
        tracks: [{
            name: 'hips.position',
            type: 'vector',
            times: [0, 1],
            values: [0, 0, 0, 2, 3, 4],
            interpolation: 2302,
            edgeKeyInterpolations: [null, 2301]
        }]
    };
    const original = structuredClone(clip);
    const source = createActionSourceFromClip(clip, { name: 'Walk', fps: 30 });

    assert.equal(source.assetType, 'edge-action-source');
    assert.equal(source.fps, 30);
    assert.equal(source.duration, 3);
    assert.equal(source.layers.length, 1);
    assert.equal(source.layers[0].blendMode, 'override');
    assert.deepEqual(source.layers[0].clip.tracks, clip.tracks);
    source.layers[0].clip.tracks[0].values[0] = 99;
    assert.deepEqual(clip, original);
});

test('conversion finds a free sibling .actionsrc without replacing an existing file', async () => {
    const { findAvailableActionSourcePath } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceConversion.js');
    const checked = [];
    const path = await findAvailableActionSourcePath('C:/project/actions/hero/walk.action', async (url) => {
        checked.push(decodeURIComponent(new URL(url, 'http://local').searchParams.get('path')));
        return { status: checked.length === 3 ? 404 : 200, ok: checked.length !== 3 };
    });

    assert.equal(path, 'C:/project/actions/hero/walk.002.actionsrc');
    assert.deepEqual(checked, [
        'C:/project/actions/hero/walk.actionsrc',
        'C:/project/actions/hero/walk.001.actionsrc',
        'C:/project/actions/hero/walk.002.actionsrc'
    ]);
});
