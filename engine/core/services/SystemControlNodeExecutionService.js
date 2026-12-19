function resolveBackgroundColor(value) {
    if (typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value.trim())) {
        return Number.parseInt(value.trim().slice(1), 16);
    }
    if (typeof value !== 'object' || value === null) return value;
    const channels = [value.x ?? value.r, value.y ?? value.g, value.z ?? value.b];
    if (!channels.every(Number.isFinite)) return undefined;
    return channels.reduce((hex, channel) => hex * 256 + Math.round(Math.min(1, Math.max(0, channel)) * 255), 0);
}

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

    _handleSetBackground(node, runtime) {
        const background = this.engine?.logic?.background;
        if (typeof background?.set !== 'function') {
            this._emitUnavailableApi(runtime, node, 'logic.background.set');
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        const read = port => runtime.resolveData(node, port);
        const mode = String(read('mode') || 'Solid Color').trim().toLowerCase();
        const texturePath = () => {
            const path = read('texturePath');
            return typeof path === 'string' ? path.trim().replace(/\\/g, '/') : '';
        };
        if (mode === 'clear textures') {
            background.clear();
        } else if (mode === 'gradient') {
            const sharpness = Number(read('gradientSharpness'));
            background.set({
                mode: 'gradient',
                gradientTopColor: resolveBackgroundColor(read('gradientTopColor')),
                gradientBottomColor: resolveBackgroundColor(read('gradientBottomColor')),
                gradientMode: String(read('gradientMode')).toLowerCase() === 'fixed' ? 'fixed' : 'dynamic',
                gradientSharpness: Number.isFinite(sharpness) ? Math.max(0, Math.min(1, sharpness)) : undefined
            });
        } else if (mode === 'panoramic texture' || mode === 'panorama') {
            background.set({ mode: 'panorama', panoramicTexturePath: texturePath() });
        } else if (mode === 'texture') {
            background.set({
                mode: 'texture', texturePath: texturePath(),
                textureLayout: String(read('textureLayout')).toLowerCase() === 'repeat' ? 'repeat' : 'expand'
            });
        } else {
            background.set({ mode: 'solid', solidColor: resolveBackgroundColor(read('solidColor')) });
        }
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetViewportFraming(node, runtime) {
        const system = this.engine?.logic?.System;
        if (typeof system?.zoom !== 'function' || typeof system?.centerOn !== 'function') {
            this._emitUnavailableApi(runtime, node, 'System viewport framing');
        } else {
            const mode = runtime.resolveData(node, 'mode');
            const followObject = mode === 'Follow Object' || mode === 'Zoom and Follow';
            if (mode !== 'Center' && mode !== 'Follow Object') {
                system.zoom(runtime.resolveData(node, 'zoom'));
            }
            if (followObject) {
                const targetInput = runtime.resolveData(node, 'target');
                const target = runtime.resolveTargetFromInput(node, 'target', targetInput, false);
                system._followViewportObject(target, runtime.resolveData(node, 'smoothing'));
            } else if (mode !== 'Zoom') {
                const center = runtime.resolveData(node, 'center');
                system.centerOn(center?.x, center?.y);
            }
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
        if (node.type === 'EDGE-set-background') return this._handleSetBackground(node, runtime);
        if (node.type === 'EDGE-set-viewport-framing') return this._handleSetViewportFraming(node, runtime);
        if (node.type === 'EDGE-set-fullscreen') return this._handleSetFullscreen(node, runtime);
        if (node.type === 'EDGE-set-time-scale') return this._handleSetTimeScale(node, runtime);
        if (node.type === 'EDGE-set-scene') return this._handleSetScene(node, runtime);
        if (node.type === 'EDGE-reload-scene') return this._handleReloadScene(node, runtime);
        return { handled: false, stop: false };
    }
}
