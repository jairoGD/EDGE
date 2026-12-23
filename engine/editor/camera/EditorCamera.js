import * as THREE from 'three';

const NAVIGATION_MOVE_ACTIONS = ['forward', 'backward', 'left', 'right', 'up', 'down'];
const NAVIGATION_SPEED_MIN = 0.5;
const NAVIGATION_SPEED_MAX = 80.0;
const NAVIGATION_SPEED_SCROLL_FACTOR = 1.12;
const NAVIGATION_BINDING_MAX_PER_ACTION = 3;
const NAVIGATION_BINDING_MAX_TOKENS = 4;
const NAVIGATION_BINDING_TRIGGER_HOLD = 'hold';
const NAVIGATION_BINDING_TRIGGER_PRESS = 'press';
const NAVIGATION_BINDING_TRIGGER_RELEASE = 'release';
const NAVIGATION_BINDING_TRIGGER_DOUBLE_CLICK = 'double_click';
const NAVIGATION_BINDING_TRIGGER_HOLD_TIME = 'hold_time';
const NAVIGATION_BINDING_TRIGGER_SEQUENCE = 'sequence';
const NAVIGATION_HOLD_TIME_DEFAULT_MS = 350;
const NAVIGATION_HOLD_TIME_MIN_MS = 100;
const NAVIGATION_HOLD_TIME_MAX_MS = 3000;
const NAVIGATION_DOUBLE_CLICK_DEFAULT_MS = 260;
const NAVIGATION_DOUBLE_CLICK_MIN_MS = 120;
const NAVIGATION_DOUBLE_CLICK_MAX_MS = 1000;
const NAVIGATION_SEQUENCE_DEFAULT_GAP_MS = 450;
const NAVIGATION_SEQUENCE_MIN_GAP_MS = 120;
const NAVIGATION_SEQUENCE_MAX_GAP_MS = 2500;
const NAVIGATION_ALLOWED_BINDING_TRIGGERS = Object.freeze([
    NAVIGATION_BINDING_TRIGGER_HOLD,
    NAVIGATION_BINDING_TRIGGER_PRESS,
    NAVIGATION_BINDING_TRIGGER_RELEASE,
    NAVIGATION_BINDING_TRIGGER_DOUBLE_CLICK,
    NAVIGATION_BINDING_TRIGGER_HOLD_TIME,
    NAVIGATION_BINDING_TRIGGER_SEQUENCE
]);

const DEFAULT_NAVIGATION_SETTINGS = Object.freeze({
    enabled: true,
    speed: 8.0,
    boostMultiplier: 2.0,
    bindings: Object.freeze({
        forward: Object.freeze([Object.freeze({ trigger: NAVIGATION_BINDING_TRIGGER_HOLD, tokens: Object.freeze(['KeyW']) })]),
        backward: Object.freeze([Object.freeze({ trigger: NAVIGATION_BINDING_TRIGGER_HOLD, tokens: Object.freeze(['KeyS']) })]),
        left: Object.freeze([Object.freeze({ trigger: NAVIGATION_BINDING_TRIGGER_HOLD, tokens: Object.freeze(['KeyA']) })]),
        right: Object.freeze([Object.freeze({ trigger: NAVIGATION_BINDING_TRIGGER_HOLD, tokens: Object.freeze(['KeyD']) })]),
        up: Object.freeze([Object.freeze({ trigger: NAVIGATION_BINDING_TRIGGER_HOLD, tokens: Object.freeze(['KeyE']) })]),
        down: Object.freeze([Object.freeze({ trigger: NAVIGATION_BINDING_TRIGGER_HOLD, tokens: Object.freeze(['KeyQ']) })]),
        boost: Object.freeze([Object.freeze({ trigger: NAVIGATION_BINDING_TRIGGER_HOLD, tokens: Object.freeze(['Shift']) })]),
        select_object: Object.freeze([Object.freeze({ trigger: NAVIGATION_BINDING_TRIGGER_PRESS, tokens: Object.freeze(['MouseLeft']) })]),
        orbit_view: Object.freeze([
            Object.freeze({ trigger: NAVIGATION_BINDING_TRIGGER_HOLD, tokens: Object.freeze(['MouseMiddle']) }),
            Object.freeze({ trigger: NAVIGATION_BINDING_TRIGGER_HOLD, tokens: Object.freeze(['Alt', 'MouseLeft']) })
        ]),
        pan_view: Object.freeze([Object.freeze({ trigger: NAVIGATION_BINDING_TRIGGER_HOLD, tokens: Object.freeze(['Shift', 'MouseMiddle']) })]),
        look_view: Object.freeze([Object.freeze({ trigger: NAVIGATION_BINDING_TRIGGER_HOLD, tokens: Object.freeze(['MouseRight']) })]),
        zoom_view: Object.freeze([Object.freeze({ trigger: NAVIGATION_BINDING_TRIGGER_HOLD, tokens: Object.freeze(['MouseWheel']) })])
    })
});

function normalizeBindingTokenList(rawValue, fallback = [], options = {}) {
    const preserveOrder = options.preserveOrder === true;
    const source = Array.isArray(rawValue)
        ? rawValue
        : (typeof rawValue === 'string' ? [rawValue] : []);

    const deduped = [];
    const seen = new Set();
    source.forEach((entry) => {
        const value = String(entry || '').trim();
        if (!value) return;
        if (preserveOrder) {
            deduped.push(value);
            return;
        }
        const key = value.toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);
        deduped.push(value);
    });
    const normalized = deduped.length > 0 ? deduped : (Array.isArray(fallback) ? fallback.slice() : []);
    return normalized.slice(0, NAVIGATION_BINDING_MAX_TOKENS);
}

function clampBindingTiming(value, fallback, min, max) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, Math.round(parsed)));
}

function isSequenceTrigger(trigger) {
    return String(trigger || '').trim().toLowerCase() === NAVIGATION_BINDING_TRIGGER_SEQUENCE;
}

