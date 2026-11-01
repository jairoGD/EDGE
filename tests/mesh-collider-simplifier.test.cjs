const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function makeConcaveGrid(size) {
    const vertices = new Float32Array((size + 1) * (size + 1) * 3);
    const indices = new Uint32Array(size * size * 6);
    for (let z = 0; z <= size; z++) {
        for (let x = 0; x <= size; x++) {
            const offset = (z * (size + 1) + x) * 3;
            vertices[offset] = x;
            vertices[offset + 1] = x > size * 0.35 && x < size * 0.65
                && z > size * 0.35 && z < size * 0.65 ? -2 : 0;
            vertices[offset + 2] = z;
        }
    }
    for (let z = 0; z < size; z++) {
        for (let x = 0; x < size; x++) {
            const offset = (z * size + x) * 6;
            const vertex = z * (size + 1) + x;
            indices.set([
                vertex, vertex + 1, vertex + size + 1,
                vertex + 1, vertex + size + 2, vertex + size + 1
            ], offset);
        }
    }
    return { vertices, indices };
}

test('concave mesh collider reduction lowers triangle count while keeping a large recess', async () => {
    const { simplifyMeshCollider } = await loadEsmModuleFromRepo('engine/core/physics/MeshColliderSimplifier.js');
    const source = makeConcaveGrid(24);
    const result = simplifyMeshCollider(source.vertices, source.indices, 65);
    assert.ok(result.indices.length < source.indices.length * 0.6);
    assert.ok(result.indices.length >= 3);
    assert.ok(Math.min(...result.vertices.filter((_, index) => index % 3 === 1)) < -1);
    for (const index of result.indices) assert.ok(index < result.vertices.length / 3);
    assert.equal(result.indices.length % 3, 0);
});

test('zero mesh collider reduction leaves the original triangles untouched', async () => {
    const { simplifyMeshCollider } = await loadEsmModuleFromRepo('engine/core/physics/MeshColliderSimplifier.js');
    const source = makeConcaveGrid(8);
    const result = simplifyMeshCollider(source.vertices, source.indices, 0);
    assert.equal(result.vertices, source.vertices);
    assert.equal(result.indices, source.indices);
});

test('physics inspector exposes mesh reduction only for concave mesh bounds', async () => {
    const { createPhysicsInspectorController } = await loadEsmModuleFromRepo(
        'engine/editor/inspector/PhysicsInspectorController.js'
    );
    const ui = {
        row: (label, control) => `${label}: ${control}`,
        input: (id, value) => `<input id="${id}" value="${value}">`,
        select: (id) => `<select id="${id}"></select>`,
        header: (label) => label,
        checkbox: (id) => `<input id="${id}">`
    };
    const controller = createPhysicsInspectorController({
        windowRef: {},
        createInspectorSection: (_title, content) => content,
        getEditorUI: () => ui
    });
    const object = { type: 'GameObject', physicsType: 'STATIC', colliderType: 'MESH', meshColliderReduction: 40 };
    const meshHtml = controller.buildPhysicsInspectorContent(object);
    assert.match(meshHtml, /id="inspector-mesh-collider-reduction" value="40"/);
    object.colliderType = 'BOX';
    assert.doesNotMatch(controller.buildPhysicsInspectorContent(object), /inspector-mesh-collider-reduction/);
});
