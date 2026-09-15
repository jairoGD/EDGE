const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

function createModelRoot(nodes) {
    return {
        traverse(callback) {
            nodes.forEach(callback);
        }
    };
}

test('model inspector exposes Show bones only when the loaded model has bones', async () => {
    const { buildModelMaterialRenderInspectorState, modelHasBones } = await (async () => {
        const mod = await loadEsmModuleFromRepo('engine/editor/inspector/ModelMaterialRenderInspectorController.js');
        const windowRef = {};
        const controller = mod.createModelMaterialRenderInspectorController({
            windowRef,
            createInspectorSection: (_title, content) => content,
            getCachedModelList: () => []
        });
        return { ...mod, buildModelMaterialRenderInspectorState: controller.buildModelMaterialRenderInspectorState };
    })();

    const boneModel = createModelRoot([{ isBone: false }, { isBone: true }]);
    const plainModel = createModelRoot([{ isMesh: true }]);
    assert.equal(modelHasBones(boneModel), true);
    assert.equal(modelHasBones(plainModel), false);

    const engine = { logic: { getMeshes: () => [] } };
    const baseObject = { uuid: 'hero', type: 'GameObject', meshPath: 'hero.model', runtimeInvisible: false, getMeshes: () => [] };
    const enabledHtml = buildModelMaterialRenderInspectorState({ ...baseObject, mesh: boneModel, editorShowBones: true }, engine).modelSectionHtml;
    const disabledHtml = buildModelMaterialRenderInspectorState({ ...baseObject, mesh: plainModel, editorShowBones: false }, engine).modelSectionHtml;

    assert.match(enabledHtml, /id="inspector-model-show-bones" checked/);
    assert.doesNotMatch(enabledHtml, /id="inspector-model-show-bones"[^>]*disabled/);
    assert.match(disabledHtml, /id="inspector-model-show-bones"[^>]*disabled/);
});

test('skeleton segment picking resolves the closest endpoint bone', async () => {
    const {
        buildSkeletonHelperBoneSegments,
        isBoneRelationshipSpatiallyConnected,
        resolveSkeletonHelperBoneIntersection
    } = await loadEsmModuleFromRepo('engine/editor/selection/SelectionController.js');

    class Point {
        constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
        distanceToSquared(other) {
            return ((this.x - other.x) ** 2) + ((this.y - other.y) ** 2) + ((this.z - other.z) ** 2);
        }
    }
    const root = {
        name: 'Root', isBone: true, parent: null,
        getWorldPosition(target) { target.x = 0; target.y = 0; target.z = 0; return target; }
    };
    const hand = {
        name: 'Hand', isBone: true, parent: root,
        getWorldPosition(target) { target.x = 0; target.y = 2; target.z = 0; return target; }
    };
    const helper = { bones: [root, hand], userData: {} };
    helper.userData.editorBoneSegments = buildSkeletonHelperBoneSegments(helper);

    assert.equal(helper.userData.editorBoneSegments.length, 1);
    assert.equal(resolveSkeletonHelperBoneIntersection(helper, { index: 0, point: new Point(0, 0.2, 0) }), root);
    assert.equal(resolveSkeletonHelperBoneIntersection(helper, { index: 0, point: new Point(0, 1.8, 0) }), hand);

    hand.position = { x: 0, y: 2, z: 0 };
    const detachedControl = { isBone: true, parent: root, position: { x: 1, y: 0.2, z: 0 } };
    const coincidentControl = { isBone: true, parent: root, position: { x: 2.5e-7, y: -1.2e-7, z: 6.2e-7 } };
    assert.equal(isBoneRelationshipSpatiallyConnected(root, hand), true);
    assert.equal(isBoneRelationshipSpatiallyConnected(root, detachedControl), false);
    assert.equal(isBoneRelationshipSpatiallyConnected(root, coincidentControl), false);
});