function normalizeBindingTiming(entry = {}, trigger = NAVIGATION_BINDING_TRIGGER_HOLD, fallbackEntry = null) {
    const fallbackHold = clampBindingTiming(
        fallbackEntry && fallbackEntry.holdMs,
        NAVIGATION_HOLD_TIME_DEFAULT_MS,
        NAVIGATION_HOLD_TIME_MIN_MS,
        NAVIGATION_HOLD_TIME_MAX_MS
    );
    const fallbackDouble = clampBindingTiming(
        fallbackEntry && fallbackEntry.doubleClickMs,
        NAVIGATION_DOUBLE_CLICK_DEFAULT_MS,
        NAVIGATION_DOUBLE_CLICK_MIN_MS,
        NAVIGATION_DOUBLE_CLICK_MAX_MS
    );
    const fallbackSequence = clampBindingTiming(
        fallbackEntry && fallbackEntry.sequenceGapMs,
        NAVIGATION_SEQUENCE_DEFAULT_GAP_MS,
        NAVIGATION_SEQUENCE_MIN_GAP_MS,
        NAVIGATION_SEQUENCE_MAX_GAP_MS
    );
    if (trigger === NAVIGATION_BINDING_TRIGGER_HOLD_TIME) {
        return {
            holdMs: clampBindingTiming(
                entry && entry.holdMs,
                fallbackHold,
                NAVIGATION_HOLD_TIME_MIN_MS,
                NAVIGATION_HOLD_TIME_MAX_MS
            )
        };
    }
    if (trigger === NAVIGATION_BINDING_TRIGGER_DOUBLE_CLICK) {
        return {
            doubleClickMs: clampBindingTiming(
                entry && entry.doubleClickMs,
                fallbackDouble,
                NAVIGATION_DOUBLE_CLICK_MIN_MS,
                NAVIGATION_DOUBLE_CLICK_MAX_MS
            )
        };
    }
    if (trigger === NAVIGATION_BINDING_TRIGGER_SEQUENCE) {
        return {
            sequenceGapMs: clampBindingTiming(
                entry && entry.sequenceGapMs,
                fallbackSequence,
                NAVIGATION_SEQUENCE_MIN_GAP_MS,
                NAVIGATION_SEQUENCE_MAX_GAP_MS
            )
        };
    }
    return {};
}

function normalizeBindingTrigger(value, fallback = NAVIGATION_BINDING_TRIGGER_HOLD) {
    const trigger = String(value || fallback || '').trim().toLowerCase();
    if (NAVIGATION_ALLOWED_BINDING_TRIGGERS.includes(trigger)) return trigger;
    return NAVIGATION_BINDING_TRIGGER_HOLD;
}

function normalizeBindingComboEntry(entry, fallbackEntry = null) {
    const fallbackTrigger = fallbackEntry && fallbackEntry.trigger ? fallbackEntry.trigger : NAVIGATION_BINDING_TRIGGER_HOLD;
    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
        const trigger = normalizeBindingTrigger(entry.trigger, fallbackTrigger);
        const tokens = normalizeBindingTokenList(
            entry.tokens,
            fallbackEntry && fallbackEntry.tokens ? fallbackEntry.tokens : [],
            { preserveOrder: isSequenceTrigger(trigger) }
        );
        if (tokens.length > 0) return { trigger, tokens, ...normalizeBindingTiming(entry, trigger, fallbackEntry) };
        return null;
    }

    const token = String(entry || '').trim();
    if (token) return { trigger: fallbackTrigger, tokens: [token], ...normalizeBindingTiming({}, fallbackTrigger, fallbackEntry) };

    if (fallbackEntry && Array.isArray(fallbackEntry.tokens) && fallbackEntry.tokens.length > 0) {
        const trigger = normalizeBindingTrigger(fallbackEntry.trigger, NAVIGATION_BINDING_TRIGGER_HOLD);
        return {
            trigger,
            tokens: fallbackEntry.tokens.slice(),
            ...normalizeBindingTiming({}, trigger, fallbackEntry)
        };
    }
    return null;
}

function normalizeBindingComboList(rawValue, fallback = []) {
    const fallbackList = Array.isArray(fallback) ? fallback : [];
    if (Array.isArray(rawValue) && rawValue.length === 0) return [];
    const source = Array.isArray(rawValue) ? rawValue : (rawValue != null ? [rawValue] : []);
    const combos = [];
    const seen = new Set();
    source.forEach((entry) => {
        if (combos.length >= NAVIGATION_BINDING_MAX_PER_ACTION) return;
        const combo = normalizeBindingComboEntry(entry, fallbackList[0] || null);
        if (!combo || !Array.isArray(combo.tokens) || combo.tokens.length === 0) return;
        const tokenSignature = isSequenceTrigger(combo.trigger)
            ? combo.tokens.map((token) => String(token).toLowerCase()).join('>')
            : combo.tokens.map((token) => String(token).toLowerCase()).sort().join('+');
        const timingSignature = combo.trigger === NAVIGATION_BINDING_TRIGGER_HOLD_TIME
            ? `:${combo.holdMs}`
            : combo.trigger === NAVIGATION_BINDING_TRIGGER_DOUBLE_CLICK
                ? `:${combo.doubleClickMs}`
                : combo.trigger === NAVIGATION_BINDING_TRIGGER_SEQUENCE
                    ? `:${combo.sequenceGapMs}`
                    : '';
        const signature = `${combo.trigger}:${tokenSignature}${timingSignature}`;
        if (!signature || seen.has(signature)) return;
        seen.add(signature);
        combos.push(combo);
    });

    if (combos.length > 0) return combos;
    return fallbackList
        .slice(0, NAVIGATION_BINDING_MAX_PER_ACTION)
        .map((entry) => {
            const trigger = normalizeBindingTrigger(entry && entry.trigger, NAVIGATION_BINDING_TRIGGER_HOLD);
            return {
                trigger,
                tokens: normalizeBindingTokenList(entry.tokens, [], { preserveOrder: isSequenceTrigger(trigger) }),
                ...normalizeBindingTiming(entry, trigger, entry)
            };
        });
}

function createNormalizedNavigationSettings(preferences) {
    const source = (preferences && typeof preferences === 'object' && !Array.isArray(preferences))
        ? preferences
        : {};

    const settings = {
        enabled: source.enabled !== false,
        speed: Number.isFinite(Number(source.speed)) && Number(source.speed) > 0
            ? Math.min(NAVIGATION_SPEED_MAX, Math.max(NAVIGATION_SPEED_MIN, Number(source.speed)))
            : DEFAULT_NAVIGATION_SETTINGS.speed,
        boostMultiplier: Number.isFinite(Number(source.boostMultiplier)) && Number(source.boostMultiplier) > 0
            ? Number(source.boostMultiplier)
            : DEFAULT_NAVIGATION_SETTINGS.boostMultiplier,
        bindings: {}
    };

    const rawBindings = (source.bindings && typeof source.bindings === 'object' && !Array.isArray(source.bindings))
        ? source.bindings
        : {};

    Object.keys(DEFAULT_NAVIGATION_SETTINGS.bindings).forEach((action) => {
        settings.bindings[action] = normalizeBindingComboList(
            rawBindings[action],
            DEFAULT_NAVIGATION_SETTINGS.bindings[action]
        );
    });

    return settings;
}

