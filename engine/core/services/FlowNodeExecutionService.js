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
            timerData = { acc: 0, readyAt: 0, hasTriggered: false, intervalStarted: false, holdRunning: false, holdTrigger: false, holdOutputPendingClear: false, stateId: activeState };
            gameObject._EDGE_timers.set(node.id, timerData);
        }

        const data = this._ensureNodeData(node);
        if (timerData.holdOutputPendingClear) {
            data.output = false;
            timerData.holdOutputPendingClear = false;
        }
        if (!interval) timerData.intervalStarted = false;

        if (holdTrigger) {
            timerData.holdTrigger = true;
            const onceLocked = !!once && !!timerData.hasTriggered;
            if (interval && !timerData.intervalStarted) {
                timerData.intervalStarted = true;
                timerData.acc = 0;
                timerData.holdRunning = !onceLocked && !once;
                if (!onceLocked) {
                    if (once) timerData.hasTriggered = true;
                    data.output = true;
                    timerData.holdOutputPendingClear = true;
                    if (!runtime.skipFollow) runtime.followExec('execOut');
                    return { handled: true, stop: true };
                }
            }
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

        if (interval) {
            const elapsedSeconds = Number(this.engine?.time?.elapsedTime);
            const nowMs = Number.isFinite(elapsedSeconds) ? elapsedSeconds * 1000 : performance.now();
            const durationMs = Math.max(0, Number(timeMs) || 0);
            const shouldTrigger = (!timerData.intervalStarted || nowMs >= timerData.readyAt)
                && (!once || !timerData.hasTriggered);
            timerData.intervalStarted = true;
            if (shouldTrigger) {
                timerData.readyAt = nowMs + durationMs;
                if (once) timerData.hasTriggered = true;
            }
            data.output = shouldTrigger;
            if (shouldTrigger && !runtime.skipFollow) runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        const dt = (this.engine && this.engine.time) ? ((Number(this.engine.time.deltaTime) || 0) * 1000) : 0;

        let shouldTrigger = false;
        let outputVal = false;

        timerData.acc += dt;

        if (!shouldTrigger && timerData.acc >= timeMs) {
            if (once) {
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
            delete state.lastSeenFrame;
            return { handled: true, stop: true };
        }

        const startClosed = !!runtime.resolveData(node, 'startClosed');
        const currentFrameValue = Number(runtime.getCurrentFrame());
        const currentFrame = Number.isSafeInteger(currentFrameValue) && currentFrameValue >= 0
            ? currentFrameValue
            : 0;
        const previousFrameValue = Number(state.lastSeenFrame);
        const previousFrame = Number.isSafeInteger(previousFrameValue)
            ? previousFrameValue
            : null;
        const isFirstPulse = previousFrame === null;
        const pulseContinues = previousFrame === currentFrame || previousFrame === currentFrame - 1;

        state.lastSeenFrame = currentFrame;
        if (!pulseContinues && !(isFirstPulse && startClosed)) {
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
            const latchFrames = 1;
            if (!state.andPulseFrames || typeof state.andPulseFrames !== 'object') {
                state.andPulseFrames = {};
            }
            state.andPulseFrames[runtime.triggeredPort] = currentFrame;
            const bothTriggered =
                currentFrame - Number(state.andPulseFrames.execA) <= latchFrames &&
                currentFrame - Number(state.andPulseFrames.execB) <= latchFrames;
            if (bothTriggered && state.andPulseFrameId !== currentFrame) {
                state.andPulseFrameId = currentFrame;
                state.andPulseFrames.execA = Number.NEGATIVE_INFINITY;
                state.andPulseFrames.execB = Number.NEGATIVE_INFINITY;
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

    _resolveOptionalTarget(node, runtime) {
        const targetValue = runtime.resolveData(node, 'target');
        if (typeof runtime.resolveTargetFromInput === 'function') {
            return runtime.resolveTargetFromInput(node, 'target', targetValue, true);
        }
        return targetValue || runtime.gameObject || null;
    }

    _handleRunLogic(node, runtime) {
        const data = this._ensureNodeData(node);
        const logicPath = runtime.resolveData(node, 'logicPath');
        const target = this._resolveOptionalTarget(node, runtime);
        const success = typeof runtime.runLogicAsset === 'function'
            ? runtime.runLogicAsset(node, logicPath, target)
            : false;
        data.success = !!success;
        data.output = data.success;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleRunScript(node, runtime) {
        const data = this._ensureNodeData(node);
        const scriptPath = runtime.resolveData(node, 'scriptPath');
        const methodName = runtime.resolveData(node, 'methodName') || 'start';
        const target = this._resolveOptionalTarget(node, runtime);
        const success = typeof runtime.runScriptAsset === 'function'
            ? runtime.runScriptAsset(node, scriptPath, methodName, target)
            : false;
        data.success = !!success;
        data.output = data.success;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _toArrayReference(value) {
        return Array.isArray(value) ? value : null;
    }

    _toDictionaryReference(value) {
        if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
        return value;
    }

    _toDictionaryKey(rawKey) {
        if (rawKey === null || rawKey === undefined) return '';
        return String(rawKey);
    }

    _isEqualValue(a, b, runtime) {
        const aNum = runtime.toComparableNumber(a);
        const bNum = runtime.toComparableNumber(b);
        if (aNum !== null && bNum !== null) return aNum === bNum;
        return runtime.toComparableString(a) === runtime.toComparableString(b);
    }

    _findArrayDictionaryEntryByKey(array, key, value, runtime) {
        if (!Array.isArray(array) || !key) return { item: undefined, index: -1, found: false };
        for (let index = 0; index < array.length; index += 1) {
            const item = array[index];
            const dict = this._toDictionaryReference(item);
            if (!dict || !Object.prototype.hasOwnProperty.call(dict, key)) continue;
            if (this._isEqualValue(dict[key], value, runtime)) {
                return { item, index, found: true };
            }
        }
        return { item: undefined, index: -1, found: false };
    }

    _handleArraySet(node, runtime) {
        const data = this._ensureNodeData(node);
        const list = this._toArrayReference(runtime.resolveData(node, 'array'));
        const rawIndex = Math.trunc(Number(runtime.resolveData(node, 'index')) || 0);
        const value = runtime.resolveData(node, 'value');
        const previousValue = list && rawIndex >= 0 ? list[rawIndex] : undefined;
        if (list && rawIndex >= 0) {
            list[rawIndex] = value;
            data.arrayOut = list;
            if (typeof runtime.notifyVariableMutationForValue === 'function') {
                runtime.notifyVariableMutationForValue(list, {
                    changeType: 'update',
                    index: rawIndex,
                    path: [rawIndex],
                    previousValue
                });
            }
        } else {
            data.arrayOut = list || [];
        }
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleArrayPush(node, runtime) {
        const data = this._ensureNodeData(node);
        const list = this._toArrayReference(runtime.resolveData(node, 'array'));
        const value = runtime.resolveData(node, 'value');
        if (list) {
            const index = list.length;
            list.push(value);
            data.arrayOut = list;
            data.length = list.length;
            if (typeof runtime.notifyVariableMutationForValue === 'function') {
                runtime.notifyVariableMutationForValue(list, {
                    changeType: 'add',
                    index,
                    path: [index]
                });
            }
        } else {
            data.arrayOut = [];
            data.length = 0;
        }
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleArrayPop(node, runtime) {
        const data = this._ensureNodeData(node);
        const list = this._toArrayReference(runtime.resolveData(node, 'array'));
        if (list && list.length > 0) {
            const index = list.length - 1;
            data.item = list.pop();
            data.arrayOut = list;
            data.length = list.length;
            if (typeof runtime.notifyVariableMutationForValue === 'function') {
                runtime.notifyVariableMutationForValue(list, {
                    changeType: 'remove',
                    index,
                    path: [index],
                    previousValue: data.item
                });
            }
        } else {
            data.item = undefined;
            data.arrayOut = list || [];
            data.length = list ? list.length : 0;
        }
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleArrayInsert(node, runtime) {
        const data = this._ensureNodeData(node);
        const list = this._toArrayReference(runtime.resolveData(node, 'array'));
        const rawIndex = Math.trunc(Number(runtime.resolveData(node, 'index')) || 0);
        const value = runtime.resolveData(node, 'value');
        if (list) {
            const index = Math.max(0, Math.min(list.length, rawIndex));
            list.splice(index, 0, value);
            data.arrayOut = list;
            data.length = list.length;
            if (typeof runtime.notifyVariableMutationForValue === 'function') {
                runtime.notifyVariableMutationForValue(list, {
                    changeType: 'add',
                    index,
                    path: [index]
                });
            }
        } else {
            data.arrayOut = [];
            data.length = 0;
        }
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleArrayUpsertByKey(node, runtime) {
        const data = this._ensureNodeData(node);
        const list = this._toArrayReference(runtime.resolveData(node, 'array'));
        const key = this._toDictionaryKey(runtime.resolveData(node, 'key'));
        const keyValue = runtime.resolveData(node, 'value');
        const itemValue = runtime.resolveData(node, 'item');
        const merge = !!runtime.resolveData(node, 'merge');

        if (!list || !key) {
            data.arrayOut = list || [];
            data.item = itemValue;
            data.index = -1;
            data.found = false;
            data.created = false;
            data.length = list ? list.length : 0;
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        const result = this._findArrayDictionaryEntryByKey(list, key, keyValue, runtime);
        if (result.found) {
            const previousValue = this._toDictionaryReference(result.item) ? { ...result.item } : result.item;
            if (merge && this._toDictionaryReference(result.item) && this._toDictionaryReference(itemValue)) {
                Object.assign(result.item, itemValue);
            } else if (itemValue !== undefined) {
                list[result.index] = itemValue;
                result.item = itemValue;
            }
            data.item = result.item;
            data.index = result.index;
            data.found = true;
            data.created = false;
            if (typeof runtime.notifyVariableMutationForValue === 'function') {
                runtime.notifyVariableMutationForValue(list, {
                    changeType: 'update',
                    index: result.index,
                    path: [result.index],
                    previousValue
                });
            }
        } else {
            const nextItem = itemValue !== undefined ? itemValue : { [key]: keyValue };
            list.push(nextItem);
            data.item = nextItem;
            data.index = list.length - 1;
            data.found = false;
            data.created = true;
            if (typeof runtime.notifyVariableMutationForValue === 'function') {
                runtime.notifyVariableMutationForValue(list, {
                    changeType: 'add',
                    index: data.index,
                    path: [data.index]
                });
            }
        }

        data.arrayOut = list;
        data.length = list.length;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleArrayRemoveAt(node, runtime) {
        const data = this._ensureNodeData(node);
        const list = this._toArrayReference(runtime.resolveData(node, 'array'));
        const rawIndex = Math.trunc(Number(runtime.resolveData(node, 'index')) || 0);
        if (list && rawIndex >= 0 && rawIndex < list.length) {
            const removed = list.splice(rawIndex, 1);
            data.item = removed.length > 0 ? removed[0] : undefined;
            data.success = removed.length > 0;
            data.arrayOut = list;
            data.length = list.length;
            if (data.success && typeof runtime.notifyVariableMutationForValue === 'function') {
                runtime.notifyVariableMutationForValue(list, {
                    changeType: 'remove',
                    index: rawIndex,
                    path: [rawIndex],
                    previousValue: data.item
                });
            }
        } else {
            data.item = undefined;
            data.success = false;
            data.arrayOut = list || [];
            data.length = list ? list.length : 0;
        }
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleArrayClear(node, runtime) {
        const data = this._ensureNodeData(node);
        const list = this._toArrayReference(runtime.resolveData(node, 'array'));
        if (list) {
            const previousValue = list.slice();
            list.length = 0;
            if (typeof runtime.notifyVariableMutationForValue === 'function') {
                runtime.notifyVariableMutationForValue(list, {
                    changeType: 'clear',
                    previousValue
                });
            }
        }
        data.arrayOut = list || [];
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleDictSet(node, runtime) {
        const data = this._ensureNodeData(node);
        const dict = this._toDictionaryReference(runtime.resolveData(node, 'dict'));
        const key = this._toDictionaryKey(runtime.resolveData(node, 'key'));
        const value = runtime.resolveData(node, 'value');
        if (dict && key) {
            const existed = Object.prototype.hasOwnProperty.call(dict, key);
            const previousValue = dict[key];
            dict[key] = value;
            data.dictOut = dict;
            data.valueOut = value;
            if (typeof runtime.notifyVariableMutationForValue === 'function') {
                runtime.notifyVariableMutationForValue(dict, {
                    changeType: existed ? 'update' : 'add',
                    key,
                    path: [key],
                    previousValue
                });
            }
        } else {
            data.dictOut = dict || {};
            data.valueOut = value;
        }
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleDictIncrement(node, runtime) {
        const data = this._ensureNodeData(node);
        const dict = this._toDictionaryReference(runtime.resolveData(node, 'dict'));
        const key = this._toDictionaryKey(runtime.resolveData(node, 'key'));
        const amountRaw = Number(runtime.resolveData(node, 'amount'));
        const amount = Number.isFinite(amountRaw) ? amountRaw : 1;
        if (dict && key) {
            const currentRaw = Number(dict[key]);
            const current = Number.isFinite(currentRaw) ? currentRaw : 0;
            const previousValue = dict[key];
            dict[key] = current + amount;
            data.dictOut = dict;
            data.value = dict[key];
            data.success = true;
            if (typeof runtime.notifyVariableMutationForValue === 'function') {
                runtime.notifyVariableMutationForValue(dict, {
                    changeType: 'update',
                    key,
                    path: [key],
                    previousValue
                });
            }
        } else {
            data.dictOut = dict || {};
            data.value = 0;
            data.success = false;
        }
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleDictRemove(node, runtime) {
        const data = this._ensureNodeData(node);
        const dict = this._toDictionaryReference(runtime.resolveData(node, 'dict'));
        const key = this._toDictionaryKey(runtime.resolveData(node, 'key'));
        let removedValue = undefined;
        let removed = false;
        if (dict && key && Object.prototype.hasOwnProperty.call(dict, key)) {
            removedValue = dict[key];
            delete dict[key];
            removed = true;
            if (typeof runtime.notifyVariableMutationForValue === 'function') {
                runtime.notifyVariableMutationForValue(dict, {
                    changeType: 'remove',
                    key,
                    path: [key],
                    previousValue: removedValue
                });
            }
        }
        data.dictOut = dict || {};
        data.value = removedValue;
        data.success = removed;
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleDictClear(node, runtime) {
        const data = this._ensureNodeData(node);
        const dict = this._toDictionaryReference(runtime.resolveData(node, 'dict'));
        if (dict) {
            const previousValue = { ...dict };
            Object.keys(dict).forEach((key) => {
                delete dict[key];
            });
            if (typeof runtime.notifyVariableMutationForValue === 'function') {
                runtime.notifyVariableMutationForValue(dict, {
                    changeType: 'clear',
                    previousValue
                });
            }
        }
        data.dictOut = dict || {};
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
        if (node.type === 'EDGE-run-logic') return this._handleRunLogic(node, runtime);
        if (node.type === 'EDGE-run-script') return this._handleRunScript(node, runtime);
        if (node.type === 'EDGE-array-set') return this._handleArraySet(node, runtime);
        if (node.type === 'EDGE-array-push') return this._handleArrayPush(node, runtime);
        if (node.type === 'EDGE-array-pop') return this._handleArrayPop(node, runtime);
        if (node.type === 'EDGE-array-insert') return this._handleArrayInsert(node, runtime);
        if (node.type === 'EDGE-array-upsert-by-key') return this._handleArrayUpsertByKey(node, runtime);
        if (node.type === 'EDGE-array-remove-at') return this._handleArrayRemoveAt(node, runtime);
        if (node.type === 'EDGE-array-clear') return this._handleArrayClear(node, runtime);
        if (node.type === 'EDGE-dict-set') return this._handleDictSet(node, runtime);
        if (node.type === 'EDGE-dict-increment') return this._handleDictIncrement(node, runtime);
        if (node.type === 'EDGE-dict-remove') return this._handleDictRemove(node, runtime);
        if (node.type === 'EDGE-dict-clear') return this._handleDictClear(node, runtime);

        return { handled: false, stop: false };
    }
}
