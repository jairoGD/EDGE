const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

function createDomEnvironment() {
    const elements = new Map();
    const listeners = new Map();
    const body = {
        appendChild(element) {
            element.parentNode = body;
            element.isConnected = true;
            elements.set(element.id, element);
        },
        removeChild(element) {
            element.parentNode = null;
            element.isConnected = false;
            elements.delete(element.id);
        }
    };
    const document = {
        body,
        getElementById(id) {
            return elements.get(id) || null;
        },
        createElement() {
            return {
                id: '',
                style: {},
                parentNode: null,
                isConnected: false,
                children: [],
                setAttribute(name, value) {
                    this[name] = value;
                },
                removeAttribute(name) {
                    delete this[name];
                },
                appendChild(child) {
                    child.parentNode = this;
                    this.children.push(child);
                },
                replaceChildren() {
                    this.children.forEach((child) => { child.parentNode = null; });
                    this.children = [];
                }
            };
        }
    };
    const window = {
        addEventListener(type, listener) {
            listeners.set(type, listener);
        },
        removeEventListener(type, listener) {
            if (listeners.get(type) === listener) listeners.delete(type);
        }
    };
    return { document, window, elements, listeners };
}

test('Runtime loading screen covers the complete canvas and rounds fractional edges outwards', async () => {
    const originalDocument = globalThis.document;
    const originalWindow = globalThis.window;
    const originalAnimationFrame = globalThis.requestAnimationFrame;
    const dom = createDomEnvironment();
    globalThis.document = dom.document;
    globalThis.window = dom.window;
    globalThis.requestAnimationFrame = (callback) => {
        callback();
        return 1;
    };

    try {
        const { RuntimeLoadingScreen } = await loadEsmModuleFromRepo('engine/core/RuntimeLoadingScreen.js');
        const canvasRect = { left: 45.25, top: 70.5, width: 800.2, height: 450.2, right: 845.45, bottom: 520.7 };
        const canvas = {
            parentElement: null,
            getBoundingClientRect: () => canvasRect
        };
        const screen = new RuntimeLoadingScreen({
            canvas,
            // A fixed-aspect camera can have a smaller inner viewport. It must
            // not leave the surrounding canvas visible while loading.
            getRenderViewportRect: () => ({ left: 145, top: 120, width: 600, height: 338 })
        });

        assert.equal(screen.show(), true);
        assert.equal(screen.element.style.background, '#000000');
        assert.equal(screen.element.style.left, '45px');
        assert.equal(screen.element.style.top, '70px');
        assert.equal(screen.element.style.width, '801px');
        assert.equal(screen.element.style.height, '451px');
        assert.equal(screen.element.style.boxSizing, 'border-box');
        assert.equal(screen.element.style.display, 'block');
        assert.equal(dom.listeners.has('resize'), true);

        canvasRect.width = 640.1;
        canvasRect.right = canvasRect.left + canvasRect.width;
        dom.listeners.get('resize')();
        assert.equal(screen.element.style.width, '641px');

        await screen.waitForPaintFrames(2);
        screen.hide();
        assert.equal(screen.element.style.display, 'none');
        assert.equal(dom.listeners.has('resize'), false);

        screen.destroy();
        assert.equal(dom.elements.has('EDGE-runtime-loading-screen'), false);
    } finally {
        globalThis.document = originalDocument;
        globalThis.window = originalWindow;
        globalThis.requestAnimationFrame = originalAnimationFrame;
    }
});

test('Runtime loading screen renders configured indicator modes and real progress values', async () => {
    const originalDocument = globalThis.document;
    const originalWindow = globalThis.window;
    const dom = createDomEnvironment();
    globalThis.document = dom.document;
    globalThis.window = dom.window;
    try {
        const { RuntimeLoadingScreen } = await loadEsmModuleFromRepo('engine/core/RuntimeLoadingScreen.js');
        const screen = new RuntimeLoadingScreen({ canvas: {
            getBoundingClientRect: () => ({ left: 0, top: 0, width: 500, height: 300, right: 500, bottom: 300 })
        } });
        screen.configure({ barType: 'bar-percent', barWidth: 80, barHeight: 7, barY: 85,
            barTrackColor: '#222222', barFillColor: '#ffffff', textColor: '#eeeeee' });
        screen.show();
        screen.setProgress(37.5);
        assert.equal(screen.fillElement.style.width, '37.5%');
        assert.equal(screen.percentElement.textContent, '38%');
        assert.equal(screen.trackElement.style.height, '7px');
        assert.equal(screen.contentElement.style.width, '80%');
        assert.equal(screen.contentElement.style.top, '85%');
        assert.equal(screen.percentElement.style.display, 'block');
        screen.configure({ barType: 'percent' });
        assert.equal(screen.trackElement.style.display, 'none');
        assert.equal(screen.percentElement.style.display, 'block');
        screen.configure({ barType: 'none' });
        assert.equal(screen.contentElement.style.display, 'none');
        screen.destroy();
    } finally {
        globalThis.document = originalDocument;
        globalThis.window = originalWindow;
    }
});

