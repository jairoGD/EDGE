import { chooseAnimatorTransition } from './AnimatorConditions.js?v=2';

export const animatorStateSpeed = (runtime, state) => runtime.speedOverrides.get(state?.id)
    ?? Math.max(0, Number(state?.speed) || 0);

export function createAnimatorLayerState(layer, index = 0) {
    return { layer, currentStateId: null, elapsed: 0, blend: null,
        pendingOffset: null, speedOverrides: new Map(), events: {}, weight: layer.weight,
        requests: [], weightInitialized: false, isBase: index === 0 };
}

export function updateAnimatorLayer(runtime, parameters, objectVariables, globalVariables, delta, getClip) {
    const layer = runtime.layer;
    runtime.events = {};
    let state = layer.states.find((entry) => entry.id === runtime.currentStateId);
    if (!state) {
        state = layer.states.find((entry) => entry.id === layer.defaultStateId);
        if (!state) { runtime.requests = []; return; }
        runtime.currentStateId = state.id;
        runtime.elapsed = 0;
        runtime.pendingOffset = 0;
        runtime.events.started = state.name;
    }
    const durationOf = (entry) => Math.max(0.001, Number(getClip(entry?._runtimeActionPath)?.duration) || 1);
    if (runtime.blend) {
        runtime.blend.elapsed += delta;
        if (runtime.blend.elapsed >= runtime.blend.duration) {
            runtime.blend = null;
            runtime.events.blendFinished = true;
        }
    }
    const transition = runtime.blend ? null : chooseAnimatorTransition(
        { parameters, transitions: layer.transitions }, state.id, runtime.elapsed / durationOf(state), objectVariables, globalVariables
    );
    if (transition) {
        const next = layer.states.find((entry) => entry.id === transition.to);
        if (next) {
            const duration = transition.duration * (transition.durationUnit === 'normalized' ? durationOf(state) : 1);
            // Base uses GameObject's action mixer, which owns one action per clip path.
            const sameBaseAction = runtime.isBase && state._runtimeActionPath === next._runtimeActionPath;
            runtime.blend = duration > 0 && !sameBaseAction ? { fromState: state, fromElapsed: runtime.elapsed,
                duration, elapsed: 0, curve: transition.blendCurve, transitionId: transition.id } : null;
            runtime.currentStateId = next.id;
            runtime.elapsed = transition.offset * durationOf(next);
            runtime.pendingOffset = runtime.elapsed;
            runtime.events.started = next.name;
            state = next;
        }
    }
    const blend = runtime.blend;
    const linear = blend ? Math.min(1, blend.elapsed / blend.duration) : 1;
    const influence = blend?.curve === 'linear' ? linear : linear * linear * (3 - 2 * linear);
    runtime.requests = [];
    if (blend?.fromState._runtimeActionPath) {
        blend.fromElapsed += delta * animatorStateSpeed(runtime, blend.fromState);
        runtime.requests.push({ state: blend.fromState, time: blend.fromElapsed, weight: 1 - influence });
    }
    const previous = runtime.elapsed;
    runtime.elapsed += delta * animatorStateSpeed(runtime, state);
    if (state._runtimeActionPath) runtime.requests.push({ state, time: runtime.elapsed, weight: influence });
    const duration = durationOf(state);
    if (state._runtimeActionPath) {
        if (state.loop === false && previous < duration && runtime.elapsed >= duration) runtime.events.finished = state.name;
        else if (state.loop !== false && Math.floor(runtime.elapsed / duration) > Math.floor(previous / duration)) runtime.events.looped = state.name;
    }

    const parameter = parameters.find((entry) => entry.id === layer.weightParameterId);
    const variable = parameter && (parameter.scope === 'global' ? globalVariables : objectVariables)
        ?.find((entry) => entry.name === parameter.name);
    const target = Math.min(1, Math.max(0, Number(layer.weightParameterId ? variable?.value ?? 0 : layer.weight) || 0));
    if (!runtime.weightInitialized) { runtime.weight = target; runtime.weightInitialized = true; }
    else runtime.weight += (target - runtime.weight) * (layer.smoothTime > 0 ? 1 - Math.exp(-delta / layer.smoothTime) : 1);
}
