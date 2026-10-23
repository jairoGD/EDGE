const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

class Vector3 {
    constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); }
    set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    copy(value) { return this.set(value.x, value.y, value.z); }
    clone() { return new Vector3(this.x, this.y, this.z); }
}

class Quaternion {
    constructor(x = 0, y = 0, z = 0, w = 1) { this.set(x, y, z, w); }
    set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; return this; }
    copy(value) { return this.set(value.x, value.y, value.z, value.w); }
    clone() { return new Quaternion(this.x, this.y, this.z, this.w); }
}

function createBone(name) {
    return {
        name,
        isBone: true,
        position: new Vector3(),
        rotation: new Vector3(),
        quaternion: new Quaternion(),
        scale: new Vector3(1, 1, 1),
        children: [],
        parent: null,
        add(child) {
            child.parent?.remove?.(child);
            this.children.push(child);
            child.parent = this;
        },
        remove(child) {
            const index = this.children.indexOf(child);
            if (index >= 0) this.children.splice(index, 1);
            if (child.parent === this) child.parent = null;
        },
        updateMatrix() {},
        updateMatrixWorld() {}
    };
}

function createOwner(uuid, bones, extraNodes = []) {
    return {
        uuid,
        mesh: {
            traverse(callback) { [...bones, ...extraNodes].forEach(callback); },
            updateMatrixWorld() {}
        }
    };
}

function wrapper(owner, bone) {
    return { uuid: `${owner.uuid}_node_${bone.name}`, name: bone.name, type: 'Bone', isVirtual: true, parent: owner, mesh: bone };
}

function captureTransform(object) {
    return {
        position: object.mesh.position.clone(),
        rotation: object.mesh.rotation.clone(),
        scale: object.mesh.scale.clone()
    };
}

class SetTransformCommand {
    constructor(engine, uuid, before, after) { Object.assign(this, { engine, uuid, before, after }); }
    apply(value) {
        const [ownerUuid, name] = this.uuid.split('_node_');
        const owner = this.engine.gameObjects.find((entry) => entry.uuid === ownerUuid);
        owner.mesh.traverse((node) => {
            if (node.name !== name) return;
            node.position.copy(value.position);
            node.rotation.copy(value.rotation);
            node.scale.copy(value.scale);
        });
    }
    execute() { this.apply(this.after); }
    undo() { this.apply(this.before); }
}

class CompositeCommand {
    constructor(label, commands) { this.label = label; this.commands = commands; }
    execute() { this.commands.forEach((command) => command.execute()); }
    undo() { [...this.commands].reverse().forEach((command) => command.undo()); }
}

test('bone pose clipboard matches names and mirrors common left/right suffixes', async () => {
    const clipboard = await loadEsmModuleFromRepo('engine/editor/animation/BonePoseClipboard.js');
    clipboard.clearBonePoseClipboard();
    assert.equal(clipboard.getMirroredBoneName('hand.L'), 'hand.R');
    assert.equal(clipboard.getMirroredBoneName('hand_R'), 'hand_L');
    assert.equal(clipboard.getMirroredBoneName('hand-l'), 'hand-r');
    assert.equal(clipboard.getMirroredBoneName('spine'), 'spine');

    const source = createBone('hand.L');
    source.position.set(2, 3, 4);
    source.rotation.set(0.1, 0.2, 0.3);
    source.quaternion.set(0.1, 0.2, 0.3, 0.9);
    source.scale.set(1, 2, 3);
    const left = createBone('hand.L');
    const right = createBone('hand.R');
    const sourceOwner = createOwner('source', [source]);
    const targetOwner = createOwner('target', [left, right]);
    assert.equal(clipboard.copySelectedBonePoses([wrapper(sourceOwner, source)]), 1);

    const history = { commands: [], execute(command) { command.execute(); this.commands.push(command); } };
    const count = clipboard.pasteBonePoses({
        engine: { gameObjects: [targetOwner] },
        history,
        selectedObjects: [wrapper(targetOwner, right)],
        mirrored: true,
        captureTransform,
        SetTransformCommand,
        CompositeCommand
    });
    assert.equal(count, 1);
    assert.deepEqual([right.position.x, right.position.y, right.position.z], [-2, 3, 4]);
    assert.deepEqual([right.scale.x, right.scale.y, right.scale.z], [1, 2, 3]);
    assert.equal(history.commands[0].label, undefined);
    history.commands[0].undo();
    assert.deepEqual([right.position.x, right.position.y, right.position.z], [0, 0, 0]);
});

