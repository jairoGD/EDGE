const RUNTIME_CONSOLE_BRIDGE_KEY = '__EDGE_RUNTIME_CONSOLE_BRIDGE__';
const RUNTIME_CONSOLE_PATCH_KEY = '__EDGE_RUNTIME_CONSOLE_PATCH__';
const CAPTURED_CONSOLE_METHODS = ['log', 'info', 'warn', 'error', 'debug', 'assert', 'trace', 'table'];
const MAX_FORMATTED_VALUE_LENGTH = 12000;
const MAX_OBJECT_DEPTH = 3;
const MAX_OBJECT_KEYS = 40;

function getWindowRef(windowRef = null) {
    if (windowRef) return windowRef;
    if (typeof window !== 'undefined') return window;
    return null;
}

function truncateFormattedValue(value) {
    const text = String(value || '');
    if (text.length <= MAX_FORMATTED_VALUE_LENGTH) return text;
    return `${text.slice(0, MAX_FORMATTED_VALUE_LENGTH)}... [truncated]`;
}

function createSerializableSnapshot(value, depth, seen) {
    if (value === undefined) return 'undefined';
    if (value === null) return null;
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return value;
    if (typeof value === 'bigint') return `${value}n`;
    if (typeof value === 'symbol') return value.toString();
    if (typeof value === 'function') return `[Function ${value.name || 'anonymous'}]`;
    if (value instanceof Error) return value.stack || value.message || String(value);
    if (value instanceof Date) return value.toISOString();

    if (typeof value !== 'object') return String(value);
    if (seen.has(value)) return '[Circular]';

    const constructorName = value.constructor && value.constructor.name
        ? String(value.constructor.name)
        : 'Object';
    if (depth >= MAX_OBJECT_DEPTH) return `[${constructorName}]`;

    seen.add(value);
    try {
        if (Array.isArray(value)) {
            const snapshot = value.slice(0, MAX_OBJECT_KEYS).map((item) => (
                createSerializableSnapshot(item, depth + 1, seen)
            ));
            if (value.length > MAX_OBJECT_KEYS) {
                snapshot.push(`... ${value.length - MAX_OBJECT_KEYS} more items`);
            }
            return snapshot;
        }

        if (value instanceof Map) {
            return {
                type: 'Map',
                entries: Array.from(value.entries()).slice(0, MAX_OBJECT_KEYS).map(([key, item]) => [
                    createSerializableSnapshot(key, depth + 1, seen),
                    createSerializableSnapshot(item, depth + 1, seen)
                ])
            };
        }

        if (value instanceof Set) {
            return {
                type: 'Set',
                values: Array.from(value.values()).slice(0, MAX_OBJECT_KEYS).map((item) => (
                    createSerializableSnapshot(item, depth + 1, seen)
                ))
            };
        }

        if (typeof Element !== 'undefined' && value instanceof Element) {
            const tagName = String(value.tagName || 'element').toLowerCase();
            const id = value.id ? `#${value.id}` : '';
            const className = typeof value.className === 'string' && value.className.trim()
                ? `.${value.className.trim().split(/\s+/).join('.')}`
                : '';
            return `<${tagName}${id}${className}>`;
        }

        const snapshot = {};
        const keys = Object.keys(value);
        keys.slice(0, MAX_OBJECT_KEYS).forEach((key) => {
            try {
                snapshot[key] = createSerializableSnapshot(value[key], depth + 1, seen);
            } catch (error) {
                snapshot[key] = `[Unreadable: ${error && error.message ? error.message : String(error)}]`;
            }
        });
        if (keys.length > MAX_OBJECT_KEYS) {
            snapshot.__truncatedKeys = keys.length - MAX_OBJECT_KEYS;
        }
        if (constructorName !== 'Object') snapshot.__type = constructorName;
        return snapshot;
    } finally {
        seen.delete(value);
    }
}

export function formatRuntimeConsoleValue(value) {
    if (value === undefined) return 'undefined';
    if (value === null) return 'null';
    if (typeof value === 'string') return value;
    if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') return String(value);
    if (typeof value === 'symbol') return value.toString();
    if (typeof value === 'function') return `[Function ${value.name || 'anonymous'}]`;
    if (value instanceof Error) return truncateFormattedValue(value.stack || value.message || String(value));

    try {
        const snapshot = createSerializableSnapshot(value, 0, new WeakSet());
        const serialized = typeof snapshot === 'string' ? snapshot : JSON.stringify(snapshot);
        return truncateFormattedValue(serialized);
    } catch (_error) {
        return truncateFormattedValue(Object.prototype.toString.call(value));
    }
}

export function formatRuntimeConsoleArguments(rawArgs) {
    const args = Array.isArray(rawArgs) ? rawArgs : [rawArgs];
    return args.map((value) => formatRuntimeConsoleValue(value)).join(' ');
}

