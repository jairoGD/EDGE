const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

async function withWindow(windowRef, callback) {
    const hadWindow = Object.prototype.hasOwnProperty.call(globalThis, 'window');
    const previousWindow = globalThis.window;
    globalThis.window = windowRef;
    try {
        return await callback();
    } finally {
        if (hadWindow) globalThis.window = previousWindow;
        else delete globalThis.window;
    }
}

test('System.exitGame stops the active game without closing the editor', async () => {
    const { SystemAPI } = await loadEsmModuleFromRepo('engine/core/api/SystemAPI.js');
    let stopCalls = 0;

    const result = await withWindow({
        stopGameInEditor: async () => {
            stopCalls += 1;
            return true;
        }
    }, async () => new SystemAPI({ isEditorMode: true }).exitGame());

    assert.equal(stopCalls, 1);
    assert.deepEqual(result, { success: true, environment: 'editor' });
});

test('System.exitGame uses the protected desktop bridge in exported games', async () => {
    const { SystemAPI } = await loadEsmModuleFromRepo('engine/core/api/SystemAPI.js');
    let bridgeCalls = 0;
    let browserCloseCalls = 0;

    const result = await withWindow({
        edgeDesktop: {
            exitGame() {
                bridgeCalls += 1;
                return true;
            }
        },
        close() {
            browserCloseCalls += 1;
        }
    }, async () => new SystemAPI({ isEditorMode: false }).exitGame());

    assert.equal(bridgeCalls, 1);
    assert.equal(browserCloseCalls, 0);
    assert.deepEqual(result, { success: true, environment: 'desktop' });
});

test('System.exitGame uses the Android host bridge in APK exports', async () => {
    const { SystemAPI } = await loadEsmModuleFromRepo('engine/core/api/SystemAPI.js');
    let bridgeCalls = 0;

    const result = await withWindow({
        edgeHost: {
            platform: 'android',
            exitGame() {
                bridgeCalls += 1;
                return { success: true };
            }
        }
    }, async () => new SystemAPI({ isEditorMode: false }).exitGame());

    assert.equal(bridgeCalls, 1);
    assert.deepEqual(result, { success: true, environment: 'android' });
});

test('System.exitGame requests window close in a browser game', async () => {
    const { SystemAPI } = await loadEsmModuleFromRepo('engine/core/api/SystemAPI.js');
    let closeCalls = 0;

    const result = await withWindow({
        close() {
            closeCalls += 1;
        }
    }, async () => new SystemAPI({ isEditorMode: false }).exitGame());

    assert.equal(closeCalls, 1);
    assert.deepEqual(result, { success: true, environment: 'browser' });
});

test('exported Windows player exposes and handles the exit bridge', () => {
    const source = fs.readFileSync(
        path.join(REPO_ROOT, 'engine/editor/project/ProjectWorkflowBootstrapController.js'),
        'utf8'
    );

    assert.match(source, /BrowserWindow, ipcMain, protocol/);
    assert.match(source, /ipcMain\.on\('edge-game:exit'/);
    assert.match(source, /BrowserWindow\.fromWebContents\(event\.sender\)/);
    assert.match(source, /contextBridge, ipcRenderer/);
    assert.match(source, /exitGame:\s*\(\)\s*=>\s*\{/);
    assert.match(source, /ipcRenderer\.send\('edge-game:exit'\)/);
});

test('exitGame is present in public stubs and System API documentation', () => {
    const typeScriptStub = fs.readFileSync(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8');
    const pythonStub = fs.readFileSync(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8');
    const documentation = fs.readFileSync(
        path.join(REPO_ROOT, 'Documentation/site/docs/scripting/api-system.md'),
        'utf8'
    );

    assert.match(typeScriptStub, /exitGame\(\): Promise<EdgeExitGameResult>/);
    assert.match(pythonStub, /def exitGame\(self\) -> EdgeExitGameResult/);
    assert.match(documentation, /logic\.System\.exitGame\(\)/);
    assert.match(documentation, /setDisplayMode\('windowed'\)/);
});
