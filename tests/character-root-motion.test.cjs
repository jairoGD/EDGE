const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function makeCharacter() {
    const parent = {
        matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] },
        updateWorldMatrix() {}
    };
    const bone = {
        isBone: true,
        name: 'Root',
        position: { x: 0, y: 2, z: 0 },
        parent,
        updateMatrix() {},
        updateMatrixWorld() {}
    };
    const track = {
        name: '.bones[Root].position',
        times: [0, 1],
        values: [0, 2, 0, 0, 3, 2],
        getValueSize() { return 3; }
    };
    const action = {
        time: 0,
        getClip() { return { tracks: [track] }; },
        isRunning() { return true; }
    };
    const character = {
        mixer: {},
        mesh: { traverse(callback) { callback(bone); } },
        actions: { Walk: action },
        _activeAction: action,
        _activeActionName: 'Walk',
        _actionLoopVersion: 0
    };
    return { character, bone, parent, action };
}

test('root motion transfers animated bone translation once to the character move', async () => {
    const rootMotion = await loadEsmModuleFromRepo('engine/core/character/CharacterRootMotion.js');
    const { character, bone, action } = makeCharacter();
    rootMotion.setCharacterRootMotionBone(character, 'Root');
    assert.equal(rootMotion.sampleCharacterRootMotion(character), true);
    assert.equal(rootMotion.hasCharacterRootMotion(character), true);
    action.time = 0.5;
    bone.position.x = 0;
    bone.position.y = 2.5;
    bone.position.z = 1;
    assert.equal(rootMotion.sampleCharacterRootMotion(character), true);
    assert.deepEqual({ x: bone.position.x, y: bone.position.y, z: bone.position.z }, { x: 0, y: 2.5, z: 0 });
    const desiredMove = { x: 0, y: 0, z: 0 };
    assert.equal(rootMotion.consumeCharacterRootMotion(character, desiredMove), true);
    assert.deepEqual(desiredMove, { x: 0, y: 0, z: 1 });
    assert.equal(character._kccRootMotionDelta.z, 0);
});

test('root motion follows local Y when the imported rest orientation points it forward', async () => {
    const rootMotion = await loadEsmModuleFromRepo('engine/core/character/CharacterRootMotion.js');
    const { character, bone, parent, action } = makeCharacter();
    // Equivalent to the protagonist rig's armature + rest-orientation parent:
    // local +Y becomes world +Z.
    parent.matrixWorld.elements = [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1];
    const track = action.getClip().tracks[0];
    track.values = [0, 2, 0, 0, 6, 0];
    rootMotion.setCharacterRootMotionBone(character, 'Root');
    assert.equal(rootMotion.sampleCharacterRootMotion(character), true);
    action.time = 0.5;
    bone.position.y = 4;
    assert.equal(rootMotion.sampleCharacterRootMotion(character), true);
    assert.ok(Math.abs(bone.position.y - 2) < 1e-9);
    const move = { x: 0, y: 0, z: 0 };
    rootMotion.consumeCharacterRootMotion(character, move);
    assert.ok(Math.abs(move.z - 2) < 1e-9);
    rootMotion.restoreCharacterRootMotionPose(character);
    assert.ok(Math.abs(bone.position.y - 4) < 1e-9);
});

test('vertical root animation stays on the bone when it does not move horizontally', async () => {
    const rootMotion = await loadEsmModuleFromRepo('engine/core/character/CharacterRootMotion.js');
    const { character, bone, action } = makeCharacter();
    action.getClip().tracks[0].values = [0, 2, 0, 0, 6, 0];
    action.time = 0.5;
    bone.position.y = 4;
    rootMotion.setCharacterRootMotionBone(character, 'Root');
    assert.equal(rootMotion.sampleCharacterRootMotion(character), false);
    assert.equal(bone.position.y, 4);
    assert.equal(rootMotion.hasCharacterRootMotion(character), false);
});

