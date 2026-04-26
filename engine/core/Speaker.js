import * as THREE from 'three';
import { Empty } from './Empty.js';
import { SpeakerHelper } from '../helpers/SpeakerHelper.js';

export class Speaker extends Empty {
    constructor(name = 'Speaker', uuid = null) {
        super(name, uuid);
        this.type = 'Speaker';

        this._soundPath = '';
        this.autoplay = true;
        this.loop = true;
        this.volume = 1.0;
        this.playbackRate = 1.0;
        this.refDistance = 2.0;
        this.maxDistance = 30.0;
        this.rolloffFactor = 1.0;
        this.distanceModel = 'inverse';
        this.coneInner = 360.0;
        this.coneOuter = 360.0;
        this.coneOuterGain = 0.0;

        this._runtimeSound = null;
        this._pendingRuntimeSound = null;
        this._previewSound = null;
        this._pendingPreviewSound = null;

        if (window.engineRef && window.engineRef.isEditorMode) {
            this._createEditorHelper();
            this._createPickingProxy();
        }
    }

    get soundPath() {
        return this._soundPath || '';
    }

    set soundPath(value) {
        const normalized = String(value || '').trim().replace(/\\/g, '/');
        if (this._soundPath === normalized) return;
        this._soundPath = normalized;
        this._invalidateAudioState();
    }

    _createEditorHelper() {
        if (this.editorHelper && this.editorHelper.parent) {
            this.editorHelper.parent.remove(this.editorHelper);
        }

        this.editorHelper = new SpeakerHelper(this.mesh, 0x6fb7ff);
        this.editorHelper.userData.isHelper = true;
        this.editorHelper.userData.gameObject = this;
        this.editorHelper.traverse((node) => {
            node.layers.set(1);
            node.userData.isHelper = true;
            node.userData.gameObject = this;
        });

        if (window.engineRef && window.engineRef.scene) {
            window.engineRef.scene.add(this.editorHelper);
        }
    }

    _createPickingProxy() {
        if (this.pickingProxy) return;
        const proxyGeo = new THREE.BoxGeometry(0.8, 0.8, 1.0);
        const proxyMat = new THREE.MeshBasicMaterial({ visible: false });
        this.pickingProxy = new THREE.Mesh(proxyGeo, proxyMat);
        this.pickingProxy.userData.isHelper = true;
        this.pickingProxy.layers.set(1);
        this.mesh.add(this.pickingProxy);
    }

    _buildPlaybackOptions() {
        return {
            path: this.soundPath,
            origin: this.mesh,
            spatial: true,
            stopPrevious: true,
            volume: this.volume,
            loop: this.loop,
            playbackRate: this.playbackRate,
            refDistance: this.refDistance,
            maxDistance: this.maxDistance,
            rolloffFactor: this.rolloffFactor,
            distanceModel: this.distanceModel,
            coneInner: this.coneInner,
            coneOuter: this.coneOuter,
            coneOuterGain: this.coneOuterGain
        };
    }

    _applyAudioSettingsToNode(sound) {
        if (!sound) return;

        if (typeof sound.setVolume === 'function') sound.setVolume(Math.max(0, Number(this.volume) || 0));
        if (typeof sound.setLoop === 'function') sound.setLoop(!!this.loop);
        if (typeof sound.setPlaybackRate === 'function') {
            sound.setPlaybackRate(Math.max(0.01, Number(this.playbackRate) || 1));
        }
        if (typeof sound.setRefDistance === 'function') {
            sound.setRefDistance(Math.max(0.01, Number(this.refDistance) || 0.01));
        }
        if (typeof sound.setMaxDistance === 'function') {
            sound.setMaxDistance(Math.max(this.refDistance || 0.01, Number(this.maxDistance) || this.refDistance || 0.01));
        }
        if (typeof sound.setRolloffFactor === 'function') {
            sound.setRolloffFactor(Math.max(0, Number(this.rolloffFactor) || 0));
        }
        if (typeof sound.setDistanceModel === 'function') {
            sound.setDistanceModel(this.distanceModel || 'inverse');
        }
        if (typeof sound.setDirectionalCone === 'function') {
            sound.setDirectionalCone(
                Math.max(0, Math.min(360, Number(this.coneInner) || 0)),
                Math.max(0, Math.min(360, Number(this.coneOuter) || 0)),
                Math.max(0, Math.min(1, Number(this.coneOuterGain) || 0))
            );
        }
    }

    _invalidateAudioState() {
        const engine = window.engineRef;
        if (!engine) return;
        this.stopRuntimeSound(engine);
    }

    stopRuntimeSound(engine = null) {
        const activeEngine = engine || window.engineRef;
        if (activeEngine && this._runtimeSound) {
            if (typeof activeEngine._disposeManagedSound === 'function') {
                activeEngine._disposeManagedSound(this._runtimeSound);
            } else if (typeof this._runtimeSound.stop === 'function') {
                try { this._runtimeSound.stop(); } catch (_error) { /* ignored */ }
            }
        }
        this._runtimeSound = null;
        this._pendingRuntimeSound = null;
    }

