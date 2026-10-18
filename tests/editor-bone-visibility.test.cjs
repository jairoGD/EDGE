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
        findBoneShapeChild,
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
    const reverseAxisBone = { isBone: true, parent: root, position: { x: 0, y: -2, z: 0 } };
    const fartherBone = { isBone: true, parent: root, position: { x: 0, y: 4, z: 0 } };
    assert.equal(isBoneRelationshipSpatiallyConnected(root, hand), true);
    assert.equal(isBoneRelationshipSpatiallyConnected(root, reverseAxisBone), true);
    assert.equal(isBoneRelationshipSpatiallyConnected(root, detachedControl), false);
    assert.equal(isBoneRelationshipSpatiallyConnected(root, coincidentControl), false);
    root.children = [fartherBone, hand];
    assert.equal(findBoneShapeChild(root), hand);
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

test('bone picking captures pointerdown before an overlapping transform gizmo', async () => {
    const source = await fs.readFile(
        path.join(REPO_ROOT, 'engine/editor/gizmos/ViewportInteractionController.js'),
        'utf8'
    );
    const priorityRegistration = source.indexOf(
        "window.addEventListener('pointerdown', handlePriorityBonePointerDown, true)"
    );
    const transformControlsGuard = source.indexOf(
        '// TransformControls handles its pointer event on the canvas before'
    );

    assert.ok(priorityRegistration >= 0);
    assert.ok(transformControlsGuard > priorityRegistration);
    assert.match(source, /const bone = raycastViewportBone\(event, \{ exactShapeOnly: true \}\);/);
    assert.match(source, /EDITOR_BONE_SHAPE_PICK_WIDTH_SCALE = 1\.08/);
    assert.match(source, /EDITOR_BONE_SHAPE_PICK_LENGTH_SCALE = [\d.]+/);
    assert.match(source, /exactShapeOnly\s*\? raycaster\.intersectObjects\(shapes, false\)/);
    assert.match(source, /const lineIntersections = exactShapeOnly\s*\? \[\]/);
    assert.match(source, /window\.selectGameObject\(selectable\.uuid, event\.shiftKey\)/);
    assert.match(source, /event\.stopImmediatePropagation\?\.\(\)/);
});

test('viewport marquee selection accepts partial bone overlap from either drag direction', async () => {
    const {
        normalizeViewportMarqueeRect,
        viewportMarqueeRectsOverlap,
        viewportMarqueeIntersectsSegment
    } = await loadEsmModuleFromRepo('engine/editor/gizmos/ViewportInteractionController.js');

    const rect = normalizeViewportMarqueeRect(120, 90, 40, 20);
    assert.deepEqual(rect, { left: 40, top: 20, right: 120, bottom: 90, width: 80, height: 70 });
    assert.equal(viewportMarqueeIntersectsSegment(rect, { x: 10, y: 55 }, { x: 70, y: 55 }), true);
    assert.equal(viewportMarqueeIntersectsSegment(rect, { x: 10, y: 10 }, { x: 20, y: 15 }), false);
    assert.equal(viewportMarqueeIntersectsSegment(rect, { x: 34, y: 55 }, { x: 34, y: 56 }, 6), true);
    assert.equal(viewportMarqueeRectsOverlap(rect, { left: 115, top: 85, right: 160, bottom: 130 }), true);
});

test('viewport B box selection targets visible bone owners and drops selected objects and IK handles', async () => {
    const { getViewportBoxBoneOwners, getViewportBoxInitialBoneUUIDs } =
        await loadEsmModuleFromRepo('engine/editor/gizmos/ViewportInteractionController.js');
    const mesh = { traverse() {} };
    const hero = { uuid: 'hero', mesh, editorShowBones: true };
    const secondRig = { uuid: 'second', mesh, editorShowBones: true };
    const lockedRig = { uuid: 'locked', mesh, editorShowBones: true, editorUnpickable: true };
    const hiddenRig = { uuid: 'hidden', mesh, editorShowBones: false };
    const ordinaryObject = { uuid: 'tree', mesh };
    const selected = [
        ordinaryObject,
        { uuid: 'hero_node_Hand', isVirtual: true, type: 'Bone', parent: hero },
        { uuid: 'hero_ik', isVirtual: true, isEditorIKHandle: true, parent: hero }
    ];

    const owners = getViewportBoxBoneOwners(
        [ordinaryObject, hero, secondRig, lockedRig, hiddenRig], selected
    );
    assert.deepEqual(owners, [hero, secondRig]);
    assert.deepEqual(getViewportBoxInitialBoneUUIDs(selected, owners), ['hero_node_Hand']);
    assert.deepEqual(getViewportBoxInitialBoneUUIDs([ordinaryObject], owners), []);
});

