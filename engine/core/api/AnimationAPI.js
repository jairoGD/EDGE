export class AnimationAPI {
    constructor(engine) {
        this.engine = engine;
    }

    _coerceBoolean(value, fallback = false) {
        if (value === undefined || value === null) return !!fallback;
        if (typeof value === 'boolean') return value;
        if (typeof value === 'number') return Number.isFinite(value) ? value !== 0 : !!fallback;
        if (typeof value === 'bigint') return value !== 0n;
        if (typeof value === 'string') {
            const token = value.trim().toLowerCase();
            if (!token) return !!fallback;
            if (token === 'true' || token === 'yes' || token === 'on') return true;
            if (token === 'false' || token === 'no' || token === 'off' || token === 'null' || token === 'undefined') {
                return false;
            }
            const numeric = Number(token);
            if (Number.isFinite(numeric)) return numeric !== 0;
            return true;
        }
        return !!value;
    }

    _resolveGameObject(reference) {
        if (!reference) return null;
        if (reference.mesh || reference.body || reference.isBone) return reference;

        const engine = this.engine;
        if (!engine) return null;

        if (typeof engine.getGameObjectByReference === 'function') {
            const resolved = engine.getGameObjectByReference(reference);
            if (resolved) return resolved;
        }

        if (typeof reference === 'string') {
            const key = reference.trim();
            if (!key) return null;
            if (typeof engine.getGameObjectByUUID === 'function') {
                const byUuid = engine.getGameObjectByUUID(key);
                if (byUuid) return byUuid;
            }
            if (typeof engine.getGameObjectByName === 'function') {
                const byName = engine.getGameObjectByName(key);
                if (byName) return byName;
            }
        }

        return null;
    }

    getCurrentAction(targetReference) {
        const target = this._resolveGameObject(targetReference);
        if (!target) return '';

        if (typeof target.getCurrentActionName === 'function') {
            return String(target.getCurrentActionName() || '');
        }
        return typeof target._activeActionName === 'string'
            ? String(target._activeActionName)
            : '';
    }

    stopAction(targetReference, actionName = '', fadeTime = 0) {
        const target = this._resolveGameObject(targetReference);
        if (!target || typeof target.stopAction !== 'function') return false;
        return !!target.stopAction(actionName, Math.max(0, Number(fadeTime) || 0));
    }

    setActionSpeed(targetReference, actionName = '', speed = 1.0) {
        const target = this._resolveGameObject(targetReference);
        if (!target || typeof target.setActionSpeed !== 'function') return false;

        if (typeof actionName === 'number' && speed === 1.0) {
            return !!target.setActionSpeed('', actionName);
        }
        return !!target.setActionSpeed(actionName, speed);
    }

    setActionLoop(targetReference, actionName = '', loop = true) {
        const target = this._resolveGameObject(targetReference);
        if (!target || typeof target.setActionLoop !== 'function') return false;
        const loopEnabled = this._coerceBoolean(loop, true);

        if (typeof actionName === 'boolean' && loop === true) {
            return !!target.setActionLoop('', actionName);
        }
        return !!target.setActionLoop(actionName, loopEnabled);
    }

    setActionPlayback(targetReference, actionName = '', isPlaying = true) {
        const target = this._resolveGameObject(targetReference);
        if (!target || typeof target.setActionPlayback !== 'function') return false;

        if (typeof actionName === 'boolean' && isPlaying === true) {
            return !!target.setActionPlayback('', actionName);
        }

        if (typeof isPlaying === 'string') {
            const mode = String(isPlaying || '').trim().toLowerCase();
            return !!target.setActionPlayback(actionName, mode === 'resume' || mode === 'play');
        }
        return !!target.setActionPlayback(actionName, !!isPlaying);
    }
}
