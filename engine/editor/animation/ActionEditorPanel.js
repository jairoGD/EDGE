import {
    ActionClipModel,
    getTrackInterpolation,
    getSupportedTrackInterpolations
} from './ActionClipModel.js?v=22';
import { ActionTimelineView } from './ActionTimelineView.js?v=57';
import { ACTION_PLAYBACK_REFERENCE_FPS } from './ActionTimelineTiming.js';
import {
    ActionSourceModel,
    applyActionSourceTargetPreview,
    buildActionSourceBindingClip,
    calculateActionSourceDuration,
    evaluateActionSource,
    evaluateActionSourcePropertyStrips,
    isActionSourceData,
    normalizeActionSourceData,
    remapActionSourceCombineKeyframes,
    simplifyBakedTrack
} from './ActionSourceModel.js?v=32';
import { chooseRedoHistory, chooseUndoHistory } from '../history/HistoryOrder.js?v=1';
import { createPoseBreakdownContext, samplePoseBreakdown } from './PoseBreakdowner.js?v=2';
import { applyAnimOffsetPlan, animOffsetWeight, collectAnimOffsetDeltas, planAnimOffset } from './AnimOffset.js?v=3';
import {
    applyBoneConstraintAnimatedProperty,
    getBoneConstraintAnimatedPropertyKey,
    readBoneConstraintAnimatedProperty
} from './BoneConstraintPropertyRegistry.js?v=8';
import {
    bakeActionSourceBones,
    resolveBakedActionPath
} from './ActionSourceBake.js?v=2';
import {
    ACTION_KEYING_SETS,
    applyActionTargetPreview,
    areActionTargetIKChannelsCurrent,
    buildActionTargetChannels,
    captureActionTargetState,
    extendActionTargetState,
    filterActionTargetKeyingChannelsForSelection,
    getActionKeyingTargetLabelsForSelection,
    restoreActionTargetState,
    sampleActionTrack,
    validateActionTargetCompatibility
} from './ActionTargetBinding.js?v=25';
import { ActionEditorAssociationStore } from './ActionEditorAssociationStore.js?v=5';
import { createActionEditorActionPicker } from './ActionEditorActionPicker.js?v=3';
import { resolveCameraMarkerObject } from '../../shared/CameraMarkerTrack.js?v=1';
import { CameraMarkerCommand } from './CameraMarkerCommand.js?v=1';
import { TimelineMarkerCommand } from './TimelineMarkerCommand.js?v=1';
import { collectActionBakeTracks, makeActionBakeFrames, readGlobalActionBakeTransform } from './ActionSelectionBake.js?v=2';
import {
    collectBonePhysicsBakeTracks,
    collectSeamlessBonePhysicsBakeTracks,
    enableSelectedBonePhysicsSimulation,
    getBonePhysicsBakeChannelNames,
    suggestBonePhysicsWarmupCycles,
    withFreshBonePhysicsBakeRuntimes
} from './ActionBonePhysicsBake.js?v=7';
import { applyActionEditorScenePreview } from './ActionEditorScenePreview.js?v=8';
import { getActionEditorWorkingSet } from './ActionEditorWorkingSet.js?v=1';
import { applyActionChildOfInverses, getActionChildOfInverseBaselines } from './ActionChildOfInverse.js?v=2';
import { applyActionConstraintEnabledStates } from './ActionConstraintEnabledStates.js?v=1';
import { disableActiveBoneConstraints } from './ActionBoneConstraintActivation.js?v=1';
import {
    collectActiveActionConstraintTypes,
    resolveActionConstraintBakeTypes,
    withActionConstraintBakeSelection
} from './ActionConstraintBake.js?v=1';
import { showActionConstraintBakeDialog } from './ActionConstraintBakeDialog.js?v=2';
import { createActionSourceFromClip, findAvailableActionSourcePath } from './ActionSourceConversion.js?v=3';
import { bakeWidgetActionSource } from './ActionWidgetBake.js?v=3';
import { captureActionFbxRestPose, exportActionFbx, resolveFbxPath } from './ActionFbxExport.js?v=11';
import { showActionFbxExportDialog } from './ActionFbxExportDialog.js?v=3';
import { loadActionFbxClip } from './ActionFbxClipSelection.js?v=3';
import { getProjectGUIEditorSingleton } from '../gui/GUIEditor.js?v=75';

const STYLE_ID = 'edge-action-editor-styles';
const GLOBAL_TIMELINE_STATE_KEY = '__edgeActionEditorGlobalTimeline';
let keyframeClipboard = null;

function getGlobalTimelineState() {
    const existing = window[GLOBAL_TIMELINE_STATE_KEY];
    if (existing?.listeners instanceof Set) {
        if (!(existing.fpsListeners instanceof Set)) existing.fpsListeners = new Set();
        if (!(existing.playingSources instanceof Set)) existing.playingSources = new Set();
        if (!Number.isFinite(Number(existing.fps))) existing.fps = null;
        if (typeof existing.projectRoot !== 'string') existing.projectRoot = '';
        return existing;
    }
    const state = { time: 0, fps: null, projectRoot: '', listeners: new Set(), fpsListeners: new Set(), playingSources: new Set() };
    window[GLOBAL_TIMELINE_STATE_KEY] = state;
    return state;
}

function publishGlobalTimelineFps(state, fps, source) {
    const nextFps = Math.max(1, Math.min(240, Math.round(Number(fps) || 60)));
    state.fps = nextFps;
    state.fpsListeners.forEach((listener) => listener(nextFps, source));
    return nextFps;
}

function publishGlobalTimelineTime(state, time, source) {
    const nextTime = Math.max(0, Number(time) || 0);
    state.time = nextTime;
    state.listeners.forEach((listener) => listener(nextTime, source));
    return nextTime;
}

function actionTransformPropertyOrder(property) {
    return ['position', 'quaternion', 'scale'].indexOf(String(property || ''));
}

export function collectDirectActionTransformChildren(channels, sourceTargetLabel) {
    const targets = new Map();
    (Array.isArray(channels) ? channels : []).forEach((channel) => {
        if (!channel?.isTransformChannel || !channel.transformTarget || !channel.targetLabel) return;
        let target = targets.get(channel.targetLabel);
        if (!target) {
            target = {
                label: channel.targetLabel,
                object: channel.transformTarget,
                kind: channel.transformTargetKind || 'object',
                channels: new Map(),
                getParent: channel.getTransformParent,
                getWorldMatrix: channel.getTransformWorldMatrix
            };
            targets.set(channel.targetLabel, target);
        }
        target.channels.set(channel.property, channel);
    });
    const source = targets.get(String(sourceTargetLabel || '')) || null;
    if (!source) return { source: null, children: [] };
    const children = Array.from(targets.values()).filter((target) => (
        target !== source
        && target.object !== source.object
        && (typeof target.getParent === 'function' ? target.getParent() : target.object?.parent) === source.object
    ));
    return { source, children };
}

export function replaceBakedActionTrackRange(clip, bakedTracks, startTime, endTime) {
    if (!clip || !Array.isArray(clip.tracks)) return false;
    const minimum = Math.min(Number(startTime) || 0, Number(endTime) || 0);
    const maximum = Math.max(Number(startTime) || 0, Number(endTime) || 0);
    let changed = false;
    (Array.isArray(bakedTracks) ? bakedTracks : []).forEach((bakedTrack) => {
        if (!bakedTrack?.name || !Array.isArray(bakedTrack.times) || !bakedTrack.times.length) return;
        let track = clip.tracks.find((candidate) => candidate.name === bakedTrack.name);
        if (!track) {
            clip.tracks.push({
                name: bakedTrack.name,
                type: bakedTrack.type,
                interpolation: 2301,
                times: bakedTrack.times.slice(),
                values: bakedTrack.values.slice()
            });
            changed = true;
            return;
        }
        const stride = track.times.length
            ? Math.max(1, Math.floor(track.values.length / track.times.length))
            : (bakedTrack.type === 'quaternion' ? 4 : 3);
        const entries = [];
        track.times.forEach((time, keyIndex) => {
            const numericTime = Number(time) || 0;
            if (numericTime >= minimum - 1e-7 && numericTime <= maximum + 1e-7) return;
            entries.push({
                time: numericTime,
                values: track.values.slice(keyIndex * stride, (keyIndex + 1) * stride),
                handles: Array.isArray(track.edgeBezierHandles) ? track.edgeBezierHandles[keyIndex] || null : null,
                keyInterpolation: Array.isArray(track.edgeKeyInterpolations) ? track.edgeKeyInterpolations[keyIndex] ?? null : null,
                baked: false
            });
        });
        bakedTrack.times.forEach((time, keyIndex) => entries.push({
            time: Number(time) || 0,
            values: bakedTrack.values.slice(keyIndex * stride, (keyIndex + 1) * stride),
            handles: null,
            keyInterpolation: 2301,
            baked: true
        }));
        entries.sort((left, right) => left.time - right.time || Number(left.baked) - Number(right.baked));
        track.times = entries.map((entry) => entry.time);
        track.values = entries.flatMap((entry) => entry.values);
        if (Array.isArray(track.edgeBezierHandles) || entries.some((entry) => entry.handles)) {
            track.edgeBezierHandles = entries.map((entry) => entry.handles);
        }
        if (Number(track.interpolation) !== 2301 || Array.isArray(track.edgeKeyInterpolations)) {
            track.edgeKeyInterpolations = entries.map((entry) => entry.keyInterpolation);
        }
        changed = true;
    });
    return changed;
}