test('Runtime loading screen uses the project texture through the offline file bridge', async () => {
    const originalDocument = globalThis.document;
    const originalWindow = globalThis.window;
    const originalFetch = globalThis.fetch;
    const originalCreateObjectURL = URL.createObjectURL;
    const originalRevokeObjectURL = URL.revokeObjectURL;
    const dom = createDomEnvironment();
    const requests = [];
    const revoked = [];
    globalThis.document = dom.document;
    globalThis.window = dom.window;
    globalThis.fetch = async (url) => {
        requests.push(url);
        return { ok: true, blob: async () => ({}) };
    };
    URL.createObjectURL = () => 'blob:loading-image';
    URL.revokeObjectURL = (url) => revoked.push(url);
    try {
        const { RuntimeLoadingScreen } = await loadEsmModuleFromRepo('engine/core/RuntimeLoadingScreen.js');
        const screen = new RuntimeLoadingScreen({ canvas: null });
        await screen.configure({ backgroundImage: 'textures/title.png', backgroundFit: 'custom',
            backgroundWidth: 800, backgroundHeight: 450, backgroundX: 30, backgroundY: 60 }, 'project');
        screen.show();
        assert.deepEqual(requests, ['/fs/read?path=project%2Ftextures%2Ftitle.png']);
        assert.equal(screen.backgroundElement.style.backgroundImage, 'url("blob:loading-image")');
        assert.equal(screen.backgroundElement.style.backgroundSize, '800px 450px');
        assert.equal(screen.backgroundElement.style.backgroundPosition, '30% 60%');
        screen.destroy();
        assert.deepEqual(revoked, ['blob:loading-image']);
    } finally {
        globalThis.document = originalDocument;
        globalThis.window = originalWindow;
        globalThis.fetch = originalFetch;
        URL.createObjectURL = originalCreateObjectURL;
        URL.revokeObjectURL = originalRevokeObjectURL;
    }
});

test('Runtime loading screen adopts the game page overlay without removing it', async () => {
    const originalDocument = globalThis.document;
    const originalWindow = globalThis.window;
    const dom = createDomEnvironment();
    globalThis.document = dom.document;
    globalThis.window = dom.window;
    try {
        const { RuntimeLoadingScreen } = await loadEsmModuleFromRepo('engine/core/RuntimeLoadingScreen.js');
        const existing = dom.document.createElement('div');
        existing.id = 'loading';
        dom.document.body.appendChild(existing);
        const screen = new RuntimeLoadingScreen({ canvas: null });
        assert.equal(screen.adoptElement(existing), true);
        screen.setProgress(70);
        assert.equal(screen.element, existing);
        assert.equal(screen.fillElement.style.width, '70%');
        screen.hide();
        screen.destroy();
        assert.equal(dom.document.getElementById('loading'), existing);
    } finally {
        globalThis.document = originalDocument;
        globalThis.window = originalWindow;
    }
});

test('Engine start keeps loading visible through readiness and painted frames', async () => {
    const engineSource = await fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8');
    const guiSource = await fs.readFile(path.join(REPO_ROOT, 'engine/core/GUIManager.js'), 'utf8');
    const startIndex = engineSource.indexOf('async start()');
    const showIndex = engineSource.indexOf('runtimeLoadingScreen.show()', startIndex);
    const guiReadyIndex = engineSource.indexOf('await this._ensureRuntimeGUIReadyForPlay()', startIndex);
    const loopIndex = engineSource.indexOf('this.loop.start()', startIndex);
    const readinessIndex = engineSource.indexOf('await this._waitForRuntimeStartupReady()', startIndex);
    const paintIndex = engineSource.indexOf('waitForPaintFrames(2)', startIndex);
    const hideIndex = engineSource.indexOf('runtimeLoadingScreen?.hide()', paintIndex);

    assert.ok(showIndex > startIndex);
    assert.ok(guiReadyIndex > showIndex);
    assert.ok(loopIndex > guiReadyIndex);
    assert.ok(readinessIndex > loopIndex);
    assert.ok(paintIndex > readinessIndex);
    assert.ok(hideIndex > paintIndex);
    assert.match(engineSource, /activeMeshOperations[\s\S]*pendingMaterials[\s\S]*pendingProjectScriptLoads/);
    assert.match(engineSource, /_sceneBackgroundReadyPromise/);
    assert.match(guiSource, /async waitForRuntimeAssetsReady\(options = \{\}\)/);
    assert.match(guiSource, /textureDataUrlPromises[\s\S]*widgetFontLoadPromises[\s\S]*querySelectorAll\('img'\)/);
});
