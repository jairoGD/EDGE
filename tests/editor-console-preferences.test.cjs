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
});
