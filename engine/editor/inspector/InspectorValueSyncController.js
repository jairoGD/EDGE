import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import { syncCollisionLayersControl } from './CollisionLayersControl.js';

export function createInspectorValueSyncController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const THREERef = options.THREE || globalThis.THREE;

    if (!windowRef || !THREERef) return null;
    if (windowRef.__inspectorValueSyncController) return windowRef.__inspectorValueSyncController;

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getSingleSelectedUUID = () => {
        if (typeof options.getSingleSelectedUUID === 'function') return options.getSingleSelectedUUID();
        if (typeof windowRef.getSingleSelectedUUID === 'function') return windowRef.getSingleSelectedUUID();
        return null;
    };

    function computeDisplayDimensions(go) {
        const root = go && go.mesh ? go.mesh : null;
        if (!root) return { x: 0, y: 0, z: 0 };

        root.updateMatrixWorld(true);
        const bounds = new THREERef.Box3();
        const tempBounds = new THREERef.Box3();
        let hasBounds = false;

        const includeNode = (node) => {
            if (!node || !node.isMesh || !node.geometry) return;
            if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
            if (!node.geometry.boundingBox) return;
            tempBounds.copy(node.geometry.boundingBox).applyMatrix4(node.matrixWorld);
            if (!hasBounds) {
                bounds.copy(tempBounds);
                hasBounds = true;
            } else {
                bounds.union(tempBounds);
            }
        };

        const traverseOwned = (node) => {
            if (!node) return;
            const ownerRef = node.userData ? node.userData.gameObject : null;
            if (ownerRef && go && ownerRef !== go) return;
            includeNode(node);
            if (!Array.isArray(node.children)) return;
            for (let i = 0; i < node.children.length; i++) {
                traverseOwned(node.children[i]);
            }
        };

        traverseOwned(root);
        if (!hasBounds) return { x: 0, y: 0, z: 0 };

        const size = new THREERef.Vector3();
        bounds.getSize(size);
        return {
            x: Number(size.x) || 0,
            y: Number(size.y) || 0,
            z: Number(size.z) || 0
        };
    }

    function updateInspectorValues() {
        const engine = getEngine();
        const singleSelected = getSingleSelectedUUID();
        if (!singleSelected || !engine || !engine.gameObjects) return;

        const go = engine.gameObjects.find((gameObject) => gameObject.uuid === singleSelected);
        if (!go) return;

        const updateInput = (id, value) => {
            const input = document.getElementById(id);
            if (input && document.activeElement !== input) {
                input.value = value;
            }
        };
        const updateCheckbox = (id, checked) => {
            const checkbox = document.getElementById(id);
            if (checkbox) checkbox.checked = !!checked;
        };

        updateInput('inspector-name', go.name);
        updateInput('inspector-pos-x', go.position.x.toFixed(2));
        updateInput('inspector-pos-y', go.position.y.toFixed(2));
        updateInput('inspector-pos-z', go.position.z.toFixed(2));
        updateInput('inspector-rot-x', THREERef.MathUtils.radToDeg(go.rotation.x).toFixed(1));
        updateInput('inspector-rot-y', THREERef.MathUtils.radToDeg(go.rotation.y).toFixed(1));
        updateInput('inspector-rot-z', THREERef.MathUtils.radToDeg(go.rotation.z).toFixed(1));
        updateInput('inspector-scale-x', go.scale.x.toFixed(2));
        updateInput('inspector-scale-y', go.scale.y.toFixed(2));
        updateInput('inspector-scale-z', go.scale.z.toFixed(2));
        const dimensions = computeDisplayDimensions(go);
        updateInput('inspector-dim-x', dimensions.x.toFixed(2));
        updateInput('inspector-dim-y', dimensions.y.toFixed(2));
        updateInput('inspector-dim-z', dimensions.z.toFixed(2));
        updateCheckbox('inspector-invisible', go.invisible === true);
        updateCheckbox('inspector-lock', go.editorUnpickable === true);
        updateInput('inspector-render-mode', go.editorRenderMode || 'Shaded');

        if (go.type === 'GameObject' || go.type === 'SpriteObj') {
            syncCollisionLayersControl('inspector', go);
            updateInput('inspector-physics-type', go.physicsType);
            updateInput('inspector-collider-type', go.colliderType);
            updateInput('inspector-mesh-collider-reduction', go.meshColliderReduction ?? 0);
            updateInput('inspector-mass', go.mass);
            updateInput('inspector-restitution', go.restitution || 0);
            updateInput('inspector-friction-static', go.friction !== undefined ? go.friction : 1.0);
            updateInput('inspector-friction-dynamic', go.friction !== undefined ? go.friction : 1.0);
            updateInput('inspector-linear-damping', go.linearDamping || 0.04);
            updateInput('inspector-angular-damping', go.angularDamping !== undefined ? go.angularDamping : 0.1);
            updateInput('inspector-fall-speed', go.fallSpeed ?? 15.0);
            updateInput('inspector-character-friction-scale', go.characterSurfaceFrictionScale !== undefined ? go.characterSurfaceFrictionScale : 1.0);
            updateInput('inspector-character-step-height', go.characterStepHeight !== undefined ? go.characterStepHeight : 0.35);
            updateInput('inspector-character-max-slope-deg', go.characterMaxSlopeAngleDeg !== undefined ? go.characterMaxSlopeAngleDeg : 60);

            const dynamicProps = document.getElementById('physics-dynamic-props');
            if (dynamicProps) {
                dynamicProps.style.display = (go.physicsType === 'DYNAMIC' || go.physicsType === 'CHARACTER') ? 'block' : 'none';
            }
            const staticProps = document.getElementById('physics-static-props');
            if (staticProps) {
                staticProps.style.display = go.physicsType === 'STATIC' ? 'block' : 'none';
            }

            updateCheckbox('inspector-lock-lin-x', go.linearFactor && go.linearFactor.x === 0);
            updateCheckbox('inspector-lock-lin-y', go.linearFactor && go.linearFactor.y === 0);
            updateCheckbox('inspector-lock-lin-z', go.linearFactor && go.linearFactor.z === 0);
            updateCheckbox('inspector-lock-ang-x', go.angularFactor && go.angularFactor.x === 0);
            updateCheckbox('inspector-lock-ang-y', go.angularFactor && go.angularFactor.y === 0);
            updateCheckbox('inspector-lock-ang-z', go.angularFactor && go.angularFactor.z === 0);
            updateCheckbox('inspector-trigger-detection-enabled', go.triggerDetectionEnabled === true);
        }

        if (go.type === 'Camera') {
            updateInput('inspector-camera-projection', go.projectionType || 'perspective');
            updateInput('inspector-camera-ortho-size', go.orthographicSize ? go.orthographicSize.toFixed(2) : '10');
            updateInput('inspector-focal-len', go.focalLength ? go.focalLength.toFixed(1) : '35');
            updateInput('inspector-fov', go.fov ? go.fov.toFixed(1) : '50');
            updateInput('inspector-camera-fisheye-fov', Number(go.fisheyeFov || 180).toFixed(1));
            updateInput('inspector-camera-fisheye-zoom', Number(go.fisheyeZoom || 1).toFixed(2));
            updateInput('inspector-camera-fisheye-feather', Number(go.fisheyeEdgeFeather || 0).toFixed(3));
            updateInput('inspector-camera-fisheye-resolution', String(go.fisheyeResolution || 512));
        }
    }

    const controller = {
        updateInspectorValues,
        installGlobals() {
            windowRef.updateInspectorValues = updateInspectorValues;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__inspectorValueSyncController = controller;
    setEditorContextValue('inspectorValueSyncController', controller);
    return controller;
}
