const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const root = path.resolve(__dirname, '..');
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8');

function createAltPlayEvent() {
    const state = { prevented: false, stopped: false, stoppedImmediately: false };
    return {
        code: 'KeyP',
        key: 'p',
        altKey: true,
        ctrlKey: false,
        shiftKey: false,
        metaKey: false,
        repeat: false,
        timeStamp: 100,
        state,
        preventDefault() { state.prevented = true; },
        stopPropagation() { state.stopped = true; },
        stopImmediatePropagation() { state.stoppedImmediately = true; }
    };
}

test('Configured external Play hotkey works globally, including while typing', async () => {
    const { createEditorHotkeysController } = await loadEsmModuleFromRepo('engine/editor/input/EditorHotkeysController.js');
    const listeners = [];
    let externalPlayCalls = 0;
    const windowRef = {
        THREE: {},
        playGameExternal() { externalPlayCalls += 1; },
        addEventListener(type, listener, capture = false) {
            listeners.push({ type, listener, capture: capture === true });
        },
        removeEventListener() {}
    };
    const documentRef = {
        activeElement: { tagName: 'INPUT', isContentEditable: false },
        getElementById() { return null; }
    };

    createEditorHotkeysController({
        windowRef,
        documentRef,
        THREE: {},
        getLayoutManager: () => ({ hoveredPanel: { type: 'logiceditor' } })
    });

    const captureListener = listeners.find((entry) => entry.type === 'keydown' && entry.capture);
    const event = createAltPlayEvent();
    captureListener.listener(event);

    assert.equal(externalPlayCalls, 1);
    assert.equal(event.state.prevented, true);
    assert.equal(event.state.stoppedImmediately, true);
});

test('Existing internal editor panels are revealed instead of ignored', () => {
    const panelManager = read('engine/editor/ui/PanelManager.js');
    const playController = read('engine/editor/project/ProjectPlayController.js');
    const guiEditor = read('engine/editor/ui/GUIEditorPanel.js');
    const prefabEditor = read('engine/editor/prefabs/PrefabEditModeController.js');

    assert.match(panelManager, /revealPanel\(panelOrType\)/);
    assert.match(panelManager, /if \(tabGroup\) tabGroup\.setActivePanel\(panel\);/);
    assert.match(panelManager, /return this\.revealPanel\(existingPanel\);/);
    assert.match(playController, /revealEditorPanel\('viewport'\);/);
    assert.match(guiEditor, /window\.layoutMgr\.openPanel\('debug'\);/);
    assert.match(prefabEditor, /window\.layoutMgr\.openPanel\('viewport'\);/);
});
