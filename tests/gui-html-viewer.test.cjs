const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('HTML Viewer saves its local HTML source in the GUI asset', async () => {
    const { createWidget, createDefaultGUIAsset, sanitizeGUIAsset } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    const asset = createDefaultGUIAsset();
    const widget = createWidget('html-viewer', { htmlPath: 'scripts\\Inventory\\index.html' });
    asset.interfaces[0].widgets.push(widget);

    const [restored] = sanitizeGUIAsset(JSON.parse(JSON.stringify(asset))).interfaces[0].widgets;
    assert.equal(restored.type, 'html-viewer');
    assert.equal(restored.htmlPath, 'scripts/Inventory/index.html');
    assert.equal(Object.hasOwn(restored, 'htmlCursorMode'), false);
});

test('HTML Viewer keeps project paths relative and resolves assets for Play and unbundled exports', async () => {
    const { getHTMLViewerUrl, normalizeHTMLViewerPath } = await loadEsmModuleFromRepo('engine/shared/HTMLViewerPath.js');
    const entry = 'scripts/My Interface/index.html';
    const devUrl = getHTMLViewerUrl('C:/My Game', entry, 'http://localhost:8080/game.html');
    assert.equal(new URL('./main.js', devUrl).href,
        'http://localhost:8080/project-web/C%3A%2FMy%20Game/scripts/My%20Interface/main.js');
    const buildUrl = getHTMLViewerUrl('project', entry, 'https://example.test/game/index.html', { projectRoot: 'project' });
    assert.equal(new URL('../shared.css', buildUrl).href, 'https://example.test/game/project/scripts/shared.css');

    for (const path of ['../index.html', 'scripts/../../index.html', '/index.html', 'C:/index.html',
        'https://example.test/index.html', 'scripts/main.js', 'scripts/index.html?x=1']) {
        assert.equal(normalizeHTMLViewerPath(path), '');
    }
});

test('HTML Viewer matches the embedded page color scheme instead of the editor theme', async () => {
    const { HTMLViewerFrames } = await loadEsmModuleFromRepo('engine/core/gui/HTMLViewer.js');
    let colorScheme = 'normal';
    let onLoad;
    const pageEvents = new EventTarget();
    const parentEvents = new EventTarget();
    const cursorStyle = {};
    const frame = {
        style: {},
        isConnected: true,
        getBoundingClientRect: () => ({ left: 100, top: 50, right: 500, bottom: 250, width: 400, height: 200 }),
        contentDocument: {
            documentElement: {},
            defaultView: { getComputedStyle: () => ({ colorScheme }), innerWidth: 800, innerHeight: 400 },
            head: { appendChild: () => {} },
            createElement: () => cursorStyle,
            addEventListener: pageEvents.addEventListener.bind(pageEvents)
        },
        addEventListener: (type, callback) => {
            assert.equal(type, 'load');
            onLoad = callback;
        }
    };
    const host = {
        ownerDocument: {
            defaultView: { location: { href: 'http://localhost:8080/' }, addEventListener: parentEvents.addEventListener.bind(parentEvents) },
            createElement: tag => tag === 'iframe' ? frame : { style: {}, outerHTML: '<p></p>' }
        },
        appendChild: () => {}
    };
    const viewers = new HTMLViewerFrames();
    viewers.attach('hud', host, { getEdge: () => ({}) });
    assert.equal(frame.style.colorScheme, 'normal');
    colorScheme = 'dark';
    onLoad();
    assert.equal(frame.style.colorScheme, 'dark');
    colorScheme = 'normal';
    onLoad();
    assert.equal(frame.style.colorScheme, 'normal');
    assert.match(cursorStyle.textContent, /cursor: none/);
    const event = new Event('pointermove');
    Object.assign(event, { clientX: 200, clientY: 100, pointerType: 'mouse' });
    pageEvents.dispatchEvent(event);
    assert.deepEqual(viewers.getCursorAt(0, 0), { x: 200, y: 100 });
    parentEvents.dispatchEvent(new Event('pointermove'));
    assert.equal(viewers.getCursorAt(0, 0), null);
    assert.deepEqual(viewers.getCursorAt(150, 100), { x: 150, y: 100 });
    assert.equal(frame.style.pointerEvents, 'none');
    viewers.attach('hud', host, { getEdge: () => ({}), interactive: true });
    assert.equal(frame.style.pointerEvents, 'auto');
    assert.match(cursorStyle.textContent, /cursor: none/);
    const contextMenu = new Event('contextmenu', { cancelable: true });
    pageEvents.dispatchEvent(contextMenu);
    assert.equal(contextMenu.defaultPrevented, true);
});

test('Runtime cursor follows the HTML Viewer without replacing gameplay input', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    manager.engine = { isPlaying: true, input: { mouse: { x: 20, y: 30 } } };
    manager.cursorElement = { style: {} };
    manager.cursorState = { visible: true, width: 16, height: 16, hotspotX: 0, hotspotY: 0 };
    manager.windowActive = manager.pageVisible = true;
    manager.getRuntimeContainerRect = () => ({ left: 100, top: 50, width: 400, height: 200 });
    manager.convertCanvasPointToRuntimePoint = (x, y) => ({ x, y });
    let viewerPointer = { x: 230, y: 170 };
    manager.htmlViewerFrames = { getCursorAt: () => viewerPointer };

    manager.updateCursorFromInput();
    manager.refreshCursorElement();
    assert.equal(manager.cursorElement.style.display, 'block');
    assert.equal(manager.cursorElement.style.transform, 'translate3d(230px, 170px, 0)');
    assert.deepEqual(manager.engine.input.mouse, { x: 20, y: 30 });

    assert.equal(manager.htmlViewerPointerActive, true);
    viewerPointer = null;
    manager.updateCursorFromInput();
    manager.refreshCursorElement();
    assert.equal(manager.htmlViewerPointerActive, false);
    assert.equal(manager.cursorElement.style.display, 'block');
    assert.equal(manager.cursorElement.style.transform, 'translate3d(120px, 80px, 0)');
});

test('New HTML Interface generates the page, stylesheet and script under Scripts', async () => {
    const { createProjectAssetCreationController } = await loadEsmModuleFromRepo(
        'engine/editor/project/ProjectAssetCreationController.js');
    const requests = [];
    const windowRef = {
        projectRoot: 'C:/Game',
        EditorModal: { prompt: async () => 'Inventory' },
        fetch: async (url, options) => {
            requests.push({ url, ...JSON.parse(options.body) });
            return { ok: true, json: async () => ({}) };
        }
    };
    const controller = createProjectAssetCreationController({ windowRef, THREE: {} });
    const entry = await controller.uiAddHTMLInterface('C:/Game/textures');
    assert.equal(entry, 'C:/Game/scripts/Inventory/index.html');
    assert.deepEqual(requests.map(({ path }) => path), [
        'C:/Game/scripts/Inventory', entry,
        'C:/Game/scripts/Inventory/style.css', 'C:/Game/scripts/Inventory/main.js'
    ]);
    assert.match(requests[1].content, /src="\.\/main\.js"/);
    assert.match(requests[3].content, /edge\.globalvar\.inventory/);
});
