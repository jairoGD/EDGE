import { createLogicDiagnosticMessage } from '../LogicDiagnostics.js?v=6';
import { withRuntimeConsoleCaptureSuppressed } from './RuntimeConsoleBridge.js?v=1';

export class LogicDiagnosticsService {
    constructor(engine, adapters = {}) {
        this.engine = engine;
        this.adapters = adapters;
    }

    _getCurrentScriptPath() {
        const fn = this.adapters.getCurrentScriptPath;
        const value = typeof fn === 'function' ? fn() : '';
        return value ? String(value) : '';
    }

    _getCurrentLogicName() {
        const fn = this.adapters.getCurrentLogicName;
        const value = typeof fn === 'function' ? fn() : '';
        return value ? String(value) : '';
    }

    _getCurrentObjectName() {
        const fn = this.adapters.getCurrentObjectName;
        const value = typeof fn === 'function' ? fn() : '';
        return value ? String(value) : '';
    }

    stringifyDiagnosticValue(value) {
        if (value === undefined) return 'undefined';
        if (value === null) return 'null';
        if (typeof value === 'string') return value;
        if (typeof value === 'number' || typeof value === 'boolean') return String(value);
        if (value instanceof Error) return value.stack || value.message || String(value);
        if (typeof value === 'object') {
            if (value && typeof value.name === 'string' && value.name.trim()) return value.name;
            try {
                return JSON.stringify(value);
            } catch (_error) {
                return Object.prototype.toString.call(value);
            }
        }
        return String(value);
    }

    describeNode(node) {
        if (!node) return '';
        const typeLabel = String(node.type || 'node')
            .replace(/^EDGE-/, '')
            .replace(/-/g, ' ')
            .trim();
        return typeLabel ? `${typeLabel} (${node.id || 'unknown'})` : String(node.id || 'unknown');
    }

    pushEditorConsoleEntry(entry) {
        if (typeof window === 'undefined') return;

        const channelName = `EDGE-editor-console:${String(window.projectRoot || 'default').replace(/\\/g, '/').trim().toLowerCase() || 'default'}`;

        if (this.engine && !this.engine.isEditorMode && typeof BroadcastChannel !== 'undefined') {
            try {
                const channel = new BroadcastChannel(channelName);
                channel.postMessage({
                    type: 'console-entry',
                    entry: {
                        time: Date.now(),
                        level: entry && entry.level === 'error' ? 'error' : 'warn',
                        source: entry && entry.source ? String(entry.source) : 'Logic Nodes',
                        message: entry && entry.message ? String(entry.message) : '',
                        diagnosticId: entry && entry.diagnosticId ? String(entry.diagnosticId) : '',
                        diagnosticKey: entry && entry.diagnosticKey ? String(entry.diagnosticKey) : '',
                        objectName: entry && entry.objectName ? String(entry.objectName) : '',
                        logicName: entry && entry.logicName ? String(entry.logicName) : '',
                        scriptPath: entry && entry.scriptPath ? String(entry.scriptPath) : '',
                        nodeLabel: entry && entry.nodeLabel ? String(entry.nodeLabel) : '',
                        details: entry && entry.details ? String(entry.details) : ''
                    }
                });
                channel.close();
            } catch (_error) {
                // Ignore bridge failures; local browser console still receives the warning.
            }
            return;
        }

        if (!this.engine || !this.engine.isEditorMode) return;

        if (typeof window.pushEditorConsoleEntry === 'function') {
            window.pushEditorConsoleEntry({
                time: Date.now(),
                level: entry && entry.level === 'error' ? 'error' : 'warn',
                source: entry && entry.source ? String(entry.source) : 'Logic',
                message: entry && entry.message ? String(entry.message) : '',
                diagnosticId: entry && entry.diagnosticId ? String(entry.diagnosticId) : '',
                diagnosticKey: entry && entry.diagnosticKey ? String(entry.diagnosticKey) : '',
                objectName: entry && entry.objectName ? String(entry.objectName) : '',
                logicName: entry && entry.logicName ? String(entry.logicName) : '',
                scriptPath: entry && entry.scriptPath ? String(entry.scriptPath) : '',
                nodeLabel: entry && entry.nodeLabel ? String(entry.nodeLabel) : '',
                details: entry && entry.details ? String(entry.details) : '',
                count: Number(entry && entry.count) || 1
            });
            return;
        }

        if (!window.__editorConsoleStore) {
            window.__editorConsoleStore = {
                entries: [],
                maxEntries: 300
            };
        }

        const store = window.__editorConsoleStore;
        store.entries.push({
            time: Date.now(),
            level: entry && entry.level === 'error' ? 'error' : 'warn',
            source: entry && entry.source ? String(entry.source) : 'Logic Nodes',
            message: entry && entry.message ? String(entry.message) : '',
            diagnosticId: entry && entry.diagnosticId ? String(entry.diagnosticId) : '',
            diagnosticKey: entry && entry.diagnosticKey ? String(entry.diagnosticKey) : '',
            objectName: entry && entry.objectName ? String(entry.objectName) : '',
            logicName: entry && entry.logicName ? String(entry.logicName) : '',
            scriptPath: entry && entry.scriptPath ? String(entry.scriptPath) : '',
            nodeLabel: entry && entry.nodeLabel ? String(entry.nodeLabel) : '',
            details: entry && entry.details ? String(entry.details) : ''
        });

        const maxEntries = Math.max(50, Number(store.maxEntries) || 300);
        if (store.entries.length > maxEntries) {
            store.entries.splice(0, store.entries.length - maxEntries);
        }

        try {
            window.dispatchEvent(new CustomEvent('editor-console-updated'));
        } catch (_error) {
            // Ignore dispatch failures in non-browser runtimes.
        }
    }

