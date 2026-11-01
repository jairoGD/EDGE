const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');

async function loadEditableMesh() {
    const root = path.resolve(__dirname, '..');
    const coreUrl = pathToFileURL(path.join(root, 'engine/Core.js')).href;
    const source = await fs.readFile(path.join(root, 'engine/core/mesh/EditableMesh.js'), 'utf8');
    const moduleSource = source.replace("import * as THREE from 'three';", `import * as THREE from '${coreUrl}';`);
    return { THREE: await import(coreUrl), ...await import(`data:text/javascript;charset=utf-8,${encodeURIComponent(moduleSource)}`) };
}

async function loadMeshEditController() {
    const root = path.resolve(__dirname, '..');
    const coreUrl = pathToFileURL(path.join(root, 'engine/Core.js')).href;
    const meshSource = await fs.readFile(path.join(root, 'engine/core/mesh/EditableMesh.js'), 'utf8');
    const meshUrl = `data:text/javascript;base64,${Buffer.from(meshSource.replace("import * as THREE from 'three';", `import * as THREE from '${coreUrl}';`)).toString('base64')}`;
    const loopSource = await fs.readFile(path.join(root, 'engine/core/mesh/EditableMeshLoopCut.js'), 'utf8');
    const loopUrl = `data:text/javascript;base64,${Buffer.from(loopSource.replace("'./EditableMesh.js?v=4'", `'${meshUrl}'`)).toString('base64')}`;
    const dissolveSource = await fs.readFile(path.join(root, 'engine/core/mesh/EditableMeshDissolve.js'), 'utf8');
    const dissolveUrl = `data:text/javascript;base64,${Buffer.from(dissolveSource.replace("'./EditableMesh.js?v=4'", `'${meshUrl}'`)).toString('base64')}`;
    const selectionSource = await fs.readFile(path.join(root, 'engine/editor/mesh/MeshEditSelection.js'), 'utf8');
    const selectionUrl = `data:text/javascript;base64,${Buffer.from(selectionSource).toString('base64')}`;
    const controllerSource = await fs.readFile(path.join(root, 'engine/editor/mesh/MeshEditController.js'), 'utf8');
    const controllerModule = controllerSource
        .replace("import * as THREE from 'three';", `import * as THREE from '${coreUrl}';`)
        .replace("'./MeshEditSelection.js?v=1'", `'${selectionUrl}'`)
        .replace("'../../core/mesh/EditableMeshLoopCut.js?v=3'", `'${loopUrl}'`)
        .replace("'../../core/mesh/EditableMeshDissolve.js?v=4'", `'${dissolveUrl}'`)
        .replace("'../../core/mesh/EditableMesh.js?v=4'", `'${meshUrl}'`);
    return { THREE: await import(coreUrl), ...await import(`data:text/javascript;charset=utf-8,${encodeURIComponent(controllerModule)}`),
        ...await import(loopUrl), ...await import(dissolveUrl) };
}

test('primitive cube becomes six editable polygon faces', async () => {
    const { THREE, createEditableMeshFromGeometry, buildEditableGeometry, listEditableEdges } = await loadEditableMesh();
    const data = createEditableMeshFromGeometry(new THREE.BoxGeometry(1, 1, 1));
    assert.equal(data.vertices.length, 8);
    assert.equal(data.faces.length, 6);
    assert.ok(data.faces.every((face) => face.vertices.length === 4));
    assert.equal(listEditableEdges(data).length, 12);
    const geometry = buildEditableGeometry(data);
    assert.equal(geometry.userData.triangleFaceIndices.length, 12);
    assert.equal(geometry.getAttribute('position').count, 36);
});

test('face extrusion and subdivision survive serialization and rebuild', async () => {
    const { THREE, createEditableMeshFromGeometry, buildEditableGeometry, extrudeEditableFace, subdivideEditableFace } = await loadEditableMesh();
    const data = createEditableMeshFromGeometry(new THREE.BoxGeometry(1, 1, 1));
    const top = extrudeEditableFace(data, 0, 0.25);
    assert.equal(data.faces.length, 10);
    assert.equal(data.vertices.length, 12);
    assert.equal(data.faces[top].vertices.length, 4);
    const subdivided = subdivideEditableFace(data, top);
    assert.equal(subdivided.length, 4);
    assert.equal(data.faces.length, 13);
    const saved = JSON.parse(JSON.stringify(data));
    const geometry = buildEditableGeometry(saved);
    assert.equal(geometry.userData.triangleFaceIndices.length, 30);
    assert.ok([...geometry.getAttribute('position').array].every(Number.isFinite));
});

