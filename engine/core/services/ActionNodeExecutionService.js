export class ActionNodeExecutionService {
    constructor(engine) {
        this.engine = engine;
    }

    _warnMissingAction(runtime, node, warningKey, target, actionName) {
        runtime.emitLogicDiagnostic('warn', warningKey, {
            objectName: target && target.name ? target.name : '[unnamed]'
        }, {
            nodeLabel: runtime.describeNode(node)
        });
    }

    _resolvePlayActionMode(modeValue) {
        const normalizedMode = String(modeValue || '').trim().toLowerCase();
        if (normalizedMode === 'overlay') return 'Overlay';
        if (normalizedMode === 'additive') return 'Additive';
        return 'Replace';
    }

    _resolvePlayActionInterruptMode(modeValue) {
        if (typeof modeValue === 'boolean') {
            return modeValue ? 'Instant' : 'Smooth';
        }
        const normalizedMode = String(modeValue || '').trim().toLowerCase();
        if (normalizedMode === 'true' || normalizedMode === '1' || normalizedMode === 'instant') return 'Instant';
        return 'Smooth';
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

    _buildPlayActionLatchKey(target, actionName, loopEnabled = false) {
        const targetKey = target && target.uuid ? String(target.uuid) : '';
        const actionKey = String(actionName == null ? '' : actionName).trim().toLowerCase();
        return `${targetKey}::${actionKey}::${loopEnabled ? 'loop' : 'once'}`;
    }

    _ensurePlayActionNodeData(node) {
        if (!node || typeof node !== 'object') return {};
        if (!node.data || typeof node.data !== 'object') node.data = {};
        return node.data;
    }

    _shouldExecutePlayAction(node, target, actionName, loopEnabled, executionFrame) {
        const data = this._ensurePlayActionNodeData(node);
        const frame = Number(executionFrame) || 0;
        const previousFrame = Number(data._EDGEPlayActionOneShotLastFrame) || 0;

        // Re-arm one-shot only when this node stopped receiving pulses for at least one frame.
        if (frame > 0 && previousFrame > 0 && frame > (previousFrame + 1)) {
            data._EDGEPlayActionOneShotConsumed = false;
            data._EDGEPlayActionOneShotKey = '';
        }
        if (frame > 0) data._EDGEPlayActionOneShotLastFrame = frame;

        const latchKey = this._buildPlayActionLatchKey(target, actionName, loopEnabled);
        const previousKey = String(data._EDGEPlayActionOneShotKey || '');
        if (latchKey !== previousKey) {
            data._EDGEPlayActionOneShotKey = latchKey;
            data._EDGEPlayActionOneShotConsumed = false;
        }

        if (loopEnabled) {
            data._EDGEPlayActionOneShotConsumed = false;
            return true;
        }

        if (data._EDGEPlayActionOneShotConsumed) return false;
        data._EDGEPlayActionOneShotConsumed = true;
        return true;
    }

    _handlePlayAction(node, runtime) {
        const targetName = runtime.resolveData(node, 'targetName');
        const actionName = runtime.resolveData(node, 'actionName');
        const speed = runtime.resolveData(node, 'speed');
        const loop = runtime.resolveData(node, 'loop');
        const blendIn = runtime.resolveData(node, 'blendIn');
        const blendOut = runtime.resolveData(node, 'blendOut');
        const influence = runtime.resolveData(node, 'influence');
        const mode = runtime.resolveData(node, 'mode');
        const interruptMode = runtime.resolveData(node, 'interruptMode');
        const finalMode = this._resolvePlayActionMode(mode);
        const finalInterruptMode = this._resolvePlayActionInterruptMode(interruptMode);
        const target = runtime.resolveTargetFromInput(node, 'targetName', targetName, true);
        const nodeData = this._ensurePlayActionNodeData(node);
        const loopEnabled = this._coerceBoolean(loop, true);
        const shouldExecute = this._shouldExecutePlayAction(
            node,
            target,
            actionName,
            loopEnabled,
            runtime.executionFrame
        );

        if (shouldExecute && !loopEnabled) {
            const nextRunVersion = (Number(nodeData._EDGEPlayActionRunVersion) || 0) + 1;
            nodeData._EDGEPlayActionRunVersion = nextRunVersion;
            nodeData._EDGEPlayActionAwaitingStart = true;
            nodeData._EDGEPlayActionStartGuardInitialized = false;
            nodeData._EDGEPlayActionStartGuardNeedsDeparture = false;
            nodeData._EDGEPlayActionStartGuardBaselineFrame = NaN;
            nodeData._EDGEPlayActionStartGuardBaselineTime = NaN;
            const finishedRunVersion = Number(nodeData._EDGEPlayActionFinishedRunVersion) || 0;
            if (finishedRunVersion >= nextRunVersion) {
                nodeData._EDGEPlayActionFinishedRunVersion = nextRunVersion - 1;
            }
        }

        if (!runtime.skipFollow && shouldExecute && target && this.engine && this.engine.logic) {
            target.playAction(actionName, speed, loopEnabled, finalInterruptMode, blendIn, blendOut, influence, finalMode);
        }

        runtime.updatePlayActionNodeOutputs(node, target, actionName, runtime.executionSerial);
        if (!runtime.skipFollow) runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleStopAction(node, runtime) {
        const targetName = runtime.resolveData(node, 'targetName');
        const actionName = runtime.resolveData(node, 'actionName');
        const fadeTime = Math.max(0, Number(runtime.resolveData(node, 'fadeTime')) || 0);
        const target = runtime.resolveTargetFromInput(node, 'targetName', targetName, true);

        if (target && typeof target.stopAction === 'function') {
            const stopped = target.stopAction(actionName, fadeTime);
            if (!stopped && String(actionName || '').trim()) {
                this._warnMissingAction(runtime, node, 'logic.stopAction.missingAction', target, actionName);
            }
        }

        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetActionSpeed(node, runtime) {
        const targetName = runtime.resolveData(node, 'targetName');
        const actionName = runtime.resolveData(node, 'actionName');
        const speed = Number(runtime.resolveData(node, 'speed'));
        const target = runtime.resolveTargetFromInput(node, 'targetName', targetName, true);

        if (target && typeof target.setActionSpeed === 'function') {
            const applied = target.setActionSpeed(actionName, Number.isFinite(speed) ? speed : 1.0);
            if (!applied && String(actionName || '').trim()) {
                this._warnMissingAction(runtime, node, 'logic.setActionSpeed.missingAction', target, actionName);
            }
        }

        runtime.updatePlayActionNodeOutputs(node, target, actionName, runtime.executionSerial);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleGetAnimatorState(node, runtime) {
        const targetName = runtime.resolveData(node, 'targetName');
        const target = runtime.resolveTargetFromInput(node, 'targetName', targetName, true);
        const animator = target?.animator;
        const filter = String(runtime.resolveData(node, 'stateName') || '').trim();
        if (!node.data) node.data = {};
        Object.assign(node.data, {
            state: animator?.state || '', fromState: animator?.fromState || '',
            normalizedTime: animator?.normalizedTime || 0,
            isBlending: animator?.isBlending === true,
            speed: animator?.speed || 0,
            justStarted: animator?.justStarted(filter) || false,
            justFinished: animator?.justFinished(filter) || false,
            justLooped: animator?.justLooped(filter) || false,
            blendFinished: animator?.justFinishedBlend() || false
        });
        return { handled: true, stop: true };
    }

    _handleSetAnimatorSpeed(node, runtime) {
        const targetName = runtime.resolveData(node, 'targetName');
        const target = runtime.resolveTargetFromInput(node, 'targetName', targetName, true);
        const stateName = String(runtime.resolveData(node, 'stateName') || '').trim();
        const speed = Number(runtime.resolveData(node, 'speed'));
        if (Number.isFinite(speed) && target?.animator) {
            if (stateName) target.animator.setSpeed(stateName, speed);
            else target.animator.setSpeed(speed);
        }
        if (!runtime.skipFollow) runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetActionLoop(node, runtime) {
        const targetName = runtime.resolveData(node, 'targetName');
        const actionName = runtime.resolveData(node, 'actionName');
        const loop = this._coerceBoolean(runtime.resolveData(node, 'loop'), true);
        const target = runtime.resolveTargetFromInput(node, 'targetName', targetName, true);

        if (target && typeof target.setActionLoop === 'function') {
            const applied = target.setActionLoop(actionName, loop);
            if (!applied && String(actionName || '').trim()) {
                this._warnMissingAction(runtime, node, 'logic.setActionLoop.missingAction', target, actionName);
            }
        }

        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetActionPlayback(node, runtime) {
        const targetName = runtime.resolveData(node, 'targetName');
        const actionName = runtime.resolveData(node, 'actionName');
        const mode = String(runtime.resolveData(node, 'mode') || 'Pause').trim().toLowerCase();
        const target = runtime.resolveTargetFromInput(node, 'targetName', targetName, true);

        if (target && typeof target.setActionPlayback === 'function') {
            const applied = target.setActionPlayback(actionName, mode === 'resume');
            if (!applied && String(actionName || '').trim()) {
                this._warnMissingAction(runtime, node, 'logic.setActionPlayback.missingAction', target, actionName);
            }
        }

        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    handleNode(node, runtime = {}) {
        if (!node || !node.type) return { handled: false, stop: false };
        if (node.type === 'EDGE-play-action') return this._handlePlayAction(node, runtime);
        if (node.type === 'EDGE-stop-action') return this._handleStopAction(node, runtime);
        if (node.type === 'EDGE-set-action-speed') return this._handleSetActionSpeed(node, runtime);
        if (node.type === 'EDGE-get-animator-state') return this._handleGetAnimatorState(node, runtime);
        if (node.type === 'EDGE-set-animator-speed') return this._handleSetAnimatorSpeed(node, runtime);
        if (node.type === 'EDGE-set-action-loop') return this._handleSetActionLoop(node, runtime);
        if (node.type === 'EDGE-set-action-playback') return this._handleSetActionPlayback(node, runtime);
        return { handled: false, stop: false };
    }
}
