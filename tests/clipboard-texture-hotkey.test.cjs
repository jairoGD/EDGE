const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('Ctrl+Shift+V invokes clipboard texture paste from any editor panel or input', async () => {
    const { createEditorHotkeysController } = await loadEsmModuleFromRepo('engine/editor/input/EditorHotkeysController.js');
    const listeners = [];
    let pasteCount = 0;
    const windowRef = {
        __assetDirectoryController: {
            pasteClipboardTexture() { pasteCount += 1; }
        },
        addEventListener(type, listener, capture) {
            listeners.push({ type, listener, capture: capture === true });
        },
        removeEventListener() {}
    };
    const documentRef = {
        activeElement: { tagName: 'INPUT', isContentEditable: false },
        getElementById() { return null; }
    };
    createEditorHotkeysController({ windowRef, documentRef, THREE: {} });
    const capture = listeners.find((entry) => entry.type === 'keydown' && entry.capture).listener;
    let prevented = 0;
    let stopped = 0;
    const event = {
        code: 'KeyV', key: 'V', ctrlKey: true, shiftKey: true,
        altKey: false, metaKey: false, repeat: false,
        preventDefault() { prevented += 1; },
        stopImmediatePropagation() { stopped += 1; },
        stopPropagation() {}
    };

    capture(event);
    assert.equal(pasteCount, 1);
    assert.equal(prevented, 1);
    assert.equal(stopped, 1);

    capture({ ...event, repeat: true });
    capture({ ...event, shiftKey: false });
    assert.equal(pasteCount, 1);
});
