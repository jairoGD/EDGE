const assert = require('node:assert/strict');
const { pathToFileURL } = require('node:url');
const path = require('node:path');
const { test } = require('./harness.cjs');

const load = (file, version = '') => import(pathToFileURL(path.resolve(__dirname, '..', file)).href + version);

function makeFetch(files, writes) {
    return async (url, options) => {
        if (url.startsWith('/fs/search?')) {
            return { ok: true, json: async () => ({ items: [...files.keys()].map((path) => ({ path })) }) };
        }
        if (url.startsWith('/fs/read?path=')) {
            const path = decodeURIComponent(url.split('=')[1]);
            return files.has(path)
                ? { ok: true, text: async () => files.get(path) }
                : { ok: false, status: 404 };
        }
        assert.equal(url, '/api/save');
        const { path, content } = JSON.parse(options.body);
        writes.push(path);
        files.set(path, content);
        return { ok: true };
    };
}

async function makeRig() {
    const THREE = await load('engine/Runtime.js');
    const { createEditorIKController } = await load('engine/editor/constraints/EditorIKController.js');
    const mesh = new THREE.Group();
    const addBone = (name, parent = mesh) => {
        const bone = new THREE.Bone();
        bone.name = name;
        bone.position.y = 1;
        parent.add(bone);
        return bone;
    };
    const hip = addBone('Hip');
    const knee = addBone('Knee', hip);
    addBone('Foot', knee);
    const head = addBone('Head');
    const follower = addBone('Follower');
    const hair = addBone('Hair');
    const looseHair = addBone('LooseHair', hair);
    const disabled = addBone('Disabled');
    addBone('Idle');
    const target = { uuid: 'target', mesh: new THREE.Group() };
    target.mesh.position.set(3, 1, 0);
    const physicsFrames = [];
    const rig = {
        uuid: 'rig',
        mesh,
        editorBoneIK: [{ boneName: 'Foot', enabled: true, parentDepth: 2, targetPosition: { x: 1, y: 2, z: 0 } }],
        editorBoneChildOf: [
            { id: 'follow', boneName: 'Follower', enabled: true, targetObjectId: 'rig', targetBoneName: 'Hip', affect: 'bone', influence: 1 }
        ],
        editorBoneDampedTrack: [
            { id: 'head', boneName: 'Head', enabled: true, targetObjectId: 'target', trackAxis: 'Y', influence: 1 },
            { id: 'disabled', boneName: 'Disabled', enabled: false, targetObjectId: 'target', trackAxis: 'Y', influence: 1 }
        ],
        bonePhysics: [
            { boneName: 'Hair', enabled: true, active: true, childDepth: 1 },
            { boneName: 'Disabled', enabled: false, active: true, childDepth: 0 }
        ],
        updateBonePhysics(delta) {
            physicsFrames.push({ delta, names: this.bonePhysics.map(({ boneName }) => boneName) });
            const angle = Math.sin(physicsFrames.length * 0.23);
            hair.rotation.z = angle;
            looseHair.rotation.z = angle * 0.5;
        }
    };
    const engine = { gameObjects: [rig, target], isEditorMode: true, gizmoScene: new THREE.Group() };
    const windowRef = { THREE, engineRef: engine, projectRoot: 'C:/Project' };
    windowRef.editorIKController = createEditorIKController({ windowRef, documentRef: {}, THREE, getEngine: () => engine });
    const descriptor = { kind: 'object', key: 'object:rig', object: rig };
    return { rig, head, follower, disabled, physicsFrames, descriptor, windowRef };
}

