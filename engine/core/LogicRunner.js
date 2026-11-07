import * as THREE from 'three';
import { TargetResolverService } from './services/TargetResolverService.js?v=6';
import { ActionPlaybackService } from './services/ActionPlaybackService.js?v=3';
import { LogicDiagnosticsService } from './services/LogicDiagnosticsService.js?v=5';
import { GuiWidgetService } from './services/GuiWidgetService.js?v=1';
import { GuiNodeExecutionService } from './services/GuiNodeExecutionService.js?v=22';
import { InputNodeExecutionService } from './services/InputNodeExecutionService.js?v=14';
import { EventNodeExecutionService } from './services/EventNodeExecutionService.js?v=7';
import { FlowNodeExecutionService } from './services/FlowNodeExecutionService.js?v=7';
import { DataNodeExecutionService } from './services/DataNodeExecutionService.js?v=8';
import { ObjectQueryNodeExecutionService } from './services/ObjectQueryNodeExecutionService.js?v=4';
import { ObjectStateNodeExecutionService } from './services/ObjectStateNodeExecutionService.js?v=11';
import { LookAtNodeExecutionService } from './services/LookAtNodeExecutionService.js?v=1';
import { RuntimeInteractionNodeExecutionService } from './services/RuntimeInteractionNodeExecutionService.js?v=2';
import { MovementNodeExecutionService } from './services/MovementNodeExecutionService.js?v=2';
import { ActionNodeExecutionService } from './services/ActionNodeExecutionService.js?v=7';
import { SpriteNodeExecutionService } from './services/SpriteNodeExecutionService.js?v=1';
import { AudioNodeExecutionService } from './services/AudioNodeExecutionService.js?v=2';
import { SystemControlNodeExecutionService } from './services/SystemControlNodeExecutionService.js?v=4';
import { ControllerCameraNodeExecutionService } from './services/ControllerCameraNodeExecutionService.js?v=12';
import { CarNodeExecutionService } from './services/CarNodeExecutionService.js?v=1';
import { Transform2DNodeExecutionService } from './services/Transform2DNodeExecutionService.js?v=1';
import { SpawnStateNodeExecutionService } from './services/SpawnStateNodeExecutionService.js?v=5';
import { RaycastNodeExecutionService } from './services/RaycastNodeExecutionService.js?v=1';
import {
    prepareReplaceMeshMaterialSet,
    releaseReplaceMeshMaterialSet
} from './ReplaceMeshMaterial.js?v=3';
import {
    resolveReplaceMeshSourceNode,
    updateReplaceMeshNodeInPlace,
    validateReplaceMeshNodeSets
} from './ReplaceMeshNode.js?v=3';

const _cache = Symbol('logicCache');
const _jitCache = Symbol('jitCache');
const GLOBAL_STATE_ID = '__global_main__';
const GLOBAL_STATE_NAME = 'Main';
const GLOBAL_STATE_COLOR = '#1f7a3f';
const GUI_NODE_TYPES = new Set([
    'EDGE-on-gui-click',
    'EDGE-get-gui-widget',
    'EDGE-get-current-widget',
    'EDGE-get-widget-var',
    'EDGE-set-widget-var',
    'EDGE-get-widget-parent',
    'EDGE-get-widget-children',
    'EDGE-get-widget-child-list',
    'EDGE-create-widget',
    'EDGE-create-widget-from-prefab',
    'EDGE-clone-widget',
    'EDGE-destroy-widget',
    'EDGE-clear-widget-children',
    'EDGE-set-widget-parent',
    'EDGE-get-widget-sibling-index',
    'EDGE-set-widget-sibling-index',
    'EDGE-set-grid-layout-settings',
    'EDGE-refresh-widget-layout',
    'EDGE-set-widget-data',
    'EDGE-get-widget-data',
    'EDGE-clear-widget-data',
    'EDGE-get-widget-rect',
    'EDGE-get-widget-screen-rect',
    'EDGE-scroll-widget-to-child',
    'EDGE-scroll-widget-by',
    'EDGE-get-widget-scroll',
    'EDGE-set-widget-scroll',
    'EDGE-get-visible-child-range',
    'EDGE-bind-widget-field',
    'EDGE-apply-data-to-widget',
    'EDGE-set-widget-style-state',
    'EDGE-set-widget-color',
    'EDGE-set-widget-opacity',
    'EDGE-set-widget-sprite-tint',
    'EDGE-set-widget-class',
    'EDGE-animate-widget',
    'EDGE-set-focused-widget',
    'EDGE-get-focused-widget',
    'EDGE-move-gui-focus',
    'EDGE-set-default-focus',
    'EDGE-set-focus-navigation',
    'EDGE-set-focus-scope',
    'EDGE-get-focus-scope',
    'EDGE-clear-gui-focus',
    'EDGE-is-widget-focused',
    'EDGE-get-focus-neighbor',
    'EDGE-activate-focused-widget',
    'EDGE-on-gui-submit',
    'EDGE-on-gui-cancel',
    'EDGE-on-gui-focus-changed',
    'EDGE-on-gui-navigate',
    'EDGE-on-widget-created',
    'EDGE-on-widget-destroyed',
    'EDGE-input-axis-2d',
    'EDGE-repeat-input',
    'EDGE-set-input-context',
    'EDGE-get-input-context',
    'EDGE-push-ui-context',
    'EDGE-pop-ui-context',
    'EDGE-get-active-ui-context',
    'EDGE-lock-widget-group',
    'EDGE-set-widget-text',
    'EDGE-get-widget-text',
    'EDGE-get-widget-value',
    'EDGE-set-widget-value',
    'EDGE-set-widget-visible',
    'EDGE-set-widget-enabled',
    'EDGE-gui-progress-bar',
    'EDGE-gui-switch',
    'EDGE-gui-slider',
    'EDGE-gui-grid-layout',
    'EDGE-gui-world-position',
    'EDGE-manage-interface',
    'EDGE-set-cursor-visible',
    'EDGE-set-cursor',
    'EDGE-set-mouse-position',
    'EDGE-get-mouse-position',
    'EDGE-mouse',
    'EDGE-mouse-look',
    'EDGE-mouse-over',
    'EDGE-get-screen-position',
    'EDGE-send-message',
    'EDGE-send-widget-message',
    'EDGE-receive-message',
    'EDGE-on-variable-changed',
    'EDGE-on-screen',
    // Interpreter-only nodes for now (new utility/runtime-heavy behavior).
    'EDGE-on-collision',
    'EDGE-on-trigger',
    'EDGE-move-to',
    'EDGE-get-parent',
    'EDGE-get-axis-vector',
    'EDGE-set-visibility',
    'EDGE-set-dynamics',
    'EDGE-set-value',
    'EDGE-get-value',
    'EDGE-set-material',
    'EDGE-set-color',
    'EDGE-3d-text',
    'EDGE-get-color',
    'EDGE-set-position',
    'EDGE-set-rotation',
    'EDGE-set-scale',
    'EDGE-set-parent',
    'EDGE-clear-parent',
    'EDGE-look-at',
    'EDGE-face-target',
    'EDGE-replace-mesh',
    'EDGE-on-action-finished',
    'EDGE-sprite-set-animation', 'EDGE-sprite-set-direction',
    'EDGE-sprite-set-speed', 'EDGE-sprite-set-loop', 'EDGE-sprite-set-frame',
    'EDGE-sprite-set-layer-visible', 'EDGE-sprite-get-state', 'EDGE-sprite-get-layer-visible',
    'EDGE-sprite-check-end'
]);
const TARGET_CONTEXT_NODE_TYPES = new Set([
    'EDGE-apply-movement',
    'EDGE-is-ground',
    'EDGE-set-velocity',
    'EDGE-set-collision-mask',
    'EDGE-set-collision-group',
    'EDGE-jump',
    'EDGE-set-angular-velocity',
    'EDGE-apply-impulse',
    'EDGE-rotate',
    'EDGE-play-action',
    'EDGE-raycast',
    'EDGE-character-controller',
    'EDGE-car',
    'EDGE-3rd-person-camera',
    'EDGE-motion-sensor',
    'EDGE-is-moving',
    'EDGE-get-var',
    'EDGE-set-var',
    'EDGE-get-global-var',
    'EDGE-set-global-var',
    'EDGE-save-game',
    'EDGE-load-game',
    'EDGE-get-object-var',
    'EDGE-set-object-var',
    'EDGE-new-var'
]);
const FAST_FLOW_NODE_TYPES = new Set([
    'EDGE-branch',
    'EDGE-do-once',
    'EDGE-sequence'
]);
const FAST_DATA_NODE_TYPES = new Set([
    'EDGE-compare',
    'EDGE-const-float',
    'EDGE-const-boolean'
]);
const FAST_GUI_NODE_TYPES = new Set([
    'EDGE-get-widget-var',
    'EDGE-set-widget-var'
]);
const FAST_OBJECT_QUERY_NODE_TYPES = new Set([
    'EDGE-get-var'
]);
const FAST_OBJECT_STATE_NODE_TYPES = new Set([
    'EDGE-new-var',
    'EDGE-set-var'
]);

export class LogicRunner {
    constructor(engine) {
        this.engine = engine;
        this.gameObject = null;
        this.isRunning = false;
        this.frameCounter = 0;
        this._deferredSpawnPrefabRequests = [];
        this._deferredSpawnPrefabFlushScheduled = false;
        this._pendingSpawnPrefabRequestsByPath = new Map();
        this._pendingSpawnPrefabEnsurePromises = new Map();
        this._spawnPrefabProfileByPath = new Map();
        this._spawnPrefabPoolByPath = new Map();
        this._spawnPrefabPoolEntriesByRootUUID = new Map();
        this._runtimeCallableAssetPendingLoads = new Map();
        this._runtimeCallableStack = [];
        this.targetResolver = new TargetResolverService(engine);
        this.actionPlayback = new ActionPlaybackService();
        this.guiWidgets = new GuiWidgetService();
        this.guiNodeExecution = new GuiNodeExecutionService(engine);
        this.inputNodeExecution = new InputNodeExecutionService(engine);
        this.eventNodeExecution = new EventNodeExecutionService(engine);
        this.flowNodeExecution = new FlowNodeExecutionService(engine);
        this.dataNodeExecution = new DataNodeExecutionService(engine);
        this.objectQueryNodeExecution = new ObjectQueryNodeExecutionService(engine);
        this.objectStateNodeExecution = new ObjectStateNodeExecutionService(engine);
        this.lookAtNodeExecution = new LookAtNodeExecutionService(engine);
        this.runtimeInteractionNodeExecution = new RuntimeInteractionNodeExecutionService(engine);
        this.movementNodeExecution = new MovementNodeExecutionService(engine);
        this.actionNodeExecution = new ActionNodeExecutionService(engine);
        this.spriteNodeExecution = new SpriteNodeExecutionService(engine);
        this.audioNodeExecution = new AudioNodeExecutionService(engine);
        this.systemControlNodeExecution = new SystemControlNodeExecutionService(engine);
        this.controllerCameraNodeExecution = new ControllerCameraNodeExecutionService(engine);
        this.carNodeExecution = null;
        this.transform2DNodeExecution = new Transform2DNodeExecutionService(engine);
        this.spawnStateNodeExecution = new SpawnStateNodeExecutionService(engine);
        this.raycastNodeExecution = new RaycastNodeExecutionService(engine);
        this._logicVariableValueOwners = new WeakMap();
        this._logicVariableRecordOwners = new WeakMap();
        this._variableChangeDispatchDepth = 0;
        this.logicDiagnostics = new LogicDiagnosticsService(engine, {
            getCurrentScriptPath: () => (
                this.context && this.context.script && this.context.script.path
                    ? String(this.context.script.path)
                    : ''
            ),
            getCurrentLogicName: () => this._getCurrentLogicName(),
            getCurrentObjectName: () => (
                this.gameObject && this.gameObject.name
                    ? String(this.gameObject.name)
                    : ''
            )
        });
        this._lastLogicStateSyncByPath = new Map();
    }

    _cloneSpawnVectorInput(value) {
        if (!value || typeof value !== 'object') return null;
        return {
            x: Number(value.x) || 0,
            y: Number(value.y) || 0,
            z: Number(value.z) || 0
        };
    }

    _nowMs() {
        if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
            return performance.now();
        }
        return Date.now();
    }

    _waitForNextTick(delayMs = 0) {
        return new Promise((resolve) => globalThis.setTimeout(resolve, Math.max(0, Number(delayMs) || 0)));
    }

    _beginSpawnPrefabProfile(prefabPath = '', runtimeState = null) {
        const normalizedPath = String(prefabPath || '').trim();
        const startedAtMs = this._nowMs();
        if (runtimeState && typeof runtimeState === 'object') {
            runtimeState._spawnProfileStartedAt = startedAtMs;
        }
        return { prefabPath: normalizedPath, startedAtMs };
    }

    _finalizeSpawnPrefabProfile(profile = null, details = {}) {
        if (!profile || !profile.prefabPath) return;
        const elapsedMs = Math.max(0, this._nowMs() - Number(profile.startedAtMs || 0));
        const pathKey = profile.prefabPath;

        const previous = this._spawnPrefabProfileByPath.get(pathKey) || {
            samples: 0,
            totalMs: 0,
            maxMs: 0
        };
        const samples = previous.samples + 1;
        const totalMs = previous.totalMs + elapsedMs;
        const maxMs = Math.max(previous.maxMs, elapsedMs);
        const avgMs = totalMs / samples;
        const next = { samples, totalMs, maxMs, avgMs };
        this._spawnPrefabProfileByPath.set(pathKey, next);
        if (this.engine && this.engine.prefabSpawnMetrics) {
            this.engine.prefabSpawnMetrics.set(pathKey, {
                ...next,
                lastMs: elapsedMs,
                ...details
            });
        }

        if (this.engine && this.engine.debugSpawnPrefabProfile) {
            console.debug('[EDGE][SpawnPrefabProfile]', {
                prefabPath: pathKey,
                elapsedMs: Number(elapsedMs.toFixed(2)),
                avgMs: Number(avgMs.toFixed(2)),
                maxMs: Number(maxMs.toFixed(2)),
                samples
            });
        }
    }

    _buildQueuedSpawnPrefabRequest(prefabRef, atObjectInput, positionInput, offsetInput, localEnabled, lifeTimeMs, runtimeState = null) {
        return {
            prefabRef,
            atObjectInput: atObjectInput || null,
            positionInput: this._cloneSpawnVectorInput(positionInput),
            offsetInput: this._cloneSpawnVectorInput(offsetInput),
            localEnabled: !!localEnabled,
            lifeTimeMs,
            runtimeState: runtimeState || null
        };
    }

    _markSpawnPrefabRuntimeAwaitingState(runtimeState, normalizedPath) {
        if (!runtimeState) return;
        runtimeState._prefabAwaitingReadyQueued = true;
        runtimeState._prefabAwaitingReadyPath = normalizedPath;
        runtimeState._prefabPreloadRequested = true;
    }

    _releaseSpawnPrefabRuntimeAwaitingState(runtimeState) {
        if (!runtimeState) return;
        runtimeState._prefabAwaitingReadyQueued = false;
        runtimeState._prefabAwaitingReadyPath = '';
        runtimeState._prefabPreloadRequested = false;
    }

    _queueSpawnPrefabWhenReady(normalizedPath, prefabRef, atObjectInput, positionInput, offsetInput, localEnabled, lifeTimeMs, runtimeState = null) {
        if (!normalizedPath || !this.engine) return;
        const ensurePrefabReady = (typeof this.engine.ensurePrefabRuntimeReady === 'function')
            ? this.engine.ensurePrefabRuntimeReady.bind(this.engine)
            : (typeof this.engine.requestPrefabDefinition === 'function' ? this.engine.requestPrefabDefinition.bind(this.engine) : null);
        if (!ensurePrefabReady) return;

        if (runtimeState && runtimeState._prefabAwaitingReadyQueued && runtimeState._prefabAwaitingReadyPath === normalizedPath) {
            return;
        }

        this._markSpawnPrefabRuntimeAwaitingState(runtimeState, normalizedPath);
        if (!this._pendingSpawnPrefabRequestsByPath.has(normalizedPath)) {
            this._pendingSpawnPrefabRequestsByPath.set(normalizedPath, []);
        }

        const queuedRequest = this._buildQueuedSpawnPrefabRequest(
            prefabRef,
            atObjectInput,
            positionInput,
            offsetInput,
            localEnabled,
            lifeTimeMs,
            runtimeState
        );
        this._pendingSpawnPrefabRequestsByPath.get(normalizedPath).push(queuedRequest);

        if (this._pendingSpawnPrefabEnsurePromises.has(normalizedPath)) return;

        const ensurePromise = ensurePrefabReady(normalizedPath)
            .then((prefabData) => {
                const ready = !!prefabData;
                this._flushPendingSpawnPrefabRequestsForPath(normalizedPath, ready);
                return prefabData;
            })
            .catch((error) => {
                const pendingRequests = this._pendingSpawnPrefabRequestsByPath.get(normalizedPath) || [];
                pendingRequests.forEach((entry) => {
                    if (entry && entry.runtimeState) {
                        this._releaseSpawnPrefabRuntimeAwaitingState(entry.runtimeState);
                    }
                });
                this._pendingSpawnPrefabRequestsByPath.delete(normalizedPath);
                this._emitLogicDiagnostic('error', 'logic.spawnPrefab.preloadFailed', {
                    prefabPath: normalizedPath
                }, {
                    details: error
                });
                return null;
            })
            .finally(() => {
                this._pendingSpawnPrefabEnsurePromises.delete(normalizedPath);
            });

        this._pendingSpawnPrefabEnsurePromises.set(normalizedPath, ensurePromise);
    }

    _flushPendingSpawnPrefabRequestsForPath(normalizedPath, isReady = true) {
        if (!normalizedPath) return;
        const queuedRequests = this._pendingSpawnPrefabRequestsByPath.get(normalizedPath);
        if (!queuedRequests || queuedRequests.length === 0) {
            this._pendingSpawnPrefabRequestsByPath.delete(normalizedPath);
            return;
        }

        // Never mutate scene/gameObjects while physics step/collision iteration is active.
        if (this.engine && this.engine._physicsStepActive) {
            globalThis.setTimeout(() => {
                this._flushPendingSpawnPrefabRequestsForPath(normalizedPath, isReady);
            }, 0);
            return;
        }

        this._pendingSpawnPrefabRequestsByPath.delete(normalizedPath);
        if (!isReady) {
            queuedRequests.forEach((entry) => {
                if (entry && entry.runtimeState) {
                    this._releaseSpawnPrefabRuntimeAwaitingState(entry.runtimeState);
                }
            });
            return;
        }

        queuedRequests.forEach((entry) => {
            if (!entry) return;
            this._releaseSpawnPrefabRuntimeAwaitingState(entry.runtimeState);
            try {
                this.spawnPrefabFromLogic(
                    entry.prefabRef,
                    entry.atObjectInput || null,
                    entry.positionInput || null,
                    entry.offsetInput || null,
                    !!entry.localEnabled,
                    entry.lifeTimeMs,
                    entry.runtimeState || null
                );
            } catch (error) {
                console.error('[EDGE] Deferred Spawn Prefab (prefab-ready queue) failed:', error);
            }
        });
    }

    _queueDeferredSpawnPrefabFromLogic(prefabRef, atObjectInput, positionInput, offsetInput, localEnabled, lifeTimeMs, runtimeState = null) {
        this._deferredSpawnPrefabRequests.push({
            prefabRef,
            atObjectInput,
            positionInput: this._cloneSpawnVectorInput(positionInput),
            offsetInput: this._cloneSpawnVectorInput(offsetInput),
            localEnabled: !!localEnabled,
            lifeTimeMs,
            runtimeState
        });

        if (this._deferredSpawnPrefabFlushScheduled) return;
        this._deferredSpawnPrefabFlushScheduled = true;

        globalThis.setTimeout(() => {
            this._flushDeferredSpawnPrefabRequests();
        }, 0);
    }

    _flushDeferredSpawnPrefabRequests() {
        this._deferredSpawnPrefabFlushScheduled = false;
        if (!this.engine || this._deferredSpawnPrefabRequests.length === 0) return;

        // Never mutate scene/gameObjects while physics step/collision iteration is active.
        if (this.engine._physicsStepActive) {
            this._deferredSpawnPrefabFlushScheduled = true;
            globalThis.setTimeout(() => {
                this._flushDeferredSpawnPrefabRequests();
            }, 0);
            return;
        }

        const queue = this._deferredSpawnPrefabRequests.splice(0, this._deferredSpawnPrefabRequests.length);
        queue.forEach((entry) => {
            if (!entry) return;
            try {
                this.spawnPrefabFromLogic(
                    entry.prefabRef,
                    entry.atObjectInput || null,
                    entry.positionInput || null,
                    entry.offsetInput || null,
                    !!entry.localEnabled,
                    entry.lifeTimeMs,
                    entry.runtimeState || null
                );
            } catch (error) {
                console.error('[EDGE] Deferred Spawn Prefab failed:', error);
            }
        });

        if (this._deferredSpawnPrefabRequests.length > 0) {
            this._deferredSpawnPrefabFlushScheduled = true;
            globalThis.setTimeout(() => {
                this._flushDeferredSpawnPrefabRequests();
            }, 0);
        }
    }

    _getCurrentLogicName() {
        const script = this.context && this.context.script ? this.context.script : null;
        if (!script) return '';

        const rawPath = script.path ? String(script.path).replace(/\\/g, '/').trim() : '';
        const baseName = rawPath ? rawPath.split('/').filter(Boolean).pop() : '';

        let slotLabel = '';
        const ownerScripts = this.gameObject && Array.isArray(this.gameObject.scripts) ? this.gameObject.scripts : null;
        if (ownerScripts) {
            const slotIndex = ownerScripts.findIndex((entry) => entry === script);
            if (slotIndex >= 0) slotLabel = `#${slotIndex + 1}`;
        }

        if (baseName && slotLabel) return `${baseName} ${slotLabel}`;
        if (baseName) return baseName;
        if (rawPath && slotLabel) return `${rawPath} ${slotLabel}`;
        if (rawPath) return rawPath;
        if (slotLabel) return `logic ${slotLabel}`;
        return '';
    }

    _getEditorBridgeChannelName() {
        if (typeof window === 'undefined') return 'EDGE-editor-console:default';
        const root = String(window.projectRoot || 'default').replace(/\\/g, '/').trim().toLowerCase();
        return `EDGE-editor-console:${root || 'default'}`;
    }

    _getEditorBridgeChannel() {
        if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return null;
        const channelName = this._getEditorBridgeChannelName();
        if (
            this._editorBridgeChannel
            && this._editorBridgeChannelName === channelName
        ) {
            return this._editorBridgeChannel;
        }

        if (this._editorBridgeChannel) {
            try {
                this._editorBridgeChannel.close();
            } catch (_error) {
                // ignore close failures
            }
            this._editorBridgeChannel = null;
        }

        try {
            const channel = new BroadcastChannel(channelName);
            channel.onmessage = (event) => {
                const payload = event && event.data ? event.data : null;
                if (!payload || payload.type !== 'logic-trace-subscription') return;
                this._logicTraceSubscriptionExpiryMs = Date.now() + 4000;
            };
            this._editorBridgeChannel = channel;
            this._editorBridgeChannelName = channelName;
            return channel;
        } catch (_error) {
            return null;
        }
    }

    _postEditorBridgeMessage(payload) {
        if (!payload || typeof payload !== 'object') return;
        const channel = this._getEditorBridgeChannel();
        if (channel) {
            try {
                channel.postMessage(payload);
            } catch (_error) {
                // ignore bridge failures
            }
        }

        if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
            try {
                if (payload.type === 'logic-link-trace' && payload.trace) {
                    window.dispatchEvent(new CustomEvent('logic-link-trace', { detail: payload.trace }));
                } else if (payload.type === 'logic-state-sync' && payload.state) {
                    window.dispatchEvent(new CustomEvent('logic-state-sync', { detail: payload.state }));
                }
            } catch (_error) {
                // Ignore dispatch failures.
            }
        }
    }

    _isLogicWireTraceEnabled() {
        if (typeof window === 'undefined') return false;
        if (window.__EDGELogicWireTraceEnabled === true) return true;
        if (Number(this._logicTraceSubscriptionExpiryMs) > Date.now()) return true;
        try {
            if (!window.localStorage) return false;
            const heartbeatRaw = window.localStorage.getItem('EDGE_logic_wire_trace_heartbeat');
            const heartbeatMs = Number(heartbeatRaw);
            if (Number.isFinite(heartbeatMs) && (Date.now() - heartbeatMs) <= 4000) {
                return true;
            }
        } catch (_error) {
            // Ignore storage access failures.
        }
        return false;
    }

    _cleanupLogicWireTraceCache(nowMs) {
        if (!this._logicWireTraceLastByKey || this._logicWireTraceLastByKey.size === 0) return;
        if (this._logicWireTraceLastByKey.size < 1024 && (nowMs - (this._logicWireTraceLastCleanupMs || 0)) < 2000) return;
        this._logicWireTraceLastCleanupMs = nowMs;
        const minAllowed = nowMs - 5000;
        this._logicWireTraceLastByKey.forEach((stamp, key) => {
            if (Number(stamp) < minAllowed) this._logicWireTraceLastByKey.delete(key);
        });
    }

    _emitLogicLinkTrace(link, kind = 'exec') {
        if (!this._isLogicWireTraceEnabled()) return;
        if (!link) return;

        const sNode = String(link.sNode || '').trim();
        const sPort = String(link.sPort || '').trim();
        const tNode = String(link.tNode || '').trim();
        const tPort = String(link.tPort || '').trim();
        if (!sNode || !tNode || !sPort || !tPort) return;

        const now = Date.now();
        if (!this._logicWireTraceLastByKey) this._logicWireTraceLastByKey = new Map();
        const scriptPath = this.context && this.context.script && this.context.script.path
            ? String(this.context.script.path).replace(/\\/g, '/')
            : '';
        const normalizedKind = String(kind || 'exec').trim().toLowerCase() === 'data' ? 'data' : 'exec';
        const dedupeKey = `${scriptPath}::${normalizedKind}::${sNode}.${sPort}->${tNode}.${tPort}`;
        const minIntervalMs = normalizedKind === 'exec' ? 12 : 24;
        const lastTime = Number(this._logicWireTraceLastByKey.get(dedupeKey)) || 0;
        if ((now - lastTime) < minIntervalMs) return;
        this._logicWireTraceLastByKey.set(dedupeKey, now);
        this._cleanupLogicWireTraceCache(now);

        this._postEditorBridgeMessage({
            type: 'logic-link-trace',
            trace: {
                time: now,
                kind: normalizedKind,
                scriptPath,
                objectName: this.gameObject && this.gameObject.name ? String(this.gameObject.name) : '',
                eventType: this.context && this.context.eventType ? String(this.context.eventType) : '',
                executionSerial: Number(this.context && this.context.executionSerial) || 0,
                sNode,
                sPort,
                tNode,
                tPort
            }
        });
    }

    _normalizeLogicStateSyncPath(pathValue) {
        return String(pathValue == null ? '' : pathValue)
            .trim()
            .replace(/\\/g, '/')
            .replace(/\/+$/, '')
            .toLowerCase();
    }

    _emitEditorLogicStateSync(scriptPath, stateId, options = {}) {
        if (!this.engine || !this.engine.isPlaying) return false;

        const safePath = String(scriptPath == null ? '' : scriptPath).trim().replace(/\\/g, '/');
        const safeStateId = String(stateId == null ? '' : stateId).trim();
        if (!safePath || !safeStateId) return false;

        const normalizedPath = this._normalizeLogicStateSyncPath(safePath);
        if (!normalizedPath) return false;

        const now = Date.now();
        const previous = this._lastLogicStateSyncByPath.get(normalizedPath) || null;
        if (
            previous
            && previous.stateId === safeStateId
            && (now - Number(previous.time || 0)) < 150
        ) {
            return false;
        }
        this._lastLogicStateSyncByPath.set(normalizedPath, { stateId: safeStateId, time: now });

        this._postEditorBridgeMessage({
            type: 'logic-state-sync',
            state: {
                time: now,
                scriptPath: safePath,
                stateId: safeStateId,
                objectName: String(options.objectName || ''),
                isGlobal: options.isGlobal === true,
                isPlaying: true
            }
        });
        return true;
    }

    _setRuntimeScriptActiveState(script, stateId, options = {}) {
        if (!script) return false;
        const safeStateId = String(stateId == null ? '' : stateId).trim();
        if (!safeStateId) return false;

        if (!script.state || typeof script.state !== 'object') {
            script.state = {};
        }

        const previousStateId = String(script.state.activeStateId == null ? '' : script.state.activeStateId).trim();
        script.state.activeStateId = safeStateId;
        const changed = previousStateId !== safeStateId;
        if (changed) {
            const resolvedPath = String(
                script.path
                || options.scriptPath
                || (this.context && this.context.script && this.context.script.path ? this.context.script.path : '')
            ).trim();
            if (resolvedPath) {
                this._emitEditorLogicStateSync(resolvedPath, safeStateId, {
                    objectName: options.objectName || (options.object && options.object.name ? String(options.object.name) : '') || (this.gameObject && this.gameObject.name ? String(this.gameObject.name) : ''),
                    isGlobal: options.isGlobal === true
                });
            }
        }
        return changed;
    }

    _setActiveStateForContextLogic(logicData, stateId) {
        const safeStateId = String(stateId == null ? '' : stateId).trim();
        if (!safeStateId) return false;

        if (this.context && this.context.script) {
            this._setRuntimeScriptActiveState(this.context.script, safeStateId, {
                objectName: this.gameObject && this.gameObject.name ? String(this.gameObject.name) : ''
            });
            return true;
        }

        if (!this.gameObject) return false;
        if (!this.gameObject._logicStates) this.gameObject._logicStates = new Map();
        this.gameObject._logicStates.set(logicData, safeStateId);
        return true;
    }

    _setGlobalLogicActiveState(stateId) {
        const runtimeScript = this.engine && this.engine.globalLogicRuntime
            ? this.engine.globalLogicRuntime
            : null;
        if (!runtimeScript) return false;

        this._setRuntimeScriptActiveState(runtimeScript, stateId, {
            objectName: this.engine && this.engine.globalLogicHost && this.engine.globalLogicHost.name
                ? String(this.engine.globalLogicHost.name)
                : 'Global Logic',
            isGlobal: true
        });
        return true;
    }

    _getCurrentGlobalVariables() {
        if (this.engine && typeof this.engine._getCurrentGlobalLogicVariables === 'function') {
            const variables = this.engine._getCurrentGlobalLogicVariables();
            return Array.isArray(variables) ? variables : [];
        }
        if (this.engine?.globalLogicHost && Array.isArray(this.engine.globalLogicHost.vars)) {
            return this.engine.globalLogicHost.vars;
        }
        const gcData = (typeof window !== 'undefined' && window.gcData && typeof window.gcData === 'object')
            ? window.gcData
            : {};
        return Array.isArray(gcData.globalVars) ? gcData.globalVars : [];
    }

    _findGlobalVariable(varName) {
        const name = String(varName == null ? '' : varName).trim();
        if (!name) return null;
        return this._getCurrentGlobalVariables().find((entry) => String(entry?.name || '') === name) || null;
    }

    _getGlobalVariableValue(varName) {
        const variable = this._findGlobalVariable(varName);
        if (!variable) return 0;
        this._registerVariableValueOwner(variable.value, {
            scope: 'global',
            varName,
            variable,
            target: this.engine && this.engine.globalLogicHost ? this.engine.globalLogicHost : null
        });
        return variable.value;
    }

    _cloneLogicChangeValue(value, depth = 0) {
        if (value == null || typeof value !== 'object') return value;
        if (depth > 8) return Array.isArray(value) ? '[Array]' : '[Object]';
        if (Array.isArray(value)) return value.map((entry) => this._cloneLogicChangeValue(entry, depth + 1));
        const output = {};
        Object.keys(value).forEach((key) => {
            output[key] = this._cloneLogicChangeValue(value[key], depth + 1);
        });
        return output;
    }

    _getLogicChangeSignature(value) {
        try {
            return JSON.stringify(this._cloneLogicChangeValue(value));
        } catch (_error) {
            return String(value);
        }
    }

    _getVariableOwnerKey(owner) {
        const scope = String(owner?.scope || 'object').trim().toLowerCase() === 'global' ? 'global' : 'object';
        const varName = String(owner?.varName || '').trim();
        const target = owner?.target || null;
        const targetKey = scope === 'global'
            ? '__global__'
            : String(target?.uuid || target?.id || target?.name || '');
        return `${scope}:${targetKey}:${varName}`;
    }

    _registerVariableValueOwner(value, owner = {}, depth = 0, visited = null) {
        if (!value || typeof value !== 'object') return;
        const varName = String(owner.varName || owner.variable?.name || '').trim();
        if (!varName) return;

        const normalizedOwner = {
            scope: String(owner.scope || 'object').trim().toLowerCase() === 'global' ? 'global' : 'object',
            varName,
            variable: owner.variable || null,
            target: owner.target || null
        };

        if (normalizedOwner.variable && typeof normalizedOwner.variable === 'object') {
            this._logicVariableRecordOwners.set(normalizedOwner.variable, normalizedOwner);
        }

        let owners = this._logicVariableValueOwners.get(value);
        if (!owners) {
            owners = [];
            this._logicVariableValueOwners.set(value, owners);
        }
        const ownerKey = this._getVariableOwnerKey(normalizedOwner);
        if (!owners.some((entry) => this._getVariableOwnerKey(entry) === ownerKey)) {
            owners.push(normalizedOwner);
        }

        if (depth >= 8) return;
        const seen = visited || new WeakSet();
        if (seen.has(value)) return;
        seen.add(value);

        const children = Array.isArray(value) ? value : Object.values(value);
        children.forEach((child) => {
            if (child && typeof child === 'object') {
                this._registerVariableValueOwner(child, normalizedOwner, depth + 1, seen);
            }
        });
    }

    _emitVariableChanged(owner = {}, details = {}) {
        const varName = String(owner.varName || owner.variable?.name || '').trim();
        if (!varName) return false;
        if (this._variableChangeDispatchDepth > 32) return false;

        const variable = owner.variable || null;
        const value = details.value !== undefined
            ? details.value
            : (variable ? variable.value : undefined);
        this._registerVariableValueOwner(value, {
            ...owner,
            varName,
            variable,
            target: owner.target || null
        });

        const change = {
            scope: String(owner.scope || 'object').trim().toLowerCase() === 'global' ? 'global' : 'object',
            varName,
            variable,
            target: owner.target || null,
            value,
            previousValue: details.previousValue,
            changeType: details.changeType || 'update',
            path: Array.isArray(details.path) ? details.path.slice() : [],
            index: Number.isFinite(Number(details.index)) ? Number(details.index) : -1,
            key: details.key == null ? '' : String(details.key)
        };

        if (this.engine?.guiManager && typeof this.engine.guiManager.handleVariableChanged === 'function') {
            this.engine.guiManager.handleVariableChanged(change);
        }

        const recipients = [];
        const addRecipient = (host, script, extraContextFactory = null) => {
            if (!host || !script || !script.enabled || !script.instance) return;
            const json = script.instance._json || script.instance;
            if (!json || !Array.isArray(json.states)) return;
            if (!this._logicCanReceiveVariableChange(host, script, json, change)) return;
            const extraContext = typeof extraContextFactory === 'function'
                ? extraContextFactory()
                : extraContextFactory;
            recipients.push({ host, script, json, extraContext });
        };

        if (this.engine?.globalLogicRuntime && this.engine.globalLogicHost) {
            addRecipient(this.engine.globalLogicHost, this.engine.globalLogicRuntime);
        }
        (this.engine?.gameObjects || []).forEach((gameObject) => {
            if (!gameObject || !Array.isArray(gameObject.scripts)) return;
            gameObject.scripts.forEach((script) => addRecipient(gameObject, script));
        });
        if (this.engine?.widgetLogicRuntimeByKey && this.engine.widgetLogicRuntimeByKey.size > 0) {
            this.engine.widgetLogicRuntimeByKey.forEach((entry) => {
                if (!entry?.host || !entry?.script) return;
                addRecipient(entry.host, entry.script, () => (
                    (this.engine && typeof this.engine._buildWidgetLogicExecutionContext === 'function')
                        ? this.engine._buildWidgetLogicExecutionContext(entry)
                        : {
                            widgetRef: entry.widget || entry.widgetId || '',
                            widget: entry.widget || entry.widgetId || '',
                            interfaceId: String(entry.interfaceId || '').trim(),
                            widgetId: String(entry.widgetId || '').trim(),
                            widgetLogicName: String(entry.widget && entry.widget.logicName || '').trim(),
                            widgetName: String(entry.widget && entry.widget.name || '').trim()
                        }
                ));
            });
        }

        this._variableChangeDispatchDepth += 1;
        try {
            recipients.forEach(({ host, script, json, extraContext }) => {
                this.execute(host, json, 'on-variable-changed', {
                    ...(extraContext && typeof extraContext === 'object' ? extraContext : {}),
                    script,
                    variableChange: change
                });
            });
        } finally {
            this._variableChangeDispatchDepth = Math.max(0, this._variableChangeDispatchDepth - 1);
        }
        return true;
    }

    _logicCanReceiveVariableChange(host, script, logicData, change) {
        const mainIndex = this._ensureIndex(logicData);
        let activeStateId = script?.state?.activeStateId || null;
        if (!activeStateId && host?._logicStates instanceof Map) {
            activeStateId = host._logicStates.get(logicData) || null;
        }
        if (!activeStateId) {
            activeStateId = logicData.startupStateId || (logicData.states[0] ? logicData.states[0].id : null);
        }

        const stateIds = [GLOBAL_STATE_ID];
        if (activeStateId && activeStateId !== GLOBAL_STATE_ID) stateIds.push(activeStateId);
        return stateIds.some((stateId) => {
            const index = mainIndex.states.get(stateId);
            const nodes = index?.entryNodesByEvent?.get('on-variable-changed') || [];
            return nodes.some((node) => this._variableChangeNodeCouldMatch(node, index, change));
        });
    }

    _variableChangeNodeCouldMatch(node, index, change) {
        const inputLinks = index?.linksByTarget?.get(node?.id) || null;
        const isLinked = (portId) => !!(inputLinks && inputLinks.get(portId));
        const data = node?.data || {};
        const changeScope = String(change?.scope || 'object').trim().toLowerCase();

        if (!isLinked('scope')) {
            const expectedScope = String(data.scope || 'Object').trim().toLowerCase();
            if (expectedScope === 'global' && changeScope !== 'global') return false;
            if (expectedScope !== 'global' && changeScope === 'global') return false;
        }

        if (!isLinked('varName')) {
            const expectedName = String(data.varName || '').trim();
            const changeName = String(change?.varName || '').trim();
            if (expectedName && expectedName !== changeName) return false;
        }
        return true;
    }

    _notifyVariableMutationForValue(value, details = {}) {
        if (!value || typeof value !== 'object') return false;
        const owners = this._logicVariableValueOwners.get(value);
        if (!owners || owners.length === 0) return false;
        owners.forEach((owner) => this._emitVariableChanged(owner, {
            ...details,
            value: owner.variable ? owner.variable.value : value
        }));
        return true;
    }

    _normalizeLogicVariableMutationOperation(operation) {
        const token = String(operation == null ? '' : operation).trim().toLowerCase();
        if (!token || token === 'assign' || token === 'set') return 'assign';
        if (token === 'add' || token === '+') return 'add';
        if (token === 'subtract' || token === 'sub' || token === '-') return 'subtract';
        if (token === 'multiply' || token === 'mul' || token === '*') return 'multiply';
        if (token === 'toggle' || token === '!') return 'toggle';
        return 'assign';
    }

    _isLogicNumericVariableType(typeName) {
        const normalized = this._normalizeLogicVariableTypeName(typeName).toLowerCase();
        return normalized === 'float' || normalized === 'int' || normalized === 'number' || normalized === 'integer';
    }

    _coerceLogicVariableOperationInput(typeName, inputValue, operation = 'Assign') {
        const normalizedType = this._normalizeLogicVariableTypeName(typeName).toLowerCase();
        const normalizedOperation = this._normalizeLogicVariableMutationOperation(operation);

        if (this._isLogicNumericVariableType(normalizedType)) {
            if (typeof inputValue === 'number') return inputValue;
            if (typeof inputValue === 'bigint') return Number(inputValue);
            if (typeof inputValue === 'boolean') return inputValue ? 1 : 0;
            if (typeof inputValue === 'string' && inputValue.trim()) {
                const numericValue = Number(inputValue);
                if (Number.isFinite(numericValue)) return numericValue;
            }
            return inputValue;
        }

        if (normalizedType === 'string' && normalizedOperation === 'add') {
            return inputValue == null ? '' : String(inputValue);
        }

        return inputValue;
    }

    _applyLogicVariableOperation(variable, inputValue, operation = 'Assign', options = {}) {
        if (!variable || typeof variable !== 'object') return false;
        const normalizedOperation = this._normalizeLogicVariableMutationOperation(operation);
        const normalizedVarType = this._normalizeLogicVariableTypeName(variable.type);
        const normalizedVarTypeLower = normalizedVarType.toLowerCase();
        const operationInput = this._coerceLogicVariableOperationInput(
            normalizedVarType,
            inputValue,
            normalizedOperation
        );

        const emitMismatch = () => {
            this._emitLogicDiagnostic('warn', 'logic.variable.operationTypeMismatch', {
                operation: String(normalizedOperation || 'assign'),
                variableType: normalizedVarType,
                valueType: this._getLogicValueType(operationInput)
            }, {
                nodeLabel: options && options.nodeLabel ? String(options.nodeLabel) : '',
                objectName: options && options.objectName ? String(options.objectName) : ''
            });
        };

        const owner = options?.owner || this._logicVariableRecordOwners.get(variable) || null;
        const previousValue = this._cloneLogicChangeValue(variable.value);
        const previousSignature = this._getLogicChangeSignature(variable.value);
        const finishMutation = (success, changeType = 'update') => {
            if (!success) return false;
            this._registerVariableValueOwner(variable.value, owner || {
                scope: options?.scope || (options?.isGlobal ? 'global' : 'object'),
                varName: options?.varName || variable.name,
                variable,
                target: options?.target || null
            });
            const nextSignature = this._getLogicChangeSignature(variable.value);
            if (previousSignature !== nextSignature) {
                this._emitVariableChanged(owner || {
                    scope: options?.scope || (options?.isGlobal ? 'global' : 'object'),
                    varName: options?.varName || variable.name,
                    variable,
                    target: options?.target || null
                }, {
                    previousValue,
                    value: variable.value,
                    changeType
                });
            }
            return true;
        };

        if (normalizedOperation === 'assign') {
            variable.value = this._coerceLogicVariableValue(variable.type, operationInput);
            return finishMutation(true, 'assign');
        }

        if (normalizedOperation === 'toggle') {
            if (normalizedVarTypeLower !== 'boolean' && normalizedVarTypeLower !== 'bool') {
                emitMismatch();
                return false;
            }
            const currentBool = this._coerceLogicVariableValue('Boolean', variable.value);
            variable.value = !currentBool;
            return finishMutation(true, 'update');
        }

        if (normalizedOperation === 'add') {
            if (normalizedVarTypeLower === 'string') {
                const currentString = this._coerceLogicVariableValue('String', variable.value);
                variable.value = this._coerceLogicVariableValue(variable.type, currentString + operationInput);
                return finishMutation(true, 'update');
            }
            if (!this._isLogicNumericVariableType(normalizedVarType)) {
                emitMismatch();
                return false;
            }
            if (typeof operationInput !== 'number' || !Number.isFinite(operationInput)) {
                emitMismatch();
                return false;
            }
            const currentNumber = Number(this._coerceLogicVariableValue(normalizedVarType, variable.value));
            if (!Number.isFinite(currentNumber)) {
                emitMismatch();
                return false;
            }
            variable.value = this._coerceLogicVariableValue(variable.type, currentNumber + operationInput);
            return finishMutation(true, 'update');
        }

        if (normalizedOperation === 'subtract' || normalizedOperation === 'multiply') {
            if (!this._isLogicNumericVariableType(normalizedVarType)) {
                emitMismatch();
                return false;
            }
            if (typeof operationInput !== 'number' || !Number.isFinite(operationInput)) {
                emitMismatch();
                return false;
            }
            const currentNumber = Number(this._coerceLogicVariableValue(normalizedVarType, variable.value));
            if (!Number.isFinite(currentNumber)) {
                emitMismatch();
                return false;
            }
            const nextNumber = normalizedOperation === 'subtract'
                ? (currentNumber - operationInput)
                : (currentNumber * operationInput);
            variable.value = this._coerceLogicVariableValue(variable.type, nextNumber);
            return finishMutation(true, 'update');
        }

        variable.value = this._coerceLogicVariableValue(variable.type, operationInput);
        return finishMutation(true, 'assign');
    }

    _setGlobalVariableValue(varName, value, operation = 'Assign', options = {}) {
        let variable = this._findGlobalVariable(varName);
        if (!variable) {
            const variables = this._getCurrentGlobalVariables();
            if (!Array.isArray(variables)) return false;
            const normalizedName = String(varName == null ? '' : varName).trim();
            if (!normalizedName) return false;
            const inferredType = Array.isArray(value)
                ? 'Array'
                : (value && typeof value === 'object'
                    ? (this._isLogicGameObjectLike(value) ? 'Object' : 'Dictionary')
                    : this._getLogicValueType(value));
            const normalizedType = this._normalizeLogicVariableTypeName(inferredType);
            variable = {
                name: normalizedName,
                type: normalizedType,
                value: this._coerceLogicVariableValue(normalizedType, undefined),
                saveEnabled: false,
                debugEnabled: false
            };
            variables.push(variable);
        }
        return this._applyLogicVariableOperation(variable, value, operation, {
            ...options,
            scope: 'global',
            isGlobal: true,
            varName: String(variable.name || varName || '').trim(),
            variable,
            target: this.engine && this.engine.globalLogicHost ? this.engine.globalLogicHost : null
        });
    }

    _normalizeLogicVariableTypeName(typeName) {
        const normalizedType = String(typeName == null ? '' : typeName).trim().toLowerCase();
        if (normalizedType === 'int' || normalizedType === 'integer') return 'Int';
        if (normalizedType === 'string' || normalizedType === 'str') return 'String';
        if (normalizedType === 'text') return 'Text';
        if (normalizedType === 'boolean' || normalizedType === 'bool') return 'Boolean';
        if (normalizedType === 'array' || normalizedType === 'list') return 'Array';
        if (normalizedType === 'object') return 'Object';
        if (normalizedType === 'dictionary' || normalizedType === 'dict' || normalizedType === 'map') return 'Dictionary';
        if (normalizedType === 'json') return 'JSON';
        if (normalizedType === 'any') return 'Any';
        if (normalizedType === 'vector2' || normalizedType === 'vec2') return 'Vector2';
        if (normalizedType === 'vector3' || normalizedType === 'vec3') return 'Vector3';
        const namedTypes = {
            texture: 'Texture',
            sound: 'Sound',
            prefab: 'Prefab',
            model: 'Model',
            material: 'Material',
            scene: 'Scene',
            logic: 'Logic',
            action: 'Action',
            func: 'Func',
            function: 'Func',
            script: 'Script',
            color: 'Color',
            colour: 'Color',
            url: 'URL',
            date: 'Date',
            time: 'Time',
            datetime: 'DateTime',
            database: 'Database',
            font: 'Font',
            video: 'Video',
            file: 'File'
        };
        if (namedTypes[normalizedType]) return namedTypes[normalizedType];
        return 'Float';
    }

    _coerceLogicBooleanValue(value) {
        if (typeof value === 'boolean') return value;
        if (typeof value === 'number') return Number.isFinite(value) && value !== 0;
        if (typeof value === 'bigint') return value !== 0n;
        if (typeof value === 'string') {
            const token = value.trim().toLowerCase();
            if (!token) return false;
            if (token === 'true' || token === 'yes' || token === 'on') return true;
            if (token === 'false' || token === 'no' || token === 'off' || token === 'null' || token === 'undefined') {
                return false;
            }
            const numeric = Number(token);
            if (Number.isFinite(numeric)) return numeric !== 0;
            return true;
        }
        return !!value;
    }

    _coerceLogicVariableValue(type, value) {
        const normalizedType = String(type == null ? '' : type).trim().toLowerCase();

        if (normalizedType === 'vector2' || normalizedType === 'vec2') {
            if (Array.isArray(value)) {
                return {
                    x: Number(value[0]) || 0,
                    y: Number(value[1]) || 0
                };
            }
            return {
                x: Number(value && value.x) || 0,
                y: Number(value && value.y) || 0
            };
        }

        if (normalizedType === 'vector3' || normalizedType === 'vec3') {
            if (Array.isArray(value)) {
                return {
                    x: Number(value[0]) || 0,
                    y: Number(value[1]) || 0,
                    z: Number(value[2]) || 0
                };
            }
            return {
                x: Number(value && value.x) || 0,
                y: Number(value && value.y) || 0,
                z: Number(value && value.z) || 0
            };
        }

        if (normalizedType === 'array') {
            const arrayValue = Array.isArray(value) ? value : [];
            if (typeof globalThis.structuredClone === 'function') {
                try {
                    return globalThis.structuredClone(arrayValue);
                } catch (_error) {
                    // Fall through to JSON clone below.
                }
            }
            try {
                return JSON.parse(JSON.stringify(arrayValue));
            } catch (_error) {
                return [];
            }
        }

        if (normalizedType === 'dictionary' || normalizedType === 'dict' || normalizedType === 'map') {
            const dictionaryValue = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
            if (typeof globalThis.structuredClone === 'function') {
                try {
                    return globalThis.structuredClone(dictionaryValue);
                } catch (_error) {
                    // Fall through to JSON clone below.
                }
            }
            try {
                return JSON.parse(JSON.stringify(dictionaryValue));
            } catch (_error) {
                return { ...dictionaryValue };
            }
        }

        if (normalizedType === 'json' || normalizedType === 'any') {
            let structuredValue = value;
            if (normalizedType === 'json' && typeof structuredValue === 'string') {
                try {
                    structuredValue = JSON.parse(structuredValue);
                } catch (_error) {
                    structuredValue = null;
                }
            }
            if (!structuredValue || typeof structuredValue !== 'object') return structuredValue ?? null;
            if (typeof globalThis.structuredClone === 'function') {
                try {
                    return globalThis.structuredClone(structuredValue);
                } catch (_error) {
                    // Fall through to JSON clone below.
                }
            }
            try {
                return JSON.parse(JSON.stringify(structuredValue));
            } catch (_error) {
                return null;
            }
        }

        if (normalizedType === 'func' || normalizedType === 'function') {
            const source = value && typeof value === 'object' && !Array.isArray(value) ? value : {};
            return {
                script: String(source.script || source.scriptPath || source.path || '').replace(/\\/g, '/'),
                functionName: String(source.functionName || source.function || source.name || '')
            };
        }

        if (normalizedType === 'color' || normalizedType === 'colour') {
            if (value && typeof value === 'object') {
                const channels = ['r', 'g', 'b'].map((key) => {
                    const channel = Number(value[key]);
                    if (!Number.isFinite(channel)) return 255;
                    return Math.max(0, Math.min(255, Math.round(channel <= 1 ? channel * 255 : channel)));
                });
                return '#' + channels.map((channel) => channel.toString(16).padStart(2, '0')).join('');
            }
            const text = String(value || '').trim();
            if (/^#[0-9a-f]{6}$/i.test(text)) return text.toLowerCase();
            if (/^#[0-9a-f]{3}$/i.test(text)) {
                return ('#' + text.slice(1).split('').map((part) => part + part).join('')).toLowerCase();
            }
            return '#ffffff';
        }

        if (normalizedType === 'boolean' || normalizedType === 'bool') return this._coerceLogicBooleanValue(value);

        if (normalizedType === 'float' || normalizedType === 'number') {
            const numberValue = Number(value);
            return Number.isFinite(numberValue) ? numberValue : 0;
        }

        if (normalizedType === 'int' || normalizedType === 'integer') {
            const numberValue = Number(value);
            return Number.isFinite(numberValue) ? Math.trunc(numberValue) : 0;
        }

        if ([
            'string', 'text', 'texture', 'sound', 'prefab', 'model', 'material', 'scene', 'logic',
            'action', 'script', 'url', 'date', 'time', 'datetime', 'database', 'font', 'video', 'file'
        ].includes(normalizedType)) {
            return (value == null ? '' : String(value)).replace(/\\/g, '/');
        }

        return value;
    }

    _getLogicValueType(value) {
        if (value === undefined) return 'undefined';
        if (value === null) return 'null';
        if (Array.isArray(value)) return 'array';

        const valueType = typeof value;
        if (valueType === 'number') {
            if (!Number.isFinite(value)) return 'number';
            return Number.isInteger(value) ? 'int' : 'float';
        }
        if (valueType === 'string') return 'string';
        if (valueType === 'boolean') return 'boolean';
        if (valueType === 'bigint') return 'bigint';
        if (valueType === 'symbol') return 'symbol';
        if (valueType === 'function') return 'function';

        if (valueType === 'object') {
            if (value && value.isVector3) return 'vec3';
            if (value && value.isVector2) return 'vec2';

            const hasXYZ = value && value.x !== undefined && value.y !== undefined && value.z !== undefined;
            const hasXY = value && value.x !== undefined && value.y !== undefined && value.z === undefined;
            if (hasXYZ) return 'vec3';
            if (hasXY) return 'vec2';

            if (this._isLogicGameObjectLike(value)) return 'gameObject';

            const ctorName = value && value.constructor && value.constructor.name ? String(value.constructor.name) : '';
            if (ctorName && ctorName !== 'Object') return ctorName;
            return 'object';
        }

        return valueType;
    }

    _isLogicGameObjectLike(value) {
        return !!(
            value &&
            typeof value === 'object' &&
            (
                value.mesh ||
                value.body ||
                (Array.isArray(value.vars) && (value.uuid || value.name)) ||
                (value.uuid && (value.name !== undefined || value.tags !== undefined || value.children !== undefined))
            )
        );
    }

    _formatLogicPrintValue(value) {
        const truncate = (text, maxLength = 200) => {
            const normalized = String(text == null ? '' : text);
            if (normalized.length <= maxLength) return normalized;
            return `${normalized.slice(0, Math.max(0, maxLength - 3))}...`;
        };

        if (value === null) return 'null';
        if (value === undefined) return 'undefined';

        if (Array.isArray(value)) {
            try {
                return truncate(JSON.stringify(value));
            } catch (_error) {
                return `[Array(${value.length})]`;
            }
        }

        if (typeof value === 'object') {
            if (value.x !== undefined && value.y !== undefined) {
                const sx = Number(value.x).toFixed(2);
                const sy = Number(value.y).toFixed(2);
                const sz = value.z !== undefined ? `, ${Number(value.z).toFixed(2)}` : '';
                return `(${sx}, ${sy}${sz})`;
            }

            const objectName = String(value.name || '').trim();
            if (objectName && this._isLogicGameObjectLike(value)) return objectName;

            const ctorName = value.constructor && value.constructor.name ? String(value.constructor.name) : '';
            if (ctorName && ctorName !== 'Object' && ctorName !== 'Vector3' && ctorName !== 'Vector2') {
                try {
                    return truncate(JSON.stringify(value));
                } catch (_error) {
                    return ctorName;
                }
            }

            try {
                return truncate(JSON.stringify(value));
            } catch (_error) {
                return '[Object]';
            }
        }

        return String(value);
    }

    _cloneRuntimeCallableLogicData(logicJson) {
        if (!logicJson || typeof logicJson !== 'object') return null;
        try {
            if (typeof globalThis.structuredClone === 'function') return globalThis.structuredClone(logicJson);
        } catch (_error) {
        }
        try {
            return JSON.parse(JSON.stringify(logicJson));
        } catch (_error) {
            return null;
        }
    }

    _normalizeRuntimeCallableAssetPath(rawPath, extension, defaultFolder) {
        const ext = String(extension || '').trim().toLowerCase();
        const folder = String(defaultFolder || '').trim().replace(/^\/+|\/+$/g, '');
        let normalized = String(rawPath == null ? '' : rawPath).trim().replace(/\\/g, '/');
        if (!normalized) return '';
        const lowerNormalized = normalized.toLowerCase();
        const acceptsPythonScript = ext === '.js' && lowerNormalized.endsWith('.py');
        if (!acceptsPythonScript && !lowerNormalized.endsWith(ext)) normalized += ext;
        if (!/^[a-zA-Z]:\//.test(normalized) && !normalized.startsWith('/') && folder && !normalized.includes('/')) {
            normalized = `${folder}/${normalized}`;
        }
        return normalized.replace(/^\.?\//, '');
    }

    _requestRuntimeCallableAsset(normalizedPath) {
        if (!this.engine || typeof this.engine.loadProjectScriptAsset !== 'function') return;
        const key = String(normalizedPath || '').trim().replace(/\\/g, '/');
        if (!key || this._runtimeCallableAssetPendingLoads.has(key)) return;
        const pending = Promise.resolve(this.engine.loadProjectScriptAsset(key))
            .catch((error) => {
                this._emitLogicDiagnostic('warn', 'logic.runAsset.loadFailed', { path: key }, {
                    details: this._stringifyDiagnosticValue(error)
                });
                return null;
            })
            .finally(() => {
                this._runtimeCallableAssetPendingLoads.delete(key);
            });
        this._runtimeCallableAssetPendingLoads.set(key, pending);
    }

    _getRuntimeCallableCacheHost(target) {
        const host = target || this.gameObject || null;
        if (!host) return null;
        if (!host._EDGE_runtime_callable_cache || !(host._EDGE_runtime_callable_cache instanceof Map)) {
            host._EDGE_runtime_callable_cache = new Map();
        }
        return host;
    }

    _getRuntimeCallableCacheEntry(target, key) {
        const host = this._getRuntimeCallableCacheHost(target);
        if (!host) return null;
        return host._EDGE_runtime_callable_cache.get(key) || null;
    }

    _setRuntimeCallableCacheEntry(target, key, entry) {
        const host = this._getRuntimeCallableCacheHost(target);
        if (!host) return null;
        host._EDGE_runtime_callable_cache.set(key, entry);
        return entry;
    }

    _buildRuntimeCallableKey(kind, nodeId, path, target) {
        const safeKind = String(kind || 'asset').trim() || 'asset';
        const safeNodeId = String(nodeId || 'node').trim() || 'node';
        const safePath = String(path || '').trim().replace(/\\/g, '/').toLowerCase();
        const targetId = target && (target.uuid || target.id || target.name)
            ? String(target.uuid || target.id || target.name)
            : 'self';
        return `${safeKind}:${safeNodeId}:${targetId}:${safePath}`;
    }

    _runLogicAssetFromNode(options = {}) {
        const nodeData = options.nodeData && typeof options.nodeData === 'object' ? options.nodeData : {};
        const nodeId = String(options.nodeId || 'run-logic').trim() || 'run-logic';
        const target = options.target || this.gameObject || null;
        const normalizedPath = this._normalizeRuntimeCallableAssetPath(options.logicPath, '.logic', 'logics');
        nodeData.success = false;
        nodeData.output = false;
        if (!target || !normalizedPath || !this.engine) return false;

        const asset = typeof this.engine.getCachedProjectScriptAsset === 'function'
            ? this.engine.getCachedProjectScriptAsset(normalizedPath)
            : null;
        if (!asset) {
            this._requestRuntimeCallableAsset(normalizedPath);
            return false;
        }
        if (asset.kind !== 'logic' || !asset.data) return false;

        const cacheKey = this._buildRuntimeCallableKey('logic', nodeId, normalizedPath, target);
        if (this._runtimeCallableStack.includes(cacheKey) || this._runtimeCallableStack.length >= 32) {
            this._emitLogicDiagnostic('warn', 'logic.runLogic.recursionBlocked', { path: normalizedPath }, {
                nodeLabel: nodeData && nodeData.title ? String(nodeData.title) : nodeId
            });
            return false;
        }

        let entry = this._getRuntimeCallableCacheEntry(target, cacheKey);
        if (!entry || entry.asset !== asset) {
            const logicData = this._cloneRuntimeCallableLogicData(asset.data);
            if (!logicData) return false;
            const script = {
                path: normalizedPath,
                enabled: true,
                instance: { _json: logicData },
                state: {},
                _started: true,
                _runtimeCallable: true
            };
            entry = this._setRuntimeCallableCacheEntry(target, cacheKey, { asset, script, logicData });
        }

        this._runtimeCallableStack.push(cacheKey);
        try {
            this.execute(target, entry.logicData, 'start', {
                ...(options.context && typeof options.context === 'object' ? options.context : {}),
                script: entry.script,
                invokedByScript: options.context && options.context.script ? options.context.script : null,
                invokedByNodeId: nodeId
            });
            nodeData.success = true;
            nodeData.output = true;
            return true;
        } finally {
            this._runtimeCallableStack.pop();
        }
    }

    _runScriptAssetFromNode(options = {}) {
        const nodeData = options.nodeData && typeof options.nodeData === 'object' ? options.nodeData : {};
        const nodeId = String(options.nodeId || 'run-script').trim() || 'run-script';
        const target = options.target || this.gameObject || null;
        const normalizedPath = this._normalizeRuntimeCallableAssetPath(options.scriptPath, '.js', 'scripts');
        const methodName = String(options.methodName == null ? 'start' : options.methodName).trim() || 'start';
        nodeData.success = false;
        nodeData.output = false;
        if (!target || !normalizedPath || !this.engine) return false;

        const asset = typeof this.engine.getCachedProjectScriptAsset === 'function'
            ? this.engine.getCachedProjectScriptAsset(normalizedPath)
            : null;
        if (!asset) {
            this._requestRuntimeCallableAsset(normalizedPath);
            return false;
        }
        if (!['script', 'python'].includes(asset.kind) || typeof asset.data !== 'string') return false;

        const cacheKey = this._buildRuntimeCallableKey('script', nodeId, normalizedPath, target);
        if (this._runtimeCallableStack.includes(cacheKey) || this._runtimeCallableStack.length >= 32) {
            this._emitLogicDiagnostic('warn', 'logic.runScript.recursionBlocked', { path: normalizedPath }, {
                nodeLabel: nodeId
            });
            return false;
        }

        let entry = this._getRuntimeCallableCacheEntry(target, cacheKey);
        if (!entry || entry.asset !== asset) {
            const script = {
                path: normalizedPath,
                enabled: true,
                instance: null,
                state: {},
                _started: true,
                _runtimeCallable: true
            };
            if (typeof this.engine._createProjectScriptCall === 'function') {
                script._callBridge = this.engine._createProjectScriptCall(target, script);
            }
            const module = asset.kind === 'python' && typeof this.engine.runCompiledPythonSource === 'function'
                ? this.engine.runCompiledPythonSource(target, script, asset.data, { call: script._callBridge || (() => {}) })
                : (typeof this.engine.runScriptSource === 'function'
                    ? this.engine.runScriptSource(target, script, asset.data, { call: script._callBridge || (() => {}) })
                    : null);
            if (!module) return false;
            script.instance = module;
            entry = this._setRuntimeCallableCacheEntry(target, cacheKey, { asset, script });
        }

        const callable = entry.script && entry.script.instance && typeof entry.script.instance[methodName] === 'function'
            ? entry.script.instance[methodName]
            : (entry.script && entry.script._scope && typeof entry.script._scope[methodName] === 'function'
                ? entry.script._scope[methodName]
                : null);
        if (!callable) return false;

        this._runtimeCallableStack.push(cacheKey);
        try {
            const runContext = {
                ...(options.context && typeof options.context === 'object' ? options.context : {}),
                script: entry.script,
                invokedByScript: options.context && options.context.script ? options.context.script : null,
                invokedByNodeId: nodeId
            };
            if (typeof this.engine.executeScript === 'function' && entry.script.instance && typeof entry.script.instance[methodName] === 'function') {
                this.engine.executeScript(target, entry.script, methodName, runContext);
            } else {
                callable.call(target, target, runContext);
            }
            nodeData.success = true;
            nodeData.output = true;
            return true;
        } finally {
            this._runtimeCallableStack.pop();
        }
    }

    _stringifyDiagnosticValue(value) {
        return this.logicDiagnostics.stringifyDiagnosticValue(value);
    }

    _describeNode(node) {
        return this.logicDiagnostics.describeNode(node);
    }

    _pushEditorConsoleEntry(entry) {
        this.logicDiagnostics.pushEditorConsoleEntry(entry);
    }

    _emitEditorConsoleEntry(level, rawArgs, meta = {}) {
        this.logicDiagnostics.emitEditorConsoleEntry(level, rawArgs, meta);
    }

    _getLogicDiagnosticLocale() {
        return this.logicDiagnostics.getLogicDiagnosticLocale();
    }

    _createLogicDiagnostic(id, params = {}) {
        return this.logicDiagnostics.createLogicDiagnostic(id, params);
    }

    _emitLogicDiagnostic(level, id, params = {}, meta = {}) {
        this.logicDiagnostics.emitLogicDiagnostic(level, id, params, meta);
    }

    _pushLogicDiagnostic(level, id, params = {}, meta = {}) {
        this.logicDiagnostics.pushLogicDiagnostic(level, id, params, meta);
    }

    _executeNodeSafely(node, logicData, index, skipFollow = false, triggeredPort = null) {
        if (!Number.isFinite(this._nodeExecutionDepth)) this._nodeExecutionDepth = 0;
        if (this._nodeExecutionDepth > 2048) {
            if (!this._nodeExecutionDepthWarningShown) {
                this._nodeExecutionDepthWarningShown = true;
                this._emitLogicDiagnostic('error', 'logic.nodeExecution.depthLimit', {}, {
                    nodeLabel: this._describeNode(node),
                    details: 'Execution depth limit reached (possible execution loop).'
                });
            }
            return undefined;
        }

        this._nodeExecutionDepth += 1;
        try {
            return this.executeNode(node, logicData, index, skipFollow, triggeredPort);
        } catch (error) {
            this._emitLogicDiagnostic('error', 'logic.nodeExecution.failed', {}, {
                nodeLabel: this._describeNode(node),
                details: error
            });
            return undefined;
        } finally {
            this._nodeExecutionDepth = Math.max(0, this._nodeExecutionDepth - 1);
            if (this._nodeExecutionDepth === 0) {
                this._nodeExecutionDepthWarningShown = false;
            }
        }
    }

    _resolveGetObjectNode(node, rawName) {
        const objectName = rawName == null ? '' : String(rawName).trim();
        if (!node.data) node.data = {};

        if (!objectName) {
            node.data.output = null;
            return null;
        }

        const found = this.engine
            ? ((typeof this.engine.getGameObjectByUUID === 'function' ? this.engine.getGameObjectByUUID(objectName) : null)
                || (typeof this.engine.getGameObjectByName === 'function' ? this.engine.getGameObjectByName(objectName) : null))
            : null;

        node.data.output = found || null;

        if (found) {
            return found;
        }

        this._emitLogicDiagnostic('warn', 'logic.getObject.notFound', { objectName }, {
            nodeLabel: this._describeNode(node)
        });

        return null;
    }

    _refreshGetObjectDiagnostics(index, scriptPath = '', gameObjectName = '') {
        if (!this.engine || !this.engine.isEditorMode) return;
        if (!index || !index.nodes) return;

        index.nodes.forEach((node) => {
            if (!node || node.type !== 'EDGE-get-object') return;
            if (!node.data) node.data = {};

            const objectName = node.data.objName == null ? '' : String(node.data.objName).trim();
            if (!objectName) {
                return;
            }

            const found = this.engine
                ? ((typeof this.engine.getGameObjectByUUID === 'function' ? this.engine.getGameObjectByUUID(objectName) : null)
                    || (typeof this.engine.getGameObjectByName === 'function' ? this.engine.getGameObjectByName(objectName) : null))
                : null;

            node.data.output = found || null;

            if (found) {
                return;
            }

            this._pushLogicDiagnostic('warn', 'logic.getObject.notFound', { objectName }, {
                scriptPath: scriptPath ? String(scriptPath) : '',
                objectName: gameObjectName ? String(gameObjectName) : '',
                nodeLabel: this._describeNode(node)
            });
        });
    }

    _deepClone(value) {
        if (typeof globalThis.structuredClone === 'function') {
            return globalThis.structuredClone(value);
        }
        return JSON.parse(JSON.stringify(value));
    }

    _normalizeGroupLibrary(rawLibrary) {
        const normalized = { version: 1, groups: [] };
        if (!rawLibrary || typeof rawLibrary !== 'object') return normalized;
        const sourceGroups = Array.isArray(rawLibrary.groups) ? rawLibrary.groups : [];
        normalized.version = Number.isFinite(Number(rawLibrary.version)) ? Number(rawLibrary.version) : 1;
        normalized.groups = sourceGroups.map((group, index) => ({
            id: group && group.id ? String(group.id) : `grp_${index}`,
            name: group && group.name ? String(group.name) : `Group ${index + 1}`,
            inputs: Array.isArray(group && group.inputs) ? group.inputs : [],
            outputs: Array.isArray(group && group.outputs) ? group.outputs : [],
            nodes: Array.isArray(group && group.nodes) ? group.nodes : [],
            links: Array.isArray(group && group.links) ? group.links : []
        }));
        return normalized;
    }

    _normalizeLogicShape(logicData) {
        let createdDefaultState = false;
        let normalizedGlobalState = false;
        let normalizedStructure = false;
        const hadGlobalState = !!(logicData.globalState && typeof logicData.globalState === 'object');
        if (!logicData.globalState || typeof logicData.globalState !== 'object') {
            logicData.globalState = {
                id: GLOBAL_STATE_ID,
                name: GLOBAL_STATE_NAME,
                color: GLOBAL_STATE_COLOR,
                nodes: [],
                links: [],
                comment: ''
            };
            normalizedGlobalState = true;
        } else {
            if (logicData.globalState.id !== GLOBAL_STATE_ID) {
                logicData.globalState.id = GLOBAL_STATE_ID;
                normalizedGlobalState = true;
            }
            if (logicData.globalState.name !== GLOBAL_STATE_NAME) {
                logicData.globalState.name = GLOBAL_STATE_NAME;
                normalizedGlobalState = true;
            }
            if (logicData.globalState.color !== GLOBAL_STATE_COLOR) {
                logicData.globalState.color = GLOBAL_STATE_COLOR;
                normalizedGlobalState = true;
            }
            if (!Array.isArray(logicData.globalState.nodes)) {
                logicData.globalState.nodes = [];
                normalizedGlobalState = true;
            }
            if (!Array.isArray(logicData.globalState.links)) {
                logicData.globalState.links = [];
                normalizedGlobalState = true;
            }
        }

        if (!Array.isArray(logicData.states) || logicData.states.length === 0) {
            logicData.states = [{
                id: 'default',
                name: 'Idle',
                nodes: logicData.nodes || [],
                links: logicData.links || []
            }];
            logicData.activeStateId = 'default';
            createdDefaultState = true;
        }

        if (!hadGlobalState
            && Array.isArray(logicData.states)
            && logicData.states.length === 1
            && String(logicData.states[0] && logicData.states[0].name || '').trim().toLowerCase() === 'main') {
            logicData.states[0].name = 'Idle';
            normalizedStructure = true;
        }

        const normalizeStateRecord = (state, stateIndex) => {
            if (!state || typeof state !== 'object') return;

            if (!state.id) {
                state.id = `state_${stateIndex}`;
                normalizedStructure = true;
            }
            if (!Array.isArray(state.nodes)) {
                state.nodes = [];
                normalizedStructure = true;
            }
            if (!Array.isArray(state.links)) {
                state.links = [];
                normalizedStructure = true;
            }

            state.nodes.forEach((node, nodeIndex) => {
                if (!node || typeof node !== 'object') return;
                if (!node.id) {
                    node.id = `node_${stateIndex}_${nodeIndex}`;
                    normalizedStructure = true;
                }
            });
        };

        normalizeStateRecord(logicData.globalState, -1);
        logicData.globalState.id = GLOBAL_STATE_ID;
        logicData.globalState.name = GLOBAL_STATE_NAME;
        logicData.globalState.color = GLOBAL_STATE_COLOR;

        const normalizeStateLinks = (state, stateIndex) => {
            if (!state || !Array.isArray(state.links)) return;
            state.links = state.links
                .map((link, linkIndex) => {
                    if (!link || typeof link !== 'object') return null;
                    const normalizedLink = {
                        id: link.id || `link_${stateIndex}_${linkIndex}`,
                        sNode: link.sNode || link.sourceNode || link.fromNode || link.from || '',
                        sPort: link.sPort || link.sourcePort || link.fromPort || link.out || 'execOut',
                        tNode: link.tNode || link.targetNode || link.toNode || link.to || '',
                        tPort: link.tPort || link.targetPort || link.toPort || link.in || 'execIn'
                    };
                    if (!normalizedLink.sNode || !normalizedLink.tNode) return null;
                    if (
                        normalizedLink.id !== link.id
                        || normalizedLink.sNode !== link.sNode
                        || normalizedLink.sPort !== link.sPort
                        || normalizedLink.tNode !== link.tNode
                        || normalizedLink.tPort !== link.tPort
                    ) {
                        normalizedStructure = true;
                    }
                    return normalizedLink;
                })
                .filter(Boolean);
        };

        normalizeStateLinks(logicData.globalState, -1);

        logicData.states.forEach((state, stateIndex) => {
            normalizeStateRecord(state, stateIndex);
            normalizeStateLinks(state, stateIndex);
        });

        if (!logicData.activeStateId || !logicData.states.some((state) => state && state.id === logicData.activeStateId)) {
            logicData.activeStateId = logicData.states[0] ? logicData.states[0].id : 'default';
            normalizedStructure = true;
        }
        if (!logicData.startupStateId || !logicData.states.some((state) => state && state.id === logicData.startupStateId)) {
            logicData.startupStateId = logicData.states[0] ? logicData.states[0].id : null;
            normalizedStructure = true;
        }

        const statesIncludingGlobal = [logicData.globalState, ...logicData.states];
        const normalizedLegacyTypes = this._normalizeLegacyNodePrefixes(statesIncludingGlobal);
        const normalizedLegacyPorts = this._normalizeLegacyNodePorts(statesIncludingGlobal);
        const sanitizedTransientNodeData = this._sanitizeTransientNodeData(statesIncludingGlobal);
        if (createdDefaultState || normalizedGlobalState || normalizedStructure || normalizedLegacyTypes || normalizedLegacyPorts || sanitizedTransientNodeData) {
            if (logicData[_cache] && logicData[_cache].source === logicData) {
                delete logicData[_cache];
            }
            if (logicData[_jitCache]) {
                delete logicData[_jitCache];
            }
        }
        return logicData;
    }

    _normalizeNodeTypePrefix(type) {
        if (typeof type !== 'string') return type;

        const trimmedType = String(type).trim();
        if (!trimmedType) return trimmedType;

        if (trimmedType.startsWith('EDGE-')) return trimmedType;

        const lowerType = trimmedType.toLowerCase();
        if (lowerType.startsWith('edge-') || lowerType.startsWith('edge_')) return `EDGE-${trimmedType.slice(5)}`;
        if (lowerType.startsWith('lonoa-') || lowerType.startsWith('lonoa_')) return `EDGE-${trimmedType.slice(6)}`;
        if (lowerType.startsWith('voyager-') || lowerType.startsWith('voyager_')) return `EDGE-${trimmedType.slice(8)}`;
        if (lowerType.startsWith('quintal-') || lowerType.startsWith('quintal_')) return `EDGE-${trimmedType.slice(8)}`;

        return trimmedType;
    }

    _normalizeLegacyNodePrefixes(states) {
        let changed = false;
        if (!Array.isArray(states)) return;

        states.forEach((state) => {
            if (!state || !Array.isArray(state.nodes)) return;
            state.nodes.forEach((node) => {
                if (!node) return;
                const previousType = node.type;
                const nextType = this._normalizeNodeTypePrefix(previousType);
                if (previousType !== nextType) changed = true;
                node.type = nextType;
            });
        });

        return changed;
    }

    _getLegacyInputPortAliasesByType(nodeType) {
        const type = String(nodeType || '');
        if (!type) return null;

        if (type === 'EDGE-apply-movement') {
            return {
                targetName: ['target', 'object', 'objName'],
                vec3: ['velocity', 'vector', 'value', 'movement']
            };
        }
        if (type === 'EDGE-set-velocity') {
            return {
                targetName: ['target', 'object', 'objName'],
                velocity: ['vec3', 'vector', 'value', 'movement']
            };
        }
        if (type === 'EDGE-set-angular-velocity') {
            return {
                targetName: ['target', 'object', 'objName'],
                velocity: ['vec3', 'vector', 'value']
            };
        }
        if (type === 'EDGE-apply-impulse') {
            return {
                targetName: ['target', 'object', 'objName'],
                impulse: ['vec3', 'vector', 'value']
            };
        }
        if (type === 'EDGE-add-force') {
            return {
                targetName: ['target', 'object', 'objName'],
                force: ['vec3', 'vector', 'value']
            };
        }
        if (type === 'EDGE-rotate') {
            return {
                targetName: ['target', 'object', 'objName'],
                vec3: ['rotation', 'vector', 'value']
            };
        }
        return null;
    }

    _cloneLegacyPortValue(value) {
        if (value === null || value === undefined) return value;
        if (typeof globalThis.structuredClone === 'function') {
            try {
                return globalThis.structuredClone(value);
            } catch (_error) {
                // Fall through to JSON clone.
            }
        }
        if (typeof value === 'object') {
            try {
                return JSON.parse(JSON.stringify(value));
            } catch (_error) {
                // Fall through to direct return.
            }
        }
        return value;
    }

    _normalizeLegacyNodePorts(states) {
        if (!Array.isArray(states)) return false;
        let changed = false;

        states.forEach((state) => {
            if (!state || !Array.isArray(state.nodes)) return;

            const nodesById = new Map();
            state.nodes.forEach((node) => {
                if (!node || !node.id) return;
                nodesById.set(String(node.id), node);
            });

            state.nodes.forEach((node) => {
                if (!node || typeof node !== 'object') return;
                const aliasMap = this._getLegacyInputPortAliasesByType(node.type);
                if (!aliasMap || !node.data || typeof node.data !== 'object') return;

                Object.entries(aliasMap).forEach(([canonicalPort, aliases]) => {
                    if (node.data[canonicalPort] !== undefined) return;
                    if (!Array.isArray(aliases)) return;
                    const aliasKey = aliases.find((candidate) => node.data[candidate] !== undefined);
                    if (!aliasKey) return;
                    node.data[canonicalPort] = this._cloneLegacyPortValue(node.data[aliasKey]);
                    changed = true;
                });
            });

            if (!Array.isArray(state.links)) return;
            state.links.forEach((link) => {
                if (!link || typeof link !== 'object') return;
                const targetNode = nodesById.get(String(link.tNode || ''));
                if (!targetNode) return;
                const aliasMap = this._getLegacyInputPortAliasesByType(targetNode.type);
                if (!aliasMap) return;

                const targetPort = String(link.tPort || '').trim();
                if (!targetPort) return;
                Object.entries(aliasMap).forEach(([canonicalPort, aliases]) => {
                    if (!Array.isArray(aliases) || targetPort === canonicalPort) return;
                    if (!aliases.includes(targetPort)) return;
                    link.tPort = canonicalPort;
                    changed = true;
                });
            });
        });

        return changed;
    }

    _sanitizeTransientNodeData(states) {
        if (!Array.isArray(states)) return false;
        let changed = false;
        const playActionTransientKeys = [
            'currentFrame',
            'finished',
            '_EDGEPlayActionStatusSerial',
            '_EDGEPlayActionSelectionKey',
            '_EDGEPlayActionSeenLoopVersion',
            '_EDGEPlayActionSeenFinishedVersion',
            '_EDGEPlayActionPrevFrame',
            '_EDGEPlayActionOneShotKey',
            '_EDGEPlayActionOneShotConsumed',
            '_EDGEPlayActionRunVersion',
            '_EDGEPlayActionFinishedRunVersion',
            '_EDGEPlayActionAwaitingStart',
            '_EDGEPlayActionStartGuardInitialized',
            '_EDGEPlayActionStartGuardNeedsDeparture',
            '_EDGEPlayActionStartGuardBaselineFrame',
            '_EDGEPlayActionStartGuardBaselineTime',
            '_EDGEPlayActionOneShotLastFrame',
            '_EDGEPlayActionOneShotLastSerial'
        ];

        states.forEach((state) => {
            if (!state || !Array.isArray(state.nodes)) return;
            state.nodes.forEach((node) => {
                if (!node || String(node.type || '') !== 'EDGE-play-action') return;
                if (!node.data || typeof node.data !== 'object') return;
                playActionTransientKeys.forEach((key) => {
                    if (!Object.prototype.hasOwnProperty.call(node.data, key)) return;
                    delete node.data[key];
                    changed = true;
                });
            });
        });

        return changed;
    }

    _findCyclicGroupIds(groupsById, groupPrefix = 'EDGE-group-') {
        const dependencies = new Map();

        groupsById.forEach((group, groupId) => {
            const deps = new Set();
            const nodes = Array.isArray(group && group.nodes) ? group.nodes : [];
            nodes.forEach((node) => {
                if (!node || typeof node.type !== 'string' || !node.type.startsWith(groupPrefix)) return;
                const idFromType = String(node.type).slice(groupPrefix.length);
                const depId = node.data && node.data._groupId ? String(node.data._groupId) : idFromType;
                if (depId) deps.add(depId);
            });
            dependencies.set(groupId, deps);
        });

        const visiting = new Set();
        const visited = new Set();
        const stack = [];
        const cyclic = new Set();

        const markCycleFrom = (groupId) => {
            const startIndex = stack.indexOf(groupId);
            if (startIndex >= 0) {
                for (let i = startIndex; i < stack.length; i++) {
                    cyclic.add(stack[i]);
                }
            }
            cyclic.add(groupId);
        };

        const dfs = (groupId) => {
            if (visited.has(groupId)) return;
            if (visiting.has(groupId)) {
                markCycleFrom(groupId);
                return;
            }

            visiting.add(groupId);
            stack.push(groupId);

            const deps = dependencies.get(groupId) || new Set();
            deps.forEach((depId) => {
                if (!groupsById.has(depId)) return;
                if (visiting.has(depId)) {
                    markCycleFrom(depId);
                    return;
                }
                dfs(depId);
            });

            stack.pop();
            visiting.delete(groupId);
            visited.add(groupId);
        };

        groupsById.forEach((_group, groupId) => dfs(groupId));
        return cyclic;
    }

    expandGroups(logicData, groupLibrary = null) {
        const cloned = this._deepClone(logicData || {});
        this._normalizeLogicShape(cloned);

        const library = this._normalizeGroupLibrary(groupLibrary || cloned._groupLibrary || {});
        if (!Array.isArray(library.groups) || library.groups.length === 0) {
            return cloned;
        }

        const groupsById = new Map();
        library.groups.forEach((group) => {
            if (!group || !group.id) return;
            groupsById.set(String(group.id), group);
        });

        const GROUP_PREFIX = 'EDGE-group-';
        const GROUP_INPUT_NODE_TYPE = 'EDGE-group-inputs';
        const GROUP_OUTPUT_NODE_TYPE = 'EDGE-group-outputs';
        const cyclicGroupIds = this._findCyclicGroupIds(groupsById, GROUP_PREFIX);
        const warnedMissing = new Set();
        const warnedCyclic = new Set();

        const createLink = (sNode, sPort, tNode, tPort) => ({
            id: 'link_' + Math.random().toString(36).substr(2, 9),
            sNode,
            sPort,
            tNode,
            tPort
        });

        (cloned.states || []).forEach((state) => {
            state.nodes = Array.isArray(state.nodes) ? state.nodes : [];
            state.links = Array.isArray(state.links) ? state.links : [];

            const maxPasses = 64;
            let pass = 0;

            while (pass < maxPasses) {
                pass += 1;

                const nodes = Array.isArray(state.nodes) ? state.nodes : [];
                const links = Array.isArray(state.links) ? state.links : [];
                const groupNodes = nodes.filter((node) => node && typeof node.type === 'string' && node.type.startsWith(GROUP_PREFIX));
                if (groupNodes.length === 0) break;

                const groupNodeIds = new Set(groupNodes.map((node) => node.id));
                const nextNodes = nodes.filter((node) => !groupNodeIds.has(node.id)).map((node) => this._deepClone(node));
                const nextLinks = links
                    .filter((link) => !groupNodeIds.has(link.sNode) && !groupNodeIds.has(link.tNode))
                    .map((link) => this._deepClone(link));

                let expandedAny = false;

                groupNodes.forEach((instanceNode) => {
                    const groupIdFromType = String(instanceNode.type).slice(GROUP_PREFIX.length);
                    const groupId = (instanceNode.data && instanceNode.data._groupId) ? String(instanceNode.data._groupId) : groupIdFromType;
                    const groupDef = groupsById.get(groupId);

                    const inboundInstanceLinks = links.filter((link) => link.tNode === instanceNode.id);
                    const outboundInstanceLinks = links.filter((link) => link.sNode === instanceNode.id);

                    const keepAsInstance = () => {
                        nextNodes.push(this._deepClone(instanceNode));
                        const seen = new Set();
                        [...inboundInstanceLinks, ...outboundInstanceLinks].forEach((link) => {
                            if (!link || !link.id || seen.has(link.id)) return;
                            seen.add(link.id);
                            nextLinks.push(this._deepClone(link));
                        });
                    };

                    if (!groupDef) {
                        if (!warnedMissing.has(groupId)) {
                            this._emitLogicDiagnostic('warn', 'logic.group.definitionMissing', { groupId });
                            warnedMissing.add(groupId);
                        }
                        keepAsInstance();
                        return;
                    }

                    if (cyclicGroupIds.has(groupId)) {
                        if (!warnedCyclic.has(groupId)) {
                            this._emitLogicDiagnostic('warn', 'logic.group.cyclicDependency', { groupId });
                            warnedCyclic.add(groupId);
                        }
                        keepAsInstance();
                        return;
                    }

                    expandedAny = true;

                    const internalNodesRaw = Array.isArray(groupDef.nodes) ? groupDef.nodes : [];
                    const internalNodes = internalNodesRaw.filter((internalNode) => (
                        internalNode &&
                        internalNode.type !== GROUP_INPUT_NODE_TYPE &&
                        internalNode.type !== GROUP_OUTPUT_NODE_TYPE
                    ));
                    const internalNodeIds = new Set(internalNodes.map((internalNode) => internalNode.id));
                    const internalLinksRaw = Array.isArray(groupDef.links) ? groupDef.links : [];
                    const internalLinks = internalLinksRaw.filter((internalLink) => (
                        internalLink &&
                        internalNodeIds.has(internalLink.sNode) &&
                        internalNodeIds.has(internalLink.tNode)
                    ));
                    const inputDefs = Array.isArray(groupDef.inputs) ? groupDef.inputs : [];
                    const outputDefs = Array.isArray(groupDef.outputs) ? groupDef.outputs : [];

                    const idMap = new Map();
                    internalNodes.forEach((internalNode) => {
                        if (!internalNode || !internalNode.id) return;
                        idMap.set(internalNode.id, instanceNode.id + '__' + internalNode.id);
                    });

                    internalNodes.forEach((internalNode) => {
                        if (!internalNode || !internalNode.id) return;
                        const clonedInternal = this._deepClone(internalNode);
                        clonedInternal.id = idMap.get(internalNode.id);
                        nextNodes.push(clonedInternal);
                    });

                    internalLinks.forEach((internalLink) => {
                        if (!internalLink) return;
                        const mappedSource = idMap.get(internalLink.sNode);
                        const mappedTarget = idMap.get(internalLink.tNode);
                        if (!mappedSource || !mappedTarget) return;
                        nextLinks.push(createLink(mappedSource, internalLink.sPort, mappedTarget, internalLink.tPort));
                    });

                    const inputById = new Map(inputDefs.map((def) => [String(def.id), def]));
                    const outputById = new Map(outputDefs.map((def) => [String(def.id), def]));

                    inboundInstanceLinks.forEach((inboundLink) => {
                        const inputDef = inputById.get(String(inboundLink.tPort));
                        if (!inputDef || !inputDef.targetNodeId || !inputDef.targetPortId) return;
                        const mappedTargetNode = idMap.get(inputDef.targetNodeId);
                        if (!mappedTargetNode) return;
                        nextLinks.push(createLink(inboundLink.sNode, inboundLink.sPort, mappedTargetNode, inputDef.targetPortId));
                    });

                    outboundInstanceLinks.forEach((outboundLink) => {
                        const outputDef = outputById.get(String(outboundLink.sPort));
                        if (!outputDef || !outputDef.sourceNodeId || !outputDef.sourcePortId) return;
                        const mappedSourceNode = idMap.get(outputDef.sourceNodeId);
                        if (!mappedSourceNode) return;
                        nextLinks.push(createLink(mappedSourceNode, outputDef.sourcePortId, outboundLink.tNode, outboundLink.tPort));
                    });
                });

                state.nodes = nextNodes;
                state.links = nextLinks;

                if (!expandedAny) break;
            }

            if (pass >= maxPasses) {
                this._emitLogicDiagnostic('warn', 'logic.group.maxPassLimit');
            }
        });

        return cloned;
    }

    _ensureIndex(logicData) {
        if (logicData[_cache] && logicData[_cache].source === logicData) {
            return logicData[_cache];
        }

        this._normalizeLogicShape(logicData);

        const stateIndices = new Map();
        const indexState = (state) => {
            const nodes = state.nodes || [];
            const links = state.links || [];

            const nodeMap = new Map();
            const entryNodesByEvent = new Map();

            nodes.forEach(n => {
                nodeMap.set(n.id, n);
                if (n.type && n.type.startsWith('EDGE-')) {
                    const event = n.type.slice('EDGE-'.length); // 'update', 'start', etc.
                    if (!entryNodesByEvent.has(event)) entryNodesByEvent.set(event, []);
                    entryNodesByEvent.get(event).push(n);
                }
            });

            // Indexed by target (for Data resolution)
            const linksByTarget = new Map();
            // Indexed by source (for Execution flow)
            const linksBySource = new Map();

            links.forEach(l => {
                // Target index
                if (!linksByTarget.has(l.tNode)) linksByTarget.set(l.tNode, new Map());
                linksByTarget.get(l.tNode).set(l.tPort, l);

                // Source index
                if (!linksBySource.has(l.sNode)) linksBySource.set(l.sNode, new Map());
                const sourcePortMap = linksBySource.get(l.sNode);
                if (!sourcePortMap.has(l.sPort)) sourcePortMap.set(l.sPort, []);
                sourcePortMap.get(l.sPort).push(l);
            });

            stateIndices.set(state.id, { nodes: nodeMap, entryNodesByEvent, linksByTarget, linksBySource, links });
        };

        indexState(logicData.globalState);
        logicData.states.forEach(indexState);

        const index = { states: stateIndices, globalStateId: GLOBAL_STATE_ID, source: logicData };
        logicData[_cache] = index;
        return index;
    }

    compile(logicData, eventType = 'update', stateId) {
        const cacheKey = `${stateId}_${eventType}`;
        if (
            logicData[_jitCache]
            && Object.prototype.hasOwnProperty.call(logicData[_jitCache], cacheKey)
        ) {
            return logicData[_jitCache][cacheKey];
        }

        const mainIndex = this._ensureIndex(logicData);
        const index = mainIndex.states.get(stateId);
        if (!index) return null;
        const jitUnsupportedTypes = new Set([
            'EDGE-print',
            'EDGE-get-owner',
            'EDGE-get-bone',
            'EDGE-set-camera',
            'EDGE-set-scene',
            'EDGE-set-fullscreen',
            'EDGE-stop-sound',
            'EDGE-get-object-by-tag',
            'EDGE-get-objects-by-tag',
            'EDGE-reload-scene',
            'EDGE-get-current-scene',
            'EDGE-get-delta-time',
            'EDGE-set-time-scale',
            'EDGE-get-time-scale',
            'EDGE-set-active',
            'EDGE-destroy-object',
            'EDGE-new-var',
            'EDGE-set-var',
            'EDGE-set-object-var',
            'EDGE-set-global-var',
            'EDGE-get-child-at',
            'EDGE-get-child-count',
            'EDGE-on-input',
            'EDGE-mouse-look',
            'EDGE-on-timer',
            'EDGE-near',
            'EDGE-on-action-finished',
            'EDGE-on-trigger',
            'EDGE-on-collision-enter',
            'EDGE-on-collision-exit',
            'EDGE-on-trigger-enter',
            'EDGE-on-trigger-exit',
            'EDGE-do-once',
            'EDGE-gate',
            'EDGE-time-gate',
            'EDGE-flip-flop',
            'EDGE-play-action',
            'EDGE-stop-action',
            'EDGE-set-action-loop',
            'EDGE-set-action-playback',
            'EDGE-set-action-speed',
            'EDGE-gui-sprite',
            'EDGE-set-parent',
            'EDGE-clear-parent',
            'EDGE-look-at',
            'EDGE-face-target',
            'EDGE-get-current-action',
            'EDGE-get-distance',
            'EDGE-animation-curve',
            'EDGE-lerp-float',
            'EDGE-lerp-vector',
            'EDGE-random-int',
            'EDGE-random-float',
            'EDGE-normalize-vector',
            'EDGE-vector-length',
            'EDGE-dot-product',
            'EDGE-get-active-camera',
            'EDGE-is-valid',
            'EDGE-reroute',
            'EDGE-and-flow',
            'EDGE-or-flow',
            'EDGE-not-flow',
            // Keep movement/physics mutators on interpreter path to avoid
            // runtime-only divergence when editor wire-trace is inactive.
            'EDGE-apply-movement',
            'EDGE-car',
            'EDGE-set-velocity',
            'EDGE-set-angular-velocity',
            'EDGE-apply-impulse',
            'EDGE-add-force',
            'EDGE-rotate',
            'EDGE-get-animator-state',
            'EDGE-set-animator-speed'
        ]);
        if (this.engine && this.engine.isEditorMode) {
            jitUnsupportedTypes.add('EDGE-get-object');
        }
        if (Array.from(index.nodes.values()).some(node => (
            GUI_NODE_TYPES.has(node.type)
            || jitUnsupportedTypes.has(node.type)
            || String(node.type || '').startsWith('EDGE-array-')
            || String(node.type || '').startsWith('EDGE-dict-')
            || String(node.type || '') === 'EDGE-get-database'
        ))) {
            if (!logicData[_jitCache]) logicData[_jitCache] = {};
            logicData[_jitCache][cacheKey] = null;
            return null;
        }

        const entryNodes = index.entryNodesByEvent.get(eventType) || [];

        let code = `// JIT Compiled EDGE Logic: ${eventType} (State: ${stateId})\n`;
        code += `const logic = engine.logic;\n`;
        code += `const input = engine.input;\n`;
        code += `const self = gameObject;\n`;
        code += `const __resolveTarget = (targetValue, allowSelfFallback = true, capability = "") => {\n`;
        code += `    const fallbackTarget = allowSelfFallback ? self : null;\n`;
        code += `    if (targetValue === undefined || targetValue === null) return fallbackTarget;\n`;
        code += `    if (Array.isArray(targetValue)) {\n`;
        code += `        for (let i = 0; i < targetValue.length; i++) {\n`;
        code += `            const resolved = __resolveTarget(targetValue[i], false, capability);\n`;
        code += `            if (resolved) return resolved;\n`;
        code += `        }\n`;
        code += `        return fallbackTarget;\n`;
        code += `    }\n`;
        code += `    if (typeof targetValue === "string") {\n`;
        code += `        const trimmed = targetValue.trim();\n`;
        code += `        if (!trimmed) return fallbackTarget;\n`;
        code += `        if (trimmed === "[Self]") return self;\n`;
        code += `        if (trimmed === "@camera") return { mesh: engine.camera };\n`;
        code += `        const found = (typeof engine.getGameObjectByUUID === "function" ? engine.getGameObjectByUUID(trimmed) : null)\n`;
        code += `            || (typeof engine.getGameObjectByName === "function" ? engine.getGameObjectByName(trimmed) : null);\n`;
        code += `        return found || fallbackTarget;\n`;
        code += `    }\n`;
        code += `    if (typeof targetValue === "object") {\n`;
        code += `        if (!targetValue) return fallbackTarget;\n`;
        code += `        const normalizedCapability = capability == null ? "" : String(capability).trim().toLowerCase();\n`;
        code += `        const wantsDirectTransform = normalizedCapability === "transform" || normalizedCapability === "object3d";\n`;
        code += `        if (targetValue.isBone || (wantsDirectTransform && (targetValue.isObject3D || typeof targetValue.getWorldPosition === "function"))) return targetValue;\n`;
        code += `        if (targetValue.uuid) {\n`;
        code += `            const found = typeof engine.getGameObjectByUUID === "function" ? engine.getGameObjectByUUID(targetValue.uuid) : null;\n`;
        code += `            return found || fallbackTarget;\n`;
        code += `        }\n`;
        code += `        if (targetValue.name && typeof targetValue.name === "string") {\n`;
        code += `            const trimmedName = targetValue.name.trim();\n`;
        code += `            if (trimmedName) {\n`;
        code += `                const found = (typeof engine.getGameObjectByUUID === "function" ? engine.getGameObjectByUUID(trimmedName) : null)\n`;
        code += `                    || (typeof engine.getGameObjectByName === "function" ? engine.getGameObjectByName(trimmedName) : null);\n`;
        code += `                return found || fallbackTarget;\n`;
        code += `            }\n`;
        code += `        }\n`;
        code += `        if (targetValue.mesh || targetValue.body || targetValue.isObject3D || typeof targetValue.getWorldPosition === "function") return targetValue;\n`;
        code += `        return fallbackTarget;\n`;
        code += `    }\n`;
        code += `    return fallbackTarget;\n`;
        code += `};\n`;
        code += `const __resolveTargetWithCapability = (targetValue, allowSelfFallback = true, capability = "") => {\n`;
        code += `    const rawTarget = __resolveTarget(targetValue, allowSelfFallback, capability);\n`;
        code += `    const requiredCapability = capability == null ? "" : String(capability).trim();\n`;
        code += `    if (!requiredCapability || !engine || typeof engine.resolveGameObjectTarget !== "function") return rawTarget;\n`;
        code += `    return engine.resolveGameObjectTarget(rawTarget || targetValue, { capability: requiredCapability }) || rawTarget;\n`;
        code += `};\n`;
        code += `const __hasExplicitTargetValue = (targetValue) => {\n`;
        code += `    if (targetValue === undefined || targetValue === null) return false;\n`;
        code += `    if (typeof targetValue === "string") return targetValue.trim() !== "";\n`;
        code += `    if (Array.isArray(targetValue)) return targetValue.length > 0;\n`;
        code += `    if (typeof targetValue === "object") {\n`;
        code += `        if (!targetValue) return false;\n`;
        code += `        if (targetValue.uuid) return true;\n`;
        code += `        if (targetValue.name && typeof targetValue.name === "string") return targetValue.name.trim() !== "";\n`;
        code += `        if (targetValue.mesh || targetValue.body || targetValue.isObject3D || typeof targetValue.getWorldPosition === "function") return true;\n`;
        code += `        return false;\n`;
        code += `    }\n`;
        code += `    return false;\n`;
        code += `};\n`;
        code += `const __emitLogicDiagnostic = (level, diagnosticId, params, nodeLabel, details) => {\n`;
        code += `    if (engine.logicRunner && typeof engine.logicRunner._emitLogicDiagnostic === "function") {\n`;
        code += `        engine.logicRunner._emitLogicDiagnostic(level, diagnosticId, params || {}, {\n`;
        code += `            nodeLabel: nodeLabel || "",\n`;
        code += `            details,\n`;
        code += `            scriptPath: context && context.script && context.script.path ? String(context.script.path) : "",\n`;
        code += `            objectName: self && self.name ? String(self.name) : ""\n`;
        code += `        });\n`;
        code += `        return;\n`;
        code += `    }\n`;
        code += `    const method = level === "error" ? "error" : "warn";\n`;
        code += `    console[method](diagnosticId, params || {}, details || "");\n`;
        code += `};\n`;
        code += `const __setScriptActiveState = (scriptRef, nextStateId, ownerObject = null, options = null) => {\n`;
        code += `    const safeStateId = nextStateId == null ? "" : String(nextStateId).trim();\n`;
        code += `    if (!scriptRef || !safeStateId) return false;\n`;
        code += `    if (engine.logicRunner && typeof engine.logicRunner._setRuntimeScriptActiveState === "function") {\n`;
        code += `        return !!engine.logicRunner._setRuntimeScriptActiveState(scriptRef, safeStateId, {\n`;
        code += `            objectName: ownerObject && ownerObject.name ? String(ownerObject.name) : "",\n`;
        code += `            isGlobal: !!(options && options.isGlobal)\n`;
        code += `        });\n`;
        code += `    }\n`;
        code += `    if (!scriptRef.state || typeof scriptRef.state !== "object") scriptRef.state = {};\n`;
        code += `    const prevState = scriptRef.state.activeStateId;\n`;
        code += `    scriptRef.state.activeStateId = safeStateId;\n`;
        code += `    return prevState !== safeStateId;\n`;
        code += `};\n`;
        code += `const __setContextActiveState = (nextStateId) => {\n`;
        code += `    const safeStateId = nextStateId == null ? "" : String(nextStateId).trim();\n`;
        code += `    if (!safeStateId) return false;\n`;
        code += `    if (engine.logicRunner && typeof engine.logicRunner._setActiveStateForContextLogic === "function") {\n`;
        code += `        return !!engine.logicRunner._setActiveStateForContextLogic(context && context.logicData ? context.logicData : null, safeStateId);\n`;
        code += `    }\n`;
        code += `    if (context && context.script) {\n`;
        code += `        if (!context.script.state || typeof context.script.state !== "object") context.script.state = {};\n`;
        code += `        context.script.state.activeStateId = safeStateId;\n`;
        code += `        return true;\n`;
        code += `    }\n`;
        code += `    if (!gameObject._logicStates) gameObject._logicStates = new Map();\n`;
        code += `    gameObject._logicStates.set(context && context.logicData ? context.logicData : null, safeStateId);\n`;
        code += `    return true;\n`;
        code += `};\n`;
        code += `const __resolveNamedObject = (rawName, nodeData, nodeLabel) => {\n`;
        code += `    const objectName = rawName == null ? "" : String(rawName).trim();\n`;
        code += `    if (!objectName) {\n`;
        code += `        if (nodeData) {\n`;
        code += `            nodeData["output"] = null;\n`;
        code += `        }\n`;
        code += `        return null;\n`;
        code += `    }\n`;
        code += `    const found = (typeof engine.getGameObjectByUUID === "function" ? engine.getGameObjectByUUID(objectName) : null)\n`;
        code += `        || (typeof engine.getGameObjectByName === "function" ? engine.getGameObjectByName(objectName) : null)\n`;
        code += `        || null;\n`;
        code += `    if (nodeData) nodeData["output"] = found;\n`;
        code += `    if (found) {\n`;
        code += `        return found;\n`;
        code += `    }\n`;
        code += `    __emitLogicDiagnostic("warn", "logic.getObject.notFound", { objectName }, nodeLabel);\n`;
        code += `    return null;\n`;
        code += `};\n`;
        code += `const __normalizeLogicPathValue = (value) => String(value == null ? "" : value).trim().replace(/\\\\/g, "/");\n`;
        code += `const __logicPathCandidates = (value) => {\n`;
        code += `    const normalized = __normalizeLogicPathValue(value).toLowerCase().replace(/\\/+$/, "");\n`;
        code += `    const out = new Set();\n`;
        code += `    if (!normalized) return out;\n`;
        code += `    out.add(normalized);\n`;
        code += `    out.add(normalized.replace(/^\\/+/, ""));\n`;
        code += `    const parts = normalized.split("/").filter(Boolean);\n`;
        code += `    if (parts.length > 0) {\n`;
        code += `        const fileName = parts[parts.length - 1];\n`;
        code += `        out.add(fileName);\n`;
        code += `        if (fileName.endsWith(".logic")) out.add(fileName.slice(0, -6));\n`;
        code += `    }\n`;
        code += `    return out;\n`;
        code += `};\n`;
        code += `const __logicPathMatches = (leftPath, rightPath) => {\n`;
        code += `    const left = __logicPathCandidates(leftPath);\n`;
        code += `    const right = __logicPathCandidates(rightPath);\n`;
        code += `    if (!left.size || !right.size) return false;\n`;
        code += `    for (const item of left) {\n`;
        code += `        if (right.has(item)) return true;\n`;
        code += `    }\n`;
        code += `    return false;\n`;
        code += `};\n`;
        code += `const __findTargetLogicScript = (targetObject, logicHint) => {\n`;
        code += `    if (!targetObject || !Array.isArray(targetObject.scripts)) return null;\n`;
        code += `    const logicScripts = targetObject.scripts.filter((scriptEntry) => {\n`;
        code += `        const path = String(scriptEntry && scriptEntry.path ? scriptEntry.path : "").trim().toLowerCase();\n`;
        code += `        return !!path && path.endsWith(".logic");\n`;
        code += `    });\n`;
        code += `    if (logicScripts.length === 0) return null;\n`;
        code += `    const safeHint = String(logicHint == null ? "" : logicHint).trim();\n`;
        code += `    if (!safeHint) return logicScripts[0];\n`;
        code += `    const exact = logicScripts.find((scriptEntry) => __logicPathMatches(scriptEntry.path, safeHint));\n`;
        code += `    if (exact) return exact;\n`;
        code += `    const lowerHint = safeHint.toLowerCase();\n`;
        code += `    const loose = logicScripts.find((scriptEntry) => {\n`;
        code += `        const scriptPath = String(scriptEntry && scriptEntry.path ? scriptEntry.path : "").trim().toLowerCase();\n`;
        code += `        return scriptPath.endsWith("/" + lowerHint) || scriptPath.endsWith(lowerHint);\n`;
        code += `    });\n`;
        code += `    return loose || logicScripts[0];\n`;
        code += `};\n`;
        code += `const __resolveStateDisplay = (states, activeStateId) => {\n`;
        code += `    const list = Array.isArray(states) ? states : [];\n`;
        code += `    const safeId = String(activeStateId == null ? "" : activeStateId).trim();\n`;
        code += `    if (!safeId) return "";\n`;
        code += `    const stateEntry = list.find((entry) => entry && String(entry.id == null ? "" : entry.id).trim() === safeId) || null;\n`;
        code += `    if (!stateEntry) return safeId;\n`;
        code += `    const safeName = String(stateEntry.name == null ? "" : stateEntry.name).trim();\n`;
        code += `    return safeName || safeId;\n`;
        code += `};\n`;

        // Declare and retrieve node data from the gameObject to ensure persistence across frames
        code += `if (!gameObject._EDGE_node_data) gameObject._EDGE_node_data = new Map();\n`;
        const nidMap = new Map();
        for (const [nodeId, node] of index.nodes) {
            const safeId = nodeId.replace(/-/g, '_');
            nidMap.set(nodeId, safeId);
            code += `let node_${safeId}_data = (() => {
                let d = gameObject._EDGE_node_data.get("${nodeId}");
                if (!d) { d = {}; gameObject._EDGE_node_data.set("${nodeId}", d); }
                return d;
            })();\n`;
        }
        code += `\n`;

        const visited = new Set();
        const nodeCode = (node) => {
            if (!node || visited.has(node.id)) return "";
            visited.add(node.id);

            let precode = "";
            let str = `// Node: ${node.title || node.type} (${node.id})\n`;
            const sourcePortMap = index.linksBySource.get(node.id);

            // Resolve inputs (simplistic for now)
            const getVal = (portId, component = null) => {
                const targetMap = index.linksByTarget.get(node.id);
                const link = targetMap ? targetMap.get(portId) : null;
                if (link) {
                    const sNode = index.nodes.get(link.sNode);
                    if (sNode) {
                        if (sNode.type === 'EDGE-get-object') {
                            const snid = link.sNode.replace(/-/g, '_');
                            const objectName = JSON.stringify((sNode.data && sNode.data.objName !== undefined) ? sNode.data.objName : '');
                            const nodeLabel = JSON.stringify(this._describeNode(sNode));
                            return `__resolveNamedObject(${objectName}, node_${snid}_data, ${nodeLabel})`;
                        }
                        if (sNode.type === 'EDGE-get-objects') {
                            return `((typeof engine.getAllGameObjects === "function") ? engine.getAllGameObjects() : (Array.isArray(engine.gameObjects) ? engine.gameObjects.slice() : []))`;
                        }

                        // Pure Data Node Handling (e.g. GET INPUT)
                        if (sNode.type === 'EDGE-key') {
                            const key = JSON.stringify((sNode.data && sNode.data.keyName !== undefined) ? sNode.data.keyName : 'Any');
                            const state = (sNode.data && sNode.data.state) ? String(sNode.data.state) : 'hold';
                            const level = !!(sNode.data && sNode.data.level === true);
                            const anyInput = !!(sNode.data && sNode.data.any === true);
                            const snid = link.sNode.replace(/-/g, '_');
                            const useAnyForButtons = anyInput && (state === 'pressed' || state === 'hold' || state === 'released');
                            const downExpr = useAnyForButtons
                                ? `input.anyDown()`
                                : `input.down(${key})`;

                            let codeSnippet = '0';
                            if (state === 'pressed') {
                                codeSnippet = `(() => {
                                    const isDown = ${downExpr};
                                    const __stateEntryCounter = Number((context.logicData && context.logicData.__stateEntryCounter) || 0);
                                    if (!${level}) {
                                        const __seen = Number(node_${snid}_data._entryCounterSeen);
                                        if (!Number.isFinite(__seen) || __seen !== __stateEntryCounter) {
                                            node_${snid}_data._entryCounterSeen = __stateEntryCounter;
                                            node_${snid}_data._wasDown = isDown;
                                            return 0;
                                        }
                                    } else {
                                        node_${snid}_data._entryCounterSeen = __stateEntryCounter;
                                    }
                                    const wasDown = !!node_${snid}_data._wasDown;
                                    node_${snid}_data._wasDown = isDown;
                                    const justPressed = ${useAnyForButtons
                                        ? '(input.anyPressed())'
                                        : '(isDown && !wasDown)'};
                                    return justPressed ? 1 : 0;
                                })()`;
                            } else if (state === 'released') {
                                codeSnippet = `(() => {
                                    const isDown = ${downExpr};
                                    const __stateEntryCounter = Number((context.logicData && context.logicData.__stateEntryCounter) || 0);
                                    if (!${level}) {
                                        const __seen = Number(node_${snid}_data._entryCounterSeen);
                                        if (!Number.isFinite(__seen) || __seen !== __stateEntryCounter) {
                                            node_${snid}_data._entryCounterSeen = __stateEntryCounter;
                                            node_${snid}_data._wasDown = isDown;
                                            return 0;
                                        }
                                    } else {
                                        node_${snid}_data._entryCounterSeen = __stateEntryCounter;
                                    }
                                    const wasDown = !!node_${snid}_data._wasDown;
                                    node_${snid}_data._wasDown = isDown;
                                    const justReleased = ${useAnyForButtons
                                        ? '(input.anyReleased())'
                                        : '(!isDown && wasDown)'};
                                    return justReleased ? 1 : 0;
                                })()`;
                            } else if (state === 'hold') codeSnippet = `((${downExpr}) ? 1 : 0)`;
                            else if (state === 'Axis') codeSnippet = `input.axis(${key})`;
                            else if (state === 'Axis2') codeSnippet = `input.axis2(${key})`;

                            return `(node_${snid}_data["output"] = ${codeSnippet})${component ? '["' + component + '"]' : ''}`;
                        }

                        // JIT data dependencies lazily
                        if (!visited.has(link.sNode)) {
                            precode += nodeCode(sNode);
                        }

                        return `node_${link.sNode.replace(/-/g, '_')}_data["${link.sPort}"]${component ? '["' + component + '"]' : ''}`;
                    }
                }
                const inlineVal = node.data ? node.data[portId] : undefined;
                if (inlineVal === undefined) return 0;
                if (typeof inlineVal === 'string') return JSON.stringify(inlineVal);
                if (typeof inlineVal === 'object') return component ? inlineVal[component] : JSON.stringify(inlineVal);
                return inlineVal;
            };

            const hasInputLink = (nodeRef, portId) => {
                if (!nodeRef || !portId) return false;
                const targetMap = index.linksByTarget.get(nodeRef.id);
                return !!(targetMap && targetMap.get(portId));
            };

            const hasExplicitTargetValue = (targetValue) => {
                if (targetValue === undefined || targetValue === null) return false;
                if (typeof targetValue === 'string') return targetValue.trim() !== '';
                if (Array.isArray(targetValue)) return targetValue.length > 0;
                if (typeof targetValue === 'object') {
                    if (!targetValue) return false;
                    if (targetValue.isBone || targetValue.isObject3D || typeof targetValue.getWorldPosition === 'function') return true;
                    if (targetValue.uuid) return true;
                    if (targetValue.name && typeof targetValue.name === 'string') return targetValue.name.trim() !== '';
                    if (targetValue.mesh || targetValue.body) return true;
                    return false;
                }
                return false;
            };

            const resolveTargetPolicy = (nodeRef, portId, fallbackToSelfWhenUnset = true) => {
                if (!fallbackToSelfWhenUnset) return false;
                const hasLink = hasInputLink(nodeRef, portId);
                const inlineVal = nodeRef && nodeRef.data ? nodeRef.data[portId] : undefined;
                const hasExplicit = hasExplicitTargetValue(inlineVal);
                return !hasLink && !hasExplicit;
            };

            if (node.type === 'EDGE-apply-movement') {
                const vx = getVal('vec3', 'x');
                const vy = getVal('vec3', 'y');
                const vz = getVal('vec3', 'z');
                const isLocal = getVal('isGlobal');
                const targetCode = getVal('targetName');
                const allowSelfFallback = resolveTargetPolicy(node, 'targetName', true);
                str += `
{
    const target = __resolveTargetWithCapability(${targetCode}, ${allowSelfFallback}, "transform");
    if (target) {
        if (Math.abs((${vx})) > 0.001 || Math.abs((${vz})) > 0.001) target._rotationLockYRequested = true;
        logic._objects.applyMovement(target, ${vx}, ${vy}, ${vz}, !${isLocal});
    }
}
`;
            }

            if (node.type === 'EDGE-set-velocity') {
                const vx = getVal('velocity', 'x');
                const vy = getVal('velocity', 'y');
                const vz = getVal('velocity', 'z');
                const isLocal = getVal('isLocal');
                const targetCode = getVal('targetName');
                const allowSelfFallback = resolveTargetPolicy(node, 'targetName', true);
                str += `
{
    const target = __resolveTargetWithCapability(${targetCode}, ${allowSelfFallback}, "body");
    if (target) logic._objects.setVelocity(target, ${vx}, ${vy}, ${vz}, !${isLocal});
}
`;
            }

            if (node.type === 'EDGE-set-collision-mask' || node.type === 'EDGE-set-collision-group') {
                const targetCode = getVal('target');
                const layerCode = getVal('layer');
                const enabledCode = getVal('enabled');
                const allowSelfFallback = resolveTargetPolicy(node, 'target', true);
                const method = node.type === 'EDGE-set-collision-mask' ? 'setCollisionMask' : 'setCollisionGroup';
                str += `
{
    const target = __resolveTargetWithCapability(${targetCode}, ${allowSelfFallback}, "mesh");
    if (target) logic._objects.${method}(target, ${layerCode}, ${enabledCode});
}
`;
            }

            if (node.type === 'EDGE-jump') {
                const targetCode = getVal('target');
                const forceCode = getVal('jumpForce');
                const maxJumpsCode = getVal('maxJumps');
                const allowSelfFallback = resolveTargetPolicy(node, 'target', true);

                str += `
{
    const target = __resolveTargetWithCapability(${targetCode}, ${allowSelfFallback}, "body");
    if (target) logic._objects.jump(target, ${forceCode}, ${maxJumpsCode});
}
`;
            }

            if (node.type === 'EDGE-set-angular-velocity') {
                const ax = getVal('velocity', 'x');
                const ay = getVal('velocity', 'y');
                const az = getVal('velocity', 'z');
                const isLocal = getVal('isLocal');
                const targetCode = getVal('targetName');
                const allowSelfFallback = resolveTargetPolicy(node, 'targetName', true);
                str += `
{
    const target = __resolveTargetWithCapability(${targetCode}, ${allowSelfFallback}, "body");
    if (target) logic._objects.setAngularVelocity(target, ${ax}, ${ay}, ${az}, !${isLocal});
}
`;
            }

            if (node.type === 'EDGE-apply-impulse') {
                const ix = getVal('impulse', 'x');
                const iy = getVal('impulse', 'y');
                const iz = getVal('impulse', 'z');
                const isLocal = getVal('isLocal');
                const targetCode = getVal('targetName');
                const allowSelfFallback = resolveTargetPolicy(node, 'targetName', true);
                str += `
// Apply Impulse JIT
{
    const target = __resolveTargetWithCapability(${targetCode}, ${allowSelfFallback}, "body");
    if (target) {
        let impX = parseFloat(${ix}) || 0;
        let impY = parseFloat(${iy}) || 0;
        let impZ = parseFloat(${iz}) || 0;
        if (${isLocal}) {
            const q = target.mesh ? target.mesh.quaternion : (target.quaternion || new THREE.Quaternion());
            const v = new THREE.Vector3(impX, impY, impZ).applyQuaternion(q);
            impX = v.x; impY = v.y; impZ = v.z;
        }
        logic._objects.applyImpulse(target, impX, impY, impZ);
    }
}
`;
            }

            if (node.type === 'EDGE-add-force') {
                const fx = getVal('force', 'x');
                const fy = getVal('force', 'y');
                const fz = getVal('force', 'z');
                const isLocal = getVal('isLocal');
                const targetCode = getVal('targetName');
                const allowSelfFallback = resolveTargetPolicy(node, 'targetName', true);
                str += `
{
    const target = __resolveTargetWithCapability(${targetCode}, ${allowSelfFallback}, "body");
    if (target) {
        let forceX = parseFloat(${fx}) || 0;
        let forceY = parseFloat(${fy}) || 0;
        let forceZ = parseFloat(${fz}) || 0;
        if (${isLocal}) {
            const q = target.mesh ? target.mesh.quaternion : (target.quaternion || new THREE.Quaternion());
            const v = new THREE.Vector3(forceX, forceY, forceZ).applyQuaternion(q);
            forceX = v.x; forceY = v.y; forceZ = v.z;
        }
        logic._objects.applyForce(target, forceX, forceY, forceZ);
    }
}
`;
            }

            if (node.type === 'EDGE-rotate') {
                const vx = getVal('vec3', 'x');
                const vy = getVal('vec3', 'y');
                const vz = getVal('vec3', 'z');
                const isLocal = getVal('isGlobal');
                const targetCode = getVal('targetName');
                const allowSelfFallback = resolveTargetPolicy(node, 'targetName', true);
                str += `
{
    const target = __resolveTargetWithCapability(${targetCode}, ${allowSelfFallback}, "transform");
    if (target) {
        target._rotationLockYRequested = true;
        logic._objects.rotate(target, ${vx}, ${vy}, ${vz}, !${isLocal});
    }
}
`;
            }

            if (node.type === 'EDGE-play-action') {
                const targetCode = getVal('targetName');
                const actionName = getVal('actionName');
                const speed = getVal('speed');
                const loop = getVal('loop');
                const blendIn = getVal('blendIn');
                const blendOut = getVal('blendOut');
                const influence = getVal('influence');
                const mode = getVal('mode');
                const interruptMode = getVal('interruptMode');
                const allowSelfFallback = resolveTargetPolicy(node, 'targetName', true);
                const nid = node.id.replace(/-/g, '_');
                str += `
{
    const playActionName = ${actionName};
    const target = __resolveTarget(${targetCode}, ${allowSelfFallback});
    const __playActionLoopRaw_${nid} = ${loop};
    const __playActionLoop_${nid} = (engine && engine.logicRunner && typeof engine.logicRunner._coerceLogicBooleanValue === 'function')
        ? engine.logicRunner._coerceLogicBooleanValue(__playActionLoopRaw_${nid})
        : !!__playActionLoopRaw_${nid};
    const __currentFrame_${nid} = Number(context && context.executionFrame) || 0;
    const __previousFrame_${nid} = Number(node_${nid}_data._EDGEPlayActionOneShotLastFrame) || 0;
    if (__currentFrame_${nid} > 0 && __previousFrame_${nid} > 0 && __currentFrame_${nid} > (__previousFrame_${nid} + 1)) {
        node_${nid}_data._EDGEPlayActionOneShotConsumed = false;
        node_${nid}_data._EDGEPlayActionOneShotKey = '';
    }
    if (__currentFrame_${nid} > 0) node_${nid}_data._EDGEPlayActionOneShotLastFrame = __currentFrame_${nid};
    let __shouldExecutePlayAction_${nid} = true;
    if (target) {
        const __targetKey_${nid} = target && target.uuid ? String(target.uuid) : '';
        const __actionKey_${nid} = String(playActionName == null ? '' : playActionName).trim().toLowerCase();
        const __latchKey_${nid} = __targetKey_${nid} + '::' + __actionKey_${nid} + '::' + (__playActionLoop_${nid} ? 'loop' : 'once');
        const __previousKey_${nid} = String(node_${nid}_data._EDGEPlayActionOneShotKey || '');
        if (__latchKey_${nid} !== __previousKey_${nid}) {
            node_${nid}_data._EDGEPlayActionOneShotKey = __latchKey_${nid};
            node_${nid}_data._EDGEPlayActionOneShotConsumed = false;
        }
        if (!__playActionLoop_${nid}) {
            if (node_${nid}_data._EDGEPlayActionOneShotConsumed) {
                __shouldExecutePlayAction_${nid} = false;
            } else {
                node_${nid}_data._EDGEPlayActionOneShotConsumed = true;
            }
        } else {
            node_${nid}_data._EDGEPlayActionOneShotConsumed = false;
        }
    }
    if (target && __shouldExecutePlayAction_${nid}) {
        if (!__playActionLoop_${nid}) {
            const __nextRunVersion_${nid} = (Number(node_${nid}_data._EDGEPlayActionRunVersion) || 0) + 1;
            node_${nid}_data._EDGEPlayActionRunVersion = __nextRunVersion_${nid};
            node_${nid}_data._EDGEPlayActionAwaitingStart = true;
            node_${nid}_data._EDGEPlayActionStartGuardInitialized = false;
            node_${nid}_data._EDGEPlayActionStartGuardNeedsDeparture = false;
            node_${nid}_data._EDGEPlayActionStartGuardBaselineFrame = NaN;
            node_${nid}_data._EDGEPlayActionStartGuardBaselineTime = NaN;
            const __finishedRunVersion_${nid} = Number(node_${nid}_data._EDGEPlayActionFinishedRunVersion) || 0;
            if (__finishedRunVersion_${nid} >= __nextRunVersion_${nid}) {
                node_${nid}_data._EDGEPlayActionFinishedRunVersion = __nextRunVersion_${nid} - 1;
            }
        }
        const speedValue = Number(${speed});
        const influenceValue = parseFloat(${influence});
        const modeValue = String(${mode} || '').trim().toLowerCase();
        const resolvedMode = modeValue === 'overlay'
            ? 'Overlay'
            : (modeValue === 'additive'
                ? 'Additive'
                : 'Replace');
        const interruptModeRaw = ${interruptMode};
        const interruptModeValue = (typeof interruptModeRaw === 'boolean')
            ? interruptModeRaw
            : (() => {
                const normalized = String(interruptModeRaw || '').trim().toLowerCase();
                return normalized === 'true' || normalized === '1' || normalized === 'instant';
            })();
        const resolvedInterruptMode = interruptModeValue ? 'Instant' : 'Smooth';
        target.playAction(playActionName, Number.isFinite(speedValue) ? speedValue : 1.0, __playActionLoop_${nid}, resolvedInterruptMode, parseFloat(${blendIn}) || 0.0, parseFloat(${blendOut}) || 0.0, Number.isFinite(influenceValue) ? influenceValue : 1.0, resolvedMode);
    }
    if (engine && engine.logicRunner && typeof engine.logicRunner._updatePlayActionNodeOutputs === 'function') {
        engine.logicRunner._updatePlayActionNodeOutputs({ data: node_${nid}_data }, target, playActionName, Number(context && context.executionSerial) || 0);
    } else {
        node_${nid}_data["currentFrame"] = 0;
        node_${nid}_data["finished"] = false;
    }
}
`;
            }

            if (node.type === 'EDGE-play-sound') {
                const hasSoundPath = hasInputLink(node, 'soundPath') || (
                    node.data &&
                    node.data.soundPath !== undefined &&
                    String(node.data.soundPath).trim() !== ''
                );
                if (hasSoundPath) {
                    const soundPath = getVal('soundPath');
                    const origin = getVal('origin');
                    const spatial = getVal('spatial');
                    const volume = getVal('volume');
                    const mode = getVal('mode');
                    const playbackRate = getVal('playbackRate');
                    const refDistance = getVal('refDistance');
                    const maxDistance = getVal('maxDistance');
                    const rolloffFactor = getVal('rolloffFactor');
                    const coneInner = getVal('coneInner');
                    const coneOuter = getVal('coneOuter');
                    const coneOuterGain = getVal('coneOuterGain');
                    const offsetX = getVal('offset', 'x');
                    const offsetY = getVal('offset', 'y');
                    const offsetZ = getVal('offset', 'z');
                    const allowSelfFallback = resolveTargetPolicy(node, 'origin', true);
                    str += `
{
    const soundPathValue = ${soundPath};
    const soundPathText = soundPathValue == null ? '' : String(soundPathValue).trim();
    if (soundPathText) {
        const originTarget = __resolveTarget(${origin}, ${allowSelfFallback});
        logic.playSound(
            soundPathText,
            ${mode},
            originTarget,
            !!${spatial},
            parseFloat(${volume}),
            parseFloat(${playbackRate}),
            parseFloat(${refDistance}),
            parseFloat(${maxDistance}),
            parseFloat(${rolloffFactor}),
            'inverse',
            parseFloat(${coneInner}),
            parseFloat(${coneOuter}),
            parseFloat(${coneOuterGain}),
            {
                x: parseFloat(${offsetX}) || 0,
                y: parseFloat(${offsetY}) || 0,
                z: parseFloat(${offsetZ}) || 0
            }
        );
    }
}
`;
                }
            }


            if (node.type === 'EDGE-add-objects') {
                const prefabPath = getVal('prefabPath');
                const atObject = getVal('atObject');
                const local = getVal('local');
                const offsetAdjust = getVal('offsetAdjust');
                const position = getVal('position');
                const lifeTime = getVal('lifeTime');
                const nid = node.id.replace(/-/g, '_');
                str += `
{
    const created_${nid} = engine.logicRunner.spawnPrefabFromLogic(${prefabPath}, ${atObject}, ${position}, ${offsetAdjust}, ${local}, ${lifeTime}, node_${nid}_data);
    node_${nid}_data["addedObject"] = created_${nid};
}
`;
            }
            if (node.type === 'EDGE-print') {
                const printInputCandidates = ['value', 'message', 'input'];
                const printTargetMap = index.linksByTarget.get(node.id);
                let linkedPortId = null;
                if (printTargetMap) {
                    linkedPortId = printInputCandidates.find((portId) => !!printTargetMap.get(portId)) || null;
                    if (!linkedPortId) {
                        linkedPortId = Array.from(printTargetMap.keys()).find((portId) => {
                            const normalized = String(portId || '').trim().toLowerCase();
                            if (!normalized) return false;
                            if (normalized.startsWith('exec')) return false;
                            return true;
                        }) || null;
                    }
                }

                let inlinePortId = null;
                if (node.data) {
                    inlinePortId = printInputCandidates.find((portId) => Object.prototype.hasOwnProperty.call(node.data, portId)) || null;
                }

                const selectedPortId = linkedPortId || inlinePortId;
                const val = selectedPortId ? getVal(selectedPortId) : JSON.stringify('');
                const nid = node.id.replace(/-/g, '_');
                str += `
                {
                    let v = ${val};
                    let display = (engine.logicRunner && typeof engine.logicRunner._formatLogicPrintValue === "function")
                        ? engine.logicRunner._formatLogicPrintValue(v)
                        : String(v);
                    
                    engine.print(\`\${self.name}: \${display}\`);
                    node_${nid}_data["output"] = v;
                }
                `;
            }

            if (node.type === 'EDGE-get-objects') {
                const nid = node.id.replace(/-/g, '_');
                str += `node_${nid}_data["output"] = (typeof engine.getAllGameObjects === "function") ? engine.getAllGameObjects() : (Array.isArray(engine.gameObjects) ? engine.gameObjects.slice() : []);\n`;
            }

            if (node.type === 'EDGE-check-tag') {
                const target = getVal('target');
                const tag = getVal('tag');
                const nid = node.id.replace(/-/g, '_');
                const allowSelfFallback = resolveTargetPolicy(node, 'target', true);
                str += `{
    const target_${nid} = __resolveTarget(${target}, ${allowSelfFallback});
    const rawTag_${nid} = ${tag};
    const tag_${nid} = String(rawTag_${nid} == null ? "" : rawTag_${nid}).trim().toLowerCase();
    const hasTag_${nid} = !!(
        target_${nid}
        && Array.isArray(target_${nid}.tags)
        && tag_${nid}
        && target_${nid}.tags.some((__t) => String(__t == null ? "" : __t).trim().toLowerCase() === tag_${nid})
    );
    node_${nid}_data["output"] = hasTag_${nid};
    node_${nid}_data["object"] = hasTag_${nid} ? target_${nid} : null;
}\n`;
            }

            if (node.type === 'EDGE-get-name') {
                const target = getVal('target');
                const nid = node.id.replace(/-/g, '_');
                const allowSelfFallback = resolveTargetPolicy(node, 'target', true);
                str += `{
    const target_${nid} = __resolveTarget(${target}, ${allowSelfFallback});
    node_${nid}_data["output"] = target_${nid} ? String(target_${nid}.name || "") : "";
}\n`;
            }

            if (node.type === 'EDGE-get-visibility') {
                const target = getVal('target');
                const nid = node.id.replace(/-/g, '_');
                const allowSelfFallback = resolveTargetPolicy(node, 'target', true);
                str += `{
    const target_${nid} = __resolveTarget(${target}, ${allowSelfFallback});
    node_${nid}_data["output"] = !!(target_${nid} && target_${nid}.mesh && target_${nid}.mesh.visible !== false && !(target_${nid}.runtimeInvisible === true || target_${nid}.invisible === true));
}\n`;
            }

            if (node.type === 'EDGE-get-child') {
                const target = getVal('target');
                const nid = node.id.replace(/-/g, '_');
                const allowSelfFallback = resolveTargetPolicy(node, 'target', true);
                str += `{
    const target_${nid} = __resolveTarget(${target}, ${allowSelfFallback});
    const children_${nid} = target_${nid} && Array.isArray(target_${nid}.children) ? target_${nid}.children : [];
    node_${nid}_data["output"] = children_${nid}.length > 0 ? children_${nid}[0] : null;
}\n`;
            }

            if (node.type === 'EDGE-get-child-list') {
                const target = getVal('target');
                const nid = node.id.replace(/-/g, '_');
                const allowSelfFallback = resolveTargetPolicy(node, 'target', true);
                str += `{
    const target_${nid} = __resolveTarget(${target}, ${allowSelfFallback});
    node_${nid}_data["output"] = target_${nid} && Array.isArray(target_${nid}.children) ? target_${nid}.children.slice() : [];
}\n`;
            }

            if (node.type === 'EDGE-get-angle-by') {
                const reference = getVal('reference');
                const target = getVal('target');
                const front = getVal('front');
                const up = getVal('up');
                const nid = node.id.replace(/-/g, '_');
                const allowReferenceFallback = resolveTargetPolicy(node, 'reference', true);
                const allowTargetFallback = resolveTargetPolicy(node, 'target', true);
                str += `{
    const reference_${nid} = __resolveTarget(${reference}, ${allowReferenceFallback});
    const target_${nid} = __resolveTarget(${target}, ${allowTargetFallback});
    let angle_${nid} = 0;
    if (reference_${nid} && target_${nid}) {
        const referenceMesh_${nid} = reference_${nid}.mesh || reference_${nid};
        const targetMesh_${nid} = target_${nid}.mesh || target_${nid};
        if (referenceMesh_${nid} && targetMesh_${nid} && typeof referenceMesh_${nid}.getWorldPosition === 'function' && typeof targetMesh_${nid}.getWorldPosition === 'function') {
            const refPos_${nid} = new THREE.Vector3();
            const targetPos_${nid} = new THREE.Vector3();
            referenceMesh_${nid}.getWorldPosition(refPos_${nid});
            targetMesh_${nid}.getWorldPosition(targetPos_${nid});
            const toTarget_${nid} = targetPos_${nid}.sub(refPos_${nid});
            const worldQuat_${nid} = new THREE.Quaternion();
            if (typeof referenceMesh_${nid}.getWorldQuaternion === 'function') referenceMesh_${nid}.getWorldQuaternion(worldQuat_${nid});
            const forward_${nid} = new THREE.Vector3(0, 0, -1);
            switch (${front}) {
                case "+X Axis": forward_${nid}.set(1, 0, 0); break;
                case "-X Axis": forward_${nid}.set(-1, 0, 0); break;
                case "+Y Axis": forward_${nid}.set(0, 1, 0); break;
                case "-Y Axis": forward_${nid}.set(0, -1, 0); break;
                case "+Z Axis": forward_${nid}.set(0, 0, 1); break;
                case "-Z Axis":
                default: forward_${nid}.set(0, 0, -1); break;
            }
            const up_${nid} = new THREE.Vector3(0, 1, 0);
            switch (${up}) {
                case "+X Axis": up_${nid}.set(1, 0, 0); break;
                case "-X Axis": up_${nid}.set(-1, 0, 0); break;
                case "+Y Axis": up_${nid}.set(0, 1, 0); break;
                case "-Y Axis": up_${nid}.set(0, -1, 0); break;
                case "+Z Axis": up_${nid}.set(0, 0, 1); break;
                case "-Z Axis": up_${nid}.set(0, 0, -1); break;
            }
            forward_${nid}.applyQuaternion(worldQuat_${nid});
            up_${nid}.applyQuaternion(worldQuat_${nid});
            const projectedForward_${nid} = forward_${nid}.clone().projectOnPlane(up_${nid});
            const projectedTarget_${nid} = toTarget_${nid}.clone().projectOnPlane(up_${nid});
            if (projectedForward_${nid}.lengthSq() > 1e-10 && projectedTarget_${nid}.lengthSq() > 1e-10) {
                projectedForward_${nid}.normalize();
                projectedTarget_${nid}.normalize();
                const right_${nid} = new THREE.Vector3().crossVectors(projectedForward_${nid}, up_${nid});
                if (right_${nid}.lengthSq() > 1e-10) {
                    right_${nid}.normalize();
                    const rad_${nid} = Math.atan2(projectedTarget_${nid}.dot(right_${nid}), projectedTarget_${nid}.dot(projectedForward_${nid}));
                    angle_${nid} = THREE.MathUtils.radToDeg(rad_${nid});
                    angle_${nid} %= 360;
                    if (angle_${nid} < 0) angle_${nid} += 360;
                }
            }
        }
    }
    node_${nid}_data["output"] = angle_${nid};
}\n`;
            }

            if (node.type === 'EDGE-compare') {
                const a = getVal('a');
                const op = getVal('op');
                const b = getVal('b');
                const minValue = getVal('minValue');
                const maxValue = getVal('maxValue');
                const nid = node.id.replace(/-/g, '_');
                str += `let cmp_${nid} = false;\n`;
                str += `const toCmpNum_${nid} = (value) => {\n`;
                str += `  if (typeof value === "number") return Number.isFinite(value) ? value : null;\n`;
                str += `  if (typeof value === "boolean") return value ? 1 : 0;\n`;
                str += `  if (typeof value === "string") {\n`;
                str += `    const trimmed = value.trim();\n`;
                str += `    if (!trimmed) return null;\n`;
                str += `    const parsed = Number(trimmed);\n`;
                str += `    return Number.isFinite(parsed) ? parsed : null;\n`;
                str += `  }\n`;
                str += `  return null;\n`;
                str += `};\n`;
                str += `const toCmpStr_${nid} = (value) => {\n`;
                str += `  if (value === undefined || value === null) return "";\n`;
                str += `  if (typeof value === "string") return value;\n`;
                str += `  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") return String(value);\n`;
                str += `  if (typeof value === "object") {\n`;
                str += `    if (typeof value.name === "string" && value.name.trim()) return value.name;\n`;
                str += `    if (typeof value.uuid === "string" && value.uuid.trim()) return value.uuid;\n`;
                str += `    if (typeof value.id === "string" && value.id.trim()) return value.id;\n`;
                str += `    if (typeof value.id === "number" && Number.isFinite(value.id)) return String(value.id);\n`;
                str += `    try {\n`;
                str += `      const json = JSON.stringify(value);\n`;
                str += `      if (typeof json === "string" && json.length) return json;\n`;
                str += `    } catch (_) {}\n`;
                str += `  }\n`;
                str += `  return String(value);\n`;
                str += `};\n`;
                str += `const aNum_${nid} = toCmpNum_${nid}(${a});\n`;
                str += `const bNum_${nid} = toCmpNum_${nid}(${b});\n`;
                str += `const aStr_${nid} = toCmpStr_${nid}(${a});\n`;
                str += `const bStr_${nid} = toCmpStr_${nid}(${b});\n`;
                str += `switch(${op}) {\n`;
                str += `  case "==": cmp_${nid} = (aNum_${nid} !== null && bNum_${nid} !== null) ? (aNum_${nid} === bNum_${nid}) : (aStr_${nid} === bStr_${nid}); break;\n`;
                str += `  case "!=": cmp_${nid} = (aNum_${nid} !== null && bNum_${nid} !== null) ? (aNum_${nid} !== bNum_${nid}) : (aStr_${nid} !== bStr_${nid}); break;\n`;
                str += `  case ">": cmp_${nid} = (aNum_${nid} !== null && bNum_${nid} !== null) ? (aNum_${nid} > bNum_${nid}) : (aStr_${nid} > bStr_${nid}); break;\n`;
                str += `  case "<": cmp_${nid} = (aNum_${nid} !== null && bNum_${nid} !== null) ? (aNum_${nid} < bNum_${nid}) : (aStr_${nid} < bStr_${nid}); break;\n`;
                str += `  case ">=": cmp_${nid} = (aNum_${nid} !== null && bNum_${nid} !== null) ? (aNum_${nid} >= bNum_${nid}) : (aStr_${nid} >= bStr_${nid}); break;\n`;
                str += `  case "<=": cmp_${nid} = (aNum_${nid} !== null && bNum_${nid} !== null) ? (aNum_${nid} <= bNum_${nid}) : (aStr_${nid} <= bStr_${nid}); break;\n`;
                str += `  case "interval": {\n`;
                str += `    const minNum_${nid} = toCmpNum_${nid}(${minValue});\n`;
                str += `    const maxNum_${nid} = toCmpNum_${nid}(${maxValue});\n`;
                str += `    if (aNum_${nid} !== null && minNum_${nid} !== null && maxNum_${nid} !== null) {\n`;
                str += `      const lower_${nid} = Math.min(minNum_${nid}, maxNum_${nid});\n`;
                str += `      const upper_${nid} = Math.max(minNum_${nid}, maxNum_${nid});\n`;
                str += `      cmp_${nid} = (aNum_${nid} >= lower_${nid} && aNum_${nid} <= upper_${nid});\n`;
                str += `    } else {\n`;
                str += `      cmp_${nid} = false;\n`;
                str += `    }\n`;
                str += `    break;\n`;
                str += `  }\n`;
                str += `}\n`;
                str += `node_${nid}_data["output"] = cmp_${nid};\n`;
            }

            if (node.type === 'EDGE-case') {
                const sourceValue = getVal('value');
                const nid = node.id.replace(/-/g, '_');
                const n = node.data ? (node.data._dynamicPortCount || 1) : 1;
                const targetMapForNode = index.linksByTarget.get(node.id);
                str += `let __caseMatched_${nid} = false;\n`;
                str += `const __caseSource_${nid} = ${sourceValue};\n`;
                str += `const __toCaseNum_${nid} = (value) => {\n`;
                str += `  if (typeof value === "number") return Number.isFinite(value) ? value : null;\n`;
                str += `  if (typeof value === "boolean") return value ? 1 : 0;\n`;
                str += `  if (typeof value === "string") {\n`;
                str += `    const trimmed = value.trim();\n`;
                str += `    if (!trimmed) return null;\n`;
                str += `    const parsed = Number(trimmed);\n`;
                str += `    return Number.isFinite(parsed) ? parsed : null;\n`;
                str += `  }\n`;
                str += `  return null;\n`;
                str += `};\n`;
                str += `const __toCaseStr_${nid} = (value) => {\n`;
                str += `  if (value === undefined || value === null) return "";\n`;
                str += `  if (typeof value === "string") return value;\n`;
                str += `  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") return String(value);\n`;
                str += `  if (typeof value === "object") {\n`;
                str += `    if (typeof value.name === "string" && value.name.trim()) return value.name;\n`;
                str += `    if (typeof value.uuid === "string" && value.uuid.trim()) return value.uuid;\n`;
                str += `    if (typeof value.id === "string" && value.id.trim()) return value.id;\n`;
                str += `    if (typeof value.id === "number" && Number.isFinite(value.id)) return String(value.id);\n`;
                str += `    try {\n`;
                str += `      const json = JSON.stringify(value);\n`;
                str += `      if (typeof json === "string" && json.length) return json;\n`;
                str += `    } catch (_) {}\n`;
                str += `  }\n`;
                str += `  return String(value);\n`;
                str += `};\n`;
                for (let i = 0; i < n; i++) {
                    const casePortId = `caseIn_${i}`;
                    const hasCaseLink = !!(targetMapForNode && targetMapForNode.get(casePortId));
                    const hasInlineCaseValue = !!(node.data && Object.prototype.hasOwnProperty.call(node.data, casePortId));
                    if (!hasCaseLink && !hasInlineCaseValue) {
                        str += `node_${nid}_data["dyn_${i}"] = false;\n`;
                        continue;
                    }
                    const caseValue = getVal(casePortId);
                    str += `const __caseValue_${nid}_${i} = ${caseValue};\n`;
                    str += `const __caseSourceNum_${nid}_${i} = __toCaseNum_${nid}(__caseSource_${nid});\n`;
                    str += `const __caseNum_${nid}_${i} = __toCaseNum_${nid}(__caseValue_${nid}_${i});\n`;
                    str += `const __caseMatch_${nid}_${i} = (__caseSourceNum_${nid}_${i} !== null && __caseNum_${nid}_${i} !== null)\n`;
                    str += `  ? (__caseSourceNum_${nid}_${i} === __caseNum_${nid}_${i})\n`;
                    str += `  : (__toCaseStr_${nid}(__caseSource_${nid}) === __toCaseStr_${nid}(__caseValue_${nid}_${i}));\n`;
                    str += `node_${nid}_data["dyn_${i}"] = __caseMatch_${nid}_${i};\n`;
                    str += `if (__caseMatch_${nid}_${i}) __caseMatched_${nid} = true;\n`;
                }
                str += `node_${nid}_data["default"] = !__caseMatched_${nid};\n`;
            }

            if (node.type === 'EDGE-branch') {
                const cond = getVal('condition');
                str += `if (${cond}) {\n`;
                const tMap = index.linksBySource.get(node.id);
                if (tMap) {
                    (tMap.get('true') || []).forEach(l => str += nodeCode(index.nodes.get(l.tNode)));
                }
                str += `} else {\n`;
                if (tMap) {
                    (tMap.get('false') || []).forEach(l => str += nodeCode(index.nodes.get(l.tNode)));
                }
                str += `}\n`;
            }

            if (node.type === 'EDGE-wait') {
                const timeStr = getVal('time');
                const repeatStr = getVal('repeat');
                const holdTriggerStr = getVal('holdTrigger');
                const onceStr = getVal('once');

                str += `
                    if (!self._EDGE_timers) self._EDGE_timers = new Map();
                    let timerData = self._EDGE_timers.get("${node.id}");
                    const activeState = (context && context.script && context.script.state) ? context.script.state.activeStateId : (self._logicStates ? self._logicStates.get(context.logicData) : null);
                    
                    if (!timerData || timerData.stateId !== activeState) {
                        timerData = { acc: 0, hasTriggered: false, holdRunning: false, holdTrigger: false, holdOutputPendingClear: false, stateId: activeState };
                        self._EDGE_timers.set("${node.id}", timerData);
                    }

                    let shouldTrigger = false;
                    let outputVal = false;
                    const timeMs = parseFloat(${timeStr}) || 0;
                    const holdTriggerEnabled = !!(${holdTriggerStr});

                    if (timerData.holdOutputPendingClear) {
                        outputVal = false;
                        timerData.holdOutputPendingClear = false;
                    }

                    if (holdTriggerEnabled) {
                        timerData.holdTrigger = true;
                        const onceLocked = (!!(${onceStr})) && !!timerData.hasTriggered;
                        if (!onceLocked && !timerData.holdRunning) {
                            timerData.acc = 0;
                            timerData.holdRunning = true;
                            if (!(${onceStr})) timerData.hasTriggered = false;
                        }
                    } else {
                        timerData.holdTrigger = false;
                        timerData.holdRunning = false;
                        const dt = (engine.time.deltaTime || 0) * 1000;
                        timerData.acc += dt;

                        if (timerData.acc >= timeMs) {
                            if (${repeatStr}) {
                                shouldTrigger = true;
                                outputVal = true;
                                timerData.acc -= timeMs;
                            } else if (${onceStr}) {
                                if (!timerData.hasTriggered) {
                                    shouldTrigger = true;
                                    outputVal = true;
                                    timerData.hasTriggered = true;
                                }
                            } else {
                                shouldTrigger = true;
                                outputVal = true;
                            }
                        }
                    }

                    node_${node.id.replace(/-/g, '_')}_data["output"] = outputVal;
                    if (shouldTrigger) {
                `;
                const sourcePortMap = index.linksBySource.get(node.id);
                if (sourcePortMap) {
                    const links = sourcePortMap.get('execOut') || [];
                    links.forEach(l => str += nodeCode(index.nodes.get(l.tNode)));
                }
                str += `}\n`;
            }

            if (node.type === 'EDGE-get-var' || node.type === 'EDGE-get-object-var') {
                const target = getVal('target');
                const varName = getVal('varName');
                const nid = node.id.replace(/-/g, '_');
                const allowSelfFallback = resolveTargetPolicy(node, 'target', true);
                str += `let target_${nid} = __resolveTarget(${target}, ${allowSelfFallback});\n`;
                str += `let val_${nid} = 0;\n`;
                str += `if (target_${nid} && target_${nid}.vars) {\n`;
                str += `  const v = target_${nid}.vars.find(vv => vv.name === ${varName});\n`;
                str += `  if (v) val_${nid} = v.value;\n`;
                str += `}\n`;
                str += `node_${nid}_data["value"] = val_${nid};\n`;
                str += `node_${nid}_data["output"] = val_${nid};\n`;
            }

            if (node.type === 'EDGE-get-global-var') {
                const varName = getVal('varName');
                const nid = node.id.replace(/-/g, '_');
                str += `let globalVars_${nid} = (engine && typeof engine._getCurrentGlobalLogicVariables === 'function') ? engine._getCurrentGlobalLogicVariables() : ((engine && engine.globalLogicHost && Array.isArray(engine.globalLogicHost.vars)) ? engine.globalLogicHost.vars : ((typeof window !== 'undefined' && window.gcData && Array.isArray(window.gcData.globalVars)) ? window.gcData.globalVars : []));\n`;
                str += `let globalVar_${nid} = Array.isArray(globalVars_${nid}) ? globalVars_${nid}.find(vv => vv && vv.name === ${varName}) : null;\n`;
                str += `let val_${nid} = globalVar_${nid} ? globalVar_${nid}.value : 0;\n`;
                str += `node_${nid}_data["value"] = val_${nid};\n`;
                str += `node_${nid}_data["output"] = val_${nid};\n`;
            }

            if (node.type === 'EDGE-get-state') {
                const target = getVal('target');
                const logicPath = getVal('logicPath');
                const nid = node.id.replace(/-/g, '_');
                const allowTargetFallback = resolveTargetPolicy(node, 'target', false);
                const hasTargetInputLink = this._hasInputLink(node, 'target', index);
                str += `{
    const __targetInput_${nid} = ${target};
    const __hasTargetIntent_${nid} = ${hasTargetInputLink}
        || __hasExplicitTargetValue(__targetInput_${nid});
    let __stateValue_${nid} = "";
    if (__hasTargetIntent_${nid}) {
        const __targetObject_${nid} = __resolveTarget(__targetInput_${nid}, ${allowTargetFallback});
        if (__targetObject_${nid}) {
            const __targetScript_${nid} = __findTargetLogicScript(__targetObject_${nid}, ${logicPath});
            const __targetLogicData_${nid} = (__targetScript_${nid} && __targetScript_${nid}.instance)
                ? __targetScript_${nid}.instance._json
                : null;
            const __states_${nid} = (__targetLogicData_${nid} && Array.isArray(__targetLogicData_${nid}.states))
                ? __targetLogicData_${nid}.states
                : [];
            const __activeStateId_${nid} = (__targetScript_${nid} && __targetScript_${nid}.state)
                ? __targetScript_${nid}.state.activeStateId
                : null;
            __stateValue_${nid} = __resolveStateDisplay(__states_${nid}, __activeStateId_${nid});
        }
    } else {
        const __localStates_${nid} = (context && context.logicData && Array.isArray(context.logicData.states))
            ? context.logicData.states
            : [];
        const __localStateId_${nid} = (context && context.script && context.script.state)
            ? context.script.state.activeStateId
            : ((gameObject && gameObject._logicStates) ? gameObject._logicStates.get(context && context.logicData ? context.logicData : null) : null);
        __stateValue_${nid} = __resolveStateDisplay(__localStates_${nid}, __localStateId_${nid});
    }
    node_${nid}_data["state"] = __stateValue_${nid};
    node_${nid}_data["output"] = __stateValue_${nid};
}
`;
            }

            if (node.type === 'EDGE-get-global-state') {
                const nid = node.id.replace(/-/g, '_');
                str += `{
    const __runtimeScript_${nid} = (engine && engine.globalLogicRuntime) ? engine.globalLogicRuntime : null;
    const __globalLogicData_${nid} = (__runtimeScript_${nid} && __runtimeScript_${nid}.instance)
        ? __runtimeScript_${nid}.instance._json
        : null;
    const __states_${nid} = (__globalLogicData_${nid} && Array.isArray(__globalLogicData_${nid}.states))
        ? __globalLogicData_${nid}.states
        : [];
    const __activeStateId_${nid} = (__runtimeScript_${nid} && __runtimeScript_${nid}.state)
        ? __runtimeScript_${nid}.state.activeStateId
        : null;
    const __stateValue_${nid} = __resolveStateDisplay(__states_${nid}, __activeStateId_${nid});
    node_${nid}_data["state"] = __stateValue_${nid};
    node_${nid}_data["output"] = __stateValue_${nid};
}
`;
            }

            if (node.type === 'EDGE-set-var' || node.type === 'EDGE-set-object-var') {
                const target = getVal('target');
                const varName = getVal('varName');
                const value = getVal('value');
                const operation = getVal('operation');
                const nid = node.id.replace(/-/g, '_');
                const allowSelfFallback = resolveTargetPolicy(node, 'target', true);
                const nodeLabel = JSON.stringify(this._describeNode(node));
                str += `let target_${nid} = __resolveTarget(${target}, ${allowSelfFallback});\n`;
                str += `if (target_${nid} && target_${nid}.vars) {\n`;
                str += `  const v = target_${nid}.vars.find(vv => vv.name === ${varName});\n`;
                str += `  if (v) {\n`;
                str += `    if (engine.logicRunner && typeof engine.logicRunner._applyLogicVariableOperation === "function") {\n`;
                str += `      engine.logicRunner._applyLogicVariableOperation(v, ${value}, ${operation}, { nodeLabel: ${nodeLabel}, objectName: target_${nid} && target_${nid}.name ? String(target_${nid}.name) : "" });\n`;
                str += `    } else {\n`;
                str += `      v.value = (engine.logicRunner && typeof engine.logicRunner._coerceLogicVariableValue === "function") ? engine.logicRunner._coerceLogicVariableValue(v.type, ${value}) : ${value};\n`;
                str += `    }\n`;
                str += `  }\n`;
                str += `}\n`;
            }

            if (node.type === 'EDGE-new-var') {
                const target = getVal('target');
                const varName = getVal('varName');
                const varType = getVal('varType');
                const value = getVal('value');
                const saveEnabled = getVal('saveEnabled');
                const nid = node.id.replace(/-/g, '_');
                const allowSelfFallback = resolveTargetPolicy(node, 'target', true);
                str += `let target_${nid} = __resolveTarget(${target}, ${allowSelfFallback});\n`;
                str += `const rawVarName_${nid} = ${varName};\n`;
                str += `const normalizedVarName_${nid} = rawVarName_${nid} == null ? "" : String(rawVarName_${nid}).trim();\n`;
                str += `const normalizedVarType_${nid} = (engine.logicRunner && typeof engine.logicRunner._normalizeLogicVariableTypeName === "function")\n`;
                str += `  ? engine.logicRunner._normalizeLogicVariableTypeName(${varType})\n`;
                str += `  : "Float";\n`;
                str += `const coercedVarValue_${nid} = (engine.logicRunner && typeof engine.logicRunner._coerceLogicVariableValue === "function")\n`;
                str += `  ? engine.logicRunner._coerceLogicVariableValue(normalizedVarType_${nid}, ${value})\n`;
                str += `  : ${value};\n`;
                str += `let createdVar_${nid} = false;\n`;
                str += `let resultVarValue_${nid} = 0;\n`;
                str += `if (target_${nid} && normalizedVarName_${nid}) {\n`;
                str += `  if (!Array.isArray(target_${nid}.vars)) target_${nid}.vars = [];\n`;
                str += `  let existingVar_${nid} = target_${nid}.vars.find(vv => vv && String(vv.name || "").trim() === normalizedVarName_${nid});\n`;
                str += `  if (!existingVar_${nid}) {\n`;
                str += `    existingVar_${nid} = {\n`;
                str += `      name: normalizedVarName_${nid},\n`;
                str += `      type: normalizedVarType_${nid},\n`;
                str += `      value: coercedVarValue_${nid},\n`;
                str += `      saveEnabled: !!${saveEnabled}\n`;
                str += `    };\n`;
                str += `    target_${nid}.vars.push(existingVar_${nid});\n`;
                str += `    createdVar_${nid} = true;\n`;
                str += `  }\n`;
                str += `  resultVarValue_${nid} = existingVar_${nid} ? existingVar_${nid}.value : 0;\n`;
                str += `}\n`;
                str += `node_${nid}_data["created"] = createdVar_${nid};\n`;
                str += `node_${nid}_data["result"] = resultVarValue_${nid};\n`;
            }

            if (node.type === 'EDGE-set-global-var') {
                const varName = getVal('varName');
                const value = getVal('value');
                const operation = getVal('operation');
                const nid = node.id.replace(/-/g, '_');
                const nodeLabel = JSON.stringify(this._describeNode(node));
                str += `let globalVars_${nid} = (engine && typeof engine._getCurrentGlobalLogicVariables === 'function') ? engine._getCurrentGlobalLogicVariables() : ((engine && engine.globalLogicHost && Array.isArray(engine.globalLogicHost.vars)) ? engine.globalLogicHost.vars : ((typeof window !== 'undefined' && window.gcData && Array.isArray(window.gcData.globalVars)) ? window.gcData.globalVars : []));\n`;
                str += `let globalVar_${nid} = Array.isArray(globalVars_${nid}) ? globalVars_${nid}.find(vv => vv && vv.name === ${varName}) : null;\n`;
                str += `if (globalVar_${nid}) {\n`;
                str += `  if (engine.logicRunner && typeof engine.logicRunner._applyLogicVariableOperation === "function") {\n`;
                str += `    engine.logicRunner._applyLogicVariableOperation(globalVar_${nid}, ${value}, ${operation}, { nodeLabel: ${nodeLabel} });\n`;
                str += `  } else {\n`;
                str += `    globalVar_${nid}.value = (engine.logicRunner && typeof engine.logicRunner._coerceLogicVariableValue === "function") ? engine.logicRunner._coerceLogicVariableValue(globalVar_${nid}.type, ${value}) : ${value};\n`;
                str += `  }\n`;
                str += `}\n`;
            }

            if (node.type === 'EDGE-type') {
                const value = getVal('value');
                const nid = node.id.replace(/-/g, '_');
                str += `{
    const typeValue_${nid} = ${value};
    node_${nid}_data["output"] = (engine.logicRunner && typeof engine.logicRunner._getLogicValueType === "function")
        ? engine.logicRunner._getLogicValueType(typeValue_${nid})
        : (typeValue_${nid} === null ? "null" : (Array.isArray(typeValue_${nid}) ? "array" : typeof typeValue_${nid}));
}\n`;
            }

            if (node.type === 'EDGE-to-float') {
                const value = getVal('value');
                const nid = node.id.replace(/-/g, '_');
                str += `{
    const rawFloat_${nid} = Number(${value});
    node_${nid}_data["output"] = Number.isFinite(rawFloat_${nid}) ? rawFloat_${nid} : 0;
}\n`;
            }

            if (node.type === 'EDGE-to-int') {
                const value = getVal('value');
                const nid = node.id.replace(/-/g, '_');
                str += `{
    const rawInt_${nid} = Number(${value});
    node_${nid}_data["output"] = Number.isFinite(rawInt_${nid}) ? Math.trunc(rawInt_${nid}) : 0;
}\n`;
            }

            if (node.type === 'EDGE-to-string') {
                const value = getVal('value');
                const nid = node.id.replace(/-/g, '_');
                str += `{
    const stringValue_${nid} = ${value};
    node_${nid}_data["output"] = stringValue_${nid} == null ? "" : String(stringValue_${nid});
}\n`;
            }

            if (node.type === 'EDGE-concat-text') {
                const n = node.data ? (node.data._dynamicPortCount || 2) : 2;
                const parts = [];
                for (let i = 0; i < n; i++) {
                    const value = getVal(`dyn_${i}`);
                    parts.push(`(() => {
        const concatPart = ${value};
        return concatPart == null ? "" : String(concatPart);
    })`);
                }
                const nid = node.id.replace(/-/g, '_');
                str += `node_${nid}_data["output"] = [${parts.join(', ')}].map((getConcatPart) => getConcatPart()).join("");\n`;
            }

            if (node.type === 'EDGE-run-logic') {
                const logicPath = getVal('logicPath');
                const target = getVal('target');
                const nid = node.id.replace(/-/g, '_');
                const allowSelfFallback = resolveTargetPolicy(node, 'target', true);
                str += `{
    const __runLogicTarget_${nid} = __resolveTarget(${target}, ${allowSelfFallback});
    const __runLogicSuccess_${nid} = !!(engine.logicRunner && typeof engine.logicRunner._runLogicAssetFromNode === "function" && engine.logicRunner._runLogicAssetFromNode({
        nodeId: ${JSON.stringify(node.id)},
        nodeData: node_${nid}_data,
        logicPath: ${logicPath},
        target: __runLogicTarget_${nid},
        context
    }));
    node_${nid}_data["success"] = __runLogicSuccess_${nid};
    node_${nid}_data["output"] = __runLogicSuccess_${nid};
}\n`;
            }

            if (node.type === 'EDGE-run-script') {
                const scriptPath = getVal('scriptPath');
                const methodName = getVal('methodName');
                const target = getVal('target');
                const nid = node.id.replace(/-/g, '_');
                const allowSelfFallback = resolveTargetPolicy(node, 'target', true);
                str += `{
    const __runScriptTarget_${nid} = __resolveTarget(${target}, ${allowSelfFallback});
    const __runScriptSuccess_${nid} = !!(engine.logicRunner && typeof engine.logicRunner._runScriptAssetFromNode === "function" && engine.logicRunner._runScriptAssetFromNode({
        nodeId: ${JSON.stringify(node.id)},
        nodeData: node_${nid}_data,
        scriptPath: ${scriptPath},
        methodName: ${methodName},
        target: __runScriptTarget_${nid},
        context
    }));
    node_${nid}_data["success"] = __runScriptSuccess_${nid};
    node_${nid}_data["output"] = __runScriptSuccess_${nid};
}\n`;
            }

            if (node.type === 'EDGE-const-float') {
                const value = getVal('value');
                const nid = node.id.replace(/-/g, '_');
                str += `{
    const rawFloat_${nid} = Number(${value});
    node_${nid}_data["output"] = Number.isFinite(rawFloat_${nid}) ? rawFloat_${nid} : 0;
}\n`;
            }

            if (node.type === 'EDGE-const-int') {
                const value = getVal('value');
                const nid = node.id.replace(/-/g, '_');
                str += `{
    const rawInt_${nid} = Number(${value});
    node_${nid}_data["output"] = Number.isFinite(rawInt_${nid}) ? Math.trunc(rawInt_${nid}) : 0;
}\n`;
            }

            if (node.type === 'EDGE-const-string') {
                const value = getVal('value');
                const nid = node.id.replace(/-/g, '_');
                str += `{
    const stringValue_${nid} = ${value};
    node_${nid}_data["output"] = stringValue_${nid} == null ? "" : String(stringValue_${nid});
}\n`;
            }

            if (node.type === 'EDGE-const-boolean') {
                const value = getVal('value');
                const nid = node.id.replace(/-/g, '_');
                str += `{
    const boolValue_${nid} = ${value};
    node_${nid}_data["output"] = (engine.logicRunner && typeof engine.logicRunner._coerceLogicVariableValue === "function")
        ? engine.logicRunner._coerceLogicVariableValue("Boolean", boolValue_${nid})
        : !!boolValue_${nid};
}\n`;
            }

            if (node.type === 'EDGE-const-vector3') {
                const x = getVal('value', 'x');
                const y = getVal('value', 'y');
                const z = getVal('value', 'z');
                const nid = node.id.replace(/-/g, '_');
                str += `node_${nid}_data["output"] = { x: Number(${x}) || 0, y: Number(${y}) || 0, z: Number(${z}) || 0 };\n`;
            }

            if (node.type === 'EDGE-const-vector2') {
                const x = getVal('value', 'x');
                const y = getVal('value', 'y');
                const nid = node.id.replace(/-/g, '_');
                str += `node_${nid}_data["output"] = { x: Number(${x}) || 0, y: Number(${y}) || 0 };\n`;
            }

            if (node.type === 'EDGE-motion-sensor') {
                const target = getVal('target');
                const axis = getVal('axis');
                const dirAny = getVal('dirAny');
                const dirPosX = getVal('dirPosX');
                const dirNegX = getVal('dirNegX');
                const dirPosY = getVal('dirPosY');
                const dirNegY = getVal('dirNegY');
                const dirPosZ = getVal('dirPosZ');
                const dirNegZ = getVal('dirNegZ');
                const threshold = getVal('threshold');
                const nid = node.id.replace(/-/g, '_');
                const allowSelfFallback = resolveTargetPolicy(node, 'target', true);

                str += `
                    let isMoving_${nid} = false;
                    let target_${nid} = __resolveTarget(${target}, ${allowSelfFallback});

                    if (target_${nid} && target_${nid}.body) {
                        const vel = target_${nid}.body.linvel();
                        const vx_${nid} = Number(vel && vel.x) || 0;
                        const vy_${nid} = Number(vel && vel.y) || 0;
                        const vz_${nid} = Number(vel && vel.z) || 0;

                        const axisLegacy_${nid} = String(${axis} || 'All axis');
                        const threshold_${nid} = Math.max(0, Number(${threshold}) || 0.1);
                        const __bool_${nid} = (value, fallback) => (value === undefined || value === null) ? !!fallback : !!value;

                        const dirAny_${nid} = __bool_${nid}(${dirAny}, axisLegacy_${nid} === 'All axis');
                        const dirPosX_${nid} = __bool_${nid}(${dirPosX}, axisLegacy_${nid} === '+X axis');
                        const dirNegX_${nid} = __bool_${nid}(${dirNegX}, axisLegacy_${nid} === '-X axis');
                        const dirPosY_${nid} = __bool_${nid}(${dirPosY}, axisLegacy_${nid} === '+Y axis');
                        const dirNegY_${nid} = __bool_${nid}(${dirNegY}, axisLegacy_${nid} === '-Y axis');
                        const dirPosZ_${nid} = __bool_${nid}(${dirPosZ}, axisLegacy_${nid} === '+Z axis');
                        const dirNegZ_${nid} = __bool_${nid}(${dirNegZ}, axisLegacy_${nid} === '-Z axis');

                        const selectedCount_${nid} =
                            (dirAny_${nid} ? 1 : 0) +
                            (dirPosX_${nid} ? 1 : 0) +
                            (dirNegX_${nid} ? 1 : 0) +
                            (dirPosY_${nid} ? 1 : 0) +
                            (dirNegY_${nid} ? 1 : 0) +
                            (dirPosZ_${nid} ? 1 : 0) +
                            (dirNegZ_${nid} ? 1 : 0);

                        const useAny_${nid} = dirAny_${nid} || selectedCount_${nid} === 0;
                        const speed_${nid} = Math.sqrt((vx_${nid} * vx_${nid}) + (vy_${nid} * vy_${nid}) + (vz_${nid} * vz_${nid}));

                        isMoving_${nid} =
                            (useAny_${nid} && speed_${nid} >= threshold_${nid}) ||
                            (dirPosX_${nid} && vx_${nid} >= threshold_${nid}) ||
                            (dirNegX_${nid} && vx_${nid} <= -threshold_${nid}) ||
                            (dirPosY_${nid} && vy_${nid} >= threshold_${nid}) ||
                            (dirNegY_${nid} && vy_${nid} <= -threshold_${nid}) ||
                            (dirPosZ_${nid} && vz_${nid} >= threshold_${nid}) ||
                            (dirNegZ_${nid} && vz_${nid} <= -threshold_${nid});
                    }
                    node_${nid}_data["moving"] = isMoving_${nid};
                `;
            }

            if (node.type === 'EDGE-is-moving') {
                const target = getVal('target');
                const nid = node.id.replace(/-/g, '_');
                const allowSelfFallback = resolveTargetPolicy(node, 'target', true);

                str += `
{
    const __targetMoving_${nid} = __resolveTarget(${target}, ${allowSelfFallback});
    let __isMoving_${nid} = false;

    if (__targetMoving_${nid}) {
        if (__targetMoving_${nid}.body && typeof __targetMoving_${nid}.body.linvel === 'function') {
            const __vel_${nid} = __targetMoving_${nid}.body.linvel();
            const __vx_${nid} = Number(__vel_${nid} && __vel_${nid}.x) || 0;
            const __vy_${nid} = Number(__vel_${nid} && __vel_${nid}.y) || 0;
            const __vz_${nid} = Number(__vel_${nid} && __vel_${nid}.z) || 0;
            const __speed_${nid} = Math.sqrt((__vx_${nid} * __vx_${nid}) + (__vy_${nid} * __vy_${nid}) + (__vz_${nid} * __vz_${nid}));
            __isMoving_${nid} = __speed_${nid} >= 0.01;
        } else {
            const __targetObject_${nid} = __targetMoving_${nid}.mesh || __targetMoving_${nid};
            if (__targetObject_${nid} && __targetObject_${nid}.getWorldPosition) {
                const __currentPos_${nid} = __targetObject_${nid}.getWorldPosition(new THREE.Vector3());
                const __prevPos_${nid} = node_${nid}_data.__isMovingPrevPos || null;
                node_${nid}_data.__isMovingPrevPos = {
                    x: Number(__currentPos_${nid}.x) || 0,
                    y: Number(__currentPos_${nid}.y) || 0,
                    z: Number(__currentPos_${nid}.z) || 0
                };

                if (__prevPos_${nid}) {
                    const __dx_${nid} = (Number(__currentPos_${nid}.x) || 0) - (Number(__prevPos_${nid}.x) || 0);
                    const __dy_${nid} = (Number(__currentPos_${nid}.y) || 0) - (Number(__prevPos_${nid}.y) || 0);
                    const __dz_${nid} = (Number(__currentPos_${nid}.z) || 0) - (Number(__prevPos_${nid}.z) || 0);
                    const __distance_${nid} = Math.sqrt((__dx_${nid} * __dx_${nid}) + (__dy_${nid} * __dy_${nid}) + (__dz_${nid} * __dz_${nid}));
                    const __dt_${nid} = (engine && engine.time && Number(engine.time.deltaTime) > 0)
                        ? Number(engine.time.deltaTime)
                        : (1 / 60);
                    __isMoving_${nid} = __distance_${nid} >= (0.01 * __dt_${nid});
                }
            }
        }
    } else {
        node_${nid}_data.__isMovingPrevPos = null;
    }

    node_${nid}_data["output"] = __isMoving_${nid};
}
`;
            }

        if (node.type === 'EDGE-set-state') {
                const state = getVal('state');
                const target = getVal('target');
                const logicPath = getVal('logicPath');
                const nid = node.id.replace(/-/g, '_');
                const allowTargetFallback = resolveTargetPolicy(node, 'target', false);
                const hasTargetInputLink = this._hasInputLink(node, 'target', index);
                str += `
{
    const __rawState_${nid} = ${state};
    const __targetState_${nid} = (__rawState_${nid} === undefined || __rawState_${nid} === null)
        ? ''
        : String(__rawState_${nid}).trim();
    const __stateKey_${nid} = __targetState_${nid}.toLowerCase();
    const __matchState_${nid} = (states, stateKey) => {
        if (!Array.isArray(states) || !stateKey) return null;
        return states.find((entry) => {
            if (!entry) return false;
            const name = entry.name == null ? '' : String(entry.name).trim().toLowerCase();
            const id = entry.id == null ? '' : String(entry.id).trim().toLowerCase();
            return (name && name === stateKey) || (id && id === stateKey);
        }) || null;
    };
    let __switched_${nid} = false;

    const __normalizeLogicPath_${nid} = (value) => String(value == null ? '' : value).trim().replace(/\\\\/g, '/');
    const __logicCandidates_${nid} = (value) => {
        const normalized = __normalizeLogicPath_${nid}(value).toLowerCase().replace(/\\/+$/, '');
        const out = new Set();
        if (!normalized) return out;
        out.add(normalized);
        out.add(normalized.replace(/^\\/+/, ''));
        const parts = normalized.split('/').filter(Boolean);
        if (parts.length > 0) {
            const fileName = parts[parts.length - 1];
            out.add(fileName);
            if (fileName.endsWith('.logic')) out.add(fileName.slice(0, -6));
        }
        return out;
    };
    const __logicPathMatches_${nid} = (leftPath, rightPath) => {
        const left = __logicCandidates_${nid}(leftPath);
        const right = __logicCandidates_${nid}(rightPath);
        if (!left.size || !right.size) return false;
        for (const item of left) {
            if (right.has(item)) return true;
        }
        return false;
    };
    const __findLogicScript_${nid} = (targetObject, logicHint) => {
        if (!targetObject || !Array.isArray(targetObject.scripts)) return null;
        const logicScripts = targetObject.scripts.filter((scriptEntry) => {
            const path = String(scriptEntry && scriptEntry.path ? scriptEntry.path : '').trim().toLowerCase();
            return !!path && path.endsWith('.logic');
        });
        if (logicScripts.length === 0) return null;
        const safeHint = String(logicHint == null ? '' : logicHint).trim();
        if (!safeHint) return logicScripts[0];
        const exact = logicScripts.find((scriptEntry) => __logicPathMatches_${nid}(scriptEntry.path, safeHint));
        if (exact) return exact;
        const lowerHint = safeHint.toLowerCase();
        const loose = logicScripts.find((scriptEntry) => {
            const scriptPath = String(scriptEntry && scriptEntry.path ? scriptEntry.path : '').trim().toLowerCase();
            return scriptPath.endsWith('/' + lowerHint) || scriptPath.endsWith(lowerHint);
        });
        return loose || logicScripts[0];
    };

    if (__stateKey_${nid}) {
        const __targetRef_${nid} = ${target};
        const __targetLogicHint_${nid} = ${logicPath};
        const __hasTargetIntent_${nid} = ${hasTargetInputLink}
            || __hasExplicitTargetValue(__targetRef_${nid});
        const __targetObject_${nid} = __resolveTarget(__targetRef_${nid}, ${allowTargetFallback});
        if (__targetObject_${nid}) {
            const __targetScript_${nid} = __findLogicScript_${nid}(__targetObject_${nid}, __targetLogicHint_${nid});
            const __targetLogicData_${nid} = (__targetScript_${nid} && __targetScript_${nid}.instance)
                ? __targetScript_${nid}.instance._json
                : null;
            const __targetStateObj_${nid} = __matchState_${nid}(__targetLogicData_${nid} && __targetLogicData_${nid}.states, __stateKey_${nid});
            if (__targetStateObj_${nid} && __targetScript_${nid}) {
                __setScriptActiveState(__targetScript_${nid}, __targetStateObj_${nid}.id, __targetObject_${nid});
                engine.logicRunner.execute(__targetObject_${nid}, __targetLogicData_${nid}, 'start', { script: __targetScript_${nid} });
                __switched_${nid} = true;
            }
        }

        if (!__switched_${nid} && !__hasTargetIntent_${nid}) {
            const __localStateObj_${nid} = __matchState_${nid}(context.logicData && context.logicData.states, __stateKey_${nid});
            if (__localStateObj_${nid}) {
                __setContextActiveState(__localStateObj_${nid}.id);
                engine.logicRunner.execute(gameObject, context.logicData, 'start', context);
            }
        }
    }
}
`;
            }

            if (node.type === 'EDGE-set-global-state') {
                const state = getVal('state');
                const nid = node.id.replace(/-/g, '_');
                str += `
{
    const __rawState_${nid} = ${state};
    const __targetState_${nid} = (__rawState_${nid} === undefined || __rawState_${nid} === null)
        ? ''
        : String(__rawState_${nid}).trim();
    const __stateKey_${nid} = __targetState_${nid}.toLowerCase();
    if (__stateKey_${nid}) {
        const __runtimeScript_${nid} = (engine && engine.globalLogicRuntime) ? engine.globalLogicRuntime : null;
        const __globalLogicData_${nid} = (__runtimeScript_${nid} && __runtimeScript_${nid}.instance)
            ? __runtimeScript_${nid}.instance._json
            : null;
        const __states_${nid} = (__globalLogicData_${nid} && Array.isArray(__globalLogicData_${nid}.states))
            ? __globalLogicData_${nid}.states
            : [];
        const __stateObj_${nid} = __states_${nid}.find((entry) => {
            if (!entry) return false;
            const name = entry.name == null ? '' : String(entry.name).trim().toLowerCase();
            const id = entry.id == null ? '' : String(entry.id).trim().toLowerCase();
            return (name && name === __stateKey_${nid}) || (id && id === __stateKey_${nid});
        }) || null;
        if (__runtimeScript_${nid} && __stateObj_${nid}) {
            __setScriptActiveState(
                __runtimeScript_${nid},
                __stateObj_${nid}.id,
                engine.globalLogicHost || null,
                { isGlobal: true }
            );
            if (engine.logicRunner && engine.globalLogicHost && __globalLogicData_${nid}) {
                engine.logicRunner.execute(engine.globalLogicHost, __globalLogicData_${nid}, 'start', { script: __runtimeScript_${nid} });
            }
        }
    }
}
`;
            }

            if (node.type === 'EDGE-raycast') {
                const target = getVal('target');
                const dx = getVal('direction', 'x');
                const dy = getVal('direction', 'y');
                const dz = getVal('direction', 'z');
                const dist = getVal('distance');
                const tag = getVal('tag');
                const shape = getVal('shape');
                const angle = getVal('angle');
                const showDebug = getVal('showDebug');
                const xRay = getVal('xRay');
                const nid = node.id.replace(/-/g, '_');
                const allowSelfFallback = resolveTargetPolicy(node, 'target', true);

                str += `
{
    let originObj = __resolveTarget(${target}, ${allowSelfFallback});
    let hit = false;
    let hitObject = null;
    let hitPoint = { x: 0, y: 0, z: 0 };
    if (originObj && originObj.mesh) {
        const startPos = new THREE.Vector3();
        originObj.mesh.getWorldPosition(startPos);
        const rawDir = new THREE.Vector3(parseFloat(${dx}) || 0, parseFloat(${dy}) || 0, parseFloat(${dz}) || 0);
        if (rawDir.lengthSq() < 0.00001) rawDir.set(0, 0, 1);
        const worldDir = rawDir.clone().applyQuaternion(originObj.mesh.quaternion).normalize();
        
        const distVal = parseFloat(${dist}) || 10;
        const tagVal = ${tag};
        const shapeVal = ${shape} || 'Line';
        const isXRay = !!${xRay};

        if (shapeVal === 'Line') {
            const endPos = startPos.clone().add(worldDir.clone().multiplyScalar(distVal));
            const ray = new RAPIER.Ray(startPos, worldDir);
            
            if (isXRay) {
                let bestDist = Infinity;
                engine.physicsWorld.intersectionsWithRay(ray, distVal, true, (hitInfo) => {
                    const collider = hitInfo.collider;
                    const body = collider.parent();
                    const hitGo = engine.gameObjects.find(go => go.body === body);
                    if (hitGo && hitGo !== originObj && (!tagVal || (hitGo.tags && hitGo.tags.includes(tagVal)))) {
                        if (hitInfo.toi < bestDist) {
                            bestDist = hitInfo.toi;
                            hit = true;
                            hitObject = hitGo;
                            const hPos = ray.pointAt(hitInfo.toi);
                            hitPoint = { x: hPos.x, y: hPos.y, z: hPos.z };
                        }
                    }
                    return true;
                });
            } else {
                const hitInfo = engine.physicsWorld.castRay(ray, distVal, true, null, null, null, originObj.body);
                if (hitInfo) {
                    const collider = hitInfo.collider;
                    const body = collider.parent();
                    const hitGo = engine.gameObjects.find(go => go.body === body);
                    if (hitGo && hitGo !== originObj && (!tagVal || (hitGo.tags && hitGo.tags.includes(tagVal)))) {
                        hit = true;
                        hitObject = hitGo;
                        const hPos = ray.pointAt(hitInfo.toi);
                        hitPoint = { x: hPos.x, y: hPos.y, z: hPos.z };
                    }
                }
            }
            if (${showDebug} && engine.debugDrawLine) engine.debugDrawLine(startPos.clone(), endPos.clone(), hit ? 0x00ff00 : 0xff0000);
        }
 else {
            const angleVal = parseFloat(${angle}) || 45;
            const sampleRays = [worldDir.clone()];
            if (shapeVal === 'Cone') {
                const angleRad = (angleVal * Math.PI) / 180;
                const axis = worldDir.clone();
                const tangent = (Math.abs(axis.y) > 0.9) ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
                tangent.cross(axis).normalize();
                const bitangent = axis.clone().cross(tangent).normalize();
                for (let i = 0; i < 4; i++) {
                    const theta = (i / 4) * Math.PI * 2;
                    const sDir = axis.clone()
                        .add(tangent.clone().multiplyScalar(Math.cos(theta) * Math.tan(angleRad)))
                        .add(bitangent.clone().multiplyScalar(Math.sin(theta) * Math.tan(angleRad)))
                        .normalize();
                    sampleRays.push(sDir);
                }
            } else if (shapeVal === 'Disk') {
                const forward = worldDir.clone(); forward.y = 0; forward.normalize();
                const angleRad = (angleVal * Math.PI) / 180;
                sampleRays.push(forward.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), angleRad));
                sampleRays.push(forward.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -angleRad));
            }

            for (const sDir of sampleRays) {
                const ray = new RAPIER.Ray(startPos, sDir);
                const hitInfo = engine.physicsWorld.castRay(ray, distVal, true, null, null, null, originObj.body);
                if (hitInfo) {
                    const collider = hitInfo.collider;
                    const body = collider.parent();
                    const hGo = engine.gameObjects.find(go => go.body === body);
                    if (hGo && hGo !== originObj && (!tagVal || (hGo.tags && hGo.tags.includes(tagVal)))) {
                        const hP = ray.pointAt(hitInfo.toi);
                        const d = startPos.distanceTo({ x: hP.x, y: hP.y, z: hP.z });
                        if (!hit || d < startPos.distanceTo(hitPoint)) {
                            hit = true; hitObject = hGo;
                            hitPoint = { x: hP.x, y: hP.y, z: hP.z };
                        }
                    }
                }
                if (hit && !isXRay) break;
            }

            if (!hit || isXRay) {
                const candidates = engine.gameObjects.filter(go => {
                    if (go === originObj) return false;
                    if (tagVal && !(go.tags && go.tags.includes(tagVal))) return false;
                    const goPos = new THREE.Vector3(); go.mesh.getWorldPosition(goPos);
                    const d = startPos.distanceTo(goPos);
                    if (d > distVal) return false;
                    const toObj = goPos.clone().sub(startPos).normalize();
                    if (shapeVal === 'Cone') {
                        return (worldDir.angleTo(toObj) * 180 / Math.PI) <= angleVal;
                    } else if (shapeVal === 'Disk') {
                        const flatStart = new THREE.Vector3(startPos.x, 0, startPos.z);
                        const flatGo = new THREE.Vector3(goPos.x, 0, goPos.z);
                        const flatWorldDir = new THREE.Vector3(worldDir.x, 0, worldDir.z).normalize();
                        const flatToObj = flatGo.clone().sub(flatStart).normalize();
                        return (flatWorldDir.angleTo(flatToObj) * 180 / Math.PI) <= angleVal && Math.abs(goPos.y - startPos.y) < 1.0;
                    }
                    return false;
                });

                candidates.sort((a,b) => {
                    const pa = new THREE.Vector3(); a.mesh.getWorldPosition(pa);
                    const pb = new THREE.Vector3(); b.mesh.getWorldPosition(pb);
                    return startPos.distanceTo(pa) - startPos.distanceTo(pb);
                });

                for (const cand of candidates) {
                    const tPos = new THREE.Vector3(); cand.mesh.getWorldPosition(tPos);
                    const d = startPos.distanceTo(tPos);
                    if (hit && d >= startPos.distanceTo(hitPoint)) continue;

                    const dirToCand = tPos.clone().sub(startPos).normalize();
                    const ray = new RAPIER.Ray(startPos, dirToCand);
                    const hitInfo = engine.physicsWorld.castRay(ray, d, true, null, null, null, originObj.body);

                    let isObstructed = false;
                    if (hitInfo && !isXRay) {
                        const collider = hitInfo.collider;
                        const body = collider.parent();
                        const hGo = engine.gameObjects.find(go => go.body === body);
                        if (hGo && hGo !== cand && hGo !== originObj) isObstructed = true;
                    }
                    if (!isObstructed) {
                        hit = true; hitObject = cand; hitPoint = {x:tPos.x, y:tPos.y, z:tPos.z};
                        if (!isXRay) break;
                    }
                }
            }
            if (${showDebug} && hit && engine.debugDrawLine) engine.debugDrawLine(startPos.clone(), new THREE.Vector3(hitPoint.x, hitPoint.y, hitPoint.z), 0x00ff00);
        }

        if (${showDebug} && engine.debugDrawLine) {
            const color = 0x555555;
            const segments = 12;

            if (shapeVal === 'Cone') {
                const angleRad = (angleVal * Math.PI) / 180;
                const axis = worldDir.clone();
                const tangent = (Math.abs(axis.y) > 0.9) ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0);
                tangent.cross(axis).normalize();
                const bitangent = axis.clone().cross(tangent).normalize();
                const radius = Math.tan(angleRad) * distVal;
                const points = [];

                for (let i = 0; i < segments; i++) {
                    const theta = (i / segments) * Math.PI * 2;
                    const p = startPos.clone()
                        .add(axis.clone().multiplyScalar(distVal))
                        .add(tangent.clone().multiplyScalar(Math.cos(theta) * radius))
                        .add(bitangent.clone().multiplyScalar(Math.sin(theta) * radius));
                    points.push(p);
                }
                for (let i = 0; i < segments; i++) {
                    const pCurrent = points[i];
                    const pNext = points[(i + 1) % segments];
                    engine.debugDrawLine(startPos.clone(), pCurrent, color);
                    engine.debugDrawLine(pCurrent, pNext, color);
                }
            } else if (shapeVal === 'Disk') {
                const forward = worldDir.clone(); forward.y = 0; forward.normalize();
                const right = new THREE.Vector3(0, 1, 0).cross(forward).normalize();
                const points = [];
                const isFullCircle = angleVal >= 180;
                const sweepAngle = isFullCircle ? 360 : angleVal * 2;
                const halfSweep = isFullCircle ? 180 : angleVal;

                for (let i = 0; i <= segments; i++) {
                    const theta = ((-halfSweep + (i / segments) * sweepAngle) * Math.PI) / 180;
                    const p = startPos.clone()
                        .add(forward.clone().multiplyScalar(Math.cos(theta) * distVal))
                        .add(right.clone().multiplyScalar(Math.sin(theta) * distVal));
                    points.push(p);
                }

                for (let i = 0; i < points.length - 1; i++) {
                    engine.debugDrawLine(points[i], points[i + 1], color);
                }
                if (!isFullCircle) {
                    engine.debugDrawLine(startPos.clone(), points[0], color);
                    engine.debugDrawLine(startPos.clone(), points[points.length - 1], color);
                }
            }
        }
    }
    node_${nid}_data["hit"] = (hit ? 1 : 0);
    node_${nid}_data["hitObject"] = hitObject;
    node_${nid}_data["hitPoint"] = hitPoint;
}
`;
            }

            if (node.type === 'EDGE-and') {
                const n = node.data ? (node.data._dynamicPortCount || 2) : 2;
                const parts = [];
                const targetMapForNode = index.linksByTarget.get(node.id);
                for (let i = 0; i < n; i++) {
                    const portId = `dyn_${i}`;
                    const hasDynamicLink = !!(targetMapForNode && targetMapForNode.get(portId));
                    const hasInlineValue = !!(node.data && Object.prototype.hasOwnProperty.call(node.data, portId));
                    if (!hasDynamicLink && !hasInlineValue) continue;
                    parts.push(`(Number(${getVal(`dyn_${i}`)}) !== 0)`);
                }
                str += `node_${node.id.replace(/-/g, '_')}_data["output"] = ${parts.length > 0 ? parts.join(' && ') : 'false'};\n`;
            }

            if (node.type === 'EDGE-or') {
                const n = node.data ? (node.data._dynamicPortCount || 2) : 2;
                const parts = [];
                const targetMapForNode = index.linksByTarget.get(node.id);
                for (let i = 0; i < n; i++) {
                    const portId = `dyn_${i}`;
                    const hasDynamicLink = !!(targetMapForNode && targetMapForNode.get(portId));
                    const hasInlineValue = !!(node.data && Object.prototype.hasOwnProperty.call(node.data, portId));
                    if (!hasDynamicLink && !hasInlineValue) continue;
                    parts.push(`(Number(${getVal(`dyn_${i}`)}) !== 0)`);
                }
                str += `node_${node.id.replace(/-/g, '_')}_data["output"] = ${parts.length > 0 ? parts.join(' || ') : 'false'};\n`;
            }

            if (node.type === 'EDGE-not') {
                const val = getVal('input');
                str += `node_${node.id.replace(/-/g, '_')}_data["output"] = !(Number(${val}) !== 0);\n`;
            }

            if (node.type === 'EDGE-add') {
                const n = node.data ? (node.data._dynamicPortCount || 2) : 2;
                const parts = [];
                for (let i = 0; i < n; i++) {
                    parts.push(`Number(${getVal(`dyn_${i}`)})`);
                }
                str += `node_${node.id.replace(/-/g, '_')}_data["output"] = ${parts.join(' + ')};\n`;
            }

            if (node.type === 'EDGE-sub') {
                str += `node_${node.id.replace(/-/g, '_')}_data["output"] = Number(${getVal('a')}) - Number(${getVal('b')});\n`;
            }

            if (node.type === 'EDGE-mul') {
                const n = node.data ? (node.data._dynamicPortCount || 2) : 2;
                const parts = [];
                const targetMapForNode = index.linksByTarget.get(node.id);
                for (let i = 0; i < n; i++) {
                    const portId = `dyn_${i}`;
                    const hasDynamicLink = !!(targetMapForNode && targetMapForNode.get(portId));
                    const hasInlineValue = !!(node.data && Object.prototype.hasOwnProperty.call(node.data, portId));
                    if (!hasDynamicLink && !hasInlineValue) continue;
                    parts.push(`Number(${getVal(`dyn_${i}`)})`);
                }
                str += `node_${node.id.replace(/-/g, '_')}_data["output"] = ${parts.length > 0 ? parts.join(' * ') : '1'};\n`;
            }

            if (node.type === 'EDGE-div') {
                str += `node_${node.id.replace(/-/g, '_')}_data["output"] = Number(${getVal('a')}) / Number(${getVal('b')});\n`;
            }

            if (node.type === 'EDGE-mod') {
                str += `node_${node.id.replace(/-/g, '_')}_data["output"] = Number(${getVal('a')}) % Number(${getVal('b')});\n`;
            }

            if (node.type === 'EDGE-is-ground') {
                const target = getVal('target');
                const distance = getVal('distance');
                const allowSelfFallback = resolveTargetPolicy(node, 'target', true);
                const hasDistanceInput = hasInputLink(node, 'distance') || !!(node.data && Object.prototype.hasOwnProperty.call(node.data, 'distance'));
                str += `
{
    const targetRef = __resolveTarget(${target}, ${allowSelfFallback});
    const groundDistance = ${hasDistanceInput}
        ? (() => {
            const parsedDistance = parseFloat(${distance});
            return Number.isFinite(parsedDistance) ? parsedDistance : 0.1;
        })()
        : 0.1;
    node_${node.id.replace(/-/g, '_')}_data["output"] = engine.logic ? engine.logic.isGrounded(targetRef, groundDistance) : false;
}
`;
            }

            if (node.type === 'EDGE-pow') {
                str += `node_${node.id.replace(/-/g, '_')}_data["output"] = Math.pow(Number(${getVal('a')}), Number(${getVal('b')}));\n`;
            }

            if (node.type === 'EDGE-abs') {
                str += `node_${node.id.replace(/-/g, '_')}_data["output"] = Math.abs(Number(${getVal('input')}));\n`;
            }

            if (node.type === 'EDGE-clamp') {
                str += `node_${node.id.replace(/-/g, '_')}_data["output"] = Math.max(Number(${getVal('min')}), Math.min(Number(${getVal('max')}), Number(${getVal('input')})));\n`;
            }

            if (node.type === 'EDGE-sin') {
                str += `node_${node.id.replace(/-/g, '_')}_data["output"] = Math.sin(Number(${getVal('input')}));\n`;
            }

            if (node.type === 'EDGE-cos') {
                str += `node_${node.id.replace(/-/g, '_')}_data["output"] = Math.cos(Number(${getVal('input')}));\n`;
            }

            if (node.type === 'EDGE-tan') {
                str += `node_${node.id.replace(/-/g, '_')}_data["output"] = Math.tan(Number(${getVal('input')}));\n`;
            }

            if (node.type === 'EDGE-separate-xyz') {
                str += `node_${node.id.replace(/-/g, '_')}_data["x"] = Number(${getVal('vector', 'x')}) || 0;\n`;
                str += `node_${node.id.replace(/-/g, '_')}_data["y"] = Number(${getVal('vector', 'y')}) || 0;\n`;
                str += `node_${node.id.replace(/-/g, '_')}_data["z"] = Number(${getVal('vector', 'z')}) || 0;\n`;
            }

            if (node.type === 'EDGE-combine-xyz') {
                str += `node_${node.id.replace(/-/g, '_')}_data["vector"] = { x: Number(${getVal('x')}) || 0, y: Number(${getVal('y')}) || 0, z: Number(${getVal('z')}) || 0 };\n`;
            }
            if (node.type === 'EDGE-3rd-person-camera') {
                const target = getVal('target');
                const player = getVal('player');
                const camOffsetH = getVal('camOffset', 'x');
                const camOffsetV = getVal('camOffset', 'y');
                const nid = node.id.replace(/-/g, '_');
                str += `
engine.logic.playerCamera(${target}, ${player}, {
    axisX: ${getVal('axisX')},
    axisY: ${getVal('axisY')},
    mode: ${getVal('mode')},
    lookAtPlayer: ${getVal('lookAtPlayer')},
    baseDist: ${getVal('baseDist')},
    smooth: ${getVal('smooth')},
    sensX: ${getVal('sensX')},
    sensY: ${getVal('sensY')},
    yOffset: ${getVal('yOffset')},
    camOffset: { x: ${camOffsetH}, y: ${camOffsetV} },
    invX: ${getVal('invX')},
    invY: ${getVal('invY')},
    colTag: ${getVal('colTag')},
    collisionDistance: ${getVal('collisionDistance')},
    controlId: "logic-node:${nid}"
});
`;
            }
            if (node.type === 'EDGE-character-controller') {
                const target = getVal('target');
                const hData = getVal('horizontal');
                const vData = getVal('vertical');
                const speed = getVal('moveSpeed');
                const relObj = getVal('relativeBy');
                const rootMotionBone = getVal('rootMotionBone');
                const fwdAxis = getVal('forwardAxis');
                const turnSpeed = getVal('turnSpeed');
                const allowTargetFallback = resolveTargetPolicy(node, 'target', true);
                const allowRelativeFallback = resolveTargetPolicy(node, 'relativeBy', false);

                str += `
// Character Controller JIT
let ctrlGo = __resolveTargetWithCapability(${target}, ${allowTargetFallback}, "character");

if (ctrlGo && ctrlGo.mesh && ctrlGo.body) {
    engine.logic?._character?.setRootMotionBone(ctrlGo, ${rootMotionBone});
    if (!ctrlGo._ctrlState) {
        ctrlGo._ctrlState = { jumpCount: 0, grounded: false, lastYPos: ctrlGo.mesh.position.y };
    }

    let hAx = ${hData};
    let vAx = ${vData};
    if (typeof hAx === 'string') hAx = engine.input.axis(hAx);
    if (typeof vAx === 'string') vAx = engine.input.axis(vAx);
    hAx = parseFloat(hAx) || 0;
    vAx = parseFloat(vAx) || 0;

    const dt = engine.time ? engine.time.deltaTime : 0.016;
    const moveVector = new THREE.Vector3();

    // 2D Movement Calculation (Proj)
    let relTo = __resolveTargetWithCapability(${relObj}, ${allowRelativeFallback}, "transform");
    const relObject3D = relTo ? (relTo.mesh || ((relTo.isObject3D || typeof relTo.getWorldPosition === "function") ? relTo : null)) : null;
    
    if (relObject3D && (Math.abs(hAx) > 0.001 || Math.abs(vAx) > 0.001)) {
        const camDir = new THREE.Vector3();
        relObject3D.getWorldDirection(camDir);
        camDir.negate();
        // NO NEGATE: Camera already points in the look direction (local -Z)
        const fwd2d = camDir.clone(); fwd2d.y = 0;
        if (fwd2d.lengthSq() < 0.001) {
            const upProj = new THREE.Vector3(0,1,0).applyQuaternion(relObject3D.quaternion);
            fwd2d.copy(upProj); fwd2d.y = 0;
        }
        fwd2d.normalize();
        const right2d = new THREE.Vector3().crossVectors(fwd2d, new THREE.Vector3(0, 1, 0)).normalize();

        moveVector.addScaledVector(fwd2d, vAx);
        moveVector.addScaledVector(right2d, hAx);
    } else if (Math.abs(hAx) > 0.001 || Math.abs(vAx) > 0.001) {
        // Global Space Base
        moveVector.set(hAx, 0, -vAx);
    }

    if (moveVector.lengthSq() > 1.0) moveVector.normalize();
    // Lock Y rotation only when actually moving
    if (moveVector.lengthSq() > 0.001) { ctrlGo._rotationLockYRequested = true; }

    const moveSpeedValue = parseFloat(${speed});
    const moveSpeed = Number.isFinite(moveSpeedValue) ? moveSpeedValue : 5.0;
    // KCC intent update
    if (!ctrlGo._kccDesiredVelocity) ctrlGo._kccDesiredVelocity = new THREE.Vector3();
    ctrlGo._kccDesiredVelocity.set(
        moveVector.x * moveSpeed,
        0,
        moveVector.z * moveSpeed
    );

    // Character Rotation Logic
    if (moveVector.x !== 0 || moveVector.z !== 0) {
        let fAxisVal = ${fwdAxis} || '+Z';
        let rotationOffset = 0;
        if (fAxisVal === '+Z') rotationOffset = 0;
        else if (fAxisVal === '-Z') rotationOffset = Math.PI;
        else if (fAxisVal === '+X') rotationOffset = -Math.PI / 2;
        else if (fAxisVal === '-X') rotationOffset = Math.PI / 2;

        const targetAngle = Math.atan2(moveVector.x, moveVector.z) - rotationOffset;
        
        ctrlGo.mesh.rotation.order = "YXZ";
        ctrlGo.mesh.rotation.x = 0;
        ctrlGo.mesh.rotation.z = 0;

        const tSpeed = parseFloat(${turnSpeed}) || 10.0;
        let curY_mesh = ctrlGo.mesh.rotation.y;
        let diff = targetAngle - curY_mesh;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        ctrlGo.mesh.rotation.y += diff * Math.min(1.0, tSpeed * dt);

        // Physics Sync (Rotation Only)
        if (ctrlGo.body) {
            const q = ctrlGo.mesh.quaternion;
            if (typeof ctrlGo.body.setNextKinematicRotation === 'function') {
                ctrlGo.body.setNextKinematicRotation({ x: q.x, y: q.y, z: q.z, w: q.w });
            } else {
                ctrlGo.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
            }
        }
    }
    ctrlGo._ctrlState.grounded = !!ctrlGo._kccGrounded;
    ctrlGo._ctrlState.lastYPos = ctrlGo.mesh.position.y;
}
`;
            }

            // Follow EXEC flow
            if (sourcePortMap) {
                if (node.type === 'EDGE-branch') {
                    const cond = getVal('condition');
                    str += `if (!!${cond}) {\n`;
                    const trueLinks = sourcePortMap.get('true') || [];
                    trueLinks.forEach(l => str += nodeCode(index.nodes.get(l.tNode)));
                    str += `} else {\n`;
                    const falseLinks = sourcePortMap.get('false') || [];
                    falseLinks.forEach(l => str += nodeCode(index.nodes.get(l.tNode)));
                    str += `}\n`;
                } else if (node.type === 'EDGE-sequence') {
                    const n = node.data ? (node.data._dynamicPortCount || 2) : 2;
                    for (let i = 0; i < n; i++) {
                        const links = sourcePortMap.get(`dyn_${i}`) || [];
                        links.forEach(l => str += nodeCode(index.nodes.get(l.tNode)));
                    }
                } else if (node.type === 'EDGE-for-each') {
                    const list = getVal('list');
                    const useRange = getVal('useRange');
                    const start = getVal('start');
                    const end = getVal('end');
                    const step = getVal('step');
                    const nid = node.id.replace(/-/g, '_');
                    const loopLinks = sourcePortMap.get('loop') || [];
                    const doneLinks = sourcePortMap.get('execOut') || sourcePortMap.get('completed') || [];
                    const loopBodyCode = loopLinks.map((l) => nodeCode(index.nodes.get(l.tNode))).join('');

                    str += `
{
    const __useRange_${nid} = !!${useRange};
    let __iter_${nid} = 0;
    if (__useRange_${nid}) {
        const __start_${nid} = parseFloat(${start}) || 0;
        const __end_${nid} = parseFloat(${end}) || 0;
        let __step_${nid} = parseFloat(${step});
        if (!Number.isFinite(__step_${nid}) || __step_${nid} === 0) __step_${nid} = 1;
        const __cond_${nid} = __step_${nid} > 0
            ? (v) => v < __end_${nid}
            : (v) => v > __end_${nid};
        for (let __value_${nid} = __start_${nid}; __cond_${nid}(__value_${nid}); __value_${nid} += __step_${nid}) {
            node_${nid}_data["index"] = __iter_${nid};
            node_${nid}_data["item"] = __value_${nid};
`;
                    str += loopBodyCode;
                    str += `
            __iter_${nid}++;
        }
    } else {
        const __src_${nid} = ${list};
        let __items_${nid} = [];
        if (Array.isArray(__src_${nid})) __items_${nid} = __src_${nid};
        else if (__src_${nid} && typeof __src_${nid} !== 'string' && typeof __src_${nid}[Symbol.iterator] === 'function') __items_${nid} = Array.from(__src_${nid});
        for (let __i_${nid} = 0; __i_${nid} < __items_${nid}.length; __i_${nid}++) {
            node_${nid}_data["index"] = __i_${nid};
            node_${nid}_data["item"] = __items_${nid}[__i_${nid}];
`;
                    str += loopBodyCode;
                    str += `
        }
    }
}
`;
                    doneLinks.forEach(l => str += nodeCode(index.nodes.get(l.tNode)));
                } else {
                    for (const [portId, links] of sourcePortMap) {
                        if (portId.startsWith('exec')) {
                            links.forEach(l => str += nodeCode(index.nodes.get(l.tNode)));
                        }
                    }
                }
            }

            return precode + str;
        };

        entryNodes.forEach(node => {
            code += nodeCode(node);
        });

        try {
            const compiledFn = new Function('engine', 'gameObject', 'context', code);
            if (!logicData[_jitCache]) logicData[_jitCache] = {};
            logicData[_jitCache][cacheKey] = compiledFn;
            // console.log(`[JIT] Compiled ${eventType} logic for ${gameObject.name}`);
            return compiledFn;
        } catch (e) {
            if (!logicData[_jitCache]) logicData[_jitCache] = {};
            logicData[_jitCache][cacheKey] = null;
            this._emitLogicDiagnostic('error', 'logic.jit.compilationFailed', {}, {
                details: `State: ${stateId} | Event: ${eventType}\n${this._stringifyDiagnosticValue(e)}`
            });
            console.log("Source code:", code);
            return null;
        }
    }

    _executeStateIndex(gameObject, logicData, eventType, context, stateId, options = {}) {
        const mainIndex = this._ensureIndex(logicData);
        const index = mainIndex.states.get(stateId);
        if (!index) return false;

        const executionSerial = Number(options.executionSerial) || 0;
        const executionFrame = Number(options.executionFrame) || 0;
        const suppressMissingEntryWarn = options.suppressMissingEntryWarn === true;

        this.context = {
            ...context,
            logicData,
            eventType,
            executionSerial,
            executionFrame,
            activeLogicStateId: stateId,
            isGlobalState: stateId === GLOBAL_STATE_ID
        };

        this._refreshGetObjectDiagnostics(
            index,
            this.context && this.context.script && this.context.script.path ? this.context.script.path : '',
            gameObject && gameObject.name ? gameObject.name : ''
        );

        if (eventType === 'start') {
            logicData.__stateEntryCounter = (Number(logicData.__stateEntryCounter) || 0) + 1;
            this._resetStateTimers(gameObject, logicData, stateId);
        }
        if (eventType === 'update') {
            this._processHeldWaitTimers(gameObject, logicData, index, stateId);
        }

        // Keep interpreter path when wire-trace debug is active so links can be highlighted precisely.
        const wireTraceEnabled = this._isLogicWireTraceEnabled();
        const compiled = wireTraceEnabled ? null : this.compile(logicData, eventType, stateId);
        if (compiled) {
            try {
                compiled(this.engine, gameObject, {
                    ...context,
                    logicData,
                    eventType,
                    executionSerial,
                    executionFrame,
                    activeLogicStateId: stateId,
                    isGlobalState: stateId === GLOBAL_STATE_ID
                });
                return true;
            } catch (e) {
                this._emitLogicDiagnostic('error', 'logic.jit.executionFailed', {}, {
                    details: `State: ${stateId} | Event: ${eventType}\n${this._stringifyDiagnosticValue(e)}`
                });
                // Continue to interpreter
            }
        }

        this.frameCounter++;

        // Find entry nodes for the given event type (O(1) lookup)
        let entryNodes = index.entryNodesByEvent.get(eventType) || [];
        if ((!entryNodes || entryNodes.length === 0) && index && index.nodes) {
            const expectedType = `EDGE-${String(eventType || '').trim()}`;
            entryNodes = Array.from(index.nodes.values()).filter((node) => {
                if (!node || !node.type) return false;
                const normalizedType = this._normalizeNodeTypePrefix(node.type);
                if (normalizedType !== node.type) node.type = normalizedType;
                return normalizedType === expectedType;
            });
            if (entryNodes.length > 0 && index.entryNodesByEvent && typeof index.entryNodesByEvent.set === 'function') {
                index.entryNodesByEvent.set(eventType, entryNodes);
            }
        }

        if (!suppressMissingEntryWarn && (!entryNodes || entryNodes.length === 0) && (eventType === 'start' || eventType === 'update')) {
            this._emitLogicDiagnostic('warn', 'logic.entryNode.missing', {
                eventType
            }, {
                nodeLabel: String(eventType)
            });
        }

        entryNodes.forEach(node => {
            this._executeNodeSafely(node, logicData, index);
        });

        if (eventType === 'update') {
            this._processRunningAnimationCurves(logicData, index);
        }

        return true;
    }

    execute(gameObject, logicData, eventType = 'update', context = null) {
        if (!gameObject || !logicData) return;

        let stateId;

        // 1. Check if we have a script context with persistent state
        if (context && context.script && context.script.state) {
            stateId = context.script.state.activeStateId;
        }

        // 2. Fallback to runtime-only state tracking
        if (!stateId) {
            if (!gameObject._logicStates) gameObject._logicStates = new Map();
            stateId = gameObject._logicStates.get(logicData);
        }

        // 3. Fallback to logic's default active state (or designated startup state)
        if (!stateId) {
            this._ensureIndex(logicData); // Ensure migration if needed
            stateId = logicData.startupStateId || (logicData.states[0] ? logicData.states[0].id : null);
        }

        // Ensure normal state is stored for consistency. The global Main state is intentionally separate.
        if (context && context.script && context.script.state) {
            context.script.state.activeStateId = stateId;
        } else {
            if (!gameObject._logicStates) gameObject._logicStates = new Map();
            gameObject._logicStates.set(logicData, stateId);
        }

        // Save current context for re-entrancy (e.g. state switch triggers another execute)
        const prevGo = this.gameObject;
        const prevCtx = this.context;
        this._logicExecutionSerial = (Number(this._logicExecutionSerial) || 0) + 1;
        const executionSerial = this._logicExecutionSerial;
        const rawExecutionFrame = Number(this.engine && this.engine._animationIntentFrame);
        let executionFrame = (Number.isFinite(rawExecutionFrame) && rawExecutionFrame > 0)
            ? Math.floor(rawExecutionFrame)
            : 0;
        if (executionFrame <= 0) {
            this._logicFrameSerialFallback = (Number(this._logicFrameSerialFallback) || 0) + 1;
            executionFrame = this._logicFrameSerialFallback;
        }
        this.gameObject = gameObject;

        this._executeStateIndex(gameObject, logicData, eventType, context, GLOBAL_STATE_ID, {
            executionSerial,
            executionFrame,
            suppressMissingEntryWarn: true
        });

        if (stateId && stateId !== GLOBAL_STATE_ID) {
            this._executeStateIndex(gameObject, logicData, eventType, context, stateId, {
                executionSerial,
                executionFrame
            });
        }

        // Restore context for re-entrancy
        this.gameObject = prevGo;
        this.context = prevCtx;
    }

    _hasInputLink(node, fieldId, index) {
        return this.targetResolver.hasInputLink(node, fieldId, index);
    }

    _hasExplicitTargetValue(targetValue) {
        return this.targetResolver.hasExplicitTargetValue(targetValue);
    }

    _resolveTargetFromInput(node, fieldId, targetValue, index, fallbackToSelfWhenUnset = true) {
        const result = this.targetResolver.resolveTargetFromInput(node, fieldId, targetValue, index, {
            fallbackToSelfWhenUnset: !!fallbackToSelfWhenUnset,
            fallbackTarget: this.gameObject,
            selfTarget: this.gameObject,
            selfToken: '[Self]',
            cameraToken: '@camera',
            cameraTargetFactory: () => ({ mesh: this.engine.camera })
        });
        const resolved = result.resolved;

        if (result.missing) {
            if (!node.data) node.data = {};
            if (!node.data._missingTargetWarnings || typeof node.data._missingTargetWarnings !== 'object') {
                node.data._missingTargetWarnings = {};
            }

            const hint = result.hint;

            if (node.data._missingTargetWarnings[fieldId] !== hint) {
                node.data._missingTargetWarnings[fieldId] = hint;
                this._emitLogicDiagnostic('warn', 'logic.target.unresolved', {
                    nodeLabel: this._describeNode(node),
                    targetHint: hint
                }, {
                    nodeLabel: this._describeNode(node)
                });
            }
        } else if (node && node.data && node.data._missingTargetWarnings) {
            node.data._missingTargetWarnings[fieldId] = '';
        }

        return resolved;
    }

    _resolveGuiWidgetRef(widgetRef, widgetIdRaw) {
        const guiManager = this.engine && this.engine.guiManager ? this.engine.guiManager : null;
        const resolveWidgetRecord = (guiManager && typeof guiManager.resolveWidgetRecord === 'function')
            ? ((ref) => guiManager.resolveWidgetRecord(ref))
            : null;
        return this.guiWidgets.resolveWidgetRef(widgetRef, widgetIdRaw, {
            context: this.context || null,
            resolveWidgetRecord
        });
    }

    _resolveGuiWidgetRefWithLegacy(node, logicData, index, widgetRef, widgetIdRaw, legacyIdRaw) {
        const guiManager = this.engine && this.engine.guiManager ? this.engine.guiManager : null;
        const resolveWidgetRecord = (guiManager && typeof guiManager.resolveWidgetRecord === 'function')
            ? ((ref) => guiManager.resolveWidgetRecord(ref))
            : null;
        return this.guiWidgets.resolveWidgetRefWithLegacy({
            node,
            logicData,
            index,
            widgetRef,
            widgetIdRaw,
            legacyIdRaw,
            context: this.context || null,
            resolveWidgetRecord,
            resolveData: (sourceNode, fieldId, sourceLogicData, component, sourceIndex) => this.resolveData(sourceNode, fieldId, sourceLogicData, component, sourceIndex)
        });
    }

    _executeGuiNode(node, logicData, index, skipFollow = false) {
        return this.guiNodeExecution.handleNode(node, {
            skipFollow: !!skipFollow,
            context: this.context || null,
            resolveData: (sourceNode, fieldId, component = null) => this.resolveData(sourceNode, fieldId, logicData, component, index),
            hasInputLink: (sourceNode, fieldId) => this._hasInputLink(sourceNode, fieldId, index),
            resolveWidgetRef: (widgetRef, widgetIdRaw, _sourceNode = null) => this._resolveGuiWidgetRef(widgetRef, widgetIdRaw),
            resolveWidgetRefWithLegacy: (sourceNode, widgetRef, widgetIdRaw, legacyIdRaw) => (
                this._resolveGuiWidgetRefWithLegacy(sourceNode, logicData, index, widgetRef, widgetIdRaw, legacyIdRaw)
            ),
            coerceLogicVariableValue: (type, value) => this._coerceLogicVariableValue(type, value),
            normalizeLogicVariableTypeName: (typeName) => this._normalizeLogicVariableTypeName(typeName),
            applyLogicVariableOperation: (variable, value, operation = 'Assign', options = {}) => (
                this._applyLogicVariableOperation(variable, value, operation, options)
            ),
            followExec: (portId = 'execOut') => this._followExec(node, portId, logicData, index)
        });
    }

    _executeInputNode(node, logicData, index, skipFollow = false) {
        return this.inputNodeExecution.handleNode(node, {
            skipFollow: !!skipFollow,
            three: THREE,
            resolveData: (sourceNode, fieldId, component = null) => this.resolveData(sourceNode, fieldId, logicData, component, index),
            resolveTargetFromInput: (sourceNode, fieldId, targetValue, fallbackToSelfWhenUnset = true) => (
                this._resolveTargetFromInput(sourceNode, fieldId, targetValue, index, fallbackToSelfWhenUnset)
            ),
            calculateKeyResult: (sourceNode) => this._calculateKeyResult(sourceNode, logicData, index),
            calculateMouseResult: (sourceNode) => this._calculateMouseResult(sourceNode, logicData, index),
            getScreenPositionForTarget: (target) => this._getScreenPositionForTarget(target),
            isTargetOnScreen: (target, checkType, mode) => this._isTargetOnScreen(target, checkType, mode),
            getDeltaTime: () => (this.engine && this.engine.time ? Number(this.engine.time.deltaTime) || 0 : 0),
            followExec: (portId = 'execOut') => this._followExec(node, portId, logicData, index)
        });
    }

    _executeEventNode(node, logicData, index, skipFollow = false) {
        return this.eventNodeExecution.handleNode(node, {
            skipFollow: !!skipFollow,
            gameObject: this.gameObject || null,
            context: this.context || null,
            resolveData: (sourceNode, fieldId, component = null) => this.resolveData(sourceNode, fieldId, logicData, component, index),
            resolveTargetFromInput: (sourceNode, fieldId, targetValue, fallbackToSelfWhenUnset = true) => (
                this._resolveTargetFromInput(sourceNode, fieldId, targetValue, index, fallbackToSelfWhenUnset)
            ),
            getActiveStateId: () => (
                (this.context && this.context.activeLogicStateId)
                    ? this.context.activeLogicStateId
                    : (
                (this.context && this.context.script && this.context.script.state)
                    ? this.context.script.state.activeStateId
                    : (this.gameObject && this.gameObject._logicStates ? this.gameObject._logicStates.get(logicData) : null)
                    )
            ),
            emitLogicDiagnostic: (level, id, params = {}, meta = {}) => this._emitLogicDiagnostic(level, id, params, meta),
            describeNode: (sourceNode) => this._describeNode(sourceNode),
            getWorldPositionVector: (target) => this._getWorldPositionVector(target),
            followExec: (portId = 'execOut') => this._followExec(node, portId, logicData, index)
        });
    }

    _executeFlowNode(node, logicData, index, skipFollow = false, triggeredPort = null) {
        return this.flowNodeExecution.handleNode(node, {
            skipFollow: !!skipFollow,
            triggeredPort,
            gameObject: this.gameObject || null,
            resolveData: (sourceNode, fieldId, component = null) => this.resolveData(sourceNode, fieldId, logicData, component, index),
            hasInputLink: (sourceNode, fieldId) => this._hasInputLink(sourceNode, fieldId, index),
            resolveTargetFromInput: (sourceNode, fieldId, targetValue, fallbackToSelfWhenUnset = true) => (
                this._resolveTargetFromInput(sourceNode, fieldId, targetValue, index, fallbackToSelfWhenUnset)
            ),
            getActiveStateId: () => (
                (this.context && this.context.activeLogicStateId)
                    ? this.context.activeLogicStateId
                    : (
                (this.context && this.context.script && this.context.script.state)
                    ? this.context.script.state.activeStateId
                    : (this.gameObject && this.gameObject._logicStates ? this.gameObject._logicStates.get(logicData) : null)
                    )
            ),
            getRuntimeFlowState: (sourceNode) => this._getRuntimeFlowState(sourceNode, logicData),
            getCurrentFrame: () => (
                Number(this.context && this.context.executionFrame) || this.frameCounter
            ),
            notifyVariableMutationForValue: (value, details = {}) => this._notifyVariableMutationForValue(value, details),
            runLogicAsset: (sourceNode, logicPath, target) => this._runLogicAssetFromNode({
                nodeId: sourceNode && sourceNode.id,
                nodeData: sourceNode && sourceNode.data,
                logicPath,
                target,
                context: this.context
            }),
            runScriptAsset: (sourceNode, scriptPath, methodName, target) => this._runScriptAssetFromNode({
                nodeId: sourceNode && sourceNode.id,
                nodeData: sourceNode && sourceNode.data,
                scriptPath,
                methodName,
                target,
                context: this.context
            }),
            followExec: (portId = 'execOut') => this._followExec(node, portId, logicData, index)
        });
    }

    _executeDataNode(node, logicData, index, skipFollow = false, triggeredPort = null) {
        return this.dataNodeExecution.handleNode(node, {
            skipFollow: !!skipFollow,
            triggeredPort,
            resolveData: (sourceNode, fieldId, component = null) => this.resolveData(sourceNode, fieldId, logicData, component, index),
            getDeltaTime: () => (this.engine && this.engine.time ? Number(this.engine.time.deltaTime) || 0 : 0),
            getElapsedTime: () => (this.engine && this.engine.time ? Number(this.engine.time.elapsedTime) || 0 : 0),
            getActiveStateId: () => (
                (this.context && this.context.activeLogicStateId)
                    ? this.context.activeLogicStateId
                    : (
                (this.context && this.context.script && this.context.script.state)
                    ? this.context.script.state.activeStateId
                    : (this.gameObject && this.gameObject._logicStates ? this.gameObject._logicStates.get(logicData) : null)
                    )
            ),
            getRuntimeNodeState: (sourceNode) => this._getRuntimeFlowState(sourceNode, logicData),
            getCurrentFrame: () => (
                Number(this.context && this.context.executionFrame) || this.frameCounter
            ),
            followExec: (portId = 'execOut') => this._followExec(node, portId, logicData, index),
            toComparableNumber: (value) => this._toComparableNumber(value),
            toComparableString: (value) => this._toComparableString(value),
            getLogicValueType: (value) => this._getLogicValueType(value),
            coerceLogicVariableValue: (type, value) => this._coerceLogicVariableValue(type, value),
            getTargetMap: (sourceNode) => (index && index.linksByTarget ? index.linksByTarget.get(sourceNode.id) : null)
        });
    }

    _executeObjectQueryNode(node, logicData, index) {
        return this.objectQueryNodeExecution.handleNode(node, {
            gameObject: this.gameObject || null,
            resolveData: (sourceNode, fieldId, component = null) => this.resolveData(sourceNode, fieldId, logicData, component, index),
            resolveTargetFromInput: (sourceNode, fieldId, targetValue, fallbackToSelfWhenUnset = true) => (
                this._resolveTargetFromInput(sourceNode, fieldId, targetValue, index, fallbackToSelfWhenUnset)
            ),
            getTargetObject3D: (target) => this._getTargetObject3D(target),
            getCurrentScenePathForLogic: () => this._getCurrentScenePathForLogic(),
            resolveAxisVector: (axisName, target) => this._resolveAxisVector(axisName, target),
            isGameObjectReferenceValid: (target) => this._isGameObjectReferenceValid(target),
            getWorldPositionVector: (target) => this._getWorldPositionVector(target),
            getDeltaTime: () => (this.engine && this.engine.time ? Number(this.engine.time.deltaTime) || 0 : 0),
            getGlobalVariableValue: (varName) => this._getGlobalVariableValue(varName),
            registerVariableValueOwner: (value, owner = {}) => this._registerVariableValueOwner(value, owner)
        });
    }

    _executeObjectStateNode(node, logicData, index) {
        return this.objectStateNodeExecution.handleNode(node, {
            resolveData: (sourceNode, fieldId, component = null) => this.resolveData(sourceNode, fieldId, logicData, component, index),
            resolveTargetFromInput: (sourceNode, fieldId, targetValue, fallbackToSelfWhenUnset = true) => (
                this._resolveTargetFromInput(sourceNode, fieldId, targetValue, index, fallbackToSelfWhenUnset)
            ),
            followExec: (portId = 'execOut') => this._followExec(node, portId, logicData, index),
            describeNode: (sourceNode) => this._describeNode(sourceNode),
            emitLogicDiagnostic: (level, id, params = {}, meta = {}) => this._emitLogicDiagnostic(level, id, params, meta),
            coerceLogicVariableValue: (type, value) => this._coerceLogicVariableValue(type, value),
            normalizeLogicVariableTypeName: (typeName) => this._normalizeLogicVariableTypeName(typeName),
            setGlobalVariableValue: (varName, value, operation = 'Assign', options = {}) => (
                this._setGlobalVariableValue(varName, value, operation, options)
            ),
            applyLogicVariableOperation: (variable, value, operation = 'Assign', options = {}) => (
                this._applyLogicVariableOperation(variable, value, operation, options)
            ),
            setSuspendState: (target, suspend) => this._setSuspendState(target, suspend),
            setGhostState: (target, ghost) => this._setGhostState(target, ghost),
            readValueFromTarget: (target, valueType) => this._readValueFromTarget(target, valueType),
            readAngleByTarget: (reference, target, frontAxis, upAxis) => this._readAngleByTarget(reference, target, frontAxis, upAxis),
            applySetValue: (target, valueType, value, influence) => this._applySetValue(target, valueType, value, influence)
        });
    }

    _executeLookAtNode(node, logicData, index) {
        return this.lookAtNodeExecution.handleNode(node, {
            three: THREE,
            resolveData: (sourceNode, fieldId, component = null) => this.resolveData(sourceNode, fieldId, logicData, component, index),
            resolveTargetFromInput: (sourceNode, fieldId, targetValue, fallbackToSelfWhenUnset = true) => (
                this._resolveTargetFromInput(sourceNode, fieldId, targetValue, index, fallbackToSelfWhenUnset)
            ),
            hasInputLink: (sourceNode, fieldId) => this._hasInputLink(sourceNode, fieldId, index),
            hasExplicitTargetValue: (value) => this._hasExplicitTargetValue(value),
            getTargetObject3D: (target) => this._getTargetObject3D(target),
            getWorldPositionVector: (target) => this._getWorldPositionVector(target),
            resolveAxisVector: (axisName, target) => this._resolveAxisVector(axisName, target),
            faceTarget2D: (target, focus, options = {}) => this._faceTarget2D(target, focus, options),
            emitLogicDiagnostic: (level, id, params = {}, meta = {}) => this._emitLogicDiagnostic(level, id, params, meta),
            describeNode: (sourceNode) => this._describeNode(sourceNode),
            followExec: (portId = 'execOut') => this._followExec(node, portId, logicData, index)
        });
    }

    _executeRuntimeInteractionNode(node, logicData, index) {
        return this.runtimeInteractionNodeExecution.handleNode(node, {
            gameObject: this.gameObject || null,
            context: this.context || null,
            resolveData: (sourceNode, fieldId, component = null) => this.resolveData(sourceNode, fieldId, logicData, component, index),
            resolveTargetFromInput: (sourceNode, fieldId, targetValue, fallbackToSelfWhenUnset = true) => (
                this._resolveTargetFromInput(sourceNode, fieldId, targetValue, index, fallbackToSelfWhenUnset)
            ),
            runReplaceMeshNode: (sourceNode, targetObject, srcModelRef, srcMeshName, targetModelRef, targetMeshName) => (
                this._runReplaceMeshNode(sourceNode, targetObject, srcModelRef, srcMeshName, targetModelRef, targetMeshName)
            ),
            getExecutionState: () => ({ gameObject: this.gameObject, context: this.context }),
            followExecWithExecutionState: (executionState, portId = 'execOut') => {
                const prevGo = this.gameObject;
                const prevCtx = this.context;
                this.gameObject = executionState ? executionState.gameObject : this.gameObject;
                this.context = executionState ? executionState.context : this.context;
                this._followExec(node, portId, logicData, index);
                this.gameObject = prevGo;
                this.context = prevCtx;
            },
            followExec: (portId = 'execOut') => this._followExec(node, portId, logicData, index),
            getWorldPositionVector: (target) => this._getWorldPositionVector(target),
            emitLogicDiagnostic: (level, id, params = {}, meta = {}) => this._emitLogicDiagnostic(level, id, params, meta),
            describeNode: (sourceNode) => this._describeNode(sourceNode)
        });
    }

    _executeMovementNode(node, logicData, index) {
        return this.movementNodeExecution.handleNode(node, {
            three: THREE,
            resolveData: (sourceNode, fieldId, component = null) => this.resolveData(sourceNode, fieldId, logicData, component, index),
            resolveTargetFromInput: (sourceNode, fieldId, targetValue, fallbackToSelfWhenUnset = true) => (
                this._resolveTargetFromInput(sourceNode, fieldId, targetValue, index, fallbackToSelfWhenUnset)
            ),
            getWorldPositionVector: (target) => this._getWorldPositionVector(target),
            setWorldPositionVector: (target, positionVector) => this._setWorldPositionVector(target, positionVector),
            getTargetMap: (sourceNode) => (index && index.linksByTarget ? index.linksByTarget.get(sourceNode.id) : null),
            followExec: (portId = 'execOut') => this._followExec(node, portId, logicData, index)
        });
    }

    _executeActionNode(node, logicData, index, skipFollow = false) {
        return this.actionNodeExecution.handleNode(node, {
            skipFollow: !!skipFollow,
            executionSerial: Number((this.context && this.context.executionSerial) || 0),
            executionFrame: Number((this.context && this.context.executionFrame) || 0),
            resolveData: (sourceNode, fieldId, component = null) => this.resolveData(sourceNode, fieldId, logicData, component, index),
            resolveTargetFromInput: (sourceNode, fieldId, targetValue, fallbackToSelfWhenUnset = true) => (
                this._resolveTargetFromInput(sourceNode, fieldId, targetValue, index, fallbackToSelfWhenUnset)
            ),
            updatePlayActionNodeOutputs: (sourceNode, target, actionName, serial = null) => this._updatePlayActionNodeOutputs(sourceNode, target, actionName, serial),
            emitLogicDiagnostic: (level, id, params = {}, meta = {}) => this._emitLogicDiagnostic(level, id, params, meta),
            describeNode: (sourceNode) => this._describeNode(sourceNode),
            followExec: (portId = 'execOut') => this._followExec(node, portId, logicData, index)
        });
    }

    _executeSpriteNode(node, logicData, index) {
        return this.spriteNodeExecution.handleNode(node, {
            resolveData: (sourceNode, fieldId) => this.resolveData(sourceNode, fieldId, logicData, null, index),
            resolveTargetFromInput: (sourceNode, fieldId, value, fallback = true) => (
                this._resolveTargetFromInput(sourceNode, fieldId, value, index, fallback)
            ),
            followExec: (portId = 'execOut') => this._followExec(node, portId, logicData, index)
        });
    }

    _executeAudioNode(node, logicData, index) {
        return this.audioNodeExecution.handleNode(node, {
            resolveData: (sourceNode, fieldId, component = null) => this.resolveData(sourceNode, fieldId, logicData, component, index),
            resolveTargetFromInput: (sourceNode, fieldId, targetValue, fallbackToSelfWhenUnset = true) => (
                this._resolveTargetFromInput(sourceNode, fieldId, targetValue, index, fallbackToSelfWhenUnset)
            ),
            hasInputLink: (sourceNode, fieldId) => this._hasInputLink(sourceNode, fieldId, index),
            emitLogicDiagnostic: (level, id, params = {}, meta = {}) => this._emitLogicDiagnostic(level, id, params, meta),
            describeNode: (sourceNode) => this._describeNode(sourceNode),
            followExec: (portId = 'execOut') => this._followExec(node, portId, logicData, index)
        });
    }

    _executeSystemControlNode(node, logicData, index) {
        return this.systemControlNodeExecution.handleNode(node, {
            resolveData: (sourceNode, fieldId, component = null) => this.resolveData(sourceNode, fieldId, logicData, component, index),
            resolveTargetFromInput: (sourceNode, fieldId, targetValue, fallbackToSelfWhenUnset = true) => (
                this._resolveTargetFromInput(sourceNode, fieldId, targetValue, index, fallbackToSelfWhenUnset)
            ),
            resolveScenePathForLogic: (scenePathInput) => this._resolveScenePathForLogic(scenePathInput),
            getCurrentScenePathForLogic: () => this._getCurrentScenePathForLogic(),
            loadSceneFromLogic: (resolvedScenePath) => this._loadSceneFromLogic(resolvedScenePath),
            getExecutionState: () => ({ gameObject: this.gameObject, context: this.context }),
            followExecWithExecutionState: (executionState, portId = 'execOut') => {
                const prevGo = this.gameObject;
                const prevCtx = this.context;
                this.gameObject = executionState ? executionState.gameObject : this.gameObject;
                this.context = executionState ? executionState.context : this.context;
                this._followExec(node, portId, logicData, index);
                this.gameObject = prevGo;
                this.context = prevCtx;
            },
            emitLogicDiagnostic: (level, id, params = {}, meta = {}) => this._emitLogicDiagnostic(level, id, params, meta),
            describeNode: (sourceNode) => this._describeNode(sourceNode),
            followExec: (portId = 'execOut') => this._followExec(node, portId, logicData, index)
        });
    }

    _executeControllerCameraNode(node, logicData, index) {
        return this.controllerCameraNodeExecution.handleNode(node, {
            three: THREE,
            resolveData: (sourceNode, fieldId, component = null) => this.resolveData(sourceNode, fieldId, logicData, component, index),
            resolveTargetFromInput: (sourceNode, fieldId, targetValue, fallbackToSelfWhenUnset = true) => (
                this._resolveTargetFromInput(sourceNode, fieldId, targetValue, index, fallbackToSelfWhenUnset)
            ),
            getTargetObject3D: (target) => this._getTargetObject3D(target),
            followExec: (portId = 'execOut') => this._followExec(node, portId, logicData, index)
        });
    }

    _executeCarNode(node, logicData, index) {
        if (node?.type !== 'EDGE-car') return { handled: false, stop: false };
        if (!this.carNodeExecution) this.carNodeExecution = new CarNodeExecutionService(this.engine);
        return this.carNodeExecution.handleNode(node, {
            resolveData: (sourceNode, fieldId) => this.resolveData(sourceNode, fieldId, logicData, null, index),
            resolveTargetFromInput: (sourceNode, fieldId, targetValue, fallbackToSelfWhenUnset = false) => (
                this._resolveTargetFromInput(sourceNode, fieldId, targetValue, index, fallbackToSelfWhenUnset)
            ),
            followExec: (portId = 'execOut') => this._followExec(node, portId, logicData, index)
        });
    }

    _executeTransform2DNode(node, logicData, index) {
        return this.transform2DNodeExecution.handleNode(node, {
            resolveData: (sourceNode, fieldId, component = null) => this.resolveData(sourceNode, fieldId, logicData, component, index),
            resolveTargetFromInput: (sourceNode, fieldId, targetValue, fallbackToSelfWhenUnset = true) => (
                this._resolveTargetFromInput(sourceNode, fieldId, targetValue, index, fallbackToSelfWhenUnset)
            ),
            hasInputLink: (sourceNode, fieldId) => this._hasInputLink(sourceNode, fieldId, index),
            hasExplicitTargetValue: (value) => this._hasExplicitTargetValue(value),
            composeAxisMaskedVector: (target, axisMode, vectorValue, singleValue, valueType) => (
                this._composeAxisMaskedVector(target, axisMode, vectorValue, singleValue, valueType)
            ),
            applySetValue: (target, valueType, value, influence) => this._applySetValue(target, valueType, value, influence),
            followExec: (portId = 'execOut') => this._followExec(node, portId, logicData, index)
        });
    }

    _executeSpawnStateNode(node, logicData, index) {
        return this.spawnStateNodeExecution.handleNode(node, {
            resolveData: (sourceNode, fieldId, component = null) => this.resolveData(sourceNode, fieldId, logicData, component, index),
            hasInputLink: (sourceNode, fieldId) => this._hasInputLink(sourceNode, fieldId, index),
            hasExplicitTargetValue: (value) => this._hasExplicitTargetValue(value),
            resolveTargetFromInput: (sourceNode, fieldId, targetValue, fallbackToSelfWhenUnset = true) => (
                this._resolveTargetFromInput(sourceNode, fieldId, targetValue, index, fallbackToSelfWhenUnset)
            ),
            spawnPrefabFromLogic: (prefabRef, atObjectInput, positionInput, offsetInput, localEnabled, lifeTimeMs, nodeDataRef) => (
                this.spawnPrefabFromLogic(prefabRef, atObjectInput, positionInput, offsetInput, localEnabled, lifeTimeMs, nodeDataRef)
            ),
            getLogicStates: () => (logicData && Array.isArray(logicData.states) ? logicData.states : []),
            getActiveStateId: () => (
                (this.context && this.context.activeLogicStateId)
                    ? this.context.activeLogicStateId
                    : (
                (this.context && this.context.script && this.context.script.state)
                    ? this.context.script.state.activeStateId
                    : (this.gameObject && this.gameObject._logicStates ? this.gameObject._logicStates.get(logicData) : null)
                    )
            ),
            setActiveStateId: (stateId) => {
                this._setActiveStateForContextLogic(logicData, stateId);
            },
            executeStartForState: () => this.execute(this.gameObject, logicData, 'start', this.context),
            executeStartForTargetLogic: (targetObject, targetLogicData, targetScript) => {
                if (!targetObject || !targetLogicData || !targetScript) return;
                this.execute(targetObject, targetLogicData, 'start', { script: targetScript });
            },
            setTargetLogicActiveStateId: (targetScript, stateId, targetObject = null) => (
                this._setRuntimeScriptActiveState(targetScript, stateId, {
                    object: targetObject || null,
                    objectName: targetObject && targetObject.name ? String(targetObject.name) : ''
                })
            ),
            getGlobalLogicStates: () => {
                const runtimeScript = this.engine && this.engine.globalLogicRuntime
                    ? this.engine.globalLogicRuntime
                    : null;
                const globalLogicData = runtimeScript && runtimeScript.instance
                    ? runtimeScript.instance._json
                    : null;
                return (globalLogicData && Array.isArray(globalLogicData.states)) ? globalLogicData.states : [];
            },
            getGlobalLogicActiveStateId: () => {
                const runtimeScript = this.engine && this.engine.globalLogicRuntime
                    ? this.engine.globalLogicRuntime
                    : null;
                return (runtimeScript && runtimeScript.state) ? runtimeScript.state.activeStateId : null;
            },
            setGlobalLogicActiveStateId: (stateId) => {
                const runtimeScript = this.engine && this.engine.globalLogicRuntime
                    ? this.engine.globalLogicRuntime
                    : null;
                if (!runtimeScript) return false;
                return this._setGlobalLogicActiveState(stateId);
            },
            executeStartForGlobalLogic: () => {
                const runtimeScript = this.engine && this.engine.globalLogicRuntime
                    ? this.engine.globalLogicRuntime
                    : null;
                const globalHost = this.engine && this.engine.globalLogicHost
                    ? this.engine.globalLogicHost
                    : null;
                const globalLogicData = runtimeScript && runtimeScript.instance
                    ? runtimeScript.instance._json
                    : null;
                if (!runtimeScript || !globalHost || !globalLogicData) return;
                this.execute(globalHost, globalLogicData, 'start', { script: runtimeScript });
            },
            followExec: (portId = 'execOut') => this._followExec(node, portId, logicData, index)
        });
    }

    _executeRaycastNode(node, logicData, index) {
        return this.raycastNodeExecution.handleNode(node, {
            three: THREE,
            rapier: (typeof RAPIER !== 'undefined') ? RAPIER : null,
            resolveData: (sourceNode, fieldId, component = null) => this.resolveData(sourceNode, fieldId, logicData, component, index),
            resolveTargetFromInput: (sourceNode, fieldId, targetValue, fallbackToSelfWhenUnset = true) => (
                this._resolveTargetFromInput(sourceNode, fieldId, targetValue, index, fallbackToSelfWhenUnset)
            ),
            followExec: (portId = 'execOut') => this._followExec(node, portId, logicData, index)
        });
    }

    _resolveComponentValue(value, component = null) {
        if (!component) return value;
        if (value === undefined || value === null) return 0;

        if (Array.isArray(value)) {
            const indexByComponent = { x: 0, y: 1, z: 2, w: 3 };
            const arrayIndex = indexByComponent[component];
            return arrayIndex !== undefined && value[arrayIndex] !== undefined ? value[arrayIndex] : 0;
        }

        if (typeof value === 'object') {
            if (value[component] !== undefined) return value[component];
            if (value.value && typeof value.value === 'object' && value.value[component] !== undefined) {
                return value.value[component];
            }
            return 0;
        }

        return value;
    }

    _emitResolveDataCycleDiagnostic(node, fieldId, component, logicData, resolveGuardSet) {
        if (!this._resolveDataCycleWarnByLogic) this._resolveDataCycleWarnByLogic = new WeakMap();
        let warnMap = this._resolveDataCycleWarnByLogic.get(logicData);
        if (!warnMap) {
            warnMap = new Map();
            this._resolveDataCycleWarnByLogic.set(logicData, warnMap);
        }

        const nodeId = node && node.id ? String(node.id) : '__unknown__';
        const safeFieldId = String(fieldId || '__unknown__');
        const safeComponent = component ? String(component) : '';
        const warnKey = `${nodeId}::${safeFieldId}::${safeComponent}`;
        const warnStamp = `${this.context && this.context.eventType ? String(this.context.eventType) : ''}:${Number(logicData && logicData.__stateEntryCounter) || 0}`;
        if (warnMap.get(warnKey) === warnStamp) return;
        warnMap.set(warnKey, warnStamp);

        let cyclePath = '';
        if (resolveGuardSet && typeof resolveGuardSet[Symbol.iterator] === 'function') {
            const segments = Array.from(resolveGuardSet).concat([warnKey]).slice(-12);
            cyclePath = segments.map((segment) => {
                const raw = String(segment || '');
                const parts = raw.split('::');
                const segNode = parts[0] || '__unknown__';
                const segField = parts[1] || '__unknown__';
                const segComponent = parts[2] || '';
                return segComponent ? `${segNode}.${segField}.${segComponent}` : `${segNode}.${segField}`;
            }).join(' -> ');
        }

        this._emitLogicDiagnostic('error', 'logic.dataResolution.cycle', {
            nodeLabel: this._describeNode(node),
            fieldId: safeFieldId
        }, {
            nodeLabel: this._describeNode(node),
            details: cyclePath ? `Cycle path: ${cyclePath}` : 'Cycle path unavailable.'
        });
    }

    resolveData(node, fieldId, logicData, component = null, index = null) {
        // index should be passed from execute (state-specific)
        if (!index) return 0;

        if (!this._resolveDataGuardByLogic) this._resolveDataGuardByLogic = new WeakMap();
        let resolveGuardSet = this._resolveDataGuardByLogic.get(logicData);
        if (!resolveGuardSet) {
            resolveGuardSet = new Set();
            this._resolveDataGuardByLogic.set(logicData, resolveGuardSet);
        }
        const resolveGuardKey = `${node && node.id ? node.id : '__unknown__'}::${String(fieldId)}::${component || ''}`;
        if (resolveGuardSet.has(resolveGuardKey)) {
            this._emitResolveDataCycleDiagnostic(node, fieldId, component, logicData, resolveGuardSet);
            const fallbackValue = node && node.data && node.data[fieldId] !== undefined ? node.data[fieldId] : 0;
            return this._resolveComponentValue(fallbackValue, component);
        }

        resolveGuardSet.add(resolveGuardKey);
        try {

            // 1. Check if there's an incoming link to this port (O(1))
            const targetMap = index.linksByTarget.get(node.id);
            const link = targetMap ? targetMap.get(fieldId) : null;

            let val;
            if (link) {
                this._emitLogicLinkTrace(link, 'data');
                const sNode = index.nodes.get(link.sNode);
                if (sNode) {
                    const sourcePortId = String(link.sPort || '').trim();
                    const sourceNodeStackPrefix = `${sNode.id}::`;
                    const sourceNodeIsResolving = !!(
                        resolveGuardSet
                        && typeof resolveGuardSet[Symbol.iterator] === 'function'
                        && Array.from(resolveGuardSet).some((entry) => String(entry || '').startsWith(sourceNodeStackPrefix))
                    );
                    // If the source node is a data node (Math, Logic, etc.), evaluate it now
                    const dataTypes = [
                        'EDGE-compare', 'EDGE-case', 'EDGE-and', 'EDGE-or', 'EDGE-not',
                        'EDGE-and-flow', 'EDGE-or-flow', 'EDGE-not-flow',
                        'EDGE-add', 'EDGE-sub', 'EDGE-mul', 'EDGE-div', 'EDGE-mod', 'EDGE-pow',
                        'EDGE-abs', 'EDGE-clamp', 'EDGE-sin', 'EDGE-cos', 'EDGE-tan',
                        'EDGE-separate-xyz', 'EDGE-combine-xyz',
                        'EDGE-type', 'EDGE-to-float', 'EDGE-to-int', 'EDGE-to-string', 'EDGE-concat-text', 'EDGE-const-float', 'EDGE-const-int', 'EDGE-const-string', 'EDGE-const-boolean', 'EDGE-const-vector3', 'EDGE-const-vector2',
                        'EDGE-key', 'EDGE-mouse', 'EDGE-mouse-look', 'EDGE-mouse-over', 'EDGE-motion-sensor', 'EDGE-is-ground', 'EDGE-is-moving', 'EDGE-get-gui-widget', 'EDGE-get-current-widget', 'EDGE-get-widget-var', 'EDGE-get-widget-parent', 'EDGE-get-widget-children', 'EDGE-get-widget-child-list', 'EDGE-get-widget-sibling-index', 'EDGE-get-widget-data', 'EDGE-get-widget-rect', 'EDGE-get-widget-screen-rect', 'EDGE-get-widget-scroll', 'EDGE-get-visible-child-range', 'EDGE-get-focused-widget', 'EDGE-get-focus-scope', 'EDGE-is-widget-focused', 'EDGE-get-focus-neighbor', 'EDGE-input-axis-2d', 'EDGE-get-input-context', 'EDGE-get-active-ui-context', 'EDGE-get-widget-text', 'EDGE-get-widget-value', 'EDGE-get-mouse-position', 'EDGE-get-screen-position', 'EDGE-on-screen',
                        'EDGE-get-objects', 'EDGE-get-object-by-tag', 'EDGE-get-objects-by-tag',
                        'EDGE-get-parent', 'EDGE-get-child', 'EDGE-get-child-at', 'EDGE-get-child-count', 'EDGE-get-child-list',
                        'EDGE-get-name', 'EDGE-get-visibility', 'EDGE-check-tag', 'EDGE-get-axis-vector', 'EDGE-get-bone',
                        'EDGE-get-value', 'EDGE-get-global-var', 'EDGE-get-state', 'EDGE-get-global-state', 'EDGE-get-color', 'EDGE-get-angle-by', 'EDGE-play-action', 'EDGE-get-current-action', 'EDGE-get-animator-state', 'EDGE-get-owner',
                        'EDGE-sprite-get-state', 'EDGE-sprite-get-layer-visible', 'EDGE-sprite-check-end',
                        'EDGE-gui-sprite',
                        'EDGE-gui-progress-bar',
                        'EDGE-gui-switch',
                        'EDGE-gui-slider',
                        'EDGE-gui-grid-layout',
                        'EDGE-gui-world-position',
                        'EDGE-animation-curve',
                        'EDGE-get-distance', 'EDGE-lerp-float', 'EDGE-lerp-vector',
                        'EDGE-random-int', 'EDGE-random-float', 'EDGE-normalize-vector',
                        'EDGE-vector-length', 'EDGE-dot-product', 'EDGE-get-active-camera',
                        'EDGE-array-length', 'EDGE-array-get', 'EDGE-array-get-safe', 'EDGE-array-contains', 'EDGE-array-index-of', 'EDGE-array-find-by-key',
                        'EDGE-array-slice', 'EDGE-array-concat', 'EDGE-array-filter', 'EDGE-array-map',
                        'EDGE-array-sort', 'EDGE-array-shuffle', 'EDGE-array-reverse', 'EDGE-array-unique',
                        'EDGE-dict-get', 'EDGE-dict-has-key', 'EDGE-dict-keys', 'EDGE-dict-values', 'EDGE-dict-length',
                        'EDGE-get-database',
                        'EDGE-get-time-scale', 'EDGE-is-valid', 'EDGE-reroute'
                    ];
                    if (dataTypes.includes(sNode.type) && !sourceNodeIsResolving) {
                        this.executeNode(sNode, logicData, index, true); // skipFollow = true
                    }

                    // Dynamic resolution for GetObject
                    if (sNode.type === 'EDGE-get-object') {
                        const name = sNode.data['objName'];
                        return this._resolveGetObjectNode(sNode, name);
                    }

                    if (sNode.type === 'EDGE-get-objects') {
                        return (this.engine && typeof this.engine.getAllGameObjects === 'function')
                            ? this.engine.getAllGameObjects()
                            : (Array.isArray(this.engine && this.engine.gameObjects) ? this.engine.gameObjects.slice() : []);
                    }

                    if (sNode.type === 'EDGE-get-var' || sNode.type === 'EDGE-get-object-var') {
                        const targetName = this.resolveData(sNode, 'target', logicData, null, index);
                        const varName = this.resolveData(sNode, 'varName', logicData, null, index);
                        let target = this._resolveTargetFromInput(sNode, 'target', targetName, index, true);
                        if (target && target.vars) {
                            const v = target.vars.find(vv => vv.name === varName);
                            return this._resolveComponentValue(v ? v.value : 0, component);
                        }
                        return 0;
                    }

                    if (sNode.type === 'EDGE-get-global-var') {
                        const varName = this.resolveData(sNode, 'varName', logicData, null, index);
                        return this._resolveComponentValue(this._getGlobalVariableValue(varName), component);
                    }

                    if (sourcePortId && sNode.data && sNode.data[sourcePortId] !== undefined) {
                        val = sNode.data[sourcePortId];
                    }

                    if (val === undefined && sNode.data && sNode.data.output !== undefined) {
                        val = sNode.data.output;
                    }

                    if (val === undefined && sNode.data && sNode.data.out !== undefined) {
                        val = sNode.data.out;
                    }

                    // Prevent recursive data re-entry from spiraling into noisy cycle diagnostics.
                    // If source node is already in the current resolve stack and no cached source value exists,
                    // gracefully fall back to 0 for this branch.
                    if (val === undefined && sourceNodeIsResolving) {
                        val = 0;
                    }
                }
            } else {
                // 2. Fallback to inline data
                if (node.data && node.data[fieldId] !== undefined) {
                    val = node.data[fieldId];
                }
            }

            if (val === undefined) return 0;
            return this._resolveComponentValue(val, component);
        } finally {
            resolveGuardSet.delete(resolveGuardKey);
        }
    }

    _calculateKeyResult(node, logicData, index) {
        const keyName = this.resolveData(node, 'keyName', logicData, null, index);
        const state = this.resolveData(node, 'state', logicData, null, index);
        const anyEnabled = !!this.resolveData(node, 'any', logicData, null, index);
        const levelEnabled = !!this.resolveData(node, 'level', logicData, null, index);
        const useAnyForButtons = anyEnabled && (state === 'pressed' || state === 'hold' || state === 'released');

        let triggered = false;
        let val = 0;

        const input = this.engine.input;
        if (input) {
            const isDown = useAnyForButtons
                ? input.anyDown()
                : input.down(keyName);
            const anyPressed = useAnyForButtons
                ? input.anyPressed()
                : false;
            const anyReleased = useAnyForButtons
                ? input.anyReleased()
                : false;
            if (!node.data) node.data = {};
            const stateEntryCounter = Number(logicData && logicData.__stateEntryCounter) || 0;
            const isEdgeState = state === 'pressed' || state === 'released';

            if (isEdgeState) {
                if (!levelEnabled) {
                    const seenEntry = Number(node.data._entryCounterSeen);
                    if (!Number.isFinite(seenEntry) || seenEntry !== stateEntryCounter) {
                        node.data._entryCounterSeen = stateEntryCounter;
                        node.data._wasDown = isDown;
                        node.data['output'] = 0;
                        return { val: 0, triggered: false };
                    }
                } else {
                    node.data._entryCounterSeen = stateEntryCounter;
                }
            }

            const wasDown = !!node.data._wasDown;
            node.data._wasDown = isDown;

            if (state === 'pressed') {
                triggered = useAnyForButtons ? anyPressed : (isDown && !wasDown);
                val = triggered ? 1 : 0;
            }
            else if (state === 'hold') {
                triggered = isDown;
                val = triggered ? 1 : 0;
            }
            else if (state === 'released') {
                triggered = useAnyForButtons ? anyReleased : (!isDown && wasDown);
                val = triggered ? 1 : 0;
            }
            else if (state === 'Axis') {
                val = input.axis(keyName);
                triggered = true;
            }
            else if (state === 'Axis2') {
                val = input.axis2(keyName);
                triggered = true;
            }
        }

        if (!node.data) node.data = {};
        node.data['output'] = val;

        return { val, triggered };
    }

    _getCanvasViewportSize() {
        const canvas = this.engine && this.engine.canvas ? this.engine.canvas : null;
        const rect = canvas && typeof canvas.getBoundingClientRect === 'function'
            ? canvas.getBoundingClientRect()
            : null;
        const width = Math.max(1, Number(rect && rect.width) || Number(canvas && canvas.clientWidth) || window.innerWidth || 1);
        const height = Math.max(1, Number(rect && rect.height) || Number(canvas && canvas.clientHeight) || window.innerHeight || 1);
        return { width, height };
    }

    _getCanvasNormalizedPointer() {
        const input = this.engine && this.engine.input ? this.engine.input : null;
        if (!input || !input.mouse) return null;
        const { width, height } = this._getCanvasViewportSize();
        const x = Number(input.mouse.x) || 0;
        const y = Number(input.mouse.y) || 0;
        return {
            x,
            y,
            nx: (x / width) * 2 - 1,
            ny: -(y / height) * 2 + 1
        };
    }

    _resolveHitGameObjectFromIntersection(object3D) {
        let cursor = object3D || null;
        while (cursor) {
            if (cursor.userData && cursor.userData.gameObject) return cursor.userData.gameObject;
            cursor = cursor.parent || null;
        }
        return null;
    }

    _matchesMouseFilter(target, filterType, filterValue) {
        const normalizedType = String(filterType || 'Any').trim().toLowerCase();
        const normalizedValue = String(filterValue == null ? '' : filterValue).trim().toLowerCase();
        if (!target) return false;
        if (normalizedType === 'name') {
            return !!normalizedValue && String(target.name || '').trim().toLowerCase() === normalizedValue;
        }
        if (normalizedType === 'tag') {
            return !!normalizedValue
                && Array.isArray(target.tags)
                && target.tags.some((tag) => String(tag || '').trim().toLowerCase() === normalizedValue);
        }
        return true;
    }

    _pickGameObjectAtPointer(filterType = 'Any', filterValue = '') {
        const pointer = this._getCanvasNormalizedPointer();
        const camera = this.engine && this.engine.camera ? this.engine.camera : null;
        const scene = this.engine && this.engine.scene ? this.engine.scene : null;
        if (!pointer || !camera || !scene || typeof THREE === 'undefined') return null;

        const raycaster = this._mouseRaycaster || (this._mouseRaycaster = new THREE.Raycaster());
        raycaster.setFromCamera({ x: pointer.nx, y: pointer.ny }, camera);

        const pickables = [];
        scene.traverse((node) => {
            if (!node || (!node.isMesh && !node.isSkinnedMesh && !node.isSprite)) return;
            if (node.visible === false) return;
            const gameObject = this._resolveHitGameObjectFromIntersection(node);
            if (!gameObject || gameObject.enabled === false || gameObject.runtimeInvisible === true || gameObject.invisible === true) return;
            pickables.push(node);
        });

        const intersections = raycaster.intersectObjects(pickables, true);
        for (const intersection of intersections) {
            const gameObject = this._resolveHitGameObjectFromIntersection(intersection.object);
            if (!this._matchesMouseFilter(gameObject, filterType, filterValue)) continue;
            return {
                object: gameObject,
                point: intersection.point || null,
                normal: intersection.face && intersection.face.normal
                    ? intersection.face.normal.clone().transformDirection(intersection.object.matrixWorld)
                    : null,
                distance: Number(intersection.distance) || 0,
                intersection
            };
        }
        return null;
    }

    _getScreenPositionForTarget(target) {
        const camera = this.engine && this.engine.camera ? this.engine.camera : null;
        if (!target || !camera || typeof THREE === 'undefined') return null;

        const targetObject3D = this._getTargetObject3D(target);
        if (!targetObject3D || typeof targetObject3D.getWorldPosition !== 'function') return null;

        const worldPosition = new THREE.Vector3();
        targetObject3D.getWorldPosition(worldPosition);
        const projected = worldPosition.clone().project(camera);
        const { width, height } = this._getCanvasViewportSize();

        return {
            x: (projected.x * 0.5 + 0.5) * width,
            y: (-projected.y * 0.5 + 0.5) * height,
            ndcX: projected.x,
            ndcY: projected.y,
            ndcZ: projected.z,
            inFront: projected.z >= -1 && projected.z <= 1
        };
    }

    _isTargetOnScreen(target, checkType = 'Point/Axis', mode = 'Visible Only') {
        const camera = this.engine && this.engine.camera ? this.engine.camera : null;
        if (!target || !camera || typeof THREE === 'undefined') return false;

        const normalizedCheck = String(checkType || 'Point/Axis').trim().toLowerCase();
        const normalizedMode = String(mode || 'Visible Only').trim().toLowerCase();
        const targetObject3D = this._getTargetObject3D(target);
        if (!targetObject3D) return false;

        camera.updateMatrixWorld(true);
        targetObject3D.updateMatrixWorld(true);

        let visible = false;
        const projectionMatrix = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        const frustum = this._logicFrustum || (this._logicFrustum = new THREE.Frustum());
        frustum.setFromProjectionMatrix(projectionMatrix);

        if (normalizedCheck === 'mesh') {
            const bounds = this._logicBox3 || (this._logicBox3 = new THREE.Box3());
            bounds.setFromObject(targetObject3D);
            visible = bounds.isEmpty() ? frustum.intersectsObject(targetObject3D) : frustum.intersectsBox(bounds);
        } else {
            const screenPosition = this._getScreenPositionForTarget(target);
            visible = !!(screenPosition
                && screenPosition.inFront
                && screenPosition.ndcX >= -1 && screenPosition.ndcX <= 1
                && screenPosition.ndcY >= -1 && screenPosition.ndcY <= 1);
        }

        if (!visible || normalizedMode === 'x-ray') return visible;

        const screenPosition = this._getScreenPositionForTarget(target);
        if (!screenPosition || !screenPosition.inFront) return false;

        const raycaster = this._visibilityRaycaster || (this._visibilityRaycaster = new THREE.Raycaster());
        raycaster.setFromCamera({
            x: screenPosition.ndcX,
            y: screenPosition.ndcY
        }, camera);

        const scene = this.engine && this.engine.scene ? this.engine.scene : null;
        if (!scene) return false;

        const pickables = [];
        scene.traverse((node) => {
            if (!node || (!node.isMesh && !node.isSkinnedMesh && !node.isSprite)) return;
            if (node.visible === false) return;
            const gameObject = this._resolveHitGameObjectFromIntersection(node);
            if (!gameObject || gameObject.enabled === false || gameObject.runtimeInvisible === true || gameObject.invisible === true) return;
            pickables.push(node);
        });

        const intersections = raycaster.intersectObjects(pickables, true);
        for (const intersection of intersections) {
            const hitObject = this._resolveHitGameObjectFromIntersection(intersection.object);
            if (!hitObject) continue;
            return hitObject === target;
        }

        return false;
    }

    _calculateMouseResult(node, logicData, index) {
        const nodeType = String(node && node.type ? node.type : '').trim();
        const forcedSensor = (
            nodeType === 'EDGE-mouse-look'
                ? 'Mouse Look'
                : (nodeType === 'EDGE-mouse-over' ? 'Mouse Over' : '')
        );
        const sensor = String(forcedSensor || this.resolveData(node, 'sensor', logicData, null, index) || 'Left Click').trim();
        const filterType = String(this.resolveData(node, 'filterType', logicData, null, index) || 'Any').trim();
        const filterValue = this.resolveData(node, 'filterValue', logicData, null, index);
        const input = this.engine && this.engine.input ? this.engine.input : null;
        const mouse = input && input.mouse ? input.mouse : null;

        let triggered = false;
        let value = 0;
        let x = Number(mouse && mouse.x) || 0;
        let y = Number(mouse && mouse.y) || 0;
        let any = false;
        let object = null;
        let point = { x: 0, y: 0, z: 0 };
        let normal = { x: 0, y: 0, z: 0 };
        let distance = 0;

        const needsPointerHit = sensor === 'Mouse Over'
            || sensor === 'Left Click'
            || sensor === 'Right Click'
            || sensor === 'Middle Button Click';
        const hoverHit = needsPointerHit
            ? this._pickGameObjectAtPointer(filterType, filterValue)
            : null;
        if (hoverHit) {
            object = hoverHit.object || null;
            if (hoverHit.point) {
                point = {
                    x: Number(hoverHit.point.x) || 0,
                    y: Number(hoverHit.point.y) || 0,
                    z: Number(hoverHit.point.z) || 0
                };
            }
            if (hoverHit.normal) {
                normal = {
                    x: Number(hoverHit.normal.x) || 0,
                    y: Number(hoverHit.normal.y) || 0,
                    z: Number(hoverHit.normal.z) || 0
                };
            }
            distance = Number(hoverHit.distance) || 0;
        }
        const requiresHitObject = String(filterType || 'Any').trim().toLowerCase() !== 'any';

        const moved = !!(mouse && ((Math.abs(Number(mouse.dx) || 0) > 0.0001) || (Math.abs(Number(mouse.dy) || 0) > 0.0001)));
        const anyActivity = !!(mouse && (
            moved
            || mouse.buttonsPressed.size > 0
            || mouse.buttonsReleased.size > 0
            || mouse.wheelUp
            || mouse.wheelDown
        ));

        if (!node.data) node.data = {};

        switch (sensor) {
            case 'Mouse Look':
                triggered = !!(mouse && mouse.locked && moved);
                x = Number(mouse && mouse.dx) || 0;
                y = Number(mouse && mouse.dy) || 0;
                any = triggered;
                break;
            case 'Mouse Over':
                triggered = !!object;
                break;
            case 'Left Click':
                triggered = !!(mouse && mouse.buttonsPressed.has(0) && object);
                break;
            case 'Right Click':
                triggered = !!(mouse && mouse.buttonsPressed.has(2) && object);
                break;
            case 'Middle Button Click':
                triggered = !!(mouse && mouse.buttonsPressed.has(1) && object);
                break;
            case 'Wheel Up':
                triggered = !!(mouse && mouse.wheelUp);
                value = triggered ? 1 : 0;
                break;
            case 'Wheel Down':
                triggered = !!(mouse && mouse.wheelDown);
                value = triggered ? -1 : 0;
                break;
            case 'Mouse Movement':
                triggered = moved;
                x = Number(mouse && mouse.dx) || 0;
                y = Number(mouse && mouse.dy) || 0;
                any = anyActivity;
                break;
            default:
                triggered = false;
                break;
        }

        node.data.object = object || null;
        node.data.point = point;
        node.data.normal = normal;
        node.data.distance = distance;
        node.data.output = !!triggered;
        node.data.value = value;
        node.data.x = x;
        node.data.y = y;
        node.data.any = any;
        return { triggered, object, point, normal, distance, value, x, y, any };
    }

    _resolveWorldPositionInput(positionInput) {
        if (positionInput && typeof positionInput === 'object') {
            if (positionInput.mesh && typeof positionInput.mesh.getWorldPosition === 'function') {
                const worldPos = new THREE.Vector3();
                positionInput.mesh.getWorldPosition(worldPos);
                return { x: worldPos.x, y: worldPos.y, z: worldPos.z };
            }

            if (positionInput.x !== undefined && positionInput.y !== undefined) {
                return {
                    x: Number(positionInput.x) || 0,
                    y: Number(positionInput.y) || 0,
                    z: Number(positionInput.z) || 0
                };
            }
        }

        if (typeof positionInput === 'string') {
            const trimmed = positionInput.trim();
            if (!trimmed) return null;

            const target = this._resolveTarget(trimmed, false);
            if (target && target.mesh && typeof target.mesh.getWorldPosition === 'function') {
                const worldPos = new THREE.Vector3();
                target.mesh.getWorldPosition(worldPos);
                return { x: worldPos.x, y: worldPos.y, z: worldPos.z };
            }
        }

        return null;
    }

    _resolveSpawnPosition(atObjectInput, positionInput, offsetInput) {
        const anchorPosition = this._resolveWorldPositionInput(atObjectInput);
        const explicitPosition = this._resolveWorldPositionInput(positionInput);
        const offset = this._resolveWorldPositionInput(offsetInput) || { x: 0, y: 0, z: 0 };
        const basePosition = anchorPosition || explicitPosition || { x: 0, y: 0, z: 0 };

        return {
            x: (Number(basePosition.x) || 0) + (Number(offset.x) || 0),
            y: (Number(basePosition.y) || 0) + (Number(offset.y) || 0),
            z: (Number(basePosition.z) || 0) + (Number(offset.z) || 0)
        };
    }


    _resolveSpawnAnchorObject(atObjectInput) {
        if (atObjectInput && typeof atObjectInput === 'object') {
            if (atObjectInput.uuid) {
                const found = typeof this.engine.getGameObjectByUUID === 'function'
                    ? this.engine.getGameObjectByUUID(atObjectInput.uuid)
                    : null;
                if (found) return found;
            }
            if (atObjectInput.mesh) return atObjectInput;
        }

        if (typeof atObjectInput === 'string') {
            const trimmed = atObjectInput.trim();
            if (!trimmed) return null;
            const target = this._resolveTarget(trimmed, false);
            if (target && target.mesh) return target;
        }

        return null;
    }

    _applySpawnLocalRotation(createdRoots, spawnPosition, atObjectInput, localEnabled) {
        if (!localEnabled) return;

        const anchorObject = this._resolveSpawnAnchorObject(atObjectInput);
        if (!anchorObject || !anchorObject.mesh || !createdRoots.length) return;

        anchorObject.mesh.updateMatrixWorld(true);
        const anchorWorldQuat = new THREE.Quaternion();
        anchorObject.mesh.getWorldQuaternion(anchorWorldQuat);

        const pivot = new THREE.Vector3(
            Number(spawnPosition?.x) || 0,
            Number(spawnPosition?.y) || 0,
            Number(spawnPosition?.z) || 0
        );

        createdRoots.forEach((root) => {
            if (!root || !root.mesh) return;

            root.mesh.updateMatrixWorld(true);
            const rootWorldPos = new THREE.Vector3();
            const rootWorldQuat = new THREE.Quaternion();
            root.mesh.getWorldPosition(rootWorldPos);
            root.mesh.getWorldQuaternion(rootWorldQuat);

            const rotatedOffset = rootWorldPos.clone().sub(pivot).applyQuaternion(anchorWorldQuat);
            const nextWorldPos = pivot.clone().add(rotatedOffset);
            const nextWorldQuat = anchorWorldQuat.clone().multiply(rootWorldQuat);

            if (root.mesh.parent && root.mesh.parent.type !== 'Scene') {
                root.mesh.parent.updateMatrixWorld(true);
                root.mesh.parent.worldToLocal(nextWorldPos);
                const parentWorldQuat = new THREE.Quaternion();
                root.mesh.parent.getWorldQuaternion(parentWorldQuat);
                nextWorldQuat.premultiply(parentWorldQuat.invert());
            }

            root.mesh.position.copy(nextWorldPos);
            root.mesh.quaternion.copy(nextWorldQuat);
            root.mesh.updateMatrixWorld(true);

            const hierarchy = this.engine._collectGameObjectHierarchy(root);
            hierarchy.forEach((instanceObject) => {
                if (!instanceObject || !instanceObject.syncPhysicsToMesh) return;
                instanceObject.syncPhysicsToMesh();
            });
        });
    }

    _collectSpawnedRoots(created) {
        return Array.isArray(created) ? created.filter(Boolean) : (created ? [created] : []);
    }

    _isLiveGameObject(gameObject) {
        if (!gameObject || !this.engine || !Array.isArray(this.engine.gameObjects)) return false;
        return this.engine.gameObjects.includes(gameObject);
    }

    _isSpawnPoolEligible(createdRoots, options = {}) {
        const allowNonPlaying = !!(options && options.allowNonPlaying);
        if (!this.engine || (!this.engine.isPlaying && !allowNonPlaying)) return false;
        if (!Array.isArray(createdRoots) || createdRoots.length !== 1) return false;
        if (options.localEnabled) return false;
        if (options.hasSpawnedPrefabActors) return false;

        const root = createdRoots[0];
        if (!root) return false;

        const hierarchy = this.engine._collectGameObjectHierarchy(root);
        if (!Array.isArray(hierarchy) || hierarchy.length === 0) return false;

        for (let i = 0; i < hierarchy.length; i++) {
            const instanceObject = hierarchy[i];
            if (!instanceObject) return false;
            if (instanceObject.type === 'PrefabActor') return false;
            if (String(instanceObject.physicsType || 'NONE').toUpperCase() !== 'NONE') return false;
            if (Array.isArray(instanceObject.scripts) && instanceObject.scripts.length > 0) return false;
        }

        return true;
    }

    _getOrCreateSpawnPrefabPoolBucket(prefabPath) {
        const key = String(prefabPath || '').trim();
        if (!key) return null;
        if (!this._spawnPrefabPoolByPath.has(key)) {
            this._spawnPrefabPoolByPath.set(key, { idle: [], active: new Set() });
        }
        return this._spawnPrefabPoolByPath.get(key);
    }

    _pruneSpawnPrefabPoolBucket(prefabPath) {
        const key = String(prefabPath || '').trim();
        if (!key || !this._spawnPrefabPoolByPath.has(key)) return;
        const bucket = this._spawnPrefabPoolByPath.get(key);
        if (!bucket) return;

        bucket.idle = (Array.isArray(bucket.idle) ? bucket.idle : []).filter((entry) => {
            if (!entry || !entry.rootUUID) return false;
            const liveRoot = (typeof this.engine.getGameObjectByUUID === 'function')
                ? this.engine.getGameObjectByUUID(entry.rootUUID)
                : null;
            if (!liveRoot || !this._isLiveGameObject(liveRoot)) {
                this._spawnPrefabPoolEntriesByRootUUID.delete(entry && entry.rootUUID ? entry.rootUUID : '');
                return false;
            }
            return true;
        });

        const nextActive = new Set();
        bucket.active.forEach((entry) => {
            if (!entry || !entry.rootUUID) return;
            const liveRoot = (typeof this.engine.getGameObjectByUUID === 'function')
                ? this.engine.getGameObjectByUUID(entry.rootUUID)
                : null;
            if (!liveRoot || !this._isLiveGameObject(liveRoot)) {
                this._spawnPrefabPoolEntriesByRootUUID.delete(entry.rootUUID);
                return;
            }
            nextActive.add(entry);
        });
        bucket.active = nextActive;
    }

    _registerSpawnedRootsIntoPool(prefabPath, spawnedRoots, spawnPosition = null) {
        const key = String(prefabPath || '').trim();
        if (!key || !Array.isArray(spawnedRoots) || spawnedRoots.length !== 1) return null;
        const root = spawnedRoots[0];
        if (!root || !root.uuid || !root.mesh) return null;

        const existing = this._spawnPrefabPoolEntriesByRootUUID.get(root.uuid) || null;
        if (existing && existing.prefabPath === key) {
            const bucket = this._getOrCreateSpawnPrefabPoolBucket(key);
            if (bucket) {
                bucket.active.add(existing);
                bucket.idle = bucket.idle.filter((entry) => entry !== existing);
            }
            root.__spawnPoolPath = key;
            return existing;
        }

        const bucket = this._getOrCreateSpawnPrefabPoolBucket(key);
        if (!bucket) return null;

        const offset = {
            x: (Number(root.mesh.position.x) || 0) - (Number(spawnPosition && spawnPosition.x) || 0),
            y: (Number(root.mesh.position.y) || 0) - (Number(spawnPosition && spawnPosition.y) || 0),
            z: (Number(root.mesh.position.z) || 0) - (Number(spawnPosition && spawnPosition.z) || 0)
        };
        const entry = {
            prefabPath: key,
            rootUUID: root.uuid,
            spawnOffset: offset,
            baseQuaternion: {
                x: Number(root.mesh.quaternion.x) || 0,
                y: Number(root.mesh.quaternion.y) || 0,
                z: Number(root.mesh.quaternion.z) || 0,
                w: Number(root.mesh.quaternion.w) || 1
            },
            baseScale: {
                x: Number(root.mesh.scale.x) || 1,
                y: Number(root.mesh.scale.y) || 1,
                z: Number(root.mesh.scale.z) || 1
            }
        };

        root.__spawnPoolPath = key;
        bucket.active.add(entry);
        this._spawnPrefabPoolEntriesByRootUUID.set(root.uuid, entry);
        return entry;
    }

    _borrowSpawnedRootsFromPool(prefabPath, spawnPosition) {
        const key = String(prefabPath || '').trim();
        if (!key) return null;
        const bucket = this._getOrCreateSpawnPrefabPoolBucket(key);
        if (!bucket || !Array.isArray(bucket.idle) || bucket.idle.length === 0) return null;

        this._pruneSpawnPrefabPoolBucket(key);
        while (bucket.idle.length > 0) {
            const entry = bucket.idle.pop();
            if (!entry || !entry.rootUUID) continue;
            const root = (typeof this.engine.getGameObjectByUUID === 'function')
                ? this.engine.getGameObjectByUUID(entry.rootUUID)
                : null;
            if (!root || !root.mesh || !this._isLiveGameObject(root)) {
                this._spawnPrefabPoolEntriesByRootUUID.delete(entry.rootUUID);
                continue;
            }

            const spawnPos = spawnPosition || { x: 0, y: 0, z: 0 };
            const offset = entry.spawnOffset || { x: 0, y: 0, z: 0 };
            root.mesh.position.set(
                (Number(spawnPos.x) || 0) + (Number(offset.x) || 0),
                (Number(spawnPos.y) || 0) + (Number(offset.y) || 0),
                (Number(spawnPos.z) || 0) + (Number(offset.z) || 0)
            );
            root.mesh.quaternion.set(
                Number(entry.baseQuaternion && entry.baseQuaternion.x) || 0,
                Number(entry.baseQuaternion && entry.baseQuaternion.y) || 0,
                Number(entry.baseQuaternion && entry.baseQuaternion.z) || 0,
                Number(entry.baseQuaternion && entry.baseQuaternion.w) || 1
            );
            root.mesh.scale.set(
                Number(entry.baseScale && entry.baseScale.x) || 1,
                Number(entry.baseScale && entry.baseScale.y) || 1,
                Number(entry.baseScale && entry.baseScale.z) || 1
            );
            root.runtimeInvisible = false;
            root.mesh.updateMatrixWorld(true);
            this.engine.setGameObjectEnabled(root, true, { includeChildren: true });
            this._syncSpawnedPhysicsTransforms([root]);
            bucket.active.add(entry);
            this._spawnPrefabPoolEntriesByRootUUID.set(root.uuid, entry);
            return [root];
        }

        return null;
    }

    _tryReturnSpawnedRootToPool(root) {
        if (!root || !root.uuid) return false;
        const entry = this._spawnPrefabPoolEntriesByRootUUID.get(root.uuid);
        if (!entry || !entry.prefabPath) return false;
        const bucket = this._getOrCreateSpawnPrefabPoolBucket(entry.prefabPath);
        if (!bucket) return false;
        if (!this._isLiveGameObject(root)) return false;

        this.engine.setGameObjectEnabled(root, false, { includeChildren: true });
        root.runtimeInvisible = true;
        this.engine._applyGameObjectVisibilityForCurrentMode(root);

        bucket.active.delete(entry);
        if (!bucket.idle.includes(entry)) {
            bucket.idle.push(entry);
        }
        return true;
    }

    _detachSpawnPrefabPoolEntryByRootUUID(rootUUID) {
        const key = String(rootUUID || '').trim();
        if (!key) return false;
        const entry = this._spawnPrefabPoolEntriesByRootUUID.get(key);
        if (!entry || !entry.prefabPath) return false;

        const bucket = this._spawnPrefabPoolByPath.get(entry.prefabPath) || null;
        if (bucket) {
            if (bucket.active instanceof Set) bucket.active.delete(entry);
            if (Array.isArray(bucket.idle)) bucket.idle = bucket.idle.filter((idleEntry) => idleEntry !== entry);
        }
        this._spawnPrefabPoolEntriesByRootUUID.delete(key);
        return true;
    }

    invalidateSpawnPrefabPoolPath(prefabPath, options = {}) {
        const key = this.engine && typeof this.engine.normalizePrefabAssetPath === 'function'
            ? this.engine.normalizePrefabAssetPath(prefabPath)
            : String(prefabPath || '').trim();
        if (!key) return { removedIdleRoots: 0, detachedActiveRoots: 0 };

        const bucket = this._spawnPrefabPoolByPath.get(key);
        if (!bucket) return { removedIdleRoots: 0, detachedActiveRoots: 0 };

        const removeIdleInstances = !(options && options.removeIdleInstances === false);
        const detachActiveEntries = !(options && options.detachActiveEntries === false);
        let removedIdleRoots = 0;
        let detachedActiveRoots = 0;

        const idleEntries = Array.isArray(bucket.idle) ? [...bucket.idle] : [];
        idleEntries.forEach((entry) => {
            if (!entry || !entry.rootUUID) return;
            const root = (typeof this.engine.getGameObjectByUUID === 'function')
                ? this.engine.getGameObjectByUUID(entry.rootUUID)
                : null;
            if (root) {
                delete root.__spawnPoolPath;
                if (removeIdleInstances && this._isLiveGameObject(root)) {
                    this.engine.removeGameObjectRecursive(root);
                    removedIdleRoots += 1;
                }
            }
            this._spawnPrefabPoolEntriesByRootUUID.delete(entry.rootUUID);
        });
        bucket.idle = [];

        if (detachActiveEntries && bucket.active instanceof Set) {
            const activeEntries = Array.from(bucket.active);
            activeEntries.forEach((entry) => {
                if (!entry || !entry.rootUUID) return;
                const root = (typeof this.engine.getGameObjectByUUID === 'function')
                    ? this.engine.getGameObjectByUUID(entry.rootUUID)
                    : null;
                if (root) delete root.__spawnPoolPath;
                this._spawnPrefabPoolEntriesByRootUUID.delete(entry.rootUUID);
                bucket.active.delete(entry);
                detachedActiveRoots += 1;
            });
        }

        if ((!bucket.active || bucket.active.size === 0) && (!bucket.idle || bucket.idle.length === 0)) {
            this._spawnPrefabPoolByPath.delete(key);
        }

        return { removedIdleRoots, detachedActiveRoots };
    }

    onGameObjectRemoved(go) {
        if (!go || !go.uuid) return;
        if (go.__spawnPoolPath) delete go.__spawnPoolPath;
        this._detachSpawnPrefabPoolEntryByRootUUID(go.uuid);
    }

    clearSpawnPrefabPool(options = {}) {
        const removeIdleInstances = !(options && options.removeIdleInstances === false);
        let removedIdleRoots = 0;
        let preservedActiveRoots = 0;

        this._spawnPrefabPoolByPath.forEach((bucket) => {
            if (!bucket) return;

            const idleEntries = Array.isArray(bucket.idle) ? [...bucket.idle] : [];
            idleEntries.forEach((entry) => {
                if (!entry || !entry.rootUUID) return;
                const root = (typeof this.engine.getGameObjectByUUID === 'function')
                    ? this.engine.getGameObjectByUUID(entry.rootUUID)
                    : null;
                if (root) {
                    delete root.__spawnPoolPath;
                    if (removeIdleInstances && this._isLiveGameObject(root)) {
                        this.engine.removeGameObjectRecursive(root);
                        removedIdleRoots += 1;
                    }
                }
                this._detachSpawnPrefabPoolEntryByRootUUID(entry.rootUUID);
            });

            bucket.idle = [];

            const activeEntries = bucket.active instanceof Set ? Array.from(bucket.active) : [];
            activeEntries.forEach((entry) => {
                if (!entry || !entry.rootUUID) return;
                const root = (typeof this.engine.getGameObjectByUUID === 'function')
                    ? this.engine.getGameObjectByUUID(entry.rootUUID)
                    : null;
                if (root) delete root.__spawnPoolPath;
                this._detachSpawnPrefabPoolEntryByRootUUID(entry.rootUUID);
                preservedActiveRoots += 1;
            });

            bucket.active.clear();
        });

        this._spawnPrefabPoolByPath.clear();
        this._spawnPrefabPoolEntriesByRootUUID.clear();
        return { removedIdleRoots, preservedActiveRoots };
    }

    async prewarmSpawnPrefabPool(prefabPaths = [], options = {}) {
        const uniquePaths = Array.from(new Set(
            (Array.isArray(prefabPaths) ? prefabPaths : [])
                .map((path) => this.engine.normalizePrefabAssetPath(path))
                .filter((path) => !!path)
        ));

        const instancesPerPrefab = Math.max(1, Number(options.instancesPerPrefab) || 1);
        const maxPrefabs = Math.max(0, Number(options.maxPrefabs) || uniquePaths.length);
        const maxMillisPerTick = Math.max(1, Number(options.maxMillisPerTick) || 4);
        const tickDelayMs = Math.max(0, Number(options.tickDelayMs) || 0);
        const cancelToken = options && typeof options.cancelToken === 'object' ? options.cancelToken : null;

        const selectedPaths = uniquePaths.slice(0, maxPrefabs);
        const result = {
            candidates: uniquePaths.length,
            selected: selectedPaths.length,
            requestedInstances: selectedPaths.length * instancesPerPrefab,
            warmedInstances: 0,
            skippedInstances: 0,
            failedInstances: 0,
            cancelled: false
        };
        if (selectedPaths.length === 0) return result;

        const shouldYieldTick = (tickStartedAt) => (this._nowMs() - tickStartedAt) >= maxMillisPerTick;
        let tickStartedAt = this._nowMs();

        for (let i = 0; i < selectedPaths.length; i++) {
            const prefabPath = selectedPaths[i];
            if (cancelToken && cancelToken.cancelled) {
                result.cancelled = true;
                break;
            }

            for (let count = 0; count < instancesPerPrefab; count++) {
                if (cancelToken && cancelToken.cancelled) {
                    result.cancelled = true;
                    break;
                }

                while (this.engine && this.engine._physicsStepActive) {
                    if (cancelToken && cancelToken.cancelled) {
                        result.cancelled = true;
                        break;
                    }
                    await this._waitForNextTick(0);
                }
                if (result.cancelled) break;

                this._pruneSpawnPrefabPoolBucket(prefabPath);
                const bucket = this._getOrCreateSpawnPrefabPoolBucket(prefabPath);
                const idleCount = bucket && Array.isArray(bucket.idle) ? bucket.idle.length : 0;
                if (idleCount >= instancesPerPrefab) {
                    result.skippedInstances += 1;
                    if (shouldYieldTick(tickStartedAt)) {
                        await this._waitForNextTick(tickDelayMs);
                        tickStartedAt = this._nowMs();
                    }
                    continue;
                }

                let prefabData = this.engine.getCachedPrefabDefinition(prefabPath);
                if (!prefabData) {
                    try {
                        prefabData = await this.engine.ensurePrefabRuntimeReady(prefabPath);
                    } catch (_error) {
                        prefabData = null;
                    }
                }

                if (!prefabData) {
                    result.failedInstances += 1;
                    if (shouldYieldTick(tickStartedAt)) {
                        await this._waitForNextTick(tickDelayMs);
                        tickStartedAt = this._nowMs();
                    }
                    continue;
                }

                const created = this.engine.instantiatePrefab(prefabData, { x: 0, y: -100000, z: 0 });
                const createdRoots = this._collectSpawnedRoots(created);
                const hasSpawnedPrefabActors = this._createdRootsContainPrefabActor(createdRoots);
                const poolEligible = this._isSpawnPoolEligible(createdRoots, {
                    localEnabled: false,
                    hasSpawnedPrefabActors,
                    allowNonPlaying: true
                });

                if (!poolEligible || createdRoots.length !== 1) {
                    createdRoots.forEach((root) => {
                        if (!root) return;
                        this.engine.removeGameObjectRecursive(root);
                    });
                    result.skippedInstances += 1;
                    if (shouldYieldTick(tickStartedAt)) {
                        await this._waitForNextTick(tickDelayMs);
                        tickStartedAt = this._nowMs();
                    }
                    continue;
                }

                const root = createdRoots[0];
                this.engine.setGameObjectEnabled(root, false, { includeChildren: true });
                root.runtimeInvisible = true;
                if (typeof this.engine._applyGameObjectVisibilityForCurrentMode === 'function') {
                    this.engine._applyGameObjectVisibilityForCurrentMode(root);
                }

                if (typeof this.engine.ensureRenderableGeometryForRoots === 'function') {
                    try {
                        await this.engine.ensureRenderableGeometryForRoots(createdRoots);
                    } catch (_error) {
                        // Keep warm-up resilient; reveal pipeline still validates on real spawn.
                    }
                }

                const entry = this._registerSpawnedRootsIntoPool(prefabPath, createdRoots, { x: 0, y: -100000, z: 0 });
                if (!entry || !this._tryReturnSpawnedRootToPool(root)) {
                    this.engine.removeGameObjectRecursive(root);
                    result.failedInstances += 1;
                    if (shouldYieldTick(tickStartedAt)) {
                        await this._waitForNextTick(tickDelayMs);
                        tickStartedAt = this._nowMs();
                    }
                    continue;
                }

                if (typeof this.engine.markPrefabRenderReady === 'function') {
                    this.engine.markPrefabRenderReady(prefabPath, true);
                }
                result.warmedInstances += 1;

                if (shouldYieldTick(tickStartedAt)) {
                    await this._waitForNextTick(tickDelayMs);
                    tickStartedAt = this._nowMs();
                }
            }
        }

        return result;
    }

    _rebuildSpawnedPhysics(createdRoots) {
        if (!Array.isArray(createdRoots) || createdRoots.length === 0) return;
        if (this.engine && this.engine._physicsStepActive) {
            globalThis.setTimeout(() => {
                this._rebuildSpawnedPhysics(createdRoots);
            }, 0);
            return;
        }
        createdRoots.forEach((root) => {
            if (!root) return;
            const hierarchy = this.engine._collectGameObjectHierarchy(root);
            hierarchy.forEach((instanceObject) => {
                if (!instanceObject) return;
                if (instanceObject.physicsType !== 'NONE' && typeof instanceObject.initPhysicsBody === 'function') {
                    instanceObject.initPhysicsBody(this.engine);
                    return;
                }
                if (typeof instanceObject.syncPhysicsToMesh === 'function') {
                    instanceObject.syncPhysicsToMesh();
                }
            });
        });
    }

    _syncSpawnedPhysicsTransforms(createdRoots) {
        if (!Array.isArray(createdRoots) || createdRoots.length === 0) return;
        createdRoots.forEach((root) => {
            if (!root) return;
            const hierarchy = this.engine._collectGameObjectHierarchy(root);
            hierarchy.forEach((instanceObject) => {
                if (!instanceObject || typeof instanceObject.syncPhysicsToMesh !== 'function') return;
                if (!instanceObject.body) return;
                instanceObject.syncPhysicsToMesh();
            });
        });
    }

    _resolveLiveSpawnRoots(spawnedRoots) {
        if (!this.engine || !Array.isArray(spawnedRoots)) return [];
        return spawnedRoots
            .map((root) => {
                if (!root || !root.uuid || typeof this.engine.getGameObjectByUUID !== 'function') return null;
                return this.engine.getGameObjectByUUID(root.uuid);
            })
            .filter(Boolean);
    }

    _stashAndHideSpawnedRoots(spawnedRoots) {
        if (!Array.isArray(spawnedRoots) || spawnedRoots.length === 0) return;
        spawnedRoots.forEach((root) => {
            if (!root) return;
            const hierarchy = this.engine._collectGameObjectHierarchy(root);
            hierarchy.forEach((instanceObject) => {
                if (!instanceObject || !instanceObject.mesh) return;
                if (!instanceObject.__spawnVisibilityState) {
                    instanceObject.__spawnVisibilityState = {
                        meshVisible: instanceObject.mesh.visible !== false,
                        runtimeInvisible: !!instanceObject.runtimeInvisible
                    };
                }
                instanceObject.mesh.visible = false;
                instanceObject.runtimeInvisible = true;
            });
        });
    }

    _restoreSpawnedRootsVisibility(spawnedRoots) {
        if (!Array.isArray(spawnedRoots) || spawnedRoots.length === 0) return;
        spawnedRoots.forEach((root) => {
            if (!root) return;
            const hierarchy = this.engine._collectGameObjectHierarchy(root);
            hierarchy.forEach((instanceObject) => {
                if (!instanceObject || !instanceObject.mesh) return;
                const previous = instanceObject.__spawnVisibilityState || null;
                if (previous) {
                    instanceObject.mesh.visible = previous.meshVisible !== false;
                    instanceObject.runtimeInvisible = !!previous.runtimeInvisible;
                    delete instanceObject.__spawnVisibilityState;
                } else {
                    instanceObject.mesh.visible = true;
                    instanceObject.runtimeInvisible = false;
                }
            });
        });
    }

    _areSpawnedRootsRenderableReady(spawnedRoots) {
        if (!Array.isArray(spawnedRoots) || spawnedRoots.length === 0) return true;

        for (let i = 0; i < spawnedRoots.length; i++) {
            const root = spawnedRoots[i];
            if (!root) continue;
            const hierarchy = this.engine._collectGameObjectHierarchy(root);
            for (let j = 0; j < hierarchy.length; j++) {
                const instanceObject = hierarchy[j];
                if (!instanceObject) continue;
                if (instanceObject._isMeshLoading === true) return false;
            }
        }

        if (
            this.engine
            && typeof this.engine._collectRenderableMeshCandidatesFromRoots === 'function'
            && typeof this.engine._getObjectsMissingRenderableGeometry === 'function'
            && typeof this.engine._getObjectsWithRenderableCountMismatch === 'function'
        ) {
            const candidates = this.engine._collectRenderableMeshCandidatesFromRoots(spawnedRoots);
            const missingGeometry = this.engine._getObjectsMissingRenderableGeometry(candidates);
            const countMismatch = this.engine._getObjectsWithRenderableCountMismatch(candidates);
            if (missingGeometry.length > 0 || countMismatch.length > 0) return false;
        }

        return true;
    }

    _scheduleRevealSpawnedRootsWhenReady(spawnedRoots, normalizedPath = '', runtimeState = null, profile = null) {
        if (!this.engine || !Array.isArray(spawnedRoots) || spawnedRoots.length === 0) return;

        const revealTask = async () => {
            let liveRoots = this._resolveLiveSpawnRoots(spawnedRoots);
            if (liveRoots.length === 0) {
                if (runtimeState) runtimeState._spawnHiddenPending = false;
                this._finalizeSpawnPrefabProfile(profile, { stage: 'removed_before_reveal' });
                return;
            }

            if (typeof this.engine.ensureRenderableGeometryForRoots === 'function') {
                try {
                    await this.engine.ensureRenderableGeometryForRoots(liveRoots);
                } catch (error) {
                    console.warn('[EDGE] Spawn reveal readiness check failed:', error);
                }
            }

            const startedAt = this._nowMs();
            const maxWaitMs = 2500;
            while ((this._nowMs() - startedAt) < maxWaitMs) {
                liveRoots = this._resolveLiveSpawnRoots(spawnedRoots);
                if (liveRoots.length === 0) {
                    if (runtimeState) runtimeState._spawnHiddenPending = false;
                    this._finalizeSpawnPrefabProfile(profile, { stage: 'removed_during_reveal_wait' });
                    return;
                }
                if (this._areSpawnedRootsRenderableReady(liveRoots)) break;
                await new Promise((resolve) => globalThis.setTimeout(resolve, 0));
            }

            liveRoots = this._resolveLiveSpawnRoots(spawnedRoots);
            if (liveRoots.length === 0) {
                if (runtimeState) runtimeState._spawnHiddenPending = false;
                this._finalizeSpawnPrefabProfile(profile, { stage: 'removed_before_visibility_restore' });
                return;
            }
            this._restoreSpawnedRootsVisibility(liveRoots);
            if (normalizedPath && typeof this.engine.markPrefabRenderReady === 'function') {
                this.engine.markPrefabRenderReady(normalizedPath, true);
            }
            if (runtimeState) runtimeState._spawnHiddenPending = false;
            this._finalizeSpawnPrefabProfile(profile, { stage: 'revealed' });
        };

        globalThis.setTimeout(() => {
            revealTask().catch((error) => {
                const liveRoots = this._resolveLiveSpawnRoots(spawnedRoots);
                if (liveRoots.length > 0) this._restoreSpawnedRootsVisibility(liveRoots);
                if (runtimeState) runtimeState._spawnHiddenPending = false;
                console.error('[EDGE] Spawn reveal pipeline failed:', error);
                this._finalizeSpawnPrefabProfile(profile, { stage: 'reveal_failed' });
            });
        }, 0);
    }

    _markRuntimeSpawnTokenOnHierarchy(createdRoots, spawnToken) {
        if (!spawnToken || !Array.isArray(createdRoots) || createdRoots.length === 0) return;
        createdRoots.forEach((root) => {
            if (!root) return;
            const hierarchy = this.engine._collectGameObjectHierarchy(root);
            hierarchy.forEach((instanceObject) => {
                if (!instanceObject) return;
                instanceObject.__runtimeSpawnToken = spawnToken;
            });
        });
    }

    _createdRootsContainPrefabActor(createdRoots) {
        if (!Array.isArray(createdRoots) || createdRoots.length === 0) return false;
        for (let i = 0; i < createdRoots.length; i++) {
            const root = createdRoots[i];
            if (!root) continue;
            const hierarchy = this.engine._collectGameObjectHierarchy(root);
            if (hierarchy.some((instanceObject) => instanceObject && instanceObject.type === 'PrefabActor')) {
                return true;
            }
        }
        return false;
    }

    _collectRuntimeSpawnRootsByToken(spawnToken) {
        if (!spawnToken || !this.engine || !Array.isArray(this.engine.gameObjects)) return [];
        const tokenObjects = this.engine.gameObjects.filter((gameObject) => (
            gameObject && gameObject.__runtimeSpawnToken === spawnToken
        ));
        if (tokenObjects.length === 0) return [];
        return tokenObjects.filter((gameObject) => (
            !gameObject.parent || gameObject.parent.__runtimeSpawnToken !== spawnToken
        ));
    }

    _clearRuntimeSpawnToken(spawnToken) {
        if (!spawnToken || !this.engine || !Array.isArray(this.engine.gameObjects)) return;
        this.engine.gameObjects.forEach((gameObject) => {
            if (!gameObject || gameObject.__runtimeSpawnToken !== spawnToken) return;
            delete gameObject.__runtimeSpawnToken;
        });
    }

    _scheduleSpawnLifetimeByToken(spawnToken, lifeTimeMs) {
        const delayMs = Number(lifeTimeMs) || 0;
        if (delayMs <= 0 || !spawnToken) return;

        globalThis.setTimeout(() => {
            const liveRoots = this._collectRuntimeSpawnRootsByToken(spawnToken);
            liveRoots.forEach((liveRoot) => {
                if (!liveRoot) return;
                if (!this._tryReturnSpawnedRootToPool(liveRoot)) {
                    this.engine.removeGameObjectRecursive(liveRoot);
                }
            });
            this._clearRuntimeSpawnToken(spawnToken);
        }, delayMs);
    }

    _scheduleRuntimeSpawnPrefabExpansion(spawnToken, runtimeState = null, preserveToken = false) {
        if (!spawnToken || !this.engine || typeof this.engine.expandPrefabs !== 'function') return;
        if (this.engine._physicsStepActive) {
            globalThis.setTimeout(() => {
                this._scheduleRuntimeSpawnPrefabExpansion(spawnToken, runtimeState, preserveToken);
            }, 0);
            return;
        }

        (async () => {
            // Expand only PrefabActors that belong to this spawn token.
            // This avoids cross-spawn interference and guarantees first-spawn completeness.
            const maxExpansionPasses = 48;
            let stalledPasses = 0;
            for (let i = 0; i < maxExpansionPasses; i++) {
                const tokenPrefabs = (this.engine.gameObjects || []).filter((gameObject) => (
                    gameObject
                    && gameObject.__runtimeSpawnToken === spawnToken
                    && gameObject.type === 'PrefabActor'
                ));
                if (tokenPrefabs.length === 0) break;

                let expandedAny = false;
                for (const actor of tokenPrefabs) {
                    if (!actor || !(this.engine.gameObjects || []).includes(actor)) continue;
                    let expanded = await this.engine.expandPrefabActor(actor);
                    if (!expanded && actor && (this.engine.gameObjects || []).includes(actor)) {
                        // Retry once on next tick to absorb transient first-frame races.
                        await new Promise((resolve) => globalThis.setTimeout(resolve, 0));
                        if (actor && (this.engine.gameObjects || []).includes(actor)) {
                            expanded = await this.engine.expandPrefabActor(actor);
                        }
                    }
                    if (expanded) expandedAny = true;
                }

                if (this.engine.activeMeshOperations && this.engine.activeMeshOperations.size > 0) {
                    await Promise.allSettled(Array.from(this.engine.activeMeshOperations));
                }

                const pendingTokenPrefabs = (this.engine.gameObjects || []).filter((gameObject) => (
                    gameObject
                    && gameObject.__runtimeSpawnToken === spawnToken
                    && gameObject.type === 'PrefabActor'
                ));
                if (pendingTokenPrefabs.length === 0) break;

                if (!expandedAny) {
                    stalledPasses += 1;
                    if (stalledPasses >= 8) {
                        console.warn('[EDGE] Runtime spawn token expansion stalled.', {
                            spawnToken,
                            pendingCount: pendingTokenPrefabs.length,
                            pendingNames: pendingTokenPrefabs.slice(0, 16).map((entry) => String(entry && entry.name || ''))
                        });
                        break;
                    }
                    await new Promise((resolve) => globalThis.setTimeout(resolve, 0));
                    continue;
                }

                stalledPasses = 0;
            }

            const liveRootsAfterExpansion = this._collectRuntimeSpawnRootsByToken(spawnToken);
            if (
                liveRootsAfterExpansion.length > 0
                && this.engine
                && typeof this.engine.ensureRenderableGeometryForRoots === 'function'
            ) {
                try {
                    await this.engine.ensureRenderableGeometryForRoots(liveRootsAfterExpansion);
                } catch (error) {
                    console.warn('[EDGE] Runtime spawn renderable integrity check failed:', error);
                }
            }

        })()
            .then(() => {
                const liveRoots = this._collectRuntimeSpawnRootsByToken(spawnToken);
                if (liveRoots.length > 0) {
                    this._rebuildSpawnedPhysics(liveRoots);
                    this.engine.primeRuntimeScriptsForRoots(liveRoots);
                }
                if (runtimeState) {
                    runtimeState.addedObject = liveRoots[0] || runtimeState.addedObject || null;
                }
            })
            .catch((error) => {
                console.error('[EDGE] Runtime Spawn Prefab expansion failed:', error);
            })
            .finally(() => {
                if (!preserveToken) this._clearRuntimeSpawnToken(spawnToken);
            });
    }

    _scheduleSpawnLifetime(spawnedRoots, lifeTimeMs) {
        const delayMs = Number(lifeTimeMs) || 0;
        if (delayMs <= 0) return;

        spawnedRoots.forEach((root) => {
            if (!root || !root.uuid) return;
            globalThis.setTimeout(() => {
                const liveRoot = typeof this.engine.getGameObjectByUUID === 'function'
                    ? this.engine.getGameObjectByUUID(root.uuid)
                    : null;
                if (!liveRoot) return;
                if (!this._tryReturnSpawnedRootToPool(liveRoot)) {
                    this.engine.removeGameObjectRecursive(liveRoot);
                }
            }, delayMs);
        });
    }

    spawnPrefabFromLogic(prefabRef, atObjectInput, positionInput, offsetInput, localEnabled, lifeTimeMs, runtimeState = null) {
        if (this.engine && this.engine._physicsStepActive) {
            this._queueDeferredSpawnPrefabFromLogic(
                prefabRef,
                atObjectInput,
                positionInput,
                offsetInput,
                localEnabled,
                lifeTimeMs,
                runtimeState
            );
            if (runtimeState) runtimeState.addedObject = null;
            return null;
        }

        const normalizedPath = this.engine.normalizePrefabAssetPath(prefabRef);
        const spawnProfile = this._beginSpawnPrefabProfile(normalizedPath || prefabRef || '', runtimeState);
        if (!normalizedPath) {
            if (runtimeState && !runtimeState._missingPrefabRefWarned) {
                this._emitLogicDiagnostic('warn', 'logic.spawnPrefab.missingAsset');
                runtimeState._missingPrefabRefWarned = true;
            }
            if (runtimeState) runtimeState.addedObject = null;
            this._finalizeSpawnPrefabProfile(spawnProfile, { stage: 'missing_ref' });
            return null;
        }

        const prefabData = this.engine.getCachedPrefabDefinition(normalizedPath);
        const prefabRuntimeReady = (typeof this.engine.isPrefabRuntimeReady === 'function')
            ? this.engine.isPrefabRuntimeReady(normalizedPath)
            : !!prefabData;
        if (!prefabData || !prefabRuntimeReady) {
            this._queueSpawnPrefabWhenReady(
                normalizedPath,
                prefabRef,
                atObjectInput,
                positionInput,
                offsetInput,
                localEnabled,
                lifeTimeMs,
                runtimeState
            );
            if (runtimeState && !runtimeState._prefabNotReadyWarned) {
                this._emitLogicDiagnostic('warn', 'logic.spawnPrefab.notReady', {
                    prefabPath: normalizedPath
                });
                runtimeState._prefabNotReadyWarned = true;
            }
            if (runtimeState) runtimeState.addedObject = null;
            this._finalizeSpawnPrefabProfile(spawnProfile, { stage: 'awaiting_runtime_ready' });
            return null;
        }

        const spawnPosition = this._resolveSpawnPosition(atObjectInput, positionInput, offsetInput);
        let createdRoots = null;
        if (!localEnabled) {
            const borrowedRoots = this._borrowSpawnedRootsFromPool(normalizedPath, spawnPosition);
            if (Array.isArray(borrowedRoots) && borrowedRoots.length > 0) {
                createdRoots = borrowedRoots;
            }
        }

        if (!createdRoots) {
            const created = this.engine.instantiatePrefab(prefabData, spawnPosition);
            createdRoots = this._collectSpawnedRoots(created);
        }
        const primaryRoot = createdRoots.length > 0 ? createdRoots[0] : null;
        const spawnToken = `spawn_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
        this._markRuntimeSpawnTokenOnHierarchy(createdRoots, spawnToken);
        this._applySpawnLocalRotation(createdRoots, spawnPosition, atObjectInput, !!localEnabled);
        this._syncSpawnedPhysicsTransforms(createdRoots);
        this.engine.primeRuntimeScriptsForRoots(createdRoots);

        const hasSpawnedPrefabActors = this._createdRootsContainPrefabActor(createdRoots);
        const poolEligible = this._isSpawnPoolEligible(createdRoots, {
            localEnabled: !!localEnabled,
            hasSpawnedPrefabActors
        });
        if (poolEligible) {
            this._registerSpawnedRootsIntoPool(normalizedPath, createdRoots, spawnPosition);
        }
        if (hasSpawnedPrefabActors && this.engine && this.engine.isPlaying) {
            const preserveTokenForLifetime = (Number(lifeTimeMs) || 0) > 0;
            this._scheduleRuntimeSpawnPrefabExpansion(spawnToken, runtimeState, preserveTokenForLifetime);
            this._scheduleSpawnLifetimeByToken(spawnToken, lifeTimeMs);
            this._finalizeSpawnPrefabProfile(spawnProfile, { stage: 'spawned_prefab_actor' });
        } else {
            if (this.engine && this.engine.isPlaying && createdRoots.length > 0) {
                this._stashAndHideSpawnedRoots(createdRoots);
                if (runtimeState) runtimeState._spawnHiddenPending = true;
                this._scheduleRevealSpawnedRootsWhenReady(createdRoots, normalizedPath, runtimeState, spawnProfile);
            } else if (this.engine && typeof this.engine.ensureRenderableGeometryForRoots === 'function' && createdRoots.length > 0) {
                this.engine.ensureRenderableGeometryForRoots(createdRoots).catch((error) => {
                    console.warn('[EDGE] Spawn renderable integrity check failed:', error);
                });
                this._finalizeSpawnPrefabProfile(spawnProfile, { stage: 'spawned_editor_or_nonplay' });
            } else {
                this._finalizeSpawnPrefabProfile(spawnProfile, { stage: 'spawned_no_roots_or_no_engine' });
            }
            this._scheduleSpawnLifetime(createdRoots, lifeTimeMs);
            this._clearRuntimeSpawnToken(spawnToken);
        }

        if (runtimeState) {
            runtimeState.addedObject = primaryRoot;
            runtimeState._prefabNotReadyWarned = false;
        }

        if (primaryRoot && this.engine && typeof this.engine.recordSpawnPrefabUsage === 'function') {
            this.engine.recordSpawnPrefabUsage(normalizedPath, 1);
        }

        return primaryRoot;
    }

    _getWorldPositionVector(target) {
        const out = new THREE.Vector3();
        const object3d = this._getTargetObject3D(target);
        if (object3d && typeof object3d.getWorldPosition === 'function') {
            object3d.getWorldPosition(out);
            return out;
        }
        if (target && target.position) {
            out.set(
                Number(target.position.x) || 0,
                Number(target.position.y) || 0,
                Number(target.position.z) || 0
            );
        }
        return out;
    }

    _getTargetObject3D(target) {
        if (!target) return null;
        if (target.mesh && typeof target.mesh.updateMatrixWorld === 'function') return target.mesh;
        if (target.isObject3D || typeof target.getWorldPosition === 'function') return target;
        return null;
    }

    _setWorldPositionVector(target, worldPos) {
        const object3d = this._getTargetObject3D(target);
        if (!object3d || !worldPos) return;
        const next = worldPos.clone();
        const parent = object3d.parent;
        if (parent && parent.type !== 'Scene') {
            parent.updateMatrixWorld(true);
            parent.worldToLocal(next);
        }
        object3d.position.copy(next);
        object3d.updateMatrixWorld(true);
        if (target && target.syncPhysicsToMesh) target.syncPhysicsToMesh();
    }

    _setWorldOrientationEuler(target, ex, ey, ez) {
        const object3d = this._getTargetObject3D(target);
        if (!object3d) return;
        const worldQuat = new THREE.Quaternion().setFromEuler(
            new THREE.Euler(Number(ex) || 0, Number(ey) || 0, Number(ez) || 0, 'XYZ')
        );
        const localQuat = worldQuat.clone();
        const parent = object3d.parent;
        if (parent && parent.type !== 'Scene') {
            parent.updateMatrixWorld(true);
            const parentQuat = new THREE.Quaternion();
            parent.getWorldQuaternion(parentQuat);
            localQuat.premultiply(parentQuat.invert());
        }
        object3d.quaternion.copy(localQuat);
        object3d.updateMatrixWorld(true);
        if (target && target.syncPhysicsToMesh) target.syncPhysicsToMesh();
    }

    _setWorldQuaternion(target, worldQuat) {
        const object3d = this._getTargetObject3D(target);
        if (!object3d || !(worldQuat instanceof THREE.Quaternion)) return;
        const localQuat = worldQuat.clone();
        const parent = object3d.parent;
        if (parent && parent.type !== 'Scene') {
            parent.updateMatrixWorld(true);
            const parentQuat = new THREE.Quaternion();
            parent.getWorldQuaternion(parentQuat);
            localQuat.premultiply(parentQuat.invert());
        }
        object3d.quaternion.copy(localQuat.normalize());
        object3d.updateMatrixWorld(true);
        if (target && target.syncPhysicsToMesh) target.syncPhysicsToMesh();
    }

    _getRigidBodyColliders(target) {
        const colliders = [];
        if (!target || !target.body || !this.engine || !this.engine.physicsWorld) return colliders;

        try {
            if (typeof this.engine.physicsWorld.getRigidBodyColliders === 'function') {
                const result = this.engine.physicsWorld.getRigidBodyColliders(target.body);
                if (Array.isArray(result)) return result.filter(Boolean);
                if (result && typeof result[Symbol.iterator] === 'function') return Array.from(result).filter(Boolean);
                if (result) colliders.push(result);
            }
        } catch (_e) {
            // Fallbacks below
        }

        try {
            if (typeof target.body.numColliders === 'function' && typeof target.body.collider === 'function') {
                const total = target.body.numColliders() || 0;
                for (let i = 0; i < total; i++) {
                    const collider = target.body.collider(i);
                    if (collider) colliders.push(collider);
                }
            }
        } catch (_e) {
            // Ignore if API is unavailable in this Rapier build.
        }

        return colliders.filter(Boolean);
    }

    _setGhostState(target, ghostEnabled) {
        if (!target) return;
        const enableGhost = !!ghostEnabled;
        let sensorApplied = false;

        const colliders = this._getRigidBodyColliders(target);
        colliders.forEach((collider) => {
            if (collider && typeof collider.setSensor === 'function') {
                collider.setSensor(enableGhost);
                sensorApplied = true;
            }
        });

        if (sensorApplied) return;
        if (!target.initPhysicsBody || !this.engine) return;

        if (enableGhost) {
            if (target.physicsType !== 'TRIGGER') {
                target._EDGE_prevPhysicsType = target.physicsType || 'STATIC';
                target.physicsType = 'TRIGGER';
                target.initPhysicsBody(this.engine);
            }
            return;
        }

        if (target.physicsType === 'TRIGGER') {
            target.physicsType = target._EDGE_prevPhysicsType || 'STATIC';
            target.initPhysicsBody(this.engine);
        }
    }

    _setSuspendState(target, suspendEnabled) {
        if (!target || !target.body) return;
        const suspend = !!suspendEnabled;
        const body = target.body;

        if (typeof body.setEnabled === 'function') {
            body.setEnabled(!suspend);
        }

        if (suspend) {
            if (target.physicsType !== 'CHARACTER' && typeof body.setLinvel === 'function') body.setLinvel({ x: 0, y: 0, z: 0 }, true);
            if (target.physicsType !== 'CHARACTER' && typeof body.setAngvel === 'function') body.setAngvel({ x: 0, y: 0, z: 0 }, true);
            if (typeof body.sleep === 'function') body.sleep();
            return;
        }

        if (typeof body.wakeUp === 'function') body.wakeUp();
    }

    _setObjectVisibility(target, notVisible, includeChildren) {
        const object3d = this._getTargetObject3D(target);
        if (!object3d) return;
        const invisible = !!notVisible;

        const applyObjectVisibility = (go) => {
            const goObject3D = this._getTargetObject3D(go);
            if (!goObject3D) return;
            if (go && Object.prototype.hasOwnProperty.call(go, 'runtimeInvisible')) go.runtimeInvisible = invisible;
            else if (go && Object.prototype.hasOwnProperty.call(go, 'invisible')) go.invisible = invisible;
            goObject3D.visible = !invisible;
        };

        applyObjectVisibility(target);
        if (!includeChildren) return;

        object3d.traverse((node) => {
            if (!node || !node.userData) return;
            const go = node.userData.gameObject;
            if (!go || go === target) return;
            applyObjectVisibility(go);
        });
    }

    _applyTorqueVector(target, tx, ty, tz, localSpace = false) {
        if (!target || !target.body) return;
        if (target.physicsType === 'CHARACTER') return;
        let torque = new THREE.Vector3(Number(tx) || 0, Number(ty) || 0, Number(tz) || 0);

        if (localSpace && target.mesh) {
            const q = new THREE.Quaternion();
            target.mesh.getWorldQuaternion(q);
            torque.applyQuaternion(q);
        }

        if (typeof target.body.wakeUp === 'function') target.body.wakeUp();
        if (typeof target.body.applyTorqueImpulse === 'function') {
            target.body.applyTorqueImpulse({ x: torque.x, y: torque.y, z: torque.z }, true);
            return;
        }
        if (typeof target.body.addTorque === 'function') {
            target.body.addTorque({ x: torque.x, y: torque.y, z: torque.z }, true);
            return;
        }
        if (typeof target.body.setAngvel === 'function') {
            let current = { x: 0, y: 0, z: 0 };
            if (typeof target.body.angvel === 'function') {
                const av = target.body.angvel() || current;
                current = { x: Number(av.x) || 0, y: Number(av.y) || 0, z: Number(av.z) || 0 };
            }
            target.body.setAngvel({
                x: current.x + torque.x,
                y: current.y + torque.y,
                z: current.z + torque.z
            }, true);
        }
    }

    _applySetValue(target, valueType, valueVec, influence = 1) {
        const object3d = this._getTargetObject3D(target);
        if (!object3d) return;
        const vx = Number(valueVec && valueVec.x) || 0;
        const vy = Number(valueVec && valueVec.y) || 0;
        const vz = Number(valueVec && valueVec.z) || 0;
        const type = String(valueType || 'World Position');
        const logic = this.engine ? this.engine.logic : null;
        const alpha = THREE.MathUtils.clamp(Number.isFinite(Number(influence)) ? Number(influence) : 1, 0, 1);
        const blendVector = (current, desired) => current.clone().lerp(desired, alpha);

        const markTransformChanged = (options = null) => {
            object3d.updateMatrixWorld(true);
            const shouldRebuildCollider = !!(options && options.rebuildCollider);
            if (
                shouldRebuildCollider
                && target
                && target.physicsType !== 'NONE'
                && typeof target.initPhysicsBody === 'function'
            ) {
                target.initPhysicsBody(this.engine);
                return;
            }
            if (target && target.syncPhysicsToMesh) target.syncPhysicsToMesh();
        };

        if (type === 'Color') {
            const r = Math.max(0, Math.min(1, vx));
            const g = Math.max(0, Math.min(1, vy));
            const b = Math.max(0, Math.min(1, vz));
            object3d.traverse((obj) => {
                if (!obj || !obj.material) return;
                const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
                mats.forEach((mat) => {
                    if (mat && mat.color && typeof mat.color.setRGB === 'function') {
                        const current = mat.color.clone ? mat.color.clone() : new THREE.Color(mat.color.r || 0, mat.color.g || 0, mat.color.b || 0);
                        current.lerp(new THREE.Color(r, g, b), alpha);
                        mat.color.setRGB(current.r, current.g, current.b);
                    }
                });
            });
            return;
        }

        if (type === 'World Velocity') {
            if (EDGE) {
                const current = this._readValueFromTarget(target, 'World Velocity');
                const blended = blendVector(
                    new THREE.Vector3(Number(current.x) || 0, Number(current.y) || 0, Number(current.z) || 0),
                    new THREE.Vector3(vx, vy, vz)
                );
                logic._objects.setVelocity(target, blended.x, blended.y, blended.z, true);
            }
            return;
        }
        if (type === 'Local Velocity') {
            if (EDGE) {
                const current = this._readValueFromTarget(target, 'Local Velocity');
                const blended = blendVector(
                    new THREE.Vector3(Number(current.x) || 0, Number(current.y) || 0, Number(current.z) || 0),
                    new THREE.Vector3(vx, vy, vz)
                );
                logic._objects.setVelocity(target, blended.x, blended.y, blended.z, false);
            }
            return;
        }
        if (type === 'World Torque') {
            this._applyTorqueVector(target, vx * alpha, vy * alpha, vz * alpha, false);
            return;
        }
        if (type === 'Local Torque') {
            this._applyTorqueVector(target, vx * alpha, vy * alpha, vz * alpha, true);
            return;
        }
        if (type === 'Scale') {
            const blended = blendVector(object3d.scale.clone(), new THREE.Vector3(vx, vy, vz));
            object3d.scale.copy(blended);
            markTransformChanged({ rebuildCollider: true });
            return;
        }
        if (type === 'Local Angle') {
            const desiredQuat = new THREE.Quaternion().setFromEuler(
                new THREE.Euler(
                    THREE.MathUtils.degToRad(vx),
                    THREE.MathUtils.degToRad(vy),
                    THREE.MathUtils.degToRad(vz),
                    'XYZ'
                )
            );
            object3d.quaternion.copy(object3d.quaternion.clone().slerp(desiredQuat, alpha).normalize());
            markTransformChanged();
            return;
        }
        if (type === 'Local Orientation') {
            const desiredQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(vx, vy, vz, 'XYZ'));
            object3d.quaternion.copy(object3d.quaternion.clone().slerp(desiredQuat, alpha).normalize());
            markTransformChanged();
            return;
        }
        if (type === 'Global Angle') {
            const currentWorldQuat = new THREE.Quaternion();
            object3d.getWorldQuaternion(currentWorldQuat);
            const desiredWorldQuat = new THREE.Quaternion().setFromEuler(
                new THREE.Euler(
                    THREE.MathUtils.degToRad(vx),
                    THREE.MathUtils.degToRad(vy),
                    THREE.MathUtils.degToRad(vz),
                    'XYZ'
                )
            );
            this._setWorldQuaternion(target, currentWorldQuat.slerp(desiredWorldQuat, alpha).normalize());
            return;
        }
        if (type === 'World Orientation') {
            const currentWorldQuat = new THREE.Quaternion();
            object3d.getWorldQuaternion(currentWorldQuat);
            const desiredWorldQuat = new THREE.Quaternion().setFromEuler(new THREE.Euler(vx, vy, vz, 'XYZ'));
            this._setWorldQuaternion(target, currentWorldQuat.slerp(desiredWorldQuat, alpha).normalize());
            return;
        }
        if (type === 'Local Position' || type === 'Local Transform') {
            const blended = blendVector(object3d.position.clone(), new THREE.Vector3(vx, vy, vz));
            object3d.position.copy(blended);
            markTransformChanged();
            return;
        }
        if (type === 'World Position' || type === 'World Transform') {
            const currentWorldPos = this._getWorldPositionVector(target);
            const blended = blendVector(currentWorldPos, new THREE.Vector3(vx, vy, vz));
            this._setWorldPositionVector(target, blended);
            return;
        }
    }

    _readTargetDimensions(target) {
        const fallback = { x: 0, y: 0, z: 0 };
        const mesh = this._getTargetObject3D(target);
        if (!mesh) return fallback;

        mesh.updateMatrixWorld(true);
        const bounds = new THREE.Box3();
        const tempBounds = new THREE.Box3();
        let hasBounds = false;

        const includeMeshBounds = (node) => {
            if (!node || !node.isMesh || !node.geometry) return;
            if (!node.geometry.boundingBox && typeof node.geometry.computeBoundingBox === 'function') {
                node.geometry.computeBoundingBox();
            }
            if (!node.geometry.boundingBox) return;
            tempBounds.copy(node.geometry.boundingBox).applyMatrix4(node.matrixWorld);
            if (!hasBounds) {
                bounds.copy(tempBounds);
                hasBounds = true;
            } else {
                bounds.union(tempBounds);
            }
        };

        const traverseOwned = (node) => {
            if (!node) return;
            const ownerRef = node.userData ? node.userData.gameObject : null;
            if (ownerRef && target && ownerRef !== target) return;
            includeMeshBounds(node);
            if (!Array.isArray(node.children)) return;
            for (let i = 0; i < node.children.length; i++) {
                traverseOwned(node.children[i]);
            }
        };

        traverseOwned(mesh);
        if (!hasBounds) return fallback;

        const size = new THREE.Vector3();
        bounds.getSize(size);
        return {
            x: Number(size.x) || 0,
            y: Number(size.y) || 0,
            z: Number(size.z) || 0
        };
    }

    _readValueFromTarget(target, valueType) {
        const fallback = { x: 0, y: 0, z: 0 };
        const mesh = this._getTargetObject3D(target);
        if (!mesh) return fallback;

        const type = String(valueType || 'World Position');

        if (type === 'Color') {
            let sampledColor = null;
            mesh.traverse((obj) => {
                if (sampledColor || !obj || !obj.material) return;
                const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
                for (const mat of mats) {
                    if (mat && mat.color && typeof mat.color.r === 'number') {
                        sampledColor = { x: mat.color.r, y: mat.color.g, z: mat.color.b };
                        break;
                    }
                }
            });
            return sampledColor || fallback;
        }

        if (type === 'World Velocity' || type === 'Local Velocity') {
            let vel = new THREE.Vector3(0, 0, 0);
            if (target.body && typeof target.body.linvel === 'function') {
                const raw = target.body.linvel() || { x: 0, y: 0, z: 0 };
                vel.set(Number(raw.x) || 0, Number(raw.y) || 0, Number(raw.z) || 0);
            }

            if (type === 'Local Velocity') {
                const worldQuat = new THREE.Quaternion();
                mesh.getWorldQuaternion(worldQuat);
                vel.applyQuaternion(worldQuat.invert());
            }

            return { x: vel.x, y: vel.y, z: vel.z };
        }

        if (type === 'World Torque' || type === 'Local Torque') {
            let angVel = new THREE.Vector3(0, 0, 0);
            if (target.body && typeof target.body.angvel === 'function') {
                const raw = target.body.angvel() || { x: 0, y: 0, z: 0 };
                angVel.set(Number(raw.x) || 0, Number(raw.y) || 0, Number(raw.z) || 0);
            }

            if (type === 'Local Torque') {
                const worldQuat = new THREE.Quaternion();
                mesh.getWorldQuaternion(worldQuat);
                angVel.applyQuaternion(worldQuat.invert());
            }

            return { x: angVel.x, y: angVel.y, z: angVel.z };
        }

        if (type === 'Scale') {
            return {
                x: Number(mesh.scale.x) || 0,
                y: Number(mesh.scale.y) || 0,
                z: Number(mesh.scale.z) || 0
            };
        }

        if (type === 'Get Dimensions' || type === 'Dimensions') {
            return this._readTargetDimensions(target);
        }

        if (type === 'Local Angle') {
            return {
                x: this._normalizeAngleDegrees(mesh.rotation ? mesh.rotation.x : 0),
                y: this._normalizeAngleDegrees(mesh.rotation ? mesh.rotation.y : 0),
                z: this._normalizeAngleDegrees(mesh.rotation ? mesh.rotation.z : 0)
            };
        }

        if (type === 'Local Orientation') {
            return {
                x: Number(mesh.rotation.x) || 0,
                y: Number(mesh.rotation.y) || 0,
                z: Number(mesh.rotation.z) || 0
            };
        }

        if (type === 'World Orientation') {
            const worldQuat = new THREE.Quaternion();
            mesh.getWorldQuaternion(worldQuat);
            const euler = new THREE.Euler().setFromQuaternion(worldQuat, 'XYZ');
            return {
                x: Number(euler.x) || 0,
                y: Number(euler.y) || 0,
                z: Number(euler.z) || 0
            };
        }

        if (type === 'Global Angle') {
            const worldQuat = new THREE.Quaternion();
            mesh.getWorldQuaternion(worldQuat);
            const euler = new THREE.Euler().setFromQuaternion(worldQuat, 'XYZ');
            return {
                x: this._normalizeAngleDegrees(euler.x),
                y: this._normalizeAngleDegrees(euler.y),
                z: this._normalizeAngleDegrees(euler.z)
            };
        }

        if (type === 'Local Position' || type === 'Local Transform') {
            return {
                x: Number(mesh.position.x) || 0,
                y: Number(mesh.position.y) || 0,
                z: Number(mesh.position.z) || 0
            };
        }

        if (type === 'World Position' || type === 'World Transform') {
            const worldPos = this._getWorldPositionVector(target);
            return {
                x: Number(worldPos.x) || 0,
                y: Number(worldPos.y) || 0,
                z: Number(worldPos.z) || 0
            };
        }

        return fallback;
    }

    _composeAxisMaskedVector(target, axisMode, allValue, singleValue, valueType) {
        const current = this._readValueFromTarget(target, valueType);
        const mode = String(axisMode || 'XYZ').trim().toUpperCase();
        if (mode === 'X') {
            return {
                x: Number(singleValue) || 0,
                y: Number(current.y) || 0,
                z: Number(current.z) || 0
            };
        }
        if (mode === 'Y') {
            return {
                x: Number(current.x) || 0,
                y: Number(singleValue) || 0,
                z: Number(current.z) || 0
            };
        }
        if (mode === 'Z') {
            return {
                x: Number(current.x) || 0,
                y: Number(current.y) || 0,
                z: Number(singleValue) || 0
            };
        }
        return {
            x: Number(allValue && allValue.x) || 0,
            y: Number(allValue && allValue.y) || 0,
            z: Number(allValue && allValue.z) || 0
        };
    }

    _getRuntimeFlowState(node, logicData) {
        if (!this.gameObject || !node) return {};
        if (!this.gameObject._EDGE_node_data) this.gameObject._EDGE_node_data = new Map();

        let state = this.gameObject._EDGE_node_data.get(node.id);
        if (!state || typeof state !== 'object') {
            state = {};
            this.gameObject._EDGE_node_data.set(node.id, state);
        }

        const activeState = (this.context && this.context.activeLogicStateId)
            ? this.context.activeLogicStateId
            : (
                (this.context && this.context.script && this.context.script.state)
                    ? this.context.script.state.activeStateId
                    : (this.gameObject._logicStates ? this.gameObject._logicStates.get(logicData) : null)
            );

        if (state._flowStateId !== activeState) {
            state._flowStateId = activeState;
            delete state.done;
            delete state.lastSeenFrame;
            delete state.isOpen;
            delete state.nextIsA;
            delete state.andPulseFrames;
            delete state.andPulseFrameId;
        }

        return state;
    }

    _toComparableNumber(value) {
        if (typeof value === 'number') return Number.isFinite(value) ? value : null;
        if (typeof value === 'boolean') return value ? 1 : 0;
        if (typeof value === 'string') {
            const trimmed = value.trim();
            if (!trimmed) return null;
            const parsed = Number(trimmed);
            return Number.isFinite(parsed) ? parsed : null;
        }
        return null;
    }

    _toComparableString(value) {
        if (value === undefined || value === null) return '';
        if (typeof value === 'string') return value;
        if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'bigint') {
            return String(value);
        }
        if (typeof value === 'object') {
            if (typeof value.name === 'string' && value.name.trim()) return value.name;
            if (typeof value.uuid === 'string' && value.uuid.trim()) return value.uuid;
            if (typeof value.id === 'string' && value.id.trim()) return value.id;
            if (typeof value.id === 'number' && Number.isFinite(value.id)) return String(value.id);
            try {
                const json = JSON.stringify(value);
                if (typeof json === 'string' && json.length) return json;
            } catch (_) {
                // Fall through to default string conversion when circular structures exist.
            }
        }
        return String(value);
    }

    _asLogicBoolean(value) {
        if (typeof value === 'boolean') return value;
        return Number(value) !== 0;
    }

    _resolveLocalPlanarFrontAxis(axisName) {
        const axis = String(axisName || '-Z Axis').trim();
        if (axis === '+X Axis') return new THREE.Vector3(1, 0, 0);
        if (axis === '-X Axis') return new THREE.Vector3(-1, 0, 0);
        if (axis === '+Z Axis') return new THREE.Vector3(0, 0, 1);
        return new THREE.Vector3(0, 0, -1);
    }

    _faceTarget2D(target, focus, options = {}) {
        const object3d = this._getTargetObject3D(target);
        if (!object3d || !focus) return false;

        const worldPos = this._getWorldPositionVector(target);
        const flatDirection = focus.clone().sub(worldPos);
        flatDirection.y = 0;
        if (flatDirection.lengthSq() <= 1e-10) return false;
        flatDirection.normalize();

        const planarFocus = worldPos.clone().add(flatDirection);
        const tempObject = new THREE.Object3D();
        tempObject.position.copy(worldPos);
        tempObject.lookAt(planarFocus);

        const frontVector = this._resolveLocalPlanarFrontAxis(options.frontAxis);
        const desiredWorldQuat = tempObject.quaternion.clone();
        const frontOffset = new THREE.Quaternion().setFromUnitVectors(frontVector, new THREE.Vector3(0, 0, -1));
        desiredWorldQuat.multiply(frontOffset).normalize();

        const currentWorldQuat = new THREE.Quaternion();
        object3d.getWorldQuaternion(currentWorldQuat);

        const weightRaw = Number(options.influence);
        let alpha = THREE.MathUtils.clamp(Number.isFinite(weightRaw) ? weightRaw : 1, 0, 1);
        const turnSpeed = Math.max(0, Number(options.turnSpeed) || 0);
        if (turnSpeed > 0) {
            const dt = this.engine && this.engine.time ? Number(this.engine.time.deltaTime) || 0 : 0;
            const angle = currentWorldQuat.angleTo(desiredWorldQuat);
            if (angle > 1e-5 && dt > 0) {
                const maxStep = THREE.MathUtils.degToRad(turnSpeed) * dt;
                alpha = Math.min(alpha, THREE.MathUtils.clamp(maxStep / angle, 0, 1));
            }
        }

        const nextQuat = currentWorldQuat.clone().slerp(desiredWorldQuat, alpha).normalize();
        this._setWorldQuaternion(target, nextQuat);
        return true;
    }

    _normalizeAngleDegrees(angleRadians) {
        let angle = THREE.MathUtils.radToDeg(Number(angleRadians) || 0);
        angle %= 360;
        if (angle < 0) angle += 360;
        return angle;
    }

    _buildRelativePlanarBasis(target, frontAxis = '-Z Axis', upAxis = '+Y Axis') {
        const object3d = this._getTargetObject3D(target);
        if (!object3d) return null;

        const forwardAxisVector = this._resolveAxisVector(frontAxis, target);
        const upAxisVector = this._resolveAxisVector(upAxis, target);
        const forward = new THREE.Vector3(
            Number(forwardAxisVector.x) || 0,
            Number(forwardAxisVector.y) || 0,
            Number(forwardAxisVector.z) || 0
        );
        const up = new THREE.Vector3(
            Number(upAxisVector.x) || 0,
            Number(upAxisVector.y) || 0,
            Number(upAxisVector.z) || 0
        );

        if (forward.lengthSq() <= 1e-10 || up.lengthSq() <= 1e-10) return null;
        up.normalize();
        forward.projectOnPlane(up);
        if (forward.lengthSq() <= 1e-10) return null;
        forward.normalize();

        const right = new THREE.Vector3().crossVectors(forward, up);
        if (right.lengthSq() <= 1e-10) return null;
        right.normalize();

        return { forward, right, up };
    }

    _readAngleByTarget(referenceTarget, compareTarget, frontAxis = '-Z Axis', upAxis = '+Y Axis') {
        const basis = this._buildRelativePlanarBasis(referenceTarget, frontAxis, upAxis);
        const referencePos = this._getWorldPositionVector(referenceTarget);
        const comparePos = this._getWorldPositionVector(compareTarget);
        const delta = comparePos.sub(referencePos);
        if (!basis || delta.lengthSq() <= 1e-10) return 0;
        delta.projectOnPlane(basis.up);
        if (delta.lengthSq() <= 1e-10) return 0;
        delta.normalize();
        const angleRadians = Math.atan2(delta.dot(basis.right), delta.dot(basis.forward));
        return this._normalizeAngleDegrees(angleRadians);
    }

    _estimateActionFrameRate(action) {
        return this.actionPlayback.estimateActionFrameRate(action);
    }

    _getPlayActionStatus(target, actionName, nodeData = null) {
        return this.actionPlayback.getPlayActionStatus(target, actionName, nodeData);
    }

    _updatePlayActionNodeOutputs(node, target, actionName, executionSerial = null) {
        if (!node.data) node.data = {};
        const serial = Number(executionSerial);
        if (Number.isFinite(serial) && serial > 0) {
            const seenSerial = Number(node.data._EDGEPlayActionStatusSerial);
            if (Number.isFinite(seenSerial) && seenSerial === serial) return;
            node.data._EDGEPlayActionStatusSerial = serial;
        }
        const status = this._getPlayActionStatus(target, actionName, node.data);
        node.data.currentFrame = Number(status.currentFrame) || 0;
        node.data.finished = !!status.finished;
    }

    _isGameObjectReferenceValid(target) {
        if (!target) return false;
        if (this.engine && this.engine.globalLogicHost && target === this.engine.globalLogicHost) return true;
        const runtimeObjects = Array.isArray(this.engine && this.engine.gameObjects) ? this.engine.gameObjects : [];
        return runtimeObjects.includes(target);
    }

    _resolveAxisVector(axisName, target) {
        const axis = String(axisName || '+X Axis');
        const out = new THREE.Vector3(1, 0, 0);
        if (axis === '-X Axis') out.set(-1, 0, 0);
        else if (axis === '+Y Axis') out.set(0, 1, 0);
        else if (axis === '-Y Axis') out.set(0, -1, 0);
        else if (axis === '+Z Axis') out.set(0, 0, 1);
        else if (axis === '-Z Axis') out.set(0, 0, -1);

        const object3d = this._getTargetObject3D(target);
        if (object3d) {
            const worldQuat = new THREE.Quaternion();
            object3d.getWorldQuaternion(worldQuat);
            out.applyQuaternion(worldQuat).normalize();
        }

        return { x: out.x, y: out.y, z: out.z };
    }

    _normalizeModelInputPath(modelRef) {
        if (modelRef === undefined || modelRef === null) return null;
        let normalized = String(modelRef).trim().replace(/\\/g, '/');
        if (!normalized) return null;
        const basename = normalized.split('/').pop() || normalized;
        const hasExtension = /\.[a-z0-9]+$/i.test(basename);
        if (hasExtension) {
            if (!normalized.toLowerCase().endsWith('.model')) return null;
        } else {
            normalized += '.model';
        }

        const isAbsolute = /^[a-zA-Z]:/.test(normalized) || normalized.startsWith('//');
        const hasFolder = normalized.includes('/');
        const isEnginePath = normalized.startsWith('engine/');
        if (!isAbsolute && !hasFolder && !isEnginePath) normalized = 'models/' + normalized;
        return normalized;
    }

    _resolveModelAssetPath(modelRef) {
        const normalized = this._normalizeModelInputPath(modelRef);
        if (!normalized) return null;

        const isAbsolute = /^[a-zA-Z]:/.test(normalized) || normalized.startsWith('//');
        const isEnginePath = normalized.startsWith('engine/');
        let absolute = normalized;
        if (!isAbsolute && !isEnginePath && this.engine && typeof this.engine.absolutizePath === 'function') {
            absolute = this.engine.absolutizePath(normalized);
        }
        return {
            normalized,
            absolute: String(absolute || normalized).replace(/\\/g, '/'),
            isEnginePath
        };
    }

    _normalizeReplaceMeshModelSlotReferences(persisted) {
        if (!persisted) return null;

        const rawPaths = Array.isArray(persisted)
            ? persisted
            : (Array.isArray(persisted.slotPaths)
                ? persisted.slotPaths
                : (Array.isArray(persisted.slots) ? persisted.slots : []));
        if (rawPaths.length === 0) return null;

        const slotPaths = rawPaths.map((entry) => {
            if (typeof entry !== 'string') return null;
            const trimmed = entry.trim();
            return trimmed ? trimmed.replace(/\\/g, '/') : null;
        });

        const rawNames = Array.isArray(persisted.slotNames)
            ? persisted.slotNames
            : (Array.isArray(persisted.names) ? persisted.names : []);
        const slotNames = (rawNames.length === slotPaths.length && rawNames.every((entry) => typeof entry === 'string' && entry.trim()))
            ? rawNames.map((entry) => entry.trim())
            : [];

        return { slotPaths, slotNames };
    }

    _extractReplaceMeshModelSlotReferences(modelData) {
        if (!modelData || typeof modelData !== 'object') return null;
        return this._normalizeReplaceMeshModelSlotReferences(modelData.edgeMaterialSlots);
    }

    _getCachedReplaceMeshModelSlotReferences(model, absolutePath) {
        if (this._replaceMeshModelSlotReferenceCache?.has(absolutePath)) {
            return this._normalizeReplaceMeshModelSlotReferences(
                this._replaceMeshModelSlotReferenceCache.get(absolutePath)
            );
        }
        const discoveryEntry = this.engine?.materialDiscoveryCache?.get(absolutePath);
        return this._normalizeReplaceMeshModelSlotReferences(discoveryEntry)
            || this._normalizeReplaceMeshModelSlotReferences(model?.userData?.__EDGESlotRefs);
    }

    _hasCachedReplaceMeshModelSlotReferences(model, absolutePath) {
        return !!(
            this._replaceMeshModelSlotReferenceCache?.has(absolutePath)
            || model?.userData?.__EDGESlotRefsResolved === true
            || this._normalizeReplaceMeshModelSlotReferences(
                this.engine?.materialDiscoveryCache?.get(absolutePath)
            )
        );
    }

    _rememberReplaceMeshModelSlotReferences(model, absolutePath, slotRefs) {
        const normalized = this._normalizeReplaceMeshModelSlotReferences(slotRefs);
        if (!this._replaceMeshModelSlotReferenceCache) {
            this._replaceMeshModelSlotReferenceCache = new Map();
        }
        this._replaceMeshModelSlotReferenceCache.set(absolutePath, normalized);

        if (model) {
            model.userData = model.userData || {};
            model.userData.__EDGESlotRefsResolved = true;
            if (normalized) model.userData.__EDGESlotRefs = normalized;
            else delete model.userData.__EDGESlotRefs;
        }
        return normalized;
    }

    _cloneReplaceMeshModelTemplate(model) {
        if (!model || typeof model.clone !== 'function') return model;
        return model.clone(true);
    }

    _collectReplaceMeshModelMaterialNames(model) {
        const discoveredNames = [];
        if (!model || typeof model.traverse !== 'function') return discoveredNames;

        model.traverse((node) => {
            if (!node || !node.isMesh || !node.material) return;
            const mats = Array.isArray(node.material) ? node.material : [node.material];
            mats.forEach((mat) => {
                const name = String((mat && mat.name) || 'DefaultMaterial');
                if (!discoveredNames.includes(name)) discoveredNames.push(name);
            });
        });

        return discoveredNames;
    }

    _buildReplaceMeshConventionSlotReferences(model, modelAbsolutePath) {
        const materialNames = this._collectReplaceMeshModelMaterialNames(model);
        if (!Array.isArray(materialNames) || materialNames.length === 0) return null;

        const normalizedPath = String(modelAbsolutePath || '').replace(/\\/g, '/');
        const fileName = normalizedPath.split('/').pop() || '';
        const modelName = fileName.toLowerCase().endsWith('.model')
            ? fileName.slice(0, -6)
            : fileName;
        if (!modelName) return null;

        return {
            slotPaths: materialNames.map((materialName) => `materials/${modelName}_${materialName}.mat`),
            slotNames: materialNames
        };
    }

    async _applyReplaceMeshModelSlotReferences(model, slotRefs) {
        if (!model || !slotRefs || !Array.isArray(slotRefs.slotPaths) || slotRefs.slotPaths.length === 0) return;
        if (!this.engine || typeof this.engine.loadMaterial !== 'function') return;

        const discoveredNames = this._collectReplaceMeshModelMaterialNames(model);

        const slotNames = (Array.isArray(slotRefs.slotNames) && slotRefs.slotNames.length === slotRefs.slotPaths.length)
            ? slotRefs.slotNames
            : discoveredNames;
        const slotPaths = slotRefs.slotPaths;
        const materialBySlotIndex = new Map();

        const loadJobs = slotPaths.map(async (slotPath, slotIndex) => {
            if (!slotPath) return;
            const loadedMaterial = await this.engine.loadMaterial(slotPath).catch(() => null);
            if (!loadedMaterial) return;
            materialBySlotIndex.set(slotIndex, loadedMaterial);
        });
        await Promise.all(loadJobs);

        model.traverse((node) => {
            if (!node || !node.isMesh || !node.material) return;
            const isMulti = Array.isArray(node.material);
            const mats = isMulti ? node.material : [node.material];
            const nextMats = mats.slice();

            mats.forEach((meshMat, materialIndex) => {
                const meshMatName = String((meshMat && meshMat.name) || 'DefaultMaterial');
                let slotIndex = slotNames.indexOf(meshMatName);
                if (slotIndex < 0 && slotPaths.length === mats.length) slotIndex = materialIndex;
                if (slotIndex < 0) return;

                const loadedMaterial = materialBySlotIndex.get(slotIndex);
                if (!loadedMaterial) return;
                nextMats[materialIndex] = loadedMaterial;
            });

            node.material = isMulti ? nextMats : nextMats[0];
        });
    }

    async _fetchReplaceMeshModelData(resolved) {
        const isAbsoluteEnginePath = /^[a-zA-Z]:/.test(resolved.absolute) && resolved.absolute.includes('/engine/');
        const fetchUrl = (resolved.isEnginePath && !isAbsoluteEnginePath)
            ? resolved.absolute
            : `/fs/read?path=${encodeURIComponent(resolved.absolute)}`;

        const response = await fetch(fetchUrl);
        if (!response.ok) throw new Error(`HTTP ${response.status} loading model ${resolved.absolute}`);
        return response.json();
    }

    async _loadModelAssetForReplaceMesh(modelRef) {
        const resolved = this._resolveModelAssetPath(modelRef);
        if (!resolved) return null;

        const cacheKey = resolved.absolute;
        if (this.engine && this.engine.assetCache && this.engine.assetCache.has(cacheKey)) {
            const cachedTemplate = this.engine.assetCache.get(cacheKey);
            if (cachedTemplate && typeof cachedTemplate.traverse === 'function') {
                const model = this._cloneReplaceMeshModelTemplate(cachedTemplate);
                let slotRefs = this._getCachedReplaceMeshModelSlotReferences(cachedTemplate, cacheKey);
                if (!this._hasCachedReplaceMeshModelSlotReferences(cachedTemplate, cacheKey)) {
                    try {
                        const modelData = await this._fetchReplaceMeshModelData(resolved);
                        slotRefs = this._rememberReplaceMeshModelSlotReferences(
                            cachedTemplate,
                            cacheKey,
                            this._extractReplaceMeshModelSlotReferences(modelData)
                        );
                    } catch (_error) {
                    }
                }
                slotRefs = slotRefs || this._buildReplaceMeshConventionSlotReferences(model, resolved.absolute);
                this._rememberReplaceMeshModelSlotReferences(cachedTemplate, cacheKey, slotRefs);
                if (slotRefs) {
                    await this._applyReplaceMeshModelSlotReferences(model, slotRefs);
                    model.userData = model.userData || {};
                    model.userData.__EDGESlotRefs = slotRefs;
                }
                return model;
            }
        }

        if (!this._replaceMeshModelPending) this._replaceMeshModelPending = new Map();
        if (this._replaceMeshModelPending.has(cacheKey)) {
            return this._replaceMeshModelPending.get(cacheKey);
        }

        const loadPromise = (async () => {
            const modelData = await this._fetchReplaceMeshModelData(resolved);
            const loader = new THREE.ObjectLoader();
            const modelTemplate = loader.parse(modelData);
            const slotRefs = this._rememberReplaceMeshModelSlotReferences(
                modelTemplate,
                cacheKey,
                this._extractReplaceMeshModelSlotReferences(modelData)
                || this._buildReplaceMeshConventionSlotReferences(modelTemplate, resolved.absolute)
            );
            if (this.engine && this.engine.assetCache) this.engine.assetCache.set(cacheKey, modelTemplate);

            const model = this._cloneReplaceMeshModelTemplate(modelTemplate);
            if (slotRefs) {
                await this._applyReplaceMeshModelSlotReferences(model, slotRefs);
                model.userData = model.userData || {};
                model.userData.__EDGESlotRefs = slotRefs;
            }
            return model;
        })().finally(() => {
            if (this._replaceMeshModelPending) this._replaceMeshModelPending.delete(cacheKey);
        });

        this._replaceMeshModelPending.set(cacheKey, loadPromise);
        return loadPromise;
    }

    _findRenderableNodeByName(root, meshName) {
        if (!root || typeof root.traverse !== 'function') return null;
        const requested = String(meshName || '').trim();
        let firstRenderable = null;
        let exact = null;
        let caseInsensitive = null;
        const requestedLower = requested.toLowerCase();

        root.traverse((node) => {
            if (!node || (!node.isMesh && !node.isSkinnedMesh)) return;
            if (!firstRenderable) firstRenderable = node;
            const name = String(node.name || '');
            if (!requested) return;
            if (!exact && name === requested) exact = node;
            if (!caseInsensitive && name.toLowerCase() === requestedLower) caseInsensitive = node;
        });

        if (!requested) return firstRenderable;
        return exact || caseInsensitive || null;
    }

    _findReplaceMeshNodeByName(root, nodeName) {
        if (!root || typeof root.traverse !== 'function') return null;
        const requested = String(nodeName || '').trim();
        if (!requested) return null;
        const requestedLower = requested.toLowerCase();
        let exact = null;
        let caseInsensitive = null;
        root.traverse((node) => {
            if (!node) return;
            const name = String(node.name || '');
            if (!exact && name === requested) exact = node;
            if (!caseInsensitive && name.toLowerCase() === requestedLower) caseInsensitive = node;
        });
        return exact || caseInsensitive || null;
    }

    _cloneMaterialSet(materialRef) {
        return prepareReplaceMeshMaterialSet(materialRef, this.engine);
    }

    _syncReplaceMeshMaterialRuntimeState(root) {
        if (!root || typeof root.traverse !== 'function' || !this.engine) return;

        root.traverse((node) => {
            if (!node || (!node.isMesh && !node.isSkinnedMesh) || !node.material) return;
            const materials = Array.isArray(node.material) ? node.material : [node.material];
            materials.forEach((material) => {
                if (!material) return;
                if (typeof this.engine.ensureMaterialLightingOverride === 'function') {
                    this.engine.ensureMaterialLightingOverride(material);
                }
                if (typeof this.engine.applyMaterialRenderPriority === 'function') {
                    this.engine.applyMaterialRenderPriority(material);
                }
            });

            const primaryMaterial = materials.find(Boolean) || null;
            if (primaryMaterial?.customDepthMaterial) node.customDepthMaterial = primaryMaterial.customDepthMaterial;
            else if (node.customDepthMaterial) delete node.customDepthMaterial;
            if (primaryMaterial?.customDistanceMaterial) node.customDistanceMaterial = primaryMaterial.customDistanceMaterial;
            else if (node.customDistanceMaterial) delete node.customDistanceMaterial;

            if (typeof this.engine._applyNodeShadowStateFromMaterials === 'function') {
                this.engine._applyNodeShadowStateFromMaterials(node);
            }
            if (typeof this.engine._applyNodeRenderPriorityFromMaterials === 'function') {
                this.engine._applyNodeRenderPriorityFromMaterials(node);
            }
            if (typeof this.engine._ensureMaterialFaceOrientationRenderBinding === 'function') {
                this.engine._ensureMaterialFaceOrientationRenderBinding(node);
            }
            if (typeof this.engine._ensureShaderGraphObjectInfoRenderBinding === 'function') {
                this.engine._ensureShaderGraphObjectInfoRenderBinding(node);
            }
        });
    }

    _disposeReplaceMeshRuntimeNode(root) {
        if (!root?.userData?.__edgeReplaceMeshRuntimeGenerated) return false;

        if (root.geometry && typeof root.geometry.dispose === 'function') {
            root.geometry.dispose();
        }
        releaseReplaceMeshMaterialSet(root.material, this.engine);
        return true;
    }

    _getTargetSkeletonForReplacement(targetObject, targetMesh) {
        if (targetMesh && targetMesh.isSkinnedMesh && targetMesh.skeleton) return targetMesh.skeleton;
        if (!targetObject || !targetObject.mesh || typeof targetObject.mesh.traverse !== 'function') return null;

        let skeleton = null;
        targetObject.mesh.traverse((node) => {
            if (skeleton) return;
            if (node && node.isSkinnedMesh && node.skeleton) skeleton = node.skeleton;
        });
        return skeleton;
    }

    _getSourceBoneNamesForSkinRemap(sourceMesh) {
        if (sourceMesh?.isSkinnedMesh && Array.isArray(sourceMesh?.skeleton?.bones) && sourceMesh.skeleton.bones.length > 0) {
            return sourceMesh.skeleton.bones.map((bone) => String(bone?.name || ''));
        }

        const vertexGroups = sourceMesh?.userData?.EDGEVertexGroups;
        if (vertexGroups && Array.isArray(vertexGroups.boneNames) && vertexGroups.boneNames.length > 0) {
            return vertexGroups.boneNames.map((boneName) => String(boneName || ''));
        }

        return [];
    }

    _remapSkinWeightsToTargetSkeleton(sourceMesh, geometry, targetSkeleton) {
        if (!sourceMesh || !geometry || !targetSkeleton) {
            return { compatible: false, ratio: 0, mappedInfluences: 0, totalInfluences: 0 };
        }

        const skinIndex = geometry.getAttribute('skinIndex');
        const skinWeight = geometry.getAttribute('skinWeight');
        if (!skinIndex || !skinWeight || !skinIndex.array || !skinWeight.array) {
            return { compatible: false, ratio: 0, mappedInfluences: 0, totalInfluences: 0 };
        }

        const sourceBoneNames = this._getSourceBoneNamesForSkinRemap(sourceMesh);
        const targetBones = Array.isArray(targetSkeleton.bones) ? targetSkeleton.bones : [];
        if (sourceBoneNames.length === 0 || targetBones.length === 0) {
            return { compatible: false, ratio: 0, mappedInfluences: 0, totalInfluences: 0 };
        }

        const targetBoneByName = new Map();
        targetBones.forEach((bone, index) => {
            if (!bone || !bone.name) return;
            if (!targetBoneByName.has(bone.name)) targetBoneByName.set(bone.name, index);
        });

        const idxArr = skinIndex.array;
        const weightArr = skinWeight.array;
        const stride = skinIndex.itemSize || 4;
        const vertexCount = Math.floor(idxArr.length / stride);

        let mappedInfluences = 0;
        let totalInfluences = 0;

        for (let vertex = 0; vertex < vertexCount; vertex++) {
            const base = vertex * stride;
            let weightSum = 0;

            for (let c = 0; c < stride; c++) {
                const i = base + c;
                const w = Number(weightArr[i]) || 0;
                if (w <= 0) {
                    idxArr[i] = 0;
                    continue;
                }

                totalInfluences++;
                const sourceBoneIndex = Math.max(0, Math.floor(Number(idxArr[i]) || 0));
                const sourceBoneName = sourceBoneNames[sourceBoneIndex];
                const mappedIndex = sourceBoneName && targetBoneByName.has(sourceBoneName)
                    ? targetBoneByName.get(sourceBoneName)
                    : -1;

                if (mappedIndex >= 0) {
                    idxArr[i] = mappedIndex;
                    mappedInfluences++;
                    weightSum += w;
                } else {
                    idxArr[i] = 0;
                    weightArr[i] = 0;
                }
            }

            if (weightSum > 0) {
                for (let c = 0; c < stride; c++) {
                    const i = base + c;
                    weightArr[i] = (Number(weightArr[i]) || 0) / weightSum;
                }
            }
        }

        skinIndex.needsUpdate = true;
        skinWeight.needsUpdate = true;
        const ratio = totalInfluences > 0 ? (mappedInfluences / totalInfluences) : 0;
        const compatible = mappedInfluences > 0 && ratio >= 0.35;
        return { compatible, ratio, mappedInfluences, totalInfluences };
    }

    _replaceMeshNodeInHierarchy(targetObject, targetMesh, replacementMesh) {
        if (!targetObject || !targetMesh || !replacementMesh) return false;

        const liveMesh = updateReplaceMeshNodeInPlace(targetMesh, replacementMesh, {
            releaseTargetResources: (mesh) => this._disposeReplaceMeshRuntimeNode(mesh)
        });
        if (!liveMesh) return false;

        liveMesh.traverse((node) => {
            if (!node) return;
            if (!node.userData) node.userData = {};
            node.userData.gameObject = targetObject;
            if (node.isMesh || node.isSkinnedMesh) {
                node.castShadow = true;
                node.receiveShadow = true;
            }
        });

        if (targetObject.mesh) targetObject.mesh.updateMatrixWorld(true);
        targetObject.__edgeMeshReplaced = true;
        if (targetObject.syncPhysicsToMesh) targetObject.syncPhysicsToMesh();
        if (typeof window !== 'undefined' && window.refreshInspector) window.refreshInspector();
        return liveMesh;
    }

    _normalizeAssetPath(value) {
        return String(value || '').trim().replace(/\\/g, '/');
    }

    _isPathInsideRoot(path, root) {
        const normalizedPath = this._normalizeAssetPath(path).replace(/\/$/, '');
        const normalizedRoot = this._normalizeAssetPath(root).replace(/\/$/, '');
        if (!normalizedPath || !normalizedRoot) return false;
        const lowerPath = normalizedPath.toLowerCase();
        const lowerRoot = normalizedRoot.toLowerCase();
        return lowerPath === lowerRoot || lowerPath.startsWith(lowerRoot + '/');
    }

    _getAllowedSceneRootPaths() {
        const projectRoot = this._normalizeAssetPath((typeof window !== 'undefined' && window.projectRoot) || (this.engine && this.engine.projectRoot) || '').replace(/\/$/, '');
        if (!projectRoot) return [];

        const initialScene = this._normalizeAssetPath(typeof window !== 'undefined' && window.gcData ? window.gcData.initialScene : '').replace(/^\/+/, '');
        const folderNames = [];
        const initialParts = initialScene.split('/').filter(Boolean);
        if (initialParts.length > 1 && !initialParts[0].toLowerCase().endsWith('.scene')) {
            folderNames.push(initialParts[0]);
        }
        folderNames.push('Scenes');
        folderNames.push('scenes');

        return Array.from(new Set(folderNames.map((name) => String(name || '').trim()).filter(Boolean)))
            .map((name) => this._normalizeAssetPath(projectRoot + '/' + name));
    }

    _getCurrentScenePathForLogic() {
        const systemApi = this.engine && this.engine.logic ? this.engine.logic.System : null;
        if (systemApi && typeof systemApi.getCurrentScenePath === 'function') {
            const systemPath = this._normalizeAssetPath(systemApi.getCurrentScenePath());
            if (systemPath && systemPath.toLowerCase().endsWith('.scene')) return systemPath;
        }

        const directPath = this._normalizeAssetPath(
            (this.engine && this.engine.currentScenePath)
            || (typeof window !== 'undefined' ? window.currentScenePath : '')
            || ''
        );
        if (directPath && directPath.toLowerCase().endsWith('.scene')) return directPath;

        if (typeof window !== 'undefined' && window.location) {
            const urlPath = this._normalizeAssetPath(new URLSearchParams(window.location.search).get('scene') || '');
            if (urlPath && urlPath.toLowerCase().endsWith('.scene')) return urlPath;
        }

        return '';
    }

    _resolveScenePathForLogic(scenePath) {
        const requested = this._normalizeAssetPath(scenePath);
        if (!requested) return '';

        const resolvedPath = (/^[a-zA-Z]:\//.test(requested) || requested.startsWith('//'))
            ? requested
            : (this.engine && typeof this.engine.absolutizePath === 'function'
                ? this._normalizeAssetPath(this.engine.absolutizePath(requested))
                : requested);

        if (!resolvedPath || !resolvedPath.toLowerCase().endsWith('.scene')) return '';

        const allowedRoots = this._getAllowedSceneRootPaths();
        if (allowedRoots.length === 0) return resolvedPath;
        const isAllowed = allowedRoots.some((root) => this._isPathInsideRoot(resolvedPath, root));
        return isAllowed ? resolvedPath : '';
    }

    async _loadSceneFromLogic(scenePath) {
        const systemApi = this.engine && this.engine.logic ? this.engine.logic.System : null;
        if (!systemApi || typeof systemApi.setScene !== 'function') {
            throw new Error('logic.System.setScene is unavailable.');
        }
        return systemApi.setScene(scenePath, { activateInitialCamera: true });
    }

    _prepareReplaceMeshReplacement(sourceMesh, liveTargetMesh, targetMeshTemplate, sourceLabel, targetLabel) {
        const clonedGeometry = sourceMesh.geometry ? sourceMesh.geometry.clone() : null;
        if (!clonedGeometry) return { success: false, reason: `Source mesh "${sourceLabel}" has no geometry` };

        let compatInfo = null;
        const sourceVertexGroups = sourceMesh?.userData?.EDGEVertexGroups;
        const sourceHasVertexGroups = !!(sourceVertexGroups && Array.isArray(sourceVertexGroups.boneNames) && sourceVertexGroups.boneNames.length > 0);
        const sourceHasSkinData = !!(clonedGeometry.getAttribute('skinIndex') && clonedGeometry.getAttribute('skinWeight'));
        const sourceSupportsSkinning = (sourceMesh.isSkinnedMesh || sourceHasVertexGroups) && sourceHasSkinData;

        if (liveTargetMesh.isSkinnedMesh) {
            if (!sourceSupportsSkinning) {
                clonedGeometry.dispose?.();
                return {
                    success: false,
                    reason: `Source mesh "${sourceLabel}" has no skinning data required by target "${targetLabel}"`
                };
            }
            const targetSkeleton = this._getTargetSkeletonForReplacement(null, liveTargetMesh);
            if (!targetSkeleton) {
                clonedGeometry.dispose?.();
                return { success: false, reason: `Target mesh "${targetLabel}" has no compatible skeleton` };
            }

            compatInfo = this._remapSkinWeightsToTargetSkeleton(sourceMesh, clonedGeometry, targetSkeleton);
            if (!compatInfo.compatible) {
                clonedGeometry.dispose?.();
                return {
                    success: false,
                    reason: `Weight paint incompatível em "${sourceLabel}" (match ${(compatInfo.ratio * 100).toFixed(1)}%)`
                };
            }

            const clonedMaterial = this._cloneMaterialSet(sourceMesh.material);
            const replacementMesh = new THREE.SkinnedMesh(clonedGeometry, clonedMaterial);
            const replacementMaterials = Array.isArray(clonedMaterial) ? clonedMaterial : [clonedMaterial];
            replacementMaterials.forEach((material) => {
                if (material && Object.prototype.hasOwnProperty.call(material, 'skinning')) {
                    material.skinning = true;
                    material.needsUpdate = true;
                }
            });
            const bindMatrix = liveTargetMesh.bindMatrix
                ? liveTargetMesh.bindMatrix.clone()
                : ((targetMeshTemplate?.bindMatrix)
                    ? targetMeshTemplate.bindMatrix.clone()
                    : new THREE.Matrix4());
            replacementMesh.bind(targetSkeleton, bindMatrix);
            replacementMesh.frustumCulled = false;
            replacementMesh.userData.__edgeReplaceMeshRuntimeGenerated = true;
            return { success: true, replacementMesh, compatibility: compatInfo };
        }

        if (sourceMesh.isSkinnedMesh) {
            clonedGeometry.dispose?.();
            return {
                success: false,
                reason: `Source mesh "${sourceLabel}" is skinned but target "${targetLabel}" is not`
            };
        }

        const clonedMaterial = this._cloneMaterialSet(sourceMesh.material);
        const replacementMesh = new THREE.Mesh(clonedGeometry, clonedMaterial);
        replacementMesh.userData.__edgeReplaceMeshRuntimeGenerated = true;
        return { success: true, replacementMesh, compatibility: compatInfo };
    }

    _disposePreparedReplaceMeshReplacement(prepared) {
        const replacement = prepared?.replacementMesh;
        if (!replacement) return;
        replacement.geometry?.dispose?.();
        releaseReplaceMeshMaterialSet(replacement.material, this.engine);
    }

    async _runReplaceMeshNode(node, targetObject, srcModelRef, srcMeshName, targetModelRef, targetMeshName) {
        const srcModel = await this._loadModelAssetForReplaceMesh(srcModelRef);
        if (!srcModel) return { success: false, reason: 'Source model not found' };

        const targetModel = await this._loadModelAssetForReplaceMesh(targetModelRef);
        if (!targetModel) return { success: false, reason: 'Target model not found' };

        const targetTemplateNode = this._findReplaceMeshNodeByName(targetModel, targetMeshName);
        if (!targetTemplateNode) return { success: false, reason: `Target mesh or group "${targetMeshName}" not found in target model` };

        const sourceResolution = resolveReplaceMeshSourceNode(
            srcModel,
            targetModel,
            srcMeshName,
            targetMeshName,
            (model, meshName) => this._findReplaceMeshNodeByName(model, meshName)
        );
        const sourceNode = sourceResolution.node;
        if (!sourceNode) return { success: false, reason: `Source mesh or group "${srcMeshName}" not found` };

        const liveTargetNode = this._findReplaceMeshNodeByName(targetObject.mesh, targetMeshName);
        if (!liveTargetNode) return { success: false, reason: `Target mesh or group "${targetMeshName}" not found in object` };

        const {
            sourceMeshes,
            targetTemplateMeshes,
            liveTargetMeshes,
            compatible: compatibleNodeSets
        } = validateReplaceMeshNodeSets(sourceNode, targetTemplateNode, liveTargetNode);
        if (sourceMeshes.length === 0) return { success: false, reason: `Source group "${srcMeshName}" contains no meshes` };
        if (!compatibleNodeSets) {
            return {
                success: false,
                reason: `Group mesh count mismatch: source "${srcMeshName}" has ${sourceMeshes.length}, target "${targetMeshName}" expects ${targetTemplateMeshes.length} and currently has ${liveTargetMeshes.length}`
            };
        }

        const prepared = [];
        for (let index = 0; index < sourceMeshes.length; index++) {
            const sourceMesh = sourceMeshes[index];
            const liveTargetMesh = liveTargetMeshes[index];
            const targetMeshTemplate = targetTemplateMeshes[index];
            const result = this._prepareReplaceMeshReplacement(
                sourceMesh,
                liveTargetMesh,
                targetMeshTemplate,
                sourceMesh.name || `${srcMeshName}[${index}]`,
                liveTargetMesh.name || `${targetMeshName}[${index}]`
            );
            if (!result.success) {
                prepared.forEach((entry) => this._disposePreparedReplaceMeshReplacement(entry));
                return result;
            }
            prepared.push(result);
        }

        const replacedMeshes = [];
        for (let index = 0; index < prepared.length; index++) {
            const replacedMesh = this._replaceMeshNodeInHierarchy(
                targetObject,
                liveTargetMeshes[index],
                prepared[index].replacementMesh
            );
            if (!replacedMesh) {
                prepared.slice(index).forEach((entry) => this._disposePreparedReplaceMeshReplacement(entry));
                return { success: false, reason: 'Replacement mesh type is incompatible with the target identity' };
            }
            this._syncReplaceMeshMaterialRuntimeState(replacedMesh);
            replacedMeshes.push(replacedMesh);
        }

        return {
            success: true,
            output: sourceMeshes.length === 1 ? replacedMeshes[0] : liveTargetNode,
            outputs: replacedMeshes,
            compatibility: sourceMeshes.length === 1
                ? prepared[0].compatibility
                : prepared.map((entry) => entry.compatibility),
            sourceOrigin: sourceResolution.origin
        };
    }

    executeNode(node, logicData, index = null, skipFollow = false, triggeredPort = null) {
        if (!node || !index) return;

        if (node.type === 'EDGE-start' || node.type === 'EDGE-update') {
            this._followExec(node, 'execOut', logicData, index);
            return;
        }

        if (FAST_FLOW_NODE_TYPES.has(node.type)) {
            const result = this._executeFlowNode(node, logicData, index, skipFollow, triggeredPort);
            if (result && result.handled) return;
        }
        if (FAST_DATA_NODE_TYPES.has(node.type)) {
            const result = this._executeDataNode(node, logicData, index, skipFollow, triggeredPort);
            if (result && result.handled) return;
        }
        if (FAST_GUI_NODE_TYPES.has(node.type)) {
            const result = this._executeGuiNode(node, logicData, index, skipFollow);
            if (result && result.handled) return;
        }
        if (FAST_OBJECT_QUERY_NODE_TYPES.has(node.type)) {
            const result = this._executeObjectQueryNode(node, logicData, index);
            if (result && result.handled) return;
        }
        if (FAST_OBJECT_STATE_NODE_TYPES.has(node.type)) {
            const result = this._executeObjectStateNode(node, logicData, index);
            if (result && result.handled) return;
        }

        const inputExecutionResult = this._executeInputNode(node, logicData, index, skipFollow);
        if (inputExecutionResult && inputExecutionResult.stop) return;
        const eventExecutionResult = this._executeEventNode(node, logicData, index, skipFollow);
        if (eventExecutionResult && eventExecutionResult.stop) return;
        const flowExecutionResult = this._executeFlowNode(node, logicData, index, skipFollow, triggeredPort);
        if (flowExecutionResult && flowExecutionResult.stop) return;
        const dataExecutionResult = this._executeDataNode(node, logicData, index, skipFollow, triggeredPort);
        if (dataExecutionResult && dataExecutionResult.stop) return;
        if (dataExecutionResult && dataExecutionResult.handled) return;
        const objectQueryExecutionResult = this._executeObjectQueryNode(node, logicData, index);
        if (objectQueryExecutionResult && objectQueryExecutionResult.stop) return;
        const movementExecutionResult = this._executeMovementNode(node, logicData, index);
        if (movementExecutionResult && movementExecutionResult.stop) return;
        const controllerCameraExecutionResult = this._executeControllerCameraNode(node, logicData, index);
        if (controllerCameraExecutionResult && controllerCameraExecutionResult.stop) return;
        const carExecutionResult = this._executeCarNode(node, logicData, index);
        if (carExecutionResult && carExecutionResult.stop) return;
        const actionExecutionResult = this._executeActionNode(node, logicData, index, skipFollow);
        if (actionExecutionResult && actionExecutionResult.stop) return;
        const spriteExecutionResult = this._executeSpriteNode(node, logicData, index);
        if (spriteExecutionResult && spriteExecutionResult.stop) return;
        const audioExecutionResult = this._executeAudioNode(node, logicData, index);
        if (audioExecutionResult && audioExecutionResult.stop) return;
        const systemControlExecutionResult = this._executeSystemControlNode(node, logicData, index);
        if (systemControlExecutionResult && systemControlExecutionResult.stop) return;
        const transform2DExecutionResult = this._executeTransform2DNode(node, logicData, index);
        if (transform2DExecutionResult && transform2DExecutionResult.stop) return;
        const spawnStateExecutionResult = this._executeSpawnStateNode(node, logicData, index);
        if (spawnStateExecutionResult && spawnStateExecutionResult.stop) return;
        const raycastExecutionResult = this._executeRaycastNode(node, logicData, index);
        if (raycastExecutionResult && raycastExecutionResult.stop) return;

        if (node.type === 'EDGE-print') {
            const normalizedTriggeredPort = String(triggeredPort || '').trim().toLowerCase();
            if (
                normalizedTriggeredPort
                && !normalizedTriggeredPort.startsWith('exec')
                && normalizedTriggeredPort !== 'input'
                && normalizedTriggeredPort !== 'in'
                && normalizedTriggeredPort !== 'output'
                && normalizedTriggeredPort !== 'out'
            ) {
                return;
            }

            const printInputCandidates = ['value', 'message', 'input'];
            const targetMap = index && index.linksByTarget ? index.linksByTarget.get(node.id) : null;
            let linkedPortId = null;
            if (targetMap) {
                linkedPortId = printInputCandidates.find((portId) => !!targetMap.get(portId)) || null;
                if (!linkedPortId) {
                    linkedPortId = Array.from(targetMap.keys()).find((portId) => {
                        const normalized = String(portId || '').trim().toLowerCase();
                        if (!normalized) return false;
                        if (normalized.startsWith('exec')) return false;
                        return true;
                    }) || null;
                }
            }

            let inlinePortId = null;
            if (node && node.data) {
                inlinePortId = printInputCandidates.find((portId) => Object.prototype.hasOwnProperty.call(node.data, portId)) || null;
            }

            const selectedPortId = linkedPortId || inlinePortId;
            const val = selectedPortId
                ? (linkedPortId
                    ? this.resolveData(node, selectedPortId, logicData, null, index)
                    : node.data[selectedPortId])
                : '';
            const currentEventType = this.context && this.context.eventType ? String(this.context.eventType) : '';
            const isStartEvent = currentEventType === 'start';
            if (isStartEvent) {
                if (!node.data) node.data = {};
                const startEntryCounter = Number(logicData && logicData.__stateEntryCounter) || 0;
                const lastPrintedStartEntry = Number(node.data._lastPrintedStartEntry);
                if (Number.isFinite(lastPrintedStartEntry) && lastPrintedStartEntry === startEntryCounter) {
                    this._followExec(node, 'execOut', logicData, index);
                    return;
                }
                node.data._lastPrintedStartEntry = startEntryCounter;
            }

            const ownerName = this.gameObject && this.gameObject.name ? String(this.gameObject.name) : 'Object';
            this.engine.print(`${ownerName}: ${this._formatLogicPrintValue(val)}`);

            if (!node.data) node.data = {};
            node.data['output'] = val;

            this._followExec(node, 'execOut', logicData, index);
            return;
        }

        const guiExecutionResult = this._executeGuiNode(node, logicData, index, skipFollow);
        if (guiExecutionResult && guiExecutionResult.stop) return;
        const objectStateExecutionResult = this._executeObjectStateNode(node, logicData, index);
        if (objectStateExecutionResult && objectStateExecutionResult.stop) return;
        const lookAtExecutionResult = this._executeLookAtNode(node, logicData, index);
        if (lookAtExecutionResult && lookAtExecutionResult.stop) return;
        const runtimeInteractionExecutionResult = this._executeRuntimeInteractionNode(node, logicData, index);
        if (runtimeInteractionExecutionResult && runtimeInteractionExecutionResult.stop) return;
        // Follow default execution flow (O(1) lookup)
        this._followExec(node, 'exec', logicData, index);
    }
    _resolveTarget(targetName, fallbackToSelf = true) {
        return this.targetResolver.resolveTarget(targetName, {
            fallbackTarget: fallbackToSelf ? this.gameObject : null,
            selfTarget: this.gameObject,
            selfToken: '[Self]',
            cameraToken: '@camera',
            cameraTargetFactory: () => ({ mesh: this.engine.camera })
        });
    }

    _followExec(node, portId, logicData, index) {
        const sourcePortMap = index.linksBySource.get(node.id);
        if (!sourcePortMap) return;
        let links = sourcePortMap.get(portId);

        // Legacy compatibility: older graphs used `output` as execution out-port.
        if ((!links || links.length === 0) && portId === 'execOut') {
            links = sourcePortMap.get('output') || sourcePortMap.get('out') || [];
        }

        // If portId is 'exec', it means follow all exec ports (execOut, execIn, etc.)
        if ((!links || links.length === 0) && portId === 'exec') {
            const execLike = Array.from(sourcePortMap.entries())
                .filter(([k]) => String(k).startsWith('exec') || k === 'output' || k === 'out')
                .flatMap(([, v]) => v)
                .filter((link) => {
                    const targetPort = String(link && link.tPort ? link.tPort : '').trim().toLowerCase();
                    if (!targetPort) return false;
                    if (targetPort.startsWith('exec')) return true;
                    return targetPort === 'in' || targetPort === 'out';
                });
            links = execLike;
        }

        if (!Array.isArray(links) || links.length === 0) return;
        links.forEach(link => {
            this._emitLogicLinkTrace(link, 'exec');
            const targetNode = index.nodes.get(link.tNode);
            if (targetNode) this._executeNodeSafely(targetNode, logicData, index, false, link.tPort);
        });
    }

    _processRunningAnimationCurves(logicData, index) {
        const runtimeStates = this.gameObject && this.gameObject._EDGE_node_data;
        if (!index || !index.nodes || !(runtimeStates instanceof Map)) return;

        const runningCurves = [];
        index.nodes.forEach((node) => {
            if (!node || node.type !== 'EDGE-animation-curve') return;
            const state = runtimeStates.get(node.id);
            if (state && state._animationCurveRunning === true) runningCurves.push(node);
        });

        runningCurves.forEach((node) => {
            this._executeNodeSafely(node, logicData, index, false, null);
        });
    }

    _processHeldWaitTimers(gameObject, logicData, index, activeStateId) {
        if (!gameObject || !index || !gameObject._EDGE_timers) return;
        const dtMs = (this.engine && this.engine.time)
            ? ((Number(this.engine.time.deltaTime) || 0) * 1000)
            : 0;
        if (!(dtMs > 0)) return;

        const waitsToFire = [];
        for (const [nodeId, timerData] of gameObject._EDGE_timers.entries()) {
            if (!timerData || !timerData.holdTrigger) continue;
            if (String(timerData.stateId || '') !== String(activeStateId || '')) continue;

            const waitNode = index.nodes.get(nodeId);
            if (!waitNode || waitNode.type !== 'EDGE-wait') continue;
            if (!waitNode.data) waitNode.data = {};

            if (timerData.holdOutputPendingClear) {
                waitNode.data.output = false;
                timerData.holdOutputPendingClear = false;
            }
            if (!timerData.holdRunning) continue;

            const timeResolved = Number(this.resolveData(waitNode, 'time', logicData, null, index));
            const timeMs = Number.isFinite(timeResolved) ? Math.max(0, timeResolved) : 0;
            timerData.acc = (Number(timerData.acc) || 0) + Math.max(0, dtMs);

            if (timerData.acc >= timeMs) {
                timerData.acc = timeMs;
                timerData.holdRunning = false;
                timerData.hasTriggered = true;
                waitNode.data.output = true;
                timerData.holdOutputPendingClear = true;
                waitsToFire.push(waitNode);
            } else {
                waitNode.data.output = false;
            }
        }

        waitsToFire.forEach((waitNode) => {
            this._followExec(waitNode, 'execOut', logicData, index);
        });
    }

    _resetStateTimers(gameObject, logicData, stateId) {
        if (!gameObject._EDGE_timers) return;
        const mainIndex = this._ensureIndex(logicData);
        const index = mainIndex.states.get(stateId);
        if (!index) return;

        for (const nodeId of index.nodes.keys()) {
            gameObject._EDGE_timers.delete(nodeId);
        }
    }
}

















