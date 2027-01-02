import { setEditorContextValue } from '../app/EditorContext.js?v=1';

import {
    copyGameObjectsToClipboard,
    cutGameObjectsToClipboard,
    hasCutGameObjectsInClipboard,
    pasteGameObjectsFromClipboard
} from '../objects/ObjectClipboard.js?v=2';
import {
    copySelectedBonePoses,
    pasteBonePoses
} from '../animation/BonePoseClipboard.js?v=4';
import { notifyDirectTransformCommit } from '../animation/DirectTransformCommit.js?v=1';
import { DeleteBoneCommand } from '../history/DeleteBoneCommand.js?v=4';

const VIEWPORT_DISPLAY_MODE_BY_CODE = new Map([
    ['Digit1', 'shaded'],
    ['Digit2', 'solid'],
    ['Digit3', 'wireframe']
]);

export function createEditorHotkeysController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;
    const THREERef = options.THREE || windowRef.THREE;

    if (!windowRef || !documentRef || !THREERef) return null;
    if (windowRef.__editorHotkeysController) return windowRef.__editorHotkeysController;
    let lastMeshGrabAt = null;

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
    const MODE_DOUBLE_PRESS_MAX_GAP_MS = 500;
    const modePressState = {
        mode: null,
        stamp: -Infinity
    };
    const showToast = (message, type = 'info') => {
        if (typeof options.showToast === 'function') options.showToast(message, type);
        else if (typeof windowRef.showToast === 'function') windowRef.showToast(message, type);
    };
    let saveProjectHotkeyInFlight = null;
    let selectAllBoneOwner = null;
    const findSelectedBoneOwner = (selectedObjects) => {
        for (let index = selectedObjects.length - 1; index >= 0; index -= 1) {
            const object = selectedObjects[index];
            if (object?.isVirtual === true
                && (object.type === 'Bone' || object.isEditorIKHandle === true)
                && object.parent?.mesh) return object.parent;
        }
        return null;
    };
    const rememberSelectionScope = () => {
        const selectedObjects = getSelectedObjects();
        if (selectedObjects.length > 0) selectAllBoneOwner = findSelectedBoneOwner(selectedObjects);
    };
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
        view_scene_camera: Object.freeze([{ trigger: 'press', tokens: Object.freeze(['KeyC']) }]),
        set_default_scene_camera: Object.freeze([{ trigger: 'press', tokens: Object.freeze(['Shift', 'KeyC']) }]),
        toggle_visibility_selected: Object.freeze([{ trigger: 'press', tokens: Object.freeze(['KeyH']) }]),
        reveal_hidden_all: Object.freeze([{ trigger: 'press', tokens: Object.freeze(['Alt', 'KeyH']) }]),
        toggle_selection_lock_selected: Object.freeze([{ trigger: 'press', tokens: Object.freeze(['KeyL']) }]),
        unlock_selection_lock_all: Object.freeze([{ trigger: 'press', tokens: Object.freeze(['Alt', 'KeyL']) }]),
        select_all: Object.freeze([
            { trigger: 'press', tokens: Object.freeze(['Ctrl', 'KeyA']) },
            { trigger: 'press', tokens: Object.freeze(['KeyA']) }
        ]),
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
        const role = typeof activeElement.getAttribute === 'function'
            ? String(activeElement.getAttribute('role') || '').toLowerCase()
            : '';
        if (role === 'textbox' || role === 'spinbutton' || role === 'combobox') return true;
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
            if (event.shiftKey) {
                if (typeof windowRef.uiActionEditorRedoHistory === 'function') windowRef.uiActionEditorRedoHistory();
                else history.redo();
            } else if (typeof windowRef.uiActionEditorUndoHistory === 'function') windowRef.uiActionEditorUndoHistory();
            else history.undo();
            return true;
        }
        if (key === 'y') {
            event.preventDefault();
            if (typeof windowRef.uiActionEditorRedoHistory === 'function') windowRef.uiActionEditorRedoHistory();
            else history.redo();
            return true;
        }
        return false;
    }

    function handleDynamicTransformHotkeys(event) {
        if (windowRef.isDynamicTransformMode !== true) return false;
        if (event.repeat === true || event.ctrlKey || event.altKey || event.metaKey) return false;

        const code = String(event.code || '').trim();
        const modalActive = typeof windowRef.isViewportModalTransformActive === 'function'
            && windowRef.isViewportModalTransformActive() === true;
        const consume = () => {
            event.preventDefault();
            event.stopPropagation();
            return true;
        };

        if (modalActive && (code === 'Enter' || code === 'NumpadEnter')) {
            if (typeof windowRef.confirmViewportModalTransform === 'function') {
                windowRef.confirmViewportModalTransform();
            }
            return consume();
        }
        if (modalActive && code === 'Escape') {
            if (typeof windowRef.cancelViewportModalTransform === 'function') {
                windowRef.cancelViewportModalTransform();
            }
            return consume();
        }

        if (modalActive && typeof windowRef.inputViewportModalTransformNumber === 'function') {
            let numericKey = null;
            if (/^(Digit|Numpad)[0-9]$/.test(code)) numericKey = code.slice(-1);
            else if (code === 'Period' || code === 'NumpadDecimal') numericKey = '.';
            else if (code === 'Minus' || code === 'NumpadSubtract') numericKey = '-';
            else if (code === 'Backspace') numericKey = 'Backspace';
            if (numericKey !== null && windowRef.inputViewportModalTransformNumber(numericKey)) return consume();
        }

        if (modalActive && (code === 'KeyX' || code === 'KeyY' || code === 'KeyZ')) {
            // EDGE/Three.js is Y-up while Blender 2.7x is Z-up. Keep the
            // Blender keys spatially familiar: Z is vertical and Y is depth.
            const axis = {
                KeyX: 'X',
                KeyY: 'Z',
                KeyZ: 'Y'
            }[code];
            if (event.shiftKey && typeof windowRef.setViewportModalTransformAxisExclusion === 'function') {
                windowRef.setViewportModalTransformAxisExclusion(axis);
            } else if (!event.shiftKey && typeof windowRef.setViewportModalTransformAxis === 'function') {
                windowRef.setViewportModalTransformAxis(axis);
            }
            return consume();
        }

        if (modalActive
            && code === 'KeyR'
            && typeof windowRef.getViewportModalTransformMode === 'function'
            && windowRef.getViewportModalTransformMode() === 'rotate') {
            if (typeof windowRef.setViewportModalTransformAxisRaw === 'function') {
                windowRef.setViewportModalTransformAxisRaw('ROTATE_TRACKBALL');
            }
            return consume();
        }

        const modeByCode = {
            KeyG: 'translate',
            KeyS: 'scale',
            KeyR: 'rotate'
        };
        const requestedMode = modeByCode[code];
        if (requestedMode) {
            if (!event.shiftKey && typeof windowRef.startViewportModalTransform === 'function') {
                windowRef.startViewportModalTransform(requestedMode, event);
            }
            return consume();
        }

        // W/E are deliberately inert while Dynamic is active. R is handled
        // above as Blender-style rotate instead of the standard scale shortcut.
        if (!event.shiftKey && (code === 'KeyW' || code === 'KeyE')) return consume();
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
        const activateModeOrBeginModal = (mode) => {
            const stamp = Number(event && event.timeStamp);
            const eventStamp = Number.isFinite(stamp) ? stamp : Date.now();
            const isDoublePress = event?.repeat !== true
                && modePressState.mode === mode
                && eventStamp >= modePressState.stamp
                && (eventStamp - modePressState.stamp) <= MODE_DOUBLE_PRESS_MAX_GAP_MS;

            if (event?.repeat !== true) {
                modePressState.mode = mode;
                modePressState.stamp = eventStamp;
            }

            if (isDoublePress && beginModal(mode)) {
                modePressState.mode = null;
                modePressState.stamp = -Infinity;
                event.preventDefault();
                return true;
            }

            setMode(mode);
            event.preventDefault();
            return true;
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
            return windowRef.setViewportModalTransformAxisRaw('ROTATE_TRACKBALL') === true;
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
            return activateModeOrBeginModal('translate');
        }
        if (isViewportHotkeyActionTriggered(event, 'mode_rotate', 'press')) {
            return activateModeOrBeginModal('rotate');
        }
        if (isViewportHotkeyActionTriggered(event, 'mode_scale', 'press')) {
            return activateModeOrBeginModal('scale');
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

    function handleCameraViewShortcut(event, preferDefaultAssignment = false) {
        if (!isViewportPanelHovered() || event.repeat || getEngine()?.isPlaying) return false;
        const pilot = windowRef.__pilotCameraController;
        if (!pilot) return false;
        const assign = isViewportHotkeyActionTriggered(event, 'set_default_scene_camera', 'press');
        if (!assign && (preferDefaultAssignment || !isViewportHotkeyActionTriggered(event, 'view_scene_camera', 'press'))) return false;
        event.preventDefault();
        if (assign) {
            if (pilot.setSelectedAsDefault()) windowRef.stopViewportBoneCircleSelect?.();
        } else {
            pilot.togglePilotCamera(!windowRef.isPilotingCamera);
        }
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

    function syncVisibilityUi(changed, markDirty = true) {
        if (!changed) return;
        if (markDirty && typeof windowRef.markSceneDirty === 'function') windowRef.markSceneDirty();
        refreshOutliner();
        refreshInspector();
        updateInspectorValues();
    }

    function handleVisibilityHotkeys(event) {
        const toggleSelected = isViewportHotkeyActionTriggered(event, 'toggle_visibility_selected', 'press');
        const revealAll = isViewportHotkeyActionTriggered(event, 'reveal_hidden_all', 'press');
        if (!toggleSelected && !revealAll) return false;
        if (!isViewportPanelHovered()) return false;

        const engine = getEngine();
        if (!engine || !Array.isArray(engine.gameObjects)) return false;

        event.preventDefault();

        if (revealAll) {
            let changed = false;
            let objectVisibilityChanged = false;
            if (typeof windowRef.revealAllEditorIKHandles === 'function') {
                changed = windowRef.revealAllEditorIKHandles() === true || changed;
            }
            engine.gameObjects.forEach((go) => {
                if (Array.isArray(go?.editorHiddenBones) && go.editorHiddenBones.length > 0) {
                    go.editorHiddenBones = [];
                    changed = true;
                }
                if (!go || !go.invisible) return;
                go.invisible = false;
                setObjectViewportVisibility(go);
                changed = true;
                objectVisibilityChanged = true;
            });
            windowRef.refreshEditorBoneHelpers?.();
            syncVisibilityUi(changed, objectVisibilityChanged);
            return true;
        }

        const selectedUUIDs = getSelectedObjectUUIDs() || [];
        if (selectedUUIDs.length === 0) return true;

        const selectedBoneObjects = getSelectedObjects().filter((object) => (
            object?.isVirtual === true
            && (object.type === 'Bone' || object.isEditorIKHandle === true)
            && object.parent
        ));
        if (selectedBoneObjects.length > 0) {
            const hiddenIds = new Set();
            selectedBoneObjects.forEach((object) => {
                if (object.isEditorIKHandle === true) {
                    object.setEditorHidden?.(true);
                } else {
                    const owner = object.parent;
                    const hidden = new Set(Array.isArray(owner.editorHiddenBones) ? owner.editorHiddenBones : []);
                    hidden.add(object.mesh?.name || object.name);
                    owner.editorHiddenBones = Array.from(hidden).filter(Boolean);
                }
                hiddenIds.add(object.uuid);
            });
            const remainingSelection = selectedUUIDs.filter((uuid) => !hiddenIds.has(uuid));
            if (typeof windowRef.applySelectionState === 'function') windowRef.applySelectionState(remainingSelection);
            windowRef.refreshEditorBoneHelpers?.();
            syncVisibilityUi(true, false);
            return true;
        }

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

    function handleViewportDisplayModeHotkey(event) {
        const mode = VIEWPORT_DISPLAY_MODE_BY_CODE.get(event.code);
        if (!mode || event.defaultPrevented || event.repeat || event.ctrlKey || event.altKey || event.shiftKey || event.metaKey
            || !isViewportPanelHovered() || windowRef.isViewportModalTransformActive?.()) return false;
        const engine = getEngine();
        if (!engine || engine.isPlaying || typeof windowRef.setViewportDisplayMode !== 'function') return false;
        windowRef.setViewportDisplayMode(mode);
        event.preventDefault();
        event.stopPropagation();
        return true;
    }

    function handleMeshEditTab(event, meshEdit) {
        if (event.code !== 'Tab' || event.defaultPrevented || event.ctrlKey || event.altKey || event.shiftKey
            || event.metaKey || !meshEdit || isTypingInInput() || shouldBlockForViewportNavigation(event)) return false;
        const panel = String(getLayoutManager()?.hoveredPanel?.type || '').toLowerCase();
        if (panel && panel !== 'viewport' && panel !== 'outliner') return false;
        const engine = getEngine();
        if (!engine || engine.isPlaying) return false;

        const editing = meshEdit.isActive();
        if (!editing && (windowRef.isViewportModalTransformActive?.() || windowRef.isViewportBoxSelectActive?.()
            || windowRef.isViewportBoneCircleSelectActive?.())) return false;
        const uuid = editing ? null : getSingleSelectedUUID();
        if (!editing) {
            if (!uuid) return false;
            const mesh = engine.gameObjects?.find(object => object.uuid === uuid)?.mesh;
            if (!mesh?.isMesh || mesh.userData?.isPrimitive !== true) return false;
        }

        if (!event.repeat) {
            if (editing) {
                if (windowRef.isViewportModalTransformActive?.()) windowRef.confirmViewportModalTransform?.();
                if (windowRef.isViewportBoxSelectActive?.()) windowRef.stopViewportBoxSelect?.();
                meshEdit.exit();
            } else if (!meshEdit.enter(uuid)) return false;
        }
        event.preventDefault();
        event.stopImmediatePropagation?.();
        return true;
    }

    function handleNumpadViewHotkeys(event) {
        if (!isViewportPanelHovered() || event.altKey || event.metaKey || event.shiftKey) return false;
        if (typeof windowRef.isViewportModalTransformActive === 'function'
            && windowRef.isViewportModalTransformActive() === true) return false;

        const engine = getEngine();
        const editorCamera = engine && engine.editorCamera;
        if (!editorCamera || engine.isPlaying || (engine.camera !== editorCamera.camera && !windowRef.isPilotingCamera)) return false;

        const code = String(event.code || '').trim();
        const axisViews = {
            Numpad1: event.ctrlKey ? 'back' : 'front',
            Numpad3: event.ctrlKey ? 'left' : 'right',
            Numpad7: event.ctrlKey ? 'bottom' : 'top'
        };
        const orbitSteps = {
            Numpad2: [0, 15],
            Numpad4: [-15, 0],
            Numpad6: [15, 0],
            Numpad8: [0, -15]
        };

        let handled = false;
        if (axisViews[code] && event.repeat !== true && typeof editorCamera.setAxisView === 'function') {
            handled = editorCamera.setAxisView(axisViews[code]) === true;
        } else if (orbitSteps[code] && !event.ctrlKey && typeof editorCamera.orbitByDegrees === 'function') {
            handled = editorCamera.orbitByDegrees(...orbitSteps[code]) === true;
        } else if (code === 'Numpad5'
            && !event.ctrlKey
            && event.repeat !== true
            && typeof editorCamera.toggleProjection === 'function') {
            handled = editorCamera.toggleProjection() === true;
        }

        if (!handled) return false;
        event.preventDefault();
        event.stopPropagation();
        return true;
    }

    function handleSelectAll(event) {
        if (String(event?.code || '') === 'KeyA' && event.altKey === true) return false;
        const plainA = String(event?.code || '') === 'KeyA'
            && !event.ctrlKey
            && !event.altKey
            && !event.shiftKey
            && !event.metaKey;
        const explicitCtrlA = String(event?.code || '') === 'KeyA'
            && event.ctrlKey === true
            && !event.altKey
            && !event.shiftKey
            && !event.metaKey;
        if (!plainA && !explicitCtrlA && !isViewportHotkeyActionTriggered(event, 'select_all', 'press')) return false;
        if (!explicitCtrlA && !isViewportPanelHovered()) return false;
        if (event.repeat === true) {
            event.preventDefault();
            return true;
        }

        const layoutMgr = getLayoutManager();
        const hoveredType = layoutMgr?.hoveredPanel
            ? String(layoutMgr.hoveredPanel.type || '').toLowerCase()
            : '';
        // The Action Editor owns A for keyframes; the viewport owns A for scene selection.
        if (hoveredType === 'actioneditor') return false;

        const engine = getEngine();
        if (engine?.isPlaying === true) return false;
        if (!Array.isArray(engine?.gameObjects)) return false;

        const selectedObjects = getSelectedObjects();
        let activeArmatureOwner = findSelectedBoneOwner(selectedObjects);

        if (activeArmatureOwner) {
            selectAllBoneOwner = activeArmatureOwner;
        } else if (selectedObjects.length > 0) {
            selectAllBoneOwner = null;
        } else if (selectAllBoneOwner && engine.gameObjects.includes(selectAllBoneOwner)) {
            activeArmatureOwner = selectAllBoneOwner;
        } else {
            selectAllBoneOwner = null;
        }

        let uuids = [];
        if (activeArmatureOwner) {
            const owner = activeArmatureOwner;
            owner.mesh.traverse?.((node) => {
                if (node?.isBone === true
                    && node.name
                    && !(Array.isArray(owner.editorHiddenBones) && owner.editorHiddenBones.includes(node.name))) {
                    uuids.push(`${owner.uuid}_node_${node.name}`);
                }
            });
            const ikHandles = typeof windowRef.getEditorIKSelectionObjectsForOwner === 'function'
                ? windowRef.getEditorIKSelectionObjectsForOwner(owner)
                : [];
            (Array.isArray(ikHandles) ? ikHandles : []).forEach((handle) => {
                if (typeof handle?.uuid === 'string' && handle.uuid) uuids.push(handle.uuid);
            });
        } else {
            uuids = engine.gameObjects
                .filter((gameObject) => gameObject
                    && !gameObject.editorUnpickable
                    && gameObject._editorViewportSuppressed !== true)
                .map((gameObject) => gameObject.uuid);
        }

        event.preventDefault();
        event.stopPropagation();
        if (typeof event.stopImmediatePropagation === 'function') event.stopImmediatePropagation();
        const selectedUUIDs = new Set(selectedObjects.map((object) => object?.uuid).filter(Boolean));
        const allSelected = uuids.length > 0 && uuids.every((uuid) => selectedUUIDs.has(uuid));
        const nextSelection = allSelected ? [] : uuids;
        if (typeof windowRef.selectGameObjects === 'function') windowRef.selectGameObjects(nextSelection, true);
        else if (typeof windowRef.applySelectionState === 'function') windowRef.applySelectionState(nextSelection);
        return true;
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

        const selectedBones = getSelectedObjects()
            .filter((object) => object?.isVirtual === true && object.type === 'Bone')
            .sort((left, right) => {
                const depth = (bone) => {
                    let value = 0;
                    let current = bone?.mesh?.parent;
                    while (current?.isBone === true) { value += 1; current = current.parent; }
                    return value;
                };
                return depth(right) - depth(left);
            });
        if (isViewportPanelHovered() && selectedBones.length > 0) {
            event.preventDefault();
            event.stopPropagation();
            const candidates = selectedBones.map((object) => new DeleteBoneCommand(engine, object.uuid));
            const commands = [];
            const blockedReasons = [];
            candidates.forEach((command) => {
                const validation = command.canExecute();
                if (validation.ok) commands.push(command);
                else if (validation.reason) blockedReasons.push(validation.reason);
            });
            if (commands.length === 0) {
                if (blockedReasons.length > 0) showToast(blockedReasons[0], 'warning');
                return true;
            }
            if (commands.length === 1 || !CompositeCommand) history.execute(commands[0]);
            else history.execute(new CompositeCommand('Delete Bones', commands));
            const deletedIds = new Set(commands.filter((command) => command.didDelete).map((command) => command.boneUUID));
            const remainingSelection = selectedUUIDs.filter((uuid) => !deletedIds.has(uuid));
            if (typeof windowRef.applySelectionState === 'function') windowRef.applySelectionState(remainingSelection);
            else clearSelection(false);
            if (typeof windowRef.markSceneDirty === 'function') windowRef.markSceneDirty();
            if (blockedReasons.length > 0) showToast(blockedReasons[0], 'warning');
            return true;
        }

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
        if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return false;

        const key = String(event.key || '').toLowerCase();
        if (key !== 'c' && key !== 'x' && key !== 'v') return false;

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
            refreshOutliner();
            return true;
        }

        if (key === 'x') {
            const cutCount = cutGameObjectsToClipboard(engine, getSelectedObjectUUIDs() || []);
            if (cutCount <= 0) return false;
            event.preventDefault();
            event.stopPropagation();
            refreshOutliner();
            return true;
        }

        const selectedTarget = getSelectedObjects().at(-1) || null;
        const target = hasCutGameObjectsInClipboard()
            ? (selectedTarget?.isVirtual && selectedTarget.type === 'Bone'
                ? { parentUUID: selectedTarget.parent?.uuid, boneName: selectedTarget.mesh?.name }
                : { parentUUID: selectedTarget?.uuid })
            : {};
        const pastedUUIDs = pasteGameObjectsFromClipboard(engine, getHistory(), target);
        if (pastedUUIDs.length === 0) return false;
        event.preventDefault();
        event.stopPropagation();
        return true;
    }

    function handleBonePoseClipboard(event) {
        if (!(event.ctrlKey || event.metaKey) || event.altKey) return false;
        const key = String(event.key || '').toLowerCase();
        if (key !== 'c' && key !== 'v') return false;
        const mirrored = key === 'v' && event.shiftKey === true;
        const hoveredType = String(getLayoutManager()?.hoveredPanel?.type || '').toLowerCase();
        const outlinerPoseShortcut = hoveredType === 'outliner' && (key === 'c' || mirrored);
        if (hoveredType !== 'viewport' && !outlinerPoseShortcut) return false;
        if (key === 'v' && !mirrored && hasCutGameObjectsInClipboard()) return false;
        const selectedObjects = getSelectedObjects();
        const selectedPoseControls = selectedObjects.filter((object) => (
            object?.isVirtual === true
            && (object.type === 'Bone' || object.isEditorIKHandle === true)
        ));
        if (selectedPoseControls.length === 0) return false;

        const consume = () => {
            event.preventDefault();
            event.stopPropagation();
            event.stopImmediatePropagation?.();
            return true;
        };

        if (key === 'c') {
            return copySelectedBonePoses(selectedPoseControls) > 0 && consume();
        }
        if (mirrored && (event.repeat || windowRef.isViewportModalTransformActive?.())) return consume();

        const count = pasteBonePoses({
            engine: getEngine(),
            history: getHistory(),
            selectedObjects,
            mirrored,
            getEditorIKSelectionObjectsForOwner: windowRef.getEditorIKSelectionObjectsForOwner,
            captureTransform,
            SetTransformCommand,
            CompositeCommand,
            onTransformCommit: (objects) => notifyDirectTransformCommit(windowRef, objects)
        });
        if (count <= 0) return mirrored && consume();
        consume();
        const activeGizmo = getActiveGizmo();
        activeGizmo?.updatePosition?.(getIsLocal());
        updateInspectorValues();
        if (typeof windowRef.markSceneDirty === 'function') windowRef.markSceneDirty();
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

    function transformsMatch(a, b, epsilon = 1e-8) {
        if (!a || !b) return false;
        const componentMatches = (left, right) => left && right
            && Math.abs(left.x - right.x) <= epsilon
            && Math.abs(left.y - right.y) <= epsilon
            && Math.abs(left.z - right.z) <= epsilon;
        return componentMatches(a.position, b.position)
            && componentMatches(a.rotation, b.rotation)
            && componentMatches(a.scale, b.scale);
    }

    function findSkeletonForBone(object) {
        if (object?.isVirtual !== true || object.type !== 'Bone' || !object.mesh) return null;
        const ownerRoot = object.parent && object.parent.mesh;
        if (!ownerRoot || typeof ownerRoot.traverse !== 'function') return null;

        let result = null;
        ownerRoot.traverse((node) => {
            const skeleton = node && node.isSkinnedMesh ? node.skeleton : null;
            if (!result && Array.isArray(skeleton?.bones) && skeleton.bones.includes(object.mesh)) {
                result = skeleton;
            }
        });
        return result;
    }

    function captureSelectedBoneRestTransforms(selectedObjects) {
        const objectsBySkeleton = new Map();
        selectedObjects.forEach((object) => {
            const skeleton = findSkeletonForBone(object);
            if (!skeleton || typeof skeleton.pose !== 'function') return;
            if (!objectsBySkeleton.has(skeleton)) objectsBySkeleton.set(skeleton, []);
            objectsBySkeleton.get(skeleton).push(object);
        });

        const restTransforms = new Map();
        objectsBySkeleton.forEach((boneObjects, skeleton) => {
            const bones = Array.isArray(skeleton.bones) ? skeleton.bones.filter(Boolean) : [];
            const snapshots = bones.map((bone) => ({
                bone,
                position: bone.position.clone(),
                rotation: bone.rotation.clone(),
                quaternion: bone.quaternion.clone(),
                scale: bone.scale.clone()
            }));

            try {
                skeleton.pose();
                boneObjects.forEach((object) => {
                    const restTransform = captureTransform(object);
                    if (restTransform) restTransforms.set(object, restTransform);
                });
            } finally {
                snapshots.forEach(({ bone, position, rotation, quaternion, scale }) => {
                    bone.position.copy(position);
                    bone.rotation.copy(rotation);
                    bone.quaternion.copy(quaternion);
                    bone.scale.copy(scale);
                });
                bones
                    .filter((bone) => bone.parent?.isBone !== true)
                    .forEach((bone) => bone.updateMatrixWorld?.(true));
            }
        });
        return restTransforms;
    }

    function handleTransformReset(event) {
        const dynamicMode = windowRef.isDynamicTransformMode === true;
        const dynamicReset = event.altKey === true
            && !event.ctrlKey
            && !event.shiftKey
            && !event.metaKey;
        const code = String(event.code || '');
        const resetPosition = dynamicMode
            ? dynamicReset && code === 'KeyG'
            : isViewportHotkeyActionTriggered(event, 'reset_position', 'press');
        const resetRotation = dynamicMode
            ? dynamicReset && code === 'KeyR'
            : isViewportHotkeyActionTriggered(event, 'reset_rotation', 'press');
        const resetScale = dynamicMode
            ? dynamicReset && code === 'KeyS'
            : isViewportHotkeyActionTriggered(event, 'reset_scale', 'press');
        if (!resetPosition && !resetRotation && !resetScale) return false;

        const engine = getEngine();
        const history = getHistory();
        if (!engine || !history || !SetTransformCommand) return false;

        const selectedObjects = getSelectedObjects().filter((object) => (
            object
            && object.type !== 'Terrain'
            && object.editorTransformLocked !== true
            && !(object.isVirtual && object.type !== 'Bone' && object.isEditorIKHandle !== true)
        ));
        if (selectedObjects.length === 0) return false;

        event.preventDefault();

        const rotationOnly = resetRotation && !resetPosition && !resetScale;
        const resetTargets = new Set(selectedObjects.map((object) => {
            if (!rotationOnly || object.type !== 'Bone' || object.isVirtual !== true) return object;
            return windowRef.editorIKController?.getRotationResetHandle?.(object.parent, object.mesh?.name) || object;
        }));
        const entries = Array.from(resetTargets)
            .map((object) => ({ object, before: captureTransform(object) }))
            .filter((entry) => entry.before);
        if (entries.length === 0) return false;

        const restTransforms = captureSelectedBoneRestTransforms(entries.map((entry) => entry.object));
        const commands = [];
        const changedObjects = [];
        const boneOwners = new Set();
        entries.forEach(({ object, before }) => {
            const restIKRotation = rotationOnly ? object.getEditorRestRotation?.() : null;
            if (restIKRotation) {
                // Reset only the authored quaternion. The visible handle also includes a display correction.
                const authoredBefore = object.captureEditorPoseTransform?.();
                if (!authoredBefore?.quaternion) return;
                const rotation = new THREERef.Quaternion().copy(authoredBefore.quaternion);
                if (rotation.angleTo(new THREERef.Quaternion().copy(restIKRotation)) <= 1e-6) return;
                const after = { ...authoredBefore, quaternion: restIKRotation };
                if (!object.applyEditorPoseTransform?.(after)) return;
                commands.push(new SetTransformCommand(engine, object.uuid, authoredBefore, after, { editorPose: true }));
                changedObjects.push(object);
                return;
            }
            const target = object.mesh || object;
            const rest = restTransforms.get(object) || object.getEditorResetTransform?.() || null;
            if (resetPosition) {
                if (rest) target.position.copy(rest.position);
                else target.position.set(0, 0, 0);
            }
            if (resetRotation) {
                if (rest) target.rotation.copy(rest.rotation);
                else target.rotation.set(0, 0, 0);
            }
            if (resetScale) {
                if (rest) target.scale.copy(rest.scale);
                else target.scale.set(1, 1, 1);
            }
            if (typeof target.updateMatrixWorld === 'function') target.updateMatrixWorld(true);
            object.syncEditorTransform?.();
            if (object.isVirtual === true && object.type === 'Bone' && object.parent?.mesh) {
                boneOwners.add(object.parent.mesh);
            }

            const after = captureTransform(object);
            if (!after || transformsMatch(before, after)) return;
            commands.push(new SetTransformCommand(engine, object.uuid, before, after));
            changedObjects.push(object);
        });
        boneOwners.forEach((ownerMesh) => ownerMesh.updateMatrixWorld?.(true));

        if (!notifyDirectTransformCommit(windowRef, changedObjects)) {
            if (commands.length === 1) {
                history.execute(commands[0]);
            } else if (commands.length > 1 && CompositeCommand) {
                history.execute(new CompositeCommand('Reset Multiple Transforms', commands));
            } else {
                commands.forEach((command) => history.execute(command));
            }
        }

        const activeGizmo = getActiveGizmo();
        if (activeGizmo && typeof activeGizmo.updatePosition === 'function') {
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
        if (windowRef.isViewportBoxSelectActive?.() === true) {
            if (event.key === 'Escape') {
                windowRef.stopViewportBoxSelect?.();
            } else if (event.code === 'Space') {
                windowRef.setViewportBoxSelectSpaceHeld?.(true);
            } else {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            return;
        }
        const navigationBlocksHotkey = shouldBlockForViewportNavigation(event);
        const circleSelectActive = windowRef.isViewportBoneCircleSelectActive?.() === true;
        if (!navigationBlocksHotkey && (windowRef.isPilotingCamera || circleSelectActive)
            && handleCameraViewShortcut(event, !windowRef.isPilotingCamera)) return;
        if (circleSelectActive) {
            if (event.key === 'Escape' || event.code === 'KeyC') {
                windowRef.stopViewportBoneCircleSelect?.();
            }
            event.preventDefault();
            event.stopPropagation();
            return;
        }
        if (event.code === 'KeyC' && !event.repeat && !event.ctrlKey && !event.altKey
            && !event.metaKey && !event.shiftKey && !windowRef.isPilotingCamera && isViewportPanelHovered()
            && windowRef.startViewportBoneCircleSelect?.() === true) {
            event.preventDefault();
            event.stopPropagation();
            return;
        }
        if (event.code === 'KeyB' && !event.repeat && !event.ctrlKey && !event.altKey
            && !event.metaKey && !event.shiftKey && isViewportPanelHovered()
            && windowRef.startViewportBoxSelect?.() === true) {
            event.preventDefault();
            event.stopPropagation();
            return;
        }
        if (navigationBlocksHotkey) return;
        if (handleDynamicTransformHotkeys(event)) return;
        if (handleNumpadViewHotkeys(event)) return;
        if (handleModalTransformHotkeys(event)) return;
        if (handleViewportDisplayModeHotkey(event)) return;
        if (handleViewportContextMenuHotkey(event)) return;

        if (handleUndoRedo(event)) return;
        if (!windowRef.isPilotingCamera && handleCameraViewShortcut(event)) return;
        if (handleModeHotkeys(event)) return;
        if (handleFocusSelected(event)) return;
        if (handleSelectAll(event)) return;
        if (handleVisibilityHotkeys(event)) return;
        if (handleViewportSelectionLockHotkeys(event)) return;
        if (handlePlayHotkeys(event)) return;

        if (handleDelete(event)) return;
        if (handleFileRename(event)) return;
        if (handleFileClipboard(event)) return;
        if (handleBonePoseClipboard(event)) return;
        if (handleObjectClipboard(event)) return;
        if (handleDuplicate(event)) return;
        handleTransformReset(event);
    }

    function handleKeyDownCapture(event) {
        if (!event) return;
        if (event.code === 'KeyV' && (event.ctrlKey || event.metaKey) && event.shiftKey && !event.altKey) {
            if (!isTypingInInput() && handleBonePoseClipboard(event)) return;
            const pasteClipboardTexture = windowRef.__assetDirectoryController?.pasteClipboardTexture;
            if (event.ctrlKey && !event.metaKey && !event.repeat && typeof pasteClipboardTexture === 'function') {
                event.preventDefault();
                event.stopImmediatePropagation?.();
                event.stopPropagation();
                pasteClipboardTexture();
                return;
            }
        }
        const meshEdit = windowRef.__meshEditController;
        if (handleMeshEditTab(event, meshEdit)) return;
        if (meshEdit?.handleRemoveDoublesKey?.(event)) return;
        if (meshEdit?.handleSubdivideKey?.(event)) return;
        if (meshEdit?.handleCornerAngleKey?.(event)) return;
        if (meshEdit?.isKnifeActive?.() && !isTypingInInput()) {
            if (!event.repeat) {
                if (event.code === 'Escape') meshEdit.cancelKnife();
                else if (['Enter', 'NumpadEnter', 'Space'].includes(event.code)) meshEdit.confirmKnife();
                else if (event.code === 'KeyE') meshEdit.newKnifeStroke();
            }
            event.preventDefault(); event.stopImmediatePropagation?.(); event.stopPropagation(); return;
        }
        if (meshEdit?.isInflateActive?.() && !isTypingInInput()) {
            if (event.code === 'Escape') meshEdit.cancelInflate();
            else if (event.code === 'Enter' || event.code === 'NumpadEnter') meshEdit.confirmInflate();
            else if (!event.repeat) meshEdit.inputInflate(event);
            event.preventDefault(); event.stopImmediatePropagation?.(); event.stopPropagation(); return;
        }
        if (meshEdit?.isSlideActive?.() && !isTypingInInput()) {
            if (event.code === 'Escape') meshEdit.cancelSlide();
            else if (event.code === 'Enter' || event.code === 'NumpadEnter') meshEdit.confirmSlide();
            event.preventDefault(); event.stopImmediatePropagation?.(); event.stopPropagation(); return;
        }
        if (meshEdit?.isBevelActive?.() && !isTypingInInput()) {
            if (event.code === 'Escape') meshEdit.cancelBevel();
            else if (event.code === 'Enter' || event.code === 'NumpadEnter') meshEdit.confirmBevel();
            event.preventDefault();
            event.stopImmediatePropagation?.();
            event.stopPropagation();
            return;
        }
        if (meshEdit?.isLoopCutActive?.() && !isTypingInInput()) {
            if (event.code === 'Escape') meshEdit.cancelLoopCut();
            else if (event.code === 'Enter' || event.code === 'NumpadEnter') meshEdit.confirmLoopCut();
            event.preventDefault();
            event.stopImmediatePropagation?.();
            event.stopPropagation();
            return;
        }
        if (meshEdit?.isActive?.() && isViewportPanelHovered() && !isTypingInInput()) {
            if (event.code === 'KeyG' && !event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey) {
                if (!event.repeat) {
                    const now = Date.now();
                    if (lastMeshGrabAt !== null && now - lastMeshGrabAt < 500) {
                        lastMeshGrabAt = null;
                        if (windowRef.isViewportModalTransformActive?.()) windowRef.cancelViewportModalTransform?.();
                        meshEdit.slideSelection?.();
                    } else {
                        lastMeshGrabAt = now;
                        windowRef.startViewportModalTransform?.('translate', event);
                    }
                }
                event.preventDefault(); event.stopImmediatePropagation?.(); event.stopPropagation(); return;
            }
            lastMeshGrabAt = null;
            const modalActive = windowRef.isViewportModalTransformActive?.() === true;
            const plainA = event.code === 'KeyA' && !event.shiftKey && !event.metaKey;
            const duplicate = event.code === 'KeyD' && event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey;
            const loopCut = event.code === 'KeyR' && event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey;
            const bevel = event.code === 'KeyB' && event.ctrlKey && !event.shiftKey && !event.altKey && !event.metaKey;
            const dissolve = event.code === 'Delete' && !event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey;
            const focusMesh = event.code === 'KeyF' && !event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey;
            const focusShift = event.code === 'KeyF' && event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey;
            const extrude = event.code === 'KeyE' && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey;
            const connect = event.code === 'KeyJ' && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey;
            const inflate = event.code === 'KeyS' && event.altKey && !event.shiftKey && !event.ctrlKey && !event.metaKey;
            const knife = event.code === 'KeyK' && !event.altKey && !event.shiftKey && !event.ctrlKey && !event.metaKey;
            const recalculateNormals = event.code === 'KeyN' && event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey
                && !event.defaultPrevented && getEngine()?.isPlaying !== true && !shouldBlockForViewportNavigation(event);
            const linked = event.code === 'KeyL' && !event.altKey && !event.shiftKey && !event.ctrlKey && !event.metaKey;
            const invert = event.code === 'KeyI' && event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey;
            const hide = event.code==='KeyH'&&!event.ctrlKey&&!event.altKey&&!event.shiftKey&&!event.metaKey;
            const reveal = event.code==='KeyH'&&event.altKey&&!event.ctrlKey&&!event.shiftKey&&!event.metaKey;
            const resizeModifiers = event.ctrlKey && !event.altKey && !event.metaKey;
            const grow = resizeModifiers && (['NumpadAdd', 'Equal'].includes(event.code) || event.key === '+');
            const shrink = resizeModifiers && (['NumpadSubtract', 'Minus'].includes(event.code) || event.key === '-');
            const sceneOnly = ['Delete', 'Backspace', 'KeyH', 'KeyL', 'KeyP', 'KeyF'].includes(event.code)
                || (event.shiftKey && ['KeyW', 'KeyE', 'KeyR'].includes(event.code))
                || (event.altKey && ['KeyG', 'KeyR', 'KeyS'].includes(event.code))
                || ((event.ctrlKey || event.metaKey) && ['KeyC', 'KeyV', 'KeyX'].includes(event.code));
            if (grow || shrink || hide || reveal) {
                if (!event.repeat && !modalActive) {
                    if (grow) meshEdit.growSelection();
                    else if(shrink) meshEdit.shrinkSelection();
                    else if(hide) meshEdit.hideSelection();
                    else meshEdit.revealHidden();
                }
                event.preventDefault(); event.stopImmediatePropagation?.(); event.stopPropagation(); return;
            }
            if (plainA || duplicate || loopCut || bevel || focusMesh || focusShift || extrude || connect || inflate || knife || recalculateNormals || linked || invert || sceneOnly) {
                if (!event.repeat && !modalActive) {
                    if (plainA) {
                        if (event.altKey) meshEdit.clearSelection();
                        else meshEdit.toggleSelectAll();
                    } else if (duplicate) meshEdit.duplicateSelection();
                    else if (loopCut) meshEdit.loopCut();
                    else if (bevel) meshEdit.bevel();
                    else if (dissolve) meshEdit.deleteSelection();
                    else if (extrude) meshEdit.extrudeSelection(event);
                    else if (connect) meshEdit.connectSelection();
                    else if (inflate) meshEdit.inflateSelection();
                    else if (knife) meshEdit.knife();
                    else if (recalculateNormals) meshEdit.recalculateNormalsSelection();
                    else if (linked) meshEdit.selectLinked();
                    else if (invert) meshEdit.invertSelection();
                    else if (focusShift) meshEdit.focusSelection();
                    else if (focusMesh) { if (meshEdit.fillOrFocus) meshEdit.fillOrFocus(); else meshEdit.focusSelection(); }
                }
                event.preventDefault();
                event.stopImmediatePropagation?.();
                event.stopPropagation();
                return;
            }
        }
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
    const handleKeyUp = (event) => {
        if (event?.code === 'Space' && windowRef.isViewportBoxSelectActive?.() === true) {
            windowRef.setViewportBoxSelectSpaceHeld?.(false);
            event.preventDefault();
        }
    };
    windowRef.addEventListener('keyup', handleKeyUp);
    windowRef.addEventListener('edge-object-selection-changed', rememberSelectionScope);

    const controller = {
        handleKeyDown,
        dispose() {
            windowRef.removeEventListener('keydown', handleKeyDownCapture, true);
            windowRef.removeEventListener('keydown', handleKeyDown);
            windowRef.removeEventListener('keyup', handleKeyUp);
            windowRef.removeEventListener('edge-object-selection-changed', rememberSelectionScope);
        }
    };

    windowRef.__editorHotkeysController = controller;
    setEditorContextValue('editorHotkeysController', controller);
    return controller;
}