    async playPreview(engine = null) {
        const activeEngine = engine || window.engineRef;
        if (!activeEngine || !this.soundPath) return null;

        if (this._previewSound) {
            this.stopPreview(activeEngine);
        }

        const previewOptions = {
            ...this._buildPlaybackOptions(),
            loop: false,
            stopPrevious: false
        };

        const request = activeEngine.playSound(previewOptions);
        this._pendingPreviewSound = request;
        const sound = await request;
        if (this._pendingPreviewSound !== request) {
            if (sound && typeof activeEngine._disposeManagedSound === 'function') {
                activeEngine._disposeManagedSound(sound);
            }
            return null;
        }
        this._pendingPreviewSound = null;
        this._previewSound = sound;
        this._applyAudioSettingsToNode(sound);
        return sound;
    }

    stopPreview(engine = null) {
        const activeEngine = engine || window.engineRef;
        if (!activeEngine) return;
        if (this._previewSound) {
            if (typeof activeEngine._disposeManagedSound === 'function') {
                activeEngine._disposeManagedSound(this._previewSound);
            } else if (typeof this._previewSound.stop === 'function') {
                try { this._previewSound.stop(); } catch (_error) { /* ignored */ }
            }
        }
        this._previewSound = null;
        this._pendingPreviewSound = null;
    }

    updateAudioPlayback(engine) {
        if (!engine) return;

        const shouldPlay = !!(engine.isPlaying && this.enabled !== false && this.autoplay && this.soundPath);
        if (!shouldPlay) {
            this.stopRuntimeSound(engine);
            return;
        }

        const currentSound = this._runtimeSound;
        const soundStillActive = !!(
            currentSound &&
            engine.activeAudioNodes &&
            engine.activeAudioNodes.has(currentSound) &&
            currentSound.parent
        );

        if (soundStillActive) {
            this._applyAudioSettingsToNode(currentSound);
            return;
        }

        if (this._pendingRuntimeSound) return;

        const request = engine.playSound(this._buildPlaybackOptions());
        this._pendingRuntimeSound = request;
        request.then((sound) => {
            if (this._pendingRuntimeSound !== request) {
                if (sound && engine && typeof engine._disposeManagedSound === 'function') {
                    engine._disposeManagedSound(sound);
                }
                return;
            }

            this._pendingRuntimeSound = null;
            this._runtimeSound = sound || null;

            if (!sound) return;

            const stillShouldPlay = !!(engine.isPlaying && this.enabled !== false && this.autoplay && this.soundPath);
            if (!stillShouldPlay) {
                if (typeof engine._disposeManagedSound === 'function') {
                    engine._disposeManagedSound(sound);
                }
                this._runtimeSound = null;
                return;
            }

            this._applyAudioSettingsToNode(sound);
        }).catch(() => {
            if (this._pendingRuntimeSound === request) this._pendingRuntimeSound = null;
        });
    }

    toJSON() {
        const data = super.toJSON();
        data.soundPath = this.soundPath;
        data.audio = {
            autoplay: this.autoplay,
            loop: this.loop,
            volume: this.volume,
            playbackRate: this.playbackRate,
            refDistance: this.refDistance,
            maxDistance: this.maxDistance,
            rolloffFactor: this.rolloffFactor,
            distanceModel: this.distanceModel,
            coneInner: this.coneInner,
            coneOuter: this.coneOuter,
            coneOuterGain: this.coneOuterGain
        };
        return data;
    }

    fromJSON(data) {
        super.fromJSON(data);
        this.soundPath = data.soundPath || '';

        const audio = data.audio || {};
        this.autoplay = audio.autoplay !== undefined ? !!audio.autoplay : this.autoplay;
        this.loop = audio.loop !== undefined ? !!audio.loop : this.loop;
        this.volume = Number.isFinite(Number(audio.volume)) ? Number(audio.volume) : this.volume;
        this.playbackRate = Number.isFinite(Number(audio.playbackRate)) ? Number(audio.playbackRate) : this.playbackRate;
        this.refDistance = Number.isFinite(Number(audio.refDistance)) ? Number(audio.refDistance) : this.refDistance;
        this.maxDistance = Number.isFinite(Number(audio.maxDistance)) ? Number(audio.maxDistance) : this.maxDistance;
        this.rolloffFactor = Number.isFinite(Number(audio.rolloffFactor)) ? Number(audio.rolloffFactor) : this.rolloffFactor;
        this.distanceModel = typeof audio.distanceModel === 'string' ? audio.distanceModel : this.distanceModel;
        this.coneInner = Number.isFinite(Number(audio.coneInner)) ? Number(audio.coneInner) : this.coneInner;
        this.coneOuter = Number.isFinite(Number(audio.coneOuter)) ? Number(audio.coneOuter) : this.coneOuter;
        this.coneOuterGain = Number.isFinite(Number(audio.coneOuterGain)) ? Number(audio.coneOuterGain) : this.coneOuterGain;
    }

    onRemove() {
        const engine = window.engineRef;
        if (engine) this.stopRuntimeSound(engine);
        if (engine) this.stopPreview(engine);

        if (this.editorHelper && this.editorHelper.parent) {
            this.editorHelper.parent.remove(this.editorHelper);
        }

        if (this.editorHelper && typeof this.editorHelper.dispose === 'function') {
            this.editorHelper.dispose();
        }

        if (this.pickingProxy && this.pickingProxy.parent) {
            this.pickingProxy.parent.remove(this.pickingProxy);
        }
    }
}
