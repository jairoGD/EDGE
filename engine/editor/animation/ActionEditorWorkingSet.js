const WORKING_SET_KEY = '__edgeActionEditorWorkingSet';

function normalizePath(value) {
    return String(value || '').replace(/\\/g, '/').replace(/\/+$/, '');
}

function pathKey(value) {
    return normalizePath(value).toLowerCase();
}

export class ActionEditorWorkingSet {
    constructor() {
        this.entries = new Map();
        this.listeners = new Set();
    }

    get(path) {
        return this.entries.get(pathKey(path)) || null;
    }

    set(path, model, options = {}) {
        const normalizedPath = normalizePath(path);
        if (!normalizedPath || !model) return null;
        const entry = { path: normalizedPath, model, sourceFile: options.sourceFile === true };
        this.entries.set(pathKey(normalizedPath), entry);
        this.notify({ kind: 'loaded', entries: [entry] });
        return entry;
    }

    delete(path) {
        return this.entries.delete(pathKey(path));
    }

    getDirtyEntries(options = {}) {
        const root = normalizePath(options.projectRoot).toLowerCase();
        return Array.from(this.entries.values()).filter((entry) => {
            if (entry.model?.isDirty !== true) return false;
            if (!root) return true;
            const entryPath = normalizePath(entry.path).toLowerCase();
            return entryPath === root || entryPath.startsWith(`${root}/`);
        });
    }

    getPreviewData(path) {
        const entry = this.get(path);
        if (!entry?.model?.document) return null;
        return {
            path: entry.path,
            sourceFile: entry.sourceFile,
            data: entry.sourceFile ? entry.model.sourceDocument : entry.model.document,
            model: entry.model
        };
    }

    async save(path, fetchRef) {
        const entry = this.get(path);
        if (!entry?.model?.document || typeof fetchRef !== 'function') return false;
        const response = await fetchRef('/api/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: entry.path, content: entry.model.serialize() })
        });
        if (!response.ok) throw new Error(await response.text() || `Save failed (${response.status})`);
        entry.model.markSaved();
        this.notify({ kind: 'saved', entries: [entry] });
        return true;
    }

    async saveAll(fetchRef, options = {}) {
        const dirtyEntries = this.getDirtyEntries(options);
        const saved = [];
        const failed = [];
        for (const entry of dirtyEntries) {
            try {
                await this.save(entry.path, fetchRef);
                saved.push(entry);
            } catch (error) {
                failed.push({ entry, error });
            }
        }
        return { saved, failed };
    }

    subscribe(listener) {
        if (typeof listener !== 'function') return () => {};
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    notify(change) {
        this.listeners.forEach((listener) => listener(change));
    }
}

export function getActionEditorWorkingSet(host = globalThis.window || globalThis) {
    if (!host) return new ActionEditorWorkingSet();
    if (!(host[WORKING_SET_KEY] instanceof ActionEditorWorkingSet)) {
        host[WORKING_SET_KEY] = new ActionEditorWorkingSet();
    }
    return host[WORKING_SET_KEY];
}
