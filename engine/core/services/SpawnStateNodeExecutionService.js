export class SpawnStateNodeExecutionService {
    constructor(engine) {
        this.engine = engine;
    }

    _ensureNodeData(node) {
        if (!node.data) node.data = {};
        return node.data;
    }

    _handleAddObjects(node, runtime) {
        const prefabRef = runtime.resolveData(node, 'prefabPath');
        const atObjectInput = runtime.resolveData(node, 'atObject');
        const localEnabled = runtime.resolveData(node, 'local');
        const offsetInput = runtime.resolveData(node, 'offsetAdjust');
        const positionInput = runtime.resolveData(node, 'position');
        const lifeTimeMs = runtime.resolveData(node, 'lifeTime');
        const data = this._ensureNodeData(node);
        data.addedObject = runtime.spawnPrefabFromLogic(prefabRef, atObjectInput, positionInput, offsetInput, localEnabled, lifeTimeMs, data);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _normalizeLogicPath(value) {
        return String(value == null ? '' : value).trim().replace(/\\/g, '/');
    }

    _buildLogicPathCandidates(value) {
        const candidates = new Set();
        const normalized = this._normalizeLogicPath(value).toLowerCase().replace(/\/+$/, '');
        if (!normalized) return candidates;
        candidates.add(normalized);
        candidates.add(normalized.replace(/^\/+/, ''));
        const parts = normalized.split('/').filter(Boolean);
        if (parts.length > 0) {
            const fileName = parts[parts.length - 1];
            candidates.add(fileName);
            if (fileName.endsWith('.logic')) {
                candidates.add(fileName.slice(0, -6));
            }
        }
        return candidates;
    }

    _logicPathMatches(leftPath, rightPath) {
        const left = this._buildLogicPathCandidates(leftPath);
        const right = this._buildLogicPathCandidates(rightPath);
        if (!left.size || !right.size) return false;
        for (const entry of left) {
            if (right.has(entry)) return true;
        }
        return false;
    }

    _resolveStateByNameOrId(states, targetState) {
        const safeStates = Array.isArray(states) ? states : [];
        const rawState = String(targetState == null ? '' : targetState).trim();
        if (!rawState) return null;
        const lowerState = rawState.toLowerCase();
        return safeStates.find((state) => {
            if (!state) return false;
            const safeName = String(state.name == null ? '' : state.name).trim();
            const safeId = String(state.id == null ? '' : state.id).trim();
            if (safeName && safeName.toLowerCase() === lowerState) return true;
            if (safeId && safeId.toLowerCase() === lowerState) return true;
            return false;
        }) || null;
    }

    _findTargetLogicScript(targetObject, logicHint) {
        if (!targetObject || !Array.isArray(targetObject.scripts)) return null;
        const logicScripts = targetObject.scripts.filter((scriptEntry) => {
            const path = String(scriptEntry && scriptEntry.path ? scriptEntry.path : '').trim().toLowerCase();
            return !!path && path.endsWith('.logic');
        });
        if (logicScripts.length === 0) return null;

        const safeHint = String(logicHint == null ? '' : logicHint).trim();
        if (!safeHint) return logicScripts[0];

        const exact = logicScripts.find((scriptEntry) => this._logicPathMatches(scriptEntry.path, safeHint));
        if (exact) return exact;

        const lowerHint = safeHint.toLowerCase();
        const loose = logicScripts.find((scriptEntry) => {
            const scriptPath = String(scriptEntry && scriptEntry.path ? scriptEntry.path : '').trim().toLowerCase();
            return scriptPath.endsWith('/' + lowerHint) || scriptPath.endsWith(lowerHint);
        });
        return loose || logicScripts[0];
    }

    _resolveStateDisplayById(states, activeStateId) {
        const safeStates = Array.isArray(states) ? states : [];
        const activeId = String(activeStateId == null ? '' : activeStateId).trim();
        if (!activeId) return '';
        const stateEntry = safeStates.find((state) => (
            state && String(state.id == null ? '' : state.id).trim() === activeId
        )) || null;
        if (!stateEntry) return activeId;
        const safeName = String(stateEntry.name == null ? '' : stateEntry.name).trim();
        return safeName || activeId;
    }

    _switchStateInTargetScript(targetObject, targetScript, targetState, runtime) {
        if (!targetObject || !targetScript || !targetScript.instance) return false;
        const targetLogicData = targetScript.instance._json;
        const targetStates = Array.isArray(targetLogicData && targetLogicData.states) ? targetLogicData.states : [];
        const stateObj = this._resolveStateByNameOrId(targetStates, targetState);
        if (!stateObj) return false;

        if (typeof runtime.setTargetLogicActiveStateId === 'function') {
            runtime.setTargetLogicActiveStateId(targetScript, stateObj.id, targetObject);
        } else {
            if (!targetScript.state || typeof targetScript.state !== 'object') {
                targetScript.state = {};
            }
            targetScript.state.activeStateId = stateObj.id;
        }

        if (typeof runtime.executeStartForTargetLogic === 'function') {
            runtime.executeStartForTargetLogic(targetObject, targetLogicData, targetScript);
        }
        return true;
    }

    _handleSetState(node, runtime) {
        const targetState = runtime.resolveData(node, 'state');
        let switched = false;

        const targetInput = runtime.resolveData(node, 'target');
        const logicHint = runtime.resolveData(node, 'logicPath');
        const hasTargetLink = typeof runtime.hasInputLink === 'function'
            ? !!runtime.hasInputLink(node, 'target')
            : false;
        const hasTargetValue = typeof runtime.hasExplicitTargetValue === 'function'
            ? !!runtime.hasExplicitTargetValue(targetInput)
            : (
                typeof targetInput === 'string'
                    ? String(targetInput).trim() !== ''
                    : !!(
                        targetInput
                        && typeof targetInput === 'object'
                        && (
                            targetInput.uuid
                            || (typeof targetInput.name === 'string' && String(targetInput.name).trim() !== '')
                            || targetInput.mesh
                            || targetInput.body
                        )
                    )
            );
        const hasTargetIntent = hasTargetLink || hasTargetValue;
        const targetObject = typeof runtime.resolveTargetFromInput === 'function'
            ? runtime.resolveTargetFromInput(node, 'target', targetInput, false)
            : null;

        if (targetState && targetObject) {
            const targetScript = this._findTargetLogicScript(targetObject, logicHint);
            switched = this._switchStateInTargetScript(targetObject, targetScript, targetState, runtime);
        }

        if (!switched && targetState && !hasTargetIntent) {
            const states = runtime.getLogicStates();
            const stateObj = this._resolveStateByNameOrId(states, targetState);
            if (stateObj) {
                runtime.setActiveStateId(stateObj.id);
                runtime.executeStartForState();
            }
        }
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetGlobalState(node, runtime) {
        const targetState = runtime.resolveData(node, 'state');
        if (targetState) {
            const globalStates = typeof runtime.getGlobalLogicStates === 'function'
                ? runtime.getGlobalLogicStates()
                : [];
            const stateObj = this._resolveStateByNameOrId(globalStates, targetState);
            if (stateObj && typeof runtime.setGlobalLogicActiveStateId === 'function') {
                const switched = runtime.setGlobalLogicActiveStateId(stateObj.id);
                if (switched && typeof runtime.executeStartForGlobalLogic === 'function') {
                    runtime.executeStartForGlobalLogic();
                }
            }
        }
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleGetState(node, runtime) {
        const targetInput = runtime.resolveData(node, 'target');
        const logicHint = runtime.resolveData(node, 'logicPath');

        const hasTargetLink = typeof runtime.hasInputLink === 'function'
            ? !!runtime.hasInputLink(node, 'target')
            : false;
        const hasTargetValue = typeof runtime.hasExplicitTargetValue === 'function'
            ? !!runtime.hasExplicitTargetValue(targetInput)
            : (
                typeof targetInput === 'string'
                    ? String(targetInput).trim() !== ''
                    : !!(
                        targetInput
                        && typeof targetInput === 'object'
                        && (
                            targetInput.uuid
                            || (typeof targetInput.name === 'string' && String(targetInput.name).trim() !== '')
                            || targetInput.mesh
                            || targetInput.body
                        )
                    )
            );
        const hasTargetIntent = hasTargetLink || hasTargetValue;

        const data = this._ensureNodeData(node);
        let outputState = '';

        if (hasTargetIntent) {
            const targetObject = typeof runtime.resolveTargetFromInput === 'function'
                ? runtime.resolveTargetFromInput(node, 'target', targetInput, false)
                : null;
            if (targetObject) {
                const targetScript = this._findTargetLogicScript(targetObject, logicHint);
                const targetLogicData = targetScript && targetScript.instance ? targetScript.instance._json : null;
                const targetStates = Array.isArray(targetLogicData && targetLogicData.states)
                    ? targetLogicData.states
                    : [];
                const activeStateId = targetScript && targetScript.state
                    ? targetScript.state.activeStateId
                    : null;
                outputState = this._resolveStateDisplayById(targetStates, activeStateId);
            }
        } else {
            const localStates = typeof runtime.getLogicStates === 'function'
                ? runtime.getLogicStates()
                : [];
            const activeStateId = typeof runtime.getActiveStateId === 'function'
                ? runtime.getActiveStateId()
                : null;
            outputState = this._resolveStateDisplayById(localStates, activeStateId);
        }

        data.state = outputState;
        data.output = outputState;
        return { handled: true, stop: true };
    }

    _handleGetGlobalState(node, runtime) {
        const data = this._ensureNodeData(node);
        const globalStates = typeof runtime.getGlobalLogicStates === 'function'
            ? runtime.getGlobalLogicStates()
            : [];
        const activeStateId = typeof runtime.getGlobalLogicActiveStateId === 'function'
            ? runtime.getGlobalLogicActiveStateId()
            : null;
        const outputState = this._resolveStateDisplayById(globalStates, activeStateId);
        data.state = outputState;
        data.output = outputState;
        return { handled: true, stop: true };
    }

    handleNode(node, runtime = {}) {
        if (!node || !node.type) return { handled: false, stop: false };
        if (node.type === 'EDGE-add-objects') return this._handleAddObjects(node, runtime);
        if (node.type === 'EDGE-set-state') return this._handleSetState(node, runtime);
        if (node.type === 'EDGE-set-global-state') return this._handleSetGlobalState(node, runtime);
        if (node.type === 'EDGE-get-state') return this._handleGetState(node, runtime);
        if (node.type === 'EDGE-get-global-state') return this._handleGetGlobalState(node, runtime);
        return { handled: false, stop: false };
    }
}