test('sphere, cylinder, capsule, and plane primitives produce editable faces', async () => {
    const { THREE, createEditableMeshFromGeometry } = await loadEditableMesh();
    for (const geometry of [
        new THREE.SphereGeometry(0.5, 8, 6),
        new THREE.CylinderGeometry(0.5, 0.5, 1, 8),
        new THREE.CapsuleGeometry(0.5, 1, 4, 8),
        new THREE.PlaneGeometry(1, 1)
    ]) {
        const data = createEditableMeshFromGeometry(geometry);
        assert.ok(data.vertices.length >= 4);
        assert.ok(data.faces.length >= 2);
    }
});

test('edge subdivision splits the shared edge in both neighboring faces', async () => {
    const { THREE, createEditableMeshFromGeometry, listEditableEdges, subdivideEditableEdge } = await loadEditableMesh();
    const data = createEditableMeshFromGeometry(new THREE.BoxGeometry(1, 1, 1));
    const edge = listEditableEdges(data)[0];
    const midpoint = subdivideEditableEdge(data, edge);
    assert.equal(data.vertices.length, 9);
    assert.equal(data.faces.filter((face) => face.vertices.includes(midpoint)).length, 2);
    assert.equal(listEditableEdges(data).length, 13);
});

test('two opposite edges subdivide their quad with a connecting cut', async () => {
    const { THREE, createEditableMeshFromGeometry, listEditableEdges, subdivideEditableEdges, buildEditableGeometry } = await loadEditableMesh();
    const data = createEditableMeshFromGeometry(new THREE.BoxGeometry(1, 1, 1));
    const [a, b, c, d] = data.faces[0].vertices;
    const edges = listEditableEdges(data);
    const findEdge = (x, y) => edges.find((edge) => [edge.a, edge.b].includes(x) && [edge.a, edge.b].includes(y));
    const result = subdivideEditableEdges(data, [findEdge(a, b), findEdge(c, d)]);
    assert.equal(result.midpoints.length, 2);
    assert.equal(data.vertices.length, 10);
    assert.equal(data.faces.length, 7);
    assert.equal(data.faces.filter((face) => face.vertices.includes(result.midpoints[0])
        && face.vertices.includes(result.midpoints[1])).length, 2);
    assert.equal(buildEditableGeometry(data).userData.triangleFaceIndices.length, 16);
});

test('loop cut crosses the full connected quad strip', async () => {
    const { THREE, createEditableMeshFromGeometry, listEditableEdges, collectEditableEdgeRing,
        subdivideEditableEdges, buildEditableGeometry } = await loadEditableMesh();
    const data = createEditableMeshFromGeometry(new THREE.BoxGeometry(1, 1, 1));
    const ring = collectEditableEdgeRing(data, listEditableEdges(data)[0]);
    assert.equal(ring.length, 4);
    const result = subdivideEditableEdges(data, ring);
    assert.equal(result.midpoints.length, 4);
    assert.equal(data.faces.length, 10);
    assert.equal(data.vertices.length, 12);
    assert.equal(buildEditableGeometry(data).userData.triangleFaceIndices.length, 20);
});

test('multiple loop cuts share topology and dissolve restores the original face strip', async () => {
    const { THREE, createEditableMeshFromGeometry, listEditableEdges } = await loadEditableMesh();
    const { cutEditableEdgeRing, dissolveEditableSelection } = await loadMeshEditController();
    const data = createEditableMeshFromGeometry(new THREE.BoxGeometry(1, 1, 1));
    const result = cutEditableEdgeRing(data, listEditableEdges(data)[0], 3);
    assert.equal(result.vertices.length, 12);
    assert.equal(data.vertices.length, 20);
    assert.equal(data.faces.length, 18);
    const loopKeys = new Set(result.loopEdgeKeys);
    const selected = listEditableEdges(data).flatMap((edge, index) =>
        loopKeys.has(edge.a < edge.b ? `${edge.a}:${edge.b}` : `${edge.b}:${edge.a}`) ? [index] : []);
    assert.equal(selected.length, 12);
    assert.equal(dissolveEditableSelection(data, 'edge', selected), true);
    assert.equal(data.faces.length, 6);
    assert.equal(data.vertices.length, 8);
    assert.ok(data.faces.every((face) => face.vertices.length === 4));
});