test('bone box hit testing follows projected triangles and visible line segments without padding', async () => {
    const { viewportMarqueeIntersectsMesh, viewportMarqueeIntersectingLineSegmentIndices } =
        await loadEsmModuleFromRepo('engine/editor/gizmos/ViewportBoneMarqueeHitTest.js');
    class Matrix4 {
        multiplyMatrices() { return this; }
        multiply() { return this; }
    }
    class Vector4 {
        constructor(x, y, z, w) { Object.assign(this, { x, y, z, w }); }
        applyMatrix4() { return this; }
    }
    const THREE = { Matrix4, Vector4, FrontSide: 0, BackSide: 1, DoubleSide: 2 };
    const camera = { projectionMatrix: {}, matrixWorldInverse: {} };
    const viewport = { left: 0, top: 0, width: 100, height: 100 };
    const geometry = (points) => ({
        getAttribute(name) {
            if (name !== 'position') return null;
            return {
                count: points.length,
                getX(index) { return points[index][0]; },
                getY(index) { return points[index][1]; },
                getZ(index) { return points[index][2]; }
            };
        }
    });
    const triangle = {
        geometry: geometry([[-0.5, -0.5, 0], [0.5, -0.5, 0], [0, 0.5, 0]]),
        matrixWorld: {}
    };
    const rect = (left, top, right, bottom) => ({ left, top, right, bottom });
    assert.equal(viewportMarqueeIntersectsMesh(rect(68, 28, 72, 32), triangle, camera, viewport, THREE), false);
    assert.equal(viewportMarqueeIntersectsMesh(rect(48, 48, 52, 52), triangle, camera, viewport, THREE), true);
    const backFacing = {
        geometry: geometry([[0, 0.5, 0], [0.5, -0.5, 0], [-0.5, -0.5, 0]]),
        matrixWorld: {}, material: { side: THREE.FrontSide }
    };
    assert.equal(viewportMarqueeIntersectsMesh(rect(48, 48, 52, 52), backFacing, camera, viewport, THREE), false);

    const line = { geometry: geometry([[-0.5, 0, 0], [0.5, 0, 0]]), matrixWorld: {} };
    assert.deepEqual(viewportMarqueeIntersectingLineSegmentIndices(rect(45, 51, 55, 55), line, camera, viewport, THREE), []);
    assert.deepEqual(viewportMarqueeIntersectingLineSegmentIndices(rect(45, 49, 55, 51), line, camera, viewport, THREE), [0]);
    const collapsed = { geometry: geometry([[0, 0, 0], [0, 0, 0]]), matrixWorld: {} };
    assert.deepEqual(viewportMarqueeIntersectingLineSegmentIndices(rect(45, 45, 55, 55), collapsed, camera, viewport, THREE), []);
});

test('bone circle selection reaches segments and shape bounds without selecting distant bones', async () => {
    const { viewportCircleIntersectsSegment, viewportCircleIntersectsRect } =
        await loadEsmModuleFromRepo('engine/editor/gizmos/ViewportInteractionController.js');
    const center = { x: 100, y: 100 };
    assert.equal(viewportCircleIntersectsSegment(center, 20, { x: 70, y: 100 }, { x: 130, y: 100 }), true);
    assert.equal(viewportCircleIntersectsSegment(center, 20, { x: 125, y: 85 }, { x: 125, y: 115 }), false);
    assert.equal(viewportCircleIntersectsSegment(center, 20, { x: 125, y: 85 }, { x: 125, y: 115 }, 6), true);
    assert.equal(viewportCircleIntersectsRect(center, 20, { left: 115, right: 135, top: 95, bottom: 105 }), true);
    assert.equal(viewportCircleIntersectsRect(center, 20, { left: 121, right: 135, top: 121, bottom: 135 }), false);
});

