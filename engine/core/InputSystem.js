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
    constructor(canvas) {
        this.canvas = canvas;
        this.keys = new Map();
        this.keysPressed = new Set();
        this.keysReleased = new Set();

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

        this.config = {
            actions: [],
            axes: [],
            axis2: []
        };

        this._onKeyDown = this._onKeyDown.bind(this);
        this._onKeyUp = this._onKeyUp.bind(this);
        this._onMouseDown = this._onMouseDown.bind(this);
        this._onMouseUp = this._onMouseUp.bind(this);
        this._onMouseMove = this._onMouseMove.bind(this);
        this._onWheel = this._onWheel.bind(this);
        this._onContextMenu = this._onContextMenu.bind(this);
        this._onPointerLockChange = this._onPointerLockChange.bind(this);

        this.init();
    }

    init() {
        window.addEventListener('keydown', this._onKeyDown);
        window.addEventListener('keyup', this._onKeyUp);
        this.canvas.addEventListener('mousedown', this._onMouseDown);
        window.addEventListener('mouseup', this._onMouseUp);
        window.addEventListener('mousemove', this._onMouseMove);
        this.canvas.addEventListener('wheel', this._onWheel, { passive: true });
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
        return this._hasAnyKeyboardDown()
            || this._hasAnyMouseButtonDown()
            || this._hasAnyGamepadButtonDown();
    }

    anyPressed() {
        this._ensureGamepadSnapshot();
        return this.keysPressed.size > 0
            || this.mouse.buttonsPressed.size > 0
            || this._hasAnyGamepadButtonPressed();
    }

    anyReleased() {
        this._ensureGamepadSnapshot();
        return this.keysReleased.size > 0
            || this.mouse.buttonsReleased.size > 0
            || this._hasAnyGamepadButtonReleased();
    }

    // --- FRAME LIFECYCLE ---

    postUpdate() {
        this.keysPressed.clear();
        this.keysReleased.clear();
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
        if (b.type === 'mouse') return !!this.mouse.buttons.get(parseInt(b.value));
        if (b.type === 'gamepad-button') return this._getGamepadButtonState(b.value);
        if (b.type === 'gamepad-axis') {
            const threshold = this._getBindingThreshold(b, 0.5);
            return Math.abs(this._getBindingValue(b)) >= threshold;
        }
        return false;
    }

    _isBindingJustPressed(b) {
        if (b.type === 'key') return this.keysPressed.has(this._normalizeKeyboardKeyName(b.value));
        if (b.type === 'mouse') return this.mouse.buttonsPressed.has(parseInt(b.value));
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
        if (b.type === 'mouse') return this.mouse.buttonsReleased.has(parseInt(b.value));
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

    _hasAnyMouseButtonDown() {
        for (const isDown of this.mouse.buttons.values()) {
            if (isDown === true) return true;
        }
        return false;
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

    _onKeyDown(e) {
        if (this._isEditableEventTarget(e.target)) return;
        if (e.repeat) return;
        const key = this._normalizeKeyboardKeyName(e.key);
        if (!this.keys.get(key)) {
            this.keys.set(key, true);
            this.keysPressed.add(key);
            // console.log(`[Input] Key Down: "${key}"`);
        }
    }

    _onKeyUp(e) {
        if (this._isEditableEventTarget(e.target)) return;
        const key = this._normalizeKeyboardKeyName(e.key);
        this.keys.set(key, false);
        this.keysReleased.add(key);
    }

    _onMouseDown(e) {
        this.mouse.buttons.set(e.button, true);
        this.mouse.buttonsPressed.add(e.button);

        // Auto-lock pointer on canvas click if desired? 
        // For now, let the user handle pointer lock via another mechanism or just check
    }

    _onMouseUp(e) {
        this.mouse.buttons.set(e.button, false);
        this.mouse.buttonsReleased.add(e.button);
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
        this.mouse.x = Math.max(0, Math.min(width - 1, nextX));
        this.mouse.y = Math.max(0, Math.min(height - 1, nextY));
    }

    _onPointerLockChange() {
        this.mouse.locked = (document.pointerLockElement === this.canvas);
    }

    _onWheel(e) {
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