test('root motion includes displacement from the first animation sample', async () => {
    const rootMotion = await loadEsmModuleFromRepo('engine/core/character/CharacterRootMotion.js');
    const { character, bone, action } = makeCharacter();
    action.time = 0.1;
    bone.position.z = 0.2;
    rootMotion.setCharacterRootMotionBone(character, 'Root');
    assert.equal(rootMotion.sampleCharacterRootMotion(character), true);
    const desiredMove = { x: 0, y: 0, z: 0 };
    rootMotion.consumeCharacterRootMotion(character, desiredMove);
    assert.ok(Math.abs(desiredMove.z - 0.2) < 1e-9);
    assert.equal(bone.position.z, 0);
});

test('root motion does not turn an Animator transition offset into character movement', async () => {
    const rootMotion = await loadEsmModuleFromRepo('engine/core/character/CharacterRootMotion.js');
    const { character, action } = makeCharacter();
    action.time = 0.5;
    action._edgeRootMotionInitialTime = 0.5;
    rootMotion.setCharacterRootMotionBone(character, 'Root');
    rootMotion.sampleCharacterRootMotion(character);
    const desiredMove = { x: 0, y: 0, z: 0 };
    rootMotion.consumeCharacterRootMotion(character, desiredMove);
    assert.equal(desiredMove.z, 0);
    action.time = 0.6;
    rootMotion.sampleCharacterRootMotion(character);
    rootMotion.consumeCharacterRootMotion(character, desiredMove);
    assert.ok(Math.abs(desiredMove.z - 0.2) < 1e-9);
});

test('root motion keeps movement after the Animator transition offset in its first frame', async () => {
    const rootMotion = await loadEsmModuleFromRepo('engine/core/character/CharacterRootMotion.js');
    const { character, action } = makeCharacter();
    action.time = 0.6;
    action._edgeRootMotionInitialTime = 0.5;
    rootMotion.setCharacterRootMotionBone(character, 'Root');
    rootMotion.sampleCharacterRootMotion(character);
    const desiredMove = { x: 0, y: 0, z: 0 };
    rootMotion.consumeCharacterRootMotion(character, desiredMove);
    assert.ok(Math.abs(desiredMove.z - 0.2) < 1e-9);
});

test('root motion preserves forward travel across animation loops and follows parent rotation', async () => {
    const rootMotion = await loadEsmModuleFromRepo('engine/core/character/CharacterRootMotion.js');
    const { character, bone, parent, action } = makeCharacter();
    parent.matrixWorld.elements = [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1];
    rootMotion.setCharacterRootMotionBone(character, 'Root');
    rootMotion.sampleCharacterRootMotion(character);
    action.time = 0.9;
    bone.position.z = 1.8;
    rootMotion.sampleCharacterRootMotion(character);
    action.time = 0.1;
    character._actionLoopVersion = 1;
    character._lastLoopedActionName = 'Walk';
    bone.position.z = 0.2;
    rootMotion.sampleCharacterRootMotion(character);
    const desiredMove = { x: 0, y: 0, z: 0 };
    rootMotion.consumeCharacterRootMotion(character, desiredMove);
    assert.ok(Math.abs(desiredMove.x - 2.2) < 1e-9);
    assert.equal(desiredMove.z, 0);
});

