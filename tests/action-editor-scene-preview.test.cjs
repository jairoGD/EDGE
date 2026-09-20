const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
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
    assert.deepEqual(result, { appliedChannels: 2, appliedProperties: 0, appliedObjects: 2 });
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
    assert.deepEqual(result, { appliedChannels: 0, appliedProperties: 0, appliedObjects: 0 });
});

test('global Action Editor preview evaluates Action Source property strips without transform tracks', async () => {
    const { applyActionEditorScenePreview } = await loadEsmModuleFromRepo(
        'engine/editor/animation/ActionEditorScenePreview.js'
    );
    const calls = [];
    const binding = {
        objectId: 'rig',
        object: { uuid: 'rig' },
        sourceFile: true,
        data: { layers: [], constraints: [{ type: 'property-strip' }] },
        channels: []
    };
    const result = applyActionEditorScenePreview([binding], 0.5, {
        applyPropertyStrips(source, time, receivedBinding) {
            calls.push({ source, time, receivedBinding });
            return 1;
        }
    });

    assert.equal(calls.length, 1);
    assert.equal(calls[0].time, 0.5);
    assert.equal(calls[0].receivedBinding, binding);
    assert.deepEqual(result, { appliedChannels: 0, appliedProperties: 1, appliedObjects: 1 });
});

test('persistent scene animation service keeps associated poses without an open Action Editor and restores only on unlink', async () => {
    const THREE = await import(pathToFileURL(path.join(__dirname, '..', 'engine/Runtime.js')).href);
    const serviceUrl = pathToFileURL(path.join(
        __dirname,
        '..',
        'engine/editor/animation/ActionEditorSceneAnimationService.js'
    )).href;
    const serviceModule = await import(`${serviceUrl}?persistent-preview-test`);
    const mesh = new THREE.Group();
    mesh.name = 'Cube';
    const object = { uuid: 'cube-id', name: 'Cube', mesh, children: [] };
    const engine = { isPlaying: false, gameObjects: [object], render() {} };
    let linked = true;
    const action = {
        name: 'Move Cube',
        duration: 1,
        tracks: [{
            name: 'Cube.position',
            type: 'vector',
            times: [0, 1],
            values: [2, 0, 0, 4, 0, 0]
        }]
    };
    const windowRef = {
        projectRoot: 'C:/Project',
        engineRef: engine,
        fetch: async (url) => {
            if (String(url).includes('action-bindings.json')) {
                return {
                    ok: true,
                    text: async () => JSON.stringify({
                        timelineFps: 60,
                        objectActions: linked ? { 'cube-id': 'actions/move.action' } : {}
                    })
                };
            }
            return { ok: true, text: async () => JSON.stringify(action) };
        }
    };
    const service = serviceModule.createActionEditorSceneAnimationService({
        windowRef,
        getEngine: () => engine,
        getProjectRoot: () => windowRef.projectRoot
    });
    await service.refresh({ reloadAssociations: true });
    assert.equal(mesh.position.x, 2);
    windowRef.__edgeActionEditorGlobalTimeline.time = 1;
    service.evaluate(1);
    assert.equal(mesh.position.x, 4);

    linked = false;
    await service.refresh({ reloadAssociations: true });
    assert.equal(mesh.position.x, 0);
    service.dispose();
});

test('restoring animated constraint properties never replaces Child Of instances created later', async () => {
    const THREE = await import(pathToFileURL(path.join(__dirname, '..', 'engine/Runtime.js')).href);
    const serviceUrl = pathToFileURL(path.join(
        __dirname,
        '..',
        'engine/editor/animation/ActionEditorSceneAnimationService.js'
    )).href;
    const serviceModule = await import(`${serviceUrl}?constraint-restore-test`);
    const mesh = new THREE.Group();
    mesh.name = 'Rig';
    const object = {
        uuid: 'rig-id',
        name: 'Rig',
        mesh,
        children: [],
        editorBoneChildOf: [{ id: 'animated-child', boneName: 'Hand', enabled: true, influence: 1 }]
    };
    const engine = { isPlaying: false, gameObjects: [object], render() {} };
    let linked = true;
    const actionSource = {
        assetType: 'edge-action-source',
        fps: 60,
        layers: [{ id: 'base', name: 'Base Layer', clip: { duration: 0, tracks: [] } }],
        constraints: [{
            id: 'enabled-channel',
            type: 'property-strip',
            label: 'Hand (Enable Child Of)',
            valueType: 'boolean',
            defaultValue: true,
            target: {
                kind: 'bone-constraint',
                ownerId: 'rig-id',
                boneName: 'Hand',
                constraintType: 'childOf',
                constraintId: 'animated-child',
                property: 'enabled'
            },
            strips: [{ id: 'off', start: 0, end: 1, value: false, enabled: true }]
        }]
    };
    const windowRef = {
        projectRoot: 'C:/Project',
        engineRef: engine,
        fetch: async (url) => {
            if (String(url).includes('action-bindings.json')) {
                return {
                    ok: true,
                    text: async () => JSON.stringify({
                        objectActions: linked ? { 'rig-id': 'actions/rig.actionsrc' } : {}
                    })
                };
            }
            return { ok: true, text: async () => JSON.stringify(actionSource) };
        }
    };
    const service = serviceModule.createActionEditorSceneAnimationService({
        windowRef,
        getEngine: () => engine,
        getProjectRoot: () => windowRef.projectRoot
    });
    await service.refresh({ reloadAssociations: true });
    assert.equal(object.editorBoneChildOf[0].enabled, false);

    object.editorBoneChildOf.push({ id: 'new-child', boneName: 'Hand', enabled: true, influence: 1 });
    linked = false;
    await service.refresh({ reloadAssociations: true });
    assert.equal(object.editorBoneChildOf.length, 2);
    assert.equal(object.editorBoneChildOf.find((entry) => entry.id === 'animated-child').enabled, true);
    assert.equal(object.editorBoneChildOf.find((entry) => entry.id === 'new-child').enabled, true);
    service.dispose();
});
