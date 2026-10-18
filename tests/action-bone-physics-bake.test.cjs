const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('Bake Action enables simulation only for selected bones with Bone Physics', async () => {
    const { enableSelectedBonePhysicsSimulation } = await loadEsmModuleFromRepo(
        'engine/editor/animation/ActionBonePhysicsBake.js'
    );
    const owner = {
        bonePhysics: [
            { boneName: 'Ear.L', enabled: false },
            { boneName: 'Ear.R', enabled: false },
            { boneName: 'Tail', enabled: true }
        ],
        resetBonePhysicsRuntime() { this.resets = (this.resets || 0) + 1; }
    };
    const channels = [
        { transformTargetKind: 'bone', transformTarget: { name: 'Ear.L' } },
        { transformTargetKind: 'bone', transformTarget: { name: 'Ear.L' } },
        { transformTargetKind: 'bone', transformTarget: { name: 'Tail' } },
        { transformTargetKind: 'bone', transformTarget: { name: 'No Constraint' } },
        { transformTargetKind: 'object', transformTarget: { name: 'Ear.R' } }
    ];
    assert.deepEqual(enableSelectedBonePhysicsSimulation(owner, channels), ['Ear.L']);
    assert.deepEqual(owner.bonePhysics.map((settings) => settings.enabled), [true, false, true]);
    assert.equal(owner.resets, 1);
    assert.deepEqual(enableSelectedBonePhysicsSimulation(owner, channels), []);
    assert.equal(owner.resets, 1);
    const ownerWithSetter = {
        bonePhysics: [{ boneName: 'Ear.R', enabled: false }],
        setBonePhysicsSettings(boneName, patch) {
            assert.equal(boneName, 'Ear.R');
            Object.assign(this.bonePhysics[0], patch);
        }
    };
    assert.deepEqual(enableSelectedBonePhysicsSimulation(ownerWithSetter, [
        { transformTargetKind: 'bone', transformTarget: { name: 'Ear.R' } }
    ]), ['Ear.R']);
    assert.equal(ownerWithSetter.bonePhysics[0].enabled, true);
});

test('Bake Action advances Bone Physics on every frame and preserves the live preview runtime', async () => {
    const THREE = await import(pathToFileURL(path.resolve(__dirname, '../engine/Runtime.js')).href);
    const { BonePhysicsRuntime } = await loadEsmModuleFromRepo('engine/core/BonePhysicsRuntime.js');
    const { collectBonePhysicsBakeTracks, withFreshBonePhysicsBakeRuntimes } = await loadEsmModuleFromRepo(
        'engine/editor/animation/ActionBonePhysicsBake.js'
    );
    const mesh = new THREE.Group();
    const bone = new THREE.Bone();
    bone.name = 'Hair';
    const tip = new THREE.Bone();
    tip.position.x = 1;
    bone.add(tip);
    mesh.add(bone);
    const previousRuntime = new BonePhysicsRuntime(THREE);
    const owner = {
        mesh, children: [], _bonePhysicsRuntime: previousRuntime,
        bonePhysics: [{ boneName: 'Hair', enabled: true, whileRunAnim: true,
            intensity: 1, stiffness: 0, damping: 0, weight: 2, maxAngle: 90 }],
        prepareBonePhysicsFrame(external, playing) { this._bonePhysicsRuntime.prepare(external, playing); }
    };
    const engine = { gameObjects: [owner] };
    previousRuntime.update(owner, 1 / 60, owner.bonePhysics, true);
    const previousState = [...previousRuntime.states.values()][0];
    const previousTip = previousState.tipPosition.clone();
    const visited = [];
    const tracks = withFreshBonePhysicsBakeRuntimes(engine, THREE, (hasPhysics) => {
        assert.equal(hasPhysics, true);
        assert.notEqual(owner._bonePhysicsRuntime, previousRuntime);
        return collectBonePhysicsBakeTracks([5, 10], 60, (frame) => {
            visited.push(frame);
            bone.quaternion.identity();
            owner._bonePhysicsRuntime.prepare(true, true);
            owner._bonePhysicsRuntime.update(owner, 1 / 60, owner.bonePhysics, true);
        }, () => [{ name: 'Hair.quaternion', type: 'quaternion', values: bone.quaternion.toArray() }]);
    });

    assert.deepEqual(visited, Array.from({ length: 11 }, (_entry, frame) => frame));
    assert.deepEqual(tracks[0].times, [5 / 60, 10 / 60]);
    assert.ok(Math.abs(tracks[0].values[2]) > 1e-4, 'baked keys should include simulated rotation');
    assert.notDeepEqual(tracks[0].values.slice(0, 4), tracks[0].values.slice(4), 'simulation should progress between stored keys');
    assert.equal(owner._bonePhysicsRuntime, previousRuntime);
    assert.equal([...previousRuntime.states.values()][0], previousState);
    assert.ok(previousState.tipPosition.distanceTo(previousTip) < 1e-8);
});

