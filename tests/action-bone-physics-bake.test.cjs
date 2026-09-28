const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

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
