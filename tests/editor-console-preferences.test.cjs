const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function createWindowStub() {
    const values = new Map();
    return {
        localStorage: {
            getItem(key) { return values.has(key) ? values.get(key) : null; },
            setItem(key, value) { values.set(key, value); }
        }
    };
}

test('Runtime Console auto-clear preference persists and clears on Play', async () => {
    const preferences = await loadEsmModuleFromRepo('engine/editor/ui/EditorConsolePreferences.js');
    const windowRef = createWindowStub();
    let clearCount = 0;
    windowRef.clearEditorConsoleEntries = () => { clearCount += 1; };

    assert.equal(preferences.getEditorConsoleAutoClearOnPlay(windowRef), false);
    assert.equal(preferences.setEditorConsoleAutoClearOnPlay(true, windowRef), true);
    delete windowRef.__editorConsoleAutoClearOnPlay;
    assert.equal(preferences.getEditorConsoleAutoClearOnPlay(windowRef), true);
    assert.equal(preferences.clearEditorConsoleOnPlay(windowRef), true);
    assert.equal(clearCount, 1);
});

test('Runtime Console filter persists and matches message categories', async () => {
    const preferences = await loadEsmModuleFromRepo('engine/editor/ui/EditorConsolePreferences.js');
    const windowRef = createWindowStub();

    assert.equal(preferences.getEditorConsoleFilter(windowRef), 'all');
    assert.equal(preferences.setEditorConsoleFilter('warning', windowRef), 'warning');
    delete windowRef.__editorConsoleFilter;
    assert.equal(preferences.getEditorConsoleFilter(windowRef), 'warning');
    assert.equal(preferences.editorConsoleEntryMatchesFilter({ level: 'warn' }, 'warning'), true);
    assert.equal(preferences.editorConsoleEntryMatchesFilter({ level: 'error' }, 'warning'), false);
    assert.equal(preferences.editorConsoleEntryMatchesFilter({ level: 'info' }, 'print'), true);
    assert.equal(preferences.editorConsoleEntryMatchesFilter({ level: 'warn' }, 'print'), false);
    assert.equal(preferences.editorConsoleEntryMatchesFilter({ level: 'error' }, 'error'), true);
    assert.equal(preferences.setEditorConsoleFilter('invalid', windowRef), 'all');
});

