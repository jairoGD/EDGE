const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function makeOutlineGraph(connected = true) {
    return {
        version: 1,
        nodes: [
            { id: 'material-output', type: 'output', inputs: ['Surface', 'Outline'] },
            { id: 'outline-1', type: 'outline', thickness: 0.035, color: '#aa2244', mask: 1, inputs: ['Thickness', 'Color', 'Mask'], outputs: ['Outline'] },
            { id: 'paint', type: 'vertexColor', attributeName: 'color', outputs: ['Color'] },
            { id: 'tint', type: 'rgb', color: '#11bb33', outputs: ['Color'] }
        ],
        links: connected ? [
            { from: 'outline-1', fromSocket: 'Outline', to: 'material-output', toSocket: 'Outline' },
            { from: 'paint', fromSocket: 'Color', to: 'outline-1', toSocket: 'Mask' },
            { from: 'tint', fromSocket: 'Color', to: 'outline-1', toSocket: 'Color' }
        ] : []
    };
}

test('Outline node exposes thickness, color picker, and vertex paint mask', async () => {
    const registry = await loadEsmModuleFromRepo('engine/shared/MaterialShaderNodeRegistry.js');
    const outline = registry.MATERIAL_SHADER_NODE_DEFINITIONS.find((node) => node.type === 'outline');
    assert.deepEqual(outline.inputs, ['Thickness', 'Color', 'Mask']);
    assert.deepEqual(outline.outputs, ['Outline']);
    assert.equal(outline.controls.find((control) => control.key === 'color').kind, 'color');
    assert.equal(outline.controls.find((control) => control.key === 'thickness').value, 0.02);
    assert.equal(outline.controls.find((control) => control.key === 'mask').value, 1);
});

