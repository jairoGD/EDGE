const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('MeshDepth compiles a per-fragment normalized depth for Color Ramp', async () => {
    const registry = await loadEsmModuleFromRepo('engine/shared/MaterialShaderNodeRegistry.js');
    const graphModule = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const depth = registry.createMaterialShaderNodeFromDefinition('meshDepth', { id: 'depth' });
    const ramp = registry.createMaterialShaderNodeFromDefinition('colorRamp', { id: 'ramp' });
    assert.equal(depth.title, 'MeshDepth');
    assert.deepEqual(depth.outputs, ['Depth', 'Distance']);

    const graph = {
        version: 1,
        nodes: [
            { id: graphModule.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...graphModule.MATERIAL_OUTPUT_INPUTS] },
            depth,
            ramp
        ],
        links: [
            { from: 'depth', fromSocket: 'Depth', to: 'ramp', toSocket: 'Factor' },
            { from: 'ramp', fromSocket: 'Color', to: graphModule.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = graphModule.compileMaterialShaderGraph(graph);
    const program = graphModule.compileMaterialShaderGraphGpuProgram(compiled);
    assert.equal(program.supported, true);
    assert.equal(program.helpers.includes('geometryData'), true);
    assert.match(program.expressions.baseColor.code, /vShaderGraphViewPosition\.z/);
    assert.match(program.expressions.baseColor.code, /u_depth_start/);
    assert.match(program.expressions.baseColor.code, /u_depth_end/);
    assert.equal(program.uniforms.find((uniform) => uniform.key === 'end')?.value, 10);

    const material = {
        uuid: 'mesh-depth-test',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: { setRGB() {} },
        emissive: { setRGB() {} },
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false
    };
    const shader = {
        uniforms: {},
        vertexShader: 'void main() {\n#include <beginnormal_vertex>\n#include <begin_vertex>\n}',
        fragmentShader: 'void main() {\nvec4 diffuseColor = vec4( diffuse, opacity );\nvec3 totalEmissiveRadiance = emissive;\n#include <opaque_fragment>\n}'
    };
    graphModule.applyMaterialShaderGraphToMaterial(material);
    material.onBeforeCompile(shader, {});
    assert.match(shader.fragmentShader, /vShaderGraphViewPosition\.z/);
    assert.equal(shader.uniforms.u_depth_start.value, 0);
    assert.equal(shader.uniforms.u_depth_end.value, 10);
});

test('MeshDepth normalized output drives Mix Color and raw Distance remains available', async () => {
    const registry = await loadEsmModuleFromRepo('engine/shared/MaterialShaderNodeRegistry.js');
    const graphModule = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: graphModule.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...graphModule.MATERIAL_OUTPUT_INPUTS] },
            registry.createMaterialShaderNodeFromDefinition('meshDepth', { id: 'depth' }),
            registry.createMaterialShaderNodeFromDefinition('mixColor', { id: 'mix' })
        ],
        links: [
            { from: 'depth', fromSocket: 'Depth', to: 'mix', toSocket: 'Factor' },
            { from: 'mix', fromSocket: 'Color', to: graphModule.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const program = graphModule.compileMaterialShaderGraphGpuProgram(graphModule.compileMaterialShaderGraph(graph));
    assert.equal(program.supported, true);
    assert.match(program.expressions.baseColor.code, /vShaderGraphViewPosition\.z/);
    assert.match(program.expressions.baseColor.code, /u_depth_start/);

    graph.links[0].fromSocket = 'Distance';
    const rawProgram = graphModule.compileMaterialShaderGraphGpuProgram(graphModule.compileMaterialShaderGraph(graph));
    assert.equal(rawProgram.supported, true);
    assert.match(rawProgram.expressions.baseColor.code, /vShaderGraphViewPosition\.z/);
    assert.equal(rawProgram.uniforms.some((uniform) => uniform.nodeId === 'depth' && (uniform.key === 'start' || uniform.key === 'end')), false);
});

test('MeshDepth object bounds follow camera rotation and ignore absolute distance', async () => {
    const { getMeshDepthViewBounds } = await loadEsmModuleFromRepo('engine/shared/MaterialShaderMeshDepth.js');
    const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const object = {
        matrixWorld: { elements: [...identity] },
        geometry: { boundingBox: { min: { x: -2, y: -1, z: -1 }, max: { x: 2, y: 1, z: 1 } } }
    };
    object.matrixWorld.elements[12] = -5;
    object.matrixWorld.elements[14] = -10;
    const camera = { matrixWorldInverse: { elements: [...identity] } };

    assert.deepEqual(getMeshDepthViewBounds(object, camera), { near: 9, far: 11 });
    // The rotated camera looks along world X. The X size now controls depth.
    camera.matrixWorldInverse.elements[0] = 0;
    camera.matrixWorldInverse.elements[2] = 1;
    camera.matrixWorldInverse.elements[8] = -1;
    camera.matrixWorldInverse.elements[10] = 0;
    const rotated = getMeshDepthViewBounds(object, camera);
    assert.deepEqual(rotated, { near: 3, far: 7 });

    object.matrixWorld.elements[12] -= 20;
    const translated = getMeshDepthViewBounds(object, camera);
    assert.deepEqual(translated, { near: 23, far: 27 });
    const nearFactor = (bounds) => 1 - (bounds.near - bounds.near) / (bounds.far - bounds.near);
    const farFactor = (bounds) => 1 - (bounds.far - bounds.near) / (bounds.far - bounds.near);
    assert.deepEqual([nearFactor(rotated), farFactor(rotated)], [nearFactor(translated), farFactor(translated)]);
    assert.deepEqual([nearFactor(rotated), farFactor(rotated)], [1, 0]);
});

test('MeshDepth object mode compiles per-object uniforms and updates them for each draw', async () => {
    const registry = await loadEsmModuleFromRepo('engine/shared/MaterialShaderNodeRegistry.js');
    const graphModule = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const depth = registry.createMaterialShaderNodeFromDefinition('meshDepth', { id: 'depth' });
    assert.equal(depth.normalizeByObject, false);
    depth.normalizeByObject = true;
    const graph = {
        version: 1,
        nodes: [
            { id: graphModule.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...graphModule.MATERIAL_OUTPUT_INPUTS] },
            depth
        ],
        links: [{ from: 'depth', fromSocket: 'Depth', to: graphModule.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }]
    };
    const compiled = graphModule.compileMaterialShaderGraph(graph);
    const program = graphModule.compileMaterialShaderGraphGpuProgram(compiled);
    assert.equal(program.supported, true);
    assert.match(program.expressions.baseColor.code, /1\.0 - clamp/);
    assert.match(program.expressions.baseColor.code, /u_depth_object_near/);
    assert.match(program.expressions.baseColor.code, /u_depth_object_far/);
    assert.equal(program.uniforms.some((uniform) => uniform.nodeId === 'depth' && uniform.key === 'start'), false);

    const material = {
        uuid: 'mesh-depth-object-mode', type: 'MeshStandardMaterial', isMeshStandardMaterial: true,
        userData: { shaderGraph: graph }, color: { setRGB() {} }, emissive: { setRGB() {} },
        roughness: 1, metalness: 0, opacity: 1, transparent: false
    };
    const shader = {
        uniforms: {},
        vertexShader: 'void main() {\n#include <beginnormal_vertex>\n#include <begin_vertex>\n}',
        fragmentShader: 'void main() {\nvec4 diffuseColor = vec4( diffuse, opacity );\nvec3 totalEmissiveRadiance = emissive;\n#include <opaque_fragment>\n}'
    };
    graphModule.applyMaterialShaderGraphToMaterial(material);
    material.onBeforeCompile(shader, {});
    const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    const object = {
        matrixWorld: { elements: [...identity] },
        geometry: { boundingBox: { min: { x: -1, y: -1, z: -1 }, max: { x: 1, y: 1, z: 1 } } }
    };
    object.matrixWorld.elements[14] = -5;
    const camera = { matrixWorldInverse: { elements: [...identity] } };
    assert.equal(graphModule.updateMaterialShaderGraphMeshDepthUniforms(material, object, camera), true);
    assert.equal(shader.uniforms.u_depth_object_near.value, 4);
    assert.equal(shader.uniforms.u_depth_object_far.value, 6);
    object.matrixWorld.elements[14] = -15;
    graphModule.updateMaterialShaderGraphMeshDepthUniforms(material, object, camera);
    assert.equal(shader.uniforms.u_depth_object_near.value, 14);
    assert.equal(shader.uniforms.u_depth_object_far.value, 16);
});

