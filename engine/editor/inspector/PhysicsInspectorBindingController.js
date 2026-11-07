import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import { bindCollisionLayersControl } from './CollisionLayersControl.js';

export function createPhysicsInspectorBindingController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const THREERef = options.THREE || globalThis.THREE;
    const PropertyChangeCommandRef = options.PropertyChangeCommand || windowRef?.PropertyChangeCommand;
    const CompositeCommandRef = options.CompositeCommand || windowRef?.CompositeCommand;

    if (!windowRef || !THREERef || !PropertyChangeCommandRef || !CompositeCommandRef) return null;
    if (windowRef.__physicsInspectorBindingController) return windowRef.__physicsInspectorBindingController;

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getHistory = () => (typeof options.getHistory === 'function' ? options.getHistory() : windowRef.historyRef);
    const markSceneDirty = () => {
        if (typeof options.markSceneDirty === 'function') {
            options.markSceneDirty();
            return;
        }
        if (typeof windowRef.markSceneDirty === 'function') windowRef.markSceneDirty();
    };
    const refreshInspector = () => {
        if (typeof options.refreshInspector === 'function') {
            options.refreshInspector();
            return;
        }
        if (typeof windowRef.refreshInspector === 'function') windowRef.refreshInspector();
    };

    function executeCommand(command) {
        const history = getHistory();
        if (!command || !history) return false;
        history.execute(command);
        markSceneDirty();
        return true;
    }

    function createPropertyChangeCommand(obj, property, previousValue, nextValue) {
        const engine = getEngine();
        if (!engine || !obj) return null;
        return new PropertyChangeCommandRef(engine, obj.uuid, property, previousValue, nextValue);
    }

    function bindPhysicsInspectorControls(obj) {
        if (!obj || (obj.type !== 'GameObject' && obj.type !== 'SpriteObj')) return;
        bindCollisionLayersControl('inspector', obj, (property, previousValue, nextValue) => {
            executeCommand(createPropertyChangeCommand(obj, property, previousValue, nextValue));
        });

        const typeSelect = document.getElementById('inspector-physics-type');
        if (typeSelect) {
            typeSelect.addEventListener('change', () => {
                if (typeSelect.value === obj.physicsType) return;

                const commands = [createPropertyChangeCommand(obj, 'physicsType', obj.physicsType, typeSelect.value)];

                if ((typeSelect.value === 'DYNAMIC' || typeSelect.value === 'CHARACTER') && (!obj.mass || obj.mass === 0)) {
                    commands.push(createPropertyChangeCommand(obj, 'mass', obj.mass, 1));
                }

                const nextTriggerDetectionEnabled = typeSelect.value === 'CHARACTER';
                if ((typeSelect.value === 'DYNAMIC' || typeSelect.value === 'CHARACTER') && obj.triggerDetectionEnabled !== nextTriggerDetectionEnabled) {
                    commands.push(createPropertyChangeCommand(obj, 'triggerDetectionEnabled', !!obj.triggerDetectionEnabled, nextTriggerDetectionEnabled));
                }

                if (typeSelect.value === 'DYNAMIC' && obj.colliderType === 'MESH') {
                    commands.push(createPropertyChangeCommand(obj, 'colliderType', obj.colliderType, 'CONVEX'));
                }

                if (typeSelect.value === 'CHARACTER') {
                    if (obj.colliderType !== 'CAPSULE') {
                        commands.push(createPropertyChangeCommand(obj, 'colliderType', obj.colliderType, 'CAPSULE'));
                    }
                }

                const filtered = commands.filter(Boolean);
                const command = filtered.length > 1
                    ? new CompositeCommandRef('Change Physics Type', filtered)
                    : filtered[0];

                if (executeCommand(command)) refreshInspector();
            });
        }

        const colliderSelect = document.getElementById('inspector-collider-type');
        if (colliderSelect) {
            colliderSelect.addEventListener('change', () => {
                if (colliderSelect.value === obj.colliderType) return;

                const commands = [createPropertyChangeCommand(obj, 'colliderType', obj.colliderType, colliderSelect.value)];

                if (colliderSelect.value === 'MESH' && (obj.physicsType === 'DYNAMIC' || obj.physicsType === 'CHARACTER')) {
                    commands.push(createPropertyChangeCommand(obj, 'physicsType', obj.physicsType, 'STATIC'));
                }

                const filtered = commands.filter(Boolean);
                const command = filtered.length > 1
                    ? new CompositeCommandRef('Change Collider Type', filtered)
                    : filtered[0];

                if (executeCommand(command)) refreshInspector();
            });
        }

        const bindPhysicsProp = (id, prop) => {
            const input = document.getElementById(id);
            if (!input) return;
            input.addEventListener('change', () => {
                const value = parseFloat(input.value);
                if (!Number.isFinite(value) || value === obj[prop]) return;
                executeCommand(createPropertyChangeCommand(obj, prop, obj[prop], value));
            });
        };

        const bindLock = (id, factorProp, axis) => {
            const checkbox = document.getElementById(id);
            if (!checkbox) return;
            checkbox.addEventListener('change', () => {
                if (!obj[factorProp]) obj[factorProp] = new THREERef.Vector3(1, 1, 1);
                const nextValue = checkbox.checked ? 0 : 1;
                const previousValue = obj[factorProp][axis];
                if (nextValue === previousValue) return;
                executeCommand(createPropertyChangeCommand(obj, `${factorProp}.${axis}`, previousValue, nextValue));
            });
        };

        const bindColliderVec = (id, propName, axis) => {
            const input = document.getElementById(id);
            if (!input) return;
            input.addEventListener('change', () => {
                if (!obj[propName]) obj[propName] = new THREERef.Vector3();
                const value = parseFloat(input.value);
                if (!Number.isFinite(value) || value === obj[propName][axis]) return;

                const command = createPropertyChangeCommand(obj, `${propName}.${axis}`, obj[propName][axis], value);
                if (!executeCommand(command)) return;

                if (obj.physicsType !== 'NONE' && typeof obj.initPhysicsBody === 'function') {
                    const engine = getEngine();
                    if (engine) obj.initPhysicsBody(engine);
                }
            });
        };

        const refreshPhysicsBody = () => {
            if (obj.physicsType === 'NONE' || typeof obj.initPhysicsBody !== 'function') return;
            const engine = getEngine();
            if (engine) obj.initPhysicsBody(engine);
        };

        const bindCapsuleThickness = () => {
            const input = document.getElementById('inspector-collider-capsule-thickness');
            if (!input) return;
            input.addEventListener('change', () => {
                if (!obj.colliderScale) obj.colliderScale = new THREERef.Vector3(1, 1, 1);
                const value = parseFloat(input.value);
                if (!Number.isFinite(value)) return;

                const nextValue = Math.max(0.01, value);
                if (nextValue === obj.colliderScale.x && nextValue === obj.colliderScale.z) return;

                const commands = [
                    createPropertyChangeCommand(obj, 'colliderScale.x', obj.colliderScale.x, nextValue),
                    createPropertyChangeCommand(obj, 'colliderScale.z', obj.colliderScale.z, nextValue)
                ].filter(Boolean);
                const command = commands.length > 1
                    ? new CompositeCommandRef('Change Capsule Thickness', commands)
                    : commands[0];

                if (!executeCommand(command)) return;
                refreshPhysicsBody();
            });
        };

        bindColliderVec('inspector-collider-offset-x', 'colliderOffset', 'x');
        bindColliderVec('inspector-collider-offset-y', 'colliderOffset', 'y');
        bindColliderVec('inspector-collider-offset-z', 'colliderOffset', 'z');

        bindColliderVec('inspector-collider-scale-x', 'colliderScale', 'x');
        bindColliderVec('inspector-collider-scale-y', 'colliderScale', 'y');
        bindColliderVec('inspector-collider-scale-z', 'colliderScale', 'z');
        bindColliderVec('inspector-collider-capsule-height', 'colliderScale', 'y');
        bindCapsuleThickness();

        bindPhysicsProp('inspector-mass', 'mass');
        bindPhysicsProp('inspector-friction-static', 'friction');
        bindPhysicsProp('inspector-friction-dynamic', 'friction');
        bindPhysicsProp('inspector-restitution', 'restitution');
        bindPhysicsProp('inspector-linear-damping', 'linearDamping');
        bindPhysicsProp('inspector-angular-damping', 'angularDamping');
        const meshReductionInput = document.getElementById('inspector-mesh-collider-reduction');
        if (meshReductionInput) {
            meshReductionInput.addEventListener('change', () => {
                const value = Number(meshReductionInput.value);
                if (!Number.isFinite(value)) return;
                const reduction = Math.max(0, Math.min(90, Math.round(value)));
                meshReductionInput.value = String(reduction);
                if (reduction === obj.meshColliderReduction) return;
                executeCommand(createPropertyChangeCommand(
                    obj, 'meshColliderReduction', obj.meshColliderReduction, reduction
                ));
            });
        }
        bindPhysicsProp('inspector-fall-speed', 'fallSpeed');
        bindPhysicsProp('inspector-character-friction-scale', 'characterSurfaceFrictionScale');
        bindPhysicsProp('inspector-character-step-height', 'characterStepHeight');
        bindPhysicsProp('inspector-character-max-slope-deg', 'characterMaxSlopeAngleDeg');

        const triggerDetectionCheckbox = document.getElementById('inspector-trigger-detection-enabled');
        if (triggerDetectionCheckbox) {
            triggerDetectionCheckbox.addEventListener('change', () => {
                const nextValue = triggerDetectionCheckbox.checked === true;
                if (nextValue === !!obj.triggerDetectionEnabled) return;
                executeCommand(createPropertyChangeCommand(obj, 'triggerDetectionEnabled', !!obj.triggerDetectionEnabled, nextValue));
            });
        }

        bindLock('inspector-lock-lin-x', 'linearFactor', 'x');
        bindLock('inspector-lock-lin-y', 'linearFactor', 'y');
        bindLock('inspector-lock-lin-z', 'linearFactor', 'z');

        bindLock('inspector-lock-ang-x', 'angularFactor', 'x');
        bindLock('inspector-lock-ang-y', 'angularFactor', 'y');
        bindLock('inspector-lock-ang-z', 'angularFactor', 'z');
    }

    const controller = {
        bindPhysicsInspectorControls,
        installGlobals() {
            windowRef.bindPhysicsInspectorControls = bindPhysicsInspectorControls;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__physicsInspectorBindingController = controller;
    setEditorContextValue('physicsInspectorBindingController', controller);
    return controller;
}
