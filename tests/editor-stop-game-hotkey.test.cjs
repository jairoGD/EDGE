const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function createKeyEvent(code, key, timeStamp = 1) {
    const state = { prevented: false, stopped: false, stoppedImmediately: false };
    return {
        code,
        key,
        altKey: false,
        ctrlKey: false,
        shiftKey: false,
        metaKey: false,
        repeat: false,
        timeStamp,
        state,
        preventDefault() { state.prevented = true; },
        stopPropagation() { state.stopped = true; },
        stopImmediatePropagation() { state.stoppedImmediately = true; }
    };
}

function createHotkeyHarness(bindings = null) {
    const listeners = [];
    let stopCalls = 0;
    const windowRef = {
        THREE: {},
        editorPreferences: bindings ? { viewportNavigation: { bindings } } : {},
        stopGameInEditor() { stopCalls += 1; },
        addEventListener(type, listener, capture = false) {
            listeners.push({ type, listener, capture: capture === true });
        },
        removeEventListener() {}
    };
    const documentRef = {
        activeElement: null,
        getElementById() { return null; }
    };
    return {
        windowRef,
        documentRef,
        listeners,
        getStopCalls: () => stopCalls
    };
}

test('Configured Stop In-Editor Game hotkey ignores Escape and handles only its custom key', async () => {
    const { createEditorHotkeysController } = await loadEsmModuleFromRepo('engine/editor/input/EditorHotkeysController.js');
    const harness = createHotkeyHarness({
        stop_game_embedded: [{ trigger: 'press', tokens: ['KeyK'] }]
    });
    const engine = { isPlaying: true };
    createEditorHotkeysController({
        windowRef: harness.windowRef,
        documentRef: harness.documentRef,
        THREE: {},
        getEngine: () => engine
    });

    const captureListener = harness.listeners.find((entry) => entry.type === 'keydown' && entry.capture);
    captureListener.listener(createKeyEvent('Escape', 'Escape'));
    assert.equal(harness.getStopCalls(), 0);

    const customEvent = createKeyEvent('KeyK', 'k', 2);
    captureListener.listener(customEvent);
    assert.equal(harness.getStopCalls(), 1);
    assert.equal(customEvent.state.prevented, true);
    assert.equal(customEvent.state.stoppedImmediately, true);
});

test('Stop In-Editor Game defaults to End and migrates inherited Escape bindings', async () => {
    const preferencesModule = await loadEsmModuleFromRepo('engine/editor/state/PreferencesStore.js');
    const fresh = {};
    preferencesModule.loadEditorPreferences(fresh, {
        storage: { getItem() { return null; }, removeItem() {} }
    });
    assert.deepEqual(fresh.viewportNavigation.bindings.stop_game_embedded, [
        { trigger: 'press', tokens: ['End'] }
    ]);

    const saved = {
        viewportNavigation: {
            bindings: {
                stop_game_embedded: [
                    { trigger: 'press', tokens: ['Escape'] },
                    { trigger: 'press', tokens: ['KeyK'] }
                ]
            }
        },
        keymapProfiles: {
            custom: {
                'custom:test': {
                    viewportNavigation: {
                        bindings: {
                            stop_game_embedded: [
                                { trigger: 'press', tokens: ['Escape'] },
                                { trigger: 'press', tokens: ['KeyL'] }
                            ]
                        }
                    }
                }
            }
        }
    };
    const migrated = {};
    preferencesModule.loadEditorPreferences(migrated, {
        storage: {
            getItem(key) { return key === 'EDGE_editor_prefs' ? JSON.stringify(saved) : null; },
            removeItem() {}
        }
    });

    assert.deepEqual(migrated.viewportNavigation.bindings.stop_game_embedded, [
        { trigger: 'press', tokens: ['KeyK'] }
    ]);
    assert.deepEqual(
        migrated.keymapProfiles.custom['custom:test'].viewportNavigation.bindings.stop_game_embedded,
        [{ trigger: 'press', tokens: ['KeyL'] }]
    );
    assert.equal(migrated.keymapDefaultsVersion, 2);
});

test('Releasing pointer lock does not bypass the configured stop-game hotkey', async () => {
    const engineSource = await fs.readFile(path.join(__dirname, '..', 'engine/core/Engine.js'), 'utf8');
    const methodStart = engineSource.indexOf('    _handleEditorPointerLockChange() {');
    const methodEnd = engineSource.indexOf('\n    _syncEditorPointerLockState() {', methodStart);
    assert.notEqual(methodStart, -1);
    assert.notEqual(methodEnd, -1);
    const methodSource = engineSource.slice(methodStart, methodEnd);
    assert.doesNotMatch(methodSource, /stopGameInEditor|stopEditorSimulation|toggleSimulation/);
});