export function isBenignResizeObserverLoopError(value) {
    return /ResizeObserver loop (?:limit exceeded|completed with undelivered notifications)/i.test(
        String(value || '')
    );
}

function normalizeCapturedConsoleCall(method, rawArgs) {
    const args = Array.isArray(rawArgs) ? rawArgs : [];
    if (method === 'assert') {
        if (args[0]) return null;
        return {
            method,
            args: ['Assertion failed', ...args.slice(1)]
        };
    }
    if (method === 'trace') {
        const trace = new Error('Console trace').stack || '';
        return {
            method,
            args: [...args, trace]
        };
    }
    return { method, args };
}

function ensureConsolePatch(windowRef) {
    if (!windowRef || !windowRef.console) return null;
    if (windowRef[RUNTIME_CONSOLE_PATCH_KEY]) return windowRef[RUNTIME_CONSOLE_PATCH_KEY];

    const consoleRef = windowRef.console;
    const patchState = {
        listeners: new Set(),
        nativeMethods: new Map(),
        suppressionDepth: 0
    };

    CAPTURED_CONSOLE_METHODS.forEach((method) => {
        if (typeof consoleRef[method] !== 'function') return;
        const nativeMethod = consoleRef[method].bind(consoleRef);
        patchState.nativeMethods.set(method, nativeMethod);
        consoleRef[method] = (...args) => {
            nativeMethod(...args);
            if (patchState.suppressionDepth > 0 || patchState.listeners.size === 0) return;
            const capturedCall = normalizeCapturedConsoleCall(method, args);
            if (!capturedCall) return;
            patchState.listeners.forEach((listener) => {
                try {
                    listener(capturedCall.method, capturedCall.args);
                } catch (_error) {
                    // Console forwarding must never break the runtime.
                }
            });
        };
    });

    windowRef[RUNTIME_CONSOLE_PATCH_KEY] = patchState;
    return patchState;
}

export function withRuntimeConsoleCaptureSuppressed(callback, windowRef = null) {
    if (typeof callback !== 'function') return undefined;
    const targetWindow = getWindowRef(windowRef);
    const patchState = targetWindow ? targetWindow[RUNTIME_CONSOLE_PATCH_KEY] : null;
    if (!patchState) return callback();

    patchState.suppressionDepth += 1;
    try {
        return callback();
    } finally {
        patchState.suppressionDepth = Math.max(0, patchState.suppressionDepth - 1);
    }
}

export function writeNativeRuntimeConsole(method, rawArgs, windowRef = null) {
    const targetWindow = getWindowRef(windowRef);
    if (!targetWindow || !targetWindow.console) return;
    const args = Array.isArray(rawArgs) ? rawArgs : [rawArgs];
    const normalizedMethod = typeof targetWindow.console[method] === 'function' ? method : 'log';
    const patchState = targetWindow[RUNTIME_CONSOLE_PATCH_KEY];
    const nativeMethod = patchState && patchState.nativeMethods.get(normalizedMethod);
    if (nativeMethod) {
        nativeMethod(...args);
        return;
    }
    targetWindow.console[normalizedMethod](...args);
}

export class RuntimeConsoleBridge {
    constructor(options = {}) {
        this.windowRef = getWindowRef(options.windowRef);
        this.engine = options.engine || null;
        this.isEditorMode = options.isEditorMode === true;
        this.projectRoot = String(options.projectRoot || '').trim();
        this.active = false;
        this.channel = null;
        this.channelName = '';
        this._boundConsoleMessage = this._handleConsoleMessage.bind(this);
        this._boundWindowError = this._handleWindowError.bind(this);
        this._boundUnhandledRejection = this._handleUnhandledRejection.bind(this);
    }

    configure(options = {}) {
        if (options.engine) this.engine = options.engine;
        if (typeof options.isEditorMode === 'boolean') this.isEditorMode = options.isEditorMode;
        if (options.projectRoot !== undefined && options.projectRoot !== null) {
            const nextProjectRoot = String(options.projectRoot || '').trim();
            if (nextProjectRoot !== this.projectRoot) {
                this.projectRoot = nextProjectRoot;
                this._closeChannel();
            }
        }
        return this;
    }

    activate() {
        if (this.active || !this.windowRef) return this;
        const patchState = ensureConsolePatch(this.windowRef);
        if (!patchState) return this;

        patchState.listeners.add(this._boundConsoleMessage);
        if (typeof this.windowRef.addEventListener === 'function') {
            this.windowRef.addEventListener('error', this._boundWindowError, true);
            this.windowRef.addEventListener('unhandledrejection', this._boundUnhandledRejection);
        }
        this.active = true;
        return this;
    }