function ensureStyles() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
        .action-editor-root { display:flex; flex-direction:column; width:100%; height:100%; min-width:0; min-height:0; background:#17191d; color:var(--editor-text, #ddd); font:12px Arial,sans-serif; }
        .action-editor-toolbar { display:flex; align-items:center; gap:6px; min-height:34px; padding:4px 7px; box-sizing:border-box; background:var(--editor-surface-2, #25272c); border-bottom:1px solid var(--editor-border, #3a3d43); flex-wrap:wrap; }
        .action-editor-toolbar .gc-btn-small { min-height:24px; }
        .action-editor-selection-filter { width:26px; min-width:26px; padding:0; display:inline-flex; align-items:center; justify-content:center; }
        .action-editor-selection-filter.is-active { color:var(--editor-toggle-active-text, #fff); background:var(--editor-toggle-active, #2563eb); border-color:var(--editor-toggle-active, #2563eb); }
        .action-editor-selection-filter-icon { width:14px; height:14px; display:block; background:currentColor; -webkit-mask:url('engine/editor/ui/icons/cursor-select.svg') center/contain no-repeat; mask:url('engine/editor/ui/icons/cursor-select.svg') center/contain no-repeat; }
        .action-editor-file { min-width:130px; max-width:280px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-weight:700; margin-left:auto; }
        .action-editor-separator { width:1px; height:20px; background:var(--editor-border, #444); margin:0 2px; }
        .action-editor-toolbar-menu-wrap { position:relative; display:inline-flex; align-items:center; }
        .action-editor-toolbar-menu-button[aria-expanded="true"] { background:var(--editor-surface-3, #343840); }
        .action-editor-toolbar-menu { position:fixed; z-index:10002; min-width:180px; display:none; flex-direction:column; gap:2px; padding:6px; box-sizing:border-box; background:var(--editor-surface-1, #202226); border:1px solid var(--editor-border-strong, #4a4d54); border-radius:6px; box-shadow:0 8px 24px rgba(0,0,0,.35); }
        .action-editor-toolbar-menu.is-open { display:flex; }
        .action-editor-toolbar-menu-item { width:100%; min-height:27px; padding:5px 8px; box-sizing:border-box; border:0; border-radius:4px; background:transparent; color:var(--editor-text, #ddd); text-align:left; cursor:pointer; font-size:11px; }
        .action-editor-toolbar-menu-item:hover:not(:disabled), .action-editor-toolbar-menu-item:focus-visible:not(:disabled) { background:#373a41; outline:none; }
        .action-editor-toolbar-menu-item:disabled { color:var(--editor-text-muted, #777); cursor:default; opacity:.55; }
        .action-editor-field { display:inline-flex; align-items:center; gap:4px; color:var(--editor-text-muted, #aaa); white-space:nowrap; }
        .action-editor-root input[type="checkbox"] { accent-color:var(--editor-toggle-active, #2563eb); }
        .action-editor-toolbar .gc-btn-small.is-active { color:var(--editor-toggle-active-text, #fff); background:var(--editor-toggle-active, #2563eb); border-color:var(--editor-toggle-active, #2563eb); }
        .action-editor-field input[type="number"] { width:68px; height:24px; box-sizing:border-box; color:var(--editor-text, #ddd); background:var(--editor-surface-1, #191b20); border:1px solid var(--editor-border, #444); border-radius:3px; padding:2px 5px; }
        .action-editor-preview-range { display:inline-flex; align-items:center; gap:5px; }
        .action-editor-preview-toggle { width:25px; height:24px; padding:3px; border:1px solid var(--editor-border, #444); border-radius:3px; background:var(--editor-surface-1, #191b20); color:var(--editor-text-muted, #999); cursor:pointer; }
        .action-editor-preview-toggle.is-active { color:var(--editor-toggle-active-text, #fff); border-color:var(--editor-toggle-active, #2563eb); background:var(--editor-toggle-active, #2563eb); }
        .action-editor-preview-icon { display:block; width:16px; height:16px; background:currentColor; -webkit-mask:url('engine/editor/ui/icons/clock.svg') center / contain no-repeat; mask:url('engine/editor/ui/icons/clock.svg') center / contain no-repeat; }
        .action-editor-offset-toggle { min-width:72px; height:24px; padding:0 7px; border:1px solid var(--editor-border, #444); border-radius:3px; background:var(--editor-surface-1, #191b20); color:var(--editor-text-muted, #999); cursor:pointer; font:inherit; }
        .action-editor-offset-toggle.is-active { color:var(--editor-toggle-active-text, #fff); border-color:var(--editor-toggle-active, #2563eb); background:var(--editor-toggle-active, #2563eb); }
        .action-editor-offset-fade-status { color:var(--editor-accent, #568bd8); font-size:11px; white-space:nowrap; }
        .action-editor-preview-field input[type="number"] { width:57px; }
        .action-editor-field select { height:24px; min-width:96px; color:var(--editor-text, #ddd); background:var(--editor-surface-1, #191b20); border:1px solid var(--editor-border, #444); border-radius:3px; }
        .action-editor-keying select { width:96px; max-width:22vw; font-size:11px; }
        .action-editor-picker { display:inline-flex; align-items:center; }
        .action-editor-picker-trigger { width:115px; max-width:30vw; height:24px; display:flex; align-items:center; gap:4px; padding:0 5px; color:var(--editor-text, #ddd); background:var(--editor-surface-1, #191b20); border:1px solid var(--editor-border, #444); border-radius:3px; font-size:11px; text-align:left; cursor:pointer; }
        .action-editor-picker-trigger:disabled { opacity:.55; cursor:default; }
        .action-editor-picker-name { flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .action-editor-picker-chevron { flex:none; color:var(--editor-text-muted, #999); }
        .action-editor-picker-icon { width:14px; height:14px; flex:none; display:inline-block; background:var(--editor-text-soft); -webkit-mask:var(--action-icon) center / contain no-repeat; mask:var(--action-icon) center / contain no-repeat; }
        .action-editor-picker-icon[hidden] { display:none; }
        .action-editor-picker-menu { position:fixed; z-index:10004; width:250px; max-width:calc(100vw - 8px); padding:6px; box-sizing:border-box; background:var(--editor-surface-1, #202226); border:1px solid var(--editor-border-strong, #4a4d54); border-radius:5px; box-shadow:0 8px 24px rgba(0,0,0,.4); }
        .action-editor-picker-menu[hidden] { display:none; }
        .action-editor-picker-search { width:100%; height:27px; box-sizing:border-box; padding:3px 7px; color:var(--editor-text, #ddd); background:var(--editor-surface-1, #191b20); border:1px solid var(--editor-border, #444); border-radius:3px; font-size:11px; }
        .action-editor-picker-list { max-height:min(300px, 55vh); overflow-y:auto; margin-top:5px; }
        .action-editor-picker-option { width:100%; min-height:25px; display:flex; align-items:center; gap:7px; padding:3px 6px; border:0; border-radius:3px; background:transparent; color:var(--editor-text, #ddd); font-size:11px; text-align:left; cursor:pointer; }
        .action-editor-picker-option:hover, .action-editor-picker-option:focus-visible, .action-editor-picker-option[aria-selected="true"] { background:var(--editor-accent-bg, #2d3b53); outline:none; }
        .action-editor-picker-option-name { flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .action-editor-picker-empty { color:var(--editor-text-muted, #999); font-size:10px; }
        .action-editor-picker-empty { padding:8px 6px; }
        .action-editor-create-wrap { position:relative; display:inline-flex; align-items:center; }
        .action-editor-create-button { width:24px; min-width:24px; height:24px; padding:0; display:inline-flex; align-items:center; justify-content:center; font-size:17px; line-height:1; font-weight:400; }
        .action-editor-create-popover { position:absolute; z-index:10003; top:calc(100% + 5px); left:0; display:flex; align-items:center; gap:5px; padding:7px; background:var(--editor-surface-1, #202226); border:1px solid var(--editor-border-strong, #4a4d54); border-radius:5px; box-shadow:0 8px 24px rgba(0,0,0,.35); }
        .action-editor-create-popover[hidden] { display:none; }
        .action-editor-create-popover input { width:180px; height:25px; box-sizing:border-box; padding:2px 6px; color:var(--editor-text, #ddd); background:var(--editor-surface-1, #191b20); border:1px solid var(--editor-border, #444); border-radius:3px; }
        .action-editor-create-popover button { height:25px; padding:0 8px; white-space:nowrap; }
        .action-editor-tabs { display:flex; align-items:flex-end; gap:2px; min-height:33px; padding:4px 7px 0; box-sizing:border-box; background:var(--editor-surface-2, #25272c); border-bottom:1px solid var(--editor-border, #3a3d43); }
        .action-editor-tab { min-width:110px; height:28px; border:1px solid transparent; border-bottom:0; border-radius:4px 4px 0 0; color:var(--editor-text-muted, #aaa); background:transparent; cursor:pointer; font-weight:700; }
        .action-editor-tab:hover { background:rgba(255,255,255,.05); color:var(--editor-text, #ddd); }
        .action-editor-tab.is-active { color:#fff; background:#30343b; border-color:var(--editor-border, #444); box-shadow:inset 0 2px 0 var(--editor-accent, #568bd8); }
        .action-editor-workspace { flex:1; min-width:0; min-height:0; position:relative; display:flex; flex-direction:row; overflow:hidden; }
        .action-editor-empty { position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:10px; color:var(--editor-text-muted, #999); background:#17191d; }
        .action-editor-new-form { display:flex; align-items:center; gap:6px; }
        .action-editor-new-form[hidden], .action-editor-empty-message[hidden] { display:none; }
        .action-editor-new-name { width:210px; height:27px; box-sizing:border-box; padding:4px 7px; border:1px solid var(--editor-border, #444); border-radius:3px; background:var(--editor-surface-1, #191b20); color:var(--editor-text, #ddd); }
        .action-editor-new-form button { height:27px; padding:0 10px; border:1px solid var(--editor-border-strong, #4a4d54); border-radius:3px; background:var(--editor-surface-3, #343840); color:var(--editor-text, #ddd); cursor:pointer; }
        .action-editor-new-form button:hover:not(:disabled) { background:#444a55; }
        .action-editor-new-form button:disabled { opacity:.55; cursor:default; }
        .action-layer-editor { width:clamp(250px, 22vw, 340px); max-width:40%; min-width:230px; min-height:0; flex:0 0 clamp(250px, 22vw, 340px); overflow-x:hidden; overflow-y:auto; border-left:1px solid var(--editor-border, #3a3d43); background:#181a1f; }
        .action-layer-toolbar { position:sticky; top:0; z-index:2; min-height:54px; display:flex; flex-direction:column; align-items:stretch; gap:5px; padding:6px; box-sizing:border-box; background:#24272d; border-bottom:1px solid #343840; }
        .action-layer-toolbar-title { color:#d9dce1; font-size:11px; font-weight:700; }
        .action-layer-toolbar-actions { position:relative; display:flex; align-items:center; gap:4px; min-width:0; }
        .action-layer-toolbar-actions .gc-btn-small { min-width:0; padding-left:6px; padding-right:6px; }
        .action-layer-merge-popover { position:absolute; z-index:4; top:calc(100% + 6px); right:0; width:250px; padding:10px; box-sizing:border-box; border:1px solid var(--editor-border-strong, #4a4d54); border-radius:6px; background:var(--editor-surface-1, #202226); box-shadow:0 8px 24px rgba(0,0,0,.4); color:var(--editor-text, #ddd); }
        .action-layer-merge-popover[hidden] { display:none; }
        .action-layer-merge-title { margin-bottom:9px; font-size:11px; font-weight:700; }
        .action-layer-merge-field { display:grid; grid-template-columns:88px minmax(0, 1fr) 44px; align-items:center; gap:6px; min-height:28px; font-size:10px; color:var(--editor-text-muted, #aaa); }
        .action-layer-merge-field input[type="range"] { width:100%; min-width:0; accent-color:var(--editor-accent, #568bd8); }
        .action-layer-merge-field input[type="number"] { width:100%; height:23px; box-sizing:border-box; padding:2px 5px; border:1px solid #454a54; border-radius:3px; background:#191b20; color:#d9dce1; }
        .action-layer-merge-field output { text-align:right; color:#d9dce1; font-variant-numeric:tabular-nums; }
        .action-layer-merge-check { display:flex; align-items:center; gap:7px; min-height:28px; color:#d9dce1; font-size:10px; }
        .action-layer-merge-actions { display:flex; justify-content:flex-end; gap:5px; padding-top:8px; border-top:1px solid #343840; }
        .action-motion-bake-popup { position:fixed; z-index:10005; width:290px; padding:11px; box-sizing:border-box; border:1px solid var(--editor-border-strong, #4a4d54); border-radius:6px; background:var(--editor-surface-1, #202226); box-shadow:0 10px 30px rgba(0,0,0,.48); color:var(--editor-text, #ddd); }
        .action-motion-bake-popup-title { margin-bottom:8px; font-size:12px; font-weight:700; }
        .action-motion-bake-popup .action-layer-merge-field { grid-template-columns:92px minmax(0, 1fr) 42px; }
        .action-motion-bake-components { display:grid; grid-template-columns:repeat(3, 1fr); gap:4px; margin:6px 0; }
        .action-motion-bake-source-pose { margin:7px 0; padding:6px 0; border:0; border-top:1px solid #343840; border-bottom:1px solid #343840; }
        .action-motion-bake-source-pose legend { padding:0 5px 0 0; color:#9da4af; font-size:10px; }
        .action-motion-bake-source-pose label { display:flex; align-items:center; gap:5px; min-height:23px; font-size:10px; }
        .action-selection-bake-fields { display:grid; grid-template-columns:78px 1fr; align-items:center; gap:6px; font-size:11px; margin:9px 0; }
        .action-selection-bake-fields input { min-width:0; width:100%; height:24px; box-sizing:border-box; padding:2px 6px; border:1px solid var(--editor-border, #454a54); border-radius:3px; background:var(--editor-bg, #191b20); color:var(--editor-text, #d9dce1); }
        .action-selection-bake-option { display:flex; align-items:center; gap:6px; min-height:23px; font-size:11px; }
        .action-selection-bake-option input { accent-color:var(--editor-accent, #568bd8); }
        .action-selection-bake-actions { display:flex; gap:6px; margin-top:10px; }
        .action-selection-bake-actions button { flex:1; }
        .action-layer-row { min-height:55px; display:grid; grid-template-columns:minmax(0, 1fr); grid-template-rows:auto auto; align-items:center; gap:5px; padding:7px; box-sizing:border-box; border-bottom:1px solid #292c32; color:#cfd3da; }
        .action-layer-row:hover { background:#22252b; }
        .action-layer-row.is-active { background:rgba(86,139,216,.18); box-shadow:inset 3px 0 0 var(--editor-accent, #568bd8); }
        .action-layer-row.is-muted { opacity:.58; }
        .action-layer-name { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; cursor:pointer; font-weight:700; }
        .action-layer-controls { display:flex; align-items:center; gap:3px; min-width:0; }
        .action-layer-mini { width:23px; min-width:23px; height:21px; padding:0; border:1px solid #454a54; border-radius:3px; background:#202329; color:#aeb4bf; cursor:pointer; font-size:9px; font-weight:700; }
        .action-layer-mini.is-active { color:var(--editor-toggle-active-text, #fff); background:var(--editor-toggle-active, #2563eb); border-color:var(--editor-toggle-active, #2563eb); }
        .action-layer-blend { min-width:70px; flex:1 1 auto; height:22px; color:#d9dce1; background:#191b20; border:1px solid #454a54; border-radius:3px; font-size:10px; }
        .action-layer-weight { width:48px; height:22px; box-sizing:border-box; color:#d9dce1; background:#191b20; border:1px solid #454a54; border-radius:3px; font-size:10px; }
        .action-editor-timeline-host { flex:1 1 auto; min-width:0; min-height:0; }
        .action-editor-status { display:flex; align-items:center; gap:12px; min-height:23px; padding:2px 8px; box-sizing:border-box; background:var(--editor-surface-2, #25272c); border-top:1px solid var(--editor-border, #3a3d43); color:var(--editor-text-muted, #aaa); font-size:11px; }
        .action-editor-status .is-dirty { color:#ffb84d; }
        .action-editor-status-selection { margin-left:auto; }
        .action-timeline-view { display:flex; width:100%; height:100%; min-width:0; min-height:0; }
        .action-timeline-tree-pane { width:270px; min-width:180px; max-width:45%; flex:0 0 270px; display:flex; flex-direction:column; min-height:0; border-right:1px solid var(--editor-border, #3a3d43); background:#1d1f24; resize:horizontal; overflow:hidden; }
        .action-timeline-tree-header { height:28px; min-height:28px; display:flex; align-items:center; padding:3px 5px; box-sizing:border-box; background:#24272d; border-bottom:1px solid #343840; color:#aeb4bf; font-size:11px; font-weight:700; }
        .action-timeline-channel-search { width:100%; min-width:0; height:21px; box-sizing:border-box; border:1px solid #3b3f47; border-radius:3px; background:#181a1f; color:#d9dce1; padding:2px 7px; font-size:10px; outline:none; }
        .action-timeline-channel-search:focus { border-color:var(--editor-accent, #568bd8); }
        .action-timeline-tree-scroll { flex:1; min-height:0; overflow-y:auto; overflow-x:hidden; }
        .action-timeline-tree-rows { min-width:100%; }
        .action-timeline-tree-row { width:100%; display:flex; align-items:center; gap:5px; padding-right:5px; box-sizing:border-box; border:0; border-bottom:1px solid #292c32; background:transparent; color:#d4d7dc; text-align:left; cursor:pointer; font-size:11px; }
        .action-timeline-tree-row:nth-child(even) { background:rgba(255,255,255,.018); }
        .action-timeline-tree-row:hover { background:#2b2f36; }
        .action-timeline-tree-row.is-target { color:#fff; font-weight:700; background:#24272d; }
        .action-timeline-tree-row.is-channel-group { color:#e2e5ea; font-weight:700; background:rgba(255,255,255,.025); }
        .action-timeline-tree-row.is-summary { color:#f4b44c; font-weight:700; background:#25221c; }
        .action-timeline-tree-row.is-property-strip { color:#c4d4f2; border-top:1px solid #3a4050; font-size:10px; }
        .action-timeline-tree-row.is-property-strip-selected { color:#fff; background:rgba(88,111,157,.32); }
        .action-timeline-tree-row.is-active-channel { color:#fff; background:rgba(86,139,216,.22); }
        .action-timeline-tree-row.is-graph-selected { box-shadow:inset 2px 0 var(--editor-accent, #568bd8); background:rgba(86,139,216,.32); }
        .action-timeline-disclosure { width:11px; flex:0 0 11px; color:#aeb4bf; text-align:center; }
        .action-timeline-channel-toggle { width:13px; height:13px; flex:0 0 13px; display:inline-flex; align-items:center; justify-content:center; box-sizing:border-box; border:1px solid #69717e; border-radius:3px; background:#15171b; color:#fff; font:10px/1 Arial,sans-serif; }
        .action-timeline-channel-toggle.is-checked { color:var(--editor-toggle-active-text, #fff); border-color:var(--editor-toggle-active, #2563eb); background:var(--editor-toggle-active, #2563eb); }
        .action-timeline-channel-toggle.is-partial { border-color:#7d9dc8; background:rgba(86,139,216,.35); }
        .action-timeline-row-label { flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
        .action-timeline-interpolation-badge { flex:0 0 auto; font:8px ui-monospace,Consolas,monospace; color:#7f8794; }
        .action-timeline-graph-controls { flex:0 0 auto; display:inline-flex; align-items:center; gap:2px; margin-left:2px; }
        .action-timeline-graph-button { width:17px; height:17px; padding:2px; border:1px solid transparent; border-radius:3px; background:transparent; color:#8e98a8; display:inline-flex; align-items:center; justify-content:center; cursor:pointer; }
        .action-timeline-graph-button:hover { color:#fff; border-color:#566174; background:#343b47; }
        .action-timeline-graph-button:focus-visible { outline:1px solid var(--editor-accent, #79a9ee); outline-offset:1px; }
        .action-timeline-graph-button.is-star.is-active { color:var(--editor-toggle-active, #2563eb); }
        .action-timeline-graph-button.is-eye.is-hidden { color:#646b77; }
        .action-timeline-graph-button.is-eye.is-partial { color:#ad9161; }
        .action-timeline-graph-icon { display:block; width:12px; height:12px; flex:0 0 12px; background:currentColor; }
        .action-timeline-graph-button.is-star .action-timeline-graph-icon { -webkit-mask:url('engine/editor/ui/icons/star.svg') center/contain no-repeat; mask:url('engine/editor/ui/icons/star.svg') center/contain no-repeat; }
        .action-timeline-graph-button.is-eye .action-timeline-graph-icon { -webkit-mask:url('engine/editor/ui/icons/show.svg') center/contain no-repeat; mask:url('engine/editor/ui/icons/show.svg') center/contain no-repeat; }
        .action-timeline-graph-button.is-eye.is-hidden .action-timeline-graph-icon { -webkit-mask-image:url('engine/editor/ui/icons/hide.svg'); mask-image:url('engine/editor/ui/icons/hide.svg'); }
        .action-key-interpolation-menu { position:fixed; z-index:10020; min-width:190px; padding:6px; box-sizing:border-box; border:1px solid var(--editor-border-strong, #4a4d54); border-radius:5px; background:var(--editor-surface-1, #202226); box-shadow:0 8px 24px rgba(0,0,0,.4); color:var(--editor-text, #ddd); font-size:11px; }
        .action-key-interpolation-menu-title { padding:4px 7px 7px; margin-bottom:3px; border-bottom:1px solid var(--editor-border, #3a3d43); color:var(--editor-text-muted, #aaa); }
        .action-key-interpolation-menu-item { display:flex; align-items:center; gap:8px; width:100%; min-height:26px; padding:4px 7px; border:0; border-radius:3px; background:transparent; color:inherit; text-align:left; cursor:pointer; }
        .action-key-interpolation-menu-item:hover, .action-key-interpolation-menu-item:focus-visible { background:#373a41; outline:none; }
        .action-timeline-canvas-pane { flex:1; min-width:0; min-height:0; display:flex; flex-direction:column; background:#17191d; }
        .action-timeline-ruler { display:block; width:100%; height:28px; min-height:28px; cursor:crosshair; }
        .action-timeline-ruler.is-preview-ranging, .action-timeline-canvas.is-preview-ranging { cursor:crosshair; }
        .action-timeline-canvas-scroll { flex:1; min-width:0; min-height:0; overflow:auto; }
        .action-timeline-canvas { display:block; cursor:crosshair; touch-action:none; }
        .action-timeline-canvas.is-panning { cursor:grabbing; }
        .action-timeline-canvas.is-box-selecting { cursor:crosshair; }
        .action-timeline-canvas.is-modal-transform { cursor:ew-resize; }
        .action-timeline-marker-lane { height:27px; min-height:27px; position:relative; overflow:hidden; background:color-mix(in srgb, var(--editor-bg, #17191d) 82%, #000); border-top:1px solid var(--editor-border, #343840); }
        .action-timeline-marker-lane[hidden] { display:none; }
        .action-timeline-marker-content { position:absolute; inset:0 auto 0 0; }
        .action-timeline-camera-marker { position:absolute; top:2px; display:flex; align-items:center; gap:3px; height:22px; padding:0 5px; border:1px solid transparent; border-radius:3px; background:transparent; color:var(--editor-text-soft, #888); font:10px Arial,sans-serif; white-space:nowrap; cursor:grab; touch-action:none; }
        .action-timeline-camera-marker:hover, .action-timeline-camera-marker.is-selected { color:var(--editor-text, #ddd); background:color-mix(in srgb, var(--editor-accent, #79a9ee) 14%, transparent); border-color:color-mix(in srgb, var(--editor-accent, #79a9ee) 35%, transparent); }
        .action-timeline-camera-marker.is-dragging { cursor:grabbing; }
        .action-timeline-camera-icon { width:13px; height:13px; flex:0 0 13px; background:currentColor; -webkit-mask:url('engine/editor/ui/icons/camera.svg') center/contain no-repeat; mask:url('engine/editor/ui/icons/camera.svg') center/contain no-repeat; }
        .action-timeline-utility-marker { position:absolute; top:2px; display:flex; align-items:center; gap:3px; height:22px; padding:0 5px; border:1px solid transparent; border-radius:3px; background:transparent; color:var(--editor-text-soft, #888); font:10px Arial,sans-serif; white-space:nowrap; cursor:grab; touch-action:none; }
        .action-timeline-utility-marker:hover, .action-timeline-utility-marker.is-selected { color:var(--editor-text, #ddd); background:color-mix(in srgb, var(--editor-accent, #79a9ee) 14%, transparent); border-color:color-mix(in srgb, var(--editor-accent, #79a9ee) 35%, transparent); }
        .action-timeline-utility-marker.is-dragging { cursor:grabbing; }
        .action-timeline-utility-icon { width:13px; height:13px; flex:0 0 13px; background:currentColor; -webkit-mask:url('engine/editor/ui/icons/maker.svg') center/contain no-repeat; mask:url('engine/editor/ui/icons/maker.svg') center/contain no-repeat; }
    `;
    document.head.appendChild(style);
}

function createButton(label, title = label) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'gc-btn-small';
    button.textContent = label;
    button.title = title;
    return button;
}

function createMenuItem(label, title = label) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'action-editor-toolbar-menu-item';
    button.textContent = label;
    button.title = title;
    return button;
}

function createSeparator() {
    const separator = document.createElement('span');
    separator.className = 'action-editor-separator';
    separator.setAttribute('aria-hidden', 'true');
    return separator;
}

function normalizePath(path) {
    return String(path || '').replace(/\\/g, '/');
}

function getFilename(path) {
    return normalizePath(path).split('/').pop() || 'Action Editor';
}

function isTypingTarget(element) {
    if (!element) return false;
    const tagName = String(element.tagName || '').toLowerCase();
    return tagName === 'input' || tagName === 'textarea' || tagName === 'select' || element.isContentEditable;
}

async function confirmAction(title, message) {
    const editorModal = window.EditorModal;
    if (!editorModal || typeof editorModal.confirm !== 'function') {
        if (typeof window.showToast === 'function') {
            window.showToast('The engine confirmation dialog is unavailable.', 'warning');
        }
        return false;
    }
    return (await editorModal.confirm(title, message, true)) === true;
}

export function createActionEditorPanelContent(panel) {
    ensureStyles();
    const root = document.createElement('div');
    root.id = 'panel-actioneditor-container';
    root.className = 'action-editor-root';
    root.tabIndex = 0;
    root.addEventListener('pointerdown', (event) => {
        if (!isTypingTarget(event.target)) root.focus({ preventScroll: true });
    }, true);
    let model = new ActionClipModel();
    let currentPath = '';
    let timelineView = null;
    let mode = 'dope';
    let loadingSerial = 0;
    let boundTargetKey = '';
    let boundTarget = null;
    const childOfInverseBaselines = getActionChildOfInverseBaselines(window);
    function syncChildOfInverses(owner, source) {
        if (!owner) return false;
        const changedEnabled = applyActionConstraintEnabledStates(source, owner, window);
        if (changedEnabled) window.refreshInspector?.();
        if (!Array.isArray(owner.editorBoneChildOf)) return changedEnabled;
        let baseline = childOfInverseBaselines.get(owner);
        if (!baseline) {
            baseline = new Map();
            childOfInverseBaselines.set(owner, baseline);
        }
        return applyActionChildOfInverses(source, owner, baseline) || changedEnabled;
    }
    let boundTargetPreviewSnapshot = null;
    let objectPreviewRenderFrame = null;
    let playbackFrame = null;
    let playbackLastTimestamp = null;
    let playbackTime = 0;
    // The saved timeline FPS controls playback speed and can change between sessions.
    const playbackReferenceFps = ACTION_PLAYBACK_REFERENCE_FPS;
    let isPlaying = false;
    let poseBreakdownSession = null;
    let playbackConstraintOptions = null;
    let availableChannels = [];
    let onlyShowSelectedChannels = window.actionEditorOnlyShowSelectedChannels === true;
    let animOffsetEnabled = false;
    let animOffsetFadeInFrames = 0;
    let animOffsetFadeOutFrames = 0;
    let actionAssets = [];
    let missingActionPath = '';
    let selectionSyncSerial = 0;
    let selectionScope = 'object';
    let scenePreviewRefreshSerial = 0;
    let startupComplete = false;
    let syncingGlobalTimeline = false;
    const globalTimelineState = getGlobalTimelineState();
    const globalTimelineSource = Symbol('action-editor-panel');
    globalTimelineState.activePanels = Math.max(0, Number(globalTimelineState.activePanels) || 0) + 1;
    const actionWorkingSet = getActionEditorWorkingSet(window);
    window.__actionEditorSceneAnimationService?.setPanelActive?.(true);
    window.editorIKController?.update?.();
    const scenePreviewBindings = new Map();
    const sceneActionCache = new Map();
    const propertyPreviewSnapshots = new Map();
    const mergeBakeSettings = {
        smartBake: true,
        availableKeys: true,
        thresholdPercent: 0.1,
        sampleIntervalFrames: 1
    };
    let bakeMotionPopup = null;
    let bakeSelectionPopup = null;
    const constraintBakeDialogAbort = new AbortController();
    let startupRequestedPath = normalizePath(
        panel?.options?.openActionPath || panel?.state?.openActionPath || ''
    );
    const targetDescriptors = new Map();
    const toolbarMenus = [];
    const actionAssociations = new ActionEditorAssociationStore({
        fetch: window.fetch.bind(window),
        getProjectRoot: () => window.projectRoot || getEditorEngine()?.projectRoot || ''
    });
    let cameraMarkers = [];
    let markerScenePath = '';
    let markerSource = null;
    let timelineMarkers = [];
    let timelineMarkerScenePath = '';
    let timelineMarkerSource = null;
    let previewSuppressedCamera = null;
    const getCameraObjects = () => (getEditorEngine()?.getAllGameObjects?.({ includeRemoved: false })
        || getEditorEngine()?.gameObjects || []).filter((object) => object?.type === 'Camera' && object.cameraComponent);
    const getMarkerScenePath = () => normalizePath(getEditorEngine()?.currentScenePath || window.currentScenePath || '');
    function syncCameraMarkers() {
        const engine = getEditorEngine();
        const scenePath = getMarkerScenePath();
        if (scenePath === markerScenePath && engine?.cameraMarkers === markerSource) return;
        markerScenePath = scenePath;
        markerSource = engine?.cameraMarkers;
        cameraMarkers = Array.isArray(markerSource) ? markerSource.map((marker) => ({ ...marker })) : [];
        timelineView?.setCameraMarkers(cameraMarkers.map((marker) => ({
            ...marker, name: getCameraObjects().find((camera) => camera.uuid === marker.cameraId)?.name || 'Camera'
        })));
    }
    function commitCameraMarkers(nextMarkers, label) {
        const engine = getEditorEngine();
        if (!engine) return false;
        const command = new CameraMarkerCommand(engine, nextMarkers, label);
        if (JSON.stringify(command.before) === JSON.stringify(command.after)) return false;
        if (window.historyRef?.execute) window.historyRef.execute(command);
        else {
            command.execute();
            window.markSceneDirty?.();
        }
        updateUi();
        return true;
    }
    function syncTimelineMarkers() {
        const engine = getEditorEngine();
        const scenePath = getMarkerScenePath();
        if (scenePath === timelineMarkerScenePath && engine?.timelineMarkers === timelineMarkerSource) return;
        timelineMarkerScenePath = scenePath;
        timelineMarkerSource = engine?.timelineMarkers;
        timelineMarkers = Array.isArray(timelineMarkerSource) ? timelineMarkerSource.map((marker) => ({ ...marker })) : [];
        timelineView?.setTimelineMarkers(timelineMarkers);
    }
    function commitTimelineMarkers(nextMarkers, label) {
        const engine = getEditorEngine();
        if (!engine) return false;
        const command = new TimelineMarkerCommand(engine, nextMarkers, label);
        if (JSON.stringify(command.before) === JSON.stringify(command.after)) return false;
        if (window.historyRef?.execute) window.historyRef.execute(command);
        else {
            command.execute();
            window.markSceneDirty?.();
        }
        updateUi();
        return true;
    }
    function addTimelineMarker() {
        syncTimelineMarkers();
        const frame = Math.max(0, Math.round((timelineView?.currentTime ?? globalTimelineState.time ?? 0) * Number(fpsInput.value || 60)));
        const existing = timelineMarkers.find((marker) => marker.frame === frame);
        if (existing) {
            timelineView?.selectTimelineMarker(existing.id);
            return false;
        }
        return commitTimelineMarkers([...timelineMarkers, { id: crypto.randomUUID(), frame, name: '' }], 'Add Timeline Marker');
    }
    async function renameTimelineMarker(id) {
        syncTimelineMarkers();
        const marker = timelineMarkers.find((entry) => entry.id === id);
        if (!marker) return;
        const name = await window.EditorModal?.prompt?.('Marker Name:', marker.name || String(marker.frame));
        if (name === null || name === undefined) return;
        commitTimelineMarkers(timelineMarkers.map((entry) => entry.id === id ? { ...entry, name: String(name).trim() } : entry), 'Rename Timeline Marker');
    }
    function setSelectedCameraMarker() {
        syncCameraMarkers();
        const selectedId = window.getSingleSelectedUUID?.() || window.selectedObjectUUID;
        const camera = getCameraObjects().find((entry) => entry.uuid === selectedId);
        if (!camera) {
            window.showToast?.('Select a Camera first.', 'warning');
            return false;
        }
        const frame = Math.max(0, Math.round((timelineView?.currentTime ?? globalTimelineState.time ?? 0) * Number(fpsInput.value || 60)));
        const existingMarker = cameraMarkers.find((marker) => marker.frame === frame);
        const nextMarkers = existingMarker
            ? cameraMarkers.map((marker) => marker.id === existingMarker.id ? { ...marker, cameraId: camera.uuid } : marker)
            : [...cameraMarkers, { id: crypto.randomUUID(), frame, cameraId: camera.uuid }];
        return commitCameraMarkers(nextMarkers, existingMarker ? 'Bind Camera Marker' : 'Add Camera Marker');
    }
    function undoEditorChange() {
        const source = chooseUndoHistory(model, window.historyRef);
        if (source === 'scene') window.historyRef.undo();
        else if (source === 'action' && model.undo()) renderAfterMutation();
        updateUi();
    }
    function redoEditorChange() {
        const source = chooseRedoHistory(model, window.historyRef);
        if (source === 'scene') window.historyRef.redo();
        else if (source === 'action' && model.redo()) renderAfterMutation();
        updateUi();
    }
    window.uiActionEditorUndoHistory = undoEditorChange;
    window.uiActionEditorRedoHistory = redoEditorChange;
    function updateCameraMarkerPreview(time) {
        syncCameraMarkers();
        if (!window.isPilotingCamera || !window.pilotCameraTarget || cameraMarkers.length === 0) {
            window.cameraMarkerPreviewTarget = null;
            previewSuppressedCamera?.setEditorPilotViewSuppressed?.(false);
            previewSuppressedCamera = null;
            return;
        }
        const cameras = getCameraObjects();
        const fps = Math.max(1, Number(fpsInput.value) || 60);
        const markerCamera = resolveCameraMarkerObject(cameraMarkers, Math.floor(time * fps + 1e-6), cameras);
        const baseId = window.uiAnimationRenderGetSelectedCameraId?.();
        const nextCamera = markerCamera
            || cameras.find((camera) => camera.uuid === baseId)
            || window.pilotCameraTarget;
        const previousCamera = window.cameraMarkerPreviewTarget;
        if (previewSuppressedCamera !== nextCamera) {
            previewSuppressedCamera?.setEditorPilotViewSuppressed?.(false);
            previewSuppressedCamera = nextCamera !== window.pilotCameraTarget ? nextCamera : null;
            previewSuppressedCamera?.setEditorPilotViewSuppressed?.(true);
        }
        window.cameraMarkerPreviewTarget = nextCamera;
        if (previousCamera !== nextCamera) window.alignPilotViewToCamera?.(nextCamera);
    }

    const toolbar = document.createElement('div');
    toolbar.className = 'action-editor-toolbar';
    const fileInfo = document.createElement('span');
    fileInfo.className = 'action-editor-file';
    fileInfo.textContent = 'No animation selected';

    function closeToolbarMenus(except = null) {
        toolbarMenus.forEach((entry) => {
            if (entry !== except) entry.close();
        });
    }

    function createToolbarMenu(label) {
        const wrap = document.createElement('div');
        wrap.className = 'action-editor-toolbar-menu-wrap';
        const button = createButton(`${label} ▾`, `${label} actions`);
        button.classList.add('action-editor-toolbar-menu-button');
        button.setAttribute('aria-haspopup', 'menu');
        button.setAttribute('aria-expanded', 'false');
        const menu = document.createElement('div');
        menu.className = 'action-editor-toolbar-menu';
        menu.setAttribute('role', 'menu');
        wrap.appendChild(button);
        document.body.appendChild(menu);

        const position = () => {
            const rect = button.getBoundingClientRect();
            const width = Math.max(180, menu.offsetWidth || 180);
            const height = menu.offsetHeight || 120;
            menu.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))}px`;
            menu.style.top = `${Math.max(8, Math.min(rect.bottom + 4, window.innerHeight - height - 8))}px`;
        };
        const close = () => {
            menu.classList.remove('is-open');
            button.setAttribute('aria-expanded', 'false');
        };
        const open = () => {
            closeToolbarMenus(entry);
            menu.classList.add('is-open');
            button.setAttribute('aria-expanded', 'true');
            position();
        };
        const entry = {
            wrap,
            button,
            menu,
            close,
            addItem(item) {
                item.setAttribute('role', 'menuitem');
                item.addEventListener('click', close);
                menu.appendChild(item);
            },
            destroy() {
                document.removeEventListener('pointerdown', onDocumentPointerDown, true);
                window.removeEventListener('resize', close);
                if (menu.isConnected) menu.remove();
            }
        };
        const onDocumentPointerDown = (event) => {
            if (wrap.contains(event.target) || menu.contains(event.target)) return;
            close();
        };
        button.addEventListener('click', (event) => {
            event.stopPropagation();
            if (menu.classList.contains('is-open')) close();
            else open();
        });
        document.addEventListener('pointerdown', onDocumentPointerDown, true);
        window.addEventListener('resize', close);
        toolbarMenus.push(entry);
        return entry;
    }

    const fileMenu = createToolbarMenu('File');
    const editMenu = createToolbarMenu('Edit');
    const actionMenu = createToolbarMenu('Action');
    const saveButton = createMenuItem('Save', 'Save action (Ctrl+S)');
    const reloadButton = createMenuItem('Reload', 'Discard edits and reload the file');
    const revertButton = createMenuItem('Revert', 'Restore the last saved state');
    const undoButton = createMenuItem('Undo', 'Undo (Ctrl+Z)');
    const redoButton = createMenuItem('Redo', 'Redo (Ctrl+Y)');
    const copyButton = createMenuItem('Copy', 'Copy selected keyframes (Ctrl+C)');
    const pasteButton = createMenuItem('Paste', 'Paste keyframes at the playhead (Ctrl+V)');
    const pasteFlippedButton = createMenuItem('Paste Flipped', 'Paste keyframes mirrored to opposite bones');
    const deleteButton = createMenuItem('Delete', 'Delete selected keyframes (Delete)');
    const frameButton = createMenuItem('Frame', 'Center selected keyframes (F)');
    const convertToSourceButton = createMenuItem('Convert to Action Source', 'Create an editable .actionsrc from the open .action');
    const bakeActionButton = createMenuItem('Save As Action', 'Bake the Action Source into a playable .action');
    bakeActionButton.hidden = true;
    const saveFbxButton = createMenuItem('Save As FBX', 'Export selected animation clips, skeleton, and optional geometry');
    saveFbxButton.hidden = true;
    const cleanRepeatedButton = createMenuItem('Clear Repeated', 'Remove consecutive duplicate keyframes from selected channels');
    const poseBreakdownButton = createMenuItem('Pose Breakdowner', 'Blend selected bones between neighboring key poses (Shift+E)');
    const bakeSelectionButton = createMenuItem('Bake Action', 'Bake selected objects or bones over a frame range');
    const setCameraMarkerButton = createMenuItem('Set Camera Marker', 'Bind the selected camera at the current frame (Ctrl+B)');
    const addTimelineMarkerButton = createMenuItem('Add Marker', 'Add a marker at the current frame (M)');
    [saveButton, bakeActionButton, saveFbxButton, reloadButton, revertButton].forEach((item) => fileMenu.addItem(item));
    [undoButton, redoButton, copyButton, pasteButton, pasteFlippedButton, deleteButton, frameButton].forEach((item) => editMenu.addItem(item));
    [convertToSourceButton, cleanRepeatedButton, poseBreakdownButton, bakeSelectionButton, setCameraMarkerButton, addTimelineMarkerButton].forEach((item) => actionMenu.addItem(item));
    const insertKeyButton = createButton('Insert Key', 'Insert or replace keyframes using the active Keying set (I)');
    const selectionFilterButton = createButton('', 'Only show channels for selected bones and IK handles');
    selectionFilterButton.classList.add('action-editor-selection-filter');
    selectionFilterButton.setAttribute('aria-label', 'Only show selected bone and IK handle channels');
    selectionFilterButton.setAttribute('aria-pressed', 'false');
    const selectionFilterIcon = document.createElement('span');
    selectionFilterIcon.className = 'action-editor-selection-filter-icon';
    selectionFilterIcon.setAttribute('aria-hidden', 'true');
    selectionFilterButton.appendChild(selectionFilterIcon);
    const keyingLabel = document.createElement('label');
    keyingLabel.className = 'action-editor-field action-editor-keying';
    keyingLabel.append('Keying');
    const keyingSelect = document.createElement('select');
    keyingSelect.setAttribute('aria-label', 'Keying set');
    keyingSelect.title = 'Choose which transform channels Insert Key and I will key';
    ACTION_KEYING_SETS.forEach(({ value, label }) => {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = label;
        keyingSelect.appendChild(option);
    });
    keyingSelect.value = 'location_rotation_scale';
    keyingLabel.appendChild(keyingSelect);
    const playButton = createButton('Play', 'Play the action from the current frame (Alt+A)');
    const loopLabel = document.createElement('label');
    loopLabel.className = 'action-editor-field';
    const loopInput = document.createElement('input');
    loopInput.type = 'checkbox';
    loopInput.checked = true;
    loopLabel.append(loopInput, 'Loop');
    const actionLabel = document.createElement('div');
    actionLabel.className = 'action-editor-field action-editor-action';
    actionLabel.append('Action');
    const actionPicker = createActionEditorActionPicker({
        documentRef: document,
        windowRef: window,
        onSelect: (path) => {
            chooseActionForSelectedTarget(path).catch((error) => {
                console.error('[ActionEditor] Failed to change selected target action:', error);
                syncActionSelectValue();
                window.showToast?.(error?.message || 'Could not change the selected target action.', 'error');
            });
        },
        onOpen: () => {
            refreshActionAssets().catch((error) => {
                console.warn('[ActionEditor] Could not refresh action list:', error);
            });
        }
    });
    actionLabel.appendChild(actionPicker.element);
    const createActionWrap = document.createElement('div');
    createActionWrap.className = 'action-editor-create-wrap';
    const createActionButton = createButton('+', 'Create a new .actionsrc');
    createActionButton.classList.add('action-editor-create-button');
    createActionButton.setAttribute('aria-label', 'Create a new Action Source');
    createActionButton.setAttribute('aria-expanded', 'false');
    const createActionPopover = document.createElement('form');
    createActionPopover.className = 'action-editor-create-popover';
    createActionPopover.hidden = true;
    const createActionName = document.createElement('input');
    createActionName.type = 'text';
    createActionName.placeholder = 'Action name';
    createActionName.setAttribute('aria-label', 'New Action Source name');
    createActionName.autocomplete = 'off';
    const createActionSubmit = createButton('Create', 'Create and open this .actionsrc');
    createActionSubmit.type = 'submit';
    createActionPopover.append(createActionName, createActionSubmit);
    createActionWrap.append(createActionButton, createActionPopover);
    toolbar.append(
        fileMenu.wrap,
        editMenu.wrap,
        actionMenu.wrap,
        createSeparator(),
        insertKeyButton,
        selectionFilterButton,
        keyingLabel,
        createSeparator(),
        actionLabel,
        createActionWrap,
        createSeparator()
    );
    const onToolbarMenuKeyDown = (event) => {
        if (String(event.key || '').toLowerCase() === 'escape') {
            closeToolbarMenus();
            createActionPopover.hidden = true;
            createActionButton.setAttribute('aria-expanded', 'false');
        }
    };
    window.addEventListener('keydown', onToolbarMenuKeyDown, true);
    const onCreateActionOutsidePointer = (event) => {
        if (!createActionWrap.contains(event.target)) {
            createActionPopover.hidden = true;
            createActionButton.setAttribute('aria-expanded', 'false');
        }
    };
    window.addEventListener('pointerdown', onCreateActionOutsidePointer, true);
    createActionButton.addEventListener('click', () => {
        createActionPopover.hidden = !createActionPopover.hidden;
        createActionButton.setAttribute('aria-expanded', String(!createActionPopover.hidden));
        if (!createActionPopover.hidden) createActionName.focus();
    });

    const fpsLabel = document.createElement('label');
    fpsLabel.className = 'action-editor-field';
    fpsLabel.append('FPS');
    const fpsInput = document.createElement('input');
    fpsInput.type = 'number';
    fpsInput.min = '1';
    fpsInput.max = '240';
    fpsInput.step = '1';
    fpsInput.value = String(globalTimelineState.fps || 60);
    fpsLabel.appendChild(fpsInput);

    const frameLabel = document.createElement('label');
    frameLabel.className = 'action-editor-field';
    frameLabel.append('Frame');
    const currentFrameInput = document.createElement('input');
    currentFrameInput.type = 'number';
    currentFrameInput.min = '0';
    currentFrameInput.step = '1';
    currentFrameInput.value = '0';
    frameLabel.appendChild(currentFrameInput);

    const previewRangeControls = document.createElement('div');
    previewRangeControls.className = 'action-editor-preview-range';
    const previewRangeToggle = document.createElement('button');
    previewRangeToggle.type = 'button';
    previewRangeToggle.className = 'action-editor-preview-toggle';
    previewRangeToggle.title = 'Toggle Preview Range';
    previewRangeToggle.setAttribute('aria-label', 'Toggle Preview Range');
    previewRangeToggle.setAttribute('aria-pressed', 'false');
    const previewRangeIcon = document.createElement('span');
    previewRangeIcon.className = 'action-editor-preview-icon';
    previewRangeToggle.appendChild(previewRangeIcon);
    const previewStartLabel = document.createElement('label');
    previewStartLabel.className = 'action-editor-field action-editor-preview-field';
    previewStartLabel.append('Start');
    const previewStartInput = document.createElement('input');
    previewStartInput.type = 'number';
    previewStartInput.min = '0';
    previewStartInput.step = '1';
    previewStartInput.value = '1';
    previewStartLabel.appendChild(previewStartInput);
    const previewEndLabel = document.createElement('label');
    previewEndLabel.className = 'action-editor-field action-editor-preview-field';
    previewEndLabel.append('End');
    const previewEndInput = document.createElement('input');
    previewEndInput.type = 'number';
    previewEndInput.min = '1';
    previewEndInput.step = '1';
    previewEndInput.value = '250';
    previewEndLabel.appendChild(previewEndInput);
    const animOffsetToggle = document.createElement('button');
    animOffsetToggle.type = 'button';
    animOffsetToggle.className = 'action-editor-offset-toggle';
    animOffsetToggle.textContent = 'Anim Offset';
    animOffsetToggle.title = 'Offset all keyed transforms of selected objects or bones. When Preview Range is active, it limits the effect; Ctrl-drag a range edge to set its fade.';
    animOffsetToggle.setAttribute('aria-pressed', 'false');
    const animOffsetFadeStatus = document.createElement('span');
    animOffsetFadeStatus.className = 'action-editor-offset-fade-status';
    animOffsetFadeStatus.hidden = true;
    previewRangeControls.append(animOffsetToggle, previewRangeToggle, animOffsetFadeStatus, previewStartLabel, previewEndLabel);

    const snapLabel = document.createElement('label');
    snapLabel.className = 'action-editor-field';
    const snapInput = document.createElement('input');
    snapInput.type = 'checkbox';
    snapInput.checked = true;
    snapLabel.append(snapInput, 'Snap');

    const snapStepLabel = document.createElement('label');
    snapStepLabel.className = 'action-editor-field';
    const snapStepInput = document.createElement('input');
    snapStepInput.type = 'number';
    snapStepInput.min = '0.01';
    snapStepInput.step = '0.25';
    snapStepInput.value = '1';
    snapStepInput.title = 'Snap interval in frames, independent from the playback FPS';
    snapStepLabel.appendChild(snapStepInput);

    const interpolationLabel = document.createElement('label');
    interpolationLabel.className = 'action-editor-field';
    interpolationLabel.append('Interpolation');
    const interpolationSelect = document.createElement('select');
    [
        ['linear', 'Linear'],
        ['constant', 'Constant / Step'],
        ['smooth', 'Bezier']
    ].forEach(([value, label]) => {
        const option = document.createElement('option');
        option.value = value;
        option.textContent = label;
        interpolationSelect.appendChild(option);
    });
    interpolationLabel.appendChild(interpolationSelect);
    toolbar.append(
        fpsLabel,
        frameLabel,
        playButton,
        loopLabel,
        previewRangeControls,
        createSeparator(),
        snapLabel,
        snapStepLabel,
        interpolationLabel,
        fileInfo
    );

    const tabs = document.createElement('div');
    tabs.className = 'action-editor-tabs';
    const dopeTab = document.createElement('button');
    dopeTab.type = 'button';
    dopeTab.className = 'action-editor-tab is-active';
    dopeTab.textContent = 'Dope Sheet';
    const graphTab = document.createElement('button');
    graphTab.type = 'button';
    graphTab.className = 'action-editor-tab';
    graphTab.textContent = 'Graph Editor';
    tabs.append(dopeTab, graphTab);

    const workspace = document.createElement('div');
    workspace.className = 'action-editor-workspace';
    const emptyState = document.createElement('div');
    emptyState.className = 'action-editor-empty';
    const emptyMessage = document.createElement('span');
    emptyMessage.className = 'action-editor-empty-message';
    emptyMessage.textContent = 'Select an object or widget, or double-click an .action or .actionsrc asset to edit it.';
    const newActionForm = document.createElement('form');
    newActionForm.className = 'action-editor-new-form';
    newActionForm.hidden = true;
    const newActionName = document.createElement('input');
    newActionName.className = 'action-editor-new-name';
    newActionName.type = 'text';
    newActionName.placeholder = 'Action name';
    newActionName.setAttribute('aria-label', 'New action name');
    newActionName.autocomplete = 'off';
    const newActionButton = document.createElement('button');
    newActionButton.type = 'submit';
    newActionButton.textContent = 'New Action';
    newActionForm.append(newActionName, newActionButton);
    emptyState.append(emptyMessage, newActionForm);
    workspace.appendChild(emptyState);

    const status = document.createElement('div');
    status.className = 'action-editor-status';
    const statusMain = document.createElement('span');
    const statusDirty = document.createElement('span');
    const statusSelection = document.createElement('span');
    statusSelection.className = 'action-editor-status-selection';
    status.append(statusMain, statusDirty, statusSelection);
    root.append(toolbar, tabs, workspace, status);

    const onGlobalTimelineTime = (time, source) => {
        if (source === globalTimelineSource) return;
        currentFrameInput.value = String(Math.round(time * Number(fpsInput.value || 60)));
        if (timelineView && Math.abs((Number(timelineView.currentTime) || 0) - time) > 1e-9) {
            syncingGlobalTimeline = true;
            try {
                timelineView.setCurrentTime(time, { snap: false });
            } finally {
                syncingGlobalTimeline = false;
            }
        }
        previewBoundTargetAtTime(time);
    };
    globalTimelineState.listeners.add(onGlobalTimelineTime);
    const applyGlobalTimelineFps = (fps) => {
        const nextFps = Math.max(1, Math.min(240, Math.round(Number(fps) || 60)));
        fpsInput.value = String(nextFps);
        actionAssociations.updateTimelineFps(nextFps);
        timelineView?.setFps(nextFps);
        currentFrameInput.value = String(Math.round((timelineView?.currentTime || globalTimelineState.time) * nextFps));
        updateUi();
        return nextFps;
    };
    const onGlobalTimelineFps = (fps, source) => {
        if (source === globalTimelineSource) return;
        applyGlobalTimelineFps(fps);
    };
    globalTimelineState.fpsListeners.add(onGlobalTimelineFps);

    function isSourceMode() {
        return model?.isActionSource === true;
    }

    function capturePropertyPreviewSnapshot(owner, target) {
        const key = getBoneConstraintAnimatedPropertyKey(owner, target);
        if (!owner || !key || propertyPreviewSnapshots.has(key)) return;
        const original = readBoneConstraintAnimatedProperty(owner, target);
        if (!original.found) return;
        propertyPreviewSnapshots.set(key, { owner, target: { ...target }, value: original.value });
    }

    function restorePropertyPreviews(options = {}) {
        propertyPreviewSnapshots.forEach((snapshot) => {
            if (!snapshot.owner) return;
            if (options.preserveConstraintEnabled === true
                && snapshot.target?.property === 'enabled'
                && ['inverseKinematics', 'childOf'].includes(snapshot.target.constraintType)) return;
            applyBoneConstraintAnimatedProperty(
                snapshot.owner,
                snapshot.target,
                snapshot.value,
                { windowRef: window }
            );
            syncVisibleConstraintCheckbox(snapshot.target, snapshot.value);
        });
        propertyPreviewSnapshots.clear();
        window.editorIKController?.update?.();
    }

    function syncVisibleConstraintCheckbox(target, value) {
        const panelId = target.constraintType === 'inverseKinematics'
            ? 'bone-ik-panel'
            : (target.constraintType === 'bonePhysics' ? 'bone-physics-panel' : '');
        const inputId = target.constraintType === 'inverseKinematics'
            ? 'bone-ik-enabled'
            : (target.constraintType === 'bonePhysics' ? 'bone-physics-enabled' : '');
        if (target.constraintType === 'childOf' || target.constraintType === 'dampedTrack') {
            const prefix = target.constraintType === 'childOf' ? 'bone-child-of' : 'bone-damped-track';
            const panelElement = [...document.querySelectorAll(`.${prefix}-panel`)].find((element) => (
                String(element.dataset.constraintId || '') === String(target.constraintId || '')
            ));
            const input = target.property === 'influence'
                ? panelElement?.querySelector(`.${prefix}-influence`)
                : panelElement?.querySelector(`.${prefix}-enabled`);
            if (input) {
                if (input.type === 'checkbox') input.checked = value === true;
                else input.value = String(value);
            }
            return;
        }
        if (!panelId || !inputId) return;
        const panelElement = document.getElementById(panelId);
        const input = document.getElementById(inputId);
        if (String(panelElement?.dataset?.boneName || '') === String(target.boneName || '') && input) {
            input.checked = value === true;
        }
    }

    function applyPropertyStripValue(owner, entry) {
        const target = entry?.target || {};
        if (!owner || target.kind !== 'bone-constraint') return false;
        const boneName = String(target.boneName || '').trim();
        if (!boneName) return false;
        capturePropertyPreviewSnapshot(owner, target);
        if (!applyBoneConstraintAnimatedProperty(owner, target, entry.value, { windowRef: window })) return false;
        syncVisibleConstraintCheckbox(target, entry.value);
        return true;
    }

    function applySourcePropertyStrips(source, time, owner) {
        let applied = 0;
        evaluateActionSourcePropertyStrips(source, time).forEach((entry) => {
            if (applyPropertyStripValue(owner, entry)) applied += 1;
        });
        return applied;
    }

    function applyBakePropertyStrips(source, time, owner) {
        evaluateActionSourcePropertyStrips(source, time).forEach((entry) => {
            applyBoneConstraintAnimatedProperty(owner, entry.target, entry.value);
        });
    }

    function getBindingClip() {
        return isSourceMode() ? buildActionSourceBindingClip(model.sourceDocument) : model.document;
    }

    function getDocumentDuration() {
        return isSourceMode()
            ? calculateActionSourceDuration(model.sourceDocument)
            : Math.max(0, Number(model.document?.duration) || 0);
    }

    function getSelectedSceneIds() {
        const selectedIds = typeof window.getSelectedObjectUUIDs === 'function'
            ? window.getSelectedObjectUUIDs().map(String)
            : [];
        if (!selectedIds.length) {
            const selectedUuid = typeof window.getSingleSelectedUUID === 'function'
                ? window.getSingleSelectedUUID()
                : window.selectedObjectUUID;
            if (selectedUuid) selectedIds.push(String(selectedUuid));
        }
        return selectedIds;
    }

    function getSelectedObjectContext() {
        collectTargetDescriptors();
        const selectedIds = getSelectedSceneIds();
        const ownerIds = new Set(selectedIds.map((selectedId) => {
            const ikHandle = window.resolveEditorIKSelectionObject?.(selectedId);
            if (ikHandle?.parent) return String(ikHandle.parent.uuid || ikHandle.parent.id || '');
            return selectedId.includes('_node_') ? selectedId.split('_node_')[0] : selectedId;
        }).filter(Boolean));
        if (ownerIds.size !== 1) return null;
        const ownerId = Array.from(ownerIds)[0];
        const descriptor = Array.from(targetDescriptors.values()).find((entry) => {
            if (entry.kind !== 'object') return false;
            return [entry.object?.uuid, entry.object?.id, entry.object?.mesh?.uuid]
                .filter((value) => value !== undefined && value !== null)
                .map(String)
                .includes(ownerId);
        });
        if (!descriptor) return null;
        return {
            descriptor,
            objectId: String(descriptor.object?.uuid || descriptor.object?.id || ownerId)
        };
    }

    function getSelectedTargetContext() {
        if (selectionScope === 'widget') {
            const refs = getProjectGUIEditorSingleton()?.getSelectedWidgetRefs?.() || [];
            if (refs.length !== 1) return null;
            collectTargetDescriptors();
            const key = `widget:${refs[0].interfaceId}:${refs[0].widgetId}`;
            const descriptor = targetDescriptors.get(key);
            return descriptor ? { descriptor, targetId: key } : null;
        }
        const context = getSelectedObjectContext();
        return context ? { descriptor: context.descriptor, targetId: context.objectId } : null;
    }

    function getActiveActionTargetContext() {
        collectTargetDescriptors();
        const activeDescriptor = model.document && boundTargetKey
            ? targetDescriptors.get(boundTargetKey) || (boundTarget?.key === boundTargetKey ? boundTarget : null)
            : null;
        if (activeDescriptor?.key) {
            const targetId = activeDescriptor.kind === 'widget'
                ? activeDescriptor.key
                : String(activeDescriptor.object?.uuid || activeDescriptor.object?.id || '');
            if (targetId) return { descriptor: activeDescriptor, targetId };
        }
        const activePath = normalizePath(currentPath).toLowerCase();
        if (!model.document || !activePath) return getSelectedTargetContext();
        const associatedTargets = actionAssociations.getTargetsForAction(activePath);
        const objectMatches = associatedTargets.objectIds
            .map((targetId) => {
                const descriptor = Array.from(targetDescriptors.values()).find((entry) => (
                    entry.kind === 'object'
                    && [entry.object?.uuid, entry.object?.id]
                        .filter((value) => value !== undefined && value !== null)
                        .map(String).includes(targetId)
                ));
                return descriptor ? { descriptor, targetId } : null;
            }).filter(Boolean);
        const widgetMatches = associatedTargets.widgetKeys
            .map((targetId) => {
                const descriptor = targetDescriptors.get(targetId);
                return descriptor ? { descriptor, targetId } : null;
            }).filter(Boolean);
        const matches = [...objectMatches, ...widgetMatches];
        return matches.length === 1 ? matches[0] : getSelectedTargetContext();
    }

    function getAssociatedAction(context) {
        return context?.descriptor?.kind === 'widget'
            ? actionAssociations.getWidget(context.targetId)
            : actionAssociations.get(context?.targetId);
    }

    async function setAssociatedAction(context, path) {
        const saved = context?.descriptor?.kind === 'widget'
            ? await actionAssociations.setWidget(context.targetId, path)
            : await actionAssociations.set(context?.targetId, path);
        if (saved && context?.descriptor?.kind === 'object' && /\.action$/i.test(path)) {
            if (disableActiveBoneConstraints(context.descriptor.object, window) > 0) {
                window.markSceneDirty?.();
                window.refreshInspector?.();
                window.editorIKController?.update?.();
            }
        }
        return saved;
    }

    let creatingAction = false;
    let convertingAction = false;
    async function createNewAction(rawName, nameInput) {
        if (creatingAction) return false;
        await actionAssociations.ensureLoaded();
        await ensureEditorTargetsLoaded();
        const context = getActiveActionTargetContext();
        if (model.document && currentPath && !context) {
            window.showToast?.('Select the object or skeleton for this Action before creating a new one.', 'warning');
            return false;
        }
        const name = rawName.trim().replace(/\.actionsrc$/i, '');
        if (!name || name === '.' || name === '..' || /[<>:"/\\|?*\x00-\x1f]/.test(name) || /[. ]$/.test(name)) {
            window.showToast?.('Enter a valid action name.', 'warning');
            nameInput.focus();
            return false;
        }
        const projectRoot = normalizePath(window.projectRoot || getEditorEngine()?.projectRoot || '').replace(/\/$/, '');
        if (!projectRoot) {
            window.showToast?.('Open a project before creating an Action.', 'warning');
            return false;
        }
        const path = `${projectRoot}/actions/${name}.actionsrc`;
        creatingAction = true;
        newActionButton.disabled = true;
        createActionButton.disabled = true;
        createActionSubmit.disabled = true;
        try {
            const existing = await fetch(`/fs/read?path=${encodeURIComponent(path)}`, { cache: 'no-store' });
            if (existing.ok) throw new Error('An Action with this name already exists.');
            if (existing.status !== 404) throw new Error(`Could not check the Action name (${existing.status}).`);
            const source = normalizeActionSourceData({ name, fps: Number(fpsInput.value) || 60 });
            const saved = await fetch('/api/save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path, content: JSON.stringify(source, null, 2) })
            });
            if (!saved.ok) throw new Error(`Could not create Action (${saved.status}).`);
            if (context) {
                const associated = await setAssociatedAction(context, path);
                if (!associated) throw new Error('Action created, but it could not be assigned to the active target.');
            }
            const loaded = await loadAction(path, { targetKey: context?.descriptor?.key });
            if (!loaded) throw new Error('Action created, but it could not be opened.');
            await refreshScenePreviewBindings();
            await window.__actionEditorSceneAnimationService?.refresh?.({ reloadAssociations: true, force: true });
            Promise.resolve(window.loadDirectory?.(`${projectRoot}/actions`)).catch((error) => {
                console.warn('[ActionEditor] Could not refresh Action assets:', error);
            });
            return true;
        } catch (error) {
            console.error('[ActionEditor] Could not create Action:', error);
            window.showToast?.(error.message || String(error), 'error');
            return false;
        } finally {
            creatingAction = false;
            newActionButton.disabled = false;
            createActionButton.disabled = false;
            createActionSubmit.disabled = false;
        }
    }
    newActionForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (await createNewAction(newActionName.value, newActionName)) newActionName.value = '';
    });
    createActionPopover.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!await createNewAction(createActionName.value, createActionName)) return;
        createActionName.value = '';
        createActionPopover.hidden = true;
        createActionButton.setAttribute('aria-expanded', 'false');
    });

    function syncActionSelectValue() {
        actionPicker.setValue(currentPath);
    }

    async function refreshActionAssets() {
        const projectRoot = normalizePath(window.projectRoot || getEditorEngine()?.projectRoot || '');
        if (!projectRoot) {
            actionAssets = [];
            actionPicker.setItems([]);
            syncActionSelectValue();
            return actionAssets;
        }
        try {
            const response = await fetch(`/fs/search?query=${encodeURIComponent('.action')}&root=${encodeURIComponent(projectRoot)}`, { cache: 'no-store' });
            if (!response.ok) throw new Error(`Could not list actions (${response.status})`);
            const payload = await response.json();
            const paths = (Array.isArray(payload?.items) ? payload.items : [])
                .map((item) => normalizePath(item?.path))
                .filter((path) => /\.(?:action|actionsrc)$/i.test(path));
            actionAssets = Array.from(new Set(paths)).sort((left, right) => left.localeCompare(right));
        } catch (error) {
            console.warn('[ActionEditor] Could not refresh action list:', error);
            return actionAssets;
        }

        actionPicker.setItems(actionAssets);
        syncActionSelectValue();
        return actionAssets;
    }

    async function clearLoadedAction(options = {}) {
        stopPlayback();
        releaseBoundTargetPreview({ preservePropertyState: options.evaluatePose === false, preserveConstraintEnabled: true });
        currentPath = '';
        missingActionPath = '';
        model = new ActionClipModel();
        availableChannels = [];
        createTimeline({ resetTime: true, evaluatePose: options.evaluatePose !== false });
        if (panel) {
            panel.state = panel.state || {};
            panel.state.openActionPath = '';
        }
        syncActionSelectValue();
        updateUi();
        return true;
    }

    async function syncActionFromSelectedTarget() {
        const serial = ++selectionSyncSerial;
        await actionAssociations.ensureLoaded();
        await ensureEditorTargetsLoaded();
        await refreshScenePreviewBindings();
        if (serial !== selectionSyncSerial) return false;
        const context = getSelectedTargetContext();
        if (!context) {
            // Keep the current action and its evaluated pose while the object is
            // temporarily deselected (for example while changing selected bones).
            syncActionSelectValue();
            return false;
        }

        const associatedPath = getAssociatedAction(context);
        if (!associatedPath) {
            if (context.descriptor?.object?.type === 'Camera' && model.document) {
                // Keep the edited animation visible while a camera is selected
                // for a scene-wide camera marker.
                syncActionSelectValue();
                return true;
            }
            if (!await clearLoadedAction({ evaluatePose: false })) return false;
            setBoundTarget(context.descriptor.key, { silent: true, evaluatePose: false });
            syncActionSelectValue();
            return true;
        }

        if (normalizePath(associatedPath).toLowerCase() === normalizePath(currentPath).toLowerCase()) {
            if (boundTargetKey !== context.descriptor.key) {
                setBoundTarget(context.descriptor.key, { silent: true, evaluatePose: false });
            } else {
                // A bone-selection change only changes which channels are keyed.
                // It must not resample the action and overwrite the live pose.
                boundTarget = context.descriptor;
                refreshBoundTargetChannels(false);
                updateUi();
            }
            syncActionSelectValue();
            return true;
        }
        return loadAction(associatedPath, {
            targetKey: context.descriptor.key,
            evaluatePose: false
        });
    }

    async function chooseActionForSelectedTarget(actionPath) {
        const context = getSelectedTargetContext();
        const normalizedActionPath = normalizePath(actionPath);
        if (!normalizedActionPath) {
            if (!await clearLoadedAction()) {
                syncActionSelectValue();
                return false;
            }
            if (context) {
                setBoundTarget(context.descriptor.key, { silent: true });
                await setAssociatedAction(context, '');
                await refreshScenePreviewBindings();
                await window.__actionEditorSceneAnimationService?.refresh?.({ reloadAssociations: true });
                previewBoundTargetAtTime(globalTimelineState.time);
            }
            return true;
        }

        const loaded = await loadAction(normalizedActionPath, {
            targetKey: context?.descriptor?.key || boundTargetKey
        });
        if (!loaded) {
            syncActionSelectValue();
            return false;
        }
        if (context) {
            if (boundTargetKey !== context.descriptor.key) {
                const compatibility = validateActionTargetCompatibility(getBindingClip(), context.descriptor);
                const missing = compatibility.missingTracks.slice(0, 3).join(', ');
                const suffix = compatibility.missingTracks.length > 3 ? ', ...' : '';
                const message = missing
                    ? `Action was not assigned. Target is missing channels: ${missing}${suffix}`
                    : 'Action was not assigned to the selected target.';
                window.showToast?.(message, 'warning');
                syncActionSelectValue();
                return false;
            }
            const saved = await setAssociatedAction(context, normalizedActionPath);
            if (!saved && typeof window.showToast === 'function') {
                window.showToast('The animation opened, but its editor association could not be saved.', 'warning');
            }
            await refreshScenePreviewBindings();
            await window.__actionEditorSceneAnimationService?.refresh?.({ reloadAssociations: true, force: true });
            previewBoundTargetAtTime(globalTimelineState.time);
        }
        syncActionSelectValue();
        return true;
    }

    function syncSourceTimelineExtent() {
        if (!timelineView) return;
        timelineView.timelineExtent = Math.max(
            Number(timelineView.currentTime) || 0,
            getScenePreviewDuration()
        );
        timelineView.renderCanvas();
    }

    function commitLayerChange(callback, options = {}) {
        stopPlayback();
        const changed = callback();
        if (!changed) return false;
        refreshBoundTargetChannels(false);
        if (options.recreateTimeline === true) createTimeline();
        else {
            timelineView?.resetTimelineEnd({ preserveViewport: true });
            syncSourceTimelineExtent();
            timelineView?.render();
            renderLayerEditor();
            previewBoundTargetAtTime(timelineView?.currentTime || 0);
            updateUi();
        }
        return true;
    }

    function renderLayerEditor() {
        const previous = workspace.querySelector('.action-layer-editor');
        if (previous) {
            previous.__mergePopoverAbort?.abort();
            previous.remove();
        }
        if (!isSourceMode()) return null;

        const editor = document.createElement('div');
        editor.className = 'action-layer-editor';
        const layerToolbar = document.createElement('div');
        layerToolbar.className = 'action-layer-toolbar';
        const title = document.createElement('span');
        title.className = 'action-layer-toolbar-title';
        title.textContent = 'Animation Layers / NLA';
        const addButton = createButton('+ Layer', 'Add an animation layer');
        const duplicateButton = createButton('Duplicate', 'Duplicate the active animation layer');
        const removeButton = createButton('− Layer', 'Remove the active animation layer');
        const mergeButton = createButton('Merge', 'Bake the active layer into the layer directly below it');
        const upButton = createButton('↑', 'Move the active layer up in the blend stack');
        const downButton = createButton('↓', 'Move the active layer down in the blend stack');
        removeButton.disabled = model.layers.length <= 1;
        mergeButton.disabled = !model.canMergeActiveLayerDown();
        const toolbarActions = document.createElement('div');
        toolbarActions.className = 'action-layer-toolbar-actions';
        toolbarActions.append(addButton, duplicateButton, removeButton, mergeButton, upButton, downButton);

        const mergePopover = document.createElement('div');
        mergePopover.className = 'action-layer-merge-popover';
        mergePopover.hidden = true;
        mergePopover.setAttribute('role', 'dialog');
        mergePopover.setAttribute('aria-label', 'Merge bake settings');
        const mergeTitle = document.createElement('div');
        mergeTitle.className = 'action-layer-merge-title';
        mergeTitle.textContent = 'Merge Layer Down';
        const smartBakeLabel = document.createElement('label');
        smartBakeLabel.className = 'action-layer-merge-check';
        const smartBakeInput = document.createElement('input');
        smartBakeInput.type = 'checkbox';
        smartBakeInput.checked = mergeBakeSettings.smartBake;
        smartBakeInput.setAttribute('aria-label', 'Smart Bake');
        smartBakeLabel.append(smartBakeInput, document.createTextNode('Smart Bake'));
        const availableKeysLabel = document.createElement('label');
        availableKeysLabel.className = 'action-layer-merge-check';
        const availableKeysInput = document.createElement('input');
        availableKeysInput.type = 'checkbox';
        availableKeysInput.checked = mergeBakeSettings.availableKeys;
        availableKeysInput.setAttribute('aria-label', 'Available Keys');
        availableKeysLabel.append(availableKeysInput, document.createTextNode('Available Keys'));
        const thresholdLabel = document.createElement('label');
        thresholdLabel.className = 'action-layer-merge-field';
        const thresholdText = document.createElement('span');
        thresholdText.textContent = 'Threshold';
        const thresholdInput = document.createElement('input');
        thresholdInput.type = 'range';
        thresholdInput.min = '0';
        thresholdInput.max = '5';
        thresholdInput.step = '0.05';
        thresholdInput.value = String(mergeBakeSettings.thresholdPercent);
        const thresholdOutput = document.createElement('output');
        thresholdOutput.textContent = `${mergeBakeSettings.thresholdPercent.toFixed(2)}%`;
        thresholdLabel.append(thresholdText, thresholdInput, thresholdOutput);
        const intervalLabel = document.createElement('label');
        intervalLabel.className = 'action-layer-merge-field';
        const intervalText = document.createElement('span');
        intervalText.textContent = 'Bake Every';
        const intervalInput = document.createElement('input');
        intervalInput.type = 'number';
        intervalInput.min = '1';
        intervalInput.max = '120';
        intervalInput.step = '1';
        intervalInput.value = String(mergeBakeSettings.sampleIntervalFrames);
        intervalInput.setAttribute('aria-label', 'Bake interval in frames');
        const intervalUnit = document.createElement('output');
        intervalUnit.textContent = 'frame';
        intervalLabel.append(intervalText, intervalInput, intervalUnit);
        const mergeActions = document.createElement('div');
        mergeActions.className = 'action-layer-merge-actions';
        const cancelMergeButton = createButton('Cancel');
        const confirmMergeButton = createButton('Merge Down');
        mergeActions.append(cancelMergeButton, confirmMergeButton);
        mergePopover.append(mergeTitle, smartBakeLabel, availableKeysLabel, thresholdLabel, intervalLabel, mergeActions);
        toolbarActions.appendChild(mergePopover);
        layerToolbar.append(title, toolbarActions);
        editor.appendChild(layerToolbar);

        const mergePopoverAbort = new AbortController();
        editor.__mergePopoverAbort = mergePopoverAbort;
        const closeMergePopover = () => {
            mergePopover.hidden = true;
            mergeButton.setAttribute('aria-expanded', 'false');
        };
        const syncSmartBakeControls = () => {
            thresholdInput.disabled = !smartBakeInput.checked;
            thresholdLabel.classList.toggle('is-disabled', !smartBakeInput.checked);
        };
        mergeButton.setAttribute('aria-haspopup', 'dialog');
        mergeButton.setAttribute('aria-expanded', 'false');
        syncSmartBakeControls();

        addButton.addEventListener('click', () => commitLayerChange(
            () => model.addLayer('', getBoundTargetReferencePose()),
            { recreateTimeline: true }
        ));
        duplicateButton.addEventListener('click', () => commitLayerChange(() => model.duplicateActiveLayer(), { recreateTimeline: true }));
        removeButton.addEventListener('click', () => commitLayerChange(() => model.removeActiveLayer(), { recreateTimeline: true }));
        mergeButton.addEventListener('click', (event) => {
            event.stopPropagation();
            mergePopover.hidden = !mergePopover.hidden;
            mergeButton.setAttribute('aria-expanded', String(!mergePopover.hidden));
            if (!mergePopover.hidden) {
                smartBakeInput.checked = mergeBakeSettings.smartBake;
                availableKeysInput.checked = mergeBakeSettings.availableKeys;
                thresholdInput.value = String(mergeBakeSettings.thresholdPercent);
                thresholdOutput.textContent = `${mergeBakeSettings.thresholdPercent.toFixed(2)}%`;
                intervalInput.value = String(mergeBakeSettings.sampleIntervalFrames);
                intervalUnit.textContent = mergeBakeSettings.sampleIntervalFrames === 1 ? 'frame' : 'frames';
                syncSmartBakeControls();
                smartBakeInput.focus();
            }
        });
        smartBakeInput.addEventListener('change', () => {
            syncSmartBakeControls();
        });
        thresholdInput.addEventListener('input', () => {
            const thresholdPercent = Math.max(0, Math.min(5, Number(thresholdInput.value) || 0));
            thresholdOutput.textContent = `${thresholdPercent.toFixed(2)}%`;
        });
        intervalInput.addEventListener('change', () => {
            const sampleIntervalFrames = Math.max(1, Math.min(120, Math.round(Number(intervalInput.value) || 1)));
            intervalInput.value = String(sampleIntervalFrames);
            intervalUnit.textContent = sampleIntervalFrames === 1 ? 'frame' : 'frames';
        });
        cancelMergeButton.addEventListener('click', closeMergePopover);
        confirmMergeButton.addEventListener('click', () => {
            mergeBakeSettings.smartBake = smartBakeInput.checked;
            mergeBakeSettings.availableKeys = availableKeysInput.checked;
            mergeBakeSettings.thresholdPercent = Math.max(0, Math.min(5, Number(thresholdInput.value) || 0));
            mergeBakeSettings.sampleIntervalFrames = Math.max(1, Math.min(120, Math.round(Number(intervalInput.value) || 1)));
            closeMergePopover();
            commitLayerChange(() => model.mergeActiveLayerDown({
                fps: Number(fpsInput.value) || model.sourceDocument?.fps || 60,
                baseValues: getBoundTargetBaseValues(),
                simplify: mergeBakeSettings.smartBake,
                availableKeys: mergeBakeSettings.availableKeys,
                relativeTolerance: mergeBakeSettings.thresholdPercent / 100,
                rotationToleranceDegrees: mergeBakeSettings.thresholdPercent,
                sampleIntervalFrames: mergeBakeSettings.sampleIntervalFrames
            }), { recreateTimeline: true });
        });
        document.addEventListener('pointerdown', (event) => {
            if (!mergePopover.hidden && !toolbarActions.contains(event.target)) closeMergePopover();
        }, { signal: mergePopoverAbort.signal });
        document.addEventListener('keydown', (event) => {
            if (!mergePopover.hidden && event.key === 'Escape') closeMergePopover();
        }, { signal: mergePopoverAbort.signal });
        upButton.addEventListener('click', () => commitLayerChange(() => model.moveActiveLayer(1)));
        downButton.addEventListener('click', () => commitLayerChange(() => model.moveActiveLayer(-1)));

        [...model.layers].reverse().forEach((layer) => {
            const row = document.createElement('div');
            row.className = `action-layer-row${layer.id === model.activeLayerId ? ' is-active' : ''}${layer.muted ? ' is-muted' : ''}`;
            row.dataset.layerId = layer.id;

            const name = document.createElement('span');
            name.className = 'action-layer-name';
            name.textContent = layer.name;
            name.title = 'Click to edit this layer. Double-click to rename it.';
            name.addEventListener('click', () => {
                commitLayerChange(() => model.setActiveLayer(layer.id), { recreateTimeline: true });
            });
            name.addEventListener('dblclick', async (event) => {
                event.stopPropagation();
                const nextName = await window.EditorModal?.prompt?.('Layer Name:', layer.name);
                if (nextName) commitLayerChange(() => model.updateLayer(layer.id, { name: nextName }));
            });

            const controls = document.createElement('div');
            controls.className = 'action-layer-controls';
            const muteButton = document.createElement('button');
            muteButton.type = 'button';
            muteButton.className = `action-layer-mini${layer.muted ? ' is-active' : ''}`;
            muteButton.textContent = 'M';
            muteButton.title = 'Mute layer';
            const soloButton = document.createElement('button');
            soloButton.type = 'button';
            soloButton.className = `action-layer-mini${layer.solo ? ' is-active' : ''}`;
            soloButton.textContent = 'S';
            soloButton.title = 'Solo layer';
            const lockButton = document.createElement('button');
            lockButton.type = 'button';
            lockButton.className = `action-layer-mini${layer.locked ? ' is-active' : ''}`;
            lockButton.textContent = 'L';
            lockButton.title = 'Lock keyframe editing on this layer';
            const blendSelect = document.createElement('select');
            blendSelect.className = 'action-layer-blend';
            [['override', 'Override'], ['combine', 'Combine'], ['additive', 'Additive']].forEach(([value, label]) => {
                const option = document.createElement('option');
                option.value = value;
                option.textContent = label;
                blendSelect.appendChild(option);
            });
            blendSelect.value = layer.blendMode;
            const weightInput = document.createElement('input');
            weightInput.className = 'action-layer-weight';
            weightInput.type = 'number';
            weightInput.min = '0';
            weightInput.max = '1';
            weightInput.step = '0.05';
            weightInput.value = String(layer.weight);
            weightInput.title = 'Layer weight';
            controls.append(muteButton, soloButton, lockButton, blendSelect, weightInput);

            muteButton.addEventListener('click', () => commitLayerChange(() => model.updateLayer(layer.id, { muted: !layer.muted })));
            soloButton.addEventListener('click', () => commitLayerChange(() => model.updateLayer(layer.id, { solo: !layer.solo })));
            lockButton.addEventListener('click', () => commitLayerChange(() => model.updateLayer(layer.id, { locked: !layer.locked })));
            blendSelect.addEventListener('change', () => commitLayerChange(() => model.updateLayer(layer.id, { blendMode: blendSelect.value })));
            weightInput.addEventListener('change', () => commitLayerChange(() => model.updateLayer(layer.id, { weight: Number(weightInput.value) })));

            row.append(name, controls);
            editor.appendChild(row);
        });
        workspace.appendChild(editor);
        return editor;
    }

    function getEditorEngine() {
        return window.engineRef || window.engine || window.logic?.engine || null;
    }

    function isElementVisible(element) {
        if (!element?.isConnected) return false;
        const rect = element.getBoundingClientRect?.();
        if (rect && (rect.width <= 0 || rect.height <= 0)) return false;
        if (typeof window.getComputedStyle !== 'function') return true;
        const style = window.getComputedStyle(element);
        return style.display !== 'none' && style.visibility !== 'hidden';
    }

    function hasVisibleViewport() {
        return Array.from(document.querySelectorAll('#panel-viewport-container')).some(isElementVisible);
    }

    function getVisibleGUIEditorControllers() {
        const panels = window.layoutMgr?.panels ? Array.from(window.layoutMgr.panels) : [];
        return panels
            .map((entry) => entry?.state?.guiEditorController)
            .filter((controller) => controller?._panelActive !== false && isElementVisible(controller?.root));
    }

    function resolveBoundTargetWidget() {
        if (boundTarget?.kind !== 'widget') return null;
        if (boundTarget.guiEditor && typeof boundTarget.guiEditor.getWidgetById === 'function') {
            return boundTarget.guiEditor.getWidgetById(boundTarget.interfaceId, boundTarget.widgetId) || null;
        }
        return boundTarget.widget || null;
    }

    function scheduleObjectPreviewRender() {
        if (objectPreviewRenderFrame !== null) return;
        const callback = () => {
            objectPreviewRenderFrame = null;
            if (!hasVisibleViewport()) return;
            const engine = getEditorEngine();
            if (typeof engine?.render === 'function') engine.render();
        };
        if (typeof window.requestAnimationFrame === 'function') {
            objectPreviewRenderFrame = window.requestAnimationFrame(callback);
        } else {
            callback();
        }
    }

    function releaseBoundTargetPreview(options = {}) {
        boundTargetPreviewSnapshot = null;
        if (options.preservePropertyState !== true) restorePropertyPreviews(options);
    }

    function ensureBoundTargetPreviewSnapshot() {
        if ((!isSourceMode() && boundTarget?.kind !== 'object') || boundTargetPreviewSnapshot) return;
        boundTargetPreviewSnapshot = captureActionTargetState(availableChannels);
    }

    function getBoundTargetBaseValues() {
        ensureBoundTargetPreviewSnapshot();
        return new Map((boundTargetPreviewSnapshot || []).map((entry) => [
            entry.channel.name,
            entry.values.slice()
        ]));
    }

    function getBoundTargetReferencePose() {
        return Object.fromEntries(Array.from(getBoundTargetBaseValues().entries()));
    }

    function applyPreviewAtTime(time) {
        if (isSourceMode()) {
            ensureBoundTargetPreviewSnapshot();
            return applyActionSourceTargetPreview(
                model.sourceDocument,
                availableChannels,
                time,
                boundTargetPreviewSnapshot
            );
        }
        return applyActionTargetPreview(model.document, availableChannels, time);
    }

    function previewBoundTargetAtTime(time, constraintOptions = null) {
        if (getEditorEngine()?.isPlaying === true) return false;
        const sceneApplied = previewSceneObjectsAtTime(time, constraintOptions);
        updateCameraMarkerPreview(time);
        if (!boundTarget || !model.document || !availableChannels.length) return sceneApplied;
        if (boundTarget.kind === 'widget') {
            const controllers = getVisibleGUIEditorControllers();
            const liveWidget = resolveBoundTargetWidget();
            if (!liveWidget) return sceneApplied;
            const appliedChannels = isSourceMode()
                ? applyPreviewAtTime(time)
                : applyActionTargetPreview(model.document, availableChannels, time);
            if (!appliedChannels.length) return sceneApplied;
            const properties = appliedChannels.map((channel) => channel.property).filter(Boolean);
            controllers.forEach((controller) => {
                if (typeof controller.previewActionTargetWidget === 'function') {
                    controller.previewActionTargetWidget(boundTarget.interfaceId, liveWidget, properties);
                } else if (typeof controller.renderStage === 'function') {
                    controller.renderStage();
                }
            });
            return true;
        }
        return sceneApplied;
    }

    async function ensureEditorTargetsLoaded() {
        const guiEditor = getProjectGUIEditorSingleton();
        const projectRoot = window.projectRoot || getEditorEngine()?.projectRoot || '';
        if (projectRoot && typeof guiEditor.ensureLoaded === 'function') {
            await guiEditor.ensureLoaded(projectRoot);
        }
        return guiEditor;
    }

    function collectTargetDescriptors() {
        targetDescriptors.clear();
        const engine = getEditorEngine();
        const objects = engine && typeof engine.getAllGameObjects === 'function'
            ? engine.getAllGameObjects({ includeRemoved: false })
            : (Array.isArray(engine?.gameObjects) ? engine.gameObjects : []);
        objects.filter(Boolean).forEach((object) => {
            const key = `object:${object.uuid || object.id || object.name}`;
            targetDescriptors.set(key, {
                key,
                kind: 'object',
                label: String(object.name || object.mesh?.name || 'Game Object'),
                object,
                getEditorIKHandles: () => {
                    const resolver = window.getEditorIKAnimationObjectsForOwner
                        || window.getEditorIKSelectionObjectsForOwner;
                    return typeof resolver === 'function' ? resolver(object) : [];
                },
                updateEditorIK: () => window.editorIKController?.update?.()
            });
        });

        const guiEditor = getProjectGUIEditorSingleton();
        (guiEditor?.asset?.interfaces || []).forEach((guiInterface) => {
            (guiInterface.widgets || []).forEach((widget) => {
                const key = `widget:${guiInterface.id}:${widget.id}`;
                targetDescriptors.set(key, {
                    key,
                    kind: 'widget',
                    label: `${guiInterface.name || 'Interface'} / ${widget.name || widget.type || 'Widget'}`,
                    interfaceId: guiInterface.id,
                    widgetId: widget.id,
                    widget,
                    guiEditor
                });
            });
        });
    }

    function getSceneActionDuration(data, sourceFile = isActionSourceData(data)) {
        if (sourceFile) return calculateActionSourceDuration(data);
        let finalKeyTime = 0;
        (data?.tracks || []).forEach((track) => {
            (track?.times || []).forEach((time) => {
                finalKeyTime = Math.max(finalKeyTime, Number(time) || 0);
            });
        });
        return Math.max(0, Number(data?.duration) || finalKeyTime);
    }

    async function loadSceneAction(actionPath, force = false) {
        const normalizedPath = normalizePath(actionPath);
        const cacheKey = normalizedPath.toLowerCase();
        const workingPreview = !force ? actionWorkingSet.getPreviewData(normalizedPath) : null;
        if (workingPreview) {
            const loaded = {
                ...workingPreview,
                duration: getSceneActionDuration(workingPreview.data, workingPreview.sourceFile)
            };
            sceneActionCache.set(cacheKey, loaded);
            return loaded;
        }
        if (!force && sceneActionCache.has(cacheKey)) return sceneActionCache.get(cacheKey);
        const response = await fetch(`/fs/read?path=${encodeURIComponent(normalizedPath)}`, { cache: 'no-store' });
        if (!response.ok) throw new Error(`Could not read scene action (${response.status})`);
        const rawData = JSON.parse(await response.text());
        const sourceFile = normalizedPath.toLowerCase().endsWith('.actionsrc') || isActionSourceData(rawData);
        const data = sourceFile
            ? normalizeActionSourceData(rawData)
            : new ActionClipModel(rawData).document;
        if (!data) throw new Error('Invalid scene action data.');
        const loaded = {
            path: normalizedPath,
            sourceFile,
            data,
            duration: getSceneActionDuration(data, sourceFile)
        };
        sceneActionCache.set(cacheKey, loaded);
        return loaded;
    }

    async function refreshScenePreviewBindings(options = {}) {
        const serial = ++scenePreviewRefreshSerial;
        await actionAssociations.ensureLoaded();
        await ensureEditorTargetsLoaded();
        collectTargetDescriptors();
        const descriptorsByObjectId = new Map();
        Array.from(targetDescriptors.values()).filter((descriptor) => descriptor.kind === 'object').forEach((descriptor) => {
            [descriptor.object?.uuid, descriptor.object?.id, descriptor.object?.mesh?.uuid]
                .filter((value) => value !== undefined && value !== null && String(value))
                .forEach((value) => descriptorsByObjectId.set(String(value), descriptor));
        });
        const associations = actionAssociations.document?.objectActions || {};
        const loadedBindings = await Promise.all(Object.keys(associations).map(async (objectId) => {
            const descriptor = descriptorsByObjectId.get(String(objectId));
            const actionPath = actionAssociations.get(objectId);
            if (!descriptor || !actionPath) return null;
            try {
                const loaded = await loadSceneAction(actionPath, options.force === true);
                const bindingClip = loaded.sourceFile ? buildActionSourceBindingClip(loaded.data) : loaded.data;
                const channels = buildActionTargetChannels(descriptor, bindingClip);
                const existing = scenePreviewBindings.get(String(objectId));
                const matchesBoundTarget = descriptor.object === boundTarget?.object;
                const snapshot = matchesBoundTarget && boundTargetPreviewSnapshot
                    ? boundTargetPreviewSnapshot
                    : (existing?.object === descriptor.object ? existing.snapshot : captureActionTargetState(channels));
                return {
                    ...loaded,
                    objectId: String(objectId),
                    object: descriptor.object,
                    descriptor,
                    channels,
                    snapshot
                };
            } catch (error) {
                console.warn(`[ActionEditor] Could not prepare ${actionPath} for global preview:`, error);
                return null;
            }
        }));
        const widgetAssociations = actionAssociations.document?.widgetActions || {};
        const widgetBindings = await Promise.all(Object.keys(widgetAssociations).map(async (widgetKey) => {
            const descriptor = targetDescriptors.get(widgetKey);
            const actionPath = actionAssociations.getWidget(widgetKey);
            if (!descriptor || !actionPath) return null;
            try {
                const loaded = await loadSceneAction(actionPath, options.force === true);
                const bindingClip = loaded.sourceFile ? buildActionSourceBindingClip(loaded.data) : loaded.data;
                const channels = buildActionTargetChannels(descriptor, bindingClip);
                const widget = descriptor.guiEditor.getWidgetById(descriptor.interfaceId, descriptor.widgetId);
                const existing = scenePreviewBindings.get(widgetKey);
                return {
                    ...loaded,
                    objectId: widgetKey,
                    object: widget,
                    descriptor,
                    channels,
                    snapshot: existing?.object === widget
                        ? existing.snapshot
                        : captureActionTargetState(channels)
                };
            } catch (error) {
                console.warn(`[ActionEditor] Could not prepare ${actionPath}:`, error);
                return null;
            }
        }));
        if (serial !== scenePreviewRefreshSerial) return false;
        scenePreviewBindings.clear();
        [...loadedBindings, ...widgetBindings].filter(Boolean).forEach((binding) => (
            scenePreviewBindings.set(binding.objectId, binding)
        ));
        if (timelineView) {
            timelineView.timelineExtent = Math.max(
                Number(timelineView.currentTime) || 0,
                getScenePreviewDuration()
            );
            timelineView.renderCanvas();
        }
        return true;
    }

    function getScenePreviewDuration() {
        let duration = getDocumentDuration();
        scenePreviewBindings.forEach((binding) => {
            const usesOpenAction = normalizePath(binding.path).toLowerCase() === normalizePath(currentPath).toLowerCase();
            duration = Math.max(duration, usesOpenAction ? getDocumentDuration() : binding.duration);
        });
        return duration;
    }

    function previewSceneObjectsAtTime(time, constraintOptions = null) {
        const engine = getEditorEngine();
        if (engine?.isPlaying === true) {
            restorePropertyPreviews();
            return false;
        }
        let changedInverse = false;
        if (boundTarget?.kind === 'object') {
            changedInverse = syncChildOfInverses(boundTarget.object, isSourceMode() ? model.sourceDocument : null);
            if (!areActionTargetIKChannelsCurrent(boundTarget, availableChannels)) {
                refreshBoundTargetChannels(false);
                boundTargetPreviewSnapshot = extendActionTargetState(boundTargetPreviewSnapshot, availableChannels);
            }
        }
        const evaluatedObjects = new Set();
        const previewBindings = [];
        scenePreviewBindings.forEach((binding) => {
            if (binding.descriptor?.kind === 'widget' && binding.object === resolveBoundTargetWidget()) return;
            const usesOpenAction = currentPath && (
                binding.object === boundTarget?.object
                || normalizePath(binding.path).toLowerCase() === normalizePath(currentPath).toLowerCase()
            );
            const sourceFile = usesOpenAction ? isSourceMode() : binding.sourceFile;
            const data = usesOpenAction
                ? (sourceFile ? model.sourceDocument : model.document)
                : binding.data;
            if (!data) return;
            if (syncChildOfInverses(binding.object, sourceFile ? data : null)) changedInverse = true;
            const bindingClip = sourceFile ? buildActionSourceBindingClip(data) : data;
            const isBoundObject = binding.object === boundTarget?.object;
            const channels = isBoundObject && usesOpenAction
                ? availableChannels
                : buildActionTargetChannels(binding.descriptor, bindingClip);
            if (!isBoundObject && binding.descriptor?.kind === 'object'
                && !areActionTargetIKChannelsCurrent(binding.descriptor, binding.channels)) {
                binding.channels = channels;
                binding.snapshot = extendActionTargetState(binding.snapshot, channels);
            }
            const snapshot = isBoundObject && boundTargetPreviewSnapshot
                ? boundTargetPreviewSnapshot
                : binding.snapshot;
            previewBindings.push({
                object: binding.object,
                objectId: binding.objectId,
                descriptor: binding.descriptor,
                sourceFile,
                data,
                channels,
                snapshot
            });
            evaluatedObjects.add(binding.object);
        });

        if (boundTarget?.kind === 'object' && model.document && !evaluatedObjects.has(boundTarget.object)) {
            ensureBoundTargetPreviewSnapshot();
            previewBindings.push({
                object: boundTarget.object,
                objectId: String(boundTarget.object?.uuid || boundTarget.object?.id || ''),
                sourceFile: isSourceMode(),
                data: isSourceMode() ? model.sourceDocument : model.document,
                channels: availableChannels,
                snapshot: boundTargetPreviewSnapshot
            });
        }
        const controller = window.editorIKController;
        const canMarkAuthoredWrite = typeof controller?.beginAuthoredWrite === 'function';
        if (canMarkAuthoredWrite) controller.beginAuthoredWrite();
        let result;
        let applied = false;
        try {
            result = applyActionEditorScenePreview(previewBindings, time, {
                isGameplayPlaying: engine?.isPlaying === true,
                applyPropertyStrips: (source, previewTime, binding) => (
                    binding.descriptor?.kind === 'widget'
                        ? 0
                        : applySourcePropertyStrips(source, previewTime, binding.object)
                )
            });
            applied = result.appliedChannels > 0 || result.appliedProperties > 0;
            // Solve the editor constraints INSIDE the authored-write window, so the
            // values the timeline just wrote are read as the elements' own
            // transforms. Solving outside the window makes them look like viewport
            // edits, which then cancels the constraint (the animation appeared to
            // override the parenting).
            if (applied || changedInverse || constraintOptions?.forceUpdate === true) controller?.update?.(constraintOptions || undefined);
        } finally {
            if (canMarkAuthoredWrite) controller.endAuthoredWrite();
        }
        if (result.appliedChannels) {
            const controllers = getVisibleGUIEditorControllers();
            previewBindings.filter((binding) => binding.descriptor?.kind === 'widget').forEach((binding) => {
                const properties = binding.channels.map((channel) => channel.property).filter(Boolean);
                controllers.forEach((controller) => controller.previewActionTargetWidget?.(
                    binding.descriptor.interfaceId,
                    binding.object,
                    properties
                ));
            });
        }
        if (applied || changedInverse || constraintOptions?.forceUpdate === true) {
            scheduleObjectPreviewRender();
        }
        return applied || changedInverse;
    }

    function refreshTargetOptions(options = {}) {
        if (options.collect !== false) collectTargetDescriptors();
        if (boundTargetKey && targetDescriptors.has(boundTargetKey)) {
            boundTarget = targetDescriptors.get(boundTargetKey);
        } else {
            boundTargetKey = '';
            boundTarget = null;
        }
    }

    function refreshBoundTargetChannels(resetTimeline = true) {
        const bindingClip = getBindingClip();
        availableChannels = boundTarget && model.document
            ? buildActionTargetChannels(boundTarget, bindingClip)
            : [];
        if (timelineView) {
            if (resetTimeline) timelineView.setAvailableChannels(availableChannels);
            else {
                timelineView.availableChannels = availableChannels.slice();
                timelineView.render();
            }
            syncTimelineKeyingChannels();
            syncTimelineSelectionFilter();
        }
    }

    function setBoundTarget(targetKey, options = {}) {
        stopPlayback();
        refreshTargetOptions();
        const previousKey = boundTargetKey;
        const candidate = targetDescriptors.get(String(targetKey || '')) || null;
        const preservedAnimationSnapshot = options.evaluatePose === false && candidate?.kind === 'object'
            ? Array.from(scenePreviewBindings.values()).find((binding) => binding.object === candidate.object)?.snapshot || null
            : null;
        if (candidate && model.document) {
            const compatibility = validateActionTargetCompatibility(getBindingClip(), candidate);
            if (!compatibility.compatible) {
                boundTargetKey = previousKey;
                syncActionSelectValue();
                if (!options.silent && typeof window.showToast === 'function') {
                    const names = compatibility.missingTracks.slice(0, 3).join(', ');
                    const suffix = compatibility.missingTracks.length > 3 ? ', ...' : '';
                    window.showToast(`Target is incompatible. Missing channels: ${names}${suffix}`, 'warning');
                }
                return false;
            }
        }
        const targetChanged = (candidate?.key || '') !== previousKey;
        if (targetChanged) {
            releaseBoundTargetPreview({ preservePropertyState: options.evaluatePose === false, preserveConstraintEnabled: true });
        }
        boundTargetKey = candidate?.key || '';
        boundTarget = candidate;
        if (isSourceMode() && boundTarget?.kind === 'object') {
            model.ensureConstraintEnabledStates(boundTarget.object);
        }
        refreshBoundTargetChannels(targetChanged);
        if (preservedAnimationSnapshot) boundTargetPreviewSnapshot = preservedAnimationSnapshot;
        ensureBoundTargetPreviewSnapshot();
        if (options.evaluatePose !== false && (targetChanged || options.evaluatePose === true)) {
            previewBoundTargetAtTime(timelineView?.currentTime || 0);
        }
        updateUi();
        return true;
    }

    /**
     * Brings the editor constraints (IK, Child Of) up to date before keying so
     * any pending gizmo edit or external transform write is folded in first.
     */
    function syncEditorConstraintsForKeying() {
        const controller = window.editorIKController;
        if (!controller || typeof controller.update !== 'function') return false;
        controller.update();
        getEditorEngine()?.render?.();
        return true;
    }

    /**
     * Value a keyframe must store for one channel.
     *
     * A Child Of controlled element displays its SOLVED pose but owns a
     * different, pre-constraint transform. Keys have to record the owned value:
     * storing the solved pose makes playback feed it back as the element's own
     * transform and apply the driver a second time, which is what made animating
     * a constrained element drift away from whatever was carrying it.
     */
    function readKeyingValues(channel) {
        if (channel?.isTransformChannel === true) {
            const controller = window.editorIKController;
            const authored = typeof controller?.resolveChildOfAuthoredTransform === 'function'
                ? controller.resolveChildOfAuthoredTransform(channel.transformTarget)
                : null;
            const property = String(channel.property || '');
            if (authored && Array.isArray(authored[property])) return authored[property].slice();
        }
        return channel.read();
    }

    function insertTargetKeyframes() {
        if (!boundTarget || !timelineView || !model.document) return false;
        stopPlayback();
        const selectedChannels = getKeyingChannels();
        if (!selectedChannels.length) {
            if (typeof window.showToast === 'function') {
                window.showToast('No target channels match the active Keying set.', 'info');
            }
            return false;
        }
        // Fold in any pending gizmo edit or external transform write first, then
        // record the element's authored value (see readKeyingValues).
        syncEditorConstraintsForKeying();
        const entries = selectedChannels.map((channel) => ({
            name: channel.name,
            type: channel.type,
            values: readKeyingValues(channel)
        }));
        const currentTime = timelineView.currentTime || 0;
        if (!model.insertKeyframes(entries, currentTime, getBoundTargetBaseValues(), { fromComposedPose: true })) return false;
        refreshBoundTargetChannels(false);
        timelineView.setCurrentTime(currentTime);
        updateUi();
        return true;
    }

    function previewPoseBreakdown() {
        const session = poseBreakdownSession;
        if (!session) return;
        const entries = samplePoseBreakdown(session.context, session.factor, session.group, session.axis);
        const valuesByName = new Map(entries.map((entry) => [entry.name, entry.values]));
        restoreActionTargetState(session.original.map((entry) => ({
            channel: entry.channel,
            values: valuesByName.get(entry.channel.name) || entry.values
        })));
        window.editorIKController?.update?.();
        getEditorEngine()?.render?.();
        statusMain.textContent = `Pose Breakdowner ${Math.round(session.factor * 100)}% · ${session.group === 'ALL' ? 'All transforms' : session.group} · ${session.axis} · Click/Enter to confirm · Esc to cancel`;
    }

    function finishPoseBreakdown(commit = false) {
        const session = poseBreakdownSession;
        if (!session) return false;
        poseBreakdownSession = null;
        window.removeEventListener('pointermove', session.onPointerMove, true);
        window.removeEventListener('pointerdown', session.onPointerDown, true);
        window.removeEventListener('contextmenu', session.onContextMenu, true);
        if (commit) {
            const entries = samplePoseBreakdown(session.context, session.factor, session.group, session.axis);
            if (entries.length && model.insertKeyframes(
                entries.map(({ name, type, values }) => ({ name, type, values })),
                session.time,
                getBoundTargetBaseValues(),
                { fromComposedPose: true }
            )) {
                renderAfterMutation();
                return true;
            }
        }
        restoreActionTargetState(session.original);
        window.editorIKController?.update?.();
        getEditorEngine()?.render?.();
        updateUi();
        return false;
    }

    function startPoseBreakdown(event = null) {
        if (poseBreakdownSession) return false;
        if (!boundTarget || boundTarget.kind !== 'object' || !timelineView || !model.document
            || (isSourceMode() && model.activeLayer?.locked === true)) return false;
        stopPlayback();
        syncEditorConstraintsForKeying();
        const channels = getSelectedTimelineChannelDefinitions().map((channel) => ({
            ...channel,
            read: () => readKeyingValues(channel)
        }));
        const time = Number(timelineView.currentTime) || 0;
        const context = createPoseBreakdownContext({
            clip: getBindingClip(),
            source: isSourceMode() ? model.sourceDocument : null,
            channels,
            time,
            baseValues: getBoundTargetBaseValues()
        });
        if (!context) {
            window.showToast?.('Select animated bones or IK helpers and place the playhead between two keyed poses.', 'info');
            return false;
        }
        closeToolbarMenus();
        const session = {
            context,
            original: captureActionTargetState(channels),
            time,
            factor: 0.5,
            group: 'ALL',
            axis: 'FREE',
            startX: Number.isFinite(event?.clientX) ? event.clientX : null,
            onPointerMove(moveEvent) {
                if (session.startX === null) session.startX = moveEvent.clientX;
                session.factor = Math.max(0, Math.min(1, 0.5 + (moveEvent.clientX - session.startX) / 320));
                previewPoseBreakdown();
            },
            onPointerDown(pointerEvent) {
                pointerEvent.preventDefault();
                pointerEvent.stopImmediatePropagation();
                finishPoseBreakdown(pointerEvent.button === 0);
            },
            onContextMenu(contextEvent) { contextEvent.preventDefault(); }
        };
        poseBreakdownSession = session;
        window.addEventListener('pointermove', session.onPointerMove, true);
        window.addEventListener('pointerdown', session.onPointerDown, true);
        window.addEventListener('contextmenu', session.onContextMenu, true);
        previewPoseBreakdown();
        return true;
    }

    function getActiveKeyingTargetLabels() {
        if (boundTarget?.kind === 'object') {
            return getActionKeyingTargetLabelsForSelection(boundTarget, getSelectedSceneIds());
        }
        const activeChannels = timelineView.getActiveChannelDefinitions();
        const activeTargetLabels = Array.from(new Set(activeChannels
            .map((channel) => channel?.targetLabel)
            .filter(Boolean)));
        if (!activeTargetLabels.length && availableChannels[0]?.targetLabel) {
            activeTargetLabels.push(availableChannels[0].targetLabel);
        }
        return activeTargetLabels;
    }

    function getKeyingChannels() {
        if (!timelineView) return [];
        const activeChannels = timelineView.getActiveChannelDefinitions();
        const targetLabels = getActiveKeyingTargetLabels();
        if (keyingSelect.value !== 'available') {
            return filterActionTargetKeyingChannelsForSelection(
                availableChannels,
                keyingSelect.value,
                targetLabels,
                getSelectedSceneIds()
            );
        }
        if (boundTarget?.kind !== 'object') return activeChannels;
        const selectedTargets = new Set(targetLabels);
        return activeChannels.filter((channel) => selectedTargets.has(channel?.targetLabel));
    }

    function syncTimelineKeyingChannels() {
        if (!timelineView || keyingSelect.value === 'available') return;
        timelineView.setActiveChannelDefinitions(getKeyingChannels());
    }

    function getSelectedTimelineChannelDefinitions() {
        if (boundTarget?.kind !== 'object') return [];
        const selectedLabels = new Set(getActionKeyingTargetLabelsForSelection(
            boundTarget,
            getSelectedSceneIds()
        ));
        if (!selectedLabels.size) return [];
        return availableChannels.filter((channel) => selectedLabels.has(channel?.targetLabel));
    }

    function syncTimelineSelectionFilter() {
        if (!timelineView) return;
        timelineView.setVisibleChannelDefinitions(
            onlyShowSelectedChannels ? getSelectedTimelineChannelDefinitions() : null
        );
    }

    function selectedTrackIndices() {
        return timelineView ? timelineView.getSelectedTrackIndices() : [];
    }

    function closeBakeMotionPopup() {
        if (bakeMotionPopup?.isConnected) bakeMotionPopup.remove();
        bakeMotionPopup = null;
    }

    function getTimelineRowTargetLabel(row) {
        if (row?.kind === 'channel-group') return String(row.label || '');
        if (row?.kind === 'track' || row?.kind === 'component') {
            return String(row.channelDefinition?.targetLabel || '');
        }
        return '';
    }

    function makeBakeFrameTimes(startFrame, endFrame, fps) {
        const first = Math.min(startFrame, endFrame);
        const last = Math.max(startFrame, endFrame);
        return Array.from({ length: last - first + 1 }, (_entry, index) => (first + index) / fps);
    }

    async function createSelectedBakeAction(tracks, fps, endTime, previousTime) {
        const projectRoot = normalizePath(window.projectRoot || getEditorEngine()?.projectRoot || '').replace(/\/$/, '');
        if (!projectRoot || !currentPath) throw new Error('Open an Action in a project first.');
        const extension = isSourceMode() ? '.actionsrc' : '.action';
        const stem = getFilename(currentPath).replace(/\.(actionsrc|action)$/i, '').replace(/\.\d{3}$/, '');
        let outputPath = '';
        let outputName = '';
        for (let index = 1; index <= 9999; index++) {
            outputName = `${stem}.${String(index).padStart(3, '0')}`;
            outputPath = `${projectRoot}/actions/${outputName}${extension}`;
            const existing = await window.fetch(`/fs/read?path=${encodeURIComponent(outputPath)}`, { cache: 'no-store' });
            if (existing.status === 404) break;
            if (!existing.ok) throw new Error(`Could not check the Action name (${existing.status}).`);
            if (index === 9999) throw new Error('No free Action name is available.');
        }
        const clip = { name: outputName, duration: endTime, tracks };
        const data = isSourceMode()
            ? normalizeActionSourceData({
                name: outputName,
                fps,
                layers: [{ name: 'Base Layer', blendMode: 'override', clip }]
            })
            : new ActionClipModel(clip).document;
        const saved = await window.fetch('/api/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: outputPath, content: JSON.stringify(data, null, 2) })
        });
        if (!saved.ok) throw new Error(`Could not create baked Action (${saved.status}).`);
        const objectId = String(boundTarget?.object?.uuid || boundTarget?.object?.id || '');
        if (objectId && !await actionAssociations.set(objectId, outputPath)) {
            throw new Error('Baked Action was created, but could not be assigned to the selected object.');
        }
        await refreshActionAssets();
        const targetKey = boundTargetKey;
        if (!await loadAction(outputPath, { targetKey })) {
            throw new Error('Baked Action was created, but could not be opened.');
        }
        timelineView?.setCurrentTime(previousTime, { snap: false });
        await refreshScenePreviewBindings({ force: true });
        await window.__actionEditorSceneAnimationService?.refresh?.({ reloadAssociations: true, force: true });
        return outputName;
    }

    async function performSelectedActionBake(settings) {
        if (!model.document || boundTarget?.kind !== 'object') {
            window.showToast?.('Open an Action for the selected object first.', 'warning');
            return false;
        }
        if (getEditorEngine()?.isPlaying === true) {
            window.showToast?.('Stop gameplay before baking an Action.', 'warning');
            return false;
        }
        if (settings.overwrite && isSourceMode() && model.activeLayer?.locked === true) {
            window.showToast?.('Unlock the active layer before baking.', 'warning');
            return false;
        }
        const properties = new Set([
            settings.location ? 'position' : '',
            settings.rotation ? 'quaternion' : '',
            settings.scale ? 'scale' : ''
        ].filter(Boolean));
        if (!properties.size) {
            window.showToast?.('Enable Location, Rotation, or Scale.', 'warning');
            return false;
        }
        const selectedIds = getSelectedSceneIds();
        const labels = getActionKeyingTargetLabelsForSelection(boundTarget, selectedIds);
        const ownerIds = [boundTarget.object?.uuid, boundTarget.object?.id, boundTarget.object?.mesh?.uuid]
            .filter(Boolean).map(String);
        const handleIds = new Set(availableChannels.map((channel) => channel.editorSelectionId).filter(Boolean).map(String));
        const foreignSelection = selectedIds.some((id) => !ownerIds.includes(id)
            && !ownerIds.some((ownerId) => id.startsWith(`${ownerId}_node_`))
            && !handleIds.has(id));
        if (foreignSelection) {
            window.showToast?.('Bake one Action at a time. Select objects or bones from the open Action.', 'warning');
            return false;
        }
        if (selectedIds.some((id) => ownerIds.includes(id)) && !labels.includes(boundTarget.label)) {
            labels.push(boundTarget.label);
        }
        if (!selectedIds.length || !labels.length) {
            window.showToast?.('Select an object or bone in the open Action first.', 'warning');
            return false;
        }
        const channels = filterActionTargetKeyingChannelsForSelection(
            availableChannels, 'location_rotation_scale', labels, selectedIds
        ).filter((channel) => properties.has(channel.property));
        if (!channels.length) {
            window.showToast?.('The selection has no transform channels to bake.', 'warning');
            return false;
        }
        if (settings.globalTransform && !window.THREE?.Matrix4) {
            window.showToast?.('Global transform evaluation is unavailable.', 'error');
            return false;
        }
        const fps = Math.max(1, Number(fpsInput.value) || 60);
        const frames = makeActionBakeFrames(settings.startFrame, settings.endFrame, settings.step);
        if (settings.seamlessLoop && settings.endFrame <= settings.startFrame) {
            window.showToast?.('Seamless Loop needs at least two frames.', 'warning');
            return false;
        }
        if (frames.length > 30000) {
            window.showToast?.('Reduce the bake range or increase Frame Step.', 'warning');
            return false;
        }
        stopPlayback();
        const enabledBoneNames = enableSelectedBonePhysicsSimulation(boundTarget.object, channels);
        if (enabledBoneNames.length) {
            window.markSceneDirty?.();
            window.refreshInspector?.();
            window.refreshOutliner?.();
        }
        const previousTime = Number(timelineView?.currentTime) || 0;
        const baseValues = getBoundTargetBaseValues();
        let tracks;
        try {
            const readFrame = (_frame, time) => {
                boundTarget.object?.mesh?.updateMatrixWorld?.(true);
                const globalTransforms = new Map();
                const readBakeValues = (channel) => {
                    if (!settings.globalTransform || !channel.isTransformChannel || !channel.transformTarget) {
                        return readKeyingValues(channel);
                    }
                    const target = channel.transformTarget;
                    if (!globalTransforms.has(target)) {
                        globalTransforms.set(target, readGlobalActionBakeTransform(window.THREE, target));
                    }
                    const values = globalTransforms.get(target)?.[channel.property];
                    if (!values) throw new Error(`Could not evaluate the global transform of ${channel.targetLabel || channel.name}.`);
                    return values.slice();
                };
                const entries = channels.map((channel) => ({
                    name: channel.name,
                    type: channel.type,
                    values: readBakeValues(channel)
                }));
                return settings.overwrite && isSourceMode()
                    ? remapActionSourceCombineKeyframes(
                        model.sourceDocument, model.activeLayerId, entries, time, baseValues
                    )
                    : entries;
            };
            tracks = withFreshBonePhysicsBakeRuntimes(getEditorEngine(), window.THREE, (hasBonePhysics) => {
                if (hasBonePhysics) {
                    const evaluateFrame = (_frame, time) => {
                        previewSceneObjectsAtTime(time, {
                            forceUpdate: true,
                            bonePhysicsPlaying: true,
                            bonePhysicsDeltaTime: 1 / fps
                        });
                    };
                    const physicsChannels = settings.seamlessLoop
                        ? getBonePhysicsBakeChannelNames(boundTarget.object, channels)
                        : null;
                    if (physicsChannels?.size) {
                        return collectSeamlessBonePhysicsBakeTracks(
                            frames, fps, evaluateFrame, readFrame, physicsChannels, window.THREE,
                            settings.warmupCycles
                        );
                    }
                    return collectBonePhysicsBakeTracks(frames, fps, evaluateFrame, readFrame);
                }
                return collectActionBakeTracks(frames, fps, (frame, time) => {
                    previewSceneObjectsAtTime(time);
                    window.editorIKController?.update?.();
                    return readFrame(frame, time);
                });
            });
        } catch (error) {
            console.error('[ActionEditor] Selected Action bake failed:', error);
            window.showToast?.(error.message || String(error), 'error');
            return false;
        } finally {
            previewBoundTargetAtTime(previousTime);
        }
        if (!tracks.length) return false;
        const firstTime = frames[0] / fps;
        const lastTime = frames[frames.length - 1] / fps;
        if (!settings.overwrite) {
            try {
                const outputName = await createSelectedBakeAction(tracks, fps, lastTime, previousTime);
                window.showToast?.(`${outputName} baked from the selection.`, 'success');
                return true;
            } catch (error) {
                console.error('[ActionEditor] Could not create selected bake Action:', error);
                window.showToast?.(error.message || String(error), 'error');
                return false;
            }
        }
        if (!model.beginTransaction()) {
            window.showToast?.('The active animation layer is locked.', 'warning');
            return false;
        }
        model.previewTransaction((clip) => replaceBakedActionTrackRange(clip, tracks, firstTime, lastTime));
        if (!model.commitTransaction()) return false;
        renderAfterMutation({ resetTimelineEnd: true, preserveViewport: true });
        window.showToast?.(`${channels.length} selected channel${channels.length === 1 ? '' : 's'} baked.`, 'success');
        return true;
    }

    function closeBakeSelectionPopup() {
        bakeSelectionPopup?.remove();
        bakeSelectionPopup = null;
    }

    function openBakeSelectionPopup(event) {
        if (!model.document || boundTarget?.kind !== 'object') {
            window.showToast?.('Open an Action for the selected object first.', 'warning');
            return;
        }
        closeBakeSelectionPopup();
        const fps = Math.max(1, Number(fpsInput.value) || 60);
        const previewActive = previewRangeToggle.classList.contains('is-active');
        const defaults = {
            start: previewActive ? Number(previewStartInput.value) : 0,
            end: previewActive ? Number(previewEndInput.value) : Math.max(0, Math.ceil(getScenePreviewDuration() * fps))
        };
        const popup = document.createElement('div');
        popup.className = 'action-motion-bake-popup';
        popup.setAttribute('role', 'dialog');
        popup.setAttribute('aria-label', 'Bake Action');
        const title = document.createElement('div');
        title.className = 'action-motion-bake-popup-title';
        title.textContent = 'Bake Action';
        const fields = document.createElement('div');
        fields.className = 'action-selection-bake-fields';
        const addFrameField = (label, value, min) => {
            const text = document.createElement('span');
            text.textContent = label;
            const input = document.createElement('input');
            input.type = 'number';
            input.min = String(min);
            input.step = '1';
            input.value = String(value);
            fields.append(text, input);
            return input;
        };
        const startInput = addFrameField('Start', defaults.start, 0);
        const endInput = addFrameField('End', defaults.end, 0);
        const stepInput = addFrameField('Frame Step', 1, 1);
        const addCheck = (label) => {
            const row = document.createElement('label');
            row.className = 'action-selection-bake-option';
            const input = document.createElement('input');
            input.type = 'checkbox';
            input.checked = true;
            row.append(input, document.createTextNode(label));
            return { row, input };
        };
        const location = addCheck('Location');
        const rotation = addCheck('Rotation');
        const scale = addCheck('Scale');
        const globalTransform = addCheck('Global Transform');
        const overwrite = addCheck('Overwrite Current Action');
        const seamlessLoop = addCheck('Seamless Loop');
        seamlessLoop.input.checked = false;
        seamlessLoop.row.title = 'Warm up Bone Physics over the chosen number of cycles and close the first and last bone poses.';
        const warmupFields = document.createElement('div');
        warmupFields.className = 'action-selection-bake-fields';
        const warmupLabel = document.createElement('label');
        warmupLabel.htmlFor = 'action-bake-warmup-cycles';
        warmupLabel.textContent = 'Warmup Cycles';
        const warmupInput = document.createElement('input');
        warmupInput.id = 'action-bake-warmup-cycles';
        warmupInput.type = 'number';
        warmupInput.min = '1';
        warmupInput.step = '1';
        warmupInput.value = String(suggestBonePhysicsWarmupCycles(defaults.start, defaults.end));
        let warmupEdited = false;
        warmupInput.addEventListener('input', () => { warmupEdited = true; });
        const updateSuggestedWarmup = () => {
            if (warmupEdited) return;
            const start = Number(startInput.value);
            const end = Number(endInput.value);
            if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
                warmupInput.value = String(suggestBonePhysicsWarmupCycles(start, end));
            }
        };
        startInput.addEventListener('change', updateSuggestedWarmup);
        endInput.addEventListener('change', updateSuggestedWarmup);
        warmupFields.append(warmupLabel, warmupInput);
        warmupFields.style.display = 'none';
        seamlessLoop.input.addEventListener('change', () => {
            updateSuggestedWarmup();
            warmupFields.style.display = seamlessLoop.input.checked ? 'grid' : 'none';
            popup.style.top = `${Math.max(8, Math.min(Number.parseFloat(popup.style.top) || 8,
                window.innerHeight - popup.offsetHeight - 8))}px`;
        });
        const actions = document.createElement('div');
        actions.className = 'action-selection-bake-actions';
        const bake = createButton('Bake');
        const cancel = createButton('Cancel');
        actions.append(bake, cancel);
        popup.append(title, fields, location.row, rotation.row, scale.row, globalTransform.row,
            overwrite.row, seamlessLoop.row, warmupFields, actions);
        document.body.appendChild(popup);
        const x = Number(event?.clientX) || window.innerWidth / 2;
        const y = Number(event?.clientY) || window.innerHeight / 2;
        popup.style.left = `${Math.max(8, Math.min(x, window.innerWidth - popup.offsetWidth - 8))}px`;
        popup.style.top = `${Math.max(8, Math.min(y, window.innerHeight - popup.offsetHeight - 8))}px`;
        bakeSelectionPopup = popup;
        cancel.addEventListener('click', closeBakeSelectionPopup);
        bake.addEventListener('click', async () => {
            const startFrame = Math.round(Number(startInput.value));
            const endFrame = Math.round(Number(endInput.value));
            const step = Math.round(Number(stepInput.value));
            const warmupCycles = Number(warmupInput.value);
            if (!Number.isFinite(startFrame) || !Number.isFinite(endFrame) || !Number.isFinite(step)
                || startFrame < 0 || endFrame < startFrame || step < 1) {
                window.showToast?.('Enter a valid Start, End, and Frame Step.', 'warning');
                return;
            }
            if (seamlessLoop.input.checked && (!Number.isSafeInteger(warmupCycles) || warmupCycles < 1)) {
                window.showToast?.('Enter a positive integer for Warmup Cycles.', 'warning');
                return;
            }
            bake.disabled = true;
            const success = await performSelectedActionBake({
                startFrame, endFrame, step,
                location: location.input.checked,
                rotation: rotation.input.checked,
                scale: scale.input.checked,
                globalTransform: globalTransform.input.checked,
                overwrite: overwrite.input.checked,
                seamlessLoop: seamlessLoop.input.checked,
                warmupCycles
            });
            if (success) closeBakeSelectionPopup();
            else bake.disabled = false;
        });
        startInput.focus();
    }

    function readTransformComponents(object) {
        return {
            position: [Number(object?.position?.x) || 0, Number(object?.position?.y) || 0, Number(object?.position?.z) || 0],
            quaternion: [
                Number(object?.quaternion?.x) || 0,
                Number(object?.quaternion?.y) || 0,
                Number(object?.quaternion?.z) || 0,
                Number.isFinite(Number(object?.quaternion?.w)) ? Number(object.quaternion.w) : 1
            ],
            scale: [
                Number.isFinite(Number(object?.scale?.x)) ? Number(object.scale.x) : 1,
                Number.isFinite(Number(object?.scale?.y)) ? Number(object.scale.y) : 1,
                Number.isFinite(Number(object?.scale?.z)) ? Number(object.scale.z) : 1
            ]
        };
    }

    function performBakeMotionToChildren(targetLabel, settings) {
        const THREE = window.THREE;
        if (!THREE?.Matrix4 || !THREE?.Vector3 || !THREE?.Quaternion || !boundTarget || !model.document) return false;
        const relationship = collectDirectActionTransformChildren(availableChannels, targetLabel);
        if (relationship.source?.kind !== 'bone' || !relationship.children.length) {
            window.showToast?.('This bone has no directly parented transform children to bake.', 'info');
            return false;
        }
        const enabledProperties = new Set([
            settings.location ? 'position' : '',
            settings.rotation ? 'quaternion' : '',
            settings.scale ? 'scale' : ''
        ].filter(Boolean));
        if (!enabledProperties.size) {
            window.showToast?.('Enable at least one source transform component.', 'warning');
            return false;
        }

        stopPlayback();
        ensureBoundTargetPreviewSnapshot();
        const baseSnapshot = boundTargetPreviewSnapshot || captureActionTargetState(availableChannels);
        const visibleSnapshot = captureActionTargetState(availableChannels);
        const baseValues = getBoundTargetBaseValues();
        const fps = Math.max(1, Math.min(240, Math.round(Number(settings.fps) || 60)));
        const times = makeBakeFrameTimes(settings.startFrame, settings.endFrame, fps);
        const sourceObject = relationship.source.object;
        const updateEvaluatedWorld = () => {
            boundTarget.object?.mesh?.updateMatrixWorld?.(true);
            sourceObject?.updateWorldMatrix?.(true, true);
            relationship.children.forEach((child) => child.object?.updateWorldMatrix?.(true, true));
        };
        const evaluateAt = (time) => {
            restoreActionTargetState(baseSnapshot);
            applyPreviewAtTime(time);
            updateEvaluatedWorld();
        };

        const samples = [];
        let frozenPose;
        try {
            evaluateAt(settings.sourcePose === 'current' ? settings.currentTime : times[0]);
            frozenPose = readTransformComponents(sourceObject);
            times.forEach((time) => {
                evaluateAt(time);
                const parentWorld = sourceObject.parent?.matrixWorld?.clone?.() || new THREE.Matrix4();
                const childWorld = new Map();
                relationship.children.forEach((child) => {
                    childWorld.set(child, child.getWorldMatrix?.() || child.object.matrixWorld.clone());
                });
                samples.push({
                    time,
                    parentWorld,
                    sourceLocal: readTransformComponents(sourceObject),
                    childWorld
                });
            });
        } catch (error) {
            console.error('[ActionEditor] Bake Motion to Children sampling failed:', error);
            window.showToast?.(error.message || String(error), 'error');
            return false;
        } finally {
            restoreActionTargetState(visibleSnapshot);
            updateEvaluatedWorld();
        }

        const tracksByName = new Map();
        const appendEntries = (time, entries) => {
            const remapped = isSourceMode()
                ? remapActionSourceCombineKeyframes(model.sourceDocument, model.activeLayerId, entries, time, baseValues)
                : entries;
            remapped.forEach((entry) => {
                let track = tracksByName.get(entry.name);
                if (!track) {
                    track = { name: entry.name, type: entry.type, times: [], values: [] };
                    tracksByName.set(entry.name, track);
                }
                track.times.push(time);
                track.values.push(...entry.values);
            });
        };

        samples.forEach((sample) => {
            const sourceLocal = {
                position: enabledProperties.has('position') ? frozenPose.position : sample.sourceLocal.position,
                quaternion: enabledProperties.has('quaternion') ? frozenPose.quaternion : sample.sourceLocal.quaternion,
                scale: enabledProperties.has('scale') ? frozenPose.scale : sample.sourceLocal.scale
            };
            const localMatrix = new THREE.Matrix4().compose(
                new THREE.Vector3(...sourceLocal.position),
                new THREE.Quaternion(...sourceLocal.quaternion).normalize(),
                new THREE.Vector3(...sourceLocal.scale)
            );
            const newSourceWorld = new THREE.Matrix4().multiplyMatrices(sample.parentWorld, localMatrix);
            const inverseSourceWorld = newSourceWorld.clone().invert();
            const entries = [];
            enabledProperties.forEach((property) => {
                const channel = relationship.source.channels.get(property);
                if (channel) entries.push({ name: channel.name, type: channel.type, values: frozenPose[property].slice() });
            });
            relationship.children.forEach((child) => {
                const childLocal = new THREE.Matrix4().multiplyMatrices(inverseSourceWorld, sample.childWorld.get(child));
                const position = new THREE.Vector3();
                const quaternion = new THREE.Quaternion();
                const scale = new THREE.Vector3();
                childLocal.decompose(position, quaternion, scale);
                const valuesByProperty = {
                    position: [position.x, position.y, position.z],
                    quaternion: [quaternion.x, quaternion.y, quaternion.z, quaternion.w],
                    scale: [scale.x, scale.y, scale.z]
                };
                Array.from(child.channels.values())
                    .sort((left, right) => actionTransformPropertyOrder(left.property) - actionTransformPropertyOrder(right.property))
                    .forEach((channel) => entries.push({
                        name: channel.name,
                        type: channel.type,
                        values: valuesByProperty[channel.property].slice()
                    }));
            });
            appendEntries(sample.time, entries);
        });

        const range = [{ start: times[0], end: times[times.length - 1] }];
        const bakedTracks = Array.from(tracksByName.values()).map((track) => simplifyBakedTrack({
            ...track,
            interpolation: 2301
        }, range, {
            simplify: settings.smartBake,
            relativeTolerance: settings.thresholdPercent / 100,
            rotationToleranceDegrees: settings.thresholdPercent
        }));
        if (!model.beginTransaction()) {
            window.showToast?.('The active animation layer is locked.', 'warning');
            return false;
        }
        model.previewTransaction((clip) => {
            replaceBakedActionTrackRange(clip, bakedTracks, range[0].start, range[0].end);
        });
        const changed = model.commitTransaction();
        if (!changed) return false;
        renderAfterMutation({ resetTimelineEnd: true, preserveViewport: true });
        const childNames = relationship.children.map((child) => child.label).join(', ');
        window.showToast?.(`Motion baked from ${targetLabel} to ${childNames}.`, 'success');
        return true;
    }

    function openBakeMotionPopup(targetLabel, event) {
        closeBakeMotionPopup();
        const fps = Math.max(1, Math.min(240, Math.round(Number(fpsInput.value) || 60)));
        const popup = document.createElement('div');
        popup.className = 'action-motion-bake-popup';
        popup.setAttribute('role', 'dialog');
        popup.setAttribute('aria-label', 'Bake Motion to Children');
        const title = document.createElement('div');
        title.className = 'action-motion-bake-popup-title';
        title.textContent = 'Bake Motion to Children';
        const makeNumberField = (labelText, value) => {
            const label = document.createElement('label');
            label.className = 'action-layer-merge-field';
            const text = document.createElement('span');
            text.textContent = labelText;
            const input = document.createElement('input');
            input.type = 'number';
            input.step = '1';
            input.value = String(value);
            const unit = document.createElement('output');
            unit.textContent = 'frame';
            label.append(text, input, unit);
            return { label, input };
        };
        const start = makeNumberField('Start Frame', 0);
        const end = makeNumberField('End Frame', Math.max(0, Math.round(getDocumentDuration() * fps)));
        const components = document.createElement('div');
        components.className = 'action-motion-bake-components';
        const componentInputs = {};
        [['location', 'Location'], ['rotation', 'Rotation'], ['scale', 'Scale']].forEach(([key, labelText]) => {
            const label = document.createElement('label');
            label.className = 'action-layer-merge-check';
            const input = document.createElement('input');
            input.type = 'checkbox';
            input.checked = true;
            componentInputs[key] = input;
            label.append(input, document.createTextNode(labelText));
            components.appendChild(label);
        });
        const pose = document.createElement('fieldset');
        pose.className = 'action-motion-bake-source-pose';
        const poseLegend = document.createElement('legend');
        poseLegend.textContent = 'Source Pose';
        pose.appendChild(poseLegend);
        const poseGroupName = `action-motion-bake-pose-${Date.now()}`;
        [['start', 'Start Frame'], ['current', 'Current Frame']].forEach(([value, labelText], index) => {
            const label = document.createElement('label');
            const input = document.createElement('input');
            input.type = 'radio';
            input.name = poseGroupName;
            input.value = value;
            input.checked = index === 0;
            label.append(input, document.createTextNode(labelText));
            pose.appendChild(label);
        });
        const smartLabel = document.createElement('label');
        smartLabel.className = 'action-layer-merge-check';
        const smartInput = document.createElement('input');
        smartInput.type = 'checkbox';
        smartInput.checked = mergeBakeSettings.smartBake;
        smartLabel.append(smartInput, document.createTextNode('Smart Bake'));
        const thresholdLabel = document.createElement('label');
        thresholdLabel.className = 'action-layer-merge-field';
        const thresholdText = document.createElement('span');
        thresholdText.textContent = 'Threshold';
        const thresholdInput = document.createElement('input');
        thresholdInput.type = 'range';
        thresholdInput.min = '0';
        thresholdInput.max = '5';
        thresholdInput.step = '0.05';
        thresholdInput.value = String(mergeBakeSettings.thresholdPercent);
        const thresholdOutput = document.createElement('output');
        thresholdOutput.textContent = `${mergeBakeSettings.thresholdPercent.toFixed(2)}%`;
        thresholdLabel.append(thresholdText, thresholdInput, thresholdOutput);
        const actions = document.createElement('div');
        actions.className = 'action-layer-merge-actions';
        const cancel = createButton('Cancel');
        const bake = createButton('Bake');
        actions.append(cancel, bake);
        popup.append(title, start.label, end.label, components, pose, smartLabel, thresholdLabel, actions);
        document.body.appendChild(popup);
        const rect = popup.getBoundingClientRect();
        popup.style.left = `${Math.max(4, Math.min(Number(event?.clientX) || 0, window.innerWidth - rect.width - 4))}px`;
        popup.style.top = `${Math.max(4, Math.min(Number(event?.clientY) || 0, window.innerHeight - rect.height - 4))}px`;
        bakeMotionPopup = popup;
        const syncSmart = () => {
            thresholdInput.disabled = !smartInput.checked;
            thresholdLabel.classList.toggle('is-disabled', !smartInput.checked);
        };
        syncSmart();
        smartInput.addEventListener('change', syncSmart);
        thresholdInput.addEventListener('input', () => {
            thresholdOutput.textContent = `${Math.max(0, Math.min(5, Number(thresholdInput.value) || 0)).toFixed(2)}%`;
        });
        cancel.addEventListener('click', closeBakeMotionPopup);
        bake.addEventListener('click', () => {
            const startFrame = Math.round(Number(start.input.value) || 0);
            const endFrame = Math.round(Number(end.input.value) || 0);
            mergeBakeSettings.smartBake = smartInput.checked;
            mergeBakeSettings.thresholdPercent = Math.max(0, Math.min(5, Number(thresholdInput.value) || 0));
            const sourcePose = popup.querySelector('input[type="radio"]:checked')?.value || 'start';
            closeBakeMotionPopup();
            performBakeMotionToChildren(targetLabel, {
                startFrame,
                endFrame,
                fps,
                sourcePose,
                currentTime: Number(timelineView?.currentTime) || 0,
                location: componentInputs.location.checked,
                rotation: componentInputs.rotation.checked,
                scale: componentInputs.scale.checked,
                smartBake: smartInput.checked,
                thresholdPercent: mergeBakeSettings.thresholdPercent
            });
        });
        start.input.focus();
    }

    function showChannelContextMenu(row, event) {
        if (typeof window.showContextMenu !== 'function') return false;
        const targetLabel = getTimelineRowTargetLabel(row);
        const relationship = collectDirectActionTransformChildren(availableChannels, targetLabel);
        if (relationship.source?.kind !== 'bone') return false;
        window.showContextMenu?.(event, [{
            label: 'Bake Motion to Children...',
            disabled: relationship.children.length === 0 || (isSourceMode() && model.activeLayer?.locked === true),
            action: () => openBakeMotionPopup(targetLabel, event)
        }]);
        return true;
    }

    function getPlaybackDuration() {
        return getScenePreviewDuration();
    }

    function getAnimOffsetRange() {
        return {
            enabled: previewRangeToggle.classList.contains('is-active'),
            startFrame: Number(previewStartInput.value),
            endFrame: Number(previewEndInput.value),
            fadeEnabled: animOffsetEnabled,
            fadeInFrames: animOffsetFadeInFrames,
            fadeOutFrames: animOffsetFadeOutFrames
        };
    }

    function updateAnimOffsetFadeStatus() {
        const show = animOffsetEnabled && previewRangeToggle.classList.contains('is-active')
            && (animOffsetFadeInFrames > 0 || animOffsetFadeOutFrames > 0);
        animOffsetFadeStatus.hidden = !show;
        animOffsetFadeStatus.textContent = show
            ? `Fade ${animOffsetFadeInFrames}f / ${animOffsetFadeOutFrames}f`
            : '';
        animOffsetFadeStatus.title = 'Fade In / Fade Out in frames';
    }

    function onAnimOffsetTransformCommit(event) {
        if (event.detail?.handled || !animOffsetEnabled || !model.document || !boundTarget || boundTarget.kind !== 'object'
            || !timelineView || !Array.isArray(event.detail?.objects)) return;
        const sourceMode = isSourceMode();
        const layer = sourceMode ? model.activeLayer : null;
        if (layer?.locked || layer?.muted || (layer && Number(layer.weight) <= 0)) return;
        if (sourceMode && model.layers.some((entry) => entry.solo && !entry.muted) && !layer.solo) return;
        const selectedIds = event.detail.objects.map((object) => String(object?.uuid || '')).filter(Boolean);
        const labels = new Set(getActionKeyingTargetLabelsForSelection(boundTarget, selectedIds));
        if (!labels.size) return;
        const time = Number(timelineView.currentTime) || 0;
        const fps = Math.max(1, Number(fpsInput.value) || 60);
        const range = getAnimOffsetRange();
        if (animOffsetWeight(time, range, fps) <= 0) return;
        const clip = model.document;
        const tracks = new Map((clip.tracks || []).map((track) => [track.name, track]));
        const baseValues = getBoundTargetBaseValues();
        const composed = sourceMode ? evaluateActionSource(model.sourceDocument, time, baseValues) : null;
        const deltas = collectAnimOffsetDeltas(
            availableChannels, labels, tracks,
            (channel, track) => sourceMode ? composed.get(channel.name) : sampleActionTrack(track, time),
            readKeyingValues
        );
        if (!deltas.size) return;
        if (sourceMode && !model.beginTransaction()) return;
        const plans = planAnimOffset(model.document, deltas, {
            source: sourceMode ? model.sourceDocument : null,
            layer: sourceMode ? model.activeLayer : null,
            baseValues, range, fps, currentTime: time
        });
        if (!plans.length) {
            if (sourceMode) model.cancelTransaction();
            return;
        }
        const changed = sourceMode
            ? (model.previewTransaction((document) => applyAnimOffsetPlan(document, plans)), model.commitTransaction())
            : model.mutate((document) => applyAnimOffsetPlan(document, plans));
        if (!changed) return;
        event.detail.handled = true;
        queueMicrotask(() => renderAfterMutation({ preserveViewport: true }));
    }

    function getPlaybackBounds() {
        if (!previewRangeToggle.classList.contains('is-active')) {
            return { start: 0, end: getPlaybackDuration() };
        }
        const fps = Math.max(1, Number(fpsInput.value) || 60);
        return {
            start: Number(previewStartInput.value) / fps,
            end: Number(previewEndInput.value) / fps
        };
    }

    function applyPreviewRange(enabled, startFrame, endFrame, save = true) {
        const start = Math.max(0, Math.round(Number(startFrame) || 0));
        const end = Math.max(start + 1, Math.round(Number(endFrame) || 0));
        previewStartInput.value = String(start);
        previewEndInput.value = String(end);
        previewEndInput.min = String(start + 1);
        animOffsetFadeInFrames = Math.min(animOffsetFadeInFrames, end - start);
        animOffsetFadeOutFrames = Math.min(animOffsetFadeOutFrames, end - start - animOffsetFadeInFrames);
        previewRangeToggle.classList.toggle('is-active', enabled === true);
        previewRangeToggle.setAttribute('aria-pressed', String(enabled === true));
        updateAnimOffsetFadeStatus();
        timelineView?.setPreviewRange({ ...getAnimOffsetRange(), enabled: enabled === true });
        if (isPlaying) {
            const bounds = getPlaybackBounds();
            if (playbackTime < bounds.start || playbackTime > bounds.end) playbackTime = bounds.start;
        }
        updateUi();
        if (save) actionAssociations.setPreviewRange(enabled, start, end).catch((error) => {
            console.warn('[ActionEditor] Could not save Preview Range:', error);
        });
    }

    function getPlaybackRate() {
        const selectedFps = Math.max(1, Number(fpsInput.value) || playbackReferenceFps);
        return selectedFps / playbackReferenceFps;
    }

    function updatePlaybackControls() {
        playButton.textContent = isPlaying ? 'Stop' : 'Play';
        playButton.title = isPlaying ? 'Stop action playback (Alt+A)' : 'Play the action from the current frame (Alt+A)';
        playButton.classList.toggle('is-active', isPlaying);
    }

    function stopPlayback() {
        if (playbackFrame !== null && typeof window.cancelAnimationFrame === 'function') {
            window.cancelAnimationFrame(playbackFrame);
        }
        playbackFrame = null;
        playbackLastTimestamp = null;
        isPlaying = false;
        globalTimelineState.playingSources.delete(globalTimelineSource);
        updatePlaybackControls();
    }

    function playbackTick(timestamp) {
        playbackFrame = null;
        if (!isPlaying || !timelineView || !model.document || getEditorEngine()?.isPlaying === true) {
            stopPlayback();
            return;
        }
        const { start, end } = getPlaybackBounds();
        if (end <= start) {
            stopPlayback();
            return;
        }
        if (playbackLastTimestamp === null) {
            playbackLastTimestamp = timestamp;
            playbackFrame = window.requestAnimationFrame(playbackTick);
            return;
        }
        const delta = Math.max(0, Math.min(0.25, (timestamp - playbackLastTimestamp) / 1000));
        playbackLastTimestamp = timestamp;
        playbackTime += delta * getPlaybackRate();
        if (playbackTime >= end) {
            if (loopInput.checked) {
                playbackTime = start + ((playbackTime - start) % (end - start));
            } else {
                playbackTime = end;
                timelineView.setCurrentTime(end, { snap: false });
                stopPlayback();
                return;
            }
        }
        playbackConstraintOptions = { bonePhysicsDeltaTime: delta };
        try {
            timelineView.setCurrentTime(
                Math.max(start, timelineView.getPlaybackSampleTime(playbackTime, end, playbackReferenceFps)),
                { snap: false }
            );
        } finally {
            playbackConstraintOptions = null;
        }
        playbackFrame = window.requestAnimationFrame(playbackTick);
    }

    function startPlayback() {
        const { start, end } = getPlaybackBounds();
        if (getEditorEngine()?.isPlaying === true
            || !timelineView
            || end <= start
            || typeof window.requestAnimationFrame !== 'function') return false;
        stopPlayback();
        playbackTime = timelineView.currentTime;
        if (playbackTime >= end || playbackTime < start) {
            playbackTime = start;
            timelineView.setCurrentTime(start, { snap: false });
        }
        playbackLastTimestamp = null;
        isPlaying = true;
        globalTimelineState.playingSources.add(globalTimelineSource);
        updatePlaybackControls();
        playbackFrame = window.requestAnimationFrame(playbackTick);
        return true;
    }

    function togglePlayback() {
        if (isPlaying) stopPlayback();
        else startPlayback();
    }

    function updateInterpolationControl() {
        const indices = selectedTrackIndices();
        const layerLocked = isSourceMode() && model.activeLayer?.locked === true;
        interpolationSelect.disabled = !indices.length || layerLocked;
        if (!indices.length || !model.document) return;
        const selectedTracks = indices
            .map((trackIndex) => model.document.tracks[trackIndex])
            .filter(Boolean);
        const supportedModes = ['constant', 'linear', 'smooth'].filter((mode) => (
            selectedTracks.some((track) => getSupportedTrackInterpolations(track).includes(mode))
        ));
        Array.from(interpolationSelect.options).forEach((option) => {
            option.disabled = !supportedModes.includes(option.value);
        });
        const modes = new Set(indices.map((trackIndex) => getTrackInterpolation(model.document.tracks[trackIndex])));
        interpolationSelect.value = modes.size === 1 ? Array.from(modes)[0] : 'linear';
        const partiallySupported = supportedModes.filter((mode) => selectedTracks.some((track) => (
            !getSupportedTrackInterpolations(track).includes(mode)
        )));
        interpolationSelect.title = partiallySupported.length
            ? 'Some interpolation modes apply only to compatible channels'
            : (modes.size > 1 ? 'Selected channels use mixed interpolation modes' : '');
    }

    function updateUi() {
        const hasDocument = !!model.document;
        if (!hasDocument) {
            const canCreateAction = !!getSelectedTargetContext();
            newActionForm.hidden = !canCreateAction;
            emptyMessage.hidden = canCreateAction;
        }
        const keySelectionCount = model.selection.length;
        const stripSelectionCount = timelineView?.getSelectedPropertyStripRefs?.().length || 0;
        const markerSelectionCount = timelineView?.selectedCameraMarkerId || timelineView?.selectedTimelineMarkerId ? 1 : 0;
        const selectionCount = keySelectionCount + stripSelectionCount + markerSelectionCount;
        const layerLocked = isSourceMode() && model.activeLayer?.locked === true;
        fileInfo.textContent = currentPath ? `${getFilename(currentPath)}${model.isDirty ? ' *' : ''}` : 'No animation selected';
        fileInfo.title = currentPath;
        saveButton.disabled = !hasDocument || !model.isDirty;
        bakeActionButton.hidden = !isSourceMode();
        bakeActionButton.disabled = !hasDocument || !isSourceMode();
        saveFbxButton.hidden = !hasDocument;
        saveFbxButton.disabled = !hasDocument;
        reloadButton.disabled = !currentPath;
        revertButton.disabled = !hasDocument || !model.isDirty;
        undoButton.disabled = !chooseUndoHistory(model, window.historyRef);
        redoButton.disabled = !chooseRedoHistory(model, window.historyRef);
        copyButton.disabled = !keySelectionCount;
        pasteButton.disabled = !(keyframeClipboard || model.clipboard) || layerLocked;
        pasteFlippedButton.disabled = !(keyframeClipboard || model.clipboard) || layerLocked;
        deleteButton.disabled = !selectionCount || (layerLocked && !stripSelectionCount && !markerSelectionCount);
        frameButton.disabled = !selectionCount;
        convertToSourceButton.disabled = convertingAction || !hasDocument || !/\.action$/i.test(currentPath);
        cleanRepeatedButton.disabled = !hasDocument || selectedTrackIndices().length === 0 || layerLocked;
        poseBreakdownButton.disabled = !hasDocument || !boundTarget || boundTarget.kind !== 'object' || layerLocked;
        selectionFilterButton.disabled = !hasDocument || !boundTarget;
        selectionFilterButton.classList.toggle('is-active', onlyShowSelectedChannels);
        selectionFilterButton.setAttribute('aria-pressed', String(onlyShowSelectedChannels));
        actionPicker.setDisabled(actionAssets.length === 0 && !currentPath);
        keyingSelect.disabled = !hasDocument || !boundTarget || layerLocked;
        insertKeyButton.disabled = !hasDocument || !boundTarget || layerLocked;
        const bounds = getPlaybackBounds();
        const canPlay = hasDocument && bounds.end > bounds.start;
        playButton.disabled = !canPlay;
        loopInput.disabled = !canPlay;
        if (!canPlay && isPlaying) stopPlayback();
        else updatePlaybackControls();
        statusDirty.textContent = model.isDirty ? 'Unsaved changes' : (hasDocument ? 'Saved' : '');
        statusDirty.classList.toggle('is-dirty', model.isDirty);
        if (hasDocument) {
            const clips = isSourceMode() ? model.layers.map((layer) => layer.clip) : [model.document];
            const trackCount = clips.reduce((total, clip) => total + (clip?.tracks?.length || 0), 0);
            const keyCount = clips.reduce((total, clip) => total + (clip?.tracks || []).reduce((sum, track) => sum + track.times.length, 0), 0);
            const sourceSuffix = isSourceMode() ? ` · ${model.layers.length} layers · editing ${model.activeLayer?.name || 'Layer'}` : '';
            statusMain.textContent = `${trackCount} tracks · ${keyCount} keys · ${getDocumentDuration().toFixed(3)}s · ${fpsInput.value} FPS${sourceSuffix}`;
        } else {
            statusMain.textContent = '';
        }
        statusSelection.textContent = selectionCount ? `${selectionCount} selected` : '';
        syncActionSelectValue();
        updateInterpolationControl();
        if (panel) {
            panel.options = panel.options || {};
            panel.options.fixedTitle = currentPath ? `Action Editor — ${getFilename(currentPath)}${model.isDirty ? ' *' : ''}` : 'Action Editor';
            if (typeof panel.refreshTitle === 'function') panel.refreshTitle();
        }
    }

    function setAnimationPropertyStrip(definition = {}) {
        if (!isSourceMode() || !model.sourceDocument || !timelineView) {
            window.showToast?.('Open an .actionsrc in the Action Editor before creating a property strip.', 'warning');
            return false;
        }
        if (mode !== 'dope') {
            setMode('dope');
        }
        const ownerId = String(definition?.target?.ownerId || '');
        const boundOwnerIds = [boundTarget?.object?.uuid, boundTarget?.object?.id, boundTarget?.object?.mesh?.uuid]
            .filter((value) => value !== undefined && value !== null)
            .map(String);
        if (!ownerId || !boundOwnerIds.includes(ownerId)) {
            window.showToast?.('The open Action Source is not bound to this constraint owner.', 'warning');
            return false;
        }
        stopPlayback();
        const fps = Math.max(1, Number(fpsInput.value) || model.sourceDocument.fps || 60);
        const reference = model.addPropertyStrip(definition, timelineView.currentTime, 1);
        if (!reference) return false;
        timelineView.resetTimelineEnd({ preserveViewport: true });
        timelineView.setPropertyStripSelection([reference]);
        syncSourceTimelineExtent();
        previewBoundTargetAtTime(timelineView.currentTime);
        updateUi();
        window.showToast?.(`${definition.label || 'Property'} strip added (${fps} frames).`, 'success');
        return true;
    }

    function createTimeline(options = {}) {
        const preservedCurrentTime = options.resetTime === true
            ? globalTimelineState.time
            : Number(timelineView?.currentTime) || 0;
        const graphCurveFilters = options.resetTime === true ? null : timelineView?.getGraphCurveFilters();
        if (timelineView) timelineView.destroy();
        workspace.replaceChildren();
        if (!model.document) {
            workspace.appendChild(emptyState);
            timelineView = null;
            return;
        }
        const host = document.createElement('div');
        host.className = 'action-editor-timeline-host';
        workspace.appendChild(host);
        renderLayerEditor();
        timelineView = new ActionTimelineView(host, model, {
            mode,
            graphCurveFilters,
            fps: Number(fpsInput.value),
            snap: snapInput.checked,
            snapStep: Number(snapStepInput.value),
            previewRange: {
                enabled: previewRangeToggle.classList.contains('is-active'),
                startFrame: Number(previewStartInput.value),
                endFrame: Number(previewEndInput.value),
                fadeEnabled: animOffsetEnabled,
                fadeInFrames: animOffsetFadeInFrames,
                fadeOutFrames: animOffsetFadeOutFrames
            },
            onPreviewRangeChange: (startFrame, endFrame) => applyPreviewRange(true, startFrame, endFrame),
            onPreviewRangeFadeChange: (fadeInFrames, fadeOutFrames) => {
                if (!animOffsetEnabled) return;
                animOffsetFadeInFrames = fadeInFrames;
                animOffsetFadeOutFrames = fadeOutFrames;
                timelineView?.setPreviewRange(getAnimOffsetRange());
                updateAnimOffsetFadeStatus();
            },
            cameraMarkers: cameraMarkers.map((marker) => ({
                ...marker, name: getCameraObjects().find((camera) => camera.uuid === marker.cameraId)?.name || 'Camera'
            })),
            timelineMarkers,
            onCameraMarkerMove: (id, frame) => {
                const marker = cameraMarkers.find((entry) => entry.id === id);
                if (!marker) return;
                commitCameraMarkers(cameraMarkers.map((entry) => entry.id === id ? { ...entry, frame } : entry), 'Move Camera Marker');
            },
            onCameraMarkerSelect: updateUi,
            onTimelineMarkerMove: (id, frame) => {
                if (!timelineMarkers.some((entry) => entry.id === id)) return;
                commitTimelineMarkers(timelineMarkers.map((entry) => entry.id === id ? { ...entry, frame } : entry), 'Move Timeline Marker');
            },
            onTimelineMarkerSelect: updateUi,
            onTimelineMarkerRename: renameTimelineMarker,
            availableChannels,
            onSelectionChange: updateUi,
            onPropertyStripSelectionChange: updateUi,
            onActiveChannelsChange: ({ additive }) => {
                if (additive || timelineView?.mode === 'graph') keyingSelect.value = 'available';
                else syncTimelineKeyingChannels();
                updateUi();
            },
            onChange: (change = {}) => renderAfterMutation({
                resetTimelineEnd: true,
                preserveViewport: ['keys', 'move', 'scale', 'duplicate', 'handle'].includes(change.kind)
            }),
            onChannelContextMenu: showChannelContextMenu,
            onScrubStart: stopPlayback,
            onCurrentTimeChange: (time) => {
                currentFrameInput.value = String(Math.round(time * Number(fpsInput.value || 60)));
                if (syncingGlobalTimeline) return;
                publishGlobalTimelineTime(globalTimelineState, time, globalTimelineSource);
                previewBoundTargetAtTime(time, playbackConstraintOptions);
            }
        });
        syncingGlobalTimeline = true;
        try {
            timelineView.setCurrentTime(preservedCurrentTime, { snap: false });
        } finally {
            syncingGlobalTimeline = false;
        }
        syncTimelineKeyingChannels();
        syncCameraMarkers();
        syncTimelineSelectionFilter();
        syncTimelineMarkers();
        syncSourceTimelineExtent();
        if (options.evaluatePose !== false) previewBoundTargetAtTime(timelineView.currentTime);
    }

    async function loadAction(path, options = {}) {
        const normalizedPath = normalizePath(path);
        if (!normalizedPath) return false;
        const serial = ++loadingSerial;
        stopPlayback();
        try {
            let workingEntry = options.force ? null : actionWorkingSet.get(normalizedPath);
            if (!workingEntry) {
                const response = await fetch(`/fs/read?path=${encodeURIComponent(normalizedPath)}`, { cache: 'no-store' });
                if (!response.ok) throw new Error(`Could not read action (${response.status})`);
                const data = JSON.parse(await response.text());
                const sourceFile = normalizedPath.toLowerCase().endsWith('.actionsrc') || isActionSourceData(data);
                if (!data || (!sourceFile && !Array.isArray(data.tracks))) {
                    throw new Error('Invalid animation file: expected .action tracks or .actionsrc layers.');
                }
                const loadedModel = sourceFile ? new ActionSourceModel(data) : new ActionClipModel(data);
                workingEntry = actionWorkingSet.set(normalizedPath, loadedModel, { sourceFile });
            }
            if (serial !== loadingSerial) return false;
            releaseBoundTargetPreview({ preservePropertyState: options.evaluatePose === false, preserveConstraintEnabled: true });
            currentPath = normalizedPath;
            missingActionPath = '';
            model = workingEntry.model;
            sceneActionCache.delete(normalizedPath.toLowerCase());
            await ensureEditorTargetsLoaded();
            if (serial !== loadingSerial) return false;
            refreshTargetOptions();
            const selectedContext = getSelectedTargetContext();
            const requestedTargetKey = options.targetKey !== undefined
                ? options.targetKey
                : (selectedContext?.descriptor?.key || boundTargetKey);
            if (requestedTargetKey) {
                if (!setBoundTarget(requestedTargetKey, { silent: true, evaluatePose: options.evaluatePose })) {
                    setBoundTarget('', { silent: true, evaluatePose: options.evaluatePose });
                }
            } else {
                refreshBoundTargetChannels(false);
            }
            currentFrameInput.value = '0';
            createTimeline({ resetTime: true, evaluatePose: options.evaluatePose !== false });
            if (panel) {
                panel.state = panel.state || {};
                panel.state.openActionPath = currentPath;
            }
            await refreshActionAssets();
            syncActionSelectValue();
            updateUi();
            return true;
        } catch (error) {
            console.error('[ActionEditor] Failed to load action:', error);
            if (window.showToast) window.showToast(error.message || String(error), 'error');
            return false;
        }
    }

    async function saveAction() {
        if (!currentPath || !model.document) return false;
        try {
            await actionWorkingSet.save(currentPath, window.fetch.bind(window));
            const preloader = window.engineRef?.preloader || window.logic?.engine?.preloader;
            if (preloader && typeof preloader.invalidateAsset === 'function') {
                preloader.invalidateAsset(currentPath, { clearPending: true });
            }
            sceneActionCache.delete(normalizePath(currentPath).toLowerCase());
            await refreshScenePreviewBindings({ force: true });
            updateUi();
            if (window.showToast) window.showToast(`${getFilename(currentPath)} saved.`, 'success');
            return true;
        } catch (error) {
            console.error('[ActionEditor] Failed to save action:', error);
            if (window.showToast) window.showToast(error.message || String(error), 'error');
            return false;
        }
    }

    async function convertOpenActionToSource() {
        if (convertingAction || !model.document || !/\.action$/i.test(currentPath)) return false;
        const sourcePath = currentPath;
        const previousTime = timelineView?.currentTime || 0;
        const targetKey = boundTargetKey;
        const selectedContext = getSelectedTargetContext();
        convertingAction = true;
        convertToSourceButton.disabled = true;
        try {
            const outputPath = await findAvailableActionSourcePath(sourcePath, window.fetch.bind(window));
            const name = getFilename(outputPath).replace(/\.actionsrc$/i, '');
            const source = createActionSourceFromClip(model.document, {
                name,
                fps: Number(model.document.fps) || Number(fpsInput.value) || 60
            });
            const response = await fetch('/api/save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path: outputPath, content: JSON.stringify(source, null, 2) })
            });
            if (!response.ok) throw new Error(`Could not create Action Source (${response.status}).`);
            if (selectedContext?.descriptor?.key === targetKey) {
                const assigned = await setAssociatedAction(selectedContext, outputPath);
                if (!assigned) throw new Error('Action Source was created, but could not be assigned to the selected target.');
            }
            if (!await loadAction(outputPath, { targetKey })) {
                throw new Error('Action Source was created, but could not be opened.');
            }
            timelineView?.setCurrentTime(previousTime, { snap: false });
            await refreshScenePreviewBindings({ force: true });
            await window.__actionEditorSceneAnimationService?.refresh?.({ reloadAssociations: true, force: true });
            const outputDirectory = outputPath.slice(0, outputPath.lastIndexOf('/'));
            const browserDirectory = normalizePath(document.getElementById('browser-content')?.dataset?.currentPath || '');
            if (browserDirectory.toLowerCase() === outputDirectory.toLowerCase()) {
                Promise.resolve(window.loadDirectory?.(outputDirectory)).catch((error) => {
                    console.warn('[ActionEditor] Could not refresh Action assets:', error);
                });
            }
            window.showToast?.(`${getFilename(outputPath)} created and opened.`, 'success');
            return true;
        } catch (error) {
            console.error('[ActionEditor] Failed to convert Action:', error);
            window.showToast?.(error.message || String(error), 'error');
            return false;
        } finally {
            convertingAction = false;
            updateUi();
        }
    }

    async function saveDirtyActions() {
        const projectRoot = normalizePath(window.projectRoot || getEditorEngine()?.projectRoot || '');
        const dirtyEntries = actionWorkingSet.getDirtyEntries({ projectRoot });
        if (!dirtyEntries.length) return true;
        const result = await actionWorkingSet.saveAll(window.fetch.bind(window), { projectRoot });
        const preloader = window.engineRef?.preloader || window.logic?.engine?.preloader;
        result.saved.forEach((entry) => {
            preloader?.invalidateAsset?.(entry.path, { clearPending: true });
            sceneActionCache.delete(normalizePath(entry.path).toLowerCase());
        });
        await refreshScenePreviewBindings({ force: true });
        updateUi();
        if (result.failed.length) {
            const firstFailure = result.failed[0];
            console.error('[ActionEditor] Failed to save Action:', firstFailure.error);
            window.showToast?.(`Could not save ${getFilename(firstFailure.entry.path)}.`, 'error');
            return false;
        }
        window.showToast?.(`${result.saved.length} Action${result.saved.length === 1 ? '' : 's'} saved.`, 'success');
        return true;
    }

    function collectBoundArmatureBones() {
        const bones = [];
        const rootObject = boundTarget?.kind === 'object'
            ? (boundTarget.object?.mesh || boundTarget.object)
            : null;
        rootObject?.traverse?.((node) => {
            if (node?.isBone === true && String(node.name || '').trim()) bones.push(node);
        });
        return bones;
    }

    function resolveFbxArmatureObject(bones) {
        const boneSet = new Set(bones);
        const roots = bones.filter((bone) => !boneSet.has(bone.parent));
        const armatureParent = (bone) => bone.parent?.userData?.EDGERootOrientation === true
            ? bone.parent.parent : bone.parent;
        const parent = roots[0] && armatureParent(roots[0]);
        if (parent && !parent.isBone && roots.every((bone) => armatureParent(bone) === parent)) return parent;
        return boundTarget?.object?.mesh || boundTarget?.object || null;
    }

    function chooseBakedActionPath() {
        if (typeof window.showPicker !== 'function') {
            window.showToast?.('The Actions file explorer is unavailable.', 'warning');
            return Promise.resolve('');
        }
        const projectRoot = normalizePath(window.projectRoot || getEditorEngine()?.projectRoot || '').replace(/\/$/, '');
        if (!projectRoot) {
            window.showToast?.('Open a project before saving a baked action.', 'warning');
            return Promise.resolve('');
        }
        const actionsRoot = `${projectRoot}/actions`;
        const sourceName = getFilename(currentPath).replace(/\.actionsrc$/i, '') || 'BakedAction';
        const defaultActionName = sourceName;
        return new Promise((resolve) => {
            window.showPicker(
                'Save As Action (.action)',
                actionsRoot,
                (selection) => resolve(resolveBakedActionPath(selection, defaultActionName)),
                ['.action'],
                {
                    rootPath: actionsRoot,
                    rootLabel: 'Actions',
                    confirmLabel: 'Save As Action',
                    fileName: {
                        label: 'Action Name',
                        placeholder: 'Walk',
                        value: defaultActionName,
                        extension: '.action',
                        syncWithSelection: true
                    }
                }
            );
        });
    }

    async function bakeAndSaveWidgetAction() {
        const outputPath = await chooseBakedActionPath();
        if (!outputPath) return false;
        stopPlayback();
        ensureBoundTargetPreviewSnapshot();
        const baseValues = getBoundTargetBaseValues();
        const bakedAction = bakeWidgetActionSource(model.sourceDocument, {
            name: getFilename(outputPath).replace(/\.action$/i, ''),
            fps: Number(fpsInput.value) || model.sourceDocument.fps,
            channels: availableChannels,
            baseValues
        });
        if (!bakedAction.tracks.length) {
            window.showToast?.('The Action Source has no widget channels to bake.', 'warning');
            return false;
        }
        try {
            const response = await fetch('/api/save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ path: outputPath, content: `${JSON.stringify(bakedAction, null, 2)}\n` })
            });
            if (!response.ok) throw new Error(await response.text() || `Save failed (${response.status})`);
            const context = { descriptor: boundTarget, targetId: boundTarget.key };
            if (!await setAssociatedAction(context, outputPath)) {
                throw new Error('The Action was saved, but could not be assigned to the widget.');
            }
            const preloader = window.engineRef?.preloader || window.logic?.engine?.preloader;
            preloader?.invalidateAsset?.(outputPath, { clearPending: true });
            await refreshActionAssets();
            await loadAction(outputPath, { targetKey: boundTarget.key });
            window.showToast?.(`${getFilename(outputPath)} saved for ${boundTarget.label}.`, 'success');
            return true;
        } catch (error) {
            console.error('[ActionEditor] Failed to bake widget action:', error);
            window.showToast?.(error.message || String(error), 'error');
            return false;
        }
    }

    async function bakeAndSaveAction() {
        if (!isSourceMode() || !model.sourceDocument) return false;
        if (boundTarget?.kind === 'widget') return bakeAndSaveWidgetAction();
        const bones = collectBoundArmatureBones();
        if (!bones.length) {
            window.showToast?.('Select or bind an armature before baking the Action Source.', 'warning');
            return false;
        }
        const activeConstraintTypes = collectActiveActionConstraintTypes(boundTarget.object, bones);
        const selectedConstraintTypes = activeConstraintTypes.length
            ? await showActionConstraintBakeDialog(activeConstraintTypes, document, constraintBakeDialogAbort.signal)
            : new Set();
        if (selectedConstraintTypes === null) return false;
        const outputPath = await chooseBakedActionPath();
        if (!outputPath) return false;

        stopPlayback();
        const duration = model.duration;
        const fps = Math.max(1, Number(fpsInput.value) || Number(model.sourceDocument.fps) || 60);
        ensureBoundTargetPreviewSnapshot();
        const baseSnapshot = boundTargetPreviewSnapshot || captureActionTargetState(availableChannels);
        const visiblePoseSnapshot = captureActionTargetState(availableChannels);
        const bakeChannels = availableChannels.map((channel) => ({ ...channel, afterBatchWrite: null }));
        const bakeBaseSnapshot = baseSnapshot.map((entry) => ({
            ...entry, channel: { ...entry.channel, afterBatchWrite: null }
        }));
        const effectiveConstraintTypes = resolveActionConstraintBakeTypes(
            boundTarget.object, selectedConstraintTypes
        );
        bakeActionButton.disabled = true;
        let bakedAction;
        try {
            bakedAction = withActionConstraintBakeSelection(boundTarget.object, effectiveConstraintTypes, (mask) => {
                const bake = () => bakeActionSourceBones({
                    name: getFilename(outputPath).replace(/\.action$/i, ''),
                    duration,
                    fps,
                    bones,
                    // Constant channels make the exported pose self-contained.
                    includeConstantTrack: () => true,
                    createUuid: () => window.THREE?.MathUtils?.generateUUID?.(),
                    sampleAtTime: (time) => {
                        restoreActionTargetState(bakeBaseSnapshot);
                        applyActionSourceTargetPreview(model.sourceDocument, bakeChannels, time, bakeBaseSnapshot);
                        applyBakePropertyStrips(model.sourceDocument, time, boundTarget.object);
                        mask();
                        window.editorIKController?.update?.({
                            skipBonePhysics: !effectiveConstraintTypes.has('bonePhysics'),
                            bonePhysicsPlaying: effectiveConstraintTypes.has('bonePhysics'),
                            bonePhysicsDeltaTime: 1 / fps
                        });
                        boundTarget.object?.mesh?.updateMatrixWorld?.(true);
                    }
                });
                return effectiveConstraintTypes.has('bonePhysics')
                    ? withFreshBonePhysicsBakeRuntimes(getEditorEngine(), window.THREE, bake)
                    : bake();
            });
        } catch (error) {
            console.error('[ActionEditor] Failed to evaluate baked action:', error);
            window.showToast?.(error.message || String(error), 'error');
            return false;
        } finally {
            restoreActionTargetState(visiblePoseSnapshot);
            applySourcePropertyStrips(
                model.sourceDocument,
                Number(timelineView?.currentTime) || 0,
                boundTarget?.object
            );
            window.editorIKController?.update?.({ skipBonePhysics: true });
            scheduleObjectPreviewRender();
            bakeActionButton.disabled = false;
        }

        if (!bakedAction?.tracks?.length) {
            window.showToast?.('The Action Source produced no animated bone channels to bake.', 'warning');
            return false;
        }
        try {
            const response = await fetch('/api/save', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    path: outputPath,
                    content: `${JSON.stringify(bakedAction, null, 2)}\n`
                })
            });
            if (!response.ok) throw new Error(await response.text() || `Save failed (${response.status})`);
            const preloader = window.engineRef?.preloader || window.logic?.engine?.preloader;
            preloader?.invalidateAsset?.(outputPath, { clearPending: true });
            const outputDirectory = outputPath.slice(0, outputPath.lastIndexOf('/'));
            const browserPath = normalizePath(document.getElementById('browser-content')?.dataset?.currentPath || '').replace(/\/$/, '');
            if (browserPath && browserPath.toLowerCase() === outputDirectory.toLowerCase()) {
                await Promise.resolve(window.loadDirectory?.(outputDirectory));
            }
            await refreshActionAssets();
            const keyCount = bakedAction.tracks.reduce((total, track) => total + track.times.length, 0);
            window.showToast?.(`${getFilename(outputPath)} baked: ${bakedAction.tracks.length} bone tracks, ${keyCount} keys.`, 'success');
            return true;
        } catch (error) {
            console.error('[ActionEditor] Failed to bake action:', error);
            window.showToast?.(error.message || String(error), 'error');
            return false;
        }
    }

    async function loadFbxExportClip(path) {
        return loadActionFbxClip({
            path, currentPath, currentDocument: isSourceMode() ? model.sourceDocument : model.document,
            currentSourceFile: isSourceMode(), currentFps: fpsInput.value,
            workingSet: actionWorkingSet, boundTarget, fetchRef: window.fetch.bind(window)
        });
    }

    async function saveAsFbx() {
        if (!model.document) return false;
        if (boundTarget?.kind === 'widget') {
            window.showToast?.('FBX export requires an armature; GUI widget animation is not supported.', 'warning');
            return false;
        }
        const bones = collectBoundArmatureBones();
        if (!bones.length) {
            window.showToast?.('Select or bind an armature before exporting FBX.', 'warning');
            return false;
        }
        const armatureObject = resolveFbxArmatureObject(bones);
        const armatureName = String(armatureObject?.name || boundTarget?.label || 'Armature').trim();
        const projectRoot = normalizePath(window.projectRoot || getEditorEngine()?.projectRoot || '').replace(/\/$/, '');
        if (!projectRoot || typeof window.showPicker !== 'function') {
            window.showToast?.('Open a project to export FBX.', 'warning');
            return false;
        }
        let initialClip;
        try {
            initialClip = await loadFbxExportClip(currentPath);
        } catch (error) {
            window.showToast?.(error.message || String(error), 'error');
            return false;
        }
        await refreshActionAssets();
        let hasGeometry = false;
        const geometryRoot = boundTarget.object?.mesh || boundTarget.object;
        geometryRoot?.traverse?.((node) => {
            if (node?.isMesh && node.geometry?.getAttribute?.('position')) hasGeometry = true;
        });
        const selection = await showActionFbxExportDialog({
            documentRef: document, windowRef: window, paths: actionAssets,
            initialClip, onLoadClip: loadFbxExportClip, hasGeometry
        });
        if (!selection) return false;
        const actionsRoot = `${projectRoot}/actions`;
        const defaultName = getFilename(currentPath).replace(/\.(?:actionsrc|action)$/i, '') || 'Action';
        const outputPath = await new Promise((resolve) => window.showPicker(
            'Save As FBX (.fbx)', actionsRoot,
            (selection) => resolve(resolveFbxPath(selection, defaultName)), ['.fbx'],
            { confirmLabel: 'Save As FBX',
                fileName: { label: 'FBX Name', placeholder: 'Walk', value: defaultName,
                    extension: '.fbx', syncWithSelection: true } }
        ));
        if (!outputPath) return false;
        stopPlayback();
        ensureBoundTargetPreviewSnapshot();
        const exportChannels = selection.clips.map((clip) => ({
            ...clip,
            channels: buildActionTargetChannels(boundTarget, clip.bindingClip)
        }));
        const allChannels = [...availableChannels, ...exportChannels.flatMap((clip) => clip.channels)];
        const visiblePoseSnapshot = captureActionTargetState(allChannels);
        if (boundTargetPreviewSnapshot) restoreActionTargetState(boundTargetPreviewSnapshot);
        const baseSnapshot = captureActionTargetState(allChannels);
        restoreActionTargetState(visiblePoseSnapshot);
        saveFbxButton.disabled = true;
        let fbx;
        try {
            const restPose = captureActionFbxRestPose(boundTarget.object?.mesh || boundTarget.object,
                bones, armatureObject, { includeGeometry: selection.includeGeometry });
            fbx = exportActionFbx({
                armatureName,
                armatureObject,
                bones,
                restPose,
                geometryRoot: selection.includeGeometry ? geometryRoot : null,
                clips: exportChannels.map((clip) => ({
                    name: clip.name,
                    duration: clip.duration,
                    fps: clip.fps,
                    sampleAtTime: (time) => {
                        if (time === 0) restorePropertyPreviews();
                        restoreActionTargetState(baseSnapshot);
                        if (clip.sourceFile) {
                            applyActionSourceTargetPreview(clip.documentData, clip.channels, time, baseSnapshot);
                            applySourcePropertyStrips(clip.documentData, time, boundTarget?.object);
                        } else {
                            applyActionTargetPreview(clip.documentData, clip.channels, time);
                        }
                        boundTarget.object?.mesh?.updateMatrixWorld?.(true);
                    }
                }))
            });
        } catch (error) {
            console.error('[ActionEditor] Failed to generate FBX:', error);
            window.showToast?.(error.message || String(error), 'error');
            return false;
        } finally {
            restoreActionTargetState(visiblePoseSnapshot);
            restorePropertyPreviews();
            applySourcePropertyStrips(model.sourceDocument, Number(timelineView?.currentTime) || 0, boundTarget?.object);
            scheduleObjectPreviewRender();
            saveFbxButton.disabled = false;
        }
        try {
            const response = await fetch(`/api/save_binary?path=${encodeURIComponent(outputPath)}`, {
                method: 'POST', headers: { 'Content-Type': 'application/octet-stream' },
                body: fbx
            });
            if (!response.ok) throw new Error(await response.text() || `FBX save failed (${response.status})`);
            const outputDirectory = outputPath.slice(0, outputPath.lastIndexOf('/'));
            const browserPath = normalizePath(document.getElementById('browser-content')?.dataset?.currentPath || '').replace(/\/$/, '');
            if (browserPath && browserPath.toLowerCase() === outputDirectory.toLowerCase()) {
                await Promise.resolve(window.loadDirectory?.(outputDirectory));
            }
            window.showToast?.(`${getFilename(outputPath)} exported: ${selection.clips.length} clips, ${bones.length} bones${selection.includeGeometry ? ', geometry' : ''}.`, 'success');
            return true;
        } catch (error) {
            console.error('[ActionEditor] Failed to save FBX:', error);
            window.showToast?.(error.message || String(error), 'error');
            return false;
        }
    }

    function renderAfterMutation(options = {}) {
        stopPlayback();
        refreshBoundTargetChannels(false);
        if (options.resetTimelineEnd === true) {
            timelineView?.resetTimelineEnd({
                clampCurrentTime: true,
                preserveViewport: options.preserveViewport === true
            });
        }
        syncSourceTimelineExtent();
        renderLayerEditor();
        previewBoundTargetAtTime(timelineView?.currentTime || 0);
        updateUi();
    }

    saveButton.addEventListener('click', saveAction);
    convertToSourceButton.addEventListener('click', convertOpenActionToSource);
    bakeActionButton.addEventListener('click', bakeAndSaveAction);
    saveFbxButton.addEventListener('click', saveAsFbx);
    playButton.addEventListener('click', togglePlayback);
    reloadButton.addEventListener('click', async () => {
        if (!currentPath) return;
        if (model.isDirty && !await confirmAction('Reload Action', 'Discard unsaved edits and reload this action?')) return;
        loadAction(currentPath, { force: true });
    });
    revertButton.addEventListener('click', async () => {
        if (!model.isDirty || !await confirmAction('Revert Action', 'Revert all unsaved edits?')) return;
        stopPlayback();
        model.restoreOriginal();
        refreshBoundTargetChannels(false);
        createTimeline();
        updateUi();
    });
    undoButton.addEventListener('click', undoEditorChange);
    redoButton.addEventListener('click', redoEditorChange);
    function copySelectedKeys() {
        const copied = model.copyKeys(model.selection, { availableChannels });
        if (copied) keyframeClipboard = copied;
        updateUi();
    }
    function pasteCopiedKeys(options = {}) {
        if (!model.document || (isSourceMode() && model.activeLayer?.locked === true)) return false;
        return model.pasteKeys(timelineView?.currentTime || 0, {
            ...options,
            clipboard: keyframeClipboard || model.clipboard
        });
    }
    copyButton.addEventListener('click', copySelectedKeys);
    pasteButton.addEventListener('click', () => {
        if (pasteCopiedKeys()) renderAfterMutation();
    });
    function pasteFlippedKeys() {
        if (pasteCopiedKeys({ mirrored: true, availableChannels })) {
            renderAfterMutation();
        } else {
            window.showToast?.('No matching mirrored bone channels found.', 'info');
        }
    }
    pasteFlippedButton.addEventListener('click', pasteFlippedKeys);
    function deleteTimelineSelection() {
        if (timelineView?.selectedCameraMarkerId) {
            commitCameraMarkers(cameraMarkers.filter((marker) => marker.id !== timelineView.selectedCameraMarkerId), 'Delete Camera Marker');
        } else if (timelineView?.selectedTimelineMarkerId) {
            commitTimelineMarkers(timelineMarkers.filter((marker) => marker.id !== timelineView.selectedTimelineMarkerId), 'Delete Timeline Marker');
        } else timelineView?.deleteSelection();
    }
    deleteButton.addEventListener('click', deleteTimelineSelection);
    bakeSelectionButton.addEventListener('click', openBakeSelectionPopup);
    setCameraMarkerButton.addEventListener('click', setSelectedCameraMarker);
    addTimelineMarkerButton.addEventListener('click', addTimelineMarker);
    frameButton.addEventListener('click', () => timelineView?.frameSelection());
    cleanRepeatedButton.addEventListener('click', () => {
        const removedCount = model.removeConsecutiveDuplicateKeys(selectedTrackIndices());
        if (removedCount > 0) {
            renderAfterMutation({ resetTimelineEnd: true });
            if (typeof window.showToast === 'function') {
                window.showToast(`${removedCount} repeated keyframe${removedCount === 1 ? '' : 's'} removed.`, 'success');
            }
        } else if (typeof window.showToast === 'function') {
            window.showToast('No consecutive repeated keyframes found in the selected channels.', 'info');
        }
    });
    insertKeyButton.addEventListener('click', insertTargetKeyframes);
    poseBreakdownButton.addEventListener('click', startPoseBreakdown);
    function setSelectionFilter(enabled) {
        onlyShowSelectedChannels = enabled === true;
        window.actionEditorOnlyShowSelectedChannels = onlyShowSelectedChannels;
        syncTimelineSelectionFilter();
        updateUi();
    }
    selectionFilterButton.addEventListener('click', () => setSelectionFilter(!onlyShowSelectedChannels));
    keyingSelect.addEventListener('change', () => {
        syncTimelineKeyingChannels();
        updateUi();
    });

    fpsInput.addEventListener('change', () => {
        const fps = applyGlobalTimelineFps(fpsInput.value);
        publishGlobalTimelineFps(globalTimelineState, fps, globalTimelineSource);
        actionAssociations.setTimelineFps(fps).then((saved) => {
            if (!saved) console.warn('[ActionEditor] Could not save the global timeline FPS.');
        }).catch((error) => {
            console.warn('[ActionEditor] Could not save the global timeline FPS:', error);
        });
        renderLayerEditor();
    });
    currentFrameInput.addEventListener('change', () => {
        stopPlayback();
        const frame = Math.max(0, Number(currentFrameInput.value) || 0);
        currentFrameInput.value = String(Math.round(frame));
        timelineView?.setCurrentTime(frame / Math.max(1, Number(fpsInput.value) || 60));
    });
    previewRangeToggle.addEventListener('click', () => {
        applyPreviewRange(!previewRangeToggle.classList.contains('is-active'), previewStartInput.value, previewEndInput.value);
    });
    animOffsetToggle.addEventListener('click', () => {
        animOffsetEnabled = !animOffsetEnabled;
        if (animOffsetEnabled && boundTarget?.kind === 'object') ensureBoundTargetPreviewSnapshot();
        if (!animOffsetEnabled) {
            if (timelineView?.drag?.kind === 'preview-fade') timelineView.cancelModalOperation();
            animOffsetFadeInFrames = 0;
            animOffsetFadeOutFrames = 0;
        }
        animOffsetToggle.classList.toggle('is-active', animOffsetEnabled);
        animOffsetToggle.setAttribute('aria-pressed', String(animOffsetEnabled));
        timelineView?.setPreviewRange(getAnimOffsetRange());
        updateAnimOffsetFadeStatus();
        updateUi();
    });
    previewStartInput.addEventListener('change', () => {
        applyPreviewRange(previewRangeToggle.classList.contains('is-active'), previewStartInput.value, previewEndInput.value);
    });
    previewEndInput.addEventListener('change', () => {
        applyPreviewRange(previewRangeToggle.classList.contains('is-active'), previewStartInput.value, previewEndInput.value);
    });
    snapInput.addEventListener('change', () => timelineView?.setSnap(snapInput.checked));
    snapStepInput.addEventListener('change', () => {
        const snapStep = Math.max(0.01, Number(snapStepInput.value) || 1);
        snapStepInput.value = String(snapStep);
        timelineView?.setSnapStep(snapStep);
    });
    interpolationSelect.addEventListener('change', () => {
        const indices = selectedTrackIndices();
        if (model.setInterpolation(indices, interpolationSelect.value)) renderAfterMutation();
    });

    function setMode(nextMode) {
        mode = nextMode === 'graph' ? 'graph' : 'dope';
        dopeTab.classList.toggle('is-active', mode === 'dope');
        graphTab.classList.toggle('is-active', mode === 'graph');
        timelineView?.setMode(mode);
    }
    dopeTab.addEventListener('click', () => setMode('dope'));
    graphTab.addEventListener('click', () => setMode('graph'));

    const onKeyDown = (event) => {
        if (poseBreakdownSession) {
            const key = String(event.key || '').toUpperCase();
            event.preventDefault();
            event.stopImmediatePropagation();
            if (event.ctrlKey || event.metaKey || event.altKey) return;
            if (key === 'ESCAPE') finishPoseBreakdown(false);
            else if (key === 'ENTER') finishPoseBreakdown(true);
            else if (['G', 'R', 'S'].includes(key)) {
                poseBreakdownSession.group = poseBreakdownSession.group === key ? 'ALL' : key;
                previewPoseBreakdown();
            } else if (['X', 'Y', 'Z'].includes(key)) {
                poseBreakdownSession.axis = poseBreakdownSession.axis === key ? 'FREE' : key;
                previewPoseBreakdown();
            }
            return;
        }
        const activeElement = document.activeElement;
        const inEditor = root.matches(':hover');
        const scaleModalActive = timelineView?.isScaleTransformActive() === true;
        const inViewport = document.getElementById('gl-canvas')?.matches(':hover') === true;
        const command = event.ctrlKey || event.metaKey;
        const key = String(event.key || '').toLowerCase();
        const playbackShortcut = key === 'a' && event.altKey && !command && !event.shiftKey;
        const previewRangeShortcut = key === 'p' && !command && !event.altKey && !event.shiftKey
            && timelineView?.isPointerOverTimeline();
        const cameraMarkerShortcut = key === 'b' && command && !event.shiftKey && !event.altKey
            && timelineView?.isPointerOverTimeline();
        const timelineMarkerShortcut = key === 'm' && !command && !event.shiftKey && !event.altKey
            && timelineView?.isPointerOverTimeline();
        const insertFromScene = key === 'i'
            && !command
            && !event.altKey
            && !event.shiftKey
            && event.repeat !== true
            && !!model.document
            && !!boundTarget
            && !!timelineView
            && (inEditor || inViewport);
        const poseBreakdownShortcut = key === 'e' && event.shiftKey && !command && !event.altKey
            && event.repeat !== true && (inEditor || inViewport);
        if (!inEditor && !scaleModalActive && !insertFromScene && !playbackShortcut && !poseBreakdownShortcut) return;
        if (isTypingTarget(activeElement)
            && !(command && String(event.key).toLowerCase() === 's')
            && !(insertFromScene && inViewport)
            && !previewRangeShortcut
            && !cameraMarkerShortcut
            && !timelineMarkerShortcut
            && !playbackShortcut
            && !poseBreakdownShortcut) return;
        const consumeShortcut = () => {
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation();
        };
        if (!command && !event.altKey && timelineView?.handleScaleInputKey(event.key)) {
            consumeShortcut();
            return;
        }
        if (key === 'escape') {
            consumeShortcut();
            timelineView?.cancelModalOperation();
            closeToolbarMenus();
            closeBakeSelectionPopup();
        } else if (key === 'enter' && timelineView?.confirmModalOperation()) {
            consumeShortcut();
        } else if (playbackShortcut) {
            consumeShortcut();
            if (event.repeat !== true) togglePlayback();
        } else if (poseBreakdownShortcut) {
            consumeShortcut();
            startPoseBreakdown();
        } else if (command && key === 's') {
            consumeShortcut();
            saveDirtyActions();
        } else if (command && key === 'z' && !event.shiftKey) {
            consumeShortcut();
            undoEditorChange();
        } else if ((command && key === 'y') || (command && event.shiftKey && key === 'z')) {
            consumeShortcut();
            redoEditorChange();
        } else if (command && key === 'c') {
            consumeShortcut();
            copySelectedKeys();
        } else if (command && event.shiftKey && key === 'v') {
            consumeShortcut();
            pasteFlippedKeys();
        } else if (command && key === 'v') {
            consumeShortcut();
            if (pasteCopiedKeys()) renderAfterMutation();
        } else if (!command && !event.altKey && event.shiftKey && key === 'd') {
            consumeShortcut();
            stopPlayback();
            timelineView?.startDuplicateSelection();
        } else if (!command && !event.altKey && key === 'b') {
            consumeShortcut();
            stopPlayback();
            timelineView?.startBoxSelection({
                additive: true,
                subtract: event.ctrlKey === true || event.metaKey === true
            });
        } else if (cameraMarkerShortcut) {
            consumeShortcut();
            setSelectedCameraMarker();
        } else if (timelineMarkerShortcut) {
            consumeShortcut();
            addTimelineMarker();
        } else if (previewRangeShortcut) {
            consumeShortcut();
            stopPlayback();
            timelineView.startPreviewRangeSelection();
        } else if (!command && !event.altKey && key === 'g') {
            consumeShortcut();
            stopPlayback();
            timelineView?.startMoveSelection();
        } else if (!command && !event.altKey && key === 's') {
            consumeShortcut();
            stopPlayback();
            timelineView?.startScaleSelection();
        } else if (key === 'delete' || key === 'backspace' || (!command && !event.altKey && key === 'x')) {
            consumeShortcut();
            deleteTimelineSelection();
        } else if (!command && !event.altKey && key === 'a') {
            consumeShortcut();
            timelineView?.toggleSelectAllKeys();
        } else if (key === 'f') {
            consumeShortcut();
            timelineView?.frameSelection();
        } else if (insertFromScene) {
            consumeShortcut();
            insertTargetKeyframes();
        } else if (key === 'arrowleft' || key === 'arrowright') {
            consumeShortcut();
            stopPlayback();
            timelineView?.moveCurrentTimeByFrames(key === 'arrowleft' ? -1 : 1);
        } else if (key === 'arrowup' || key === 'arrowdown') {
            consumeShortcut();
            stopPlayback();
            timelineView?.moveCurrentTimeToAdjacentKeyframe(key === 'arrowup' ? 1 : -1);
        }
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('edge-editor-history-changed', updateUi);
    window.addEventListener('edge-animation-transform-commit', onAnimOffsetTransformCommit);
    const onIKActionTracksRemoved = (event) => {
        const path = normalizePath(event?.detail?.actionPath).toLowerCase();
        if (!path) return;
        sceneActionCache.delete(path);
        if (path === normalizePath(currentPath).toLowerCase()) {
            refreshBoundTargetChannels(false);
            timelineView?.render();
            updateUi();
        }
        refreshScenePreviewBindings({ force: true }).catch((error) => {
            console.error('[ActionEditor] Could not refresh IK animation preview:', error);
        });
    };
    window.addEventListener('edge-ik-action-tracks-removed', onIKActionTracksRemoved);

    const loadHandler = (path) => {
        const normalizedPath = normalizePath(path);
        if (!normalizedPath) return Promise.resolve(false);
        if (!startupComplete) {
            startupRequestedPath = normalizedPath;
            return Promise.resolve(true);
        }
        return loadAction(normalizedPath);
    };
    const onSelectedObjectChanged = () => {
        if (!startupComplete) return;
        selectionScope = 'object';
        syncActionFromSelectedTarget()
            .then(() => updateUi())
            .catch((error) => {
                console.error('[ActionEditor] Failed to follow selected object:', error);
            });
    };
    const onSelectedWidgetChanged = () => {
        if (!startupComplete) return;
        selectionScope = 'widget';
        syncActionFromSelectedTarget()
            .then(() => updateUi())
            .catch((error) => {
                console.error('[ActionEditor] Failed to follow selected widget:', error);
            });
    };
    window.addEventListener('edge-object-selection-changed', onSelectedObjectChanged);
    window.addEventListener('edge-widget-selection-changed', onSelectedWidgetChanged);
    const markerEngine = getEditorEngine();
    const onCameraMarkersChanged = () => {
        syncCameraMarkers();
        updateCameraMarkerPreview(timelineView?.currentTime || globalTimelineState.time || 0);
        updateUi();
    };
    const onTimelineMarkersChanged = () => {
        syncTimelineMarkers();
        updateUi();
    };
    if (markerEngine) {
        markerEngine.cameraMarkerListeners ||= new Set();
        markerEngine.cameraMarkerListeners.add(onCameraMarkersChanged);
        markerEngine.timelineMarkerListeners ||= new Set();
        markerEngine.timelineMarkerListeners.add(onTimelineMarkersChanged);
    }
    const unsubscribeWorkingSet = actionWorkingSet.subscribe((change) => {
        const affectsCurrent = (change?.entries || []).some((entry) => (
            normalizePath(entry.path).toLowerCase() === normalizePath(currentPath).toLowerCase()
        ));
        if (affectsCurrent) updateUi();
    });
    const onActionAssetChanged = async (event) => {
        const path = normalizePath(event?.detail?.path);
        if (!/\.(?:action|actionsrc)$/i.test(path)) return;
        actionWorkingSet.delete(path);
        sceneActionCache.delete(path.toLowerCase());
        await refreshActionAssets();
        const isCurrent = path.toLowerCase() === normalizePath(currentPath || missingActionPath).toLowerCase();
        if (!isCurrent) {
            await refreshScenePreviewBindings({ force: true });
            return;
        }
        if (!actionAssets.some((asset) => asset.toLowerCase() === path.toLowerCase())) {
            await clearLoadedAction();
            missingActionPath = path;
        } else {
            await loadAction(path, { force: true, targetKey: boundTargetKey });
        }
        await refreshScenePreviewBindings({ force: true });
    };
    window.addEventListener('edge-action-asset-changed', onActionAssetChanged);
    const recordChildOfInverse = (owner, constraintId, inverse) => {
        if (!isSourceMode() || !currentPath || owner !== boundTarget?.object) return false;
        if (model.transaction || model.propertyStripTransaction) return false;
        model.setChildOfInverse(constraintId, inverse);
        updateUi();
        return true;
    };
    const recordConstraintEnabled = (owner, type, key, enabled) => {
        if (!isSourceMode() || !currentPath || owner !== boundTarget?.object) return false;
        if (model.transaction || model.propertyStripTransaction) return false;
        model.ensureConstraintEnabledStates(owner);
        const changed = model.setConstraintEnabledState(type, key, enabled);
        if (changed) updateUi();
        return true;
    };
    window.uiActionEditorRecordChildOfInverse = recordChildOfInverse;
    window.uiActionEditorSetSelectionFilter = setSelectionFilter;
    window.uiActionEditorRecordConstraintEnabled = recordConstraintEnabled;
    const refreshConstraintPreview = (owners) => {
        if (!isSourceMode() || !currentPath || !boundTarget?.object
            || !owners?.includes(boundTarget.object)) return false;
        return previewBoundTargetAtTime(timelineView?.currentTime || 0, { forceUpdate: true });
    };
    window.uiActionEditorRefreshConstraintPreview = refreshConstraintPreview;
    window.uiActionEditorLoad = loadHandler;
    window.uiActionEditorSetPropertyStrip = setAnimationPropertyStrip;
    const getAnimationRenderRange = () => {
        const fps = Math.max(1, Number(fpsInput.value) || 60);
        const previewEnabled = previewRangeToggle.classList.contains('is-active');
        const { end: endTime } = getPlaybackBounds();
        const startFrame = previewEnabled ? Math.max(0, Math.round(Number(previewStartInput.value) || 0)) : 0;
        const endFrame = previewEnabled
            ? Math.max(startFrame + 1, Math.round(Number(previewEndInput.value) || 0))
            : Math.max(0, Math.ceil(endTime * fps));
        return {
            fps,
            startFrame,
            endFrame,
            endTime,
            previewEnabled
        };
    };
    window.uiActionEditorGetRenderRange = getAnimationRenderRange;
    window.uiActionEditorStopPlayback = stopPlayback;
    const refreshCameraMarkerPreview = () => updateCameraMarkerPreview(timelineView?.currentTime || globalTimelineState.time || 0);
    window.uiActionEditorRefreshCameraMarkerPreview = refreshCameraMarkerPreview;
    const persistentPrepareForGameplay = window.uiActionEditorPrepareForGameplay;
    const persistentRefreshPropertyPreview = window.uiActionEditorRefreshPropertyPreview;
    const prepareActionEditorForGameplay = () => {
        restorePropertyPreviews();
        persistentPrepareForGameplay?.();
    };
    const refreshActionEditorPropertyPreview = () => {
        persistentRefreshPropertyPreview?.();
        previewBoundTargetAtTime(timelineView?.currentTime || 0);
    };
    window.uiActionEditorPrepareForGameplay = prepareActionEditorForGameplay;
    window.uiActionEditorRefreshPropertyPreview = refreshActionEditorPropertyPreview;
    window.uiOpenActionEditor = (path) => {
        if (window.layoutMgr && typeof window.layoutMgr.openPanel === 'function') {
            window.layoutMgr.openPanel('actioneditor', {
                fixedTitle: 'Action Editor',
                openActionPath: normalizePath(path)
            });
        }
        if (path && typeof window.uiActionEditorLoad === 'function') window.uiActionEditorLoad(path);
    };

    setTimeout(async () => {
        await actionAssociations.load();
        applyPreviewRange(
            actionAssociations.document.previewRangeEnabled,
            actionAssociations.document.previewStartFrame,
            actionAssociations.document.previewEndFrame,
            false
        );
        const activeProjectRoot = normalizePath(window.projectRoot || getEditorEngine()?.projectRoot || '');
        if (globalTimelineState.fps === null || globalTimelineState.projectRoot !== activeProjectRoot) {
            const storedFps = actionAssociations.getTimelineFps();
            globalTimelineState.projectRoot = activeProjectRoot;
            publishGlobalTimelineFps(globalTimelineState, storedFps, null);
        } else {
            applyGlobalTimelineFps(globalTimelineState.fps);
        }
        await refreshScenePreviewBindings();
        await refreshActionAssets();
        if (startupRequestedPath) {
            while (startupRequestedPath) {
                const requestedPath = startupRequestedPath;
                startupRequestedPath = '';
                await loadAction(requestedPath);
            }
        } else {
            if (getProjectGUIEditorSingleton()?.getSelectedWidgetRefs?.().length) {
                selectionScope = 'widget';
            }
            await syncActionFromSelectedTarget();
        }
        startupComplete = true;
        updateUi();
    }, 0);

    root._panelCleanup = () => {
        constraintBakeDialogAbort.abort();
        finishPoseBreakdown(false);
        stopPlayback();
        if (objectPreviewRenderFrame !== null && typeof window.cancelAnimationFrame === 'function') {
            window.cancelAnimationFrame(objectPreviewRenderFrame);
            objectPreviewRenderFrame = null;
        }
        releaseBoundTargetPreview();
        globalTimelineState.activePanels = Math.max(0, (Number(globalTimelineState.activePanels) || 0) - 1);
        window.editorIKController?.update?.();
        if (globalTimelineState.activePanels === 0) {
            window.__actionEditorSceneAnimationService?.setPanelActive?.(false);
        }
        window.removeEventListener('keydown', onKeyDown, true);
        window.removeEventListener('edge-editor-history-changed', updateUi);
        window.removeEventListener('edge-animation-transform-commit', onAnimOffsetTransformCommit);
        window.removeEventListener('edge-ik-action-tracks-removed', onIKActionTracksRemoved);
        if (window.uiActionEditorUndoHistory === undoEditorChange) delete window.uiActionEditorUndoHistory;
        if (window.uiActionEditorRedoHistory === redoEditorChange) delete window.uiActionEditorRedoHistory;
        window.removeEventListener('keydown', onToolbarMenuKeyDown, true);
        window.removeEventListener('pointerdown', onCreateActionOutsidePointer, true);
        window.removeEventListener('edge-object-selection-changed', onSelectedObjectChanged);
        window.removeEventListener('edge-widget-selection-changed', onSelectedWidgetChanged);
        markerEngine?.cameraMarkerListeners?.delete(onCameraMarkersChanged);
        markerEngine?.timelineMarkerListeners?.delete(onTimelineMarkersChanged);
        unsubscribeWorkingSet();
        window.removeEventListener('edge-action-asset-changed', onActionAssetChanged);
        if (window.uiActionEditorRecordChildOfInverse === recordChildOfInverse) {
            delete window.uiActionEditorRecordChildOfInverse;
        }
        if (window.uiActionEditorSetSelectionFilter === setSelectionFilter) {
            delete window.uiActionEditorSetSelectionFilter;
        }
        if (window.uiActionEditorRecordConstraintEnabled === recordConstraintEnabled) {
            delete window.uiActionEditorRecordConstraintEnabled;
        }
        if (window.uiActionEditorRefreshConstraintPreview === refreshConstraintPreview) {
            delete window.uiActionEditorRefreshConstraintPreview;
        }
        globalTimelineState.listeners.delete(onGlobalTimelineTime);
        globalTimelineState.fpsListeners.delete(onGlobalTimelineFps);
        actionPicker.destroy();
        toolbarMenus.forEach((entry) => entry.destroy());
        closeBakeMotionPopup();
        closeBakeSelectionPopup();
        timelineView?.destroy();
        if (window.uiActionEditorLoad === loadHandler) delete window.uiActionEditorLoad;
        if (window.uiActionEditorSetPropertyStrip === setAnimationPropertyStrip) delete window.uiActionEditorSetPropertyStrip;
        if (window.uiActionEditorGetRenderRange === getAnimationRenderRange) delete window.uiActionEditorGetRenderRange;
        if (window.uiActionEditorStopPlayback === stopPlayback) delete window.uiActionEditorStopPlayback;
        if (window.uiActionEditorRefreshCameraMarkerPreview === refreshCameraMarkerPreview) {
            delete window.uiActionEditorRefreshCameraMarkerPreview;
            window.cameraMarkerPreviewTarget = null;
            previewSuppressedCamera?.setEditorPilotViewSuppressed?.(false);
        }
        if (window.uiActionEditorPrepareForGameplay === prepareActionEditorForGameplay) {
            if (persistentPrepareForGameplay) window.uiActionEditorPrepareForGameplay = persistentPrepareForGameplay;
            else delete window.uiActionEditorPrepareForGameplay;
        }
        if (window.uiActionEditorRefreshPropertyPreview === refreshActionEditorPropertyPreview) {
            if (persistentRefreshPropertyPreview) window.uiActionEditorRefreshPropertyPreview = persistentRefreshPropertyPreview;
            else delete window.uiActionEditorRefreshPropertyPreview;
        }
        if (window.uiOpenActionEditor) delete window.uiOpenActionEditor;
    };
    return root;
}
