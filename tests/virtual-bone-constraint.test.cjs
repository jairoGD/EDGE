const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

class Value {
    constructor(x = 0, y = 0, z = 0, w) { Object.assign(this, { x, y, z }); if (w !== undefined) this.w = w; }
    set(...values) { [this.x, this.y, this.z, this.w] = values; return this; }
    normalize() { return this; }
}
class Node {
    constructor(name = '', isBone = false) {
        Object.assign(this, { name, isBone, children: [], parent: null, userData: {}, position: new Value(), quaternion: new Value(0, 0, 0, 1), scale: new Value(1, 1, 1) });
    }
    add(child) { child.parent?.remove(child); this.children.push(child); child.parent = this; }
    remove(child) { this.children = this.children.filter((item) => item !== child); child.parent = null; }
    attach(child) { this.add(child); }
    traverse(callback) { callback(this); this.children.forEach((child) => child.traverse(callback)); }
    getObjectByName(name) { let found = null; this.traverse((node) => { if (!found && node.name === name) found = node; }); return found; }
}
let nextId = 0;
const source = fs.readFileSync(path.join(__dirname, '../engine/shared/VirtualBoneConstraint.js'), 'utf8')
    .replace("import * as THREE from 'three';", '')
    .replaceAll('export function ', 'function ');
const constraints = new Function('THREE', `${source}\nreturn { addVirtualBoneConstraint, removeVirtualBoneConstraint, syncVirtualBoneConstraints, captureVirtualBoneConstraints };`)({
    Bone: class extends Node { constructor() { super('', true); } },
    MathUtils: { generateUUID: () => `virtual-${++nextId}` }
});

test('Virtual Bone persists as a real bone after mesh replacement and accepts attached objects', () => {
    const root = new Node('Rig');
    const hand = new Node('Hand', true);
    root.add(hand);
    const owner = { mesh: root, virtualBones: [], boneShapeOverrides: [] };
    const entry = constraints.addVirtualBoneConstraint(owner, 'Hand');
    assert.ok(entry);
    assert.equal(owner.boneShapeOverrides[0].shape, 'SPHERE');
    const virtual = root.getObjectByName(entry.name);
    assert.equal(virtual.isBone, true);
    assert.equal(virtual.parent, hand);

    const camera = new Node('Camera');
    camera.userData.gameObject = { parentBoneName: entry.name };
    virtual.add(camera);
    virtual.position.set(2, 3, 4);
    owner.virtualBones = constraints.captureVirtualBoneConstraints(owner);

    const replacement = new Node('Rig');
    const newHand = new Node('Hand', true);
    replacement.add(newHand);
    owner.mesh = replacement;
    constraints.syncVirtualBoneConstraints(owner);
    const recreated = replacement.getObjectByName(entry.name);
    assert.equal(recreated.parent, newHand);
    assert.equal(recreated.position.x, 2);
    assert.equal(recreated.position.y, 3);
    assert.equal(recreated.position.z, 4);
    recreated.add(camera);
    assert.equal(camera.parent, recreated);

    assert.equal(constraints.removeVirtualBoneConstraint(owner, entry.id), true);
    assert.equal(replacement.getObjectByName(entry.name), null);
    assert.equal(camera.parent, newHand);
    assert.equal(camera.userData.gameObject.parentBoneName, 'Hand');
});

test('Action channels include a Virtual Bone in both source and baked track naming', async () => {
    const { buildActionTargetChannels } = await loadEsmModuleFromRepo('engine/editor/animation/ActionTargetBinding.js');
    const root = new Node('Rig');
    const hand = new Node('Hand', true);
    root.add(hand);
    const owner = { mesh: root, virtualBones: [], boneShapeOverrides: [] };
    const entry = constraints.addVirtualBoneConstraint(owner, 'Hand');
    const channels = buildActionTargetChannels({ kind: 'object', object: owner, label: 'Rig' });
    const virtualChannels = channels.filter((channel) => channel.name.startsWith(`${entry.name}.`));
    assert.deepEqual(virtualChannels.map((channel) => channel.name).sort(), [
        `${entry.name}.position`, `${entry.name}.quaternion`, `${entry.name}.scale`
    ].sort());
    assert.ok(virtualChannels.every((channel) => channel.transformTargetKind === 'bone'));

    const { bakeActionSourceBones, resolveBoneActionTrack } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceBake.js');
    const virtual = root.getObjectByName(entry.name);
    const baked = bakeActionSourceBones({
        bones: [hand, virtual], duration: 1, fps: 2, createUuid: () => 'baked-virtual',
        sampleAtTime(time) { virtual.position.x = time * 3; }
    });
    const positionTrack = baked.tracks.find((track) => track.name === `${entry.name}.position`);
    assert.ok(positionTrack);
    assert.equal(positionTrack.values.at(-3), 3);
    assert.equal(resolveBoneActionTrack(positionTrack.name, [hand.name, virtual.name]).boneName, virtual.name);
});

test('Runtime .action tracks move a Virtual Bone and its attached camera without a skeleton entry', async () => {
    const THREE = await import(pathToFileURL(path.join(__dirname, '../engine/Runtime.js')).href);
    const root = new THREE.Group();
    const parent = new THREE.Bone();
    parent.name = 'Hand';
    root.add(parent);
    const virtual = new THREE.Bone();
    virtual.name = 'Hand_Virtual';
    parent.add(virtual);
    const camera = new THREE.PerspectiveCamera();
    virtual.add(camera);
    const clip = new THREE.AnimationClip('CameraMove', 1, [
        new THREE.VectorKeyframeTrack('Hand_Virtual.position', [0, 1], [0, 0, 0, 3, 2, 1])
    ]);
    const mixer = new THREE.AnimationMixer(root);
    const action = mixer.clipAction(clip).setLoop(THREE.LoopOnce, 1);
    action.clampWhenFinished = true;
    action.play();
    mixer.update(1);
    root.updateMatrixWorld(true);
    assert.equal(virtual.position.x, 3);
    assert.equal(camera.getWorldPosition(new THREE.Vector3()).x, 3);
});
