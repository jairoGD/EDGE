const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.join(__dirname, '..');

async function loadEngine() {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8');
    const sourceWithoutImports = source.replace(/^import[\s\S]*?;\s*/gm, '');
    const moduleSource = `
        const getRuntimeConsoleBridge = () => null;
        const createDefaultPostProcessConfig = () => ({});
        ${sourceWithoutImports}
        //# sourceURL=engine/core/Engine.js
    `;
    return import(`data:text/javascript;base64,${Buffer.from(moduleSource).toString('base64')}`);
}

test('Display menu exposes its checkboxes and the three viewport display modes', async () => {
    const html = await fs.readFile(path.join(REPO_ROOT, 'index.html'), 'utf8');
    const collidersIndex = html.indexOf('id="chk-show-colliders"');
    const displayModeIndex = html.indexOf('id="sel-viewport-display-mode"');
    const projectionModeIndex = html.indexOf('id="sel-viewport-projection-mode"');
    const editorFovIndex = html.indexOf('id="inp-editor-fov"');
    const fisheyeZoomIndex = html.indexOf('id="inp-viewport-fisheye-zoom"');
    const debugInfoIndex = html.indexOf('id="chk-show-engine-stats"');
    const gizmosIndex = html.indexOf('id="chk-show-gizmos"');

    assert.ok(collidersIndex >= 0);
    assert.ok(debugInfoIndex > collidersIndex);
    assert.ok(gizmosIndex > debugInfoIndex);
    assert.ok(displayModeIndex > gizmosIndex);
    assert.ok(projectionModeIndex > displayModeIndex);
    assert.ok(editorFovIndex > projectionModeIndex);
    assert.ok(fisheyeZoomIndex > editorFovIndex);
    assert.match(html, /id="chk-show-gizmos"[^>]*\bchecked\b[^>]*onchange="window\.setViewportGizmosVisible\(this\.checked\)"/);
    assert.match(html, /<option value="shaded" selected>Shaded<\/option>/);
    assert.match(html, /<option value="solid">Solid<\/option>/);
    assert.match(html, /<option value="wireframe">Wireframe<\/option>/);
    assert.match(html, /<option value="perspective" selected>Perspective<\/option>/);
    assert.match(html, /<option value="orthographic">Orthographic<\/option>/);
    assert.match(html, /<option value="fisheye">Fish Eye<\/option>/);
    assert.match(html, /id="row-viewport-fisheye-zoom" class="menu-input-row" hidden/);
    assert.match(html, /\.menu-input-row\[hidden\]\s*\{\s*display: none !important;/);
    assert.equal((html.match(/class="menu-check-input"/g) || []).length, 4);
    assert.doesNotMatch(html, /class="menu-toggle-input"/);
});

test('Show gizmos toggles both editor render passes while Play hides the viewport grid', async () => {
    const { pathToFileURL } = require('node:url');
    const { Layers } = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href);
    const { createDebugDisplayController } = await loadEsmModuleFromRepo('engine/editor/ui/DebugDisplayController.js');
    const { Engine } = await loadEngine();
    const windowRef = {};
    const documentRef = { getElementById: () => null, querySelector: () => null };
    const camera = { layers: new Layers() };
    const gameCamera = { layers: new Layers() };
    // Scene cameras in the editor may already have the gizmo layer enabled.
    gameCamera.layers.enable(1);
    const frames = [];
    const tintScopes = [];
    const engine = Object.assign(Object.create(Engine.prototype), {
        isEditorMode: true, isPlaying: false, camera, gameObjects: [],
        stats: {}, scene: {}, gizmoScene: {}, debugLineCount: 0, debugLineMesh: {},
        renderer: {
            info: { reset() {} }, clearDepth() {},
            setEditorSelectionTint(scene) { tintScopes.push(scene); },
            render(scene, renderCamera) {
                const layers = renderCamera.layers;
                frames.push(scene === engine.scene
                    ? ['scene', layers.isEnabled(0), layers.isEnabled(1), layers.isEnabled(2)]
                    : ['gizmos', layers.isEnabled(1)]);
            }
        },
        onResize() {}, _ensureRendererViewportSizeCurrent() {},
        _refreshManagedAnimatedGifTexturesForFrame() {}, _updateLayerDepthFactorUniformsForFrame() {},
        _updateLayerSceneColorUniformsForFrame() {}, _updateLayerOpticsSceneCaptureUniformsForFrame() {},
        _clearMainRenderTarget() {}
    });
    engine._ensurePostProcessComposer = () => assert.fail('Selection must not enable the compositor');
    engine.setEditorSelectionTintTargets([{ mesh: {} }]);
    windowRef.engineRef = engine;
    createDebugDisplayController({ windowRef, documentRef });
    const previousWindow = global.window;
    global.window = windowRef;
    try {
        engine.render();
        assert.deepEqual(frames.splice(0), [['scene', true, true, true], ['gizmos', true]]);
        assert.deepEqual(tintScopes.splice(0), [engine.scene, null]);
        assert.equal(camera.layers.mask, 1);
        windowRef.setViewportGizmosVisible(false);
        engine.render();
        assert.deepEqual(frames.splice(0), [['scene', true, false, true]]);

        windowRef.isPilotingCamera = true;
        windowRef.pilotCameraTarget = { cameraComponent: gameCamera };
        engine.render();
        assert.deepEqual(frames.splice(0), [['scene', true, false, true]]);
        assert.equal(gameCamera.layers.mask, 3);
        assert.equal(engine.camera, camera);
        windowRef.isPilotingCamera = false;

        windowRef.setViewportGizmosVisible(true);
        engine.isPlaying = true;
        engine.camera = gameCamera;
        tintScopes.length = 0;
        engine.render();
        assert.deepEqual(frames.splice(0), [['scene', true, false, false]]);
        assert.deepEqual(tintScopes, []);
        assert.equal(gameCamera.layers.mask, 3);

        engine.isPlaying = false;
        engine.camera = camera;
        engine.render();
        assert.deepEqual(frames.splice(0), [['scene', true, true, true], ['gizmos', true]]);
    } finally {
        global.window = previousWindow;
    }
});

