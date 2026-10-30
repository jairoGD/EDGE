import { applyActionCurveHandlesToClip } from '../../shared/ActionCurveHandles.js?v=6';
import { normalizeAnimatorDocument } from '../../shared/AnimatorModel.js?v=2';
import { createAnimatorLayerState, updateAnimatorLayer, animatorStateSpeed } from './AnimatorLayerState.js?v=2';
import { AnimatorLayerPose } from './AnimatorLayerPose.js?v=1';

const normalizePath = (value) => String(value || '').trim().replace(/\\/g, '/');
const isAbsolutePath = (path) => /^(?:[a-zA-Z]:\/|\/\/)/.test(path);
function assetPath(engine, value, extension) {
    let path = normalizePath(value);
    if (!path || !path.toLowerCase().endsWith(extension)) return '';
    const root = normalizePath(engine.projectRoot || globalThis.window?.projectRoot).replace(/\/$/, '');
    if (isAbsolutePath(path) && root && !path.toLowerCase().startsWith(`${root.toLowerCase()}/`)) {
        const actions = path.toLowerCase().lastIndexOf('/actions/');
        if (actions >= 0) path = path.slice(actions + 1);
    }
    if (!isAbsolutePath(path) && !path.includes('/')) path = `actions/${path}`;
    if (root && path.toLowerCase().startsWith(`${root.toLowerCase()}/`)) return path;
    return normalizePath(engine.absolutizePath(path));
}

export class AnimatorRuntime {
    constructor(engine, three) {
        this.engine = engine;
        this.three = three;
        this.instances = new WeakMap();
        this.controllers = new WeakMap();
        this.editorFeedbackChannel = null;
        this.editorFeedbackAt = new WeakMap();
    }

    reset() {
        for (const object of this.engine.gameObjects || []) this.stopActions(object, this.instances.get(object));
        this.instances = new WeakMap();
        this.editorFeedbackChannel?.close?.();
        this.editorFeedbackChannel = null;
        this.editorFeedbackAt = new WeakMap();
    }

    layer(object, name = '') {
        const layers = this.instances.get(object)?.layers || [];
        return name ? layers.find((entry) => entry.layer.name === name || entry.layer.id === name) : layers[0];
    }

    controller(object) {
        if (!object) return null;
        let controller = this.controllers.get(object);
        if (!controller) {
            const runtime = this;
            controller = {
                get state() { return runtime.getState(object).state; },
                get fromState() { return runtime.getState(object).fromState; },
                get normalizedTime() { return runtime.getState(object).normalizedTime; },
                get isBlending() { return runtime.getState(object).isBlending; },
                get speed() { return runtime.getState(object).speed; },
                getLayerState(layer) { return runtime.getState(object, layer); },
                isInState(name, layer = '') { return runtime.getState(object, layer).state === String(name || ''); },
                justStarted(name = '', layer = '') { return runtime.hasEvent(object, 'started', name, layer); },
                justFinished(name = '', layer = '') { return runtime.hasEvent(object, 'finished', name, layer); },
                justLooped(name = '', layer = '') { return runtime.hasEvent(object, 'looped', name, layer); },
                justFinishedBlend(layer = '') { return runtime.hasEvent(object, 'blendFinished', '', layer); },
                setSpeed(stateOrSpeed, speed, layer = '') { return runtime.setSpeed(object, stateOrSpeed, speed, layer); }
            };
            this.controllers.set(object, controller);
        }
        return controller;
    }

    getState(object, layerName = '') {
        const runtime = this.layer(object, layerName);
        const state = runtime?.layer.states.find((entry) => entry.id === runtime.currentStateId);
        const duration = Math.max(0.001, Number(this.engine.preloader.getAsset(state?._runtimeActionPath)?.duration) || 1);
        const elapsed = runtime?.elapsed || 0;
        return { state: state?.name || '', fromState: runtime?.blend?.fromState?.name || '',
            normalizedTime: state ? (state.loop !== false ? elapsed % duration / duration : Math.min(1, elapsed / duration)) : 0,
            isBlending: !!runtime?.blend, speed: state ? animatorStateSpeed(runtime, state) : 0,
            weight: runtime?.weight ?? 0 };
    }