test('fade from moving action to idle does not move the character backward', async () => {
    const rootMotion = await loadEsmModuleFromRepo('engine/core/character/CharacterRootMotion.js');
    const { character, bone, action } = makeCharacter();
    action.weight = 1;
    action.time = 0.8;
    bone.position.z = 1.6;
    rootMotion.setCharacterRootMotionBone(character, 'Root');
    rootMotion.sampleCharacterRootMotion(character);
    rootMotion.consumeCharacterRootMotion(character, { x: 0, y: 0, z: 0 });

    const idle = { time: 0, weight: 0.5, blendMode: 2500,
        getClip() { return { tracks: [] }; }, isRunning() { return true; } };
    character.actions.Idle = idle;
    character._activeAction = idle;
    character._activeActionName = 'Idle';
    action.time = 0.9;
    action.weight = 0.5;
    bone.position.z = 0.9; // The mixer blends the root back toward idle's rest pose.
    assert.equal(rootMotion.sampleCharacterRootMotion(character), true);
    const desiredMove = { x: 0, y: 0, z: 0 };
    rootMotion.consumeCharacterRootMotion(character, desiredMove);
    assert.ok(Math.abs(desiredMove.z - 0.1) < 1e-9);
    assert.equal(bone.position.z, 0);
});

test('root motion blends the displacement of two moving actions', async () => {
    const rootMotion = await loadEsmModuleFromRepo('engine/core/character/CharacterRootMotion.js');
    const { character, action } = makeCharacter();
    const slowTrack = { name: 'Root.position', times: [0, 1], values: [0, 0, 0, 0, 0, 1] };
    const slowAction = { time: 0, weight: 0.75, blendMode: 2500,
        getClip() { return { tracks: [slowTrack] }; }, isRunning() { return true; } };
    action.weight = 0.25;
    character.actions.Slow = slowAction;
    rootMotion.setCharacterRootMotionBone(character, 'Root');
    rootMotion.sampleCharacterRootMotion(character);
    action.time = 0.5;
    slowAction.time = 0.5;
    rootMotion.sampleCharacterRootMotion(character);
    const desiredMove = { x: 0, y: 0, z: 0 };
    rootMotion.consumeCharacterRootMotion(character, desiredMove);
    assert.ok(Math.abs(desiredMove.z - 0.625) < 1e-9);
});

test('root motion extracts the last step of a clamped one-shot and clears its distant bone pose', async () => {
    const rootMotion = await loadEsmModuleFromRepo('engine/core/character/CharacterRootMotion.js');
    const { character, bone, action } = makeCharacter();
    rootMotion.setCharacterRootMotionBone(character, 'Root');
    action.time = 0.9;
    bone.position.z = 1.8;
    rootMotion.sampleCharacterRootMotion(character);
    rootMotion.consumeCharacterRootMotion(character, { x: 0, y: 0, z: 0 });

    action.time = 1;
    action.paused = true;
    action.enabled = true;
    action.clampWhenFinished = true;
    action.isRunning = () => false;
    action.isScheduled = () => true;
    bone.position.z = 2;
    assert.equal(rootMotion.sampleCharacterRootMotion(character), true);
    assert.equal(bone.position.z, 0);
    const lastMove = { x: 0, y: 0, z: 0 };
    rootMotion.consumeCharacterRootMotion(character, lastMove);
    assert.ok(Math.abs(lastMove.z - 0.2) < 1e-9);
    assert.equal(rootMotion.sampleCharacterRootMotion(character), true);
    const heldMove = { x: 0, y: 0, z: 0 };
    rootMotion.consumeCharacterRootMotion(character, heldMove);
    assert.equal(heldMove.z, 0);
});

test('root motion follows Animator transition weights throughout the blend', async () => {
    const rootMotion = await loadEsmModuleFromRepo('engine/core/character/CharacterRootMotion.js');
    const { character, action } = makeCharacter();
    action.getEffectiveWeight = () => 0;
    character._animatorRootMotionWeights = new Map([['Walk', 0.25]]);
    rootMotion.setCharacterRootMotionBone(character, 'Root');
    rootMotion.sampleCharacterRootMotion(character);
    action.time = 0.5;
    rootMotion.sampleCharacterRootMotion(character);
    const desiredMove = { x: 0, y: 0, z: 0 };
    rootMotion.consumeCharacterRootMotion(character, desiredMove);
    assert.ok(Math.abs(desiredMove.z - 0.25) < 1e-9);

    character._animatorRootMotionWeights.set('Walk', 0.75);
    action.time = 1;
    rootMotion.sampleCharacterRootMotion(character);
    rootMotion.consumeCharacterRootMotion(character, desiredMove);
    assert.ok(Math.abs(desiredMove.z - 1) < 1e-9);
});

