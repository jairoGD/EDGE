export class AnimationAPI {
    constructor(engine) {
        this.engine = engine;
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

        if (typeof actionName === 'boolean' && loop === true) {
            return !!target.setActionLoop('', actionName);
        }
        return !!target.setActionLoop(actionName, !!loop);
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