test('Save As Action bakes enabled constraints and looped physics without touching the source or visible pose', async () => {
    const { normalizeActionSourceData } = await load('engine/editor/animation/ActionSourceModel.js');
    const { saveBakedAction } = await load('engine/editor/animation/ActionSourceExport.js');
    const { rig, head, follower, disabled, physicsFrames, descriptor, windowRef } = await makeRig();
    const sourcePath = 'C:/Project/actions/Walk.actionsrc';
    const outputPath = 'C:/Project/actions/Walk.action';
    const source = normalizeActionSourceData({
        fps: 20,
        layers: [{ clip: { duration: 1, tracks: [
            { name: 'Hip.position', type: 'vector', times: [0, 1], values: [0, 1, 0, 2, 1, 0] }
        ] } }]
    });
    const before = JSON.stringify(source);
    const settings = rig.bonePhysics;
    const priorRuntime = { states: new Map() };
    rig._bonePhysicsRuntime = priorRuntime;
    const files = new Map([[sourcePath, before]]);
    const writes = [];
    const baked = await saveBakedAction({
        windowRef, fetchRef: makeFetch(files, writes), source, sourcePath, outputPath,
        projectRoot: windowRef.projectRoot, context: { descriptor }
    });

    assert.deepEqual(writes, [outputPath]);
    assert.equal(JSON.stringify(source), before);
    assert.equal(files.get(sourcePath), before);
    assert.equal(rig.bonePhysics, settings);
    assert.equal(rig._bonePhysicsRuntime, priorRuntime);
    assert.deepEqual(head.quaternion.toArray(), [0, 0, 0, 1]);
    assert.deepEqual(disabled.quaternion.toArray(), [0, 0, 0, 1]);
    assert.deepEqual(follower.position.toArray(), [0, 1, 0]);
    assert.deepEqual(baked.tracks.map(({ name }) => name).sort(), [
        'Follower.position', 'Follower.quaternion', 'Follower.scale',
        'Foot.quaternion', 'Hair.quaternion', 'Head.quaternion', 'Hip.position',
        'Hip.quaternion', 'Knee.quaternion', 'LooseHair.quaternion'
    ]);
    assert.ok(baked.tracks.find(({ name }) => name === 'Head.quaternion').values.some((value) => value < -0.5));
    assert.deepEqual(baked.tracks.find(({ name }) => name === 'Hip.position').values, [0, 1, 0, 2, 1, 0]);
    assert.deepEqual(baked.tracks.find(({ name }) => name === 'Follower.position').values, [0, 1, 0, 2, 1, 0]);
    for (const name of ['Hair.quaternion', 'LooseHair.quaternion']) {
        const track = baked.tracks.find((track) => track.name === name);
        assert.ok(track.times.length > 2);
        assert.deepEqual(track.values.slice(0, 4), track.values.slice(-4));
    }
    assert.ok(physicsFrames.length > 21);
    assert.ok(physicsFrames.every(({ names }) => names.length === 1 && names[0] === 'Hair'));
});

test('Saving a source or project updates an existing same-name Action and preserves asset identity', async () => {
    const { normalizeActionSourceData } = await load('engine/editor/animation/ActionSourceModel.js');
    const { getActionEditorWorkingSet } = await load('engine/editor/animation/ActionEditorWorkingSet.js', '?v=2');
    const { createProjectSaveController } = await load('engine/editor/project/ProjectSaveController.js');
    const { descriptor, rig, windowRef } = await makeRig();
    rig.bonePhysics = [];
    windowRef.engineRef.getAllGameObjects = () => windowRef.engineRef.gameObjects;
    windowRef.engineRef.toJSON = () => ({ objects: [] });
    windowRef.currentScenePath = 'C:/Project/scenes/animation.scene';
    windowRef.__actionEditorSceneAnimationService = { bindings: new Map() };
    const sourcePath = 'C:/Project/actions/source/Walk.actionsrc';
    const outputPath = 'C:/Project/actions/runtime/Walk.action';
    const writes = [];
    const files = new Map();
    windowRef.fetch = makeFetch(files, writes);
    const source = normalizeActionSourceData({
        layers: [{ clip: { duration: 1, tracks: [
            { name: 'Hip.position', type: 'vector', times: [0, 1], values: [0, 1, 0, 2, 1, 0] }
        ] } }]
    });
    const model = {
        document: {},
        sourceDocument: source,
        isDirty: true,
        serialize: () => JSON.stringify(source),
        markSaved() { this.isDirty = false; }
    };
    const workingSet = getActionEditorWorkingSet(windowRef);
    workingSet.set(sourcePath, model, { sourceFile: true }).bakeContext = { descriptor };
    await workingSet.save(sourcePath, windowRef.fetch);
    assert.deepEqual(writes.splice(0), [sourcePath]);
    files.set(outputPath, JSON.stringify({ uuid: 'walk-uuid', tracks: [] }));
    await workingSet.save(sourcePath, windowRef.fetch);
    assert.deepEqual(writes.splice(0), [sourcePath, outputPath]);
    const firstBake = JSON.parse(files.get(outputPath));
    assert.equal(firstBake.uuid, 'walk-uuid');
    assert.ok(firstBake.tracks.some(({ name }) => name === 'Head.quaternion'));

    // The source is no longer open and the rig is found via the link in the Action asset.
    workingSet.delete(sourcePath);
    rig.editorBoneDampedTrack[0].enabled = false;
    const save = createProjectSaveController({ windowRef });
    assert.equal(await save.saveProject(), true);
    assert.deepEqual(writes, [outputPath, windowRef.currentScenePath]);
    const refreshed = JSON.parse(files.get(outputPath));
    assert.equal(refreshed.uuid, firstBake.uuid);
    assert.ok(!refreshed.tracks.some(({ name }) => name === 'Head.quaternion'));
    assert.equal(files.get(sourcePath), JSON.stringify(source));
});
