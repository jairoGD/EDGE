import { PositionGizmo } from './PositionGizmo.js?v=4';
import { RotationGizmo } from './RotationGizmo.js?v=4';
import { ScaleGizmo } from './ScaleGizmo.js?v=4';
import { setEditorContextValue } from '../app/EditorContext.js?v=1';

const CONTEXT_ACTION_SHOW_EVENT = 'editor-context-action';

const WINDOW_STATE_KEYS = [
    'activeGizmo',
    'positionGizmo',
    'rotationGizmo',
    'scaleGizmo',
    'currentMode',
    'isDragging',
    'isLocal',
    'selectedAxis',
    'startTransform',
    'dragPlane',
    'intersectionPoint',
    'previousPoint',
    'worldDelta',
    'axisVector',
    'multiSelectionProxy',
    'isSnapEnabled',
    'snapSettings'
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
        currentMode: 'translate',
        isDragging: false,
        isLocal: false,
        selectedAxis: null,
        startTransform: null,
        dragPlane: new THREERef.Plane(),
        intersectionPoint: new THREERef.Vector3(),
        previousPoint: new THREERef.Vector3(),
        worldDelta: new THREERef.Vector3(),
        axisVector: new THREERef.Vector3(),
        multiSelectionProxy: null,
        isSnapEnabled: false,
        snapSettings: normalizeSnapSettings()
    };

    ensureWindowStateProxies(windowRef, state);

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getSelectedUUIDs = () => (typeof options.getSelectedUUIDs === 'function' ? options.getSelectedUUIDs() : []);
    const getSingleSelectedUUID = () => (typeof options.getSingleSelectedUUID === 'function' ? options.getSingleSelectedUUID() : null);
    const getSelectedObjects = () => (typeof options.getSelectedObjects === 'function' ? options.getSelectedObjects() : []);
    const getPreviewTargetUUID = () => {
        if (typeof options.getPreviewTargetUUID === 'function') return options.getPreviewTargetUUID();
        return windowRef.lockedInspectorUUID || getSingleSelectedUUID();
    };

    function syncLocalSpaceToolbarButton() {
        const checkbox = documentRef.getElementById('chk-local');
        const localButton = documentRef.getElementById('btn-local-space');
        const localEnabled = checkbox ? checkbox.checked === true : state.isLocal === true;
        state.isLocal = localEnabled;

        if (!localButton) return;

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

    function refreshTransformToolbarButtons() {
        const buttons = [
            documentRef.getElementById('btn-translate'),
            documentRef.getElementById('btn-rotate'),
            documentRef.getElementById('btn-scale')
        ];
        buttons.forEach((button) => button && button.classList.remove('active'));

        const snapButton = documentRef.getElementById('btn-snap');
        if (snapButton) {
            if (state.isSnapEnabled) snapButton.classList.add('active');
            else snapButton.classList.remove('active');
        }

        syncLocalSpaceToolbarButton();

        const transformableSelection = getSelectedObjects().filter((object) => (
            object && object.type !== 'Terrain' && object.editorTransformLocked !== true
        ));
        if (transformableSelection.length === 0) return;

        const activeId = state.currentMode === 'rotate'
            ? 'btn-rotate'
            : (state.currentMode === 'scale' ? 'btn-scale' : 'btn-translate');
        const activeButton = documentRef.getElementById(activeId);
        if (activeButton) activeButton.classList.add('active');
    }

    function updateGizmoWithTarget(targetMesh) {
        if (state.positionGizmo) state.positionGizmo.detach();
        if (state.rotationGizmo) state.rotationGizmo.detach();
        if (state.scaleGizmo) state.scaleGizmo.detach();

        if (!targetMesh) {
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

        if (targetMesh.updateMatrixWorld) targetMesh.updateMatrixWorld(true);

        if (state.currentMode === 'translate' && state.positionGizmo) {
            state.activeGizmo = state.positionGizmo;
            state.positionGizmo.attach(targetMesh);
            state.positionGizmo.updatePosition(state.isLocal);
            return;
        }

        if (state.currentMode === 'rotate' && state.rotationGizmo) {
            state.activeGizmo = state.rotationGizmo;
            state.rotationGizmo.attach(targetMesh);
            state.rotationGizmo.updatePosition(state.isLocal);
            return;
        }

        if (state.currentMode === 'scale' && state.scaleGizmo) {
            state.activeGizmo = state.scaleGizmo;
            state.scaleGizmo.attach(targetMesh);
            state.scaleGizmo.updatePosition(state.isLocal);
            return;
        }

        state.activeGizmo = null;
    }

    function updateGizmoForMultiSelection(selectedObjs) {
        if (!selectedObjs || selectedObjs.length === 0) {
            updateGizmoWithTarget(null);
            return;
        }

        let avgX = 0;
        let avgY = 0;
        let avgZ = 0;

        selectedObjs.forEach((obj) => {
            const target = obj.mesh || obj;
            if (!target || !target.getWorldPosition) return;
            const position = target.getWorldPosition(new THREERef.Vector3());
            avgX += position.x;
            avgY += position.y;
            avgZ += position.z;
        });

        avgX /= selectedObjs.length;
        avgY /= selectedObjs.length;
        avgZ /= selectedObjs.length;

        const engine = getEngine();
        if (!state.multiSelectionProxy) {
            state.multiSelectionProxy = new THREERef.Object3D();
            state.multiSelectionProxy.name = 'MultiSelectionProxy';
            if (engine && engine.scene) engine.scene.add(state.multiSelectionProxy);
        }

        state.multiSelectionProxy.position.set(avgX, avgY, avgZ);
        updateGizmoWithTarget(state.multiSelectionProxy);
    }

    function updateGizmoVisibility() {
        const engine = getEngine();
        if (!engine) return;

        const selectedObjects = getSelectedObjects();
        const editableObjects = selectedObjects.filter((object) => (
            object.type !== 'Terrain'
            && object.editorTransformLocked !== true
            && !(object.isVirtual && object.type !== 'Bone')
        ));
        if (editableObjects.length === 1) {
            const target = editableObjects[0];
            updateGizmoWithTarget(target.mesh || target);
            refreshTransformToolbarButtons();
            return;
        }
        if (editableObjects.length > 1) {
            updateGizmoForMultiSelection(editableObjects);
            refreshTransformToolbarButtons();
            return;
        }

        updateGizmoWithTarget(null);
        refreshTransformToolbarButtons();
    }

    function setMode(mode) {
        const engine = getEngine();
        if (!engine) return;

        if (mode === 'scale') {
            const singleSelected = getSingleSelectedUUID();
            if (singleSelected) {
                const go = engine.gameObjects.find((gameObject) => gameObject.uuid === singleSelected);
                if (go && (go.type === 'Camera' || go.type === 'GlobalLight' || go.type === 'DirectionalLight')) {
                    console.warn(`Scale mode is disabled for ${go.type}`);
                    return;
                }
            }
        }

        state.currentMode = mode;
        if (mode === 'translate') state.activeGizmo = state.positionGizmo;
        if (mode === 'rotate') state.activeGizmo = state.rotationGizmo;
        if (mode === 'scale') state.activeGizmo = state.scaleGizmo;

        refreshTransformToolbarButtons();
        updateGizmoVisibility();
        if (typeof windowRef.dispatchEvent === 'function') {
            windowRef.dispatchEvent(new CustomEvent('editor-transform-mode-changed', { detail: { mode } }));
        }
    }

    function toggleLocal() {
        syncLocalSpaceToolbarButton();
        updateGizmoVisibility();
    }

    function toggleSnap(forceEnabled = null) {
        if (typeof forceEnabled === 'boolean') state.isSnapEnabled = forceEnabled;
        else state.isSnapEnabled = !state.isSnapEnabled;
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
        return getSnapSettings();
    }

    function wrapEngineUpdate(engine) {
        if (!engine || engine.__transformGizmoUpdateWrapped) return;

        const originalUpdate = engine.update.bind(engine);
        engine.update = function () {
            if (originalUpdate) originalUpdate();

            if (state.activeGizmo && state.activeGizmo.visible && state.activeGizmo.updateScale && engine.camera) {
                state.activeGizmo.updateScale(engine.camera);
            }

            const previewTargetUUID = getPreviewTargetUUID();
            if (!previewTargetUUID) return;

            if (typeof windowRef.updateCameraPreview === 'function') {
                windowRef.updateCameraPreview();
            }
        };

        engine.__transformGizmoUpdateWrapped = true;
    }

    function wrapCreateGameObject(engine) {
        if (!engine || engine.__transformGizmoCreateGameObjectWrapped) return;

        const originalCreateGameObject = engine.createGameObject.bind(engine);
        engine.createGameObject = function (name) {
            const go = originalCreateGameObject(name);
            updateGizmoVisibility();
            return go;
        };

        engine.__transformGizmoCreateGameObjectWrapped = true;
    }

    function installGlobals() {
        windowRef.updateGizmoWithTarget = updateGizmoWithTarget;
        windowRef.updateGizmoForMultiSelection = updateGizmoForMultiSelection;
        windowRef.refreshTransformToolbarButtons = refreshTransformToolbarButtons;
        windowRef.setMode = setMode;
        windowRef.toggleLocal = toggleLocal;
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
        if (!engine) return;

        if (!state.positionGizmo) {
            state.positionGizmo = new PositionGizmo();
            state.positionGizmo.scale.set(0.7, 0.7, 0.7);
            engine.gizmoScene.add(state.positionGizmo);
        }

        if (!state.rotationGizmo) {
            state.rotationGizmo = new RotationGizmo();
            state.rotationGizmo.scale.set(0.7, 0.7, 0.7);
            engine.gizmoScene.add(state.rotationGizmo);
        }

        if (!state.scaleGizmo) {
            state.scaleGizmo = new ScaleGizmo();
            state.scaleGizmo.scale.set(0.7, 0.7, 0.7);
            engine.gizmoScene.add(state.scaleGizmo);
        }

        wrapEngineUpdate(engine);
        wrapCreateGameObject(engine);
        setMode('translate');
    }

    const controller = {
        state,
        installGlobals,
        initGizmos,
        refreshTransformToolbarButtons,
        setMode,
        toggleLocal,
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