test('pasted bones reach the transform commit handler before history is recorded', async () => {
    const clipboard = await loadEsmModuleFromRepo('engine/editor/animation/BonePoseClipboard.js');
    clipboard.clearBonePoseClipboard();
    const sourceBones = [createBone('arm'), createBone('leg')];
    sourceBones[0].position.set(2, 0, 0);
    sourceBones[1].position.set(0, 3, 0);
    const sourceOwner = createOwner('source', sourceBones);
    const targetBones = [createBone('arm'), createBone('leg')];
    const targetOwner = createOwner('target', targetBones);
    assert.equal(clipboard.copySelectedBonePoses(sourceBones.map((bone) => wrapper(sourceOwner, bone))), 2);

    const history = { commands: [], execute(command) { this.commands.push(command); } };
    let received = [];
    const count = clipboard.pasteBonePoses({
        engine: { gameObjects: [targetOwner] },
        history,
        selectedObjects: [wrapper(targetOwner, targetBones[0])],
        captureTransform,
        SetTransformCommand,
        CompositeCommand,
        onTransformCommit(objects) {
            received = objects.map((object) => object.uuid);
            assert.deepEqual(history.commands, []);
            return true;
        }
    });

    assert.equal(count, 2);
    assert.deepEqual(received, ['target_node_arm', 'target_node_leg']);
    assert.deepEqual(history.commands, []);
    assert.equal(targetBones[0].position.x, 2);
    assert.equal(targetBones[1].position.y, 3);
});

test('IK handles copy, paste, and mirror by effector bone name and handle type', async () => {
    const clipboard = await loadEsmModuleFromRepo('engine/editor/animation/BonePoseClipboard.js');
    clipboard.clearBonePoseClipboard();
    const sourceOwner = createOwner('source', []);
    const targetOwner = createOwner('target', []);
    const makeHandle = (uuid, owner, boneName, handleType) => {
        const mesh = {
            position: new Vector3(),
            rotation: new Vector3(),
            quaternion: new Quaternion(),
            scale: new Vector3(1, 1, 1)
        };
        return {
            uuid,
            isVirtual: true,
            isEditorIKHandle: true,
            editorIKBoneName: boneName,
            editorIKHandleType: handleType,
            parent: owner,
            mesh,
            captureEditorPoseTransform() {
                return {
                    position: mesh.position.clone(),
                    rotation: mesh.rotation.clone(),
                    quaternion: mesh.quaternion.clone(),
                    scale: mesh.scale.clone()
                };
            },
            applyEditorPoseTransform(transform) {
                mesh.position.copy(transform.position);
                mesh.rotation.copy(transform.rotation);
                mesh.quaternion.copy(transform.quaternion);
                mesh.scale.copy(transform.scale);
                return true;
            }
        };
    };
    const source = makeHandle('source-target', sourceOwner, 'hand.L', 'target');
    const mirroredTarget = makeHandle('target-target', targetOwner, 'hand.R', 'target');
    source.mesh.position.set(2, 3, 4);
    source.mesh.quaternion.set(0.1, 0.2, 0.3, 0.9);
    source.mesh.scale.set(1, 2, 3);
    const handlesByUuid = new Map([[mirroredTarget.uuid, mirroredTarget]]);

    class IKHandleTransformCommand {
        constructor(_engine, uuid, before, after) { Object.assign(this, { uuid, before, after }); }
        apply(value) {
            const handle = handlesByUuid.get(this.uuid);
            handle.mesh.position.copy(value.position);
            handle.mesh.rotation.copy(value.rotation);
            handle.mesh.scale.copy(value.scale);
        }
        execute() { this.apply(this.after); }
        undo() { this.apply(this.before); }
    }

    assert.equal(clipboard.copySelectedBonePoses([source]), 1);
    const history = { commands: [], execute(command) { command.execute(); this.commands.push(command); } };
    const count = clipboard.pasteBonePoses({
        engine: { gameObjects: [targetOwner] },
        history,
        selectedObjects: [mirroredTarget],
        mirrored: true,
        getEditorIKSelectionObjectsForOwner: (owner) => owner === targetOwner ? [mirroredTarget] : [],
        captureTransform,
        SetTransformCommand: IKHandleTransformCommand,
        CompositeCommand
    });

    assert.equal(count, 1);
    assert.deepEqual(
        [mirroredTarget.mesh.position.x, mirroredTarget.mesh.position.y, mirroredTarget.mesh.position.z],
        [-2, 3, 4]
    );
    assert.deepEqual(
        [mirroredTarget.mesh.scale.x, mirroredTarget.mesh.scale.y, mirroredTarget.mesh.scale.z],
        [1, 2, 3]
    );
    history.commands[0].undo();
    assert.deepEqual(
        [mirroredTarget.mesh.position.x, mirroredTarget.mesh.position.y, mirroredTarget.mesh.position.z],
        [0, 0, 0]
    );
});