test('dissolving one slid loop keeps the cube closed and removes its moved vertices', async () => {
    const { THREE, createEditableMeshFromGeometry, listEditableEdges, buildEditableGeometry } = await loadEditableMesh();
    const { cutEditableEdgeRing, dissolveEditableSelection } = await loadMeshEditController();
    const data = createEditableMeshFromGeometry(new THREE.BoxGeometry(1, 1, 1));
    const result = cutEditableEdgeRing(data, listEditableEdges(data)[0], 1, 0.6);
    const selectedKeys = new Set(result.loopEdgeKeys);
    const selected = listEditableEdges(data).flatMap((edge, index) =>
        selectedKeys.has(edge.a < edge.b ? `${edge.a}:${edge.b}` : `${edge.b}:${edge.a}`) ? [index] : []);
    assert.equal(selected.length, 4);
    data.vertices[result.vertices[0]][0] += 0.08;
    assert.equal(dissolveEditableSelection(data, 'edge', selected), true);
    assert.equal(data.faces.length, 6);
    assert.equal(data.vertices.length, 8);
    assert.ok(data.faces.every((face) => face.vertices.length === 4));
    assert.ok(listEditableEdges(data).every((edge) => edge.faces.length === 2));
    assert.equal(buildEditableGeometry(data).userData.triangleFaceIndices.length, 12);
});

test('dissolving one of three loops preserves the other loops and never partially removes faces', async () => {
    const { THREE, createEditableMeshFromGeometry, listEditableEdges } = await loadEditableMesh();
    const { cutEditableEdgeRing, dissolveEditableSelection } = await loadMeshEditController();
    const data = createEditableMeshFromGeometry(new THREE.BoxGeometry(1, 1, 1));
    const startEdge = listEditableEdges(data)[0];
    const axis = data.vertices[startEdge.a].findIndex((value, index) =>
        Math.abs(value - data.vertices[startEdge.b][index]) > 0.1);
    const result = cutEditableEdgeRing(data, startEdge, 3, 0.4);
    const cutPosition = data.vertices[result.vertices[0]][axis];
    const firstFour = new Set(result.loopEdgeKeys.filter((key) => {
        const [a, b] = key.split(':').map(Number);
        return Math.abs(data.vertices[a][axis] - cutPosition) < 1e-6
            && Math.abs(data.vertices[b][axis] - cutPosition) < 1e-6;
    }));
    const selected = listEditableEdges(data).flatMap((edge, index) =>
        firstFour.has(edge.a < edge.b ? `${edge.a}:${edge.b}` : `${edge.b}:${edge.a}`) ? [index] : []);
    assert.equal(selected.length, 4);
    assert.equal(dissolveEditableSelection(data, 'edge', selected), true);
    assert.equal(data.faces.length, 14);
    assert.equal(data.vertices.length, 16);
    assert.ok(listEditableEdges(data).every((edge) => edge.faces.length === 2));
    const before = JSON.stringify(data);
    assert.equal(dissolveEditableSelection(data, 'edge', listEditableEdges(data).map((_, index) => index)), false);
    assert.equal(JSON.stringify(data), before);
});