test('custom bone shapes are picked before closer skeleton lines', async () => {
    const {
        partitionEditorBonePickables,
        prioritizeEditorBoneIntersections
    } = await loadEsmModuleFromRepo('engine/editor/gizmos/ViewportInteractionController.js');

    const shape = { userData: { editorBoneShape: 'CUBE' } };
    const line = { userData: { editorBoneOwner: { uuid: 'hero' } } };
    const partitioned = partitionEditorBonePickables([line, shape]);
    assert.deepEqual(partitioned.shapes, [shape]);
    assert.deepEqual(partitioned.lines, [line]);

    const shapeHit = { object: shape, distance: 4 };
    const closerLineHit = { object: line, distance: 1 };
    assert.equal(prioritizeEditorBoneIntersections([shapeHit], [closerLineHit])[0], shapeHit);
});

test('selection controller keeps persistent skeleton helpers in sync with Show bones', async () => {
    const {
        createSelectionController,
        findBoneShapeChild,
        normalizeBoneShapeOverrides
    } = await loadEsmModuleFromRepo('engine/editor/selection/SelectionController.js');
    class Vector3 {
        constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
        clone() { return new Vector3(this.x, this.y, this.z); }
        copy(other) { this.x = other.x; this.y = other.y; this.z = other.z; return this; }
        set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
        add(other) { this.x += other.x; this.y += other.y; this.z += other.z; return this; }
        sub(other) { this.x -= other.x; this.y -= other.y; this.z -= other.z; return this; }
        multiplyScalar(value) { this.x *= value; this.y *= value; this.z *= value; return this; }
        lengthSq() { return this.x ** 2 + this.y ** 2 + this.z ** 2; }
        length() { return Math.sqrt(this.lengthSq()); }
        distanceTo(other) { return this.clone().sub(other).length(); }
        normalize() { const length = this.length() || 1; return this.multiplyScalar(1 / length); }
        applyQuaternion(quaternion) {
            if (quaternion.rotateYToX) this.set(this.y, this.x, this.z);
            return this;
        }
    }
    class Quaternion {}
    class Group {
        constructor() { this.children = []; this.layers = { set() {} }; this.parent = null; }
        add(child) { this.children.push(child); child.parent = this; }
        traverse(callback) { callback(this); this.children.forEach(callback); }
    }
    class Geometry { dispose() { this.disposed = true; } }
    class Float32BufferAttribute {
        constructor(length, itemSize) {
            this.array = new Float32Array(length);
            this.itemSize = itemSize;
            this.count = length / itemSize;
        }
        setXYZ(index, x, y, z) {
            const offset = index * this.itemSize;
            this.array[offset] = x;
            this.array[offset + 1] = y;
            this.array[offset + 2] = z;
        }
    }
    class BufferGeometry {
        constructor() { this.attributes = {}; this.boundingSphere = null; }
        setAttribute(name, attribute) { this.attributes[name] = attribute; return this; }
        getAttribute(name) { return this.attributes[name]; }
        dispose() { this.disposed = true; }
    }
    class Material { constructor(options) { Object.assign(this, options); } dispose() { this.disposed = true; } }
    class LineSegments {
        constructor(geometry, material) {
            this.geometry = geometry;
            this.material = material;
            this.userData = {};
            this.layers = { set() {} };
            this.parent = null;
        }
        updateMatrixWorld() {}
    }
    class Mesh {
        constructor(geometry, material) {
            this.geometry = geometry;
            this.material = material;
            this.userData = {};
            this.layers = { set() {} };
            this.position = new Vector3();
            this.quaternion = {
                identity() {},
                setFromUnitVectors: (_from, to) => { this.shapeDirection = to.clone(); }
            };
            this.scale = { set: (x, y, z) => { this.shapeScale = { x, y, z }; }, setScalar() {} };
        }
        updateMatrix() {}
        updateMatrixWorld() {}
    }
    class SkeletonHelper {
        constructor(root) {
            this.root = root;
            this.bones = root.nodes.filter((node) => node.isBone);
            this.material = {};
            this.layers = { set: (layer) => { this.layer = layer; } };
            this.userData = {};
            this.parent = null;
            this.disposed = false;
        }
        dispose() { this.disposed = true; }
    }
    const gizmoScene = {
        children: [],
        add(helper) { this.children.push(helper); helper.parent = this; },
        remove(helper) { this.children = this.children.filter((entry) => entry !== helper); helper.parent = null; }
    };
    const rootBone = {
        name: 'Root', isBone: true, parent: null, children: [], position: new Vector3(), rotateYToX: false, shapeAxisScale: 1,
        getWorldPosition(target) { return target.set(0, 0, 0); },
        localToWorld(target) {
            target.y *= this.shapeAxisScale;
            return target.applyQuaternion({ rotateYToX: this.rotateYToX });
        }
    };
    const childBone = {
        name: 'Child', isBone: true, parent: rootBone, children: [], position: new Vector3(0, 2, 0), rotateYToX: true,
        getWorldPosition(target) { return target.set(0, 2, 0); },
        getWorldQuaternion(target) { target.rotateYToX = this.rotateYToX; return target; },
        localToWorld(target) {
            target.applyQuaternion({ rotateYToX: this.rotateYToX });
            return target.add(new Vector3(0, 2, 0));
        }
    };
    const overlappingWristBone = {
        name: 'Wrist', isBone: true, parent: rootBone, children: [], position: new Vector3(2.5e-7, -1.2e-7, 6.2e-7)
    };
    const detachedControlBone = {
        name: 'Control', isBone: true, parent: rootBone, children: [], position: new Vector3(1, 0.2, 0),
        getWorldPosition(target) { return target.set(1, 0.2, 0); },
        localToWorld(target) { return target.add(new Vector3(1, 0.2, 0)); }
    };
    rootBone.children.push(overlappingWristBone, detachedControlBone, childBone);
    assert.equal(findBoneShapeChild(rootBone), childBone);
    assert.equal(findBoneShapeChild({ children: [overlappingWristBone] }), null);
    const model = createModelRoot([rootBone, childBone, detachedControlBone]);
    model.nodes = [rootBone, childBone, detachedControlBone];
    const owner = { uuid: 'hero', mesh: model, editorShowBones: true };
    const engine = { gameObjects: [owner], gizmoScene };
    const windowRef = {};
    const controller = createSelectionController({
        windowRef,
        THREE: {
            SkeletonHelper, Vector3, Quaternion, Group, Mesh, MeshBasicMaterial: Material,
            LineSegments, LineBasicMaterial: Material, BufferGeometry, Float32BufferAttribute,
            OctahedronGeometry: Geometry, SphereGeometry: Geometry, BoxGeometry: Geometry, TorusGeometry: Geometry,
            CapsuleGeometry: Geometry, ConeGeometry: Geometry
        },
        getEngine: () => engine,
        getSelectedObjects: () => [],
        getSelectedUUIDs: () => []
    });

    const [helper] = controller.syncEditorBoneHelpers([]);
    assert.equal(gizmoScene.children.length, 3);
    assert.equal(helper.userData.editorBoneOwner, owner);
    assert.equal(helper.userData.editorBoneSegments[0].child, childBone);
    const disconnectedHelper = gizmoScene.children.find((entry) => entry.userData?.editorBoneRelationshipKind === 'DISCONNECTED_INFERRED');
    assert.ok(disconnectedHelper);
    assert.equal(disconnectedHelper.userData.editorBoneSegments.length, 6);
    assert.ok(disconnectedHelper.userData.editorBoneSegments.every((entry) => entry.child === detachedControlBone));
    const terminalHelper = gizmoScene.children.find((entry) => entry.userData?.editorBoneTerminalHelper === true);
    assert.ok(terminalHelper);
    assert.deepEqual(
        terminalHelper.userData.editorBoneSegments.map((entry) => entry.child),
        [childBone]
    );
    assert.equal(terminalHelper.geometry.getAttribute('position').count, 2);

    assert.deepEqual(normalizeBoneShapeOverrides([
        { boneName: 'Child', shape: 'cube' },
        { boneName: 'Child', shape: 'torus', thickness: 1.5, length: 0.75 },
        { boneName: 'Root', shape: 'invalid' }
    ]), [{ boneName: 'Child', shape: 'TORUS', thickness: 1.5, length: 0.75 }]);
    owner.boneShapeOverrides = [
        { boneName: 'Root', shape: 'PRISM', thickness: 2, length: 0.5 },
        { boneName: 'Child', shape: 'CUBE' }
    ];
    const pickables = controller.syncEditorBoneHelpers([]);
    const rootShapeMesh = pickables.find((entry) => entry.userData?.editorBoneShape === 'PRISM');
    const shapeMesh = pickables.find((entry) => entry.userData?.editorBoneShape === 'CUBE');
    assert.ok(rootShapeMesh);
    assert.equal(rootShapeMesh.position.y, 0.5);
    assert.equal(rootShapeMesh.shapeScale.y, 1);
    assert.equal(rootShapeMesh.shapeScale.x, 0.8);
    rootBone.rotateYToX = true;
    rootBone.shapeAxisScale = 1.5;
    rootShapeMesh.userData.updateEditorBoneShape();
    assert.equal(rootShapeMesh.position.x, 0.75);
    assert.equal(rootShapeMesh.position.y, 0);
    assert.equal(rootShapeMesh.shapeScale.y, 1.5);
    assert.equal(rootShapeMesh.shapeDirection.x, 1);
    assert.equal(rootShapeMesh.shapeDirection.y, 0);
    assert.ok(shapeMesh);
    assert.equal(shapeMesh.userData.editorBone, childBone);
    assert.equal(shapeMesh.position.y, 2);
    assert.equal(shapeMesh.position.x, 1);
    assert.equal(shapeMesh.shapeScale.y, 2);
    assert.equal(shapeMesh.shapeDirection.x, 1);
    assert.equal(shapeMesh.shapeDirection.y, 0);

    childBone.rotateYToX = false;
    shapeMesh.userData.updateEditorBoneShape();
    assert.equal(shapeMesh.position.x, 0);
    assert.equal(shapeMesh.position.y, 3);
    assert.equal(shapeMesh.shapeDirection.x, 0);
    assert.equal(shapeMesh.shapeDirection.y, 1);

    owner.editorShowBones = false;
    controller.syncEditorBoneHelpers([]);
    assert.equal(gizmoScene.children.length, 0);
    assert.equal(helper.disposed, true);
});

