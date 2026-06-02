export class SystemAPI {
    constructor(engine) {
        this.engine = engine;
    }

    _resolveTarget(reference) {
        if (!reference) return null;
        if (typeof reference !== 'string') return reference;

        const engine = this.engine;
        if (!engine) return null;

        if (typeof engine.getGameObjectByUUID === 'function') {
            const byUuid = engine.getGameObjectByUUID(reference);
            if (byUuid) return byUuid;
        }
        if (typeof engine.getGameObjectByName === 'function') {
            const byName = engine.getGameObjectByName(reference);
            if (byName) return byName;
        }
        return null;
    }

    sendMessage(targetReference, messageName, content, options = {}) {
        const engine = this.engine;
        if (!engine || typeof engine.sendLogicMessage !== 'function') return null;

        const opts = (options && typeof options === 'object') ? options : {};
        const resolvedTarget = opts.broadcast ? null : this._resolveTarget(targetReference);
        return engine.sendLogicMessage(resolvedTarget, messageName, content, opts);
    }

    sendWidgetMessage(widgetReference, messageName, content, options = {}) {
        const engine = this.engine;
        if (!engine || typeof engine.sendWidgetLogicMessage !== 'function') {
            return { success: false, count: 0, payloads: [] };
        }
        return engine.sendWidgetLogicMessage(widgetReference, messageName, content, options);
    }

    getCurrentScenePath() {
        const directPath = String((this.engine && this.engine.currentScenePath) || '').trim().replace(/\\/g, '/');
        if (directPath) return directPath;
        if (typeof window !== 'undefined') {
            return String(window.currentScenePath || '').trim().replace(/\\/g, '/');
        }
        return '';
    }

    async setScene(scenePath, options = {}) {
        const engine = this.engine;
        if (!engine || typeof engine.loadSceneFromPath !== 'function') {
            throw new Error('System.setScene is unavailable.');
        }

        const path = String(scenePath || '').trim();
        if (!path) throw new Error('Scene path is required.');
        const opts = (options && typeof options === 'object') ? options : {};
        return engine.loadSceneFromPath(path, {
            activateInitialCamera: opts.activateInitialCamera !== false
        });
    }

    async reloadScene(options = {}) {
        const currentPath = this.getCurrentScenePath();
        if (!currentPath) throw new Error('Current scene path is not available.');
        return this.setScene(currentPath, options);
    }

    setTimeScale(scale) {
        const engine = this.engine;
        const rawScale = Number(scale);
        if (!engine || !engine.time || !Number.isFinite(rawScale) || rawScale < 0) return false;
        engine.time.scale = rawScale;
        return true;
    }

    getTimeScale() {
        const scale = this.engine && this.engine.time ? Number(this.engine.time.scale) : 1;
        return Number.isFinite(scale) ? scale : 1;
    }

    getDeltaTime() {
        const delta = this.engine && this.engine.time ? Number(this.engine.time.deltaTime) : 0;
        return Number.isFinite(delta) ? delta : 0;
    }

    setDisplayMode(mode) {
        const engine = this.engine;
        if (!engine || typeof engine.setDisplayMode !== 'function') {
            return Promise.resolve({
                success: false,
                mode: String(mode || ''),
                reason: 'api-unavailable'
            });
        }
        return engine.setDisplayMode(mode);
    }
}
