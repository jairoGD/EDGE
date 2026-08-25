const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function createNode(properties = {}) {
    const node = {
        name: '',
        userData: {},
        children: [],
        parent: null,
        matrixWorld: { decompose() {} },
        traverse(callback) {
            callback(this);
            this.children.forEach((child) => child.traverse(callback));
        },
        updateWorldMatrix() {},
        ...properties
    };
    node.add = (child) => {
        child.parent = node;
        node.children.push(child);
    };
    return node;
}

function createFakeThree() {
    class Color {
        constructor(value = 0xffffff) { this.value = value; }
        copy(source) { this.value = source.value; return this; }
    }
    class MeshStandardMaterial {
        constructor() {
            this.color = new Color();
            this.emissive = new Color(0);
        }
    }
    class Group {
        constructor() { this.children = []; this.name = ''; }
        add(child) { this.children.push(child); }
    }
    class Mesh {
        constructor(geometry, material) {
            this.geometry = geometry;
            this.material = material;
            this.position = {};
            this.quaternion = {};
            this.scale = {};
            this.matrix = { copy() {} };
            this.userData = {};
        }
    }
    class Matrix4 {
        multiplyMatrices() { return this; }
        decompose() {}
    }
    return {
        Color,
        Group,
        Mesh,
        Matrix4,
        MeshStandardMaterial,
        FrontSide: 0,
        DoubleSide: 2
    };
}

test('geometry export recursively finds model meshes under a selected Empty', async () => {
    const { collectExportableGeometryEntries, getGeometryExportRootObjects } = await loadEsmModuleFromRepo(
        'engine/editor/objects/GeometryExportController.js'
    );

    const empty = { uuid: 'empty', name: 'Empty', parent: null, children: [] };
    const model = { uuid: 'model', name: 'Model', parent: empty, children: [] };
    empty.children.push(model);
    empty.mesh = createNode({ userData: { gameObject: empty } });
    model.mesh = createNode({ userData: { gameObject: model } });
    const geometryNode = createNode({
        name: 'Building',
        isMesh: true,
        geometry: { attributes: {} },
        material: { name: 'Concrete' },
        userData: { gameObject: model }
    });
    const helperNode = createNode({
        name: 'SelectionHelper',
        isMesh: true,
        geometry: {},
        material: {},
        userData: { gameObject: model, isHelper: true }
    });
    model.mesh.add(geometryNode);
    model.mesh.add(helperNode);
    empty.mesh.add(model.mesh);

    assert.deepEqual(getGeometryExportRootObjects([empty, model]), [empty]);
    const entries = collectExportableGeometryEntries([empty, model]);
    assert.equal(entries.length, 1);
    assert.equal(entries[0].node, geometryNode);
});

test('geometry export uses the engine explorer and saves one GLB with portable material names', async () => {
    const { exportGameObjectGeometry, resolveGeometryExportPath } = await loadEsmModuleFromRepo(
        'engine/editor/objects/GeometryExportController.js'
    );
    const THREE = createFakeThree();
    const object = { uuid: 'block', name: 'Blockout Building', parent: null, children: [] };
    object.mesh = createNode({ userData: { gameObject: object } });
    object.mesh.add(createNode({
        name: 'Wall',
        isMesh: true,
        geometry: { attributes: {} },
        material: { name: 'Concrete', color: new THREE.Color(0x808080) },
        userData: { gameObject: object }
    }));

    let exportedGroup = null;
    let pickerTitle = '';
    let pickerOptions = null;
    let savedUrl = '';
    class GLTFExporter {
        async parseAsync(group) {
            exportedGroup = group;
            return new ArrayBuffer(8);
        }
    }

    const result = await exportGameObjectGeometry({
        THREE,
        objects: [object],
        windowRef: {
            projectRoot: 'C:/Project',
            showPicker(title, _startPath, callback, _extensions, options) {
                pickerTitle = title;
                pickerOptions = options;
                callback({ path: 'D:/Exports', fileName: 'Graybox' });
            }
        },
        loadExporter: async () => ({ GLTFExporter }),
        fetch: async (url) => { savedUrl = url; return { ok: true, status: 200 }; }
    });

    assert.equal(result.exported, true);
    assert.equal(result.meshCount, 1);
    assert.equal(result.fileName, 'Graybox.glb');
    assert.equal(result.filePath, 'D:/Exports/Graybox.glb');
    assert.equal(pickerTitle, 'Export Geometry (.glb)');
    assert.equal(pickerOptions.confirmLabel, 'Export');
    assert.match(savedUrl, /^\/api\/save_binary\?path=/);
    assert.equal(exportedGroup.children[0].material.name, 'Concrete');
    assert.equal(
        resolveGeometryExportPath({ path: 'D:/Exports/Old.glb', fileName: 'Replacement.glb' }),
        'D:/Exports/Replacement.glb'
    );
});
