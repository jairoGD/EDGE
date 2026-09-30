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

test('a shorter scene Action Source holds its final key when playback skips over its end', async () => {
    const { applyActionEditorScenePreview } = await loadEsmModuleFromRepo(
        'engine/editor/animation/ActionEditorScenePreview.js'
    );
    const values = [];
    const propertyTimes = [];
    const ball = {
        assetType: 'edge-action-source',
        duration: 1,
        layers: [{
            blendMode: 'override', weight: 1,
            clip: { duration: 1, tracks: [{
                name: '.position', type: 'vector',
                times: [0.48333333333333334, 1],
                values: [-0.998, 0.158, -1.21, -1.276, 0.588, -1.677],
                edgeKeyInterpolations: [2300, null]
            }] },
            blocks: [{ type: 'keyframes', start: 0, end: null, sourceStart: 0, timeScale: 1, enabled: true }]
        }]
    };
    const hero = { assetType: 'edge-action-source', duration: 1.4833333333333334, layers: [], constraints: [{ type: 'property-strip' }] };
    const bindings = [{
        object: { name: 'Ball' }, sourceFile: true, data: ball,
        channels: [{ name: '.position', write(value) { values.push(value.slice()); return true; } }]
    }, { object: { name: 'Hero' }, sourceFile: true, data: hero, channels: [] }];
    for (const time of [0.95, 1.0166666666666666, 1.4833333333333334]) {
        applyActionEditorScenePreview(bindings, time, {
            applyPropertyStrips(source, propertyTime) {
                if (source === hero) propertyTimes.push(propertyTime);
                return 0;
            }
        });
    }
    assert.equal(values.length, 3, 'the final ball key must apply after its clip ends');
    assert.deepEqual(values[1], [-1.276, 0.588, -1.677]);
    assert.deepEqual(values[2], values[1]);
    assert.deepEqual(propertyTimes, [0.95, 1.0166666666666666, 1.4833333333333334]);
});

