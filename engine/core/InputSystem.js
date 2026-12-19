import { installPythonKeywordArgumentSupport } from './PythonKeywordArguments.js?v=2';

const KEYBOARD_KEY_ALIASES = Object.freeze({
    space: ' ',
    spacebar: ' ',
    esc: 'escape',
    ctrl: 'control',
    ctl: 'control',
    return: 'enter',
    del: 'delete',
    ins: 'insert',
    pgup: 'pageup',
    pgdn: 'pagedown',
    left: 'arrowleft',
    right: 'arrowright',
    up: 'arrowup',
    down: 'arrowdown',
    cmd: 'meta',
    command: 'meta',
    win: 'meta',
    windows: 'meta',
    super: 'meta'
});

export class InputSystem {
    constructor(canvas, getGameViewport = null) {
        this.canvas = canvas;
        this.getGameViewport = getGameViewport;
        this.keys = new Map();
        this.keysPressed = new Set();
        this.keysReleased = new Set();
        // Physical activity is separate from gameplay keys. Text fields suppress
        // keyboardDown/Pressed/Released, but any* must still see their input.
        this.activityKeys = new Map();
        this.activityKeysPressed = new Set();
        this.activityKeysReleased = new Set();
        this.activityMouseButtons = new Map();
        this.activityMouseButtonsPressed = new Set();
        this.activityMouseButtonsReleased = new Set();

        this.mouse = {
            buttons: new Map(),
            buttonsPressed: new Set(),
            buttonsReleased: new Set(),
            x: 0,
            y: 0,
            dx: 0,
            dy: 0,
            wheel: 0,
            wheelUp: false,
            wheelDown: false,
            locked: false
        };

        this.gamepads = {
            buttons: new Map(),
            prevButtons: new Map(),
            axes: new Map(),
            prevAxes: new Map(),
            deadzone: 0.15
        };
        this._gamepadsPolled = false;
        this._activeTouchId = null;
        this._lastTouchX = NaN;
        this._lastTouchY = NaN;

        this.config = {
            actions: [],
            axes: [],
            axis2: []
        };

        this._onKeyDown = this._onKeyDown.bind(this);
        this._onKeyUp = this._onKeyUp.bind(this);
        this._onKeyboardActivityDown = this._onKeyboardActivityDown.bind(this);
        this._onKeyboardActivityUp = this._onKeyboardActivityUp.bind(this);
        this._onMouseDown = this._onMouseDown.bind(this);
        this._onMouseUp = this._onMouseUp.bind(this);
        this._onMouseActivityDown = this._onMouseActivityDown.bind(this);
        this._onMouseActivityUp = this._onMouseActivityUp.bind(this);
        this._onMouseMove = this._onMouseMove.bind(this);
        this._onTouchStart = this._onTouchStart.bind(this);
        this._onTouchMove = this._onTouchMove.bind(this);
        this._onTouchEnd = this._onTouchEnd.bind(this);
        this._onWheel = this._onWheel.bind(this);
        this._onContextMenu = this._onContextMenu.bind(this);
        this._onPointerLockChange = this._onPointerLockChange.bind(this);

        this.init();
    }