test('Releasing pointer lock suspends game cursor capture without stopping Play', async () => {
    const engineSource = await fs.readFile(path.join(__dirname, '..', 'engine/core/Engine.js'), 'utf8');
    const methodStart = engineSource.indexOf('    _handleEditorPointerLockChange() {');
    const methodEnd = engineSource.indexOf('\n    _syncEditorPointerLockState() {', methodStart);
    assert.notEqual(methodStart, -1);
    assert.notEqual(methodEnd, -1);
    const methodSource = engineSource.slice(methodStart, methodEnd);

    assert.match(methodSource, /const wasLockedToCanvas = this\._editorPointerWasLocked === true/);
    assert.match(methodSource, /this\.isPlaying && wasLockedToCanvas && !isLockedToCanvas/);
    assert.match(methodSource, /this\._editorGamePointerCaptureActive = false/);
    assert.match(methodSource, /this\._syncEditorPointerLockState\(\)/);
});

test('Runtime GUI restores the editor cursor while capture is suspended', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    manager.engine = {
        isEditorMode: true,
        isPlaying: true,
        isEditorGamePointerCaptureActive: () => false
    };
    manager.windowActive = true;
    manager.pageVisible = true;
    manager.isEditableTarget = () => false;
    assert.equal(manager.shouldHideSystemCursor(), false);

    manager.engine.isEditorGamePointerCaptureActive = () => true;
    assert.equal(manager.shouldHideSystemCursor(), true);
});

test('Editor clicks stay uncaptured and clicking the running game resumes capture', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const editorTarget = {};
    const gameTarget = {};
    let resumeCalls = 0;
    let suspendCalls = 0;
    let requestLockCalls = 0;
    manager.engine = {
        isEditorMode: true,
        isPlaying: true,
        input: {
            canvas: {
                requestPointerLock() { requestLockCalls += 1; }
            }
        },
        resumeEditorGamePointerCapture() { resumeCalls += 1; },
        suspendEditorGamePointerCapture() { suspendCalls += 1; },
        isEditorGamePointerCaptureActive: () => true
    };
    manager.viewportFrame = {
        contains(target) { return target === gameTarget; }
    };
    manager.getWidgetRecordFromTarget = () => null;
    manager.syncSystemCursorVisibility = () => {};
    manager.refreshCursorElement = () => {};
    manager.shouldHideSystemCursor = () => true;

    manager.handlePointerDown({ target: editorTarget });
    assert.equal(resumeCalls, 0);
    assert.equal(suspendCalls, 1);
    assert.equal(requestLockCalls, 0);

    manager.handlePointerDown({ target: gameTarget });
    assert.equal(resumeCalls, 1);
    assert.equal(suspendCalls, 1);
    assert.equal(requestLockCalls, 1);
});

test('Main Play action stops an in-editor game that is already running', async () => {
    const { createProjectPlayController } = await loadEsmModuleFromRepo('engine/editor/project/ProjectPlayController.js');
    const engine = { isPlaying: true };
    let stopCalls = 0;
    const windowRef = {
        projectRoot: 'C:/project',
        engineRef: engine,
        async stopEditorSimulation() {
            stopCalls += 1;
            engine.isPlaying = false;
        }
    };
    const controller = createProjectPlayController({ windowRef });

    await controller.playGame({ altKey: false });

    assert.equal(stopCalls, 1);
    assert.equal(engine.isPlaying, false);
});