    emitEditorConsoleEntry(level, rawArgs, meta = {}) {
        const method = level === 'error' ? 'error' : 'warn';
        withRuntimeConsoleCaptureSuppressed(() => {
            console[method](...(Array.isArray(rawArgs) ? rawArgs : [rawArgs]));
        });

        const args = Array.isArray(rawArgs) ? rawArgs : [rawArgs];
        const message = args.map((value) => this.stringifyDiagnosticValue(value)).filter(Boolean).join(' ');
        const details = meta.details ? String(meta.details) : '';
        const scriptPath = meta.scriptPath || this._getCurrentScriptPath();
        const logicName = meta.logicName || this._getCurrentLogicName();
        const objectName = meta.objectName || this._getCurrentObjectName();

        this.pushEditorConsoleEntry({
            level,
            source: meta.source || 'Logic Nodes',
            message,
            diagnosticId: meta.diagnosticId || '',
            diagnosticKey: meta.diagnosticKey || '',
            details,
            logicName,
            scriptPath,
            objectName,
            nodeLabel: meta.nodeLabel || ''
        });
    }

    getLogicDiagnosticLocale() {
        const browserLocale = (typeof navigator !== 'undefined' && navigator.language)
            ? String(navigator.language)
            : '';
        return (this.engine && this.engine.diagnosticLocale)
            || (typeof window !== 'undefined' && window.__EDGELocale ? String(window.__EDGELocale) : '')
            || browserLocale
            || 'en';
    }

    createLogicDiagnostic(id, params = {}) {
        return createLogicDiagnosticMessage(id, params, this.getLogicDiagnosticLocale());
    }

    emitLogicDiagnostic(level, id, params = {}, meta = {}) {
        const diagnostic = this.createLogicDiagnostic(id, params);
        const details = meta.details === undefined || meta.details === null
            ? ''
            : this.stringifyDiagnosticValue(meta.details);
        this.emitEditorConsoleEntry(level, [diagnostic.message], {
            ...meta,
            source: meta.source || 'Logic',
            details,
            diagnosticId: diagnostic.id,
            diagnosticKey: diagnostic.signature
        });
    }

    pushLogicDiagnostic(level, id, params = {}, meta = {}) {
        const diagnostic = this.createLogicDiagnostic(id, params);
        const details = meta.details === undefined || meta.details === null
            ? ''
            : this.stringifyDiagnosticValue(meta.details);
        this.pushEditorConsoleEntry({
            level,
            source: meta.source || 'Logic',
            message: diagnostic.message,
            diagnosticId: diagnostic.id,
            diagnosticKey: diagnostic.signature,
            details,
            logicName: meta.logicName || this._getCurrentLogicName(),
            scriptPath: meta.scriptPath || this._getCurrentScriptPath(),
            objectName: meta.objectName || this._getCurrentObjectName(),
            nodeLabel: meta.nodeLabel || ''
        });
    }
}
