const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('Shadow Mask node samples received shadows in lit shader graphs', async () => {
    const registry = await loadEsmModuleFromRepo('engine/shared/MaterialShaderNodeRegistry.js');
    const graphModule = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const definition = registry.getMaterialShaderNodeDefinition('shadowMask');
    assert.equal(definition.category, 'Shader');
    assert.deepEqual(definition.outputs, ['Mask']);

    const graph = {
        version: 1,
        nodes: [
            { id: graphModule.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...graphModule.MATERIAL_OUTPUT_INPUTS] },
            { id: 'surface', type: 'principledBsdf', baseColor: '#ffffff', outputs: ['BSDF'] },
            registry.createMaterialShaderNodeFromDefinition('shadowMask', { id: 'shadow-mask' })
        ],
        links: [
            { from: 'shadow-mask', fromSocket: 'Mask', to: 'surface', toSocket: 'Emission' },
            { from: 'surface', fromSocket: 'BSDF', to: graphModule.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = graphModule.compileMaterialShaderGraph(graph);
    const program = graphModule.compileMaterialShaderGraphGpuProgram(compiled);
    assert.equal(program.supported, true);
    assert.equal(program.usesShadowMask, true);
    assert.match(program.expressions.emissive.code, /1\.0 - getShadowMask\(\)/);

    const material = { type: 'MeshStandardMaterial', isMeshStandardMaterial: true, userData: { shaderGraph: graph } };
    assert.equal(graphModule.applyMaterialShaderGraphGpuBackend(material, compiled), true);
    const shader = {
        uniforms: {},
        vertexShader: 'void main() {\n#include <begin_vertex>\n}',
        fragmentShader: '#include <lights_pars_begin>\n#include <shadowmap_pars_fragment>\nvoid main() {\nvec3 totalEmissiveRadiance = emissive;\n}'
    };
    material.onBeforeCompile(shader, {});
    assert.match(shader.fragmentShader, /#include <shadowmap_pars_fragment>\n#include <shadowmask_pars_fragment>/);
    assert.match(shader.fragmentShader, /vec3 totalEmissiveRadiance = vec3\(/);
});

test('Shadow Mask can feed Material Output directly while retaining shadow uniforms', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'shadow', type: 'shadowMask', outputs: ['Mask'] }
        ],
        links: [{ from: 'shadow', fromSocket: 'Mask', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    assert.equal(compiled.surfaceInfo.mode, 'unlit');
    assert.equal(compiled.materialPatch.renderState.surfaceMode, 'lit');
    assert.equal(program.surfaceMode, 'unlit');
    assert.equal(program.usesShadowMask, true);
    assert.match(program.expressions.baseColor.code, /getShadowMask\(\)/);
});