test('loop cut slide shifts the cut while preserving its connected quad strip', async () => {
    const { THREE, createEditableMeshFromGeometry, listEditableEdges, buildEditableGeometry } = await loadEditableMesh();
    const { cutEditableEdgeRing } = await loadMeshEditController();
    const centered = createEditableMeshFromGeometry(new THREE.BoxGeometry(1, 1, 1));
    const slid = JSON.parse(JSON.stringify(centered));
    const edge = listEditableEdges(centered)[0];
    cutEditableEdgeRing(centered, edge, 1, 0);
    const result = cutEditableEdgeRing(slid, edge, 1, 0.5);
    assert.equal(slid.faces.length, 10);
    assert.equal(result.loopEdgeKeys.length, 4);
    const expected = centered.vertices[8].map((value, axis) =>
        value + (slid.vertices[edge.b][axis] - slid.vertices[edge.a][axis]) * 0.25);
    expected.forEach((value, axis) => assert.ok(Math.abs(slid.vertices[8][axis] - value) < 1e-6));
    assert.equal(buildEditableGeometry(slid).userData.triangleFaceIndices.length, 20);
    const many = createEditableMeshFromGeometry(new THREE.BoxGeometry(1, 1, 1));
    const strips = cutEditableEdgeRing(many, listEditableEdges(many)[0], 3, 0.5);
    assert.equal(strips.loopEdgeKeys.length, 12);
    for (const key of strips.loopEdgeKeys) {
        const [a, b] = key.split(':').map(Number);
        const length = Math.hypot(...many.vertices[a].map((value, axis) => value - many.vertices[b][axis]));
        assert.ok(Math.abs(length - 1) < 1e-6);
    }
});

test('dissolve merges selected edges, face patches, and vertex fans without holes', async () => {
    const { THREE, createEditableMeshFromGeometry, listEditableEdges, buildEditableGeometry } = await loadEditableMesh();
    const { dissolveEditableSelection } = await loadMeshEditController();
    const edgeData = createEditableMeshFromGeometry(new THREE.BoxGeometry(1, 1, 1));
    assert.equal(dissolveEditableSelection(edgeData, 'edge', [0]), true);
    assert.equal(edgeData.faces.length, 5);
    assert.ok(buildEditableGeometry(edgeData).getAttribute('position').count > 0);
    const faceData = createEditableMeshFromGeometry(new THREE.BoxGeometry(1, 1, 1));
    const adjacent = listEditableEdges(faceData)[0].faces;
    assert.equal(dissolveEditableSelection(faceData, 'face', adjacent), true);
    assert.equal(faceData.faces.length, 5);
    const vertexData = createEditableMeshFromGeometry(new THREE.BoxGeometry(1, 1, 1));
    assert.equal(dissolveEditableSelection(vertexData, 'vertex', [0]), true);
    assert.equal(vertexData.vertices.length, 7);
    assert.equal(vertexData.faces.length, 4);
});

test('deleting a selected face opens a hole and retains the remaining cube faces', async () => {
    const { THREE, createEditableMeshFromGeometry, buildEditableGeometry } = await loadEditableMesh();
    const { deleteEditableFaces } = await loadMeshEditController();
    const data = createEditableMeshFromGeometry(new THREE.BoxGeometry(1, 1, 1));
    assert.equal(deleteEditableFaces(data, [0]), true);
    assert.equal(data.faces.length, 5);
    assert.equal(data.vertices.length, 8);
    assert.equal(buildEditableGeometry(data).userData.triangleFaceIndices.length, 10);
});

test('concave dissolved polygons triangulate inside their boundary', async () => {
    const { buildEditableGeometry } = await loadEditableMesh();
    const data = { vertices: [[0, 0, 0], [2, 0, 0], [2, 2, 0], [1, 0.8, 0], [0, 2, 0]],
        faces: [{ vertices: [0, 1, 2, 3, 4], uvs: [[0, 0], [1, 0], [1, 1], [0.5, 0.4], [0, 1]] }] };
    const geometry = buildEditableGeometry(data);
    const positions = geometry.getAttribute('position');
    let area = 0;
    for (let index = 0; index < positions.count; index += 3) {
        const ax = positions.getX(index), ay = positions.getY(index);
        const bx = positions.getX(index + 1), by = positions.getY(index + 1);
        const cx = positions.getX(index + 2), cy = positions.getY(index + 2);
        const triangleArea = ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) * 0.5;
        assert.ok(triangleArea > 0);
        area += triangleArea;
    }
    assert.ok(Math.abs(area - 2.8) < 1e-5);
});