function isTypingInInput(documentRef) {
    if (!documentRef) return false;
    const activeElement = documentRef.activeElement;
    if (!activeElement) return false;
    const tagName = String(activeElement.tagName || '').toUpperCase();
    if (tagName === 'INPUT' || tagName === 'TEXTAREA' || tagName === 'SELECT') return true;
    if (activeElement.isContentEditable) return true;
    return false;
}

function getEventBindingTokens(event, options = {}) {
    const includeModifiers = options.includeModifiers !== false;
    const tokens = [];
    const seen = new Set();
    const addToken = (value) => {
        const token = String(value || '').trim();
        if (!token) return;
        const key = token.toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);
        tokens.push(key);
    };
    const code = String(event && event.code || '').trim();
    const key = String(event && event.key || '').trim();
    if (code) addToken(code);
    if (key) addToken(key);
    if (includeModifiers) {
        if (event && event.shiftKey) addToken('shift');
        if (event && event.ctrlKey) addToken('control');
        if (event && event.altKey) addToken('alt');
        if (event && event.metaKey) addToken('meta');
    }
    return tokens;
}

function getMouseButtonBindingToken(button) {
    if (button === 0) return 'mouseleft';
    if (button === 1) return 'mousemiddle';
    if (button === 2) return 'mouseright';
    return '';
}

export class EditorCamera {
    constructor(camera, domElement, options = {}) {
        this.onNavigate = options.onNavigate;
        this.camera = camera;
        this.domElement = domElement;
        this.getNavigationPreferences = typeof options.getNavigationPreferences === 'function'
            ? options.getNavigationPreferences
            : null;
        this.onCameraChanged = typeof options.onCameraChanged === 'function'
            ? options.onCameraChanged
            : null;
        this._perspectiveCamera = camera && camera.isPerspectiveCamera ? camera : null;
        this._orthographicCamera = camera && camera.isOrthographicCamera ? camera : null;
        this._orthographicHalfHeight = 1;
        this.projectionMode = camera && camera.isOrthographicCamera ? 'orthographic' : 'perspective';

        // Current State (Rendered)
        this.target = new THREE.Vector3(0, 0, 0);
        this.spherical = new THREE.Spherical();
        this.spherical.radius = 10;

        // Target State (Desired)
        this.targetEnd = new THREE.Vector3(0, 0, 0);
        this.sphericalEnd = new THREE.Spherical();
        this.sphericalEnd.radius = 10;
        this.orbitRoll = 0;
        this._orbitEuler = new THREE.Euler(0, 0, 0, 'YXZ');

        // Input State
        this.isOrbiting = false;
        this.isPanning = false;
        this._lastMouse = new THREE.Vector2();
        this.enableSmoothing = false;

        // Keyboard Navigation State
        this.isRightMouseNavigationButtonDown = false;
        this._lookNavigationMouseButton = null;
        this.navigationActionState = {
            forward: false,
            backward: false,
            left: false,
            right: false,
            up: false,
            down: false
        };
        this._activeInputTokens = new Set();
        this._navigationPulseActions = new Set();
        this._bindingDoubleClickLastAt = new Map();
        this._bindingHoldStartAt = new Map();
        this._bindingSequenceProgress = new Map();
        this._navForward = new THREE.Vector3();
        this._navRight = new THREE.Vector3();
        this._navUp = new THREE.Vector3(0, 1, 0);
        this._navMove = new THREE.Vector3();
        this.navigationSettings = this._resolveNavigationSettings();

        // Config
        this.dampingFactor = 0.1; // Lerp speed (0.05 to 0.1 is good)
        this.zoomSpeed = 0.1;
        this.rotateSpeed = 0.005;
        this.panSpeed = 0.002;
        this.minDistance = 0.1;
        this.maxDistance = 1000;

        // Init
        this._updateSpherical(); // Initialize Spherical from Camera current pos

        // Sync End state to Current state to avoid jump at start
        this.targetEnd.copy(this.target);
        this.sphericalEnd.copy(this.spherical);

        this._bindEvents();
    }

    _bindEvents() {
        this.domElement.addEventListener('contextmenu', (e) => e.preventDefault());
        this.domElement.addEventListener('mousedown', this._onMouseDown.bind(this));
        window.addEventListener('mousemove', this._onMouseMove.bind(this));
        window.addEventListener('mouseup', this._onMouseUp.bind(this));
        this.domElement.addEventListener('wheel', this._onWheel.bind(this), { passive: false });
        window.addEventListener('keydown', this._onKeyDown.bind(this));
        window.addEventListener('keyup', this._onKeyUp.bind(this));
        window.addEventListener('blur', this._onWindowBlur.bind(this));

        if (typeof document !== 'undefined') {
            document.addEventListener('visibilitychange', this._onVisibilityChange.bind(this));
        }
    }

    _resolveNavigationSettings() {
        const rawPreferences = this.getNavigationPreferences ? this.getNavigationPreferences() : null;
        return createNormalizedNavigationSettings(rawPreferences);
    }

    _setNavigationSpeed(nextSpeed) {
        const clamped = Math.min(NAVIGATION_SPEED_MAX, Math.max(NAVIGATION_SPEED_MIN, Number(nextSpeed) || DEFAULT_NAVIGATION_SETTINGS.speed));
        const rawPreferences = this.getNavigationPreferences ? this.getNavigationPreferences() : null;
        if (rawPreferences && typeof rawPreferences === 'object') {
            rawPreferences.speed = clamped;
        }
        this.navigationSettings.speed = clamped;
        return clamped;
    }

    _setInputTokens(tokens = [], pressed) {
        const entries = Array.isArray(tokens) ? tokens : [];
        entries.forEach((token) => {
            const safe = String(token || '').trim().toLowerCase();
            if (!safe) return;
            if (pressed) this._activeInputTokens.add(safe);
            else this._activeInputTokens.delete(safe);
        });
    }

    _setMouseButtonPressed(button, pressed) {
        const token = getMouseButtonBindingToken(button);
        if (!token) return;
        this._setInputTokens([token], pressed);
    }

    _updateSpherical() {
        const offset = new THREE.Vector3().copy(this.camera.position).sub(this.target);
        this.spherical.setFromVector3(offset);
    }

    _copyCameraView(source, target) {
        if (!source || !target) return;
        target.position.copy(source.position);
        target.quaternion.copy(source.quaternion);
        target.up.copy(source.up);
        target.name = source.name;
        target.layers.mask = source.layers.mask;
        target.userData = { ...(source.userData || {}) };
        target.updateMatrixWorld(true);
    }