test('bone circle brush paints only while its selection button is physically held', async () => {
    const { isBoneCirclePaintButtonHeld } =
        await loadEsmModuleFromRepo('engine/editor/gizmos/ViewportInteractionController.js');
    assert.equal(isBoneCirclePaintButtonHeld(0, 0), false);
    assert.equal(isBoneCirclePaintButtonHeld(0, 1), true);
    assert.equal(isBoneCirclePaintButtonHeld(0, 4), false);
    assert.equal(isBoneCirclePaintButtonHeld(1, 4), true);
    assert.equal(isBoneCirclePaintButtonHeld(1, 0), false);
    assert.equal(isBoneCirclePaintButtonHeld(-1, 1), false);
});

test('C enters bone circle mode only over the viewport and Escape exits it', async () => {
    const { createEditorHotkeysController } = await loadEsmModuleFromRepo('engine/editor/input/EditorHotkeysController.js');
    const listeners = [];
    let active = false;
    let starts = 0;
    let stops = 0;
    const windowRef = {
        THREE: {},
        addEventListener(type, listener, capture) { listeners.push({ type, listener, capture }); },
        removeEventListener() {},
        startViewportBoneCircleSelect() { starts += 1; active = true; return true; },
        stopViewportBoneCircleSelect() { stops += 1; active = false; },
        isViewportBoneCircleSelectActive() { return active; }
    };
    const hoveredPanel = { type: 'viewport' };
    createEditorHotkeysController({
        windowRef, documentRef: { activeElement: null, getElementById() { return null; } },
        THREE: {}, getLayoutManager: () => ({ hoveredPanel })
    });
    const keydown = listeners.find((entry) => entry.type === 'keydown' && !entry.capture).listener;
    const keyEvent = (code, key) => ({
        code, key, repeat: false, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false,
        preventDefault() {}, stopPropagation() {}
    });
    hoveredPanel.type = 'inspector';
    keydown(keyEvent('KeyC', 'c'));
    assert.equal(starts, 0);
    hoveredPanel.type = 'viewport';
    keydown(keyEvent('KeyC', 'c'));
    assert.equal(starts, 1);
    keydown(keyEvent('Escape', 'Escape'));
    assert.equal(stops, 1);
});

test('B arms one-shot viewport box selection without taking the Action Editor shortcut', async () => {
    const { createEditorHotkeysController } = await loadEsmModuleFromRepo('engine/editor/input/EditorHotkeysController.js');
    const listeners = [];
    let active = false;
    let starts = 0;
    let stops = 0;
    let spaceHeld = false;
    const windowRef = {
        THREE: {},
        addEventListener(type, listener, capture) { listeners.push({ type, listener, capture }); },
        removeEventListener() {},
        startViewportBoxSelect() { starts += 1; active = true; return true; },
        stopViewportBoxSelect() { stops += 1; active = false; },
        isViewportBoxSelectActive() { return active; },
        setViewportBoxSelectSpaceHeld(value) { spaceHeld = value; }
    };
    const hoveredPanel = { type: 'actioneditor' };
    createEditorHotkeysController({
        windowRef, documentRef: { activeElement: null, getElementById() { return null; } },
        THREE: {}, getLayoutManager: () => ({ hoveredPanel })
    });
    const keydown = listeners.find((entry) => entry.type === 'keydown' && !entry.capture).listener;
    const keyup = listeners.find((entry) => entry.type === 'keyup').listener;
    const keyEvent = (code, key) => ({
        code, key, repeat: false, ctrlKey: false, altKey: false, metaKey: false, shiftKey: false,
        preventDefault() {}, stopPropagation() {}
    });
    keydown(keyEvent('KeyB', 'b'));
    assert.equal(starts, 0);
    hoveredPanel.type = 'viewport';
    keydown(keyEvent('KeyB', 'b'));
    assert.equal(starts, 1);
    keydown(keyEvent('Space', ' '));
    assert.equal(spaceHeld, true);
    keyup(keyEvent('Space', ' '));
    assert.equal(spaceHeld, false);
    keydown(keyEvent('Escape', 'Escape'));
    assert.equal(stops, 1);
});

