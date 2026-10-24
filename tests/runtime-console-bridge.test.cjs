const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function createFakeWindow() {
    const nativeCalls = [];
    const listeners = new Map();
    const consoleRef = {};
    ['log', 'info', 'warn', 'error', 'debug', 'assert', 'trace', 'table'].forEach((method) => {
        consoleRef[method] = (...args) => nativeCalls.push({ method, args });
    });

    return {
        projectRoot: 'C:/EDGE/TestProject',
        console: consoleRef,
        nativeCalls,
        listeners,
        addEventListener(type, listener) {
            if (!listeners.has(type)) listeners.set(type, new Set());
            listeners.get(type).add(listener);
        },
        removeEventListener(type, listener) {
            if (listeners.has(type)) listeners.get(type).delete(listener);
        },
        emit(type, event) {
            if (!listeners.has(type)) return;
            listeners.get(type).forEach((listener) => listener(event));
        }
    };
}

test('RuntimeConsoleBridge mirrors console output without replacing native output', async () => {
    const mod = await loadEsmModuleFromRepo('engine/core/services/RuntimeConsoleBridge.js');
    const windowRef = createFakeWindow();
    const entries = [];
    windowRef.pushEditorConsoleEntry = (entry) => entries.push(entry);

    const bridge = mod.getRuntimeConsoleBridge({
        windowRef,
        isEditorMode: true,
        projectRoot: windowRef.projectRoot
    });
    bridge.activate();

    windowRef.console.log('player speed', 2.5);
    windowRef.console.warn('low stamina');
    windowRef.console.error('script failed', new Error('boom'));
    windowRef.console.assert(true, 'must not appear');
    windowRef.console.assert(false, 'invalid state');

    assert.equal(windowRef.nativeCalls.length, 5);
    assert.equal(entries.length, 4);
    assert.equal(entries[0].level, 'info');
    assert.equal(entries[0].message, 'player speed 2.5');
    assert.equal(entries[1].level, 'warn');
    assert.equal(entries[2].level, 'error');
    assert.match(entries[2].message, /script failed/);
    assert.match(entries[2].message, /boom/);
    assert.doesNotMatch(entries[2].message, /\n\s*at /);
    assert.equal(entries[3].message, 'Assertion failed invalid state');

    bridge.deactivate();
    windowRef.console.log('editor-only message');
    assert.equal(entries.length, 4);
    assert.equal(windowRef.nativeCalls.length, 6);
});

test('RuntimeConsoleBridge captures uncaught errors and Promise rejections', async () => {
    const mod = await loadEsmModuleFromRepo('engine/core/services/RuntimeConsoleBridge.js');
    const windowRef = createFakeWindow();
    const entries = [];
    windowRef.pushEditorConsoleEntry = (entry) => entries.push(entry);

    const bridge = mod.getRuntimeConsoleBridge({ windowRef, isEditorMode: true });
    bridge.activate();
    windowRef.emit('error', {
        target: windowRef,
        message: 'Uncaught test error',
        error: new Error('Uncaught test error'),
        filename: 'Player.js',
        lineno: 12,
        colno: 4
    });
    windowRef.emit('unhandledrejection', {
        reason: new Error('async failure')
    });

    assert.equal(entries.length, 2);
    assert.equal(entries[0].source, 'Runtime Error');
    assert.equal(entries[0].level, 'error');
    assert.equal(entries[0].details, '');
    assert.equal(entries[1].source, 'Unhandled Promise');
    assert.equal(entries[1].message, 'async failure');
    assert.equal(entries[1].details, '');
    bridge.deactivate();
});

test('RuntimeConsoleBridge forwards external runtime messages through BroadcastChannel', async () => {
    const mod = await loadEsmModuleFromRepo('engine/core/services/RuntimeConsoleBridge.js');
    const windowRef = createFakeWindow();
    const channels = [];
    windowRef.BroadcastChannel = class FakeBroadcastChannel {
        constructor(name) {
            this.name = name;
            this.messages = [];
            this.closed = false;
            channels.push(this);
        }

        postMessage(message) {
            this.messages.push(message);
        }

        close() {
            this.closed = true;
        }
    };

    const bridge = mod.getRuntimeConsoleBridge({
        windowRef,
        isEditorMode: false,
        projectRoot: windowRef.projectRoot
    });
    bridge.activate();
    windowRef.console.log('python print');

    assert.equal(channels.length, 1);
    assert.equal(channels[0].name, 'EDGE-editor-console:c:/edge/testproject');
    assert.equal(channels[0].messages.length, 1);
    assert.equal(channels[0].messages[0].entry.message, 'python print');
    bridge.deactivate();
    assert.equal(channels[0].closed, true);
});

test('RuntimeConsoleBridge suppression keeps rich diagnostics from being duplicated', async () => {
    const mod = await loadEsmModuleFromRepo('engine/core/services/RuntimeConsoleBridge.js');
    const windowRef = createFakeWindow();
    const entries = [];
    windowRef.pushEditorConsoleEntry = (entry) => entries.push(entry);

    const bridge = mod.getRuntimeConsoleBridge({ windowRef, isEditorMode: true });
    bridge.activate();
    mod.withRuntimeConsoleCaptureSuppressed(() => {
        windowRef.console.warn('rich diagnostic');
    }, windowRef);

    assert.equal(windowRef.nativeCalls.length, 1);
    assert.equal(entries.length, 0);
    bridge.deactivate();
});
