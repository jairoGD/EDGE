const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('3D Viewer widgets have efficient defaults and sanitize their source/view settings', async () => {
    const { createWidget, sanitizeWidget } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    const viewer = createWidget('3d-viewer', {
        modelPath: 'models\\sword.model',
        actionPath: 'actions\\spin.action',
        viewerRenderFps: 999,
        viewerRenderScale: 3,
        viewerMaxResolution: 9000,
        viewerPitch: -200,
        sceneAnimationMode: 'ACTION',
        panX: 40,
        panY: -40,
        animationSpeed: -4
    });

    assert.equal(viewer.type, '3d-viewer');
    assert.equal(viewer.name, '3D Viewer');
    assert.equal(viewer.backgroundColor, 'transparent');
    assert.equal(viewer.modelPath, 'models/sword.model');
    assert.equal(viewer.actionPath, 'actions/spin.action');
    assert.equal(viewer.viewerRenderFps, 60);
    assert.equal(viewer.viewerRenderScale, 1);
    assert.equal(viewer.viewerMaxResolution, 2048);
    assert.equal(viewer.viewerPitch, -89);
    assert.equal(viewer.viewerSceneAnimationMode, 'action');
    assert.equal(viewer.viewerPanX, 10);
    assert.equal(viewer.viewerPanY, -10);
    assert.equal(viewer.animationSpeed, 0);

    const sceneViewer = sanitizeWidget({
        type: '3d-viewer',
        sourceMode: 'scene',
        objectUuid: 'player-uuid',
        objectName: 'Player'
    });
    assert.equal(sceneViewer.viewerSourceMode, 'scene');
    assert.equal(sceneViewer.sceneObjectId, 'player-uuid');
    assert.equal(sceneViewer.sceneObjectName, 'Player');
    assert.equal(sceneViewer.viewerSceneAnimationMode, 'scene');
    assert.equal(sceneViewer.viewerYaw, 0);
    assert.equal(sceneViewer.viewerPitch, 0);
    assert.equal(sceneViewer.viewerPanX, 0);
    assert.equal(sceneViewer.viewerPanY, 0);
});

