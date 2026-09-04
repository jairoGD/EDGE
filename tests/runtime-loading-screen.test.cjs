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
                setAttribute(name, value) {
                    this[name] = value;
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
        assert.equal(screen.element.style.background, '#000');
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