test('root motion is optional and ignores missing bone tracks', async () => {
    const rootMotion = await loadEsmModuleFromRepo('engine/core/character/CharacterRootMotion.js');
    const { character, bone, action } = makeCharacter();
    assert.equal(rootMotion.sampleCharacterRootMotion(character), false);
    assert.equal(rootMotion.hasCharacterRootMotion(character), false);
    rootMotion.setCharacterRootMotionBone(character, 'Missing');
    assert.equal(rootMotion.sampleCharacterRootMotion(character), false);
    rootMotion.setCharacterRootMotionBone(character, 'Root');
    rootMotion.sampleCharacterRootMotion(character);
    action.time = 0.5;
    bone.position.z = 1;
    rootMotion.sampleCharacterRootMotion(character);
    rootMotion.setCharacterRootMotionBone(character, '');
    assert.equal(bone.position.z, 0);
    assert.equal(rootMotion.hasCharacterRootMotion(character), false);
});

test('root motion blend leaves the speed animation pose in place', async () => {
    const rootMotion = await loadEsmModuleFromRepo('engine/core/character/CharacterRootMotion.js');
    const { character, bone, action } = makeCharacter();
    const speedAction = { time: 0.5, weight: 0.75,
        getClip() { return { tracks: [] }; }, isRunning() { return true; } };
    character.actions.Speed = speedAction;
    character._animatorRootMotionWeights = new Map([['Walk', 0.25], ['Speed', 0.75]]);
    rootMotion.setCharacterRootMotionBone(character, 'Root');
    action.time = 0.5;
    bone.position.z = 2.25; // 0.25 root translation + 2 units from the speed pose.
    rootMotion.sampleCharacterRootMotion(character);
    assert.ok(Math.abs(bone.position.z - 2) < 1e-9);
    assert.equal(rootMotion.getCharacterRootMotionWeight(character), 0.25);
});

test('root motion stays extracted while an Animator fades into a Move Speed state', async () => {
    const rootMotion = await loadEsmModuleFromRepo('engine/core/character/CharacterRootMotion.js');
    const { character, bone, action } = makeCharacter();
    character.animatorPath = '/actions/controller.anmtr';
    const fall = { time: 0, weight: 0.25,
        getClip() { return { tracks: [{ name: 'Root.position', times: [0], values: [0, 2, 0] }] }; },
        isRunning() { return true; } };
    character.actions.Fall = fall;
    character._animatorRootMotionWeights = new Map([['Walk', 1]]);
    rootMotion.setCharacterRootMotionBone(character, 'Root');
    action.time = 0.5;
    bone.position.z = 1;
    rootMotion.sampleCharacterRootMotion(character);
    rootMotion.consumeCharacterRootMotion(character, { x: 0, z: 0 });

    // The controller clears its setting before the Animator advances this frame.
    rootMotion.setCharacterRootMotionBone(character, '');
    action.time = 0.55;
    bone.position.z = 1.1;
    assert.equal(rootMotion.sampleCharacterRootMotion(character), true);
    assert.equal(character._rootMotionBoneName, 'Root');
    assert.ok(Math.abs(bone.position.z) < 1e-9);
    rootMotion.consumeCharacterRootMotion(character, { x: 0, z: 0 });

    character._animatorRootMotionWeights = new Map([['Walk', 0.75], ['Fall', 0.25]]);
    action.time = 0.6;
    bone.position.z = 0.9;
    assert.equal(rootMotion.sampleCharacterRootMotion(character), true);
    assert.equal(character._rootMotionBoneName, 'Root');
    assert.ok(Math.abs(bone.position.z) < 1e-9);
    assert.equal(rootMotion.getCharacterRootMotionWeight(character), 0.75);
    const move = { x: 0, z: 0 };
    rootMotion.addCharacterHorizontalMotion(character, move, { x: 0, z: 8 }, 0.1);
    assert.ok(Math.abs(move.z - 0.275) < 1e-9);

    action.isRunning = () => false;
    character._animatorRootMotionWeights = new Map([['Fall', 1]]);
    bone.position.z = 0;
    assert.equal(rootMotion.sampleCharacterRootMotion(character), false);
    assert.equal(character._rootMotionBoneName, '');
    assert.equal(rootMotion.getCharacterRootMotionWeight(character), 0);
});