test('Main Play button switches its label and accessible state between Play and Stop', async () => {
    const { createDebugDisplayController } = await loadEsmModuleFromRepo('engine/editor/ui/DebugDisplayController.js');
    const icon = { textContent: '' };
    const label = { textContent: '' };
    const attributes = new Map();
    const classes = new Set();
    const documentClasses = new Set();
    const controlsAttributes = new Map();
    const viewportControls = {
        setAttribute(name, value) { controlsAttributes.set(name, value); }
    };
    const button = {
        title: '',
        disabled: false,
        classList: {
            toggle(name, active) {
                if (active) classes.add(name);
                else classes.delete(name);
            }
        },
        querySelector(selector) {
            if (selector === '.toolbar-play-icon') return icon;
            if (selector === '.toolbar-play-label') return label;
            return null;
        },
        setAttribute(name, value) { attributes.set(name, value); }
    };
    const documentRef = {
        documentElement: {
            classList: {
                toggle(name, active) {
                    if (active) documentClasses.add(name);
                    else documentClasses.delete(name);
                }
            }
        },
        getElementById(id) {
            if (id === 'toolbar-main-play') return button;
            if (id === 'viewport-transform-controls') return viewportControls;
            return null;
        },
        querySelector() { return null; }
    };
    const windowRef = { engineRef: { isPlaying: false } };
    const controller = createDebugDisplayController({ windowRef, documentRef });

    controller.syncMainPlayButtonState(true);
    assert.equal(label.textContent, 'Stop');
    assert.equal(icon.textContent, '\u25A0');
    assert.equal(attributes.get('aria-pressed'), 'true');
    assert.equal(classes.has('is-playing'), true);
    assert.equal(documentClasses.has('EDGE-editor-play-mode'), true);
    assert.equal(controlsAttributes.get('aria-hidden'), 'true');

    controller.syncMainPlayButtonState(false);
    assert.equal(label.textContent, 'Play');
    assert.equal(icon.textContent, '\u25B6');
    assert.equal(attributes.get('aria-pressed'), 'false');
    assert.equal(classes.has('is-playing'), false);
    assert.equal(documentClasses.has('EDGE-editor-play-mode'), false);
    assert.equal(controlsAttributes.get('aria-hidden'), 'false');
});

test('stopping in-editor Play restores Game Controller global variable defaults', async () => {
    const { createDebugDisplayController } = await loadEsmModuleFromRepo('engine/editor/ui/DebugDisplayController.js');
    const windowRef = {
        gcData: {
            globalVars: [{
                name: 'Unlocked',
                type: 'Dictionary',
                value: {},
                saveEnabled: true
            }]
        }
    };
    const documentRef = {
        getElementById() { return null; },
        querySelector() { return null; },
        querySelectorAll() { return []; }
    };
    const engine = {
        isPlaying: false,
        projectScriptCache: new Map(),
        guiManager: {
            setRuntimeContainerRectResolver() {},
            setRuntimeContainerElement() {},
            setCursorVisible() {},
            setCursor() {},
            syncSystemCursorVisibility() {},
            refreshCursorElement() {}
        },
        toJSON() { return { gameObjects: [] }; },
        async fromJSON() {},
        async start() { this.isPlaying = true; },
        stop() { this.isPlaying = false; },
        startEditor() { this.isPlaying = false; }
    };
    windowRef.engineRef = engine;
    const controller = createDebugDisplayController({ windowRef, documentRef });

    await controller.startEditorSimulation();
    windowRef.gcData.globalVars[0].value['6'] = true;
    windowRef.gcData.globalVars.push({
        name: 'RuntimeOnly',
        type: 'Int',
        value: 9,
        saveEnabled: true
    });
    await controller.stopEditorSimulation();

    assert.deepEqual(windowRef.gcData.globalVars, [{
        name: 'Unlocked',
        type: 'Dictionary',
        value: {},
        saveEnabled: true
    }]);
});

test('in-editor Play preserves the active transform tool through start and stop', async () => {
    const { createDebugDisplayController } = await loadEsmModuleFromRepo('engine/editor/ui/DebugDisplayController.js');
    const windowRef = {
        currentMode: 'rotate', isDynamicTransformMode: true,
        setMode(mode) {
            this.isDynamicTransformMode = mode === 'dynamic';
            if (mode !== 'dynamic') this.currentMode = mode;
        }
    };
    const resetTool = () => {
        windowRef.currentMode = 'translate';
        windowRef.isDynamicTransformMode = false;
    };
    const engine = {
        isPlaying: false, projectScriptCache: new Map(),
        guiManager: {
            setRuntimeContainerRectResolver() {}, setRuntimeContainerElement() {},
            setCursorVisible() {}, setCursor() {}, syncSystemCursorVisibility() {}, refreshCursorElement() {}
        },
        toJSON() { return { gameObjects: [] }; },
        async fromJSON() { resetTool(); },
        async start() { resetTool(); this.isPlaying = true; },
        stop() { this.isPlaying = false; },
        startEditor() { resetTool(); this.isPlaying = false; }
    };
    windowRef.engineRef = engine;
    const documentRef = { getElementById() { return null; }, querySelector() { return null; }, querySelectorAll() { return []; } };
    const controller = createDebugDisplayController({ windowRef, documentRef });

    assert.equal(await controller.startEditorSimulation(), true);
    assert.equal(windowRef.isDynamicTransformMode, true);
    assert.equal(await controller.stopEditorSimulation(), true);
    assert.equal(windowRef.isDynamicTransformMode, true);
});
