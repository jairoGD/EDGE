import * as THREE from 'three';

export class ActionPlaybackService {
    _normalizeActionName(value) {
        return String(value == null ? '' : value).trim().toLowerCase();
    }

    _matchesActionName(expectedName, candidateName) {
        const expected = this._normalizeActionName(expectedName);
        const candidate = this._normalizeActionName(candidateName);
        if (expected) return expected === candidate;
        return !!candidate;
    }

    _consumeActionVersionPulse(nodeData, keyPrefix, versionValue, markAsSeen = true) {
        if (!nodeData) return false;
        const currentVersion = Number(versionValue) || 0;
        const seenKey = `_EDGEPlayActionSeen${keyPrefix}Version`;
        const seenVersion = Number(nodeData[seenKey]) || 0;
        if (currentVersion < seenVersion) {
            // Runtime was reset (new play session/reload) while node data was reused.
            // Realign counters so future pulses are detected normally.
            if (markAsSeen) nodeData[seenKey] = currentVersion;
            return false;
        }
        const changed = currentVersion > seenVersion;
        if (markAsSeen && changed) nodeData[seenKey] = currentVersion;
        if (!changed && markAsSeen && !Number.isFinite(Number(nodeData[seenKey]))) nodeData[seenKey] = currentVersion;
        return changed;
    }

    estimateActionFrameRate(action) {
        if (!action) return 30;
        const cached = Number(action._EDGEEstimatedFps);
        if (Number.isFinite(cached) && cached > 0) return cached;

        const clip = (typeof action.getClip === 'function') ? action.getClip() : null;
        if (!clip || !Array.isArray(clip.tracks)) {
            action._EDGEEstimatedFps = 30;
            return 30;
        }

        let minStep = Infinity;
        clip.tracks.forEach((track) => {
            if (!track || !track.times || track.times.length < 2) return;
            const times = track.times;
            for (let i = 1; i < times.length; i++) {
                const dt = Number(times[i]) - Number(times[i - 1]);
                if (!Number.isFinite(dt) || dt <= 1e-5) continue;
                if (dt < minStep) minStep = dt;
            }
        });

        const estimated = Number.isFinite(minStep) && minStep > 0
            ? Math.min(240, Math.max(1, Math.round(1 / minStep)))
            : 30;
        action._EDGEEstimatedFps = estimated;
        return estimated;
    }

    _resolveBestRunningAction(target) {
        if (!target || !target.actions) return { name: '', action: null };
        let bestReplaceName = '';
        let bestReplaceAction = null;
        let bestReplaceWeight = -1;
        let bestOverlayName = '';
        let bestOverlayAction = null;
        let bestOverlayWeight = -1;

        Object.keys(target.actions).forEach((actionName) => {
            const action = target.actions[actionName];
            if (!action) return;
            const runtime = target._actionRuntime instanceof Map ? target._actionRuntime.get(actionName) : null;
            if (runtime && runtime.exiting) return;
            const running = (typeof action.isRunning === 'function') ? action.isRunning() : !!action.enabled;
            if (!running) return;
            const weight = (typeof action.getEffectiveWeight === 'function')
                ? (Number(action.getEffectiveWeight()) || 0)
                : (Number(action.weight) || 0);
            if (runtime && runtime.mode === 'overlay') {
                if (weight > bestOverlayWeight) {
                    bestOverlayWeight = weight;
                    bestOverlayName = actionName;
                    bestOverlayAction = action;
                }
            } else if (weight > bestReplaceWeight) {
                bestReplaceWeight = weight;
                bestReplaceName = actionName;
                bestReplaceAction = action;
            }
        });

        return {
            name: bestReplaceName || bestOverlayName,
            action: bestReplaceAction || bestOverlayAction
        };
    }

