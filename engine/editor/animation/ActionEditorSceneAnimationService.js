import { ActionClipModel } from './ActionClipModel.js?v=20';
import {
    buildActionSourceBindingClip,
    evaluateActionSourcePropertyStrips,
    isActionSourceData,
    normalizeActionSourceData
} from './ActionSourceModel.js?v=32';
import { ActionEditorAssociationStore } from './ActionEditorAssociationStore.js?v=5';
import { applyActionEditorScenePreview } from './ActionEditorScenePreview.js?v=8';
import {
    areActionTargetIKChannelsCurrent,
    buildActionTargetChannels,
    captureActionTargetState,
    extendActionTargetState,
    restoreActionTargetState
} from './ActionTargetBinding.js?v=25';
import {
    applyBoneConstraintAnimatedProperty,
    getBoneConstraintAnimatedPropertyKey,
    readBoneConstraintAnimatedProperty
} from './BoneConstraintPropertyRegistry.js?v=8';
import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import { getActionEditorWorkingSet } from './ActionEditorWorkingSet.js?v=1';
import { applyActionChildOfInverses, getActionChildOfInverseBaselines } from './ActionChildOfInverse.js?v=2';
import { applyActionConstraintEnabledStates } from './ActionConstraintEnabledStates.js?v=1';
import { getProjectGUIEditorSingleton } from '../gui/GUIEditor.js?v=75';

const GLOBAL_TIMELINE_STATE_KEY = '__edgeActionEditorGlobalTimeline';

function normalizePath(value) {
    return String(value || '').replace(/\\/g, '/').replace(/\/+$/, '');
}

function getTimelineState(windowRef) {
    const existing = windowRef[GLOBAL_TIMELINE_STATE_KEY];
    if (existing?.listeners instanceof Set) return existing;
    const state = { time: 0, fps: null, projectRoot: '', listeners: new Set(), fpsListeners: new Set() };
    windowRef[GLOBAL_TIMELINE_STATE_KEY] = state;
    return state;
}

function collectSceneObjects(engine) {
    if (typeof engine?.getAllGameObjects === 'function') {
        return engine.getAllGameObjects({ includeRemoved: false }).filter(Boolean);
    }
    const result = [];
    const seen = new Set();
    const visit = (object) => {
        if (!object || seen.has(object)) return;
        seen.add(object);
        result.push(object);
        (Array.isArray(object.children) ? object.children : []).forEach(visit);
    };
    (Array.isArray(engine?.gameObjects) ? engine.gameObjects : []).forEach(visit);
    return result;
}