test('a controller state change cannot leave an active or held Animator root pose on the model', async () => {
    const rootMotion = await loadEsmModuleFromRepo('engine/core/character/CharacterRootMotion.js');
    const { character, bone, action } = makeCharacter();
    character.animatorPath = '/actions/controller.anmtr';
    character._animatorRootMotionWeights = new Map([['Walk', 1]]);
    rootMotion.setCharacterRootMotionBone(character, 'Root');
    action.time = 0.5;
    bone.position.z = 1;
    rootMotion.sampleCharacterRootMotion(character);
    rootMotion.consumeCharacterRootMotion(character, { x: 0, z: 0 });

    rootMotion.setCharacterRootMotionBone(character, '');
    for (let frame = 0; frame < 4; frame++) {
        action.time = 0.6 + frame * 0.1;
        bone.position.z = action.time * 2;
        assert.equal(rootMotion.sampleCharacterRootMotion(character), true);
        assert.equal(character._rootMotionBoneName, 'Root');
        assert.ok(Math.abs(bone.position.z) < 1e-9);
        assert.equal(rootMotion.getCharacterRootMotionWeight(character), frame === 0 ? 1 : 0);
        const move = { x: 0, z: 0 };
        rootMotion.addCharacterHorizontalMotion(character, move, { x: 0, z: 8 }, 0.1);
        assert.ok(Math.abs(move.z - (frame === 0 ? 0.2 : 0.8)) < 1e-9);
    }

    action.time = 1;
    action.isRunning = () => false;
    action.isScheduled = () => true;
    action.paused = true;
    action.enabled = true;
    bone.position.z = 2;
    assert.equal(rootMotion.sampleCharacterRootMotion(character), true);
    assert.ok(Math.abs(bone.position.z) < 1e-9);

    // A stopped clip can remain scheduled at its last pose, but it is no longer
    // part of the Animator once only the destination state has weight.
    character._animatorRootMotionWeights = new Map([['Fall', 1]]);
    bone.position.z = 0;
    assert.equal(rootMotion.sampleCharacterRootMotion(character), false);
    assert.equal(character._rootMotionBoneName, '');
});

test('root motion correction does not accumulate on a held keyframe in the Three.js mixer', async () => {
    const THREE = await import(pathToFileURL(path.resolve(__dirname, '../engine/Runtime.js')).href);
    const rootMotion = await loadEsmModuleFromRepo('engine/core/character/CharacterRootMotion.js');
    const mesh = new THREE.Group();
    const bone = new THREE.Bone();
    bone.name = 'Root';
    mesh.add(bone);
    const mixer = new THREE.AnimationMixer(mesh);
    const idle = mixer.clipAction(new THREE.AnimationClip('idle', 1, [
        new THREE.VectorKeyframeTrack('Root.position', [0], [0, 0, 0])
    ]));
    const attack = mixer.clipAction(new THREE.AnimationClip('attack', 0.4, [
        new THREE.VectorKeyframeTrack('Root.position', [0, 0.15, 0.4], [0, 0, 0, 0, 0, 1.25, 0, 0, 1.25])
    ]));
    idle.setEffectiveWeight(0).play();
    attack.setEffectiveWeight(1).play();
    const character = { mesh, mixer, actions: { idle, attack }, _actionLoopVersion: 0 };
    rootMotion.setCharacterRootMotionBone(character, 'Root');

    mixer.update(0.16);
    assert.ok(Math.abs(bone.position.z - 1.25) < 1e-9);
    rootMotion.sampleCharacterRootMotion(character);
    assert.ok(Math.abs(bone.position.z) < 1e-9);
    rootMotion.consumeCharacterRootMotion(character, { x: 0, z: 0 });

    for (let frame = 0; frame < 5; frame++) {
        rootMotion.restoreCharacterRootMotionPose(character);
        mixer.update(0.016);
        rootMotion.sampleCharacterRootMotion(character);
        assert.ok(Math.abs(bone.position.z) < 1e-9);
        const move = { x: 0, z: 0 };
        rootMotion.consumeCharacterRootMotion(character, move);
        assert.ok(Math.abs(move.z) < 1e-9);
    }
    rootMotion.resetCharacterRootMotionState(character);
    assert.equal(character._rootMotionPoseCorrection, null);
    assert.equal(character._rootMotionBoneName, '');
});