test('A toggles active armature bones and IK handles in the viewport while Alt+A leaves selection alone', async () => {
    const { createEditorHotkeysController } = await loadEsmModuleFromRepo('engine/editor/input/EditorHotkeysController.js');
    const listeners = [];
    let selectedObjects = [];
    let selectedUUIDs = null;
    const windowRef = {
        THREE: {},
        editorPreferences: {},
        getEditorIKSelectionObjectsForOwner(targetOwner) {
            return targetOwner === owner
                ? [
                    { uuid: 'editor-ik-handle:hero:hand:target', isVirtual: true, isEditorIKHandle: true, parent: owner },
                    { uuid: 'editor-ik-handle:hero:hand:pole', isVirtual: true, isEditorIKHandle: true, parent: owner }
                ]
                : [];
        },
        selectGameObjects(uuids) { selectedUUIDs = uuids; },
        addEventListener(type, listener, capture = false) { listeners.push({ type, listener, capture }); },
        removeEventListener() {}
    };
    const documentRef = { activeElement: null, getElementById() { return null; } };
    const armatureNodes = [
        { name: 'upper_arm_L', isBone: true },
        { name: 'forearm_L', isBone: true },
        { name: 'mesh', isMesh: true }
    ];
    const owner = {
        uuid: 'hero',
        mesh: { traverse(callback) { armatureNodes.forEach(callback); } }
    };
    const engine = {
        gameObjects: [
            owner,
            { uuid: 'tree' },
            { uuid: 'locked', editorUnpickable: true }
        ]
    };
    const layoutMgr = { hoveredPanel: { type: 'viewport' } };
    createEditorHotkeysController({
        windowRef,
        documentRef,
        THREE: {},
        getEngine: () => engine,
        getLayoutManager: () => layoutMgr,
        getSelectedObjects: () => selectedObjects
    });
    const keydown = listeners.find((entry) => entry.type === 'keydown' && entry.capture !== true).listener;
    const createAltA = () => ({
        code: 'KeyA', key: 'a', timeStamp: Date.now(), repeat: false,
        altKey: true, ctrlKey: false, shiftKey: false, metaKey: false,
        preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {}
    });
    const createA = () => ({
        code: 'KeyA', key: 'a', timeStamp: Date.now(), repeat: false,
        altKey: false, ctrlKey: false, shiftKey: false, metaKey: false,
        preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {}
    });
    const createCtrlA = () => ({
        code: 'KeyA', key: 'a', timeStamp: Date.now(), repeat: false,
        altKey: false, ctrlKey: true, shiftKey: false, metaKey: false,
        preventDefault() {}, stopPropagation() {}, stopImmediatePropagation() {}
    });
    const armatureSelection = [
        'hero_node_upper_arm_L',
        'hero_node_forearm_L',
        'editor-ik-handle:hero:hand:target',
        'editor-ik-handle:hero:hand:pole'
    ];

    selectedObjects = [{ isVirtual: true, type: 'Bone', parent: owner }];
    keydown(createA());
    assert.deepEqual(selectedUUIDs, armatureSelection);

    selectedUUIDs = null;
    keydown(createAltA());
    assert.equal(selectedUUIDs, null);

    selectedObjects = armatureSelection.map((uuid) => ({ uuid, isVirtual: true, type: 'Bone', parent: owner }));
    keydown(createA());
    assert.deepEqual(selectedUUIDs, []);

    selectedObjects = [];
    keydown(createA());
    assert.deepEqual(selectedUUIDs, armatureSelection);

    selectedObjects = [{
        uuid: 'editor-ik-handle:hero:hand:target',
        isVirtual: true,
        isEditorIKHandle: true,
        parent: owner
    }];
    selectedUUIDs = null;
    keydown(createCtrlA());
    assert.deepEqual(selectedUUIDs, armatureSelection);

    engine.isPlaying = true;
    selectedObjects = [{ isVirtual: true, type: 'Bone', parent: owner }];
    selectedUUIDs = null;
    keydown(createA());
    assert.equal(selectedUUIDs, null);
    engine.isPlaying = false;

    selectedObjects = [{ uuid: 'tree' }];
    selectedUUIDs = null;
    keydown(createA());
    assert.deepEqual(selectedUUIDs, ['hero', 'tree']);

    selectedObjects = [{ uuid: 'hero' }, { uuid: 'tree' }];
    keydown(createA());
    assert.deepEqual(selectedUUIDs, []);

    selectedObjects = [];
    keydown(createA());
    assert.deepEqual(selectedUUIDs, ['hero', 'tree']);

    selectedObjects = [{ isVirtual: true, type: 'Bone', parent: owner }];
    keydown(createA());
    selectedObjects = [{ uuid: 'tree' }];
    listeners.find((entry) => entry.type === 'edge-object-selection-changed').listener();
    selectedObjects = [];
    keydown(createA());
    assert.deepEqual(selectedUUIDs, ['hero', 'tree']);

    layoutMgr.hoveredPanel.type = 'inspector';
    selectedObjects = [{ isVirtual: true, type: 'Bone', parent: owner }];
    selectedUUIDs = null;
    keydown(createAltA());
    assert.equal(selectedUUIDs, null);

    keydown(createA());
    assert.equal(selectedUUIDs, null);

    layoutMgr.hoveredPanel.type = 'actioneditor';
    selectedUUIDs = null;
    keydown(createA());
    assert.equal(selectedUUIDs, null);
});

