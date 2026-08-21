const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

async function loadObjectAPIForMeshTest() {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/api/ObjectAPI.js'), 'utf8');
    const sourceWithoutImports = source.replace(/^import[\s\S]*?;\s*/gm, '');
    const stubs = `
class Vector3 {
    constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; }
    applyMatrix4() { return this; }
    applyMatrix3() { return this; }
    normalize() { return this; }
}
class Matrix3 { getNormalMatrix() { return this; } }
const THREE = { Vector3, Matrix3, BackSide: 1, DoubleSide: 2 };
class SceneQueryService { constructor() {} }
class TransformOpsService { constructor() {} }
class BoneObject {}
`;
    return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(`${stubs}\n${sourceWithoutImports}`)}`);
}

function createAttribute(values, itemSize) {
    const count = values.length / itemSize;
    return {
        array: values,
        itemSize,
        count,
        normalized: false,
        getX(index) { return values[(index * itemSize)] ?? 0; },
        getY(index) { return values[(index * itemSize) + 1] ?? 0; },
        getZ(index) { return values[(index * itemSize) + 2] ?? 0; },
        getW(index) { return values[(index * itemSize) + 3] ?? 0; }
    };
}

function createMutableVector3(x, y, z) {
    return {
        x,
        y,
        z,
        set(nextX, nextY, nextZ) {
            this.x = nextX;
            this.y = nextY;
            this.z = nextZ;
            return this;
        }
    };
}

function createMeshFixture() {
    const position = createAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3);
    const normal = createAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3);
    const uv = createAttribute([0, 0, 1, 0, 0, 1], 2);
    const color = createAttribute([1, 0, 0, 1, 0, 1, 0, 1, 0, 0, 1, 1], 4);
    const index = createAttribute([0, 1, 2], 1);
    const geometry = {
        attributes: { position, normal, uv, color },
        index,
        groups: [{ start: 0, count: 3, materialIndex: 0 }],
        morphAttributes: {},
        boundingBox: { min: { x: 0, y: 0, z: 0 }, max: { x: 1, y: 1, z: 0 } },
        boundingSphere: { center: { x: 0.5, y: 0.5, z: 0 }, radius: 0.71 },
        getAttribute(name) { return this.attributes[name] || null; }
    };
    const mesh = {
        isMesh: true,
        isSkinnedMesh: false,
        name: 'skirt',
        uuid: 'mesh-skirt',
        visible: true,
        castShadow: true,
        receiveShadow: false,
        frustumCulled: true,
        renderOrder: 2,
        position: createMutableVector3(0, 0, 0),
        rotation: createMutableVector3(0, 0, 0),
        scale: createMutableVector3(1, 1, 1),
        userData: { __edgeSourceMeshName: 'skirt' },
        geometry,
        material: {
            name: 'Cloth',
            uuid: 'material-cloth',
            type: 'MeshStandardMaterial',
            visible: true,
            transparent: false,
            opacity: 1,
            side: 0,
            wireframe: false,
            map: { name: 'skirt.png' }
        },
        updateWorldMatrix() {},
        matrixWorld: {}
    };
    const root = {
        isObject3D: true,
        name: 'Hero',
        visible: true,
        userData: {},
        children: [mesh],
        traverse(callback) {
            callback(this);
            this.children.forEach(callback);
        }
    };
    mesh.parent = root;
    const gameObject = { name: 'Hero', mesh: root, enabled: true, children: [] };
    mesh.userData.gameObject = gameObject;
    return { gameObject, root, mesh };
}

test('Mesh API exposes inspection and isolated vertex editing contracts', async () => {
    const [objectApiSource, logicApiSource, sceneObjectSource, engineSource, javascriptStub, pythonStub, docsSource] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/core/api/ObjectAPI.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/api/LogicAPI.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/SceneObject.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/scripting/api-gameobject.md'), 'utf8')
    ]);

    ['getMeshes', 'getMesh', 'getMeshNames', 'hasMesh', 'getMeshView', 'getMeshVertices', 'getMeshVertex', 'getMeshIndices', 'getMeshPolygon', 'setMeshVertex', 'setMeshVertices'].forEach((methodName) => {
        assert.match(objectApiSource, new RegExp(`^\\s{4}${methodName}\\(`, 'm'));
        assert.match(sceneObjectSource, new RegExp(`^\\s{4}${methodName}\\(`, 'm'));
    });
    ['getMeshes', 'getMesh', 'getMeshNames', 'hasMesh', 'getMeshView', 'getMeshVertices', 'getMeshVertex', 'getMeshIndices', 'getMeshPolygon'].forEach((methodName) => {
        assert.match(logicApiSource, new RegExp(`^\\s{4}${methodName}\\(`, 'm'));
    });

    assert.match(objectApiSource, /node\.geometry = node\.geometry\.clone\(\)/);
    assert.match(objectApiSource, /worldToLocal/);
    assert.match(objectApiSource, /__edgeRuntimeMeshVisible/);
    assert.match(objectApiSource, /setMaterial\(materialRef\)/);
    assert.match(objectApiSource, /setGameObjectMeshMaterialRuntime/);
    assert.doesNotMatch(objectApiSource, /^\s{4}setMeshVisible\(/m);
    assert.doesNotMatch(sceneObjectSource, /^\s{4}setMeshVisible\(/m);
    assert.doesNotMatch(sceneObjectSource, /^\s{4}setMaterial\(/m);
    assert.match(engineSource, /node\.userData\?\.__edgeRuntimeMeshVisible !== false/);
    assert.match(engineSource, /^\s{4}async setGameObjectMeshMaterialRuntime\(/m);
    assert.match(engineSource, /mesh\.material = mesh\.material\.map\(\(\) => material\)/);
    assert.match(javascriptStub, /interface EdgeMeshInfo/);
    assert.match(javascriptStub, /interface EdgeMeshView/);
    assert.match(javascriptStub, /setMaterial\(materialRef: string\): Promise<boolean>/);
    assert.match(javascriptStub, /visible: boolean/);
    assert.match(javascriptStub, /readonly visibleInHierarchy: boolean/);
    assert.match(javascriptStub, /readonly meshes: EdgeMeshCollection/);
    assert.match(javascriptStub, /type EdgeMeshSpace = 'local' \| 'world'/);
    assert.match(javascriptStub, /exact `name` or `uuid` returned by `getMeshes\(\)`/);
    assert.match(pythonStub, /class EdgeMeshInfo\(TypedDict\):/);
    assert.match(pythonStub, /class EdgeMeshView\(Protocol\):/);
    assert.match(pythonStub, /def setMaterial\(self, materialRef: str\) -> Any:/);
    assert.match(pythonStub, /@visible\.setter/);
    assert.match(pythonStub, /def visibleInHierarchy\(self\) -> bool/);
    assert.match(pythonStub, /meshes: Optional\[EdgeMeshCollection\]/);
    assert.match(pythonStub, /EdgeMeshSpace = Literal\["local", "world"\]/);
    assert.match(pythonStub, /exact EdgeMeshInfo name or uuid returned by getMeshes\(\)\/getMeshNames\(\)/);
    assert.match(docsSource, /hero\.getMeshes\(\)/);
    assert.match(docsSource, /hero\.setMeshVertex\('Body', 0/);
    assert.match(docsSource, /body\.visible = false/);
    assert.match(docsSource, /hero\.mesh\["skirt"\]\.visible/);
    assert.match(docsSource, /self\.meshes\["meshName"\]\.setMaterial\(materialPath\)/);
    assert.match(docsSource, /body\.setMaterial\("player_body\.mat"\)/);
});

test('Mesh views expose live readable and writable properties by name and index', async () => {
    const { ObjectAPI } = await loadObjectAPIForMeshTest();
    let materialAssignment = null;
    const objectAPI = new ObjectAPI({
        setGameObjectMeshMaterialRuntime(target, mesh, materialRef) {
            materialAssignment = { target, mesh, materialRef };
            return Promise.resolve(true);
        }
    });
    const { gameObject, root, mesh } = createMeshFixture();

    assert.equal(objectAPI.refreshMeshAccessors(gameObject), true);
    const collection = objectAPI.getMeshCollection(gameObject);
    const byName = collection['skirt'];
    const byIndex = collection[0];

    assert.equal(root['skirt'], byName);
    assert.equal(byIndex, byName);
    assert.equal(byName.visible, true);
    assert.equal(byName.visibleInHierarchy, true);
    assert.equal(byName.vertexCount, 3);
    assert.equal(byName.numPolygons, 1);
    assert.equal(byName.numMaterials, 1);
    assert.equal(byName.hasNormals, true);
    assert.equal(byName.hasVertexColors, true);
    assert.equal(byName.getMaterialName(0), 'Cloth');
    assert.equal(byName.getTextureName(0), 'skirt.png');
    assert.equal(byName.materials[0].sideName, 'front');
    assert.equal(byName.materials[0].depthWrite, true);
    assert.equal(collection.has('skirt'), true);

    byName.visible = false;
    assert.equal(byName.visible, false);
    assert.equal(objectAPI.getMesh(gameObject, 'skirt').visible, false);

    byName.castShadow = false;
    byName.receiveShadow = true;
    byName.frustumCulled = false;
    byName.renderOrder = 7;
    byName.position = { x: 1, y: 2, z: 3 };
    byName.rotation.y = 0.5;
    byName.scale = { x: 2, y: 2, z: 2 };
    assert.equal(byName.castShadow, false);
    assert.equal(byName.receiveShadow, true);
    assert.equal(byName.frustumCulled, false);
    assert.equal(byName.renderOrder, 7);
    assert.deepEqual({ x: byName.position.x, y: byName.position.y, z: byName.position.z }, { x: 1, y: 2, z: 3 });
    assert.equal(byName.rotation.y, 0.5);
    assert.deepEqual({ x: byName.scale.x, y: byName.scale.y, z: byName.scale.z }, { x: 2, y: 2, z: 2 });

    assert.equal(await byName.setMaterial('silk.mat'), true);
    assert.deepEqual(materialAssignment, {
        target: gameObject,
        mesh,
        materialRef: 'silk.mat'
    });

    root.visible = false;
    byName.visible = true;
    assert.equal(byName.visible, true);
    assert.equal(byName.visibleInHierarchy, false);
});

test('Mesh vertex and polygon readers expose render attributes safely', async () => {
    const { ObjectAPI } = await loadObjectAPIForMeshTest();
    const objectAPI = new ObjectAPI({});
    const { gameObject } = createMeshFixture();
    const mesh = objectAPI.getMeshView(gameObject, 'skirt');

    assert.deepEqual(mesh.getVertex(1), {
        index: 1,
        position: { x: 1, y: 0, z: 0 },
        normal: { x: 0, y: 0, z: 1 },
        tangent: null,
        uv: { x: 1, y: 0 },
        uv2: null,
        color: { r: 0, g: 1, b: 0, a: 1 },
        skinIndex: null,
        skinWeight: null
    });
    assert.deepEqual(mesh.getPolygon(0), {
        index: 0,
        vertexIndices: [0, 1, 2],
        materialIndex: 0,
        materialName: 'Cloth',
        visible: true
    });
    assert.equal(mesh.getVertex(20), null);
    assert.equal(mesh.getPolygon(20), null);
});