    getGraphState(object, layerId) {
        const instance = this.instances.get(object);
        const runtime = instance?.layers.find((entry) => entry.layer.id === layerId);
        if (!instance?.ready || !runtime?.currentStateId) return null;
        const blend = runtime.blend;
        const fraction = blend ? Math.min(1, Math.max(0, blend.elapsed / blend.duration)) : 1;
        return {
            path: instance.path,
            layerId,
            stateId: runtime.currentStateId,
            fromStateId: blend?.fromState.id || '',
            transitionId: blend?.transitionId || '',
            blend: blend ? (blend.curve === 'linear' ? fraction : fraction * fraction * (3 - 2 * fraction)) : 1
        };
    }

    hasEvent(object, kind, name = '', layerName = '') {
        const value = this.layer(object, layerName)?.events[kind];
        return !!value && (!name || value === String(name));
    }

    isAnimationRunning(object) {
        return (this.instances.get(object)?.layers || []).some((runtime) => runtime.weight > 0
            && runtime.requests.some(({ state, time, weight }) => weight > 0 && animatorStateSpeed(runtime, state) > 0
                && (state.loop !== false || time < (this.engine.preloader.getAsset(state._runtimeActionPath)?.duration || 1))));
    }

    setSpeed(object, stateOrSpeed, speed, layerName = '') {
        const runtime = this.layer(object, layerName);
        const name = speed === undefined ? '' : String(stateOrSpeed || '');
        const value = Number(speed === undefined ? stateOrSpeed : speed);
        const state = runtime?.layer.states.find((entry) => name ? entry.name === name : entry.id === runtime.currentStateId);
        if (!state || !Number.isFinite(value) || value < 0) return false;
        runtime.speedOverrides.set(state.id, value);
        return true;
    }

    stopActions(object, instance) {
        instance?.pose?.restore();
        object._animatorRootMotionWeights = null;
        for (const path of instance?.playing || []) object.stopAction?.(path, 0);
        instance?.playing.clear();
    }

    async prepareAll(objects) {
        const paths = new Set((objects || []).map((object) => assetPath(this.engine, object?.animatorPath, '.anmtr')).filter(Boolean));
        for (const path of paths) this.engine.preloader.invalidateAsset?.(path, { clearPending: true });
        await Promise.all((objects || []).filter((object) => object?.animatorPath).map((object) => this.prepare(object)));
    }

    async prepare(object) {
        const path = assetPath(this.engine, object?.animatorPath, '.anmtr');
        if (!path) return null;
        const existing = this.instances.get(object);
        if (existing?.path === path) return existing.promise || existing;
        if (existing) this.stopActions(object, existing);
        const instance = { path, document: null, layers: [], playing: new Set(), pose: null };
        this.instances.set(object, instance);
        instance.promise = (async () => {
            const raw = await this.engine.preloader.loadAsset(`/fs/read?path=${encodeURIComponent(path)}`, path, (response) => response.json());
            if (!raw) return null;
            let document;
            try { document = normalizeAnimatorDocument(raw); }
            catch (error) { console.warn(`[Animator] ${path}: ${error.message}`); return null; }
            instance.document = document;
            instance.layers = document.layers.map(createAnimatorLayerState);
            await Promise.all(document.layers.flatMap((layer) => layer.states).map(async (state) => {
                state._runtimeActionPath = assetPath(this.engine, state.actionPath, '.action');
                if (!state._runtimeActionPath) return;
                const clip = await this.engine.preloader.loadAsset(`/fs/read?path=${encodeURIComponent(state._runtimeActionPath)}`, state._runtimeActionPath,
                    async (response) => {
                        const json = await response.json();
                        return applyActionCurveHandlesToClip(this.three, this.three.AnimationClip.parse(json), json);
                    });
                if (!clip) { console.warn(`[Animator] Could not load Action ${state.actionPath}.`); state._runtimeActionPath = ''; }
            }));
            if (this.instances.get(object) !== instance) return null;
            for (const state of document.layers[0].states) {
                const clip = this.engine.preloader.getAsset(state._runtimeActionPath);
                if (clip) object.primeAnimatorAction?.(state._runtimeActionPath, clip);
            }
            instance.ready = true;
            return instance;
        })();
        try { return await instance.promise; }
        finally { instance.promise = null; }
    }

