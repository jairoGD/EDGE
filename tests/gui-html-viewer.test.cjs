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
    const frame = {
        style: {},
        contentDocument: {
            documentElement: {},
            defaultView: { getComputedStyle: () => ({ colorScheme }) }
        },
        addEventListener: (type, callback) => {
            assert.equal(type, 'load');
            onLoad = callback;
        }
    };
    const host = {
        ownerDocument: {
            defaultView: { location: { href: 'http://localhost:8080/' } },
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
