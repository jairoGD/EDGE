export class SystemControlNodeExecutionService {
    constructor(engine) {
        this.engine = engine;
    }

    _ensureNodeData(node) {
        if (!node.data) node.data = {};
        return node.data;
    }

    _emitUnavailableApi(runtime, node, apiName) {
        runtime.emitLogicDiagnostic('warn', 'logic.api.unavailable', {
            api: apiName
        }, {
            nodeLabel: runtime.describeNode(node)
        });
    }

    _handleSetCamera(node, runtime) {
        const targetInput = runtime.resolveData(node, 'target');
        const target = runtime.resolveTargetFromInput(node, 'target', targetInput, false);
        const cameraApi = this.engine && this.engine.logic ? this.engine.logic.Camera : null;
        if (cameraApi && typeof cameraApi.setActive === 'function') {
            const changed = cameraApi.setActive(
                target || targetInput,
                'logic-set-camera',
                node && node.id ? `logic-node:${node.id}` : '',
                true
            );
            if (!changed) {
                runtime.emitLogicDiagnostic('warn', 'logic.setCamera.invalidTarget', {}, {
                    nodeLabel: runtime.describeNode(node)
                });
            }
        } else if (target) {
            this._emitUnavailableApi(runtime, node, 'logic.Camera.setActive');
        }
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetFullscreen(node, runtime) {
        const data = this._ensureNodeData(node);
        if (data._setFullscreenBusy) return { handled: true, stop: true };

        const mode = runtime.resolveData(node, 'mode');
        const systemApi = this.engine && this.engine.logic ? this.engine.logic.System : null;
        if (!systemApi || typeof systemApi.setDisplayMode !== 'function') {
            this._emitUnavailableApi(runtime, node, 'logic.System.setDisplayMode');
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        data._setFullscreenBusy = true;
        systemApi.setDisplayMode(mode)
            .then((result) => {
                const writeData = this._ensureNodeData(node);
                writeData.success = !!(result && result.success);
                writeData.mode = result && result.mode ? String(result.mode) : String(mode || '');
                writeData.reason = result && result.reason ? String(result.reason) : '';

                if (result && result.reason === 'editor-mode') {
                    runtime.emitLogicDiagnostic('warn', 'logic.setFullscreen.editorUnsupported', {}, {
                        nodeLabel: runtime.describeNode(node)
                    });
                } else if (!result || result.success !== true) {
                    runtime.emitLogicDiagnostic('warn', 'logic.setFullscreen.failed', {}, {
                        nodeLabel: runtime.describeNode(node),
                        details: result && result.reason ? result.reason : ''
                    });
                }
            })
            .catch((error) => {
                const writeData = this._ensureNodeData(node);
                writeData.success = false;
                writeData.reason = error && error.message ? String(error.message) : String(error);
                runtime.emitLogicDiagnostic('error', 'logic.setFullscreen.failed', {}, {
                    nodeLabel: runtime.describeNode(node),
                    details: error
                });
            })
            .finally(() => {
                if (node && node.data) node.data._setFullscreenBusy = false;
                runtime.followExec('execOut');
            });

        return { handled: true, stop: true };
    }

    _handleSetTimeScale(node, runtime) {
        const rawScale = Number(runtime.resolveData(node, 'scale'));
        const systemApi = this.engine && this.engine.logic ? this.engine.logic.System : null;
        if (systemApi && typeof systemApi.setTimeScale === 'function' && systemApi.setTimeScale(rawScale)) {
            // Applied
        } else if (!systemApi || typeof systemApi.setTimeScale !== 'function') {
            this._emitUnavailableApi(runtime, node, 'logic.System.setTimeScale');
        } else {
            runtime.emitLogicDiagnostic('warn', 'logic.setTimeScale.invalidValue', {}, {
                nodeLabel: runtime.describeNode(node)
            });
        }
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetScene(node, runtime) {
        const data = this._ensureNodeData(node);
        if (data._setSceneBusy) return { handled: true, stop: true };

        const scenePathInput = runtime.resolveData(node, 'scenePath');
        const resolvedScenePath = runtime.resolveScenePathForLogic(scenePathInput);
        if (!resolvedScenePath) {
            data.success = false;
            data.reason = 'Scene must be inside the project scenes folder.';
            runtime.emitLogicDiagnostic('warn', 'logic.setScene.invalidPath', {}, {
                nodeLabel: runtime.describeNode(node)
            });
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        const executionState = runtime.getExecutionState();
        data._setSceneBusy = true;
        runtime.loadSceneFromLogic(resolvedScenePath)
            .then((result) => {
                const writeData = this._ensureNodeData(node);
                writeData.success = true;
                writeData.reason = '';
                writeData.loadedScenePath = result && result.scenePath ? result.scenePath : resolvedScenePath;
            })
            .catch((error) => {
                const writeData = this._ensureNodeData(node);
                writeData.success = false;
                writeData.reason = error && error.message ? String(error.message) : String(error);
                runtime.emitLogicDiagnostic('error', 'logic.setScene.failed', {}, {
                    nodeLabel: runtime.describeNode(node),
                    details: error
                });
            })
            .finally(() => {
                if (node && node.data) node.data._setSceneBusy = false;
                runtime.followExecWithExecutionState(executionState, 'execOut');
            });

        return { handled: true, stop: true };
    }

    _handleReloadScene(node, runtime) {
        const data = this._ensureNodeData(node);
        if (data._reloadSceneBusy) return { handled: true, stop: true };

        const currentScenePath = runtime.getCurrentScenePathForLogic();
        const resolvedScenePath = runtime.resolveScenePathForLogic(currentScenePath);
        if (!resolvedScenePath) {
            data.success = false;
            data.reason = 'Current scene path is not available.';
            runtime.emitLogicDiagnostic('warn', 'logic.reloadScene.missingCurrent', {}, {
                nodeLabel: runtime.describeNode(node)
            });
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        const executionState = runtime.getExecutionState();
        data._reloadSceneBusy = true;
        runtime.loadSceneFromLogic(resolvedScenePath)
            .then((result) => {
                const writeData = this._ensureNodeData(node);
                writeData.success = true;
                writeData.reason = '';
                writeData.loadedScenePath = result && result.scenePath ? result.scenePath : resolvedScenePath;
            })
            .catch((error) => {
                const writeData = this._ensureNodeData(node);
                writeData.success = false;
                writeData.reason = error && error.message ? String(error.message) : String(error);
                runtime.emitLogicDiagnostic('error', 'logic.reloadScene.failed', {}, {
                    nodeLabel: runtime.describeNode(node),
                    details: error
                });
            })
            .finally(() => {
                if (node && node.data) node.data._reloadSceneBusy = false;
                runtime.followExecWithExecutionState(executionState, 'execOut');
            });

        return { handled: true, stop: true };
    }

    handleNode(node, runtime = {}) {
        if (!node || !node.type) return { handled: false, stop: false };
        if (node.type === 'EDGE-set-camera') return this._handleSetCamera(node, runtime);
        if (node.type === 'EDGE-set-fullscreen') return this._handleSetFullscreen(node, runtime);
        if (node.type === 'EDGE-set-time-scale') return this._handleSetTimeScale(node, runtime);
        if (node.type === 'EDGE-set-scene') return this._handleSetScene(node, runtime);
        if (node.type === 'EDGE-reload-scene') return this._handleReloadScene(node, runtime);
        return { handled: false, stop: false };
    }
}