    _replaceCamera(nextCamera) {
        if (!nextCamera || nextCamera === this.camera) return true;
        const previousCamera = this.camera;
        if (this.onCameraChanged && this.onCameraChanged(nextCamera, previousCamera) === false) {
            return false;
        }
        this.camera = nextCamera;
        return true;
    }

    setProjectionAspect(aspect) {
        const safeAspect = Math.max(0.01, Number(aspect) || 1);
        if (this.camera.isOrthographicCamera) {
            const halfHeight = Math.max(0.0001, Number(this._orthographicHalfHeight) || 1);
            this.camera.left = -halfHeight * safeAspect;
            this.camera.right = halfHeight * safeAspect;
            this.camera.top = halfHeight;
            this.camera.bottom = -halfHeight;
            // Kept as metadata so a later perspective toggle preserves the viewport ratio.
            this.camera.aspect = safeAspect;
        } else {
            this.camera.aspect = safeAspect;
        }
        this.camera.updateProjectionMatrix();
    }

    toggleProjection({ navigation = true } = {}) {
        if (navigation) this.onNavigate?.({ type: 'projection' });
        const current = this.camera;
        const aspect = Math.max(0.01, Number(current.aspect) || 1);

        if (current.isOrthographicCamera) {
            const next = this._perspectiveCamera || new THREE.PerspectiveCamera(50, aspect, current.near, current.far);
            next.aspect = aspect;
            this._copyCameraView(current, next);
            if (!this._replaceCamera(next)) return false;
            const verticalFov = THREE.MathUtils.degToRad(Math.max(1, Number(next.fov) || 50));
            const perspectiveZoom = Math.max(0.0001, Number(next.zoom) || 1);
            const matchingDistance = this._orthographicHalfHeight * perspectiveZoom / Math.tan(verticalFov * 0.5);
            this.sphericalEnd.radius = Math.max(this.minDistance, Math.min(this.maxDistance, matchingDistance));
            this.spherical.radius = this.sphericalEnd.radius;
            this.syncOrbitPose();
            next.updateProjectionMatrix();
            this.projectionMode = 'perspective';
            return true;
        }

        if (!current.isPerspectiveCamera) return false;
        const verticalFov = THREE.MathUtils.degToRad(Math.max(1, Number(current.fov) || 50));
        const distance = Math.max(this.minDistance, Number(this.sphericalEnd.radius) || Number(this.spherical.radius) || 1);
        const perspectiveZoom = Math.max(0.0001, Number(current.zoom) || 1);
        this._orthographicHalfHeight = Math.max(0.0001, distance * Math.tan(verticalFov * 0.5) / perspectiveZoom);

        const next = this._orthographicCamera || new THREE.OrthographicCamera(
            -this._orthographicHalfHeight * aspect,
            this._orthographicHalfHeight * aspect,
            this._orthographicHalfHeight,
            -this._orthographicHalfHeight,
            current.near,
            current.far
        );
        next.near = current.near;
        next.far = current.far;
        next.zoom = 1;
        this._copyCameraView(current, next);
        this._orthographicCamera = next;
        this._perspectiveCamera = current;
        if (!this._replaceCamera(next)) return false;
        this._stopLookNavigation();
        this.setProjectionAspect(aspect);
        this.projectionMode = 'orthographic';
        return true;
    }

    setAxisView(viewName) {
        const view = String(viewName || '').trim().toLowerCase();
        const angles = {
            front: { phi: Math.PI * 0.5, theta: 0 },
            back: { phi: Math.PI * 0.5, theta: Math.PI },
            right: { phi: Math.PI * 0.5, theta: Math.PI * 0.5 },
            left: { phi: Math.PI * 0.5, theta: -Math.PI * 0.5 },
            top: { phi: 0.000001, theta: 0 },
            bottom: { phi: Math.PI - 0.000001, theta: 0 }
        }[view];
        if (!angles) return false;

        this.onNavigate?.({ type: 'axis-view' });
        this._cancelSmoothing();
        this.orbitRoll = 0;
        this.sphericalEnd.phi = angles.phi;
        this.sphericalEnd.theta = angles.theta;
        this.spherical.copy(this.sphericalEnd);
        this.target.copy(this.targetEnd);
        this.update(0);
        if (!this.camera.isOrthographicCamera) return this.toggleProjection({ navigation: false });
        return true;
    }

    orbitByDegrees(horizontalDegrees = 0, verticalDegrees = 0) {
        const horizontal = Number(horizontalDegrees) || 0;
        const vertical = Number(verticalDegrees) || 0;
        if (horizontal === 0 && vertical === 0) return false;

        this.onNavigate?.();
        this._cancelSmoothing();
        this.sphericalEnd.theta += THREE.MathUtils.degToRad(horizontal);
        this.sphericalEnd.phi += THREE.MathUtils.degToRad(vertical);
        this.sphericalEnd.phi = Math.max(0.01, Math.min(Math.PI - 0.01, this.sphericalEnd.phi));
        this.spherical.copy(this.sphericalEnd);
        this.target.copy(this.targetEnd);
        this.update(0);
        return true;
    }

    _cancelSmoothing() {
        if (!this.enableSmoothing) return;
        this.enableSmoothing = false;
        this.targetEnd.copy(this.target);
        this.sphericalEnd.copy(this.spherical);
    }

    _isBindingComboActive(combo, additionalTokens = null) {
        const requiredTokens = combo && Array.isArray(combo.tokens) ? combo.tokens : [];
        if (!requiredTokens.length) return false;

        const activeTokens = new Set(this._activeInputTokens);
        if (additionalTokens && typeof additionalTokens.forEach === 'function') {
            additionalTokens.forEach((token) => {
                const safe = String(token || '').trim().toLowerCase();
                if (safe) activeTokens.add(safe);
            });
        }

        return requiredTokens.every((token) => activeTokens.has(String(token || '').trim().toLowerCase()));
    }

    _isViewportMouseActionTriggered(event, action, trigger = NAVIGATION_BINDING_TRIGGER_HOLD, extraTokens = []) {
        const bindings = this._getBindingsForAction(action, trigger);
        if (!bindings.length) return false;
        const tokenSet = new Set(getEventBindingTokens(event));
        const buttonToken = getMouseButtonBindingToken(event && event.button);
        if (buttonToken) tokenSet.add(buttonToken);
        (Array.isArray(extraTokens) ? extraTokens : []).forEach((token) => {
            const safe = String(token || '').trim().toLowerCase();
            if (safe) tokenSet.add(safe);
        });
        return bindings.some((combo) => this._isBindingComboActive(combo, tokenSet));
    }

