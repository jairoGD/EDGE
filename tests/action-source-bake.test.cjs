const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function makeBone(name) {
    return {
        name,
        isBone: true,
        position: { x: 0, y: 0, z: 0 },
        quaternion: { x: 0, y: 0, z: 0, w: 1 },
        scale: { x: 1, y: 1, z: 1 }
    };
}

test('Action source bake samples final bone poses and keeps a complete runtime pose', async () => {
    const { bakeActionSourceBones } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceBake.js');
    const hip = makeBone('Hip');
    const staticBone = makeBone('Static');
    const action = bakeActionSourceBones({
        name: 'Walk',
        duration: 1,
        fps: 60,
        bones: [hip, staticBone],
        createUuid: () => 'baked-uuid',
        sampleAtTime(time) {
            hip.position.x = time * 2;
            hip.position.y = Math.sin(time * Math.PI);
        }
    });

    const position = action.tracks.find((track) => track.name === 'Hip.position');
    const scale = action.tracks.find((track) => track.name === 'Hip.scale');
    const staticTracks = action.tracks.filter((track) => track.name.startsWith('Static.'));
    assert.equal(action.uuid, 'baked-uuid');
    assert.equal(action.duration, 1);
    assert.ok(position.times.length > 2);
    assert.ok(position.times.length < 61);
    assert.deepEqual(scale.times, [0]);
    assert.equal(action.tracks.length, 6);
    assert.equal(staticTracks.length, 3);
    assert.equal(staticTracks.every((track) => track.times.length === 1), true);
    assert.equal(action.tracks.some((track) => track.name.includes('.ik[')), false);
});

test('Action source bake collapses a linear bone channel to its two endpoints', async () => {
    const { bakeActionSourceBones } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceBake.js');
    const root = makeBone('Root');
    const action = bakeActionSourceBones({
        duration: 2,
        fps: 30,
        bones: [root],
        sampleAtTime(time) { root.position.x = time * 3; }
    });
    const position = action.tracks.find((track) => track.name === 'Root.position');

    assert.deepEqual(position.times, [0, 2]);
    assert.deepEqual(position.values, [0, 0, 0, 6, 0, 0]);
});

test('Action source bake recognizes bone tracks, excludes IK handlers, and resolves an Actions save path', async () => {
    const {
        resolveBakedActionPath,
        resolveBoneActionTrack
    } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceBake.js');
    const bones = ['Hand.L', 'Hand.R'];

    assert.deepEqual(resolveBoneActionTrack('.bones[Hand.L].quaternion', bones), {
        boneName: 'Hand.L',
        property: 'quaternion',
        name: 'Hand.L.quaternion'
    });
    assert.deepEqual(resolveBoneActionTrack('Hand.R.position', bones), {
        boneName: 'Hand.R',
        property: 'position',
        name: 'Hand.R.position'
    });
    assert.equal(resolveBoneActionTrack('.ik[Hand.L][target].position', bones), null);
    assert.equal(resolveBakedActionPath(
        { path: 'C:/Project/actions/Old.action', fileName: 'Walk Cycle' },
        'Fallback.action'
    ), 'C:/Project/actions/Walk Cycle.action');
    assert.equal(resolveBakedActionPath(
        { path: 'C:/Project/actions/idle.action' },
        'SourceName'
    ), 'C:/Project/actions/idle.action');
    assert.equal(resolveBakedActionPath(
        { path: 'C:/Project/actions', fileName: 'Walk.action.action' },
        'Fallback'
    ), 'C:/Project/actions/Walk.action');
});
