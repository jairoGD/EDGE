const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const REPO_ROOT = path.resolve(__dirname, '..');
const read = (relativePath) => fs.readFileSync(path.join(REPO_ROOT, relativePath), 'utf8');

test('browser fullscreen includes canvas and runtime GUI in the same document subtree', () => {
    const engineSource = read('engine/core/Engine.js');

    assert.match(engineSource, /const rootElement = document\.documentElement \|\| document\.body \|\| this\.canvas/);
    assert.doesNotMatch(engineSource, /const rootElement = this\.canvas \|\| document\.documentElement/);
});

test('Engine prefers native desktop display mode bridges', () => {
    const engineSource = read('engine/core/Engine.js');

    assert.match(engineSource, /window\.edgeDesktop[\s\S]*setDisplayMode/);
    assert.match(engineSource, /window\.edgeHost[\s\S]*setDisplayMode/);
    assert.match(engineSource, /desktopBridge\.setDisplayMode\(normalizedMode\)/);
});

test('Electron preview exposes and handles native display mode changes', () => {
    const preloadSource = read('electron/preload.js');
    const mainSource = read('electron/main.js');

    assert.match(preloadSource, /setDisplayMode: \(mode\) => ipcRenderer\.invoke\('edge-host:set-display-mode', mode\)/);
    assert.match(mainSource, /ipcMain\.handle\('edge-host:set-display-mode'/);
    assert.match(mainSource, /setWindowOpenHandler\([\s\S]*preload: path\.join\(__dirname, 'preload\.js'\)/);
    assert.match(mainSource, /windowRef\.setFullScreen\(true\)/);
    assert.match(mainSource, /windowRef\.setFullScreen\(false\)/);
});

test('exported Windows player includes its native display mode bridge', () => {
    const workflowSource = read('engine/editor/project/ProjectWorkflowBootstrapController.js');

    assert.match(workflowSource, /ipcMain\.handle\('edge-game:set-display-mode'/);
    assert.match(workflowSource, /setDisplayMode: \(mode\) => ipcRenderer\.invoke\('edge-game:set-display-mode', mode\)/);
    assert.match(workflowSource, /function applyNativeDisplayMode\(windowRef, requestedMode\)/);

    const mainSource = workflowSource.match(
        /function buildWindowsPlayerMainJs\(\) \{\s*return `([\s\S]*?)`;\s*\}/
    )?.[1];
    const preloadSource = workflowSource.match(
        /function buildWindowsPlayerPreloadJs\(\) \{\s*return `([\s\S]*?)`;\s*\}/
    )?.[1];
    assert.ok(mainSource, 'generated Windows main.js template must be extractable');
    assert.ok(preloadSource, 'generated Windows preload.js template must be extractable');
    const renderTemplate = (source) => new Function(`return \`${source}\`;`)();
    assert.doesNotThrow(() => new Function(renderTemplate(mainSource)));
    assert.doesNotThrow(() => new Function(renderTemplate(preloadSource)));
});
