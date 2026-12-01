const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('Animation render settings preserve Game Controller aspect and selected format', async () => {
    const {
        getAnimationRenderDimensions,
        resolveAnimationImagePath,
        resolveAnimationRenderPath
    } = await loadEsmModuleFromRepo('engine/editor/animation/AnimationRenderOptions.js');

    assert.deepEqual(getAnimationRenderDimensions(1920, 1080, 50), { width: 960, height: 540 });
    assert.deepEqual(getAnimationRenderDimensions(1920, 1080, 100), { width: 1920, height: 1080 });
    assert.deepEqual(getAnimationRenderDimensions(1920, 1080, 200), { width: 3840, height: 2160 });
    assert.equal(resolveAnimationRenderPath('renders/Take.webm', 'C:/Projects/Demo', 'mp4'), 'C:/Projects/Demo/renders/Take.mp4');
    assert.equal(resolveAnimationRenderPath('', 'C:/Projects/Demo', 'webm'), 'C:/Projects/Demo/others/renders/Animation.webm');
    assert.equal(resolveAnimationRenderPath('', 'C:/Projects/Demo', 'mp4'), 'C:/Projects/Demo/others/renders/Animation.mp4');
    assert.equal(resolveAnimationRenderPath('D:/Videos/Take.webm', 'C:/Projects/Demo', 'mp4'), 'D:/Videos/Take.mp4');
    assert.equal(resolveAnimationRenderPath('renders/Take.webm', 'C:/Projects/Demo', 'png-sequence'), 'C:/Projects/Demo/renders/Take.png');
    assert.equal(resolveAnimationImagePath('renders/Take.mp4', 'C:/Projects/Demo', 7), 'C:/Projects/Demo/renders/Take_frame0007.png');
    assert.equal(resolveAnimationImagePath('renders/Take.png', 'C:/Projects/Demo', 12), 'C:/Projects/Demo/renders/Take_frame0012.png');

});

test('Animation header wires the render menu and shared Action Editor timeline', () => {
    const root = path.resolve(__dirname, '..');
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const orchestrator = fs.readFileSync(path.join(root, 'engine/editor/app/EditorOrchestratorController.js'), 'utf8');
    const controller = fs.readFileSync(path.join(root, 'engine/editor/animation/AnimationRenderMenuController.js'), 'utf8');
    assert.match(html, /id="menu-animation"/);
    assert.match(html, /id="animation-render-submit"[^>]*aria-keyshortcuts="F10"[^>]*>Render Animation<\/button>/);
    assert.match(html, /id="animation-render-image"[^>]*aria-keyshortcuts="F9"[^>]*>Render Image<\/button>/);
    assert.match(orchestrator, /createAnimationRenderMenuController\(\{ windowRef, documentRef, THREE \}\)/);
    assert.match(controller, /setTimelineTime\(time\)/);
    assert.match(controller, /\/api\/save_binary\?path=/);
});

test('Animation render replaces the former default output but preserves a custom destination', async () => {
    const { createAnimationRenderMenuController } = await loadEsmModuleFromRepo('engine/editor/animation/AnimationRenderMenuController.js');
    const elements = new Map();
    for (const id of ['menu-animation', 'animation-render-camera', 'animation-render-scale',
        'animation-render-format', 'animation-render-output', 'animation-render-browse',
        'animation-render-submit', 'animation-render-image', 'animation-render-alpha', 'animation-render-summary', 'animation-render-status']) {
        elements.set(id, { value: '', textContent: '', options: [], addEventListener() {},
            replaceChildren(...items) { this.options = items; }, appendChild(item) { this.options.push(item); } });
    }
    const stored = { output: 'C:/Demo/renders/Animation.webm', format: 'webm' };
    const windowRef = {
        projectRoot: 'C:/Demo', engineRef: { gameObjects: [] },
        VideoEncoder: class {}, VideoFrame: class {},
        localStorage: { getItem: () => JSON.stringify(stored) },
        fetch: async () => ({ ok: false, status: 404 })
    };
    const documentRef = { getElementById: (id) => elements.get(id) || null,
        createElement: () => ({ value: '', textContent: '', disabled: false }) };
    const controller = createAnimationRenderMenuController({ windowRef, documentRef, THREE: {} });
    await controller.refresh();
    assert.equal(elements.get('animation-render-output').value, 'C:/Demo/others/renders/Animation.webm');
    windowRef.projectRoot = 'C:/Other';
    stored.output = 'D:/My Videos/final.mp4';
    await controller.refresh();
    assert.equal(elements.get('animation-render-output').value, 'D:/My Videos/final.mp4');
});