    _getBindingSignature(combo) {
        if (!combo || !Array.isArray(combo.tokens) || combo.tokens.length === 0) return '';
        const trigger = normalizeBindingTrigger(combo.trigger, NAVIGATION_BINDING_TRIGGER_HOLD);
        const tokenSignature = isSequenceTrigger(trigger)
            ? combo.tokens.map((token) => String(token || '').trim().toLowerCase()).filter(Boolean).join('>')
            : combo.tokens.map((token) => String(token || '').trim().toLowerCase()).filter(Boolean).sort().join('+');
        const timingSignature = trigger === NAVIGATION_BINDING_TRIGGER_HOLD_TIME
            ? `:${clampBindingTiming(combo.holdMs, NAVIGATION_HOLD_TIME_DEFAULT_MS, NAVIGATION_HOLD_TIME_MIN_MS, NAVIGATION_HOLD_TIME_MAX_MS)}`
            : trigger === NAVIGATION_BINDING_TRIGGER_DOUBLE_CLICK
                ? `:${clampBindingTiming(combo.doubleClickMs, NAVIGATION_DOUBLE_CLICK_DEFAULT_MS, NAVIGATION_DOUBLE_CLICK_MIN_MS, NAVIGATION_DOUBLE_CLICK_MAX_MS)}`
                : trigger === NAVIGATION_BINDING_TRIGGER_SEQUENCE
                    ? `:${clampBindingTiming(combo.sequenceGapMs, NAVIGATION_SEQUENCE_DEFAULT_GAP_MS, NAVIGATION_SEQUENCE_MIN_GAP_MS, NAVIGATION_SEQUENCE_MAX_GAP_MS)}`
                    : '';
        return `${trigger}:${tokenSignature}${timingSignature}`;
    }

    _collectSpecialActionsForEvent(event, trigger, eventType = 'press') {
        const tokens = getEventBindingTokens(event);
        if (!tokens.length) return [];
        const tokenSet = new Set(tokens);
        const now = (typeof performance !== 'undefined' && typeof performance.now === 'function')
            ? performance.now()
            : Date.now();
        const actions = [];

        [...NAVIGATION_MOVE_ACTIONS, 'boost'].forEach((action) => {
            const bindings = this._getBindingsForAction(action, trigger);
            bindings.forEach((combo) => {
                if (!combo || !Array.isArray(combo.tokens) || combo.tokens.length === 0) return;
                const signature = this._getBindingSignature(combo);
                if (!signature) return;
                const bindingKey = `${action}|${signature}`;

                if (trigger === NAVIGATION_BINDING_TRIGGER_DOUBLE_CLICK && eventType === 'press') {
                    if (!this._isBindingComboActive(combo, tokenSet)) return;
                    const threshold = clampBindingTiming(
                        combo.doubleClickMs,
                        NAVIGATION_DOUBLE_CLICK_DEFAULT_MS,
                        NAVIGATION_DOUBLE_CLICK_MIN_MS,
                        NAVIGATION_DOUBLE_CLICK_MAX_MS
                    );
                    const lastAt = this._bindingDoubleClickLastAt.get(bindingKey) || 0;
                    if ((now - lastAt) <= threshold) {
                        actions.push(action);
                        this._bindingDoubleClickLastAt.delete(bindingKey);
                    } else {
                        this._bindingDoubleClickLastAt.set(bindingKey, now);
                    }
                    return;
                }

                if (trigger === NAVIGATION_BINDING_TRIGGER_SEQUENCE && eventType === 'press') {
                    const steps = combo.tokens.map((token) => String(token || '').trim().toLowerCase()).filter(Boolean);
                    if (!steps.length) return;
                    const gapMs = clampBindingTiming(
                        combo.sequenceGapMs,
                        NAVIGATION_SEQUENCE_DEFAULT_GAP_MS,
                        NAVIGATION_SEQUENCE_MIN_GAP_MS,
                        NAVIGATION_SEQUENCE_MAX_GAP_MS
                    );
                    const progress = this._bindingSequenceProgress.get(bindingKey) || { index: 0, lastAt: 0 };
                    let index = Number(progress.index) || 0;
                    const lastAt = Number(progress.lastAt) || 0;

                    if (index > 0 && (now - lastAt) > gapMs) {
                        index = 0;
                    }

                    const expected = steps[index];
                    const hasExpected = tokenSet.has(expected);
                    const hasFirst = tokenSet.has(steps[0]);

                    if (hasExpected) {
                        index += 1;
                        if (index >= steps.length) {
                            actions.push(action);
                            this._bindingSequenceProgress.delete(bindingKey);
                        } else {
                            this._bindingSequenceProgress.set(bindingKey, { index, lastAt: now });
                        }
                        return;
                    }

                    if (hasFirst) {
                        if (steps.length <= 1) {
                            actions.push(action);
                            this._bindingSequenceProgress.delete(bindingKey);
                        } else {
                            this._bindingSequenceProgress.set(bindingKey, { index: 1, lastAt: now });
                        }
                        return;
                    }

                    if ((now - lastAt) > gapMs) {
                        this._bindingSequenceProgress.delete(bindingKey);
                    }
                }
            });
        });

        return actions;
    }

    _getBindingsForAction(action, trigger = null) {
        const bindings = this.navigationSettings
            && this.navigationSettings.bindings
            && Array.isArray(this.navigationSettings.bindings[action])
            ? this.navigationSettings.bindings[action]
            : [];
        if (!bindings.length) return [];
        if (!trigger) return bindings;
        const normalizedTrigger = normalizeBindingTrigger(trigger, NAVIGATION_BINDING_TRIGGER_HOLD);
        return bindings.filter((combo) => normalizeBindingTrigger(combo && combo.trigger, NAVIGATION_BINDING_TRIGGER_HOLD) === normalizedTrigger);
    }

