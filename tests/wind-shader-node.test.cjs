const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function createWindGraph(graphModule, maskNode = null, maskSocket = 'Factor') {
    const wind = {
        id: 'wind',
        type: 'wind',
        mask: 1,
        direction: [1, 0, 0],
        strength: 0.2,
        speed: 1,
        scale: 0.35,
        gust: 0.35,
        flutter: 0.15,
        inputs: ['Mask', 'Direction', 'Strength', 'Speed', 'Scale', 'Gust', 'Flutter', 'Time'],
        outputs: ['Offset']
    };
    const nodes = [
        { id: graphModule.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...graphModule.MATERIAL_OUTPUT_INPUTS] },
        wind
    ];
    const links = [
        { from: 'wind', fromSocket: 'Offset', to: graphModule.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Vertex Offset' }
    ];
    if (maskNode) {
        nodes.push(maskNode);
        links.push({ from: maskNode.id, fromSocket: maskSocket, to: 'wind', toSocket: 'Mask' });
    }
    return { version: 1, nodes, links };
}

test('Wind shader node exposes a vertex-stage output with maskable controls', async () => {
    const [registry, graphModule] = await Promise.all([
        loadEsmModuleFromRepo('engine/shared/MaterialShaderNodeRegistry.js'),
        loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js')
    ]);
    const definition = registry.getMaterialShaderNodeDefinition('wind');

    assert.ok(definition);
    assert.equal(definition.category, 'Game Nodes');
    assert.deepEqual(definition.outputs, ['Offset']);
    assert.equal(definition.inputs.includes('Mask'), true);
    assert.equal(definition.inputs.includes('Time'), true);
    assert.equal(graphModule.MATERIAL_OUTPUT_INPUTS.includes('Vertex Offset'), true);
});

test('Wind compiles vertex color masks without fragment-varying reads', async () => {
    const graphModule = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = createWindGraph(graphModule, {
        id: 'paint',
        type: 'vertexColor',
        attributeName: 'color_1',
        outputs: ['Color', 'Alpha', 'R', 'G', 'B']
    }, 'R');
    const program = graphModule.compileMaterialShaderGraphGpuProgram(
        graphModule.compileMaterialShaderGraph(graph)
    );

    assert.equal(program.supported, true);
    assert.match(program.vertexOffset.code, /shaderGraphWindOffset/);
    assert.match(program.vertexOffset.code, /color_1\.x/);
    assert.doesNotMatch(program.vertexOffset.code, /vShaderGraphAttr/);
    assert.equal(program.attributeBindings.some((binding) => binding.attributeName === 'color_1'), true);
    assert.equal(program.uniforms.some((uniform) => uniform.shaderGraphSource === 'time'), true);
});

test('Wind accepts a texture channel as its vertex mask', async () => {
    const graphModule = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = createWindGraph(graphModule, {
        id: 'mask-texture',
        type: 'imageTexture',
        path: 'textures/wind-mask.png',
        tiling: [1, 1],
        offset: [0, 0],
        inputs: ['Vector', 'Tiling', 'Offset'],
        outputs: ['Color', 'Alpha', 'R', 'G', 'B']
    }, 'G');
    const program = graphModule.compileMaterialShaderGraphGpuProgram(
        graphModule.compileMaterialShaderGraph(graph)
    );

    assert.equal(program.supported, true);
    assert.match(program.vertexOffset.code, /texture2D/);
    assert.match(program.vertexOffset.code, /\.g/);
    assert.equal(program.vertexProgram.usesUv, true);
    assert.equal(program.vertexProgram.uniforms.some((uniform) => uniform.type === 'sampler2D'), true);
});

test('Wind deforms instanced color, depth and distance shader passes with live time', async () => {
    const graphModule = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const THREE = await import(pathToFileURL(path.resolve('engine/Runtime.js')).href);
    const material = new THREE.MeshStandardMaterial();
    material.userData.shaderGraph = createWindGraph(graphModule);
    graphModule.applyMaterialShaderGraphToMaterial(material, { THREE });

    const makeShader = () => ({
        uniforms: {},
        vertexShader: '#include <common>\nvoid main() {\n#include <begin_vertex>\n#include <project_vertex>\n}',
        fragmentShader: '#include <common>\nvoid main() { vec4 diffuseColor = vec4( diffuse, opacity ); }'
    });
    const colorShader = makeShader();
    const depthShader = makeShader();
    const distanceShader = makeShader();
    material.onBeforeCompile(colorShader, null);
    material.customDepthMaterial.onBeforeCompile(depthShader, null);
    material.customDistanceMaterial.onBeforeCompile(distanceShader, null);

    const timeUniform = material.userData._shaderGraphGpuProgram.uniforms
        .find((uniform) => uniform.shaderGraphSource === 'time');
    assert.ok(timeUniform);
    [colorShader, depthShader, distanceShader].forEach((shader) => {
        assert.match(shader.vertexShader, /shaderGraphWindOffset/);
        assert.match(shader.vertexShader, /USE_INSTANCING/);
        assert.ok(shader.uniforms[timeUniform.name]);
    });

    graphModule.updateMaterialShaderGraphTimeUniforms(material, 4.25, 1 / 60, null, null, { THREE });
    [colorShader, depthShader, distanceShader].forEach((shader) => {
        assert.equal(shader.uniforms[timeUniform.name].value, 4.25);
    });
});