test('Animation render reads the mounted Game Controller resolution instead of a stale template', async () => {
    const { createAnimationRenderMenuController } = await loadEsmModuleFromRepo('engine/editor/animation/AnimationRenderMenuController.js');
    const elements = new Map();
    for (const id of ['menu-animation', 'animation-render-camera', 'animation-render-scale',
        'animation-render-format', 'animation-render-output', 'animation-render-browse',
        'animation-render-submit', 'animation-render-image', 'animation-render-alpha',
        'animation-render-summary', 'animation-render-status']) {
        elements.set(id, { value: '', textContent: '', options: [], addEventListener() {},
            replaceChildren(...items) { this.options = items; }, appendChild(item) { this.options.push(item); } });
    }
    const width = { value: '720' };
    const height = { value: '720' };
    elements.set('panel-gamecontroller-container', {
        querySelector(selector) { return selector === '#gc-window-width' ? width : height; }
    });
    elements.set('gc-window-width', { value: '1280' }); // Hidden template with a duplicate ID.
    elements.set('gc-window-height', { value: '720' });
    const windowRef = {
        projectRoot: 'C:/Demo', gcData: { windowWidth: 1280, windowHeight: 720 },
        engineRef: { gameObjects: [] },
        VideoEncoder: class {}, VideoFrame: class {},
        uiActionEditorGetRenderRange: () => ({ fps: 60, startFrame: 0, endFrame: 2 }),
        fetch: async () => ({ ok: false, status: 404 })
    };
    const documentRef = { getElementById: (id) => elements.get(id) || null,
        createElement: () => ({ value: '', textContent: '', disabled: false }) };
    const controller = createAnimationRenderMenuController({ windowRef, documentRef, THREE: {} });
    await controller.refresh();
    assert.match(elements.get('animation-render-summary').textContent, /^720 × 720 /);
    height.value = '480';
    await controller.refresh();
    assert.match(elements.get('animation-render-summary').textContent, /^720 × 480 /);
});