    deactivate() {
        if (!this.active || !this.windowRef) return this;
        const patchState = this.windowRef[RUNTIME_CONSOLE_PATCH_KEY];
        if (patchState) patchState.listeners.delete(this._boundConsoleMessage);
        if (typeof this.windowRef.removeEventListener === 'function') {
            this.windowRef.removeEventListener('error', this._boundWindowError, true);
            this.windowRef.removeEventListener('unhandledrejection', this._boundUnhandledRejection);
        }
        this._closeChannel();
        this.active = false;
        return this;
    }

    emit(level, rawArgs, meta = {}) {
        if (!this.active) return false;
        const message = formatRuntimeConsoleArguments(rawArgs);
        const details = meta.details ? String(meta.details) : '';
        return this._publishEntry({
            time: Date.now(),
            level,
            source: meta.source || 'Console',
            message,
            diagnosticId: meta.diagnosticId || '',
            diagnosticKey: meta.diagnosticKey || '',
            objectName: meta.objectName || '',
            logicName: meta.logicName || '',
            scriptPath: meta.scriptPath || '',
            nodeLabel: meta.nodeLabel || '',
            details
        });
    }

    _handleConsoleMessage(method, args) {
        const level = method === 'error' || method === 'assert'
            ? 'error'
            : (method === 'warn' ? 'warn' : 'info');
        this.emit(level, args, {
            source: method === 'trace' ? 'Console Trace' : 'Console'
        });
    }

    _handleWindowError(event) {
        if (!this.active || !event) return;
        if (isBenignResizeObserverLoopError(event.message)) {
            if (typeof event.preventDefault === 'function') event.preventDefault();
            return;
        }
        const target = event.target || null;
        const resourcePath = target && target !== this.windowRef
            ? String(target.currentSrc || target.src || target.href || '')
            : '';
        const error = event.error instanceof Error ? event.error : null;
        const location = event.filename
            ? `${event.filename}${event.lineno ? `:${event.lineno}` : ''}${event.colno ? `:${event.colno}` : ''}`
            : '';
        const message = resourcePath
            ? `Failed to load resource: ${resourcePath}`
            : (event.message || (error ? error.message : 'Uncaught runtime error'));
        const details = error && error.stack
            ? error.stack
            : location;
        this.emit('error', [message], {
            source: resourcePath ? 'Resource Error' : 'Runtime Error',
            details
        });
    }

    _handleUnhandledRejection(event) {
        if (!this.active || !event) return;
        const reason = event.reason;
        const message = reason instanceof Error
            ? (reason.message || String(reason))
            : formatRuntimeConsoleValue(reason);
        const details = reason instanceof Error && reason.stack ? reason.stack : '';
        this.emit('error', [message || 'Unhandled Promise rejection'], {
            source: 'Unhandled Promise',
            details
        });
    }

    _getChannelName() {
        const root = String(
            this.projectRoot
            || (this.windowRef && this.windowRef.projectRoot)
            || 'default'
        ).replace(/\\/g, '/').trim().toLowerCase();
        return `EDGE-editor-console:${root || 'default'}`;
    }

    _ensureChannel() {
        if (!this.windowRef || typeof this.windowRef.BroadcastChannel !== 'function') return null;
        const nextChannelName = this._getChannelName();
        if (this.channel && this.channelName === nextChannelName) return this.channel;
        this._closeChannel();
        try {
            this.channel = new this.windowRef.BroadcastChannel(nextChannelName);
            this.channelName = nextChannelName;
            return this.channel;
        } catch (_error) {
            this.channel = null;
            this.channelName = '';
            return null;
        }
    }

    _closeChannel() {
        if (this.channel && typeof this.channel.close === 'function') {
            try {
                this.channel.close();
            } catch (_error) {
                // Ignore transport cleanup failures.
            }
        }
        this.channel = null;
        this.channelName = '';
    }

    _publishEntry(entry) {
        if (!this.windowRef || !entry) return false;
        if (this.isEditorMode && typeof this.windowRef.pushEditorConsoleEntry === 'function') {
            try {
                this.windowRef.pushEditorConsoleEntry(entry);
                return true;
            } catch (_error) {
                return false;
            }
        }

        const channel = this._ensureChannel();
        if (!channel) return false;
        try {
            channel.postMessage({ type: 'console-entry', entry });
            return true;
        } catch (_error) {
            return false;
        }
    }
}

export function getRuntimeConsoleBridge(options = {}) {
    const windowRef = getWindowRef(options.windowRef);
    if (!windowRef) return null;
    if (!windowRef[RUNTIME_CONSOLE_BRIDGE_KEY]) {
        windowRef[RUNTIME_CONSOLE_BRIDGE_KEY] = new RuntimeConsoleBridge({
            ...options,
            windowRef
        });
    } else {
        windowRef[RUNTIME_CONSOLE_BRIDGE_KEY].configure(options);
    }
    return windowRef[RUNTIME_CONSOLE_BRIDGE_KEY];
}
