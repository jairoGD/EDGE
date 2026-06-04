export class EventNodeExecutionService {
    constructor(engine) {
        this.engine = engine;
    }

    _getEdgeSystemApi() {
        const edge = this.engine && this.engine.EDGE ? this.engine.EDGE : null;
        return edge && edge.System ? edge.System : null;
    }

    _ensureNodeData(node) {
        if (!node.data) node.data = {};
        return node.data;
    }

    _handleOnTimer(node, runtime) {
        const timeMs = Math.max(0, Number(runtime.resolveData(node, 'time')) || 0);
        const repeat = !!runtime.resolveData(node, 'repeat');
        const gameObject = runtime.gameObject || null;
        if (!gameObject) return { handled: true, stop: true };

        if (!gameObject._EDGE_timers) gameObject._EDGE_timers = new Map();
        let timerData = gameObject._EDGE_timers.get(node.id);
        const activeState = runtime.getActiveStateId();

        if (!timerData || timerData.stateId !== activeState) {
            timerData = { acc: 0, hasTriggered: false, stateId: activeState };
            gameObject._EDGE_timers.set(node.id, timerData);
        }

        const dt = (this.engine && this.engine.time) ? ((Number(this.engine.time.deltaTime) || 0) * 1000) : 0;
        timerData.acc += dt;

        let triggered = false;
        if (timerData.acc >= timeMs) {
            if (repeat) {
                triggered = true;
                timerData.acc = timeMs > 0 ? (timerData.acc % timeMs) : 0;
            } else if (!timerData.hasTriggered) {
                triggered = true;
                timerData.hasTriggered = true;
            }
        }

        if (triggered && !runtime.skipFollow) {
            runtime.followExec('execOut');
        }

        return { handled: true, stop: true };
    }

    _handleOnActionFinished(node, runtime) {
        const targetInput = runtime.resolveData(node, 'targetName');
        const target = runtime.resolveTargetFromInput(node, 'targetName', targetInput, true);
        const requestedName = String(runtime.resolveData(node, 'actionName') || '').trim();
        const data = this._ensureNodeData(node);
        data.finishedAction = '';

        if (!target) return { handled: true, stop: true };

        const gameObject = runtime.gameObject || null;
        if (!gameObject) return { handled: true, stop: true };

        if (!gameObject._EDGE_actionFinishedEvents) gameObject._EDGE_actionFinishedEvents = new Map();
        let eventState = gameObject._EDGE_actionFinishedEvents.get(node.id);
        const activeState = runtime.getActiveStateId();

        if (!eventState || eventState.stateId !== activeState || eventState.target !== target) {
            eventState = {
                lastVersion: Number(target._actionFinishedVersion) || 0,
                stateId: activeState,
                target
            };
            gameObject._EDGE_actionFinishedEvents.set(node.id, eventState);
            return { handled: true, stop: true };
        }

        const currentVersion = Number(target._actionFinishedVersion) || 0;
        if (currentVersion <= eventState.lastVersion) return { handled: true, stop: true };

        eventState.lastVersion = currentVersion;
        const finishedAction = typeof target._lastFinishedActionName === 'string'
            ? target._lastFinishedActionName
            : '';
        if (requestedName && finishedAction.toLowerCase() !== requestedName.toLowerCase()) {
            return { handled: true, stop: true };
        }

        data.finishedAction = finishedAction;
        if (!runtime.skipFollow) runtime.followExec('execOut');

        return { handled: true, stop: true };
    }

    _handleSendMessage(node, runtime) {
        const targetMode = String(runtime.resolveData(node, 'targetMode') || 'Specific Object').trim().toLowerCase();
        const targetInput = runtime.resolveData(node, 'target');
        const target = runtime.resolveTargetFromInput(node, 'target', targetInput, false);
        const messageName = runtime.resolveData(node, 'messageName');
        const content = runtime.resolveData(node, 'content');
        const systemApi = this._getEdgeSystemApi();

        if (systemApi && typeof systemApi.sendMessage === 'function') {
            systemApi.sendMessage(
                targetMode === 'all objects' ? null : target,
                messageName,
                content,
                {
                    broadcast: targetMode === 'all objects',
                    sender: runtime.gameObject || null
                }
            );
        } else {
            runtime.emitLogicDiagnostic('warn', 'logic.api.unavailable', {
                api: 'EDGE.System.sendMessage'
            }, {
                nodeLabel: runtime.describeNode(node)
            });
        }

        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSendWidgetMessage(node, runtime) {
        const widgetId = runtime.resolveData(node, 'widgetId');
        const messageName = runtime.resolveData(node, 'messageName');
        const content = runtime.resolveData(node, 'content');
        const systemApi = this._getEdgeSystemApi();
        const data = this._ensureNodeData(node);

        if (systemApi && typeof systemApi.sendWidgetMessage === 'function') {
            const result = systemApi.sendWidgetMessage(widgetId, messageName, content, {
                sender: runtime.gameObject || null
            }) || {};
            data.success = !!result.success;
            data.count = Number(result.count) || 0;
        } else {
            data.success = false;
            data.count = 0;
            runtime.emitLogicDiagnostic('warn', 'logic.api.unavailable', {
                api: 'EDGE.System.sendWidgetMessage'
            }, {
                nodeLabel: runtime.describeNode(node)
            });
        }

        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleReceiveMessage(node, runtime) {
        const messageFilterRaw = runtime.resolveData(node, 'messageName');
        const messageFilter = String(messageFilterRaw == null ? '' : messageFilterRaw).trim().toLowerCase();
        const message = runtime.context && runtime.context.message ? runtime.context.message : null;
        if (!message) return { handled: true, stop: true };

        const incomingName = String(message.name == null ? '' : message.name).trim().toLowerCase();
        if (messageFilter && incomingName !== messageFilter) return { handled: true, stop: true };

        const data = this._ensureNodeData(node);
        data.content = message.content;
        data.sender = message.sender || null;
        data.messageName = message.name || '';
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleOnVariableChanged(node, runtime) {
        const change = runtime.context && runtime.context.variableChange ? runtime.context.variableChange : null;
        if (!change) return { handled: true, stop: true };

        const expectedName = String(runtime.resolveData(node, 'varName') || '').trim();
        const scope = String(runtime.resolveData(node, 'scope') || 'Object').trim().toLowerCase();
        const expectedTarget = runtime.resolveData(node, 'target');
        const changeScope = String(change.scope || 'object').trim().toLowerCase();
        const changeName = String(change.varName || '').trim();

        if (expectedName && changeName !== expectedName) return { handled: true, stop: true };
        if (scope === 'global' && changeScope !== 'global') return { handled: true, stop: true };
        if (scope !== 'global') {
            if (changeScope === 'global') return { handled: true, stop: true };
            const target = runtime.resolveTargetFromInput
                ? runtime.resolveTargetFromInput(node, 'target', expectedTarget, true)
                : null;
            if (target && change.target && target !== change.target) return { handled: true, stop: true };
        }

        const data = this._ensureNodeData(node);
        data.variableName = changeName;
        data.scope = changeScope === 'global' ? 'Global' : 'Object';
        data.value = change.value;
        data.previousValue = change.previousValue;
        data.target = change.target || null;
        data.changeType = change.changeType || 'update';
        data.path = Array.isArray(change.path) ? change.path.slice() : [];
        data.index = Number.isFinite(Number(change.index)) ? Number(change.index) : -1;
        data.key = change.key == null ? '' : String(change.key);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    handleNode(node, runtime = {}) {
        if (!node || !node.type) return { handled: false, stop: false };

        if (node.type === 'EDGE-on-timer') return this._handleOnTimer(node, runtime);
        if (node.type === 'EDGE-on-action-finished') return this._handleOnActionFinished(node, runtime);
        if (node.type === 'EDGE-send-message') return this._handleSendMessage(node, runtime);
        if (node.type === 'EDGE-send-widget-message') return this._handleSendWidgetMessage(node, runtime);
        if (node.type === 'EDGE-receive-message') return this._handleReceiveMessage(node, runtime);
        if (node.type === 'EDGE-on-variable-changed') return this._handleOnVariableChanged(node, runtime);

        return { handled: false, stop: false };
    }
}