test('held roll root stays stable through fall and run Animator transitions', async () => {
    const THREE = await import(pathToFileURL(path.resolve(__dirname, '../engine/Runtime.js')).href);
    const rootMotion = await loadEsmModuleFromRepo('engine/core/character/CharacterRootMotion.js');

    for (const destination of ['fall', 'run']) {
        const mesh = new THREE.Group();
        mesh.position.y = 20;
        const bone = new THREE.Bone();
        bone.name = 'Root';
        mesh.add(bone);
        const mixer = new THREE.AnimationMixer(mesh);
        const roll = mixer.clipAction(new THREE.AnimationClip('roll', 0.63, [
            new THREE.VectorKeyframeTrack('Root.position', [0, 0.63], [0, 0, 0, 0, 0, 5])
        ]));
        roll.setLoop(THREE.LoopOnce);
        roll.clampWhenFinished = true;
        roll.play();
        const nextTrack = destination === 'fall'
            ? new THREE.VectorKeyframeTrack('Root.position', [0], [0, 0, 0])
            : new THREE.VectorKeyframeTrack('Root.position', [0, 0.83], [0, 0, 0, 0, 0, 5]);
        const next = mixer.clipAction(new THREE.AnimationClip(destination, destination === 'fall' ? 0.14 : 0.83,
            [nextTrack]));
        next.setEffectiveWeight(0);
        const character = {
            mesh, mixer, actions: { roll, [destination]: next }, animatorPath: '/actions/controller.anmtr',
            _animatorRootMotionWeights: new Map([['roll', 1]]), _actionLoopVersion: 0
        };
        rootMotion.setCharacterRootMotionBone(character, 'Root');

        for (let frame = 0; frame < 48; frame++) {
            rootMotion.restoreCharacterRootMotionPose(character);
            mixer.update(0.016);
            rootMotion.sampleCharacterRootMotion(character);
            assert.ok(Math.abs(bone.position.z) < 1e-6, `${destination}: roll frame ${frame}: ${bone.position.z}`);
            rootMotion.consumeCharacterRootMotion(character, { x: 0, z: 0 });
        }
        assert.equal(roll.paused, true);
        rootMotion.setCharacterRootMotionBone(character, destination === 'fall' ? '' : 'Root');
        for (let frame = 0; frame < 4; frame++) {
            rootMotion.restoreCharacterRootMotionPose(character);
            mixer.update(0.016);
            rootMotion.sampleCharacterRootMotion(character);
            assert.ok(Math.abs(bone.position.z) < 1e-6, `${destination}: held roll frame ${frame}`);
            rootMotion.consumeCharacterRootMotion(character, { x: 0, z: 0 });
        }

        next.play();
        for (let frame = 0; frame < 8; frame++) {
            const influence = frame / 7;
            roll.setEffectiveWeight(1 - influence);
            next.setEffectiveWeight(influence);
            character._animatorRootMotionWeights = new Map([
                ['roll', 1 - influence], [destination, influence]
            ]);
            rootMotion.restoreCharacterRootMotionPose(character);
            mixer.update(0.016);
            rootMotion.sampleCharacterRootMotion(character);
            assert.ok(Math.abs(bone.position.z) < 1e-6, `${destination}: blend frame ${frame}`);
            rootMotion.consumeCharacterRootMotion(character, { x: 0, z: 0 });
        }
        roll.stop();
        character._animatorRootMotionWeights = new Map([[destination, 1]]);
        rootMotion.restoreCharacterRootMotionPose(character);
        mixer.update(0.016);
        rootMotion.sampleCharacterRootMotion(character);
        assert.ok(Math.abs(bone.position.z) < 1e-6, `${destination}: completed transition`);
    }
});

