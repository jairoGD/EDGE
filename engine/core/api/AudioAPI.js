export class AudioAPI {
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

    _play(soundPath, origin = null, options = {}) {
        const engine = this.engine;
        if (!engine || typeof engine.playSound !== 'function') return null;

        const path = soundPath == null ? '' : String(soundPath).trim();
        if (!path) return null;

        const resolvedOrigin = this._resolveTarget(origin);
        return engine.playSound({
            path,
            origin: resolvedOrigin,
            ...(options && typeof options === 'object' ? options : {})
        });
    }

    stop(options = {}) {
        const engine = this.engine;
        if (!engine || typeof engine.stopSounds !== 'function') return false;
        const opts = (options && typeof options === 'object') ? { ...options } : {};

        if (Object.prototype.hasOwnProperty.call(opts, 'origin')) {
            opts.origin = this._resolveTarget(opts.origin);
            if (!opts.origin) delete opts.origin;
        }

        engine.stopSounds(opts);
        return true;
    }

    stopAll() {
        return this.stop({});
    }
}