test('Play paths invoke Runtime Console auto-clear', async () => {
    const [debugSource, playSource, panelsSource] = await Promise.all([
        fs.readFile(path.join(__dirname, '..', 'engine/editor/ui/DebugDisplayController.js'), 'utf8'),
        fs.readFile(path.join(__dirname, '..', 'engine/editor/project/ProjectPlayController.js'), 'utf8'),
        fs.readFile(path.join(__dirname, '..', 'engine/editor/ui/Panels.js'), 'utf8')
    ]);

    assert.match(debugSource, /async function startSimulation\(engine\) \{\s*clearEditorConsoleOnPlay\(windowRef\)/);
    assert.match(playSource, /async function playGameExternal\(\)[\s\S]*clearEditorConsoleOnPlay\(windowRef\)/);
    assert.match(panelsSource, /chk-console-auto-clear-on-play/);
    assert.match(panelsSource, /Clear on Play/);
    assert.match(panelsSource, /select-console-filter/);
    assert.match(panelsSource, /\['print', 'Print'\]/);
    assert.match(panelsSource, /editorConsoleEntryMatchesFilter/);
    assert.match(panelsSource, /followNewestEntries = list\.scrollTop <= 24/);
    assert.match(panelsSource, /list\.scrollTop = 0/);
    assert.doesNotMatch(panelsSource, /list\.scrollTop = list\.scrollHeight/);
});

test('Standalone runtime omits routine path and startup console logs', async () => {
    const [gameSource, guiManagerSource, engineSource] = await Promise.all([
        fs.readFile(path.join(__dirname, '..', 'game.html'), 'utf8'),
        fs.readFile(path.join(__dirname, '..', 'engine/core/GUIManager.js'), 'utf8'),
        fs.readFile(path.join(__dirname, '..', 'engine/core/Engine.js'), 'utf8')
    ]);

    assert.doesNotMatch(gameSource, /absolutizePath (?:input|result):/);
    assert.doesNotMatch(gameSource, /URL Params:/);
    assert.doesNotMatch(gameSource, /Project Root from URL:/);
    assert.doesNotMatch(gameSource, /Rapier\.js loaded in runtime!/);
    assert.doesNotMatch(gameSource, /Loaded GameController data/);
    assert.doesNotMatch(gameSource, /Game started! All assets loaded/);
    assert.doesNotMatch(guiManagerSource, /Runtime anchor build/);
    assert.doesNotMatch(engineSource, /Physics World Initialized \(Rapier\)/);
});

test('ResizeObserver loop warnings are suppressed without rendering an error overlay', async () => {
    const [
        runtimeConsole,
        runtimeHooks,
        indexSource,
        hooksSource
    ] = await Promise.all([
        loadEsmModuleFromRepo('engine/core/services/RuntimeConsoleBridge.js'),
        loadEsmModuleFromRepo('engine/editor/ui/EditorRuntimeHooksController.js'),
        fs.readFile(path.join(__dirname, '..', 'index.html'), 'utf8'),
        fs.readFile(path.join(__dirname, '..', 'engine/editor/ui/EditorRuntimeHooksController.js'), 'utf8')
    ]);

    assert.equal(
        runtimeConsole.isBenignResizeObserverLoopError('ResizeObserver loop completed with undelivered notifications.'),
        true
    );
    assert.equal(runtimeConsole.isBenignResizeObserverLoopError('ReferenceError: object is not defined'), false);

    const listeners = new Map();
    const removedListeners = [];
    const windowRef = {
        setInterval() { return 1; },
        clearInterval() {},
        addEventListener(type, callback) {
            listeners.set(type, callback);
        },
        removeEventListener(type, callback) {
            removedListeners.push({ type, callback });
        }
    };
    const controller = runtimeHooks.createEditorRuntimeHooksController({
        windowRef,
        documentRef: {}
    });
    const errorHandler = listeners.get('error');
    let prevented = false;
    let stopped = false;
    errorHandler({
        message: 'ResizeObserver loop completed with undelivered notifications.',
        preventDefault() { prevented = true; },
        stopImmediatePropagation() { stopped = true; }
    });

    assert.equal(prevented, true);
    assert.equal(stopped, true);
    assert.equal(windowRef.onerror, undefined);
    controller.dispose();
    assert.equal(removedListeners.some((entry) => entry.type === 'error' && entry.callback === errorHandler), true);
    assert.doesNotMatch(indexSource, /id=["']error-log["']/);
    assert.doesNotMatch(hooksSource, /innerHTML\s*\+=/);
});

test('ResizeObserver layout work is deferred to animation frames', async () => {
    const [guiManagerSource, guiEditorSource, actionTimelineSource, logicSystemSource] = await Promise.all([
        fs.readFile(path.join(__dirname, '..', 'engine/core/GUIManager.js'), 'utf8'),
        fs.readFile(path.join(__dirname, '..', 'engine/editor/ui/GUIEditorPanel.js'), 'utf8'),
        fs.readFile(path.join(__dirname, '..', 'engine/editor/animation/ActionTimelineView.js'), 'utf8'),
        fs.readFile(path.join(__dirname, '..', 'engine/editor/logic/LogicSystem.js'), 'utf8')
    ]);

    assert.match(guiManagerSource, /new ResizeObserver\(\(\) => \{\s*this\.schedulePanelScrollbarSync\(1\)/);
    assert.match(guiEditorSource, /this\.boundResize = this\.scheduleViewportResize\.bind\(this\)/);
    assert.match(actionTimelineSource, /resizeRenderFrame = requestAnimationFrame\(callback\)/);
    assert.match(logicSystemSource, /resizeFrame = requestAnimationFrame\(callback\)/);
});
