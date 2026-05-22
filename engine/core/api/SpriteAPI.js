import { SpriteLayerService } from '../services/SpriteLayerService.js?v=1';

export class SpriteAPI {
    constructor(engine) {
        this.engine = engine;
        this.spriteLayers = new SpriteLayerService(engine);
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

    _resolveOwnerFromOptions(options = {}) {
        if (!options || typeof options !== 'object') return null;
        const ownerReference = options.owner ?? options.target ?? options.targetName ?? null;
        return this._resolveGameObject(ownerReference);
    }

    _collectTargets(materialName, animationName = '', ownerObject = null) {
        return this.spriteLayers.collectTargets(materialName, animationName, ownerObject);
    }

    _readCurrentFrame(materialName, animationName = '', fallback = 0, ownerObject = null) {
        return this.spriteLayers.readCurrentFrame(materialName, animationName, fallback, ownerObject);
    }

    _readValue(materialName, animationName = '', reader = null, fallback = 0, ownerObject = null) {
        return this.spriteLayers.readValue(materialName, animationName, reader, fallback, ownerObject);
    }

    _applyMutation(materialName, animationName = '', mutateLayer = null, options = {}) {
        return this.spriteLayers.applyMutation(materialName, animationName, mutateLayer, options);
    }

    _setPlaybackState(materialName, animationName = '', ownerObject = null, options = {}) {
        return this.spriteLayers.setPlaybackState(materialName, animationName, ownerObject, options);
    }

    _normalizeAnimationFps(value, fallback = 8) {
        const fallbackMagnitude = Math.max(0.1, Math.abs(Number(fallback) || 8));
        const numeric = Number(value);
        if (!Number.isFinite(numeric)) return fallbackMagnitude;
        if (numeric === 0) return fallbackMagnitude;
        const sign = numeric < 0 ? -1 : 1;
        const magnitude = Math.max(0.1, Math.abs(numeric));
        return sign * magnitude;
    }

    set2DAnimation(materialName, animationName, options = {}) {
        const engine = this.engine;
        if (!engine) return false;

        const ownerObject = this._resolveOwnerFromOptions(options);
        const targets = this._collectTargets(materialName, animationName, ownerObject);
        if (targets.length === 0) return false;

        let applied = false;
        targets.forEach(({ material, layerIndex, animationIndex, gameObject }) => {
            if (animationIndex < 0) return;
            if (gameObject && typeof engine.setGameObjectMaterialLayerActiveAnimation === 'function') {
                if (engine.setGameObjectMaterialLayerActiveAnimation(gameObject, material, layerIndex, animationIndex, {
                    play: true,
                    resetPlayback: true
                })) {
                    applied = true;
                }
                return;
            }

            if (typeof engine.setMaterialLayerActiveAnimation === 'function') {
                if (engine.setMaterialLayerActiveAnimation(material, layerIndex, animationIndex, {
                    play: true,
                    resetPlayback: true,
                    persistSelection: true
                })) {
                    applied = true;
                }
            }
        });

        return applied;
    }

    set2DFrameRange(materialName, animationName, startFrame, endFrame, options = {}) {
        const ownerObject = this._resolveOwnerFromOptions(options);
        const nextStart = Math.max(1, Math.floor(Number(startFrame) || 1));
        const nextEndRaw = Math.max(1, Math.floor(Number(endFrame) || 1));
        const changed = this._applyMutation(materialName, animationName, ({ animation }) => {
            if (!animation) return false;
            animation.startFrame = nextStart;
            animation.endFrame = nextEndRaw;
            return true;
        }, {
            resetPlayback: true,
            ownerObject
        });

        return {
            changed,
            startFrame: this._readValue(materialName, animationName, ({ animation }) => (
                animation ? Math.max(1, Math.floor(Number(animation.startFrame) || 1)) : undefined
            ), nextStart, ownerObject),
            endFrame: this._readValue(materialName, animationName, ({ animation }) => (
                animation ? Math.max(1, Math.floor(Number(animation.endFrame) || 1)) : undefined
            ), nextEndRaw, ownerObject)
        };
    }

    set2DFps(materialName, animationName, fps, options = {}) {
        const ownerObject = this._resolveOwnerFromOptions(options);
        const nextFps = this._normalizeAnimationFps(fps, 8);
        const changed = this._applyMutation(materialName, animationName, ({ animation }) => {
            if (!animation) return false;
            animation.fps = nextFps;
            return true;
        }, { ownerObject });

        return {
            changed,
            fps: this._readValue(materialName, animationName, ({ animation }) => (
                animation ? this._normalizeAnimationFps(animation.fps, nextFps) : undefined
            ), nextFps, ownerObject)
        };
    }

    set2DLoop(materialName, animationName, loop = true, options = {}) {
        const ownerObject = this._resolveOwnerFromOptions(options);
        const nextLoop = !!loop;
        const changed = this._applyMutation(materialName, animationName, ({ animation }) => {
            if (!animation) return false;
            animation.loop = nextLoop;
            return true;
        }, { ownerObject });

        return {
            changed,
            loop: this._readValue(materialName, animationName, ({ animation }) => (
                animation ? !!animation.loop : undefined
            ), nextLoop, ownerObject)
        };
    }

    set2DFlip(materialName, flipX = false, flipY = false, options = {}) {
        const engine = this.engine;
        if (!engine) return { changed: false, flipX: !!flipX, flipY: !!flipY };

        const ownerObject = this._resolveOwnerFromOptions(options);
        const nextFlipX = !!flipX;
        const nextFlipY = !!flipY;
        const targets = this._collectTargets(materialName, '', ownerObject);

        let changed = false;
        let appliedLocalFlip = false;

        if (ownerObject && typeof engine.setGameObjectMaterialLayerSpriteFlip === 'function') {
            targets.forEach(({ material, layerIndex, gameObject }) => {
                if (!gameObject) return;
                if (engine.setGameObjectMaterialLayerSpriteFlip(gameObject, material, layerIndex, nextFlipX, nextFlipY)) {
                    appliedLocalFlip = true;
                    changed = true;
                }
            });
        }

        if (!appliedLocalFlip) {
            if (this._applyMutation(materialName, '', ({ layer }) => {
                if (!layer) return false;
                layer.flipX = nextFlipX;
                layer.flipY = nextFlipY;
                return true;
            }, { ownerObject })) {
                changed = true;
            }
        }

        if (ownerObject && typeof engine.getMaterialLayerSpriteFlipState === 'function') {
            for (let i = 0; i < targets.length; i++) {
                const target = targets[i];
                const state = engine.getMaterialLayerSpriteFlipState(target.material, target.layerIndex, {
                    gameObjectRef: target.gameObject || ownerObject
                });
                if (state) {
                    return { changed, flipX: !!state.flipX, flipY: !!state.flipY };
                }
            }
        }

        return {
            changed,
            flipX: this._readValue(materialName, '', ({ layer }) => (layer ? !!layer.flipX : undefined), nextFlipX, ownerObject),
            flipY: this._readValue(materialName, '', ({ layer }) => (layer ? !!layer.flipY : undefined), nextFlipY, ownerObject)
        };
    }

    set2DFrame(materialName, animationName, frame, options = {}) {
        const engine = this.engine;
        if (!engine || typeof engine.setMaterialLayerAnimationFrame !== 'function') {
            return { changed: false, frame: Math.max(1, Math.floor(Number(frame) || 1)) };
        }

        const ownerObject = this._resolveOwnerFromOptions(options);
        const nextFrame = Math.max(1, Math.floor(Number(frame) || 1));
        const targets = this._collectTargets(materialName, animationName, ownerObject);
        let changed = false;
        targets.forEach(({ material, layerIndex, gameObject }) => {
            if (engine.setMaterialLayerAnimationFrame(material, layerIndex, nextFrame, {
                gameObjectRef: gameObject || ownerObject || null,
                forceLocalOverride: !!(gameObject || ownerObject),
                pause: true,
                resetElapsed: true
            })) {
                changed = true;
            }
        });

        return {
            changed,
            frame: this._readCurrentFrame(materialName, animationName, nextFrame, ownerObject)
        };
    }

    stop2DAnimation(materialName, animationName, options = {}) {
        const ownerObject = this._resolveOwnerFromOptions(options);
        return this._setPlaybackState(materialName, animationName, ownerObject, {
            isPlaying: false,
            resetToStart: true
        });
    }

    set2DAnimationPlayback(materialName, animationName, modeOrPlaying = 'Pause', options = {}) {
        const ownerObject = this._resolveOwnerFromOptions(options);
        const normalized = typeof modeOrPlaying === 'string'
            ? String(modeOrPlaying).trim().toLowerCase()
            : null;
        const isPlaying = normalized == null ? !!modeOrPlaying : (normalized === 'resume' || normalized === 'play');

        return this._setPlaybackState(materialName, animationName, ownerObject, {
            isPlaying,
            resetToStart: false,
            restart: false
        });
    }

    get2DCurrentFrame(materialName, animationName, options = {}) {
        const ownerObject = this._resolveOwnerFromOptions(options);
        return this._readCurrentFrame(materialName, animationName, 0, ownerObject);
    }
}