test('Inspector ignores selected IK handles when bones from the same armature are also selected', async () => {
    const source = (await fs.readFile(
        path.join(REPO_ROOT, 'engine/editor/inspector/InspectorRebuildController.js'),
        'utf8'
    )).replace(/^\uFEFF/, '').replace(/^import[\s\S]*?;\s*/gm, '');
    const { resolveInspectorBoneSelection } = await import(
        `data:text/javascript;charset=utf-8,${encodeURIComponent(source)}`
    );
    const owner = { uuid: 'hero', mesh: {} };
    const upperArm = { uuid: 'hero_node_arm', isVirtual: true, type: 'Bone', parent: owner };
    const forearm = { uuid: 'hero_node_forearm', isVirtual: true, type: 'Bone', parent: owner };
    const ring = {
        uuid: 'editor-ik-handle:hero:hand:target',
        isVirtual: true,
        isEditorIKHandle: true,
        editorIKHandleType: 'target',
        parent: owner
    };
    const pole = {
        uuid: 'editor-ik-handle:hero:hand:pole',
        isVirtual: true,
        isEditorIKHandle: true,
        editorIKHandleType: 'pole',
        parent: owner
    };

    const selection = resolveInspectorBoneSelection([upperArm, forearm, ring, pole], 4);
    assert.equal(selection.primaryBone, forearm);
    assert.deepEqual(selection.selectedBones, [upperArm, forearm]);
    assert.equal(resolveInspectorBoneSelection([upperArm, { uuid: 'tree' }], 2), null);
});