test('embedded Play applies the active camera fixed aspect to projection and viewport', async () => {
    const { Engine } = await loadEngine();
    let projectionAspect, viewport, scissor, scissorEnabled;
    const cameraObject = {
        fixedAspect: true, resolutionWidth: 1600, resolutionHeight: 900,
        applyProjectionAspect(aspect) { projectionAspect = aspect; }
    };
    const engine = Object.assign(Object.create(Engine.prototype), {
        isEditorMode: true, isPlaying: true,
        camera: { userData: { gameObject: cameraObject }, updateProjectionMatrix() {} },
        _measureRendererHostSize: () => ({ width: 800, height: 600 }),
        renderer: {
            setSize() {},
            setViewport(...args) { viewport = args; },
            setScissor(...args) { scissor = args; },
            setScissorTest(enabled) { scissorEnabled = enabled; }
        }
    });
    const previousWindow = global.window;
    global.window = { innerWidth: 800, innerHeight: 600 };
    try {
        engine.onResize();
        assert.equal(projectionAspect, 16 / 9);
        assert.deepEqual(viewport, [0, 75, 800, 450]);
        assert.deepEqual(scissor, viewport);
        assert.equal(scissorEnabled, true);
        assert.deepEqual(engine._getPostProcessViewportSize(), { width: 800, height: 450 });

        cameraObject.fixedAspect = false;
        engine._ensureRendererViewportSizeCurrent();
        assert.equal(projectionAspect, 4 / 3);
        assert.deepEqual(viewport, [0, 0, 800, 600]);
        assert.equal(scissorEnabled, false);
    } finally {
        global.window = previousWindow;
    }
});