test('Geometry inspector offers mesh editing only for built-in primitives', async () => {
    const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');
    const { createModelMaterialRenderInspectorController } = await loadEsmModuleFromRepo('engine/editor/inspector/ModelMaterialRenderInspectorController.js');
    const windowRef = {};
    const inspector = createModelMaterialRenderInspectorController({
        windowRef, createInspectorSection: (_title, content) => content,
        getCachedModelList: () => []
    });
    const object = { type: 'GameObject', uuid: 'primitive', meshPath: 'engine/editor/basicGeometry/Cube.model', mesh: { traverse() {} }, getMeshes: () => [] };
    const html = inspector.buildModelMaterialRenderInspectorState(object, {}).modelSectionHtml;
    assert.match(html, /id="inspector-edit-mesh"/);
    assert.ok(html.indexOf('id="inspector-edit-mesh"') > html.indexOf('id="inspector-blend-shape-list"'));
    assert.doesNotMatch(inspector.buildModelMaterialRenderInspectorState({ ...object, meshPath: 'models/house.model' }, {}).modelSectionHtml, /id="inspector-edit-mesh"/);
});

test('mesh edit viewport selects a face, extrudes it, and undoes the edit', async () => {
    const { THREE, createMeshEditController } = await loadMeshEditController();
    const canvas = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) };
    const listeners = new Map();
    const documentRef = { getElementById: (id) => id === 'gl-canvas' ? canvas : null, addEventListener() {} };
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
    camera.position.set(0, 0, 5);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial());
    mesh.userData.isPrimitive = true;
    mesh.updateMatrixWorld(true);
    const object = { uuid: 'cube', meshPath: 'engine/editor/basicGeometry/Cube.model', mesh, physicsType: 'NONE' };
    const commands = [];
    const windowRef = {
        document: documentRef,
        engineRef: { gameObjects: [object], camera },
        historyRef: { execute: (command) => { commands.push(command); command.execute(); } },
        addEventListener: (name, callback) => listeners.set(name, callback),
        markSceneDirty() {}, refreshInspector() {}
    };
    const controller = createMeshEditController({ windowRef });
    assert.equal(controller.enter('cube'), true);
    assert.equal(object.editableMesh.faces.length, 6);
    listeners.get('pointerdown')({ target: canvas, button: 0, altKey: false, clientX: 50, clientY: 50,
        preventDefault() {}, stopImmediatePropagation() {} });
    assert.equal(controller.editFace('extrude'), true);
    assert.equal(object.editableMesh.faces.length, 10);
    controller.exit();
    commands[0].undo();
    assert.equal(object.editableMesh.faces.length, 6);
});

