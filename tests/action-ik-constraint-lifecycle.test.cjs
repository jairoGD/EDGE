const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('removing an IK constraint deletes only its tracks from the associated Action Source', async () => {
    const { removeDeletedIKConstraintTracks } = await loadEsmModuleFromRepo(
        'engine/editor/animation/ActionIKConstraintLifecycle.js'
    );
    const source = {
        assetType: 'edge-action-source', name: 'Combat', fps: 30,
        layers: [{
            id: 'base', name: 'Base', clip: { name: 'Base', tracks: [
                { name: '.ik[Hand][target].position', type: 'vector', times: [0], values: [1, 2, 3] },
                { name: '.ik[Foot][target].position', type: 'vector', times: [0], values: [4, 5, 6] },
                { name: 'Hand.position', type: 'vector', times: [0], values: [7, 8, 9] }
            ] }
        }]
    };
    const saved = [];
    const fetchRef = async (url, options = {}) => {
        if (url.startsWith('/fs/search?')) return { ok: true, json: async () => ({ items: [] }) };
        if (url.includes('action-bindings.json')) return {
            ok: true, text: async () => JSON.stringify({ objectActions: { hero: 'actions/Combat.actionsrc' } })
        };
        if (url.includes('Combat.actionsrc')) return {
            ok: true, text: async () => JSON.stringify(source)
        };
        if (url === '/api/save') {
            saved.push(JSON.parse(options.body));
            return { ok: true, text: async () => '' };
        }
        throw new Error(`Unexpected request: ${url}`);
    };
    const windowRef = { projectRoot: 'C:/Project', fetch: fetchRef };
    assert.equal(await removeDeletedIKConstraintTracks({ uuid: 'hero' }, 'Hand', { windowRef }), true);
    assert.equal(saved.length, 1);
    assert.equal(saved[0].path, 'C:/Project/actions/Combat.actionsrc');
    const tracks = JSON.parse(saved[0].content).layers[0].clip.tracks.map((track) => track.name);
    assert.deepEqual(tracks, ['.ik[Foot][target].position', 'Hand.position']);
});

test('clearing two IK constraints together preserves both deletions in one Action Source', async () => {
    const { removeDeletedIKConstraintTracks } = await loadEsmModuleFromRepo(
        'engine/editor/animation/ActionIKConstraintLifecycle.js'
    );
    const source = {
        assetType: 'edge-action-source', name: 'Combat', layers: [{
            id: 'base', name: 'Base', clip: { name: 'Base', tracks: [
                { name: '.ik[Hand][target].position', type: 'vector', times: [0], values: [1, 2, 3] },
                { name: '.ik[Foot][target].position', type: 'vector', times: [0], values: [4, 5, 6] }
            ] }
        }]
    };
    const saved = [];
    const fetchRef = async (url, options = {}) => {
        if (url.startsWith('/fs/search?')) return { ok: true, json: async () => ({ items: [] }) };
        if (url.includes('action-bindings.json')) return {
            ok: true, text: async () => JSON.stringify({ objectActions: { hero: 'actions/Combat.actionsrc' } })
        };
        if (url.includes('Combat.actionsrc')) return {
            ok: true, text: async () => JSON.stringify(source)
        };
        if (url === '/api/save') {
            saved.push(JSON.parse(options.body));
            return { ok: true, text: async () => '' };
        }
        throw new Error(`Unexpected request: ${url}`);
    };
    const windowRef = { projectRoot: 'C:/Concurrent', fetch: fetchRef };
    const result = await Promise.all(['Hand', 'Foot'].map((name) =>
        removeDeletedIKConstraintTracks({ uuid: 'hero' }, name, { windowRef })
    ));
    assert.deepEqual(result, [true, true]);
    assert.equal(saved.length, 2);
    assert.deepEqual(JSON.parse(saved.at(-1).content).layers[0].clip.tracks, []);
});