test('a stationary root track uses Move Speed instead of blocking it', async () => {
    const rootMotion = await loadEsmModuleFromRepo('engine/core/character/CharacterRootMotion.js');
    const { character, bone, action } = makeCharacter();
    action.getClip = () => ({ tracks: [{ name: '.bones[Root].position', times: [0, 1], values: [0, 2, 0, 0, 2, 0] }] });
    rootMotion.setCharacterRootMotionBone(character, 'Root');
    bone.position.z = 3;
    rootMotion.sampleCharacterRootMotion(character);
    assert.equal(rootMotion.getCharacterRootMotionWeight(character), 0);
    assert.equal(rootMotion.hasCharacterRootMotion(character), false);
    assert.equal(bone.position.z, 3);
});

test('Character Controller blends Move Speed with root displacement through the transition', async () => {
    const rootMotion = await loadEsmModuleFromRepo('engine/core/character/CharacterRootMotion.js');
    const { character } = makeCharacter();
    const velocity = { x: 0, z: 4 };
    const move = { x: 0, y: 0, z: 0 };
    character._kccRootMotionWeight = 0.25;
    character._kccRootMotionDelta = { x: 0, z: 0.05 };
    rootMotion.addCharacterHorizontalMotion(character, move, velocity, 0.1);
    assert.ok(Math.abs(move.z - 0.35) < 1e-9);
    assert.equal(character._kccRootMotionDelta.z, 0);

    move.z = 0;
    character._kccRootMotionWeight = 1;
    character._kccRootMotionDelta.z = 0.2;
    rootMotion.addCharacterHorizontalMotion(character, move, velocity, 0.1);
    assert.ok(Math.abs(move.z - 0.2) < 1e-9);

    move.z = 0;
    character._kccRootMotionWeight = 0;
    rootMotion.addCharacterHorizontalMotion(character, move, velocity, 0.1);
    assert.ok(Math.abs(move.z - 0.4) < 1e-9);
});

test('both character controller node paths configure root motion through CharacterAPI', () => {
    const root = path.resolve(__dirname, '..');
    const service = fs.readFileSync(path.join(root, 'engine/core/services/ControllerCameraNodeExecutionService.js'), 'utf8');
    const runner = fs.readFileSync(path.join(root, 'engine/core/LogicRunner.js'), 'utf8');
    const engine = fs.readFileSync(path.join(root, 'engine/core/Engine.js'), 'utf8');
    const registry = fs.readFileSync(path.join(root, 'engine/editor/logic/NodeRegistry.js'), 'utf8');
    assert.match(service, /setRootMotionBone\(ctrlGo, runtime\.resolveData\(node, 'rootMotionBone'\)\)/);
    assert.match(runner, /setRootMotionBone\(ctrlGo, \$\{rootMotionBone\}\)/);
    assert.match(engine, /sampleCharacterRootMotion\(go\)/);
    assert.match(engine, /addCharacterHorizontalMotion\(/);
    assert.match(registry, /id: 'rootMotionBone', label: 'Root Motion Bone'/);
});
