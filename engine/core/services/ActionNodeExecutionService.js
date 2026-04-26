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

        if (!runtime.skipFollow && target && this.engine && this.engine.EDGE) {
            this.engine.EDGE.playAction(target, actionName, speed, loop, blendIn, blendOut, influence, finalMode, finalInterruptMode);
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

    _handleSetActionLoop(node, runtime) {
        const targetName = runtime.resolveData(node, 'targetName');
        const actionName = runtime.resolveData(node, 'actionName');
        const loop = !!runtime.resolveData(node, 'loop');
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
        if (node.type === 'EDGE-set-action-loop') return this._handleSetActionLoop(node, runtime);
        if (node.type === 'EDGE-set-action-playback') return this._handleSetActionPlayback(node, runtime);
        return { handled: false, stop: false };
    }
}
