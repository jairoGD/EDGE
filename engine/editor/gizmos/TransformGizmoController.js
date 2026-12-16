import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import { notifyDirectTransformCommit } from '../animation/DirectTransformCommit.js?v=1';

const CONTEXT_ACTION_SHOW_EVENT = 'editor-context-action';
const GIZMO_LAYER = 1;
const TRANSFORM_PRECISION_FACTOR = 0.1;
const TRANSFORM_PIVOT_MODES = new Set(['active', 'median', 'individual']);
const TRANSFORM_PIVOT_LABELS = {
    active: 'Active Element',
    median: 'Median Point',
    individual: 'Individual Origins'
};

const WINDOW_STATE_KEYS = [
    'activeGizmo',
    'positionGizmo',
    'rotationGizmo',
    'scaleGizmo',
    'currentMode',
    'isDynamicTransformMode',
    'isDragging',
    'isLocal',
    'transformPivotMode',
    'selectedAxis',
    'startTransform',
    'dragPlane',
    'intersectionPoint',
    'previousPoint',
    'worldDelta',
    'axisVector',
    'multiSelectionProxy',
    'isSnapEnabled',
    'snapSettings',
    'standardTransformControls'
];

function ensureWindowStateProxy(windowRef, state, key) {
    const currentDescriptor = Object.getOwnPropertyDescriptor(windowRef, key);
    if (currentDescriptor && currentDescriptor.get && currentDescriptor.set) return;

    Object.defineProperty(windowRef, key, {
        configurable: true,
        enumerable: true,
        get() {
            return state[key];
        },
        set(value) {
            state[key] = value;
        }
    });
}

function ensureWindowStateProxies(windowRef, state) {
    WINDOW_STATE_KEYS.forEach((key) => ensureWindowStateProxy(windowRef, state, key));
}

function sanitizePositive(value, fallback, min = 1e-6) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return fallback;
    return Math.max(min, numeric);
}

function normalizeSnapSettings(current = {}, patch = {}) {
    const base = current && typeof current === 'object' ? current : {};
    const next = patch && typeof patch === 'object' ? patch : {};
    return {
        moveStep: sanitizePositive(next.moveStep, sanitizePositive(base.moveStep, 1)),
        rotateStep: sanitizePositive(next.rotateStep, sanitizePositive(base.rotateStep, Math.PI / 4)),
        scaleStep: sanitizePositive(next.scaleStep, sanitizePositive(base.scaleStep, 1)),
        moveResponsiveness: sanitizePositive(next.moveResponsiveness, sanitizePositive(base.moveResponsiveness, 1)),
        scaleResponsiveness: sanitizePositive(next.scaleResponsiveness, sanitizePositive(base.scaleResponsiveness, 1))
    };
}

function transformsMatch(a, b, epsilon = 1e-8) {
    if (!a || !b) return false;
    return a.position.distanceToSquared(b.position) <= epsilon
        && Math.abs(a.rotation.x - b.rotation.x) <= epsilon
        && Math.abs(a.rotation.y - b.rotation.y) <= epsilon
        && Math.abs(a.rotation.z - b.rotation.z) <= epsilon
        && a.scale.distanceToSquared(b.scale) <= epsilon;
}

function isEditorBoneObject(object) {
    return object?.isVirtual === true && object.type === 'Bone' && object.mesh?.isBone === true;
}

export function getBoneMedianPivotContributors(selectedObjects = []) {
    const objects = Array.isArray(selectedObjects) ? selectedObjects.filter(Boolean) : [];
    const selectedBoneTargets = new Set(objects
        .filter(isEditorBoneObject)
        .map((object) => object.mesh));
    if (!selectedBoneTargets.size) return objects;

    return objects.filter((object) => {
        if (!isEditorBoneObject(object)) return true;
        let ancestor = object.mesh.parent;
        while (ancestor?.isBone === true) {
            if (selectedBoneTargets.has(ancestor)) return false;
            ancestor = ancestor.parent;
        }
        return true;
    });
}