test('multi-bone General inspector applies Shape and Size to every selected bone', async () => {
    const { createDataInspectorController } = await loadEsmModuleFromRepo('engine/editor/inspector/DataInspectorController.js');
    const { createDataInspectorBindingController } = await loadEsmModuleFromRepo('engine/editor/inspector/DataInspectorBindingController.js');
    class Box3 {
        copy() { return this; }
        applyMatrix4() { return this; }
        union() { return this; }
        getSize(target) { target.x = 0; target.y = 0; target.z = 0; return target; }
    }
    class Vector3 {}
    const owner = {
        uuid: 'hero',
        boneShapeOverrides: [
            { boneName: 'arm_L', shape: 'PRISM', thickness: 2, length: 3, offset: { x: 0, y: 1, z: 0 } },
            { boneName: 'forearm_L', shape: 'SPHERE', thickness: 0.5, length: 0.75, offset: { x: 2, y: 3, z: 0 } }
        ]
    };
    const target = { isObject3D: true, children: [], updateMatrixWorld() {} };
    const arm = { uuid: 'hero_node_arm_L', name: 'arm_L', type: 'Bone', isVirtual: true, parent: owner, mesh: target };
    const forearm = { uuid: 'hero_node_forearm_L', name: 'forearm_L', type: 'Bone', isVirtual: true, parent: owner, mesh: target };
    const dataController = createDataInspectorController({
        windowRef: {},
        THREE: { Box3, Vector3, MathUtils: { radToDeg: (value) => value } },
        createInspectorSection: (title, content) => `<section data-title="${title}">${content}</section>`,
        getEditorUI: () => ({ header: () => '', input: () => '' })
    });
    const html = dataController.buildDataInspectorContent({
        obj: arm,
        target,
        isVirtual: true,
        selectedBones: [arm, forearm]
    });
    assert.match(html, /2 bones selected/);
    assert.match(html, /<option value="" selected disabled>Mixed<\/option>/);
    assert.match(html, /placeholder="Mixed"/);
    assert.match(html, /id="inspector-bone-shape-offset-x"/);
    assert.match(html, /id="inspector-bone-shape-offset-y"/);
    assert.match(html, /id="inspector-bone-shape-offset-z"/);
    assert.doesNotMatch(html, /data-title="Transform"/);
    const singleHtml = dataController.buildDataInspectorContent({ obj: arm, target, isVirtual: true });
    assert.match(singleHtml, /id="inspector-bone-shape-offset-x"/);

    const controls = new Map();
    const makeControl = (value) => ({
        value,
        listeners: {},
        addEventListener(type, listener) { this.listeners[type] = listener; }
    });
    controls.set('inspector-bone-shape', makeControl('CUBE'));
    controls.set('inspector-bone-shape-thickness', makeControl('1.25'));
    controls.set('inspector-bone-shape-length', makeControl(''));
    controls.set('inspector-bone-shape-offset-x', makeControl('0.50'));
    controls.set('inspector-bone-shape-offset-y', makeControl(''));
    controls.set('inspector-bone-shape-offset-z', makeControl(''));
    const documentRef = { getElementById(id) { return controls.get(id) || null; } };
    const commands = [];
    class PropertyChangeCommand {
        constructor(_engine, _uuid, property, _oldValue, newValue) {
            this.property = property;
            this.newValue = newValue;
        }
    }
    const bindingController = createDataInspectorBindingController({
        windowRef: {},
        documentRef,
        THREE: {},
        PropertyChangeCommand,
        SetTransformCommand: class {},
        getEngine: () => ({ gameObjects: [owner] }),
        getHistory: () => ({
            execute(command) {
                commands.push(command);
                owner[command.property] = command.newValue;
            }
        })
    });
    bindingController.bindDataInspectorControls({
        obj: arm,
        target,
        isVirtual: true,
        selectedBones: [arm, forearm]
    });

    controls.get('inspector-bone-shape').listeners.change();
    assert.deepEqual(owner.boneShapeOverrides, [
        { boneName: 'arm_L', shape: 'CUBE', thickness: 2, length: 3, offset: { x: 0, y: 1, z: 0 } },
        { boneName: 'forearm_L', shape: 'CUBE', thickness: 0.5, length: 0.75, offset: { x: 2, y: 3, z: 0 } }
    ]);

    controls.get('inspector-bone-shape-thickness').listeners.change();
    assert.deepEqual(owner.boneShapeOverrides, [
        { boneName: 'arm_L', shape: 'CUBE', thickness: 1.25, length: 3, offset: { x: 0, y: 1, z: 0 } },
        { boneName: 'forearm_L', shape: 'CUBE', thickness: 1.25, length: 0.75, offset: { x: 2, y: 3, z: 0 } }
    ]);
    controls.get('inspector-bone-shape-offset-x').listeners.change();
    assert.deepEqual(owner.boneShapeOverrides.map((entry) => entry.offset), [
        { x: 0.5, y: 1, z: 0 },
        { x: 0.5, y: 3, z: 0 }
    ]);
    controls.get('inspector-bone-shape-offset-y').listeners.change();
    assert.equal(commands.length, 3);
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
        getWorldPosition(target) { return target.copy(rootBone.localToWorld(this.position.clone())); },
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
    let selectedUUIDs = [];
    const controller = createSelectionController({
        windowRef,
        THREE: {
            SkeletonHelper, Vector3, Quaternion, Group, Mesh, MeshBasicMaterial: Material,
            LineSegments, LineBasicMaterial: Material, BufferGeometry, Float32BufferAttribute,
            OctahedronGeometry: Geometry, SphereGeometry: Geometry, BoxGeometry: Geometry, TorusGeometry: Geometry,
            CapsuleGeometry: Geometry, ConeGeometry: Geometry, CylinderGeometry: Geometry
        },
        getEngine: () => engine,
        getSelectedObjects: () => [],
        getSelectedUUIDs: () => selectedUUIDs
    });

    const initialPickables = controller.syncEditorBoneHelpers([]);
    const [helper] = initialPickables;
    assert.equal(gizmoScene.children.length, 3);
    assert.equal(helper.userData.editorBoneOwner, owner);
    assert.equal(helper.userData.editorBoneSegments[0].child, childBone);
    const disconnectedHelper = gizmoScene.children.find((entry) => entry.userData?.editorBoneRelationshipKind === 'DISCONNECTED_INFERRED');
    assert.ok(disconnectedHelper);
    assert.equal(disconnectedHelper.userData.editorBoneSegments.length, 6);
    assert.ok(disconnectedHelper.userData.editorBoneSegments.every((entry) => entry.child === detachedControlBone));
    const terminalHelper = gizmoScene.children.find((entry) => entry.userData?.editorBoneTerminalHelper === true);
    assert.equal(terminalHelper, undefined);
    const defaultStickMeshes = initialPickables.filter((entry) => entry.userData?.editorBoneShape === 'STICK');
    assert.equal(defaultStickMeshes.length, 3);
    assert.deepEqual(
        defaultStickMeshes.map((entry) => entry.userData.editorBone.name).sort(),
        ['Child', 'Control', 'Root']
    );
    selectedUUIDs = ['hero_node_Child'];
    const defaultChildStick = defaultStickMeshes.find((entry) => entry.userData.editorBone === childBone);
    defaultChildStick.userData.updateEditorBoneShape();
    assert.equal(defaultChildStick.material.color, 0xffa726);
    selectedUUIDs = [];
    owner.bonePhysics = [{ boneName: 'Child', enabled: true, preset: 'hair' }];
    defaultChildStick.userData.updateEditorBoneShape();
    assert.equal(defaultChildStick.material.color, 0x50d98a);
    selectedUUIDs = ['hero_node_Child'];
    defaultChildStick.userData.updateEditorBoneShape();
    assert.equal(defaultChildStick.material.color, 0xffa726);
    selectedUUIDs = [];
    owner.bonePhysics = [];
    defaultChildStick.userData.updateEditorBoneShape();
    assert.equal(defaultChildStick.material.color, 0x4aa3ff);

    assert.deepEqual(normalizeBoneShapeOverrides([
        { boneName: 'Child', shape: 'cube' },
        { boneName: 'Child', shape: 'torus', thickness: 1.5, length: 0.75, offset: { x: 1, y: -0.5, z: 0.25 } },
        { boneName: 'Control', shape: 'stick', thickness: 2, length: 1.25 },
        { boneName: 'Root', shape: 'line' },
        { boneName: 'Ignored', shape: 'invalid' }
    ]), [
        { boneName: 'Child', shape: 'TORUS', thickness: 1.5, length: 0.75, offset: { x: 1, y: -0.5, z: 0.25 } },
        { boneName: 'Control', shape: 'STICK', thickness: 2, length: 1.25, offset: { x: 0, y: 0, z: 0 } },
        { boneName: 'Root', shape: 'LINE', thickness: 1, length: 1, offset: { x: 0, y: 0, z: 0 } }
    ]);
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
    assert.equal(rootShapeMesh.shapeScale.x, 0.8960000000000001);
    assert.equal(rootShapeMesh.material.color, 0x4aa3ff);
    selectedUUIDs = ['hero_node_Root'];
    rootShapeMesh.userData.updateEditorBoneShape();
    assert.equal(rootShapeMesh.material.color, 0xffa726);
    assert.equal(rootShapeMesh.material.opacity, 0.96);
    selectedUUIDs = [];
    rootBone.rotateYToX = true;
    rootBone.shapeAxisScale = 1.5;
    rootShapeMesh.userData.updateEditorBoneShape();
    assert.equal(rootShapeMesh.position.x, 0.75);
    assert.equal(rootShapeMesh.position.y, 0);
    assert.equal(rootShapeMesh.shapeScale.y, 1.5);
    assert.equal(rootShapeMesh.shapeDirection.x, 1);
    assert.equal(rootShapeMesh.shapeDirection.y, 0);
    rootShapeMesh.userData.editorBoneOffset = { x: 0, y: 0.25, z: 0 };
    rootShapeMesh.userData.updateEditorBoneShape();
    assert.equal(rootShapeMesh.position.x, 1.125);
    assert.ok(shapeMesh);
    assert.equal(shapeMesh.userData.editorBone, childBone);
    assert.equal(shapeMesh.position.y, 2);
    assert.equal(shapeMesh.position.x, 1);
    assert.equal(shapeMesh.shapeScale.y, 2);
    assert.equal(shapeMesh.shapeDirection.x, 1);
    assert.equal(shapeMesh.shapeDirection.y, 0);

    rootBone.rotateYToX = false;
    rootBone.shapeAxisScale = 1;
    childBone.rotateYToX = false;
    shapeMesh.userData.updateEditorBoneShape();
    assert.equal(shapeMesh.position.x, 0);
    assert.equal(shapeMesh.position.y, 3);
    assert.equal(shapeMesh.shapeDirection.x, 0);
    assert.equal(shapeMesh.shapeDirection.y, 1);

    shapeMesh.userData.editorBoneFallbackLocalEnd.set(0, 0.02, 0);
    shapeMesh.userData.updateEditorBoneShape();
    assert.ok(Math.abs(shapeMesh.position.y - 2.01) < 1e-9);
    assert.ok(Math.abs(shapeMesh.shapeScale.y - 0.02) < 1e-9);
    assert.ok(Math.abs(shapeMesh.shapeScale.x - 0.0056) < 1e-9);

    shapeMesh.userData.editorBoneOffset = { x: 0.5, y: -0.25, z: 1 };
    shapeMesh.userData.updateEditorBoneShape();
    assert.ok(Math.abs(shapeMesh.position.x - 0.5) < 1e-9);
    assert.ok(Math.abs(shapeMesh.position.y - 1.76) < 1e-9);
    assert.ok(Math.abs(shapeMesh.position.z - 1) < 1e-9);

    owner.editorShowBones = false;
    controller.syncEditorBoneHelpers([]);
    assert.equal(gizmoScene.children.length, 0);
    assert.equal(helper.disposed, true);
});