    getPlayActionStatus(target, actionName, nodeData = null) {
        const fallback = { currentFrame: 0, finished: false };
        if (!target) return fallback;

        if (target.__EDGEGUIWidgetRef === true && typeof target.getActionStatus === 'function') {
            const status = target.getActionStatus(actionName) || fallback;
            if (nodeData) {
                const currentSelectionKey = this._normalizeActionName(actionName);
                const previousSelectionKey = this._normalizeActionName(nodeData._EDGEPlayActionSelectionKey);
                if (currentSelectionKey !== previousSelectionKey) {
                    nodeData._EDGEPlayActionSelectionKey = currentSelectionKey;
                    nodeData._EDGEPlayActionSeenLoopVersion = Number(status.loopVersion) || 0;
                    nodeData._EDGEPlayActionSeenFinishedVersion = Number(status.finishedVersion) || 0;
                }
            }
            const loopPulse = this._consumeActionVersionPulse(nodeData, 'Loop', status.loopVersion, true);
            const finishedPulse = this._consumeActionVersionPulse(nodeData, 'Finished', status.finishedVersion, true);
            return {
                currentFrame: Number(status.currentFrame) || 0,
                finished: nodeData ? (!!finishedPulse || !!loopPulse) : !!status.finished
            };
        }

        if (!target.mesh) return fallback;

        const resolvedName = actionName == null ? '' : String(actionName).trim();
        let action = null;
        let inferredActionName = '';
        if (resolvedName && target.actions && target.actions[resolvedName]) {
            action = target.actions[resolvedName];
            inferredActionName = resolvedName;
        } else if (target._activeAction && (!resolvedName || target._activeActionName === resolvedName)) {
            action = target._activeAction;
            inferredActionName = typeof target._activeActionName === 'string' ? target._activeActionName : '';
        } else if (!resolvedName) {
            const best = this._resolveBestRunningAction(target);
            action = best.action;
            inferredActionName = best.name;
        }
        if (!action) return fallback;
        const activeActionName = typeof target._activeActionName === 'string' ? target._activeActionName : '';
        if (!inferredActionName) {
            inferredActionName = Object.keys(target.actions || {}).find((key) => target.actions[key] === action) || activeActionName;
        }
        const selectedActionName = resolvedName || inferredActionName || activeActionName;

        if (nodeData) {
            const currentSelectionKey = this._normalizeActionName(selectedActionName || inferredActionName || activeActionName);
            const previousSelectionKey = this._normalizeActionName(nodeData._EDGEPlayActionSelectionKey);
            if (currentSelectionKey !== previousSelectionKey) {
                nodeData._EDGEPlayActionSelectionKey = currentSelectionKey;
                nodeData._EDGEPlayActionSeenLoopVersion = Number(target._actionLoopVersion) || 0;
                nodeData._EDGEPlayActionSeenFinishedVersion = Number(target._actionFinishedVersion) || 0;
                nodeData._EDGEPlayActionPrevFrame = NaN;
                nodeData._EDGEPlayActionAwaitingStart = false;
                nodeData._EDGEPlayActionStartGuardInitialized = false;
                nodeData._EDGEPlayActionStartGuardNeedsDeparture = false;
                nodeData._EDGEPlayActionStartGuardBaselineFrame = NaN;
                nodeData._EDGEPlayActionStartGuardBaselineTime = NaN;
            }
        }

        const clip = (typeof action.getClip === 'function') ? action.getClip() : null;
        const duration = Number(clip && clip.duration) || 0;
        const rawTime = Number(action.time) || 0;
        const safeTime = duration > 0
            ? Math.max(0, Math.min(rawTime, duration))
            : Math.max(0, rawTime);
        const fps = this.estimateActionFrameRate(action);
        const totalFrames = Math.max(1, Math.round(Math.max(0, duration) * fps));
        const currentFrame = Math.max(0, Math.min(totalFrames - 1, Math.floor(safeTime * fps)));

        const isLoopOnce = action.loop === THREE.LoopOnce;
        const running = (typeof action.isRunning === 'function')
            ? action.isRunning()
            : !!action.enabled;
        const reachedEnd = duration > 0 ? safeTime >= (duration - 1e-3) : false;

        const loopPulse = this._consumeActionVersionPulse(nodeData, 'Loop', target._actionLoopVersion, false)
            && this._matchesActionName(selectedActionName, target._lastLoopedActionName);
        const finishedPulse = this._consumeActionVersionPulse(nodeData, 'Finished', target._actionFinishedVersion, false)
            && this._matchesActionName(selectedActionName, target._lastFinishedActionName);

        let wrapPulse = false;
        if (nodeData && !isLoopOnce && totalFrames > 1) {
            const prevFrame = Number(nodeData._EDGEPlayActionPrevFrame);
            if (Number.isFinite(prevFrame)) {
                const effectiveTimeScale = (typeof action.getEffectiveTimeScale === 'function')
                    ? Number(action.getEffectiveTimeScale())
                    : Number(action.timeScale);
                const forward = !Number.isFinite(effectiveTimeScale) || effectiveTimeScale >= 0;
                wrapPulse = forward
                    ? (currentFrame + 1 < prevFrame)
                    : (currentFrame > prevFrame + 1);
            }
            nodeData._EDGEPlayActionPrevFrame = currentFrame;
        }

        const rawFinished = !!loopPulse || !!finishedPulse || !!wrapPulse || (!!isLoopOnce && (!running || reachedEnd));
        let finished = rawFinished;

        if (nodeData && isLoopOnce) {
            const runVersion = Number(nodeData._EDGEPlayActionRunVersion) || 0;
            const finishedRunVersion = Number(nodeData._EDGEPlayActionFinishedRunVersion) || 0;
            let awaitingStart = !!nodeData._EDGEPlayActionAwaitingStart;
            const pulseNow = !!loopPulse || !!finishedPulse || !!wrapPulse;

            if (awaitingStart) {
                const guardInitialized = !!nodeData._EDGEPlayActionStartGuardInitialized;
                if (!guardInitialized) {
                    nodeData._EDGEPlayActionStartGuardInitialized = true;
                    nodeData._EDGEPlayActionStartGuardNeedsDeparture = (!running || reachedEnd);
                    nodeData._EDGEPlayActionStartGuardBaselineFrame = currentFrame;
                    nodeData._EDGEPlayActionStartGuardBaselineTime = safeTime;
                } else {
                    const needsDeparture = !!nodeData._EDGEPlayActionStartGuardNeedsDeparture;
                    const baselineFrame = Number(nodeData._EDGEPlayActionStartGuardBaselineFrame);
                    const baselineTime = Number(nodeData._EDGEPlayActionStartGuardBaselineTime);
                    const frameChanged = Number.isFinite(baselineFrame)
                        ? currentFrame !== baselineFrame
                        : false;
                    const timeChanged = Number.isFinite(baselineTime)
                        ? Math.abs(safeTime - baselineTime) > 1e-4
                        : false;
                    const leftTerminalPose = !!running && (!reachedEnd || currentFrame < (totalFrames - 1));
                    const canConsiderStarted = needsDeparture
                        ? (leftTerminalPose || frameChanged || timeChanged || pulseNow)
                        : (!!running || frameChanged || timeChanged || pulseNow);

                    if (canConsiderStarted) {
                        awaitingStart = false;
                        nodeData._EDGEPlayActionAwaitingStart = false;
                        nodeData._EDGEPlayActionStartGuardInitialized = false;
                    }
                }
            }

            if (!rawFinished) {
                finished = false;
            } else {
                const hasRunContext = runVersion > 0;
                const alreadyEmittedForRun = hasRunContext && finishedRunVersion >= runVersion;
                if (!hasRunContext || awaitingStart || alreadyEmittedForRun) {
                    finished = false;
                } else {
                    finished = true;
                    nodeData._EDGEPlayActionFinishedRunVersion = runVersion;
                }
            }
        }

        // Mark versions as consumed after evaluating both pulses in this call.
        this._consumeActionVersionPulse(nodeData, 'Loop', target._actionLoopVersion, true);
        this._consumeActionVersionPulse(nodeData, 'Finished', target._actionFinishedVersion, true);

        return { currentFrame, finished };
    }
}
