import { setEditorContextValue } from '../app/EditorContext.js?v=1';

import {
    findBoneShapeChild,
    isBoneRelationshipSpatiallyConnected,
    isEditorBoneHidden
} from '../selection/SelectionController.js?v=26';
import {
    viewportMarqueeIntersectsMesh,
    viewportMarqueeIntersectingLineSegmentIndices
} from './ViewportBoneMarqueeHitTest.js?v=1';
import { notifyDirectTransformCommit } from '../animation/DirectTransformCommit.js?v=1';

const EDITOR_BONE_SHAPE_PICK_WIDTH_SCALE = 1.08;
const EDITOR_BONE_SHAPE_PICK_LENGTH_SCALE = 1.2;
const VIEWPORT_MARQUEE_START_DISTANCE_PX = 5;
const VIEWPORT_MARQUEE_BONE_PADDING_PX = 6;
const VIEWPORT_TRANSFORM_PRECISION_FACTOR = 0.1;
// Dynamic R,R trackball sensitivity. Increase/decrease this value to tune it.
const TRACKBALL_ROTATION_RADIANS_PER_PIXEL = 0.006;

export function collectBoneDescendantSelectionUUIDs(ownerUuid, rootBone, hiddenBoneNames = []) {
    if (typeof ownerUuid !== 'string' || !ownerUuid || !rootBone) return [];
    const result = [];
    const seenNodes = new Set();
    const seenUUIDs = new Set();
    const hidden = new Set(Array.isArray(hiddenBoneNames) ? hiddenBoneNames : []);
    const pending = [rootBone];
    while (pending.length > 0) {
        const node = pending.shift();
        if (!node || seenNodes.has(node)) continue;
        seenNodes.add(node);
        if (node.isBone === true && typeof node.name === 'string' && node.name && !hidden.has(node.name)) {
            const uuid = `${ownerUuid}_node_${node.name}`;
            if (!seenUUIDs.has(uuid)) {
                seenUUIDs.add(uuid);
                result.push(uuid);
            }
        }
        if (Array.isArray(node.children)) pending.push(...node.children);
    }
    return result;
}

export function getViewportOrbitPointerAngle(clientX, clientY, pivotClientX, pivotClientY) {
    return Math.atan2(Number(clientY) - Number(pivotClientY), Number(clientX) - Number(pivotClientX));
}

export function computeViewportOrbitAngleDelta(previousAngle, currentAngle) {
    let delta = Number(currentAngle) - Number(previousAngle);
    if (delta > Math.PI) delta -= Math.PI * 2;
    if (delta < -Math.PI) delta += Math.PI * 2;
    return delta;
}

export function orientViewportAxisToTargetWorld(direction, target, QuaternionClass) {
    if (!direction || typeof direction.applyQuaternion !== 'function' || !target) return direction;

    if (typeof target.updateWorldMatrix === 'function') {
        target.updateWorldMatrix(true, false);
    } else if (typeof target.updateMatrixWorld === 'function') {
        target.updateMatrixWorld(true);
    }

    if (typeof target.getWorldQuaternion === 'function' && typeof QuaternionClass === 'function') {
        const worldQuaternion = target.getWorldQuaternion(new QuaternionClass());
        if (worldQuaternion) return direction.applyQuaternion(worldQuaternion);
    }

    if (target.quaternion) direction.applyQuaternion(target.quaternion);
    return direction;
}

export function getBoneRollWorldDirection(bone, shapeChild, Vector3Class) {
    if (!bone?.isBone
        || !shapeChild
        || typeof Vector3Class !== 'function'
        || typeof bone.getWorldPosition !== 'function'
        || typeof shapeChild.getWorldPosition !== 'function') return null;

    if (typeof bone.updateWorldMatrix === 'function') bone.updateWorldMatrix(true, false);
    if (typeof shapeChild.updateWorldMatrix === 'function') shapeChild.updateWorldMatrix(true, false);
    const start = bone.getWorldPosition(new Vector3Class());
    const end = shapeChild.getWorldPosition(new Vector3Class());
    const direction = end.sub(start);
    if (direction.lengthSq() < 1e-8) return null;
    return direction.normalize();
}

export function normalizeViewportMarqueeRect(startX, startY, endX, endY) {
    const left = Math.min(Number(startX) || 0, Number(endX) || 0);
    const top = Math.min(Number(startY) || 0, Number(endY) || 0);
    const right = Math.max(Number(startX) || 0, Number(endX) || 0);
    const bottom = Math.max(Number(startY) || 0, Number(endY) || 0);
    return { left, top, right, bottom, width: right - left, height: bottom - top };
}

export function viewportMarqueeRectsOverlap(a, b, padding = 0) {
    if (!a || !b) return false;
    const margin = Math.max(0, Number(padding) || 0);
    return a.left <= b.right + margin
        && a.right >= b.left - margin
        && a.top <= b.bottom + margin
        && a.bottom >= b.top - margin;
}

function lineSegmentsIntersect2D(a, b, c, d) {
    const cross = (p, q, r) => ((q.x - p.x) * (r.y - p.y)) - ((q.y - p.y) * (r.x - p.x));
    const onSegment = (p, q, r) => q.x >= Math.min(p.x, r.x) && q.x <= Math.max(p.x, r.x)
        && q.y >= Math.min(p.y, r.y) && q.y <= Math.max(p.y, r.y);
    const abC = cross(a, b, c);
    const abD = cross(a, b, d);
    const cdA = cross(c, d, a);
    const cdB = cross(c, d, b);
    if (Math.sign(abC) !== Math.sign(abD) && Math.sign(cdA) !== Math.sign(cdB)) return true;
    if (Math.abs(abC) < 1e-8 && onSegment(a, c, b)) return true;
    if (Math.abs(abD) < 1e-8 && onSegment(a, d, b)) return true;
    if (Math.abs(cdA) < 1e-8 && onSegment(c, a, d)) return true;
    if (Math.abs(cdB) < 1e-8 && onSegment(c, b, d)) return true;
    return false;
}

export function viewportMarqueeIntersectsSegment(rect, start, end, padding = 0) {
    if (!rect || !start || !end) return false;
    const margin = Math.max(0, Number(padding) || 0);
    const expanded = {
        left: rect.left - margin,
        right: rect.right + margin,
        top: rect.top - margin,
        bottom: rect.bottom + margin
    };
    const contains = (point) => point.x >= expanded.left && point.x <= expanded.right
        && point.y >= expanded.top && point.y <= expanded.bottom;
    if (contains(start) || contains(end)) return true;

    const topLeft = { x: expanded.left, y: expanded.top };
    const topRight = { x: expanded.right, y: expanded.top };
    const bottomRight = { x: expanded.right, y: expanded.bottom };
    const bottomLeft = { x: expanded.left, y: expanded.bottom };
    return lineSegmentsIntersect2D(start, end, topLeft, topRight)
        || lineSegmentsIntersect2D(start, end, topRight, bottomRight)
        || lineSegmentsIntersect2D(start, end, bottomRight, bottomLeft)
        || lineSegmentsIntersect2D(start, end, bottomLeft, topLeft);
}

export function viewportCircleIntersectsSegment(center, radius, start, end, padding = 0) {
    if (!center || !start || !end) return false;
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const lengthSquared = dx * dx + dy * dy;
    const projection = lengthSquared > 0
        ? Math.max(0, Math.min(1, ((center.x - start.x) * dx + (center.y - start.y) * dy) / lengthSquared))
        : 0;
    const closestX = start.x + projection * dx;
    const closestY = start.y + projection * dy;
    const reach = Math.max(0, Number(radius) || 0) + Math.max(0, Number(padding) || 0);
    return (center.x - closestX) ** 2 + (center.y - closestY) ** 2 <= reach ** 2;
}

export function viewportCircleIntersectsRect(center, radius, rect) {
    if (!center || !rect) return false;
    const closestX = Math.max(rect.left, Math.min(rect.right, center.x));
    const closestY = Math.max(rect.top, Math.min(rect.bottom, center.y));
    return (center.x - closestX) ** 2 + (center.y - closestY) ** 2 <= radius ** 2;
}

export function isBoneCirclePaintButtonHeld(button, buttons) {
    const mask = button === 0 ? 1 : button === 1 ? 4 : 0;
    return mask !== 0 && (Number(buttons) & mask) !== 0;
}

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

export function prioritizeViewportIKHandle(bone, ikHandle) {
    return ikHandle || bone || null;
}

export function collectMatchingEditorIKHandleUUIDs(handles, clickedHandle, existingUUIDs = [], additive = false) {
    const type = String(clickedHandle?.editorIKHandleType || '');
    const owner = clickedHandle?.parent || null;
    const clickedUUID = String(clickedHandle?.uuid || '');
    if (!type || !owner || !clickedUUID) return [];

    const matchingUUIDs = (Array.isArray(handles) ? handles : [])
        .filter((handle) => handle?.isEditorIKHandle === true
            && handle.parent === owner
            && handle.editorIKHandleType === type
            && typeof handle.uuid === 'string'
            && handle.uuid)
        .map((handle) => handle.uuid);
    const orderedMatches = [
        ...matchingUUIDs.filter((uuid) => uuid !== clickedUUID),
        clickedUUID
    ];
    const matchSet = new Set(orderedMatches);
    const existing = additive
        ? (Array.isArray(existingUUIDs) ? existingUUIDs : []).filter((uuid) => !matchSet.has(uuid))
        : [];
    return [...existing, ...orderedMatches];
}

export function getViewportBoxBoneOwners(gameObjects, selectedObjects) {
    const owners = new Map();
    (Array.isArray(gameObjects) ? gameObjects : []).forEach((owner) => {
        if (owner?.editorShowBones === true && owner?.mesh?.traverse
            && !owner.editorUnpickable && owner._editorViewportSuppressed !== true) {
            owners.set(owner.uuid, owner);
        }
    });
    (Array.isArray(selectedObjects) ? selectedObjects : []).forEach((object) => {
        const owner = object?.isVirtual === true && object.type === 'Bone' ? object.parent : null;
        if (owner?.mesh?.traverse && !owner.editorUnpickable && owner._editorViewportSuppressed !== true) {
            owners.set(owner.uuid, owner);
        }
    });
    return [...owners.values()];
}

