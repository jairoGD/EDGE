import { installPythonKeywordArgumentSupport } from '../PythonKeywordArguments.js?v=2';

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

    _play(
        soundPath,
        mode = 'play',
        origin = null,
        spatial = true,
        volume = 1.0,
        playbackRate = 1.0,
        refDistance = 2.0,
        maxDistance = 30.0,
        rolloffFactor = 1.0,
        distanceModel = 'inverse',
        coneInner = 360.0,
        coneOuter = 360.0,
        coneOuterGain = 0.0,
        offset = null,
        ignoreMissing = false
    ) {
        const engine = this.engine;
        if (!engine || typeof engine.playSound !== 'function') return null;

        const path = soundPath == null ? '' : String(soundPath).trim();
        if (!path) return null;

        const resolvedOrigin = this._resolveTarget(origin);
        return engine.playSound({
            path,
            origin: resolvedOrigin,
            mode,
            spatial,
            volume,
            playbackRate,
            refDistance,
            maxDistance,
            rolloffFactor,
            distanceModel,
            coneInner,
            coneOuter,
            coneOuterGain,
            offset,
            ignoreMissing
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

if (typeof installPythonKeywordArgumentSupport === 'function') {
    installPythonKeywordArgumentSupport(AudioAPI.prototype);
}
