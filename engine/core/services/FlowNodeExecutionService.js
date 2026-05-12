export class FlowNodeExecutionService {
    constructor(engine) {
        this.engine = engine;
    }

    _ensureNodeData(node) {
        if (!node.data) node.data = {};
        return node.data;
    }

    _getActiveStateId(runtime) {
        return typeof runtime.getActiveStateId === 'function'
            ? runtime.getActiveStateId()
            : null;
    }

    _handleBranch(node, runtime) {
        const condition = runtime.resolveData(node, 'condition');
        runtime.followExec(condition ? 'true' : 'false');
        return { handled: true, stop: true };
    }

    _handleWait(node, runtime) {
        const timeMs = runtime.resolveData(node, 'time') || 0;
        const interval = runtime.resolveData(node, 'repeat');
        const holdTrigger = !!runtime.resolveData(node, 'holdTrigger');
        const once = runtime.resolveData(node, 'once');
        const gameObject = runtime.gameObject || null;
        if (!gameObject) return { handled: true, stop: true };

        if (!gameObject._EDGE_timers) gameObject._EDGE_timers = new Map();
        let timerData = gameObject._EDGE_timers.get(node.id);
        const activeState = this._getActiveStateId(runtime);

        if (!timerData || timerData.stateId !== activeState) {
            timerData = { acc: 0, hasTriggered: false, holdRunning: false, holdTrigger: false, holdOutputPendingClear: false, stateId: activeState };
            gameObject._EDGE_timers.set(node.id, timerData);
        }

        const data = this._ensureNodeData(node);
        if (timerData.holdOutputPendingClear) {
            data.output = false;
            timerData.holdOutputPendingClear = false;
        }

        if (holdTrigger) {
            timerData.holdTrigger = true;
            const onceLocked = !!once && !!timerData.hasTriggered;
            if (!onceLocked && !timerData.holdRunning) {
                timerData.acc = 0;
                timerData.holdRunning = true;
                if (!once) timerData.hasTriggered = false;
            }
            data.output = false;
            return { handled: true, stop: true };
        }

        timerData.holdTrigger = false;
        timerData.holdRunning = false;

        const dt = (this.engine && this.engine.time) ? ((Number(this.engine.time.deltaTime) || 0) * 1000) : 0;
        timerData.acc += dt;

        let shouldTrigger = false;
        let outputVal = false;

        if (timerData.acc >= timeMs) {
            if (interval) {
                shouldTrigger = true;
                outputVal = true;
                timerData.acc = timeMs > 0 ? (timerData.acc % timeMs) : 0;
            } else if (once) {
                if (!timerData.hasTriggered) {
                    shouldTrigger = true;
                    outputVal = true;
                    timerData.hasTriggered = true;
                }
            } else {
                shouldTrigger = true;
                outputVal = true;
            }
        }

        data.output = outputVal;

        if (shouldTrigger && !runtime.skipFollow) {
            runtime.followExec('execOut');
        }
        return { handled: true, stop: true };
    }

    _handleDoOnce(node, runtime) {
        const state = runtime.getRuntimeFlowState(node);
        if (runtime.triggeredPort === 'reset') {
            state.done = false;
            return { handled: true, stop: true };
        }

        const startClosed = !!runtime.resolveData(node, 'startClosed');
        if (state.done === undefined) state.done = !!startClosed;

        if (!state.done) {
            state.done = true;
            runtime.followExec('execOut');
        }
        return { handled: true, stop: true };
    }

    _handleGate(node, runtime) {
        const state = runtime.getRuntimeFlowState(node);
        const startClosed = !!runtime.resolveData(node, 'startClosed');
        if (state.isOpen === undefined) state.isOpen = !startClosed;

        if (runtime.triggeredPort === 'open') {
            state.isOpen = true;
            return { handled: true, stop: true };
        }
        if (runtime.triggeredPort === 'close') {
            state.isOpen = false;
            return { handled: true, stop: true };
        }
        if (runtime.triggeredPort === 'toggle') {
            state.isOpen = !state.isOpen;
            return { handled: true, stop: true };
        }

        if (state.isOpen) runtime.followExec('exit');
        return { handled: true, stop: true };
    }

    _handleFlipFlop(node, runtime) {
        const state = runtime.getRuntimeFlowState(node);
        const startWithB = !!runtime.resolveData(node, 'startWithB');
        if (state.nextIsA === undefined) state.nextIsA = !startWithB;

        if (runtime.triggeredPort === 'reset') {
            state.nextIsA = !startWithB;
            const data = this._ensureNodeData(node);
            data.isA = !!state.nextIsA;
            return { handled: true, stop: true };
        }

        const useA = !!state.nextIsA;
        const data = this._ensureNodeData(node);
        data.isA = useA;
        state.nextIsA = !useA;
        runtime.followExec(useA ? 'a' : 'b');
        return { handled: true, stop: true };
    }

    _handleTimeGate(node, runtime) {
        const gameObject = runtime.gameObject || null;
        if (!gameObject) return { handled: true, stop: true };

        if (!gameObject._EDGE_timers) gameObject._EDGE_timers = new Map();
        let timerData = gameObject._EDGE_timers.get(node.id);
        const activeState = this._getActiveStateId(runtime);

        if (!timerData || timerData.stateId !== activeState) {
            timerData = { acc: 0, stateId: activeState };
            gameObject._EDGE_timers.set(node.id, timerData);
        }

        const dtMs = (this.engine && this.engine.time)
            ? ((Number(this.engine.time.deltaTime) || 0) * 1000)
            : 0;
        timerData.acc += Math.max(0, dtMs);
        const elapsedMs = Number(timerData.acc) || 0;

        const startRaw = Number(runtime.resolveData(node, 'start'));
        const endRaw = Number(runtime.resolveData(node, 'end'));
        const startMs = Number.isFinite(startRaw) ? Math.max(0, startRaw) : 0;
        const endMs = Number.isFinite(endRaw) ? Math.max(0, endRaw) : startMs;
        const gateStart = startMs;
        const gateEnd = Math.max(gateStart, endMs);

        const outputVal = elapsedMs >= gateStart && elapsedMs <= gateEnd;

        const data = this._ensureNodeData(node);
        data.output = outputVal;

        if (!runtime.skipFollow) runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleAndFlow(node, runtime) {
        if (runtime.triggeredPort === 'execA' || runtime.triggeredPort === 'execB') {
            const state = runtime.getRuntimeFlowState(node);
            const currentFrame = Number(runtime.getCurrentFrame()) || 0;
            if (!state.andPulseFrames || typeof state.andPulseFrames !== 'object') {
                state.andPulseFrames = {};
            }
            state.andPulseFrames[runtime.triggeredPort] = currentFrame;
            const bothTriggered =
                state.andPulseFrames.execA === currentFrame &&
                state.andPulseFrames.execB === currentFrame;
            if (bothTriggered && state.andPulseFrameId !== currentFrame) {
                state.andPulseFrameId = currentFrame;
                if (!runtime.skipFollow) runtime.followExec('execOut');
            }
            return { handled: true, stop: true };
        }
        return { handled: true, stop: true };
    }

    _handleOrFlow(runtime) {
        if (runtime.triggeredPort === 'execA' || runtime.triggeredPort === 'execB') {
            if (!runtime.skipFollow) runtime.followExec('execOut');
            return { handled: true, stop: true };
        }
        return { handled: true, stop: true };
    }

    _handleNotFlow(runtime) {
        if (runtime.triggeredPort === 'execIn') {
            if (!runtime.skipFollow) runtime.followExec('execOut');
            return { handled: true, stop: true };
        }
        return { handled: true, stop: true };
    }

    _handleSequence(node, runtime) {
        const n = node.data ? (node.data._dynamicPortCount || 2) : 2;
        for (let i = 0; i < n; i++) {
            runtime.followExec(`dyn_${i}`);
        }
        return { handled: true, stop: true };
    }

    _handleForEach(node, runtime) {
        const useRange = !!runtime.resolveData(node, 'useRange');
        const data = this._ensureNodeData(node);

        if (useRange) {
            const start = parseInt(runtime.resolveData(node, 'start'), 10) || 0;
            const end = parseInt(runtime.resolveData(node, 'end'), 10) || 0;
            let step = parseInt(runtime.resolveData(node, 'step'), 10);
            if (!Number.isFinite(step) || step === 0) step = 1;

            let guard = 0;
            const maxIterations = 100000;
            if (step > 0) {
                for (let value = start; value < end && guard < maxIterations; value += step) {
                    data.index = guard;
                    data.item = value;
                    runtime.followExec('loop');
                    guard++;
                }
            } else {
                for (let value = start; value > end && guard < maxIterations; value += step) {
                    data.index = guard;
                    data.item = value;
                    runtime.followExec('loop');
                    guard++;
                }
            }
        } else {
            const source = runtime.resolveData(node, 'list');
            let items = [];
            if (Array.isArray(source)) {
                items = source;
            } else if (source && typeof source !== 'string' && typeof source[Symbol.iterator] === 'function') {
                items = Array.from(source);
            }

            for (let i = 0; i < items.length; i++) {
                data.index = i;
                data.item = items[i];
                runtime.followExec('loop');
            }
        }

        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    handleNode(node, runtime = {}) {
        if (!node || !node.type) return { handled: false, stop: false };

        if (node.type === 'EDGE-branch') return this._handleBranch(node, runtime);
        if (node.type === 'EDGE-wait') return this._handleWait(node, runtime);
        if (node.type === 'EDGE-do-once') return this._handleDoOnce(node, runtime);
        if (node.type === 'EDGE-gate') return this._handleGate(node, runtime);
        if (node.type === 'EDGE-time-gate') return this._handleTimeGate(node, runtime);
        if (node.type === 'EDGE-flip-flop') return this._handleFlipFlop(node, runtime);
        if (node.type === 'EDGE-and-flow') return this._handleAndFlow(node, runtime);
        if (node.type === 'EDGE-or-flow') return this._handleOrFlow(runtime);
        if (node.type === 'EDGE-not-flow') return this._handleNotFlow(runtime);
        if (node.type === 'EDGE-sequence') return this._handleSequence(node, runtime);
        if (node.type === 'EDGE-for-each') return this._handleForEach(node, runtime);

        return { handled: false, stop: false };
    }
}