test('associated objects remain editable while the Action Editor is closed', async () => {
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
    let scheduledFrame = null;
    const windowRef = {
        projectRoot: 'C:/Project',
        engineRef: engine,
        requestAnimationFrame(callback) { scheduledFrame = callback; return 1; },
        cancelAnimationFrame() {},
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
    assert.equal(mesh.position.x, 0, 'loading the scene must not apply the first animation key');
    mesh.position.x = 7;
    scheduledFrame();
    assert.equal(mesh.position.x, 7, 'the background frame must not overwrite a viewport edit');
    await service.refresh();
    assert.equal(mesh.position.x, 7, 'refreshing associations must not snap the edited object');
    await service.resumeFromGameplay();
    assert.equal(mesh.position.x, 7, 'resuming the editor must not apply animation without a timeline');
    windowRef.__edgeActionEditorGlobalTimeline.time = 1;
    service.evaluate(1);
    assert.equal(mesh.position.x, 4);
    mesh.position.x = 9;
    scheduledFrame();
    assert.equal(mesh.position.x, 9, 'explicit preview must not keep locking the object afterward');

    linked = false;
    await service.refresh({ reloadAssociations: true });
    assert.equal(mesh.position.x, 0);
    service.dispose();
});

test('associated widgets preview on the shared timeline and restore before gameplay', async () => {
    const root = path.join(__dirname, '..');
    const serviceUrl = pathToFileURL(path.join(root, 'engine/editor/animation/ActionEditorSceneAnimationService.js')).href;
    const guiUrl = pathToFileURL(path.join(root, 'engine/editor/gui/GUIEditor.js')).href;
    const { getProjectGUIEditorSingleton } = await import(`${guiUrl}?v=75`);
    const { createActionEditorSceneAnimationService } = await import(`${serviceUrl}?widget-preview-test`);
    const guiEditor = getProjectGUIEditorSingleton();
    const original = {
        projectRoot: guiEditor.projectRoot,
        assetPath: guiEditor.assetPath,
        loadState: guiEditor.loadState,
        asset: guiEditor.asset
    };
    const widget = { id: 'notice', name: 'Notice', type: 'panel', opacity: 1 };
    guiEditor.projectRoot = 'C:/Project';
    guiEditor.assetPath = 'C:/Project/gui.json';
    guiEditor.loadState = 'loaded';
    guiEditor.asset = { interfaces: [{ id: 'main', name: 'Main', widgets: [widget] }] };
    guiEditor.invalidateWidgetPrefabIndex();
    let rendered = 0;
    const engine = { isPlaying: false, gameObjects: [], render() { rendered += 1; } };
    const windowRef = {
        projectRoot: 'C:/Project',
        engineRef: engine,
        layoutMgr: { panels: [{ state: { guiEditorController: {
            _panelActive: true,
            previewActionTargetWidget() { rendered += 1; }
        } } }] },
        fetch: async (url) => ({
            ok: true,
            text: async () => JSON.stringify(String(url).includes('action-bindings.json')
                ? { widgetActions: { 'widget:main:notice': 'actions/fade.action' } }
                : { name: 'Fade', duration: 1, tracks: [{
                    name: '.opacity', type: 'number', times: [0, 1], values: [1, 0]
                }] })
        })
    };
    const service = createActionEditorSceneAnimationService({ windowRef, getEngine: () => engine });
    try {
        await service.refresh({ reloadAssociations: true });
        assert.equal(widget.opacity, 1);
        assert.equal(service.evaluate(0.5), true);
        assert.equal(widget.opacity, 0.5);
        assert.ok(rendered > 0);
        service.prepareForGameplay();
        assert.equal(widget.opacity, 1);
    } finally {
        service.dispose();
        Object.assign(guiEditor, original);
        guiEditor.invalidateWidgetPrefabIndex();
    }
});

test('an Action Editor restored before the animation service owns timeline preview during playback', async () => {
    const fs = require('node:fs/promises');
    const THREE = await import(pathToFileURL(path.join(__dirname, '..', 'engine/Runtime.js')).href);
    const serviceUrl = pathToFileURL(path.join(
        __dirname, '..', 'engine/editor/animation/ActionEditorSceneAnimationService.js'
    )).href;
    const { createActionEditorSceneAnimationService } = await import(`${serviceUrl}?panel-before-service`);
    const mesh = new THREE.Group();
    const object = { uuid: 'ball', name: 'Ball', mesh, children: [] };
    const engine = { isPlaying: false, gameObjects: [object], render() {} };
    const windowRef = {
        projectRoot: 'C:/Project',
        engineRef: engine,
        __edgeActionEditorGlobalTimeline: {
            time: 0, fps: 60, projectRoot: 'C:/Project',
            listeners: new Set(), fpsListeners: new Set(), activePanels: 1
        },
        fetch: async (url) => ({
            ok: true,
            text: async () => JSON.stringify(String(url).includes('action-bindings.json')
                ? { objectActions: { ball: 'actions/ball.action' } }
                : { duration: 1, tracks: [{ name: '.position', type: 'vector', times: [0, 1], values: [1, 0, 0, 9, 0, 0] }] })
        })
    };
    const service = createActionEditorSceneAnimationService({
        windowRef,
        getEngine: () => engine,
        getProjectRoot: () => windowRef.projectRoot
    });
    await service.refresh({ reloadAssociations: true });
    assert.equal(service.evaluate(1), false);
    assert.equal(mesh.position.x, 0, 'the background service must not overwrite the open panel');

    const panelSource = await fs.readFile(path.join(__dirname, '..', 'engine/editor/animation/ActionEditorPanel.js'), 'utf8');
    assert.match(panelSource, /globalTimelineState\.activePanels\s*=\s*Math\.max\(0, Number\(globalTimelineState\.activePanels\) \|\| 0\) \+ 1/);
    assert.match(panelSource, /window\.__actionEditorSceneAnimationService\?\.setPanelActive\?\.\(false\)/);
    service.setPanelActive(false);
    await service.refresh({ reloadAssociations: true });
    assert.equal(mesh.position.x, 0, 'closing the panel must not start background playback');
    service.evaluate(0);
    assert.equal(mesh.position.x, 1, 'explicit preview still works after closing the panel');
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
    assert.equal(object.editorBoneChildOf[0].enabled, true);
    service.evaluate(0);
    assert.equal(object.editorBoneChildOf[0].enabled, false);

    object.editorBoneChildOf.push({ id: 'new-child', boneName: 'Hand', enabled: true, influence: 1 });
    linked = false;
    await service.refresh({ reloadAssociations: true });
    assert.equal(object.editorBoneChildOf.length, 2);
    assert.equal(object.editorBoneChildOf.find((entry) => entry.id === 'animated-child').enabled, true);
    assert.equal(object.editorBoneChildOf.find((entry) => entry.id === 'new-child').enabled, true);
    service.dispose();
});
