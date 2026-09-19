const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('global Action Editor preview evaluates every associated scene object at one time', async () => {
    const { applyActionEditorScenePreview } = await loadEsmModuleFromRepo(
        'engine/editor/animation/ActionEditorScenePreview.js'
    );
    const clip = {
        duration: 1,
        tracks: [{ name: '.value', type: 'number', times: [0, 1], values: [0, 10] }]
    };
    const values = { first: -1, second: -1 };
    const makeBinding = (objectId) => ({
        objectId,
        object: { objectId },
        sourceFile: false,
        data: clip,
        channels: [{
            name: '.value',
            previewOrder: 0,
            write(sample) {
                values[objectId] = sample[0];
                return true;
            }
        }]
    });

    const result = applyActionEditorScenePreview([
        makeBinding('first'),
        makeBinding('second')
    ], 0.5);

    assert.deepEqual(values, { first: 5, second: 5 });
    assert.deepEqual(result, { appliedChannels: 2, appliedObjects: 2 });
});

test('global Action Editor preview never mutates scene objects during gameplay', async () => {
    const { applyActionEditorScenePreview } = await loadEsmModuleFromRepo(
        'engine/editor/animation/ActionEditorScenePreview.js'
    );
    let writeCount = 0;
    const result = applyActionEditorScenePreview([{
        objectId: 'player',
        sourceFile: false,
        data: { tracks: [{ name: '.value', type: 'number', times: [0], values: [1] }] },
        channels: [{ name: '.value', write() { writeCount += 1; return true; } }]
    }], 0, { isGameplayPlaying: true });

    assert.equal(writeCount, 0);
    assert.deepEqual(result, { appliedChannels: 0, appliedObjects: 0 });
});
