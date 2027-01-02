import { refreshMatchingSourceActions } from './ActionSourceExport.js?v=1';

const WORKING_SET_KEY = '__edgeActionEditorWorkingSet';

function normalizePath(value) {
    return String(value || '').replace(/\\/g, '/').replace(/\/+$/, '');
}

function pathKey(value) {
    return normalizePath(value).toLowerCase();
}

export class ActionEditorWorkingSet {
    constructor(host = null) {
        this.entries = new Map();
        this.listeners = new Set();
        this.host = host;
        this.saveQueue = Promise.resolve();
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
        return this.getProjectEntries(options).filter((entry) => entry.model?.isDirty === true);
    }

    getProjectEntries(options = {}) {
        const root = normalizePath(options.projectRoot).toLowerCase();
        return Array.from(this.entries.values()).filter((entry) => {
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

    queueSave(callback) {
        const pending = this.saveQueue.then(callback);
        this.saveQueue = pending.catch(() => {});
        return pending;
    }

    async write(entry, fetchRef) {
        const content = entry.model.serialize();
        this.host?.__projectAssetHotReloadController?.markInternalAssetSave?.(entry.path);
        const response = await fetchRef('/api/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: entry.path, content })
        });
        if (!response.ok) throw new Error(await response.text() || `Save failed (${response.status})`);
        return content;
    }

    finishSave(entry, content) {
        if (entry.model.serialize() === content) entry.model.markSaved();
        this.notify({ kind: 'saved', entries: [entry] });
    }

    save(path, fetchRef) {
        return this.queueSave(async () => {
            const entry = this.get(path);
            if (!entry?.model?.document || typeof fetchRef !== 'function') return false;
            const content = await this.write(entry, fetchRef);
            if (this.host && entry.sourceFile && /\.actionsrc$/i.test(entry.path)) {
                const result = await refreshMatchingSourceActions(this.host, fetchRef, [
                    { ...entry, source: JSON.parse(content) }
                ], { requireTarget: true });
                if (result.failed.length) throw result.failed[0].error;
            }
            this.finishSave(entry, content);
            return true;
        });
    }

    saveAll(fetchRef, options = {}) {
        return this.queueSave(() => this.writeAll(fetchRef, options));
    }

    async writeAll(fetchRef, options) {
        const dirtyEntries = this.getDirtyEntries(options);
        const saved = [];
        const failed = [];
        const written = new Map();
        for (const entry of dirtyEntries) {
            try {
                written.set(entry, await this.write(entry, fetchRef));
            } catch (error) {
                failed.push({ entry, error });
            }
        }
        let updated = [];
        if (this.host) {
            const candidates = options.includeProject ? this.getProjectEntries(options) : [...written.keys()];
            const explicit = this.get(options.includePath);
            if (explicit && !candidates.includes(explicit)) candidates.push(explicit);
            const sources = candidates.filter((entry) => entry.sourceFile && /\.actionsrc$/i.test(entry.path)
                && !failed.some((failure) => failure.entry === entry)).map((entry) => ({
                ...entry,
                source: written.has(entry) ? JSON.parse(written.get(entry)) : null
            }));
            try {
                const result = await refreshMatchingSourceActions(this.host, fetchRef, sources, {
                    ...options,
                    requireTarget: !options.includeProject,
                    excludedPaths: failed.map(({ entry }) => entry.path)
                });
                failed.push(...result.failed);
                updated = result.updated;
            } catch (error) {
                if (sources.length) sources.forEach((entry) => failed.push({ entry, error }));
                else failed.push({ entry: { path: options.projectRoot || '' }, error });
            }
        }
        for (const [entry, content] of written) {
            if (failed.some((failure) => pathKey(failure.entry.path) === pathKey(entry.path))) continue;
            this.finishSave(entry, content);
            saved.push(entry);
        }
        return { saved, failed, updated };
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
        host[WORKING_SET_KEY] = new ActionEditorWorkingSet(host);
    }
    return host[WORKING_SET_KEY];
}