test('3D Viewer is wired through the editor, runtime and one shared WebGL renderer', async () => {
    const [service, runtime, editor, typescriptTypes, pythonTypes] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/core/GUI3DViewerService.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/GUIManager.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/ui/GUIEditorPanel.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8')
    ]);

    assert.match(service, /this\.renderer = new this\.THREE\.WebGLRenderer/);
    assert.doesNotMatch(service, /entry\.renderer\s*=\s*new/);
    assert.match(service, /this\.modelTemplatePromises = new Map\(\)/);
    assert.match(service, /entry\.action\?\.isRunning\(\)/);
    assert.match(service, /setActive\(active = true\)/);
    assert.match(service, /normalizeSceneAnimationMode/);
    assert.match(service, /startSceneActionLoad\(entry\)/);
    assert.match(service, /if \(entry\.loadState !== 'ready'\) return;/);
    assert.match(service, /const mirrorSceneAnimation = normalizeSceneAnimationMode/);
    assert.match(service, /if \(mirrorSceneAnimation && index > 0\)/);
    assert.match(service, /clamp\(widget\.viewerPanX, -10, 10, 0\) \* radius/);
    assert.match(service, /source\.isMesh && target\.isMesh[\s\S]*target\.geometry = source\.geometry[\s\S]*target\.material = source\.material/);
    assert.match(runtime, /apply3DViewerWidgetStyles\(record\)/);
    assert.match(runtime, /defineLiveProperty\('sourceMode'/);
    assert.doesNotMatch(editor, /Use selected object from 3D View/);
    assert.doesNotMatch(editor, /Specific \.action/);
    assert.match(editor, /\{ value: 'action', label: '\.action' \}/);
    assert.match(editor, /\['Yaw', widget\.viewerYaw \?\? 0/);
    assert.match(editor, /\['Pitch', widget\.viewerPitch \?\? 0/);
    assert.match(editor, /\['Pan X',[\s\S]*\['Pan Y'/);
    assert.match(editor, /Drop a \.model or a scene object/);
    assert.match(typescriptTypes, /'3d-viewer'/);
    assert.match(pythonTypes, /'3d-viewer'/);
    assert.match(pythonTypes, /Edge3DViewerAnimationMode = Literal\['scene', 'action'\]/);
    assert.match(pythonTypes, /class EdgeWidget\(Protocol\):[\s\S]*sceneAnimationMode: Edge3DViewerAnimationMode[\s\S]*viewerPanX: float[\s\S]*viewerPanY: float/);
});

test('scene-backed 3D Viewer keeps scene appearance without overwriting a specific action pose', async () => {
    const { GUI3DViewerService } = await loadEsmModuleFromRepo('engine/core/GUI3DViewerService.js');
    const service = new GUI3DViewerService();
    let positionCopies = 0;
    let quaternionCopies = 0;
    let scaleCopies = 0;
    const vector = (counter) => ({ copy: () => { counter(); } });
    const sourceRoot = { traverse() {} };
    const sourceObject = { mesh: sourceRoot };
    const sourceChild = {
        position: {}, quaternion: {}, scale: {}, visible: true,
        isMesh: true, geometry: { id: 'new-geometry' }, material: { id: 'new-material' }
    };
    const targetChild = {
        position: vector(() => { positionCopies += 1; }),
        quaternion: vector(() => { quaternionCopies += 1; }),
        scale: vector(() => { scaleCopies += 1; }),
        visible: false,
        isMesh: true,
        geometry: null,
        material: null
    };
    const entry = {
        widget: { viewerSceneAnimationMode: 'action' },
        sourceObject,
        sourceHierarchySignature: 'stable',
        lastHierarchyCheckTime: 100,
        visualRoot: { updateMatrixWorld() {} },
        sourceNodes: [{ position: {}, quaternion: {}, scale: {}, visible: true }, sourceChild],
        visualNodes: [{ position: vector(() => {}), quaternion: vector(() => {}), scale: vector(() => {}), visible: true }, targetChild],
        needsRender: false
    };
    service.resolveSceneObject = () => sourceObject;

    assert.equal(service.syncSceneSource(entry, 100), true);
    assert.equal(positionCopies, 0);
    assert.equal(quaternionCopies, 0);
    assert.equal(scaleCopies, 0);
    assert.equal(targetChild.geometry, sourceChild.geometry);
    assert.equal(targetChild.material, sourceChild.material);

    entry.widget.viewerSceneAnimationMode = 'scene';
    assert.equal(service.syncSceneSource(entry, 100), true);
    assert.equal(positionCopies, 1);
    assert.equal(quaternionCopies, 1);
    assert.equal(scaleCopies, 1);
    service.dispose();
});

test('scene-backed 3D Viewer waits for its configured action before becoming render-ready', async () => {
    const { GUI3DViewerService } = await loadEsmModuleFromRepo('engine/core/GUI3DViewerService.js');
    const service = new GUI3DViewerService();
    let resolveClip;
    const clip = { name: 'idle' };
    service.loadActionClip = () => new Promise((resolve) => { resolveClip = resolve; });
    service.configureAnimation = (entry, loadedClip) => {
        assert.equal(loadedClip, clip);
        entry.action = { isRunning: () => true };
    };
    service.requestFrame = () => {};

    const entry = {
        widget: {
            viewerSceneAnimationMode: 'action',
            actionPath: 'actions/hero/idle.action'
        },
        visualGeneration: 2,
        sceneActionLoadingGeneration: -1,
        visualRoot: {},
        action: null,
        canvas: { isConnected: true },
        loadState: 'ready',
        error: '',
        needsRender: false
    };

    const loading = service.startSceneActionLoad(entry);
    assert.equal(entry.loadState, 'loading');
    assert.equal(entry.action, null);

    resolveClip(clip);
    await loading;

    assert.equal(entry.loadState, 'ready');
    assert.ok(entry.action);
    assert.equal(entry.needsRender, true);
    service.dispose();
});

test('runtime GUI rebuild reuses the 3D Viewer canvas and preserves its animation mixer', async () => {
    const [{ GUIManager }, { GUI3DViewerService }] = await Promise.all([
        loadEsmModuleFromRepo('engine/core/GUIManager.js'),
        loadEsmModuleFromRepo('engine/core/GUI3DViewerService.js')
    ]);
    const oldWidget = {
        id: 'character-preview',
        name: 'Character Preview',
        type: '3d-viewer',
        backgroundColor: 'transparent',
        borderWidth: 0,
        radius: 0
    };
    const parent = {
        removeChild(target) {
            target.parentNode = null;
            target.isConnected = false;
        }
    };
    const attributes = new Map();
    const canvas = {
        dataset: {},
        isConnected: true,
        parentNode: parent,
        setAttribute(name, value) { attributes.set(name, value); }
    };
    const service = new GUI3DViewerService();
    const serviceEntry = service.register(canvas, oldWidget, { runtime: true });
    const mixer = { id: 'preserved-mixer' };
    serviceEntry.mixer = mixer;
    serviceEntry.lastAnimationUpdateTime = 1234;

    const manager = Object.create(GUIManager.prototype);
    manager.widgetRecordsById = new Map([[
        oldWidget.id,
        { widget: oldWidget, viewer3DCanvas: canvas }
    ]]);
    manager.viewer3DService = service;
    manager.applyColorLayerBackground = () => {};
    manager.renderViewer3DCanvases = manager.capture3DViewerCanvasesForRender();

    assert.equal(manager.renderViewer3DCanvases.get(oldWidget.id), canvas);
    assert.equal(canvas.isConnected, false);

    const contentElement = {
        style: {},
        appendChild(target) {
            target.parentNode = this;
            target.isConnected = true;
        }
    };
    const nextWidget = { ...oldWidget, name: 'Updated Character Preview' };
    const nextRecord = { widget: nextWidget, contentElement, viewer3DCanvas: null };
    manager.apply3DViewerWidgetStyles(nextRecord);

    assert.equal(nextRecord.viewer3DCanvas, canvas);
    assert.equal(service.entries.get(canvas), serviceEntry);
    assert.equal(serviceEntry.mixer, mixer);
    assert.equal(serviceEntry.lastAnimationUpdateTime, 1234);
    assert.equal(serviceEntry.widget, nextWidget);
    assert.equal(attributes.get('aria-label'), nextWidget.name);
    assert.equal(manager.renderViewer3DCanvases.size, 0);
});

test('3D Viewer scripting API changes sources and animation settings without touching view properties', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const viewer = {
        id: 'inventory-preview',
        name: 'Item Preview',
        type: '3d-viewer',
        viewerSourceMode: 'asset',
        modelPath: '',
        actionPath: '',
        viewerSceneAnimationMode: 'scene',
        animationPlaying: true,
        animationLoop: true,
        animationSpeed: 1,
        viewerYaw: 17
    };
    const player = { uuid: 'player-uuid', name: 'Player', mesh: { isObject3D: true } };
    const manager = Object.create(GUIManager.prototype);
    manager.asset = { interfaces: [{ widgets: [viewer] }] };
    manager.widgetRecordsById = new Map();
    manager.widgetRecordsByLogicName = new Map();
    manager.engine = { gameObjects: [player] };
    let refreshCount = 0;
    manager.viewer3DService = { requestFrame: () => { refreshCount += 1; } };

    assert.equal(manager.set3DViewerWidgetModel(viewer.id, 'models\\sword.model'), true);
    assert.equal(viewer.viewerSourceMode, 'asset');
    assert.equal(viewer.modelPath, 'models/sword.model');

    assert.equal(manager.set3DViewerWidgetAnimation(viewer.id, 'actions\\spin.action', {
        play: false,
        loop: false,
        speed: 1.5
    }), true);
    assert.equal(viewer.actionPath, 'actions/spin.action');
    assert.equal(viewer.animationPlaying, false);
    assert.equal(viewer.animationLoop, false);
    assert.equal(viewer.animationSpeed, 1.5);

    assert.equal(manager.set3DViewerWidgetSceneObject(viewer.id, player), true);
    assert.equal(viewer.viewerSourceMode, 'scene');
    assert.equal(viewer.sceneObjectId, 'player-uuid');
    assert.equal(viewer.sceneObjectName, 'Player');

    assert.equal(manager.set3DViewerWidgetAnimation(viewer.id, 'actions/run.action', { mode: 'action' }), true);
    assert.equal(viewer.viewerSceneAnimationMode, 'action');
    assert.equal(manager.set3DViewerWidgetAnimation(viewer.id, '', { mode: 'scene' }), true);
    assert.equal(viewer.viewerSceneAnimationMode, 'scene');
    assert.equal(viewer.actionPath, '');

    assert.equal(manager.set3DViewerWidgetAnimationSpeed(viewer.id, 250), true);
    assert.equal(viewer.animationSpeed, 100);
    assert.equal(manager.set3DViewerWidgetLoop(viewer.id, true), true);
    assert.equal(manager.set3DViewerWidgetPlayback(viewer.id, true), true);
    assert.equal(viewer.animationLoop, true);
    assert.equal(viewer.animationPlaying, true);
    assert.equal(viewer.viewerYaw, 17);
    assert.ok(refreshCount >= 7);
    assert.equal(manager.set3DViewerWidgetSceneObject(viewer.id, 'Missing object'), false);
});

test('3D Viewer scripting API is exposed to JavaScript and Python', async () => {
    const [
        guiApi,
        logicApi,
        typescriptTypes,
        pythonTypes,
        fixtureTypescriptTypes,
        fixturePythonTypes,
        guide,
        javascriptDocs,
        pythonDocs,
        widgetDocs
    ] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/core/api/GuiAPI.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/api/LogicAPI.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'tests/fixtures/python/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'tests/fixtures/python/types/edge.pyi'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/editor/3d-viewer.md'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/scripting/api-gui.md'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/python/gui.md'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/python/widget-properties.md'), 'utf8')
    ]);
    const methods = [
        'set3DViewerWidgetModel',
        'set3DViewerWidgetSceneObject',
        'set3DViewerWidgetAnimation',
        'set3DViewerWidgetAnimationSpeed',
        'set3DViewerWidgetLoop',
        'set3DViewerWidgetPlayback'
    ];
    methods.forEach((method) => {
        assert.match(guiApi, new RegExp(`'${method}'`));
        assert.match(logicApi, new RegExp(`\\b${method}\\(`));
        assert.match(typescriptTypes, new RegExp(`\\b${method}\\(`));
        assert.match(pythonTypes, new RegExp(`def ${method}\\(`));
        assert.match(fixtureTypescriptTypes, new RegExp(`\\b${method}\\(`));
        assert.match(fixturePythonTypes, new RegExp(`def ${method}\\(`));
        assert.match(guide, new RegExp(method));
    });
    assert.match(typescriptTypes, /interface Edge3DViewerAnimationOptions/);
    assert.match(typescriptTypes, /options\?: Edge3DViewerAnimationOptions/);
    assert.match(pythonTypes, /class Edge3DViewerAnimationOptions\(TypedDict, total=False\)/);
    assert.match(pythonTypes, /options: Optional\[Edge3DViewerAnimationOptions\]/);
    assert.match(fixtureTypescriptTypes, /interface Edge3DViewerAnimationOptions/);
    assert.match(fixturePythonTypes, /class Edge3DViewerAnimationOptions\(TypedDict, total=False\)/);
    assert.match(javascriptDocs, /\[3D Viewer Widget\]\(\/editor\/3d-viewer\)/);
    assert.match(pythonDocs, /replaceMesh\(\)/);
    assert.match(widgetDocs, /viewerPanX[\s\S]*viewerPanY/);
    assert.match(guide, /All visible 3D Viewer widgets share one WebGL renderer/);
});
