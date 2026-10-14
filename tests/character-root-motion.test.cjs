const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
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
    assert.equal(bone.position.z, 1);
    assert.equal(rootMotion.hasCharacterRootMotion(character), false);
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
    assert.match(engine, /consumeCharacterRootMotion\(go, desiredMove\)/);
    assert.match(registry, /id: 'rootMotionBone', label: 'Root Motion Bone'/);
});
