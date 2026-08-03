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

test('Runtime loading screen covers only the engine render viewport', async () => {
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
        const viewport = { left: 45, top: 70, width: 800, height: 450 };
        const screen = new RuntimeLoadingScreen({ getRenderViewportRect: () => viewport });

        assert.equal(screen.show(), true);
        assert.equal(screen.element.style.background, '#000');
        assert.equal(screen.element.style.left, '45px');
        assert.equal(screen.element.style.top, '70px');
        assert.equal(screen.element.style.width, '800px');
        assert.equal(screen.element.style.height, '450px');
        assert.equal(screen.element.style.display, 'block');
        assert.equal(dom.listeners.has('resize'), true);

        viewport.width = 640;
        dom.listeners.get('resize')();
        assert.equal(screen.element.style.width, '640px');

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
