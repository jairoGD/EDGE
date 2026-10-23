import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import { notifyDirectTransformCommit } from '../animation/DirectTransformCommit.js?v=1';

export function createDataInspectorBindingController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;
    const THREERef = options.THREE || globalThis.THREE;
    const PropertyChangeCommandRef = options.PropertyChangeCommand || windowRef?.PropertyChangeCommand;
    const SetTransformCommandRef = options.SetTransformCommand || windowRef?.SetTransformCommand;

    if (!windowRef || !documentRef || !THREERef || !PropertyChangeCommandRef || !SetTransformCommandRef) return null;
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
        return ['LINE', 'STICK', 'PRISM', 'SPHERE', 'CUBE', 'TORUS', 'CAPSULE', 'CONE'].includes(shape) ? shape : 'STICK';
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
        const offset = Object.fromEntries(['x', 'y', 'z'].map((axis) => {
            const value = Number(patch.offset?.[axis] ?? current.offset?.[axis] ?? 0);
            return [axis, Number.isFinite(value) ? value : 0];
        }));
        nextOverrides.push({
            boneName,
            shape,
            thickness: normalizeBoneShapeMultiplier(patch.thickness === undefined ? current.thickness : patch.thickness),
            length: normalizeBoneShapeMultiplier(patch.length === undefined ? current.length : patch.length),
            offset
        });
        return nextOverrides;
    }

    function createBoneShapeOverridesForBones(owner, bones, patch = {}) {
        let nextOverrides = Array.isArray(owner?.boneShapeOverrides)
            ? owner.boneShapeOverrides.map((entry) => ({ ...entry }))
            : [];
        const boneNames = [...new Set(
            (Array.isArray(bones) ? bones : [])
                .filter((bone) => bone?.isVirtual === true && bone.type === 'Bone' && bone.parent === owner)
                .map((bone) => String(bone.name || '').trim())
                .filter(Boolean)
        )];
        boneNames.forEach((boneName) => {
            nextOverrides = createBoneShapeOverrides({ boneShapeOverrides: nextOverrides }, boneName, patch);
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
        const input = documentRef.getElementById(id);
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

            if (changed && !notifyDirectTransformCommit(windowRef, [obj]) && !isVirtual) {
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

    function bindDataInspectorControls({ obj, target, isVirtual = false, isLockedVirtual = false, selectedBones = [] } = {}) {
        if (!obj || !target) return;

        const editedBones = isVirtual && obj.type === 'Bone' && obj.parent
            ? [...new Map(
                [obj, ...(Array.isArray(selectedBones) ? selectedBones : [])]
                    .filter((bone) => bone?.isVirtual === true && bone.type === 'Bone' && bone.parent === obj.parent)
                    .map((bone) => [bone.uuid, bone])
            ).values()]
            : [];

        const nameInput = documentRef.getElementById('inspector-name');
        if (nameInput && !isVirtual) {
            nameInput.addEventListener('change', () => {
                const nextValue = String(nameInput.value || '').trim();
                if (!nextValue) return;
                executePropertyChange(obj, 'name', nextValue);
            });
        }

        const invisibleCheckbox = documentRef.getElementById('inspector-invisible');
        if (invisibleCheckbox) {
            invisibleCheckbox.addEventListener('change', () => {
                const changed = executePropertyChange(obj, 'invisible', invisibleCheckbox.checked);
                if (!changed) return;
                setObjectViewportVisibility(obj);
                refreshOutliner();
            });
        }

        const lockCheckbox = documentRef.getElementById('inspector-lock');
        if (lockCheckbox && !isVirtual) {
            lockCheckbox.addEventListener('change', () => {
                const changed = executePropertyChange(obj, 'editorUnpickable', lockCheckbox.checked);
                if (!changed) return;
                refreshOutliner();
            });
        }

        const renderModeSelect = documentRef.getElementById('inspector-render-mode');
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

        const boneShapeSelect = documentRef.getElementById('inspector-bone-shape');
        if (boneShapeSelect && isVirtual && obj.type === 'Bone' && obj.parent) {
            boneShapeSelect.addEventListener('change', () => {
                const owner = obj.parent;
                const nextShape = normalizeBoneShape(boneShapeSelect.value);
                const nextOverrides = createBoneShapeOverridesForBones(owner, editedBones, { shape: nextShape });
                executePropertyChange(owner, 'boneShapeOverrides', nextOverrides);
            });
        }

        const bindBoneShapeSizeInput = (id, property) => {
            const input = documentRef.getElementById(id);
            if (!input || !isVirtual || obj.type !== 'Bone' || !obj.parent) return;
            input.addEventListener('change', () => {
                const value = normalizeBoneShapeMultiplier(input.value);
                input.value = value.toFixed(2);
                const nextOverrides = createBoneShapeOverridesForBones(obj.parent, editedBones, { [property]: value });
                executePropertyChange(obj.parent, 'boneShapeOverrides', nextOverrides);
            });
        };
        bindBoneShapeSizeInput('inspector-bone-shape-thickness', 'thickness');
        bindBoneShapeSizeInput('inspector-bone-shape-length', 'length');

        for (const axis of ['x', 'y', 'z']) {
            const input = documentRef.getElementById(`inspector-bone-shape-offset-${axis}`);
            if (!input || !isVirtual || obj.type !== 'Bone' || !obj.parent) continue;
            input.addEventListener('change', () => {
                if (!String(input.value).trim()) return;
                const value = Number(input.value);
                if (!Number.isFinite(value)) return;
                input.value = value.toFixed(2);
                const nextOverrides = createBoneShapeOverridesForBones(obj.parent, editedBones, {
                    offset: { [axis]: value }
                });
                executePropertyChange(obj.parent, 'boneShapeOverrides', nextOverrides);
            });
        }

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