test('constraint indicator recognizes every bone constraint family, including disabled entries', async () => {
    const { hasBoneConstraint } = await loadEsmModuleFromRepo('engine/shared/BoneConstraintOrder.js');
    const owner = {
        editorBoneIK: [{ boneName: 'IK', enabled: false }],
        editorBoneChildOf: [{ boneName: 'Child Of', enabled: false }],
        editorBoneDampedTrack: [{ boneName: 'Damped Track', enabled: false }],
        bonePhysics: [{ boneName: 'Physics', enabled: false }]
    };
    for (const name of ['IK', 'Child Of', 'Damped Track', 'Physics']) {
        assert.equal(hasBoneConstraint(owner, name), true);
    }
    assert.equal(hasBoneConstraint(owner, 'No Constraint'), false);
    owner.bonePhysics = [];
    assert.equal(hasBoneConstraint(owner, 'Physics'), false);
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
    const selectionSource = await fs.readFile(path.join(REPO_ROOT, 'engine/editor/selection/SelectionController.js'), 'utf8');

    assert.match(gameObjectSource, /this\.editorShowBones = false/);
    assert.match(gameObjectSource, /editorShowBones: this\.editorShowBones/);
    assert.match(gameObjectSource, /this\.editorShowBones = data\.editorShowBones === true/);
    assert.match(gameObjectSource, /boneShapeOverrides: Array\.isArray\(this\.boneShapeOverrides\)/);
    assert.match(gameObjectSource, /thickness: Math\.max\(0\.05/);
    assert.match(gameObjectSource, /length: Math\.max\(0\.05/);
    assert.match(viewportSource, /prioritizeViewportIKHandle\(bone, ikHandle\)/);
    assert.match(viewportSource, /event\?\.button !== 0 \|\| !event\.ctrlKey/);
    assert.match(viewportSource, /handleCtrlLeftMouseMarqueeStart/);
    assert.doesNotMatch(viewportSource, /handleRightMouseMarqueeStart/);
    assert.match(viewportSource, /helper\?\.userData\?\.editorBone/);
    assert.match(viewportSource, /getEditorBoneHelpers/);
    assert.match(historySource, /this\.propertyPath === 'editorShowBones'/);
    assert.match(historySource, /this\.propertyPath === 'boneShapeOverrides'/);
    assert.match(dataInspectorSource, /id="inspector-bone-shape"/);
    assert.match(dataInspectorSource, /value="STICK"/);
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
    assert.match(dataBindingSource, /\['LINE', 'STICK', 'PRISM'/);
    assert.match(selectionSource, /EDITOR_BONE_STICK_THICKNESS_RATIO = 0\.035/);
    assert.match(selectionSource, /EDITOR_BONE_STICK_MIN_THICKNESS = [0-9.]+/);
    assert.match(selectionSource, /Math\.max\(\s*EDITOR_BONE_STICK_MIN_THICKNESS/);
    assert.match(selectionSource, /new THREERef\.CylinderGeometry\(0\.5, 0\.5, 1, 8, 1, false\)/);
    assert.match(selectionSource, /vertexColors: usesVolumeShading/);
});
