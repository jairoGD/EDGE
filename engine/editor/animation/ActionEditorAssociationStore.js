const ASSOCIATION_FORMAT = 'edge-action-editor-associations';
const ASSOCIATION_VERSION = 3;
const ASSOCIATION_RELATIVE_PATH = '.edge-editor/action-bindings.json';

function normalizePath(value) {
    return String(value || '').replace(/\\/g, '/').replace(/\/+$/, '');
}

function isAbsolutePath(value) {
    const path = normalizePath(value);
    return /^[a-z]:\//i.test(path) || path.startsWith('/');
}

export function normalizeActionEditorAssociations(data) {
    const source = data && typeof data === 'object' ? data : {};
    const timelineFps = Math.max(1, Math.min(240, Math.round(Number(source.timelineFps) || 60)));
    const previewStartFrame = Math.max(0, Math.round(Number(source.previewStartFrame === undefined ? 1 : source.previewStartFrame) || 0));
    const previewEndFrame = Math.max(previewStartFrame + 1, Math.round(Number(source.previewEndFrame) || 250));
    const normalizeBindings = (value) => Object.fromEntries(
        Object.entries(value && typeof value === 'object' ? value : {})
            .map(([targetId, actionPath]) => [String(targetId || '').trim(), normalizePath(actionPath)])
            .filter(([id, path]) => id && /\.(?:action|actionsrc)$/i.test(path))
    );
    return {
        format: ASSOCIATION_FORMAT,
        version: ASSOCIATION_VERSION,
        timelineFps,
        previewRangeEnabled: source.previewRangeEnabled === true,
        previewStartFrame,
        previewEndFrame,
        objectActions: normalizeBindings(source.objectActions),
        widgetActions: normalizeBindings(source.widgetActions)
    };
}

export function toProjectRelativeActionPath(projectRoot, actionPath) {
    const root = normalizePath(projectRoot);
    const path = normalizePath(actionPath);
    if (!root || !path) return path;
    const rootPrefix = `${root}/`;
    return path.toLowerCase().startsWith(rootPrefix.toLowerCase())
        ? path.slice(rootPrefix.length)
        : path;
}

export function resolveProjectActionPath(projectRoot, actionPath) {
    const root = normalizePath(projectRoot);
    const path = normalizePath(actionPath);
    if (!path || isAbsolutePath(path) || !root) return path;
    return `${root}/${path}`;
}

export class ActionEditorAssociationStore {
    constructor(options = {}) {
        this.fetch = options.fetch || globalThis.fetch?.bind(globalThis);
        this.getProjectRoot = options.getProjectRoot || (() => '');
        this.document = normalizeActionEditorAssociations();
        this.loadedRoot = '';
    }

    get storagePath() {
        const root = normalizePath(this.getProjectRoot());
        return root ? `${root}/${ASSOCIATION_RELATIVE_PATH}` : '';
    }

    async load() {
        const root = normalizePath(this.getProjectRoot());
        this.loadedRoot = root;
        this.document = normalizeActionEditorAssociations();
        if (!root || typeof this.fetch !== 'function') return this.document;
        try {
            const response = await this.fetch(`/fs/read?path=${encodeURIComponent(this.storagePath)}`, { cache: 'no-store' });
            if (!response.ok) return this.document;
            this.document = normalizeActionEditorAssociations(JSON.parse(await response.text()));
        } catch (_error) {
            this.document = normalizeActionEditorAssociations();
        }
        return this.document;
    }

    async ensureLoaded() {
        const root = normalizePath(this.getProjectRoot());
        if (root !== this.loadedRoot) await this.load();
        return this.document;
    }

    get(objectId) {
        const storedPath = this.document.objectActions[String(objectId || '')] || '';
        return resolveProjectActionPath(this.getProjectRoot(), storedPath);
    }

    getWidget(widgetKey) {
        const storedPath = this.document.widgetActions[String(widgetKey || '')] || '';
        return resolveProjectActionPath(this.getProjectRoot(), storedPath);
    }

    getTargetsForAction(actionPath) {
        const path = normalizePath(actionPath).toLowerCase();
        if (!path) return { objectIds: [], widgetKeys: [] };
        return {
            objectIds: Object.keys(this.document.objectActions)
                .filter((id) => this.get(id).toLowerCase() === path),
            widgetKeys: Object.keys(this.document.widgetActions)
                .filter((key) => this.getWidget(key).toLowerCase() === path)
        };
    }

    getTimelineFps() {
        return Math.max(1, Math.min(240, Math.round(Number(this.document.timelineFps) || 60)));
    }

    updateTimelineFps(fps) {
        this.document.timelineFps = Math.max(1, Math.min(240, Math.round(Number(fps) || 60)));
        return this.document.timelineFps;
    }

    async setTimelineFps(fps) {
        await this.ensureLoaded();
        this.updateTimelineFps(fps);
        return this.save();
    }

    async setPreviewRange(enabled, startFrame, endFrame) {
        await this.ensureLoaded();
        const start = Math.max(0, Math.round(Number(startFrame) || 0));
        this.document.previewRangeEnabled = enabled === true;
        this.document.previewStartFrame = start;
        this.document.previewEndFrame = Math.max(start + 1, Math.round(Number(endFrame) || 0));
        return this.save();
    }

    async set(objectId, actionPath) {
        await this.ensureLoaded();
        const id = String(objectId || '').trim();
        const path = normalizePath(actionPath);
        if (!id) return false;
        if (path) this.document.objectActions[id] = toProjectRelativeActionPath(this.getProjectRoot(), path);
        else delete this.document.objectActions[id];
        return this.save();
    }

    async setWidget(widgetKey, actionPath) {
        await this.ensureLoaded();
        const key = String(widgetKey || '').trim();
        const path = normalizePath(actionPath);
        if (!key) return false;
        if (path) this.document.widgetActions[key] = toProjectRelativeActionPath(this.getProjectRoot(), path);
        else delete this.document.widgetActions[key];
        return this.save();
    }

    async save() {
        const path = this.storagePath;
        if (!path || typeof this.fetch !== 'function') return false;
        const response = await this.fetch('/api/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path, content: JSON.stringify(this.document, null, 2) })
        });
        return response.ok;
    }
}
