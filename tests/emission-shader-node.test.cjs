const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('Emission shader node compiles strength into emissive output and preserves an opaque surface', async () => {
    const registry = await loadEsmModuleFromRepo('engine/shared/MaterialShaderNodeRegistry.js');
    const graphModule = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const node = registry.createMaterialShaderNodeFromDefinition('emission', { id: 'emission-test' });
    assert.deepEqual(node.inputs, ['Color', 'Strength']);
    assert.deepEqual(node.outputs, ['Shader']);
    node.color = '#0044ff';
    node.strength = 5;
    const graph = {
        version: 1,
        nodes: [
            { id: graphModule.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...graphModule.MATERIAL_OUTPUT_INPUTS] },
            node
        ],
        links: [{ from: node.id, fromSocket: 'Shader', to: graphModule.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }]
    };
    const compiled = graphModule.compileMaterialShaderGraph(graph);
    const program = graphModule.compileMaterialShaderGraphGpuProgram(compiled);
    assert.equal(compiled.surfaceInfo.mode, 'lit');
    assert.equal(compiled.materialPatch.scalars.emissiveIntensity, 5.6);
    assert.equal(compiled.outputValues.baseColor.value.r, 0);
    assert.equal(compiled.outputValues.emissive.value.b, 1);
    assert.ok(compiled.outputValues.emissive.value.g > 0);
    assert.match(program.expressions.emissive.code, /shaderGraphEmissionRadiance\( u_emission_test_color, u_emission_test_strength \)/);
    assert.ok(program.helperDeclarations.some((declaration) => declaration.includes('max( peak - 1.0, 0.0 ) * 0.15')));
    assert.equal(program.expressions.alpha.code, '1.0');

    const makeColor = () => ({ r: 0, g: 0, b: 0, setRGB(r, g, b) { Object.assign(this, { r, g, b }); } });
    const material = {
        uuid: 'emission-test-material',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeColor(),
        emissive: makeColor(),
        emissiveIntensity: 1,
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        depthWrite: true
    };
    graphModule.applyMaterialShaderGraphToMaterial(material, { compiledGraph: compiled });
    assert.equal(material.color.b, 0);
    assert.equal(material.emissive.b, 1);
    assert.equal(material.emissiveIntensity, 5.6);
});

test('Emission keeps low strength color and becomes white hot at high strength', async () => {
    const registry = await loadEsmModuleFromRepo('engine/shared/MaterialShaderNodeRegistry.js');
    const graphModule = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const node = registry.createMaterialShaderNodeFromDefinition('emission', { id: 'hot-emission' });
    node.color = '#ff0000';
    const graph = {
        version: 1,
        nodes: [
            { id: graphModule.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...graphModule.MATERIAL_OUTPUT_INPUTS] },
            node
        ],
        links: [{ from: node.id, fromSocket: 'Shader', to: graphModule.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }]
    };
    node.strength = 1;
    const normal = graphModule.compileMaterialShaderGraph(graph);
    assert.equal(normal.outputValues.emissive.value.g, 0);
    assert.equal(normal.materialPatch.scalars.emissiveIntensity, 1);
    node.strength = 200;
    const hot = graphModule.compileMaterialShaderGraph(graph);
    assert.ok(hot.outputValues.emissive.value.g > 0.1);
    assert.ok(hot.materialPatch.scalars.emissiveIntensity > 200);
});
