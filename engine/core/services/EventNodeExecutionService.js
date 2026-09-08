export class EventNodeExecutionService {
    constructor(engine) {
        this.engine = engine;
    }

    _getEdgeApi() {
        return this.engine && this.engine.logic ? this.engine.logic : null;
    }

    _ensureNodeData(node) {
        if (!node.data) node.data = {};
        return node.data;
    }

    _getGameObjects() {
        if (this.engine && typeof this.engine.getAllGameObjects === 'function') {
            return this.engine.getAllGameObjects();
        }
        return Array.isArray(this.engine && this.engine.gameObjects) ? this.engine.gameObjects : [];
    }

    _normalizeTag(tag) {
        return String(tag == null ? '' : tag).trim().toLowerCase();
    }

    _hasTag(target, normalizedTag) {
        if (!normalizedTag) return true;
        if (!target || !Array.isArray(target.tags)) return false;
        return target.tags.some((entry) => this._normalizeTag(entry) === normalizedTag);
    }

    _getObjectId(target) {
        return String(
            (target && (target.uuid || target.id || target.name))
            || ''
        );
    }

    _isObjectEnabled(target) {
        return !!(target && target.enabled !== false && target.runtimeInvisible !== true);
    }

    _getWorldPosition(runtime, target) {
        if (!target) return null;
        if (runtime && typeof runtime.getWorldPositionVector === 'function') {
            return runtime.getWorldPositionVector(target);
        }
        if (target.position) return target.position;
        return null;
    }

    _getNearbyObjects(node, runtime) {
        const sourceInput = runtime.resolveData(node, 'source');
        const source = runtime.resolveTargetFromInput(node, 'source', sourceInput, true);
        const sourcePos = this._getWorldPosition(runtime, source);
        const distanceRaw = Number(runtime.resolveData(node, 'distance'));
        const maxDistance = Number.isFinite(distanceRaw) ? Math.max(0, distanceRaw) : 2.0;
        const maxDistanceSq = maxDistance * maxDistance;
        const hasInlineTag = !!(node && node.data && Object.prototype.hasOwnProperty.call(node.data, 'tag'));
        const tagRaw = runtime.resolveData(node, 'tag');
        const normalizedTag = this._normalizeTag(!hasInlineTag && tagRaw === 0 ? '' : tagRaw);

        if (!source || !sourcePos) return { nearest: null, objects: [] };

        const entries = [];
        this._getGameObjects().forEach((candidate) => {
            if (!candidate || candidate === source || !this._isObjectEnabled(candidate)) return;
            if (!this._hasTag(candidate, normalizedTag)) return;

            const candidatePos = this._getWorldPosition(runtime, candidate);
            if (!candidatePos) return;

            const dx = (Number(candidatePos.x) || 0) - (Number(sourcePos.x) || 0);
            const dy = (Number(candidatePos.y) || 0) - (Number(sourcePos.y) || 0);
            const dz = (Number(candidatePos.z) || 0) - (Number(sourcePos.z) || 0);
            const distanceSq = (dx * dx) + (dy * dy) + (dz * dz);
            if (distanceSq > maxDistanceSq) return;

            entries.push({ object: candidate, distanceSq });
        });

        entries.sort((a, b) => a.distanceSq - b.distanceSq);
        return {
            nearest: entries.length > 0 ? entries[0].object : null,
            objects: entries.map((entry) => entry.object)
        };
    }

    _handleNear(node, runtime) {
        const data = this._ensureNodeData(node);
        const mode = String(runtime.resolveData(node, 'mode') || 'Always').trim().toLowerCase();
        const result = this._getNearbyObjects(node, runtime);
        const currentIds = new Set(result.objects.map((object) => this._getObjectId(object)).filter(Boolean));

        data.nearest = result.nearest;
        data.objects = result.objects;

        const gameObject = runtime.gameObject || null;
        if (!gameObject) return { handled: true, stop: true };

        if (!gameObject._EDGE_nearEvents) gameObject._EDGE_nearEvents = new Map();
        let eventState = gameObject._EDGE_nearEvents.get(node.id);
        const activeState = runtime.getActiveStateId();
        if (!eventState || eventState.stateId !== activeState) {
            eventState = {
                stateId: activeState,
                previousIds: new Set()
            };
            gameObject._EDGE_nearEvents.set(node.id, eventState);
        }

        let shouldPulse = false;
        if (mode === 'enter') {
            shouldPulse = Array.from(currentIds).some((id) => !eventState.previousIds.has(id));
        } else if (mode === 'exit') {
            shouldPulse = Array.from(eventState.previousIds).some((id) => !currentIds.has(id));
        } else {
            shouldPulse = result.objects.length > 0;
        }

        eventState.previousIds = currentIds;

        if (shouldPulse && !runtime.skipFollow) {
            runtime.followExec('execOut');
        }

        return { handled: true, stop: true };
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
        const logicApi = this._getEdgeApi();

        if (logicApi?.System && typeof logicApi.System._sendMessage === 'function') {
            logicApi.System._sendMessage(
                messageName,
                content,
                targetMode === 'all objects' ? null : target,
                {
                    broadcast: targetMode === 'all objects',
                    sender: runtime.gameObject || null
                }
            );
        } else {
            runtime.emitLogicDiagnostic('warn', 'logic.api.unavailable', {
                api: 'logic.sendMessage'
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
        const guiApi = this._getEdgeApi()?.gui || null;
        const data = this._ensureNodeData(node);

        if (guiApi && typeof guiApi.sendWidgetMessage === 'function') {
            const result = guiApi.sendWidgetMessage(widgetId, messageName, content, {
                sender: runtime.gameObject || null
            }) || {};
            data.success = !!result.success;
            data.count = Number(result.count) || 0;
        } else {
            data.success = false;
            data.count = 0;
            runtime.emitLogicDiagnostic('warn', 'logic.api.unavailable', {
                api: 'gui.sendWidgetMessage'
            }, {
                nodeLabel: runtime.describeNode(node)
            });
        }

        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleReceiveMessage(node, runtime) {
        const data = this._ensureNodeData(node);
        // Older Receive Message nodes stored the inline filter under the same ID
        // as the output. Keep the value, but separate both ports from now on.
        if (!Object.prototype.hasOwnProperty.call(data, 'messageFilter')) {
            data.messageFilter = data.messageName == null ? '' : data.messageName;
        }

        const messageFilterRaw = runtime.resolveData(node, 'messageFilter');
        const messageFilter = String(messageFilterRaw == null ? '' : messageFilterRaw).trim().toLowerCase();
        const message = runtime.context && runtime.context.message ? runtime.context.message : null;
        if (!message) return { handled: true, stop: true };

        const receivedMessageName = String(message.name == null ? '' : message.name);
        const incomingName = receivedMessageName.trim().toLowerCase();
        if (messageFilter && incomingName !== messageFilter) return { handled: true, stop: true };

        data.content = message.content;
        data.sender = message.sender || null;
        data.messageName = receivedMessageName;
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
        if (node.type === 'EDGE-near') return this._handleNear(node, runtime);
        if (node.type === 'EDGE-on-action-finished') return this._handleOnActionFinished(node, runtime);
        if (node.type === 'EDGE-send-message') return this._handleSendMessage(node, runtime);
        if (node.type === 'EDGE-send-widget-message') return this._handleSendWidgetMessage(node, runtime);
        if (node.type === 'EDGE-receive-message') return this._handleReceiveMessage(node, runtime);
        if (node.type === 'EDGE-on-variable-changed') return this._handleOnVariableChanged(node, runtime);

        return { handled: false, stop: false };
    }
}
