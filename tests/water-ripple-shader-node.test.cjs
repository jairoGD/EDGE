const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function createWaterRippleGraph(graphModule, totalLimit = 100) {
    return {
        version: 1,
        nodes: [
            { id: graphModule.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...graphModule.MATERIAL_OUTPUT_INPUTS] },
            {
                id: 'surface',
                type: 'principledBsdf',
                inputs: ['Base Color', 'Metallic', 'Roughness', 'Normal', 'Emission', 'Alpha', 'AO'],
                outputs: ['BSDF']
            },
            {
                id: 'water',
                type: 'waterRipple',
                totalLimit,
                radius: 3,
                strength: 0.25,
                frequency: 2,
                speed: 1.5,
                linearVelocity: [0, 0],
                followUvFlow: false,
                falloff: 2,
                fadeInDuration: 0.08,
                fadeOutDuration: 1,
                sizeInfluence: 1,
                surfaceAxis: 'World Y',
                contactDistance: 0.15,
                movementThreshold: 0.1,
                emitFrequency: 5,
                inputs: [
                    'Normal', 'Objects', 'Ripple Texture', 'Total Limit', 'Radius', 'Strength', 'Wave Frequency', 'Speed', 'Linear Velocity',
                    'Falloff', 'Fade In', 'Fade Out', 'Size Influence', 'Contact Distance', 'Move Threshold', 'Emission Frequency'
                ],
                outputs: ['Normal', 'Color']
            }
        ],
        links: [
            { from: 'water', fromSocket: 'Normal', to: 'surface', toSocket: 'Normal' },
            { from: 'surface', fromSocket: 'BSDF', to: graphModule.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
}

test('Water Ripple shader node exposes normal composition and impact defaults', async () => {
    const registry = await loadEsmModuleFromRepo('engine/shared/MaterialShaderNodeRegistry.js');
    const definition = registry.getMaterialShaderNodeDefinition('waterRipple');
    const objectDataDefinition = registry.getMaterialShaderNodeDefinition('getObjectData');

    assert.ok(definition);
    assert.equal(definition.category, 'Game Nodes');
    assert.deepEqual(definition.inputs, [
        'Normal', 'Objects', 'Ripple Texture', 'Total Limit', 'Radius', 'Strength', 'Wave Frequency', 'Speed', 'Linear Velocity',
        'Falloff', 'Fade In', 'Fade Out', 'Size Influence', 'Contact Distance', 'Move Threshold', 'Emission Frequency'
    ]);
    assert.deepEqual(definition.outputs, ['Normal', 'Color']);
    assert.deepEqual(definition.controls.map((control) => control.key), [
        'totalLimit', 'radius', 'strength', 'frequency', 'speed', 'falloff',
        'fadeInDuration', 'fadeOutDuration', 'sizeInfluence', 'surfaceAxis', 'linearVelocity', 'followUvFlow',
        'contactDistance', 'movementThreshold', 'emitFrequency'
    ]);
    assert.ok(objectDataDefinition);
    assert.deepEqual(objectDataDefinition.outputs, ['Objects', 'Position', 'Rotation', 'Velocity', 'Speed', 'Scale', 'Radius', 'Count']);
    assert.deepEqual(objectDataDefinition.controls.map((control) => control.key), [
        'source', 'object', 'bone', 'tag', 'local', 'maxObjects', 'radiusMode', 'radius'
    ]);
    assert.equal(objectDataDefinition.controls.find((control) => control.key === 'local').kind, 'checkbox');
    assert.equal(objectDataDefinition.controls.find((control) => control.key === 'local').value, false);
    assert.equal(objectDataDefinition.controls.find((control) => control.key === 'bone').uiWidget, 'objectBoneSelect');
});

test('Get Object Data exposes first-match transform data as GPU uniforms', async () => {
    const graphModule = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const THREE = await import(pathToFileURL(path.resolve('engine/Runtime.js')).href);
    const graph = createWaterRippleGraph(graphModule);
    graph.nodes.push({
        id: 'objects',
        type: 'getObjectData',
        source: 'Tag',
        tag: 'player',
        maxObjects: '4',
        radiusMode: 'Fixed',
        radius: 0.5,
        inputs: [],
        outputs: ['Objects', 'Position', 'Velocity', 'Scale', 'Radius', 'Count']
    });
    graph.links.push({ from: 'objects', fromSocket: 'Position', to: 'surface', toSocket: 'Base Color' });

    const program = graphModule.compileMaterialShaderGraphGpuProgram(
        graphModule.compileMaterialShaderGraph(graph)
    );
    const uniform = program.uniforms.find((entry) => entry.shaderGraphSource === 'objectData');
    assert.ok(uniform);
    assert.equal(uniform.shaderGraphSocket, 'Position');
    assert.equal(uniform.type, 'vec3');

    const material = new THREE.MeshStandardMaterial();
    material.userData.shaderGraph = graph;
    graphModule.applyMaterialShaderGraphToMaterial(material, { THREE });
    const shader = {
        uniforms: {},
        vertexShader: '#include <common>\nvoid main() {\n#include <beginnormal_vertex>\n#include <begin_vertex>\n#include <project_vertex>\n}',
        fragmentShader: '#include <common>\nvoid main() {\nvec4 diffuseColor = vec4( diffuse, opacity );\n#include <normal_fragment_maps>\n}'
    };
    material.onBeforeCompile(shader, null);
    const actorMesh = new THREE.Group();
    actorMesh.position.set(2, 3, 4);
    actorMesh.updateMatrixWorld(true);
    const actor = { uuid: 'player', name: 'Player', mesh: actorMesh, tags: ['player'], enabled: true };
    graphModule.updateMaterialShaderGraphObjectDataUniforms(material, null, null, null, null, {
        THREE,
        engine: { gameObjects: [actor] },
        elapsedTime: 1
    });
    assert.deepEqual(shader.uniforms[uniform.name].value.toArray(), [2, 3, 4]);
});

test('Get Object Data updates world rotation for an angle driven shader', async () => {
    const graphModule = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const THREE = await import(pathToFileURL(path.resolve('engine/Runtime.js')).href);
    const graph = createWaterRippleGraph(graphModule);
    graph.nodes.push({ id: 'object', type: 'getObjectData', source: 'Object', object: 'camera', inputs: [], outputs: ['Rotation'] });
    graph.links.push({ from: 'object', fromSocket: 'Rotation', to: 'surface', toSocket: 'Base Color' });
    const program = graphModule.compileMaterialShaderGraphGpuProgram(graphModule.compileMaterialShaderGraph(graph));
    const uniform = program.uniforms.find((entry) => entry.shaderGraphSocket === 'Rotation');
    assert.ok(uniform);
    const material = new THREE.MeshStandardMaterial();
    material.userData.shaderGraph = graph;
    graphModule.applyMaterialShaderGraphToMaterial(material, { THREE });
    const shader = {
        uniforms: {},
        vertexShader: '#include <common>\nvoid main() {\n#include <beginnormal_vertex>\n#include <begin_vertex>\n#include <project_vertex>\n}',
        fragmentShader: '#include <common>\nvoid main() {\nvec4 diffuseColor = vec4( diffuse, opacity );\n#include <normal_fragment_maps>\n}'
    };
    material.onBeforeCompile(shader, null);
    const parent = new THREE.Group();
    parent.rotation.y = Math.PI / 4;
    const mesh = new THREE.Group();
    mesh.rotation.y = Math.PI / 4;
    parent.add(mesh);
    parent.updateMatrixWorld(true);
    const camera = { uuid: 'camera', name: 'Camera', mesh, enabled: true };
    graphModule.updateMaterialShaderGraphObjectDataUniforms(material, null, null, null, null, {
        THREE, engine: { gameObjects: [camera] }, elapsedTime: 1
    });
    assert.ok(Math.abs(shader.uniforms[uniform.name].value.y - Math.PI / 2) < 0.000001);
});

test('Get Object Data reads local and world position and rotation from objects and bones', async () => {
    const graphModule = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const THREE = await import(pathToFileURL(path.resolve('engine/Runtime.js')).href);
    const parent = new THREE.Group();
    parent.position.set(5, 1, -2);
    parent.rotation.y = Math.PI / 4;
    const mesh = new THREE.Group();
    mesh.position.set(1, 2, 3);
    mesh.rotation.y = Math.PI / 6;
    parent.add(mesh);
    const bone = new THREE.Bone();
    bone.name = 'Hand';
    bone.position.set(0.5, 1.5, 0.25);
    bone.rotation.z = Math.PI / 5;
    mesh.add(bone);
    parent.updateMatrixWorld(true);
    const actor = { uuid: 'rigged-actor', name: 'Actor', mesh, enabled: true };

    const readValues = (boneName, local) => {
        const graph = createWaterRippleGraph(graphModule);
        graph.nodes.push({
            id: 'object', type: 'getObjectData', source: 'Object', object: actor.uuid,
            bone: boneName, local, inputs: [], outputs: ['Position', 'Rotation']
        });
        graph.links.push(
            { from: 'object', fromSocket: 'Position', to: 'surface', toSocket: 'Base Color' },
            { from: 'object', fromSocket: 'Rotation', to: 'surface', toSocket: 'Emission' }
        );
        const program = graphModule.compileMaterialShaderGraphGpuProgram(graphModule.compileMaterialShaderGraph(graph));
        const material = new THREE.MeshStandardMaterial();
        material.userData.shaderGraph = graph;
        graphModule.applyMaterialShaderGraphToMaterial(material, { THREE });
        const shader = {
            uniforms: {},
            vertexShader: '#include <common>\nvoid main() {\n#include <beginnormal_vertex>\n#include <begin_vertex>\n#include <project_vertex>\n}',
            fragmentShader: '#include <common>\nvoid main() {\nvec4 diffuseColor = vec4( diffuse, opacity );\n#include <normal_fragment_maps>\n}'
        };
        material.onBeforeCompile(shader, null);
        graphModule.updateMaterialShaderGraphObjectDataUniforms(material, null, null, null, null, {
            THREE, engine: { gameObjects: [actor] }, elapsedTime: 1
        });
        const value = (socket) => {
            const uniform = program.uniforms.find((entry) => entry.shaderGraphSocket === socket);
            assert.ok(uniform, socket);
            return shader.uniforms[uniform.name].value.toArray();
        };
        return { position: value('Position'), rotation: value('Rotation') };
    };
    const assertVector = (actual, expected) => {
        for (let index = 0; index < 3; index++) {
            assert.ok(Math.abs(actual[index] - expected[index]) < 0.000001,
                `component ${index}: ${actual[index]} != ${expected[index]}`);
        }
    };
    for (const [name, target] of [['', mesh], ['Hand', bone]]) {
        const local = readValues(name, true);
        assertVector(local.position, target.position.toArray());
        assertVector(local.rotation, [target.rotation.x, target.rotation.y, target.rotation.z]);
        const world = readValues(name, false);
        assertVector(world.position, target.getWorldPosition(new THREE.Vector3()).toArray());
        assertVector(world.rotation,
            new THREE.Euler().setFromQuaternion(target.getWorldQuaternion(new THREE.Quaternion()), 'XYZ').toArray().slice(0, 3));
    }
    assertVector(readValues('MissingBone', false).position, [0, 0, 0]);
});

test('Get Object Data uploads changing bone values to the same GPU program each frame', async () => {
    const graphModule = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const THREE = await import(pathToFileURL(path.resolve('engine/Runtime.js')).href);
    const graph = createWaterRippleGraph(graphModule);
    graph.nodes.push({
        id: 'object', type: 'getObjectData', source: 'Object', object: 'actor', bone: 'Hand', local: true,
        inputs: [], outputs: ['Position']
    });
    graph.links.push({ from: 'object', fromSocket: 'Position', to: 'surface', toSocket: 'Base Color' });
    const compiled = graphModule.compileMaterialShaderGraphGpuProgram(graphModule.compileMaterialShaderGraph(graph));
    const uniform = compiled.uniforms.find((entry) => entry.shaderGraphSocket === 'Position');
    assert.ok(uniform);
    const material = new THREE.MeshStandardMaterial();
    material.userData.shaderGraph = graph;
    graphModule.applyMaterialShaderGraphToMaterial(material, { THREE });
    const shader = {
        uniforms: {},
        vertexShader: '#include <common>\nvoid main() {\n#include <beginnormal_vertex>\n#include <begin_vertex>\n#include <project_vertex>\n}',
        fragmentShader: '#include <common>\nvoid main() {\nvec4 diffuseColor = vec4( diffuse, opacity );\n#include <normal_fragment_maps>\n}'
    };
    material.onBeforeCompile(shader, null);
    const mesh = new THREE.Group();
    const bone = new THREE.Bone();
    bone.name = 'Hand';
    mesh.add(bone);
    const actor = { uuid: 'actor', mesh, enabled: true };
    const uploads = [];
    const renderer = { getContext: () => ({}) };
    const program = { getUniforms: () => ({
        setValue(_gl, name, value) {
            if (name === uniform.name) uploads.push(value.toArray());
        }
    }) };
    for (const x of [0.25, 0.75, 1.25]) {
        bone.position.x = x;
        graphModule.updateMaterialShaderGraphObjectDataUniforms(material, null, null, renderer, program, {
            THREE, engine: { gameObjects: [actor] }, elapsedTime: x
        });
    }
    assert.deepEqual(uploads, [[0.25, 0, 0], [0.75, 0, 0], [1.25, 0, 0]]);
});

test('Water Ripple compiles a configurable data-texture-backed procedural ripple pool', async () => {
    const graphModule = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = createWaterRippleGraph(graphModule);
    const program = graphModule.compileMaterialShaderGraphGpuProgram(
        graphModule.compileMaterialShaderGraph(graph)
    );

    assert.equal(program.supported, true);
    assert.match(program.expressions.normal.code, /shaderGraphWaterRippleNormal_water/);
    assert.equal(program.helpers.includes('geometryData'), true);
    assert.equal(program.uniforms.filter((uniform) => uniform.shaderGraphSource === 'waterRipple').length, 2);
    assert.equal(program.uniforms.some((uniform) => uniform.key === 'rippleData' && uniform.type === 'sampler2D'), true);
    assert.equal(program.uniforms.some((uniform) => uniform.key === 'rippleCount' && uniform.type === 'float'), true);
    assert.equal(program.uniforms.some((uniform) => uniform.key === 'linearVelocity' && uniform.type === 'vec2'), true);
    assert.equal(program.uniforms.some((uniform) => uniform.shaderGraphSource === 'time'), true);
    assert.equal(program.helperDeclarations.some((source) => /sin\( phase \)/.test(source)), true);
    assert.equal(program.helperDeclarations.some((source) => /i < 100/.test(source)), true);
    assert.equal(program.helperDeclarations.some((source) => /smoothstep\( 0\.0, fadeInDuration, age \)/.test(source)), true);
    assert.equal(program.helperDeclarations.some((source) => /fadeOutStart \+ fadeOutDuration/.test(source)), true);
    assert.equal(program.helperDeclarations.some((source) => /impact\.xyz \+ rippleFlowVelocityWorld \* age/.test(source)), true);
    assert.equal(program.helperDeclarations.some((source) => /vec3\( 1\.0, 0\.0, 0\.0 \)/.test(source)), true);
    assert.equal(program.helperDeclarations.some((source) => /dFdx\( surfaceUv \)/.test(source)), false);
});

test('Water Ripple UV flow follows local UV orientation with adaptive world-speed correction', async () => {
    const graphModule = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = createWaterRippleGraph(graphModule);
    const rippleNode = graph.nodes.find((node) => node.id === 'water');
    rippleNode.linearVelocity = [0.75, -0.25];
    rippleNode.followUvFlow = true;

    const program = graphModule.compileMaterialShaderGraphGpuProgram(
        graphModule.compileMaterialShaderGraph(graph)
    );
    const helper = program.helperDeclarations.find((source) => /shaderGraphWaterRippleNormal_water/.test(source));
    const velocityUniform = program.uniforms.find((uniform) => uniform.key === 'linearVelocity');

    assert.equal(program.supported, true);
    assert.equal(program.usesUv, true);
    assert.ok(velocityUniform);
    assert.deepEqual(velocityUniform.value, [0.75, -0.25]);
    assert.match(program.expressions.normal.code, /vUv, u_water_linear_velocity/);
    assert.match(helper, /dFdx\( surfacePositionWorld \)/);
    assert.match(helper, /dFdx\( surfaceUv \)/);
    assert.match(helper, /uvDeterminant/);
    assert.match(helper, /normalize\( rippleFlowDirection \) \* rippleFlowSpeed/);
});

test('Water Ripple Linear Velocity input accepts a linked vector expression', async () => {
    const graphModule = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = createWaterRippleGraph(graphModule);
    graph.nodes.push(
        { id: 'flow-x', type: 'value', value: 2, outputs: ['Value'] },
        { id: 'flow-y', type: 'value', value: -1, outputs: ['Value'] },
        { id: 'flow-vector', type: 'combineXYZ', inputs: ['X', 'Y', 'Z'], outputs: ['Vector'] }
    );
    graph.links.push(
        { from: 'flow-x', fromSocket: 'Value', to: 'flow-vector', toSocket: 'X' },
        { from: 'flow-y', fromSocket: 'Value', to: 'flow-vector', toSocket: 'Y' },
        { from: 'flow-vector', fromSocket: 'Vector', to: 'water', toSocket: 'Linear Velocity' }
    );

    const program = graphModule.compileMaterialShaderGraphGpuProgram(
        graphModule.compileMaterialShaderGraph(graph)
    );

    assert.equal(program.supported, true);
    assert.equal(program.uniforms.some((uniform) => uniform.nodeId === 'water' && uniform.key === 'linearVelocity'), false);
    assert.equal(program.uniforms.some((uniform) => uniform.nodeId === 'flow-x' && uniform.key === 'value'), true);
    assert.equal(program.uniforms.some((uniform) => uniform.nodeId === 'flow-y' && uniform.key === 'value'), true);
    assert.match(program.expressions.normal.code, /u_flow_x_value/);
    assert.match(program.expressions.normal.code, /u_flow_y_value/);
});

test('Water Ripple texture input emits the reduced one-sample shader path', async () => {
    const graphModule = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = createWaterRippleGraph(graphModule, '4');
    graph.nodes.push({
        id: 'ripple-normal',
        type: 'imageTexture',
        path: 'textures/ripple-normal.png',
        tiling: [1, 1],
        offset: [0, 0],
        inputs: ['Vector', 'Tiling', 'Offset'],
        outputs: ['Color', 'Alpha', 'R', 'G', 'B']
    });
    graph.links.push({
        from: 'ripple-normal',
        fromSocket: 'Color',
        to: 'water',
        toSocket: 'Ripple Texture'
    });
    graph.links.push({ from: 'water', fromSocket: 'Color', to: 'surface', toSocket: 'Base Color' });

    const program = graphModule.compileMaterialShaderGraphGpuProgram(
        graphModule.compileMaterialShaderGraph(graph)
    );
    const helper = program.helperDeclarations.find((source) => /shaderGraphWaterRippleNormal_water/.test(source));
    const colorHelper = program.helperDeclarations.find((source) => /shaderGraphWaterRippleColor_water/.test(source));

    assert.equal(program.supported, true);
    assert.ok(helper);
    assert.ok(colorHelper);
    assert.match(helper, /texture2D\( u_ripple_normal_path, rippleUv \)/);
    assert.match(helper, /i < 4/);
    assert.doesNotMatch(helper, /sin\(/);
    assert.doesNotMatch(helper, /pow\(/);
    assert.doesNotMatch(helper, /length\( planarOffset \)/);
    assert.equal((helper.match(/texture2D\( u_ripple_normal_path/g) || []).length, 1);
    assert.match(program.expressions.baseColor.code, /shaderGraphWaterRippleColor_water/);
    assert.match(colorHelper, /vec3 rippleColor = vec3\( 1\.0 \)/);
    assert.match(colorHelper, /textureSample\.a \* lifetimeFade \* edgeFade/);
    assert.match(colorHelper, /rippleColor = mix\( rippleColor, textureColor, coverage \)/);
    const rippleSampler = program.uniforms.find((uniform) => uniform.type === 'sampler2D' && uniform.nodeId === 'ripple-normal');
    assert.ok(rippleSampler);
    assert.equal(rippleSampler.mapProp, 'normalMap');
    assert.equal(rippleSampler.repeatWrapping, false);
});

test('Water Ripple Color stays white when Ripple Texture is disconnected', async () => {
    const graphModule = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = createWaterRippleGraph(graphModule);
    graph.links.push({ from: 'water', fromSocket: 'Color', to: 'surface', toSocket: 'Base Color' });

    const program = graphModule.compileMaterialShaderGraphGpuProgram(
        graphModule.compileMaterialShaderGraph(graph)
    );

    assert.equal(program.supported, true);
    assert.equal(program.expressions.baseColor.code, 'vec3( 1.0 )');
    assert.equal(program.helperDeclarations.some((source) => /shaderGraphWaterRippleColor_water/.test(source)), false);
});

test('Water Ripple adds its procedural normal after an existing normal map', async () => {
    const graphModule = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = createWaterRippleGraph(graphModule);
    graph.nodes.push(
        {
            id: 'water-normal-texture',
            type: 'imageTexture',
            path: 'textures/water-normal.png',
            tiling: [2, 2],
            offset: [0, 0],
            inputs: ['Vector', 'Tiling', 'Offset'],
            outputs: ['Color', 'Alpha', 'R', 'G', 'B']
        },
        {
            id: 'water-normal-map',
            type: 'normalMap',
            strength: 0.75,
            space: 'Tangent',
            inputs: ['Color', 'Strength'],
            outputs: ['Normal']
        }
    );
    graph.links.push(
        { from: 'water-normal-texture', fromSocket: 'Color', to: 'water-normal-map', toSocket: 'Color' },
        { from: 'water-normal-map', fromSocket: 'Normal', to: 'water', toSocket: 'Normal' }
    );

    const program = graphModule.compileMaterialShaderGraphGpuProgram(
        graphModule.compileMaterialShaderGraph(graph)
    );

    assert.equal(program.supported, true);
    assert.match(program.expressions.normal.code, /shaderGraphTangentSpaceNormal/);
    assert.match(program.expressions.normal.code, /texture2D\( u_water_normal_texture_path/);
    assert.match(program.expressions.normal.code, /shaderGraphWaterRippleNormal_water/);
    assert.equal(program.uniforms.some((uniform) => uniform.type === 'sampler2D'), true);
});

test('Water Ripple uploads more than eight live impacts through one data texture', async () => {
    const graphModule = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const THREE = await import(pathToFileURL(path.resolve('engine/Runtime.js')).href);
    const graph = createWaterRippleGraph(graphModule);
    const material = new THREE.MeshStandardMaterial();
    material.userData.shaderGraph = graph;
    graphModule.applyMaterialShaderGraphToMaterial(material, { THREE });

    const shader = {
        uniforms: {},
        vertexShader: '#include <common>\nvoid main() {\n#include <beginnormal_vertex>\n#include <begin_vertex>\n#include <project_vertex>\n}',
        fragmentShader: '#include <common>\nvoid main() {\nvec4 diffuseColor = vec4( diffuse, opacity );\n#include <normal_fragment_maps>\n}'
    };
    material.onBeforeCompile(shader, null);
    graphModule.updateMaterialShaderGraphTimeUniforms(material, 1, 1 / 60, null, null, { THREE });

    for (let index = 1; index <= 9; index += 1) {
        graphModule.addMaterialShaderGraphWaterRipple(material, { x: index, y: 0, z: 0 }, {
            startTime: 1,
            radius: 10,
            strength: 0.1,
            frequency: 3,
            speed: 1,
            falloff: 1.5,
            fadeInDuration: 0.1,
            fadeOutDuration: 1.25,
            THREE
        });
    }

    const state = material.userData._shaderGraphWaterRippleState.nodes.water;
    assert.equal(state.ripples.length, 9);
    const dataUniform = material.userData._shaderGraphGpuProgram.uniforms
        .find((uniform) => uniform.shaderGraphSource === 'waterRipple' && uniform.key === 'rippleData');
    const countUniform = material.userData._shaderGraphGpuProgram.uniforms
        .find((uniform) => uniform.shaderGraphSource === 'waterRipple' && uniform.key === 'rippleCount');
    assert.ok(dataUniform);
    assert.ok(countUniform);
    assert.equal(shader.uniforms[countUniform.name].value, 9);
    assert.equal(shader.uniforms[dataUniform.name].value.image.data.length, 100 * 3 * 4);
    const cachedDataTexture = shader.uniforms[dataUniform.name].value;
    graphModule.updateMaterialShaderGraphWaterRippleUniforms(material, null, null, { THREE });
    assert.equal(shader.uniforms[dataUniform.name].value, cachedDataTexture);
    assert.match(shader.fragmentShader, /uniform sampler2D u_water_ripple_data/);
    assert.match(shader.fragmentShader, /normal = shaderGraphWaterRippleNormal_water/);
});

test('Water Ripple preserves the ninth impact and removes ripples only after Fade Out', async () => {
    const graphModule = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const THREE = await import(pathToFileURL(path.resolve('engine/Runtime.js')).href);
    const graph = createWaterRippleGraph(graphModule);
    const rippleNode = graph.nodes.find((node) => node.id === 'water');
    rippleNode.fadeInDuration = 0.2;
    rippleNode.fadeOutDuration = 0.3;
    const material = new THREE.MeshStandardMaterial();
    material.userData.shaderGraph = graph;
    graphModule.applyMaterialShaderGraphToMaterial(material, { THREE });

    const shader = {
        uniforms: {},
        vertexShader: '#include <common>\nvoid main() {\n#include <beginnormal_vertex>\n#include <begin_vertex>\n#include <project_vertex>\n}',
        fragmentShader: '#include <common>\nvoid main() {\nvec4 diffuseColor = vec4( diffuse, opacity );\n#include <normal_fragment_maps>\n}'
    };
    material.onBeforeCompile(shader, null);

    for (let index = 0; index < 8; index += 1) {
        graphModule.addMaterialShaderGraphWaterRipple(material, [index, 0, 0], {
            startTime: 1,
            radius: 10,
            speed: 1,
            fadeInDuration: 0.2,
            fadeOutDuration: 0.3,
            THREE
        });
    }
    graphModule.addMaterialShaderGraphWaterRipple(material, [9, 0, 0], {
        startTime: 1.1,
        radius: 10,
        speed: 1,
        fadeInDuration: 0.2,
        fadeOutDuration: 0.3,
        THREE
    });

    const state = material.userData._shaderGraphWaterRippleState.nodes.water;
    assert.equal(state.ripples.length, 9);
    assert.match(shader.fragmentShader, /fadeInDuration/);
    assert.match(shader.fragmentShader, /fadeOutDuration/);

    graphModule.updateMaterialShaderGraphWaterRippleUniforms(material, null, null, {
        THREE,
        elapsedTime: 11.5
    });
    assert.equal(state.ripples.length, 0);
});

test('Water Ripple applies its configurable total cap by camera distance and clears history', async () => {
    const graphModule = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = createWaterRippleGraph(graphModule, '4');
    const material = { userData: { shaderGraph: graph } };

    const program = graphModule.compileMaterialShaderGraphGpuProgram(
        graphModule.compileMaterialShaderGraph(graph)
    );
    assert.equal(program.helperDeclarations.some((source) => /i < 4/.test(source)), true);

    for (let index = 0; index < 5; index += 1) {
        graphModule.addMaterialShaderGraphWaterRipple(material, [index, 0, 0], {
            startTime: 1,
            radius: 10,
            speed: 1,
            fadeOutDuration: 1,
            camera: { position: { x: 0, y: 0, z: 0 } }
        });
    }

    assert.equal(material.userData._shaderGraphWaterRippleState.nodes.water.ripples.length, 4);
    assert.deepEqual(material.userData._shaderGraphWaterRippleState.nodes.water.ripples.map((ripple) => ripple.position[0]), [0, 1, 2, 3]);
    assert.equal(graphModule.clearMaterialShaderGraphWaterRipples(material), true);
    assert.deepEqual(material.userData._shaderGraphWaterRippleState.nodes, {});
});

test('Get Object Data automatically creates persistent water ripple history by tag', async () => {
    const graphModule = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const THREE = await import(pathToFileURL(path.resolve('engine/Runtime.js')).href);
    const graph = createWaterRippleGraph(graphModule);
    const rippleNode = graph.nodes.find((node) => node.id === 'water');
    rippleNode.contactDistance = 0.1;
    rippleNode.movementThreshold = 0.1;
    rippleNode.emitFrequency = 5;
    graph.nodes.push({
        id: 'objects',
        type: 'getObjectData',
        source: 'Tag',
        tag: 'water-interactor',
        maxObjects: '4',
        radiusMode: 'Fixed',
        radius: 0.25,
        inputs: [],
        outputs: ['Objects', 'Position', 'Velocity', 'Scale', 'Radius', 'Count']
    });
    graph.links.push({ from: 'objects', fromSocket: 'Objects', to: 'water', toSocket: 'Objects' });

    const material = new THREE.MeshStandardMaterial();
    material.userData.shaderGraph = graph;
    graphModule.applyMaterialShaderGraphToMaterial(material, { THREE });

    const waterMesh = new THREE.Group();
    const waterOwner = { uuid: 'water-owner', name: 'Water', mesh: waterMesh, tags: [] };
    waterMesh.userData.gameObject = waterOwner;
    waterMesh.updateMatrixWorld(true);

    const actorMesh = new THREE.Group();
    actorMesh.position.set(0, 1, 0);
    actorMesh.updateMatrixWorld(true);
    const actor = { uuid: 'actor', name: 'Actor', mesh: actorMesh, tags: ['water-interactor'], enabled: true };
    const engine = { gameObjects: [waterOwner, actor] };
    const update = (time) => graphModule.updateMaterialShaderGraphWaterRippleUniforms(material, null, null, {
        THREE,
        engine,
        object: waterMesh,
        elapsedTime: time,
        deltaTime: 0.1
    });

    update(1);
    assert.equal(material.userData._shaderGraphWaterRippleState.nodes.water.ripples.length, 0);

    actorMesh.position.set(0, 0.2, 0);
    actorMesh.updateMatrixWorld(true);
    update(2);
    let ripples = material.userData._shaderGraphWaterRippleState.nodes.water.ripples;
    assert.equal(ripples.length, 1);
    assert.deepEqual(ripples[0].position, [0, 0, 0]);
    assert.equal(ripples[0].radius, 3.25);

    actorMesh.position.set(0.25, 0.2, 0);
    actorMesh.updateMatrixWorld(true);
    update(2.3);
    ripples = material.userData._shaderGraphWaterRippleState.nodes.water.ripples;
    assert.equal(ripples.length, 2);

    actorMesh.position.set(0.5, -1, 0);
    actorMesh.updateMatrixWorld(true);
    update(3);
    ripples = material.userData._shaderGraphWaterRippleState.nodes.water.ripples;
    assert.equal(ripples.length, 3);
    assert.deepEqual(ripples.map((ripple) => ripple.startTime), [2, 2.3, 3]);
});

test('Water Ripple evaluates connected scalar inputs per object when a ripple is emitted', async () => {
    const graphModule = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const THREE = await import(pathToFileURL(path.resolve('engine/Runtime.js')).href);
    const graph = createWaterRippleGraph(graphModule);
    const rippleNode = graph.nodes.find((node) => node.id === 'water');
    rippleNode.contactDistance = 0.1;
    rippleNode.movementThreshold = 0.05;
    rippleNode.sizeInfluence = 0;
    graph.nodes.push(
        {
            id: 'objects',
            type: 'getObjectData',
            source: 'Tag',
            tag: 'dynamic-ripple',
            maxObjects: '1',
            radiusMode: 'Fixed',
            radius: 0.25,
            inputs: [],
            outputs: ['Objects', 'Position', 'Velocity', 'Speed', 'Scale', 'Radius', 'Count']
        },
        {
            id: 'speed-map',
            type: 'mapRange',
            fromMin: 0,
            fromMax: 2,
            toMin: 0.5,
            toMax: 4,
            clamp: true,
            mode: 'Linear',
            inputs: ['Value', 'From Min', 'From Max', 'To Min', 'To Max'],
            outputs: ['Result']
        },
        {
            id: 'emission-map',
            type: 'mapRange',
            fromMin: 0,
            fromMax: 2,
            toMin: 1,
            toMax: 10,
            clamp: true,
            mode: 'Linear',
            inputs: ['Value', 'From Min', 'From Max', 'To Min', 'To Max'],
            outputs: ['Result']
        },
        { id: 'limit', type: 'value', value: 2, inputs: [], outputs: ['Value'] },
        { id: 'radius', type: 'value', value: 5, inputs: [], outputs: ['Value'] }
    );
    graph.links.push(
        { from: 'objects', fromSocket: 'Objects', to: 'water', toSocket: 'Objects' },
        { from: 'objects', fromSocket: 'Speed', to: 'speed-map', toSocket: 'Value' },
        { from: 'objects', fromSocket: 'Velocity', to: 'emission-map', toSocket: 'Value' },
        { from: 'speed-map', fromSocket: 'Result', to: 'water', toSocket: 'Speed' },
        { from: 'emission-map', fromSocket: 'Result', to: 'water', toSocket: 'Emission Frequency' },
        { from: 'limit', fromSocket: 'Value', to: 'water', toSocket: 'Total Limit' },
        { from: 'radius', fromSocket: 'Value', to: 'water', toSocket: 'Radius' }
    );

    const program = graphModule.compileMaterialShaderGraphGpuProgram(graphModule.compileMaterialShaderGraph(graph));
    assert.equal(program.helperDeclarations.some((source) => /i < 256/.test(source)), true);

    const material = new THREE.MeshStandardMaterial();
    material.userData.shaderGraph = graph;
    graphModule.applyMaterialShaderGraphToMaterial(material, { THREE });
    const waterMesh = new THREE.Group();
    const waterOwner = { uuid: 'dynamic-water', mesh: waterMesh, tags: [] };
    waterMesh.userData.gameObject = waterOwner;
    waterMesh.updateMatrixWorld(true);
    const actorMesh = new THREE.Group();
    actorMesh.position.set(0, 0.2, 0);
    actorMesh.updateMatrixWorld(true);
    const actor = { uuid: 'dynamic-actor', mesh: actorMesh, tags: ['dynamic-ripple'], enabled: true };
    const engine = { gameObjects: [waterOwner, actor] };
    const update = (time) => graphModule.updateMaterialShaderGraphWaterRippleUniforms(material, null, null, {
        THREE,
        engine,
        object: waterMesh,
        camera: { position: { x: 0, y: 0, z: 0 } },
        elapsedTime: time
    });

    update(0);
    actorMesh.position.x = 0.1;
    actorMesh.updateMatrixWorld(true);
    update(0.05);
    assert.equal(material.userData._shaderGraphWaterRippleState.nodes.water.ripples.length, 1);

    const runtimeEmissionMap = material.userData.shaderGraph.nodes.find((node) => node.id === 'emission-map');
    runtimeEmissionMap.toMin = 0;
    runtimeEmissionMap.toMax = 0;
    actorMesh.position.x = 0.26;
    actorMesh.updateMatrixWorld(true);
    update(0.13);
    assert.equal(material.userData._shaderGraphWaterRippleState.nodes.water.ripples.length, 1);

    runtimeEmissionMap.toMin = 1;
    runtimeEmissionMap.toMax = 10;
    actorMesh.position.x = 0.52;
    actorMesh.updateMatrixWorld(true);
    update(0.26);
    actorMesh.position.x = 0.78;
    actorMesh.updateMatrixWorld(true);
    update(0.39);

    const nodeState = material.userData._shaderGraphWaterRippleState.nodes.water;
    assert.equal(nodeState.effectiveTotalLimit, 2);
    assert.equal(nodeState.dataTextureWidth, 256 * 3);
    assert.equal(nodeState.ripples.length, 2);
    assert.deepEqual(nodeState.ripples.map((ripple) => ripple.radius), [5, 5]);
    assert.deepEqual(nodeState.ripples.map((ripple) => ripple.speed), [0.5, 4]);
});

test('automatic ripple radius follows each tracked object bounds without per-frame bounds work', async () => {
    const graphModule = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const THREE = await import(pathToFileURL(path.resolve('engine/Runtime.js')).href);
    const graph = createWaterRippleGraph(graphModule);
    const rippleNode = graph.nodes.find((node) => node.id === 'water');
    rippleNode.sizeInfluence = 1;
    graph.nodes.push({
        id: 'objects',
        type: 'getObjectData',
        source: 'Tag',
        tag: 'floater',
        maxObjects: '4',
        radiusMode: 'Bounds',
        radius: 0.5,
        inputs: [],
        outputs: ['Objects', 'Position', 'Velocity', 'Scale', 'Radius', 'Count']
    });
    graph.links.push({ from: 'objects', fromSocket: 'Objects', to: 'water', toSocket: 'Objects' });

    const material = new THREE.MeshStandardMaterial();
    material.userData.shaderGraph = graph;
    graphModule.applyMaterialShaderGraphToMaterial(material, { THREE });

    const waterMesh = new THREE.Group();
    const waterOwner = { uuid: 'water-bounds', mesh: waterMesh, tags: [] };
    waterMesh.userData.gameObject = waterOwner;
    waterMesh.updateMatrixWorld(true);
    const smallMesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1));
    const largeMesh = new THREE.Mesh(new THREE.BoxGeometry(4, 1, 1));
    largeMesh.position.x = 5;
    smallMesh.updateMatrixWorld(true);
    largeMesh.updateMatrixWorld(true);
    const small = { uuid: 'small', mesh: smallMesh, tags: ['floater'], enabled: true };
    const large = { uuid: 'large', mesh: largeMesh, tags: ['floater'], enabled: true };

    graphModule.updateMaterialShaderGraphWaterRippleUniforms(material, null, null, {
        THREE,
        engine: { gameObjects: [waterOwner, small, large] },
        object: waterMesh,
        elapsedTime: 1,
        deltaTime: 1 / 60
    });
    const radii = material.userData._shaderGraphWaterRippleState.nodes.water.ripples
        .map((ripple) => ripple.radius)
        .sort((a, b) => a - b);
    assert.equal(radii.length, 2);
    assert.ok(radii[1] > radii[0] + 1);
});

test('Engine render binding updates automatic object data and water history in built runtime path', async () => {
    const source = await fs.readFile(path.resolve('engine/core/Engine.js'), 'utf8');
    assert.match(source, /node\.onBeforeRender = \(renderer, scene, camera, geometry, material, group\)/);
    assert.match(source, /updateShaderGraphRuntimeUniforms\(renderer, camera, material, group, null\)/);
    assert.match(source, /updateMaterialShaderGraphObjectDataUniforms\(material, node, camera, renderer, program/);
    assert.match(source, /updateMaterialShaderGraphWaterRippleUniforms\(material, renderer, program, \{/);
    assert.match(source, /engine: this/);
    assert.match(source, /object: node/);
});

test('Object scripting API sends the current engine time and impact data to water materials', async () => {
    const source = await fs.readFile(path.resolve('engine/core/api/ObjectAPI.js'), 'utf8');
    const sourceWithoutImports = source.replace(/^import[\s\S]*?;\s*/gm, '');
    const stubs = `
export const waterRippleCalls = [];
const THREE = {};
class SceneQueryService { constructor() {} }
class TransformOpsService { constructor() {} }
class BoneObject {}
function installPythonKeywordArgumentSupport() {}
function clearMaterialShaderGraphWaterRipples() { return true; }
function addMaterialShaderGraphWaterRipple(material, position, options) {
    waterRippleCalls.push({ material, position, options });
    return 1;
}`;
    const objectApiModule = await import(`data:text/javascript;charset=utf-8,${encodeURIComponent(`${stubs}\n${sourceWithoutImports}`)}`);
    const material = { userData: {} };
    const mesh = { isMesh: true, geometry: {}, material, userData: {} };
    const root = { isObject3D: true, traverse(visitor) { visitor(mesh); } };
    const target = { mesh: root };
    const api = new objectApiModule.ObjectAPI({ time: { elapsedTime: 12.5 } });

    const affected = api.addWaterRipple(target, { x: 2, y: 1, z: -3 }, {
        radius: 4,
        strength: 0.4,
        frequency: 2.5,
        speed: 3,
        falloff: 1.25
    });

    assert.equal(affected, 1);
    assert.equal(objectApiModule.waterRippleCalls.length, 1);
    assert.equal(objectApiModule.waterRippleCalls[0].material, material);
    assert.deepEqual(objectApiModule.waterRippleCalls[0].position, { x: 2, y: 1, z: -3 });
    assert.equal(objectApiModule.waterRippleCalls[0].options.startTime, 12.5);
    assert.equal(objectApiModule.waterRippleCalls[0].options.radius, 4);
});

test('Shader Nodes documentation covers the movement-driven Water Ripple graph', async () => {
    const [overview, mapRange, waterRipple, docsIndex, sidebar, materials] = await Promise.all([
        fs.readFile(path.resolve('Documentation/site/docs/shader-nodes/index.md'), 'utf8'),
        fs.readFile(path.resolve('Documentation/site/docs/shader-nodes/map-range.md'), 'utf8'),
        fs.readFile(path.resolve('Documentation/site/docs/shader-nodes/water-ripple.md'), 'utf8'),
        fs.readFile(path.resolve('Documentation/site/docs/index.md'), 'utf8'),
        fs.readFile(path.resolve('Documentation/site/docs/.vitepress/config.mjs'), 'utf8'),
        fs.readFile(path.resolve('Documentation/site/docs/engine/materials.md'), 'utf8')
    ]);

    assert.match(overview, /Get Object Data > Speed[\s\S]*Map Range > Result[\s\S]*Water Ripple > Emission Frequency/);
    assert.match(mapRange, /t = \(Value - From Min\) \/ \(From Max - From Min\)/);
    assert.match(mapRange, /When it is connected directly to `Map Range > Value`, EDGE converts it to speed/);
    assert.match(mapRange, /a result of `0` disables all new automatic ripples/);
    assert.match(waterRipple, /The pictured configuration connects `Velocity`/);
    assert.match(waterRipple, /`Move Threshold` \| `0`/);
    assert.match(waterRipple, /displayed fallback value `1` is ignored while linked/);
    assert.match(waterRipple, /## Linear Velocity and River Current/);
    assert.match(waterRipple, /adaptive correction means `\[1, 0\]` remains approximately one world unit per second/);
    assert.match(waterRipple, /does not add another texel to each ripple record/);
    assert.match(docsIndex, /## Shader Nodes/);
    assert.match(sidebar, /text: 'Shader Nodes'/);
    assert.match(sidebar, /link: '\/shader-nodes\/map-range'/);
    assert.match(materials, /\[Water Ripple Shader Node\]\(\/shader-nodes\/water-ripple\)/);
});

test('built documentation contains Shader Nodes pages and search entries', async () => {
    const distRoot = path.resolve('Documentation/site/docs/.vitepress/dist');
    const [overviewPage, mapRangePage, waterRipplePage, chunkNames] = await Promise.all([
        fs.readFile(path.join(distRoot, 'shader-nodes/index.html'), 'utf8'),
        fs.readFile(path.join(distRoot, 'shader-nodes/map-range.html'), 'utf8'),
        fs.readFile(path.join(distRoot, 'shader-nodes/water-ripple.html'), 'utf8'),
        fs.readdir(path.join(distRoot, 'assets/chunks'))
    ]);
    const searchChunkName = chunkNames.find((name) => name.startsWith('@localSearchIndexroot.') && name.endsWith('.js'));

    assert.ok(searchChunkName, 'VitePress local search index must exist');
    const searchIndex = await fs.readFile(path.join(distRoot, 'assets/chunks', searchChunkName), 'utf8');
    assert.match(overviewPage, /Shader Nodes/);
    assert.match(mapRangePage, /Map Range Shader Node/);
    assert.match(waterRipplePage, /Water Ripple Shader Node/);
    assert.match(waterRipplePage, /Linear Velocity and River Current/);
    assert.match(waterRipplePage, /Follow UV Map/);
    assert.match(searchIndex, /shader-nodes\/map-range/);
    assert.match(searchIndex, /shader-nodes\/water-ripple/);
    assert.match(searchIndex, /Linear Velocity/);
});