test('Seamless Loop warms Bone Physics, joins its bone poses, and leaves root motion alone', async () => {
    const THREE = await import(pathToFileURL(path.resolve(__dirname, '../engine/Runtime.js')).href);
    const { BonePhysicsRuntime } = await loadEsmModuleFromRepo('engine/core/BonePhysicsRuntime.js');
    const { collectSeamlessBonePhysicsBakeTracks, getBonePhysicsBakeChannelNames,
        suggestBonePhysicsWarmupCycles } = await loadEsmModuleFromRepo(
        'engine/editor/animation/ActionBonePhysicsBake.js'
    );
    assert.equal(suggestBonePhysicsWarmupCycles(0, 60), 6);
    assert.equal(suggestBonePhysicsWarmupCycles(0, 600), 2);
    const mesh = new THREE.Group();
    const bone = new THREE.Bone();
    bone.name = 'Hair';
    const tip = new THREE.Bone();
    tip.name = 'HairTip';
    tip.position.x = 1;
    bone.add(tip);
    mesh.add(bone);
    const owner = {
        mesh, bonePhysics: [{ boneName: 'Hair', active: true, enabled: true, childDepth: 0,
            intensity: 1, stiffness: 0.4, damping: 0.3, weight: 1, maxAngle: 90 }]
    };
    const channels = [
        { name: 'Hair.quaternion', property: 'quaternion', transformTarget: bone },
        { name: 'HairTip.quaternion', property: 'quaternion', transformTarget: tip },
        { name: 'Root.position', property: 'position', transformTarget: mesh }
    ];
    const physicsChannels = getBonePhysicsBakeChannelNames(owner, channels);
    assert.deepEqual([...physicsChannels], ['Hair.quaternion']);
    owner.bonePhysics[0].childDepth = 1;
    assert.deepEqual([...getBonePhysicsBakeChannelNames(owner, channels)],
        ['Hair.quaternion', 'HairTip.quaternion']);
    owner.bonePhysics[0].childDepth = 0;
    owner.bonePhysics[0].active = false;
    assert.equal(getBonePhysicsBakeChannelNames(owner, channels).size, 0);
    owner.bonePhysics[0].active = true;
    const runtime = new BonePhysicsRuntime(THREE);
    const visited = [];
    const frames = Array.from({ length: 61 }, (_entry, index) => index);
    const tracks = collectSeamlessBonePhysicsBakeTracks(frames, 60, (frame) => {
        visited.push(frame);
        bone.quaternion.setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.sin(frame * Math.PI / 30) * 0.4);
        runtime.prepare(true, true);
        runtime.update(owner, 1 / 60, owner.bonePhysics, true);
    }, (frame) => [
        { name: 'Hair.quaternion', type: 'quaternion', values: bone.quaternion.toArray() },
        { name: 'Root.position', type: 'vector', values: [frame, 0, 0] }
    ], physicsChannels, THREE, 8);
    assert.equal(visited.length, 8 * 60 + 61);
    assert.deepEqual(visited.slice(0, 60), frames.slice(0, 60));
    assert.deepEqual(visited.slice(8 * 60), frames);
    const hair = tracks.find((track) => track.name === 'Hair.quaternion');
    const root = tracks.find((track) => track.name === 'Root.position');
    assert.deepEqual(hair.values.slice(0, 4), hair.values.slice(-4));
    assert.ok(Math.abs(hair.values[30 * 4 + 2]) > 0.01, 'the baked motion remains animated');
    assert.deepEqual(root.values.slice(0, 3), [0, 0, 0]);
    assert.deepEqual(root.values.slice(-3), [60, 0, 0], 'root displacement must not be closed');
});