    init() {
        // A game canvas owns direct touch manipulation. Declaring this before
        // the first contact prevents Android WebView from converting a drag
        // into viewport panning and cancelling the Pointer Events stream.
        if (this.canvas?.style) {
            this.canvas.style.touchAction = 'none';
            this.canvas.style.overscrollBehavior = 'none';
        }
        // Capture before an always-listening GUI Text Input consumes the event.
        window.addEventListener('keydown', this._onKeyboardActivityDown, true);
        window.addEventListener('keyup', this._onKeyboardActivityUp, true);
        // Gameplay listeners remain in bubble phase. A Text Input can consume a
        // key without making keyboardPressed() or mapped actions fire.
        window.addEventListener('keydown', this._onKeyDown);
        window.addEventListener('keyup', this._onKeyUp);
        // GUI widgets are DOM elements above the canvas. Window capture plus the
        // viewport filter lets their clicks count without counting editor panels.
        window.addEventListener('mousedown', this._onMouseActivityDown, true);
        window.addEventListener('mouseup', this._onMouseActivityUp, true);
        // Runtime GUI widgets live above the canvas, so a canvas-only wheel
        // listener misses wheel input while the pointer is over an interface.
        // Capture at window level and keep the canvas bounds filter in
        // _onWheel so editor chrome and other page UI remain excluded.
        window.addEventListener('wheel', this._onWheel, { capture: true, passive: true });
        this.canvas.addEventListener('mousedown', this._onMouseDown);
        window.addEventListener('mouseup', this._onMouseUp);
        window.addEventListener('mousemove', this._onMouseMove);
        // Android/WebView and mobile web builds expose the primary finger as
        // mouse button 0, keeping existing game input mappings useful on touch.
        this.canvas.addEventListener('touchstart', this._onTouchStart, { passive: false });
        this.canvas.addEventListener('touchmove', this._onTouchMove, { passive: false });
        window.addEventListener('touchend', this._onTouchEnd, { passive: false });
        window.addEventListener('touchcancel', this._onTouchEnd, { passive: false });
        this.canvas.addEventListener('contextmenu', this._onContextMenu);
        document.addEventListener('pointerlockchange', this._onPointerLockChange);
    }

    updateConfig(config) {
        this.config = config || { actions: [], axes: [], axis2: [] };
    }