test('Outline pass reuses graph inputs and inflates vertices by painted luminance', async () => {
    const outlineGraph = await loadEsmModuleFromRepo('engine/shared/MaterialShaderOutlineGraph.js');
    const shaderGraph = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const source = makeOutlineGraph();
    const passGraph = outlineGraph.createShaderGraphOutlinePassGraph(source);
    assert.equal(source.links.length, 3);
    assert.equal(passGraph.links.some((link) => link.toSocket === 'Outline' && link.to === 'material-output'), false);

    const compiled = shaderGraph.compileMaterialShaderGraph(passGraph);
    const program = shaderGraph.compileMaterialShaderGraphGpuProgram(compiled);
    assert.deepEqual(compiled.diagnostics, []);
    assert.equal(program.supported, true);
    assert.match(program.expressions.baseColor.code, /u_tint_color/);
    assert.match(program.vertexOffset.code, /normalize\( normal \)/);
    assert.match(program.vertexOffset.code, /dot\( color\.rgb/);
    assert.equal(program.attributeBindings.some((binding) => binding.attributeName === 'color' && binding.isVertexColor), true);
    assert.equal(program.attributeBindings.some((binding) => binding.attributeName === 'edgeOffset' || binding.attributeName === 'edgeNormal'), false);
    assert.equal(program.uniforms.some((uniform) => uniform.name === 'u_outline_1_thickness'), true);
});

test('Outline pass uses picker color and full thickness when inputs are unconnected', async () => {
    const outlineGraph = await loadEsmModuleFromRepo('engine/shared/MaterialShaderOutlineGraph.js');
    const shaderGraph = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const source = makeOutlineGraph();
    source.links = source.links.slice(0, 1);
    const graph = outlineGraph.createShaderGraphOutlinePassGraph(source);
    const program = shaderGraph.compileMaterialShaderGraphGpuProgram(shaderGraph.compileMaterialShaderGraph(graph));
    assert.equal(program.supported, true);
    assert.match(program.expressions.baseColor.code, /u_outline_1_color/);
    assert.match(program.vertexOffset.code, /u_outline_1_mask/);
    assert.equal(outlineGraph.createShaderGraphOutlinePassGraph(makeOutlineGraph(false)), null);
});

test('Outline pass falls back to full thickness when connected vertex paint is absent', async () => {
    const outlineGraph = await loadEsmModuleFromRepo('engine/shared/MaterialShaderOutlineGraph.js');
    const shaderGraph = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const passGraph = outlineGraph.createShaderGraphOutlinePassGraph(makeOutlineGraph(), {
        missingVertexMaskNodeId: 'outline-1'
    });
    assert.equal(passGraph.links.some((link) => link.to === 'outline-1' && link.toSocket === 'Mask'), false);
    const program = shaderGraph.compileMaterialShaderGraphGpuProgram(shaderGraph.compileMaterialShaderGraph(passGraph));
    assert.match(program.vertexOffset.code, /u_outline_1_mask/);
    assert.equal(program.uniforms.find((uniform) => uniform.name === 'u_outline_1_mask').value, 1);
    assert.equal(program.attributeBindings.some((binding) => binding.attributeName === 'color'), false);
});

test('Outline color accepts a processed color node chain', async () => {
    const outlineGraph = await loadEsmModuleFromRepo('engine/shared/MaterialShaderOutlineGraph.js');
    const shaderGraph = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const source = makeOutlineGraph();
    source.nodes.push({ id: 'invert', type: 'invertColor', factor: 0.5, inputs: ['Color', 'Factor'], outputs: ['Color'] });
    source.links = source.links.filter((link) => link.toSocket !== 'Color');
    source.links.push(
        { from: 'tint', fromSocket: 'Color', to: 'invert', toSocket: 'Color' },
        { from: 'invert', fromSocket: 'Color', to: 'outline-1', toSocket: 'Color' }
    );
    const program = shaderGraph.compileMaterialShaderGraphGpuProgram(
        shaderGraph.compileMaterialShaderGraph(outlineGraph.createShaderGraphOutlinePassGraph(source))
    );
    assert.equal(program.supported, true);
    assert.match(program.expressions.baseColor.code, /u_tint_color/);
    assert.match(program.expressions.baseColor.code, /u_invert_factor/);
});

test('Outline pass keeps the material vertex offset before inflating the shell', async () => {
    const outlineGraph = await loadEsmModuleFromRepo('engine/shared/MaterialShaderOutlineGraph.js');
    const shaderGraph = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const source = makeOutlineGraph();
    source.nodes.push({ id: 'deform', type: 'wind', outputs: ['Offset'], inputs: [] });
    source.links.push({ from: 'deform', fromSocket: 'Offset', to: 'material-output', toSocket: 'Vertex Offset' });
    const passGraph = outlineGraph.createShaderGraphOutlinePassGraph(source);
    assert.equal(passGraph.links.some((link) => link.from === 'deform' && link.to === 'outline-1' && link.toSocket === 'Base Offset'), true);
    const program = shaderGraph.compileMaterialShaderGraphGpuProgram(shaderGraph.compileMaterialShaderGraph(passGraph));
    assert.equal(program.supported, true);
    assert.match(program.vertexOffset.code, /shaderGraphWindOffset/);
    assert.match(program.vertexOffset.code, /normalize\( normal \)/);
});

test('Outline node does not expose a separate edge socket or angle control', async () => {
    const registry = await loadEsmModuleFromRepo('engine/shared/MaterialShaderNodeRegistry.js');
    const outlineGraph = await loadEsmModuleFromRepo('engine/shared/MaterialShaderOutlineGraph.js');
    const definition = registry.MATERIAL_SHADER_NODE_DEFINITIONS.find((node) => node.type === 'outline');
    assert.equal(definition.controls.some((control) => control.key === 'detailAngle'), false);
    const graph = outlineGraph.createShaderGraphOutlinePassGraph(makeOutlineGraph());
    assert.equal(graph.nodes.find((node) => node.id === 'outline-1').outputs.includes('Detail Offset'), false);
    assert.equal(graph.links.some((link) => link.fromSocket === 'Detail Offset'), false);
});

test('Outline hull smooths normals across split vertices without changing the source', async () => {
    const { buildSmoothOutlineNormals } = await loadEsmModuleFromRepo('engine/core/material/OutlineSmoothNormals.js');
    const vertices = [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, -1];
    const original = [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0];
    const attribute = (values) => ({ count: values.length / 3, getX: (i) => values[i * 3], getY: (i) => values[i * 3 + 1], getZ: (i) => values[i * 3 + 2] });
    const geometry = { getAttribute: (name) => name === 'position' ? attribute(vertices) : name === 'normal' ? attribute(original) : null, getIndex: () => null };
    const result = buildSmoothOutlineNormals(geometry);
    assert.equal(result.length, vertices.length);
    assert.ok(Math.abs(result[1] - Math.SQRT1_2) < 1e-6);
    assert.ok(Math.abs(result[2] - Math.SQRT1_2) < 1e-6);
    assert.deepEqual([...result.slice(0, 3)], [...result.slice(9, 12)]);
    assert.equal(original[1], 0);
});

test('Outline GPU backend injects one vertex inflation and processed fragment color', async () => {
    const outlineGraph = await loadEsmModuleFromRepo('engine/shared/MaterialShaderOutlineGraph.js');
    const shaderGraph = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const compiled = shaderGraph.compileMaterialShaderGraph(outlineGraph.createShaderGraphOutlinePassGraph(makeOutlineGraph()));
    const material = {
        type: 'MeshBasicMaterial',
        isMeshBasicMaterial: true,
        userData: {},
        vertexColors: false,
        customProgramCacheKey: () => 'basic',
        onBeforeCompile: () => {}
    };
    assert.equal(shaderGraph.applyMaterialShaderGraphGpuBackend(material, compiled, {}), true);
    const shader = {
        vertexShader: 'void main() {\nvec3 objectNormal = normal;\n#include <begin_vertex>\n}',
        fragmentShader: 'void main() {\nvec4 diffuseColor = vec4( diffuse, opacity );\n#include <opaque_fragment>\n}',
        uniforms: {}
    };
    material.onBeforeCompile(shader, null);
    assert.match(shader.vertexShader, /transformed \+= .*normalize\( normal \)/);
    assert.match(shader.vertexShader, /attribute vec4 color;/);
    assert.match(shader.fragmentShader, /vec4 diffuseColor = vec4\( u_tint_color, opacity \)/);
    assert.match(shader.fragmentShader, /#include <opaque_fragment>/);
    assert.doesNotMatch(shader.fragmentShader, /totalEmissiveRadiance/);
});