    restorePose(object) {
        this.instances.get(object)?.pose?.restore();
    }

    applyPose(object) {
        const instance = this.instances.get(object);
        if (!instance?.ready || !object.mesh || instance.layers.length < 2) return;
        if (instance.pose?.root !== object.mesh) {
            instance.pose?.restore();
            instance.pose = new AnimatorLayerPose(this.three, object.mesh, (path) => this.engine.preloader.getAsset(path));
        }
        instance.pose.apply(instance.layers.slice(1), instance.document.masks);
    }

    updateBase(object, instance) {
        const base = instance.layers[0];
        const current = base.layer.states.find((state) => state.id === base.currentStateId);
        const nextPlaying = new Set(base.requests.map((request) => request.state._runtimeActionPath));
        for (const path of instance.playing) if (!nextPlaying.has(path)) object.stopAction?.(path, 0);
        const rootMotionWeights = new Map();
        for (const request of base.requests) {
            const state = request.state;
            const path = state._runtimeActionPath;
            rootMotionWeights.set(path, (rootMotionWeights.get(path) || 0) + request.weight);
            const playback = object.playAction?.(path, animatorStateSpeed(base, state), state.loop, 'Smooth', 0, 0,
                request.weight, state === current ? 'Replace' : 'Overlay');
            if (state === current && base.pendingOffset !== null) {
                const offset = base.pendingOffset;
                const setOffset = (action) => {
                    if (!action || base.currentStateId !== state.id) return;
                    action.time = offset;
                    action._edgeRootMotionInitialTime = offset;
                };
                setOffset(object.actions?.[path]);
                Promise.resolve(playback).then((action) => { if (!object.actions?.[path]) setOffset(action); });
            }
        }
        base.pendingOffset = null;
        instance.playing = nextPlaying;
        object._animatorRootMotionWeights = rootMotionWeights;
    }

    update(object, deltaTime) {
        if (object?._isMeshLoading) return;
        const path = assetPath(this.engine, object?.animatorPath, '.anmtr');
        if (!path) {
            this.stopActions(object, this.instances.get(object));
            this.instances.delete(object);
            return;
        }
        const instance = this.instances.get(object);
        if (!instance || instance.path !== path) { void this.prepare(object); return; }
        if (!instance.ready) return;
        const delta = Math.max(0, Number(deltaTime) || 0);
        const globals = this.engine._getCurrentGlobalLogicVariables?.() || [];
        for (const runtime of instance.layers) updateAnimatorLayer(runtime, instance.document.parameters, object.vars, globals,
            delta, (clipPath) => this.engine.preloader.getAsset(clipPath));
        this.updateBase(object, instance);
        const now = Date.now();
        if (typeof BroadcastChannel === 'function' && now - (this.editorFeedbackAt.get(object) || 0) >= 33) {
            this.editorFeedbackAt.set(object, now);
            try {
                if (!this.editorFeedbackChannel) {
                    const root = String(this.engine.projectRoot || 'default').replace(/\\/g, '/').trim().toLowerCase();
                    this.editorFeedbackChannel = new BroadcastChannel(`EDGE-editor-console:${root || 'default'}`);
                }
                this.editorFeedbackChannel.postMessage({
                    type: 'animator-state-feedback', time: now, objectId: object.uuid,
                    layers: instance.layers.map((layer) => this.getGraphState(object, layer.layer.id))
                });
            } catch (_error) { /* Gameplay remains independent of editor feedback. */ }
        }
    }
}