test('selected mesh face follows move, rotate, and scale gizmo transforms', async () => {
    const { THREE, createMeshEditController } = await loadMeshEditController();
    const canvas = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) };
    const listeners = new Map();
    const documentRef = { getElementById: (id) => id === 'gl-canvas' ? canvas : null, addEventListener() {} };
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
    camera.position.set(0, 0, 5);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);
    const scene = new THREE.Scene();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial());
    mesh.userData.isPrimitive = true;
    scene.add(mesh);
    scene.updateMatrixWorld(true);
    const object = { uuid: 'cube-transform', meshPath: 'engine/editor/basicGeometry/Cube.model', mesh, physicsType: 'NONE' };
    const controls = { object: null };
    const commands = [];
    const focusBounds = [];
    let contextItems = [];
    const windowRef = {
        document: documentRef, standardTransformControls: controls,
        engineRef: { gameObjects: [object], camera, scene,
            editorCamera: { focus: (box) => focusBounds.push(box.clone()) } },
        historyRef: { execute: (command) => { commands.push(command); command.execute(); } },
        addEventListener: (name, callback) => listeners.set(name, callback),
        updateGizmoWithTarget: (target) => { controls.object = target; },
        showContextMenu: (_event, items) => { contextItems = items; },
        markSceneDirty() {}, refreshInspector() {}
    };
    const controller = createMeshEditController({ windowRef });
    controller.enter(object.uuid);
    listeners.get('contextmenu')({ target: canvas, clientX: 50, clientY: 50,
        preventDefault() {}, stopImmediatePropagation() {} });
    assert.ok(contextItems.some((item) => item.label === 'Delete Faces (Delete)'));
    assert.ok(contextItems.some((item) => item.label === 'Dissolve Faces'));
    assert.ok(contextItems.some((item) => item.label === 'Loop Cut (Ctrl+R)'));
    assert.ok(!contextItems.some((item) => item.label === 'Copy World Transform'));
    assert.equal(controller.loopCut(), true);
    listeners.get('pointerdown')({ target: canvas, button: 2, preventDefault() {}, stopImmediatePropagation() {} });
    contextItems = [];
    listeners.get('contextmenu')({ target: canvas, clientX: 50, clientY: 50,
        preventDefault() {}, stopImmediatePropagation() {} });
    assert.deepEqual(contextItems, []);
    listeners.get('pointerdown')({ target: canvas, button: 0, altKey: false, clientX: 50, clientY: 50,
        preventDefault() {}, stopImmediatePropagation() {} });
    assert.equal(controller.focusSelection(), true);
    assert.equal(focusBounds.length, 1);
    assert.ok(focusBounds[0].getSize(new THREE.Vector3()).z < 1e-6);
    assert.ok(focusBounds[0].getCenter(new THREE.Vector3()).z > 0.4);
    assert.equal(controller.deleteSelection(), true);
    assert.equal(object.editableMesh.faces.length, 5);
    commands.at(-1).undo();
    assert.equal(object.editableMesh.faces.length, 6);
    const original = object.editableMesh.vertices.map((point) => [...point]);
    const selectedIds = object.editableMesh.faces[0].vertices;
    assert.ok(controls.object);

    const transform = (change) => {
        assert.equal(controller.beginTransformDrag(), true);
        change(controls.object);
        controls.object.updateMatrixWorld(true);
        assert.equal(controller.updateTransformDrag(), true);
        assert.equal(controller.endTransformDrag(), true);
        const after = object.editableMesh.vertices.map((point) => [...point]);
        commands.at(-1).undo();
        assert.deepEqual(object.editableMesh.vertices, original);
        return after;
    };
    const moved = transform((pivot) => { pivot.position.x += 1; });
    assert.equal(moved.filter((point, id) => Math.abs(point[0] - original[id][0]) > 0.5).length, 4);
    const rotated = transform((pivot) => { pivot.rotation.z += Math.PI / 2; });
    assert.ok(selectedIds.some((id) => Math.abs(rotated[id][0] - original[id][0]) > 0.2));
    const scaled = transform((pivot) => { pivot.scale.x = 2; });
    assert.ok(selectedIds.some((id) => Math.abs(scaled[id][0]) > Math.abs(original[id][0]) + 0.2));
    controller.setMode('edge');
    listeners.get('pointerdown')({ target: canvas, button: 0, altKey: false, clientX: 50, clientY: 40,
        preventDefault() {}, stopImmediatePropagation() {} });
    const edgeMoved = transform((pivot) => { pivot.position.y += 1; });
    assert.equal(edgeMoved.filter((point, id) => Math.abs(point[1] - original[id][1]) > 0.5).length, 2);
    controller.setMode('vertex');
    listeners.get('pointerdown')({ target: canvas, button: 0, altKey: false, clientX: 40, clientY: 40,
        preventDefault() {}, stopImmediatePropagation() {} });
    const vertexMoved = transform((pivot) => { pivot.position.z += 1; });
    assert.equal(vertexMoved.filter((point, id) => Math.abs(point[2] - original[id][2]) > 0.5).length, 1);
    controller.setMode('face');
    listeners.get('pointerdown')({ target: canvas, button: 0, altKey: false, clientX: 50, clientY: 50,
        preventDefault() {}, stopImmediatePropagation() {} });
    assert.equal(controller.beginTransformDrag(), true);
    assert.equal(controller.setDragWorldRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.PI / 4)), true);
    assert.notDeepEqual(object.editableMesh.vertices, original);
    assert.equal(controller.cancelTransformDrag(), true);
    assert.deepEqual(object.editableMesh.vertices, original);
    mesh.position.set(1, 0, 0);
    mesh.rotation.y = Math.PI / 2;
    mesh.scale.set(2, 1, 1);
    mesh.updateMatrixWorld(true);
    controller.refreshTransformGizmo();
    const transformedOriginal = object.editableMesh.vertices.map((point) => [...point]);
    assert.equal(controller.beginTransformDrag(), true);
    controls.object.position.z -= 1;
    assert.equal(controller.updateTransformDrag(), true);
    assert.equal(controller.endTransformDrag(), true);
    const localDeltas = object.editableMesh.vertices.map((point, id) => point[0] - transformedOriginal[id][0]);
    assert.equal(localDeltas.filter((delta) => Math.abs(delta - 0.5) < 1e-5).length, 4);
    assert.equal(localDeltas.filter((delta) => Math.abs(delta) > 1e-5).length, 4);
    commands.at(-1).undo();
    assert.deepEqual(object.editableMesh.vertices, transformedOriginal);
    controller.exit();
});