    _isNavigationActionActive(action, now = null) {
        const bindings = this._getBindingsForAction(action, NAVIGATION_BINDING_TRIGGER_HOLD);
        const holdTimeBindings = this._getBindingsForAction(action, NAVIGATION_BINDING_TRIGGER_HOLD_TIME);
        const hasHold = bindings.some((combo) => this._isBindingComboActive(combo));

        const currentTime = Number.isFinite(now)
            ? now
            : ((typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now());
        const hasHoldTime = holdTimeBindings.some((combo) => {
            if (!this._isBindingComboActive(combo)) {
                const signature = this._getBindingSignature(combo);
                if (signature) this._bindingHoldStartAt.delete(`${action}|${signature}`);
                return false;
            }
            const signature = this._getBindingSignature(combo);
            if (!signature) return false;
            const key = `${action}|${signature}`;
            if (!this._bindingHoldStartAt.has(key)) {
                this._bindingHoldStartAt.set(key, currentTime);
                return false;
            }
            const holdMs = clampBindingTiming(
                combo.holdMs,
                NAVIGATION_HOLD_TIME_DEFAULT_MS,
                NAVIGATION_HOLD_TIME_MIN_MS,
                NAVIGATION_HOLD_TIME_MAX_MS
            );
            const startedAt = this._bindingHoldStartAt.get(key) || currentTime;
            return (currentTime - startedAt) >= holdMs;
        });
        return hasHold || hasHoldTime;
    }

    _refreshNavigationActionState(now = null) {
        NAVIGATION_MOVE_ACTIONS.forEach((action) => {
            this.navigationActionState[action] = this._isNavigationActionActive(action, now);
        });
    }

    _findNavigationActions(event, trigger = NAVIGATION_BINDING_TRIGGER_HOLD) {
        const tokens = getEventBindingTokens(event);
        if (!tokens.length) return [];
        const tokenSet = new Set(tokens);
        const normalizedTrigger = normalizeBindingTrigger(trigger, NAVIGATION_BINDING_TRIGGER_HOLD);

        const actions = [];
        NAVIGATION_MOVE_ACTIONS.forEach((action) => {
            const bindings = this._getBindingsForAction(action, normalizedTrigger);
            const matched = bindings.some((combo) => this._isBindingComboActive(combo, tokenSet));
            if (matched) actions.push(action);
        });
        const boostBindings = this._getBindingsForAction('boost', normalizedTrigger);
        if (boostBindings.some((combo) => this._isBindingComboActive(combo, tokenSet))) {
            actions.push('boost');
        }
        return actions;
    }

    _clearKeyboardNavigationState() {
        NAVIGATION_MOVE_ACTIONS.forEach((action) => {
            this.navigationActionState[action] = false;
        });
        this._activeInputTokens.clear();
        this._navigationPulseActions.clear();
        this._bindingDoubleClickLastAt.clear();
        this._bindingHoldStartAt.clear();
        this._bindingSequenceProgress.clear();
        this._lookNavigationMouseButton = null;
    }

    _stopLookNavigation() {
        this.isRightMouseNavigationButtonDown = false;
        this._lookNavigationMouseButton = null;
    }

    _onKeyDown(event) {
        this.navigationSettings = this._resolveNavigationSettings();
        this._setInputTokens(getEventBindingTokens(event, { includeModifiers: false }), true);
        if (isTypingInInput(globalThis.document)) return;
        const now = (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
        this._refreshNavigationActionState(now);
        const pressActions = this._findNavigationActions(event, NAVIGATION_BINDING_TRIGGER_PRESS);
        const doubleClickActions = this._collectSpecialActionsForEvent(event, NAVIGATION_BINDING_TRIGGER_DOUBLE_CLICK, 'press');
        const sequenceActions = this._collectSpecialActionsForEvent(event, NAVIGATION_BINDING_TRIGGER_SEQUENCE, 'press');
        pressActions.forEach((action) => this._navigationPulseActions.add(action));
        doubleClickActions.forEach((action) => this._navigationPulseActions.add(action));
        sequenceActions.forEach((action) => this._navigationPulseActions.add(action));
        const matched = this._findNavigationActions(event, NAVIGATION_BINDING_TRIGGER_HOLD).length > 0
            || pressActions.length > 0
            || doubleClickActions.length > 0
            || sequenceActions.length > 0;
        if (!matched) return;

        if (this.isKeyboardNavigationEngaged()) {
            event.preventDefault();
        }
    }

    _onKeyUp(event) {
        this.navigationSettings = this._resolveNavigationSettings();
        this._setInputTokens(getEventBindingTokens(event, { includeModifiers: false }), false);
        if (isTypingInInput(globalThis.document)) return;
        const now = (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
        this._refreshNavigationActionState(now);
        this._findNavigationActions(event, NAVIGATION_BINDING_TRIGGER_RELEASE)
            .forEach((action) => this._navigationPulseActions.add(action));
        if (this._findNavigationActions(event, NAVIGATION_BINDING_TRIGGER_HOLD).length === 0
            && this._findNavigationActions(event, NAVIGATION_BINDING_TRIGGER_RELEASE).length === 0) {
            return;
        }

        if (this.isRightMouseNavigationButtonDown) {
            event.preventDefault();
        }
    }

    _onWindowBlur() {
        this.isRightMouseNavigationButtonDown = false;
        this._lookNavigationMouseButton = null;
        this._clearKeyboardNavigationState();
    }

    _onVisibilityChange() {
        if (typeof document === 'undefined') return;
        if (document.visibilityState === 'hidden') {
            this.isRightMouseNavigationButtonDown = false;
            this._lookNavigationMouseButton = null;
            this._clearKeyboardNavigationState();
        }
    }

    isKeyboardNavigationEngaged() {
        return this.navigationSettings.enabled !== false && this.isRightMouseNavigationButtonDown;
    }

    shouldBlockEditorHotkeys(event) {
        if (!this.isKeyboardNavigationEngaged()) return false;
        return this._findNavigationActions(event, NAVIGATION_BINDING_TRIGGER_HOLD).length > 0
            || this._findNavigationActions(event, NAVIGATION_BINDING_TRIGGER_PRESS).length > 0
            || this._findNavigationActions(event, NAVIGATION_BINDING_TRIGGER_RELEASE).length > 0;
    }

    _updateKeyboardNavigation(deltaTime) {
        if (!this.isKeyboardNavigationEngaged()) {
            this._navigationPulseActions.clear();
            return;
        }
        const now = (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
        this._refreshNavigationActionState(now);

        const moveForward = this.navigationActionState.forward === true || this._navigationPulseActions.has('forward');
        const moveBackward = this.navigationActionState.backward === true || this._navigationPulseActions.has('backward');
        const moveLeft = this.navigationActionState.left === true || this._navigationPulseActions.has('left');
        const moveRight = this.navigationActionState.right === true || this._navigationPulseActions.has('right');
        const moveUp = this.navigationActionState.up === true || this._navigationPulseActions.has('up');
        const moveDown = this.navigationActionState.down === true || this._navigationPulseActions.has('down');

        if (!moveForward && !moveBackward && !moveLeft && !moveRight && !moveUp && !moveDown) {
            this._navigationPulseActions.clear();
            return;
        }

        this.onNavigate?.();
        this._cancelSmoothing();

        const dt = Number.isFinite(deltaTime) && deltaTime > 0 ? Math.min(deltaTime, 0.1) : (1 / 60);
        const boost = this._isNavigationActionActive('boost', now) || this._navigationPulseActions.has('boost')
            ? this.navigationSettings.boostMultiplier
            : 1.0;
        const speed = this.navigationSettings.speed * boost;

        this.camera.getWorldDirection(this._navForward);
        if (this._navForward.lengthSq() < 1e-8) this._navForward.set(0, 0, -1);
        else this._navForward.normalize();

        this._navRight.set(1, 0, 0).applyQuaternion(this.camera.quaternion);

        this._navMove.set(0, 0, 0);
        if (moveForward) this._navMove.add(this._navForward);
        if (moveBackward) this._navMove.addScaledVector(this._navForward, -1);
        if (moveRight) this._navMove.add(this._navRight);
        if (moveLeft) this._navMove.addScaledVector(this._navRight, -1);
        if (moveUp) this._navMove.add(this._navUp);
        if (moveDown) this._navMove.addScaledVector(this._navUp, -1);

        if (this._navMove.lengthSq() < 1e-8) {
            this._navigationPulseActions.clear();
            return;
        }

        this._navMove.normalize().multiplyScalar(speed * dt);
        this.targetEnd.add(this._navMove);
        this.target.add(this._navMove);
        this._navigationPulseActions.clear();
    }

    update(deltaTime = (1 / 60)) {
        this.navigationSettings = this._resolveNavigationSettings();
        this._updateKeyboardNavigation(deltaTime);

        if (this.enableSmoothing) {
            // LERP LOGIC
            // We interpolate Current -> End

            // 1. Lerp Target (Pan/Focus)
            this.target.lerp(this.targetEnd, this.dampingFactor);

            // 2. Lerp Spherical (Orbit/Zoom)
            this.spherical.radius += (this.sphericalEnd.radius - this.spherical.radius) * this.dampingFactor;
            this.spherical.phi += (this.sphericalEnd.phi - this.spherical.phi) * this.dampingFactor;
            this.spherical.theta += (this.sphericalEnd.theta - this.spherical.theta) * this.dampingFactor;

            // Stop smoothing if close enough
            if (this.target.distanceTo(this.targetEnd) < 0.01 &&
                Math.abs(this.spherical.radius - this.sphericalEnd.radius) < 0.01 &&
                Math.abs(this.spherical.phi - this.sphericalEnd.phi) < 0.01 &&
                Math.abs(this.spherical.theta - this.sphericalEnd.theta) < 0.01
            ) {
                this.enableSmoothing = false;
                this.target.copy(this.targetEnd);
                this.spherical.copy(this.sphericalEnd);
            }
        } else {
            // Immediate update
            this.target.copy(this.targetEnd);
            this.spherical.copy(this.sphericalEnd);
        }

        this.syncOrbitPose();
    }

    setOrbitPoseFromCamera(source, distance = 10) {
        const rotation = source.getWorldQuaternion(new THREE.Quaternion());
        const offset = new THREE.Vector3(0, 0, distance).applyQuaternion(rotation);
        this.target.copy(source.getWorldPosition(new THREE.Vector3())).sub(offset);
        this.spherical.setFromVector3(offset);
        this.targetEnd.copy(this.target);
        this.sphericalEnd.copy(this.spherical);

        // Decompose the camera orientation into world yaw/pitch and roll around its view axis.
        const { phi, theta } = this.spherical;
        const unrolled = new THREE.Quaternion().setFromEuler(this._orbitEuler.set(phi - Math.PI / 2, theta, 0));
        const roll = unrolled.invert().multiply(rotation);
        this.orbitRoll = 2 * Math.atan2(roll.z, roll.w);
        this.enableSmoothing = false;
        this.syncOrbitPose();
    }

    syncOrbitPose() {
        const offset = new THREE.Vector3().setFromSpherical(this.spherical);
        this.camera.position.copy(this.target).add(offset);
        const { phi, theta } = this.spherical;
        this.camera.quaternion.setFromEuler(this._orbitEuler.set(phi - Math.PI / 2, theta, this.orbitRoll));
        this.camera.updateMatrixWorld(true);
    }

    focus(targetOrBox) {
        if (!targetOrBox) return;

        this.onNavigate?.();
        this.enableSmoothing = true;

        let box;
        if (targetOrBox.isBox3) {
            box = targetOrBox;
        } else {
            box = new THREE.Box3().setFromObject(targetOrBox);
        }

        if (box.isEmpty()) return;

        const center = new THREE.Vector3();
        box.getCenter(center);

        // Set DESIRED target (Smooth transition triggers in update loop)
        this.targetEnd.copy(center);

        // Fit-to-view based on the bounding sphere and current camera FOV/aspect.
        // This keeps the object(s) much closer than the old fixed multiplier while
        // still avoiding clipping at the edges.
        const boundingSphere = new THREE.Sphere();
        box.getBoundingSphere(boundingSphere);
        const radius = Math.max(0.001, Number(boundingSphere.radius) || 0.001);

        if (this.camera.isOrthographicCamera) {
            const aspect = Math.max(0.01, Number(this.camera.aspect) || 1);
            this._orthographicHalfHeight = radius * 1.08 * Math.max(1, 1 / aspect);
            this.setProjectionAspect(aspect);
            return;
        }

        const verticalFov = THREE.MathUtils.degToRad(Math.max(1, Number(this.camera.fov) || 50));
        const horizontalFov = 2 * Math.atan(Math.tan(verticalFov * 0.5) * Math.max(0.1, Number(this.camera.aspect) || 1));
        const limitingFov = Math.max(0.01, Math.min(verticalFov, horizontalFov));
        const fitDistance = radius / Math.sin(limitingFov * 0.5);
        const padding = 1.08; // slight breathing room so fit is not too tight
        const targetRadius = fitDistance * padding;

        // Clamp to min/max distance
        this.sphericalEnd.radius = Math.max(this.minDistance, Math.min(this.maxDistance, targetRadius));
    }

    _onMouseDown(e) {
        this._setMouseButtonPressed(e && e.button, true);
        const now = (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
        this._refreshNavigationActionState(now);
        const pressActions = this._findNavigationActions(e, NAVIGATION_BINDING_TRIGGER_PRESS);
        const doubleClickActions = this._collectSpecialActionsForEvent(e, NAVIGATION_BINDING_TRIGGER_DOUBLE_CLICK, 'press');
        const sequenceActions = this._collectSpecialActionsForEvent(e, NAVIGATION_BINDING_TRIGGER_SEQUENCE, 'press');
        pressActions.forEach((action) => this._navigationPulseActions.add(action));
        doubleClickActions.forEach((action) => this._navigationPulseActions.add(action));
        sequenceActions.forEach((action) => this._navigationPulseActions.add(action));
        if (this._isViewportMouseActionTriggered(e, 'look_view', NAVIGATION_BINDING_TRIGGER_HOLD)) {
            if (this.camera && this.camera.isOrthographicCamera) {
                this._stopLookNavigation();
                e.preventDefault();
                return;
            }
            this._cancelSmoothing();
            this.isRightMouseNavigationButtonDown = true;
            this._lookNavigationMouseButton = Number(e.button);
            this._lastMouse.set(e.clientX, e.clientY);
            e.preventDefault();
            return;
        }

        const shouldPan = this._isViewportMouseActionTriggered(e, 'pan_view', NAVIGATION_BINDING_TRIGGER_HOLD);
        const shouldOrbit = !shouldPan && this._isViewportMouseActionTriggered(e, 'orbit_view', NAVIGATION_BINDING_TRIGGER_HOLD);
        if (!shouldPan && !shouldOrbit) return;

        this._cancelSmoothing();
        this.isOrbiting = !!shouldOrbit;
        this.isPanning = !!shouldPan;
        this._lastMouse.set(e.clientX, e.clientY);
        e.preventDefault();
        if (shouldOrbit && (e.button === 0 || e.altKey)) {
            e.stopPropagation();
        }
        return;
    }

    _onMouseMove(e) {
        const deltaX = e.clientX - this._lastMouse.x;
        const deltaY = e.clientY - this._lastMouse.y;
        if ((deltaX || deltaY) && (this.isRightMouseNavigationButtonDown || this.isOrbiting || this.isPanning)) {
            const gesture = this.isPanning && !this.isOrbiting && !this.isRightMouseNavigationButtonDown
                ? { type: 'pan', dx: deltaX, dy: deltaY } : undefined;
            if (this.onNavigate?.(gesture)) {
                this._lastMouse.set(e.clientX, e.clientY);
                return;
            }
        }
        if (this.isRightMouseNavigationButtonDown) {
            if (this.camera && this.camera.isOrthographicCamera) {
                this._stopLookNavigation();
                return;
            }
            this._lastMouse.set(e.clientX, e.clientY);

            this._cancelSmoothing();
            this.sphericalEnd.theta -= deltaX * this.rotateSpeed;
            this.sphericalEnd.phi -= deltaY * this.rotateSpeed;
            this.sphericalEnd.phi = Math.max(0.01, Math.min(Math.PI - 0.01, this.sphericalEnd.phi));

            // First-person style look:
            // keep camera world position fixed and rotate only the view direction.
            const cameraWorldPos = this.camera.position.clone();
            const newOffset = new THREE.Vector3().setFromSpherical(this.sphericalEnd);
            this.targetEnd.copy(cameraWorldPos).sub(newOffset);
            this.target.copy(this.targetEnd);
            return;
        }

        if (!this.isOrbiting && !this.isPanning) return;

        this._lastMouse.set(e.clientX, e.clientY);

        // Updates go to END state
        if (this.isOrbiting) {
            this.sphericalEnd.theta -= deltaX * this.rotateSpeed;
            this.sphericalEnd.phi -= deltaY * this.rotateSpeed;
            this.sphericalEnd.phi = Math.max(0.01, Math.min(Math.PI - 0.01, this.sphericalEnd.phi));
        }
        else if (this.isPanning) {
            const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);

            const position = this.camera.position;
            const dist = position.distanceTo(this.target); // Use current target for speed calc? Or End? Current is smoother.
            const factor = dist * this.panSpeed;

            const panRight = right.multiplyScalar(-deltaX * factor);
            const panUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion).multiplyScalar(deltaY * factor);

            this.targetEnd.add(panRight).add(panUp);
        }
    }

    _onMouseUp(e) {
        this._setMouseButtonPressed(e && e.button, false);
        const now = (typeof performance !== 'undefined' && typeof performance.now === 'function') ? performance.now() : Date.now();
        this._refreshNavigationActionState(now);
        this._findNavigationActions(e, NAVIGATION_BINDING_TRIGGER_RELEASE)
            .forEach((action) => this._navigationPulseActions.add(action));
        if (e && this._lookNavigationMouseButton != null && Number(e.button) === Number(this._lookNavigationMouseButton)) {
            this.isRightMouseNavigationButtonDown = false;
            this._lookNavigationMouseButton = null;
            return;
        }

        this.isOrbiting = false;
        this.isPanning = false;
    }

    _onWheel(e) {
        if (!this._isViewportMouseActionTriggered(e, 'zoom_view', NAVIGATION_BINDING_TRIGGER_HOLD, ['mousewheel'])) {
            return;
        }
        if (this.isKeyboardNavigationEngaged()) {
            e.preventDefault();
            const currentSpeed = Number(this.navigationSettings && this.navigationSettings.speed) || DEFAULT_NAVIGATION_SETTINGS.speed;
            const factor = e.deltaY > 0 ? (1 / NAVIGATION_SPEED_SCROLL_FACTOR) : NAVIGATION_SPEED_SCROLL_FACTOR;
            this._setNavigationSpeed(currentSpeed * factor);
            return;
        }

        if (e.deltaY === 0) return;
        e.preventDefault();
        if (this.onNavigate?.({ type: 'zoom', deltaY: e.deltaY, clientX: e.clientX, clientY: e.clientY })) return;
        this._cancelSmoothing();

        const zoomFactor = 1.0 + this.zoomSpeed;
        if (this.camera.isOrthographicCamera) {
            this._orthographicHalfHeight *= e.deltaY > 0 ? zoomFactor : (1 / zoomFactor);
            this._orthographicHalfHeight = Math.max(this.minDistance * 0.01, Math.min(this.maxDistance, this._orthographicHalfHeight));
            this.setProjectionAspect(this.camera.aspect);
            return;
        }
        if (e.deltaY > 0) {
            this.sphericalEnd.radius *= zoomFactor;
        } else {
            this.sphericalEnd.radius /= zoomFactor;
        }
        this.sphericalEnd.radius = Math.max(this.minDistance, Math.min(this.maxDistance, this.sphericalEnd.radius));
    }
}