test('Animation Render captures the requested camera frames and saves the video', async () => {
    const { createAnimationRenderMenuController } = await loadEsmModuleFromRepo('engine/editor/animation/AnimationRenderMenuController.js');
    const events = [];
    const elements = new Map();
    const element = (id, value = '') => {
        const item = {
            value, textContent: '', dataset: {}, options: [],
            addEventListener() {},
            replaceChildren(...children) { this.options = children; },
            appendChild(child) { this.options.push(child); }
        };
        elements.set(id, item);
        return item;
    };
    element('menu-animation');
    element('animation-render-camera', '');
    element('animation-render-scale', '50');
    element('animation-render-format', 'webm');
    element('animation-render-output', 'C:/Demo/renders/Take.webm');
    element('animation-render-browse');
    element('animation-render-submit');
    element('animation-render-image');
    element('animation-render-alpha');
    element('animation-render-summary');
    element('animation-render-status');
    const camera = {
        isCamera: true,
        isPerspectiveCamera: true,
        fov: 40,
        near: 0.2,
        far: 300,
        zoom: 1,
        matrixWorld: { decompose() {} },
        updateWorldMatrix() {},
        clone() {
            return {
                isPerspectiveCamera: this.isPerspectiveCamera,
                isOrthographicCamera: this.isOrthographicCamera,
                fov: this.fov, near: this.near, far: this.far, zoom: this.zoom,
                left: this.left, right: this.right, top: this.top, bottom: this.bottom,
                position: {}, quaternion: {}, scale: {},
                layers: { disable() {} },
                updateProjectionMatrix() {}, updateMatrixWorld() {}
            };
        }
    };
    const cameraObject = { uuid: 'camera-1', name: 'Shot', type: 'Camera', cameraComponent: camera };
    const videoFrames = [];
    const videoRates = [];
    const documentRef = {
        getElementById: (id) => elements.get(id) || null,
        createElement: (tag) => tag === 'canvas'
            ? { toBlob(callback) { callback(new Blob(['png'], { type: 'image/png' })); } }
            : { value: '', disabled: false, textContent: '' }
    };
    const rendererOptions = [];
    const renderBackgrounds = [];
    const clearAlphas = [];
    class Renderer {
        constructor(settings) { rendererOptions.push(settings); this.shadowMap = {}; }
        setPixelRatio() {}
        setSize() {}
        setClearColor(_color, alpha) { clearAlphas.push(alpha); }
        setViewport(x, y, width, height) { events.push({ viewport: [x, y, width, height] }); }
        setScissor() {}
        setScissorTest() {}
        clear() {}
        render(_scene, camera) {
            renderBackgrounds.push(engine.scene.background);
            events.push('render');
            events.push({ fov: camera.fov, near: camera.near, far: camera.far, zoom: camera.zoom,
                aspect: camera.aspect, left: camera.left, right: camera.right });
        }
        dispose() {}
        forceContextLoss() {}
    }
    let saved = null;
    const savedFiles = [];
    let listedItems = [];
    let overwriteDecision = true;
    let overwritePrompt = '';
    let keydownHandler = null;
    const timeline = { time: 0, listeners: new Set() };
    timeline.listeners.add((time) => {
        events.push(time);
        camera.fov = time === 0.5 ? 40 : 75;
        camera.near = time === 0.5 ? 0.2 : 2;
        camera.zoom = time === 0.5 ? 1 : 2;
    });
    const engine = {
        scene: { background: 'sky' }, camera, renderer: { shadowMap: {} },
        getAllGameObjects: () => [cameraObject],
        resolveCameraGameObject: () => cameraObject
    };
    const windowRef = {
        projectRoot: 'C:/Demo', engineRef: engine,
        gcData: { windowWidth: 1280, windowHeight: 720 },
        VideoEncoder: class {}, VideoFrame: class {},
        EditorModal: { confirm: async (_title, message) => {
            overwritePrompt = message;
            return overwriteDecision;
        } },
        __edgeActionEditorGlobalTimeline: timeline,
        uiActionEditorGetRenderRange: () => ({ fps: 60, startFrame: 30, endFrame: 31 }),
        fetch: async (url, options = {}) => {
            if (options.method === 'HEAD') return { ok: false, status: 404 };
            if (url.startsWith('/fs/list?')) return { ok: true, json: async () => ({ items: listedItems }) };
            if (url.startsWith('/fs/read?')) return { ok: false, status: 404 };
            saved = { url, body: options.body };
            savedFiles.push(saved);
            return { ok: true };
        },
        requestAnimationFrame: (callback) => queueMicrotask(callback),
        showToast() {}
    };
    windowRef.addEventListener = (type, handler) => {
        if (type === 'keydown') keydownHandler = handler;
    };
    const controller = createAnimationRenderMenuController({
        windowRef, documentRef,
        async createAnimationVideoOutput({ fps, format }) {
            videoRates.push(fps);
            return {
                async addFrame(timestamp, duration) {
                    await new Promise((resolve) => setImmediate(resolve));
                    videoFrames.push({ timestamp, duration });
                    events.push('frame');
                },
                async finish() { return new Blob(['encoded'], { type: `video/${format}` }); },
                async dispose() {}
            };
        },
        FisheyeCameraRenderer: class {
            renderScene(_renderer, _scene, renderCamera, object, _target, viewport, alpha) {
                events.push({ fisheye: true, fov: object.fisheyeFov,
                    zoom: object.fisheyeZoom, feather: object.fisheyeEdgeFeather,
                    resolution: object.fisheyeResolution, near: renderCamera.near,
                    viewport: viewport?.width, alpha });
            }
            dispose() { events.push('fisheye disposed'); }
        },
        THREE: { WebGLRenderer: Renderer, SRGBColorSpace: 'srgb', NoToneMapping: 0, PCFShadowMap: 1 }
    });
    await controller.renderAnimation();
    assert.equal(events.filter((event) => event === 'render').length, 2);
    assert.equal(events.filter((event) => event === 'frame').length, 2);
    assert.ok(events.includes(0.5));
    assert.ok(events.includes(31 / 60));
    assert.deepEqual(events.filter((event) => event && typeof event === 'object' && !event.viewport), [
        { fov: 40, near: 0.2, far: 300, zoom: 1, aspect: 640 / 360,
            left: undefined, right: undefined },
        { fov: 75, near: 2, far: 300, zoom: 2, aspect: 640 / 360,
            left: undefined, right: undefined }
    ]);
    assert.equal(timeline.time, 0);
    assert.match(saved.url, /Take\.webm/);
    assert.ok(saved.body instanceof Blob);
    assert.equal(videoRates.at(-1), 60);
    assert.deepEqual(videoFrames.splice(0), [
        { timestamp: 0, duration: 1 / 60 },
        { timestamp: 1 / 60, duration: 1 / 60 }
    ]);

    events.length = 0;
    camera.isPerspectiveCamera = false;
    camera.isOrthographicCamera = true;
    camera.left = -5;
    camera.right = 5;
    camera.top = 5;
    camera.bottom = -5;
    cameraObject.projectionType = 'orthographic';
    await controller.renderAnimation();
    assert.deepEqual(events.filter((event) => event && typeof event === 'object' && !event.viewport).map((event) => [event.left, event.right]), [
        [-5 * 640 / 360, 5 * 640 / 360],
        [-5 * 640 / 360, 5 * 640 / 360]
    ]);

    events.length = 0;
    camera.isOrthographicCamera = false;
    camera.isPerspectiveCamera = true;
    cameraObject.projectionType = 'fisheye';
    Object.assign(cameraObject, { fisheyeFov: 220, fisheyeZoom: 1.4,
        fisheyeEdgeFeather: 0.04, fisheyeResolution: 1024 });
    await controller.renderAnimation();
    assert.equal(events.filter((event) => event === 'render').length, 0);
    assert.deepEqual(events.filter((event) => event?.fisheye), [
        { fisheye: true, fov: 220, zoom: 1.4, feather: 0.04, resolution: 1024, near: 0.2, viewport: 640, alpha: false },
        { fisheye: true, fov: 220, zoom: 1.4, feather: 0.04, resolution: 1024, near: 2, viewport: 640, alpha: false }
    ]);
    assert.ok(events.includes('fisheye disposed'));

    events.length = 0;
    cameraObject.fixedAspect = true;
    cameraObject.resolutionWidth = 1;
    cameraObject.resolutionHeight = 1;
    await controller.renderAnimation();
    assert.ok(events.some((event) => event?.viewport?.join(',') === '140,0,360,360'));
    assert.equal(events.find((event) => event?.fisheye)?.viewport, 360);

    events.length = 0;
    cameraObject.fixedAspect = false;
    cameraObject.projectionType = 'perspective';
    const secondCamera = { ...camera, fov: 100 };
    const secondObject = { uuid: 'camera-2', name: 'Close-up', type: 'Camera',
        projectionType: 'perspective', cameraComponent: secondCamera };
    engine.currentScenePath = 'C:/Demo/stage2.scene';
    engine.getAllGameObjects = () => [cameraObject, secondObject];
    engine.cameraMarkers = [{ id: 'cut', frame: 31, cameraId: 'camera-2' }];
    await controller.renderAnimation();
    assert.deepEqual(events.filter((event) => typeof event === 'object' && 'fov' in event)
        .map((entry) => entry.fov), [40, 100]);

    await controller.refresh();
    assert.equal(elements.get('animation-render-output').value, 'C:/Demo/others/renders/Animation.webm');
    windowRef.uiActionEditorGetRenderRange = () => ({ fps: 60, startFrame: 5, endFrame: 7, previewEnabled: true });
    await controller.refresh();
    assert.match(elements.get('animation-render-summary').textContent, /3 frames .*Preview Range/);
    events.length = 0;
    await controller.renderAnimation();
    assert.deepEqual(events.filter((event) => typeof event === 'number' && event !== 0), [5 / 60, 5 / 60 + 1 / 60, 7 / 60]);
    assert.equal(events.filter((event) => event === 'frame').length, 3);

    videoFrames.length = 0;
    windowRef.uiActionEditorGetRenderRange = () => ({ fps: 24, startFrame: 0, endFrame: 1, endTime: 2 / 60 });
    events.length = 0;
    await controller.refresh();
    assert.match(elements.get('animation-render-summary').textContent, /24 FPS .*3 frames/);
    await controller.renderAnimation();
    assert.equal(videoRates.at(-1), 24);
    assert.deepEqual(events.filter((event) => typeof event === 'number'), [0, 1 / 60, 2 / 60, 0]);
    assert.deepEqual(videoFrames, [0, 1, 2].map((index) => ({
        timestamp: index / 24, duration: 1 / 24
    })));
    windowRef.uiActionEditorGetRenderRange = () => ({ fps: 2, startFrame: 5, endFrame: 7, previewEnabled: true });

    engine.cameraMarkers = [];
    timeline.time = 3.5;
    events.length = 0;
    await controller.renderImage();
    assert.equal(events.filter((event) => event === 'render').length, 1);
    assert.equal(events.filter((event) => event === 'frame').length, 0);
    assert.equal(timeline.time, 3.5);
    assert.match(saved.url, /Animation_frame0007\.png/);
    assert.equal(saved.body.type, 'image/png');
    assert.equal(elements.get('animation-render-status').textContent, '');
    assert.equal(rendererOptions.at(-1).alpha, false);

    elements.get('animation-render-alpha').checked = true;
    await controller.renderImage();
    assert.equal(rendererOptions.at(-1).alpha, true);
    assert.equal(clearAlphas.at(-1), 0);
    assert.equal(renderBackgrounds.at(-1), null);
    assert.equal(engine.scene.background, 'sky');

    cameraObject.projectionType = 'fisheye';
    events.length = 0;
    await controller.renderImage();
    assert.equal(events.find((event) => event?.fisheye)?.alpha, true);
    assert.equal(engine.scene.background, 'sky');
    cameraObject.projectionType = 'perspective';

    let prevented = false;
    keydownHandler({ key: 'F9', target: {}, preventDefault() { prevented = true; }, stopPropagation() {} });
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(prevented, true);
    assert.match(saved.url, /Animation_frame0007\.png/);

    elements.get('animation-render-format').value = 'png-sequence';
    savedFiles.length = 0;
    events.length = 0;
    await controller.renderAnimation();
    assert.deepEqual(savedFiles.map((file) => decodeURIComponent(file.url).split('/').pop()), [
        'Animation_frame0005.png', 'Animation_frame0006.png', 'Animation_frame0007.png'
    ]);
    assert.ok(savedFiles.every((file) => file.body.type === 'image/png'));
    assert.equal(events.filter((event) => event === 'frame').length, 0);
    assert.equal(events.filter((event) => event === 'render').length, 3);
    assert.equal(renderBackgrounds.at(-1), null);
    assert.equal(engine.scene.background, 'sky');
    assert.equal(timeline.time, 3.5);

    listedItems = [{ name: 'Animation_frame0006.png' }];
    overwriteDecision = false;
    savedFiles.length = 0;
    await controller.renderAnimation();
    assert.equal(savedFiles.length, 0);
    assert.match(overwritePrompt, /1 existing PNG frame/);
});
