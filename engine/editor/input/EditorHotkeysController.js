import { setEditorContextValue } from '../app/EditorContext.js?v=1';

import {
    copyGameObjectsToClipboard,
    pasteGameObjectsFromClipboard
} from '../objects/ObjectClipboard.js?v=1';

export function createEditorHotkeysController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;
    const THREERef = options.THREE || windowRef.THREE;

    if (!windowRef || !documentRef || !THREERef) return null;
    if (windowRef.__editorHotkeysController) return windowRef.__editorHotkeysController;

    const getHistory = () => (typeof options.getHistory === 'function' ? options.getHistory() : windowRef.historyRef);
    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getLayoutManager = () => (typeof options.getLayoutManager === 'function' ? options.getLayoutManager() : windowRef.layoutMgr);
    const getSelectedObjectUUIDs = () => (typeof options.getSelectedObjectUUIDs === 'function' ? options.getSelectedObjectUUIDs() : []);
    const getSelectedObjects = () => {
        if (typeof options.getSelectedObjects === 'function') return options.getSelectedObjects() || [];
        if (typeof windowRef.getSelectedObjects === 'function') return windowRef.getSelectedObjects() || [];
        return [];
    };
    const getSelectedFilePaths = () => (typeof options.getSelectedFilePaths === 'function' ? options.getSelectedFilePaths() : []);
    const getClipboard = () => (typeof options.getClipboard === 'function' ? options.getClipboard() : null);
    const getSingleSelectedUUID = () => (typeof options.getSingleSelectedUUID === 'function' ? options.getSingleSelectedUUID() : null);
    const saveProject = (...args) => {
        if (typeof options.saveProject === 'function') return options.saveProject(...args);
        if (typeof windowRef.saveProject === 'function') return windowRef.saveProject(...args);
        if (typeof windowRef.uiSaveScene === 'function') return windowRef.uiSaveScene(...args);
        return undefined;
    };
    const setMode = (mode) => {
        if (typeof options.setMode === 'function') options.setMode(mode);
        else if (typeof windowRef.setMode === 'function') windowRef.setMode(mode);
    };
    const clearSelection = (pushToHistory) => {
        if (typeof options.clearSelection === 'function') options.clearSelection(pushToHistory);
        else if (typeof windowRef.clearSelection === 'function') windowRef.clearSelection(pushToHistory);
    };
    const captureTransform = (go) => (typeof options.captureTransform === 'function' ? options.captureTransform(go) : null);
    const getActiveGizmo = () => (typeof options.getActiveGizmo === 'function' ? options.getActiveGizmo() : windowRef.activeGizmo);
    const getIsLocal = () => (typeof options.getIsLocal === 'function' ? options.getIsLocal() : windowRef.isLocal);
    const updateInspectorValues = () => {
        if (typeof options.updateInspectorValues === 'function') options.updateInspectorValues();
        else if (typeof windowRef.updateInspectorValues === 'function') windowRef.updateInspectorValues();
    };
    const refreshOutliner = () => {
        if (typeof options.refreshOutliner === 'function') options.refreshOutliner();
        else if (typeof windowRef.refreshOutliner === 'function') windowRef.refreshOutliner();
    };
    const refreshInspector = () => {
        if (typeof options.refreshInspector === 'function') options.refreshInspector();
        else if (typeof windowRef.refreshInspector === 'function') windowRef.refreshInspector();
    };

    const DeleteObjectCommand = options.DeleteObjectCommand;
    const CompositeCommand = options.CompositeCommand;
    const DuplicateObjectCommand = options.DuplicateObjectCommand;
    const SetTransformCommand = options.SetTransformCommand;
    let saveProjectHotkeyInFlight = null;
    const hotkeySequenceState = {
        tokens: [],
        times: [],
        lastStamp: null,
        maxLength: 16
    };
    const VIEWPORT_HOTKEY_DEFAULT_BINDINGS = Object.freeze({
        mode_translate: Object.freeze([{ trigger: 'press', tokens: Object.freeze(['KeyW']) }]),
        mode_rotate: Object.freeze([{ trigger: 'press', tokens: Object.freeze(['KeyE']) }]),
        mode_scale: Object.freeze([{ trigger: 'press', tokens: Object.freeze(['KeyR']) }]),
        modal_translate: Object.freeze([]),
        modal_rotate: Object.freeze([]),
        modal_rotate_trackball: Object.freeze([]),
        modal_scale: Object.freeze([]),
        modal_confirm: Object.freeze([{ trigger: 'press', tokens: Object.freeze(['Enter']) }]),
        modal_cancel: Object.freeze([{ trigger: 'press', tokens: Object.freeze(['Escape']) }]),
        modal_constraint_x: Object.freeze([{ trigger: 'press', tokens: Object.freeze(['KeyX']) }]),
        modal_constraint_y: Object.freeze([{ trigger: 'press', tokens: Object.freeze(['KeyY']) }]),
        modal_constraint_z: Object.freeze([{ trigger: 'press', tokens: Object.freeze(['KeyZ']) }]),
        modal_exclude_x: Object.freeze([]),
        modal_exclude_y: Object.freeze([]),
        modal_exclude_z: Object.freeze([]),
        modal_translate_constraint_x_sequence: Object.freeze([]),
        modal_translate_constraint_y_sequence: Object.freeze([]),
        modal_translate_constraint_z_sequence: Object.freeze([]),
        modal_rotate_constraint_x_sequence: Object.freeze([]),
        modal_rotate_constraint_y_sequence: Object.freeze([]),
        modal_rotate_constraint_z_sequence: Object.freeze([]),
        modal_scale_constraint_x_sequence: Object.freeze([]),
        modal_scale_constraint_y_sequence: Object.freeze([]),
        modal_scale_constraint_z_sequence: Object.freeze([]),
        open_context_menu: Object.freeze([]),
        focus_selected: Object.freeze([{ trigger: 'press', tokens: Object.freeze(['KeyF']) }]),
        pilot_selected_camera: Object.freeze([{ trigger: 'press', tokens: Object.freeze(['Shift', 'KeyF']) }]),
        toggle_visibility_selected: Object.freeze([{ trigger: 'press', tokens: Object.freeze(['KeyH']) }]),
        reveal_hidden_all: Object.freeze([{ trigger: 'press', tokens: Object.freeze(['Alt', 'KeyH']) }]),
        toggle_selection_lock_selected: Object.freeze([{ trigger: 'press', tokens: Object.freeze(['KeyL']) }]),
        unlock_selection_lock_all: Object.freeze([{ trigger: 'press', tokens: Object.freeze(['Alt', 'KeyL']) }]),
        duplicate_selected: Object.freeze([{ trigger: 'press', tokens: Object.freeze(['Shift', 'KeyD']) }]),
        delete_selected: Object.freeze([{ trigger: 'press', tokens: Object.freeze(['Delete']) }]),
        play_game_external: Object.freeze([{ trigger: 'press', tokens: Object.freeze(['Alt', 'KeyP']) }]),
        play_game_embedded: Object.freeze([{ trigger: 'press', tokens: Object.freeze(['KeyP']) }]),
        stop_game_embedded: Object.freeze([{ trigger: 'press', tokens: Object.freeze(['End']) }]),
        reset_position: Object.freeze([{ trigger: 'press', tokens: Object.freeze(['Shift', 'KeyW']) }]),
        reset_rotation: Object.freeze([{ trigger: 'press', tokens: Object.freeze(['Shift', 'KeyE']) }]),
        reset_scale: Object.freeze([{ trigger: 'press', tokens: Object.freeze(['Shift', 'KeyR']) }])
    });

    function getEventBindingTokens(event) {
        const tokens = [];
        const seen = new Set();
        const addToken = (value) => {
            const token = String(value || '').trim();
            if (!token) return;
            const signature = token.toLowerCase();
            if (seen.has(signature)) return;
            seen.add(signature);
            tokens.push(signature);
        };
        const code = String(event && event.code || '').trim();
        const key = String(event && event.key || '').trim();
        if (code) addToken(code);
        if (key) addToken(key);
        if (event && event.shiftKey) addToken('shift');
        if (event && event.ctrlKey) addToken('control');
        if (event && event.altKey) addToken('alt');
        if (event && event.metaKey) addToken('meta');
        return tokens;
    }

    function normalizeBindingEntry(entry) {
        if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
            const trigger = String(entry.trigger || 'press').trim().toLowerCase();
            const tokenSource = Array.isArray(entry.tokens) ? entry.tokens : [];
            const tokens = tokenSource
                .map((token) => String(token || '').trim())
                .filter(Boolean);
            if (tokens.length === 0) return null;
            return {
                trigger,
                tokens,
                holdMs: Number(entry.holdMs) || 0,
                doubleClickMs: Number(entry.doubleClickMs) || 0,
                sequenceGapMs: Number(entry.sequenceGapMs) || 0
            };
        }
        const token = String(entry || '').trim();
        if (!token) return null;
        return { trigger: 'press', tokens: [token], holdMs: 0, doubleClickMs: 0, sequenceGapMs: 0 };
    }

    function getPrimaryEventToken(event) {
        if (!event) return '';
        const code = String(event.code || '').trim();
        if (code) return code.toLowerCase();
        const key = String(event.key || '').trim();
        if (key) return key.toLowerCase();
        return '';
    }

    function appendSequenceTokenFromEvent(event) {
        if (!event) return;
        const stamp = Number(event.timeStamp) || Date.now();
        if (hotkeySequenceState.lastStamp === stamp) return;
        hotkeySequenceState.lastStamp = stamp;

        const token = getPrimaryEventToken(event);
        if (!token) return;
        hotkeySequenceState.tokens.push(token);
        hotkeySequenceState.times.push(stamp);

        while (hotkeySequenceState.tokens.length > hotkeySequenceState.maxLength) {
            hotkeySequenceState.tokens.shift();
            hotkeySequenceState.times.shift();
        }
    }

    function isSequenceBindingMatch(binding) {
        if (!binding || !Array.isArray(binding.tokens) || binding.tokens.length === 0) return false;
        const expected = binding.tokens.map((token) => String(token || '').trim().toLowerCase()).filter(Boolean);
        if (expected.length === 0) return false;
        if (hotkeySequenceState.tokens.length < expected.length) return false;

        const start = hotkeySequenceState.tokens.length - expected.length;
        for (let i = 0; i < expected.length; i += 1) {
            if (hotkeySequenceState.tokens[start + i] !== expected[i]) return false;
        }

        const maxGap = Math.max(1, Number(binding.sequenceGapMs) || 450);
        for (let i = start + 1; i < hotkeySequenceState.times.length; i += 1) {
            if ((hotkeySequenceState.times[i] - hotkeySequenceState.times[i - 1]) > maxGap) return false;
        }
        return true;
    }

    function bindingIncludesModifier(tokens, modifier) {
        if (!Array.isArray(tokens)) return false;
        const target = String(modifier || '').trim().toLowerCase();
        return tokens.some((token) => {
            const normalized = String(token || '').trim().toLowerCase();
            if (target === 'control') return normalized === 'control' || normalized === 'ctrl';
            return normalized === target;
        });
    }

    function bindingMatchesModifierState(binding, event) {
        const tokens = binding && Array.isArray(binding.tokens) ? binding.tokens : [];
        const requiresShift = bindingIncludesModifier(tokens, 'shift');
        const requiresControl = bindingIncludesModifier(tokens, 'control');
        const requiresAlt = bindingIncludesModifier(tokens, 'alt');
        const requiresMeta = bindingIncludesModifier(tokens, 'meta');

        if (!!event.shiftKey !== requiresShift) return false;
        if (!!event.ctrlKey !== requiresControl) return false;
        if (!!event.altKey !== requiresAlt) return false;
        if (!!event.metaKey !== requiresMeta) return false;
        return true;
    }

    function getViewportHotkeyBindings(action) {
        const defaults = VIEWPORT_HOTKEY_DEFAULT_BINDINGS[action] || [];
        const prefs = windowRef.editorPreferences
            && windowRef.editorPreferences.viewportNavigation
            && windowRef.editorPreferences.viewportNavigation.bindings
            && typeof windowRef.editorPreferences.viewportNavigation.bindings === 'object'
            ? windowRef.editorPreferences.viewportNavigation.bindings
            : {};
        const raw = Object.prototype.hasOwnProperty.call(prefs, action) ? prefs[action] : defaults;
        if (Array.isArray(raw) && raw.length === 0) return [];
        const source = Array.isArray(raw) ? raw : (raw != null ? [raw] : []);
        const normalized = source
            .map((entry) => normalizeBindingEntry(entry))
            .filter(Boolean);
        return normalized;
    }

    function isViewportHotkeyActionTriggered(event, action, trigger = 'press') {
        const bindings = getViewportHotkeyBindings(action);
        if (!bindings.length) return false;
        const eventTokens = new Set(getEventBindingTokens(event));
        const normalizedTrigger = String(trigger || 'press').trim().toLowerCase();
        appendSequenceTokenFromEvent(event);
        return bindings.some((binding) => {
            if (!binding || !Array.isArray(binding.tokens) || binding.tokens.length === 0) return false;
            const bindingTrigger = String(binding.trigger || 'press').trim().toLowerCase();
            if (bindingTrigger === 'sequence') {
                if (normalizedTrigger !== 'press') return false;
                return isSequenceBindingMatch(binding);
            }
            if (!bindingMatchesModifierState(binding, event)) return false;
            if (bindingTrigger !== normalizedTrigger && bindingTrigger !== 'hold') return false;
            return binding.tokens.every((token) => eventTokens.has(String(token || '').trim().toLowerCase()));
        });
    }

    function handleSaveProjectHotkey(event) {
        if (!(event.ctrlKey || event.metaKey)) return false;
        const key = String(event.key || '').toLowerCase();
        if (key !== 's') return false;

        event.preventDefault();
        event.stopPropagation();

        if (saveProjectHotkeyInFlight) return true;

        const maybePromise = saveProject();
        if (maybePromise && typeof maybePromise.then === 'function') {
            saveProjectHotkeyInFlight = maybePromise
                .catch(() => {})
                .finally(() => {
                    saveProjectHotkeyInFlight = null;
                });
        } else {
            saveProjectHotkeyInFlight = null;
        }
        return true;
    }

    function isTypingInInput() {
        const activeElement = documentRef.activeElement;
        if (!activeElement) return false;
        const tag = activeElement.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
        if (activeElement.isContentEditable) return true;
        return false;
    }

    function shouldBlockForViewportNavigation(event) {
        const engine = getEngine();
        const editorCamera = engine && engine.editorCamera;
        if (!editorCamera || typeof editorCamera.shouldBlockEditorHotkeys !== 'function') return false;
        return editorCamera.shouldBlockEditorHotkeys(event) === true;
    }

    function handleUndoRedo(event) {
        const history = getHistory();
        if (!history) return false;

        const key = String(event.key || '').toLowerCase();
        if (!(event.ctrlKey || event.metaKey)) return false;

        if (key === 'z') {
            event.preventDefault();
            history.undo();
            return true;
        }
        if (key === 'y') {
            event.preventDefault();
            history.redo();
            return true;
        }
        return false;
    }

    function handleModeHotkeys(event) {
        const startModalWithAxis = (mode, axis) => {
            if (typeof windowRef.startViewportModalTransform !== 'function'
                || typeof windowRef.setViewportModalTransformAxis !== 'function') {
                return false;
            }
            const started = windowRef.startViewportModalTransform(mode, event) === true;
            const modalActive = typeof windowRef.isViewportModalTransformActive === 'function'
                ? windowRef.isViewportModalTransformActive() === true
                : false;
            if (!started && !modalActive) return false;
            windowRef.setViewportModalTransformAxis(axis);
            return true;
        };
        if (isViewportHotkeyActionTriggered(event, 'modal_translate_constraint_x_sequence', 'press')) {
            event.preventDefault();
            if (startModalWithAxis('translate', 'X')) return true;
        }
        if (isViewportHotkeyActionTriggered(event, 'modal_translate_constraint_y_sequence', 'press')) {
            event.preventDefault();
            if (startModalWithAxis('translate', 'Y')) return true;
        }
        if (isViewportHotkeyActionTriggered(event, 'modal_translate_constraint_z_sequence', 'press')) {
            event.preventDefault();
            if (startModalWithAxis('translate', 'Z')) return true;
        }
        if (isViewportHotkeyActionTriggered(event, 'modal_rotate_constraint_x_sequence', 'press')) {
            event.preventDefault();
            if (startModalWithAxis('rotate', 'X')) return true;
        }
        if (isViewportHotkeyActionTriggered(event, 'modal_rotate_constraint_y_sequence', 'press')) {
            event.preventDefault();
            if (startModalWithAxis('rotate', 'Y')) return true;
        }
        if (isViewportHotkeyActionTriggered(event, 'modal_rotate_constraint_z_sequence', 'press')) {
            event.preventDefault();
            if (startModalWithAxis('rotate', 'Z')) return true;
        }
        if (isViewportHotkeyActionTriggered(event, 'modal_scale_constraint_x_sequence', 'press')) {
            event.preventDefault();
            if (startModalWithAxis('scale', 'X')) return true;
        }
        if (isViewportHotkeyActionTriggered(event, 'modal_scale_constraint_y_sequence', 'press')) {
            event.preventDefault();
            if (startModalWithAxis('scale', 'Y')) return true;
        }
        if (isViewportHotkeyActionTriggered(event, 'modal_scale_constraint_z_sequence', 'press')) {
            event.preventDefault();
            if (startModalWithAxis('scale', 'Z')) return true;
        }

        const beginModal = (mode) => {
            if (typeof windowRef.startViewportModalTransform !== 'function') return false;
            return windowRef.startViewportModalTransform(mode, event) === true;
        };
        const beginRotateTrackballModal = () => {
            if (typeof windowRef.startViewportModalTransform !== 'function'
                || typeof windowRef.setViewportModalTransformAxisRaw !== 'function') {
                return false;
            }
            const started = windowRef.startViewportModalTransform('rotate', event) === true;
            const modalActive = typeof windowRef.isViewportModalTransformActive === 'function'
                ? windowRef.isViewportModalTransformActive() === true
                : false;
            if (!started && !modalActive) return false;
            return windowRef.setViewportModalTransformAxisRaw('ROTATE_CENTER') === true;
        };
        if (isViewportHotkeyActionTriggered(event, 'modal_rotate_trackball', 'press')) {
            event.preventDefault();
            if (beginRotateTrackballModal()) return true;
        }
        if (isViewportHotkeyActionTriggered(event, 'modal_translate', 'press')) {
            event.preventDefault();
            if (beginModal('translate')) return true;
        }
        if (isViewportHotkeyActionTriggered(event, 'modal_rotate', 'press')) {
            event.preventDefault();
            if (beginModal('rotate')) return true;
        }
        if (isViewportHotkeyActionTriggered(event, 'modal_scale', 'press')) {
            event.preventDefault();
            if (beginModal('scale')) return true;
        }

        if (isViewportHotkeyActionTriggered(event, 'mode_translate', 'press')) {
            setMode('translate');
            return true;
        }
        if (isViewportHotkeyActionTriggered(event, 'mode_rotate', 'press')) {
            setMode('rotate');
            return true;
        }
        if (isViewportHotkeyActionTriggered(event, 'mode_scale', 'press')) {
            setMode('scale');
            return true;
        }
        return false;
    }

    function handleModalTransformHotkeys(event) {
        if (typeof windowRef.isViewportModalTransformActive !== 'function'
            || windowRef.isViewportModalTransformActive() !== true) {
            return false;
        }

        if (isViewportHotkeyActionTriggered(event, 'modal_confirm', 'press')
            && typeof windowRef.confirmViewportModalTransform === 'function') {
            event.preventDefault();
            windowRef.confirmViewportModalTransform();
            return true;
        }
        if (isViewportHotkeyActionTriggered(event, 'modal_cancel', 'press')
            && typeof windowRef.cancelViewportModalTransform === 'function') {
            event.preventDefault();
            windowRef.cancelViewportModalTransform();
            return true;
        }
        if (isViewportHotkeyActionTriggered(event, 'modal_exclude_x', 'press')
            && typeof windowRef.setViewportModalTransformAxisExclusion === 'function') {
            event.preventDefault();
            windowRef.setViewportModalTransformAxisExclusion('X');
            return true;
        }
        if (isViewportHotkeyActionTriggered(event, 'modal_exclude_y', 'press')
            && typeof windowRef.setViewportModalTransformAxisExclusion === 'function') {
            event.preventDefault();
            windowRef.setViewportModalTransformAxisExclusion('Y');
            return true;
        }
        if (isViewportHotkeyActionTriggered(event, 'modal_exclude_z', 'press')
            && typeof windowRef.setViewportModalTransformAxisExclusion === 'function') {
            event.preventDefault();
            windowRef.setViewportModalTransformAxisExclusion('Z');
            return true;
        }
        if (isViewportHotkeyActionTriggered(event, 'modal_constraint_x', 'press')
            && typeof windowRef.setViewportModalTransformAxis === 'function') {
            event.preventDefault();
            windowRef.setViewportModalTransformAxis('X');
            return true;
        }
        if (isViewportHotkeyActionTriggered(event, 'modal_constraint_y', 'press')
            && typeof windowRef.setViewportModalTransformAxis === 'function') {
            event.preventDefault();
            windowRef.setViewportModalTransformAxis('Y');
            return true;
        }
        if (isViewportHotkeyActionTriggered(event, 'modal_constraint_z', 'press')
            && typeof windowRef.setViewportModalTransformAxis === 'function') {
            event.preventDefault();
            windowRef.setViewportModalTransformAxis('Z');
            return true;
        }

        return false;
    }

    function handleViewportContextMenuHotkey(event) {
        if (!isViewportHotkeyActionTriggered(event, 'open_context_menu', 'press')) return false;
        if (typeof windowRef.openViewportObjectContextMenuFromKey !== 'function') return false;
        if (windowRef.openViewportObjectContextMenuFromKey(event) === true) {
            event.preventDefault();
            event.stopPropagation();
            return true;
        }
        return false;
    }

    function handleSelectedCameraViewShortcut(event) {
        if (!isViewportHotkeyActionTriggered(event, 'pilot_selected_camera', 'press')) return false;

        const pilotCheckbox = documentRef.getElementById('chk-pilot');
        if (!pilotCheckbox || typeof windowRef.togglePilotCamera !== 'function') return false;

        event.preventDefault();
        const nextState = !pilotCheckbox.checked;
        pilotCheckbox.checked = nextState;
        windowRef.togglePilotCamera(nextState);
        return true;
    }
    function handleFocusSelected(event) {
        if (!isViewportHotkeyActionTriggered(event, 'focus_selected', 'press')) return false;

        const selectedUUIDs = getSelectedObjectUUIDs() || [];
        const engine = getEngine();
        if (!engine || !engine.editorCamera || selectedUUIDs.length === 0) return false;

        const resolvedSelection = getSelectedObjects();
        const selectedObjects = resolvedSelection.length > 0
            ? resolvedSelection
            : selectedUUIDs
                .map((uuid) => engine.gameObjects && engine.gameObjects.find((g) => g.uuid === uuid))
                .filter(Boolean);
        if (selectedObjects.length === 0) return false;

        const combinedBox = new THREERef.Box3();
        const objectBox = new THREERef.Box3();
        const worldPosition = new THREERef.Vector3();
        let hasTargets = false;

        selectedObjects.forEach((go) => {
            if (!go || !go.mesh) return;

            hasTargets = true;
            go.mesh.updateMatrixWorld(true);
            if (go.isVirtual === true && go.type === 'Bone') {
                go.mesh.getWorldPosition(worldPosition);
                combinedBox.expandByPoint(worldPosition);
                return;
            }
            objectBox.setFromObject(go.mesh);

            if (!objectBox.isEmpty()) {
                combinedBox.union(objectBox);
                return;
            }

            // Empty objects (or objects without renderable geometry)
            // still need a valid focus target.
            go.mesh.getWorldPosition(worldPosition);
            combinedBox.expandByPoint(worldPosition);
        });

        if (hasTargets && !combinedBox.isEmpty()) {
            event.preventDefault();
            engine.editorCamera.focus(combinedBox);
            return true;
        }

        return false;
    }

    function setObjectViewportVisibility(go) {
        if (!go || !go.mesh) return;
        go.mesh.visible = go.enabled !== false && !go.invisible;
    }

    function syncVisibilityUi(changed) {
        if (!changed) return;
        if (typeof windowRef.markSceneDirty === 'function') windowRef.markSceneDirty();
        refreshOutliner();
        refreshInspector();
        updateInspectorValues();
    }

    function handleVisibilityHotkeys(event) {
        const toggleSelected = isViewportHotkeyActionTriggered(event, 'toggle_visibility_selected', 'press');
        const revealAll = isViewportHotkeyActionTriggered(event, 'reveal_hidden_all', 'press');
        if (!toggleSelected && !revealAll) return false;

        const engine = getEngine();
        if (!engine || !Array.isArray(engine.gameObjects)) return false;

        event.preventDefault();

        if (revealAll) {
            let changed = false;
            engine.gameObjects.forEach((go) => {
                if (!go || !go.invisible) return;
                go.invisible = false;
                setObjectViewportVisibility(go);
                changed = true;
            });
            syncVisibilityUi(changed);
            return true;
        }

        const selectedUUIDs = getSelectedObjectUUIDs() || [];
        if (selectedUUIDs.length === 0) return true;

        const selectedObjects = selectedUUIDs
            .map((uuid) => engine.gameObjects.find((go) => go.uuid === uuid))
            .filter(Boolean);
        if (selectedObjects.length === 0) return true;

        const shouldHide = selectedObjects.some((go) => !go.invisible);
        let changed = false;
        selectedObjects.forEach((go) => {
            if (go.invisible === shouldHide) return;
            go.invisible = shouldHide;
            setObjectViewportVisibility(go);
            changed = true;
        });
        syncVisibilityUi(changed);
        return true;
    }

    function handleViewportSelectionLockHotkeys(event) {
        const toggleSelected = isViewportHotkeyActionTriggered(event, 'toggle_selection_lock_selected', 'press');
        const unlockAll = isViewportHotkeyActionTriggered(event, 'unlock_selection_lock_all', 'press');
        if (!toggleSelected && !unlockAll) return false;

        const engine = getEngine();
        if (!engine || !Array.isArray(engine.gameObjects)) return false;

        event.preventDefault();

        if (unlockAll) {
            let changed = false;
            engine.gameObjects.forEach((go) => {
                if (!go || !go.editorUnpickable) return;
                go.editorUnpickable = false;
                changed = true;
            });
            syncVisibilityUi(changed);
            return true;
        }

        const selectedUUIDs = getSelectedObjectUUIDs() || [];
        if (selectedUUIDs.length === 0) return true;

        const selectedObjects = selectedUUIDs
            .map((uuid) => engine.gameObjects.find((go) => go.uuid === uuid))
            .filter(Boolean);
        if (selectedObjects.length === 0) return true;

        const shouldRestrict = selectedObjects.some((go) => !go.editorUnpickable);
        let changed = false;
        selectedObjects.forEach((go) => {
            if (go.editorUnpickable === shouldRestrict) return;
            go.editorUnpickable = shouldRestrict;
            changed = true;
        });
        syncVisibilityUi(changed);
        return true;
    }

    function isViewportPanelHovered() {
        const layoutMgr = getLayoutManager();
        const hoveredType = layoutMgr && layoutMgr.hoveredPanel
            ? String(layoutMgr.hoveredPanel.type || '').toLowerCase()
            : '';
        return hoveredType === 'viewport';
    }

    function handleStopEmbeddedGameHotkey(event) {
        if (!isViewportHotkeyActionTriggered(event, 'stop_game_embedded', 'press')) return false;

        const engine = getEngine();
        if (!engine || !engine.isPlaying) return false;

        event.preventDefault();
        event.stopPropagation();

        if (typeof windowRef.stopGameInEditor === 'function') {
            windowRef.stopGameInEditor();
            return true;
        }
        if (typeof windowRef.stopEditorSimulation === 'function') {
            windowRef.stopEditorSimulation();
            return true;
        }
        if (typeof windowRef.toggleSimulation === 'function') {
            windowRef.toggleSimulation();
            return true;
        }
        return false;
    }

    function handlePlayHotkeys(event) {
        const playExternal = isViewportHotkeyActionTriggered(event, 'play_game_external', 'press');
        const playEmbedded = isViewportHotkeyActionTriggered(event, 'play_game_embedded', 'press');
        if (!playExternal && !playEmbedded) return false;

        if (playExternal) {
            event.preventDefault();
            event.stopPropagation();
            if (typeof windowRef.playGameExternal === 'function') {
                windowRef.playGameExternal();
                return true;
            }
            if (typeof windowRef.playGame === 'function') {
                windowRef.playGame({ inEditor: false });
                return true;
            }
            return false;
        }

        if (!isViewportPanelHovered()) return false;
        event.preventDefault();
        event.stopPropagation();

        if (playEmbedded) {
            if (typeof windowRef.playGameInEditor === 'function') {
                windowRef.playGameInEditor();
                return true;
            }
            if (typeof windowRef.playGame === 'function') {
                windowRef.playGame({ inEditor: true });
                return true;
            }
            return false;
        }

        return false;
    }

    function handleGlobalExternalPlayHotkey(event) {
        if (!event || event.repeat) return false;
        if (!isViewportHotkeyActionTriggered(event, 'play_game_external', 'press')) return false;
        event.preventDefault();
        event.stopPropagation();
        if (typeof windowRef.playGameExternal === 'function') {
            windowRef.playGameExternal();
            return true;
        }
        if (typeof windowRef.playGame === 'function') {
            windowRef.playGame({ inEditor: false });
            return true;
        }
        return false;
    }

    function handleDelete(event) {
        if (!isViewportHotkeyActionTriggered(event, 'delete_selected', 'press')) return false;

        const layoutMgr = getLayoutManager();
        const hoveredType = layoutMgr && layoutMgr.hoveredPanel ? layoutMgr.hoveredPanel.type : null;
        if (hoveredType === 'logiceditor' || hoveredType === 'scripteditor') return false;

        const selectedFilePaths = getSelectedFilePaths() || [];
        if (selectedFilePaths.length > 0) {
            event.preventDefault();
            if (typeof windowRef.uiDeleteFile === 'function') windowRef.uiDeleteFile(selectedFilePaths[0]);
            return true;
        }

        const selectedUUIDs = getSelectedObjectUUIDs() || [];
        const engine = getEngine();
        const history = getHistory();
        if (!engine || !history || selectedUUIDs.length === 0) return false;

        if (selectedUUIDs.length === 1) {
            if (DeleteObjectCommand) {
                const cmd = new DeleteObjectCommand(engine, selectedUUIDs[0]);
                history.execute(cmd);
                return true;
            }
            return false;
        }

        if (DeleteObjectCommand && CompositeCommand) {
            const subCommands = selectedUUIDs.map((uuid) => new DeleteObjectCommand(engine, uuid));
            const composite = new CompositeCommand('Delete Multiple Objects', subCommands);
            history.execute(composite);
            clearSelection(false);
            return true;
        }

        return false;
    }

    function handleFileClipboard(event) {
        if (!(event.ctrlKey || event.metaKey)) return false;

        const layoutMgr = getLayoutManager();
        const hoveredType = layoutMgr && layoutMgr.hoveredPanel
            ? String(layoutMgr.hoveredPanel.type || '').toLowerCase()
            : '';
        if (hoveredType && hoveredType !== 'files') return false;

        const key = String(event.key || '').toLowerCase();
        const selectedFilePaths = getSelectedFilePaths() || [];

        if (key === 'c' && selectedFilePaths.length > 0) {
            event.preventDefault();
            if (typeof windowRef.uiCopy === 'function') windowRef.uiCopy(selectedFilePaths[0]);
            return true;
        }

        if (key === 'x' && selectedFilePaths.length > 0) {
            event.preventDefault();
            if (typeof windowRef.uiCut === 'function') windowRef.uiCut(selectedFilePaths[0]);
            return true;
        }

        if (key === 'v') {
            const browserElement = documentRef.getElementById('browser-content');
            const clipboard = getClipboard();
            if (browserElement && browserElement.dataset.currentPath && clipboard) {
                event.preventDefault();
                if (typeof windowRef.uiPaste === 'function') windowRef.uiPaste(browserElement.dataset.currentPath);
                return true;
            }
        }

        return false;
    }

    function handleObjectClipboard(event) {
        if (!(event.ctrlKey || event.metaKey) || event.altKey) return false;

        const key = String(event.key || '').toLowerCase();
        if (key !== 'c' && key !== 'v') return false;

        const layoutMgr = getLayoutManager();
        const hoveredType = layoutMgr && layoutMgr.hoveredPanel
            ? String(layoutMgr.hoveredPanel.type || '').toLowerCase()
            : '';
        if (hoveredType && hoveredType !== 'viewport' && hoveredType !== 'outliner') return false;

        const engine = getEngine();
        if (!engine) return false;

        if (key === 'c') {
            const copiedCount = copyGameObjectsToClipboard(engine, getSelectedObjectUUIDs() || []);
            if (copiedCount <= 0) return false;
            event.preventDefault();
            event.stopPropagation();
            return true;
        }

        const pastedUUIDs = pasteGameObjectsFromClipboard(engine, getHistory());
        if (pastedUUIDs.length === 0) return false;
        event.preventDefault();
        event.stopPropagation();
        return true;
    }

    function handleFileRename(event) {
        if (!event || event.key !== 'F2') return false;
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return false;

        const selectedFilePaths = getSelectedFilePaths() || [];
        if (selectedFilePaths.length === 0) return false;

        event.preventDefault();
        event.stopPropagation();
        if (typeof windowRef.uiRenameFile === 'function') {
            windowRef.uiRenameFile(selectedFilePaths[0]);
            return true;
        }
        return false;
    }

    function handleAssetDuplicateHotkey(event) {
        const layoutMgr = getLayoutManager();
        const hoveredType = layoutMgr && layoutMgr.hoveredPanel
            ? String(layoutMgr.hoveredPanel.type || '').toLowerCase()
            : '';
        if (hoveredType !== 'files' || isTypingInInput()) return false;
        if (!isViewportHotkeyActionTriggered(event, 'duplicate_selected', 'press')) return false;

        event.preventDefault();
        event.stopPropagation();

        const selectedFilePaths = getSelectedFilePaths() || [];
        if (selectedFilePaths.length > 0 && typeof windowRef.uiDuplicateFile === 'function') {
            windowRef.uiDuplicateFile(selectedFilePaths[0]);
        }
        return true;
    }

    function handleDuplicate(event) {
        if (handleAssetDuplicateHotkey(event)) return true;
        if (!isViewportHotkeyActionTriggered(event, 'duplicate_selected', 'press')) return false;

        const layoutMgr = getLayoutManager();
        const hoveredType = layoutMgr && layoutMgr.hoveredPanel ? String(layoutMgr.hoveredPanel.type || '').toLowerCase() : '';
        if (hoveredType === 'logiceditor' || hoveredType === 'scripteditor') return false;

        const logicSystem = windowRef.logicSystemInstance || null;
        const logicContainer = logicSystem && logicSystem.container ? logicSystem.container : null;
        const activeElement = documentRef.activeElement || null;
        if (logicContainer && activeElement && typeof logicContainer.contains === 'function' && logicContainer.contains(activeElement)) {
            return false;
        }

        event.preventDefault();
        const selectedUUIDs = getSelectedObjectUUIDs() || [];
        const engine = getEngine();
        const history = getHistory();
        if (!engine || !history || !DuplicateObjectCommand || selectedUUIDs.length === 0) return false;

        if (selectedUUIDs.length === 1) {
            const cmd = new DuplicateObjectCommand(engine, selectedUUIDs[0]);
            history.execute(cmd);
            return true;
        }

        if (CompositeCommand) {
            const commands = selectedUUIDs.map((uuid) => new DuplicateObjectCommand(engine, uuid));
            history.execute(new CompositeCommand('Duplicate Multiple Objects', commands));
            const duplicatedUUIDs = commands
                .map((command) => command && command.newObjectUUID)
                .filter(Boolean);
            if (duplicatedUUIDs.length > 0 && typeof windowRef.applySelectionState === 'function') {
                windowRef.applySelectionState(duplicatedUUIDs);
            }
            return true;
        }

        const duplicatedUUIDs = [];
        selectedUUIDs.forEach((uuid) => {
            const cmd = new DuplicateObjectCommand(engine, uuid);
            history.execute(cmd);
            if (cmd.newObjectUUID) duplicatedUUIDs.push(cmd.newObjectUUID);
        });
        if (duplicatedUUIDs.length > 0 && typeof windowRef.applySelectionState === 'function') {
            windowRef.applySelectionState(duplicatedUUIDs);
        }
        return true;
    }

    function handleTransformReset(event) {
        const resetPosition = isViewportHotkeyActionTriggered(event, 'reset_position', 'press');
        const resetRotation = isViewportHotkeyActionTriggered(event, 'reset_rotation', 'press');
        const resetScale = isViewportHotkeyActionTriggered(event, 'reset_scale', 'press');
        if (!resetPosition && !resetRotation && !resetScale) return false;

        const selectedUUID = getSingleSelectedUUID();
        const engine = getEngine();
        const history = getHistory();
        if (!selectedUUID || !engine || !history || !SetTransformCommand) return false;

        const go = engine.gameObjects && engine.gameObjects.find((g) => g.uuid === selectedUUID);
        if (!go) return false;

        event.preventDefault();

        const beforeTransform = captureTransform(go);
        if (!beforeTransform) return false;

        if (resetPosition) go.position.set(0, 0, 0);
        if (resetRotation) go.rotation.set(0, 0, 0);
        if (resetScale) go.scale.set(1, 1, 1);

        const afterTransform = captureTransform(go);
        if (!afterTransform) return false;

        const cmd = new SetTransformCommand(engine, go.uuid, beforeTransform, afterTransform);
        history.execute(cmd);

        const activeGizmo = getActiveGizmo();
        if (activeGizmo && activeGizmo.target === go.mesh) {
            activeGizmo.updatePosition(getIsLocal());
        }
        updateInspectorValues();
        return true;
    }

    function handleKeyDown(event) {
        if (!event) return;
        if (handleSaveProjectHotkey(event)) return;
        if (handleStopEmbeddedGameHotkey(event)) return;
        if (isTypingInInput()) return;
        if (shouldBlockForViewportNavigation(event)) return;
        if (handleModalTransformHotkeys(event)) return;
        if (handleViewportContextMenuHotkey(event)) return;

        if (handleUndoRedo(event)) return;
        if (handleSelectedCameraViewShortcut(event)) return;
        if (handleModeHotkeys(event)) return;
        if (handleFocusSelected(event)) return;
        if (handleVisibilityHotkeys(event)) return;
        if (handleViewportSelectionLockHotkeys(event)) return;
        if (handlePlayHotkeys(event)) return;

        if (handleDelete(event)) return;
        if (handleFileRename(event)) return;
        if (handleFileClipboard(event)) return;
        if (handleObjectClipboard(event)) return;
        if (handleDuplicate(event)) return;
        handleTransformReset(event);
    }

    function handleKeyDownCapture(event) {
        if (!event) return;
        if (handleGlobalExternalPlayHotkey(event)) {
            if (typeof event.stopImmediatePropagation === 'function') {
                event.stopImmediatePropagation();
            }
            return;
        }
        if (handleAssetDuplicateHotkey(event)) {
            if (typeof event.stopImmediatePropagation === 'function') {
                event.stopImmediatePropagation();
            }
            return;
        }
        if (handleStopEmbeddedGameHotkey(event)) {
            if (typeof event.stopImmediatePropagation === 'function') {
                event.stopImmediatePropagation();
            }
        }
    }

    windowRef.addEventListener('keydown', handleKeyDownCapture, true);
    windowRef.addEventListener('keydown', handleKeyDown);

    const controller = {
        handleKeyDown,
        dispose() {
            windowRef.removeEventListener('keydown', handleKeyDownCapture, true);
            windowRef.removeEventListener('keydown', handleKeyDown);
        }
    };

    windowRef.__editorHotkeysController = controller;
    setEditorContextValue('editorHotkeysController', controller);
    return controller;
}