test('Focus Selected frames virtual bones by their world position', async () => {
    const { createEditorHotkeysController } = await loadEsmModuleFromRepo('engine/editor/input/EditorHotkeysController.js');
    class Vector3 {
        constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
        set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }
    }
    class Box3 {
        constructor() { this.empty = true; this.point = null; }
        setFromObject() { this.empty = true; return this; }
        isEmpty() { return this.empty; }
        union(other) {
            if (!other.isEmpty()) this.expandByPoint(other.point);
            return this;
        }
        expandByPoint(point) {
            this.empty = false;
            this.point = new Vector3(point.x, point.y, point.z);
            return this;
        }
    }

    const listeners = [];
    const windowRef = {
        THREE: { Box3, Vector3 },
        editorPreferences: {},
        addEventListener(type, listener, capture = false) { listeners.push({ type, listener, capture }); },
        removeEventListener() {}
    };
    const documentRef = { activeElement: null, getElementById() { return null; } };
    let focusedBox = null;
    const engine = {
        gameObjects: [],
        editorCamera: { focus(box) { focusedBox = box; } }
    };
    const boneMesh = {
        updateMatrixWorld() {},
        getWorldPosition(target) { return target.set(3, 4, 5); }
    };
    const virtualBone = { uuid: 'hero_node_finger_tip', type: 'Bone', isVirtual: true, mesh: boneMesh };
    createEditorHotkeysController({
        windowRef,
        documentRef,
        THREE: { Box3, Vector3 },
        getEngine: () => engine,
        getSelectedObjectUUIDs: () => [virtualBone.uuid],
        getSelectedObjects: () => [virtualBone]
    });

    const keydown = listeners.find((entry) => entry.type === 'keydown' && entry.capture !== true)?.listener;
    assert.equal(typeof keydown, 'function');
    let prevented = false;
    keydown({
        code: 'KeyF', key: 'f', timeStamp: 1,
        shiftKey: false, ctrlKey: false, altKey: false, metaKey: false,
        preventDefault() { prevented = true; },
        stopPropagation() {}
    });
    assert.equal(prevented, true);
    assert.ok(focusedBox);
    assert.deepEqual(focusedBox.point, new Vector3(3, 4, 5));
});

