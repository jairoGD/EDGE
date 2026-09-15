import { setEditorContextValue } from '../app/EditorContext.js?v=1';

const EDITOR_BONE_SHAPE_PICK_WIDTH_SCALE = 1.65;
const EDITOR_BONE_SHAPE_PICK_LENGTH_SCALE = 1.1;

export function partitionEditorBonePickables(pickables) {
    const shapes = [];
    const lines = [];
    (Array.isArray(pickables) ? pickables : []).forEach((pickable) => {
        if (pickable?.userData?.editorBoneShape) shapes.push(pickable);
        else lines.push(pickable);
    });
    return { shapes, lines };
}

export function prioritizeEditorBoneIntersections(shapeIntersections, lineIntersections) {
    return [
        ...(Array.isArray(shapeIntersections) ? shapeIntersections : []),
        ...(Array.isArray(lineIntersections) ? lineIntersections : [])
    ];
}

export function createViewportInteractionController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;
    const THREE = options.THREE || globalThis.THREE;

    if (!windowRef || !documentRef || !THREE) return null;
    if (windowRef.__viewportInteractionController) return windowRef.__viewportInteractionController;

    const getRaycaster = () => (typeof options.getRaycaster === 'function' ? options.getRaycaster() : null);
    const getMouseRay = (event) => (typeof options.getMouseRay === 'function' ? options.getMouseRay(event) : false);
    const getSelectedObjects = () => {
        if (typeof options.getSelectedObjects === 'function') return options.getSelectedObjects();
        if (typeof windowRef.getSelectedObjects === 'function') return windowRef.getSelectedObjects();
        return [];
    };
    const getTransformableSelectedObjects = () => getSelectedObjects().filter((object) => (
        object && object.type !== 'Terrain' && object.editorTransformLocked !== true
    ));
    const getSelectedObjectUUIDs = () => (typeof options.getSelectedObjectUUIDs === 'function' ? (options.getSelectedObjectUUIDs() || []) : []);

    const SetTransformCommand = options.SetTransformCommand || globalThis.SetTransformCommand;
    const CompositeCommand = options.CompositeCommand || globalThis.CompositeCommand;
    const CONTEXT_ACTION_SHOW_EVENT = 'editor-context-action';
    const CONTEXT_ACTION_HIDE_EVENT = 'editor-context-action-hide';
    const QUICK_RIGHT_CLICK_MAX_DURATION_MS = 1000;
    const QUICK_RIGHT_CLICK_MAX_MOVE_PX = 24;

    const window = windowRef;
    const document = documentRef;
    const raycaster = getRaycaster();
    const VIEWPORT_INTERACTION_DEFAULT_BINDINGS = Object.freeze({
        select_object: Object.freeze([{ trigger: 'press', tokens: Object.freeze(['MouseLeft']) }])
    });
    const rightClickContextState = {
        active: false,
        startTime: 0,
        startX: 0,
        startY: 0,
        exceededMove: false,
        hitObjectUUID: null
    };
    const MODAL_DEFAULT_AXIS_BY_MODE = Object.freeze({
        translate: 'XYZ',
        rotate: 'SCREEN',
        scale: 'XYZ'
    });
    const modalTransformState = {
        active: false,
        mode: null,
        axis: null,
        axisSpace: 'global',
        lastViewportPointerEvent: null,
        axisGuide: null,
        axisGuideSecondary: null,
        gizmosHidden: false
    };
    const centerRotateState = {
        active: false,
        startClientX: 0,
        startClientY: 0,
        pointerOriginClientX: 0,
        pointerOriginClientY: 0,
        virtualRecenter: false,
        centerClientX: 0,
        centerClientY: 0,
        radiusPx: 1,
        startVecCamera: new THREE.Vector3(0, 0, 1),
        cameraQuaternion: new THREE.Quaternion(),
        pivotWorld: new THREE.Vector3(),
        entries: []
    };

    if (!raycaster) return null;

        function getMouseButtonToken(button) {
            if (button === 0) return 'mouseleft';
            if (button === 1) return 'mousemiddle';
            if (button === 2) return 'mouseright';
            return '';
        }

        function getEventBindingTokens(event) {
            const tokens = [];
            const seen = new Set();
            const addToken = (value) => {
                const token = String(value || '').trim().toLowerCase();
                if (!token || seen.has(token)) return;
                seen.add(token);
                tokens.push(token);
            };
            if (event) {
                addToken(event.code);
                addToken(event.key);
                addToken(getMouseButtonToken(event.button));
                if (event.shiftKey) addToken('shift');
                if (event.ctrlKey) addToken('control');
                if (event.altKey) addToken('alt');
                if (event.metaKey) addToken('meta');
            }
            return tokens;
        }

        function getViewportBindings(action) {
            const prefs = window.editorPreferences
                && window.editorPreferences.viewportNavigation
                && window.editorPreferences.viewportNavigation.bindings
                && typeof window.editorPreferences.viewportNavigation.bindings === 'object'
                ? window.editorPreferences.viewportNavigation.bindings
                : {};
            const defaults = VIEWPORT_INTERACTION_DEFAULT_BINDINGS[action] || [];
            const raw = Object.prototype.hasOwnProperty.call(prefs, action) ? prefs[action] : defaults;
            if (Array.isArray(raw) && raw.length === 0) return [];
            const source = Array.isArray(raw) ? raw : (raw != null ? [raw] : []);
            return source
                .map((entry) => {
                    if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
                        const trigger = String(entry.trigger || 'press').trim().toLowerCase();
                        const tokens = Array.isArray(entry.tokens) ? entry.tokens.map((token) => String(token || '').trim()).filter(Boolean) : [];
                        if (!tokens.length) return null;
                        return { trigger, tokens };
                    }
                    const token = String(entry || '').trim();
                    if (!token) return null;
                    return { trigger: 'press', tokens: [token] };
                })
                .filter(Boolean);
        }

        function isViewportActionTriggered(event, action, trigger = 'press') {
            const bindings = getViewportBindings(action);
            if (!bindings.length) return false;
            const eventTokens = new Set(getEventBindingTokens(event));
            const normalizedTrigger = String(trigger || 'press').trim().toLowerCase();
            return bindings.some((binding) => {
                const bindingTrigger = String(binding.trigger || 'press').trim().toLowerCase();
                if (bindingTrigger !== normalizedTrigger && bindingTrigger !== 'hold') return false;
                return binding.tokens.every((token) => eventTokens.has(String(token || '').trim().toLowerCase()));
            });
        }

        function captureTransform(go) {
            return {
                position: go.mesh.position.clone(),
                rotation: go.mesh.rotation.clone(),
                scale: go.mesh.scale.clone()
            };
        }

        function clearObjectAndAssetSelection(pushToHistory = true) {
            if (typeof window.clearSelection === 'function') {
                window.clearSelection(pushToHistory);
            }
            if (typeof window.selectFile === 'function') {
                window.selectFile(null);
            }
        }

        function isSnapEnabled(event) {
            return !!window.isSnapEnabled || !!(event && event.shiftKey);
        }

        function consumeSnapDelta(state, key, rawDelta, step, responsiveness = 1) {
            if (!state) return 0;
            const safeStep = Math.max(1e-6, Number(step) || 1);
            const gain = Math.max(1, Number(responsiveness) || 1);
            const nextAccum = (Number(state[key]) || 0) + (Number(rawDelta) || 0) * gain;
            const steps = nextAccum > 0
                ? Math.floor(nextAccum / safeStep)
                : Math.ceil(nextAccum / safeStep);

            if (steps === 0) {
                state[key] = nextAccum;
                return 0;
            }

            const consumed = steps * safeStep;
            state[key] = nextAccum - consumed;
            return consumed;
        }

        function emitContextActionShow(detail = {}) {
            if (typeof window.dispatchEvent !== 'function') return;
            window.dispatchEvent(new CustomEvent(CONTEXT_ACTION_SHOW_EVENT, { detail }));
        }

        function emitContextActionHide(detail = {}) {
            if (typeof window.dispatchEvent !== 'function') return;
            window.dispatchEvent(new CustomEvent(CONTEXT_ACTION_HIDE_EVENT, { detail }));
        }

        function markSnapActionApplied() {
            if (!window.dragContextAction) return;
            window.dragContextAction.snapApplied = true;
        }

        function getViewportHostElement() {
            const canvas = document.querySelector('#gl-canvas');
            return document.querySelector('#panel-viewport-container')
                || (canvas ? canvas.parentElement : null);
        }

        function isEventInsideViewport(event) {
            const host = getViewportHostElement();
            if (!host || !event) return false;

            const target = event.target;
            if (target && typeof target.closest === 'function' && target.closest('#viewport-transform-controls')) {
                return false;
            }

            const clientX = Number(event.clientX);
            const clientY = Number(event.clientY);
            if (Number.isFinite(clientX) && Number.isFinite(clientY) && typeof host.getBoundingClientRect === 'function') {
                const rect = host.getBoundingClientRect();
                const insideRect = clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
                if (!insideRect) return false;

                // Only treat as viewport interaction when viewport is the topmost hit.
                // This prevents right-click context actions from firing while another panel
                // is visually on top of the 3D view area.
                if (typeof document.elementFromPoint === 'function') {
                    const topElement = document.elementFromPoint(clientX, clientY);
                    if (topElement && typeof host.contains === 'function') {
                        return host.contains(topElement);
                    }
                }
            }

            if (!target || typeof host.contains !== 'function') return false;
            return host.contains(target);
        }

        function beginRightClickContextTracking(event) {
            rightClickContextState.active = true;
            rightClickContextState.startTime = Date.now();
            rightClickContextState.startX = Number(event && event.clientX) || 0;
            rightClickContextState.startY = Number(event && event.clientY) || 0;
            rightClickContextState.exceededMove = false;
            rightClickContextState.hitObjectUUID = null;
        }

        function updateRightClickContextTracking(event) {
            if (!rightClickContextState.active) return;
            const deltaX = (Number(event && event.clientX) || 0) - rightClickContextState.startX;
            const deltaY = (Number(event && event.clientY) || 0) - rightClickContextState.startY;
            if ((deltaX * deltaX) + (deltaY * deltaY) > (QUICK_RIGHT_CLICK_MAX_MOVE_PX * QUICK_RIGHT_CLICK_MAX_MOVE_PX)) {
                rightClickContextState.exceededMove = true;
            }
        }

        function clearRightClickContextTracking() {
            rightClickContextState.active = false;
            rightClickContextState.startTime = 0;
            rightClickContextState.startX = 0;
            rightClickContextState.startY = 0;
            rightClickContextState.exceededMove = false;
            rightClickContextState.hitObjectUUID = null;
        }

        function isScaleRestrictedType(type) {
            return type === 'Camera' || type === 'GlobalLight' || type === 'DirectionalLight';
        }

        function rememberViewportPointerEvent(event) {
            if (!event || !isEventInsideViewport(event)) return;
            modalTransformState.lastViewportPointerEvent = {
                clientX: Number(event.clientX) || 0,
                clientY: Number(event.clientY) || 0,
                shiftKey: !!event.shiftKey,
                ctrlKey: !!event.ctrlKey,
                altKey: !!event.altKey,
                metaKey: !!event.metaKey,
                target: event.target || null
            };
        }


        function resolveViewportSeedEvent(preferredEvent = null) {
            if (preferredEvent && isEventInsideViewport(preferredEvent)) return preferredEvent;
            if (modalTransformState.lastViewportPointerEvent) return modalTransformState.lastViewportPointerEvent;

            const host = getViewportHostElement();
            if (!host || typeof host.getBoundingClientRect !== 'function') return null;
            const rect = host.getBoundingClientRect();
            return {
                clientX: rect.left + (rect.width * 0.5),
                clientY: rect.top + (rect.height * 0.5),
                shiftKey: false,
                ctrlKey: false,
                altKey: false,
                metaKey: false,
                target: host
            };
        }

        function syncActiveGizmoFromMode() {
            if (window.currentMode === 'translate') window.activeGizmo = window.positionGizmo;
            else if (window.currentMode === 'rotate') window.activeGizmo = window.rotationGizmo;
            else if (window.currentMode === 'scale') window.activeGizmo = window.scaleGizmo;
        }

        function usesStandardTransformControls() {
            return !!(window.activeGizmo && window.activeGizmo.isStandardTransformGizmo === true);
        }

        function captureActiveDragStartState() {
            if (!window.activeGizmo || !window.activeGizmo.target) return;
            const selected = getTransformableSelectedObjects();
            if (selected.length === 1) {
                window.startTransform = captureTransform(selected[0]);
            } else if (selected.length > 1) {
                window.startTransform = selected.map((obj) => ({
                    uuid: obj.uuid,
                    data: captureTransform(obj),
                    offsetFromProxy: new THREE.Vector3().subVectors((obj.mesh || obj).position, window.activeGizmo.target.position)
                }));
            }
        }

        function resetActiveDragSnapState() {
            if (window.activeGizmo && window.activeGizmo.target) {
                window.dragStartTargetPosition = window.activeGizmo.target.position.clone();
                window.dragStartTargetScale = window.activeGizmo.target.scale.clone();
                window.dragSnapMoveAccum = { axis: 0, x: 0, y: 0, z: 0 };
                window.dragSnapScaleAccum = { axis: 0, x: 0, y: 0, z: 0, uniform: 0 };
            } else {
                window.dragStartTargetPosition = null;
                window.dragStartTargetScale = null;
                window.dragSnapMoveAccum = null;
                window.dragSnapScaleAccum = null;
            }
            window.dragSnapRotation = {
                singleAccum: 0,
                singleApplied: 0,
                xyzAccumX: 0,
                xyzAccumY: 0,
                xyzAppliedX: 0,
                xyzAppliedY: 0
            };
        }

        function configureActiveDragPlane() {
            if (!window.activeGizmo) return;
            if (window.selectedAxis === 'XZ' || window.selectedAxis === 'XY' || window.selectedAxis === 'YZ') {
                const planeNormal = new THREE.Vector3(0, 1, 0);
                if (window.selectedAxis === 'XY') planeNormal.set(0, 0, 1);
                if (window.selectedAxis === 'YZ') planeNormal.set(1, 0, 0);
                if (window.isLocal) planeNormal.applyQuaternion(window.activeGizmo.target.quaternion);

                const camDir = window.engineRef.camera.getWorldDirection(new THREE.Vector3());
                if (Math.abs(camDir.dot(planeNormal)) < 0.15) {
                    window.dragPlane.setFromNormalAndCoplanarPoint(camDir, window.activeGizmo.position);
                } else {
                    window.dragPlane.setFromNormalAndCoplanarPoint(planeNormal, window.activeGizmo.position);
                }
            } else if (window.selectedAxis === 'SCREEN') {
                const camDir = window.engineRef.camera.getWorldDirection(new THREE.Vector3());
                window.dragPlane.setFromNormalAndCoplanarPoint(camDir, window.activeGizmo.position);
            } else {
                window.dragPlane.setFromNormalAndCoplanarPoint(
                    window.engineRef.camera.getWorldDirection(new THREE.Vector3()),
                    window.activeGizmo.position
                );
            }
        }

        function setAxisGuideVisible(visible) {
            const nextVisible = !!visible;
            if (modalTransformState.axisGuide) {
                modalTransformState.axisGuide.visible = nextVisible;
            }
            if (!nextVisible && modalTransformState.axisGuideSecondary) {
                modalTransformState.axisGuideSecondary.visible = false;
            }
        }

        function setSingleGuideLine(guide, start, end, axisName) {
            if (!guide || !guide.geometry || !start || !end) return;
            const positions = guide.geometry.getAttribute('position');
            if (!positions) return;
            positions.setXYZ(0, start.x, start.y, start.z);
            positions.setXYZ(1, end.x, end.y, end.z);
            positions.needsUpdate = true;

            if (guide.material && guide.material.color) {
                if (axisName === 'X') guide.material.color.setHex(0xff4d4d);
                if (axisName === 'Y') guide.material.color.setHex(0x5cff5c);
                if (axisName === 'Z') guide.material.color.setHex(0x66a3ff);
            }
            guide.visible = true;
        }

        function ensureAxisGuide() {
            if (modalTransformState.axisGuide) return modalTransformState.axisGuide;
            if (!window.engineRef || !window.engineRef.gizmoScene) return null;

            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 3));
            const material = new THREE.LineBasicMaterial({
                color: 0xffffff,
                transparent: true,
                opacity: 0.9,
                depthTest: false,
                depthWrite: false
            });
            const line = new THREE.Line(geometry, material);
            line.renderOrder = 2200;
            line.visible = false;
            modalTransformState.axisGuide = line;
            window.engineRef.gizmoScene.add(line);
            return line;
        }

        function ensureAxisGuideSecondary() {
            if (modalTransformState.axisGuideSecondary) return modalTransformState.axisGuideSecondary;
            if (!window.engineRef || !window.engineRef.gizmoScene) return null;

            const geometry = new THREE.BufferGeometry();
            geometry.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 0, 0], 3));
            const material = new THREE.LineBasicMaterial({
                color: 0xffffff,
                transparent: true,
                opacity: 0.9,
                depthTest: false,
                depthWrite: false
            });
            const line = new THREE.Line(geometry, material);
            line.renderOrder = 2200;
            line.visible = false;
            modalTransformState.axisGuideSecondary = line;
            window.engineRef.gizmoScene.add(line);
            return line;
        }

        function getGuideAxesForModalAxis(axis) {
            const normalized = String(axis || '').trim().toUpperCase();
            if (normalized === 'X' || normalized === 'Y' || normalized === 'Z') return [normalized];
            if (normalized === 'XY') return ['X', 'Y'];
            if (normalized === 'XZ') return ['X', 'Z'];
            if (normalized === 'YZ') return ['Y', 'Z'];
            return [];
        }

        function updateModalAxisGuide() {
            const guidePrimary = ensureAxisGuide();
            const guideSecondary = ensureAxisGuideSecondary();
            if (!guidePrimary || !modalTransformState.active || !window.activeGizmo || !window.activeGizmo.target) {
                setAxisGuideVisible(false);
                return;
            }

            const guideAxes = getGuideAxesForModalAxis(modalTransformState.axis);
            if (!Array.isArray(guideAxes) || guideAxes.length === 0) {
                setAxisGuideVisible(false);
                return;
            }

            const useLocalAxis = modalTransformState.axisSpace === 'local';
            const targetPosition = new THREE.Vector3();
            window.activeGizmo.target.getWorldPosition(targetPosition);
            const cameraPosition = window.engineRef && window.engineRef.camera
                ? window.engineRef.camera.position
                : null;
            const distance = cameraPosition ? cameraPosition.distanceTo(targetPosition) : 8;
            const halfLength = Math.max(3, distance * 0.8);

            const buildDirection = (axisName) => {
                const direction = new THREE.Vector3(
                    axisName === 'X' ? 1 : 0,
                    axisName === 'Y' ? 1 : 0,
                    axisName === 'Z' ? 1 : 0
                );
                if (useLocalAxis) direction.applyQuaternion(window.activeGizmo.target.quaternion);
                if (direction.lengthSq() < 1e-8) return null;
                direction.normalize();
                return direction;
            };

            const dirA = buildDirection(guideAxes[0]);
            if (!dirA) {
                setAxisGuideVisible(false);
                return;
            }
            const startA = targetPosition.clone().addScaledVector(dirA, -halfLength);
            const endA = targetPosition.clone().addScaledVector(dirA, halfLength);
            setSingleGuideLine(guidePrimary, startA, endA, guideAxes[0]);

            if (guideAxes.length > 1 && guideSecondary) {
                const dirB = buildDirection(guideAxes[1]);
                if (dirB) {
                    const startB = targetPosition.clone().addScaledVector(dirB, -halfLength);
                    const endB = targetPosition.clone().addScaledVector(dirB, halfLength);
                    setSingleGuideLine(guideSecondary, startB, endB, guideAxes[1]);
                } else {
                    guideSecondary.visible = false;
                }
            } else if (guideSecondary) {
                guideSecondary.visible = false;
            }

            guidePrimary.visible = true;
        }

        function hideModalAxisGuide() {
            setAxisGuideVisible(false);
        }

        function setTransformGizmosVisible(visible) {
            const nextVisible = !!visible;
            const gizmos = [window.positionGizmo, window.rotationGizmo, window.scaleGizmo];
            gizmos.forEach((gizmo) => {
                if (!gizmo) return;
                gizmo.visible = nextVisible;
            });
        }

        function hideTransformGizmosForModal() {
            if (modalTransformState.gizmosHidden) return;
            setTransformGizmosVisible(false);
            modalTransformState.gizmosHidden = true;
        }

        function restoreTransformGizmosAfterModal() {
            if (!modalTransformState.gizmosHidden) return;
            syncActiveGizmoFromMode();
            if (window.activeGizmo && window.activeGizmo.target) {
                window.activeGizmo.visible = true;
                if (typeof window.activeGizmo.updatePosition === 'function') {
                    window.activeGizmo.updatePosition(window.isLocal);
                }
            } else {
                setTransformGizmosVisible(true);
            }
            modalTransformState.gizmosHidden = false;
        }

        function computeScreenOrbitRotationDelta(event) {
            if (!window.activeGizmo || !window.engineRef || !window.engineRef.camera) return null;
            const canvas = document.querySelector('#gl-canvas');
            if (!canvas || typeof canvas.getBoundingClientRect !== 'function') return null;

            const screenPos = window.activeGizmo.position.clone().project(window.engineRef.camera);
            const rect = canvas.getBoundingClientRect();
            const centerX = rect.left + (screenPos.x * 0.5 + 0.5) * rect.width;
            const centerY = rect.top + ((-screenPos.y) * 0.5 + 0.5) * rect.height;

            const currentAngle = Math.atan2(event.clientY - centerY, event.clientX - centerX);
            if (window.isFirstDragFrame || !Number.isFinite(window.lastRotationAngle)) {
                window.lastRotationAngle = currentAngle;
                window.isFirstDragFrame = false;
                return null;
            }

            let delta = currentAngle - window.lastRotationAngle;
            if (delta > Math.PI) delta -= Math.PI * 2;
            if (delta < -Math.PI) delta += Math.PI * 2;
            window.lastRotationAngle = currentAngle;
            return delta;
        }

        function beginActiveDragOnAxis(axis, sourceEvent = null) {
            const seedEvent = resolveViewportSeedEvent(sourceEvent);
            if (!seedEvent) return false;
            const isCenterRotateAxis = window.currentMode === 'rotate' && (axis === 'XYZ' || axis === 'ROTATE_CENTER');
            const rayReady = getMouseRay(seedEvent);
            if (rayReady === false && !isCenterRotateAxis) return false;
            if (!window.activeGizmo || !window.activeGizmo.target) return false;

            window.selectedAxis = axis;
            window.isDragging = true;
            window.isFirstDragFrame = true;
            window.lastRotationAngle = null;
            captureActiveDragStartState();
            window.dragContextAction = {
                mode: window.currentMode,
                snapApplied: false
            };
            window.dragRotationAxisWorld = null;
            centerRotateState.active = false;
            centerRotateState.entries = [];
            centerRotateState.virtualRecenter = false;
            if (window.currentMode === 'rotate' && (axis === 'X' || axis === 'Y' || axis === 'Z')) {
                const baseAxis = new THREE.Vector3(
                    axis === 'X' ? 1 : 0,
                    axis === 'Y' ? 1 : 0,
                    axis === 'Z' ? 1 : 0
                );
                const useLocalAxis = (window.isLocal === true)
                    || (modalTransformState.active && modalTransformState.axisSpace === 'local');
                if (useLocalAxis && window.activeGizmo.target && window.activeGizmo.target.quaternion) {
                    baseAxis.applyQuaternion(window.activeGizmo.target.quaternion);
                }
                if (baseAxis.lengthSq() > 1e-8) {
                    window.dragRotationAxisWorld = baseAxis.normalize();
                }
            }
            if (window.currentMode === 'rotate' && (axis === 'XYZ' || axis === 'ROTATE_CENTER')) {
                const metrics = getCenterRotateScreenMetrics(window.activeGizmo);
                if (metrics) {
                    const hasPointerButton = !!(
                        sourceEvent
                        && typeof sourceEvent === 'object'
                        && (Object.prototype.hasOwnProperty.call(sourceEvent, 'button')
                            || Object.prototype.hasOwnProperty.call(sourceEvent, 'buttons'))
                    );
                    const rawX = Number(seedEvent.clientX);
                    const rawY = Number(seedEvent.clientY);
                    const startX = (axis === 'ROTATE_CENTER' && !hasPointerButton)
                        ? metrics.centerClientX
                        : rawX;
                    const startY = (axis === 'ROTATE_CENTER' && !hasPointerButton)
                        ? metrics.centerClientY
                        : rawY;
                    if (Number.isFinite(startX) && Number.isFinite(startY)) {
                        centerRotateState.active = true;
                        centerRotateState.startClientX = startX;
                        centerRotateState.startClientY = startY;
                        centerRotateState.pointerOriginClientX = Number.isFinite(rawX) ? rawX : startX;
                        centerRotateState.pointerOriginClientY = Number.isFinite(rawY) ? rawY : startY;
                        centerRotateState.virtualRecenter = (axis === 'ROTATE_CENTER' && !hasPointerButton);
                        centerRotateState.centerClientX = metrics.centerClientX;
                        centerRotateState.centerClientY = metrics.centerClientY;
                        centerRotateState.radiusPx = metrics.radiusPx * 0.9;
                        centerRotateState.startVecCamera.copy(
                            mapClientToArcballVec(startX, startY, {
                                centerClientX: centerRotateState.centerClientX,
                                centerClientY: centerRotateState.centerClientY,
                                radiusPx: centerRotateState.radiusPx
                            })
                        );
                        window.engineRef.camera.getWorldQuaternion(centerRotateState.cameraQuaternion);

                        window.activeGizmo.target.getWorldPosition(centerRotateState.pivotWorld);

                        const selected = getTransformableSelectedObjects();
                        centerRotateState.entries = selected
                            .filter((go) => go && go.mesh)
                            .map((go) => {
                                const mesh = go.mesh;
                                const startWorldPos = new THREE.Vector3();
                                const startWorldQuat = new THREE.Quaternion();
                                mesh.getWorldPosition(startWorldPos);
                                mesh.getWorldQuaternion(startWorldQuat);
                                return {
                                    go,
                                    mesh,
                                    parent: mesh.parent || null,
                                    startWorldPos,
                                    startWorldQuat
                                };
                            });
                    }
                }
            }
            resetActiveDragSnapState();
            if (rayReady !== false) {
                configureActiveDragPlane();
                raycaster.ray.intersectPlane(window.dragPlane, window.previousPoint);
            }
            return true;
        }

        function applyCenterRotateFromPointer(event, snapEnabled, rotateSnapStep) {
            if (!centerRotateState.active || (window.selectedAxis !== 'XYZ' && window.selectedAxis !== 'ROTATE_CENTER')) return false;
            if (!event) return false;

            const rawClientX = Number(event.clientX);
            const rawClientY = Number(event.clientY);
            if (!Number.isFinite(rawClientX) || !Number.isFinite(rawClientY)) return false;

            const clientX = centerRotateState.virtualRecenter
                ? (centerRotateState.centerClientX + (rawClientX - centerRotateState.pointerOriginClientX))
                : rawClientX;
            const clientY = centerRotateState.virtualRecenter
                ? (centerRotateState.centerClientY + (rawClientY - centerRotateState.pointerOriginClientY))
                : rawClientY;

            const currentVecCamera = mapClientToArcballVec(clientX, clientY, {
                centerClientX: centerRotateState.centerClientX,
                centerClientY: centerRotateState.centerClientY,
                radiusPx: centerRotateState.radiusPx
            });
            const qCamDeltaRaw = buildQuaternionFromUnitVectors(centerRotateState.startVecCamera, currentVecCamera);
            if (!qCamDeltaRaw || (Math.abs(qCamDeltaRaw.x) < 1e-8 && Math.abs(qCamDeltaRaw.y) < 1e-8 && Math.abs(qCamDeltaRaw.z) < 1e-8 && Math.abs(qCamDeltaRaw.w - 1) < 1e-8)) {
                return true;
            }

            let qCamDelta = qCamDeltaRaw;
            if (snapEnabled) {
                const angleRaw = 2 * Math.acos(THREE.MathUtils.clamp(qCamDeltaRaw.w, -1, 1));
                const sinHalf = Math.sqrt(Math.max(0, 1 - (qCamDeltaRaw.w * qCamDeltaRaw.w)));
                if (sinHalf < 1e-6 || !Number.isFinite(angleRaw)) return true;
                const axisCam = new THREE.Vector3(
                    qCamDeltaRaw.x / sinHalf,
                    qCamDeltaRaw.y / sinHalf,
                    qCamDeltaRaw.z / sinHalf
                ).normalize();
                const snappedAngle = Math.round(angleRaw / rotateSnapStep) * rotateSnapStep;
                if (Math.abs(snappedAngle) < 1e-8) {
                    qCamDelta = new THREE.Quaternion();
                } else {
                    markSnapActionApplied();
                    qCamDelta = new THREE.Quaternion().setFromAxisAngle(axisCam, snappedAngle);
                }
            }

            const angleCam = 2 * Math.acos(THREE.MathUtils.clamp(qCamDelta.w, -1, 1));
            if (!Number.isFinite(angleCam) || Math.abs(angleCam) < 1e-8) return true;
            const sinHalfCam = Math.sqrt(Math.max(0, 1 - (qCamDelta.w * qCamDelta.w)));
            if (sinHalfCam < 1e-8) return true;

            const axisCam = new THREE.Vector3(
                qCamDelta.x / sinHalfCam,
                qCamDelta.y / sinHalfCam,
                qCamDelta.z / sinHalfCam
            ).normalize();
            const axisWorld = axisCam.clone().applyQuaternion(centerRotateState.cameraQuaternion).normalize();
            if (axisWorld.lengthSq() < 1e-10) return true;
            const qDelta = new THREE.Quaternion().setFromAxisAngle(axisWorld, angleCam);
            const parentWorldQuat = new THREE.Quaternion();

            centerRotateState.entries.forEach((entry) => {
                if (!entry || !entry.mesh) return;
                const mesh = entry.mesh;

                const nextWorldQuat = qDelta.clone().multiply(entry.startWorldQuat);
                const nextWorldPos = entry.startWorldPos.clone()
                    .sub(centerRotateState.pivotWorld)
                    .applyQuaternion(qDelta)
                    .add(centerRotateState.pivotWorld);

                if (entry.parent) {
                    entry.parent.updateMatrixWorld(true);
                    const localPos = entry.parent.worldToLocal(nextWorldPos.clone());
                    entry.parent.getWorldQuaternion(parentWorldQuat);
                    const localQuat = parentWorldQuat.clone().invert().multiply(nextWorldQuat);
                    mesh.position.copy(localPos);
                    mesh.quaternion.copy(localQuat);
                } else {
                    mesh.position.copy(nextWorldPos);
                    mesh.quaternion.copy(nextWorldQuat);
                }
                mesh.updateMatrixWorld(true);
            });

            if (window.activeGizmo && window.activeGizmo.target) {
                window.activeGizmo.target.updateMatrixWorld(true);
            }
            return true;
        }

        function projectPointToClient(point) {
            if (!point || !window.engineRef || !window.engineRef.camera) return null;
            const canvas = document.querySelector('#gl-canvas');
            if (!canvas || typeof canvas.getBoundingClientRect !== 'function') return null;
            const rect = canvas.getBoundingClientRect();
            const projected = point.clone().project(window.engineRef.camera);
            return {
                x: rect.left + (projected.x * 0.5 + 0.5) * rect.width,
                y: rect.top + ((-projected.y) * 0.5 + 0.5) * rect.height
            };
        }

        function getCenterRotateScreenMetrics(activeGizmo) {
            if (!activeGizmo || typeof activeGizmo.localToWorld !== 'function') return null;
            const centerWorld = new THREE.Vector3();
            activeGizmo.getWorldPosition(centerWorld);
            const edgeWorld = activeGizmo.localToWorld(new THREE.Vector3(0.95, 0, 0));
            const centerClient = projectPointToClient(centerWorld);
            const edgeClient = projectPointToClient(edgeWorld);
            if (!centerClient || !edgeClient) return null;
            const radiusPx = Math.hypot(edgeClient.x - centerClient.x, edgeClient.y - centerClient.y);
            if (!Number.isFinite(radiusPx) || radiusPx <= 0) return null;
            return {
                centerClientX: centerClient.x,
                centerClientY: centerClient.y,
                radiusPx
            };
        }

        function mapClientToArcballVec(clientX, clientY, metrics) {
            const radius = Math.max(1e-6, Number(metrics && metrics.radiusPx) || 1);
            const centerX = Number(metrics && metrics.centerClientX) || 0;
            const centerY = Number(metrics && metrics.centerClientY) || 0;
            const nx = (Number(clientX) - centerX) / radius;
            const ny = (centerY - Number(clientY)) / radius;
            const lenSq = (nx * nx) + (ny * ny);
            if (lenSq <= 1) {
                return new THREE.Vector3(nx, ny, Math.sqrt(1 - lenSq)).normalize();
            }
            const invLen = 1 / Math.sqrt(lenSq);
            return new THREE.Vector3(nx * invLen, ny * invLen, 0);
        }

        function buildQuaternionFromUnitVectors(fromVec, toVec) {
            const from = fromVec.clone().normalize();
            const to = toVec.clone().normalize();
            const dot = THREE.MathUtils.clamp(from.dot(to), -1, 1);
            if (dot >= 1 - 1e-6) return new THREE.Quaternion();
            if (dot <= -1 + 1e-6) {
                let axis = new THREE.Vector3(1, 0, 0).cross(from);
                if (axis.lengthSq() < 1e-8) {
                    axis = new THREE.Vector3(0, 1, 0).cross(from);
                }
                axis.normalize();
                return new THREE.Quaternion().setFromAxisAngle(axis, Math.PI);
            }
            const axis = new THREE.Vector3().crossVectors(from, to);
            if (axis.lengthSq() < 1e-10) return new THREE.Quaternion();
            axis.normalize();
            const angle = Math.acos(dot);
            return new THREE.Quaternion().setFromAxisAngle(axis, angle);
        }

        function shouldPreferRotationCenterHandle(event, activeGizmo) {
            if (!event || !activeGizmo || !activeGizmo.sphereXYZ) return false;
            if (window.currentMode !== 'rotate') return false;
            const metrics = getCenterRotateScreenMetrics(activeGizmo);
            if (!metrics) return false;

            const dx = Number(event.clientX) - metrics.centerClientX;
            const dy = Number(event.clientY) - metrics.centerClientY;
            const distPx = Math.hypot(dx, dy);
            return distPx <= (metrics.radiusPx * 0.9);
        }

        function applyCapturedTransform(target, capturedData) {
            if (!target || !capturedData) return;
            if (capturedData.position) target.position.copy(capturedData.position);
            if (capturedData.rotation) target.rotation.copy(capturedData.rotation);
            if (capturedData.scale) target.scale.copy(capturedData.scale);
            if (target.updateMatrixWorld) target.updateMatrixWorld(true);
        }

        function restoreStartTransformState() {
            const engine = window.engineRef;
            if (!engine) return;

            if (Array.isArray(window.startTransform)) {
                window.startTransform.forEach((entry) => {
                    if (!entry || !entry.uuid || !entry.data) return;
                    const go = engine.gameObjects && engine.gameObjects.find((obj) => obj && obj.uuid === entry.uuid);
                    if (!go || !go.mesh) return;
                    applyCapturedTransform(go.mesh, entry.data);
                    if (go.syncPhysicsToMesh) go.syncPhysicsToMesh();
                });
                return;
            }

            const selected = getTransformableSelectedObjects();
            if (selected.length !== 1 || !window.startTransform) return;
            const go = selected[0];
            if (!go || !go.mesh) return;
            applyCapturedTransform(go.mesh, window.startTransform);
            if (go.syncPhysicsToMesh) go.syncPhysicsToMesh();
        }

        function findGameObjectFromHit(hitObject) {
            if (!hitObject) return null;
            let foundGO = null;

            hitObject.traverseAncestors((parent) => {
                if (!foundGO && parent.userData && parent.userData.gameObject) {
                    foundGO = parent.userData.gameObject;
                }
            });

            if (!foundGO && hitObject.userData && hitObject.userData.gameObject) {
                foundGO = hitObject.userData.gameObject;
            }

            return foundGO;
        }

        function updateEditorBonePickMatrix(shape) {
            if (typeof shape?.updateMatrix === 'function') shape.updateMatrix();
            if (typeof shape?.updateWorldMatrix === 'function') shape.updateWorldMatrix(true, false);
            else if (typeof shape?.updateMatrixWorld === 'function') shape.updateMatrixWorld(true);
        }

        function intersectEditorBoneShapes(shapes) {
            if (!Array.isArray(shapes) || shapes.length === 0) return [];
            const exactIntersections = raycaster.intersectObjects(shapes, false);
            if (exactIntersections.length > 0) return exactIntersections;

            const inflatedShapes = [];
            try {
                shapes.forEach((shape) => {
                    if (!shape?.scale || typeof shape.scale.clone !== 'function' || typeof shape.scale.set !== 'function') return;
                    const originalScale = shape.scale.clone();
                    inflatedShapes.push({ shape, originalScale });
                    shape.scale.set(
                        originalScale.x * EDITOR_BONE_SHAPE_PICK_WIDTH_SCALE,
                        originalScale.y * EDITOR_BONE_SHAPE_PICK_LENGTH_SCALE,
                        originalScale.z * EDITOR_BONE_SHAPE_PICK_WIDTH_SCALE
                    );
                    updateEditorBonePickMatrix(shape);
                });
                return raycaster.intersectObjects(inflatedShapes.map((entry) => entry.shape), false);
            } finally {
                inflatedShapes.forEach(({ shape, originalScale }) => {
                    if (typeof shape.scale.copy === 'function') shape.scale.copy(originalScale);
                    else shape.scale.set(originalScale.x, originalScale.y, originalScale.z);
                    updateEditorBonePickMatrix(shape);
                });
            }
        }

        function raycastViewportBone(event) {
            if (!window.engineRef?.gizmoScene) return null;
            const rayReady = getMouseRay(event);
            if (rayReady === false) return null;

            const helpers = typeof window.getEditorBoneHelpers === 'function'
                ? window.getEditorBoneHelpers()
                : [];
            if (!Array.isArray(helpers) || helpers.length === 0) return null;

            raycaster.layers.enable(0);
            raycaster.layers.enable(1);
            helpers.forEach((helper) => {
                if (typeof helper?.userData?.updateEditorBoneShape === 'function') {
                    helper.userData.updateEditorBoneShape();
                }
                if (typeof helper?.userData?.updateEditorBoneRelationship === 'function') {
                    helper.userData.updateEditorBoneRelationship();
                }
                if (typeof helper?.userData?.updateEditorBoneTerminal === 'function') {
                    helper.userData.updateEditorBoneTerminal();
                }
                if (typeof helper?.root?.updateMatrixWorld === 'function') helper.root.updateMatrixWorld(true);
                if (typeof helper?.updateMatrixWorld === 'function') helper.updateMatrixWorld(true);
                if (helper?.geometry) helper.geometry.boundingSphere = null;
            });

            const { shapes, lines } = partitionEditorBonePickables(helpers);
            const shapeIntersections = intersectEditorBoneShapes(shapes);
            const lineIntersections = raycaster.intersectObjects(lines, false);
            const intersections = prioritizeEditorBoneIntersections(shapeIntersections, lineIntersections);
            for (const intersection of intersections) {
                const helper = intersection?.object;
                const owner = helper?.userData?.editorBoneOwner;
                const bone = helper?.userData?.editorBone || (
                    typeof window.resolveEditorBoneHelperIntersection === 'function'
                        ? window.resolveEditorBoneHelperIntersection(helper, intersection)
                        : null
                );
                if (!owner || !bone || owner.editorUnpickable || owner._editorViewportSuppressed === true) continue;
                return {
                    uuid: `${owner.uuid}_node_${bone.name}`,
                    name: bone.name || 'Bone',
                    type: 'Bone',
                    mesh: bone,
                    isVirtual: true,
                    parent: owner
                };
            }
            return null;
        }

        function raycastViewportGameObject(event) {
            if (!window.engineRef || !window.engineRef.scene) return null;
            const rayReady = getMouseRay(event);
            if (rayReady === false) return null;

            // Enable both layer 0 (GameObjects) and layer 1 (Gizmos/Helpers) for selection
            raycaster.layers.enable(0);
            raycaster.layers.enable(1);
            const sceneIntersects = raycaster.intersectObject(window.engineRef.scene, true);
            for (let i = 0; i < sceneIntersects.length; i++) {
                const foundGO = findGameObjectFromHit(sceneIntersects[i].object);
                if (!foundGO) continue;

                // Skip objects that are locked from viewport selection
                if (foundGO.editorUnpickable || foundGO._editorViewportSuppressed === true) {
                    continue; // Let the ray pass through to the next hit
                }
                return foundGO;
            }
            return null;
        }

        function raycastViewportSelectable(event) {
            return raycastViewportBone(event) || raycastViewportGameObject(event);
        }

        function maybeOpenViewportObjectContextMenu(event) {
            if (!rightClickContextState.active) return false;

            const elapsedMs = Date.now() - rightClickContextState.startTime;
            const isQuickClick = !rightClickContextState.exceededMove
                && elapsedMs <= QUICK_RIGHT_CLICK_MAX_DURATION_MS;
            const endedInsideViewport = isEventInsideViewport(event);
            const hitObjectUUID = rightClickContextState.hitObjectUUID;
            clearRightClickContextTracking();
            if (!isQuickClick || !endedInsideViewport) return false;

            let foundGO = null;
            if (hitObjectUUID && window.engineRef && Array.isArray(window.engineRef.gameObjects)) {
                foundGO = window.engineRef.gameObjects.find((gameObject) => gameObject && gameObject.uuid === hitObjectUUID) || null;
                if (foundGO && (foundGO.editorUnpickable || foundGO._editorViewportSuppressed === true)) {
                    foundGO = null;
                }
            }
            if (!foundGO) {
                foundGO = raycastViewportGameObject(event);
            }
            if (!foundGO) return false;
            if (typeof window.showGameObjectContextMenu !== 'function') return false;

            return window.showGameObjectContextMenu(event, foundGO, { selectOnOpen: false }) === true;
        }

        function finishActiveDrag(applyChanges = true) {
            if (!window.isDragging || !window.activeGizmo || !window.activeGizmo.target) {
                window.selectedAxis = null;
                window.isDragging = false;
                return false;
            }

            if (applyChanges) {
                if (window.activeGizmo.target.name === 'MultiSelectionProxy') {
                    if (window.startTransform && Array.isArray(window.startTransform)) {
                        const commands = [];
                        const selected = getTransformableSelectedObjects();
                        window.startTransform.forEach((item) => {
                            const obj = selected.find((s) => s.uuid === item.uuid);
                            if (!obj) return;
                            const startData = item.data;
                            const endData = captureTransform(obj);
                            if (!startData.position.equals(endData.position)
                                || !startData.rotation.equals(endData.rotation)
                                || !startData.scale.equals(endData.scale)) {
                                commands.push(new SetTransformCommand(window.engineRef, obj.uuid, startData, endData));
                                if (!obj.isVirtual
                                    && !startData.scale.equals(endData.scale)
                                    && obj.physicsType !== 'NONE'
                                    && obj.initPhysicsBody) {
                                    obj.initPhysicsBody(window.engineRef);
                                }
                            }
                        });
                        if (commands.length > 0) {
                            window.historyRef.execute(new CompositeCommand('Multi-Transform', commands));
                        }
                    }
                } else {
                    const selectedObjs = getSelectedObjects();
                    if (selectedObjs.length === 1 && window.startTransform && !Array.isArray(window.startTransform)) {
                        const obj = selectedObjs[0];
                        const endTransform = captureTransform(obj);
                        if (!window.startTransform.position.equals(endTransform.position)
                            || !window.startTransform.rotation.equals(endTransform.rotation)
                            || !window.startTransform.scale.equals(endTransform.scale)) {
                            const cmd = new SetTransformCommand(window.engineRef, obj.uuid, window.startTransform, endTransform);
                            window.historyRef.execute(cmd);
                            if (!obj.isVirtual
                                && !window.startTransform.scale.equals(endTransform.scale)
                                && obj.physicsType !== 'NONE'
                                && obj.initPhysicsBody) {
                                obj.initPhysicsBody(window.engineRef);
                            }
                        }
                    }
                }
            } else {
                restoreStartTransformState();
            }

            window.startTransform = null;
            window.dragStartTargetPosition = null;
            window.dragStartTargetScale = null;
            window.dragSnapRotation = null;
            window.dragSnapMoveAccum = null;
            window.dragSnapScaleAccum = null;
            window.dragRotationAxisWorld = null;
            centerRotateState.active = false;
            centerRotateState.entries = [];
            if (applyChanges && window.dragContextAction && window.dragContextAction.snapApplied) {
                const snapSettings = (typeof window.getSnapSettings === 'function')
                    ? (window.getSnapSettings() || null)
                    : (window.snapSettings || null);
                emitContextActionShow({
                    action: 'snap',
                    mode: window.dragContextAction.mode,
                    settings: snapSettings
                });
            }
            window.dragContextAction = null;
            window.selectedAxis = null;
            window.isDragging = false;

            if (window.activeGizmo && typeof window.activeGizmo.updatePosition === 'function') {
                window.activeGizmo.updatePosition(window.isLocal);
            }
            if (typeof window.refreshInspector === 'function') window.refreshInspector();
            if (typeof window.updateInspectorValues === 'function') window.updateInspectorValues();
            return true;
        }

        function setModalAxis(axisToken) {
            if (!modalTransformState.active) return false;
            hideTransformGizmosForModal();
            const axis = String(axisToken || '').trim().toUpperCase();
            if (!['X', 'Y', 'Z', 'XY', 'XZ', 'YZ', 'XYZ', 'SCREEN', 'ROTATE_CENTER'].includes(axis)) return false;
            modalTransformState.axis = axis;
            window.selectedAxis = axis;

            if (window.isDragging && window.currentMode === 'rotate' && axis === 'ROTATE_CENTER') {
                const seedEvent = resolveViewportSeedEvent();
                if (!seedEvent) return false;
                const started = beginActiveDragOnAxis('ROTATE_CENTER', seedEvent);
                if (!started) return false;
                updateModalAxisGuide();
                return true;
            }

            if (window.isDragging) {
                const seedEvent = resolveViewportSeedEvent();
                if (seedEvent) {
                    getMouseRay(seedEvent);
                    configureActiveDragPlane();
                    raycaster.ray.intersectPlane(window.dragPlane, window.previousPoint);
                }
                if (window.currentMode === 'rotate') {
                    window.isFirstDragFrame = true;
                    window.lastRotationAngle = null;
                }
            }
            updateModalAxisGuide();
            return true;
        }

        function setModalAxisConstraint(axisToken) {
            if (!modalTransformState.active) return false;
            const axis = String(axisToken || '').trim().toUpperCase();
            if (axis !== 'X' && axis !== 'Y' && axis !== 'Z') return false;

            const sameAxis = modalTransformState.axis === axis;
            if (sameAxis) {
                modalTransformState.axisSpace = modalTransformState.axisSpace === 'global' ? 'local' : 'global';
            } else {
                modalTransformState.axisSpace = 'global';
            }
            return setModalAxis(axis);
        }

        function setModalAxisExclusion(axisToken) {
            if (!modalTransformState.active) return false;
            const axis = String(axisToken || '').trim().toUpperCase();
            const planeByExcludedAxis = {
                X: 'YZ',
                Y: 'XZ',
                Z: 'XY'
            };
            const plane = planeByExcludedAxis[axis];
            if (!plane) return false;
            modalTransformState.axisSpace = 'global';
            return setModalAxis(plane);
        }

        function confirmModalTransform() {
            if (!modalTransformState.active) return false;
            finishActiveDrag(true);
            modalTransformState.active = false;
            modalTransformState.mode = null;
            modalTransformState.axis = null;
            modalTransformState.axisSpace = 'global';
            hideModalAxisGuide();
            restoreTransformGizmosAfterModal();
            return true;
        }

        function cancelModalTransform() {
            if (!modalTransformState.active) return false;
            finishActiveDrag(false);
            modalTransformState.active = false;
            modalTransformState.mode = null;
            modalTransformState.axis = null;
            modalTransformState.axisSpace = 'global';
            hideModalAxisGuide();
            restoreTransformGizmosAfterModal();
            return true;
        }

        function startModalTransform(mode, triggerEvent = null) {
            const normalizedMode = String(mode || '').trim().toLowerCase();
            if (normalizedMode !== 'translate' && normalizedMode !== 'rotate' && normalizedMode !== 'scale') return false;
            const selected = getTransformableSelectedObjects();
            if (!Array.isArray(selected) || selected.length === 0) return false;
            if (normalizedMode === 'scale' && selected.some((go) => isScaleRestrictedType(go && go.type))) {
                if (typeof window.showToast === 'function') {
                    window.showToast('Scale mode is not available for cameras/lights.', 'warning');
                }
                return false;
            }

            if (modalTransformState.active) {
                // Commit previous modal transform before starting another mode.
                confirmModalTransform();
            }

            if (typeof window.setMode === 'function') window.setMode(normalizedMode);
            syncActiveGizmoFromMode();
            if (!window.activeGizmo || !window.activeGizmo.target) return false;

            const axis = MODAL_DEFAULT_AXIS_BY_MODE[normalizedMode] || 'XYZ';
            const seedEvent = resolveViewportSeedEvent(triggerEvent);
            if (!beginActiveDragOnAxis(axis, seedEvent)) return false;

            modalTransformState.active = true;
            modalTransformState.mode = normalizedMode;
            modalTransformState.axis = axis;
            modalTransformState.axisSpace = 'global';
            hideTransformGizmosForModal();
            updateModalAxisGuide();
            return true;
        }

        function openViewportContextMenuFromKeyboard(triggerEvent = null) {
            if (typeof window.showGameObjectContextMenu !== 'function') return false;

            const seed = resolveViewportSeedEvent(triggerEvent);
            if (!seed) return false;

            const fakeEvent = {
                clientX: Number(seed.clientX) || 0,
                clientY: Number(seed.clientY) || 0,
                pageX: Number(seed.clientX) || 0,
                pageY: Number(seed.clientY) || 0,
                target: seed.target || null,
                preventDefault() {},
                stopPropagation() {}
            };

            let targetGO = raycastViewportGameObject(fakeEvent);
            if (!targetGO) {
                const selected = getSelectedObjects();
                if (Array.isArray(selected) && selected.length > 0) {
                    targetGO = selected[0];
                }
            }
            if (!targetGO) return false;

            return window.showGameObjectContextMenu(fakeEvent, targetGO, { selectOnOpen: false }) === true;
        }

        window.addEventListener('contextmenu', (event) => {
            if (!isEventInsideViewport(event)) return;

            event.preventDefault();
            // Prevent global handlers from letting the browser context menu appear in viewport overlays.
            event.stopPropagation();
        }, true);

        window.addEventListener('mousedown', (event) => {
            if (!isEventInsideViewport(event)) return;
            rememberViewportPointerEvent(event);

            if (modalTransformState.active) {
                if (event.button === 0) {
                    event.preventDefault();
                    event.stopPropagation();
                    confirmModalTransform();
                    return;
                }
                if (event.button === 2) {
                    event.preventDefault();
                    event.stopPropagation();
                    cancelModalTransform();
                    return;
                }
            }

            const selectRequested = isViewportActionTriggered(event, 'select_object', 'press');
            if (event.button === 2) {
                if (selectRequested) {
                    const foundGO = raycastViewportSelectable(event);
                    if (foundGO) {
                        if (window.selectGameObject) {
                            window.selectGameObject(foundGO.uuid, event.shiftKey);
                        }
                        event.preventDefault();
                        event.stopPropagation();
                        return;
                    }
                    emitContextActionHide({ reason: 'viewport-empty-click' });
                    if (!event.shiftKey) {
                        clearObjectAndAssetSelection(true);
                    }
                    event.preventDefault();
                    event.stopPropagation();
                    return;
                }
                beginRightClickContextTracking(event);
                const rightClickTarget = raycastViewportGameObject(event);
                rightClickContextState.hitObjectUUID = rightClickTarget ? rightClickTarget.uuid : null;
                return;
            }

            syncActiveGizmoFromMode();

            // TransformControls handles its pointer event on the canvas before
            // this window-level scene selection handler receives the mouse event.
            if (event.button === 0 && usesStandardTransformControls()) {
                const controls = window.standardTransformControls;
                if (controls && (controls.dragging || controls.axis)) {
                    event.preventDefault();
                    return;
                }
            }

            getMouseRay(event);

            // 1. CHECK GIZMO INTERSECTION
            if (event.button === 0 && window.activeGizmo && window.activeGizmo.visible) {
                const intersects = raycaster.intersectObject(window.activeGizmo, true);
                if (shouldPreferRotationCenterHandle(event, window.activeGizmo)) {
                    beginActiveDragOnAxis('ROTATE_CENTER', event);
                    return;
                }
                for (let i = 0; i < intersects.length; i++) {
                    const object = intersects[i].object;
                    if (object.userData && object.userData.axis) {
                        beginActiveDragOnAxis(object.userData.axis, event);
                        return; // Found gizmo, stop here
                    }
                }
            }

            // 2. IF NO GIZMO, CHECK OBJECT INTERSECTION (Left Click Selection)
            if (selectRequested) {
                const foundGO = raycastViewportSelectable(event);
                if (foundGO) {
                    console.log("Viewport Selected (Hierarchy Sync):", foundGO.name, foundGO.uuid);
                    if (window.selectGameObject) {
                        window.selectGameObject(foundGO.uuid, event.shiftKey);
                    }
                    return;
                }

                emitContextActionHide({ reason: 'viewport-empty-click' });
                if (!event.shiftKey) {
                    clearObjectAndAssetSelection(true);
                }
            }
        });

        window.addEventListener('mousedown', (event) => {
            if (event.button !== 0) return;
            const target = event.target;
            if (!target || typeof target.closest !== 'function') return;

            const isLogicEditorClick = !!target.closest('#panel-logiceditor-container');
            const isGuiEditorClick = !!target.closest('.panel-gui-editor-container');
            if (!isLogicEditorClick && !isGuiEditorClick) return;

            // Clicking inside GUI/Logic editor should leave scene/file selections cleared.
            clearObjectAndAssetSelection(false);
        });

        // Helper for consistent highlighting
        function setGizmoHighlight(gizmo, activeAxis) {
            if (gizmo && gizmo.isStandardTransformGizmo === true) return;
            const axes = ['X', 'Y', 'Z'];
            const colors = { X: 0xff0000, Y: 0x00ff00, Z: 0x0000ff };

            axes.forEach(axis => {
                const isHighlight = (axis === activeAxis);
                const color = isHighlight ? 0xffffff : colors[axis];

                // RotationGizmo
                if (gizmo['gizmo' + axis]) {
                    gizmo['gizmo' + axis].material.color.setHex(color);
                }

                if (gizmo.gizmoScreen) {
                    const isScreen = (activeAxis === 'SCREEN');
                    gizmo.gizmoScreen.material.color.setHex(isScreen ? 0xffffff : 0xcccccc);
                }

                // PositionGizmo
                if (gizmo['arrow' + axis]) {
                    const arrow = gizmo['arrow' + axis];
                    if (arrow.line) arrow.line.material.color.setHex(color);
                    if (arrow.cone) arrow.cone.material.color.setHex(color);
                }

                // ScaleGizmo
                if (gizmo['line' + axis]) gizmo['line' + axis].material.color.setHex(color);
                if (gizmo['box' + axis]) gizmo['box' + axis].material.color.setHex(color);
            });

            // Handle XZ Plane Highlight (PositionGizmo & ScaleGizmo)
            if (gizmo.planeXZ) {
                const isXZ = (activeAxis === 'XZ');
                gizmo.planeXZ.material.opacity = isXZ ? 0.8 : 0.3;
                gizmo.planeXZ.material.color.setHex(isXZ ? 0xffffff : 0xffff00);
            }

            // Handle Uniform Scale / Trackball / Pan Highlight (Center Handles)
            if (gizmo.boxXYZ || gizmo.sphereXYZ) {
                const isXYZ = (activeAxis === 'XYZ' || activeAxis === 'ROTATE_CENTER');
                const highlightColor = isXYZ ? 0x00ffff : 0xcccccc;
                if (gizmo.boxXYZ) {
                    gizmo.boxXYZ.material.color.setHex(highlightColor);
                    // For PositionGizmo center box, also maybe highlight it?
                    // The logic above already sets hex, but let's ensure it's visible if it's a mesh
                }
                if (gizmo.sphereXYZ) {
                    gizmo.sphereXYZ.material.color.setHex(highlightColor);
                    gizmo.sphereXYZ.material.transparent = true;
                    gizmo.sphereXYZ.material.opacity = isXYZ ? 0.2 : 0.05;
                }
            }

            // Handle XY Plane Highlight (ScaleGizmo)
            if (gizmo.planeXY) {
                const isXY = (activeAxis === 'XY');
                gizmo.planeXY.material.opacity = isXY ? 0.8 : 0.3;
                gizmo.planeXY.material.color.setHex(isXY ? 0xffffff : 0xffff00);
            }

            // Handle YZ Plane Highlight (if available on gizmo implementation)
            if (gizmo.planeYZ) {
                const isYZ = (activeAxis === 'YZ');
                gizmo.planeYZ.material.opacity = isYZ ? 0.8 : 0.3;
                gizmo.planeYZ.material.color.setHex(isYZ ? 0xffffff : 0xffff00);
            }
        }

        window.addEventListener('mousemove', (event) => {
            updateRightClickContextTracking(event);
            rememberViewportPointerEvent(event);

            // Update Raycaster for both Dragging and Hover
            getMouseRay(event);

            // Hover, picking and transform math belong to the official
            // TransformControls implementation when the standard gizmo is active.
            if (usesStandardTransformControls()) return;

            // HOVER LOGIC (When not dragging)
            if (!window.isDragging && window.activeGizmo && window.activeGizmo.visible) {
                const intersects = raycaster.intersectObject(window.activeGizmo, true);
                let hoveredSomething = false;

                for (let i = 0; i < intersects.length; i++) {
                    const obj = intersects[i].object;
                    if (obj.userData && obj.userData.axis) {
                        setGizmoHighlight(window.activeGizmo, obj.userData.axis);
                        document.body.style.cursor = 'pointer';
                        hoveredSomething = true;
                        break;
                    }
                }

                if (!hoveredSomething) {
                    setGizmoHighlight(window.activeGizmo, null); // Reset
                    document.body.style.cursor = 'default';
                }
            }

            if (!window.isDragging || !window.selectedAxis || !window.activeGizmo.target) return;

            // ... Existing Drag Logic ...
            if (!raycaster.ray.intersectPlane(window.dragPlane, window.intersectionPoint)) return;

            const snapEnabled = isSnapEnabled(event);
            const snapSettings = (typeof window.getSnapSettings === 'function'
                ? (window.getSnapSettings() || {})
                : (window.snapSettings || {}));
            const moveSnapStep = Math.max(1e-6, Number(snapSettings.moveStep) || 1);
            const rotateSnapStep = Math.max(1e-6, Number(snapSettings.rotateStep) || (Math.PI / 4));
            const scaleSnapStep = Math.max(1e-6, Number(snapSettings.scaleStep) || 1);
            const moveSnapResponsiveness = Math.max(1, Number(snapSettings.moveResponsiveness) || 1);
            const scaleSnapResponsiveness = Math.max(1, Number(snapSettings.scaleResponsiveness) || 1);

            window.worldDelta.subVectors(window.intersectionPoint, window.previousPoint);
            window.previousPoint.copy(window.intersectionPoint);

            window.axisVector.set(0, 0, 0);
            if (window.selectedAxis === 'X') window.axisVector.x = 1;
            if (window.selectedAxis === 'Y') window.axisVector.y = 1;
            if (window.selectedAxis === 'Z') window.axisVector.z = 1;

            if (window.selectedAxis === 'SCREEN') {
                window.engineRef.camera.getWorldDirection(window.axisVector);
                window.axisVector.negate(); // Axis points towards camera
            }

            // UNIFORM/PLANE SCALE: Use Screen X (Camera Right) as control axis
            if (window.currentMode === 'scale' && (window.selectedAxis === 'XYZ' || window.selectedAxis === 'XZ')) {
                const camDir = new THREE.Vector3();
                window.engineRef.camera.getWorldDirection(camDir);
                const camRight = new THREE.Vector3().crossVectors(camDir, window.engineRef.camera.up).normalize();
                window.axisVector.copy(camRight);
            }
            if (window.currentMode === 'scale' && (window.selectedAxis === 'XY' || window.selectedAxis === 'YZ')) {
                const camDir = new THREE.Vector3();
                window.engineRef.camera.getWorldDirection(camDir);
                const camRight = new THREE.Vector3().crossVectors(camDir, window.engineRef.camera.up).normalize();
                window.axisVector.copy(camRight);
            }

            // Apply Local Orientation for standard axes (Not SCREEN, Not XYZ)
            const useLocalAxis = (window.isLocal === true)
                || (modalTransformState.active && modalTransformState.axisSpace === 'local');
            if (useLocalAxis && window.selectedAxis !== 'XYZ' && window.selectedAxis !== 'SCREEN') {
                window.axisVector.applyQuaternion(window.activeGizmo.target.quaternion);
            }
            if (window.currentMode === 'rotate'
                && (window.selectedAxis === 'X' || window.selectedAxis === 'Y' || window.selectedAxis === 'Z')
                && window.dragRotationAxisWorld
                && window.dragRotationAxisWorld.lengthSq() > 1e-8) {
                window.axisVector.copy(window.dragRotationAxisWorld);
            }
            if (window.currentMode === 'rotate') {
                let rotationAmount = 0;

                if (window.selectedAxis === 'XYZ' || window.selectedAxis === 'ROTATE_CENTER') {
                    if (!applyCenterRotateFromPointer(event, snapEnabled, rotateSnapStep)) return;
                    return;
                }

                // Blender-style rotate: cursor orbits around pivot in screen space.
                const orbitDelta = computeScreenOrbitRotationDelta(event);
                if (orbitDelta == null) return;
                if (window.selectedAxis === 'SCREEN') {
                    rotationAmount = -orbitDelta;
                } else {
                    const axisDir = window.axisVector.clone().normalize();
                    const toCamera = new THREE.Vector3().subVectors(
                        window.engineRef.camera.position,
                        window.activeGizmo.target.position
                    ).normalize();
                    const facingSign = axisDir.dot(toCamera) >= 0 ? 1 : -1;
                    rotationAmount = -orbitDelta * facingSign;
                }

                if (snapEnabled) {
                    if (!window.dragSnapRotation) {
                        window.dragSnapRotation = {
                            singleAccum: 0,
                            singleApplied: 0,
                            xyzAccumX: 0,
                            xyzAccumY: 0,
                            xyzAppliedX: 0,
                            xyzAppliedY: 0
                        };
                    }
                    const snapState = window.dragSnapRotation;
                    snapState.singleAccum += rotationAmount;
                    const snapped = Math.round(snapState.singleAccum / rotateSnapStep) * rotateSnapStep;
                    rotationAmount = snapped - snapState.singleApplied;
                    snapState.singleApplied = snapped;
                }

                if (Math.abs(rotationAmount) < 1e-8) return;
                if (snapEnabled) markSnapActionApplied();

                window.activeGizmo.target.rotateOnWorldAxis(window.axisVector.normalize(), rotationAmount);

                // Multi-selection Propagator - Rotation
                if (window.activeGizmo.target.name === 'MultiSelectionProxy' && getSelectedObjectUUIDs().length > 1) {
                    const selected = getTransformableSelectedObjects();
                    const pivot = window.activeGizmo.target.position;
                    const axis = window.axisVector; // Already normalized line above

                    selected.forEach(go => {
                        // 1. Rotate Orientation
                        go.mesh.rotateOnWorldAxis(axis, rotationAmount);

                        // 2. Orbit Position around Pivot
                        const worldPos = new THREE.Vector3();
                        go.mesh.getWorldPosition(worldPos);

                        const relative = worldPos.sub(pivot);
                        relative.applyAxisAngle(axis, rotationAmount);
                        const newWorldPos = pivot.clone().add(relative);

                        // Convert back to local space if parented
                        if (go.mesh.parent) {
                            go.mesh.parent.worldToLocal(newWorldPos);
                        }
                        go.mesh.position.copy(newWorldPos);
                    });
                }

            } else {
                // The moveAmount is calculated here for constrained movement, but not used for XYZ or XZ plane
                // const moveAmount = window.worldDelta.dot(window.axisVector.normalize());

                if (window.currentMode === 'translate') {
                    const previousTargetPosition = window.activeGizmo.target.position.clone();
                    let moveVector;
                    if (window.selectedAxis === 'XYZ') {
                        // SCREEN-SPACE PAN: Use full 3D world delta
                        moveVector = window.worldDelta.clone();
                    } else if (window.selectedAxis === 'XZ' || window.selectedAxis === 'XY' || window.selectedAxis === 'YZ') {
                        // Horizontal plane movement (Local or World)
                        const upVector = new THREE.Vector3(0, 1, 0);
                        if (window.selectedAxis === 'XY') upVector.set(0, 0, 1);
                        if (window.selectedAxis === 'YZ') upVector.set(1, 0, 0);
                        if (window.isLocal) upVector.applyQuaternion(window.activeGizmo.target.quaternion);

                        // Movement is the full worldDelta minus the component along the normal (upVector)
                        const verticalComponent = upVector.clone().multiplyScalar(window.worldDelta.dot(upVector));
                        moveVector = window.worldDelta.clone().sub(verticalComponent);
                    } else {
                        // CONSTRAINED MOVEMENT: Project delta onto axis
                        const moveAmount = window.worldDelta.dot(window.axisVector.normalize()); // Recalculate here
                        moveVector = window.axisVector.clone().multiplyScalar(moveAmount);
                    }

                    if (snapEnabled) {
                        if (!window.dragSnapMoveAccum) {
                            window.dragSnapMoveAccum = { axis: 0, x: 0, y: 0, z: 0 };
                        }
                        const moveSnap = window.dragSnapMoveAccum;
                        if (window.selectedAxis === 'X' || window.selectedAxis === 'Y' || window.selectedAxis === 'Z') {
                            const axisDir = window.axisVector.clone();
                            if (axisDir.lengthSq() > 1e-8) {
                                axisDir.normalize();
                                const rawAmount = moveVector.dot(axisDir);
                                const snappedAmount = consumeSnapDelta(moveSnap, 'axis', rawAmount, moveSnapStep, moveSnapResponsiveness);
                                if (Math.abs(snappedAmount) > 1e-8) markSnapActionApplied();
                                moveVector = axisDir.multiplyScalar(snappedAmount);
                            } else {
                                moveVector.set(0, 0, 0);
                            }
                        } else if (window.selectedAxis === 'XZ' || window.selectedAxis === 'XY' || window.selectedAxis === 'YZ') {
                            const snappedX = consumeSnapDelta(moveSnap, 'x', moveVector.x, moveSnapStep, moveSnapResponsiveness);
                            const snappedY = consumeSnapDelta(moveSnap, 'y', moveVector.y, moveSnapStep, moveSnapResponsiveness);
                            const snappedZ = consumeSnapDelta(moveSnap, 'z', moveVector.z, moveSnapStep, moveSnapResponsiveness);
                            if (Math.abs(snappedX) > 1e-8 || Math.abs(snappedY) > 1e-8 || Math.abs(snappedZ) > 1e-8) {
                                markSnapActionApplied();
                            }
                            moveVector.set(snappedX, snappedY, snappedZ);
                        } else if (window.selectedAxis === 'XYZ') {
                            const snappedX = consumeSnapDelta(moveSnap, 'x', moveVector.x, moveSnapStep, moveSnapResponsiveness);
                            const snappedY = consumeSnapDelta(moveSnap, 'y', moveVector.y, moveSnapStep, moveSnapResponsiveness);
                            const snappedZ = consumeSnapDelta(moveSnap, 'z', moveVector.z, moveSnapStep, moveSnapResponsiveness);
                            if (Math.abs(snappedX) > 1e-8 || Math.abs(snappedY) > 1e-8 || Math.abs(snappedZ) > 1e-8) {
                                markSnapActionApplied();
                            }
                            moveVector.set(snappedX, snappedY, snappedZ);
                        }
                    }

                    window.activeGizmo.target.position.add(moveVector);

                    const appliedMoveVector = window.activeGizmo.target.position.clone().sub(previousTargetPosition);

                    // Multi-selection Propagator - Translate
                    if (window.activeGizmo.target.name === 'MultiSelectionProxy' && getSelectedObjectUUIDs().length > 1) {
                        const selected = getTransformableSelectedObjects();
                        selected.forEach(go => {
                            if (go.mesh) {
                                // Apply the same final movement (after snapping) to all selected objects
                                go.mesh.position.add(appliedMoveVector);
                            }
                        });
                    }
                }
                else if (window.currentMode === 'scale') {
                    // Capture previous scale to calculate ratio
                    const prevScale = window.activeGizmo.target.scale.clone();

                    // Re-calculate moveAmount for scaling
                    const moveAmount = window.worldDelta.dot(window.axisVector.normalize());

                    if (snapEnabled) {
                        if (!window.dragSnapScaleAccum) {
                            window.dragSnapScaleAccum = { axis: 0, x: 0, y: 0, z: 0, uniform: 0 };
                        }
                        const scaleSnap = window.dragSnapScaleAccum;
                        if (window.selectedAxis === 'XYZ') {
                            // UNIFORM SCALE
                            const uniformAmount = consumeSnapDelta(scaleSnap, 'uniform', moveAmount, scaleSnapStep, scaleSnapResponsiveness);
                            if (Math.abs(uniformAmount) > 1e-8) markSnapActionApplied();
                            window.activeGizmo.target.scale.addScalar(uniformAmount);
                        } else if (window.selectedAxis === 'XZ') {
                            // XZ PLANE SCALE
                            const axisAmount = consumeSnapDelta(scaleSnap, 'axis', moveAmount, scaleSnapStep, scaleSnapResponsiveness);
                            if (Math.abs(axisAmount) > 1e-8) markSnapActionApplied();
                            window.activeGizmo.target.scale.x += axisAmount;
                            window.activeGizmo.target.scale.z += axisAmount;
                        } else if (window.selectedAxis === 'XY') {
                            const axisAmount = consumeSnapDelta(scaleSnap, 'axis', moveAmount, scaleSnapStep, scaleSnapResponsiveness);
                            if (Math.abs(axisAmount) > 1e-8) markSnapActionApplied();
                            window.activeGizmo.target.scale.x += axisAmount;
                            window.activeGizmo.target.scale.y += axisAmount;
                        } else if (window.selectedAxis === 'YZ') {
                            const axisAmount = consumeSnapDelta(scaleSnap, 'axis', moveAmount, scaleSnapStep, scaleSnapResponsiveness);
                            if (Math.abs(axisAmount) > 1e-8) markSnapActionApplied();
                            window.activeGizmo.target.scale.y += axisAmount;
                            window.activeGizmo.target.scale.z += axisAmount;
                        } else if (window.selectedAxis === 'X') {
                            const axisAmount = consumeSnapDelta(scaleSnap, 'axis', moveAmount, scaleSnapStep, scaleSnapResponsiveness);
                            if (Math.abs(axisAmount) > 1e-8) markSnapActionApplied();
                            window.activeGizmo.target.scale.x += axisAmount;
                        } else if (window.selectedAxis === 'Y') {
                            const axisAmount = consumeSnapDelta(scaleSnap, 'axis', moveAmount, scaleSnapStep, scaleSnapResponsiveness);
                            if (Math.abs(axisAmount) > 1e-8) markSnapActionApplied();
                            window.activeGizmo.target.scale.y += axisAmount;
                        } else if (window.selectedAxis === 'Z') {
                            const axisAmount = consumeSnapDelta(scaleSnap, 'axis', moveAmount, scaleSnapStep, scaleSnapResponsiveness);
                            if (Math.abs(axisAmount) > 1e-8) markSnapActionApplied();
                            window.activeGizmo.target.scale.z += axisAmount;
                        }
                    } else {
                        if (window.selectedAxis === 'XYZ') {
                            // UNIFORM SCALE
                            // Use X movement or dot product for amount
                            const uniformAmount = moveAmount; // Already calculated from dot product
                            window.activeGizmo.target.scale.addScalar(uniformAmount);
                        } else if (window.selectedAxis === 'XZ') {
                            // XZ PLANE SCALE
                            window.activeGizmo.target.scale.x += moveAmount;
                            window.activeGizmo.target.scale.z += moveAmount;
                        } else if (window.selectedAxis === 'XY') {
                            window.activeGizmo.target.scale.x += moveAmount;
                            window.activeGizmo.target.scale.y += moveAmount;
                        } else if (window.selectedAxis === 'YZ') {
                            window.activeGizmo.target.scale.y += moveAmount;
                            window.activeGizmo.target.scale.z += moveAmount;
                        } else {
                            if (window.selectedAxis === 'X') window.activeGizmo.target.scale.x += moveAmount;
                            if (window.selectedAxis === 'Y') window.activeGizmo.target.scale.y += moveAmount;
                            if (window.selectedAxis === 'Z') window.activeGizmo.target.scale.z += moveAmount;
                        }
                    }

                    // Multi-selection Propagator - Scale
                    if (window.activeGizmo.target.name === 'MultiSelectionProxy' && getSelectedObjectUUIDs().length > 1) {
                        const selected = getTransformableSelectedObjects();
                        const pivot = window.activeGizmo.target.position;
                        const scaleIndividually = !!window.isLocal;

                        // Calculate ratios (avoid div by zero, default to 1)
                        const rx = (prevScale.x === 0) ? 1 : (window.activeGizmo.target.scale.x / prevScale.x);
                        const ry = (prevScale.y === 0) ? 1 : (window.activeGizmo.target.scale.y / prevScale.y);
                        const rz = (prevScale.z === 0) ? 1 : (window.activeGizmo.target.scale.z / prevScale.z);

                        selected.forEach(go => {
                            // IGNORE NON-SCALABLE OBJECTS
                            if (go.type === 'Camera' || go.type === 'GlobalLight' || go.type === 'DirectionalLight') return;

                            // 1. Scale Dimensions
                            go.mesh.scale.x *= rx;
                            go.mesh.scale.y *= ry;
                            go.mesh.scale.z *= rz;

                            // Local multi-scale: each object scales around its own origin.
                            if (scaleIndividually) return;

                            // 2. Repo offset from pivot
                            const worldPos = new THREE.Vector3();
                            go.mesh.getWorldPosition(worldPos);
                            const relative = worldPos.sub(pivot);

                            relative.x *= rx;
                            relative.y *= ry;
                            relative.z *= rz;

                            const newWorldPos = pivot.clone().add(relative);
                            if (go.mesh.parent) {
                                go.mesh.parent.worldToLocal(newWorldPos);
                            }
                            go.mesh.position.copy(newWorldPos);
                        });
                    }
                }

                window.activeGizmo.updatePosition(window.isLocal);
                if (modalTransformState.active) {
                    updateModalAxisGuide();
                }

                // Sync physics while dragging so debug wireframes follow instantly
                if (window.activeGizmo.target.name === 'MultiSelectionProxy' && getSelectedObjectUUIDs().length > 1) {
                    getTransformableSelectedObjects().forEach(go => {
                        if (go.syncPhysicsToMesh) go.syncPhysicsToMesh();
                    });
                } else if (window.activeGizmo.target.userData && window.activeGizmo.target.userData.gameObject) {
                    const go = window.activeGizmo.target.userData.gameObject;
                    if (go.syncPhysicsToMesh) go.syncPhysicsToMesh();
                }
            }

            // Update Inspector values in real-time (efficient, no DOM recreation)
            if (window.updateInspectorValues) window.updateInspectorValues();
        });

        window.addEventListener('mouseup', (e) => {
            // Reset Highlight on mouse up (just in case)
            if (window.activeGizmo) setGizmoHighlight(window.activeGizmo, null);

            if (e && e.button === 2) {
                maybeOpenViewportObjectContextMenu(e);
                return;
            }

            if (usesStandardTransformControls()) return;

            // Don't interfere with input/button/select elements
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'BUTTON' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') {
                return;
            }

            // End Dragging
            if (window.isDragging && window.activeGizmo && window.activeGizmo.target) {
                if (modalTransformState.active) {
                    confirmModalTransform();
                } else {
                    finishActiveDrag(true);
                }
            } else {
                window.selectedAxis = null;
                window.isDragging = false;
            }
        });

        window.addEventListener('blur', () => {
            clearRightClickContextTracking();
            if (modalTransformState.active) {
                cancelModalTransform();
            }
        });

    const controller = {
        captureTransform,
        setGizmoHighlight,
        startModalTransform: (mode, triggerEvent = null) => startModalTransform(mode, triggerEvent),
        confirmModalTransform: () => confirmModalTransform(),
        cancelModalTransform: () => cancelModalTransform(),
        setModalAxis: (axisToken) => setModalAxis(axisToken),
        setModalAxisConstraint: (axisToken) => setModalAxisConstraint(axisToken),
        setModalAxisExclusion: (axisToken) => setModalAxisExclusion(axisToken),
        openViewportContextMenuFromKeyboard: (triggerEvent = null) => openViewportContextMenuFromKeyboard(triggerEvent),
        isModalTransformActive: () => modalTransformState.active === true,
        installGlobals() {
            windowRef.captureTransform = captureTransform;
            windowRef.startViewportModalTransform = (mode, triggerEvent = null) => startModalTransform(mode, triggerEvent);
            windowRef.confirmViewportModalTransform = () => confirmModalTransform();
            windowRef.cancelViewportModalTransform = () => cancelModalTransform();
            windowRef.setViewportModalTransformAxisRaw = (axisToken) => setModalAxis(axisToken);
            windowRef.setViewportModalTransformAxis = (axisToken) => setModalAxisConstraint(axisToken);
            windowRef.setViewportModalTransformAxisExclusion = (axisToken) => setModalAxisExclusion(axisToken);
            windowRef.openViewportObjectContextMenuFromKey = (triggerEvent = null) => openViewportContextMenuFromKeyboard(triggerEvent);
            windowRef.isViewportModalTransformActive = () => modalTransformState.active === true;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__viewportInteractionController = controller;
    setEditorContextValue('viewportInteractionController', controller);
    return controller;
}