export function createTransformGizmoController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;
    const THREERef = options.THREE || globalThis.THREE;

    if (!windowRef || !documentRef || !THREERef) return null;
    if (windowRef.__transformGizmoController) return windowRef.__transformGizmoController;

    const state = {
        activeGizmo: null,
        positionGizmo: null,
        rotationGizmo: null,
        scaleGizmo: null,
        standardGizmo: null,
        standardTransformControls: null,
        transformHelper: null,
        dragSession: null,
        currentMode: 'translate',
        isDynamicTransformMode: false,
        isDragging: false,
        isLocal: false,
        transformPivotMode: 'median',
        selectedAxis: null,
        startTransform: null,
        dragPlane: new THREERef.Plane(),
        intersectionPoint: new THREERef.Vector3(),
        previousPoint: new THREERef.Vector3(),
        worldDelta: new THREERef.Vector3(),
        axisVector: new THREERef.Vector3(),
        multiSelectionProxy: null,
        isSnapEnabled: false,
        modifierSnapActive: false,
        modifierPrecisionActive: false,
        snapSettings: normalizeSnapSettings()
    };

    ensureWindowStateProxies(windowRef, state);

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getSingleSelectedUUID = () => (typeof options.getSingleSelectedUUID === 'function' ? options.getSingleSelectedUUID() : null);
    const getSelectedObjects = () => (typeof options.getSelectedObjects === 'function' ? options.getSelectedObjects() : []);
    const getPreviewTargetUUID = () => {
        if (typeof options.getPreviewTargetUUID === 'function') return options.getPreviewTargetUUID();
        return windowRef.lockedInspectorUUID || getSingleSelectedUUID();
    };
    const getTransformableSelection = () => getSelectedObjects().filter((object) => (
        object
        && object.type !== 'Terrain'
        && object.editorTransformLocked !== true
        && !(object.isVirtual && object.type !== 'Bone' && object.isEditorIKHandle !== true)
    ));

    function captureTransform(object) {
        if (typeof windowRef.captureTransform === 'function') {
            return windowRef.captureTransform(object);
        }
        const target = object && (object.mesh || object);
        if (!target) return null;
        return {
            position: target.position.clone(),
            rotation: target.rotation.clone(),
            scale: target.scale.clone()
        };
    }

    function syncLocalSpaceToolbarButton() {
        const checkbox = documentRef.getElementById('chk-local');
        const localButton = documentRef.getElementById('btn-local-space');
        const localEnabled = checkbox ? checkbox.checked === true : state.isLocal === true;
        state.isLocal = localEnabled;

        if (localButton) {
            if (localEnabled) localButton.classList.add('active');
            else localButton.classList.remove('active');
            localButton.setAttribute('aria-pressed', localEnabled ? 'true' : 'false');
            localButton.setAttribute('title', localEnabled ? 'Local Space' : 'Global Space');
            localButton.style.setProperty(
                '--toolbar-gizmo-icon',
                localEnabled
                    ? "url('engine/editor/ui/icons/local.svg')"
                    : "url('engine/editor/ui/icons/global.svg')"
            );
        }

        applyStandardControlSettings();
    }

    function closeTransformPivotMenu() {
        const menu = documentRef.getElementById('transform-pivot-menu');
        const button = documentRef.getElementById('btn-transform-pivot');
        if (menu) menu.classList.remove('is-open');
        if (button) button.setAttribute('aria-expanded', 'false');
    }

    function syncTransformPivotToolbar() {
        const mode = TRANSFORM_PIVOT_MODES.has(state.transformPivotMode)
            ? state.transformPivotMode
            : 'median';
        const label = TRANSFORM_PIVOT_LABELS[mode];
        const button = documentRef.getElementById('btn-transform-pivot');
        if (button) {
            button.setAttribute('title', `Pivot Point: ${label}`);
            button.setAttribute('aria-label', `Pivot Point: ${label}`);
            button.style.setProperty(
                '--toolbar-gizmo-icon',
                `url('engine/editor/ui/icons/pivot-${mode}.svg')`
            );
        }

        const menu = documentRef.getElementById('transform-pivot-menu');
        if (!menu || typeof menu.querySelectorAll !== 'function') return;
        menu.querySelectorAll('[data-pivot-mode]').forEach((option) => {
            const active = option.dataset.pivotMode === mode;
            option.classList.toggle('is-active', active);
            option.setAttribute('aria-checked', active ? 'true' : 'false');
        });
    }

    function toggleTransformPivotMenu(event = null) {
        if (event && typeof event.stopPropagation === 'function') event.stopPropagation();
        const menu = documentRef.getElementById('transform-pivot-menu');
        const button = documentRef.getElementById('btn-transform-pivot');
        if (!menu) return false;
        const open = !menu.classList.contains('is-open');
        menu.classList.toggle('is-open', open);
        if (button) button.setAttribute('aria-expanded', open ? 'true' : 'false');
        return open;
    }

    function setTransformPivotMode(mode) {
        const normalized = String(mode || '').trim().toLowerCase();
        if (!TRANSFORM_PIVOT_MODES.has(normalized)) return state.transformPivotMode;
        state.transformPivotMode = normalized;
        syncTransformPivotToolbar();
        closeTransformPivotMenu();
        updateGizmoVisibility();
        if (typeof windowRef.dispatchEvent === 'function') {
            windowRef.dispatchEvent(new CustomEvent('editor-transform-pivot-changed', {
                detail: { mode: normalized }
            }));
        }
        return state.transformPivotMode;
    }

    function bindTransformPivotMenuEvents() {
        if (windowRef.__transformPivotMenuEventsBound) return;
        if (typeof documentRef.addEventListener === 'function') {
            documentRef.addEventListener('pointerdown', (event) => {
                const control = event?.target?.closest?.('.viewport-pivot-control');
                if (!control) closeTransformPivotMenu();
            });
            documentRef.addEventListener('keydown', (event) => {
                if (event?.key === 'Escape') closeTransformPivotMenu();
            });
        }
        windowRef.__transformPivotMenuEventsBound = true;
    }

    function refreshTransformToolbarButtons() {
        const buttons = [
            documentRef.getElementById('btn-translate'),
            documentRef.getElementById('btn-rotate'),
            documentRef.getElementById('btn-scale'),
            documentRef.getElementById('btn-dynamic')
        ];
        buttons.forEach((button) => button && button.classList.remove('active'));

        const dynamicButton = documentRef.getElementById('btn-dynamic');
        if (dynamicButton) {
            dynamicButton.setAttribute('aria-pressed', state.isDynamicTransformMode ? 'true' : 'false');
            if (state.isDynamicTransformMode) dynamicButton.classList.add('active');
        }

        const snapButton = documentRef.getElementById('btn-snap');
        if (snapButton) {
            if (state.isSnapEnabled) snapButton.classList.add('active');
            else snapButton.classList.remove('active');
        }

        syncLocalSpaceToolbarButton();
        syncTransformPivotToolbar();
        if (state.isDynamicTransformMode) return;

        const activeId = state.currentMode === 'rotate'
            ? 'btn-rotate'
            : (state.currentMode === 'scale' ? 'btn-scale' : 'btn-translate');
        const activeButton = documentRef.getElementById(activeId);
        if (activeButton) activeButton.classList.add('active');
    }

    function applyStandardControlSettings() {
        const controls = state.standardTransformControls;
        if (!controls) return;
        const snapActive = state.isSnapEnabled || state.modifierSnapActive;
        controls.setMode(state.currentMode);
        controls.setSpace(state.isLocal ? 'local' : 'world');
        controls.setTranslationSnap(snapActive ? state.snapSettings.moveStep : null);
        controls.setRotationSnap(snapActive ? state.snapSettings.rotateStep : null);
        controls.setScaleSnap(snapActive ? state.snapSettings.scaleStep : null);
    }

    function setModifierSnapActive(active) {
        const nextActive = active === true;
        if (state.modifierSnapActive === nextActive) return;
        state.modifierSnapActive = nextActive;
        if (nextActive && state.dragSession) state.dragSession.snapApplied = true;
        applyStandardControlSettings();
    }

    function setModifierPrecisionActive(active) {
        state.modifierPrecisionActive = active === true;
    }

    function bindModifierSnapEvents(domElement) {
        if (windowRef.__standardTransformModifierSnapBound) return;

        const syncPointerModifier = (event) => {
            setModifierSnapActive(event && event.ctrlKey === true);
            setModifierPrecisionActive(event && event.shiftKey === true);
        };
        const releasePointerModifier = () => {
            setModifierSnapActive(false);
            setModifierPrecisionActive(false);
        };

        if (domElement && typeof domElement.addEventListener === 'function') {
            // Capture makes the snap state available before TransformControls
            // processes the same pointer movement.
            domElement.addEventListener('pointerdown', syncPointerModifier, true);
            domElement.addEventListener('pointermove', syncPointerModifier, true);
            domElement.addEventListener('pointerup', releasePointerModifier, true);
            domElement.addEventListener('pointercancel', releasePointerModifier, true);
        }
        if (typeof windowRef.addEventListener === 'function') {
            windowRef.addEventListener('keydown', (event) => {
                if (event && event.key === 'Control') setModifierSnapActive(true);
                if (event && event.key === 'Shift') setModifierPrecisionActive(true);
            }, true);
            windowRef.addEventListener('keyup', (event) => {
                if (event && event.key === 'Control') setModifierSnapActive(false);
                if (event && event.key === 'Shift') setModifierPrecisionActive(false);
            }, true);
            windowRef.addEventListener('blur', releasePointerModifier);
        }

        windowRef.__standardTransformModifierSnapBound = true;
    }

    function capturePrecisionTransform(target) {
        if (!target) return null;
        return {
            lastRawPosition: target.position.clone(),
            lastRawQuaternion: target.quaternion.clone(),
            lastRawScale: target.scale.clone(),
            appliedPosition: target.position.clone(),
            appliedQuaternion: target.quaternion.clone(),
            appliedScale: target.scale.clone()
        };
    }

    function applyStandardDragPrecision() {
        const session = state.dragSession;
        const target = session && session.precisionTarget;
        const precision = session && session.precisionState;
        if (!target || !precision) return;

        const factor = state.modifierPrecisionActive ? TRANSFORM_PRECISION_FACTOR : 1;
        const rawPosition = target.position.clone();
        const rawQuaternion = target.quaternion.clone();
        const rawScale = target.scale.clone();

        precision.appliedPosition.add(
            rawPosition.clone().sub(precision.lastRawPosition).multiplyScalar(factor)
        );
        precision.appliedScale.add(
            rawScale.clone().sub(precision.lastRawScale).multiplyScalar(factor)
        );

        const quaternionDelta = precision.lastRawQuaternion.clone().invert().multiply(rawQuaternion);
        const appliedQuaternionDelta = new THREERef.Quaternion();
        if (factor < 1) appliedQuaternionDelta.slerp(quaternionDelta, factor);
        else appliedQuaternionDelta.copy(quaternionDelta);
        precision.appliedQuaternion.multiply(appliedQuaternionDelta).normalize();

        precision.lastRawPosition.copy(rawPosition);
        precision.lastRawQuaternion.copy(rawQuaternion);
        precision.lastRawScale.copy(rawScale);
        target.position.copy(precision.appliedPosition);
        target.quaternion.copy(precision.appliedQuaternion);
        target.scale.copy(precision.appliedScale);
        target.updateMatrixWorld(true);
    }

    function createStandardGizmoAdapter(controls, helper) {
        const adapter = new THREERef.Object3D();
        adapter.name = 'StandardTransformGizmoAdapter';
        adapter.isStandardTransformGizmo = true;
        adapter.controls = controls;
        adapter.helper = helper;
        adapter.target = null;
        adapter._visible = false;

        Object.defineProperty(adapter, 'visible', {
            configurable: true,
            enumerable: true,
            get() {
                return adapter._visible;
            },
            set(value) {
                adapter._visible = !!value && !!adapter.target && getEngine()?.editorViewportGizmosVisible !== false;
                helper.visible = adapter._visible;
                controls.enabled = adapter._visible;
                if (!adapter._visible) controls.axis = null;
            }
        });

        adapter.attach = (target) => {
            adapter.target = target || null;
            if (!adapter.target) {
                adapter.detach();
                return;
            }
            controls.attach(adapter.target);
            adapter.updatePosition(state.isLocal);
            adapter.visible = true;
        };
        adapter.detach = () => {
            controls.detach();
            adapter.target = null;
            adapter._visible = false;
            helper.visible = false;
            controls.enabled = false;
            controls.axis = null;
        };
        adapter.updatePosition = (isLocal = state.isLocal) => {
            if (!adapter.target) return;
            adapter.target.updateMatrixWorld(true);
            if (typeof adapter.target.getWorldPosition === 'function') {
                adapter.target.getWorldPosition(adapter.position);
            }
            if (isLocal && typeof adapter.target.getWorldQuaternion === 'function') {
                adapter.target.getWorldQuaternion(adapter.quaternion);
            } else {
                adapter.quaternion.identity();
            }
            adapter.updateMatrixWorld(true);
        };
        adapter.updateScale = (camera) => {
            if (!camera) return;
            controls.camera = camera;
            const gizmoScale = Math.max(0.25, Number(windowRef.GIZMO_SCALE_FACTOR) || 1);
            controls.setSize(0.8 * gizmoScale);
            if (adapter.target && camera.position) {
                const distance = adapter.position.distanceTo(camera.position);
                const visualScale = Math.max(1e-6, distance * 0.17 * gizmoScale);
                adapter.scale.setScalar(visualScale);
                adapter.updateMatrixWorld(true);
            }
        };
        adapter.setMode = (mode) => controls.setMode(mode);
        adapter.setSpace = (space) => controls.setSpace(space);
        return adapter;
    }

    function updateGizmoWithTarget(targetMesh) {
        const gizmo = state.standardGizmo;
        if (gizmo) gizmo.detach();

        if (!targetMesh || !gizmo) {
            state.activeGizmo = null;
            return;
        }

        const targetOwner = targetMesh.userData && targetMesh.userData.gameObject
            ? targetMesh.userData.gameObject
            : null;
        if ((targetOwner && (targetOwner.type === 'Terrain' || targetOwner.editorTransformLocked === true))
            || targetMesh.type === 'Terrain') {
            state.activeGizmo = null;
            return;
        }

        targetMesh.updateMatrixWorld(true);
        state.activeGizmo = gizmo;
        gizmo.setMode(state.currentMode);
        gizmo.attach(targetMesh);
        applyStandardControlSettings();
        if (state.isDynamicTransformMode) gizmo.visible = false;
    }

    function updateGizmoForMultiSelection(selectedObjects) {
        if (!selectedObjects || selectedObjects.length === 0) {
            updateGizmoWithTarget(null);
            return;
        }

        const engine = getEngine();
        if (!state.multiSelectionProxy) {
            state.multiSelectionProxy = new THREERef.Object3D();
            state.multiSelectionProxy.name = 'MultiSelectionProxy';
            if (engine && engine.scene) engine.scene.add(state.multiSelectionProxy);
        }

        const activeObject = selectedObjects[selectedObjects.length - 1] || null;
        const activeTarget = activeObject && (activeObject.mesh || activeObject);
        const pivotContributors = state.transformPivotMode === 'median'
            ? getBoneMedianPivotContributors(selectedObjects)
            : selectedObjects;
        const worldPosition = new THREERef.Vector3();
        const average = new THREERef.Vector3();
        let validCount = 0;
        pivotContributors.forEach((object) => {
            const target = object && (object.mesh || object);
            if (!target || typeof target.getWorldPosition !== 'function') return;
            target.updateMatrixWorld(true);
            target.getWorldPosition(worldPosition);
            average.add(worldPosition);
            validCount += 1;
        });
        if (validCount === 0) {
            updateGizmoWithTarget(null);
            return;
        }

        average.multiplyScalar(1 / validCount);
        if (state.transformPivotMode === 'active'
            && activeTarget
            && typeof activeTarget.getWorldPosition === 'function') {
            activeTarget.getWorldPosition(state.multiSelectionProxy.position);
        } else {
            state.multiSelectionProxy.position.copy(average);
        }
        state.multiSelectionProxy.scale.set(1, 1, 1);
        state.multiSelectionProxy.quaternion.identity();
        if (state.isLocal) {
            if (activeTarget && typeof activeTarget.getWorldQuaternion === 'function') {
                activeTarget.getWorldQuaternion(state.multiSelectionProxy.quaternion);
            }
        }
        state.multiSelectionProxy.updateMatrixWorld(true);
        updateGizmoWithTarget(state.multiSelectionProxy);
    }

    function updateGizmoVisibility() {
        const engine = getEngine();
        if (!engine) return;

        if (windowRef.__meshEditController?.isActive?.()) {
            windowRef.__meshEditController.refreshTransformGizmo();
            refreshTransformToolbarButtons();
            return;
        }

        const editableObjects = getTransformableSelection();
        if (editableObjects.length === 1) {
            const target = editableObjects[0];
            updateGizmoWithTarget(target.mesh || target);
        } else if (editableObjects.length > 1) {
            updateGizmoForMultiSelection(editableObjects);
        } else {
            updateGizmoWithTarget(null);
        }
        if (state.isDynamicTransformMode && state.standardGizmo) {
            state.standardGizmo.visible = false;
        }
        refreshTransformToolbarButtons();
    }

    function captureStandardDragSession() {
        const selectedObjects = getTransformableSelection();
        const entries = selectedObjects.map((object) => {
            const target = object.mesh || object;
            target.updateMatrixWorld(true);
            const startWorldPosition = new THREERef.Vector3();
            const startWorldQuaternion = new THREERef.Quaternion();
            const startWorldScale = new THREERef.Vector3();
            target.matrixWorld.decompose(startWorldPosition, startWorldQuaternion, startWorldScale);
            let hierarchyDepth = 0;
            let ancestor = target.parent;
            while (ancestor) {
                hierarchyDepth += 1;
                ancestor = ancestor.parent;
            }
            return {
                object,
                target,
                startTransform: captureTransform(object),
                startLocalPosition: target.position.clone(),
                startLocalQuaternion: target.quaternion.clone(),
                startLocalScale: target.scale.clone(),
                startWorldMatrix: target.matrixWorld.clone(),
                startWorldPosition,
                startWorldQuaternion,
                startWorldScale,
                hierarchyDepth
            };
        })
            .filter((entry) => entry.startTransform)
            .sort((a, b) => a.hierarchyDepth - b.hierarchyDepth);

        const proxy = state.standardGizmo && state.standardGizmo.target;
        const isMulti = !!(proxy && proxy.name === 'MultiSelectionProxy' && entries.length > 1);
        if (isMulti) proxy.updateMatrixWorld(true);
        const precisionTarget = isMulti ? proxy : (entries[0] && entries[0].target);

        const proxyStartWorldPosition = new THREERef.Vector3();
        const proxyStartWorldQuaternion = new THREERef.Quaternion();
        const proxyStartWorldScale = new THREERef.Vector3(1, 1, 1);
        if (isMulti) {
            proxy.matrixWorld.decompose(proxyStartWorldPosition, proxyStartWorldQuaternion, proxyStartWorldScale);
        }

        state.dragSession = {
            entries,
            isMulti,
            pivotMode: state.transformPivotMode,
            snapApplied: state.isSnapEnabled || state.modifierSnapActive,
            proxyStartWorldMatrix: isMulti ? proxy.matrixWorld.clone() : null,
            proxyStartWorldPosition,
            proxyStartWorldQuaternion,
            proxyStartWorldScale,
            precisionTarget,
            precisionState: capturePrecisionTransform(precisionTarget)
        };
        state.startTransform = entries.length === 1
            ? entries[0].startTransform
            : entries.map((entry) => ({ uuid: entry.object.uuid, data: entry.startTransform }));
    }

    function applyMultiSelectionDelta() {
        const session = state.dragSession;
        const proxy = state.standardGizmo && state.standardGizmo.target;
        if (!session || !session.isMulti || !proxy || !session.proxyStartWorldMatrix) return;

        proxy.updateMatrixWorld(true);
        const inverseStart = session.proxyStartWorldMatrix.clone().invert();
        const deltaMatrix = proxy.matrixWorld.clone().multiply(inverseStart);
        const parentInverse = new THREERef.Matrix4();
        const localMatrix = new THREERef.Matrix4();
        const desiredWorldMatrix = new THREERef.Matrix4();
        const individualOrigins = session.pivotMode === 'individual';
        const currentProxyPosition = new THREERef.Vector3();
        const currentProxyQuaternion = new THREERef.Quaternion();
        const currentProxyScale = new THREERef.Vector3();
        proxy.matrixWorld.decompose(currentProxyPosition, currentProxyQuaternion, currentProxyScale);
        const translationDelta = currentProxyPosition.clone().sub(session.proxyStartWorldPosition);
        const rotationDelta = currentProxyQuaternion.clone()
            .multiply(session.proxyStartWorldQuaternion.clone().invert())
            .normalize();
        const scaleRatio = new THREERef.Vector3(
            Math.abs(session.proxyStartWorldScale.x) > 1e-8 ? currentProxyScale.x / session.proxyStartWorldScale.x : 1,
            Math.abs(session.proxyStartWorldScale.y) > 1e-8 ? currentProxyScale.y / session.proxyStartWorldScale.y : 1,
            Math.abs(session.proxyStartWorldScale.z) > 1e-8 ? currentProxyScale.z / session.proxyStartWorldScale.z : 1
        );

        const resolveInheritedWorldPosition = (entry) => {
            const position = entry.startLocalPosition.clone();
            if (entry.target.parent && typeof entry.target.parent.localToWorld === 'function') {
                entry.target.parent.updateMatrixWorld(true);
                return entry.target.parent.localToWorld(position);
            }
            return position;
        };

        const resolveInheritedWorldQuaternion = (entry) => {
            const quaternion = entry.startLocalQuaternion.clone();
            if (entry.target.parent && typeof entry.target.parent.getWorldQuaternion === 'function') {
                entry.target.parent.updateMatrixWorld(true);
                const parentWorldQuaternion = new THREERef.Quaternion();
                entry.target.parent.getWorldQuaternion(parentWorldQuaternion);
                quaternion.premultiply(parentWorldQuaternion);
            }
            return quaternion.normalize();
        };

        session.entries.forEach((entry) => {
            const target = entry.target;
            let newWorldMatrix;
            if (individualOrigins && state.currentMode === 'translate') {
                desiredWorldMatrix.compose(
                    entry.startWorldPosition.clone().add(translationDelta),
                    entry.startWorldQuaternion,
                    entry.startWorldScale
                );
                newWorldMatrix = desiredWorldMatrix;
            } else if (individualOrigins && state.currentMode === 'rotate') {
                desiredWorldMatrix.compose(
                    resolveInheritedWorldPosition(entry),
                    rotationDelta.clone().multiply(resolveInheritedWorldQuaternion(entry)),
                    entry.startWorldScale
                );
                newWorldMatrix = desiredWorldMatrix;
            } else if (individualOrigins && state.currentMode === 'scale') {
                target.position.copy(entry.startLocalPosition);
                target.quaternion.copy(entry.startLocalQuaternion);
                target.scale.copy(entry.startLocalScale).multiply(scaleRatio);
                target.updateMatrixWorld(true);
                return;
            } else {
                newWorldMatrix = deltaMatrix.clone().multiply(entry.startWorldMatrix);
            }
            if (target.parent) {
                target.parent.updateMatrixWorld(true);
                parentInverse.copy(target.parent.matrixWorld).invert();
                localMatrix.multiplyMatrices(parentInverse, newWorldMatrix);
            } else {
                localMatrix.copy(newWorldMatrix);
            }
            localMatrix.decompose(target.position, target.quaternion, target.scale);
            target.updateMatrixWorld(true);
        });
    }

    function syncDraggedObjects() {
        const session = state.dragSession;
        if (!session) return;
        session.entries.forEach((entry) => {
            if (entry.object && typeof entry.object.syncEditorTransform === 'function') {
                entry.object.syncEditorTransform();
            } else if (entry.object && typeof entry.object.syncPhysicsToMesh === 'function') {
                entry.object.syncPhysicsToMesh();
            }
        });
        if (typeof windowRef.updateInspectorValues === 'function') windowRef.updateInspectorValues();
    }

    function commitStandardDrag() {
        const session = state.dragSession;
        const engine = getEngine();
        const history = windowRef.historyRef;
        const SetTransformCommand = options.SetTransformCommand || windowRef.SetTransformCommand;
        const CompositeCommand = options.CompositeCommand || windowRef.CompositeCommand;
        if (!session || !engine || !history || !SetTransformCommand) return;

        const commands = [];
        session.entries.forEach((entry) => {
            const endTransform = captureTransform(entry.object);
            if (!endTransform || transformsMatch(entry.startTransform, endTransform)) return;
            commands.push(new SetTransformCommand(engine, entry.object.uuid, entry.startTransform, endTransform));
        });

        if (commands.length && notifyDirectTransformCommit(windowRef, session.entries.map((entry) => entry.object))) return;

        if (commands.length === 1) {
            history.execute(commands[0]);
        } else if (commands.length > 1 && CompositeCommand) {
            history.execute(new CompositeCommand('Multi-Transform', commands));
        }
    }

    function finishStandardDrag() {
        const snapApplied = state.dragSession && state.dragSession.snapApplied === true;
        commitStandardDrag();
        state.dragSession = null;
        state.startTransform = null;
        state.selectedAxis = null;
        setStandardDragging(false);

        if (snapApplied && typeof windowRef.dispatchEvent === 'function') {
            windowRef.dispatchEvent(new CustomEvent(CONTEXT_ACTION_SHOW_EVENT, {
                detail: {
                    action: 'snap',
                    mode: state.currentMode,
                    settings: getSnapSettings()
                }
            }));
        }
        if (state.standardGizmo) state.standardGizmo.updatePosition(state.isLocal);
        if (typeof windowRef.refreshInspector === 'function') windowRef.refreshInspector();
        if (typeof windowRef.updateInspectorValues === 'function') windowRef.updateInspectorValues();
    }

    function setStandardDragging(value) {
        state.isDragging = value === true;
        // Published for consumers that must tell a viewport drag apart from an
        // external transform write (for example the Child Of constraint, which
        // folds drag deltas into the element's own transform).
        windowRef.editorTransformDragging = state.isDragging;
    }

    function bindStandardControlEvents(controls) {
        controls.addEventListener('mouseDown', () => {
            state.selectedAxis = controls.axis;
            setStandardDragging(true);
            if (windowRef.__meshEditController?.ownsTransformTarget?.(controls.object)) {
                windowRef.__meshEditController.beginTransformDrag();
                return;
            }
            captureStandardDragSession();
        });
        controls.addEventListener('objectChange', () => {
            if (windowRef.__meshEditController?.ownsTransformTarget?.(controls.object)) {
                windowRef.__meshEditController.updateTransformDrag();
                return;
            }
            applyStandardDragPrecision();
            applyMultiSelectionDelta();
            syncDraggedObjects();
        });
        controls.addEventListener('mouseUp', () => {
            if (windowRef.__meshEditController?.ownsTransformTarget?.(controls.object)) {
                windowRef.__meshEditController.endTransformDrag();
            }
            finishStandardDrag();
        });
        controls.addEventListener('dragging-changed', (event) => {
            setStandardDragging(event.value);
        });
    }

    function setDynamicMode(enabled = true) {
        const engine = getEngine();
        if (!engine) return false;

        state.isDynamicTransformMode = enabled === true;
        state.activeGizmo = state.standardGizmo;
        applyStandardControlSettings();
        updateGizmoVisibility();
        if (state.isDynamicTransformMode && state.standardGizmo) {
            state.standardGizmo.visible = false;
        }
        refreshTransformToolbarButtons();
        if (typeof windowRef.dispatchEvent === 'function') {
            windowRef.dispatchEvent(new CustomEvent('editor-transform-mode-changed', {
                detail: {
                    mode: state.isDynamicTransformMode ? 'dynamic' : state.currentMode,
                    dynamic: state.isDynamicTransformMode
                }
            }));
        }
        return state.isDynamicTransformMode;
    }

    function setMode(mode, setModeOptions = {}) {
        const engine = getEngine();
        if (!engine) return;
        if (mode === 'dynamic') return setDynamicMode(true);
        if (!['translate', 'rotate', 'scale'].includes(mode)) return;

        if (mode === 'scale') {
            const singleSelected = getSingleSelectedUUID();
            if (singleSelected) {
                const object = engine.gameObjects.find((gameObject) => gameObject.uuid === singleSelected);
                if (object && (object.type === 'Camera' || object.type === 'GlobalLight' || object.type === 'DirectionalLight')) {
                    console.warn(`Scale mode is disabled for ${object.type}`);
                    return;
                }
            }
        }

        const preserveDynamic = setModeOptions && setModeOptions.preserveDynamic === true;
        if (!preserveDynamic) state.isDynamicTransformMode = false;
        state.currentMode = mode;
        state.activeGizmo = state.standardGizmo;
        applyStandardControlSettings();
        refreshTransformToolbarButtons();
        updateGizmoVisibility();
        if (typeof windowRef.dispatchEvent === 'function') {
            windowRef.dispatchEvent(new CustomEvent('editor-transform-mode-changed', {
                detail: {
                    mode: state.isDynamicTransformMode ? 'dynamic' : mode,
                    transformMode: mode,
                    dynamic: state.isDynamicTransformMode
                }
            }));
        }
    }

    function toggleLocal() {
        syncLocalSpaceToolbarButton();
        updateGizmoVisibility();
    }

    function toggleSnap(forceEnabled = null) {
        if (typeof forceEnabled === 'boolean') state.isSnapEnabled = forceEnabled;
        else state.isSnapEnabled = !state.isSnapEnabled;
        applyStandardControlSettings();
        refreshTransformToolbarButtons();
        if (state.isSnapEnabled && typeof windowRef.dispatchEvent === 'function') {
            windowRef.dispatchEvent(new CustomEvent(CONTEXT_ACTION_SHOW_EVENT, {
                detail: {
                    action: 'snap',
                    mode: state.currentMode,
                    settings: getSnapSettings()
                }
            }));
        }
    }

    function getSnapSettings() {
        return { ...state.snapSettings };
    }

    function updateSnapSettings(partial = {}) {
        state.snapSettings = normalizeSnapSettings(state.snapSettings, partial);
        applyStandardControlSettings();
        return getSnapSettings();
    }

    function wrapEngineUpdate(engine) {
        if (!engine || engine.__transformGizmoUpdateWrapped) return;
        const originalUpdate = engine.update.bind(engine);
        engine.update = function () {
            if (originalUpdate) originalUpdate();
            if (state.activeGizmo && state.activeGizmo.visible && engine.camera) {
                state.activeGizmo.updateScale(engine.camera);
            }
            const previewTargetUUID = getPreviewTargetUUID();
            if (previewTargetUUID && typeof windowRef.updateCameraPreview === 'function') {
                windowRef.updateCameraPreview();
            }
        };
        engine.__transformGizmoUpdateWrapped = true;
    }

    function wrapCreateGameObject(engine) {
        if (!engine || engine.__transformGizmoCreateGameObjectWrapped) return;
        const originalCreateGameObject = engine.createGameObject.bind(engine);
        engine.createGameObject = function (name) {
            const object = originalCreateGameObject(name);
            updateGizmoVisibility();
            return object;
        };
        engine.__transformGizmoCreateGameObjectWrapped = true;
    }

    function installGlobals() {
        windowRef.updateGizmoWithTarget = updateGizmoWithTarget;
        windowRef.updateGizmoForMultiSelection = updateGizmoForMultiSelection;
        windowRef.refreshTransformToolbarButtons = refreshTransformToolbarButtons;
        windowRef.setMode = setMode;
        windowRef.setDynamicTransformMode = setDynamicMode;
        windowRef.toggleLocal = toggleLocal;
        windowRef.toggleTransformPivotMenu = toggleTransformPivotMenu;
        windowRef.setTransformPivotMode = setTransformPivotMode;
        windowRef.getTransformPivotMode = () => state.transformPivotMode;
        windowRef.toggleSnap = toggleSnap;
        windowRef.getSnapSettings = getSnapSettings;
        windowRef.updateSnapSettings = updateSnapSettings;
        windowRef.updateGizmoVisibility = updateGizmoVisibility;
        windowRef.initGizmos = initGizmos;
        return controller;
    }

    function initGizmos() {
        installGlobals();
        const engine = getEngine();
        if (!engine || state.standardTransformControls) return;

        const domElement = engine.canvas || documentRef.getElementById('gl-canvas');
        if (!domElement) {
            console.warn('TransformControls could not start because the viewport canvas was not found.');
            return;
        }

        const controls = new TransformControls(engine.camera, domElement);
        const helper = controls.getHelper();
        helper.name = 'ThreeTransformControlsHelper';
        helper.visible = false;
        helper.traverse((node) => node.layers.set(GIZMO_LAYER));
        controls.getRaycaster().layers.set(GIZMO_LAYER);
        controls.enabled = false;

        const adapter = createStandardGizmoAdapter(controls, helper);
        state.standardTransformControls = controls;
        // Also published on the window: viewport tools (gizmo hover, GPU
        // instance picking, Child Of dragging) read it from there.
        windowRef.standardTransformControls = controls;
        state.transformHelper = helper;
        state.standardGizmo = adapter;
        state.positionGizmo = adapter;
        state.rotationGizmo = adapter;
        state.scaleGizmo = adapter;
        state.activeGizmo = adapter;

        engine.gizmoScene.add(helper);
        bindStandardControlEvents(controls);
        bindModifierSnapEvents(domElement);
        bindTransformPivotMenuEvents();
        applyStandardControlSettings();
        wrapEngineUpdate(engine);
        wrapCreateGameObject(engine);
        setMode(state.isDynamicTransformMode ? 'dynamic' : state.currentMode);
    }

    const controller = {
        state,
        installGlobals,
        initGizmos,
        refreshTransformToolbarButtons,
        setMode,
        setDynamicMode,
        toggleLocal,
        toggleTransformPivotMenu,
        setTransformPivotMode,
        getTransformPivotMode: () => state.transformPivotMode,
        toggleSnap,
        getSnapSettings,
        updateSnapSettings,
        updateGizmoVisibility,
        updateGizmoWithTarget,
        updateGizmoForMultiSelection
    };

    installGlobals();
    windowRef.__transformGizmoController = controller;
    setEditorContextValue('transformGizmoController', controller);
    return controller;
}
