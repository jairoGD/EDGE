const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('FBX export writes an animation take and parented skeleton without geometry', async () => {
    const { exportActionFbx, buildActionFbxAscii, resolveFbxPath } = await loadEsmModuleFromRepo('engine/editor/animation/ActionFbxExport.js');
    const armature = { name: 'ChronoRig', position: { x: 5, y: 0, z: 0 },
        quaternion: { x: 0, y: 0, z: 0, w: 1 }, scale: { x: 1, y: 1, z: 1 } };
    const root = { isBone: true, name: 'Hips', position: { x: 0, y: 0, z: 0 },
        parent: armature, quaternion: { x: 0, y: 0, z: 0, w: 1 }, scale: { x: 1, y: 1, z: 1 } };
    const child = { isBone: true, name: 'Spine', parent: root, position: { x: 0, y: 1, z: 0 },
        quaternion: { x: 0, y: 0, z: 0, w: 1 }, scale: { x: 1, y: 1, z: 1 } };
    const options = { name: 'Walk', armatureName: armature.name, armatureObject: armature,
        bones: [root, child], duration: 1, fps: 2,
        sampleAtTime: (time) => { root.position.x = time * 2; } };
    const fbx = buildActionFbxAscii(options);
    const binary = exportActionFbx(options);
    assert.ok(binary instanceof Uint8Array);
    assert.equal(new TextDecoder().decode(binary.slice(0, 23)), 'Kaydara FBX Binary  \0\x1a\0');
    assert.match(fbx, /FBXVersion: 7400/);
    assert.match(fbx, /Model: 1000000, "Model::ChronoRig", "Null"/);
    const hipsId = fbx.match(/Model: (\d+), "Model::Hips", "LimbNode"/)?.[1];
    const spineId = fbx.match(/Model: (\d+), "Model::Spine", "LimbNode"/)?.[1];
    assert.ok(hipsId && spineId);
    assert.match(fbx, new RegExp(`C: "OO",${hipsId},1000000`));
    assert.match(fbx, new RegExp(`C: "OO",${spineId},${hipsId}`));
    assert.doesNotMatch(fbx, /Model: \d+, "Model::[^"]+", "Root"/);
    assert.match(fbx, /NodeAttribute: \d+, "NodeAttribute::ChronoRig", "Null"/);
    assert.match(fbx, /NodeAttribute: \d+, "NodeAttribute::Spine", "Skeleton"/);
    const stackId = fbx.match(/AnimationStack: (\d+), "AnimStack::Walk"/)?.[1];
    assert.ok(stackId);
    assert.match(fbx, /KeyTime: \*2 \{\n\t\t\ta: 0,46186158000/);
    assert.match(fbx, /KeyValueFloat: \*2 \{\n\t\t\ta: 0,2/);
    assert.match(fbx, /FileId: "[0-9a-f]{32}"/);
    assert.match(fbx, /Take: "Walk" \{/);
    assert.doesNotMatch(fbx, new RegExp(`C: "OO",${stackId},0`));
    assert.doesNotMatch(fbx, /Geometry:|Material:/);
    assert.equal(resolveFbxPath({ path: 'C:/Project/actions', fileName: 'Walk.fbx' }), 'C:/Project/actions/Walk.fbx');
    assert.equal(resolveFbxPath({ path: 'D:/Exports/Animations', fileName: 'Walk' }), 'D:/Exports/Animations/Walk.fbx');

    // Exercise the project's actual ASCII FBX parser, including nested arrays.
    const loaderSource = fs.readFileSync(path.join(__dirname, '../engine/addons/loaders/FBXLoader.js'), 'utf8');
    const section = (start, end) => loaderSource.slice(loaderSource.indexOf(start), loaderSource.indexOf(end));
    const parserSource = [
        section('class TextParser {', 'class BinaryParser {'),
        section('class FBXTree {', '// ************** UTILITY FUNCTIONS'),
        section('function parseNumberArray(', 'function convertArrayBufferToString('),
        section('function append(', 'function slice(')
    ].join('\n');
    const TextParser = vm.runInNewContext(`${parserSource}\nTextParser`);
    // Three's ASCII parser does not handle root-level scalar metadata; the
    // binary parser below verifies the complete exported document.
    const asciiForThree = fbx.replace(/^(?:FileId|CreationTime|Creator):.*\n/gm, '');
    const tree = new TextParser().parse(asciiForThree);
    assert.equal(tree.Objects.Model[1000000].attrName, 'ChronoRig');
    assert.equal(tree.Objects.Model[hipsId].attrName, 'Hips');
    assert.equal(tree.Objects.Model[spineId].attrName, 'Spine');
    assert.equal(tree.Objects.AnimationStack[stackId].attrName, 'Walk');
    assert.equal(Object.keys(tree.Objects.AnimationCurve).length, 18);

    const binaryParserSource = [
        section('class BinaryParser {', 'class BinaryReader {'),
        section('class BinaryReader {', 'class FBXTree {'),
        section('class FBXTree {', '// ************** UTILITY FUNCTIONS')
    ].join('\n');
    const BinaryParser = vm.runInNewContext(`${binaryParserSource}\nBinaryParser`, { TextDecoder });
    const binaryTree = new BinaryParser().parse(binary.buffer);
    assert.equal(binaryTree.FBXHeaderExtension.SceneInfo.Type, 'UserData');
    assert.equal(binaryTree.Documents.Document[1].RootNode, 0);
    assert.equal(binaryTree.FileId.propertyList[0].byteLength, 16);
    const binaryView = new DataView(binary.buffer, binary.byteOffset, binary.byteLength);
    let nodeOffset = 27; // 23-byte FBX signature plus 4-byte version.
    let referencesEnd = -1;
    while (nodeOffset < binary.length) {
        const endOffset = binaryView.getUint32(nodeOffset, true);
        if (!endOffset) break;
        const nodeName = new TextDecoder().decode(binary.subarray(nodeOffset + 13,
            nodeOffset + 13 + binary[nodeOffset + 12]));
        if (nodeName === 'References') referencesEnd = endOffset;
        nodeOffset = endOffset;
    }
    assert.ok(referencesEnd > 0);
    assert.ok(binary.subarray(referencesEnd - 13, referencesEnd).every((byte) => byte === 0));
    assert.equal(binaryTree.Objects.Model[1000000].attrName, 'ChronoRig');
    assert.deepEqual(Array.from(binaryTree.Objects.Model[1000000].Lcl_Translation.value), [5, 0, 0]);
    assert.equal(binaryTree.Objects.Model[hipsId].attrName, 'Hips');
    assert.equal(binaryTree.Objects.Model[spineId].attrName, 'Spine');
    assert.equal(binaryTree.Objects.AnimationStack[stackId].attrName, 'Walk');
    assert.equal(Object.keys(binaryTree.Objects.AnimationCurve).length, 18);
    const positionCurve = Object.values(binaryTree.Objects.AnimationCurve)
        .find((curve) => curve.KeyValueFloat?.a?.join(',') === '0,2');
    assert.ok(positionCurve);
    assert.deepEqual(Array.from(positionCurve.KeyTime.a), [0, 46186158000]);
});

test('FBX export rejects ambiguous bone names', async () => {
    const { exportActionFbx } = await loadEsmModuleFromRepo('engine/editor/animation/ActionFbxExport.js');
    const bone = () => ({ isBone: true, name: 'Bone' });
    assert.throws(() => exportActionFbx({ bones: [bone(), bone()], sampleAtTime() {} }), /unique/);
});

test('FBX clip selection loads action and action source files and rejects incompatible tracks', async () => {
    const { loadActionFbxClip } = await loadEsmModuleFromRepo('engine/editor/animation/ActionFbxClipSelection.js');
    const { ActionSourceModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionSourceModel.js');
    const boundTarget = { kind: 'object', object: { mesh: { traverse(callback) { callback(this); } } } };
    const source = new ActionSourceModel({ name: 'Idle', layers: [] }).sourceDocument;
    const current = await loadActionFbxClip({ path: 'C:/project/actions/Idle.actionsrc',
        currentPath: 'C:/project/actions/Idle.actionsrc', currentDocument: source,
        currentSourceFile: true, currentFps: 30, boundTarget });
    assert.equal(current.sourceFile, true);
    assert.equal(current.fps, 30);
    assert.equal(current.name, 'Idle');
    const addedSource = await loadActionFbxClip({ path: 'C:/project/actions/Jump.actionsrc', boundTarget,
        fetchRef: async () => ({ ok: true, text: async () => JSON.stringify(source) }) });
    assert.equal(addedSource.sourceFile, true);
    assert.equal(addedSource.name, 'Jump');
    const fetchRef = async () => ({ ok: true, text: async () => JSON.stringify({
        name: 'Walk', duration: 1, fps: 24, tracks: []
    }) });
    const action = await loadActionFbxClip({ path: 'C:/project/actions/Walk.action',
        boundTarget, fetchRef });
    assert.equal(action.sourceFile, false);
    assert.equal(action.fps, 24);
    await assert.rejects(loadActionFbxClip({ path: 'C:/project/actions/Foreign.action',
        boundTarget, fetchRef: async () => ({ ok: true, text: async () => JSON.stringify({
            name: 'Foreign', duration: 0, tracks: [{ name: 'Missing.position', times: [0], values: [0, 0, 0] }]
        }) }) }), /incompatible with this skeleton/);
    const bone = { name: 'Hips', isBone: true };
    const rig = { name: 'Rig', traverse(callback) { callback(this); callback(bone); } };
    const partial = await loadActionFbxClip({ path: 'C:/project/actions/Partial.actionsrc',
        boundTarget: { kind: 'object', object: { mesh: rig } },
        fetchRef: async () => ({ ok: true, text: async () => JSON.stringify({
            name: 'Partial', assetType: 'edge-action-source', layers: [{
                name: 'Base Layer', clip: { name: 'Base Layer', duration: 1, tracks: [
                    { name: 'Hips.position', times: [0], values: [0, 0, 0] },
                    { name: 'neutral_bone.position', times: [0], values: [0, 0, 0] }
                ] }
            }]
        }) }) });
    assert.equal(partial.bindingClip.tracks.length, 2);
});

test('FBX export packs ordered animation takes and a skinned mesh into one binary file', async () => {
    const { exportActionFbx, buildActionFbxAscii } = await loadEsmModuleFromRepo('engine/editor/animation/ActionFbxExport.js');
    const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const transform = { position: { x: 0, y: 0, z: 0 }, quaternion: { x: 0, y: 0, z: 0, w: 1 }, scale: { x: 1, y: 1, z: 1 } };
    const armature = { ...transform, name: 'Rig', matrixWorld: { elements: identity } };
    const bone = { ...transform, isBone: true, name: 'Hips', parent: armature };
    const attribute = (array, itemSize) => ({ array, itemSize, count: array.length / itemSize });
    const geometry = { index: { count: 6, getX(index) { return [0, 1, 2, 0, 2, 3][index]; } }, getAttribute(name) {
        return {
            position: attribute([0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0], 3),
            normal: attribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3),
            uv: attribute([0, 0, 1, 0, 0, 1, 1, 1], 2),
            skinIndex: attribute([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 4),
            skinWeight: attribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4)
        }[name];
    } };
    const mesh = { ...transform, isMesh: true, isSkinnedMesh: true, name: 'Body', geometry,
        matrixWorld: { elements: identity }, bindMatrix: { elements: identity },
        skeleton: { bones: [bone], boneInverses: [] }, material: { color: { r: 1, g: 0.5, b: 0.25 } } };
    const restPose = { armature: { ...transform, position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], matrix: identity },
        bones: new Map([[bone, { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], matrix: identity }]]),
        meshes: new Map([[mesh, { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0, 1, 1, 0],
            normals: [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1] }]]) };
    const options = { armatureObject: armature, armatureName: 'Rig', bones: [bone], restPose,
        geometryRoot: { traverse(callback) { callback(mesh); } },
        clips: [
            { name: 'Idle', duration: 1, fps: 2, sampleAtTime(time) { bone.position.x = time; } },
            { name: 'Run', duration: 0.5, fps: 2, sampleAtTime(time) { bone.position.x = 5 + time; } }
        ] };
    const ascii = buildActionFbxAscii(options);
    assert.equal((ascii.match(/AnimationStack: \d+/g) || []).length, 2);
    assert.match(ascii, /AnimStack::Idle/);
    assert.match(ascii, /AnimStack::Run/);
    assert.match(ascii, /AnimLayer::Idle/);
    assert.match(ascii, /AnimLayer::Run/);
    assert.doesNotMatch(ascii, /AnimLayer::BaseLayer/);
    assert.match(ascii, /KeyValueFloat: \*2 \{\n\s*a: 0,1/);
    assert.match(ascii, /KeyValueFloat: \*2 \{\n\s*a: 5,5\.5/);
    assert.match(ascii, /Geometry::Body/);
    assert.match(ascii, /SubDeformer::Body_Hips/);
    const binary = exportActionFbx(options);
    const loaderSource = fs.readFileSync(path.join(__dirname, '../engine/addons/loaders/FBXLoader.js'), 'utf8');
    const section = (start, end) => loaderSource.slice(loaderSource.indexOf(start), loaderSource.indexOf(end));
    const parserSource = [section('class BinaryParser {', 'class BinaryReader {'),
        section('class BinaryReader {', 'class FBXTree {'),
        section('class FBXTree {', '// ************** UTILITY FUNCTIONS')].join('\n');
    const BinaryParser = vm.runInNewContext(`${parserSource}\nBinaryParser`, { TextDecoder });
    const tree = new BinaryParser().parse(binary.buffer);
    assert.deepEqual(Object.values(tree.Objects.AnimationStack).map((stack) => stack.attrName), ['Idle', 'Run']);
    assert.deepEqual(Object.values(tree.Objects.AnimationLayer).map((layer) => layer.attrName), ['Idle', 'Run']);
    assert.equal(Object.values(tree.Objects.Geometry)[0].Vertices.a.length, 12);
    assert.deepEqual(Array.from(Object.values(tree.Objects.Geometry)[0].PolygonVertexIndex.a), [0, 1, -3, 0, 2, -4]);
    const cluster = Object.values(tree.Objects.Deformer).find((deformer) => deformer.attrType === 'Cluster');
    assert.deepEqual(Array.from(cluster.Indexes.a), [0, 1, 2, 3]);
    assert.deepEqual(Array.from(cluster.Weights.a), [1, 1, 1, 1]);
    assert.deepEqual(Array.from(cluster.TransformAssociateModel.a), identity);
});

test('FBX mesh bind pose follows an imported armature rotation', async () => {
    const { buildActionFbxAscii, captureActionFbxRestPose } = await loadEsmModuleFromRepo('engine/editor/animation/ActionFbxExport.js');
    const { Matrix4 } = await loadEsmModuleFromRepo('engine/math/Matrix4.js');
    const { Vector3 } = await loadEsmModuleFromRepo('engine/math/Vector3.js');
    const { Quaternion } = await loadEsmModuleFromRepo('engine/math/Quaternion.js');
    const identity = new Matrix4();
    const rotated = new Matrix4().makeRotationZ(Math.PI / 2);
    const transform = () => ({ position: new Vector3(), quaternion: new Quaternion(), scale: new Vector3(1, 1, 1) });
    const armature = { ...transform(), name: 'Rig', matrixWorld: rotated };
    const bone = { ...transform(), isBone: true, name: 'Hips', parent: armature, matrixWorld: rotated };
    const attribute = (values, itemSize) => ({ array: values, itemSize, count: values.length / itemSize });
    const mesh = { ...transform(), name: 'Body', isMesh: true, isSkinnedMesh: true,
        bindMatrix: identity, matrixWorld: rotated,
        geometry: { index: null, getAttribute(name) { return {
            position: attribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3),
            skinIndex: attribute([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 4),
            skinWeight: attribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4)
        }[name]; } },
        skeleton: { bones: [bone], boneInverses: [identity], pose() {} } };
    const geometryRoot = { traverse(callback) { callback(mesh); }, updateMatrixWorld() {} };
    const restPose = captureActionFbxRestPose(geometryRoot, [bone], armature, { includeGeometry: true });
    assert.ok(Math.abs(restPose.armature.rotation[2] - 90) < 1e-9);
    const ascii = buildActionFbxAscii({ armatureObject: armature, bones: [bone], restPose,
        geometryRoot,
        sampleAtTime() {}, duration: 0 });
    const meshModel = ascii.match(/Model: \d+, "Model::Body", "Mesh" \{([\s\S]*?)Shading: T/)?.[1];
    assert.ok(meshModel);
    assert.match(meshModel, /P: "Lcl Rotation", "Lcl Rotation", "", "A",0,0,0/);
    const clusterStart = ascii.indexOf('SubDeformer::Body_Hips');
    const cluster = ascii.slice(clusterStart, ascii.indexOf('\n\t}', clusterStart));
    assert.ok(cluster);
    const expected = rotated.elements.map((value) => Math.abs(value) < 1e-12 ? 0 : value);
    const readArray = (field) => cluster.match(new RegExp(`${field}: \\*16 \\{\\n\\s*a: ([^\\n]+)`))?.[1].split(',').map(Number);
    assert.ok(readArray('Transform'), cluster);
    assert.deepEqual(readArray('Transform').map((value) => Math.abs(value) < 1e-12 ? 0 : value), identity.elements);
    assert.deepEqual(readArray('TransformLink').map((value) => Math.abs(value) < 1e-12 ? 0 : value), expected);
    assert.deepEqual(readArray('TransformAssociateModel').map((value) => Math.abs(value) < 1e-12 ? 0 : value), expected);
});

test('FBX material pieces share the armature space despite different source orientations', async () => {
    const { buildActionFbxAscii, captureActionFbxRestPose } = await loadEsmModuleFromRepo('engine/editor/animation/ActionFbxExport.js');
    const { Matrix4 } = await loadEsmModuleFromRepo('engine/math/Matrix4.js');
    const { Vector3 } = await loadEsmModuleFromRepo('engine/math/Vector3.js');
    const { Quaternion } = await loadEsmModuleFromRepo('engine/math/Quaternion.js');
    const armatureWorld = new Matrix4().makeScale(2, 1, 1);
    const transform = () => ({ position: new Vector3(), quaternion: new Quaternion(), scale: new Vector3(1, 1, 1) });
    const armature = { ...transform(), name: 'Rig', matrixWorld: armatureWorld };
    const makeBone = (name, angle) => {
        const local = new Matrix4().makeRotationZ(angle);
        return { ...transform(), isBone: true, name, parent: armature,
            quaternion: new Quaternion().setFromRotationMatrix(local),
            matrixWorld: armatureWorld.clone().multiply(local) };
    };
    const redBone = makeBone('RedBone', Math.PI / 2);
    const blueBone = makeBone('BlueBone', -Math.PI / 2);
    const sourceVertices = [0, 0, 0, 1, 0, 0, 0, 1, 0];
    const attribute = (array, itemSize) => ({ array, itemSize, count: array.length / itemSize });
    const createPiece = (name, world, bone) => ({ ...transform(), isMesh: true, isSkinnedMesh: true,
        name, matrixWorld: world, bindMatrix: new Matrix4(), material: { color: { r: 1, g: 1, b: 1 } },
        skeleton: { bones: [bone], boneInverses: [new Matrix4()], pose() {} },
        geometry: { index: null, getAttribute(kind) { return {
            position: attribute(sourceVertices, 3),
            normal: attribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3),
            skinIndex: attribute([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 4),
            skinWeight: attribute([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0], 4)
        }[kind]; } },
        getVertexPosition(index, target) { return target.set(...sourceVertices.slice(index * 3, index * 3 + 3)); },
        applyBoneTransform(_index, target) { return target; }
    });
    const redWorld = new Matrix4().makeRotationZ(Math.PI / 2);
    const blueWorld = new Matrix4().makeRotationZ(-Math.PI / 2).setPosition(3, 0, 0);
    const armatureInverse = armatureWorld.clone().invert();
    const pieces = [createPiece('Panel_Red', redWorld, redBone), createPiece('Panel_Blue', blueWorld, blueBone)];
    const geometryRoot = { traverse(callback) { pieces.forEach(callback); }, updateMatrixWorld() {} };
    const restPose = captureActionFbxRestPose(geometryRoot, [redBone, blueBone], armature, { includeGeometry: true });
    const ascii = buildActionFbxAscii({ armatureObject: armature, bones: [redBone, blueBone], restPose,
        geometryRoot, duration: 0, sampleAtTime() {} });
    pieces.forEach((piece) => {
        const model = ascii.match(new RegExp(`Model: \\d+, "Model::${piece.name}", "Mesh" \\{([\\s\\S]*?)Shading: T`))?.[1];
        assert.match(model, /P: "Lcl Rotation", "Lcl Rotation", "", "A",0,0,0/);
        const geometry = ascii.match(new RegExp(`Geometry: \\d+, "Geometry::${piece.name}", "Mesh" \\{([\\s\\S]*?)PolygonVertexIndex:`))?.[1];
        const exported = geometry.match(/Vertices: \*9 \{\n\s*a: ([^\n]+)/)?.[1].split(',').map(Number);
        const expected = [0, 1, 2].flatMap((index) => {
            const vertex = new Vector3(...sourceVertices.slice(index * 3, index * 3 + 3));
            vertex.applyMatrix4(piece.matrixWorld).applyMatrix4(armatureInverse);
            return [vertex.x, vertex.y, vertex.z];
        });
        exported.forEach((value, index) => assert.ok(Math.abs(value - expected[index]) < 1e-9));
        const clusterStart = ascii.indexOf(`SubDeformer::${piece.name}_${piece.skeleton.bones[0].name}`);
        const cluster = ascii.slice(clusterStart, ascii.indexOf('\n\t}', clusterStart));
        const readArray = (field) => cluster.match(new RegExp(`${field}: \\*16 \\{\\n\\s*a: ([^\\n]+)`))?.[1].split(',').map(Number);
        const meshGlobal = new Matrix4().fromArray(readArray('TransformLink'))
            .multiply(new Matrix4().fromArray(readArray('Transform')));
        meshGlobal.elements.forEach((value, index) =>
            assert.ok(Math.abs(value - armatureWorld.elements[index]) < 1e-9));
        assert.match(cluster, /TransformAssociateModel: \*16 \{\n\s*a: 2,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1/);
    });
});

test('FBX export ends at the final effective key instead of the timeline block limit', async () => {
    const { calculateActionFbxContentEnd } = await loadEsmModuleFromRepo('engine/editor/animation/ActionFbxExport.js');
    const source = { fps: 60, layers: [{ clip: { tracks: [
        { name: 'root.position', times: [0, 1.666666667] },
        { name: 'root.quaternion', times: [0] }
    ] }, blocks: [{ type: 'keyframes', start: 0, end: 3, sourceStart: 0, timeScale: 1, enabled: true }] }] };
    assert.equal(calculateActionFbxContentEnd(source), 1.666666667);
    source.layers[0].blocks[0] = { type: 'keyframes', start: 2, end: 5, sourceStart: 0, timeScale: 2 };
    assert.equal(calculateActionFbxContentEnd(source), 2 + 1.666666667 / 2);
    source.layers[0].blocks[0].end = 2.5;
    assert.equal(calculateActionFbxContentEnd(source), 2.5);
    source.layers[0].muted = true;
    assert.equal(calculateActionFbxContentEnd(source), 0);
    source.constraints = [{ type: 'property-strip', strips: [{ start: 0, end: 4, enabled: true }] }];
    assert.equal(calculateActionFbxContentEnd(source), 4);
});

test('FBX export removes constant and linear frame samples but retains nonlinear motion', async () => {
    const { buildActionFbxAscii } = await loadEsmModuleFromRepo('engine/editor/animation/ActionFbxExport.js');
    const bone = { isBone: true, name: 'Root', position: { x: 0, y: 0, z: 0 },
        quaternion: { x: 0, y: 0, z: 0, w: 1 }, scale: { x: 1, y: 1, z: 1 } };
    const ascii = buildActionFbxAscii({ bones: [bone], duration: 1, fps: 4,
        sampleAtTime(time) { bone.position.x = time; bone.position.y = time === 0.5 ? 1 : 0; } });
    const curves = [...ascii.matchAll(/AnimationCurve: \d+, "AnimCurve::", "" \{([\s\S]*?)\n\t\}/g)]
        .map((match) => match[1].match(/KeyValueFloat: \*(\d+) \{/)[1]).map(Number);
    assert.equal(curves[0], 2, 'linear X needs only endpoint keys');
    assert.ok(curves[1] >= 3, 'nonlinear Y keeps the middle peak');
    assert.equal(curves[2], 1, 'constant Z needs only its first key');
    assert.ok(curves.slice(3).every((count) => count === 1));
});

test('FBX export uses skeleton bind pose instead of the first animation frame', async () => {
    const { captureActionFbxRestPose, buildActionFbxAscii, exportActionFbx } = await loadEsmModuleFromRepo('engine/editor/animation/ActionFbxExport.js');
    const vec = (x, y, z) => ({ x, y, z, clone() { return vec(this.x, this.y, this.z); },
        copy(value) { Object.assign(this, { x: value.x, y: value.y, z: value.z }); } });
    const quat = (x, y, z, w) => ({ x, y, z, w, clone() { return quat(this.x, this.y, this.z, this.w); },
        copy(value) { Object.assign(this, { x: value.x, y: value.y, z: value.z, w: value.w }); } });
    const matrix = (x) => { const elements = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, 0, 0, 1]; return { elements }; };
    const armature = { name: 'Rig', position: vec(5, 0, 0), quaternion: quat(0, 0, 0, 1),
        scale: vec(1, 1, 1), matrixWorld: matrix(5) };
    const bone = { isBone: true, name: 'Root', parent: armature, position: vec(4, 0, 0),
        quaternion: quat(0, 0, Math.SQRT1_2, Math.SQRT1_2), scale: vec(1, 1, 1), matrixWorld: matrix(9) };
    const skeleton = { bones: [bone], pose() { bone.position.x = 1; bone.quaternion.copy(quat(0, 0, 0, 1)); } };
    const root = { traverse(fn) { fn({ isSkinnedMesh: true, skeleton }); },
        updateMatrixWorld() { bone.matrixWorld = matrix(armature.position.x + bone.position.x); } };
    const restPose = captureActionFbxRestPose(root, [bone], armature);
    assert.equal(bone.position.x, 4, 'the editor pose must be restored');
    assert.equal(bone.quaternion.z, Math.SQRT1_2);
    assert.equal(restPose.bones.get(bone).position[0], 1);
    assert.deepEqual(restPose.bones.get(bone).rotation, [0, 0, 0]);
    assert.equal(restPose.bones.get(bone).matrix[12], 6);
    const options = { bones: [bone], armatureObject: armature, armatureName: 'Rig', restPose,
        duration: 1, fps: 1, sampleAtTime(time) { bone.position.x = 4 + time; } };
    const ascii = buildActionFbxAscii(options);
    assert.match(ascii, /Model::Root", "LimbNode" \{[\s\S]*?P: "Lcl Translation", "Lcl Translation", "", "A",1,0,0/);
    assert.match(ascii, /Model::Root", "LimbNode" \{[\s\S]*?P: "Lcl Rotation", "Lcl Rotation", "", "A",0,0,0/);
    assert.match(ascii, /KeyValueFloat: \*2 \{\n\t\t\ta: 4,5/);
    assert.match(ascii, /Pose: \d+, "Pose::Rig", "BindPose"/);
    assert.match(ascii, /NbPoseNodes: 2/);
    assert.match(ascii, /Matrix: \*16 \{\n\t\t\ta: 1,0,0,0,0,1,0,0,0,0,1,0,6,0,0,1/);
    const binary = exportActionFbx(options);
    const loaderSource = fs.readFileSync(path.join(__dirname, '../engine/addons/loaders/FBXLoader.js'), 'utf8');
    const section = (start, end) => loaderSource.slice(loaderSource.indexOf(start), loaderSource.indexOf(end));
    const parserSource = [section('class BinaryParser {', 'class BinaryReader {'),
        section('class BinaryReader {', 'class FBXTree {'),
        section('class FBXTree {', '// ************** UTILITY FUNCTIONS')].join('\n');
    const BinaryParser = vm.runInNewContext(`${parserSource}\nBinaryParser`, { TextDecoder });
    const tree = new BinaryParser().parse(binary.buffer);
    const rootModel = Object.values(tree.Objects.Model).find((model) => model.attrName === 'Root');
    assert.equal(rootModel.Lcl_Translation.value[0], 1);
    const bindPose = Object.values(tree.Objects.Pose)[0];
    assert.equal(bindPose.attrType, 'BindPose');
    assert.equal(bindPose.NbPoseNodes, 2);
    assert.equal(bindPose.PoseNode[1].Matrix.a[12], 6);
});

test('FBX rotation keys use the Blender/FBX XYZ convention and stay continuous at the Euler pole', async () => {
    const { buildActionFbxAscii } = await loadEsmModuleFromRepo('engine/editor/animation/ActionFbxExport.js');
    // FBX RotationOrder 0 uses Rz * Ry * Rx, matching Blender's Euler XYZ.
    const fromFbxEuler = (x, y, z) => {
        const [a, b, c] = [x, y, z].map((degrees) => degrees * Math.PI / 360);
        return { x: Math.sin(a) * Math.cos(b) * Math.cos(c) - Math.cos(a) * Math.sin(b) * Math.sin(c),
            y: Math.cos(a) * Math.sin(b) * Math.cos(c) + Math.sin(a) * Math.cos(b) * Math.sin(c),
            z: Math.cos(a) * Math.cos(b) * Math.sin(c) - Math.sin(a) * Math.sin(b) * Math.cos(c),
            w: Math.cos(a) * Math.cos(b) * Math.cos(c) + Math.sin(a) * Math.sin(b) * Math.sin(c) };
    };
    const bone = { isBone: true, name: 'Bone', position: { x: 0, y: 0, z: 0 },
        quaternion: fromFbxEuler(0, 0, 0), scale: { x: 1, y: 1, z: 1 } };
    const source = [[30, 89, 20], [30, 90, 20], [30, 91, 20]];
    const ascii = buildActionFbxAscii({ bones: [bone], duration: 2, fps: 1,
        sampleAtTime(time) { bone.quaternion = fromFbxEuler(...source[Math.round(time)]); } });
    const curveBlocks = [...ascii.matchAll(/AnimationCurve: \d+, "AnimCurve::", "" \{([\s\S]*?)\n\t\}/g)]
        .map((match) => {
            const read = (field) => match[1].match(new RegExp(`${field}: \\*\\d+ \\{\\n\\t\\t\\ta: ([^\\n]+)`))?.[1]
                .split(',').map(Number);
            return { times: read('KeyTime'), values: read('KeyValueFloat') };
        });
    const sampleCurve = (curve, tick) => {
        if (tick <= curve.times[0]) return curve.values[0];
        for (let index = 1; index < curve.times.length; index++) {
            if (tick <= curve.times[index]) {
                const alpha = (tick - curve.times[index - 1]) / (curve.times[index] - curve.times[index - 1]);
                return curve.values[index - 1] + (curve.values[index] - curve.values[index - 1]) * alpha;
            }
        }
        return curve.values.at(-1);
    };
    const rotations = source.map((_, index) =>
        [3, 4, 5].map((axis) => sampleCurve(curveBlocks[axis], index * 46186158000)));
    rotations.forEach((angles, index) => {
        const actual = fromFbxEuler(...angles);
        const expected = fromFbxEuler(...source[index]);
        const dot = actual.x * expected.x + actual.y * expected.y + actual.z * expected.z + actual.w * expected.w;
        assert.ok(Math.abs(dot) > 0.99999, `rotation key ${index} must match the sampled pose`);
    });
    for (let index = 1; index < rotations.length; index++) {
        assert.ok(rotations[index].every((value, axis) => Math.abs(value - rotations[index - 1][axis]) < 181));
    }
    // A multi-axis rest rotation from a Blender-exported rig that EDGE imported.
    const importedFbxRotation = [22.5529072714, 25.0731634053, -125.0665147222];
    bone.quaternion = fromFbxEuler(...importedFbxRotation);
    const restAscii = buildActionFbxAscii({ bones: [bone], duration: 0, sampleAtTime() {} });
    const exportedRotation = restAscii.match(/Model::Bone", "LimbNode" \{[\s\S]*?P: "Lcl Rotation", "Lcl Rotation", "", "A",([^\n]+)/)?.[1]
        .split(',').map(Number);
    assert.ok(exportedRotation);
    exportedRotation.forEach((angle, axis) => {
        assert.ok(Math.abs(angle - importedFbxRotation[axis]) < 1e-7);
    });
});
