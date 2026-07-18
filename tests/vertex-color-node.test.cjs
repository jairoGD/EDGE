const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('Vertex Color node selects exported color attribute sets', async () => {
    const [registry, graphModule] = await Promise.all([
        loadEsmModuleFromRepo('engine/shared/MaterialShaderNodeRegistry.js'),
        loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js')
    ]);
    const definition = registry.getMaterialShaderNodeDefinitions()
        .find((node) => node.type === 'vertexColor');

    assert.equal(definition.controls[0].key, 'attributeName');
    assert.equal(definition.controls[0].uiWidget, 'vertexColorAttributeSelect');
    assert.equal(definition.controls[0].labelWidth, 82);
    assert.equal(definition.width, 330);

    const graph = {
        version: 1,
        nodes: [
            { id: graphModule.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...graphModule.MATERIAL_OUTPUT_INPUTS] },
            { id: 'paint', type: 'vertexColor', attributeName: 'color_1', outputs: ['Color', 'Alpha', 'R', 'G', 'B'] }
        ],
        links: [{ from: 'paint', fromSocket: 'Color', to: graphModule.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }]
    };
    const program = graphModule.compileMaterialShaderGraphGpuProgram(
        graphModule.compileMaterialShaderGraph(graph)
    );

    assert.equal(program.attributeBindings.some((binding) => binding.attributeName === 'color_1'), true);
    assert.equal(program.attributeBindings.some((binding) => binding.isVertexColor === true), true);
});

test('Vertex Color attribute changes invalidate shader topology', async () => {
    const graphModule = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: graphModule.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...graphModule.MATERIAL_OUTPUT_INPUTS] },
            { id: 'paint', type: 'vertexColor', attributeName: 'color', outputs: ['Color', 'Alpha', 'R', 'G', 'B'] }
        ],
        links: [{ from: 'paint', fromSocket: 'Color', to: graphModule.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }]
    };
    const compiled = graphModule.compileMaterialShaderGraph(graph);
    const patched = graphModule.patchCompiledMaterialShaderGraphNodeValue(
        compiled,
        'paint',
        'attributeName',
        'color_1'
    );

    assert.notEqual(patched.topologySignature, compiled.topologySignature);
    assert.equal(
        graphModule.compileMaterialShaderGraphGpuProgram(patched)
            .attributeBindings.some((binding) => binding.attributeName === 'color_1'),
        true
    );
});

test('Material runtime recompiles when the Vertex Color attribute changes', async () => {
    const graphModule = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: graphModule.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...graphModule.MATERIAL_OUTPUT_INPUTS] },
            { id: 'paint', type: 'vertexColor', attributeName: 'color', outputs: ['Color', 'Alpha', 'R', 'G', 'B'] }
        ],
        links: [{ from: 'paint', fromSocket: 'Color', to: graphModule.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }]
    };
    const material = {
        uuid: 'vertex-color-runtime-test',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: {
            setRGB(red, green, blue) {
                this.r = red;
                this.g = green;
                this.b = blue;
            }
        },
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        defines: {},
        map: null
    };
    const runtime = new graphModule.MaterialGraphRuntime(material);
    runtime.apply();
    const initialProgramSignature = material.userData._shaderGraphGpuProgram.signature;

    const flags = runtime.patchNodeValue('paint', 'attributeName', 'color_1');
    runtime.apply();

    assert.equal(flags.topologyDirty, true);
    assert.notEqual(material.userData._shaderGraphGpuProgram.signature, initialProgramSignature);
    assert.equal(
        material.userData._shaderGraphGpuProgram.attributeBindings
            .some((binding) => binding.attributeName === 'color_1'),
        true
    );
});

test('Mix Color preserves Vertex Color attributes used as its factor', async () => {
    const graphModule = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: graphModule.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...graphModule.MATERIAL_OUTPUT_INPUTS] },
            {
                id: graphModule.PRINCIPLED_BSDF_NODE_ID,
                type: 'principledBsdf',
                baseColor: '#ffffff',
                metallic: 0,
                roughness: 1,
                emission: '#000000',
                alpha: 1,
                ao: 1,
                outputs: ['BSDF']
            },
            { id: 'paint', type: 'vertexColor', attributeName: 'color_1', outputs: ['Color', 'Alpha', 'R', 'G', 'B'] },
            { id: 'mix', type: 'mixColor', mode: 'Mix', factor: 0.5, colorA: '#ff8844', colorB: '#ff8888', outputs: ['Color'] }
        ],
        links: [
            { from: 'paint', fromSocket: 'Color', to: 'mix', toSocket: 'Factor' },
            { from: 'mix', fromSocket: 'Color', to: graphModule.PRINCIPLED_BSDF_NODE_ID, toSocket: 'Base Color' },
            { from: graphModule.PRINCIPLED_BSDF_NODE_ID, fromSocket: 'BSDF', to: graphModule.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const program = graphModule.compileMaterialShaderGraphGpuProgram(
        graphModule.compileMaterialShaderGraph(graph)
    );

    assert.equal(program.supported, true);
    assert.match(program.expressions.baseColor.code, /dot\(/);
    assert.equal(
        program.attributeBindings.some((binding) => (
            binding.attributeName === 'color_1' && binding.isVertexColor === true
        )),
        true
    );
});

test('Vertex Color picker rebuilds the preview shader immediately', async () => {
    const panelsSource = await fs.readFile(
        path.join(process.cwd(), 'engine/editor/ui/Panels.js'),
        'utf8'
    );

    assert.match(panelsSource, /normalizedNodeType === 'vertexColor'/);
    assert.match(panelsSource, /render: control\.uiWidget === 'vertexColorAttributeSelect'/);
});
