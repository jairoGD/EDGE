const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModulesFromRepo } = require('./helpers/load-esm-module.cjs');

test('Mapping exposes separate top and down RGB masks and a transition slider in Triplanar mode', async () => {
    const [shaderGraph, registry, triplanar] = await loadEsmModulesFromRepo([
        'engine/shared/MaterialShaderGraph.js',
        'engine/shared/MaterialShaderNodeRegistry.js',
        'engine/shared/MaterialShaderTriplanar.js'
    ]);
    const transition = registry.getMaterialShaderNodeDefinition('mapping').controls.find((control) => control.key === 'maskSharpness');
    assert.equal(transition.uiWidget, 'slider');
    assert.deepEqual(transition.visibleWhen, { key: 'mappingType', value: 'Triplanar' });
    assert.match(triplanar.TRIPLANAR_MASK_DECLARATION, /float total = weights\.x \+ weights\.y \+ weights\.z;/);
    assert.match(triplanar.TRIPLANAR_MASK_DECLARATION, /return vec2\( weights\.x, weights\.z \) \/ max\( total,/);
    const mapping = registry.createMaterialShaderNodeFromDefinition('mapping', { id: 'projection' });
    assert.deepEqual(mapping.outputs, ['Vector']);
    mapping.mappingType = 'Triplanar';
    registry.normalizeMaterialShaderNode(mapping);
    assert.deepEqual(mapping.outputs, ['Vector', 'Top + Sides', 'Down']);
    assert.equal(mapping.maskSharpness, 1);

    const graph = shaderGraph.createDefaultMaterialShaderGraph();
    graph.nodes.push(mapping);
    const outputLink = {
        from: mapping.id, fromSocket: 'Top + Sides',
        to: shaderGraph.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface'
    };
    graph.links = [outputLink];
    const compile = () => shaderGraph.compileMaterialShaderGraphGpuProgram(shaderGraph.compileMaterialShaderGraph(graph));
    let program = compile();
    assert.equal(program.expressions.baseColor.glslType, 'vec3');
    assert.match(program.expressions.baseColor.code, /vec3\( shaderGraphTriplanarRegionMasks\( vShaderGraphWorldNormal, u_projection_mask_sharpness \)\.x \)/);
    assert.equal(program.uniforms.find((uniform) => uniform.key === 'maskSharpness').value, 1);

    outputLink.fromSocket = 'Down';
    mapping.maskSharpness = 4;
    program = compile();
    assert.equal(program.expressions.baseColor.glslType, 'vec3');
    assert.match(program.expressions.baseColor.code, /shaderGraphTriplanarRegionMasks\( vShaderGraphWorldNormal, u_projection_mask_sharpness \)\.y/);
    assert.equal(program.uniforms.find((uniform) => uniform.key === 'maskSharpness').value, 4);
    assert.equal(program.uniforms.some((uniform) => uniform.key === 'location'), false);

    graph.links.push({ ...outputLink, toSocket: 'Vertex Offset' });
    program = compile();
    assert.match(program.vertexOffset.code, /shaderGraphTriplanarRegionMasks\( shaderGraphTriplanarWorldNormal/);

    mapping.mappingType = 'Object-space';
    registry.normalizeMaterialShaderNode(mapping);
    assert.deepEqual(mapping.outputs, ['Vector']);
    assert.equal(compile().expressions.baseColor.code, 'vec3( 0.0 )');
    mapping.mappingType = 'Triplanar';
    registry.normalizeMaterialShaderNode(mapping);
    assert.match(compile().expressions.baseColor.code, /\.y/);

    outputLink.fromSocket = 'Vector';
    assert.match(compile().expressions.baseColor.code, /shaderGraphMapping/);
});
