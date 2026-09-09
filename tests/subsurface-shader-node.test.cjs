const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function createSubsurfaceGraph(graphModule, registry) {
    const subsurface = registry.createMaterialShaderNodeFromDefinition('subsurfaceBsdf', { id: 'foliage' });
    subsurface.baseColor = '#2f8f42';
    subsurface.subsurfaceColor = '#b7ff73';
    subsurface.thickness = 0.8;
    subsurface.strength = 1.6;
    subsurface.viewDependency = 0.6;
    subsurface.edgeStrength = 0.9;
    subsurface.edgePower = 2.5;
    subsurface.alphaThreshold = 0.4;

    return {
        version: 1,
        nodes: [
            { id: graphModule.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...graphModule.MATERIAL_OUTPUT_INPUTS] },
            subsurface
        ],
        links: [
            { from: subsurface.id, fromSocket: 'BSDF', to: graphModule.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
}

test('Subsurface Scattering is exposed as a foliage-ready Shader surface', async () => {
    const registry = await loadEsmModuleFromRepo('engine/shared/MaterialShaderNodeRegistry.js');
    const definition = registry.getMaterialShaderNodeDefinition('subsurfaceBsdf');
    const node = registry.createMaterialShaderNodeFromDefinition('subsurfaceBsdf', { id: 'foliage' });

    assert.ok(definition);
    assert.equal(definition.category, 'Shader');
    assert.equal(definition.title, 'Subsurface Scattering');
    assert.deepEqual(definition.outputs, ['BSDF']);
    ['Base Color', 'Subsurface Color', 'Thickness', 'Strength', 'View Dependency', 'Edge Strength', 'Edge Power', 'Normal', 'Alpha']
        .forEach((socket) => assert.equal(definition.inputs.includes(socket), true));
    assert.equal(node.transparencyMode, 'cutout');
    assert.equal(node.thickness, 1);
    assert.equal(node.strength, 1);
});

test('Subsurface Scattering compiles direct-light back scattering into the material shader', async () => {
    const [registry, graphModule, THREE] = await Promise.all([
        loadEsmModuleFromRepo('engine/shared/MaterialShaderNodeRegistry.js'),
        loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js'),
        import(pathToFileURL(path.resolve('engine/Runtime.js')).href)
    ]);
    const graph = createSubsurfaceGraph(graphModule, registry);
    const compiled = graphModule.compileMaterialShaderGraph(graph);
    const program = graphModule.compileMaterialShaderGraphGpuProgram(compiled);

    assert.equal(compiled.surfaceInfo.mode, 'lit');
    assert.equal(compiled.materialPatch.renderState.transparencyMode, 'cutout');
    assert.equal(compiled.materialPatch.renderState.alphaThreshold, 0.4);
    assert.equal(program.supported, true);
    assert.ok(program.subsurfaceLighting);
    assert.match(program.subsurfaceLighting.color.code, /u_foliage_subsurface_color/);
    assert.match(program.subsurfaceLighting.thickness.code, /u_foliage_thickness/);
    assert.match(program.subsurfaceLighting.strength.code, /u_foliage_strength/);

    const material = new THREE.MeshStandardMaterial();
    material.userData.shaderGraph = graph;
    graphModule.applyMaterialShaderGraphToMaterial(material, { THREE });
    const shader = {
        uniforms: {},
        vertexShader: '#include <common>\nvoid main() {\n#include <begin_vertex>\n#include <project_vertex>\n}',
        fragmentShader: 'varying vec3 vViewPosition;\n#include <normal_fragment_maps>\n#include <roughnessmap_fragment>\n#include <metalnessmap_fragment>\nvec3 totalEmissiveRadiance = emissive;\n#include <alphamap_fragment>\n#include <lights_fragment_begin>\n#include <aomap_fragment>\nvec3 outgoingLight = vec3( 0.0 );\n#include <opaque_fragment>'
    };
    material.onBeforeCompile(shader, null);

    assert.match(shader.fragmentShader, /#define RE_Direct\(/);
    assert.match(shader.fragmentShader, /directLightArg\.color/);
    assert.match(shader.fragmentShader, /shaderGraphSubsurfaceViewDependency/);
    assert.match(shader.fragmentShader, /shaderGraphSubsurfaceEdgeStrength/);
    assert.doesNotMatch(shader.fragmentShader, /directionalLights\[ i \]\.color/);
    assert.match(shader.fragmentShader, /outgoingLight \+= diffuseColor\.rgb/);
    assert.ok(shader.uniforms.u_foliage_subsurface_color);
    assert.equal(shader.uniforms.u_foliage_thickness.value, 0.8);
    assert.equal(material.alphaTest, 0);
});

test('Subsurface Scattering accepts a texture channel as a thickness map', async () => {
    const [registry, graphModule] = await Promise.all([
        loadEsmModuleFromRepo('engine/shared/MaterialShaderNodeRegistry.js'),
        loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js')
    ]);
    const graph = createSubsurfaceGraph(graphModule, registry);
    graph.nodes.push({
        id: 'thickness-map',
        type: 'imageTexture',
        path: 'textures/leaf-thickness.png',
        tiling: [1, 1],
        offset: [0, 0],
        inputs: ['Vector', 'Tiling', 'Offset'],
        outputs: ['Color', 'Alpha', 'R', 'G', 'B']
    });
    graph.links.push({
        from: 'thickness-map',
        fromSocket: 'R',
        to: 'foliage',
        toSocket: 'Thickness'
    });

    const program = graphModule.compileMaterialShaderGraphGpuProgram(
        graphModule.compileMaterialShaderGraph(graph)
    );

    assert.equal(program.supported, true);
    assert.equal(program.usesSampler, true);
    assert.match(program.subsurfaceLighting.thickness.code, /texture2D/);
    assert.match(program.subsurfaceLighting.thickness.code, /\.r/);
    assert.ok(program.uniforms.some((uniform) => uniform.name === 'u_thickness_map_path'));
});

test('Subsurface foliage keeps direct alpha textures in the native shadow-casting path', async () => {
    const [registry, graphModule, THREE] = await Promise.all([
        loadEsmModuleFromRepo('engine/shared/MaterialShaderNodeRegistry.js'),
        loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js'),
        import(pathToFileURL(path.resolve('engine/Runtime.js')).href)
    ]);
    const graph = createSubsurfaceGraph(graphModule, registry);
    graph.nodes.push({
        id: 'leaf-texture',
        type: 'imageTexture',
        path: 'textures/leaves.png',
        tiling: [1, 1],
        offset: [0, 0],
        inputs: ['Vector', 'Tiling', 'Offset'],
        outputs: ['Color', 'Alpha', 'R', 'G', 'B']
    });
    graph.links.push(
        { from: 'leaf-texture', fromSocket: 'Color', to: 'foliage', toSocket: 'Base Color' },
        { from: 'leaf-texture', fromSocket: 'Alpha', to: 'foliage', toSocket: 'Alpha' }
    );

    const compiled = graphModule.compileMaterialShaderGraph(graph);
    const program = graphModule.compileMaterialShaderGraphGpuProgram(compiled);
    const material = new THREE.MeshStandardMaterial();
    material.userData.shaderGraph = graph;
    graphModule.applyMaterialShaderGraphToMaterial(material, {
        THREE,
        loadTexture(texturePath) {
            const texture = new THREE.Texture();
            texture.userData.path = texturePath;
            return texture;
        }
    });

    assert.equal(compiled.texturePaths.map, 'textures/leaves.png');
    assert.equal(compiled.texturePaths.alphaMap, 'textures/leaves.png');
    assert.equal(program.expressions.baseColor, undefined);
    assert.equal(program.expressions.alpha, undefined);
    assert.ok(program.subsurfaceLighting);
    assert.equal(material.map.userData.path, 'textures/leaves.png');
    assert.equal(material.alphaMap.userData.path, 'textures/leaves.png');
    assert.equal(material.alphaTest, 0.4);
});