test('DeleteBoneCommand safely removes an unused leaf and rebuilds skeleton GPU data', async () => {
    const { DeleteBoneCommand } = await loadEsmModuleFromRepo('engine/editor/history/DeleteBoneCommand.js');
    const root = createBone('root');
    const middle = createBone('middle');
    const tip = createBone('tip');
    root.add(middle);
    middle.add(tip);
    tip.position.set(0, 2, 0);
    const armatureRoot = createBone('armatureRoot');
    armatureRoot.isBone = false;
    armatureRoot.add(root);
    const skinIndex = { array: new Uint16Array([0, 1, 2, 1]), needsUpdate: false };
    const skinWeight = { array: new Float32Array([1, 1, 0, 1]), needsUpdate: false };
    let disposedTextures = 0;
    const skeleton = {
        bones: [root, middle, tip],
        boneInverses: [{ id: 0 }, { id: 1 }, { id: 2 }],
        boneTexture: { dispose() { disposedTextures += 1; } },
        init() {}, update() {}
    };
    const skinnedMesh = {
        isSkinnedMesh: true,
        skeleton,
        geometry: {
            getAttribute(name) {
                if (name === 'skinIndex') return skinIndex;
                if (name === 'skinWeight') return skinWeight;
                return null;
            }
        }
    };
    const owner = createOwner('hero', [root, middle, tip], [skinnedMesh]);
    owner.boneShapeOverrides = [{ boneName: 'tip', shape: 'CUBE' }];
    owner.editorHiddenBones = ['tip'];
    const command = new DeleteBoneCommand({ gameObjects: [owner] }, 'hero_node_tip');

    command.execute();
    assert.equal(tip.parent, null);
    assert.deepEqual(skeleton.bones.map((bone) => bone.name), ['root', 'middle']);
    assert.deepEqual(Array.from(skinIndex.array), [0, 1, 1, 1]);
    assert.equal(skeleton.boneTexture, null);
    assert.equal(disposedTextures, 1);
    assert.deepEqual(owner.boneShapeOverrides, []);
    assert.deepEqual(owner.editorHiddenBones, []);

    skeleton.boneTexture = { dispose() { disposedTextures += 1; } };
    command.undo();
    assert.equal(tip.parent, middle);
    assert.deepEqual(skeleton.bones.map((bone) => bone.name), ['root', 'middle', 'tip']);
    assert.deepEqual(Array.from(skinIndex.array), [0, 1, 2, 1]);
    assert.equal(skeleton.boneTexture, null);
    assert.equal(disposedTextures, 2);
    assert.deepEqual(owner.boneShapeOverrides, [{ boneName: 'tip', shape: 'CUBE' }]);
    assert.deepEqual(owner.editorHiddenBones, ['tip']);
});

test('DeleteBoneCommand refuses bones that deform vertices or support children', async () => {
    const { DeleteBoneCommand } = await loadEsmModuleFromRepo('engine/editor/history/DeleteBoneCommand.js');
    const root = createBone('root');
    const support = createBone('support');
    const weighted = createBone('weighted');
    root.add(support);
    support.add(weighted);
    const skinIndex = { array: new Uint16Array([2, 0, 0, 0]) };
    const skinWeight = { array: new Float32Array([0.75, 0.25, 0, 0]) };
    const skeleton = {
        bones: [root, support, weighted],
        boneInverses: [{}, {}, {}],
        boneTexture: null,
        init() {}, update() {}
    };
    const mesh = {
        isSkinnedMesh: true,
        skeleton,
        geometry: {
            getAttribute(name) { return name === 'skinIndex' ? skinIndex : name === 'skinWeight' ? skinWeight : null; }
        }
    };
    const owner = createOwner('hero', [root, support, weighted], [mesh]);
    const engine = { gameObjects: [owner] };

    const supportCommand = new DeleteBoneCommand(engine, 'hero_node_support');
    assert.equal(supportCommand.canExecute().ok, false);
    assert.match(supportCommand.canExecute().reason, /supports child bones/);
    assert.equal(supportCommand.execute(), false);
    assert.equal(support.parent, root);

    const weightedCommand = new DeleteBoneCommand(engine, 'hero_node_weighted');
    assert.equal(weightedCommand.canExecute().ok, false);
    assert.match(weightedCommand.canExecute().reason, /skin weights/);
    assert.equal(weightedCommand.execute(), false);
    assert.equal(weighted.parent, support);
});

