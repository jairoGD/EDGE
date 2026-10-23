const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

async function read(relativePath) {
    return fs.readFile(path.join(REPO_ROOT, relativePath), 'utf8');
}

async function loadTransformControllerForHistoryTest() {
    const source = (await read('engine/editor/gizmos/TransformGizmoController.js'))
        .replace(/^import[\s\S]*?;\s*/gm, '');
    const commitSource = (await read('engine/editor/animation/DirectTransformCommit.js'))
        .replace(/^export /gm, '');
    const stubs = `
class TransformControls {
    constructor(camera, domElement) {
        this.camera = camera;
        this.domElement = domElement;
        this.listeners = {};
        this.helper = { visible: false, traverse(callback) { callback({ layers: { set() {} } }); } };
        this.raycaster = { layers: { set() {} } };
    }
    addEventListener(type, callback) { this.listeners[type] = callback; }
    getHelper() { return this.helper; }
    getRaycaster() { return this.raycaster; }
    attach(object) { this.object = object; }
    detach() { this.object = undefined; }
    setMode(value) { this.mode = value; }
    setSpace(value) { this.space = value; }
    setTranslationSnap(value) { this.translationSnap = value; }
    setRotationSnap(value) { this.rotationSnap = value; }
    setScaleSnap(value) { this.scaleSnap = value; }
    setSize(value) { this.size = value; }
}
class CustomEvent { constructor(type, options = {}) { this.type = type; this.detail = options.detail; } }
function setEditorContextValue() {}
`;
    return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(`${stubs}\n${commitSource}\n${source}`)}`);
}

test('scene gizmos use the official three.js TransformControls', async () => {
    const source = await read('engine/editor/gizmos/TransformGizmoController.js');

    assert.match(source, /import \{ TransformControls \} from 'three\/addons\/controls\/TransformControls\.js'/);
    assert.match(source, /new TransformControls\(engine\.camera, domElement\)/);
    assert.match(source, /controls\.getHelper\(\)/);
    assert.match(source, /controls\.setTranslationSnap/);
    assert.match(source, /controls\.setRotationSnap/);
    assert.match(source, /controls\.setScaleSnap/);
});

test('viewport toolbar exposes a gizmo-free Dynamic transform mode', async () => {
    const [html, gizmoSource, viewportSource] = await Promise.all([
        read('index.html'),
        read('engine/editor/gizmos/TransformGizmoController.js'),
        read('engine/editor/gizmos/ViewportInteractionController.js')
    ]);

    assert.match(html, /id="btn-dynamic"[^>]*onclick="setMode\('dynamic'\)"/);
    assert.match(gizmoSource, /isDynamicTransformMode: false/);
    assert.match(gizmoSource, /state\.standardGizmo\.visible = false/);
    assert.match(viewportSource, /preserveDynamic: window\.isDynamicTransformMode === true/);
    assert.match(viewportSource, /if \(window\.isDynamicTransformMode === true\)/);
    assert.match(viewportSource, /axis === 'ROTATE_TRACKBALL'/);
    assert.match(viewportSource, /TRACKBALL_ROTATION_RADIANS_PER_PIXEL = 0\.006/);
    assert.match(viewportSource, /clientX - trackballRotateState\.startClientX/);
    assert.match(viewportSource, /cameraRightWorld/);
    assert.match(viewportSource, /cameraUpWorld/);
    assert.match(viewportSource, /function setTargetWorldPosition\(target, worldPosition\)/);
    assert.match(viewportSource, /target\.parent\.worldToLocal\(nextLocalPosition\)/);
    assert.match(viewportSource, /function setTargetWorldQuaternion\(target, worldQuaternion\)/);
    assert.match(viewportSource, /syncModalRotationEntries\(centerRotateState\.entries\)/);
    assert.match(viewportSource, /syncModalRotationEntries\(trackballRotateState\.entries\)/);
    assert.match(viewportSource, /nextLocalQuaternion\.premultiply\(parentWorldQuaternion\.invert\(\)\)/);
    assert.match(viewportSource, /applyWorldRotationToSelection\(window\.axisVector, rotationAmount\)/);
});

test('axis rotation persists selected IK handlers when the skeleton root is not selected', async () => {
    const source = await read('engine/editor/gizmos/ViewportInteractionController.js');
    const rotationStart = source.indexOf('function applyWorldRotationToSelection');
    const rotationEnd = source.indexOf('function applyCapturedTransform', rotationStart);
    const rotationBranch = source.slice(rotationStart, rotationEnd);

    assert.ok(rotationStart >= 0 && rotationEnd > rotationStart);
    assert.match(rotationBranch, /const entries = captureWorldTransformEntries\(\)/);
    assert.match(rotationBranch, /setTargetWorldPosition\(entry\.target, nextWorldPosition\)/);
    assert.match(rotationBranch, /setTargetWorldQuaternion\(entry\.target, nextWorldQuaternion\)/);
    assert.match(rotationBranch, /syncModalRotationEntries\(entries\)/);
    assert.ok(
        rotationBranch.indexOf('syncModalRotationEntries(entries)')
        > rotationBranch.indexOf('entries.forEach((entry) =>')
    );
});

test('viewport pivot menu supports active, median, and individual origins for bones', async () => {
    const [html, gizmoSource, viewportSource] = await Promise.all([
        read('index.html'),
        read('engine/editor/gizmos/TransformGizmoController.js'),
        read('engine/editor/gizmos/ViewportInteractionController.js')
    ]);
    assert.match(html, /id="btn-transform-pivot"/);
    assert.match(html, /data-pivot-mode="active"/);
    assert.match(html, /data-pivot-mode="median"/);
    assert.match(html, /data-pivot-mode="individual"/);
    assert.match(gizmoSource, /transformPivotMode: 'median'/);
    assert.match(gizmoSource, /getBoneMedianPivotContributors\(selectedObjects\)/);
    assert.match(gizmoSource, /selectedObjects\[selectedObjects\.length - 1\]/);
    assert.match(gizmoSource, /session\.pivotMode === 'individual'/);
    assert.match(gizmoSource, /startLocalPosition: target\.position\.clone\(\)/);
    assert.match(gizmoSource, /resolveInheritedWorldPosition\(entry\)/);
    assert.match(gizmoSource, /rotationDelta\.clone\(\)\.multiply\(resolveInheritedWorldQuaternion\(entry\)\)/);
    assert.match(gizmoSource, /sort\(\(a, b\) => a\.hierarchyDepth - b\.hierarchyDepth\)/);
    assert.match(viewportSource, /window\.transformPivotMode === 'individual'/);
    assert.match(viewportSource, /parent\.localToWorld\(localPosition\.clone\(\)\)/);
    assert.match(viewportSource, /resolveInheritedWorldQuaternion\(/);
    assert.match(viewportSource, /setTargetWorldTransform\(/);
});

test('bone Median Point counts only independent selected hierarchy roots', async () => {
    const { getBoneMedianPivotContributors } = await loadTransformControllerForHistoryTest();
    const pelvis = { isBone: true, name: 'Pelvis', parent: null };
    const thighLeft = { isBone: true, name: 'Thigh.L', parent: pelvis };
    const shinLeft = { isBone: true, name: 'Shin.L', parent: thighLeft };
    const footLeft = { isBone: true, name: 'Foot.L', parent: shinLeft };
    const thighRight = { isBone: true, name: 'Thigh.R', parent: pelvis };
    const shinRight = { isBone: true, name: 'Shin.R', parent: thighRight };
    const wrap = (mesh) => ({ isVirtual: true, type: 'Bone', mesh });
    const selections = [
        wrap(thighLeft),
        wrap(shinLeft),
        wrap(footLeft),
        wrap(thighRight),
        wrap(shinRight)
    ];

    const contributors = getBoneMedianPivotContributors(selections);

    assert.deepEqual(contributors.map((entry) => entry.mesh.name), ['Thigh.L', 'Thigh.R']);
});

test('standard gizmo owns pointer transforms without the legacy drag math running too', async () => {
    const source = await read('engine/editor/gizmos/ViewportInteractionController.js');

    assert.match(source, /function usesStandardTransformControls\(\)/);
    assert.match(source, /if \(usesStandardTransformControls\(\)\) return;/);
    assert.match(source, /controls && \(controls\.dragging \|\| controls\.axis\)/);
    assert.match(source, /transformControls\?\.enabled === true/);
    assert.match(source, /\(transformControls\.dragging \|\| transformControls\.axis\)/);
});

test('a directly hit IK ring wins over bones that are merely closer to the camera', async () => {
    const source = (await read('engine/editor/gizmos/ViewportInteractionController.js'))
        .replace(/^\uFEFF/, '')
        .replace(/^import[\s\S]*?;\s*/gm, '');
    const module = await import(`data:text/javascript;charset=utf-8,${encodeURIComponent(source)}`);
    const bone = { type: 'Bone', viewportHitDistance: 1 };
    const ring = { type: 'IKHandle', viewportHitDistance: 5 };

    assert.equal(module.prioritizeViewportIKHandle(bone, ring), ring);
    assert.equal(module.prioritizeViewportIKHandle(bone, null), bone);

    const owner = { uuid: 'hero' };
    const leftRing = { uuid: 'left-target', isEditorIKHandle: true, editorIKHandleType: 'target', parent: owner };
    const rightRing = { uuid: 'right-target', isEditorIKHandle: true, editorIKHandleType: 'target', parent: owner };
    const leftPole = { uuid: 'left-pole', isEditorIKHandle: true, editorIKHandleType: 'pole', parent: owner };
    const rightPole = { uuid: 'right-pole', isEditorIKHandle: true, editorIKHandleType: 'pole', parent: owner };
    const handles = [leftRing, rightRing, leftPole, rightPole];
    assert.deepEqual(
        module.collectMatchingEditorIKHandleUUIDs(handles, rightRing),
        ['left-target', 'right-target']
    );
    assert.deepEqual(
        module.collectMatchingEditorIKHandleUUIDs(handles, leftPole, ['hero_node_hand', 'right-pole'], true),
        ['hero_node_hand', 'right-pole', 'left-pole']
    );
});

test('standard gizmo keeps editor history, multi-selection, inspector, and physics integration', async () => {
    const source = await read('engine/editor/gizmos/TransformGizmoController.js');

    assert.match(source, /controls\.addEventListener\('mouseDown'/);
    assert.match(source, /controls\.addEventListener\('objectChange'/);
    assert.match(source, /controls\.addEventListener\('mouseUp'/);
    assert.match(source, /new CompositeCommand\('Multi-Transform', commands\)/);
    assert.match(source, /entry\.object\.syncPhysicsToMesh\(\)/);
    assert.match(source, /windowRef\.updateInspectorValues\(\)/);
    assert.match(source, /deltaMatrix\.clone\(\)\.multiply\(entry\.startWorldMatrix\)/);
});

test('transform gizmo receives the history commands from the core bootstrap', async () => {
    const [dependenciesSource, bootstrapSource] = await Promise.all([
        read('engine/editor/app/EditorCoreBootstrapDependencies.js'),
        read('engine/editor/app/EditorCoreBootstrapController.js')
    ]);

    assert.match(dependenciesSource, /import \{ SetTransformCommand, CompositeCommand \} from '\.\.\/history\/Commands\.js\?v=\d+'/);
    assert.match(dependenciesSource, /createTransformGizmoController,\s*SetTransformCommand,\s*CompositeCommand/);
    assert.match(bootstrapSource, /createTransformGizmoController,\s*SetTransformCommand,\s*CompositeCommand/);
    assert.match(bootstrapSource, /getPreviewTargetUUID:[\s\S]*?SetTransformCommand,\s*CompositeCommand\s*\}\);/);
});

test('transform commands refresh gizmos, inspector, camera preview, and physics on undo and redo', async () => {
    const source = await read('engine/editor/history/Commands.js');

    assert.match(source, /target\.updateMatrixWorld\(true\)/);
    assert.match(source, /obj\.syncPhysicsToMesh\(\)/);
    assert.match(source, /window\.updateGizmoVisibility\(\)/);
    assert.match(source, /window\.updateInspectorValues\(\)/);
    assert.match(source, /window\.updateCameraPreview\(\)/);
});

test('a completed standard gizmo drag records one undoable and redoable transform', async () => {
    const { createTransformGizmoController } = await loadTransformControllerForHistoryTest();

    class Vector3 {
        constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
        set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
        setScalar(value) { return this.set(value, value, value); }
        clone() { return new Vector3(this.x, this.y, this.z); }
        copy(other) { return this.set(other.x, other.y, other.z); }
        add(other) { this.x += other.x; this.y += other.y; this.z += other.z; return this; }
        sub(other) { this.x -= other.x; this.y -= other.y; this.z -= other.z; return this; }
        multiplyScalar(value) { this.x *= value; this.y *= value; this.z *= value; return this; }
        distanceToSquared(other) { return (this.x - other.x) ** 2 + (this.y - other.y) ** 2 + (this.z - other.z) ** 2; }
        distanceTo(other) { return Math.sqrt(this.distanceToSquared(other)); }
    }
    class Euler extends Vector3 {}
    class Quaternion {
        constructor(x = 0, y = 0, z = 0, w = 1) { this.set(x, y, z, w); }
        set(x, y, z, w) { this.x = x; this.y = y; this.z = z; this.w = w; return this; }
        identity() { return this.set(0, 0, 0, 1); }
        copy(other) { return this.set(other.x, other.y, other.z, other.w); }
        clone() { return new Quaternion(this.x, this.y, this.z, this.w); }
        invert() { this.x *= -1; this.y *= -1; this.z *= -1; return this.normalize(); }
        multiply(other) {
            const { x, y, z, w } = this;
            return this.set(
                (w * other.x) + (x * other.w) + (y * other.z) - (z * other.y),
                (w * other.y) - (x * other.z) + (y * other.w) + (z * other.x),
                (w * other.z) + (x * other.y) - (y * other.x) + (z * other.w),
                (w * other.w) - (x * other.x) - (y * other.y) - (z * other.z)
            );
        }
        normalize() {
            const length = Math.hypot(this.x, this.y, this.z, this.w) || 1;
            return this.set(this.x / length, this.y / length, this.z / length, this.w / length);
        }
        slerp(other, factor) {
            let cosine = (this.x * other.x) + (this.y * other.y) + (this.z * other.z) + (this.w * other.w);
            const target = other.clone();
            if (cosine < 0) {
                cosine *= -1;
                target.set(-target.x, -target.y, -target.z, -target.w);
            }
            if (cosine > 0.9995) {
                this.x += (target.x - this.x) * factor;
                this.y += (target.y - this.y) * factor;
                this.z += (target.z - this.z) * factor;
                this.w += (target.w - this.w) * factor;
                return this.normalize();
            }
            const angle = Math.acos(cosine);
            const sinAngle = Math.sin(angle);
            const fromWeight = Math.sin((1 - factor) * angle) / sinAngle;
            const toWeight = Math.sin(factor * angle) / sinAngle;
            return this.set(
                (this.x * fromWeight) + (target.x * toWeight),
                (this.y * fromWeight) + (target.y * toWeight),
                (this.z * fromWeight) + (target.z * toWeight),
                (this.w * fromWeight) + (target.w * toWeight)
            );
        }
    }
    class Matrix4 {
        clone() { return new Matrix4(); }
        invert() { return this; }
        multiply() { return this; }
        copy() { return this; }
        multiplyMatrices() { return this; }
        decompose() { return this; }
    }
    class Object3D {
        constructor() {
            this.position = new Vector3();
            this.rotation = new Euler();
            this.scale = new Vector3(1, 1, 1);
            this.quaternion = new Quaternion();
            this.matrixWorld = new Matrix4();
            this.userData = {};
            this.visible = true;
        }
        updateMatrixWorld() {}
        getWorldPosition(target) { return target.copy(this.position); }
        getWorldQuaternion(target) { return target.copy(this.quaternion); }
    }

    const mesh = new Object3D();
    const gameObject = { uuid: 'cube', type: 'GameObject', mesh, syncPhysicsToMesh() {} };
    const canvasListeners = {};
    const windowListeners = {};
    const dispatchedEvents = [];
    const engine = {
        camera: { position: new Vector3(0, 0, 10) },
        canvas: { addEventListener(type, callback) { canvasListeners[type] = callback; } },
        gameObjects: [gameObject],
        scene: { add(object) { object.parent = this; }, updateMatrixWorld() {}, matrixWorld: new Matrix4() },
        gizmoScene: { add() {} },
        update() {},
        createGameObject() {}
    };
    engine.scene.add(mesh);

    class SetTransformCommand {
        constructor(commandEngine, uuid, oldTransform, newTransform) {
            this.object = commandEngine.gameObjects.find((entry) => entry.uuid === uuid).mesh;
            this.oldTransform = oldTransform;
            this.newTransform = newTransform;
        }
        apply(transform) {
            this.object.position.copy(transform.position);
            this.object.rotation.copy(transform.rotation);
            this.object.scale.copy(transform.scale);
        }
        execute() { this.apply(this.newTransform); }
        undo() { this.apply(this.oldTransform); }
    }
    const history = {
        undoStack: [],
        redoStack: [],
        execute(command) { command.execute(); this.undoStack.push(command); this.redoStack = []; },
        undo() { const command = this.undoStack.pop(); command.undo(); this.redoStack.push(command); },
        redo() { const command = this.redoStack.pop(); command.execute(); this.undoStack.push(command); }
    };
    const windowRef = {
        engineRef: engine,
        historyRef: history,
        addEventListener(type, callback) { windowListeners[type] = callback; },
        dispatchEvent(event) { dispatchedEvents.push(event); },
        updateInspectorValues() {}
    };
    const controller = createTransformGizmoController({
        windowRef,
        documentRef: { getElementById() { return null; } },
        THREE: { Vector3, Quaternion, Plane: class {}, Matrix4, Object3D },
        getEngine: () => engine,
        getSingleSelectedUUID: () => gameObject.uuid,
        getSelectedObjects: () => [gameObject],
        SetTransformCommand
    });
    controller.initGizmos();

    const controls = controller.state.standardTransformControls;
    assert.equal(controls.translationSnap, null);
    windowListeners.keydown({ key: 'Control' });
    assert.equal(controls.translationSnap, 1);
    assert.equal(controls.rotationSnap, Math.PI / 4);
    assert.equal(controls.scaleSnap, 1);
    windowListeners.keyup({ key: 'Control' });
    assert.equal(controls.translationSnap, null);
    windowListeners.keydown({ key: 'Shift' });
    assert.equal(controls.translationSnap, null);
    assert.equal(controller.state.modifierPrecisionActive, true);
    windowListeners.keyup({ key: 'Shift' });
    assert.equal(controller.state.modifierPrecisionActive, false);

    canvasListeners.pointerdown({ shiftKey: true, ctrlKey: true });
    controls.axis = 'X';
    controls.listeners.mouseDown();
    mesh.position.x = 5;
    mesh.scale.set(2, 2, 2);
    mesh.quaternion.set(0, 0, Math.sin(Math.PI / 4), Math.cos(Math.PI / 4));
    controls.listeners.objectChange();
    assert.ok(Math.abs(mesh.quaternion.z - Math.sin(Math.PI / 40)) < 1e-10);
    assert.ok(Math.abs(mesh.quaternion.w - Math.cos(Math.PI / 40)) < 1e-10);
    assert.deepEqual([mesh.scale.x, mesh.scale.y, mesh.scale.z], [1.1, 1.1, 1.1]);
    canvasListeners.pointerup({ shiftKey: true, ctrlKey: true });
    assert.equal(controls.translationSnap, null);
    controls.listeners.mouseUp();

    assert.equal(history.undoStack.length, 1);
    assert.equal(dispatchedEvents.some((event) => event.detail && event.detail.action === 'snap'), true);
    assert.equal(mesh.position.x, 0.5);
    history.undo();
    assert.equal(mesh.position.x, 0);
    history.redo();
    assert.equal(mesh.position.x, 0.5);
});