export function getViewportBoxInitialBoneUUIDs(selectedObjects, owners) {
    const ownerSet = new Set(owners);
    return (Array.isArray(selectedObjects) ? selectedObjects : [])
        .filter((object) => object?.isVirtual === true && object.type === 'Bone'
            && ownerSet.has(object.parent))
        .map((object) => object.uuid)
        .filter((uuid) => typeof uuid === 'string' && uuid.length > 0);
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
    const getViewportCamera = () => window.engineRef?.getEditorViewportCamera?.() || window.engineRef?.camera;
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
        hitTarget: null
    };
    const marqueeSelectionState = {
        pending: false,
        active: false,
        startX: 0,
        startY: 0,
        endX: 0,
        endY: 0,
        initialSelection: [],
        boneOwner: null,
        boneOwners: [],
        additive: false,
        subtractive: false,
        boxSelect: false,
        armed: false,
        button: -1,
        spaceHeld: false,
        lastX: 0,
        lastY: 0,
        cursorHost: null,
        previousCursor: '',
        selectOnQuickClick: false,
        overlay: null
    };
    const boneCircleSelectState = {
        active: false,
        owner: null,
        radius: 72,
        x: 0,
        y: 0,
        button: -1,
        overlay: null,
        exitingRightClick: false
    };
    const MODAL_DEFAULT_AXIS_BY_MODE = Object.freeze({
        translate: 'XYZ',
        // Free rotation follows the cursor's orbit around the projected pivot.
        // Its axis is always perpendicular to the current viewport.
        rotate: 'ROTATE_CENTER',
        scale: 'XYZ'
    });
    const modalTransformState = {
        active: false,
        mode: null,
        axis: null,
        axisSpace: 'global',
        numericText: '',
        numericStartEntries: [],
        numericStartProxy: null,
        lastViewportPointerEvent: null,
        translatePointer: null,
        axisGuide: null,
        axisGuideSecondary: null,
        gizmosHidden: false
    };
    const centerRotateState = {
        active: false,
        startClientX: 0,
        startClientY: 0,
        hasPointerAngle: false,
        lastPointerAngle: 0,
        accumulatedAngle: 0,
        pivotWorld: new THREE.Vector3(),
        entries: []
    };
    const trackballRotateState = {
        active: false,
        startClientX: 0,
        startClientY: 0,
        pivotWorld: new THREE.Vector3(),
        cameraRightWorld: new THREE.Vector3(1, 0, 0),
        cameraUpWorld: new THREE.Vector3(0, 1, 0),
        entries: []
    };
    const priorityBonePointerState = {
        active: false,
        clientX: 0,
        clientY: 0,
        timeStamp: 0
    };
    const priorityBoneClickState = {
        uuid: '',
        clientX: 0,
        clientY: 0,
        timeStamp: -Infinity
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
            return !!window.isSnapEnabled || !!(event && event.ctrlKey);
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
            rightClickContextState.hitTarget = null;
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
            rightClickContextState.hitTarget = null;
        }

        function getActiveBoneOwner() {
            const selected = getSelectedObjects();
            for (let index = selected.length - 1; index >= 0; index -= 1) {
                const object = selected[index];
                if (object?.isVirtual === true
                    && (object.type === 'Bone' || object.isEditorIKHandle === true)
                    && object.parent?.mesh) {
                    return object.parent;
                }
            }
            return null;
        }

        function clampPointToViewport(clientX, clientY) {
            const host = getViewportHostElement();
            if (!host || typeof host.getBoundingClientRect !== 'function') {
                return { x: Number(clientX) || 0, y: Number(clientY) || 0 };
            }
            const rect = host.getBoundingClientRect();
            return {
                x: Math.max(rect.left, Math.min(rect.right, Number(clientX) || 0)),
                y: Math.max(rect.top, Math.min(rect.bottom, Number(clientY) || 0))
            };
        }

        function createMarqueeOverlay() {
            if (marqueeSelectionState.overlay || !document.body || typeof document.createElement !== 'function') return;
            const overlay = document.createElement('div');
            overlay.dataset.editorViewportMarquee = 'true';
            overlay.style.cssText = [
                'position:fixed',
                'pointer-events:none',
                'z-index:2147483000',
                marqueeSelectionState.boxSelect
                    ? 'border:1px dashed rgba(255,255,255,.95)'
                    : 'border:1px solid rgba(92,174,255,.95)',
                marqueeSelectionState.boxSelect
                    ? 'background:rgba(255,255,255,.07)'
                    : 'background:rgba(52,132,219,.16)',
                'box-shadow:0 0 0 1px rgba(0,0,0,.35)',
                'box-sizing:border-box'
            ].join(';');
            document.body.appendChild(overlay);
            marqueeSelectionState.overlay = overlay;
        }

        function updateMarqueeOverlay() {
            const overlay = marqueeSelectionState.overlay;
            if (!overlay) return;
            const rect = normalizeViewportMarqueeRect(
                marqueeSelectionState.startX,
                marqueeSelectionState.startY,
                marqueeSelectionState.endX,
                marqueeSelectionState.endY
            );
            overlay.style.left = `${rect.left}px`;
            overlay.style.top = `${rect.top}px`;
            overlay.style.width = `${Math.max(1, rect.width)}px`;
            overlay.style.height = `${Math.max(1, rect.height)}px`;
        }

        function removeMarqueeOverlay() {
            if (marqueeSelectionState.overlay?.parentNode) {
                marqueeSelectionState.overlay.parentNode.removeChild(marqueeSelectionState.overlay);
            }
            marqueeSelectionState.overlay = null;
        }

        function resetMarqueeSelectionState() {
            removeMarqueeOverlay();
            if (marqueeSelectionState.cursorHost) {
                marqueeSelectionState.cursorHost.style.cursor = marqueeSelectionState.previousCursor;
            }
            marqueeSelectionState.pending = false;
            marqueeSelectionState.active = false;
            marqueeSelectionState.armed = false;
            marqueeSelectionState.boxSelect = false;
            marqueeSelectionState.subtractive = false;
            marqueeSelectionState.button = -1;
            marqueeSelectionState.spaceHeld = false;
            marqueeSelectionState.cursorHost = null;
            marqueeSelectionState.previousCursor = '';
            marqueeSelectionState.initialSelection = [];
            marqueeSelectionState.boneOwner = null;
            marqueeSelectionState.boneOwners = [];
            marqueeSelectionState.additive = false;
            marqueeSelectionState.selectOnQuickClick = false;
        }

        function startBoxSelect() {
            if (modalTransformState.active || window.engineRef?.isPlaying === true
                || window.__terrainViewportEditingController?.isSculptModeActive?.() === true) return false;
            resetMarqueeSelectionState();
            const host = getViewportHostElement();
            if (!host) return false;
            marqueeSelectionState.armed = true;
            marqueeSelectionState.cursorHost = host;
            marqueeSelectionState.previousCursor = host.style.cursor;
            host.style.cursor = 'crosshair';
            return true;
        }

        function beginMarqueeSelection(event, boxSelect = false) {
            const point = clampPointToViewport(event?.clientX, event?.clientY);
            const selectedObjects = getSelectedObjects();
            const boneOwner = getActiveBoneOwner();
            const boneOwners = boxSelect
                ? getViewportBoxBoneOwners(window.engineRef?.gameObjects, selectedObjects)
                : [];
            marqueeSelectionState.pending = true;
            marqueeSelectionState.active = false;
            marqueeSelectionState.startX = point.x;
            marqueeSelectionState.startY = point.y;
            marqueeSelectionState.endX = point.x;
            marqueeSelectionState.endY = point.y;
            marqueeSelectionState.initialSelection = boxSelect
                ? getViewportBoxInitialBoneUUIDs(selectedObjects, boneOwners)
                : selectedObjects
                    .filter((object) => boneOwner
                        ? object?.isVirtual === true
                            && (object.type === 'Bone' || object.isEditorIKHandle === true)
                            && object.parent === boneOwner
                        : object?.isVirtual !== true)
                    .map((object) => object.uuid)
                    .filter((uuid) => typeof uuid === 'string' && uuid.length > 0);
            marqueeSelectionState.boneOwner = boneOwner;
            marqueeSelectionState.boneOwners = boneOwners;
            marqueeSelectionState.boxSelect = boxSelect;
            marqueeSelectionState.button = event?.button ?? 0;
            marqueeSelectionState.subtractive = boxSelect && (event?.shiftKey === true || event?.button === 1);
            marqueeSelectionState.additive = boxSelect || !!event?.shiftKey;
            marqueeSelectionState.selectOnQuickClick = !boxSelect && isViewportActionTriggered(event, 'select_object', 'press');
            marqueeSelectionState.lastX = point.x;
            marqueeSelectionState.lastY = point.y;
            if (boxSelect) {
                marqueeSelectionState.active = true;
                createMarqueeOverlay();
                updateMarqueeOverlay();
            }
        }

        function updateMarqueeSelection(event) {
            if (!marqueeSelectionState.pending) return false;
            const point = clampPointToViewport(event?.clientX, event?.clientY);
            if (marqueeSelectionState.boxSelect && marqueeSelectionState.spaceHeld) {
                const dx = point.x - marqueeSelectionState.lastX;
                const dy = point.y - marqueeSelectionState.lastY;
                marqueeSelectionState.startX += dx;
                marqueeSelectionState.startY += dy;
                marqueeSelectionState.endX += dx;
                marqueeSelectionState.endY += dy;
            } else {
                marqueeSelectionState.endX = point.x;
                marqueeSelectionState.endY = point.y;
            }
            marqueeSelectionState.lastX = point.x;
            marqueeSelectionState.lastY = point.y;
            const deltaX = point.x - marqueeSelectionState.startX;
            const deltaY = point.y - marqueeSelectionState.startY;
            if (!marqueeSelectionState.active
                && (deltaX * deltaX) + (deltaY * deltaY) >= VIEWPORT_MARQUEE_START_DISTANCE_PX * VIEWPORT_MARQUEE_START_DISTANCE_PX) {
                marqueeSelectionState.active = true;
                createMarqueeOverlay();
            }
            if (marqueeSelectionState.active) {
                updateMarqueeOverlay();
                event?.preventDefault?.();
            }
            return true;
        }

        function projectWorldPointToViewport(point, camera, viewportRect) {
            if (!point || !camera || !viewportRect || typeof point.clone !== 'function') return null;
            const projected = point.clone();
            if (typeof projected.project !== 'function') return null;
            projected.project(camera);
            if (![projected.x, projected.y, projected.z].every(Number.isFinite)) return null;
            if (projected.z < -1 || projected.z > 1) return null;
            return {
                x: viewportRect.left + ((projected.x + 1) * 0.5 * viewportRect.width),
                y: viewportRect.top + ((1 - projected.y) * 0.5 * viewportRect.height)
            };
        }

        function getProjectedObjectBounds(object3D, camera, viewportRect) {
            if (!object3D || typeof THREE.Box3 !== 'function') return null;
            object3D.updateWorldMatrix?.(true, true);
            object3D.updateMatrixWorld?.(true);
            const box = new THREE.Box3().setFromObject(object3D);
            const points = [];
            if (!box.isEmpty()) {
                for (const x of [box.min.x, box.max.x]) {
                    for (const y of [box.min.y, box.max.y]) {
                        for (const z of [box.min.z, box.max.z]) {
                            const projected = projectWorldPointToViewport(new THREE.Vector3(x, y, z), camera, viewportRect);
                            if (projected) points.push(projected);
                        }
                    }
                }
            }
            if (points.length === 0 && typeof object3D.getWorldPosition === 'function') {
                const projected = projectWorldPointToViewport(object3D.getWorldPosition(new THREE.Vector3()), camera, viewportRect);
                if (projected) points.push(projected);
            }
            if (points.length === 0) return null;
            return points.reduce((bounds, point) => ({
                left: Math.min(bounds.left, point.x),
                right: Math.max(bounds.right, point.x),
                top: Math.min(bounds.top, point.y),
                bottom: Math.max(bounds.bottom, point.y)
            }), { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity });
        }

        function getBoneMarqueeWorldSegment(bone) {
            if (!bone || typeof bone.getWorldPosition !== 'function') return null;
            bone.updateWorldMatrix?.(true, false);
            const start = bone.getWorldPosition(new THREE.Vector3());
            const bestChild = findBoneShapeChild(bone);
            if (bestChild && typeof bestChild.getWorldPosition === 'function') {
                return { start, end: bestChild.getWorldPosition(new THREE.Vector3()) };
            }

            const parent = bone.parent;
            if (!isBoneRelationshipSpatiallyConnected(parent, bone) || typeof bone.localToWorld !== 'function') {
                return { start, end: start.clone() };
            }
            const parentPosition = parent.getWorldPosition(new THREE.Vector3());
            let localLength = start.distanceTo(parentPosition);
            if (typeof bone.getWorldScale === 'function') {
                const worldScale = bone.getWorldScale(new THREE.Vector3());
                const axisScale = Math.abs(Number(worldScale?.y));
                if (Number.isFinite(axisScale) && axisScale > 1e-6) localLength /= axisScale;
            }
            return { start, end: bone.localToWorld(new THREE.Vector3(0, localLength, 0)) };
        }

        function getBoneShapesForMarquee(owner) {
            const helpers = typeof window.getEditorBoneHelpers === 'function' ? window.getEditorBoneHelpers() : [];
            const shapes = new Map();
            (Array.isArray(helpers) ? helpers : []).forEach((helper) => {
                if (helper?.userData?.editorBoneOwner !== owner
                    || !helper?.userData?.editorBone
                    || !helper?.userData?.editorBoneShape) return;
                shapes.set(helper.userData.editorBone, helper);
            });
            return shapes;
        }

        function collectMarqueeBoneUUIDs(owner, selectionRect, camera, viewportRect, options = {}) {
            if (!owner?.mesh || typeof owner.mesh.traverse !== 'function') return [];
            const result = [];
            const precise = options.precise === true;
            const shapesByBone = getBoneShapesForMarquee(owner);
            owner.mesh.updateMatrixWorld?.(true);
            owner.mesh.traverse((bone) => {
                if (bone?.isBone !== true || !bone.name || isEditorBoneHidden(owner, bone)) return;
                const shape = shapesByBone.get(bone) || null;
                if (shape) {
                    shape.userData?.updateEditorBoneShape?.();
                    const hit = precise
                        ? viewportMarqueeIntersectsMesh(selectionRect, shape, camera, viewportRect, THREE)
                        : viewportMarqueeRectsOverlap(
                            selectionRect, getProjectedObjectBounds(shape, camera, viewportRect),
                            VIEWPORT_MARQUEE_BONE_PADDING_PX
                        );
                    if (hit) {
                        result.push(`${owner.uuid}_node_${bone.name}`);
                    }
                    return;
                }

                if (precise) return;

                const segment = getBoneMarqueeWorldSegment(bone);
                if (!segment) return;
                const start = projectWorldPointToViewport(segment.start, camera, viewportRect);
                const end = projectWorldPointToViewport(segment.end, camera, viewportRect);
                if (start && end && viewportMarqueeIntersectsSegment(selectionRect, start, end, VIEWPORT_MARQUEE_BONE_PADDING_PX)) {
                    result.push(`${owner.uuid}_node_${bone.name}`);
                }
            });
            if (precise) {
                const helpers = typeof window.getEditorBoneHelpers === 'function' ? window.getEditorBoneHelpers() : [];
                (Array.isArray(helpers) ? helpers : []).forEach((helper) => {
                    if (helper?.userData?.editorBoneOwner !== owner
                        || !Array.isArray(helper.userData.editorBoneSegments)) return;
                    helper.userData.updateEditorBoneRelationship?.();
                    helper.userData.updateEditorBoneTerminal?.();
                    helper.updateMatrixWorld?.(true);
                    viewportMarqueeIntersectingLineSegmentIndices(selectionRect, helper, camera, viewportRect, THREE)
                        .forEach((segmentIndex) => {
                            const bone = helper.userData.editorBoneSegments[segmentIndex]?.parent;
                            if (bone?.name && !isEditorBoneHidden(owner, bone)) {
                                result.push(`${owner.uuid}_node_${bone.name}`);
                            }
                        });
                });
            }
            const ikHandles = options.includeIKHandles !== false && typeof window.getEditorIKSelectionObjectsForOwner === 'function'
                ? window.getEditorIKSelectionObjectsForOwner(owner)
                : [];
            (Array.isArray(ikHandles) ? ikHandles : []).forEach((handle) => {
                const bounds = getProjectedObjectBounds(handle?.mesh, camera, viewportRect);
                if (bounds && viewportMarqueeRectsOverlap(selectionRect, bounds, VIEWPORT_MARQUEE_BONE_PADDING_PX)) {
                    result.push(handle.uuid);
                }
            });
            return [...new Set(result)];
        }

        function collectCircleBoneUUIDs(owner, center, radius, camera, viewportRect) {
            if (!owner?.mesh || typeof owner.mesh.traverse !== 'function') return [];
            const result = [];
            const shapesByBone = getBoneShapesForMarquee(owner);
            owner.mesh.updateMatrixWorld?.(true);
            owner.mesh.traverse((bone) => {
                if (bone?.isBone !== true || !bone.name || isEditorBoneHidden(owner, bone)) return;
                const shape = shapesByBone.get(bone) || null;
                if (shape) {
                    shape.userData?.updateEditorBoneShape?.();
                    const bounds = getProjectedObjectBounds(shape, camera, viewportRect);
                    if (bounds && viewportCircleIntersectsRect(center, radius, bounds)) {
                        result.push(`${owner.uuid}_node_${bone.name}`);
                    }
                    return;
                }
                const segment = getBoneMarqueeWorldSegment(bone);
                if (!segment) return;
                const start = projectWorldPointToViewport(segment.start, camera, viewportRect);
                const end = projectWorldPointToViewport(segment.end, camera, viewportRect);
                if (start && end && viewportCircleIntersectsSegment(center, radius, start, end, VIEWPORT_MARQUEE_BONE_PADDING_PX)) {
                    result.push(`${owner.uuid}_node_${bone.name}`);
                }
            });
            return result;
        }

        function updateBoneCircleOverlay() {
            const state = boneCircleSelectState;
            if (!state.overlay) return;
            const diameter = state.radius * 2;
            state.overlay.style.left = `${state.x - state.radius}px`;
            state.overlay.style.top = `${state.y - state.radius}px`;
            state.overlay.style.width = `${diameter}px`;
            state.overlay.style.height = `${diameter}px`;
        }

        function stopBoneCircleSelect() {
            const state = boneCircleSelectState;
            state.active = false;
            state.owner = null;
            state.button = -1;
            state.overlay?.remove();
            state.overlay = null;
        }

        function startBoneCircleSelect() {
            const owner = getActiveBoneOwner();
            const pointer = modalTransformState.lastViewportPointerEvent;
            if (!owner || !pointer || !isEventInsideViewport(pointer) || modalTransformState.active) return false;
            resetMarqueeSelectionState();
            const state = boneCircleSelectState;
            state.active = true;
            state.owner = owner;
            state.button = -1;
            state.x = pointer.clientX;
            state.y = pointer.clientY;
            const overlay = document.createElement('div');
            overlay.dataset.editorBoneCircleSelect = 'true';
            overlay.style.cssText = [
                'position:fixed', 'pointer-events:none', 'z-index:2147483000',
                'border:1px dashed #fff', 'border-radius:50%', 'box-sizing:border-box',
                'box-shadow:0 0 0 1px rgba(0,0,0,.8),inset 0 0 0 1px rgba(0,0,0,.65)'
            ].join(';');
            document.body.appendChild(overlay);
            state.overlay = overlay;
            updateBoneCircleOverlay();
            return true;
        }

        function paintBoneCircleSelection(event) {
            const state = boneCircleSelectState;
            if (!isBoneCirclePaintButtonHeld(state.button, event?.buttons)) return;
            const host = getViewportHostElement();
            const camera = getViewportCamera();
            const viewportRect = host?.getBoundingClientRect?.();
            if (!state.active || !state.owner || !camera || !viewportRect || state.button < 0) return;
            const matches = collectCircleBoneUUIDs(state.owner, { x: state.x, y: state.y }, state.radius, camera, viewportRect);
            if (matches.length === 0) return;
            const selected = getSelectedObjectUUIDs();
            const matchSet = new Set(matches);
            const next = state.button === 0
                ? [...new Set([...selected, ...matches])]
                : selected.filter((uuid) => !matchSet.has(uuid));
            if (next.length === selected.length && next.every((uuid, index) => uuid === selected[index])) return;
            if (typeof window.selectGameObjects === 'function') window.selectGameObjects(next, true);
            else if (typeof window.applySelectionState === 'function') window.applySelectionState(next);
        }

        function collectMarqueeGameObjectUUIDs(selectionRect, camera, viewportRect) {
            const engine = window.engineRef;
            if (!Array.isArray(engine?.gameObjects)) return [];
            return engine.gameObjects
                .filter((gameObject) => gameObject?.mesh
                    && !gameObject.editorUnpickable
                    && gameObject._editorViewportSuppressed !== true)
                .filter((gameObject) => {
                    const bounds = getProjectedObjectBounds(gameObject.mesh, camera, viewportRect);
                    return bounds && viewportMarqueeRectsOverlap(selectionRect, bounds);
                })
                .map((gameObject) => gameObject.uuid);
        }

        function finishMarqueeSelection(event) {
            if (!marqueeSelectionState.pending) return false;
            if (!marqueeSelectionState.active) {
                const selectOnQuickClick = marqueeSelectionState.selectOnQuickClick;
                const additive = marqueeSelectionState.additive;
                resetMarqueeSelectionState();
                if (selectOnQuickClick) {
                    const foundObject = raycastViewportSelectable(event);
                    if (foundObject && typeof window.selectGameObject === 'function') {
                        window.selectGameObject(foundObject.uuid, additive);
                    } else if (!additive) {
                        clearObjectAndAssetSelection(true);
                    }
                    event?.preventDefault?.();
                    event?.stopPropagation?.();
                    return true;
                }
                return false;
            }

            const point = clampPointToViewport(event?.clientX, event?.clientY);
            if (!marqueeSelectionState.boxSelect || !marqueeSelectionState.spaceHeld) {
                marqueeSelectionState.endX = point.x;
                marqueeSelectionState.endY = point.y;
            }
            const selectionRect = normalizeViewportMarqueeRect(
                marqueeSelectionState.startX,
                marqueeSelectionState.startY,
                marqueeSelectionState.endX,
                marqueeSelectionState.endY
            );
            if (marqueeSelectionState.boxSelect && window.__meshEditController?.isActive?.()) {
                const subtractive = marqueeSelectionState.subtractive;
                resetMarqueeSelectionState();
                window.__meshEditController.selectInRectangle(selectionRect, { subtractive });
                event?.preventDefault?.();
                event?.stopPropagation?.();
                return true;
            }
            const host = getViewportHostElement();
            const viewportRect = host?.getBoundingClientRect?.();
            const camera = getViewportCamera();
            let matches = [];
            if (viewportRect && camera) {
                matches = marqueeSelectionState.boxSelect
                    ? marqueeSelectionState.boneOwners.flatMap((owner) =>
                        collectMarqueeBoneUUIDs(owner, selectionRect, camera, viewportRect,
                            { precise: true, includeIKHandles: false }))
                    : marqueeSelectionState.boneOwner
                        ? collectMarqueeBoneUUIDs(marqueeSelectionState.boneOwner, selectionRect, camera, viewportRect)
                        : collectMarqueeGameObjectUUIDs(selectionRect, camera, viewportRect);
            }

            const nextSelection = marqueeSelectionState.subtractive
                ? marqueeSelectionState.initialSelection.filter((uuid) => !matches.includes(uuid))
                : marqueeSelectionState.additive
                    ? [...new Set([...marqueeSelectionState.initialSelection, ...matches])]
                    : matches;
            resetMarqueeSelectionState();
            emitContextActionHide({ reason: 'viewport-marquee-selection' });
            if (typeof window.selectGameObjects === 'function') window.selectGameObjects(nextSelection, true);
            else if (typeof window.applySelectionState === 'function') window.applySelectionState(nextSelection);
            event?.preventDefault?.();
            event?.stopPropagation?.();
            return true;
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
                const useLocalAxis = (window.isLocal === true)
                    || (modalTransformState.active && modalTransformState.axisSpace === 'local');
                if (useLocalAxis) orientActiveAxisToWorld(planeNormal);

                const camDir = getViewportCamera().getWorldDirection(new THREE.Vector3());
                if (Math.abs(camDir.dot(planeNormal)) < 0.15) {
                    window.dragPlane.setFromNormalAndCoplanarPoint(camDir, window.activeGizmo.position);
                } else {
                    window.dragPlane.setFromNormalAndCoplanarPoint(planeNormal, window.activeGizmo.position);
                }
            } else if (window.selectedAxis === 'SCREEN') {
                const camDir = getViewportCamera().getWorldDirection(new THREE.Vector3());
                window.dragPlane.setFromNormalAndCoplanarPoint(camDir, window.activeGizmo.position);
            } else {
                window.dragPlane.setFromNormalAndCoplanarPoint(
                    getViewportCamera().getWorldDirection(new THREE.Vector3()),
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

        function getActiveLocalAxisTarget() {
            const gizmoTarget = window.activeGizmo && window.activeGizmo.target;
            if (!gizmoTarget || gizmoTarget.name !== 'MultiSelectionProxy') return gizmoTarget;

            const selected = getTransformableSelectedObjects();
            const activeObject = Array.isArray(selected) && selected.length > 0
                ? selected[selected.length - 1]
                : null;
            return (activeObject && (activeObject.mesh || activeObject)) || gizmoTarget;
        }

        function orientActiveAxisToWorld(direction) {
            return orientViewportAxisToTargetWorld(
                direction,
                getActiveLocalAxisTarget(),
                THREE.Quaternion
            );
        }

        function createActiveAxisDirection(axisName, useLocalAxis = false) {
            const localTarget = getActiveLocalAxisTarget();
            if (useLocalAxis && axisName === 'Y' && localTarget?.isBone === true) {
                const rollDirection = getBoneRollWorldDirection(
                    localTarget,
                    findBoneShapeChild(localTarget),
                    THREE.Vector3
                );
                if (rollDirection) return rollDirection;
            }

            const direction = new THREE.Vector3(
                axisName === 'X' ? 1 : 0,
                axisName === 'Y' ? 1 : 0,
                axisName === 'Z' ? 1 : 0
            );
            if (useLocalAxis) orientActiveAxisToWorld(direction);
            if (direction.lengthSq() < 1e-8) return null;
            return direction.normalize();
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
            const cameraPosition = getViewportCamera()?.position;
            const distance = cameraPosition ? cameraPosition.distanceTo(targetPosition) : 8;
            const halfLength = Math.max(3, distance * 0.8);

            const buildDirection = (axisName) => {
                if (window.currentMode === 'rotate'
                    && guideAxes.length === 1
                    && axisName === window.selectedAxis
                    && window.dragRotationAxisWorld
                    && window.dragRotationAxisWorld.lengthSq() > 1e-8) {
                    return window.dragRotationAxisWorld.clone().normalize();
                }
                return createActiveAxisDirection(axisName, useLocalAxis);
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
            if (window.isDynamicTransformMode === true) {
                setTransformGizmosVisible(false);
            } else if (window.activeGizmo && window.activeGizmo.target) {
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
            if (!window.activeGizmo || !window.engineRef || !getViewportCamera()) return null;
            const canvas = document.querySelector('#gl-canvas');
            if (!canvas || typeof canvas.getBoundingClientRect !== 'function') return null;

            const screenPos = window.activeGizmo.position.clone().project(getViewportCamera());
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
            window.__meshEditController?.beginTransformDrag?.();
            window.dragContextAction = {
                mode: window.currentMode,
                snapApplied: false
            };
            window.dragRotationAxisWorld = null;
            centerRotateState.active = false;
            centerRotateState.entries = [];
            trackballRotateState.active = false;
            trackballRotateState.entries = [];
            if (window.currentMode === 'rotate' && (axis === 'X' || axis === 'Y' || axis === 'Z')) {
                const useLocalAxis = (window.isLocal === true)
                    || (modalTransformState.active && modalTransformState.axisSpace === 'local');
                window.dragRotationAxisWorld = createActiveAxisDirection(axis, useLocalAxis);
            }
            if (window.currentMode === 'rotate' && (axis === 'XYZ' || axis === 'ROTATE_CENTER')) {
                const startX = Number(seedEvent.clientX);
                const startY = Number(seedEvent.clientY);
                if (Number.isFinite(startX) && Number.isFinite(startY)) {
                    centerRotateState.active = true;
                    centerRotateState.startClientX = startX;
                    centerRotateState.startClientY = startY;
                    window.activeGizmo.target.getWorldPosition(centerRotateState.pivotWorld);
                    centerRotateState.hasPointerAngle = false;
                    centerRotateState.lastPointerAngle = 0;
                    centerRotateState.accumulatedAngle = 0;
                    const pivotClient = projectPointToClient(centerRotateState.pivotWorld);
                    if (pivotClient) {
                        const pointerOffsetX = startX - pivotClient.x;
                        const pointerOffsetY = startY - pivotClient.y;
                        if (Math.hypot(pointerOffsetX, pointerOffsetY) >= 4) {
                            centerRotateState.lastPointerAngle = getViewportOrbitPointerAngle(
                                startX,
                                startY,
                                pivotClient.x,
                                pivotClient.y
                            );
                            centerRotateState.hasPointerAngle = true;
                        }
                    }

                    const selected = getTransformableSelectedObjects();
                    centerRotateState.entries = selected
                        .filter((go) => go && go.mesh)
                        .map((go) => {
                            const mesh = go.mesh;
                            const startWorldPos = new THREE.Vector3();
                            const startWorldQuat = new THREE.Quaternion();
                            mesh.getWorldPosition(startWorldPos);
                            mesh.getWorldQuaternion(startWorldQuat);
                            let hierarchyDepth = 0;
                            let ancestor = mesh.parent;
                            while (ancestor) {
                                hierarchyDepth += 1;
                                ancestor = ancestor.parent;
                            }
                            return {
                                go,
                                mesh,
                                parent: mesh.parent || null,
                                hierarchyDepth,
                                startLocalPos: mesh.position.clone(),
                                startLocalQuat: mesh.quaternion.clone(),
                                startWorldPos,
                                startWorldQuat
                            };
                        })
                        .sort((a, b) => a.hierarchyDepth - b.hierarchyDepth);
                }
            }
            resetActiveDragSnapState();
            if (rayReady !== false) {
                configureActiveDragPlane();
                raycaster.ray.intersectPlane(window.dragPlane, window.previousPoint);
            }
            if (window.currentMode === 'rotate' && axis === 'ROTATE_TRACKBALL' && rayReady !== false) {
                trackballRotateState.active = true;
                trackballRotateState.startClientX = Number(seedEvent.clientX) || 0;
                trackballRotateState.startClientY = Number(seedEvent.clientY) || 0;
                window.activeGizmo.target.getWorldPosition(trackballRotateState.pivotWorld);
                const cameraQuaternion = new THREE.Quaternion();
                getViewportCamera().getWorldQuaternion(cameraQuaternion);
                trackballRotateState.cameraRightWorld.set(1, 0, 0).applyQuaternion(cameraQuaternion).normalize();
                trackballRotateState.cameraUpWorld.set(0, 1, 0).applyQuaternion(cameraQuaternion).normalize();
                trackballRotateState.entries = getTransformableSelectedObjects()
                    .filter((go) => go && go.mesh)
                    .map((go) => {
                        const mesh = go.mesh;
                        const startWorldPos = new THREE.Vector3();
                        const startWorldQuat = new THREE.Quaternion();
                        mesh.getWorldPosition(startWorldPos);
                        mesh.getWorldQuaternion(startWorldQuat);
                        let hierarchyDepth = 0;
                        let ancestor = mesh.parent;
                        while (ancestor) {
                            hierarchyDepth += 1;
                            ancestor = ancestor.parent;
                        }
                        return {
                            go,
                            mesh,
                            parent: mesh.parent || null,
                            hierarchyDepth,
                            startLocalPos: mesh.position.clone(),
                            startLocalQuat: mesh.quaternion.clone(),
                            startWorldPos,
                            startWorldQuat
                        };
                    })
                    .sort((a, b) => a.hierarchyDepth - b.hierarchyDepth);
            }
            return true;
        }

        function syncModalRotationEntries(entries) {
            (Array.isArray(entries) ? entries : []).forEach((entry) => {
                const object = entry?.go || entry?.object;
                if (typeof object?.syncEditorTransform === 'function') object.syncEditorTransform();
                else if (typeof object?.syncPhysicsToMesh === 'function') object.syncPhysicsToMesh();
            });
            window.activeGizmo?.updatePosition?.(window.isLocal);
            if (modalTransformState.active) updateModalAxisGuide();
            window.updateInspectorValues?.();
        }

        function applyCenterRotateFromPointer(event, snapEnabled, rotateSnapStep, precisionFactor = 1) {
            if (!centerRotateState.active || (window.selectedAxis !== 'XYZ' && window.selectedAxis !== 'ROTATE_CENTER')) return false;
            if (!event) return false;

            const rawClientX = Number(event.clientX);
            const rawClientY = Number(event.clientY);
            if (!Number.isFinite(rawClientX) || !Number.isFinite(rawClientY)) return false;

            const pivotClient = projectPointToClient(centerRotateState.pivotWorld);
            if (!pivotClient) return false;
            const pointerOffsetX = rawClientX - pivotClient.x;
            const pointerOffsetY = rawClientY - pivotClient.y;
            if (Math.hypot(pointerOffsetX, pointerOffsetY) < 4) return true;

            const pointerAngle = getViewportOrbitPointerAngle(
                rawClientX,
                rawClientY,
                pivotClient.x,
                pivotClient.y
            );
            if (!centerRotateState.hasPointerAngle) {
                centerRotateState.lastPointerAngle = pointerAngle;
                centerRotateState.hasPointerAngle = true;
                return true;
            }

            const frameAngle = computeViewportOrbitAngleDelta(
                centerRotateState.lastPointerAngle,
                pointerAngle
            );
            centerRotateState.lastPointerAngle = pointerAngle;
            centerRotateState.accumulatedAngle += frameAngle * precisionFactor;

            let rotationAngle = centerRotateState.accumulatedAngle;
            if (snapEnabled) {
                rotationAngle = Math.round(rotationAngle / rotateSnapStep) * rotateSnapStep;
                if (Math.abs(rotationAngle) > 1e-8) markSnapActionApplied();
            }
            if (Math.abs(rotationAngle) < 1e-8) return true;

            // Screen coordinates increase clockwise because Y points downward.
            // A positive angle around the camera's forward vector is also
            // clockwise from the viewer, so the bone follows the cursor exactly.
            const camera = getViewportCamera();
            if (!camera || typeof camera.getWorldDirection !== 'function') return false;
            camera.updateMatrixWorld?.(true);
            const viewForwardWorld = new THREE.Vector3();
            camera.getWorldDirection(viewForwardWorld).normalize();
            if (viewForwardWorld.lengthSq() < 1e-10) return false;
            const qDelta = new THREE.Quaternion().setFromAxisAngle(viewForwardWorld, rotationAngle);
            if (window.__meshEditController?.ownsTransformTarget?.(window.activeGizmo?.target)) {
                window.__meshEditController.setDragWorldRotation(qDelta);
                return true;
            }
            const parentWorldQuat = new THREE.Quaternion();
            const individualOrigins = window.transformPivotMode === 'individual'
                && centerRotateState.entries.length > 1;

            centerRotateState.entries.forEach((entry) => {
                if (!entry || !entry.mesh) return;
                const mesh = entry.mesh;

                const nextWorldQuat = qDelta.clone().multiply(
                    individualOrigins
                        ? resolveInheritedWorldQuaternion(
                            mesh,
                            entry.parent,
                            entry.startLocalQuat,
                            entry.startWorldQuat
                        )
                        : entry.startWorldQuat
                );
                const nextWorldPos = individualOrigins
                    ? resolveInheritedWorldPosition(
                        mesh,
                        entry.parent,
                        entry.startLocalPos,
                        entry.startWorldPos
                    )
                    : entry.startWorldPos.clone()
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
            syncModalRotationEntries(centerRotateState.entries);
            return true;
        }

        function applyTrackballRotateFromPointer(event, snapEnabled, rotateSnapStep, precisionFactor = 1) {
            if (!trackballRotateState.active || window.selectedAxis !== 'ROTATE_TRACKBALL') return false;
            const clientX = Number(event && event.clientX);
            const clientY = Number(event && event.clientY);
            if (!Number.isFinite(clientX) || !Number.isFinite(clientY)) return false;

            let horizontalAngle = (clientX - trackballRotateState.startClientX)
                * TRACKBALL_ROTATION_RADIANS_PER_PIXEL
                * precisionFactor;
            let verticalAngle = (clientY - trackballRotateState.startClientY)
                * TRACKBALL_ROTATION_RADIANS_PER_PIXEL
                * precisionFactor;
            if (snapEnabled) {
                horizontalAngle = Math.round(horizontalAngle / rotateSnapStep) * rotateSnapStep;
                verticalAngle = Math.round(verticalAngle / rotateSnapStep) * rotateSnapStep;
                if (Math.abs(horizontalAngle) > 1e-8 || Math.abs(verticalAngle) > 1e-8) {
                    markSnapActionApplied();
                }
            }
            if (Math.abs(horizontalAngle) < 1e-8 && Math.abs(verticalAngle) < 1e-8) return true;

            const horizontalRotation = new THREE.Quaternion().setFromAxisAngle(
                trackballRotateState.cameraUpWorld,
                horizontalAngle
            );
            const verticalRotation = new THREE.Quaternion().setFromAxisAngle(
                trackballRotateState.cameraRightWorld,
                verticalAngle
            );
            const qDelta = horizontalRotation.multiply(verticalRotation).normalize();
            if (window.__meshEditController?.ownsTransformTarget?.(window.activeGizmo?.target)) {
                window.__meshEditController.setDragWorldRotation(qDelta);
                return true;
            }
            const parentWorldQuat = new THREE.Quaternion();
            const individualOrigins = window.transformPivotMode === 'individual'
                && trackballRotateState.entries.length > 1;
            trackballRotateState.entries.forEach((entry) => {
                if (!entry || !entry.mesh) return;
                const mesh = entry.mesh;
                const nextWorldQuat = qDelta.clone().multiply(
                    individualOrigins
                        ? resolveInheritedWorldQuaternion(
                            mesh,
                            entry.parent,
                            entry.startLocalQuat,
                            entry.startWorldQuat
                        )
                        : entry.startWorldQuat
                );
                const nextWorldPos = individualOrigins
                    ? resolveInheritedWorldPosition(
                        mesh,
                        entry.parent,
                        entry.startLocalPos,
                        entry.startWorldPos
                    )
                    : entry.startWorldPos.clone()
                        .sub(trackballRotateState.pivotWorld)
                        .applyQuaternion(qDelta)
                        .add(trackballRotateState.pivotWorld);

                if (entry.parent) {
                    entry.parent.updateMatrixWorld(true);
                    mesh.position.copy(entry.parent.worldToLocal(nextWorldPos.clone()));
                    entry.parent.getWorldQuaternion(parentWorldQuat);
                    mesh.quaternion.copy(parentWorldQuat.clone().invert().multiply(nextWorldQuat));
                } else {
                    mesh.position.copy(nextWorldPos);
                    mesh.quaternion.copy(nextWorldQuat);
                }
                mesh.updateMatrixWorld(true);
            });

            window.activeGizmo.target.updateMatrixWorld(true);
            syncModalRotationEntries(trackballRotateState.entries);
            return true;
        }

        function projectPointToClient(point) {
            if (!point || !window.engineRef || !getViewportCamera()) return null;
            const canvas = document.querySelector('#gl-canvas');
            if (!canvas || typeof canvas.getBoundingClientRect !== 'function') return null;
            const rect = canvas.getBoundingClientRect();
            const projected = point.clone().project(getViewportCamera());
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

        function captureWorldTransformEntries(objects = getTransformableSelectedObjects()) {
            return (Array.isArray(objects) ? objects : [])
                .map((object) => {
                    const target = object && (object.mesh || object);
                    if (!target
                        || typeof target.getWorldPosition !== 'function'
                        || typeof target.getWorldQuaternion !== 'function') return null;
                    target.updateMatrixWorld(true);
                    const worldPosition = new THREE.Vector3();
                    const worldQuaternion = new THREE.Quaternion();
                    const worldScale = new THREE.Vector3();
                    target.getWorldPosition(worldPosition);
                    target.getWorldQuaternion(worldQuaternion);
                    target.getWorldScale(worldScale);
                    let hierarchyDepth = 0;
                    let ancestor = target.parent;
                    while (ancestor) {
                        hierarchyDepth += 1;
                        ancestor = ancestor.parent;
                    }
                    return {
                        object,
                        target,
                        parent: target.parent || null,
                        hierarchyDepth,
                        localPosition: target.position.clone(),
                        localQuaternion: target.quaternion.clone(),
                        localScale: target.scale.clone(),
                        worldPosition,
                        worldQuaternion,
                        worldScale
                    };
                })
                .filter(Boolean)
                .sort((a, b) => a.hierarchyDepth - b.hierarchyDepth);
        }

        function resolveInheritedWorldPosition(target, parent, localPosition, fallbackWorldPosition) {
            if (parent && localPosition && typeof parent.localToWorld === 'function') {
                parent.updateMatrixWorld(true);
                return parent.localToWorld(localPosition.clone());
            }
            if (fallbackWorldPosition && typeof fallbackWorldPosition.clone === 'function') {
                return fallbackWorldPosition.clone();
            }
            if (target && typeof target.getWorldPosition === 'function') {
                return target.getWorldPosition(new THREE.Vector3());
            }
            return new THREE.Vector3();
        }

        function resolveInheritedWorldQuaternion(target, parent, localQuaternion, fallbackWorldQuaternion) {
            if (localQuaternion && typeof localQuaternion.clone === 'function') {
                const quaternion = localQuaternion.clone();
                if (parent && typeof parent.getWorldQuaternion === 'function') {
                    parent.updateMatrixWorld(true);
                    const parentWorldQuaternion = new THREE.Quaternion();
                    parent.getWorldQuaternion(parentWorldQuaternion);
                    quaternion.premultiply(parentWorldQuaternion);
                }
                return quaternion.normalize();
            }
            if (fallbackWorldQuaternion && typeof fallbackWorldQuaternion.clone === 'function') {
                return fallbackWorldQuaternion.clone();
            }
            if (target && typeof target.getWorldQuaternion === 'function') {
                return target.getWorldQuaternion(new THREE.Quaternion());
            }
            return new THREE.Quaternion();
        }

        function setTargetWorldPosition(target, worldPosition) {
            if (!target || !worldPosition) return;
            const nextLocalPosition = worldPosition.clone();
            if (target.parent && typeof target.parent.worldToLocal === 'function') {
                target.parent.updateMatrixWorld(true);
                target.parent.worldToLocal(nextLocalPosition);
            }
            target.position.copy(nextLocalPosition);
            target.updateMatrixWorld(true);
        }

        function setTargetWorldQuaternion(target, worldQuaternion) {
            if (!target || !worldQuaternion) return;
            const nextLocalQuaternion = worldQuaternion.clone();
            if (target.parent && typeof target.parent.getWorldQuaternion === 'function') {
                target.parent.updateMatrixWorld(true);
                const parentWorldQuaternion = new THREE.Quaternion();
                target.parent.getWorldQuaternion(parentWorldQuaternion);
                nextLocalQuaternion.premultiply(parentWorldQuaternion.invert());
            }
            target.quaternion.copy(nextLocalQuaternion.normalize());
            target.updateMatrixWorld(true);
        }

        function setTargetWorldTransform(target, worldPosition, worldQuaternion, worldScale) {
            if (!target || !worldPosition || !worldQuaternion || !worldScale) return;
            const worldMatrix = new THREE.Matrix4().compose(
                worldPosition,
                worldQuaternion,
                worldScale
            );
            const localMatrix = worldMatrix;
            if (target.parent && target.parent.matrixWorld) {
                target.parent.updateMatrixWorld(true);
                localMatrix.premultiply(target.parent.matrixWorld.clone().invert());
            }
            localMatrix.decompose(target.position, target.quaternion, target.scale);
            target.updateMatrixWorld(true);
        }

        function translateTargetInWorld(target, worldDelta) {
            if (!target || !worldDelta) return new THREE.Vector3();
            target.updateMatrixWorld(true);
            const beforeWorld = new THREE.Vector3();
            target.getWorldPosition(beforeWorld);
            const desiredWorld = beforeWorld.clone().add(worldDelta);
            setTargetWorldPosition(target, desiredWorld);
            const afterWorld = new THREE.Vector3();
            target.getWorldPosition(afterWorld);
            return afterWorld.sub(beforeWorld);
        }

        function applyWorldRotationToSelection(axisWorld, rotationAmount) {
            if (!axisWorld || axisWorld.lengthSq() < 1e-12 || Math.abs(rotationAmount) < 1e-12) return;
            const target = window.activeGizmo && window.activeGizmo.target;
            if (!target) return;

            if (window.__meshEditController?.ownsTransformTarget?.(target)) {
                const delta = new THREE.Quaternion().setFromAxisAngle(axisWorld.clone().normalize(), rotationAmount);
                const current = target.getWorldQuaternion(new THREE.Quaternion());
                setTargetWorldQuaternion(target, delta.multiply(current));
                window.__meshEditController.updateTransformDrag();
                return;
            }

            const entries = captureWorldTransformEntries();
            const isMultiSelection = target.name === 'MultiSelectionProxy' && entries.length > 1;
            const individualOrigins = isMultiSelection && window.transformPivotMode === 'individual';
            const pivotWorld = new THREE.Vector3();
            target.getWorldPosition(pivotWorld);
            const qDelta = new THREE.Quaternion().setFromAxisAngle(axisWorld.clone().normalize(), rotationAmount);

            entries.forEach((entry) => {
                const nextWorldQuaternion = qDelta.clone().multiply(
                    individualOrigins
                        ? resolveInheritedWorldQuaternion(
                            entry.target,
                            entry.parent,
                            entry.localQuaternion,
                            entry.worldQuaternion
                        )
                        : entry.worldQuaternion
                );
                const nextWorldPosition = individualOrigins
                    ? resolveInheritedWorldPosition(
                        entry.target,
                        entry.parent,
                        entry.localPosition,
                        entry.worldPosition
                    )
                    : (isMultiSelection
                        ? entry.worldPosition.clone().sub(pivotWorld).applyQuaternion(qDelta).add(pivotWorld)
                        : entry.worldPosition);
                setTargetWorldPosition(entry.target, nextWorldPosition);
                setTargetWorldQuaternion(entry.target, nextWorldQuaternion);
            });

            if (isMultiSelection) {
                const proxyWorldQuaternion = new THREE.Quaternion();
                target.getWorldQuaternion(proxyWorldQuaternion);
                setTargetWorldQuaternion(target, qDelta.clone().multiply(proxyWorldQuaternion));
            }
            // Axis-constrained rotation must persist virtual pose controls too.
            // Without this, IK handles move visually for one frame, then the IK
            // controller rebuilds them from their stale stored transform. This is
            // especially visible when the skeleton root is not part of selection.
            syncModalRotationEntries(entries);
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
                    if (go.syncEditorTransform) go.syncEditorTransform();
                    else if (go.syncPhysicsToMesh) go.syncPhysicsToMesh();
                });
                return;
            }

            const selected = getTransformableSelectedObjects();
            if (selected.length !== 1 || !window.startTransform) return;
            const go = selected[0];
            if (!go || !go.mesh) return;
            applyCapturedTransform(go.mesh, window.startTransform);
            if (go.syncEditorTransform) go.syncEditorTransform();
            else if (go.syncPhysicsToMesh) go.syncPhysicsToMesh();
        }

        function restoreModalNumericStart() {
            modalTransformState.numericStartEntries.forEach((entry) => {
                entry.target.position.copy(entry.localPosition);
                entry.target.quaternion.copy(entry.localQuaternion);
                entry.target.scale.copy(entry.localScale);
                entry.target.updateMatrixWorld(true);
            });
            const proxy = modalTransformState.numericStartProxy;
            const target = window.activeGizmo?.target;
            if (proxy && target) {
                target.position.copy(proxy.position);
                target.quaternion.copy(proxy.quaternion);
                target.scale.copy(proxy.scale);
                target.updateMatrixWorld(true);
            }
        }

        function syncModalNumericPreview() {
            window.__meshEditController?.updateTransformDrag?.();
            modalTransformState.numericStartEntries.forEach(({ object }) => {
                if (typeof object?.syncEditorTransform === 'function') object.syncEditorTransform();
                else if (typeof object?.syncPhysicsToMesh === 'function') object.syncPhysicsToMesh();
            });
            window.activeGizmo?.updatePosition?.(window.isLocal);
            updateModalAxisGuide();
            window.updateInspectorValues?.();
        }

        function applyModalNumericValue() {
            if (!modalTransformState.active || !modalTransformState.numericStartProxy) return false;
            restoreModalNumericStart();
            const numericText = modalTransformState.numericText;
            if (!/^-?(?:\d+\.?\d*|\.\d+)$/.test(numericText)) {
                syncModalNumericPreview();
                return true;
            }

            const amount = Number(numericText);
            const target = window.activeGizmo.target;
            const axis = modalTransformState.axis;
            const selectedAxes = ['X', 'Y', 'Z'].filter((name) => axis?.includes(name));
            const useLocalAxis = window.isLocal === true || modalTransformState.axisSpace === 'local';
            const direction = selectedAxes.length === 1
                ? createActiveAxisDirection(selectedAxes[0], useLocalAxis)
                : null;

            if (modalTransformState.mode === 'translate') {
                // A free numeric move follows screen right. Plane constraints
                // use the diagonal of their two axes; a single axis is exact.
                let moveDirection = direction;
                if (!moveDirection && selectedAxes.length > 1) {
                    moveDirection = selectedAxes.reduce((sum, name) =>
                        sum.add(createActiveAxisDirection(name, useLocalAxis)), new THREE.Vector3()).normalize();
                }
                if (!moveDirection) {
                    moveDirection = new THREE.Vector3(1, 0, 0)
                        .applyQuaternion(getViewportCamera().getWorldQuaternion(new THREE.Quaternion()))
                        .normalize();
                }
                const delta = moveDirection.multiplyScalar(amount);
                if (window.__meshEditController?.ownsTransformTarget?.(target)) {
                    translateTargetInWorld(target, delta);
                } else {
                    modalTransformState.numericStartEntries.forEach((entry) => {
                        setTargetWorldPosition(entry.target, entry.worldPosition.clone().add(delta));
                    });
                    if (target.name === 'MultiSelectionProxy') translateTargetInWorld(target, delta);
                }
            } else if (modalTransformState.mode === 'rotate') {
                const rotationAxis = direction || getViewportCamera().getWorldDirection(new THREE.Vector3()).normalize();
                applyWorldRotationToSelection(rotationAxis, THREE.MathUtils.degToRad(amount));
            } else if (modalTransformState.mode === 'scale') {
                const factors = new THREE.Vector3(1, 1, 1);
                const scaleAxes = selectedAxes.length ? selectedAxes : ['X', 'Y', 'Z'];
                scaleAxes.forEach((name) => { factors[name.toLowerCase()] = amount; });
                const isMulti = target.name === 'MultiSelectionProxy'
                    && modalTransformState.numericStartEntries.length > 1;
                if (isMulti) {
                    const pivot = target.getWorldPosition(new THREE.Vector3());
                    const pivotQuaternion = target.getWorldQuaternion(new THREE.Quaternion());
                    const inversePivotQuaternion = pivotQuaternion.clone().invert();
                    const individual = window.transformPivotMode === 'individual';
                    modalTransformState.numericStartEntries.forEach((entry) => {
                        if (isScaleRestrictedType(entry.object?.type)) return;
                        const position = individual
                            ? entry.worldPosition.clone()
                            : entry.worldPosition.clone().sub(pivot)
                                .applyQuaternion(inversePivotQuaternion).multiply(factors)
                                .applyQuaternion(pivotQuaternion).add(pivot);
                        setTargetWorldTransform(entry.target, position, entry.worldQuaternion,
                            entry.worldScale.clone().multiply(factors));
                    });
                } else {
                    target.scale.copy(modalTransformState.numericStartProxy.scale).multiply(factors);
                }
                if (target.name === 'MultiSelectionProxy') {
                    target.scale.copy(modalTransformState.numericStartProxy.scale).multiply(factors);
                }
            }
            syncModalNumericPreview();
            return true;
        }

        function inputModalNumericKey(key) {
            if (!modalTransformState.active) return false;
            const current = modalTransformState.numericText;
            if (key === 'Backspace') modalTransformState.numericText = current.slice(0, -1);
            else if (key === '-') modalTransformState.numericText = current.startsWith('-') ? current.slice(1) : `-${current}`;
            else if (key === '.' && !current.includes('.')) modalTransformState.numericText = `${current || '0'}.`;
            else if (/^[0-9]$/.test(key) && current.length < 24) modalTransformState.numericText += key;
            else return true;
            const applied = applyModalNumericValue();
            if (!modalTransformState.numericText) {
                const seed = resolveViewportSeedEvent();
                if (seed && getMouseRay(seed) !== false) {
                    configureActiveDragPlane();
                    raycaster.ray.intersectPlane(window.dragPlane, window.previousPoint);
                    modalTransformState.translatePointer = seed;
                }
            }
            return applied;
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

        function raycastViewportBone(event, options = {}) {
            if (!window.engineRef?.gizmoScene || window.engineRef.editorViewportGizmosVisible === false) return null;
            const rayReady = getMouseRay(event);
            if (rayReady === false) return null;
            const exactShapeOnly = options.exactShapeOnly === true;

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
            // The pre-gizmo priority pass must match the visible solid shape
            // closely. Inflated hitboxes and relationship lines remain useful for
            // ordinary selection, but must not steal a transform-gizmo click.
            const shapeIntersections = exactShapeOnly
                ? raycaster.intersectObjects(shapes, false)
                : intersectEditorBoneShapes(shapes);
            const lineIntersections = exactShapeOnly
                ? []
                : raycaster.intersectObjects(lines, false);
            const intersections = prioritizeEditorBoneIntersections(shapeIntersections, lineIntersections);
            for (const intersection of intersections) {
                const helper = intersection?.object;
                const owner = helper?.userData?.editorBoneOwner;
                const bone = helper?.userData?.editorBone || (
                    typeof window.resolveEditorBoneHelperIntersection === 'function'
                        ? window.resolveEditorBoneHelperIntersection(helper, intersection)
                        : null
                );
                if (!owner || !bone || isEditorBoneHidden(owner, bone)
                    || owner.editorUnpickable || owner._editorViewportSuppressed === true) continue;
                return {
                    uuid: `${owner.uuid}_node_${bone.name}`,
                    name: bone.name || 'Bone',
                    type: 'Bone',
                    mesh: bone,
                    isVirtual: true,
                    parent: owner,
                    viewportHitDistance: Number(intersection.distance) || 0
                };
            }
            return null;
        }

        function raycastViewportGameObject(event) {
            if (!window.engineRef || !window.engineRef.scene) return null;
            const rayReady = getMouseRay(event);
            if (rayReady === false) return null;

            raycaster.layers.set(0);
            if (window.engineRef.editorViewportGizmosVisible !== false) raycaster.layers.enable(1);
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
            const bone = raycastViewportBone(event);
            const ikHandle = typeof window.raycastEditorIKHandle === 'function'
                ? window.raycastEditorIKHandle(raycaster)
                : null;
            return prioritizeViewportIKHandle(bone, ikHandle) || raycastViewportGameObject(event);
        }

        function selectBoneHierarchy(boneSelection, additive = false) {
            if (!boneSelection || boneSelection.type !== 'Bone' || !boneSelection.mesh) return false;
            const ownerUuid = boneSelection.parent && boneSelection.parent.uuid;
            const hierarchyUUIDs = collectBoneDescendantSelectionUUIDs(
                ownerUuid,
                boneSelection.mesh,
                boneSelection.parent?.editorHiddenBones
            );
            if (hierarchyUUIDs.length === 0) return false;
            const clickedUUID = typeof boneSelection.uuid === 'string' && boneSelection.uuid
                ? boneSelection.uuid
                : hierarchyUUIDs[0];
            const orderedHierarchy = [
                ...hierarchyUUIDs.filter((uuid) => uuid !== clickedUUID),
                clickedUUID
            ];
            const hierarchySet = new Set(orderedHierarchy);
            const existingSelection = additive
                ? getSelectedObjectUUIDs().filter((uuid) => !hierarchySet.has(uuid))
                : [];
            // Keep the double-clicked bone last so it remains the Active Element.
            const nextSelection = [...existingSelection, ...orderedHierarchy];
            if (typeof window.selectGameObjects === 'function') {
                window.selectGameObjects(nextSelection, true);
            } else if (typeof window.applySelectionState === 'function') {
                window.applySelectionState(nextSelection);
            } else {
                return false;
            }
            return true;
        }

        function selectIKHandleType(handleSelection, additive = false) {
            if (handleSelection?.isEditorIKHandle !== true || !handleSelection.parent) return false;
            const handles = typeof window.getEditorIKSelectionObjectsForOwner === 'function'
                ? window.getEditorIKSelectionObjectsForOwner(handleSelection.parent)
                : [];
            const nextSelection = collectMatchingEditorIKHandleUUIDs(
                handles,
                handleSelection,
                getSelectedObjectUUIDs(),
                additive
            );
            if (nextSelection.length === 0) return false;
            if (typeof window.selectGameObjects === 'function') {
                window.selectGameObjects(nextSelection, true);
            } else if (typeof window.applySelectionState === 'function') {
                window.applySelectionState(nextSelection);
            } else {
                return false;
            }
            return true;
        }

        function maybeOpenViewportObjectContextMenu(event) {
            if (window.__meshEditController?.isActive?.()) {
                clearRightClickContextTracking();
                return false;
            }
            if (!rightClickContextState.active) return false;

            const elapsedMs = Date.now() - rightClickContextState.startTime;
            const isQuickClick = !rightClickContextState.exceededMove
                && elapsedMs <= QUICK_RIGHT_CLICK_MAX_DURATION_MS;
            const endedInsideViewport = isEventInsideViewport(event);
            const hitTarget = rightClickContextState.hitTarget;
            clearRightClickContextTracking();
            if (!isQuickClick || !endedInsideViewport) return false;

            let foundGO = hitTarget;
            if (foundGO && (foundGO.editorUnpickable || foundGO._editorViewportSuppressed === true)) foundGO = null;
            if (!foundGO) foundGO = raycastViewportSelectable(event);
            if (foundGO?.isEditorIKHandle) foundGO = foundGO.parent || null;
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

            const meshEdit = window.__meshEditController;
            if (meshEdit?.ownsTransformTarget?.(window.activeGizmo.target)) {
                if (applyChanges) meshEdit.endTransformDrag();
                else meshEdit.cancelTransformDrag();
            } else if (applyChanges) {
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
                            if (!notifyDirectTransformCommit(window, selected)) {
                                window.historyRef.execute(new CompositeCommand('Multi-Transform', commands));
                            }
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
                            if (!notifyDirectTransformCommit(window, [obj])) window.historyRef.execute(cmd);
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
            trackballRotateState.active = false;
            trackballRotateState.entries = [];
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
            if (!['X', 'Y', 'Z', 'XY', 'XZ', 'YZ', 'XYZ', 'SCREEN', 'ROTATE_CENTER', 'ROTATE_TRACKBALL'].includes(axis)) return false;
            // Changing the constraint replaces the current preview. Keep the
            // original modal baseline so undo and numeric input remain exact.
            restoreModalNumericStart();
            modalTransformState.axis = axis;
            window.selectedAxis = axis;

            if (window.isDragging
                && window.currentMode === 'rotate'
                && (axis === 'ROTATE_CENTER' || axis === 'ROTATE_TRACKBALL')) {
                const seedEvent = resolveViewportSeedEvent();
                if (!seedEvent) return false;
                const originalStartTransform = window.startTransform;
                const started = beginActiveDragOnAxis(axis, seedEvent);
                window.startTransform = originalStartTransform;
                if (!started) return false;
                if (modalTransformState.numericText) applyModalNumericValue();
                else syncModalNumericPreview();
                return true;
            }

            if (window.isDragging) {
                resetActiveDragSnapState();
                const seedEvent = resolveViewportSeedEvent();
                if (seedEvent) {
                    getMouseRay(seedEvent);
                    configureActiveDragPlane();
                    raycaster.ray.intersectPlane(window.dragPlane, window.previousPoint);
                    modalTransformState.translatePointer = seedEvent;
                }
                if (window.currentMode === 'rotate') {
                    window.isFirstDragFrame = true;
                    window.lastRotationAngle = null;
                    if (axis === 'X' || axis === 'Y' || axis === 'Z') {
                        const useLocalAxis = (window.isLocal === true)
                            || modalTransformState.axisSpace === 'local';
                        window.dragRotationAxisWorld = createActiveAxisDirection(axis, useLocalAxis);
                    }
                }
            }
            if (modalTransformState.numericText) applyModalNumericValue();
            else syncModalNumericPreview();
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
            modalTransformState.numericText = '';
            modalTransformState.numericStartEntries = [];
            modalTransformState.numericStartProxy = null;
            hideModalAxisGuide();
            restoreTransformGizmosAfterModal();
            return true;
        }

        function cancelModalTransform() {
            if (!modalTransformState.active) return false;
            if (modalTransformState.numericStartProxy) restoreModalNumericStart();
            finishActiveDrag(false);
            modalTransformState.active = false;
            modalTransformState.mode = null;
            modalTransformState.axis = null;
            modalTransformState.axisSpace = 'global';
            modalTransformState.numericText = '';
            modalTransformState.numericStartEntries = [];
            modalTransformState.numericStartProxy = null;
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

            if (typeof window.setMode === 'function') {
                window.setMode(normalizedMode, { preserveDynamic: window.isDynamicTransformMode === true });
            }
            syncActiveGizmoFromMode();
            if (!window.activeGizmo || !window.activeGizmo.target) return false;

            const axis = MODAL_DEFAULT_AXIS_BY_MODE[normalizedMode] || 'XYZ';
            const seedEvent = resolveViewportSeedEvent(triggerEvent);
            if (!beginActiveDragOnAxis(axis, seedEvent)) return false;

            modalTransformState.active = true;
            modalTransformState.mode = normalizedMode;
            modalTransformState.translatePointer = normalizedMode === 'translate' ? seedEvent : null;
            modalTransformState.axis = axis;
            modalTransformState.axisSpace = 'global';
            modalTransformState.numericText = '';
            modalTransformState.numericStartEntries = captureWorldTransformEntries();
            modalTransformState.numericStartProxy = {
                position: window.activeGizmo.target.position.clone(),
                quaternion: window.activeGizmo.target.quaternion.clone(),
                scale: window.activeGizmo.target.scale.clone()
            };
            hideTransformGizmosForModal();
            updateModalAxisGuide();
            return true;
        }

        function openViewportContextMenuFromKeyboard(triggerEvent = null) {
            if (window.__meshEditController?.isActive?.()) return false;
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

        const consumeBoneCirclePointer = (event) => {
            event.preventDefault?.();
            event.stopImmediatePropagation?.();
            event.stopPropagation?.();
        };
        window.addEventListener('pointerdown', (event) => {
            const state = boneCircleSelectState;
            if (!state.active || !isEventInsideViewport(event) || ![0, 1, 2].includes(event.button)) return;
            if (event.button === 2) {
                state.exitingRightClick = true;
                stopBoneCircleSelect();
            } else {
                state.button = event.button;
                state.x = event.clientX;
                state.y = event.clientY;
                updateBoneCircleOverlay();
                paintBoneCircleSelection(event);
            }
            consumeBoneCirclePointer(event);
        }, true);
        window.addEventListener('mousedown', (event) => {
            const state = boneCircleSelectState;
            if (state.exitingRightClick && event.button === 2) {
                consumeBoneCirclePointer(event);
                return;
            }
            if (!state.active || !isEventInsideViewport(event) || ![0, 1, 2].includes(event.button)) return;
            if (event.button === 2) {
                state.exitingRightClick = true;
                stopBoneCircleSelect();
            } else {
                state.button = event.button;
                state.x = event.clientX;
                state.y = event.clientY;
                updateBoneCircleOverlay();
                paintBoneCircleSelection(event);
            }
            consumeBoneCirclePointer(event);
        }, true);
        const handleBoneCirclePointerMove = (event) => {
            const state = boneCircleSelectState;
            if (!state.active) return;
            if (state.button >= 0 && !isBoneCirclePaintButtonHeld(state.button, event.buttons)) state.button = -1;
            if (state.button >= 0 || isEventInsideViewport(event)) {
                const point = clampPointToViewport(event.clientX, event.clientY);
                state.x = point.x;
                state.y = point.y;
                updateBoneCircleOverlay();
                paintBoneCircleSelection(event);
            }
            if (state.button >= 0) consumeBoneCirclePointer(event);
        };
        window.addEventListener('pointermove', handleBoneCirclePointerMove, true);
        window.addEventListener('mousemove', handleBoneCirclePointerMove, true);
        window.addEventListener('mouseup', (event) => {
            const state = boneCircleSelectState;
            if (state.exitingRightClick && event.button === 2) {
                state.exitingRightClick = false;
                consumeBoneCirclePointer(event);
                return;
            }
            if (!state.active || state.button !== event.button) return;
            state.button = -1;
            consumeBoneCirclePointer(event);
        }, true);
        window.addEventListener('wheel', (event) => {
            const state = boneCircleSelectState;
            if (!state.active || !isEventInsideViewport(event)) return;
            state.radius = Math.max(12, Math.min(300, state.radius + (event.deltaY < 0 ? -8 : 8)));
            updateBoneCircleOverlay();
            paintBoneCircleSelection(event);
            consumeBoneCirclePointer(event);
        }, { capture: true, passive: false });
        window.addEventListener('contextmenu', (event) => {
            if (boneCircleSelectState.exitingRightClick) {
                consumeBoneCirclePointer(event);
                return;
            }
            if (!isEventInsideViewport(event)) return;

            event.preventDefault();
            // Prevent global handlers from letting the browser context menu appear in viewport overlays.
            event.stopPropagation();
        }, true);

        const handleCtrlLeftMouseMarqueeStart = (event) => {
            if (window.__meshEditController?.isActive?.() && !marqueeSelectionState.armed) return;
            if (window.__terrainViewportEditingController?.isSculptModeActive?.() === true) {
                if (marqueeSelectionState.armed || marqueeSelectionState.pending) resetMarqueeSelectionState();
                return;
            }
            if (marqueeSelectionState.armed) {
                if (!isEventInsideViewport(event)) {
                    resetMarqueeSelectionState();
                    return;
                }
                if (event?.button === 2) {
                    resetMarqueeSelectionState();
                    event.preventDefault();
                    event.stopImmediatePropagation?.();
                    event.stopPropagation();
                    return;
                }
                if (event?.button !== 0 && event?.button !== 1) return;
                rememberViewportPointerEvent(event);
                beginMarqueeSelection(event, true);
                event.preventDefault();
                event.stopImmediatePropagation?.();
                event.stopPropagation();
                return;
            }
            if (event?.button !== 0 || !event.ctrlKey || !isEventInsideViewport(event) || modalTransformState.active) return;

            rememberViewportPointerEvent(event);
            beginMarqueeSelection(event);

            // Capture before the regular click selection and camera handlers. A quick
            // release remains a normal selection; moving starts the marquee.
            event.preventDefault();
            event.stopPropagation();
        };
        window.addEventListener('mousedown', handleCtrlLeftMouseMarqueeStart, true);

        const handleBoneDoubleClick = (event) => {
            if (event?.button !== 0
                || event.ctrlKey
                || modalTransformState.active
                || !isEventInsideViewport(event)
                || !isViewportActionTriggered(event, 'select_object', 'press')) return;

            const bone = raycastViewportBone(event);
            const ikHandle = typeof window.raycastEditorIKHandle === 'function'
                ? window.raycastEditorIKHandle(raycaster)
                : null;
            const selectable = prioritizeViewportIKHandle(bone, ikHandle);
            const selectionChanged = selectable?.isEditorIKHandle === true
                ? selectIKHandleType(selectable, event.shiftKey)
                : selectBoneHierarchy(selectable, event.shiftKey);
            if (!selectionChanged) return;

            rememberViewportPointerEvent(event);
            // This capture listener runs before TransformControls, so conventional
            // gizmos cannot swallow the hierarchy-selection double click.
            event.preventDefault?.();
            event.stopImmediatePropagation?.();
            event.stopPropagation?.();
        };
        window.addEventListener('dblclick', handleBoneDoubleClick, true);

        function matchesPriorityBonePointerDown(event) {
            if (!priorityBonePointerState.active || !event) return false;
            const elapsed = Number(event.timeStamp) - priorityBonePointerState.timeStamp;
            const matches = Number.isFinite(elapsed)
                && elapsed >= 0
                && elapsed <= 750
                && Math.abs(Number(event.clientX) - priorityBonePointerState.clientX) <= 1
                && Math.abs(Number(event.clientY) - priorityBonePointerState.clientY) <= 1;
            priorityBonePointerState.active = false;
            return matches;
        }

        function isPriorityBoneDoubleClick(event, bone) {
            if (Number(event?.detail) >= 2) return true;
            const uuid = String(bone?.uuid || '');
            const clientX = Number(event?.clientX) || 0;
            const clientY = Number(event?.clientY) || 0;
            const timeStamp = Number(event?.timeStamp) || 0;
            const isDouble = uuid !== ''
                && priorityBoneClickState.uuid === uuid
                && (timeStamp - priorityBoneClickState.timeStamp) >= 0
                && (timeStamp - priorityBoneClickState.timeStamp) <= 450
                && Math.abs(clientX - priorityBoneClickState.clientX) <= 5
                && Math.abs(clientY - priorityBoneClickState.clientY) <= 5;

            priorityBoneClickState.uuid = isDouble ? '' : uuid;
            priorityBoneClickState.clientX = clientX;
            priorityBoneClickState.clientY = clientY;
            priorityBoneClickState.timeStamp = isDouble ? -Infinity : timeStamp;
            return isDouble;
        }

        const handlePriorityBonePointerDown = (event) => {
            if (window.__meshEditController?.isActive?.()) return;
            if (event?.button !== 0
                || event.ctrlKey
                || modalTransformState.active
                || !isEventInsideViewport(event)
                || !window.activeGizmo?.visible
                || !isViewportActionTriggered(event, 'select_object', 'press')) return;

            const transformControls = window.standardTransformControls;
            if (usesStandardTransformControls()
                && transformControls?.enabled === true
                && (transformControls.dragging || transformControls.axis)) {
                // A hovered TransformControls picker owns this click. Bones and IK
                // handles only take priority when the pointer is on their own shape.
                return;
            }

            const bone = raycastViewportBone(event, { exactShapeOnly: true });
            const ikHandle = typeof window.raycastEditorIKHandle === 'function'
                ? window.raycastEditorIKHandle(raycaster)
                : null;
            const selectable = prioritizeViewportIKHandle(bone, ikHandle);
            if (!selectable) return;

            rememberViewportPointerEvent(event);
            priorityBonePointerState.active = true;
            priorityBonePointerState.clientX = Number(event.clientX) || 0;
            priorityBonePointerState.clientY = Number(event.clientY) || 0;
            priorityBonePointerState.timeStamp = Number(event.timeStamp) || 0;
            if (selectable.type === 'Bone'
                && isPriorityBoneDoubleClick(event, selectable)
                && selectBoneHierarchy(selectable, event.shiftKey)) {
                // The selected hierarchy includes the double-clicked bone itself.
            } else if (typeof window.selectGameObject === 'function') {
                window.selectGameObject(selectable.uuid, event.shiftKey);
            }

            // TransformControls listens to pointerdown on the canvas. Capturing
            // the bone first prevents a gizmo ring behind it from starting a drag.
            event.preventDefault?.();
            event.stopImmediatePropagation?.();
            event.stopPropagation?.();
        };
        window.addEventListener('pointerdown', handlePriorityBonePointerDown, true);
        window.addEventListener('mousedown', (event) => {
            if (!matchesPriorityBonePointerDown(event)) return;
            event.preventDefault?.();
            event.stopImmediatePropagation?.();
            event.stopPropagation?.();
        }, true);

        window.addEventListener('mousedown', (event) => {
            if (!isEventInsideViewport(event)) return;
            if (window.__meshEditController?.isActive?.() && !modalTransformState.active) return;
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
                    clearRightClickContextTracking();
                    if (window.isDynamicTransformMode === true) confirmModalTransform();
                    else cancelModalTransform();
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
                rightClickContextState.hitTarget = raycastViewportSelectable(event);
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
                    if (Number(event.detail) >= 2
                        && foundGO.type === 'Bone'
                        && selectBoneHierarchy(foundGO, event.shiftKey)) {
                        event.preventDefault?.();
                        event.stopPropagation?.();
                    } else if (window.selectGameObject) {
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
            clearObjectAndAssetSelection(true);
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

            if (updateMarqueeSelection(event)) return;

            // Update Raycaster for both Dragging and Hover
            if (modalTransformState.active && modalTransformState.mode === 'translate'
                && window.isDragging && !modalTransformState.numericText) {
                const previous = modalTransformState.translatePointer;
                modalTransformState.translatePointer = { clientX: event.clientX, clientY: event.clientY };
                if (!previous || (previous.clientX === event.clientX && previous.clientY === event.clientY)) return;

                // Use the current viewport and camera for both points. A resize or
                // a framed camera update can change the ray under a stationary cursor.
                if (getMouseRay(previous) === false
                    || !raycaster.ray.intersectPlane(window.dragPlane, window.previousPoint)) return;
            }
            if (getMouseRay(event) === false) return;

            // Hover, picking and transform math belong to the official
            // TransformControls implementation when the standard gizmo is active.
            if (usesStandardTransformControls() && !modalTransformState.active) return;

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
            if (modalTransformState.active && modalTransformState.numericText) return;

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
            const precisionFactor = event.shiftKey ? VIEWPORT_TRANSFORM_PRECISION_FACTOR : 1;

            window.worldDelta.subVectors(window.intersectionPoint, window.previousPoint);
            window.previousPoint.copy(window.intersectionPoint);

            window.axisVector.set(0, 0, 0);
            if (window.selectedAxis === 'X') window.axisVector.x = 1;
            if (window.selectedAxis === 'Y') window.axisVector.y = 1;
            if (window.selectedAxis === 'Z') window.axisVector.z = 1;

            if (window.selectedAxis === 'SCREEN') {
                getViewportCamera().getWorldDirection(window.axisVector);
                window.axisVector.negate(); // Axis points towards camera
            }

            // UNIFORM/PLANE SCALE: Use Screen X (Camera Right) as control axis
            if (window.currentMode === 'scale' && (window.selectedAxis === 'XYZ' || window.selectedAxis === 'XZ')) {
                const camDir = new THREE.Vector3();
                getViewportCamera().getWorldDirection(camDir);
                const camRight = new THREE.Vector3().crossVectors(camDir, getViewportCamera().up).normalize();
                window.axisVector.copy(camRight);
            }
            if (window.currentMode === 'scale' && (window.selectedAxis === 'XY' || window.selectedAxis === 'YZ')) {
                const camDir = new THREE.Vector3();
                getViewportCamera().getWorldDirection(camDir);
                const camRight = new THREE.Vector3().crossVectors(camDir, getViewportCamera().up).normalize();
                window.axisVector.copy(camRight);
            }

            // Apply Local Orientation for standard axes (Not SCREEN, Not XYZ)
            const useLocalAxis = (window.isLocal === true)
                || (modalTransformState.active && modalTransformState.axisSpace === 'local');
            if (useLocalAxis && window.selectedAxis !== 'XYZ' && window.selectedAxis !== 'SCREEN') {
                orientActiveAxisToWorld(window.axisVector);
            }
            if (window.currentMode === 'rotate'
                && (window.selectedAxis === 'X' || window.selectedAxis === 'Y' || window.selectedAxis === 'Z')
                && window.dragRotationAxisWorld
                && window.dragRotationAxisWorld.lengthSq() > 1e-8) {
                window.axisVector.copy(window.dragRotationAxisWorld);
            }
            if (window.currentMode === 'rotate') {
                let rotationAmount = 0;

                if (window.selectedAxis === 'ROTATE_TRACKBALL') {
                    if (!applyTrackballRotateFromPointer(event, snapEnabled, rotateSnapStep, precisionFactor)) return;
                    return;
                }
                if (window.selectedAxis === 'XYZ' || window.selectedAxis === 'ROTATE_CENTER') {
                    if (!applyCenterRotateFromPointer(event, snapEnabled, rotateSnapStep, precisionFactor)) return;
                    return;
                }

                // Blender-style rotate: cursor orbits around pivot in screen space.
                const orbitDelta = computeScreenOrbitRotationDelta(event);
                if (orbitDelta == null) return;
                if (window.selectedAxis === 'SCREEN') {
                    rotationAmount = -orbitDelta;
                } else {
                    const axisDir = window.axisVector.clone().normalize();
                    const targetWorldPosition = new THREE.Vector3();
                    window.activeGizmo.target.getWorldPosition(targetWorldPosition);
                    const toCamera = new THREE.Vector3().subVectors(
                        getViewportCamera().position,
                        targetWorldPosition
                    ).normalize();
                    const facingSign = axisDir.dot(toCamera) >= 0 ? 1 : -1;
                    rotationAmount = -orbitDelta * facingSign;
                }
                rotationAmount *= precisionFactor;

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

                applyWorldRotationToSelection(window.axisVector, rotationAmount);

            } else {
                // The moveAmount is calculated here for constrained movement, but not used for XYZ or XZ plane
                // const moveAmount = window.worldDelta.dot(window.axisVector.normalize());

                if (window.currentMode === 'translate') {
                    const isMultiSelection = window.activeGizmo.target.name === 'MultiSelectionProxy'
                        && getSelectedObjectUUIDs().length > 1;
                    const selectedWorldEntries = isMultiSelection
                        ? captureWorldTransformEntries()
                        : [];
                    let moveVector;
                    if (window.selectedAxis === 'XYZ') {
                        // SCREEN-SPACE PAN: Use full 3D world delta
                        moveVector = window.worldDelta.clone();
                    } else if (window.selectedAxis === 'XZ' || window.selectedAxis === 'XY' || window.selectedAxis === 'YZ') {
                        // Horizontal plane movement (Local or World)
                        const upVector = new THREE.Vector3(0, 1, 0);
                        if (window.selectedAxis === 'XY') upVector.set(0, 0, 1);
                        if (window.selectedAxis === 'YZ') upVector.set(1, 0, 0);
                        if (useLocalAxis) orientActiveAxisToWorld(upVector);

                        // Movement is the full worldDelta minus the component along the normal (upVector)
                        const verticalComponent = upVector.clone().multiplyScalar(window.worldDelta.dot(upVector));
                        moveVector = window.worldDelta.clone().sub(verticalComponent);
                    } else {
                        // CONSTRAINED MOVEMENT: Project delta onto axis
                        const moveAmount = window.worldDelta.dot(window.axisVector.normalize()); // Recalculate here
                        moveVector = window.axisVector.clone().multiplyScalar(moveAmount);
                    }
                    moveVector.multiplyScalar(precisionFactor);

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

                    const appliedMoveVector = translateTargetInWorld(window.activeGizmo.target, moveVector);

                    // Multi-selection Propagator - Translate
                    if (isMultiSelection) {
                        selectedWorldEntries.forEach((entry) => {
                            setTargetWorldPosition(
                                entry.target,
                                entry.worldPosition.clone().add(appliedMoveVector)
                            );
                        });
                    }
                }
                else if (window.currentMode === 'scale') {
                    const isMultiSelection = window.activeGizmo.target.name === 'MultiSelectionProxy'
                        && getSelectedObjectUUIDs().length > 1;
                    const selectedWorldEntries = isMultiSelection
                        ? captureWorldTransformEntries()
                        : [];
                    const pivotWorld = new THREE.Vector3();
                    const pivotWorldQuaternion = new THREE.Quaternion();
                    if (isMultiSelection) {
                        window.activeGizmo.target.getWorldPosition(pivotWorld);
                        window.activeGizmo.target.getWorldQuaternion(pivotWorldQuaternion);
                    }
                    // Capture previous scale to calculate ratio
                    const prevScale = window.activeGizmo.target.scale.clone();

                    // Re-calculate moveAmount for scaling
                    const moveAmount = window.worldDelta.dot(window.axisVector.normalize()) * precisionFactor;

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
                    if (isMultiSelection) {
                        const scaleIndividually = window.transformPivotMode === 'individual';
                        // Calculate ratios (avoid div by zero, default to 1)
                        const rx = (prevScale.x === 0) ? 1 : (window.activeGizmo.target.scale.x / prevScale.x);
                        const ry = (prevScale.y === 0) ? 1 : (window.activeGizmo.target.scale.y / prevScale.y);
                        const rz = (prevScale.z === 0) ? 1 : (window.activeGizmo.target.scale.z / prevScale.z);
                        const scaleRatio = new THREE.Vector3(rx, ry, rz);
                        const inversePivotQuaternion = pivotWorldQuaternion.clone().invert();

                        selectedWorldEntries.forEach((entry) => {
                            const go = entry.object;
                            // IGNORE NON-SCALABLE OBJECTS
                            if (go.type === 'Camera' || go.type === 'GlobalLight' || go.type === 'DirectionalLight') return;
                            if (scaleIndividually) {
                                entry.target.position.copy(entry.localPosition);
                                entry.target.scale.copy(entry.localScale).multiply(scaleRatio);
                                entry.target.updateMatrixWorld(true);
                                return;
                            }
                            const nextWorldPosition = entry.worldPosition.clone()
                                .sub(pivotWorld)
                                .applyQuaternion(inversePivotQuaternion)
                                .multiply(scaleRatio)
                                .applyQuaternion(pivotWorldQuaternion)
                                .add(pivotWorld);
                            setTargetWorldTransform(
                                entry.target,
                                nextWorldPosition,
                                entry.worldQuaternion,
                                entry.worldScale.clone().multiply(scaleRatio)
                            );
                        });
                    }
                }

                window.__meshEditController?.updateTransformDrag?.();
                window.activeGizmo.updatePosition(window.isLocal);
                if (modalTransformState.active) {
                    updateModalAxisGuide();
                }

                // Sync physics while dragging so debug wireframes follow instantly
                if (window.activeGizmo.target.name === 'MultiSelectionProxy' && getSelectedObjectUUIDs().length > 1) {
                    getTransformableSelectedObjects().forEach(go => {
                        if (go.syncEditorTransform) go.syncEditorTransform();
                        else if (go.syncPhysicsToMesh) go.syncPhysicsToMesh();
                    });
                } else if (window.activeGizmo.target.userData && window.activeGizmo.target.userData.gameObject) {
                    const go = window.activeGizmo.target.userData.gameObject;
                    if (go.syncEditorTransform) go.syncEditorTransform();
                    else if (go.syncPhysicsToMesh) go.syncPhysicsToMesh();
                }
            }

            // Update Inspector values in real-time (efficient, no DOM recreation)
            if (window.updateInspectorValues) window.updateInspectorValues();
        });

        window.addEventListener('mouseup', (e) => {
            // Reset Highlight on mouse up (just in case)
            if (window.activeGizmo) setGizmoHighlight(window.activeGizmo, null);

            if (e && e.button === marqueeSelectionState.button && finishMarqueeSelection(e)) return;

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
            stopBoneCircleSelect();
            boneCircleSelectState.exitingRightClick = false;
            resetMarqueeSelectionState();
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
        inputModalNumericKey: (key) => inputModalNumericKey(key),
        startBoneCircleSelect: () => startBoneCircleSelect(),
        stopBoneCircleSelect: () => stopBoneCircleSelect(),
        isBoneCircleSelectActive: () => boneCircleSelectState.active,
        startBoxSelect: () => startBoxSelect(),
        stopBoxSelect: () => resetMarqueeSelectionState(),
        isBoxSelectActive: () => marqueeSelectionState.armed,
        setBoxSelectSpaceHeld: (held) => { marqueeSelectionState.spaceHeld = held === true; },
        setModalAxis: (axisToken) => setModalAxis(axisToken),
        setModalAxisConstraint: (axisToken) => setModalAxisConstraint(axisToken),
        setModalAxisExclusion: (axisToken) => setModalAxisExclusion(axisToken),
        openViewportContextMenuFromKeyboard: (triggerEvent = null) => openViewportContextMenuFromKeyboard(triggerEvent),
        isModalTransformActive: () => modalTransformState.active === true,
        getModalTransformMode: () => modalTransformState.mode,
        installGlobals() {
            windowRef.captureTransform = captureTransform;
            windowRef.startViewportModalTransform = (mode, triggerEvent = null) => startModalTransform(mode, triggerEvent);
            windowRef.confirmViewportModalTransform = () => confirmModalTransform();
            windowRef.cancelViewportModalTransform = () => cancelModalTransform();
            windowRef.inputViewportModalTransformNumber = (key) => inputModalNumericKey(key);
            windowRef.setViewportModalTransformAxisRaw = (axisToken) => setModalAxis(axisToken);
            windowRef.setViewportModalTransformAxis = (axisToken) => setModalAxisConstraint(axisToken);
            windowRef.setViewportModalTransformAxisExclusion = (axisToken) => setModalAxisExclusion(axisToken);
            windowRef.openViewportObjectContextMenuFromKey = (triggerEvent = null) => openViewportContextMenuFromKeyboard(triggerEvent);
            windowRef.isViewportModalTransformActive = () => modalTransformState.active === true;
            windowRef.getViewportModalTransformMode = () => modalTransformState.mode;
            windowRef.startViewportBoneCircleSelect = () => startBoneCircleSelect();
            windowRef.stopViewportBoneCircleSelect = () => stopBoneCircleSelect();
            windowRef.isViewportBoneCircleSelectActive = () => boneCircleSelectState.active;
            windowRef.startViewportBoxSelect = () => startBoxSelect();
            windowRef.stopViewportBoxSelect = () => resetMarqueeSelectionState();
            windowRef.isViewportBoxSelectActive = () => marqueeSelectionState.armed;
            windowRef.setViewportBoxSelectSpaceHeld = (held) => { marqueeSelectionState.spaceHeld = held === true; };
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__viewportInteractionController = controller;
    setEditorContextValue('viewportInteractionController', controller);
    return controller;
}
