import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createDataInspectorBindingController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const THREERef = options.THREE || globalThis.THREE;
    const PropertyChangeCommandRef = options.PropertyChangeCommand || windowRef?.PropertyChangeCommand;
    const SetTransformCommandRef = options.SetTransformCommand || windowRef?.SetTransformCommand;

    if (!windowRef || !THREERef || !PropertyChangeCommandRef || !SetTransformCommandRef) return null;
    if (windowRef.__dataInspectorBindingController) return windowRef.__dataInspectorBindingController;

    const getHistory = () => (typeof options.getHistory === 'function' ? options.getHistory() : windowRef.historyRef);
    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const captureTransform = (...args) => {
        if (typeof options.captureTransform === 'function') return options.captureTransform(...args);
        if (typeof windowRef.captureTransform === 'function') return windowRef.captureTransform(...args);
        return null;
    };
    const markSceneDirty = () => {
        if (typeof options.markSceneDirty === 'function') {
            options.markSceneDirty();
            return;
        }
        if (typeof windowRef.markSceneDirty === 'function') windowRef.markSceneDirty();
    };
    const refreshOutliner = () => {
        if (typeof options.refreshOutliner === 'function') {
            options.refreshOutliner();
            return;
        }
        if (typeof windowRef.refreshOutliner === 'function') windowRef.refreshOutliner();
    };

    function setObjectViewportVisibility(obj) {
        if (!obj || !obj.mesh) return;
        obj.mesh.visible = obj.enabled !== false && !obj.invisible;
    }

    function normalizeEditorRenderMode(rawValue) {
        const token = String(rawValue || '').trim().toLowerCase();
        if (token === 'wire') return 'Wire';
        if (token === 'bounds') return 'Bounds';
        return 'Shaded';
    }

    function normalizeBoneShape(rawValue) {
        const shape = String(rawValue || '').trim().toUpperCase();
        return ['PRISM', 'SPHERE', 'CUBE', 'TORUS', 'CAPSULE', 'CONE'].includes(shape) ? shape : 'LINE';
    }

    function normalizeBoneShapeMultiplier(rawValue) {
        const value = Number(rawValue);
        return Math.max(0.05, Math.min(10, Number.isFinite(value) ? value : 1));
    }

    function createBoneShapeOverrides(owner, boneName, patch = {}) {
        const currentOverrides = Array.isArray(owner?.boneShapeOverrides) ? owner.boneShapeOverrides : [];
        const current = currentOverrides.find((entry) => entry?.boneName === boneName) || {};
        const shape = normalizeBoneShape(patch.shape === undefined ? current.shape : patch.shape);
        const nextOverrides = currentOverrides
            .filter((entry) => entry?.boneName !== boneName)
            .map((entry) => ({ ...entry }));
        if (shape === 'LINE') return nextOverrides;
        nextOverrides.push({
            boneName,
            shape,
            thickness: normalizeBoneShapeMultiplier(patch.thickness === undefined ? current.thickness : patch.thickness),
            length: normalizeBoneShapeMultiplier(patch.length === undefined ? current.length : patch.length)
        });
        return nextOverrides;
    }

    function executePropertyChange(obj, property, nextValue) {
        if (!obj) return false;
        const history = getHistory();
        const engine = getEngine();
        if (!history || !engine) return false;
        const previousValue = obj[property];
        if (previousValue === nextValue) return false;
        const command = new PropertyChangeCommandRef(engine, obj.uuid, property, previousValue, nextValue);
        history.execute(command);
        markSceneDirty();
        return true;
    }

    function bindTransformInput({ obj, target, isVirtual = false, id, prop, axis, isDegrees = false }) {
        const input = document.getElementById(id);
        if (!input || !target || !target[prop]) return;

        let startTransform = null;

        input.addEventListener('focus', () => {
            startTransform = captureTransform(target);
        });

        const updateValue = () => {
            const value = parseFloat(input.value);
            if (!Number.isFinite(value)) return;

            target[prop][axis] = isDegrees ? THREERef.MathUtils.degToRad(value) : value;

            if (!isVirtual && prop === 'scale' && obj.physicsType !== 'NONE' && typeof obj.initPhysicsBody === 'function' && getEngine()) {
                obj.initPhysicsBody(getEngine());
            }

            markSceneDirty();
        };

        input.addEventListener('input', updateValue);

        input.addEventListener('change', () => {
            if (!startTransform) return;
            const endTransform = captureTransform(target);
            if (!endTransform) {
                startTransform = null;
                return;
            }

            const changed = !startTransform.position.equals(endTransform.position)
                || !startTransform.rotation.equals(endTransform.rotation)
                || !startTransform.scale.equals(endTransform.scale);

            if (changed && !isVirtual) {
                const history = getHistory();
                const engine = getEngine();
                if (history && engine) {
                    const command = new SetTransformCommandRef(engine, obj.uuid, startTransform, endTransform);
                    history.execute(command);
                }
            }

            startTransform = null;
        });

        input.addEventListener('blur', () => {
            startTransform = null;
        });
    }

    function bindDataInspectorControls({ obj, target, isVirtual = false, isLockedVirtual = false } = {}) {
        if (!obj || !target) return;

        const nameInput = document.getElementById('inspector-name');
        if (nameInput && !isVirtual) {
            nameInput.addEventListener('change', () => {
                const nextValue = String(nameInput.value || '').trim();
                if (!nextValue) return;
                executePropertyChange(obj, 'name', nextValue);
            });
        }

        const invisibleCheckbox = document.getElementById('inspector-invisible');
        if (invisibleCheckbox) {
            invisibleCheckbox.addEventListener('change', () => {
                const changed = executePropertyChange(obj, 'invisible', invisibleCheckbox.checked);
                if (!changed) return;
                setObjectViewportVisibility(obj);
                refreshOutliner();
            });
        }

        const lockCheckbox = document.getElementById('inspector-lock');
        if (lockCheckbox && !isVirtual) {
            lockCheckbox.addEventListener('change', () => {
                const changed = executePropertyChange(obj, 'editorUnpickable', lockCheckbox.checked);
                if (!changed) return;
                refreshOutliner();
            });
        }

        const renderModeSelect = document.getElementById('inspector-render-mode');
        if (renderModeSelect && !isVirtual) {
            renderModeSelect.addEventListener('change', () => {
                const nextMode = normalizeEditorRenderMode(renderModeSelect.value);
                if (renderModeSelect.value !== nextMode) renderModeSelect.value = nextMode;
                const changed = executePropertyChange(obj, 'editorRenderMode', nextMode);
                if (!changed) return;
                const engine = getEngine();
                if (engine && typeof engine.syncGameObjectEditorRenderMode === 'function') {
                    engine.syncGameObjectEditorRenderMode(obj);
                }
            });
        }

        const boneShapeSelect = document.getElementById('inspector-bone-shape');
        if (boneShapeSelect && isVirtual && obj.type === 'Bone' && obj.parent) {
            boneShapeSelect.addEventListener('change', () => {
                const owner = obj.parent;
                const nextShape = normalizeBoneShape(boneShapeSelect.value);
                const nextOverrides = createBoneShapeOverrides(owner, obj.name, { shape: nextShape });
                executePropertyChange(owner, 'boneShapeOverrides', nextOverrides);
            });
        }

        const bindBoneShapeSizeInput = (id, property) => {
            const input = document.getElementById(id);
            if (!input || !isVirtual || obj.type !== 'Bone' || !obj.parent) return;
            input.addEventListener('change', () => {
                const value = normalizeBoneShapeMultiplier(input.value);
                input.value = value.toFixed(2);
                const nextOverrides = createBoneShapeOverrides(obj.parent, obj.name, { [property]: value });
                executePropertyChange(obj.parent, 'boneShapeOverrides', nextOverrides);
            });
        };
        bindBoneShapeSizeInput('inspector-bone-shape-thickness', 'thickness');
        bindBoneShapeSizeInput('inspector-bone-shape-length', 'length');

        if (isLockedVirtual) return;

        bindTransformInput({ obj, target, isVirtual, id: 'inspector-pos-x', prop: 'position', axis: 'x' });
        bindTransformInput({ obj, target, isVirtual, id: 'inspector-pos-y', prop: 'position', axis: 'y' });
        bindTransformInput({ obj, target, isVirtual, id: 'inspector-pos-z', prop: 'position', axis: 'z' });

        bindTransformInput({ obj, target, isVirtual, id: 'inspector-rot-x', prop: 'rotation', axis: 'x', isDegrees: true });
        bindTransformInput({ obj, target, isVirtual, id: 'inspector-rot-y', prop: 'rotation', axis: 'y', isDegrees: true });
        bindTransformInput({ obj, target, isVirtual, id: 'inspector-rot-z', prop: 'rotation', axis: 'z', isDegrees: true });

        bindTransformInput({ obj, target, isVirtual, id: 'inspector-scale-x', prop: 'scale', axis: 'x' });
        bindTransformInput({ obj, target, isVirtual, id: 'inspector-scale-y', prop: 'scale', axis: 'y' });
        bindTransformInput({ obj, target, isVirtual, id: 'inspector-scale-z', prop: 'scale', axis: 'z' });
    }

    const controller = {
        bindDataInspectorControls,
        installGlobals() {
            windowRef.bindDataInspectorControls = bindDataInspectorControls;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__dataInspectorBindingController = controller;
    setEditorContextValue('dataInspectorBindingController', controller);
    return controller;
}
