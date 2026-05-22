export class Transform2DNodeExecutionService {
    constructor(engine) {
        this.engine = engine;
    }

    _ensureNodeData(node) {
        if (!node.data) node.data = {};
        return node.data;
    }

    _resolveOptionalOwner(node, runtime, fieldId = 'targetName') {
        const ownerTargetValue = runtime.resolveData(node, fieldId);
        const hasExplicitOwnerTarget = runtime.hasInputLink(node, fieldId) || runtime.hasExplicitTargetValue(ownerTargetValue);
        const ownerObject = hasExplicitOwnerTarget
            ? runtime.resolveTargetFromInput(node, fieldId, ownerTargetValue, false)
            : null;
        return { ownerTargetValue, hasExplicitOwnerTarget, ownerObject };
    }

    _normalizeAnimationFps(value, fallback = 8) {
        const fallbackMagnitude = Math.max(0.1, Math.abs(Number(fallback) || 8));
        const numeric = Number(value);
        if (!Number.isFinite(numeric)) return fallbackMagnitude;
        if (numeric === 0) return fallbackMagnitude;
        const sign = numeric < 0 ? -1 : 1;
        const magnitude = Math.max(0.1, Math.abs(numeric));
        return sign * magnitude;
    }

    _handleSet2DAnimation(node, runtime) {
        const materialName = runtime.resolveData(node, 'materialName');
        const animationName = runtime.resolveData(node, 'animationName');
        const { hasExplicitOwnerTarget, ownerObject } = this._resolveOptionalOwner(node, runtime);

        if (hasExplicitOwnerTarget && !ownerObject) {
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        if (this.engine && typeof this.engine.setMaterialLayerActiveAnimation === 'function') {
            const targets = runtime.resolve2DAnimationTargetsWithDiagnostics(node, materialName, animationName, ownerObject);
            targets.forEach(({ material, layerIndex, animationIndex, gameObject }) => {
                if (animationIndex >= 0) {
                    if (gameObject && typeof this.engine.setGameObjectMaterialLayerActiveAnimation === 'function') {
                        this.engine.setGameObjectMaterialLayerActiveAnimation(gameObject, material, layerIndex, animationIndex, {
                            play: true,
                            resetPlayback: true
                        });
                    } else {
                        this.engine.setMaterialLayerActiveAnimation(material, layerIndex, animationIndex, {
                            play: true,
                            resetPlayback: true,
                            persistSelection: true
                        });
                    }
                }
            });
        }
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetPosition(node, runtime) {
        const targetInput = runtime.resolveData(node, 'target');
        const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
        const axisMode = runtime.resolveData(node, 'axisMode') || 'XYZ';
        const singleValue = runtime.resolveData(node, 'singleValue');
        const value = runtime.composeAxisMaskedVector(
            target,
            axisMode,
            {
                x: Number(runtime.resolveData(node, 'value', 'x')) || 0,
                y: Number(runtime.resolveData(node, 'value', 'y')) || 0,
                z: Number(runtime.resolveData(node, 'value', 'z')) || 0
            },
            singleValue,
            'Local Position'
        );
        const influenceRaw = Number(runtime.resolveData(node, 'influence'));
        const influence = Number.isFinite(influenceRaw) ? influenceRaw : 1;
        if (target) runtime.applySetValue(target, 'Local Position', value, influence);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetRotation(node, runtime) {
        const targetInput = runtime.resolveData(node, 'target');
        const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
        const axisMode = runtime.resolveData(node, 'axisMode') || 'XYZ';
        const singleValue = runtime.resolveData(node, 'singleValue');
        const value = runtime.composeAxisMaskedVector(
            target,
            axisMode,
            {
                x: Number(runtime.resolveData(node, 'value', 'x')) || 0,
                y: Number(runtime.resolveData(node, 'value', 'y')) || 0,
                z: Number(runtime.resolveData(node, 'value', 'z')) || 0
            },
            singleValue,
            'Local Angle'
        );
        const influenceRaw = Number(runtime.resolveData(node, 'influence'));
        const influence = Number.isFinite(influenceRaw) ? influenceRaw : 1;
        if (target) runtime.applySetValue(target, 'Local Angle', value, influence);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSetScale(node, runtime) {
        const targetInput = runtime.resolveData(node, 'target');
        const target = runtime.resolveTargetFromInput(node, 'target', targetInput, true);
        const axisMode = runtime.resolveData(node, 'axisMode') || 'XYZ';
        const singleValue = runtime.resolveData(node, 'singleValue');
        const value = runtime.composeAxisMaskedVector(
            target,
            axisMode,
            {
                x: Number(runtime.resolveData(node, 'value', 'x')) || 0,
                y: Number(runtime.resolveData(node, 'value', 'y')) || 0,
                z: Number(runtime.resolveData(node, 'value', 'z')) || 0
            },
            singleValue,
            'Scale'
        );
        const influenceRaw = Number(runtime.resolveData(node, 'influence'));
        const influence = Number.isFinite(influenceRaw) ? influenceRaw : 1;
        if (target) runtime.applySetValue(target, 'Scale', value, influence);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSet2DFrame(node, runtime) {
        const materialName = runtime.resolveData(node, 'materialName');
        const animationName = runtime.resolveData(node, 'animationName');
        const { hasExplicitOwnerTarget, ownerObject } = this._resolveOptionalOwner(node, runtime);
        if (hasExplicitOwnerTarget && !ownerObject) {
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        const nextFrame = Math.max(1, Math.floor(Number(runtime.resolveData(node, 'frame')) || 1));
        if (this.engine && typeof this.engine.setMaterialLayerAnimationFrame === 'function') {
            const targets = runtime.resolve2DAnimationTargetsWithDiagnostics(node, materialName, animationName, ownerObject);
            targets.forEach(({ material, layerIndex, gameObject }) => {
                this.engine.setMaterialLayerAnimationFrame(material, layerIndex, nextFrame, {
                    gameObjectRef: gameObject || ownerObject || null,
                    forceLocalOverride: !!(gameObject || ownerObject),
                    pause: true,
                    resetElapsed: true
                });
            });
        }

        const data = this._ensureNodeData(node);
        data.frame = runtime.read2DAnimationCurrentFrame(materialName, animationName, nextFrame, ownerObject);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleStop2DAnimation(node, runtime) {
        const materialName = runtime.resolveData(node, 'materialName');
        const animationName = runtime.resolveData(node, 'animationName');
        const { hasExplicitOwnerTarget, ownerObject } = this._resolveOptionalOwner(node, runtime);
        if (hasExplicitOwnerTarget && !ownerObject) {
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        runtime.apply2DAnimationPlaybackState(node, materialName, animationName, ownerObject, {
            isPlaying: false,
            resetToStart: true
        });
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSet2DAnimationPlayback(node, runtime) {
        const materialName = runtime.resolveData(node, 'materialName');
        const animationName = runtime.resolveData(node, 'animationName');
        const mode = String(runtime.resolveData(node, 'mode') || 'Pause').trim().toLowerCase();
        const { hasExplicitOwnerTarget, ownerObject } = this._resolveOptionalOwner(node, runtime);
        if (hasExplicitOwnerTarget && !ownerObject) {
            runtime.followExec('execOut');
            return { handled: true, stop: true };
        }

        runtime.apply2DAnimationPlaybackState(node, materialName, animationName, ownerObject, {
            isPlaying: mode === 'resume',
            resetToStart: false,
            restart: false
        });
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSet2DFrameRange(node, runtime) {
        const materialName = runtime.resolveData(node, 'materialName');
        const animationName = runtime.resolveData(node, 'animationName');
        const ownerObject = runtime.resolve2DAnimationOwner(node);
        runtime.resolve2DAnimationTargetsWithDiagnostics(node, materialName, animationName, ownerObject);
        const nextStart = Math.max(1, Math.floor(Number(runtime.resolveData(node, 'startFrame')) || 1));
        const nextEndRaw = Math.max(1, Math.floor(Number(runtime.resolveData(node, 'endFrame')) || 1));
        runtime.apply2DAnimationMutation(materialName, animationName, ({ animation }) => {
            if (!animation) return false;
            animation.startFrame = nextStart;
            animation.endFrame = nextEndRaw;
            return true;
        }, { resetPlayback: true, ownerObject });

        const data = this._ensureNodeData(node);
        data.startFrame = runtime.read2DAnimationValue(materialName, animationName, ({ animation }) => (
            animation ? Math.max(1, Math.floor(Number(animation.startFrame) || 1)) : undefined
        ), nextStart, ownerObject);
        data.endFrame = runtime.read2DAnimationValue(materialName, animationName, ({ animation }) => (
            animation ? Math.max(1, Math.floor(Number(animation.endFrame) || 1)) : undefined
        ), nextEndRaw, ownerObject);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSet2DFps(node, runtime) {
        const materialName = runtime.resolveData(node, 'materialName');
        const animationName = runtime.resolveData(node, 'animationName');
        const ownerObject = runtime.resolve2DAnimationOwner(node);
        runtime.resolve2DAnimationTargetsWithDiagnostics(node, materialName, animationName, ownerObject);
        const nextFps = this._normalizeAnimationFps(runtime.resolveData(node, 'fps'), 8);
        runtime.apply2DAnimationMutation(materialName, animationName, ({ animation }) => {
            if (!animation) return false;
            animation.fps = nextFps;
            return true;
        }, { ownerObject });

        const data = this._ensureNodeData(node);
        data.fps = runtime.read2DAnimationValue(materialName, animationName, ({ animation }) => (
            animation ? this._normalizeAnimationFps(animation.fps, nextFps) : undefined
        ), nextFps, ownerObject);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSet2DLoop(node, runtime) {
        const materialName = runtime.resolveData(node, 'materialName');
        const animationName = runtime.resolveData(node, 'animationName');
        const ownerObject = runtime.resolve2DAnimationOwner(node);
        runtime.resolve2DAnimationTargetsWithDiagnostics(node, materialName, animationName, ownerObject);
        const nextLoop = !!runtime.resolveData(node, 'loop');
        runtime.apply2DAnimationMutation(materialName, animationName, ({ animation }) => {
            if (!animation) return false;
            animation.loop = nextLoop;
            return true;
        }, { ownerObject });

        const data = this._ensureNodeData(node);
        data.loop = runtime.read2DAnimationValue(materialName, animationName, ({ animation }) => (
            animation ? !!animation.loop : undefined
        ), nextLoop, ownerObject);
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleSet2DFlip(node, runtime) {
        const materialName = runtime.resolveData(node, 'materialName');
        const ownerObject = runtime.resolve2DAnimationOwner(node);
        runtime.resolve2DAnimationTargetsWithDiagnostics(node, materialName, '', ownerObject);
        const nextFlipX = !!runtime.resolveData(node, 'flipX');
        const nextFlipY = !!runtime.resolveData(node, 'flipY');
        const data = this._ensureNodeData(node);

        let appliedLocalFlip = false;
        if (ownerObject && this.engine && typeof this.engine.setGameObjectMaterialLayerSpriteFlip === 'function') {
            const targets = runtime.collect2DAnimationLayerTargets(materialName, '', ownerObject);
            targets.forEach(({ material, layerIndex, gameObject }) => {
                if (!gameObject) return;
                if (this.engine.setGameObjectMaterialLayerSpriteFlip(gameObject, material, layerIndex, nextFlipX, nextFlipY)) {
                    appliedLocalFlip = true;
                }
            });
        }

        if (!appliedLocalFlip) {
            runtime.apply2DAnimationMutation(materialName, '', ({ layer }) => {
                if (!layer) return false;
                layer.flipX = nextFlipX;
                layer.flipY = nextFlipY;
                return true;
            }, { ownerObject });
        }

        if (ownerObject && this.engine && typeof this.engine.getMaterialLayerSpriteFlipState === 'function') {
            const targets = runtime.collect2DAnimationLayerTargets(materialName, '', ownerObject);
            let resolvedFlipState = null;
            for (let i = 0; i < targets.length; i++) {
                const target = targets[i];
                const flipState = this.engine.getMaterialLayerSpriteFlipState(target.material, target.layerIndex, {
                    gameObjectRef: target.gameObject || ownerObject
                });
                if (flipState) {
                    resolvedFlipState = flipState;
                    break;
                }
            }
            data.flipX = resolvedFlipState ? !!resolvedFlipState.flipX : nextFlipX;
            data.flipY = resolvedFlipState ? !!resolvedFlipState.flipY : nextFlipY;
        } else {
            data.flipX = runtime.read2DAnimationValue(materialName, '', ({ layer }) => (
                layer ? !!layer.flipX : undefined
            ), nextFlipX, ownerObject);
            data.flipY = runtime.read2DAnimationValue(materialName, '', ({ layer }) => (
                layer ? !!layer.flipY : undefined
            ), nextFlipY, ownerObject);
        }

        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    handleNode(node, runtime = {}) {
        if (!node || !node.type) return { handled: false, stop: false };

        if (node.type === 'EDGE-set-2d-animation') return this._handleSet2DAnimation(node, runtime);
        if (node.type === 'EDGE-set-position') return this._handleSetPosition(node, runtime);
        if (node.type === 'EDGE-set-rotation') return this._handleSetRotation(node, runtime);
        if (node.type === 'EDGE-set-scale') return this._handleSetScale(node, runtime);
        if (node.type === 'EDGE-set-2d-frame') return this._handleSet2DFrame(node, runtime);
        if (node.type === 'EDGE-stop-2d-animation') return this._handleStop2DAnimation(node, runtime);
        if (node.type === 'EDGE-set-2d-animation-playback') return this._handleSet2DAnimationPlayback(node, runtime);
        if (node.type === 'EDGE-set-2d-frame-range') return this._handleSet2DFrameRange(node, runtime);
        if (node.type === 'EDGE-set-2d-fps') return this._handleSet2DFps(node, runtime);
        if (node.type === 'EDGE-set-2d-loop') return this._handleSet2DLoop(node, runtime);
        if (node.type === 'EDGE-set-2d-flip') return this._handleSet2DFlip(node, runtime);

        return { handled: false, stop: false };
    }
}
