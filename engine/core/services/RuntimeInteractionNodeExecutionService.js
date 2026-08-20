export class RuntimeInteractionNodeExecutionService {
    constructor(engine) {
        this.engine = engine;
    }

    _ensureNodeData(node) {
        if (!node.data) node.data = {};
        return node.data;
    }

    _handleReplaceMesh(node, runtime) {
        const data = this._ensureNodeData(node);
        if (data._replaceMeshBusy) return { handled: true, stop: true };

        const targetInput = runtime.resolveData(node, 'target');
        const targetObject = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
        const srcModelRef = runtime.resolveData(node, 'srcModel');
        const srcMeshName = runtime.resolveData(node, 'srcMesh');
        const targetMeshName = runtime.resolveData(node, 'targetMesh');
        const targetModelRef = (targetObject && targetObject.meshPath) ? targetObject.meshPath : null;
        const ownerObjectName = runtime.gameObject && runtime.gameObject.name ? runtime.gameObject.name : '[unnamed]';
        const scriptPath = runtime.context && runtime.context.script && runtime.context.script.path
            ? String(runtime.context.script.path).replace(/\\/g, '/')
            : '';
        const scriptBaseName = scriptPath ? scriptPath.split('/').filter(Boolean).pop() : '';
        let scriptSlotLabel = '';
        const ownerScripts = runtime.gameObject && Array.isArray(runtime.gameObject.scripts) ? runtime.gameObject.scripts : null;
        if (ownerScripts && runtime.context && runtime.context.script) {
            const slotIndex = ownerScripts.findIndex((entry) => entry === runtime.context.script);
            if (slotIndex >= 0) scriptSlotLabel = `#${slotIndex + 1}`;
        }
        const logicName = scriptBaseName && scriptSlotLabel
            ? `${scriptBaseName} ${scriptSlotLabel}`
            : (scriptBaseName || scriptPath || (scriptSlotLabel ? `logic ${scriptSlotLabel}` : ''));
        const diagnosticMetaBase = {
            objectName: ownerObjectName,
            scriptPath,
            logicName
        };

        const executionState = runtime.getExecutionState();
        const finalize = (result) => {
            const writeData = this._ensureNodeData(node);
            writeData.success = !!(result && result.success);
            writeData.output = result && result.output ? result.output : null;
            writeData.reason = result && result.reason ? String(result.reason) : '';
            if (result && result.compatibility) writeData.compatibility = result.compatibility;
            runtime.followExecWithExecutionState(executionState, 'execOut');
        };

        if (!targetObject || !targetObject.mesh) {
            runtime.emitLogicDiagnostic('warn', 'logic.replaceMesh.invalidTarget', {}, {
                nodeLabel: runtime.describeNode(node),
                ...diagnosticMetaBase
            });
            finalize({ success: false, reason: 'Target object is invalid' });
            return { handled: true, stop: true };
        }
        if (!srcModelRef) {
            runtime.emitLogicDiagnostic('warn', 'logic.replaceMesh.missingSourceModel', {}, {
                nodeLabel: runtime.describeNode(node),
                ...diagnosticMetaBase
            });
            finalize({ success: false, reason: 'Src model is required' });
            return { handled: true, stop: true };
        }
        if (!targetModelRef) {
            runtime.emitLogicDiagnostic('warn', 'logic.replaceMesh.missingTargetModel', {}, {
                nodeLabel: runtime.describeNode(node),
                ...diagnosticMetaBase
            });
            finalize({ success: false, reason: 'Target object has no .model (meshPath)' });
            return { handled: true, stop: true };
        }

        data._replaceMeshBusy = true;
        runtime.runReplaceMeshNode(node, targetObject, srcModelRef, srcMeshName, targetModelRef, targetMeshName)
            .then((result) => {
                if (result && result.success === false && result.reason) {
                    runtime.emitLogicDiagnostic('warn', 'logic.replaceMesh.reason', {
                        reason: String(result.reason)
                    }, {
                        nodeLabel: runtime.describeNode(node),
                        ...diagnosticMetaBase
                    });
                }
                finalize(result);
            })
            .catch((error) => {
                runtime.emitLogicDiagnostic('error', 'logic.replaceMesh.failed', {}, {
                    nodeLabel: runtime.describeNode(node),
                    ...diagnosticMetaBase,
                    details: error
                });
                finalize({ success: false, reason: error && error.message ? error.message : String(error) });
            })
            .finally(() => {
                if (node && node.data) node.data._replaceMeshBusy = false;
            });

        return { handled: true, stop: true };
    }

    _handleCollision(node, runtime) {
        const data = this._ensureNodeData(node);
        const other = (runtime.context && runtime.context.other) ? runtime.context.other : null;
        const collisionCtx = (runtime.context && runtime.context.collision) ? runtime.context.collision : null;
        let point = collisionCtx && collisionCtx.point ? collisionCtx.point : null;
        let normal = collisionCtx && collisionCtx.normal ? collisionCtx.normal : null;

        if ((!point || !normal) && runtime.gameObject && runtime.gameObject.mesh && other && other.mesh) {
            const a = runtime.getWorldPositionVector(runtime.gameObject);
            const b = runtime.getWorldPositionVector(other);
            const mid = a.clone().add(b).multiplyScalar(0.5);
            const n = b.clone().sub(a);
            if (n.lengthSq() > 1e-9) n.normalize();
            point = { x: mid.x, y: mid.y, z: mid.z };
            normal = { x: n.x, y: n.y, z: n.z };
        }

        data.other = other;
        data.point = point || { x: 0, y: 0, z: 0 };
        data.normal = normal || { x: 0, y: 0, z: 0 };
        data.objectSet = collisionCtx && Array.isArray(collisionCtx.objectSet)
            ? collisionCtx.objectSet
            : (other ? [runtime.gameObject, other] : [runtime.gameObject]);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleTrigger(node, runtime) {
        const data = this._ensureNodeData(node);

        if (!runtime.gameObject || runtime.gameObject.physicsType !== 'TRIGGER') {
            const warningKey = `${runtime.gameObject && runtime.gameObject.uuid ? runtime.gameObject.uuid : 'unknown'}:${node.id}`;
            if (data._triggerOwnerWarningKey !== warningKey) {
                data._triggerOwnerWarningKey = warningKey;
                runtime.emitLogicDiagnostic('warn', 'logic.trigger.invalidOwnerType', {
                    objectName: runtime.gameObject && runtime.gameObject.name ? runtime.gameObject.name : '[unnamed]'
                }, {
                    nodeLabel: runtime.describeNode(node)
                });
            }
            return { handled: true, stop: true };
        }

        const other = (runtime.context && runtime.context.other) ? runtime.context.other : null;
        const triggerCtx = (runtime.context && runtime.context.trigger) ? runtime.context.trigger : null;
        data.other = other;
        data.objectSet = triggerCtx && Array.isArray(triggerCtx.objectSet)
            ? triggerCtx.objectSet
            : (other ? [runtime.gameObject, other] : [runtime.gameObject]);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSaveLoad(node, runtime) {
        const data = this._ensureNodeData(node);
        if (data._ioBusy) return { handled: true, stop: true };

        const fileName = runtime.resolveData(node, 'fileName');
        const slot = runtime.resolveData(node, 'slot');
        const location = runtime.resolveData(node, 'location') || 'Auto';
        const directory = runtime.resolveData(node, 'directory') || '';
        const opName = node.type === 'EDGE-save-game' ? 'saveGame' : 'loadGame';
        const opLabel = node.type === 'EDGE-save-game' ? 'Save Game' : 'Load Game';

        if (!this.engine || typeof this.engine[opName] !== 'function') {
            data.success = false;
            runtime.emitLogicDiagnostic('warn', 'logic.saveLoad.unavailable', {}, {
                nodeLabel: runtime.describeNode(node),
                details: `${opLabel} is unavailable in the current runtime.`
            });
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        data._ioBusy = true;
        Promise.resolve(this.engine[opName](fileName, slot, location, directory))
            .then((result) => {
                data.success = !!(result && result.ok);
                data.result = result || null;
            })
            .catch((error) => {
                data.success = false;
                data.result = null;
                runtime.emitLogicDiagnostic('warn', 'logic.saveLoad.failed', {
                    action: opLabel
                }, {
                    nodeLabel: runtime.describeNode(node),
                    details: error
                });
            })
            .finally(() => {
                data._ioBusy = false;
                runtime.followExec('execOut');
            });

        return { handled: true, stop: true };
    }

    handleNode(node, runtime = {}) {
        if (!node || !node.type) return { handled: false, stop: false };
        if (node.type === 'EDGE-replace-mesh') return this._handleReplaceMesh(node, runtime);
        if (node.type === 'EDGE-on-collision' || node.type === 'EDGE-on-collision-enter' || node.type === 'EDGE-on-collision-exit') {
            return this._handleCollision(node, runtime);
        }
        if (node.type === 'EDGE-on-trigger' || node.type === 'EDGE-on-trigger-enter' || node.type === 'EDGE-on-trigger-exit') {
            return this._handleTrigger(node, runtime);
        }
        if (node.type === 'EDGE-save-game' || node.type === 'EDGE-load-game') return this._handleSaveLoad(node, runtime);
        return { handled: false, stop: false };
    }
}
