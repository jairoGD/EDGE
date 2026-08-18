export class AudioNodeExecutionService {
    constructor(engine) {
        this.engine = engine;
    }

    _emitUnavailableApi(runtime, node, apiName) {
        runtime.emitLogicDiagnostic('warn', 'logic.api.unavailable', {
            api: apiName
        }, {
            nodeLabel: runtime.describeNode(node)
        });
    }

    _emitMissingSoundPath(runtime, node) {
        runtime.emitLogicDiagnostic('warn', 'logic.playSound.missingPath', {}, {
            nodeLabel: runtime.describeNode(node)
        });
    }

    _handlePlaySound(node, runtime) {
        const hasSoundPath = runtime.hasInputLink(node, 'soundPath') || (
            node.data &&
            node.data.soundPath !== undefined &&
            String(node.data.soundPath).trim() !== ''
        );

        if (hasSoundPath) {
            const soundPathRaw = runtime.resolveData(node, 'soundPath');
            const soundPath = soundPathRaw == null ? '' : String(soundPathRaw).trim();
            if (soundPath) {
                const originInput = runtime.resolveData(node, 'origin');
                const spatial = runtime.resolveData(node, 'spatial');
                const volume = runtime.resolveData(node, 'volume');
                const loop = runtime.resolveData(node, 'loop');
                const playbackRate = runtime.resolveData(node, 'playbackRate');
                const refDistance = runtime.resolveData(node, 'refDistance');
                const maxDistance = runtime.resolveData(node, 'maxDistance');
                const rolloffFactor = runtime.resolveData(node, 'rolloffFactor');
                const coneInner = runtime.resolveData(node, 'coneInner');
                const coneOuter = runtime.resolveData(node, 'coneOuter');
                const coneOuterGain = runtime.resolveData(node, 'coneOuterGain');
                const stopPrevious = runtime.resolveData(node, 'stopPrevious');
                const offset = runtime.resolveData(node, 'offset');
                const origin = runtime.resolveTargetFromInput(node, 'origin', originInput, true);
                const logicApi = this.engine && this.engine.logic ? this.engine.logic : null;
                if (logicApi && typeof logicApi.playSound === 'function') {
                    logicApi.playSound(soundPath, origin, {
                        spatial: !!spatial,
                        volume: Number(volume),
                        loop: !!loop,
                        playbackRate: Number(playbackRate),
                        refDistance: Number(refDistance),
                        maxDistance: Number(maxDistance),
                        rolloffFactor: Number(rolloffFactor),
                        coneInner: Number(coneInner),
                        coneOuter: Number(coneOuter),
                        coneOuterGain: Number(coneOuterGain),
                        stopPrevious: !!stopPrevious,
                        offset: {
                            x: Number(offset && offset.x),
                            y: Number(offset && offset.y),
                            z: Number(offset && offset.z)
                        }
                    });
                } else {
                    this._emitUnavailableApi(runtime, node, 'logic.playSound');
                }
            } else {
                this._emitMissingSoundPath(runtime, node);
            }
        } else {
            this._emitMissingSoundPath(runtime, node);
        }

        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    _handleStopSound(node, runtime) {
        const soundPathRaw = runtime.resolveData(node, 'soundPath');
        const soundPath = soundPathRaw == null ? '' : String(soundPathRaw).trim();
        const originInput = runtime.resolveData(node, 'origin');
        const origin = runtime.resolveTargetFromInput(node, 'origin', originInput, false);
        const audioApi = this.engine && this.engine.logic ? this.engine.logic.Audio : null;
        if (audioApi && typeof audioApi.stop === 'function') {
            const options = {};
            if (soundPath) options.path = soundPath;
            if (origin && origin.mesh) options.origin = origin;
            audioApi.stop(options);
        } else {
            this._emitUnavailableApi(runtime, node, 'logic.Audio.stop');
        }
        runtime.followExec('execOut');
        return { handled: true, stop: true };
    }

    handleNode(node, runtime = {}) {
        if (!node || !node.type) return { handled: false, stop: false };
        if (node.type === 'EDGE-play-sound') return this._handlePlaySound(node, runtime);
        if (node.type === 'EDGE-stop-sound') return this._handleStopSound(node, runtime);
        return { handled: false, stop: false };
    }
}