test('embedded Fixed Aspect keeps GUI and mouse aligned after resizing and clears bars to black', async () => {
    const { Engine } = await loadEngine();
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const { InputSystem } = await loadEsmModuleFromRepo('engine/core/InputSystem.js');
    const logicSource = await fs.readFile(path.join(REPO_ROOT, 'engine/core/LogicRunner.js'), 'utf8');
    const pointerMethods = logicSource.slice(logicSource.indexOf('    _getCanvasViewportSize() {'),
        logicSource.indexOf('    _resolveHitGameObjectFromIntersection('));
    const PointerLogic = new Function(`return class {${pointerMethods}}`)();
    const size = { width: 800, height: 603 };
    const canvas = { getBoundingClientRect: () => ({ ...size, left: 40, top: 20 }) };
    let clearColor = 0xffffff, clearAlpha = 0, scissor = false;
    const clears = [];
    const engine = Object.assign(Object.create(Engine.prototype), {
        canvas, isEditorMode: true, isPlaying: true, _viewportClearColor: {},
        _measureRendererHostSize: () => size,
        camera: { userData: { gameObject: { fixedAspect: true } }, updateProjectionMatrix() {} },
        renderer: {
            setSize() {}, setViewport() {}, setScissor() {}, setScissorTest(value) { scissor = value; },
            getClearColor(target) { target.value = clearColor; return target; }, getClearAlpha() { return clearAlpha; },
            setClearColor(color, alpha) { clearColor = typeof color === 'number' ? color : color.value; clearAlpha = alpha; },
            clear() { clears.push({ clearColor, clearAlpha, scissor }); }
        }
    });
    const gui = Object.assign(Object.create(GUIManager.prototype), {
        engine, runtimeContainerRectResolver: () => engine.getRenderViewportRect(), viewportFrame: { style: {} },
        render() {}
    });
    const input = Object.assign(Object.create(InputSystem.prototype), {
        canvas, getGameViewport: () => engine.getRenderViewportRect(),
        mouse: { x: 0, y: 0, buttons: new Map(), buttonsPressed: new Set() }
    });
    const logic = Object.assign(new PointerLogic(), { engine });
    Object.assign(engine, { guiManager: gui, input });
    const originalWindow = global.window, originalDocument = global.document;
    global.window = { innerWidth: 800, innerHeight: 603 };
    global.document = { pointerLockElement: null };
    const click = (clientX, clientY) => input._onMouseDown({ clientX, clientY, target: canvas, button: 0 });
    try {
        engine.onResize();
        assert.equal(gui.viewportFrame.style.top, '97px');
        click(440, 96);
        assert.equal(input.mouse.buttonsPressed.size, 0);
        click(440, 322);
        assert.equal(input.mouse.buttonsPressed.has(0), true);
        assert.deepEqual(logic._getCanvasNormalizedPointer(), { x: 400, y: 302, nx: 0, ny: 0 });

        size.width = 1002;
        size.height = 450;
        engine._ensureRendererViewportSizeCurrent();
        assert.equal(gui.viewportFrame.style.left, '141px');
        assert.equal(gui.viewportFrame.style.top, '20px');
        click(541, 245);
        assert.deepEqual(logic._getCanvasNormalizedPointer(), { x: 501, y: 225, nx: 0, ny: 0 });
        assert.deepEqual(gui.convertCanvasPointToRuntimePoint(input.mouse.x, input.mouse.y), { x: 400, y: 225 });

        engine._clearMainRenderTarget();
        assert.deepEqual(clears, [
            { clearColor: 0, clearAlpha: 1, scissor: false },
            { clearColor: 0xffffff, clearAlpha: 0, scissor: true }
        ]);
    } finally {
        global.window = originalWindow;
        global.document = originalDocument;
    }
});

test('Display controller normalizes the selected viewport mode through the engine', async () => {
    const { createDebugDisplayController } = await loadEsmModuleFromRepo('engine/editor/ui/DebugDisplayController.js');
    const select = { value: 'shaded' };
    const engine = {
        isPlaying: false,
        setEditorViewportDisplayMode(mode) {
            return mode === 'solid' ? 'solid' : 'shaded';
        }
    };
    const documentRef = {
        documentElement: { classList: { toggle() {} } },
        getElementById(id) {
            if (id === 'sel-viewport-display-mode') return select;
            return null;
        },
        querySelector() { return null; }
    };
    const windowRef = { engineRef: engine };
    const controller = createDebugDisplayController({ windowRef, documentRef });

    assert.equal(controller.setViewportDisplayMode('solid'), 'solid');
    assert.equal(select.value, 'solid');
    assert.equal(windowRef.setViewportDisplayMode, controller.setViewportDisplayMode);
    assert.equal(controller.setViewportDisplayMode('invalid'), 'shaded');
    assert.equal(select.value, 'shaded');
});

