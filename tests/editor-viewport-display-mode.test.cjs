const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.join(__dirname, '..');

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
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8');
    const sourceWithoutImports = source.replace(/^import[\s\S]*?;\s*/gm, '');
    const moduleSource = `
        const getRuntimeConsoleBridge = () => null;
        const createDefaultPostProcessConfig = () => ({});
        ${sourceWithoutImports}
        //# sourceURL=engine/core/Engine.js
    `;
    const { Engine } = await import(`data:text/javascript;base64,${Buffer.from(moduleSource).toString('base64')}`);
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
    assert.match(source, /if \(!this\.isEditorMode \|\| this\.isPlaying \|\| mode === 'shaded'\) return \[\]/);
    assert.match(source, /const editorViewportDisplayOverrides = this\._prepareEditorViewportDisplayOverrides\(\);[\s\S]*?try \{[\s\S]*?this\._renderMainScene\(\);[\s\S]*?finally \{[\s\S]*?this\._restoreEditorViewportDisplayOverrides\(editorViewportDisplayOverrides\)/);
    assert.match(source, /node\.isPoints \|\| node\.isSprite/);
});