    _isEditableEventTarget(target) {
        if (!target || typeof target !== 'object') return false;
        if (target.isContentEditable) return true;
        const tagName = String(target.tagName || '').toUpperCase();
        if (tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT') return true;
        return typeof target.closest === 'function'
            && !!target.closest('[data-EDGE-widget-kind="text-input"]');
    }

    _isRuntimeTextInputEventTarget(target) {
        if (!target || typeof target !== 'object' || typeof target.closest !== 'function') return false;
        return !!target.closest('#EDGE-runtime-gui-root, [data-EDGE-widget-kind="text-input"]');
    }

    _runtimeTextInputAllowsGameplayKeyboard(target) {
        if (!target || typeof target !== 'object' || typeof target.closest !== 'function') return false;
        const textInput = target.closest('[data-EDGE-widget-kind="text-input"]');
        if (!textInput || typeof textInput.getAttribute !== 'function') return false;
        return textInput.getAttribute('data-EDGE-consume-keyboard-input') === 'false';
    }

    // --- PUBLIC API ---

    down(name) {
        this._ensureGamepadSnapshot();
        const action = this.config.actions.find(a => a.name === name);
        if (!action) return false;
        return action.bindings.some(b => this._isBindingActive(b));
    }

    pressed(name) {
        this._ensureGamepadSnapshot();
        const action = this.config.actions.find(a => a.name === name);
        if (!action) return false;
        return action.bindings.some(b => this._isBindingJustPressed(b));
    }

    released(name) {
        this._ensureGamepadSnapshot();
        const action = this.config.actions.find(a => a.name === name);
        if (!action) return false;
        return action.bindings.some(b => this._isBindingJustReleased(b));
    }

    axis(name) {
        this._ensureGamepadSnapshot();
        const axis = this.config.axes.find(a => a.name === name);
        if (!axis) return 0;
        let val = 0;
        axis.bindings.forEach(b => {
            val += this._getBindingValue(b) * (b.scale || 1);
        });
        return Math.max(-1, Math.min(1, val));
    }

    axis2(name) {
        const axis2 = this.config.axis2.find(a => a.name === name);
        if (!axis2) return { x: 0, y: 0 };
        return {
            x: this.axis(axis2.xAxis),
            y: this.axis(axis2.yAxis)
        };
    }

    keyboardDown(key) {
        return !!this.keys.get(this._normalizeKeyboardKeyName(key));
    }

    keyboardPressed(key) {
        return this.keysPressed.has(this._normalizeKeyboardKeyName(key));
    }

    keyboardReleased(key) {
        return this.keysReleased.has(this._normalizeKeyboardKeyName(key));
    }

    mouseDown(button = 0) {
        return !!this.mouse.buttons.get(Number(button) || 0);
    }

    mousePressed(button = 0) {
        return this.mouse.buttonsPressed.has(Number(button) || 0);
    }

    mouseReleased(button = 0) {
        return this.mouse.buttonsReleased.has(Number(button) || 0);
    }

    anyDown() {
        this._ensureGamepadSnapshot();
        return this._hasAnyActivityKeyboardDown()
            || this._hasAnyActivityMouseButtonDown()
            || this._hasAnyGamepadButtonDown();
    }

    anyPressed() {
        this._ensureGamepadSnapshot();
        return this.activityKeysPressed.size > 0
            || this.keysPressed.size > 0
            || this.activityMouseButtonsPressed.size > 0
            || this.mouse.buttonsPressed.size > 0
            || this._hasAnyGamepadButtonPressed();
    }

    anyReleased() {
        this._ensureGamepadSnapshot();
        return this.activityKeysReleased.size > 0
            || this.keysReleased.size > 0
            || this.activityMouseButtonsReleased.size > 0
            || this.mouse.buttonsReleased.size > 0
            || this._hasAnyGamepadButtonReleased();
    }

    // --- FRAME LIFECYCLE ---

    postUpdate() {
        this.keysPressed.clear();
        this.keysReleased.clear();
        this.activityKeysPressed.clear();
        this.activityKeysReleased.clear();
        this.activityMouseButtonsPressed.clear();
        this.activityMouseButtonsReleased.clear();
        this.mouse.buttonsPressed.clear();
        this.mouse.buttonsReleased.clear();
        this.mouse.dx = 0;
        this.mouse.dy = 0;
        this.mouse.wheel = 0;
        this.mouse.wheelUp = false;
        this.mouse.wheelDown = false;
        this._gamepadsPolled = false;
    }

    // --- INTERNAL HELPERS ---

    _normalizeKeyboardKeyName(key) {
        if (key === ' ') return ' ';
        const normalized = String(key ?? '').trim().toLowerCase();
        return KEYBOARD_KEY_ALIASES[normalized] ?? normalized;
    }

    _isBindingActive(b) {
        if (b.type === 'key') return !!this.keys.get(this._normalizeKeyboardKeyName(b.value));
        if (b.type === 'mouse') {
            if (b.value === 'wheelUp') return this.mouse.wheelUp;
            if (b.value === 'wheelDown') return this.mouse.wheelDown;
            return !!this.mouse.buttons.get(parseInt(b.value));
        }
        if (b.type === 'gamepad-button') return this._getGamepadButtonState(b.value);
        if (b.type === 'gamepad-axis') {
            const threshold = this._getBindingThreshold(b, 0.5);
            return Math.abs(this._getBindingValue(b)) >= threshold;
        }
        return false;
    }

    _isBindingJustPressed(b) {
        if (b.type === 'key') return this.keysPressed.has(this._normalizeKeyboardKeyName(b.value));
        if (b.type === 'mouse') {
            if (b.value === 'wheelUp') return this.mouse.wheelUp;
            if (b.value === 'wheelDown') return this.mouse.wheelDown;
            return this.mouse.buttonsPressed.has(parseInt(b.value));
        }
        if (b.type === 'gamepad-button') return this._getGamepadButtonState(b.value) && !this._getGamepadButtonState(b.value, true);
        if (b.type === 'gamepad-axis') {
            const threshold = this._getBindingThreshold(b, 0.5);
            const current = Math.abs(this._getBindingValue(b, false)) >= threshold;
            const previous = Math.abs(this._getBindingValue(b, true)) >= threshold;
            return current && !previous;
        }
        return false;
    }

    _isBindingJustReleased(b) {
        if (b.type === 'key') return this.keysReleased.has(this._normalizeKeyboardKeyName(b.value));
        if (b.type === 'mouse') {
            if (b.value === 'wheelUp' || b.value === 'wheelDown') return false;
            return this.mouse.buttonsReleased.has(parseInt(b.value));
        }
        if (b.type === 'gamepad-button') return !this._getGamepadButtonState(b.value) && this._getGamepadButtonState(b.value, true);
        if (b.type === 'gamepad-axis') {
            const threshold = this._getBindingThreshold(b, 0.5);
            const current = Math.abs(this._getBindingValue(b, false)) >= threshold;
            const previous = Math.abs(this._getBindingValue(b, true)) >= threshold;
            return !current && previous;
        }
        return false;
    }

    _getBindingValue(b, usePrevious = false) {
        if (b.type === 'key') return this._isBindingActive(b) ? 1 : 0;
        if (b.type === 'mouse') {
            if (b.value === 'deltaX') return this.mouse.dx * (b.sensitivity || 0.01);
            if (b.value === 'deltaY') return this.mouse.dy * (b.sensitivity || 0.01);
            return this._isBindingActive(b) ? 1 : 0;
        }
        if (b.type === 'gamepad-button') return this._getGamepadButtonState(b.value, usePrevious) ? 1 : 0;
        if (b.type === 'gamepad-axis') {
            const deadzone = this._getBindingDeadzone(b);
            const value = this._getGamepadAxisValue(b.value, usePrevious);
            return Math.abs(value) >= deadzone ? value : 0;
        }
        return 0;
    }

    _getBindingDeadzone(binding, fallback = this.gamepads.deadzone) {
        const deadzone = Number(binding && binding.deadzone);
        if (!Number.isFinite(deadzone)) return fallback;
        return Math.max(0, Math.min(0.99, deadzone));
    }

    _getBindingThreshold(binding, fallback = 0.5) {
        const threshold = Number(binding && binding.threshold);
        if (!Number.isFinite(threshold)) return fallback;
        return Math.max(0.01, Math.min(1, threshold));
    }

    _ensureGamepadSnapshot() {
        if (this._gamepadsPolled) return;
        this._pollGamepads();
        this._gamepadsPolled = true;
    }

    _hasAnyKeyboardDown() {
        for (const isDown of this.keys.values()) {
            if (isDown === true) return true;
        }
        return false;
    }

    _hasAnyActivityKeyboardDown() {
        for (const isDown of this.activityKeys.values()) {
            if (isDown === true) return true;
        }
        // Preserve support for tests/integrations that inject raw key state.
        return this._hasAnyKeyboardDown();
    }

    _isMouseEventInsideGameSurface(event) {
        if (!event || !this.canvas) return false;
        if (typeof document !== 'undefined' && document.pointerLockElement === this.canvas) return true;

        const viewport = this.getGameViewport?.();
        if (viewport) {
            return event.clientX >= viewport.left && event.clientX < viewport.left + viewport.width
                && event.clientY >= viewport.top && event.clientY < viewport.top + viewport.height;
        }
        const target = event.target;
        if (target === this.canvas) return true;
        if (typeof this.canvas.contains === 'function' && target && this.canvas.contains(target)) return true;
        if (typeof this.canvas.getBoundingClientRect !== 'function') return false;

        const rect = this.canvas.getBoundingClientRect();
        const x = Number(event.clientX);
        const y = Number(event.clientY);
        if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
        const left = Number(rect.left) || 0;
        const top = Number(rect.top) || 0;
        const width = Math.max(0, Number(rect.width) || Number(this.canvas.clientWidth) || 0);
        const height = Math.max(0, Number(rect.height) || Number(this.canvas.clientHeight) || 0);
        return x >= left && x < left + width && y >= top && y < top + height;
    }

    _hasAnyMouseButtonDown() {
        for (const isDown of this.mouse.buttons.values()) {
            if (isDown === true) return true;
        }
        return false;
    }

    _hasAnyActivityMouseButtonDown() {
        for (const isDown of this.activityMouseButtons.values()) {
            if (isDown === true) return true;
        }
        return this._hasAnyMouseButtonDown();
    }

    _hasAnyGamepadButtonDown() {
        for (const isDown of this.gamepads.buttons.values()) {
            if (isDown === true) return true;
        }
        return false;
    }

    _hasAnyGamepadButtonPressed() {
        for (const [key, isDown] of this.gamepads.buttons.entries()) {
            if (!isDown) continue;
            if (this.gamepads.prevButtons.get(key) !== true) return true;
        }
        return false;
    }

    _hasAnyGamepadButtonReleased() {
        for (const [key, wasDown] of this.gamepads.prevButtons.entries()) {
            if (!wasDown) continue;
            if (this.gamepads.buttons.get(key) !== true) return true;
        }
        return false;
    }

    _pollGamepads() {
        this.gamepads.prevButtons = new Map(this.gamepads.buttons);
        this.gamepads.prevAxes = new Map(this.gamepads.axes);
        this.gamepads.buttons.clear();
        this.gamepads.axes.clear();

        if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return;
        const pads = navigator.getGamepads() || [];
        for (let padIndex = 0; padIndex < pads.length; padIndex++) {
            const pad = pads[padIndex];
            if (!pad) continue;

            for (let buttonIndex = 0; buttonIndex < pad.buttons.length; buttonIndex++) {
                const button = pad.buttons[buttonIndex];
                if (!button) continue;
                const key = `${pad.index}:${buttonIndex}`;
                const pressed = !!button.pressed || (Number(button.value) || 0) > 0.5;
                this.gamepads.buttons.set(key, pressed);
            }

            for (let axisIndex = 0; axisIndex < pad.axes.length; axisIndex++) {
                const key = `${pad.index}:${axisIndex}`;
                const value = Number(pad.axes[axisIndex]) || 0;
                this.gamepads.axes.set(key, value);
            }
        }
    }

    _parseGamepadBinding(value) {
        if (value === undefined || value === null) return { gamepadIndex: null, controlIndex: null };

        const raw = String(value).trim().toLowerCase();
        let match = raw.match(/^(\d+)\s*:\s*(\d+)$/);
        if (match) {
            return { gamepadIndex: parseInt(match[1], 10), controlIndex: parseInt(match[2], 10) };
        }

        match = raw.match(/^(?:gp|gamepad)\s*(\d+)\s*[:_-]?\s*(?:btn|button|axis)?\s*(\d+)$/);
        if (match) {
            return { gamepadIndex: parseInt(match[1], 10), controlIndex: parseInt(match[2], 10) };
        }

        match = raw.match(/^(?:btn|button|axis)\s*(\d+)$/);
        if (match) {
            return { gamepadIndex: null, controlIndex: parseInt(match[1], 10) };
        }

        if (/^\d+$/.test(raw)) {
            return { gamepadIndex: null, controlIndex: parseInt(raw, 10) };
        }

        return { gamepadIndex: null, controlIndex: null };
    }

    _resolveGamepadKeys(value, sourceMap) {
        const parsed = this._parseGamepadBinding(value);
        if (!Number.isFinite(parsed.controlIndex)) return [];

        if (Number.isFinite(parsed.gamepadIndex)) {
            return [`${parsed.gamepadIndex}:${parsed.controlIndex}`];
        }

        const keys = [];
        sourceMap.forEach((_, key) => {
            const parts = String(key).split(':');
            const controlIndex = parseInt(parts[1], 10);
            if (controlIndex === parsed.controlIndex) keys.push(key);
        });
        return keys;
    }

    _getGamepadButtonState(value, usePrevious = false) {
        const source = usePrevious ? this.gamepads.prevButtons : this.gamepads.buttons;
        const keys = this._resolveGamepadKeys(value, source);
        if (keys.length === 0) return false;
        return keys.some((key) => source.get(key) === true);
    }

    _getGamepadAxisValue(value, usePrevious = false) {
        const source = usePrevious ? this.gamepads.prevAxes : this.gamepads.axes;
        const keys = this._resolveGamepadKeys(value, source);
        if (keys.length === 0) return 0;

        let strongest = 0;
        keys.forEach((key) => {
            const current = Number(source.get(key)) || 0;
            if (Math.abs(current) > Math.abs(strongest)) strongest = current;
        });
        return strongest;
    }

    // --- EVENT HANDLERS ---

    _onKeyboardActivityDown(e) {
        if (e.repeat) return;
        if (this._isEditableEventTarget(e.target) && !this._isRuntimeTextInputEventTarget(e.target)) return;
        const key = this._normalizeKeyboardKeyName(e.key);
        if (this.activityKeys.get(key)) return;
        this.activityKeys.set(key, true);
        this.activityKeysPressed.add(key);
    }

    _onKeyboardActivityUp(e) {
        if (this._isEditableEventTarget(e.target) && !this._isRuntimeTextInputEventTarget(e.target)) return;
        const key = this._normalizeKeyboardKeyName(e.key);
        this.activityKeys.set(key, false);
        this.activityKeysReleased.add(key);
    }

    _onKeyDown(e) {
        if (e.repeat) return;
        const key = this._normalizeKeyboardKeyName(e.key);
        if (this._isEditableEventTarget(e.target) && !this._runtimeTextInputAllowsGameplayKeyboard(e.target)) return;
        if (!this.keys.get(key)) {
            this.keys.set(key, true);
            this.keysPressed.add(key);
            // console.log(`[Input] Key Down: "${key}"`);
        }
    }

    _onKeyUp(e) {
        const key = this._normalizeKeyboardKeyName(e.key);
        if (this._isEditableEventTarget(e.target) && !this._runtimeTextInputAllowsGameplayKeyboard(e.target)) return;
        this.keys.set(key, false);
        this.keysReleased.add(key);
    }

    _onMouseDown(e) {
        if (this.getGameViewport?.() && !this._isMouseEventInsideGameSurface(e)) return;
        if (document.pointerLockElement !== this.canvas && Number.isFinite(e.clientX) && Number.isFinite(e.clientY)) {
            const rect = this.canvas.getBoundingClientRect();
            this.mouse.x = e.clientX - rect.left;
            this.mouse.y = e.clientY - rect.top;
        }
        this.mouse.buttons.set(e.button, true);
        this.mouse.buttonsPressed.add(e.button);

        // Auto-lock pointer on canvas click if desired? 
        // For now, let the user handle pointer lock via another mechanism or just check
    }

    _onMouseUp(e) {
        if (this.mouse.buttons.get(e.button) !== true) return;
        this.mouse.buttons.set(e.button, false);
        this.mouse.buttonsReleased.add(e.button);
    }

    _onMouseActivityDown(e) {
        if (!this._isMouseEventInsideGameSurface(e)) return;
        if (this.activityMouseButtons.get(e.button)) return;
        this.activityMouseButtons.set(e.button, true);
        this.activityMouseButtonsPressed.add(e.button);
    }

    _onMouseActivityUp(e) {
        if (this.activityMouseButtons.get(e.button) !== true) return;
        this.activityMouseButtons.set(e.button, false);
        this.activityMouseButtonsReleased.add(e.button);
    }

    _onMouseMove(e) {
        this.mouse.dx += e.movementX;
        this.mouse.dy += e.movementY;

        const rect = this.canvas.getBoundingClientRect();
        const width = Math.max(1, Number(rect.width) || Number(this.canvas.clientWidth) || window.innerWidth || 1);
        const height = Math.max(1, Number(rect.height) || Number(this.canvas.clientHeight) || window.innerHeight || 1);

        if (document.pointerLockElement !== this.canvas) {
            this.mouse.x = e.clientX - rect.left;
            this.mouse.y = e.clientY - rect.top;
            return;
        }

        const nextX = (Number(this.mouse.x) || 0) + (Number(e.movementX) || 0);
        const nextY = (Number(this.mouse.y) || 0) + (Number(e.movementY) || 0);
        const viewport = this.getGameViewport?.();
        const minX = viewport?.x ?? 0;
        const minY = viewport?.y ?? 0;
        this.mouse.x = Math.max(minX, Math.min(minX + (viewport?.width ?? width) - 1, nextX));
        this.mouse.y = Math.max(minY, Math.min(minY + (viewport?.height ?? height) - 1, nextY));
    }

    _findTouch(touchList, identifier = this._activeTouchId) {
        if (!touchList) return null;
        for (let index = 0; index < touchList.length; index++) {
            const touch = touchList[index];
            if (identifier == null || touch.identifier === identifier) return touch;
        }
        return null;
    }

    constrainLockedPointerToViewport() {
        if (typeof document === 'undefined' || document.pointerLockElement !== this.canvas) return;
        const viewport = this.getGameViewport?.();
        if (!viewport) return;
        this.mouse.x = Math.max(viewport.x, Math.min(viewport.x + viewport.width - 1, this.mouse.x));
        this.mouse.y = Math.max(viewport.y, Math.min(viewport.y + viewport.height - 1, this.mouse.y));
    }

    _updatePrimaryTouchPosition(touch) {
        if (!touch || typeof this.canvas.getBoundingClientRect !== 'function') return;
        const rect = this.canvas.getBoundingClientRect();
        const nextX = Number(touch.clientX) - (Number(rect.left) || 0);
        const nextY = Number(touch.clientY) - (Number(rect.top) || 0);
        if (!Number.isFinite(nextX) || !Number.isFinite(nextY)) return;

        if (Number.isFinite(this._lastTouchX) && Number.isFinite(this._lastTouchY)) {
            this.mouse.dx += nextX - this._lastTouchX;
            this.mouse.dy += nextY - this._lastTouchY;
        }
        this.mouse.x = nextX;
        this.mouse.y = nextY;
        this._lastTouchX = nextX;
        this._lastTouchY = nextY;
    }

    _onTouchStart(event) {
        if (this._activeTouchId != null) return;
        const touch = this._findTouch(event && event.changedTouches, null);
        if (!touch) return;
        if (this.getGameViewport?.() && !this._isMouseEventInsideGameSurface(touch)) return;
        if (typeof event.preventDefault === 'function') event.preventDefault();

        this._activeTouchId = touch.identifier;
        this._lastTouchX = NaN;
        this._lastTouchY = NaN;
        this._updatePrimaryTouchPosition(touch);
        this.mouse.buttons.set(0, true);
        this.mouse.buttonsPressed.add(0);
        this.activityMouseButtons.set(0, true);
        this.activityMouseButtonsPressed.add(0);
    }

    _onTouchMove(event) {
        const touch = this._findTouch(event && event.touches);
        if (!touch) return;
        if (typeof event.preventDefault === 'function') event.preventDefault();
        this._updatePrimaryTouchPosition(touch);
    }

    _onTouchEnd(event) {
        const touch = this._findTouch(event && event.changedTouches);
        if (!touch) return;
        if (typeof event.preventDefault === 'function') event.preventDefault();
        this._updatePrimaryTouchPosition(touch);
        this.mouse.buttons.set(0, false);
        this.mouse.buttonsReleased.add(0);
        this.activityMouseButtons.set(0, false);
        this.activityMouseButtonsReleased.add(0);
        this._activeTouchId = null;
        this._lastTouchX = NaN;
        this._lastTouchY = NaN;
    }

    _onPointerLockChange() {
        this.mouse.locked = (document.pointerLockElement === this.canvas);
    }

    _onWheel(e) {
        if (!this._isMouseEventInsideGameSurface(e)) return;
        const deltaY = Number(e.deltaY) || 0;
        this.mouse.wheel += deltaY;
        if (deltaY < 0) this.mouse.wheelUp = true;
        else if (deltaY > 0) this.mouse.wheelDown = true;
    }

    _onContextMenu(e) {
        if (e && typeof e.preventDefault === 'function') {
            e.preventDefault();
        }
    }

    requestPointerLock() {
        return this.canvas.requestPointerLock();
    }
}

if (typeof installPythonKeywordArgumentSupport === 'function') installPythonKeywordArgumentSupport(InputSystem.prototype, {
    include: [
        'down', 'pressed', 'released', 'axis', 'axis2',
        'keyboardDown', 'keyboardPressed', 'keyboardReleased',
        'mouseDown', 'mousePressed', 'mouseReleased'
    ],
    signatures: {
        down: [['actionName', 'name']],
        pressed: [['actionName', 'name']],
        released: [['actionName', 'name']]
    }
});