test('GameObject persists editor bone visibility and viewport selection prioritizes bone helpers', async () => {
    const gameObjectSource = await fs.readFile(path.join(REPO_ROOT, 'engine/core/GameObject.js'), 'utf8');
    const viewportSource = await fs.readFile(path.join(REPO_ROOT, 'engine/editor/gizmos/ViewportInteractionController.js'), 'utf8');
    const historySource = await fs.readFile(path.join(REPO_ROOT, 'engine/editor/history/Commands.js'), 'utf8');
    const dataInspectorSource = await fs.readFile(path.join(REPO_ROOT, 'engine/editor/inspector/DataInspectorController.js'), 'utf8');
    const dataBindingSource = await fs.readFile(path.join(REPO_ROOT, 'engine/editor/inspector/DataInspectorBindingController.js'), 'utf8');

    assert.match(gameObjectSource, /this\.editorShowBones = false/);
    assert.match(gameObjectSource, /editorShowBones: this\.editorShowBones/);
    assert.match(gameObjectSource, /this\.editorShowBones = data\.editorShowBones === true/);
    assert.match(gameObjectSource, /boneShapeOverrides: Array\.isArray\(this\.boneShapeOverrides\)/);
    assert.match(gameObjectSource, /thickness: Math\.max\(0\.05/);
    assert.match(gameObjectSource, /length: Math\.max\(0\.05/);
    assert.match(viewportSource, /return raycastViewportBone\(event\) \|\| raycastViewportGameObject\(event\)/);
    assert.match(viewportSource, /helper\?\.userData\?\.editorBone/);
    assert.match(viewportSource, /getEditorBoneHelpers/);
    assert.match(historySource, /this\.propertyPath === 'editorShowBones'/);
    assert.match(historySource, /this\.propertyPath === 'boneShapeOverrides'/);
    assert.match(dataInspectorSource, /id="inspector-bone-shape"/);
    assert.match(dataInspectorSource, /id="inspector-bone-shape-thickness"/);
    assert.match(dataInspectorSource, /id="inspector-bone-shape-length"/);
    assert.match(dataInspectorSource, />Bone Prism<\/option>/);
    assert.match(dataInspectorSource, />Sphere<\/option>/);
    assert.match(dataInspectorSource, />Cube<\/option>/);
    assert.match(dataInspectorSource, />Torus<\/option>/);
    assert.match(dataInspectorSource, />Capsule<\/option>/);
    assert.match(dataInspectorSource, />Cone<\/option>/);
    assert.match(dataBindingSource, /entry\?\.boneName !== boneName/);
    assert.match(dataBindingSource, /executePropertyChange\(owner, 'boneShapeOverrides', nextOverrides\)/);
    assert.match(dataBindingSource, /createBoneShapeOverrides/);
});
