const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const flattenMenuItems = items => items.flatMap(item => item.submenu ? flattenMenuItems(item.submenu) : [item]);

async function loadEditableMesh() {
    const root = path.resolve(__dirname, '..');
    const coreUrl = pathToFileURL(path.join(root, 'engine/Core.js')).href;
    const seamsUrl = pathToFileURL(path.join(root, 'engine/core/mesh/EditableMeshSeams.js')).href;
    const polygonUrl = pathToFileURL(path.join(root, 'engine/shared/PolygonTopology.js')).href;
    const source = await fs.readFile(path.join(root, 'engine/core/mesh/EditableMesh.js'), 'utf8');
    const moduleSource = source.replace("'./EditableMeshSeams.js?v=1'", `'${seamsUrl}'`)
        .replace("'../../shared/PolygonTopology.js?v=1'", `'${polygonUrl}'`)
        .replace("import * as THREE from 'three';", `import * as THREE from '${coreUrl}';`);
    return { THREE: await import(coreUrl), ...await import(`data:text/javascript;charset=utf-8,${encodeURIComponent(moduleSource)}`) };
}

async function loadMeshEditController() {
    const root = path.resolve(__dirname, '..');
    const coreUrl = pathToFileURL(path.join(root, 'engine/Core.js')).href;
    const seamsUrl = pathToFileURL(path.join(root, 'engine/core/mesh/EditableMeshSeams.js')).href;
    const meshSource = await fs.readFile(path.join(root, 'engine/core/mesh/EditableMesh.js'), 'utf8');
    const polygonUrl = pathToFileURL(path.join(root, 'engine/shared/PolygonTopology.js')).href;
    const meshUrl = `data:text/javascript;base64,${Buffer.from(meshSource.replace("'./EditableMeshSeams.js?v=1'", `'${seamsUrl}'`)
        .replace("'../../shared/PolygonTopology.js?v=1'", `'${polygonUrl}'`)
        .replace("import * as THREE from 'three';", `import * as THREE from '${coreUrl}';`)).toString('base64')}`;
    const loopSource = await fs.readFile(path.join(root, 'engine/core/mesh/EditableMeshLoopCut.js'), 'utf8');
    const loopUrl = `data:text/javascript;base64,${Buffer.from(loopSource.replace("'./EditableMeshSeams.js?v=1'", `'${seamsUrl}'`).replace("'./EditableMesh.js?v=7'", `'${meshUrl}'`)).toString('base64')}`;
    const dissolveSource = await fs.readFile(path.join(root, 'engine/core/mesh/EditableMeshDissolve.js'), 'utf8');
    const dissolveUrl = `data:text/javascript;base64,${Buffer.from(dissolveSource.replace("'./EditableMeshSeams.js?v=1'", `'${seamsUrl}'`).replace("'./EditableMesh.js?v=7'", `'${meshUrl}'`)).toString('base64')}`;
    const moduleUrls = new Map();
    async function loadLocalModule(file) {
        if (moduleUrls.has(file)) return moduleUrls.get(file);
        let source = await fs.readFile(file, 'utf8');
        source = source.replace("from 'three'", `from '${coreUrl}'`);
        for (const match of [...source.matchAll(/from '(\.[^']+)'/g)]) {
            const dependency = path.resolve(path.dirname(file), match[1].split('?')[0]);
            source = source.replace(match[0], `from '${await loadLocalModule(dependency)}'`);
        }
        const url = `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
        moduleUrls.set(file, url);
        return url;
    }
    const bevelUrl = await loadLocalModule(path.join(root, 'engine/core/mesh/EditableMeshBevel.js'));
    const faceOpsUrl = await loadLocalModule(path.join(root, 'engine/core/mesh/EditableMeshFaceOperations.js'));
    const normalsUrl = await loadLocalModule(path.join(root, 'engine/core/mesh/EditableMeshNormals.js'));
    const mergePrimitivesUrl = await loadLocalModule(path.join(root, 'engine/editor/objects/MergePrimitiveObjects.js'));
    const edgeExtrudeUrl = await loadLocalModule(path.join(root, 'engine/core/mesh/EditableMeshEdgeExtrude.js'));
    const slideUrl = await loadLocalModule(path.join(root, 'engine/core/mesh/EditableMeshSlide.js'));
    const slideToolUrl = await loadLocalModule(path.join(root, 'engine/editor/mesh/MeshEditSlideTool.js'));
    const overlayUrl = await loadLocalModule(path.join(root, 'engine/editor/mesh/MeshEditSelectionOverlay.js'));
    const materialToolUrl = await loadLocalModule(path.join(root, 'engine/editor/mesh/MeshEditMaterialTool.js'));
    const materialSlotsUrl = await loadLocalModule(path.join(root, 'engine/core/mesh/EditableMeshMaterials.js'));
    const connectUrl = await loadLocalModule(path.join(root, 'engine/core/mesh/EditableMeshConnect.js'));
    const inflateToolUrl = await loadLocalModule(path.join(root, 'engine/editor/mesh/MeshEditInflateTool.js'));
    const inflateUrl = await loadLocalModule(path.join(root, 'engine/core/mesh/EditableMeshInflate.js'));
    const knifeUrl = await loadLocalModule(path.join(root, 'engine/core/mesh/EditableMeshKnife.js'));
    const knifeToolUrl = await loadLocalModule(path.join(root, 'engine/editor/mesh/MeshEditKnifeTool.js'));
    const resultSelectionUrl = await loadLocalModule(path.join(root, 'engine/editor/mesh/MeshEditResultSelection.js'));
    const subdivideToolUrl = await loadLocalModule(path.join(root, 'engine/editor/mesh/MeshEditSubdivideTool.js'));
    const subdivideUrl = await loadLocalModule(path.join(root, 'engine/core/mesh/EditableMeshSubdivide.js'));
    const cornerAngleToolUrl = await loadLocalModule(path.join(root, 'engine/editor/mesh/MeshEditCornerAngleTool.js'));
    const duplicateUrl = await loadLocalModule(path.join(root, 'engine/core/mesh/EditableMeshDuplicate.js'));
    const removeDoublesToolUrl = await loadLocalModule(path.join(root, 'engine/editor/mesh/MeshEditRemoveDoublesTool.js'));
    const contextMenuUrl = await loadLocalModule(path.join(root, 'engine/editor/mesh/MeshEditContextMenu.js'));
    const surfaceQueryUrl = await loadLocalModule(path.join(root, 'engine/core/mesh/MeshSurfaceQuery.js'));
    const selectionSource = await fs.readFile(path.join(root, 'engine/editor/mesh/MeshEditSelection.js'), 'utf8');
    const selectionUrl = `data:text/javascript;base64,${Buffer.from(selectionSource).toString('base64')}`;
    const topologySource = await fs.readFile(path.join(root, 'engine/editor/mesh/MeshEditTopology.js'), 'utf8');
    const topologyUrl = `data:text/javascript;base64,${Buffer.from(topologySource).toString('base64')}`;
    const bevelToolSource = await fs.readFile(path.join(root, 'engine/editor/mesh/MeshEditBevelTool.js'), 'utf8');
    const bevelToolUrl = `data:text/javascript;base64,${Buffer.from(bevelToolSource
        .replace("import * as THREE from 'three';", `import * as THREE from '${coreUrl}';`)
        .replace("'../../core/mesh/EditableMeshBevel.js?v=10'", `'${bevelUrl}'`)
        .replace("'../../core/mesh/EditableMesh.js?v=7'", `'${meshUrl}'`)).toString('base64')}`;
    const controllerSource = await fs.readFile(path.join(root, 'engine/editor/mesh/MeshEditController.js'), 'utf8');
    const visibilityUrl = await loadLocalModule(path.join(root, 'engine/editor/mesh/MeshEditVisibility.js'));
    const controllerModule = controllerSource
        .replace("'./MeshEditVisibility.js?v=1'", `'${visibilityUrl}'`)
        .replace("'../../core/mesh/EditableMeshSeams.js?v=1'", `'${seamsUrl}'`)
        .replace("'../../core/mesh/EditableMeshDuplicate.js?v=2'", `'${duplicateUrl}'`)
        .replace("'./MeshEditRemoveDoublesTool.js?v=1'", `'${removeDoublesToolUrl}'`)
        .replace("'./MeshEditSubdivideTool.js?v=2'", `'${subdivideToolUrl}'`)
        .replace("'./MeshEditCornerAngleTool.js?v=2'", `'${cornerAngleToolUrl}'`)
        .replace(/'\.\/MeshEditContextMenu\.js\?v=\d+'/, `'${contextMenuUrl}'`)
        .replace(/'\.\.\/\.\.\/core\/mesh\/MeshSurfaceQuery\.js\?v=\d+'/, `'${surfaceQueryUrl}'`)
        .replace("'./MeshEditResultSelection.js?v=1'", `'${resultSelectionUrl}'`)
        .replace(/'\.\/MeshEditKnifeTool\.js\?v=\d+'/, `'${knifeToolUrl}'`)
        .replace("'./MeshEditInflateTool.js?v=2'", `'${inflateToolUrl}'`)
        .replace("'../../core/mesh/EditableMeshConnect.js?v=2'", `'${connectUrl}'`)
        .replace("'./MeshEditMaterialTool.js?v=1'", `'${materialToolUrl}'`)
        .replace("'../../core/mesh/EditableMeshMaterials.js?v=2'", `'${materialSlotsUrl}'`)
        .replace("'./MeshEditSelectionOverlay.js?v=5'", `'${overlayUrl}'`)
        .replace("'./MeshEditSlideTool.js?v=1'", `'${slideToolUrl}'`)
        .replace("'../../core/mesh/EditableMeshEdgeExtrude.js?v=2'", `'${edgeExtrudeUrl}'`)
        .replace(/'\.\.\/\.\.\/core\/mesh\/EditableMeshFaceOperations\.js\?v=\d+'/, `'${faceOpsUrl}'`)
        .replace("'../../core/mesh/EditableMeshNormals.js?v=1'", `'${normalsUrl}'`)
        .replace("import * as THREE from 'three';", `import * as THREE from '${coreUrl}';`)
        .replace("'./MeshEditSelection.js?v=1'", `'${selectionUrl}'`)
        .replace("'./MeshEditTopology.js?v=3'", `'${topologyUrl}'`)
        .replace("'./MeshEditBevelTool.js?v=11'", `'${bevelToolUrl}'`)
        .replace("'../../core/mesh/EditableMeshLoopCut.js?v=5'", `'${loopUrl}'`)
        .replace("'../../core/mesh/EditableMeshDissolve.js?v=6'", `'${dissolveUrl}'`)
        .replace("'../../core/mesh/EditableMeshBevel.js?v=10'", `'${bevelUrl}'`)
        .replace(/'\.\.\/\.\.\/core\/mesh\/EditableMesh\.js\?v=\d+'/, `'${meshUrl}'`);
    return { THREE: await import(coreUrl), ...await import(`data:text/javascript;charset=utf-8,${encodeURIComponent(controllerModule)}`), ...await import(seamsUrl), ...await import(mergePrimitivesUrl),
        ...await import(duplicateUrl), ...await import(contextMenuUrl), ...await import(subdivideToolUrl), ...await import(subdivideUrl), ...await import(cornerAngleToolUrl), ...await import(knifeToolUrl), ...await import(knifeUrl), ...await import(inflateToolUrl), ...await import(inflateUrl), ...await import(connectUrl), ...await import(materialToolUrl), ...await import(materialSlotsUrl), ...await import(slideUrl), ...await import(edgeExtrudeUrl), ...await import(faceOpsUrl), ...await import(loopUrl), ...await import(dissolveUrl), ...await import(bevelUrl), ...await import(topologyUrl) };
}

test('corner angle matches addon deflection, preserves unselected normals and survives serialization', async () => {
    const { THREE, createEditableMeshFromGeometry, buildEditableGeometry, faceNormal } = await loadEditableMesh();
    const data = createEditableMeshFromGeometry(new THREE.BoxGeometry(2, 2, 2));
    const original = structuredClone(data);
    const baseline = buildEditableGeometry(data);
    const flat = faceNormal(data, data.faces[0]);
    const normalForFace = (geometry, faceIndex) => {
        const triangle = geometry.userData.triangleFaceIndices.indexOf(faceIndex);
        return new THREE.Vector3().fromBufferAttribute(geometry.getAttribute('normal'), triangle * 3);
    };
    data.faces[0].cornerAngle = 0;
    assert.ok(normalForFace(buildEditableGeometry(data), 0).distanceTo(flat) < 1e-6);
    data.faces[0].cornerAngle = 20;
    const partial = buildEditableGeometry(data);
    assert.ok(Math.abs(THREE.MathUtils.radToDeg(normalForFace(partial, 0).angleTo(flat)) - 20) < 1e-5);
    assert.ok(normalForFace(partial, 1).distanceTo(normalForFace(baseline, 1)) < 1e-6);
    data.faces[0].cornerAngle = 90;
    const smooth = buildEditableGeometry(JSON.parse(JSON.stringify(data)));
    const normal = normalForFace(smooth, 0);
    assert.ok(Math.abs(Math.abs(normal.x) - 1 / Math.sqrt(3)) < 1e-6);
    assert.ok(Math.abs(Math.abs(normal.y) - 1 / Math.sqrt(3)) < 1e-6);
    assert.ok(Math.abs(Math.abs(normal.z) - 1 / Math.sqrt(3)) < 1e-6);
    delete data.faces[0].cornerAngle;
    assert.deepEqual(data, original);
    assert.deepEqual(Array.from(smooth.attributes.position.array), Array.from(baseline.attributes.position.array));
    assert.deepEqual(Array.from(smooth.attributes.uv.array), Array.from(baseline.attributes.uv.array));
});

test('corner angle panel previews selected faces, confirms before another action and supports cancel and undo', async () => {
    const { createMeshEditCornerAngleTool } = await loadMeshEditController();
    const makeElement = tag => ({ tagName: tag, style: {}, children: [], listeners: {},
        append(...children) { this.children.push(...children); },
        addEventListener(type, callback) { this.listeners[type] = callback; },
        contains(target) { return this === target || this.children.some(child => child.contains(target)); },
        remove() { this.removed = true; }, focus() {}, select() {} });
    const body = makeElement('body'), listeners = new Map(), history = [];
    const before = { vertices: [[0,0,0],[1,0,0],[0,1,0]], faces: [
        { vertices: [0,1,2], uvs: [[0,0],[1,0],[0,1]], materialIndex: 2 },
        { vertices: [2,1,0] }
    ] };
    const object = { editableMesh: structuredClone(before) };
    const windowRef = { innerHeight: 700, document: { body, createElement: makeElement },
        addEventListener(type, callback) { listeners.set(type, callback); },
        historyRef: { execute(command) { history.push(command); command.execute(); } } };
    const tool = createMeshEditCornerAngleTool({ windowRef,
        getState: () => ({ object, mode: 'face', selection: new Set([0]) }),
        getCanvas: () => ({ getBoundingClientRect: () => ({ left: 0, right: 800, top: 0, bottom: 600 }) }),
        applyData(data, target, options) { assert.equal(options.updatePhysics, false); target.editableMesh = structuredClone(data); }
    });
    assert.equal(tool.begin(), true);
    const panel = body.children.at(-1), input = panel.children[1].children[0];
    assert.equal(panel.style.left, '12px');
    assert.equal(panel.style.bottom, '112px');
    input.value = '15'; input.listeners.input();
    input.value = '25'; input.listeners.input();
    assert.equal(object.editableMesh.faces[0].cornerAngle, 25);
    assert.deepEqual(object.editableMesh.faces[1], before.faces[1]);
    assert.equal(history.length, 0);
    listeners.get('pointerdown')({ target: body });
    assert.equal(panel.removed, true); assert.equal(history.length, 1);
    history[0].undo(); assert.deepEqual(object.editableMesh, before);
    history[0].execute(); assert.equal(object.editableMesh.faces[0].cornerAngle, 25);
    tool.begin();
    const nextPanel = body.children.at(-1), nextInput = nextPanel.children[1].children[0];
    nextInput.value = '0'; nextInput.listeners.input();
    assert.equal(tool.handleKey({ key: 'Escape', target: nextInput }), true);
    assert.equal(object.editableMesh.faces[0].cornerAngle, 25);
    assert.equal(nextPanel.removed, true); assert.equal(history.length, 1);
    tool.begin();
    assert.equal(tool.handleKey({ key: 'Enter', target: body.children.at(-1) }), true);
    assert.equal(body.children.at(-1).removed, true);
});

test('multiple subdivision cuts create uniform shared quad grids and preserve face attributes', async () => {
    const { THREE, createEditableMeshFromGeometry, listEditableEdges, buildEditableGeometry } = await loadEditableMesh();
    const { subdivideEditableSelection } = await loadMeshEditController();
    const data = createEditableMeshFromGeometry(new THREE.BoxGeometry(2,2,2));
    data.faces.forEach((face, index) => { face.materialIndex = index; face.cornerAngle = 25; });
    const original = structuredClone(data);
    const result = subdivideEditableSelection(data, listEditableEdges(data), 3);
    assert.equal(data.faces.length, 96);
    assert.equal(data.vertices.length, 98);
    assert.ok(listEditableEdges(data).every(edge => edge.faces.length === 2));
    assert.equal(new Set(data.vertices.map(p => p.join(':'))).size, data.vertices.length);
    data.faces.forEach((face, index) => {
        assert.equal(face.vertices.length, 4);
        assert.equal(face.materialIndex, original.faces[result.faceSources[index]].materialIndex);
        assert.equal(face.cornerAngle, 25);
        assert.ok(face.uvs.every(uv => uv.every(value => value >= 0 && value <= 1)));
    });
    assert.equal(buildEditableGeometry(data).attributes.position.count, 96*6);
    const strip = { vertices: [[0,0,0],[4,0,0],[4,4,0],[0,4,0]],
        faces: [{ vertices: [0,1,2,3], uvs: [[0,0],[1,0],[1,1],[0,1]], materialIndex: 2 }] };
    subdivideEditableSelection(strip, [{a:0,b:1},{a:2,b:3}], 3);
    assert.equal(strip.faces.length, 4);
    assert.ok(strip.faces.every(face => face.vertices.length === 4 && face.materialIndex === 2));
    const geometry = buildEditableGeometry(strip);
    assert.equal(geometry.attributes.position.count, 24);
});

test('subdivide panel replaces its preview from baseline and commits one undoable operation', async () => {
    const { THREE, createMeshEditSubdivideTool } = await loadMeshEditController();
    const { createEditableMeshFromGeometry } = await loadEditableMesh();
    const makeElement = tag => ({ tagName: tag, style: {}, children: [], listeners: {},
        append(...children) { this.children.push(...children); },
        addEventListener(type, callback) { this.listeners[type] = callback; },
        contains(target) { return this === target || this.children.some(child => child.contains(target)); },
        remove() { this.removed = true; }, focus() {}, select() {} });
    const body = makeElement('body'), listeners = new Map(), commands = [];
    const object = { editableMesh: createEditableMeshFromGeometry(new THREE.BoxGeometry(2,2,2)) };
    const original = structuredClone(object.editableMesh);
    const state = { object, mode: 'face', selection: new Set([0,1,2,3,4,5]) };
    const windowRef = { innerHeight: 600, document: { body, createElement: makeElement },
        addEventListener(type, callback) { listeners.set(type, callback); },
        historyRef: { execute(command) { commands.push(command); command.execute(); } } };
    const tool = createMeshEditSubdivideTool({ windowRef, getState: () => state,
        getCanvas: () => ({ getBoundingClientRect: () => ({left:10,right:800,top:0,bottom:600}) }),
        applyData(data, target) { target.editableMesh = structuredClone(data); }, refreshTransformGizmo() {} });
    assert.equal(tool.begin(), true);
    assert.equal(object.editableMesh.faces.length, 24);
    const panel = body.children.at(-1), input = panel.children[1].children[0];
    assert.equal(panel.style.left, '22px'); assert.equal(panel.style.bottom, '12px');
    input.value = '3'; input.listeners.input();
    assert.equal(object.editableMesh.faces.length, 96);
    input.value = '2'; input.listeners.input();
    assert.equal(object.editableMesh.faces.length, 54);
    assert.equal(state.selection.size, 54); assert.equal(commands.length, 0);
    assert.equal(tool.handleKey({key:'Enter',target:input}), true);
    assert.equal(panel.removed, true); assert.equal(commands.length, 1);
    commands[0].undo(); assert.deepEqual(object.editableMesh, original); assert.equal(state.selection.size, 6);
    commands[0].execute(); assert.equal(object.editableMesh.faces.length, 54);
    tool.begin(); tool.handleKey({key:'Escape',target:body});
    assert.equal(object.editableMesh.faces.length, 54); assert.equal(commands.length, 1);
    tool.begin(); listeners.get('pointerdown')({ target: body });
    assert.equal(commands.length, 2); assert.equal(body.children.at(-1).removed, true);
});

test('leaving mesh edit destroys every overlay and rebuilds collision from only the model', async () => {
    const { THREE, createMeshEditController } = await loadMeshEditController();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1,1,1), new THREE.MeshBasicMaterial());
    mesh.userData.isPrimitive = true;
    const scene = new THREE.Scene(); scene.add(mesh);
    let rebuilds = 0;
    const object = { uuid: 'clean-edit', mesh, meshPath: 'cube', physicsType: 'STATIC',
        initPhysicsBody() {
            // Deliberately inspect every descendant without filtering helper
            // flags: cleanup itself must remove them before physics runs.
            const meshes = [];
            mesh.traverse(node => {
                assert.ok(!node.userData.isHelper, 'No auxiliary may remain when rebuilding collision');
                if (node.isMesh) meshes.push(node);
            });
            assert.deepEqual(meshes, [mesh]); rebuilds++;
        } };
    const windowRef = { document: { getElementById() { return null; }, addEventListener() {} },
        engineRef: { scene, physicsWorld: {}, gameObjects: [object] }, addEventListener() {} };
    const controller = createMeshEditController({ windowRef });
    assert.equal(controller.enter(object.uuid), true);
    controller.selectAll();
    assert.ok(mesh.getObjectByName('__editorMeshSelectedEdges'));
    assert.equal(controller.editFace('subdivide'), true);
    const overlay = mesh.getObjectByName('__editorMeshEditOverlay');
    let disposed = 0;
    const auxiliaries = [];
    overlay.traverse(node => {
        if (node.geometry && !node.userData.sharedGeometry) {
            auxiliaries.push(node.geometry);
            node.geometry.addEventListener('dispose', () => disposed++);
        }
    });
    const beforeExit = rebuilds;
    controller.exit();
    assert.equal(rebuilds, beforeExit+1, 'Exit replaces any collider created earlier in edit mode');
    assert.equal(disposed, auxiliaries.length);
    assert.equal(mesh.getObjectByName('__editorMeshEditOverlay'), undefined);
    assert.equal(overlay.parent, null);
    assert.equal(controller.isActive(), false);
    assert.ok(!scene.children.some(node => node.userData.isHelper), 'No detached auxiliary is left in the scene');
});

test('mesh context menu groups operations and omits unavailable entries and empty categories', async () => {
    const { buildMeshEditMenu, availableMeshMenuItems } = await loadMeshEditController();
    const calls = [];
    const actions = { duplicate: () => calls.push('duplicate'), toggleOccluded: () => calls.push('toggle') };
    const all = buildMeshEditMenu({mode:'face',count:6,showOccluded:false,canDuplicate:true,actions});
    assert.deepEqual(all.map(item=>item.label),['Mesh','Transform','Shading','Selection']);
    assert.ok(all.every(item=>item.submenu.length>0));
    assert.ok(!all.some(item=>item.label==='Delete'));
    assert.ok(all.find(item=>item.label==='Mesh').submenu.some(item=>item.label==='Dissolve Faces'));
    assert.ok(all.find(item=>item.label==='Mesh').submenu.some(item=>item.label==='Delete Faces (Delete)'));
    assert.ok(!all.find(item=>item.label==='Mesh').submenu.some(item=>item.label==='Knife (K)'));
    assert.deepEqual(all.find(item=>item.label==='Shading').submenu.slice(0,2).map(item=>item.label),
        ['Flip Normals','Recalculate Normals (Shift+N)']);
    assert.ok(flattenMenuItems(all).every(item=>!item.disabled));
    all.find(item=>item.label==='Mesh').submenu.find(item=>item.label==='Duplicate (Shift+D)').action();
    const checkbox = all.find(item=>item.label==='Selection').submenu.find(item=>typeof item.checked==='boolean');
    assert.equal(checkbox.checked,false); checkbox.action(); assert.deepEqual(calls,['duplicate','toggle']);
    const empty = buildMeshEditMenu({mode:'vertex',count:0,showOccluded:true,canDuplicate:false,actions});
    assert.deepEqual(empty.map(item=>item.label),['Mesh','Selection']);
    assert.ok(flattenMenuItems(empty).every(item=>!item.disabled));
    assert.ok(!flattenMenuItems(empty).some(item=>item.label==='Duplicate (Shift+D)'));
    assert.deepEqual(availableMeshMenuItems([{label:'Empty',submenu:[{label:'Hidden',disabled:true}]}]),[]);
    const edgeMenu=buildMeshEditMenu({mode:'edge',count:2,showOccluded:false,canDuplicate:false,actions});
    assert.deepEqual(edgeMenu.find(item=>item.label==='UV').submenu.map(item=>item.label),['Mark Seam','Clear Seam']);
    assert.ok(!edgeMenu.some(item=>item.label==='Delete'));
});

test('Mark Seam and Clear Seam persist edge marks, display them, undo and avoid physics rebuilds',async()=>{
    const {THREE,createMeshEditController}=await loadMeshEditController();
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial());mesh.userData.isPrimitive=true;
    let physics=0;const commands=[];
    const object={uuid:'seam-cube',mesh,meshPath:'cube',physicsType:'STATIC',initPhysicsBody(){physics++;}};
    const windowRef={document:{getElementById(){return null;},addEventListener(){}},
        engineRef:{scene:new THREE.Scene(),gameObjects:[object],physicsWorld:{}},addEventListener(){},
        historyRef:{execute(command){commands.push(command);command.execute();}}};
    const controller=createMeshEditController({windowRef});controller.enter(object.uuid);controller.setMode('edge');controller.selectAll();
    const before=structuredClone(object.editableMesh),baseline=physics;
    assert.equal(controller.markSeams(),true);assert.equal(object.editableMesh.seams.length,12);
    assert.equal(physics,baseline);assert.deepEqual(object.editableMesh.faces,before.faces);
    assert.deepEqual(JSON.parse(JSON.stringify(object.editableMesh)).seams,object.editableMesh.seams);
    controller.clearSelection();assert.equal(mesh.getObjectByName('__editorMeshSeams').geometry.instanceCount,12);
    controller.selectAll();assert.equal(controller.markSeams(false),true);assert.deepEqual(object.editableMesh.seams,[]);
    assert.equal(mesh.getObjectByName('__editorMeshSeams'),undefined);assert.equal(physics,baseline);
    commands.at(-1).undo();assert.equal(object.editableMesh.seams.length,12);
    commands[0].undo();assert.deepEqual(object.editableMesh,before);controller.exit();
});

test('seam marks follow subdivision, copying, loop cuts and vertex compaction',async()=>{
    const {THREE,createEditableMeshFromGeometry,listEditableEdges,subdivideEditableEdges}=await loadEditableMesh();
    const {setEditableSeams,duplicateEditableSelection,deleteEditableFaces,subdivideEditableSelection,cutEditableEdgeRing}=await loadMeshEditController();
    const original=createEditableMeshFromGeometry(new THREE.BoxGeometry());
    const first=listEditableEdges(original)[0];setEditableSeams(original,[first],true);
    const split=structuredClone(original);subdivideEditableEdges(split,[first]);assert.equal(split.seams.length,2);
    const many=structuredClone(original);subdivideEditableSelection(many,[first],3);assert.equal(many.seams.length,4);
    const loop=structuredClone(original);cutEditableEdgeRing(loop,first,2);assert.equal(loop.seams.length,3);
    const copied=structuredClone(original);duplicateEditableSelection(copied,'face',[0,1,2,3,4,5]);assert.equal(copied.seams.length,2);
    const remappedBefore=copied.seams[1].split(':').map(Number).map(id=>copied.vertices[id]);
    deleteEditableFaces(copied,[0,1,2,3,4,5]);assert.equal(copied.seams.length,1);
    assert.deepEqual(copied.seams[0].split(':').map(Number).map(id=>copied.vertices[id]),remappedBefore);
    for(const data of [split,many,loop,copied]){
        const keys=new Set(listEditableEdges(data).map(e=>e.a<e.b?`${e.a}:${e.b}`:`${e.b}:${e.a}`));
        assert.ok(data.seams.every(key=>keys.has(key)));
    }
});

test('Tab toggles primitive mesh editing and shares the Inspector finish action', async () => {
    const { THREE, createMeshEditController } = await loadMeshEditController();
    const { createEditorHotkeysController } = await loadEsmModuleFromRepo('engine/editor/input/EditorHotkeysController.js');
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    mesh.userData.isPrimitive = true;
    const cube = { uuid: 'cube', mesh, meshPath: 'cube', physicsType: 'NONE' };
    const imported = { uuid: 'imported', mesh: new THREE.Mesh() };
    const documentRef = { activeElement: null, getElementById: () => null, addEventListener() {} };
    const listeners = [];
    const windowRef = {
        document: documentRef,
        engineRef: { scene: new THREE.Scene(), gameObjects: [cube, imported] },
        layoutMgr: { hoveredPanel: { type: 'viewport' } },
        addEventListener(type, listener, capture) { listeners.push({ type, listener, capture }); }
    };
    const meshEdit = createMeshEditController({ windowRef });
    let selected = imported.uuid;
    createEditorHotkeysController({ windowRef, documentRef, THREE, getSingleSelectedUUID: () => selected });
    const { listener: keydown } = listeners.findLast(entry => entry.type === 'keydown' && entry.capture === true);
    const tab = (overrides = {}) => {
        let handled = false;
        keydown({ code: 'Tab', key: 'Tab', preventDefault() { handled = true; }, ...overrides });
        return handled;
    };

    assert.equal(tab(), false);
    selected = cube.uuid;
    assert.equal(tab(), true);
    assert.equal(meshEdit.isEditing(cube), true);
    meshEdit.selectAll();
    meshEdit.clearSelection();
    assert.equal(tab({ repeat: true }), true);
    assert.equal(meshEdit.isEditing(cube), true);
    documentRef.activeElement = { tagName: 'INPUT' };
    assert.equal(tab(), false);
    documentRef.activeElement = null;
    assert.equal(tab({ shiftKey: true }), false);
    assert.equal(tab(), true);
    assert.equal(meshEdit.isActive(), false);
    assert.equal(tab({ repeat: true }), true);
    assert.equal(meshEdit.isActive(), false);

    windowRef.layoutMgr.hoveredPanel.type = 'outliner';
    assert.equal(tab(), true);
    assert.equal(windowRef.uiEditMesh(cube.uuid), true);
    assert.equal(meshEdit.isActive(), false);
    windowRef.engineRef.isPlaying = true;
    assert.equal(tab(), false);
});

test('whole-mesh duplication works in face, edge and vertex modes and selects only each copy', async () => {
    const { THREE, createMeshEditController } = await loadMeshEditController();
    for(const mode of ['face','edge','vertex']) {
        const mesh=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial());mesh.userData.isPrimitive=true;
        const object={uuid:`duplicate-${mode}`,mesh,meshPath:'cube',physicsType:'NONE'};
        const commands=[];
        const windowRef={document:{getElementById(){return null;},addEventListener(){}},
            engineRef:{scene:new THREE.Scene(),gameObjects:[object]},addEventListener(){},
            historyRef:{execute(command){commands.push(command);command.execute();}}};
        const controller=createMeshEditController({windowRef});controller.enter(object.uuid);controller.setMode(mode);controller.selectAll();
        const before=structuredClone(object.editableMesh);
        assert.equal(controller.duplicateSelection(),true,mode);
        assert.equal(object.editableMesh.vertices.length,16);assert.equal(object.editableMesh.faces.length,12);
        assert.ok(object.editableMesh.faces.slice(6).every(face=>face.vertices.every(id=>id>=8)));
        assert.equal(controller.duplicateSelection(),true,'Repeated duplication must duplicate just the selected copy');
        assert.equal(object.editableMesh.vertices.length,24);assert.equal(object.editableMesh.faces.length,18);
        commands.at(-1).undo();assert.equal(object.editableMesh.faces.length,12);
        commands[0].undo();assert.deepEqual(object.editableMesh,before);
        commands[0].execute();assert.equal(object.editableMesh.faces.length,12);
        controller.exit();
    }
});

test('Remove Doubles runs from the mesh context menu in each selection mode and supports undo and redo', async () => {
    const { THREE, createMeshEditController } = await loadMeshEditController();
    for (const mode of ['vertex', 'edge', 'face']) {
        const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
        mesh.userData.isPrimitive = true;
        const object = { uuid: 'weld-cube', mesh, meshPath: 'cube', physicsType: 'NONE' };
        const listeners = new Map(), commands = [], canvas = {};
        let menu = [], settings;
        const windowRef = {
            document: { getElementById: id => id === 'gl-canvas' ? canvas : null, addEventListener() {} },
            engineRef: { scene: new THREE.Scene(), gameObjects: [object] },
            addEventListener: (name, callback) => listeners.set(name, callback),
            historyRef: { execute(command) { commands.push(command); command.execute(); } },
            __contextActionPanelController: {
                registerActionRenderer() {},
                showAction(action, payload) {
                    assert.equal(action, 'remove-doubles');
                    settings = payload;
                    return true;
                },
                hide() { settings = null; },
                containsTarget() { return false; }
            },
            showContextMenu: (_event, items) => { menu = items; }
        };
        const controller = createMeshEditController({ windowRef });
        controller.enter(object.uuid);
        controller.setMode(mode);
        controller.selectAll();
        const original = structuredClone(object.editableMesh);
        controller.duplicateSelection();
        const openMenu = () => {
            listeners.get('contextmenu')({ target: canvas, preventDefault() {}, stopImmediatePropagation() {} });
            return menu.find(item => item.label === 'Mesh').submenu.find(item => item.label === 'Remove Doubles');
        };
        assert.equal(openMenu().action(), true);
        assert.equal(settings.onApply(), false, 'The unselected original is outside the weld selection');
        assert.equal(commands.length, 1);
        object.editableMesh.vertices.slice(8).forEach(point => { point[0] += 0.001; });
        const offsetCopy = structuredClone(object.editableMesh);
        controller.selectAll();
        assert.equal(openMenu().action(), true);
        assert.deepEqual(object.editableMesh, offsetCopy);
        settings.onInput(0.002);
        assert.deepEqual(object.editableMesh, original);
        settings.onInput(0);
        assert.deepEqual(object.editableMesh, offsetCopy, 'Lowering the tolerance restores the preview baseline');
        settings.onInput(0.002);
        assert.equal(controller.handleRemoveDoublesKey({ key: 'Escape' }), true);
        assert.deepEqual(object.editableMesh, offsetCopy);
        assert.equal(commands.length, 1);
        assert.equal(openMenu().action(), true);
        settings.onInput(0.002);
        assert.equal(controller.handleRemoveDoublesKey({ key: 'Enter' }), true);
        assert.equal(commands.length, 2);
        assert.deepEqual(object.editableMesh, original);
        commands.at(-1).undo();
        assert.deepEqual(object.editableMesh, offsetCopy);
        commands.at(-1).execute();
        assert.deepEqual(object.editableMesh, original);
        controller.exit();
    }
});

test('Remove Doubles keeps face-corner UVs and remaps seams when a face splits at a coincident point', async () => {
    const url = pathToFileURL(path.resolve(__dirname, '../engine/core/mesh/EditableMeshRemoveDoubles.js'));
    const { removeEditableDoubles } = await import(url.href);
    const uvs = [[0, 0], [1, 0], [1, 1], [0.5, 0.5], [0, 1], [1, 0.5]];
    const mesh = {
        vertices: [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 0, 0], [-1, 1, 0], [-1, 0, 0], [0.000001, 0, 0]],
        faces: [{ vertices: [0, 1, 2, 3, 4, 5], uvs, materialIndex: 2 }, { vertices: [0, 3, 5] }],
        seams: ['0:3', '3:4']
    };
    const result = removeEditableDoubles(mesh, [0, 3, 6]);
    assert.equal(result.count, 1);
    assert.deepEqual(result.faceMap, [[0, 1], []]);
    assert.deepEqual(mesh.faces.map(face => face.vertices), [[0, 1, 2], [0, 3, 4]]);
    assert.deepEqual(mesh.faces.map(face => face.uvs), [uvs.slice(0, 3), uvs.slice(3)]);
    assert.ok(mesh.faces.every(face => face.materialIndex === 2));
    assert.deepEqual(mesh.seams, ['0:3']);
    assert.deepEqual(mesh.vertices.at(-1), [0.000001, 0, 0]);
});

test('Remove Doubles uses Euclidean distance across spatial cells and only welds selected vertices', async () => {
    const url = pathToFileURL(path.resolve(__dirname, '../engine/core/mesh/EditableMeshRemoveDoubles.js'));
    const { removeEditableDoubles } = await import(url.href);
    const mesh = { vertices: [[-0.0001, 0, 0], [0.0001, 0, 0], [0.0008, 0.0009, 0], [0.0001, 0, 0]], faces: [] };
    const result = removeEditableDoubles(mesh, [0, 1, 2], 0.001);
    assert.equal(result.count, 1);
    assert.deepEqual([...result.vertexMap], [[0, 0], [1, 0], [2, 1], [3, 2]]);
    assert.deepEqual(mesh.vertices, [[-0.0001, 0, 0], [0.0008, 0.0009, 0], [0.0001, 0, 0]]);
});

test('duplicating a connected vertex selection preserves UVs, materials and shared topology', async () => {
    const { THREE,createEditableMeshFromGeometry,listEditableEdges }=await loadEditableMesh();
    const { duplicateEditableSelection }=await loadMeshEditController();
    const data=createEditableMeshFromGeometry(new THREE.BoxGeometry());
    data.faces.forEach((face,i)=>{face.materialIndex=i;face.cornerAngle=20;});
    const other=structuredClone(data);
    data.vertices.push(...other.vertices.map(p=>[p[0]+3,p[1],p[2]]));
    data.faces.push(...other.faces.map(face=>({...face,vertices:face.vertices.map(id=>id+8)})));
    const result=duplicateEditableSelection(data,'vertex',[0,1,2,3,4,5,6,7]);
    assert.equal(result.faceIndices.length,6);assert.equal(result.vertexIds.length,8);
    assert.equal(data.faces.length,18);assert.equal(data.vertices.length,24);
    result.faceIndices.forEach((id,i)=>{
        assert.deepEqual(data.faces[id].uvs,other.faces[i].uvs);
        assert.equal(data.faces[id].materialIndex,i);assert.equal(data.faces[id].cornerAngle,20);
    });
    assert.ok(listEditableEdges(data).every(edge=>edge.faces.length===2));
});

test('mesh selection exposes selected faces and notifies the UV filter on selection and edit exit', async () => {
    const {THREE,createMeshEditController}=await loadMeshEditController();
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial());mesh.userData.isPrimitive=true;
    const object={uuid:'uv-selection',mesh,meshPath:'cube',physicsType:'NONE'},events=[];
    const windowRef={document:{getElementById(){return null;},addEventListener(){}},
        engineRef:{scene:new THREE.Scene(),gameObjects:[object]},addEventListener(){},
        CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail;}},dispatchEvent(event){events.push(event);}};
    const controller=createMeshEditController({windowRef});controller.enter(object.uuid);controller.selectAll();
    assert.equal(controller.getSelectionSnapshot().faceIndices.length,6);
    assert.equal(events.filter(event=>event.type==='edge-mesh-selection-changed').at(-1).detail.uuid,object.uuid);
    controller.setMode('edge');controller.selectAll();assert.equal(controller.getSelectionSnapshot().faceIndices.length,6);
    controller.invertSelection();assert.deepEqual(controller.getSelectionSnapshot().faceIndices,[]);
    controller.exit();assert.equal(controller.getSelectionSnapshot().uuid,null);
    assert.equal(events.filter(event=>event.type==='edge-mesh-selection-changed').at(-1).detail.uuid,null);
});

test('UV changes update the primitive and persist without changing geometry or rebuilding physics', async () => {
    const {THREE,createMeshEditController}=await loadMeshEditController();
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial());mesh.userData.isPrimitive=true;
    let physics=0,dirty=0;
    const object={uuid:'uv-apply',mesh,meshPath:'cube',physicsType:'STATIC',initPhysicsBody(){physics++;}};
    const windowRef={document:{getElementById(){return null;},addEventListener(){}},
        engineRef:{scene:new THREE.Scene(),physicsWorld:{},gameObjects:[object]},addEventListener(){},markSceneDirty(){dirty++;}};
    const controller=createMeshEditController({windowRef});controller.enter(object.uuid);
    const before=structuredClone(object.editableMesh),positions=Array.from(mesh.geometry.attributes.position.array);
    const baselinePhysics=physics,baselineDirty=dirty;
    const data=structuredClone(before);data.faces[0].uvs[0]=[0.23,0.84];
    assert.equal(controller.applyUVData(object.uuid,data,{markDirty:false}),true);
    assert.equal(physics,baselinePhysics);assert.equal(dirty,baselineDirty);
    assert.deepEqual(Array.from(mesh.geometry.attributes.position.array),positions);
    assert.deepEqual(object.editableMesh.vertices,before.vertices);
    assert.ok(Array.from(mesh.geometry.attributes.uv.array).some(value=>Math.abs(value-0.23)<1e-6));
    controller.applyUVData(object.uuid,data);assert.equal(dirty,baselineDirty+1);
    const restored=JSON.parse(JSON.stringify(object.editableMesh));assert.deepEqual(restored.faces[0].uvs[0],[0.23,0.84]);
    windowRef.engineRef.isPlaying=true;assert.equal(controller.applyUVData(object.uuid,before),false);
    windowRef.engineRef.isPlaying=false;controller.exit();
});

test('H hides editor geometry without deleting it and Alt+H or Finish restores the full model',async()=>{
    const {THREE,createMeshEditController}=await loadMeshEditController();
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial());mesh.userData.isPrimitive=true;
    let dirty=0,physics=0;
    const object={uuid:'hidden-mesh',mesh,meshPath:'cube',physicsType:'STATIC',initPhysicsBody(){
        assert.equal(mesh.geometry.attributes.position.count,36,'Physics must always receive the complete cube');physics++;}};
    const windowRef={document:{getElementById(){return null;},addEventListener(){}},engineRef:{scene:new THREE.Scene(),physicsWorld:{},gameObjects:[object]},
        addEventListener(){},markSceneDirty(){dirty++;}};
    const controller=createMeshEditController({windowRef});controller.enter(object.uuid);controller.selectAll();
    const original=structuredClone(object.editableMesh),baselineDirty=dirty,baselinePhysics=physics;
    assert.equal(controller.hideSelection(),true);assert.equal(mesh.geometry.attributes.position.count,0);
    assert.deepEqual(object.editableMesh,original);assert.equal(dirty,baselineDirty);assert.equal(physics,baselinePhysics);
    for(const mode of ['face','edge','vertex']){controller.setMode(mode);controller.selectAll();assert.deepEqual(controller.getSelectionSnapshot().selection,[]);}
    assert.equal(controller.revealHidden(),true);assert.equal(mesh.geometry.attributes.position.count,36);
    controller.selectAll();assert.equal(controller.hideSelection(),true);
    const edited=structuredClone(original);edited.faces[0].uvs[0]=[0.25,0.5];controller.applyUVData(object.uuid,edited);
    assert.equal(mesh.geometry.attributes.position.count,0,'A UV refresh must preserve the edit-session mask');
    assert.deepEqual(object.editableMesh,edited);assert.equal(physics,baselinePhysics);
    controller.exit();assert.equal(mesh.geometry.attributes.position.count,36);assert.equal(physics,baselinePhysics+1);
    assert.deepEqual(JSON.parse(JSON.stringify(object.editableMesh)),edited,'No hidden flag may leak into saved mesh data');
    assert.equal(controller.revealHidden(),false);assert.equal(mesh.visible,true);
});

test('hiding one mesh island leaves the other selectable and model edits keep the hidden island intact',async()=>{
    const {THREE,createEditableMeshFromGeometry,buildEditableGeometry}=await loadEditableMesh();
    const {createMeshEditController}=await loadMeshEditController();
    const data=createEditableMeshFromGeometry(new THREE.BoxGeometry());
    data.vertices.forEach(p=>p[0]-=1.5);const other=createEditableMeshFromGeometry(new THREE.BoxGeometry());
    data.vertices.push(...other.vertices.map(p=>[p[0]+1.5,p[1],p[2]]));
    data.faces.push(...other.faces.map(face=>({...face,vertices:face.vertices.map(id=>id+8)})));data.sourcePath='two-cubes';
    const mesh=new THREE.Mesh(buildEditableGeometry(data),new THREE.MeshBasicMaterial());mesh.userData.isPrimitive=true;
    const object={uuid:'islands',mesh,meshPath:data.sourcePath,editableMesh:data,physicsType:'NONE'};
    const camera=new THREE.OrthographicCamera(-3,3,2,-2,0.1,100);camera.position.z=5;camera.updateMatrixWorld(true);
    const canvas={getBoundingClientRect:()=>({left:0,top:0,width:600,height:400})};
    const windowRef={document:{getElementById:id=>id==='gl-canvas'?canvas:null,addEventListener(){}},
        engineRef:{scene:new THREE.Scene(),gameObjects:[object],camera},addEventListener(){}};
    const controller=createMeshEditController({windowRef});controller.enter(object.uuid);
    controller.selectInRectangle({left:0,top:0,right:299,bottom:400});controller.selectLinked();
    assert.equal(controller.getSelectionSnapshot().faceIndices.length,6);controller.hideSelection();
    assert.equal(mesh.geometry.userData.triangleFaceIndices.length,12);
    assert.ok(mesh.geometry.userData.triangleFaceIndices.every(id=>id>=6));
    controller.selectAll();assert.equal(controller.getSelectionSnapshot().faceIndices.length,6);
    assert.ok(controller.getSelectionSnapshot().faceIndices.every(id=>id>=6));
    controller.duplicateSelection();assert.equal(object.editableMesh.faces.length,18);
    assert.equal(mesh.geometry.userData.triangleFaceIndices.length,24);
    controller.exit();assert.equal(mesh.geometry.userData.triangleFaceIndices.length,36);
});

test('edge extrusion shares duplicate vertices and bridges the boundary with outward faces', async () => {
    const { THREE, listEditableEdges, createEditableMeshFromGeometry } = await loadEditableMesh();
    const { extrudeEditableEdges } = await loadMeshEditController();
    const data = createEditableMeshFromGeometry(new THREE.BoxGeometry(1, 1, 1));
    data.faces.splice(0, 1);
    const boundary = listEditableEdges(data).flatMap((edge, index) => edge.faces.length === 1 ? [index] : []);
    assert.equal(extrudeEditableEdges(data, boundary).length, 4);
    assert.equal(data.vertices.length, 12);
    assert.equal(data.faces.length, 9);
    assert.equal(listEditableEdges(data).filter(edge => edge.faces.length === 1).length, 4);
    assert.ok(listEditableEdges(data).every(edge => edge.faces.length <= 2));
});

test('fill closes a selected hole and rejects interior edges', async () => {
    const { THREE, createEditableMeshFromGeometry, listEditableEdges, buildEditableGeometry } = await loadEditableMesh();
    const { fillEditableBoundary } = await loadMeshEditController();
    const data = createEditableMeshFromGeometry(new THREE.BoxGeometry(1, 1, 1));
    data.faces.splice(0, 1);
    const boundary = listEditableEdges(data).flatMap((edge, index) => edge.faces.length === 1 ? [index] : []);
    const before = structuredClone(data);
    assert.deepEqual(fillEditableBoundary(data, [listEditableEdges(data).findIndex(edge => edge.faces.length === 2)]), []);
    assert.deepEqual(data, before);
    assert.equal(fillEditableBoundary(data, boundary).length, 1);
    assert.ok(listEditableEdges(data).every(edge => edge.faces.length === 2));
    assert.equal(buildEditableGeometry(data).userData.triangleFaceIndices.length, 12);
    const winding = new Map();
    data.faces.forEach(face => face.vertices.forEach((a, corner) => {
        const b = face.vertices[(corner + 1) % face.vertices.length], key = [a, b].sort().join(':');
        winding.set(key, (winding.get(key) || 0) + (a < b ? 1 : -1));
    }));
    assert.ok([...winding.values()].every(value => value === 0));
});

test('one boundary edge fills a quad-sized hole and rejects ambiguous boundary branches', async () => {
    const { THREE, createEditableMeshFromGeometry, listEditableEdges } = await loadEditableMesh();
    const { fillEditableBoundary } = await loadMeshEditController();
    const data = createEditableMeshFromGeometry(new THREE.BoxGeometry(1,1,1));
    data.faces.splice(0,1);
    const second = structuredClone(data), offset = data.vertices.length;
    data.vertices.push(...second.vertices.map(p => [p[0]+3,p[1],p[2]]));
    data.faces.push(...second.faces.map(face => ({ ...face, vertices: face.vertices.map(id => id+offset) })));
    const seed = listEditableEdges(data).findIndex(edge => edge.faces.length === 1);
    const before = structuredClone(data);
    assert.equal(fillEditableBoundary(data, [seed]).length, 1);
    assert.equal(data.faces.length, before.faces.length+1);
    assert.ok(data.faces.at(-1).vertices.every(id => id < offset));
    assert.equal(listEditableEdges(data).filter(edge => edge.faces.length === 1).length, 4,
        'The other disconnected hole must remain open');
    const winding = new Map();
    data.faces.filter(face => face.vertices.every(id => id < offset)).forEach(face => face.vertices.forEach((a,i) => {
        const b = face.vertices[(i+1)%face.vertices.length], key = [a,b].sort().join(':');
        winding.set(key, (winding.get(key)||0)+(a<b?1:-1));
    }));
    assert.ok([...winding.values()].every(v => v === 0));
    const ambiguous = { vertices: [[0,0,0],[1,0,0],[0,1,0],[-1,0,0],[0,-1,0]],
        faces: [{vertices:[0,1,2]}, {vertices:[0,3,4]}] };
    const copy = structuredClone(ambiguous);
    assert.deepEqual(fillEditableBoundary(ambiguous, [0]), []);
    assert.deepEqual(ambiguous, copy);
});

test('repeated F from one boundary edge fills one quad at a time and advances selection', async () => {
    const { THREE, buildEditableGeometry, listEditableEdges } = await loadEditableMesh();
    const { createMeshEditController } = await loadMeshEditController();
    const data = { vertices: [], faces: [], sourcePath: 'quad-frame' };
    for (let y=0;y<=3;y++) for (let x=0;x<=5;x++) data.vertices.push([x,y,0]);
    for (let y=0;y<3;y++) for (let x=0;x<5;x++) {
        if (y===1 && x>=1 && x<=3) continue;
        const a=y*6+x;
        data.faces.push({vertices:[a,a+1,a+7,a+6],uvs:[[0,0],[1,0],[1,1],[0,1]]});
    }
    const original = structuredClone(data), commands = [], listeners = new Map();
    const mesh = new THREE.Mesh(buildEditableGeometry(data), new THREE.MeshBasicMaterial()); mesh.userData.isPrimitive=true;
    const object = {uuid:'incremental-fill',mesh,meshPath:data.sourcePath,editableMesh:data,physicsType:'NONE'};
    const camera = new THREE.OrthographicCamera(0,5,3,0,0.1,20); camera.position.z=5; camera.updateMatrixWorld(true);
    const canvas={getBoundingClientRect:()=>({left:0,top:0,width:200,height:200})};
    const windowRef={document:{getElementById:id=>id==='gl-canvas'?canvas:null,addEventListener(){}},
        engineRef:{scene:new THREE.Scene(),gameObjects:[object],camera},
        historyRef:{execute(command){commands.push(command);command.execute();}},
        addEventListener:(name,callback)=>listeners.set(name,callback)};
    const controller=createMeshEditController({windowRef});controller.enter(object.uuid);controller.setMode('edge');
    listeners.get('pointerdown')({target:canvas,button:0,clientX:40,clientY:100,preventDefault(){},stopImmediatePropagation(){}});
    for(let step=1;step<=3;step++) {
        assert.equal(controller.fillOrFocus(),true, `F ${step} must use the advancing edge without reselecting`);
        assert.equal(object.editableMesh.faces.length,original.faces.length+step);
        const face=object.editableMesh.faces.at(-1);
        assert.equal(face.vertices.length,4);
        const points=face.vertices.map(id=>object.editableMesh.vertices[id]);
        assert.equal(Math.min(...points.map(p=>p[0])),step);
        assert.equal(Math.max(...points.map(p=>p[0])),step+1);
        assert.ok(points.every(p=>p[1]===1||p[1]===2));
        assert.ok(listEditableEdges(object.editableMesh).every(e=>e.faces.length<=2));
    }
    assert.equal(object.editableMesh.vertices.length,original.vertices.length);
    assert.equal(controller.fillOrFocus(),false,'Once closed, F must not create duplicate faces');
    assert.equal(commands.length,3);
    const result=structuredClone(object.editableMesh);
    commands.at(-1).undo();assert.equal(object.editableMesh.faces.length,original.faces.length+2);
    commands.at(-1).execute();assert.deepEqual(object.editableMesh,result);
    const winding=new Map();
    result.faces.forEach(face=>face.vertices.forEach((a,i)=>{
        const b=face.vertices[(i+1)%face.vertices.length],key=[a,b].sort().join(':');
        const entry=winding.get(key)||[];entry.push(a<b?1:-1);winding.set(key,entry);
    }));
    assert.ok([...winding.values()].filter(v=>v.length===2).every(v=>v[0]+v[1]===0));
    controller.exit();
});

test('linked selection expands only seeded components in vertex, edge and face modes', async () => {
    const { listEditableEdges } = await loadEditableMesh();
    const { collectLinkedMeshSelection } = await loadMeshEditController();
    const data = { vertices: [[0,0,0],[1,0,0],[1,1,0],[0,1,0],[3,0,0],[4,0,0],[4,1,0],[3,1,0],[9,9,9]],
        faces: [{vertices:[0,1,2,3]}, {vertices:[4,5,6,7]}] };
    const edges = listEditableEdges(data);
    for (const [mode, expected] of [['vertex',4],['edge',4],['face',1]]) {
        const linked = collectLinkedMeshSelection(data, edges, mode, new Set([0]));
        assert.equal(linked.length, expected);
        assert.ok(linked.every(id => id < expected));
        assert.deepEqual(collectLinkedMeshSelection(data, edges, mode, []), []);
    }
    assert.equal(collectLinkedMeshSelection(data, edges, 'face', [0,1]).length, 2);
    assert.deepEqual(collectLinkedMeshSelection(data, edges, 'vertex', [8]), [8]);
});

test('grow and shrink selection change exactly one adjacent layer in every component mode', async () => {
    const { listEditableEdges } = await loadEditableMesh();
    const { resizeMeshSelection } = await loadMeshEditController();
    const data = { vertices: [], faces: [] };
    for (let y=0;y<=5;y++) for(let x=0;x<=5;x++) data.vertices.push([x,y,0]);
    for (let y=0;y<5;y++) for(let x=0;x<5;x++) {
        const a=y*6+x; data.faces.push({vertices:[a,a+1,a+7,a+6]});
    }
    const edges = listEditableEdges(data);
    const seedEdge = edges.findIndex(e => (e.a===14&&e.b===15)||(e.a===15&&e.b===14));
    for(const [mode,seed,size] of [['face',12,5],['vertex',14,5],['edge',seedEdge,7]]) {
        const input = new Set([seed]);
        const grown = resizeMeshSelection(data,edges,mode,input);
        assert.equal(grown.length,size, `${mode} must grow only one layer`);
        assert.deepEqual([...input],[seed], 'The source selection must remain unchanged');
        assert.deepEqual(resizeMeshSelection(data,edges,mode,grown,true),[seed]);
        assert.deepEqual(resizeMeshSelection(data,edges,mode,[seed],true),[]);
        assert.deepEqual(resizeMeshSelection(data,edges,mode,[]),[]);
    }
    const plus = resizeMeshSelection(data,edges,'face',[12]);
    assert.equal(resizeMeshSelection(data,edges,'face',plus).length,13);
    const all = data.faces.map((_,i)=>i);
    assert.equal(resizeMeshSelection(data,edges,'face',all,true).length,9,
        'Shrink removes the outer border of a fully selected open surface');
});

test('inverting selection switches all to none and back in every mesh selection mode', async () => {
    const { THREE, createMeshEditController } = await loadMeshEditController();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial()); mesh.userData.isPrimitive = true;
    const object = {uuid:'invert-test',mesh,meshPath:'cube',physicsType:'NONE'};
    const windowRef = {document:{getElementById(){return null;},addEventListener(){}},
        engineRef:{scene:new THREE.Scene(),gameObjects:[object]},addEventListener(){}};
    const controller = createMeshEditController({windowRef}); controller.enter(object.uuid);
    for (const mode of ['vertex','edge','face']) {
        controller.setMode(mode); controller.selectAll();
        assert.equal(controller.invertSelection(), true);
        assert.equal(controller.selectLinked(), false, 'All selected elements should become unselected');
        controller.invertSelection();
        assert.equal(controller.selectLinked(), true, 'An empty selection should invert to all elements');
        controller.invertSelection();
        assert.equal(controller.selectLinked(), false);
    }
    controller.exit();
});

test('fill accepts two adjacent edges, two opposite edges, and three edges', async () => {
    const { THREE, createEditableMeshFromGeometry, listEditableEdges } = await loadEditableMesh();
    const { fillEditableBoundary } = await loadMeshEditController();
    for (const kind of ['adjacent', 'opposite', 'three']) {
        const data = createEditableMeshFromGeometry(new THREE.BoxGeometry(1, 1, 1));
        data.faces.splice(0, 1);
        const edges = listEditableEdges(data), boundary = edges.flatMap((edge, index) => edge.faces.length === 1 ? [index] : []);
        const first = edges[boundary[0]];
        const second = boundary.slice(1).find(index => {
            const edge = edges[index], touches = [edge.a, edge.b].some(id => id === first.a || id === first.b);
            return kind === 'opposite' ? !touches : touches;
        });
        const selected = kind === 'three' ? boundary.slice(0, 3) : [boundary[0], second];
        const filled = fillEditableBoundary(data, selected);
        assert.equal(filled.length, 1, kind);
        assert.equal(data.faces[filled[0]].vertices.length, kind === 'adjacent' ? 3 : 4);
        assert.ok(listEditableEdges(data).every(edge => edge.faces.length <= 2));
    }
});

test('adjacent faces extrude as one connected region without internal side faces', async () => {
    const { THREE, createEditableMeshFromGeometry, listEditableEdges } = await loadEditableMesh();
    const { extrudeEditableRegion } = await loadMeshEditController();
    const data = createEditableMeshFromGeometry(new THREE.BoxGeometry(1, 1, 1));
    const selected = listEditableEdges(data)[0].faces;
    assert.equal(extrudeEditableRegion(data, selected).length, 2);
    assert.equal(data.faces.length, 12);
    assert.equal(data.vertices.length, 14);
    assert.ok(listEditableEdges(data).every(edge => edge.faces.length === 2));
});

test('extrusion starts cursor translation and commits geometry plus movement in one undo step', async () => {
    const { THREE, createMeshEditController } = await loadMeshEditController();
    const canvas = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 100, height: 100 }) };
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera();
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial());
    mesh.userData.isPrimitive = true; scene.add(mesh);
    const object = { uuid: 'extrude-test', mesh, meshPath: 'engine/editor/basicGeometry/Cube.model', physicsType: 'NONE' };
    const controls = { object: null }, commands = [];
    let controller;
    const windowRef = { document: { getElementById: id => id === 'gl-canvas' ? canvas : null, addEventListener() {} },
        engineRef: { scene, camera, gameObjects: [object] }, standardTransformControls: controls,
        addEventListener() {}, updateGizmoWithTarget: target => { controls.object = target; },
        historyRef: { execute(command) { commands.push(command); command.execute(); } },
        startViewportModalTransform(mode) { assert.equal(mode, 'translate'); return controller.beginTransformDrag(); }
    };
    controller = createMeshEditController({ windowRef }); controller.enter(object.uuid);
    for (const mode of ['face', 'edge']) {
        controller.setMode(mode); controller.selectAll();
        const before = structuredClone(object.editableMesh), historyCount = commands.length;
        assert.equal(controller.extrudeSelection({ clientX: 50, clientY: 50 }), true);
        assert.equal(commands.length, historyCount);
        controls.object.position.x += 1;
        assert.equal(controller.updateTransformDrag(), true);
        controller.endTransformDrag();
        assert.equal(commands.length, historyCount + 1);
        commands.at(-1).undo(); assert.deepEqual(object.editableMesh, before);
        assert.equal(controller.extrudeSelection(), true);
        controller.cancelTransformDrag(); assert.deepEqual(object.editableMesh, before);
    }
});

test('selected cut edges and vertices slide along both sides without changing topology', async () => {
    const { THREE, createEditableMeshFromGeometry, listEditableEdges } = await loadEditableMesh();
    const { cutEditableEdgeRing, buildEditableSlideRails, slideEditableVertices } = await loadMeshEditController();
    const data = createEditableMeshFromGeometry(new THREE.BoxGeometry(2, 2, 2));
    const cut = cutEditableEdgeRing(data, listEditableEdges(data)[0], 1, 0);
    const keys = new Set(cut.loopEdgeKeys), edges = listEditableEdges(data);
    const indices = edges.flatMap((edge, index) => keys.has([edge.a, edge.b].sort((a,b) => a-b).join(':')) ? [index] : []);
    const vertexIds = [...new Set(indices.flatMap(index => [edges[index].a, edges[index].b]))];
    for (const [mode, selection] of [['edge', indices], ['vertex', vertexIds]]) {
        const rails = buildEditableSlideRails(data, mode, selection);
        assert.equal(rails.size, vertexIds.length);
        for (const factor of [-0.5, 0.5]) {
            const after = structuredClone(data);
            slideEditableVertices(after, data, rails, factor);
            assert.deepEqual(after.faces, data.faces);
            for (const id of vertexIds) {
                const target = rails.get(id)[factor > 0 ? 0 : 1];
                assert.deepEqual(after.vertices[id], data.vertices[id].map((value, axis) => (value + data.vertices[target][axis]) / 2));
            }
        }
    }
});

test('face material picker adds a slot, limits assignment to selection, and undoes atomically', async () => {
    const { THREE, createEditableMeshFromGeometry, buildEditableGeometry } = await loadEditableMesh();
    const { createMeshEditMaterialTool, syncEditableMeshMaterialSlots } = await loadMeshEditController();
    const originalMaterial = new THREE.MeshStandardMaterial(), assignedMaterial = new THREE.MeshStandardMaterial();
    const data = createEditableMeshFromGeometry(new THREE.BoxGeometry(1, 1, 1));
    const object = { uuid: 'material-cube', editableMesh: data, materialSlots: ['materials/base.mat'],
        mesh: new THREE.Mesh(buildEditableGeometry(data), originalMaterial) };
    let picker; const commands = [];
    const state = { object, mode: 'face', selection: new Set([1, 3]) };
    const setMaterial = createMeshEditMaterialTool({ getState: () => state,
        windowRef: { engineRef: { loadMaterial: async path => { assert.equal(path, 'materials/test.mat'); return assignedMaterial; } },
            uiShowMaterialPicker(uuid, slot, anchor, options) { picker = options; },
            historyRef: { execute(command) { commands.push(command); command.execute(); } } },
        applyData(next) { object.editableMesh = structuredClone(next); object.mesh.geometry = buildEditableGeometry(next); syncEditableMeshMaterialSlots(object); }
    });
    assert.equal(setMaterial({ clientX: 100, clientY: 100 }), true);
    assert.equal(commands.length, 0);
    await picker.onSelect('materials/test.mat');
    assert.deepEqual(object.materialSlots, ['materials/base.mat', 'materials/test.mat']);
    assert.equal(object.mesh.material[1], assignedMaterial);
    assert.deepEqual(object.editableMesh.faces.map(face => face.materialIndex || 0), [0, 1, 0, 1, 0, 0]);
    assert.deepEqual(object.mesh.geometry.groups.map(group => group.materialIndex), [0, 1, 0, 1, 0]);
    const reopened = JSON.parse(JSON.stringify(object.editableMesh));
    assert.deepEqual(buildEditableGeometry(reopened).groups, object.mesh.geometry.groups);
    commands[0].undo();
    assert.deepEqual(object.materialSlots, ['materials/base.mat']);
    assert.ok(object.editableMesh.faces.every(face => !face.materialIndex));
    commands[0].execute();
    assert.equal(object.editableMesh.faces[1].materialIndex, 1);
});

test('subdivision, loop cuts and region extrusion preserve face material slots', async () => {
    const { THREE, createEditableMeshFromGeometry, subdivideEditableFace, listEditableEdges } = await loadEditableMesh();
    const { cutEditableEdgeRing, extrudeEditableRegion } = await loadMeshEditController();
    const make = () => { const data = createEditableMeshFromGeometry(new THREE.BoxGeometry(1, 1, 1)); data.faces.forEach(face => face.materialIndex = 2); return data; };
    for (const operation of [data => subdivideEditableFace(data, 0),
        data => cutEditableEdgeRing(data, listEditableEdges(data)[0], 2), data => extrudeEditableRegion(data, [0])]) {
        const data = make(); operation(data);
        assert.ok(data.faces.every(face => face.materialIndex === 2));
    }
});

test('removing extra material slots remaps faces to the preceding slot and preserves undo', async () => {
    const { removePrimitiveMaterialSlot } = await import(pathToFileURL(path.join(__dirname, '../engine/editor/inspector/PrimitiveMaterialSlotRemoval.js')).href);
    const { THREE, createEditableMeshFromGeometry, buildEditableGeometry } = await loadEditableMesh();
    for (const removed of [1, 2, 3]) {
        const data = createEditableMeshFromGeometry(new THREE.BoxGeometry(1, 1, 1));
        data.faces.forEach((face, index) => face.materialIndex = index % 4);
        const materials = Array.from({ length: 4 }, () => new THREE.MeshStandardMaterial());
        const mesh = new THREE.Mesh(buildEditableGeometry(data), materials); mesh.userData.isPrimitive = true;
        const object = { mesh, editableMesh: data, materialSlots: ['base', 'one', 'two', 'three'],
            materialSlotNames: ['Base', 'One', 'Two', 'Three'], materialUUIDs: ['0', '1', '2', '3'], activeMaterialSlotIndex: removed };
        const before = JSON.parse(JSON.stringify(data)), groups = structuredClone(mesh.geometry.groups), geometry = mesh.geometry;
        const commands = [], windowRef = { historyRef: { execute(command) { commands.push(command); command.execute(); } } };
        assert.equal(removePrimitiveMaterialSlot(object, 0, windowRef), false);
        assert.equal(removePrimitiveMaterialSlot(object, removed, windowRef), true);
        assert.equal(object.materialSlots.length, 3);
        assert.equal(mesh.geometry, geometry);
        assert.deepEqual(object.editableMesh.faces.map(face => face.materialIndex), before.faces.map(face => face.materialIndex >= removed ? face.materialIndex - 1 : face.materialIndex));
        assert.equal(object.activeMaterialSlotIndex, removed - 1);
        assert.equal(mesh.material[removed - 1], materials[removed - 1]);
        commands[0].undo();
        assert.deepEqual(object.editableMesh, before);
        assert.deepEqual(mesh.geometry.groups, groups);
        assert.equal(object.materialSlots.length, 4);
        commands[0].execute(); assert.equal(object.materialSlots.length, 3);
    }
});

test('J cuts a face between two vertices and preserves its UVs and material slot', async () => {
    const { THREE, createEditableMeshFromGeometry, listEditableEdges, buildEditableGeometry } = await loadEditableMesh();
    const { connectEditableVertices } = await loadMeshEditController();
    const data = createEditableMeshFromGeometry(new THREE.BoxGeometry(1, 1, 1));
    data.faces[0].materialIndex = 2;
    const face = structuredClone(data.faces[0]), chosen = [face.vertices[0], face.vertices[2]];
    const result = connectEditableVertices(data, chosen);
    assert.equal(result.changed, true);
    assert.equal(data.faces.length, 7);
    assert.equal(data.vertices.length, 8);
    assert.equal(data.faces.filter(face => face.materialIndex === 2).length, 2);
    for (const cut of data.faces.filter(face => face.materialIndex === 2)) cut.vertices.forEach((id, corner) =>
        assert.deepEqual(cut.uvs[corner], face.uvs[face.vertices.indexOf(id)]));
    assert.ok(listEditableEdges(data).every(edge => edge.faces.length === 2));
    assert.equal(buildEditableGeometry(data).userData.triangleFaceIndices.length, 12);
    const before = structuredClone(data);
    assert.equal(connectEditableVertices(data, chosen).changed, false);
    assert.deepEqual(data, before);
    const viewed = createEditableMeshFromGeometry(new THREE.BoxGeometry(1, 1, 1));
    const front = viewed.faces.find(face => face.vertices.every(id => viewed.vertices[id][2] === 0.5));
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100); camera.position.z = 5;
    camera.lookAt(0,0,0); camera.updateMatrixWorld(true);
    assert.equal(connectEditableVertices(viewed, [front.vertices[0], front.vertices[2]], new THREE.Matrix4(), camera).changed, true);
    assert.equal(viewed.faces.length, 7, 'J must not split the rear face under the same screen line');
    assert.equal(viewed.vertices.length, 8);
});

test('J cuts through an intermediate edge and interpolates UV seams on both faces', async () => {
    const { THREE, buildEditableGeometry } = await loadEditableMesh();
    const { connectEditableVertices } = await loadMeshEditController();
    const data = { vertices: [[-1,-1,0],[0,-1,0],[1,-1,0],[-1,1,0],[0,1,0],[1,1,0]],
        faces: [{ vertices: [0,1,4,3], uvs: [[0,0],[1,0],[1,1],[0,1]], materialIndex: 1 },
            { vertices: [1,2,5,4], uvs: [[0,0],[1,0],[1,1],[0,1]], materialIndex: 2 }] };
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100); camera.position.z = 5;
    camera.lookAt(0,0,0); camera.updateMatrixWorld(true);
    const result = connectEditableVertices(data, [0,5], new THREE.Matrix4(), camera);
    assert.equal(result.changed, true);
    assert.equal(data.faces.length, 4);
    assert.equal(data.vertices.length, 7);
    assert.ok(new THREE.Vector3(...data.vertices[6]).length() < 1e-8);
    assert.deepEqual(new Set(result.newEdgeKeys), new Set(['0:6','5:6']));
    for (const face of data.faces) {
        const index = face.vertices.indexOf(6);
        assert.deepEqual(face.uvs[index], [face.materialIndex === 1 ? 1 : 0, 0.5]);
    }
    assert.equal(new Set(buildEditableGeometry(data).userData.triangleFaceIndices).size, 4);
});

test('inflate offsets selected vertices along world normals and supports even thickness', async () => {
    const { THREE, createEditableMeshFromGeometry } = await loadEditableMesh();
    const { buildEditableInflateDirections, inflateEditableVertices } = await loadMeshEditController();
    const before = createEditableMeshFromGeometry(new THREE.BoxGeometry(2,2,2));
    const matrix = new THREE.Matrix4().makeScale(2, 1, 0.5);
    const directions = buildEditableInflateDirections(before, [0], matrix);
    for (const amount of [-0.2, 0.2]) {
        const data = structuredClone(before);
        inflateEditableVertices(data, before, directions, amount, matrix);
        const a = new THREE.Vector3(...before.vertices[0]).applyMatrix4(matrix);
        const b = new THREE.Vector3(...data.vertices[0]).applyMatrix4(matrix);
        assert.ok(Math.abs(a.distanceTo(b) - Math.abs(amount)) < 1e-10);
        assert.deepEqual(data.vertices.slice(1), before.vertices.slice(1));
        assert.deepEqual(data.faces, before.faces);
    }
    const data = structuredClone(before), identity = new THREE.Matrix4();
    inflateEditableVertices(data, before, buildEditableInflateDirections(before, [0]), 0.2, identity, true);
    data.vertices[0].forEach((value, axis) => assert.ok(Math.abs(Math.abs(value - before.vertices[0][axis]) - 0.2) < 1e-10));
});

test('inflate cursor preview, numeric input, cancel and history use one operation', async () => {
    const { THREE, createEditableMeshFromGeometry } = await loadEditableMesh();
    const { createMeshEditInflateTool } = await loadMeshEditController();
    const data = createEditableMeshFromGeometry(new THREE.BoxGeometry(1,1,1));
    const object = { editableMesh: structuredClone(data), mesh: new THREE.Mesh(new THREE.BoxGeometry(1,1,1)) };
    const commands = [];
    const tool = createMeshEditInflateTool({ windowRef: { historyRef: { execute(command) { commands.push(command); command.execute(); } } },
        getState: () => ({ object, lastPointer: { x: 10, y: 10 } }), selectedVertexIds: () => [0],
        getCanvas: () => null, applyData: next => object.editableMesh = structuredClone(next), refreshTransformGizmo() {} });
    assert.equal(tool.begin(), true); tool.updatePointer({ x: 30, y: 10 });
    assert.deepEqual(object.editableMesh, data);
    tool.updatePointer({ x: 30, y: -10 });
    assert.notDeepEqual(object.editableMesh.vertices[0], data.vertices[0]);
    tool.cancel(); assert.deepEqual(object.editableMesh, data); assert.equal(commands.length, 0);
    tool.begin(); tool.input({ code: 'Minus' }); tool.input({ code: 'Digit1' }); tool.confirm();
    assert.equal(commands.length, 1);
    commands[0].undo(); assert.deepEqual(object.editableMesh, data);
    commands[0].execute(); assert.notDeepEqual(object.editableMesh.vertices[0], data.vertices[0]);
});

test('Knife partitions faces with straight, bent, crossing and closed interior strokes', async () => {
    const { THREE, listEditableEdges, buildEditableGeometry } = await loadEditableMesh();
    const { knifeEditableMesh } = await loadMeshEditController();
    const camera = new THREE.PerspectiveCamera(60,1,0.1,100); camera.position.z=5;camera.lookAt(0,0,0);camera.updateMatrixWorld(true);
    for (const [strokes, expectedFaces] of [
        [[[[-1,0,0],[1,0,0]]],2],
        [[[[-1,0,0],[0,0.5,0],[1,0,0]]],2],
        [[[[-1,0,0],[1,0,0]],[[0,-1,0],[0,1,0]]],4],
        [[[[-0.5,-0.5,0],[0.5,-0.5,0],[0.5,0.5,0],[-0.5,0.5,0],[-0.5,-0.5,0]]],9]
    ]) {
        const data={vertices:[[-1,-1,0],[1,-1,0],[1,1,0],[-1,1,0]],faces:[{vertices:[0,1,2,3],uvs:[[0,0],[1,0],[1,1],[0,1]],materialIndex:2}]};
        const result=knifeEditableMesh(data,strokes,new THREE.Matrix4(),camera);
        assert.equal(result.changed,true,JSON.stringify(strokes));assert.equal(data.faces.length,expectedFaces);
        assert.ok(data.faces.every(face=>face.materialIndex===2));
        data.faces.forEach(face=>face.vertices.forEach((id,i)=>{
            assert.ok(Math.abs(face.uvs[i][0]-(data.vertices[id][0]+1)/2)<1e-6);
            assert.ok(Math.abs(face.uvs[i][1]-(data.vertices[id][1]+1)/2)<1e-6);
        }));
        assert.ok(listEditableEdges(data).every(edge=>edge.faces.length<=2));
        const geometry=buildEditableGeometry(data),p=geometry.getAttribute('position');let area=0;
        for(let i=0;i<p.count;i+=3){const a=new THREE.Vector3().fromBufferAttribute(p,i),b=new THREE.Vector3().fromBufferAttribute(p,i+1),c=new THREE.Vector3().fromBufferAttribute(p,i+2);area+=b.sub(a).cross(c.sub(a)).length()/2;}
        assert.ok(Math.abs(area-4)<1e-6,`Knife must preserve total surface area: ${area}`);
    }
});

test('Knife cuts visible surfaces by default and cuts through when enabled', async () => {
    const { THREE, createEditableMeshFromGeometry, listEditableEdges } = await loadEditableMesh();
    const { knifeEditableMesh } = await loadMeshEditController();
    const camera=new THREE.PerspectiveCamera(60,1,0.1,100);camera.position.z=5;camera.lookAt(0,0,0);camera.updateMatrixWorld(true);
    for(const cutThrough of [false,true]){
        const data=createEditableMeshFromGeometry(new THREE.BoxGeometry(1,1,1));
        const result=knifeEditableMesh(data,[[[-0.5,0,0.5],[0.5,0,0.5]]],new THREE.Matrix4(),camera,{cutThrough});
        assert.equal(result.changed,true);assert.equal(data.faces.length,cutThrough?10:7);
        assert.ok(listEditableEdges(data).every(edge=>edge.faces.length===2));
    }
});

test('Knife never cuts a close rear layer even with a far camera', async () => {
    const { THREE } = await loadEditableMesh();
    const { knifeEditableMesh } = await loadMeshEditController();
    const camera=new THREE.OrthographicCamera(-2,2,2,-2,0.1,10000);camera.position.z=1000;camera.lookAt(0,0,0);camera.updateMatrixWorld(true);
    const data={vertices:[[-1,-1,0],[1,-1,0],[1,1,0],[-1,1,0],[-1,-1,0.00001],[1,-1,0.00001],[1,1,0.00001],[-1,1,0.00001]],
        faces:[{vertices:[0,1,2,3],uvs:[[0,0],[1,0],[1,1],[0,1]],materialIndex:0},{vertices:[4,5,6,7],uvs:[[0,0],[1,0],[1,1],[0,1]],materialIndex:1}]};
    assert.equal(knifeEditableMesh(data,[[[-1,0,0.00001],[1,0,0.00001]]],new THREE.Matrix4(),camera).changed,true);
    assert.equal(data.faces.filter(face=>face.materialIndex===0).length,1);
    assert.equal(data.faces.filter(face=>face.materialIndex===1).length,2);
});

test('Knife ignores temporarily hidden faces both as cutters and occluders',async()=>{
    const {THREE}=await loadEditableMesh();const {knifeEditableMesh}=await loadMeshEditController();
    const camera=new THREE.OrthographicCamera(-2,2,2,-2,0.1,100);camera.position.z=5;camera.updateMatrixWorld(true);
    const data={vertices:[[-1,-1,0],[1,-1,0],[1,1,0],[-1,1,0],[-1,-1,0.1],[1,-1,0.1],[1,1,0.1],[-1,1,0.1]],faces:[
        {vertices:[0,1,2,3],uvs:[[0,0],[1,0],[1,1],[0,1]],materialIndex:0},
        {vertices:[4,5,6,7],uvs:[[0,0],[1,0],[1,1],[0,1]],materialIndex:1}]};
    const hidden=structuredClone(data.faces[1]);
    assert.equal(knifeEditableMesh(data,[[[-1,0,0],[1,0,0]]],new THREE.Matrix4(),camera,{visibleFaceIndices:new Set([0])}).changed,true);
    assert.equal(data.faces.filter(face=>face.materialIndex===0).length,2);
    assert.deepEqual(data.faces.find(face=>face.materialIndex===1),hidden);
});

test('Knife clips partially occluded spans instead of trusting only their midpoint', async () => {
    const { THREE } = await loadEditableMesh();
    const { knifeEditableMesh } = await loadMeshEditController();
    const camera=new THREE.OrthographicCamera(-3,3,3,-3,0.1,100);camera.position.z=5;camera.lookAt(0,0,0);camera.updateMatrixWorld(true);
    const data={vertices:[[-2,-1,0],[2,-1,0],[2,1,0],[-2,1,0],[0.75,-1,0.1],[1.25,-1,0.1],[1.25,1,0.1],[0.75,1,0.1]],
        faces:[{vertices:[0,1,2,3],uvs:[[0,0],[1,0],[1,1],[0,1]],materialIndex:0},{vertices:[4,5,6,7],uvs:[[0,0],[1,0],[1,1],[0,1]],materialIndex:1}]};
    const result=knifeEditableMesh(data,[[[-2,0,0],[2,0,0]]],new THREE.Matrix4(),camera);
    assert.equal(result.changed,true);
    assert.equal(data.faces.filter(face=>face.materialIndex===0).length,1,'Occluded portions must not complete a cut on the rear polygon');
    assert.equal(data.faces.filter(face=>face.materialIndex===1).length,2);
});

test('Knife consistently splits transformed faces when endpoints lie on their boundary', async () => {
    const { THREE } = await loadEditableMesh();
    const { knifeEditableMesh } = await loadMeshEditController();
    const position=new THREE.Vector3(1.3,-2.7,0.4);
    const matrix=new THREE.Matrix4().compose(position,new THREE.Quaternion().setFromEuler(new THREE.Euler(0.2,0.8,0.3)),new THREE.Vector3(2,0.5,1));
    const camera=new THREE.PerspectiveCamera(63,1,0.1,100);camera.position.copy(position).add(new THREE.Vector3(5,2,12));camera.lookAt(position);camera.updateMatrixWorld(true);
    for(const y of [-0.76,0.123456,0.999]){
        const data={vertices:[[-1,-1,0],[1,-1,0],[1,1,0],[-1,1,0]],faces:[{vertices:[0,1,2,3],uvs:[[0,0],[1,0],[1,1],[0,1]]}]};
        assert.equal(knifeEditableMesh(data,[[[-1,y,0],[1,y,0]]],matrix,camera).changed,true);
        assert.equal(data.faces.length,2);assert.equal(data.vertices.length,6);
    }
});

test('Knife follows the rendered triangles of a warped leaf and preserves its surface and UVs', async () => {
    const { THREE, buildEditableGeometry } = await loadEditableMesh();
    const { knifeEditableMesh, createMeshEditKnifeTool } = await loadMeshEditController();
    const vertices = [[-3,-2,0.4],[3,-2,1.1],[3,2,1.5],[-3,2,-0.4]];
    const face = { vertices: [0,1,2,3], uvs: [[0,0],[1,0],[1,1],[0,1]], materialIndex: 2 };
    const camera = new THREE.OrthographicCamera(-5,5,5,-5,0.1,100);
    camera.position.z = 10;
    camera.updateMatrixWorld(true);
    const matrix = new THREE.Matrix4();
    const geometry = buildEditableGeometry({ vertices, faces: [face] });
    const triangles = [];
    const attr = geometry.getAttribute('position');
    for (let i = 0; i < attr.count; i += 3) {
        triangles.push(new THREE.Triangle(...[0,1,2].map(corner => new THREE.Vector3().fromBufferAttribute(attr, i + corner))));
    }
    const hitAt = (x,y) => {
        const ray = new THREE.Ray(new THREE.Vector3(x,y,10), new THREE.Vector3(0,0,-1));
        return triangles.map(triangle => ray.intersectTriangle(triangle.a,triangle.b,triangle.c,false,new THREE.Vector3()))
            .find(Boolean).toArray();
    };
    const left = [-3,0,0], right = [3,0,1.3], interior = hitAt(0,0.7);
    const unfinished = { vertices: structuredClone(vertices), faces: [structuredClone(face)] };
    assert.equal(knifeEditableMesh(unfinished, [[left, interior]], matrix, camera).changed, false);
    const closed = [[-1,-1],[1,-1],[1,1],[-1,1],[-1,-1]].map(([x,y]) => hitAt(x,y));
    for (const strokes of [[[left,right]], [[left,interior,right]], [closed]]) {
        const data = { vertices: structuredClone(vertices), faces: [structuredClone(face)] };
        const result = knifeEditableMesh(data, strokes, matrix, camera);
        assert.equal(result.changed, true);
        assert.ok(result.newEdgeKeys.length >= 2, 'Cut must bend with the surface at the triangulation edge');
        assert.ok(data.vertices.every(point => triangles.some(triangle => {
            const position = new THREE.Vector3(...point);
            return triangle.closestPointToPoint(position, new THREE.Vector3()).distanceTo(position) < 1e-6;
        })));
        const surface = buildEditableGeometry(data).getAttribute('position');
        let area = 0;
        for (let i = 0; i < surface.count; i += 3) {
            area += new THREE.Triangle(...[0,1,2].map(corner => new THREE.Vector3().fromBufferAttribute(surface, i + corner))).getArea();
        }
        assert.ok(Math.abs(area - triangles.reduce((total, triangle) => total + triangle.getArea(), 0)) < 1e-5);
        data.faces.forEach(part => {
            assert.equal(part.materialIndex, 2);
            part.vertices.forEach((id, corner) => {
                const [x,y] = data.vertices[id], [u,v] = part.uvs[corner];
                assert.ok(Math.abs(u - (x+3)/6) < 1e-6 && Math.abs(v - (y+2)/4) < 1e-6);
            });
        });
    }

    const mesh = new THREE.Mesh(geometry);
    mesh.position.set(2,-3,1);
    mesh.rotation.set(0.4,-0.5,0.15);
    mesh.scale.set(0.6,1.5,0.8);
    mesh.updateMatrixWorld(true);
    const perspective = new THREE.PerspectiveCamera(50,1.5,0.1,120);
    perspective.position.copy(mesh.localToWorld(new THREE.Vector3(4,3,12)));
    perspective.lookAt(mesh.position);
    perspective.updateMatrixWorld(true);
    const original = { vertices, faces: [face] };
    const object = { mesh, editableMesh: structuredClone(original) };
    const state = { object, mode: 'edge', selection: new Set() };
    const canvas = { style: {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 900, height: 600 }) };
    const commands = [];
    const tool = createMeshEditKnifeTool({
        windowRef: { engineRef: { camera: perspective }, historyRef: { execute(command) { commands.push(command); command.execute(); } } },
        getState: () => state, getCanvas: () => canvas,
        applyData: next => { object.editableMesh = structuredClone(next); },
        refreshTransformGizmo() {}, syncToolbar() {}
    });
    assert.equal(tool.begin(), true);
    for (const point of [left, interior, right]) {
        const p = mesh.localToWorld(new THREE.Vector3(...point)).project(perspective);
        assert.equal(tool.click({ x: (p.x+1)*450, y: (1-p.y)*300 }), true);
    }
    assert.equal(tool.confirm(), true);
    assert.ok(state.selection.size >= 2);
    assert.equal(commands.length, 1);
    commands[0].undo();
    assert.deepEqual(object.editableMesh, original);
});

test('Knife ignores retraced edges and unfinished face-interior strokes', async () => {
    const { THREE, createEditableMeshFromGeometry } = await loadEditableMesh();
    const { knifeEditableMesh } = await loadMeshEditController();
    const camera=new THREE.PerspectiveCamera(60,1,0.1,100);camera.position.z=5;camera.lookAt(0,0,0);camera.updateMatrixWorld(true);
    for(const stroke of [[[-0.5,-0.5,0.5],[0.5,-0.5,0.5]],[[-0.2,0,0.5],[0.2,0,0.5]]]){
        const data=createEditableMeshFromGeometry(new THREE.BoxGeometry(1,1,1)),before=structuredClone(data);
        assert.equal(knifeEditableMesh(data,[stroke],new THREE.Matrix4(),camera).changed,false);
        assert.deepEqual(data,before);
    }
});

test('Flip Normals reverses the rendered side of a concave Knife face and preserves its UVs', async () => {
    const { THREE, buildEditableGeometry } = await loadEditableMesh();
    const { knifeEditableMesh, flipEditableFaceNormals } = await loadMeshEditController();
    const data = {
        vertices: [[-1,-1,0],[5,-1,0],[5,5,0],[-1,5,0]],
        faces: [{ vertices: [0,1,2,3], uvs: [[0,0],[1,0],[1,1],[0,1]], materialIndex: 2 }]
    };
    const camera = new THREE.OrthographicCamera(-6,6,6,-6,0.1,100);
    camera.position.z = 10;
    camera.updateMatrixWorld(true);
    const outline = [[0,0,0],[4,0,0],[4,4,0],[2,1,0],[0,4,0]];
    assert.equal(knifeEditableMesh(data, [[...outline, outline[0]]], new THREE.Matrix4(), camera).changed, true);
    const targetIndex = data.faces.findIndex(face => face.vertices.length === outline.length);
    assert.ok(targetIndex >= 0, 'Knife must create the concave inner face');
    const original = structuredClone(data);

    function verifySide(direction) {
        const geometry = buildEditableGeometry(data);
        const position = geometry.getAttribute('position');
        const normals = geometry.getAttribute('normal');
        let area = 0;
        geometry.userData.triangleFaceIndices.forEach((faceIndex, triangle) => {
            if (faceIndex !== targetIndex) return;
            const index = triangle * 3;
            const corners = [0,1,2].map(corner => new THREE.Vector3().fromBufferAttribute(position, index + corner));
            const facet = new THREE.Triangle(...corners);
            assert.ok(facet.getNormal(new THREE.Vector3()).z * direction > 0.99, 'GPU triangle winding must flip');
            assert.ok(normals.getZ(index) * direction > 0.99, 'Material normals must flip');
            area += facet.getArea();
        });
        assert.ok(Math.abs(area - 10) < 1e-5, 'The concave face keeps its area after flipping');
        geometry.dispose();
    }

    verifySide(1);
    assert.equal(flipEditableFaceNormals(data, [targetIndex]), true);
    verifySide(-1);
    const target = data.faces[targetIndex], before = original.faces[targetIndex];
    assert.deepEqual(target, { ...before, vertices: before.vertices.toReversed(), uvs: before.uvs.toReversed() });
    assert.deepEqual(data.faces.filter((_,i) => i !== targetIndex), original.faces.filter((_,i) => i !== targetIndex));
    flipEditableFaceNormals(data, [targetIndex]);
    assert.deepEqual(data, original);
    verifySide(1);
});

test('Recalculate Normals orients disconnected closed shells outward as one undoable edit', async () => {
    const { THREE, createEditableMeshFromGeometry, buildEditableGeometry } = await loadEditableMesh();
    const { createMeshEditController, flipEditableFaceNormals } = await loadMeshEditController();
    const box = createEditableMeshFromGeometry(new THREE.BoxGeometry());
    const expected = {
        sourcePath: 'cube',
        vertices: [...box.vertices, ...box.vertices.map(([x,y,z]) => [x+7,y,z])],
        faces: [...box.faces, ...box.faces.map(face => ({
            ...face, vertices: face.vertices.map(id => id + box.vertices.length)
        }))]
    };
    expected.faces = expected.faces.map((face,index) => ({ ...face, uvs: face.uvs.map(uv => [...uv]), materialIndex: index % 2 }));
    const mixed = structuredClone(expected);
    flipEditableFaceNormals(mixed, [0,2,6,7,8,9,10,11]);
    const mesh = new THREE.Mesh(buildEditableGeometry(mixed), new THREE.MeshBasicMaterial());
    mesh.userData.isPrimitive = true;
    const object = { uuid: 'mixed-shells', mesh, meshPath: 'cube', editableMesh: mixed };
    const commands = [];
    const controller = createMeshEditController({ windowRef: {
        document: { getElementById() { return null; }, addEventListener() {} },
        engineRef: { scene: new THREE.Scene(), gameObjects: [object] },
        addEventListener() {},
        historyRef: { execute(command) { commands.push(command); command.execute(); } }
    } });
    controller.enter(object.uuid);
    controller.setMode('face');
    controller.selectAll();
    const before = structuredClone(object.editableMesh);
    assert.equal(controller.recalculateNormalsSelection(), true);
    assert.deepEqual(object.editableMesh, expected);
    assert.equal(controller.recalculateNormalsSelection(), false);
    assert.equal(commands.length, 1);
    commands[0].undo();
    assert.deepEqual(object.editableMesh, before);
    commands[0].execute();
    assert.deepEqual(object.editableMesh, expected);
});

test('Knife cursor closes cuts on walls and floors using the editable face plane', async () => {
    const { THREE, buildEditableGeometry } = await loadEditableMesh();
    const { createMeshEditKnifeTool } = await loadMeshEditController();
    for(const axis of [0,1,2]){
        const axes=[0,1,2].filter(index=>index!==axis),constant=123.123456789;
        const point=(a,b)=>{const result=[0,0,0];result[axis]=constant;result[axes[0]]=a;result[axes[1]]=b;return result;};
        const data={vertices:[point(-5,-5),point(5,-5),point(5,5),point(-5,5)],faces:[{vertices:[0,1,2,3],uvs:[[0,0],[1,0],[1,1],[0,1]],materialIndex:2}]};
        const center=new THREE.Vector3(...point(0,0)),camera=new THREE.OrthographicCamera(-5,5,5,-5,0.1,100);
        camera.position.copy(center);camera.position.setComponent(axis,constant+20);if(axis===1)camera.up.set(0,0,1);camera.lookAt(center);camera.updateMatrixWorld(true);
        const mesh=new THREE.Mesh(buildEditableGeometry(data),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));
        const object={mesh,editableMesh:structuredClone(data)},state={object,mode:'face',selection:new Set()};
        const canvas={style:{},getBoundingClientRect:()=>({left:0,top:0,width:200,height:200})};
        const tool=createMeshEditKnifeTool({windowRef:{engineRef:{camera}},getState:()=>state,getCanvas:()=>canvas,
            applyData:next=>object.editableMesh=structuredClone(next),refreshTransformGizmo(){},syncToolbar(){}});
        tool.begin();
        for(const [a,b] of [[-2,-2],[2,-2],[2,2],[-2,2],[-2,-2]]){
            const p=new THREE.Vector3(...point(a,b)).project(camera);tool.click({x:(p.x+1)*100,y:(1-p.y)*100});
        }
        assert.equal(tool.confirm(),true,`Face with normal axis ${axis} must cut from actual pointer hits`);
        assert.equal(object.editableMesh.faces.length,9);
        assert.ok(object.editableMesh.faces.every(face=>face.materialIndex===2));
    }
});

test('Knife hover never snaps to a rear edge near the cursor on a visible face', async () => {
    const { THREE, buildEditableGeometry } = await loadEditableMesh();
    const { createMeshEditKnifeTool,knifeEditableMesh } = await loadMeshEditController();
    const depth=0.000001;
    const data={vertices:[[-0.6,-1,0],[0,-1,0],[0,1,0],[-0.6,1,0],[-1,-1,depth],[1,-1,depth],[1,1,depth],[-1,1,depth]],
        faces:[{vertices:[0,1,2,3],uvs:[[0,0],[1,0],[1,1],[0,1]],materialIndex:0},{vertices:[4,5,6,7],uvs:[[0,0],[1,0],[1,1],[0,1]],materialIndex:1}]};
    const camera=new THREE.OrthographicCamera(-1,1,1,-1,0.1,100);camera.position.z=5;camera.lookAt(0,0,0);camera.updateMatrixWorld(true);
    const mesh=new THREE.Mesh(buildEditableGeometry(data),new THREE.MeshBasicMaterial({side:THREE.DoubleSide,transparent:true,opacity:0.5,depthWrite:false}));
    const object={mesh,editableMesh:structuredClone(data)},state={object,mode:'face',selection:new Set(),showOccluded:true};
    const canvas={style:{},getBoundingClientRect:()=>({left:0,top:0,width:200,height:200})};
    const tool=createMeshEditKnifeTool({windowRef:{engineRef:{camera}},getState:()=>state,getCanvas:()=>canvas,applyData(){},refreshTransformGizmo(){},syncToolbar(){}});
    tool.begin();tool.updatePointer({x:103,y:83});
    const group=mesh.getObjectByName('__editorMeshKnifePreview'),marker=group.children.find(child=>child.isPoints);
    const p=marker.geometry.getAttribute('position');
    assert.equal(p.count,1);assert.ok(Math.abs(p.getX(0)-0.03)<1e-7,'Do not snap sideways to a nearby rear edge');
    assert.ok(Math.abs(p.getZ(0)-depth)<1e-12,'Hover must stay on the front surface');
    assert.ok(group.children.every(child=>child.material.depthTest));
    assert.ok(group.children.some(child=>child.userData.sharedGeometry));
    tool.cancel();
    const cut=structuredClone(data);
    assert.equal(knifeEditableMesh(cut,[[[-1,0,depth],[1,0,depth]]],new THREE.Matrix4(),camera).changed,true);
    assert.equal(cut.faces.filter(face=>face.materialIndex===0).length,1,'Face identity must reject a close rear layer');
});

test('Knife click and drag preview commits all strokes as one undo step and cancels cleanly', async () => {
    const { THREE, buildEditableGeometry } = await loadEditableMesh();
    const { createMeshEditKnifeTool } = await loadMeshEditController();
    const data={vertices:[[-0.5,-0.5,0],[0.5,-0.5,0],[0.5,0.5,0],[-0.5,0.5,0]],faces:[{vertices:[0,1,2,3],uvs:[[0,0],[1,0],[1,1],[0,1]]}]};
    const camera=new THREE.OrthographicCamera(-1,1,1,-1,0.1,100);camera.position.z=5;camera.lookAt(0,0,0);camera.updateMatrixWorld(true);
    const mesh=new THREE.Mesh(buildEditableGeometry(data),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));
    const object={mesh,editableMesh:structuredClone(data)},state={object,mode:'face',selection:new Set()};
    const canvas={style:{cursor:'default'},getBoundingClientRect:()=>({left:0,top:0,width:200,height:200})},commands=[];
    const tool=createMeshEditKnifeTool({windowRef:{engineRef:{camera},historyRef:{execute(command){commands.push(command);command.execute();}}},
        getState:()=>state,getCanvas:()=>canvas,applyData:next=>{object.editableMesh=structuredClone(next);mesh.geometry=buildEditableGeometry(next);},refreshTransformGizmo(){},syncToolbar(){}});
    assert.equal(tool.begin(),true);tool.click({x:50,y:100});tool.updatePointer({x:150,y:100});
    assert.deepEqual(object.editableMesh,data);tool.release({x:150,y:100});
    assert.equal(tool.confirm(),true);assert.equal(commands.length,1);assert.equal(object.editableMesh.faces.length,2);
    assert.equal(state.mode,'face','Knife keeps face selection mode');
    assert.equal(mesh.getObjectByName('__editorMeshKnifePreview'),undefined);assert.equal(canvas.style.cursor,'default');
    state.mode='vertex';
    commands[0].undo();assert.deepEqual(object.editableMesh,data);assert.equal(state.mode,'vertex');
    commands[0].execute();assert.equal(state.mode,'vertex');
    commands[0].undo();state.mode='face';
    tool.begin();tool.click({x:50,y:100});tool.click({x:150,y:100});tool.cancel();
    assert.deepEqual(object.editableMesh,data);assert.equal(commands.length,1);
    tool.begin();tool.click({x:50,y:100});tool.click({x:100,y:75});tool.closeStroke();
    tool.click({x:150,y:100});
    assert.equal(tool.confirm(),true,'A double-click after only two points must not discard an unfinished stroke');
    assert.equal(object.editableMesh.faces.length,2);
});

test('Fill Hole and history preserve the manually chosen selection mode', async () => {
    const { THREE, createEditableMeshFromGeometry, buildEditableGeometry } = await loadEditableMesh();
    const { createMeshEditController } = await loadMeshEditController();
    const data=createEditableMeshFromGeometry(new THREE.BoxGeometry(1,1,1));
    const front=data.faces.findIndex(face=>face.vertices.every(id=>data.vertices[id][2]===0.5));data.faces.splice(front,1);data.sourcePath='cube';
    const mesh=new THREE.Mesh(buildEditableGeometry(data),new THREE.MeshBasicMaterial({side:THREE.DoubleSide}));mesh.userData.isPrimitive=true;
    const object={uuid:'fill-mode',meshPath:'cube',mesh,editableMesh:data,physicsType:'NONE'};
    const scene=new THREE.Scene();scene.add(mesh);
    const camera=new THREE.PerspectiveCamera(60,1,0.1,100);camera.position.z=5;camera.lookAt(0,0,0);camera.updateMatrixWorld(true);
    const canvas={getBoundingClientRect:()=>({left:0,top:0,width:200,height:200})},listeners=new Map(),commands=[];
    const buttons=['vertex','edge','face'].map(mode=>{const button={dataset:{meshEditTool:mode},setAttribute(){}};button.classList={toggle(name,value){if(name==='active')button.active=value;}};return button;});
    const toolbar={classList:{toggle(){}},querySelectorAll:()=>buttons};
    const windowRef={document:{getElementById:id=>id==='gl-canvas'?canvas:id==='mesh-edit-tools'?toolbar:null,addEventListener(){}},
        engineRef:{scene,camera,gameObjects:[object]},addEventListener:(name,callback)=>listeners.set(name,callback),
        historyRef:{execute(command){commands.push(command);command.execute();}}};
    const controller=createMeshEditController({windowRef});controller.enter(object.uuid);controller.setMode('edge');
    let contextItems;
    windowRef.showContextMenu=(event,items)=>contextItems=flattenMenuItems(items);
    const openContext=()=>listeners.get('contextmenu')({target:canvas,clientX:100,clientY:100,preventDefault(){},stopImmediatePropagation(){}});
    openContext();
    const checkbox=contextItems.find(item=>typeof item.checked==='boolean');
    assert.equal(checkbox.checked,false);
    let disposed=0;mesh.geometry.addEventListener('dispose',()=>disposed++);
    const overlay=()=>mesh.getObjectByName('__editorMeshEditOverlay');
    assert.ok(overlay().children.some(child=>child.userData.sharedGeometry));
    assert.ok(overlay().children.filter(child=>child.isPoints||child.isLineSegments).every(child=>child.material.depthTest));
    checkbox.action();assert.equal(disposed,0,'The shared depth surface must not dispose the object geometry');
    assert.ok(overlay().children.filter(child=>child.isPoints||child.isLineSegments).every(child=>!child.material.depthTest));
    openContext();assert.equal(contextItems.find(item=>typeof item.checked==='boolean').checked,true);
    contextItems.find(item=>typeof item.checked==='boolean').action();
    const click=(x,y,shiftKey)=>listeners.get('pointerdown')({target:canvas,button:0,clientX:x,clientY:y,shiftKey,preventDefault(){},stopImmediatePropagation(){}});
    click(81,100,false);click(100,81,true);
    assert.equal(controller.fillSelection(),true);assert.equal(buttons[1].active,true);
    commands.at(-1).undo();assert.equal(buttons[1].active,true);
    controller.setMode('vertex');commands.at(-1).execute();assert.equal(buttons[0].active,true);
    commands.at(-1).undo();assert.equal(buttons[0].active,true);
    controller.exit();controller.enter(object.uuid);assert.equal(buttons[0].active,true);
    openContext();
    assert.ok(contextItems.every(item=>!item.disabled));
    assert.ok(!contextItems.some(item=>item.label==='Flip Normals'));
    assert.ok(!contextItems[0].separator && !contextItems.at(-1).separator);
    assert.ok(contextItems.every((item,index)=>!item.separator||!contextItems[index-1]?.separator));
    controller.setMode('face');controller.selectAll();openContext();
    const beforeFlip=structuredClone(object.editableMesh);
    const flipItem=contextItems.find(item=>item.label==='Flip Normals');assert.ok(flipItem);
    flipItem.action();
    object.editableMesh.faces.forEach((face,index)=>{
        assert.deepEqual(face.vertices,[...beforeFlip.faces[index].vertices].reverse());
        assert.deepEqual(face.uvs,[...beforeFlip.faces[index].uvs].reverse());
    });
    commands.at(-1).undo();assert.deepEqual(object.editableMesh,beforeFlip);
    commands.at(-1).execute();assert.notDeepEqual(object.editableMesh,beforeFlip);
    controller.setMode('edge');openContext();
    assert.ok(!contextItems.some(item=>item.label==='Flip Normals'||item.label==='Set Material…'));
    assert.ok(contextItems.every(item=>!item.disabled));
});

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

test('Merge Objects keeps the last primitive, world geometry, materials and saved face slot indices', async () => {
    const { THREE, createEditableMeshFromGeometry, buildEditableGeometry } = await loadEditableMesh();
    const { createMergePrimitiveObjectsCommand } = await loadMeshEditController();
    const { restoreEditableMeshMaterialSlots } = await import(pathToFileURL(
        path.resolve(__dirname, '../engine/core/mesh/EditableMeshMaterials.js')).href);
    const scene = new THREE.Scene();
    function primitive(uuid, geometry, color) {
        const material = new THREE.MeshBasicMaterial({ color });
        material.userData.assetUUID = uuid + '-material';
        const mesh = new THREE.Mesh(geometry, material);
        mesh.userData.isPrimitive = true;
        return {
            uuid, mesh, meshPath: uuid + '.model', materialSlots: [`materials/${uuid}.mat`],
            materialSlotNames: [uuid], materialUUIDs: [material.userData.assetUUID], children: []
        };
    }
    const source = primitive('source', new THREE.PlaneGeometry(), 0xff0000);
    const target = primitive('target', new THREE.BoxGeometry(), 0x0000ff);
    source.editableMesh = createEditableMeshFromGeometry(source.mesh.geometry);
    source.editableMesh.sourcePath = source.meshPath;
    source.editableMesh.seams = ['0:1'];
    source.mesh.position.set(3, 1, 2);
    source.mesh.scale.set(-1, 1, 1);
    source.mesh.rotation.y = 0.2;
    target.mesh.position.set(4, 1, 0);
    target.mesh.rotation.y = 0.4;
    target.mesh.scale.x = -1;
    const child = { uuid: 'child', mesh: new THREE.Group(), children: [], parent: source };
    target.parent = source;
    source.children.push(target, child);
    scene.add(source.mesh);
    source.mesh.add(target.mesh, child.mesh);
    scene.updateMatrixWorld(true);
    const originalWorld = source.editableMesh.vertices.map(point => source.mesh.localToWorld(new THREE.Vector3(...point)));
    const targetPosition = target.mesh.getWorldPosition(new THREE.Vector3());
    const childPosition = child.mesh.getWorldPosition(new THREE.Vector3());
    const sourceMaterial = source.mesh.material, targetMaterial = target.mesh.material;
    const engine = {
        gameObjects: [source, target, child],
        addGameObject(object, options) {
            assert.equal(options.loadMesh, false);
            this.gameObjects.splice(options.index, 0, object);
            scene.add(object.mesh);
        },
        removeGameObject(object) {
            if (object.parent) object.parent.children.splice(object.parent.children.indexOf(object), 1);
            object.mesh.removeFromParent();
            this.gameObjects.splice(this.gameObjects.indexOf(object), 1);
        },
        reparentGameObject(object, parent, { keepWorldTransform }) {
            if (object.parent?.children.includes(object)) object.parent.children.splice(object.parent.children.indexOf(object), 1);
            object.parent = parent;
            if (parent) parent.children.push(object);
            const host = parent?.mesh || scene;
            if (keepWorldTransform) host.attach(object.mesh);
            else host.add(object.mesh);
        }
    };
    const selections = [];
    const command = createMergePrimitiveObjectsCommand(engine, [source, target], uuids => selections.push(uuids));
    assert.ok(command);
    command.execute();
    assert.deepEqual(engine.gameObjects, [target, child]);
    assert.equal(target.parent, null);
    assert.ok(target.mesh.getWorldPosition(new THREE.Vector3()).distanceTo(targetPosition) < 1e-9);
    assert.ok(child.mesh.getWorldPosition(new THREE.Vector3()).distanceTo(childPosition) < 1e-9);
    assert.equal(target.editableMesh.faces.length, 7);
    assert.equal(target.editableMesh.sourcePath, target.meshPath);
    assert.deepEqual(target.materialSlots, ['materials/target.mat', 'materials/source.mat']);
    assert.deepEqual(target.mesh.material, [targetMaterial, sourceMaterial]);
    assert.equal(target.editableMesh.faces.at(-1).materialIndex, 1);
    assert.deepEqual(target.editableMesh.seams, ['8:9']);
    target.editableMesh.vertices.slice(8).forEach((point,index) => {
        assert.ok(target.mesh.localToWorld(new THREE.Vector3(...point)).distanceTo(originalWorld[index]) < 1e-9);
    });

    const saved = JSON.stringify(Object.fromEntries(['meshPath','editableMesh','materialSlots','materialSlotNames','materialUUIDs']
        .map(key => [key,target[key]])));
    const loaded = JSON.parse(saved);
    loaded.mesh = new THREE.Mesh(buildEditableGeometry(loaded.editableMesh));
    loaded.mesh.userData.isPrimitive = true;
    assert.equal(restoreEditableMeshMaterialSlots(loaded, loaded.mesh), true);
    assert.deepEqual(loaded.materialSlots, target.materialSlots);
    assert.deepEqual(loaded.materialUUIDs, ['target-material', 'source-material']);
    assert.deepEqual(loaded.mesh.geometry.groups.map(group => group.materialIndex), [0,1]);
    assert.deepEqual(loaded.mesh.userData.__EDGESlotMap, [0,1]);

    command.undo();
    assert.deepEqual(engine.gameObjects, [source, target, child]);
    assert.equal(target.parent, source);
    assert.equal(child.parent, source);
    assert.equal(target.editableMesh, undefined);
    assert.equal(target.mesh.material, targetMaterial);
    command.execute();
    assert.deepEqual(target.editableMesh, loaded.editableMesh);
    assert.deepEqual(selections, [['target'], ['source','target'], ['target']]);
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
    for (const [geometry, triangles, quads, caps] of [
        [new THREE.SphereGeometry(0.5, 8, 6), 16, 32, 0],
        [new THREE.CylinderGeometry(0.5, 0.5, 1, 8), 0, 8, 2],
        [new THREE.CapsuleGeometry(0.5, 1, 4, 8), 16, 56, 0],
        [new THREE.PlaneGeometry(1, 1), 0, 1, 0]
    ]) {
        const data = createEditableMeshFromGeometry(geometry);
        assert.ok(data.vertices.length >= 4);
        assert.equal(data.faces.filter(face => face.vertices.length === 3).length, triangles, geometry.type);
        assert.equal(data.faces.filter(face => face.vertices.length === 4).length, quads, geometry.type);
        assert.equal(data.faces.filter(face => face.vertices.length === 8).length, caps, geometry.type);
        assert.equal(data.faces.length, triangles + quads + caps, geometry.type);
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

test('edge double-click topology follows a cut loop through quad vertices', async () => {
    const { THREE, createEditableMeshFromGeometry, listEditableEdges } = await loadEditableMesh();
    const { cutEditableEdgeRing, collectEdgeLoop } = await loadMeshEditController();
    const data = createEditableMeshFromGeometry(new THREE.BoxGeometry(1, 1, 1));
    const result = cutEditableEdgeRing(data, listEditableEdges(data)[0], 1, 0);
    const edges = listEditableEdges(data);
    const keys = new Set(result.loopEdgeKeys);
    const loop = edges.flatMap((edge, index) => keys.has(edge.a < edge.b
        ? `${edge.a}:${edge.b}` : `${edge.b}:${edge.a}`) ? [index] : []);
    assert.equal(loop.length, 4);
    assert.deepEqual(new Set(collectEdgeLoop(data, edges, loop[0])), new Set(loop));
});

test('Alt face loop crosses opposite edges and Ctrl selects connected shortest paths', async () => {
    const { THREE, createEditableMeshFromGeometry, listEditableEdges } = await loadEditableMesh();
    const { collectFaceLoop, shortestMeshSelectionPath } = await loadMeshEditController();
    const data = createEditableMeshFromGeometry(new THREE.BoxGeometry(1, 1, 1));
    const edges = listEditableEdges(data);
    const faces = collectFaceLoop(data, edges, 0);
    assert.equal(faces.length, 4);
    assert.equal(new Set(faces).size, 4);
    const facePath = shortestMeshSelectionPath(data, edges, 'face', faces[0], faces[2]);
    assert.equal(facePath.length, 3);
    assert.equal(facePath[0], faces[0]);
    assert.equal(facePath.at(-1), faces[2]);
    const first = edges.findIndex((edge) => edge.faces.includes(faces[0]));
    const last = edges.findIndex((edge) => edge.faces.includes(faces[2])
        && ![edges[first].a, edges[first].b].includes(edge.a)
        && ![edges[first].a, edges[first].b].includes(edge.b));
    const edgePath = shortestMeshSelectionPath(data, edges, 'edge', first, last);
    assert.ok(edgePath.length >= 3);
    assert.equal(edgePath[0], first);
    assert.equal(edgePath.at(-1), last);
    for (let i = 1; i < edgePath.length; i++) {
        const a = edges[edgePath[i - 1]], b = edges[edgePath[i]];
        assert.ok(a.a === b.a || a.a === b.b || a.b === b.a || a.b === b.b);
    }
});

test('bevel closes corners for a single edge, an edge loop, and a selected face', async () => {
    const { THREE, createEditableMeshFromGeometry, listEditableEdges, buildEditableGeometry } = await loadEditableMesh();
    const { bevelEditableEdges, cutEditableEdgeRing } = await loadMeshEditController();
    const verify = (data, selected, segments) => {
        const originalFaces = data.faces.length;
        const result = bevelEditableEdges(data, selected, 0.15, segments);
        assert.equal(result.changed, true);
        assert.ok(data.faces.length > originalFaces);
        assert.ok(listEditableEdges(data).every((edge) => edge.faces.length === 2),
            JSON.stringify({ bad: listEditableEdges(data).filter((edge) => edge.faces.length !== 2),
                newFaces: data.faces.slice(originalFaces).map((face) => face.vertices) }));
        assert.ok(data.faces.every((face) => face.vertices.length >= 3
            && face.vertices.length === face.uvs.length
            && new Set(face.vertices).size === face.vertices.length));
        const winding = new Map();
        data.faces.forEach((face) => face.vertices.forEach((a, index) => {
            const b = face.vertices[(index + 1) % face.vertices.length];
            const key = a < b ? `${a}:${b}` : `${b}:${a}`;
            if (!winding.has(key)) winding.set(key, []);
            winding.get(key).push(a < b ? 1 : -1);
        }));
        assert.ok([...winding.values()].every((sides) => sides.length === 2 && sides[0] === -sides[1]),
            JSON.stringify([...winding].filter(([, sides]) => sides.length !== 2 || sides[0] !== -sides[1])));
        assert.ok(buildEditableGeometry(data).userData.triangleFaceIndices.length > 12);
        return result;
    };
    const single = createEditableMeshFromGeometry(new THREE.BoxGeometry(1, 1, 1));
    verify(single, [0], 3);
    const face = createEditableMeshFromGeometry(new THREE.BoxGeometry(1, 1, 1));
    const faceEdges = listEditableEdges(face).flatMap((edge, index) => edge.faces.includes(0) ? [index] : []);
    assert.equal(faceEdges.length, 4);
    verify(face, faceEdges, 2);
    const loop = createEditableMeshFromGeometry(new THREE.BoxGeometry(1, 1, 1));
    const cut = cutEditableEdgeRing(loop, listEditableEdges(loop)[0], 1, 0);
    const keys = new Set(cut.loopEdgeKeys);
    const loopEdges = listEditableEdges(loop).flatMap((edge, index) =>
        keys.has(edge.a < edge.b ? `${edge.a}:${edge.b}` : `${edge.b}:${edge.a}`) ? [index] : []);
    assert.equal(loopEdges.length, 4);
    verify(loop, loopEdges, 4);
    const all = createEditableMeshFromGeometry(new THREE.BoxGeometry(1, 1, 1));
    verify(all, listEditableEdges(all).map((_, index) => index), 3);
});

test('bevel width grows beyond the selected edge length without clamping', async () => {
    const { THREE, createEditableMeshFromGeometry } = await loadEditableMesh();
    const { bevelEditableEdges } = await loadMeshEditController();
    const outputs = [];
    for (const width of [0.6, 1.2, 2.4]) {
        const data = createEditableMeshFromGeometry(new THREE.BoxGeometry(1, 1, 1));
        const result = bevelEditableEdges(data, [0], width, 3);
        assert.equal(result.changed, true);
        assert.equal(result.width, width);
        assert.ok(data.vertices.flat().every(Number.isFinite));
        outputs.push(data.vertices);
    }
    assert.notDeepEqual(outputs[0], outputs[1]);
    assert.notDeepEqual(outputs[1], outputs[2]);
});

test('Kokraf bevel rejects open boundary edges without changing the mesh', async () => {
    const { listEditableEdges, buildEditableGeometry } = await loadEditableMesh();
    const { bevelEditableEdges } = await loadMeshEditController();
    for (const selectAll of [false, true]) {
        const data = { vertices: [[-0.5, -0.5, 0], [0.5, -0.5, 0],
            [0.5, 0.5, 0], [-0.5, 0.5, 0]],
        faces: [{ vertices: [0, 1, 2, 3], uvs: [[0, 0], [1, 0], [1, 1], [0, 1]] }] };
        const before = listEditableEdges(data);
        assert.ok(before.every((edge) => edge.faces.length === 1));
        const selected = selectAll ? before.map((_, index) => index) : [0];
        const original = structuredClone(data);
        assert.equal(bevelEditableEdges(data, selected, 0.15, 3).changed, false);
        assert.deepEqual(data, original);
        assert.ok(listEditableEdges(data).every((edge) => edge.faces.length <= 2));
        const boundary = listEditableEdges(data).filter((edge) => edge.faces.length === 1);
        const degree = new Map();
        boundary.forEach(({ a, b }) => {
            degree.set(a, (degree.get(a) || 0) + 1);
            degree.set(b, (degree.get(b) || 0) + 1);
        });
        assert.ok([...degree.values()].every((count) => count === 2));
        assert.equal(buildEditableGeometry(data).userData.triangleFaceIndices.length, 2);
    }
});

test('bevel keeps triangulated primitives connected', async () => {
    const { THREE, createEditableMeshFromGeometry, listEditableEdges, buildEditableGeometry } = await loadEditableMesh();
    const { bevelEditableEdges } = await loadMeshEditController();
    for (const geometry of [new THREE.SphereGeometry(1, 8, 6), new THREE.CylinderGeometry(1, 1, 2, 8)]) {
        const data = createEditableMeshFromGeometry(geometry);
        const before = listEditableEdges(data);
        const selected = before.findIndex((edge) => edge.faces.length === 2);
        assert.ok(selected >= 0);
        assert.equal(bevelEditableEdges(data, [selected], 0.08, 3).changed, true);
        assert.ok(listEditableEdges(data).every((edge) => edge.faces.length <= 2));
        assert.ok(buildEditableGeometry(data).userData.triangleFaceIndices.length > 0);
    }
});

test('bevel at an L-shaped concave corner keeps the top face inside the solid', async () => {
    const { listEditableEdges, buildEditableGeometry } = await loadEditableMesh();
    const { bevelEditableEdges } = await loadMeshEditController();
    const outline = [[0, 0], [2, 0], [2, 1], [1, 1], [1, 2], [0, 2]];
    const vertices = [...outline.map(([x, y]) => [x, y, 1]),
        ...outline.map(([x, y]) => [x, y, 0])];
    const uvs = (ids) => ids.map((id) => [...outline[id % outline.length]]);
    const faces = [
        { vertices: [0, 1, 2, 3, 4, 5], uvs: uvs([0, 1, 2, 3, 4, 5]) },
        { vertices: [11, 10, 9, 8, 7, 6], uvs: uvs([11, 10, 9, 8, 7, 6]) }
    ];
    for (let index = 0; index < outline.length; index++) {
        const next = (index + 1) % outline.length;
        faces.push({ vertices: [next, index, index + 6, next + 6],
            uvs: [[0, 1], [1, 1], [1, 0], [0, 0]] });
    }
    const data = { vertices, faces };
    const edges = listEditableEdges(data);
    const selected = edges.flatMap((edge, index) =>
        [[2, 3], [3, 4]].some(([a, b]) =>
            (edge.a === a && edge.b === b) || (edge.a === b && edge.b === a)) ? [index] : []);
    assert.equal(selected.length, 2);
    assert.equal(bevelEditableEdges(data, selected, 0.15, 3).changed, true);
    const corner = data.vertices[data.faces[0].vertices[3]];
    assert.ok(corner[0] < 1 && corner[1] < 1 && Math.abs(corner[2] - 1) < 1e-6,
        `Top corner moved outside the L: ${corner}`);
    assert.ok(listEditableEdges(data).every((edge) => edge.faces.length === 2));
    const geometry = buildEditableGeometry(data);
    const positions = geometry.getAttribute('position');
    geometry.userData.triangleFaceIndices.forEach((faceIndex, triangle) => {
        if (faceIndex !== 0) return;
        const cx = [0, 1, 2].reduce((sum, cornerIndex) =>
            sum + positions.getX(triangle * 3 + cornerIndex), 0) / 3;
        const cy = [0, 1, 2].reduce((sum, cornerIndex) =>
            sum + positions.getY(triangle * 3 + cornerIndex), 0) / 3;
        assert.ok(!(cx > 1 + 1e-6 && cy > 1 + 1e-6));
    });
});

test('bevel at an L-shaped corner also adapts a triangulated top surface', async () => {
    const { THREE, listEditableEdges, buildEditableGeometry } = await loadEditableMesh();
    const { bevelEditableEdges } = await loadMeshEditController();
    const outline = [[0, 0], [2, 0], [2, 1], [1, 1], [1, 2], [0, 2]];
    const vertices = [...outline.map(([x, y]) => [x, y, 1]),
        ...outline.map(([x, y]) => [x, y, 0])];
    const top = THREE.ShapeUtils.triangulateShape(outline.map(([x, y]) => new THREE.Vector2(x, y)), [])
        .map((triangle) => {
            const [a, b, c] = triangle;
            const ab = [outline[b][0] - outline[a][0], outline[b][1] - outline[a][1]];
            const ac = [outline[c][0] - outline[a][0], outline[c][1] - outline[a][1]];
            const oriented = ab[0] * ac[1] - ab[1] * ac[0] > 0 ? triangle : [a, c, b];
            return { vertices: oriented, uvs: oriented.map((id) => [...outline[id]]) };
        });
    const faces = [...top, { vertices: [11, 10, 9, 8, 7, 6],
        uvs: [11, 10, 9, 8, 7, 6].map((id) => [...outline[id % 6]]) }];
    for (let index = 0; index < outline.length; index++) {
        const next = (index + 1) % outline.length;
        faces.push({ vertices: [next, index, index + 6, next + 6],
            uvs: [[0, 1], [1, 1], [1, 0], [0, 0]] });
    }
    const data = { vertices, faces };
    assert.ok(listEditableEdges(data).every((edge) => edge.faces.length === 2));
    const selected = listEditableEdges(data).flatMap((edge, index) =>
        [[2, 3], [3, 4]].some(([a, b]) =>
            (edge.a === a && edge.b === b) || (edge.a === b && edge.b === a)) ? [index] : []);
    assert.equal(bevelEditableEdges(data, selected, 0.15, 3).changed, true);
    assert.ok(listEditableEdges(data).every((edge) => edge.faces.length === 2));
    const geometry = buildEditableGeometry(data);
    const positions = geometry.getAttribute('position');
    geometry.userData.triangleFaceIndices.forEach((faceIndex, triangle) => {
        if (faceIndex >= top.length) return;
        const cx = [0, 1, 2].reduce((sum, i) => sum + positions.getX(triangle * 3 + i), 0) / 3;
        const cy = [0, 1, 2].reduce((sum, i) => sum + positions.getY(triangle * 3 + i), 0) / 3;
        assert.ok(!(cx > 1 + 1e-6 && cy > 1 + 1e-6));
    });
});

test('Kokraf bevel leaves collinear open boundary selections unchanged', async () => {
    const { listEditableEdges } = await loadEditableMesh();
    const { bevelEditableEdges } = await loadMeshEditController();
    const outline = [[0, 0], [1, 0], [2, 0], [2, 1], [1, 1], [1, 2], [0, 2]];
    const data = { vertices: outline.map(([x, y]) => [x, y, 0]),
        faces: [{ vertices: outline.map((_, index) => index), uvs: outline.map((point) => [...point]) }] };
    const selected = listEditableEdges(data).flatMap((edge, index) =>
        [[3, 4], [4, 5]].some(([a, b]) =>
            (edge.a === a && edge.b === b) || (edge.a === b && edge.b === a)) ? [index] : []);
    const original = structuredClone(data);
    assert.equal(bevelEditableEdges(data, selected, 0.15, 2).changed, false);
    assert.deepEqual(data, original);
});

test('three-way bevel at the inner L corner preserves a compact closed junction', async () => {
    const { listEditableEdges, buildEditableGeometry, faceNormal } = await loadEditableMesh();
    const { bevelEditableEdges } = await loadMeshEditController();
    const outline = [[0, 0], [2, 0], [2, 1], [1, 1], [1, 2], [0, 2]];
    const vertices = [...outline.map(([x, y]) => [x, y, 1]),
        ...outline.map(([x, y]) => [x, y, 0])];
    const faces = [
        { vertices: [0, 1, 2, 3, 4, 5], uvs: outline.map((point) => [...point]) },
        { vertices: [11, 10, 9, 8, 7, 6], uvs: [...outline].reverse().map((point) => [...point]) }
    ];
    for (let index = 0; index < outline.length; index++) {
        const next = (index + 1) % outline.length;
        faces.push({ vertices: [next, index, index + 6, next + 6],
            uvs: [[0, 1], [1, 1], [1, 0], [0, 0]] });
    }
    const data = { vertices, faces };
    const selected = listEditableEdges(data).flatMap((edge, index) =>
        [[2, 3], [3, 4], [3, 9]].some(([a, b]) =>
            (edge.a === a && edge.b === b) || (edge.a === b && edge.b === a)) ? [index] : []);
    assert.equal(selected.length, 3);
    const result = bevelEditableEdges(data, selected, 0.15, 4);
    assert.equal(result.changed, true);
    assert.ok(listEditableEdges(data).every((edge) => edge.faces.length === 2));
    const junction = result.newFaceIndices.map((index) => data.faces[index])
        .filter((face) => face.vertices.every((id) => {
            const [x, y, z] = data.vertices[id];
            return Math.abs(x - 1) < 0.25 && Math.abs(y - 1) < 0.25 && z > 0.8;
        }));
    assert.ok(junction.length >= 8);
    assert.ok(junction.every((face) => face.vertices.length === 3 || face.vertices.length === 4));
    assert.ok(junction.every((face) => {
        const normal = faceNormal(data, face);
        return normal.z > 0.05;
    }), JSON.stringify(junction.map((face) => faceNormal(data, face).toArray())));
    const winding = new Map();
    data.faces.forEach((face) => face.vertices.forEach((a, index) => {
        const b = face.vertices[(index + 1) % face.vertices.length];
        const key = a < b ? `${a}:${b}` : `${b}:${a}`;
        if (!winding.has(key)) winding.set(key, []);
        winding.get(key).push(a < b ? 1 : -1);
    }));
    assert.ok([...winding.values()].every((sides) => sides.length === 2 && sides[0] === -sides[1]));
    assert.ok(buildEditableGeometry(data).userData.triangleFaceIndices.length > 0);
});

test('two selected roof edges form a continuous bevel through the L corner', async () => {
    const { listEditableEdges, faceNormal, buildEditableGeometry } = await loadEditableMesh();
    const { bevelEditableEdges } = await loadMeshEditController();
    const data = JSON.parse(await fs.readFile(path.join(__dirname, 'fixtures/bevel-roof-l.json'), 'utf8'));
    const cornerOrigin = [...data.vertices[21]];
    const selectedKeys = new Set(['20:21', '21:28']);
    const selected = listEditableEdges(data).flatMap((edge, index) =>
        selectedKeys.has(`${Math.min(edge.a, edge.b)}:${Math.max(edge.a, edge.b)}`) ? [index] : []);
    assert.equal(selected.length, selectedKeys.size);
    const result = bevelEditableEdges(data, selected, 0.16, 5);
    assert.equal(result.changed, true);
    assert.ok(listEditableEdges(data).every((edge) => edge.faces.length === 2));
    const junction = result.newFaceIndices.map((index) => data.faces[index])
        .filter((face) =>
            face.vertices.every((id) => Math.hypot(...data.vertices[id].map((value, axis) =>
                value - cornerOrigin[axis])) < 0.4));
    const localEdges = listEditableEdges(data).filter(edge => [edge.a, edge.b].every(id =>
        Math.hypot(...data.vertices[id].map((v, axis) => v - cornerOrigin[axis])) < 0.4));
    assert.ok(localEdges.length >= 5, 'Bevel strips must share a continuous segmented miter');
    const normals = junction.map((face) => faceNormal(data, face));
    junction.forEach((face, index) => junction.slice(index + 1).forEach((neighbor, offset) => {
        if (face.vertices.filter((id) => neighbor.vertices.includes(id)).length < 2) return;
        assert.ok(normals[index].dot(normals[index + 1 + offset]) > 0,
            `The roof corner folded between cap triangles ${index} and ${index + 1 + offset}`);
    }));
    const rendered = new Set(buildEditableGeometry(data).userData.triangleFaceIndices);
    assert.equal(rendered.size, data.faces.length);
});

test('two selected top edges keep their corner cap closed without inverted triangles', async () => {
    const { listEditableEdges, faceNormal } = await loadEditableMesh();
    const { bevelEditableEdges } = await loadMeshEditController();
    const data = JSON.parse(await fs.readFile(path.join(__dirname, 'fixtures/bevel-roof-l.json'), 'utf8'));
    const cornerOrigin = [...data.vertices[21]];
    const selectedKeys = new Set(['21:22', '21:28']);
    const selected = listEditableEdges(data).flatMap((edge, index) =>
        selectedKeys.has(`${Math.min(edge.a, edge.b)}:${Math.max(edge.a, edge.b)}`) ? [index] : []);
    assert.equal(selected.length, 2);
    const result = bevelEditableEdges(data, selected, 0.16, 5);
    assert.equal(result.changed, true);
    assert.ok(listEditableEdges(data).every((edge) => edge.faces.length === 2));
    const junction = result.newFaceIndices.map((index) => data.faces[index])
        .filter((face) => face.vertices.every((id) =>
            Math.hypot(...data.vertices[id].map((value, axis) =>
                value - cornerOrigin[axis])) < 0.4));
    const localEdges = listEditableEdges(data).filter(edge => [edge.a, edge.b].every(id =>
        Math.hypot(...data.vertices[id].map((v, axis) => v - cornerOrigin[axis])) < 0.4));
    assert.ok(localEdges.length >= 5, 'Bevel strips must share a continuous segmented miter');
    const normals = junction.map((face) => faceNormal(data, face));
    junction.forEach((face, index) => junction.slice(index + 1).forEach((neighbor, offset) => {
        if (face.vertices.filter((id) => neighbor.vertices.includes(id)).length < 2) return;
        assert.ok(normals[index].dot(normals[index + 1 + offset]) > 0,
            `Top edge bevel folds between cap triangles ${index} and ${index + 1 + offset}`);
    }));
});

test('roof bevel remains closed as the wheel changes its segment count', async () => {
    const { THREE, listEditableEdges, buildEditableGeometry, faceNormal } = await loadEditableMesh();
    const { bevelEditableEdges } = await loadMeshEditController();
    const source = JSON.parse(await fs.readFile(path.join(__dirname, 'fixtures/bevel-roof-l.json'), 'utf8'));
    for (const keys of [['20:21', '21:28'], ['21:22', '21:28'],
        ['13:21', '20:21', '21:28']]) {
        for (const segments of [1, 2, 3, 5, 8]) {
            const data = structuredClone(source), chosen = new Set(keys);
            const cornerOrigin = [...source.vertices[21]];
            const selected = listEditableEdges(data).flatMap((edge, index) =>
                chosen.has(`${Math.min(edge.a, edge.b)}:${Math.max(edge.a, edge.b)}`) ? [index] : []);
            const result = bevelEditableEdges(data, selected, 0.16, segments);
            assert.equal(result.changed, true);
            assert.ok(listEditableEdges(data).every((edge) => edge.faces.length === 2),
                `${keys} at ${segments} segments has an open edge`);
            const rendered = new Set(buildEditableGeometry(data).userData.triangleFaceIndices);
            assert.equal(rendered.size, data.faces.length,
                `${keys} at ${segments} segments has a missing rendered face`);
            const junction = result.newFaceIndices.map((index) => data.faces[index])
                .filter((face) => face.vertices.every((id) =>
                    Math.hypot(...data.vertices[id].map((value, axis) =>
                        value - cornerOrigin[axis])) < 0.4));
            const normals = junction.map((face) => faceNormal(data, face));
            junction.forEach((face, index) => junction.slice(index + 1).forEach((neighbor, offset) => {
                if (face.vertices.filter((id) => neighbor.vertices.includes(id)).length < 2) return;
                assert.ok(normals[index].dot(normals[index + 1 + offset]) > 0,
                    `${keys} at ${segments} segments has inverted corner triangles`);
            }));
            // Kokraf retains nonplanar corner quads. Check their actual render
            // triangles instead of assuming that every quad uses diagonal AC.
            const geometry = buildEditableGeometry(data), positions = geometry.getAttribute('position');
            geometry.userData.triangleFaceIndices.forEach((faceIndex, triangle) => {
                if (!result.newFaceIndices.includes(faceIndex)) return;
                const [a, b, c] = [0, 1, 2].map(corner => new THREE.Vector3()
                    .fromBufferAttribute(positions, triangle * 3 + corner));
                assert.ok(b.sub(a).cross(c.sub(a)).lengthSq() > 1e-12);
            });
            geometry.dispose();
        }
    }
});

test('three-edge roof corner bevel forms a smooth triangular junction', async () => {
    const { listEditableEdges, faceNormal } = await loadEditableMesh();
    const { bevelEditableEdges } = await loadMeshEditController();
    const data = JSON.parse(await fs.readFile(path.join(__dirname, 'fixtures/bevel-roof-l.json'), 'utf8'));
    const cornerOrigin = [...data.vertices[21]];
    const selectedKeys = new Set(['13:21', '20:21', '21:28']);
    const selected = listEditableEdges(data).flatMap((edge, index) =>
        selectedKeys.has(`${Math.min(edge.a, edge.b)}:${Math.max(edge.a, edge.b)}`) ? [index] : []);
    assert.equal(selected.length, selectedKeys.size);
    const result = bevelEditableEdges(data, selected, 0.16, 5);
    assert.equal(result.changed, true);
    assert.ok(listEditableEdges(data).every((edge) => edge.faces.length === 2));
    const junction = result.newFaceIndices.map((index) => data.faces[index])
        .filter((face) => face.vertices.every((id) =>
            Math.hypot(...data.vertices[id].map((value, axis) =>
                value - cornerOrigin[axis])) < 0.4));
    assert.ok(junction.length >= 8);
    const normals = junction.map((face) => faceNormal(data, face));
    junction.forEach((face, index) => {
        junction.slice(index + 1).forEach((neighbor, offset) => {
            if (face.vertices.filter((id) => neighbor.vertices.includes(id)).length < 2) return;
            assert.ok(normals[index].dot(normals[index + 1 + offset]) > 0,
                `Roof bevel folds between junction triangles ${index} and ${index + 1 + offset}`);
        });
    });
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
    assert.ok(html.indexOf('id="inspector-edit-uv"') > html.indexOf('id="inspector-edit-mesh"'));
    assert.match(html, /window\.uiEditUV\('primitive'\)/);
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

test('viewport double-click selects an entire edge loop and Alt-click selects a face loop', async () => {
    const { THREE, createEditableMeshFromGeometry, listEditableEdges, buildEditableGeometry } = await loadEditableMesh();
    const { createMeshEditController, cutEditableEdgeRing } = await loadMeshEditController();
    const canvas = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 200 }) };
    const listeners = new Map();
    const documentRef = { getElementById: (id) => id === 'gl-canvas' ? canvas : null, addEventListener() {} };
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
    camera.position.set(0, 0, 5);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial());
    mesh.userData.isPrimitive = true;
    const object = { uuid: 'loop-selection', meshPath: 'Cube.model', mesh, physicsType: 'NONE' };
    const windowRef = { document: documentRef, engineRef: { gameObjects: [object], camera },
        addEventListener: (name, callback) => listeners.set(name, callback),
        markSceneDirty() {}, refreshInspector() {} };
    const controller = createMeshEditController({ windowRef });
    controller.enter(object.uuid);
    const frontEdge = listEditableEdges(object.editableMesh).find((edge) =>
        object.editableMesh.vertices[edge.a][2] === 0.5
        && object.editableMesh.vertices[edge.b][2] === 0.5);
    const middle = new THREE.Vector3(...object.editableMesh.vertices[frontEdge.a])
        .add(new THREE.Vector3(...object.editableMesh.vertices[frontEdge.b])).multiplyScalar(0.5).project(camera);
    const pointer = (x, y, extras = {}) => ({ target: canvas, button: 0,
        clientX: (x + 1) * 100, clientY: (1 - y) * 100,
        preventDefault() {}, stopImmediatePropagation() {}, ...extras });
    listeners.get('pointerdown')(pointer(middle.x, middle.y, { altKey: true }));
    assert.equal(controller.deleteSelection(), true);
    assert.equal(object.editableMesh.faces.length, 2);
    controller.exit();

    const cut = createEditableMeshFromGeometry(new THREE.BoxGeometry(1, 1, 1));
    const result = cutEditableEdgeRing(cut, listEditableEdges(cut)[0], 1, 0);
    mesh.geometry.dispose();
    mesh.geometry = buildEditableGeometry(cut);
    object.editableMesh = { ...cut, sourcePath: object.meshPath };
    controller.enter(object.uuid);
    controller.setMode('edge');
    const loopKeys = new Set(result.loopEdgeKeys);
    const visible = listEditableEdges(cut).find((edge) => loopKeys.has(edge.a < edge.b
        ? `${edge.a}:${edge.b}` : `${edge.b}:${edge.a}`)
        && cut.vertices[edge.a][2] === 0.5 && cut.vertices[edge.b][2] === 0.5);
    assert.ok(visible);
    const point = new THREE.Vector3(...cut.vertices[visible.a])
        .add(new THREE.Vector3(...cut.vertices[visible.b])).multiplyScalar(0.5).project(camera);
    listeners.get('pointerdown')(pointer(point.x, point.y, { detail: 2 }));
    assert.equal(controller.dissolveSelection(), true);
    assert.equal(object.editableMesh.faces.length, 6);
    assert.equal(object.editableMesh.vertices.length, 8);
});

test('Ctrl-click selects intermediate faces and edges in a visible quad strip', async () => {
    const { THREE, buildEditableGeometry } = await loadEditableMesh();
    const { createMeshEditController } = await loadMeshEditController();
    const makeStrip = () => ({
        vertices: Array.from({ length: 8 }, (_, id) => [id % 4 - 1.5, Math.floor(id / 4) - 0.5, 0]),
        faces: Array.from({ length: 3 }, (_, id) => ({
            vertices: [id, id + 1, id + 5, id + 4],
            uvs: [[0, 0], [1, 0], [1, 1], [0, 1]]
        })), sourcePath: 'Strip.model'
    });
    const canvas = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 200 }) };
    const listeners = new Map();
    const documentRef = { getElementById: (id) => id === 'gl-canvas' ? canvas : null, addEventListener() {} };
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
    camera.position.set(0, 0, 5);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);
    const strip = makeStrip();
    const mesh = new THREE.Mesh(buildEditableGeometry(strip), new THREE.MeshStandardMaterial());
    mesh.userData.isPrimitive = true;
    const object = { uuid: 'strip', meshPath: 'Strip.model', mesh, editableMesh: strip, physicsType: 'NONE' };
    const windowRef = { document: documentRef, engineRef: { gameObjects: [object], camera },
        addEventListener: (name, callback) => listeners.set(name, callback),
        markSceneDirty() {}, refreshInspector() {} };
    const controller = createMeshEditController({ windowRef });
    controller.enter(object.uuid);
    const click = (x, y, extras = {}) => {
        const point = new THREE.Vector3(x, y, 0).project(camera);
        listeners.get('pointerdown')({ target: canvas, button: 0,
            clientX: (point.x + 1) * 100, clientY: (1 - point.y) * 100,
            preventDefault() {}, stopImmediatePropagation() {}, ...extras });
    };
    click(-1, 0);
    click(1, 0, { ctrlKey: true });
    assert.equal(controller.deleteSelection(), true);
    assert.equal(object.editableMesh.faces.length, 0);
    controller.exit();

    const fresh = makeStrip();
    mesh.geometry.dispose();
    mesh.geometry = buildEditableGeometry(fresh);
    object.editableMesh = fresh;
    controller.enter(object.uuid);
    controller.setMode('edge');
    click(-1, -0.5);
    click(1, -0.5, { ctrlKey: true });
    const selectedLines = mesh.children.find((child) => child.name === '__editorMeshEditOverlay')
        .children.find((child) => child.name === '__editorMeshSelectedEdges');
    assert.equal(selectedLines.geometry.instanceCount, 3);
    controller.toggleSelectAll();
    assert.equal(mesh.getObjectByName('__editorMeshSelectedEdges'), undefined, 'A clears a partial selection');
    controller.toggleSelectAll();
    assert.ok(mesh.getObjectByName('__editorMeshSelectedEdges').geometry.instanceCount > 3, 'A selects all when selection is empty');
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
        showContextMenu: (_event, items) => { contextItems = flattenMenuItems(items); },
        markSceneDirty() {}, refreshInspector() {}
    };
    const controller = createMeshEditController({ windowRef });
    controller.enter(object.uuid);
    listeners.get('contextmenu')({ target: canvas, clientX: 50, clientY: 50,
        preventDefault() {}, stopImmediatePropagation() {} });
    assert.ok(!contextItems.some((item) => item.label === 'Delete Faces (Delete)'));
    assert.ok(!contextItems.some((item) => item.label === 'Dissolve Faces'));
    assert.ok(contextItems.some((item) => item.label === 'Loop Cut (Ctrl+R)'));
    assert.ok(!contextItems.some((item) => item.label === 'Bevel (Ctrl+B)'));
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
    assert.equal(controller.bevel(), true);
    assert.equal(controller.isBevelActive(), true);
    listeners.get('pointermove')({ target: canvas, clientX: 80, clientY: 50,
        preventDefault() {}, stopImmediatePropagation() {} });
    assert.equal(object.editableMesh.faces.length, 6);
    const firstPreviewFaces = object.mesh.geometry.userData.triangleFaceIndices.length;
    listeners.get('wheel')({ target: canvas, deltaY: -1,
        preventDefault() {}, stopImmediatePropagation() {} });
    assert.ok(object.mesh.geometry.userData.triangleFaceIndices.length > firstPreviewFaces);
    listeners.get('pointerdown')({ target: canvas, button: 0,
        preventDefault() {}, stopImmediatePropagation() {} });
    assert.equal(controller.isBevelActive(), false);
    assert.ok(object.editableMesh.faces.length > 6);
    commands.at(-1).undo();
    assert.equal(object.editableMesh.faces.length, 6);
    assert.equal(controller.bevel(), true);
    listeners.get('pointermove')({ target: canvas, clientX: 75, clientY: 50,
        preventDefault() {}, stopImmediatePropagation() {} });
    assert.equal(controller.cancelBevel(), true);
    assert.equal(object.editableMesh.faces.length, 6);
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
    assert.equal(object.editableMesh.faces.length, 6); // Closed region has no boundary side faces.
    commands.at(-1).undo();
    assert.equal(object.editableMesh.faces.length, 6);
    assert.equal(controller.duplicateSelection(), true);
    assert.equal(object.editableMesh.faces.length, 12);
    assert.equal(object.editableMesh.vertices.length, 16);
    commands.at(-1).undo();
    assert.equal(object.editableMesh.faces.length, 6);
    controller.setMode('edge');
    listeners.get('pointermove')({ target: canvas, clientX: 50, clientY: 40 });
    assert.equal(controller.loopCut(), true);
    assert.equal(controller.isLoopCutActive(), true);
    listeners.get('wheel')({ target: canvas, deltaY: -100, preventDefault() {}, stopImmediatePropagation() {} });
    listeners.get('wheel')({ target: canvas, deltaY: -100, preventDefault() {}, stopImmediatePropagation() {} });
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
    assert.equal(controller.isLoopCutActive(), false);
    const centered = structuredClone(object.editableMesh);
    assert.equal(controller.slideSelection(), true);
    listeners.get('pointermove')({ target: canvas, clientX: 70, clientY: 48, preventDefault() {}, stopImmediatePropagation() {} });
    assert.notDeepEqual(object.editableMesh.vertices, centered.vertices);
    controller.cancelSlide();
    assert.deepEqual(object.editableMesh, centered);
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