test('Display controller applies the editor viewport projection choice', async () => {
    const { createDebugDisplayController } = await loadEsmModuleFromRepo('engine/editor/ui/DebugDisplayController.js');
    const select = { value: 'perspective' };
    const zoomRow = { hidden: true };
    const zoomInput = { value: '1' };
    const engine = {
        isPlaying: false,
        setEditorViewportProjectionMode(mode) {
            return ['perspective', 'orthographic', 'fisheye'].includes(mode) ? mode : 'perspective';
        },
        setEditorViewportFisheyeZoom(value) {
            this.zoom = Math.max(0.1, Math.min(4, Number(value)));
            return this.zoom;
        }
    };
    const documentRef = {
        documentElement: { classList: { toggle() {} } },
        getElementById(id) {
            return {
                'sel-viewport-projection-mode': select,
                'row-viewport-fisheye-zoom': zoomRow,
                'inp-viewport-fisheye-zoom': zoomInput
            }[id] || null;
        },
        querySelector() { return null; }
    };
    const windowRef = { engineRef: engine };
    const controller = createDebugDisplayController({ windowRef, documentRef });

    assert.equal(controller.setViewportProjectionMode('fisheye'), 'fisheye');
    assert.equal(select.value, 'fisheye');
    assert.equal(zoomRow.hidden, false);
    assert.equal(controller.setViewportFisheyeZoom('2.5'), 2.5);
    assert.equal(zoomInput.value, '2.5');
    assert.equal(engine.zoom, 2.5);
    assert.equal(windowRef.setViewportProjectionMode, controller.setViewportProjectionMode);
    assert.equal(windowRef.setViewportFisheyeZoom, controller.setViewportFisheyeZoom);
    assert.equal(controller.setViewportProjectionMode('orthographic'), 'orthographic');
    assert.equal(select.value, 'orthographic');
    assert.equal(zoomRow.hidden, true);
    assert.equal(controller.setViewportProjectionMode('fisheye'), 'fisheye');
    assert.equal(zoomRow.hidden, false);
    assert.equal(zoomInput.value, '2.5');
});

test('Engine viewport display overrides are editor-only, procedural, and restored after rendering', async () => {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8');

    assert.match(source, /editorViewportDisplayMode = 'shaded'/);
    assert.match(source, /new THREE\.MeshMatcapMaterial\(/);
    assert.match(source, /new THREE\.DataTexture\(/);
    assert.match(source, /new THREE\.MeshBasicMaterial\(\{[\s\S]*?wireframe: true/);
    assert.match(source, /wireframe\.userData\.editorPolygonWireframe = true/);
    assert.match(source, /if \(!this\.isEditorMode \|\| this\.isPlaying \|\| mode === 'shaded'\) return \[\]/);
    assert.match(source, /const editorViewportDisplayOverrides = this\._prepareEditorViewportDisplayOverrides\(\);[\s\S]*?try \{[\s\S]*?this\._renderMainScene\(renderViewport\);[\s\S]*?finally \{[\s\S]*?this\._restoreEditorViewportDisplayOverrides\(editorViewportDisplayOverrides\)/);
    assert.match(source, /node\.isPoints \|\| node\.isSprite/);
});

test('Viewport wireframe omits polygon diagonals while standard wireframe keeps the triangles', async () => {
    const url = relative => pathToFileURL(path.join(REPO_ROOT, relative)).href;
    const [THREE, { WebGLGeometries }] = await Promise.all([
        import(url('engine/Core.js')), import(url('engine/renderers/webgl/WebGLGeometries.js'))
    ]);
    const geometries = WebGLGeometries({}, {}, {}, {});
    const segments = (geometry, polygonBoundaries) => {
        const indices = geometries.getWireframeAttribute(geometry, polygonBoundaries).array;
        const position = geometry.getAttribute('position');
        const points = id => [position.getX(id), position.getY(id), position.getZ(id)].join(',');
        const edges = new Set();
        for (let i = 0; i < indices.length; i += 2) {
            const a = points(indices[i]), b = points(indices[i+1]);
            if (a !== b) edges.add([a,b].sort().join('/'));
        }
        return edges;
    };
    const cube = new THREE.BoxGeometry();
    assert.equal(segments(cube, true).size, 12);
    assert.equal(segments(cube, false).size, 18);
    for (const source of [new THREE.SphereGeometry(1,8,6), new THREE.CapsuleGeometry(1,1,4,8), new THREE.CylinderGeometry(1,1,2,8)]) {
        assert.ok(segments(source, true).size < segments(source, false).size, source.type);
    }
    const imported = new THREE.PlaneGeometry().toNonIndexed();
    assert.equal(segments(imported, true).size, 5);
    imported.userData.polygonWireframeEdges = [5,3];
    const model = JSON.parse(JSON.stringify(new THREE.Mesh(imported, new THREE.MeshBasicMaterial()).toJSON()));
    const loaded = new THREE.ObjectLoader().parse(model).geometry;
    assert.equal(segments(loaded, true).size, 4);
    assert.equal(segments(loaded, false).size, 5);
});