export function createActionEditorSceneAnimationService(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    if (!windowRef) return null;
    if (windowRef.__actionEditorSceneAnimationService) return windowRef.__actionEditorSceneAnimationService;

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getProjectRoot = () => normalizePath(
        typeof options.getProjectRoot === 'function'
            ? options.getProjectRoot()
            : (windowRef.projectRoot || getEngine()?.projectRoot || '')
    );
    const fetchRef = options.fetch || windowRef.fetch?.bind(windowRef);
    const timelineState = getTimelineState(windowRef);
    const actionWorkingSet = getActionEditorWorkingSet(windowRef);
    const associations = new ActionEditorAssociationStore({ fetch: fetchRef, getProjectRoot });
    const bindings = new Map();
    const actionCache = new Map();
    const propertySnapshots = new Map();
    const childOfInverseBaselines = getActionChildOfInverseBaselines(windowRef);
    function syncChildOfInverses(binding, source = binding?.sourceFile ? binding.data : null) {
        const owner = binding?.descriptor?.kind === 'object' ? binding.object : null;
        if (!owner) return false;
        const changedEnabled = applyActionConstraintEnabledStates(source, owner, windowRef);
        if (changedEnabled) windowRef.refreshInspector?.();
        if (!Array.isArray(owner.editorBoneChildOf)) return changedEnabled;
        let baseline = childOfInverseBaselines.get(owner);
        if (!baseline) {
            baseline = new Map();
            childOfInverseBaselines.set(owner, baseline);
        }
        return applyActionChildOfInverses(source, owner, baseline) || changedEnabled;
    }
    // Saved layouts can create the Action Editor before this service exists.
    // In that case the panel has already registered itself on the shared
    // timeline state and must own preview evaluation from the first frame.
    let panelActive = (Number(timelineState.activePanels) || 0) > 0;
    let disposed = false;
    let refreshPromise = null;
    let refreshRequested = true;
    let refreshAssociations = true;
    let refreshForce = false;
    let lastRefreshAt = 0;
    let animationFrame = null;
    let gameplayPrepared = false;

    function ownerId(owner) {
        return String(owner?.uuid || owner?.id || owner?.mesh?.uuid || '');
    }

    function capturePropertySnapshot(owner, target) {
        const key = getBoneConstraintAnimatedPropertyKey(owner, target);
        if (!owner || !ownerId(owner) || propertySnapshots.has(key)) return;
        const original = readBoneConstraintAnimatedProperty(owner, target);
        if (!original.found) return;
        propertySnapshots.set(key, { owner, target: { ...target }, value: original.value });
    }

    function restorePropertySnapshot(owner, options = {}) {
        const id = ownerId(owner);
        if (!id) return false;
        let restored = false;
        [...propertySnapshots.entries()].forEach(([key, snapshot]) => {
            if (snapshot.owner !== owner) return;
            if (!(options.preserveConstraintEnabled === true
                && snapshot.target?.property === 'enabled'
                && ['inverseKinematics', 'childOf'].includes(snapshot.target.constraintType))) {
                applyBoneConstraintAnimatedProperty(owner, snapshot.target, snapshot.value, { windowRef });
            }
            propertySnapshots.delete(key);
            restored = true;
        });
        return restored;
    }

    function restorePropertySnapshots() {
        [...propertySnapshots.values()].forEach((snapshot) => {
            restorePropertySnapshot(snapshot.owner);
        });
        propertySnapshots.clear();
        windowRef.editorIKController?.update?.();
    }

    function restoreBinding(binding) {
        if (binding?.snapshot) restoreActionTargetState(binding.snapshot);
    }

    function prepareForGameplay() {
        if (gameplayPrepared) return;
        bindings.forEach(restoreBinding);
        bindings.forEach((binding) => syncChildOfInverses(binding, null));
        restorePropertySnapshots();
        gameplayPrepared = true;
        getEngine()?.render?.();
    }

    function applyPropertyStrips(source, time, binding) {
        let count = 0;
        evaluateActionSourcePropertyStrips(source, time).forEach((entry) => {
            capturePropertySnapshot(binding.object, entry.target);
            if (applyBoneConstraintAnimatedProperty(binding.object, entry.target, entry.value, { windowRef })) count += 1;
        });
        return count;
    }

    async function loadAction(path, force = false) {
        const normalized = normalizePath(path);
        const key = normalized.toLowerCase();
        const workingPreview = actionWorkingSet.getPreviewData(normalized);
        if (workingPreview) {
            const loaded = { path: normalized, sourceFile: workingPreview.sourceFile, data: workingPreview.data };
            actionCache.set(key, loaded);
            return loaded;
        }
        if (!force && actionCache.has(key)) return actionCache.get(key);
        if (!normalized || typeof fetchRef !== 'function') return null;
        const response = await fetchRef(`/fs/read?path=${encodeURIComponent(normalized)}`, { cache: 'no-store' });
        if (!response.ok) throw new Error(`Could not read action (${response.status})`);
        const raw = JSON.parse(await response.text());
        const sourceFile = normalized.toLowerCase().endsWith('.actionsrc') || isActionSourceData(raw);
        const data = sourceFile ? normalizeActionSourceData(raw) : new ActionClipModel(raw).document;
        if (!data) return null;
        const loaded = { path: normalized, sourceFile, data };
        actionCache.set(key, loaded);
        return loaded;
    }

    async function refresh(options = {}) {
        if (refreshPromise) {
            refreshRequested = true;
            if (options.reloadAssociations === true) refreshAssociations = true;
            if (options.force === true) refreshForce = true;
            return refreshPromise;
        }
        refreshRequested = false;
        const shouldReloadAssociations = refreshAssociations || options.reloadAssociations === true;
        refreshAssociations = false;
        refreshPromise = (async () => {
            if (shouldReloadAssociations) {
                await associations.load();
            } else {
                await associations.ensureLoaded();
            }
            const engine = getEngine();
            const objects = collectSceneObjects(engine);
            const guiEditor = getProjectGUIEditorSingleton();
            if (getProjectRoot()) await guiEditor.ensureLoaded?.(getProjectRoot());
            const byId = new Map();
            objects.forEach((object) => {
                [object?.uuid, object?.id, object?.mesh?.uuid]
                    .filter((value) => value !== undefined && value !== null && String(value))
                    .forEach((value) => byId.set(String(value), object));
            });
            const nextBindings = new Map();
            const entries = Object.entries(associations.document?.objectActions || {});
            await Promise.all(entries.map(async ([objectId]) => {
                const object = byId.get(String(objectId));
                const actionPath = associations.get(objectId);
                if (!object || !actionPath) return;
                try {
                    const loaded = await loadAction(actionPath, options.force === true);
                    if (!loaded) return;
                    const descriptor = {
                        key: `object:${objectId}`,
                        kind: 'object',
                        label: String(object.name || object.mesh?.name || 'Game Object'),
                        object,
                        getEditorIKHandles: () => {
                            const resolver = windowRef.getEditorIKAnimationObjectsForOwner
                                || windowRef.getEditorIKSelectionObjectsForOwner;
                            return typeof resolver === 'function' ? resolver(object) : [];
                        },
                        updateEditorIK: () => windowRef.editorIKController?.update?.()
                    };
                    const clip = loaded.sourceFile ? buildActionSourceBindingClip(loaded.data) : loaded.data;
                    const channels = buildActionTargetChannels(descriptor, clip);
                    const previous = bindings.get(String(objectId));
                    if (previous && previous.object !== object) {
                        restoreBinding(previous);
                        restorePropertySnapshot(previous.object, { preserveConstraintEnabled: true });
                    }
                    const sameObject = previous?.object === object;
                    nextBindings.set(String(objectId), {
                        ...loaded,
                        objectId: String(objectId),
                        object,
                        descriptor,
                        channels,
                        snapshot: sameObject ? previous.snapshot : captureActionTargetState(channels)
                    });
                } catch (error) {
                    console.warn(`[ActionAnimationService] Could not prepare ${actionPath}:`, error);
                }
            }));
            const widgetEntries = Object.entries(associations.document?.widgetActions || {});
            await Promise.all(widgetEntries.map(async ([widgetKey]) => {
                const match = /^widget:([^:]+):(.+)$/.exec(widgetKey);
                if (!match) return;
                const [, interfaceId, widgetId] = match;
                const widget = guiEditor.getWidgetById?.(interfaceId, widgetId);
                const actionPath = associations.getWidget(widgetKey);
                if (!widget || !actionPath) return;
                try {
                    const loaded = await loadAction(actionPath, options.force === true);
                    if (!loaded) return;
                    const descriptor = {
                        key: widgetKey,
                        kind: 'widget',
                        label: String(widget.name || widget.type || 'Widget'),
                        interfaceId,
                        widgetId,
                        widget,
                        guiEditor
                    };
                    const clip = loaded.sourceFile ? buildActionSourceBindingClip(loaded.data) : loaded.data;
                    const channels = buildActionTargetChannels(descriptor, clip);
                    const previous = bindings.get(widgetKey);
                    nextBindings.set(widgetKey, {
                        ...loaded,
                        objectId: widgetKey,
                        object: widget,
                        descriptor,
                        channels,
                        snapshot: previous?.object === widget
                            ? previous.snapshot
                            : captureActionTargetState(channels)
                    });
                } catch (error) {
                    console.warn(`[ActionAnimationService] Could not prepare ${actionPath}:`, error);
                }
            }));
            bindings.forEach((binding, objectId) => {
                if (!nextBindings.has(objectId)) {
                    restoreBinding(binding);
                    restorePropertySnapshot(binding.object, { preserveConstraintEnabled: true });
                    syncChildOfInverses(binding, null);
                }
            });
            bindings.clear();
            nextBindings.forEach((binding, objectId) => bindings.set(objectId, binding));
            lastRefreshAt = Date.now();
            return true;
        })().finally(() => {
            refreshPromise = null;
            if (refreshRequested && !disposed) {
                const force = refreshForce;
                refreshForce = false;
                refresh({ reloadAssociations: refreshAssociations, force });
            }
        });
        return refreshPromise;
    }

    function evaluate(time = timelineState.time) {
        const engine = getEngine();
        if (disposed || panelActive || engine?.isPlaying === true) return false;
        gameplayPrepared = false;
        let changedInverse = false;
        bindings.forEach((binding) => {
            if (syncChildOfInverses(binding)) changedInverse = true;
            if (binding.descriptor?.kind === 'object'
                && !areActionTargetIKChannelsCurrent(binding.descriptor, binding.channels)) {
                const clip = binding.sourceFile ? buildActionSourceBindingClip(binding.data) : binding.data;
                binding.channels = buildActionTargetChannels(binding.descriptor, clip);
                binding.snapshot = extendActionTargetState(binding.snapshot, binding.channels);
            }
        });
        const previewBindings = Array.from(bindings.values(), (binding) => ({
            object: binding.object,
            objectId: binding.objectId,
            descriptor: binding.descriptor,
            sourceFile: binding.sourceFile,
            data: binding.data,
            channels: binding.channels,
            snapshot: binding.snapshot
        }));
        const controller = windowRef.editorIKController;
        const canMarkAuthoredWrite = typeof controller?.beginAuthoredWrite === 'function';
        if (canMarkAuthoredWrite) controller.beginAuthoredWrite();
        let result;
        try {
            result = applyActionEditorScenePreview(previewBindings, Number(time) || 0, {
                isGameplayPlaying: false,
                applyPropertyStrips: (source, previewTime, binding) => (
                    binding.descriptor?.kind === 'widget' ? 0 : applyPropertyStrips(source, previewTime, binding)
                )
            });
            // Solve inside the authored-write window: outside it the values just
            // written by the timeline are mistaken for viewport edits and the
            // constraint cancels itself out.
            if (result.appliedChannels || result.appliedProperties || changedInverse) controller?.update?.();
        } finally {
            if (canMarkAuthoredWrite) controller.endAuthoredWrite();
        }
        if (result.appliedChannels || result.appliedProperties || changedInverse) {
            bindings.forEach((binding) => {
                if (binding.descriptor?.kind !== 'widget') return;
                const properties = binding.channels.map((channel) => channel.property).filter(Boolean);
                Array.from(windowRef.layoutMgr?.panels || []).forEach((panel) => {
                    const guiController = panel?.state?.guiEditorController;
                    if (guiController?._panelActive !== false) {
                        guiController?.previewActionTargetWidget?.(
                            binding.descriptor.interfaceId,
                            binding.object,
                            properties
                        );
                    }
                });
            });
            engine?.render?.();
        }
        return result.appliedChannels > 0 || result.appliedProperties > 0 || changedInverse;
    }

    function setPanelActive(active) {
        panelActive = active === true;
        if (!panelActive) {
            refreshRequested = true;
            refresh({ reloadAssociations: true, force: true });
        }
    }

    const onActionAssetChanged = (event) => {
        const path = normalizePath(event?.detail?.path);
        if (!/\.(?:action|actionsrc)$/i.test(path)) return;
        actionWorkingSet.delete(path);
        actionCache.delete(path.toLowerCase());
        refresh({ force: true });
    };
    windowRef.addEventListener?.('edge-action-asset-changed', onActionAssetChanged);

    function frame() {
        if (disposed) return;
        const engine = getEngine();
        if (engine?.isPlaying === true) prepareForGameplay();
        else if (!panelActive) {
            if (Date.now() - lastRefreshAt > 750) refresh();
        }
        if (typeof windowRef.requestAnimationFrame === 'function') {
            animationFrame = windowRef.requestAnimationFrame(frame);
        }
    }

    const service = {
        refresh,
        evaluate,
        prepareForGameplay,
        resumeFromGameplay() {
            gameplayPrepared = false;
            return refresh();
        },
        setPanelActive,
        get bindings() { return bindings; },
        dispose() {
            disposed = true;
            windowRef.removeEventListener?.('edge-action-asset-changed', onActionAssetChanged);
            if (animationFrame != null) windowRef.cancelAnimationFrame?.(animationFrame);
            bindings.forEach(restoreBinding);
            bindings.forEach((binding) => syncChildOfInverses(binding, null));
            bindings.clear();
            restorePropertySnapshots();
            if (windowRef.__actionEditorSceneAnimationService === service) {
                delete windowRef.__actionEditorSceneAnimationService;
            }
        }
    };
    windowRef.__actionEditorSceneAnimationService = service;
    windowRef.uiActionEditorPrepareForGameplay = () => service.prepareForGameplay();
    windowRef.uiActionEditorRefreshPropertyPreview = () => service.resumeFromGameplay();
    setEditorContextValue('actionEditorSceneAnimationService', service);
    refresh({ reloadAssociations: true });
    if (typeof windowRef.requestAnimationFrame === 'function') animationFrame = windowRef.requestAnimationFrame(frame);
    return service;
}