test('viewport H hides selected bones and Alt+H reveals them without changing mesh visibility', async () => {
    const { createEditorHotkeysController } = await loadEsmModuleFromRepo('engine/editor/input/EditorHotkeysController.js');
    const listeners = [];
    const bone = createBone('arm.L');
    const owner = createOwner('hero', [bone]);
    owner.invisible = false;
    const selectedBone = wrapper(owner, bone);
    let handleHidden = false;
    const selectedHandle = {
        uuid: 'editor-ik-handle:hero:hand.L:pole',
        isVirtual: true,
        isEditorIKHandle: true,
        parent: owner,
        mesh: {},
        setEditorHidden(hidden) { handleHidden = hidden === true; }
    };
    let selectedUUIDs = [selectedBone.uuid];
    let helperRefreshes = 0;
    const windowRef = {
        editorPreferences: {},
        addEventListener(type, listener, capture = false) { listeners.push({ type, listener, capture }); },
        removeEventListener() {},
        applySelectionState(uuids) { selectedUUIDs = uuids; },
        refreshEditorBoneHelpers() { helperRefreshes += 1; },
        revealAllEditorIKHandles() {
            const changed = handleHidden;
            handleHidden = false;
            return changed;
        }
    };
    const layout = { hoveredPanel: { type: 'viewport' } };
    createEditorHotkeysController({
        windowRef,
        documentRef: { activeElement: null, getElementById() { return null; } },
        THREE: {},
        getEngine: () => ({ gameObjects: [owner] }),
        getLayoutManager: () => layout,
        getSelectedObjectUUIDs: () => selectedUUIDs,
        getSelectedObjects: () => [selectedBone, selectedHandle].filter((object) => selectedUUIDs.includes(object.uuid))
    });
    const keydown = listeners.find((entry) => entry.type === 'keydown' && entry.capture !== true).listener;
    const event = (altKey = false) => ({
        code: 'KeyH', key: 'h', timeStamp: Date.now(), repeat: false,
        altKey, ctrlKey: false, metaKey: false, shiftKey: false,
        preventDefault() {}, stopPropagation() {}
    });

    keydown(event());
    assert.deepEqual(owner.editorHiddenBones, ['arm.L']);
    assert.deepEqual(selectedUUIDs, []);
    assert.equal(owner.invisible, false);

    keydown(event(true));
    assert.deepEqual(owner.editorHiddenBones, []);
    assert.equal(owner.invisible, false);
    assert.equal(helperRefreshes, 2);

    selectedUUIDs = [selectedHandle.uuid];
    keydown(event());
    assert.equal(handleHidden, true);
    assert.deepEqual(selectedUUIDs, []);
    keydown(event(true));
    assert.equal(handleHidden, false);

    layout.hoveredPanel.type = 'actioneditor';
    selectedUUIDs = [selectedBone.uuid];
    keydown(event());
    assert.deepEqual(owner.editorHiddenBones, []);
});

test('viewport Delete removes selected bones through one undoable history command', async () => {
    const { createEditorHotkeysController } = await loadEsmModuleFromRepo('engine/editor/input/EditorHotkeysController.js');
    const listeners = [];
    const parent = createBone('parent');
    const child = createBone('child');
    parent.add(child);
    const sceneRoot = createBone('sceneRoot');
    sceneRoot.isBone = false;
    sceneRoot.add(parent);
    const owner = createOwner('hero', [parent, child]);
    const selectedBone = wrapper(owner, child);
    let selectedUUIDs = [selectedBone.uuid];
    const history = {
        command: null,
        execute(command) { this.command = command; command.execute(); }
    };
    const windowRef = {
        editorPreferences: {},
        addEventListener(type, listener, capture = false) { listeners.push({ type, listener, capture }); },
        removeEventListener() {},
        applySelectionState(uuids) { selectedUUIDs = uuids; }
    };
    createEditorHotkeysController({
        windowRef,
        documentRef: { activeElement: null, getElementById() { return null; } },
        THREE: {},
        getEngine: () => ({ gameObjects: [owner] }),
        getHistory: () => history,
        getLayoutManager: () => ({ hoveredPanel: { type: 'viewport' } }),
        getSelectedObjectUUIDs: () => selectedUUIDs,
        getSelectedObjects: () => selectedUUIDs.includes(selectedBone.uuid) ? [selectedBone] : []
    });
    const keydown = listeners.find((entry) => entry.type === 'keydown' && entry.capture !== true).listener;
    keydown({
        code: 'Delete', key: 'Delete', timeStamp: Date.now(), repeat: false,
        altKey: false, ctrlKey: false, metaKey: false, shiftKey: false,
        preventDefault() {}, stopPropagation() {}
    });

    assert.equal(child.parent, null);
    assert.deepEqual(selectedUUIDs, []);
    assert.ok(history.command);
    history.command.undo();
    assert.equal(child.parent, parent);
});
