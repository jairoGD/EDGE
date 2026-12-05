const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModulesFromRepo } = require('./helpers/load-esm-module.cjs');

test('shader graph uploads runtime data on every draw of a stable material program', async () => {
    const source = await fs.readFile(path.resolve(__dirname, '../engine/core/Engine.js'), 'utf8');
    const start = source.indexOf('    _ensureShaderGraphObjectInfoRenderBinding(node) {');
    const end = source.indexOf('    _assignLayerSpriteFrameUniformBuffer(', start);
    assert.ok(start >= 0 && end > start);
    const method = source.slice(start, end);
    const updates = [];
    const mappingUpdates = [];
    const names = [
        'prepareShaderGraphOutline',
        'updateMaterialShaderGraphTimeUniforms',
        'updateMaterialShaderGraphObjectDataUniforms',
        'updateMaterialShaderGraphObjectTransformUniforms',
        'updateMaterialShaderGraphWaterRippleUniforms',
        'updateMaterialShaderGraphVideoTextures',
        'updateMaterialShaderGraphCameraDataUniforms',
        'updateMaterialShaderGraphMeshDepthUniforms',
        'updateMaterialShaderGraphObjectInfoUniforms',
        'updateMaterialShaderGraphVectorTransformUniforms',
        'updateMaterialShaderGraphZDepthUniforms',
        'updateMaterialShaderGraphOpticsUniforms',
        'updateMaterialShaderGraphVariableUniforms',
        'THREE'
    ];
    const stubs = names.map((name) => {
        if (name === 'THREE') return {};
        if (name === 'updateMaterialShaderGraphObjectDataUniforms') {
            return (_material, _node, _camera, _renderer, program) => updates.push(program);
        }
        if (name === 'updateMaterialShaderGraphObjectTransformUniforms') {
            return (_material, _engine, _renderer, program) => mappingUpdates.push(program);
        }
        return () => {};
    });
    const BindingHarness = new Function(...names, `return class BindingHarness { ${method} };`)(...stubs);
    const engine = new BindingHarness();
    engine.time = { elapsedTime: 1, deltaTime: 1 / 60 };
    const node = { userData: {} };
    const material = { userData: { _compiledShaderGraphGpuShader: {} } };
    const renderer = { supportsOnBeforeMaterialDraw: true };
    const program = { getUniforms() { return {}; } };
    engine._ensureShaderGraphObjectInfoRenderBinding(node);
    for (let frame = 0; frame < 3; frame++) {
        engine.time.elapsedTime += 1 / 60;
        node.onBeforeRender(renderer, null, null, null, material, null);
        node.onBeforeMaterialDraw(renderer, null, null, null, material, null, program);
    }
    assert.deepEqual(updates, [program, program, program]);
    assert.deepEqual(mappingUpdates, [program, program, program]);

    updates.length = 0;
    node.onBeforeRender({}, null, null, null, material, null);
    assert.deepEqual(updates, [null], 'standard renderers still update through onBeforeRender');
    assert.equal(mappingUpdates.at(-1), null);
});

test('Object Transform Mapping projects on the chosen plane and tracks the controller bone pose on draw', async () => {
    const THREE = await import(pathToFileURL(path.resolve(__dirname, '../engine/Runtime.js')).href);
    const [shaderGraph, registry] = await loadEsmModulesFromRepo([
        'engine/shared/MaterialShaderGraph.js',
        'engine/shared/MaterialShaderNodeRegistry.js'
    ]);
    const definition = registry.getMaterialShaderNodeDefinition('mapping');
    assert.ok(definition.controls.find((control) => control.key === 'mappingType').options.includes('Object Transform'));
    const mapping = {
        ...registry.createMaterialShaderNodeFromDefinition('mapping', { id: 'mapping' }),
        mappingType: 'Object Transform',
        object: 'controller',
        bone: 'hand',
        projectionPlane: 'XZ'
    };
    const graph = shaderGraph.createDefaultMaterialShaderGraph();
    graph.nodes.push(mapping);
    graph.links.push({ from: mapping.id, fromSocket: 'Vector', to: shaderGraph.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' });
    const compiled = shaderGraph.compileMaterialShaderGraph(graph);
    const program = shaderGraph.compileMaterialShaderGraphGpuProgram(compiled);
    assert.match(program.expressions.baseColor.code, /vShaderGraphWorldPosition.*\.xz, 0\.0.*\+ vec3\( 0\.5, 0\.5, 0\.0 \)/);
    const changedPlane = shaderGraph.patchCompiledMaterialShaderGraphNodeValue(compiled, mapping.id, 'projectionPlane', 'YZ');
    assert.notEqual(changedPlane.topologySignature, compiled.topologySignature);
    assert.match(shaderGraph.compileMaterialShaderGraphGpuProgram(changedPlane).expressions.baseColor.code, /\.yz, 0\.0/);

    const root = new THREE.Group();
    root.position.set(4, 2, -1);
    root.rotation.y = 0.5;
    root.scale.set(2, 1, 3);
    const bone = new THREE.Bone();
    bone.name = mapping.bone;
    root.add(bone);
    const engine = { getGameObjectByUUID: (id) => id === 'controller' ? { mesh: root } : null };
    const material = new THREE.MeshBasicMaterial();
    material.userData.shaderGraph = graph;
    assert.ok(shaderGraph.applyMaterialShaderGraphGpuBackend(material, compiled, { THREE }));
    const uploads = new Map();
    const renderer = { getContext: () => ({}) };
    const handle = { getUniforms: () => ({ setValue: (_gl, name, matrix) => uploads.set(name, matrix) }) };
    const uniform = program.uniforms.find((entry) => entry.shaderGraphSource === 'objectTransformMapping');
    const update = () => {
        shaderGraph.updateMaterialShaderGraphObjectTransformUniforms(material, engine, renderer, handle, THREE);
        return uploads.get(uniform.name);
    };
    const initial = update().clone();
    bone.position.x = 3;
    bone.rotation.z = 0.25;
    bone.scale.z = 1.5;
    const moved = update();
    assert.notDeepEqual(moved.elements, initial.elements);
    const point = new THREE.Vector3(1, 2, 3);
    assert.ok(point.clone().applyMatrix4(bone.matrixWorld).applyMatrix4(moved).distanceTo(point) < 1e-10);
    const liveMapping = material.userData.shaderGraph.nodes.find((node) => node.id === mapping.id);
    liveMapping.bone = 'deleted';
    assert.ok(point.clone().applyMatrix4(root.matrixWorld).applyMatrix4(update()).distanceTo(point) < 1e-10);
    liveMapping.object = 'removed';
    assert.ok(update().elements.every((value) => value === 0));
    liveMapping.object = '';
    assert.ok(update().elements.every((value) => value === 0));

    graph.nodes.push(registry.createMaterialShaderNodeFromDefinition('uvMap', { id: 'uv' }));
    graph.links.push({ from: 'uv', fromSocket: 'UV', to: mapping.id, toSocket: 'Vector' });
    const linked = shaderGraph.compileMaterialShaderGraphGpuProgram(shaderGraph.compileMaterialShaderGraph(graph));
    assert.ok(linked.supported);
    assert.doesNotMatch(linked.expressions.baseColor.code, /vShaderGraphWorldPosition|\.xz/);
    assert.match(linked.expressions.baseColor.code, /\+ vec3\( 0\.5, 0\.5, 0\.0 \)/);
    assert.ok(linked.uniforms.every((entry) => entry.shaderGraphSource !== 'objectTransformMapping'));
});