test('selecting a Color Ramp stop leaves MeshDepth output intact and moving it patches uniforms', async () => {
    const registry = await loadEsmModuleFromRepo('engine/shared/MaterialShaderNodeRegistry.js');
    const graphModule = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const depth = registry.createMaterialShaderNodeFromDefinition('meshDepth', { id: 'depth' });
    depth.normalizeByObject = true;
    const ramp = registry.createMaterialShaderNodeFromDefinition('colorRamp', { id: 'ramp' });
    ramp.colorRamp.stops[0].color = '#311a10';
    ramp.colorRamp.stops[1].color = '#ef9b78';
    const graph = {
        version: 1,
        nodes: [
            { id: graphModule.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...graphModule.MATERIAL_OUTPUT_INPUTS] },
            depth,
            ramp
        ],
        links: [
            { from: 'depth', fromSocket: 'Depth', to: 'ramp', toSocket: 'Factor' },
            { from: 'ramp', fromSocket: 'Color', to: graphModule.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const material = {
        uuid: 'mesh-depth-ramp-click', type: 'MeshStandardMaterial', isMeshStandardMaterial: true,
        userData: { shaderGraph: graph }, color: { setRGB() {} }, emissive: { setRGB() {} },
        roughness: 1, metalness: 0, opacity: 1, transparent: false
    };
    const runtime = new graphModule.MaterialGraphRuntime(material);
    runtime.apply();
    const shader = {
        uniforms: {},
        vertexShader: 'void main() {\n#include <beginnormal_vertex>\n#include <begin_vertex>\n}',
        fragmentShader: 'void main() {\nvec4 diffuseColor = vec4( diffuse, opacity );\nvec3 totalEmissiveRadiance = emissive;\n#include <opaque_fragment>\n}'
    };
    material.onBeforeCompile(shader, {});
    const originalSignature = material.userData._shaderGraphGpuBackend.signature;
    const selectedGraph = JSON.parse(JSON.stringify(graph));
    selectedGraph.nodes[2].colorRamp.selectedIndex = 1;
    selectedGraph.nodes[2].colorRamp.selectedStopId = selectedGraph.nodes[2].colorRamp.stops[1].id;
    const selectionFlags = runtime.setGraph(selectedGraph);
    assert.equal(selectionFlags.topologyDirty, false);
    assert.equal(selectionFlags.uniformDirty, false);
    assert.equal(runtime.apply(), false);
    assert.equal(material.userData._shaderGraphGpuBackend.signature, originalSignature);

    const movedGraph = JSON.parse(JSON.stringify(selectedGraph));
    movedGraph.nodes[2].colorRamp.stops[1].position = 0.7;
    const movedFlags = runtime.setGraph(movedGraph);
    assert.equal(movedFlags.topologyDirty, false);
    assert.equal(movedFlags.uniformDirty, true);
    runtime.apply();
    assert.equal(material.userData._shaderGraphGpuBackend.signature, originalSignature);
    assert.equal(shader.uniforms.u_ramp_stop1_position.value, 0.7);
    assert.match(shader.fragmentShader, /u_depth_object_near/);
});