test('mesh rectangle selection collects vertices, crossing edges, and overlapping faces', async () => {
    const { collectMeshElementsInRect } = await import(pathToFileURL(path.join(__dirname, '../engine/editor/mesh/MeshEditSelection.js')).href);
    const vertices = [
        { x: 10, y: 10, z: 0 }, { x: 90, y: 10, z: 0 },
        { x: 90, y: 90, z: 0 }, { x: 10, y: 90, z: 0 },
        { x: 150, y: 150, z: 0 }
    ];
    const rect = { left: 45, top: 45, right: 55, bottom: 55 };
    assert.deepEqual(collectMeshElementsInRect('vertex', vertices, [], [], rect), []);
    assert.deepEqual(collectMeshElementsInRect('edge', vertices, [{ a: 0, b: 2 }, { a: 0, b: 1 }], [], rect), [0]);
    assert.deepEqual(collectMeshElementsInRect('face', vertices, [], [
        { vertices: [0, 1, 2, 3] }, { vertices: [1, 2, 4] }
    ], rect), [0]);
});

test('multi-selected mesh components transform together and rectangle selection supports subtraction', async () => {
    const { THREE, createMeshEditController } = await loadMeshEditController();
    const canvas = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) };
    const listeners = new Map();
    const documentRef = { getElementById: (id) => id === 'gl-canvas' ? canvas : null, addEventListener() {} };
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
    camera.position.z = 5;
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);
    const scene = new THREE.Scene();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial());
    mesh.userData.isPrimitive = true;
    scene.add(mesh);
    scene.updateMatrixWorld(true);
    const object = { uuid: 'multi-cube', meshPath: 'engine/editor/basicGeometry/Cube.model', mesh, physicsType: 'NONE' };
    const controls = { object: null };
    const commands = [];
    const windowRef = {
        document: documentRef, standardTransformControls: controls,
        engineRef: { gameObjects: [object], camera, scene },
        historyRef: { execute: (command) => { commands.push(command); command.execute(); } },
        addEventListener: (name, callback) => listeners.set(name, callback),
        updateGizmoWithTarget: (target) => { controls.object = target; },
        markSceneDirty() {}, refreshInspector() {}
    };
    const controller = createMeshEditController({ windowRef });
    controller.enter(object.uuid);
    for (const mode of ['face', 'edge', 'vertex']) {
        controller.setMode(mode);
        assert.equal(controller.toggleSelectAll(), true);
        assert.equal(controller.beginTransformDrag(), true);
        controller.cancelTransformDrag();
        assert.equal(controller.toggleSelectAll(), true);
        assert.equal(controller.beginTransformDrag(), false);
    }
    controller.setMode('face');
    const all = { left: 0, top: 0, right: 100, bottom: 100 };
    const original = object.editableMesh.vertices.map((point) => [...point]);
    assert.equal(controller.selectInRectangle(all), true);
    assert.equal(controller.beginTransformDrag(), true);
    controls.object.position.y += 1;
    controller.updateTransformDrag();
    controller.endTransformDrag();
    assert.equal(object.editableMesh.vertices.filter((point, id) => point[1] - original[id][1] > 0.9).length, 8);
    commands.at(-1).undo();
    assert.deepEqual(object.editableMesh.vertices, original);

    assert.equal(controller.editFace('subdivide'), true);
    assert.equal(object.editableMesh.vertices.length, 26);
    assert.equal(object.editableMesh.faces.length, 24);
    commands.at(-1).undo();
    assert.equal(object.editableMesh.faces.length, 6);

    assert.equal(controller.editFace('extrude'), true);
    assert.equal(object.editableMesh.faces.length, 30);
    commands.at(-1).undo();
    assert.equal(object.editableMesh.faces.length, 6);
    assert.equal(controller.duplicateSelection(), true);
    assert.equal(object.editableMesh.faces.length, 12);
    assert.equal(object.editableMesh.vertices.length, 16);
    commands.at(-1).undo();
    assert.equal(object.editableMesh.faces.length, 6);
    listeners.get('pointermove')({ target: canvas, clientX: 50, clientY: 40 });
    assert.equal(controller.loopCut(), true);
    assert.equal(controller.isLoopCutActive(), true);
    listeners.get('wheel')({ target: canvas, deltaY: -100, preventDefault() {}, stopImmediatePropagation() {} });
    listeners.get('wheel')({ target: canvas, deltaY: -100, preventDefault() {}, stopImmediatePropagation() {} });
    listeners.get('pointerdown')({ target: canvas, button: 0, preventDefault() {}, stopImmediatePropagation() {} });
    assert.equal(controller.isLoopCutActive(), true);
    const centeredPreview = [...mesh.getObjectByName('__editorMeshLoopCutPreview').geometry.getAttribute('position').array];
    listeners.get('pointermove')({ target: canvas, clientX: 54, clientY: 40,
        preventDefault() {}, stopImmediatePropagation() {} });
    const slidPreview = [...mesh.getObjectByName('__editorMeshLoopCutPreview').geometry.getAttribute('position').array];
    assert.notDeepEqual(slidPreview, centeredPreview);
    listeners.get('pointerdown')({ target: canvas, button: 0, preventDefault() {}, stopImmediatePropagation() {} });
    assert.equal(controller.isLoopCutActive(), false);
    assert.equal(object.editableMesh.faces.length, 18);
    assert.equal(object.editableMesh.vertices.length, 20);
    assert.equal(controller.dissolveSelection(), true);
    assert.equal(object.editableMesh.faces.length, 6);
    assert.equal(object.editableMesh.vertices.length, 8);
    commands.at(-1).undo();
    assert.equal(object.editableMesh.faces.length, 18);
    commands.at(-2).undo();
    assert.equal(object.editableMesh.faces.length, 6);

    controller.setMode('edge');
    controller.selectInRectangle(all);
    assert.equal(controller.editFace('subdivide'), true);
    assert.equal(object.editableMesh.vertices.length, 26);
    assert.equal(object.editableMesh.faces.length, 24);
    commands.at(-1).undo();
    assert.equal(object.editableMesh.vertices.length, 8);
    assert.equal(controller.loopCut(), true);
    assert.equal(controller.confirmLoopCut(), true);
    assert.equal(controller.confirmLoopCut(), true);
    assert.equal(object.editableMesh.vertices.length, 12);
    assert.equal(object.editableMesh.faces.length, 10);
    commands.at(-1).undo();
    assert.equal(object.editableMesh.faces.length, 6);

    controller.setMode('vertex');
    const clickVertex = (x, y, shiftKey = false) => listeners.get('pointerdown')({
        target: canvas, button: 0, altKey: false, shiftKey, clientX: x, clientY: y,
        preventDefault() {}, stopImmediatePropagation() {}
    });
    clickVertex(40, 40);
    clickVertex(60, 40, true);
    assert.equal(controller.beginTransformDrag(), true);
    controls.object.position.z += 1;
    controller.updateTransformDrag();
    controller.endTransformDrag();
    assert.equal(object.editableMesh.vertices.filter((point, id) => point[2] - original[id][2] > 0.9).length, 2);
    commands.at(-1).undo();
    controller.selectInRectangle(all);
    controller.selectInRectangle({ left: 0, top: 0, right: 50, bottom: 100 }, { subtractive: true });
    assert.equal(controller.beginTransformDrag(), true);
    controls.object.position.z += 1;
    controller.updateTransformDrag();
    controller.endTransformDrag();
    assert.equal(object.editableMesh.vertices.filter((point, id) => point[2] - original[id][2] > 0.9).length, 4);
    controller.exit();
});
