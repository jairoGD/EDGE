const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModulesFromRepo } = require('./helpers/load-esm-module.cjs');

test('Holdout marks a direct Material Output surface for the depth pass and clears on reconnection', async () => {
    const [registry, shaderGraph, renderer] = await loadEsmModulesFromRepo([
        'engine/shared/MaterialShaderNodeRegistry.js',
        'engine/shared/MaterialShaderGraph.js',
        'engine/renderers/webgl/WebGLRenderLists.js'
    ]);
    const holdout = registry.createMaterialShaderNodeFromDefinition('holdout', { id: 'hole' });
    assert.equal(registry.getMaterialShaderNodeDefinition('holdout').category, 'Shader');
    assert.deepEqual(holdout.inputs, []);
    assert.deepEqual(holdout.outputs, ['Shader']);

    const graph = shaderGraph.createDefaultMaterialShaderGraph();
    const output = shaderGraph.MATERIAL_OUTPUT_NODE_ID;
    const existing = graph.links;
    const alphaImage = registry.createMaterialShaderNodeFromDefinition('imageTexture', { id: 'alpha-image' });
    alphaImage.path = 'textures/cutout.png';
    graph.nodes.push(holdout, alphaImage);
    graph.links = existing.filter(link => link.to !== output || link.toSocket !== 'Surface');
    graph.links.push({ from: holdout.id, fromSocket: 'Shader', to: output, toSocket: 'Surface' });
    graph.links.push({ from: alphaImage.id, fromSocket: 'Alpha', to: output, toSocket: 'Alpha' });
    const compiled = shaderGraph.compileMaterialShaderGraph(graph);
    assert.equal(compiled.surfaceInfo.mode, 'holdout');
    assert.equal(compiled.materialPatch.renderState.holdout, true);
    assert.deepEqual(compiled.texturePaths, {});

    const material = { userData: {}, opacity: 1, colorWrite: true, depthWrite: true, depthTest: true };
    const renderList = renderer.WebGLRenderList();
    shaderGraph.applyShaderGraphMaterialState(material, { compiledGraph: compiled });
    assert.equal(material.userData.shaderGraphHoldout, true);
    assert.equal(material.colorWrite, true);
    renderList.push({ id: 1 }, {}, material, 0, 0, null);
    assert.equal(renderList.holdouts.length, 1);
    assert.equal(renderList.opaque.length, 0);

    graph.links = existing;
    shaderGraph.applyShaderGraphMaterialState(material, { graph });
    assert.equal(material.userData.shaderGraphHoldout, undefined);
    renderList.init();
    renderList.push({ id: 1 }, {}, material, 0, 0, null);
    assert.equal(renderList.holdouts.length, 0);
    assert.equal(renderList.opaque.length, 1);
});

test('Mix Shader resolves Holdout coverage separately from the visible material', async () => {
    const [registry, shaderGraph, renderer] = await loadEsmModulesFromRepo([
        'engine/shared/MaterialShaderNodeRegistry.js',
        'engine/shared/MaterialShaderGraph.js',
        'engine/renderers/webgl/WebGLRenderLists.js'
    ]);
    const makeNode = type => registry.createMaterialShaderNodeFromDefinition(type, { id: type });
    const graph = shaderGraph.createDefaultMaterialShaderGraph();
    const output = shaderGraph.MATERIAL_OUTPUT_NODE_ID;
    const texture = makeNode('imageTexture');
    texture.path = 'textures/mask.png';
    const principled = makeNode('principledBsdf');
    principled.baseColor = '#c04020';
    graph.nodes.push(makeNode('holdout'), makeNode('mixShader'), texture, principled, makeNode('shadowMask'));
    const factor = { from: 'imageTexture', fromSocket: 'R', to: 'mixShader', toSocket: 'Factor' };
    graph.links = [
        { from: 'holdout', fromSocket: 'Shader', to: 'mixShader', toSocket: 'Shader A' },
        { from: 'principledBsdf', fromSocket: 'BSDF', to: 'mixShader', toSocket: 'Shader B' },
        factor,
        { from: 'mixShader', fromSocket: 'Shader', to: output, toSocket: 'Surface' }
    ];

    const compiled = shaderGraph.compileMaterialShaderGraph(graph);
    const program = shaderGraph.compileMaterialShaderGraphGpuProgram(compiled);
    assert.equal(compiled.surfaceInfo.sourceNodeId, principled.id);
    assert.equal(compiled.materialPatch.renderState.holdout, undefined);
    assert.match(program.holdoutCoverage.code, /mix\( 1\.0, 0\.0, clamp\( .*\.r,/);
    assert.ok(program.uniforms.some(uniform => uniform.type === 'sampler2D' && uniform.nodeId === texture.id));

    const material = { type: 'MeshStandardMaterial', isMeshStandardMaterial: true, userData: {}, opacity: 1 };
    shaderGraph.applyShaderGraphMaterialState(material, { compiledGraph: compiled });
    const renderList = renderer.WebGLRenderList();
    renderList.push({ id: 1 }, {}, material, 0, 0, null);
    assert.equal(renderList.holdouts.length, 1);
    assert.equal(renderList.opaque.length, 1);

    factor.from = 'shadowMask';
    factor.fromSocket = 'Mask';
    const shadows = shaderGraph.compileMaterialShaderGraphGpuProgram(shaderGraph.compileMaterialShaderGraph(graph));
    assert.match(shadows.holdoutCoverage.code, /1\.0 - getShadowMask\(\)/);
    assert.equal(shadows.usesShadowMask, true);
});
