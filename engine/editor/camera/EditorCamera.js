import * as THREE from 'three';

const NAVIGATION_ACTIONS = ['forward', 'backward', 'left', 'right', 'up', 'down'];
const NAVIGATION_SPEED_MIN = 0.5;
const NAVIGATION_SPEED_MAX = 80.0;
const NAVIGATION_SPEED_SCROLL_FACTOR = 1.12;

const DEFAULT_NAVIGATION_SETTINGS = Object.freeze({
    enabled: true,
    speed: 8.0,
    boostMultiplier: 2.0,
    bindings: Object.freeze({
        forward: Object.freeze(['KeyW', 'w']),
        backward: Object.freeze(['KeyS', 's']),
        left: Object.freeze(['KeyA', 'a']),
        right: Object.freeze(['KeyD', 'd']),
        up: Object.freeze(['KeyE', 'e']),
        down: Object.freeze(['KeyQ', 'q'])
    })
});

function normalizeBindingList(rawValue, fallback) {
    const fallbackList = Array.isArray(fallback) ? fallback : [];
    const source = Array.isArray(rawValue)
        ? rawValue
        : (typeof rawValue === 'string' ? [rawValue] : []);

    const deduped = [];
    const seen = new Set();
    source.forEach((entry) => {
        const value = String(entry || '').trim();
        if (!value) return;
        const key = value.toLowerCase();
        if (seen.has(key)) return;
        seen.add(key);
        deduped.push(value);
    });

    if (deduped.length) return deduped;
    return [...fallbackList];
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

    NAVIGATION_ACTIONS.forEach((action) => {
        settings.bindings[action] = normalizeBindingList(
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

function getEventBindingTokens(event) {
    const tokens = [];
    const code = String(event && event.code || '').trim();
    const key = String(event && event.key || '').trim();
    if (code) tokens.push(code.toLowerCase());
    if (key) tokens.push(key.toLowerCase());
    return tokens;
}

export class EditorCamera {
    constructor(camera, domElement, options = {}) {
        this.camera = camera;
        this.domElement = domElement;
        this.getNavigationPreferences = typeof options.getNavigationPreferences === 'function'
            ? options.getNavigationPreferences
            : null;

        // Current State (Rendered)
        this.target = new THREE.Vector3(0, 0, 0);
        this.spherical = new THREE.Spherical();
        this.spherical.radius = 10;

        // Target State (Desired)
        this.targetEnd = new THREE.Vector3(0, 0, 0);
        this.sphericalEnd = new THREE.Spherical();
        this.sphericalEnd.radius = 10;

        // Input State
        this.isOrbiting = false;
        this.isPanning = false;
        this._lastMouse = new THREE.Vector2();
        this.enableSmoothing = false;

        // Keyboard Navigation State
        this.isRightMouseNavigationButtonDown = false;
        this.navigationActionState = {
            forward: false,
            backward: false,
            left: false,
            right: false,
            up: false,
            down: false
        };
        this._pressedShiftCodes = new Set();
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

    _updateSpherical() {
        const offset = new THREE.Vector3().copy(this.camera.position).sub(this.target);
        this.spherical.setFromVector3(offset);
    }

    _cancelSmoothing() {
        if (!this.enableSmoothing) return;
        this.enableSmoothing = false;
        this.targetEnd.copy(this.target);
        this.sphericalEnd.copy(this.spherical);
    }

    _isShiftKeyEvent(event) {
        if (!event) return false;
        if (String(event.key || '').toLowerCase() === 'shift') return true;
        return /^shift/i.test(String(event.code || ''));
    }

    _setShiftKeyPressed(event, pressed) {
        if (!this._isShiftKeyEvent(event)) return;
        const code = String(event.code || 'Shift').trim() || 'Shift';
        if (pressed) this._pressedShiftCodes.add(code);
        else this._pressedShiftCodes.delete(code);
    }

    _findNavigationActions(event) {
        const tokens = getEventBindingTokens(event);
        if (!tokens.length) return [];

        const actions = [];
        NAVIGATION_ACTIONS.forEach((action) => {
            const bindings = this.navigationSettings
                && this.navigationSettings.bindings
                && Array.isArray(this.navigationSettings.bindings[action])
                ? this.navigationSettings.bindings[action]
                : [];
            const matched = bindings.some((entry) => tokens.includes(String(entry).toLowerCase()));
            if (matched) actions.push(action);
        });
        return actions;
    }

    _setNavigationActionsFromEvent(event, pressed) {
        const actions = this._findNavigationActions(event);
        if (!actions.length) return false;
        actions.forEach((action) => {
            this.navigationActionState[action] = !!pressed;
        });
        return true;
    }

    _clearKeyboardNavigationState() {
        NAVIGATION_ACTIONS.forEach((action) => {
            this.navigationActionState[action] = false;
        });
        this._pressedShiftCodes.clear();
    }

    _onKeyDown(event) {
        this.navigationSettings = this._resolveNavigationSettings();
        this._setShiftKeyPressed(event, true);
        if (isTypingInInput(globalThis.document)) return;

        const matched = this._setNavigationActionsFromEvent(event, true);
        if (!matched) return;

        if (this.isKeyboardNavigationEngaged()) {
            event.preventDefault();
        }
    }

    _onKeyUp(event) {
        this.navigationSettings = this._resolveNavigationSettings();
        this._setShiftKeyPressed(event, false);
        if (isTypingInInput(globalThis.document)) return;

        const matched = this._setNavigationActionsFromEvent(event, false);
        if (!matched) return;

        if (this.isRightMouseNavigationButtonDown) {
            event.preventDefault();
        }
    }

    _onWindowBlur() {
        this.isRightMouseNavigationButtonDown = false;
        this._clearKeyboardNavigationState();
    }

    _onVisibilityChange() {
        if (typeof document === 'undefined') return;
        if (document.visibilityState === 'hidden') {
            this.isRightMouseNavigationButtonDown = false;
            this._clearKeyboardNavigationState();
        }
    }

    isKeyboardNavigationEngaged() {
        return this.navigationSettings.enabled !== false && this.isRightMouseNavigationButtonDown;
    }

    shouldBlockEditorHotkeys(event) {
        if (!this.isKeyboardNavigationEngaged()) return false;
        return this._findNavigationActions(event).length > 0;
    }

    _updateKeyboardNavigation(deltaTime) {
        if (!this.isKeyboardNavigationEngaged()) return;

        const moveForward = this.navigationActionState.forward === true;
        const moveBackward = this.navigationActionState.backward === true;
        const moveLeft = this.navigationActionState.left === true;
        const moveRight = this.navigationActionState.right === true;
        const moveUp = this.navigationActionState.up === true;
        const moveDown = this.navigationActionState.down === true;

        if (!moveForward && !moveBackward && !moveLeft && !moveRight && !moveUp && !moveDown) return;

        this._cancelSmoothing();

        const dt = Number.isFinite(deltaTime) && deltaTime > 0 ? Math.min(deltaTime, 0.1) : (1 / 60);
        const boost = this._pressedShiftCodes.size > 0
            ? this.navigationSettings.boostMultiplier
            : 1.0;
        const speed = this.navigationSettings.speed * boost;

        this.camera.getWorldDirection(this._navForward);
        if (this._navForward.lengthSq() < 1e-8) this._navForward.set(0, 0, -1);
        else this._navForward.normalize();

        this._navRight.crossVectors(this._navForward, this._navUp);
        if (this._navRight.lengthSq() < 1e-8) this._navRight.set(1, 0, 0);
        else this._navRight.normalize();

        this._navMove.set(0, 0, 0);
        if (moveForward) this._navMove.add(this._navForward);
        if (moveBackward) this._navMove.addScaledVector(this._navForward, -1);
        if (moveRight) this._navMove.add(this._navRight);
        if (moveLeft) this._navMove.addScaledVector(this._navRight, -1);
        if (moveUp) this._navMove.add(this._navUp);
        if (moveDown) this._navMove.addScaledVector(this._navUp, -1);

        if (this._navMove.lengthSq() < 1e-8) return;

        this._navMove.normalize().multiplyScalar(speed * dt);
        this.targetEnd.add(this._navMove);
        this.target.add(this._navMove);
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

        // Apply
        const offset = new THREE.Vector3().setFromSpherical(this.spherical);
        this.camera.position.copy(this.target).add(offset);
        this.camera.lookAt(this.target);
    }

    focus(targetOrBox) {
        if (!targetOrBox) return;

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

        const verticalFov = THREE.MathUtils.degToRad(Math.max(1, Number(this.camera.fov) || 75));
        const horizontalFov = 2 * Math.atan(Math.tan(verticalFov * 0.5) * Math.max(0.1, Number(this.camera.aspect) || 1));
        const limitingFov = Math.max(0.01, Math.min(verticalFov, horizontalFov));
        const fitDistance = radius / Math.sin(limitingFov * 0.5);
        const padding = 1.08; // slight breathing room so fit is not too tight
        const targetRadius = fitDistance * padding;

        // Clamp to min/max distance
        this.sphericalEnd.radius = Math.max(this.minDistance, Math.min(this.maxDistance, targetRadius));
    }

    _onMouseDown(e) {
        if (e.button === 2) {
            this._cancelSmoothing();
            this.isRightMouseNavigationButtonDown = true;
            this._lastMouse.set(e.clientX, e.clientY);
            e.preventDefault();
            return;
        }

        if (e.button === 0 && e.altKey) {
            this._cancelSmoothing();
            this.isOrbiting = true;
            this.isPanning = false;
            this._lastMouse.set(e.clientX, e.clientY);
            e.preventDefault();
            e.stopPropagation();
            return;
        }

        if (e.button !== 1) return;

        this._cancelSmoothing();
        e.preventDefault();
        if (e.shiftKey) {
            this.isPanning = true;
        } else {
            this.isOrbiting = true;
        }
        this._lastMouse.set(e.clientX, e.clientY);
    }

    _onMouseMove(e) {
        if (this.isRightMouseNavigationButtonDown) {
            const deltaX = e.clientX - this._lastMouse.x;
            const deltaY = e.clientY - this._lastMouse.y;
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

        const deltaX = e.clientX - this._lastMouse.x;
        const deltaY = e.clientY - this._lastMouse.y;
        this._lastMouse.set(e.clientX, e.clientY);

        // Updates go to END state
        if (this.isOrbiting) {
            this.sphericalEnd.theta -= deltaX * this.rotateSpeed;
            this.sphericalEnd.phi -= deltaY * this.rotateSpeed;
            this.sphericalEnd.phi = Math.max(0.01, Math.min(Math.PI - 0.01, this.sphericalEnd.phi));
        }
        else if (this.isPanning) {
            const right = new THREE.Vector3();
            this.camera.getWorldDirection(right);
            right.cross(this.camera.up);

            const position = this.camera.position;
            const dist = position.distanceTo(this.target); // Use current target for speed calc? Or End? Current is smoother.
            const factor = dist * this.panSpeed;

            const panRight = right.clone().multiplyScalar(-deltaX * factor);
            const panUp = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion).multiplyScalar(deltaY * factor);

            this.targetEnd.add(panRight).add(panUp);
        }
    }

    _onMouseUp(e) {
        if (e && e.button === 2) {
            this.isRightMouseNavigationButtonDown = false;
            return;
        }

        this.isOrbiting = false;
        this.isPanning = false;
    }

    _onWheel(e) {
        if (this.isKeyboardNavigationEngaged()) {
            e.preventDefault();
            const currentSpeed = Number(this.navigationSettings && this.navigationSettings.speed) || DEFAULT_NAVIGATION_SETTINGS.speed;
            const factor = e.deltaY > 0 ? (1 / NAVIGATION_SPEED_SCROLL_FACTOR) : NAVIGATION_SPEED_SCROLL_FACTOR;
            this._setNavigationSpeed(currentSpeed * factor);
            return;
        }

        this._cancelSmoothing();

        e.preventDefault();
        const zoomFactor = 1.0 + this.zoomSpeed;
        if (e.deltaY > 0) {
            this.sphericalEnd.radius *= zoomFactor;
        } else {
            this.sphericalEnd.radius /= zoomFactor;
        }
        this.sphericalEnd.radius = Math.max(this.minDistance, Math.min(this.maxDistance, this.sphericalEnd.radius));
    }
}
