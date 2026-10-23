import { applyActionCurveHandlesToClip } from '../../shared/ActionCurveHandles.js?v=6';
import { chooseAnimatorTransition } from './AnimatorConditions.js?v=1';

const normalizePath = (value) => String(value || '').trim().replace(/\\/g, '/');
const isAbsolutePath = (path) => /^(?:[a-zA-Z]:\/|\/\/)/.test(path);

function assetPath(engine, value, extension) {
    let path = normalizePath(value);
    if (!path) return '';
    if (!path.toLowerCase().endsWith(extension)) return '';
    const root = normalizePath(engine.projectRoot || globalThis.window?.projectRoot).replace(/\/$/, '');
    if (isAbsolutePath(path)) {
        if (root && !path.toLowerCase().startsWith(`${root.toLowerCase()}/`)) {
            const actions = path.toLowerCase().lastIndexOf('/actions/');
            if (actions >= 0) path = path.slice(actions + 1);
        }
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
    }

    reset() {
        this.instances = new WeakMap();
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
                isInState(name) { return runtime.getState(object).state === String(name || ''); },
                justStarted(name = '') { return runtime.hasEvent(object, 'started', name); },
                justFinished(name = '') { return runtime.hasEvent(object, 'finished', name); },
                justLooped(name = '') { return runtime.hasEvent(object, 'looped', name); },
                justFinishedBlend() { return runtime.instances.get(object)?.events?.blendFinished === true; },
                setSpeed(stateOrSpeed, speed) { return runtime.setSpeed(object, stateOrSpeed, speed); }
            };
            this.controllers.set(object, controller);
        }
        return controller;
    }

    getState(object) {
        const instance = this.instances.get(object);
        const states = instance?.document?.states || [];
        const state = states.find((entry) => entry.id === instance.currentStateId);
        const fromState = states.find((entry) => entry.id === instance.blend?.fromState?.id);
        const duration = state ? Math.max(0.001, Number(this.engine.preloader.getAsset(state._runtimeActionPath)?.duration) || 1) : 1;
        const elapsed = Number(instance?.elapsed) || 0;
        return {
            state: state?.name || '', fromState: fromState?.name || '',
            normalizedTime: state ? (state.loop !== false ? (elapsed % duration) / duration : Math.min(1, elapsed / duration)) : 0,
            isBlending: !!instance?.blend,
            speed: state ? this.stateSpeed(instance, state) : 0
        };
    }

    hasEvent(object, kind, name = '') {
        const value = this.instances.get(object)?.events?.[kind] || '';
        return !!value && (!name || value === String(name));
    }

    stateSpeed(instance, state) {
        const override = instance?.speedOverrides?.get(state.id);
        const configured = Number(state.speed);
        return override === undefined ? Math.max(0, Number.isFinite(configured) ? configured : 1) : override;
    }

    setSpeed(object, stateOrSpeed, speed) {
        const instance = this.instances.get(object);
        const states = instance?.document?.states || [];
        const name = speed === undefined ? '' : String(stateOrSpeed || '');
        const value = Number(speed === undefined ? stateOrSpeed : speed);
        if (!Number.isFinite(value) || value < 0) return false;
        const state = name ? states.find((entry) => entry.name === name)
            : states.find((entry) => entry.id === instance?.currentStateId);
        if (!state) return false;
        instance.speedOverrides.set(state.id, value);
        return true;
    }

    stopActions(object, instance) {
        object._animatorRootMotionWeights = null;
        for (const state of instance?.document?.states || []) {
            if (state._runtimeActionPath) object.stopAction?.(state._runtimeActionPath, 0);
        }
    }

    async prepareAll(objects) {
        const paths = new Set((objects || []).map((object) => assetPath(this.engine, object?.animatorPath, '.anmtr'))
            .filter(Boolean));
        for (const path of paths) this.engine.preloader.invalidateAsset?.(path, { clearPending: true });
        await Promise.all((objects || []).filter((object) => object?.animatorPath)
            .map((object) => this.prepare(object)));
    }

    async prepare(object) {
        const path = assetPath(this.engine, object?.animatorPath, '.anmtr');
        if (!path) return null;
        const existing = this.instances.get(object);
        if (existing?.path === path) return existing.promise || existing;
        if (existing) this.stopActions(object, existing);
        const instance = { path, document: null, currentStateId: null, elapsed: 0, blend: null,
            pendingOffset: null, speedOverrides: new Map(), events: {} };
        this.instances.set(object, instance);
        instance.promise = (async () => {
            const document = await this.engine.preloader.loadAsset(
                `/fs/read?path=${encodeURIComponent(path)}`, path, (response) => response.json()
            );
            if (!document || document.assetType !== 'edge-animator' || document.version !== 1) {
                console.warn(`[Animator] Could not load ${path}.`);
                return null;
            }
            instance.document = document;
            await Promise.all((document.states || []).map(async (state) => {
                const actionPath = assetPath(this.engine, state.actionPath, '.action');
                state._runtimeActionPath = actionPath;
                if (!actionPath) return;
                const clip = await this.engine.preloader.loadAsset(
                    `/fs/read?path=${encodeURIComponent(actionPath)}`, actionPath,
                    async (response) => {
                        const json = await response.json();
                        return applyActionCurveHandlesToClip(this.three, this.three.AnimationClip.parse(json), json);
                    }
                );
                if (!clip) {
                    console.warn(`[Animator] Could not load Action ${actionPath}.`);
                    state._runtimeActionPath = '';
                }
            }));
            if (this.instances.get(object) !== instance) return null;
            for (const state of document.states || []) {
                const clip = this.engine.preloader.getAsset(state._runtimeActionPath);
                if (clip) object.primeAnimatorAction?.(state._runtimeActionPath, clip);
            }
            this.stopActions(object, instance);
            return instance;
        })();
        const result = await instance.promise;
        instance.promise = null;
        return result;
    }

    update(object, deltaTime) {
        if (object?._isMeshLoading) return;
        const path = assetPath(this.engine, object?.animatorPath, '.anmtr');
        if (!path) {
            object._animatorRootMotionWeights = null;
            const previous = this.instances.get(object);
            if (previous) this.stopActions(object, previous);
            this.instances.delete(object);
            return;
        }
        const instance = this.instances.get(object);
        if (!instance || instance.path !== path) {
            void this.prepare(object);
            return;
        }
        const document = instance.document;
        if (!document) return;
        const states = document.states || [];
        instance.events = {};
        let state = states.find((entry) => entry.id === instance.currentStateId);
        if (!state) {
            state = states.find((entry) => entry.id === document.defaultStateId);
            if (!state) return;
            instance.currentStateId = state.id;
            instance.elapsed = 0;
            instance.blend = null;
            instance.events.started = state.name;
        }

        const frameDelta = Math.max(0, Number(deltaTime) || 0);
        if (instance.blend) {
            instance.blend.elapsed = Math.min(instance.blend.duration, instance.blend.elapsed + frameDelta);
            if (instance.blend.elapsed >= instance.blend.duration) {
                if (instance.blend.fromPath) object.stopAction?.(instance.blend.fromPath, 0);
                instance.blend = null;
                instance.events.blendFinished = true;
            }
        }

        const action = object.actions?.[state._runtimeActionPath];
        const duration = Math.max(0.001, Number(action?.getClip?.()?.duration)
            || Number(this.engine.preloader.getAsset(state._runtimeActionPath)?.duration) || 1);
        const normalizedTime = instance.elapsed / duration;
        const globalVariables = this.engine._getCurrentGlobalLogicVariables?.() || [];
        const transition = instance.blend ? null
            : chooseAnimatorTransition(document, state.id, normalizedTime, object.vars, globalVariables);
        if (transition) {
            const nextState = states.find((entry) => entry.id === transition.to);
            if (nextState) {
                const blendDuration = Math.max(0, Number(transition.duration) || 0)
                    * (transition.durationUnit === 'normalized' ? duration : 1);
                if (!blendDuration && state._runtimeActionPath) object.stopAction?.(state._runtimeActionPath, 0);
                else if (blendDuration && state._runtimeActionPath && !nextState._runtimeActionPath) {
                    object.stopAction?.(state._runtimeActionPath, blendDuration);
                }
                instance.currentStateId = nextState.id;
                instance.events.started = nextState.name;
                instance.elapsed = Math.max(0, Number(transition.offset) || 0)
                    * (Number(this.engine.preloader.getAsset(nextState._runtimeActionPath)?.duration) || 1);
                instance.blend = blendDuration && nextState._runtimeActionPath
                    && state._runtimeActionPath !== nextState._runtimeActionPath
                    ? { fromPath: state._runtimeActionPath, fromState: state, duration: blendDuration,
                        elapsed: 0, curve: transition.blendCurve }
                    : null;
                instance.pendingOffset = instance.elapsed;
                state = nextState;
            }
        }

        let influence = 1;
        const rootMotionWeights = new Map();
        if (instance.blend) {
            const blend = instance.blend;
            const linear = blend.elapsed / blend.duration;
            influence = blend.curve === 'linear' ? linear : linear * linear * (3 - 2 * linear);
            if (blend.fromPath) {
                rootMotionWeights.set(blend.fromPath, 1 - influence);
                void object.playAction(blend.fromPath, this.stateSpeed(instance, blend.fromState), blend.fromState.loop,
                    'Smooth', 0, 0, 1 - influence, 'Overlay');
            }
        }
        if (state._runtimeActionPath) {
            const actionPath = state._runtimeActionPath;
            rootMotionWeights.set(actionPath, influence);
            const playback = object.playAction(actionPath, this.stateSpeed(instance, state), state.loop, 'Smooth',
                0, 0, influence, 'Replace');
            if (instance.pendingOffset !== null) {
                const offset = instance.pendingOffset;
                instance.pendingOffset = null;
                const setOffset = (startedAction) => {
                    if (!startedAction || instance.currentStateId !== state.id) return;
                    startedAction.time = offset;
                    startedAction._edgeRootMotionInitialTime = offset;
                };
                setOffset(object.actions?.[actionPath]);
                Promise.resolve(playback).then((startedAction) => {
                    if (!object.actions?.[actionPath]) setOffset(startedAction);
                });
            }
        }
        object._animatorRootMotionWeights = rootMotionWeights;
        const previousElapsed = instance.elapsed;
        instance.elapsed += frameDelta * this.stateSpeed(instance, state);
        const stateDuration = Math.max(0.001, Number(this.engine.preloader.getAsset(state._runtimeActionPath)?.duration) || 1);
        if (state.loop === false && previousElapsed < stateDuration && instance.elapsed >= stateDuration) {
            instance.events.finished = state.name;
        } else if (state.loop !== false && Math.floor(instance.elapsed / stateDuration) > Math.floor(previousElapsed / stateDuration)) {
            instance.events.looped = state.name;
        }
    }
}
