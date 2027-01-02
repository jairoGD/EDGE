const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

function makeTestColor(r = 0, g = 0, b = 0) {
    return {
        r,
        g,
        b,
        setRGB(nextR, nextG, nextB) {
            this.r = nextR;
            this.g = nextG;
            this.b = nextB;
        },
        set(hex) {
            const value = String(hex || '#000000').replace(/^#/, '');
            this.r = parseInt(value.slice(0, 2), 16) / 255;
            this.g = parseInt(value.slice(2, 4), 16) / 255;
            this.b = parseInt(value.slice(4, 6), 16) / 255;
        },
        getHexString() {
            const part = (component) => Math.round(Math.max(0, Math.min(1, component)) * 255).toString(16).padStart(2, '0');
            return `${part(this.r)}${part(this.g)}${part(this.b)}`;
        }
    };
}

function assertColorApprox(color, expected, epsilon = 0.01) {
    assert.ok(Math.abs(color.r - expected.r) <= epsilon, `expected r ${color.r} to be near ${expected.r}`);
    assert.ok(Math.abs(color.g - expected.g) <= epsilon, `expected g ${color.g} to be near ${expected.g}`);
    assert.ok(Math.abs(color.b - expected.b) <= epsilon, `expected b ${color.b} to be near ${expected.b}`);
}

test('MaterialShaderGraph switches one live material between native lighting backends', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');

    class TestMaterial {
        constructor() {
            this.isMaterial = true;
            this.type = 'Material';
            this.name = 'Live material';
            this.uuid = 'stable-material-uuid';
            this.userData = {};
            this.color = makeTestColor(1, 1, 1);
            this.opacity = 1;
            this.transparent = false;
            this.depthWrite = true;
            this.blending = 1;
            this.map = null;
            this.alphaMap = null;
            this.aoMap = null;
            this.emissiveMap = null;
            this.emissive = makeTestColor(0, 0, 0);
            this.onBeforeCompile = () => {};
            this.customProgramCacheKey = () => this.type;
            this.version = 0;
            this.disposeCount = 0;
        }

        set needsUpdate(value) {
            if (value) this.version += 1;
        }

        dispose() {
            this.disposeCount += 1;
        }
    }

    class MeshBasicMaterial extends TestMaterial {
        constructor() {
            super();
            this.type = 'MeshBasicMaterial';
            this.isMeshBasicMaterial = true;
        }
    }

    class MeshStandardMaterial extends TestMaterial {
        constructor() {
            super();
            this.type = 'MeshStandardMaterial';
            this.isMeshStandardMaterial = true;
            this.defines = { STANDARD: '' };
            this.roughness = 1;
            this.metalness = 0;
        }
    }

    class MeshPhysicalMaterial extends MeshStandardMaterial {
        constructor() {
            super();
            this.type = 'MeshPhysicalMaterial';
            this.isMeshPhysicalMaterial = true;
        }
    }

    class MeshPhongMaterial extends TestMaterial {
        constructor() {
            super();
            this.type = 'MeshPhongMaterial';
            this.isMeshPhongMaterial = true;
            this.specular = makeTestColor(0.067, 0.067, 0.067);
            this.shininess = 30;
        }
    }

    class MeshLambertMaterial extends TestMaterial {
        constructor() {
            super();
            this.type = 'MeshLambertMaterial';
            this.isMeshLambertMaterial = true;
        }
    }

    class MeshToonMaterial extends TestMaterial {
        constructor() {
            super();
            this.type = 'MeshToonMaterial';
            this.isMeshToonMaterial = true;
            this.defines = { TOON: '' };
            this.toonLightThreshold = 0.7;
        }
    }

    const THREERef = {
        MeshBasicMaterial,
        MeshStandardMaterial,
        MeshPhysicalMaterial,
        MeshPhongMaterial,
        MeshLambertMaterial,
        MeshToonMaterial
    };
    const graph = mod.createMaterialShaderGraphFromTexturePaths({}, {
        baseColor: '#cc6633',
        roughness: 0.25,
        metalness: 0.4
    });
    const surface = graph.nodes.find((node) => node.type === 'principledBsdf');
    surface.specular = 0.8;
    surface.shininess = 72;
    surface.shadowThreshold = 0.42;

    const material = new MeshBasicMaterial();
    const originalReference = material;

    const applyMode = (mode) => {
        surface.shadingModel = mode;
        material.userData.shaderGraph = graph;
        mod.applyMaterialShaderGraphToMaterial(material, {
            THREE: THREERef,
            disposeTextures: false
        });
        assert.equal(material, originalReference);
    };

    applyMode('phong');
    assert.equal(material.type, 'MeshPhongMaterial');
    assert.equal(material.isMeshPhongMaterial, true);
    assert.equal(material.isMeshBasicMaterial, undefined);
    assert.equal(material.shininess, 72);
    assertColorApprox(material.specular, { r: 0.8, g: 0.8, b: 0.8 });

    const surfaceLink = graph.links.find((link) => link.toSocket === 'Surface');
    graph.links = graph.links.filter((link) => link !== surfaceLink);
    material.userData.shaderGraph = graph;
    mod.applyMaterialShaderGraphToMaterial(material, { THREE: THREERef, disposeTextures: false });
    assert.equal(material.type, 'MeshStandardMaterial');

    graph.links.push(surfaceLink);
    applyMode('phong');
    assert.equal(material.type, 'MeshPhongMaterial');
    assert.equal(material.isMeshPhongMaterial, true);

    applyMode('lambert');
    assert.equal(material.type, 'MeshLambertMaterial');
    assert.equal(material.isMeshLambertMaterial, true);
    assert.equal(material.isMeshPhongMaterial, undefined);

    applyMode('toon');
    assert.equal(material.type, 'MeshToonMaterial');
    assert.equal(material.isMeshToonMaterial, true);
    assert.equal(material.toonLightThreshold, 0.42);

    applyMode('pbr');
    assert.equal(material.type, 'MeshStandardMaterial');
    assert.equal(material.isMeshStandardMaterial, true);
    assert.equal(material.isMeshToonMaterial, undefined);
    assert.equal(material.roughness, 0.25);
    assert.equal(material.metalness, 0.4);
    assert.equal(material.name, 'Live material');
    assert.equal(material.uuid, 'stable-material-uuid');
    assert.equal(material.disposeCount, 6);
});

test('MaterialShaderGraph applies connected texture links and clears disconnected maps', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const loadCalls = [];
    const material = {
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    {
                        id: mod.MATERIAL_OUTPUT_NODE_ID,
                        type: 'output',
                        inputs: [...mod.MATERIAL_OUTPUT_INPUTS]
                    },
                    {
                        id: 'image-texture-map',
                        type: 'imageTexture',
                        mapProp: 'map',
                        path: 'textures/albedo.png',
                        outputs: ['Color', 'Alpha']
                    },
                    {
                        id: 'image-texture-normalMap',
                        type: 'imageTexture',
                        mapProp: 'normalMap',
                        path: 'textures/normal.png',
                        outputs: ['Color', 'Alpha']
                    }
                ],
                links: [
                    {
                        from: 'image-texture-map',
                        fromSocket: 'Color',
                        to: mod.MATERIAL_OUTPUT_NODE_ID,
                        toSocket: 'Base Color'
                    }
                ]
            },
            standardTexturePaths: {
                map: 'textures/old-albedo.png',
                normalMap: 'textures/old-normal.png',
                lightMap: 'textures/old-light.png'
            }
        },
        color: makeTestColor(1, 0, 0),
        map: { isTexture: true, disposed: false, dispose() { this.disposed = true; } },
        normalMap: { isTexture: true, disposed: false, dispose() { this.disposed = true; } }
    };

    const loadedTextures = new Map();
    const paths = mod.applyMaterialShaderGraphToMaterial(material, {
        loadTexture(path, mapProp, options) {
            loadCalls.push({ path, mapProp, options });
            const texture = { isTexture: true, path };
            loadedTextures.set(path, texture);
            return texture;
        }
    });

    assert.deepEqual(paths, { map: 'textures/albedo.png' });
    assert.equal(material.map, loadedTextures.get('textures/albedo.png'));
    assert.equal(material.normalMap, null);
    assert.equal(material.color.r, 1);
    assert.equal(material.color.g, 1);
    assert.equal(material.color.b, 1);
    assert.deepEqual(material.userData.standardTexturePaths, { map: 'textures/albedo.png' });
    assert.equal(material.needsUpdate, true);
    assert.equal(material.uniformsNeedUpdate, true);
    assert.equal(loadCalls.find((entry) => entry.path === 'textures/albedo.png').options.repeatWrapping, true);
});

test('MaterialShaderGraph keeps standardTexturePaths empty for GPU-only mapped textures', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const material = {
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: 'uv', type: 'uvMap', outputs: ['UV'], uvChannel: 'UV0' },
                    { id: 'mapping', type: 'mapping', inputs: ['Vector', 'Location', 'Rotation', 'Scale'], outputs: ['Vector'], location: [2, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
                    { id: 'image', type: 'imageTexture', path: 'textures/stage/grass.png', inputs: ['Vector', 'Tiling', 'Offset'], outputs: ['Color', 'Alpha'] },
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] }
                ],
                links: [
                    { from: 'uv', fromSocket: 'UV', to: 'mapping', toSocket: 'Vector' },
                    { from: 'mapping', fromSocket: 'Vector', to: 'image', toSocket: 'Vector' },
                    { from: 'image', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
                ]
            },
            standardTexturePaths: {
                map: 'textures/old-grass.png'
            }
        },
        color: makeTestColor(1, 1, 1),
        map: null
    };

    mod.applyMaterialShaderGraphToMaterial(material, {
        loadTexture(pathValue) {
            return { isTexture: true, path: pathValue };
        }
    });

    assert.equal(material.map, null);
    assert.equal(material.userData.standardTexturePaths, undefined);
});

test('applyShaderGraphMaterialState applies scene-loaded graph without editor state', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const texture = { isTexture: true, path: 'textures/albedo.png' };
    const material = {
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    { id: 'image', type: 'imageTexture', path: 'textures/albedo.png', outputs: ['Color', 'Alpha'] }
                ],
                links: [
                    { from: 'image', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
                ]
            }
        },
        color: makeTestColor(0, 0, 0),
        map: null,
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false
    };

    const loaded = [];
    mod.applyShaderGraphMaterialState(material, {
        loadTexture(path, mapProp) {
            loaded.push([path, mapProp]);
            return texture;
        }
    });

    assert.equal(material.map, texture);
    assert.deepEqual(loaded, [['textures/albedo.png', 'map']]);

    mod.applyShaderGraphMaterialState(material, {
        graph: {
            version: 1,
            nodes: [
                { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                { id: 'rgb', type: 'rgb', color: '#336699', outputs: ['Color'] }
            ],
            links: [
                { from: 'rgb', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
            ]
        },
        loadTexture(path, mapProp) {
            loaded.push([path, mapProp]);
            return texture;
        }
    });

    assert.equal(material.map, null);
    assert.equal(Math.round(material.color.r * 255), 51);
    assert.equal(Math.round(material.color.g * 255), 102);
    assert.equal(Math.round(material.color.b * 255), 153);
});

test('MaterialShaderGraph infers map property from Material Output input socket', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'custom-image', type: 'imageTexture', path: 'textures/rough.png', outputs: ['Color'] }
        ],
        links: [
            { from: 'custom-image', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Roughness' }
        ]
    };

    assert.deepEqual(mod.getMaterialShaderGraphTexturePaths(graph), {
        roughnessMap: 'textures/rough.png'
    });
});

test('MaterialShaderGraph separates native texture paths from GPU-only mapped textures', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        nodes: [
            { id: 'uv', type: 'uvMap', outputs: ['UV'], uvChannel: 'UV0' },
            { id: 'mapping', type: 'mapping', inputs: ['Vector', 'Location', 'Rotation', 'Scale'], outputs: ['Vector'], location: [2, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
            { id: 'image', type: 'imageTexture', path: 'textures/stage/grass.png', inputs: ['Vector', 'Tiling', 'Offset'], outputs: ['Color', 'Alpha'] },
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] }
        ],
        links: [
            { from: 'uv', fromSocket: 'UV', to: 'mapping', toSocket: 'Vector' },
            { from: 'mapping', fromSocket: 'Vector', to: 'image', toSocket: 'Vector' },
            { from: 'image', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
        ]
    };

    assert.deepEqual(mod.getMaterialShaderGraphTexturePaths(graph), {
        map: 'textures/stage/grass.png'
    });
    assert.deepEqual(mod.getMaterialShaderGraphNativeTexturePaths(graph), {});
});

test('MaterialShaderGraph applies RGB node to material base color', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const material = {
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    { id: 'rgb-red', type: 'rgb', color: '#ff2200', outputs: ['Color'] }
                ],
                links: [
                    { from: 'rgb-red', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
                ]
            }
        },
        color: makeTestColor()
    };

    mod.applyMaterialShaderGraphToMaterial(material);

    assert.equal(material.color.r, 1);
    assert.equal(Math.round(material.color.g * 255), 34);
    assert.equal(material.color.b, 0);
    assert.notEqual(material.needsUpdate, true);
});

test('MaterialShaderGraph clears stale base color when output link is removed', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const material = {
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    { id: 'rgb-red', type: 'rgb', color: '#ff0000', outputs: ['Color'] }
                ],
                links: [
                    { from: 'rgb-red', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
                ]
            }
        },
        color: makeTestColor()
    };

    mod.applyMaterialShaderGraphToMaterial(material);

    assert.equal(material.color.r, 1);
    assert.equal(material.color.g, 0);
    assert.equal(material.color.b, 0);

    material.userData.shaderGraph.links = [];
    mod.applyMaterialShaderGraphToMaterial(material);

    assert.equal(material.color.r, 1);
    assert.equal(material.color.g, 1);
    assert.equal(material.color.b, 1);
});

test('MaterialShaderGraph clears stale scalar outputs when links are removed', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const material = {
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    { id: 'rough', type: 'value', value: 0.25, outputs: ['Value'] },
                    { id: 'metal', type: 'value', value: 0.75, outputs: ['Value'] },
                    { id: 'alpha', type: 'value', value: 0.35, outputs: ['Value'] }
                ],
                links: [
                    { from: 'rough', fromSocket: 'Value', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Roughness' },
                    { from: 'metal', fromSocket: 'Value', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Metalness' },
                    { from: 'alpha', fromSocket: 'Value', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Alpha' }
                ]
            }
        },
        color: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false
    };

    mod.applyMaterialShaderGraphToMaterial(material);

    assert.equal(material.roughness, 0.25);
    assert.equal(material.metalness, 0.75);
    assert.equal(material.opacity, 0.35);
    assert.equal(material.transparent, true);

    material.userData.shaderGraph.links = [];
    mod.applyMaterialShaderGraphToMaterial(material);

    assert.equal(material.roughness, 1);
    assert.equal(material.metalness, 0);
    assert.equal(material.opacity, 1);
    assert.equal(material.transparent, false);
});

test('MaterialShaderGraph mixes shader surfaces natively for scalar and color outputs', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const material = {
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    { id: 'mix', type: 'mixShader', factor: 0.25, inputs: ['Factor', 'Shader A', 'Shader B'], outputs: ['Shader'] },
                    { id: 'shaderA', type: 'principledBsdf', baseColor: '#ff0000', metallic: 0.2, roughness: 0.1, ior: 1.5, emission: '#000000', alpha: 1, ao: 1, inputs: ['Base Color', 'Metallic', 'Roughness', 'Normal', 'Emission', 'Alpha', 'AO'], outputs: ['BSDF'] },
                    { id: 'shaderB', type: 'principledBsdf', baseColor: '#0000ff', metallic: 0.6, roughness: 0.9, ior: 1.5, emission: '#000000', alpha: 1, ao: 1, inputs: ['Base Color', 'Metallic', 'Roughness', 'Normal', 'Emission', 'Alpha', 'AO'], outputs: ['BSDF'] }
                ],
                links: [
                    { from: 'shaderA', fromSocket: 'BSDF', to: 'mix', toSocket: 'Shader A' },
                    { from: 'shaderB', fromSocket: 'BSDF', to: 'mix', toSocket: 'Shader B' },
                    { from: 'mix', fromSocket: 'Shader', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
                ]
            }
        },
        color: makeTestColor(),
        emissive: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false
    };

    mod.applyMaterialShaderGraphToMaterial(material);

    assert.equal(Math.round(material.color.r * 255), 191);
    assert.equal(Math.round(material.color.g * 255), 0);
    assert.equal(Math.round(material.color.b * 255), 64);
    assert.equal(Math.abs(material.roughness - 0.3) < 0.0001, true);
    assert.equal(Math.abs(material.metalness - 0.3) < 0.0001, true);
});

test('MaterialShaderGraph clamps Mix Shader Add factor as a branch mask', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const material = {
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    { id: 'factor', type: 'value', value: 2, outputs: ['Value'] },
                    { id: 'mix', type: 'mixShader', mode: 'Add', factor: 0.5, inputs: ['Factor', 'Shader A', 'Shader B'], outputs: ['Shader'] },
                    { id: 'shaderA', type: 'principledBsdf', baseColor: '#804000', metallic: 0.1, roughness: 0.2, ior: 1.5, emission: '#000000', alpha: 0.4, ao: 0.5, inputs: ['Base Color', 'Metallic', 'Roughness', 'Normal', 'Emission', 'Alpha', 'AO'], outputs: ['BSDF'] },
                    { id: 'shaderB', type: 'principledBsdf', baseColor: '#204080', metallic: 0.3, roughness: 0.1, ior: 1.5, emission: '#000000', alpha: 0.2, ao: 0.1, inputs: ['Base Color', 'Metallic', 'Roughness', 'Normal', 'Emission', 'Alpha', 'AO'], outputs: ['BSDF'] }
                ],
                links: [
                    { from: 'factor', fromSocket: 'Value', to: 'mix', toSocket: 'Factor' },
                    { from: 'shaderA', fromSocket: 'BSDF', to: 'mix', toSocket: 'Shader A' },
                    { from: 'shaderB', fromSocket: 'BSDF', to: 'mix', toSocket: 'Shader B' },
                    { from: 'mix', fromSocket: 'Shader', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
                ]
            }
        },
        color: makeTestColor(),
        emissive: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false
    };

    mod.applyMaterialShaderGraphToMaterial(material);

    assert.equal(Math.round(material.color.r * 255), 32);
    assert.equal(Math.round(material.color.g * 255), 64);
    assert.equal(Math.round(material.color.b * 255), 128);
    assert.equal(Math.abs(material.roughness - 0.1) < 0.0001, true);
    assert.equal(Math.abs(material.metalness - 0.3) < 0.0001, true);
    assert.equal(Math.abs(material.opacity - 0.2) < 0.0001, true);
});

test('MaterialShaderGraph evaluates ColorRamp node for color and alpha', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const material = {
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    { id: 'value-half', type: 'value', value: 0.5, outputs: ['Value'] },
                    {
                        id: 'ramp',
                        type: 'colorRamp',
                        factor: 0,
                        colorRamp: {
                            colorMode: 'RGB',
                            interpolation: 'Linear',
                            hueInterpolation: 'Near',
                            min: 0,
                            max: 1,
                            selectedIndex: 0,
                            stops: [
                                { position: 0, color: '#000000', alpha: 0.25 },
                                { position: 1, color: '#ffffff', alpha: 0.75 }
                            ]
                        },
                        inputs: ['Factor'],
                        outputs: ['Color', 'Alpha']
                    }
                ],
                links: [
                    { from: 'value-half', fromSocket: 'Value', to: 'ramp', toSocket: 'Factor' },
                    { from: 'ramp', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' },
                    { from: 'ramp', fromSocket: 'Alpha', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Alpha' }
                ]
            }
        },
        color: makeTestColor(),
        opacity: 1,
        transparent: false
    };

    mod.applyMaterialShaderGraphToMaterial(material);

    assert.equal(Math.round(material.color.r * 255), 128);
    assert.equal(Math.round(material.color.g * 255), 128);
    assert.equal(Math.round(material.color.b * 255), 128);
    assert.equal(material.opacity, 0.5);
    assert.equal(material.transparent, true);
});

test('MaterialShaderGraph samples ColorRamp stop positions predictably', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const ramp = {
        colorMode: 'RGB',
        interpolation: 'Linear',
        hueInterpolation: 'Near',
        min: 0,
        max: 1,
        stops: [
            { position: 0.75, color: '#ffffff', alpha: 1 },
            { position: 0.25, color: '#00ff00', alpha: 1 }
        ]
    };

    const low = mod.evaluateColorRamp(ramp, 0);
    const middle = mod.evaluateColorRamp(ramp, 0.5);
    const high = mod.evaluateColorRamp(ramp, 1);

    assert.equal(Math.round(low.color.r * 255), 0);
    assert.equal(Math.round(low.color.g * 255), 255);
    assert.equal(Math.round(low.color.b * 255), 0);
    assert.equal(Math.round(middle.color.r * 255), 128);
    assert.equal(Math.round(middle.color.g * 255), 255);
    assert.equal(Math.round(middle.color.b * 255), 128);
    assert.equal(Math.round(high.color.r * 255), 255);
    assert.equal(Math.round(high.color.g * 255), 255);
    assert.equal(Math.round(high.color.b * 255), 255);
});

test('Shader editor allows Color Ramp pins to cross neighboring stops', () => {
    const source = fs.readFileSync(path.join(REPO_ROOT, 'engine/editor/ui/Panels.js'), 'utf8');

    assert.match(
        source,
        /const clampStopPosition = \(position, fallback = 0\) => clampShaderNumber\(position, 0, 1, fallback\);/
    );
    assert.match(source, /clampStopPosition\(rawPosition, currentRamp\.stops\[stopIndex\]\.position\)/);
    assert.match(source, /clampStopPosition\(Number\(posInput\.value\), currentRamp\.stops\[stopIndex\]\.position\)/);
    assert.doesNotMatch(source, /clampStopPositionForIndex/);
});

test('MaterialShaderGraph evaluates Float Curve node predictably', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'factor', type: 'value', value: 0.25, outputs: ['Value'] },
            { id: 'curve', type: 'floatCurve', curve: '0,0;0.5,1;1,0', inputs: ['Factor'], outputs: ['Value'] }
        ],
        links: [
            { from: 'factor', fromSocket: 'Value', to: 'curve', toSocket: 'Factor' },
            { from: 'curve', fromSocket: 'Value', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Roughness' }
        ]
    };

    const compiled = mod.compileMaterialShaderGraph(graph);

    assert.equal(Math.abs(compiled.outputValues.roughness.value - 0.5) < 0.0001, true);
});

test('MaterialShaderGraph applies ColorRamp to linked image texture pixels', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const previousDocument = global.document;
    const sourceTexture = {
        isTexture: true,
        name: 'mask',
        image: { width: 2, height: 1, complete: true },
        userData: { sourcePath: 'textures/mask.png' }
    };
    let lastImageData = null;
    global.document = {
        createElement(tagName) {
            assert.equal(tagName, 'canvas');
            return {
                width: 0,
                height: 0,
                getContext() {
                    return {
                        clearRect() {},
                        drawImage() {},
                        getImageData() {
                            return {
                                data: new Uint8ClampedArray([
                                    0, 0, 0, 255,
                                    255, 255, 255, 255
                                ])
                            };
                        },
                        putImageData(imageData) {
                            lastImageData = imageData;
                        }
                    };
                }
            };
        }
    };

    try {
        const material = {
            userData: {
                shaderGraph: {
                    version: 1,
                    nodes: [
                        { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                        { id: 'image', type: 'imageTexture', path: 'textures/mask.png', outputs: ['Color', 'Alpha'] },
                        {
                            id: 'ramp',
                            type: 'colorRamp',
                            factor: 0.5,
                            colorRamp: {
                                colorMode: 'RGB',
                                interpolation: 'Linear',
                                hueInterpolation: 'Near',
                                min: 0,
                                max: 1,
                                selectedIndex: 0,
                                stops: [
                                    { position: 0, color: '#ff0000', alpha: 1 },
                                    { position: 1, color: '#0000ff', alpha: 1 }
                                ]
                            },
                            inputs: ['Factor'],
                            outputs: ['Color', 'Alpha']
                        }
                    ],
                    links: [
                        { from: 'image', fromSocket: 'Color', to: 'ramp', toSocket: 'Factor' },
                        { from: 'ramp', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
                    ]
                }
            },
            color: makeTestColor(1, 0, 0),
            map: null
        };
        const THREERef = {
            CanvasTexture: class {
                constructor(canvas) {
                    this.image = canvas;
                    this.isTexture = true;
                    this.userData = {};
                }
            },
            SRGBColorSpace: 'srgb',
            sRGBEncoding: 'srgb-encoding'
        };

        const values = mod.getMaterialShaderGraphOutputValues(material);
        assert.equal(values.baseColor.kind, 'colorRampTexture');
        assert.equal(values.baseColor.value, 'textures/mask.png');
        assert.equal(values.baseColor.channel, 'Color');

        mod.applyMaterialShaderGraphToMaterial(material, {
            THREE: THREERef,
            loadTexture(path, mapProp, options = {}) {
                assert.equal(path, 'textures/mask.png');
                assert.equal(mapProp, 'map');
                assert.equal(typeof options.onLoad, 'function');
                return sourceTexture;
            }
        });

        assert.notEqual(material.map, sourceTexture);
        assert.equal(material.map.userData.colorRampGenerated, true);
        assert.equal(material.color.r, 1);
        assert.equal(material.color.g, 1);
        assert.equal(material.color.b, 1);
        assert.equal(lastImageData.data[0], 255);
        assert.equal(lastImageData.data[1], 0);
        assert.equal(lastImageData.data[2], 0);
        assert.equal(lastImageData.data[4], 0);
        assert.equal(lastImageData.data[5], 0);
        assert.equal(lastImageData.data[6], 255);
        assert.equal(material.map.needsUpdate, true);
    } finally {
        global.document = previousDocument;
    }
});

test('MaterialShaderGraph resolves texture paths through ColorRamp links', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'image', type: 'imageTexture', path: 'textures/stage/grass.png', outputs: ['Color', 'Alpha'] },
            {
                id: 'ramp',
                type: 'colorRamp',
                colorRamp: {
                    stops: [
                        { position: 0, color: '#000000', alpha: 1 },
                        { position: 1, color: '#ffffff', alpha: 1 }
                    ]
                },
                inputs: ['Factor'],
                outputs: ['Color', 'Alpha']
            }
        ],
        links: [
            { from: 'image', fromSocket: 'Color', to: 'ramp', toSocket: 'Factor' },
            { from: 'ramp', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
        ]
    };

    assert.deepEqual(mod.getMaterialShaderGraphTexturePaths(graph), {
        map: 'textures/stage/grass.png'
    });
});

test('MaterialShaderGraph keeps source texture visible while ColorRamp image loads', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const previousDocument = global.document;
    let deferredOnLoad = null;
    const sourceTexture = {
        isTexture: true,
        name: 'loading-mask',
        image: { width: 0, height: 0, complete: false },
        userData: { sourcePath: 'textures/loading-mask.png' }
    };
    global.document = {
        createElement(tagName) {
            assert.equal(tagName, 'canvas');
            return {
                width: 0,
                height: 0,
                getContext() {
                    return {
                        fillRect() {},
                        clearRect() {},
                        drawImage() {},
                        getImageData() {
                            return {
                                data: new Uint8ClampedArray([
                                    255, 255, 255, 255
                                ])
                            };
                        },
                        putImageData() {}
                    };
                }
            };
        }
    };

    try {
        const material = {
            userData: {
                shaderGraph: {
                    version: 1,
                    nodes: [
                        { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                        { id: 'image', type: 'imageTexture', path: 'textures/loading-mask.png', outputs: ['Color', 'Alpha'] },
                        {
                            id: 'ramp',
                            type: 'colorRamp',
                            colorRamp: {
                                stops: [
                                    { position: 0, color: '#00ff00', alpha: 1 },
                                    { position: 1, color: '#ffffff', alpha: 1 }
                                ]
                            },
                            inputs: ['Factor'],
                            outputs: ['Color', 'Alpha']
                        }
                    ],
                    links: [
                        { from: 'image', fromSocket: 'Color', to: 'ramp', toSocket: 'Factor' },
                        { from: 'ramp', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
                    ]
                }
            },
            color: makeTestColor(0, 0, 0),
            map: null
        };
        const THREERef = {
            CanvasTexture: class {
                constructor(canvas) {
                    this.image = canvas;
                    this.isTexture = true;
                    this.userData = {};
                }
            },
            SRGBColorSpace: 'srgb',
            sRGBEncoding: 'srgb-encoding'
        };

        mod.applyMaterialShaderGraphToMaterial(material, {
            THREE: THREERef,
            loadTexture(path, mapProp, options = {}) {
                assert.equal(path, 'textures/loading-mask.png');
                assert.equal(mapProp, 'map');
                deferredOnLoad = options.onLoad;
                return sourceTexture;
            }
        });

        assert.equal(material.map, sourceTexture);
        assert.equal(material.map.userData.colorRampGenerated, undefined);

        sourceTexture.image = { width: 1, height: 1, complete: true };
        deferredOnLoad(sourceTexture);

        assert.notEqual(material.map, sourceTexture);
        assert.equal(material.map.userData.colorRampGenerated, true);
        assert.equal(material.needsUpdate, true);
    } finally {
        global.document = previousDocument;
    }
});

test('MaterialShaderGraph handles synchronous cached ColorRamp texture load', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const previousDocument = global.document;
    let putImageDataCalled = false;
    const sourceTexture = {
        isTexture: true,
        name: 'cached-mask',
        image: { width: 1, height: 1, complete: true },
        userData: { sourcePath: 'textures/cached-mask.png' }
    };
    global.document = {
        createElement(tagName) {
            assert.equal(tagName, 'canvas');
            return {
                width: 0,
                height: 0,
                getContext() {
                    return {
                        fillRect() {},
                        clearRect() {},
                        drawImage() {},
                        getImageData() {
                            return {
                                data: new Uint8ClampedArray([
                                    255, 255, 255, 255
                                ])
                            };
                        },
                        putImageData() {
                            putImageDataCalled = true;
                        }
                    };
                }
            };
        }
    };

    try {
        const material = {
            userData: {
                shaderGraph: {
                    version: 1,
                    nodes: [
                        { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                        { id: 'image', type: 'imageTexture', path: 'textures/cached-mask.png', outputs: ['Color', 'Alpha'] },
                        {
                            id: 'ramp',
                            type: 'colorRamp',
                            colorRamp: {
                                stops: [
                                    { position: 0, color: '#000000', alpha: 1 },
                                    { position: 1, color: '#ffffff', alpha: 1 }
                                ]
                            },
                            inputs: ['Factor'],
                            outputs: ['Color', 'Alpha']
                        }
                    ],
                    links: [
                        { from: 'image', fromSocket: 'Color', to: 'ramp', toSocket: 'Factor' },
                        { from: 'ramp', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
                    ]
                }
            },
            color: makeTestColor(),
            map: null
        };
        const THREERef = {
            CanvasTexture: class {
                constructor(canvas) {
                    this.image = canvas;
                    this.isTexture = true;
                    this.userData = {};
                }
            },
            SRGBColorSpace: 'srgb',
            sRGBEncoding: 'srgb-encoding'
        };

        mod.applyMaterialShaderGraphToMaterial(material, {
            THREE: THREERef,
            loadTexture(path, mapProp, options = {}) {
                assert.equal(path, 'textures/cached-mask.png');
                assert.equal(mapProp, 'map');
                options.onLoad(sourceTexture);
                return sourceTexture;
            }
        });

        assert.notEqual(material.map, sourceTexture);
        assert.equal(material.map.userData.colorRampGenerated, true);
        assert.equal(putImageDataCalled, true);
    } finally {
        global.document = previousDocument;
    }
});

test('MaterialShaderGraph reuses generated ColorRamp preview texture across applies', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const previousDocument = global.document;
    const sourceTexture = {
        isTexture: true,
        name: 'cached-mask',
        image: { width: 1, height: 1, complete: true },
        repeat: { copy() {} },
        offset: { copy() {} },
        userData: { sourcePath: 'textures/cached-mask.png' }
    };
    global.document = {
        createElement(tagName) {
            assert.equal(tagName, 'canvas');
            return {
                width: 0,
                height: 0,
                getContext() {
                    return {
                        fillRect() {},
                        clearRect() {},
                        drawImage() {},
                        getImageData() {
                            return {
                                data: new Uint8ClampedArray([
                                    255, 255, 255, 255
                                ])
                            };
                        },
                        putImageData() {}
                    };
                }
            };
        }
    };

    try {
        const graph = {
            version: 1,
            nodes: [
                { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                { id: 'image', type: 'imageTexture', path: 'textures/cached-mask.png', outputs: ['Color', 'Alpha'] },
                {
                    id: 'ramp',
                    type: 'colorRamp',
                    colorRamp: {
                        stops: [
                            { position: 0, color: '#000000', alpha: 1 },
                            { position: 1, color: '#ffffff', alpha: 1 }
                        ]
                    },
                    inputs: ['Factor'],
                    outputs: ['Color', 'Alpha']
                }
            ],
            links: [
                { from: 'image', fromSocket: 'Color', to: 'ramp', toSocket: 'Factor' },
                { from: 'ramp', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
            ]
        };
        const material = {
            userData: { shaderGraph: graph },
            color: makeTestColor(),
            map: null
        };
        const THREERef = {
            CanvasTexture: class {
                constructor(canvas) {
                    this.image = canvas;
                    this.isTexture = true;
                    this.userData = {};
                }
                dispose() {
                    this.disposed = true;
                }
            },
            SRGBColorSpace: 'srgb',
            sRGBEncoding: 'srgb-encoding'
        };

        const loadTexture = (path, mapProp, options = {}) => {
            assert.equal(path, 'textures/cached-mask.png');
            assert.equal(mapProp, 'map');
            if (typeof options.onLoad === 'function') options.onLoad(sourceTexture);
            return sourceTexture;
        };

        mod.applyMaterialShaderGraphToMaterial(material, { THREE: THREERef, loadTexture, disposeTextures: false });
        const firstGeneratedTexture = material.map;
        assert.equal(firstGeneratedTexture.userData.colorRampGenerated, true);

        mod.applyMaterialShaderGraphToMaterial(material, { THREE: THREERef, loadTexture, disposeTextures: false });
        assert.equal(material.map, firstGeneratedTexture);
        assert.equal(firstGeneratedTexture.disposed, undefined);
    } finally {
        global.document = previousDocument;
    }
});

test('MaterialShaderGraph disposes stale generated ColorRamp preview texture when graph changes', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const previousDocument = global.document;
    const sourceTexture = {
        isTexture: true,
        name: 'cached-mask',
        image: { width: 1, height: 1, complete: true },
        repeat: { copy() {} },
        offset: { copy() {} },
        userData: { sourcePath: 'textures/cached-mask.png' }
    };
    global.document = {
        createElement() {
            return {
                width: 0,
                height: 0,
                getContext() {
                    return {
                        fillRect() {},
                        clearRect() {},
                        drawImage() {},
                        getImageData() {
                            return { data: new Uint8ClampedArray([255, 255, 255, 255]) };
                        },
                        putImageData() {}
                    };
                }
            };
        }
    };

    try {
        const rampGraph = {
            version: 1,
            nodes: [
                { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                { id: 'image', type: 'imageTexture', path: 'textures/cached-mask.png', outputs: ['Color', 'Alpha'] },
                {
                    id: 'ramp',
                    type: 'colorRamp',
                    colorRamp: {
                        stops: [
                            { position: 0, color: '#000000', alpha: 1 },
                            { position: 1, color: '#ffffff', alpha: 1 }
                        ]
                    },
                    outputs: ['Color', 'Alpha']
                }
            ],
            links: [
                { from: 'image', fromSocket: 'Color', to: 'ramp', toSocket: 'Factor' },
                { from: 'ramp', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
            ]
        };
        const rgbGraph = {
            version: 1,
            nodes: [
                { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                { id: 'rgb', type: 'rgb', color: '#ffffff', outputs: ['Color'] }
            ],
            links: [
                { from: 'rgb', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
            ]
        };
        const material = {
            userData: { shaderGraph: rampGraph },
            color: makeTestColor(),
            map: null
        };
        const THREERef = {
            CanvasTexture: class {
                constructor(canvas) {
                    this.image = canvas;
                    this.isTexture = true;
                    this.userData = {};
                }
                dispose() {
                    this.disposed = true;
                }
            },
            SRGBColorSpace: 'srgb',
            sRGBEncoding: 'srgb-encoding'
        };

        mod.applyMaterialShaderGraphToMaterial(material, {
            THREE: THREERef,
            loadTexture() {
                return sourceTexture;
            },
            disposeTextures: false
        });

        const generatedTexture = material.map;
        assert.equal(generatedTexture.userData.colorRampGenerated, true);

        mod.applyShaderGraphMaterialState(material, {
            graph: rgbGraph,
            disposeTextures: false
        });

        assert.equal(material.map, null);
        assert.equal(generatedTexture.disposed, true);
    } finally {
        global.document = previousDocument;
    }
});

test('MaterialGraphRuntime patches uniform-only edits without reloading textures', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const texture = {
        isTexture: true,
        name: 'albedo',
        image: { width: 1, height: 1, complete: true },
        userData: { sourcePath: 'textures/albedo.png' }
    };
    let loadCount = 0;
    const material = {
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    { id: 'image', type: 'imageTexture', path: 'textures/albedo.png', outputs: ['Color', 'Alpha'] },
                    { id: 'rough', type: 'value', value: 0.2, outputs: ['Value'] }
                ],
                links: [
                    { from: 'image', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' },
                    { from: 'rough', fromSocket: 'Value', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Roughness' }
                ]
            }
        },
        color: makeTestColor(),
        map: null,
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false
    };
    const runtime = new mod.MaterialGraphRuntime(material, {
        loadTexture(path, mapProp) {
            loadCount += 1;
            assert.equal(path, 'textures/albedo.png');
            assert.equal(mapProp, 'map');
            return texture;
        }
    });

    runtime.apply();

    assert.equal(loadCount, 1);
    assert.equal(material.map, texture);
    assert.equal(material.roughness, 0.2);

    runtime.patchNodeValue('rough', 'value', 0.8);
    assert.deepEqual(runtime.getDirtyFlags(), {
        topologyDirty: false,
        textureDirty: false,
        uniformDirty: true,
        renderStateDirty: false
    });
    runtime.apply();

    assert.equal(loadCount, 1);
    assert.equal(material.map, texture);
    assert.equal(material.roughness, 0.8);
});

test('MaterialGraphRuntime cache reuses runtime for incremental editor patches', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const material = {
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    { id: 'rgb', type: 'rgb', color: '#111111', outputs: ['Color'] }
                ],
                links: [
                    { from: 'rgb', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
                ]
            }
        },
        color: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false
    };

    const runtimeA = mod.getMaterialGraphRuntime(material);
    const runtimeB = mod.getMaterialGraphRuntime(material);

    assert.equal(runtimeA, runtimeB);
    runtimeA.apply();
    runtimeB.patchNodeValue('rgb', 'color', '#336699');
    runtimeB.apply();

    assert.equal(Math.round(material.color.r * 255), 51);
    assert.equal(Math.round(material.color.g * 255), 102);
    assert.equal(Math.round(material.color.b * 255), 153);
});

test('MaterialGraphRuntime marks topology dirty when links are patched', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const material = {
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    { id: 'rgb-red', type: 'rgb', color: '#ff0000', outputs: ['Color'] }
                ],
                links: []
            }
        },
        color: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false
    };
    const runtime = new mod.MaterialGraphRuntime(material);

    runtime.apply();

    const flags = runtime.patchLinks([
        { from: 'rgb-red', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
    ]);

    assert.equal(flags.topologyDirty, true);
    assert.equal(flags.renderStateDirty, true);

    runtime.apply();

    assert.equal(material.color.r, 1);
    assert.equal(material.color.g, 0);
    assert.equal(material.color.b, 0);
    assert.deepEqual(runtime.getDirtyFlags(), {
        topologyDirty: false,
        textureDirty: false,
        uniformDirty: false,
        renderStateDirty: false
    });
});

test('MaterialGraphRuntime keeps compiled graph outputs and texture paths in sync', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'image', type: 'imageTexture', path: 'textures/albedo.png', outputs: ['Color', 'Alpha'] },
            { id: 'rough', type: 'value', value: 0.2, outputs: ['Value'] }
        ],
        links: [
            { from: 'image', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' },
            { from: 'rough', fromSocket: 'Value', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Roughness' }
        ]
    };
    const material = {
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false
    };
    const runtime = new mod.MaterialGraphRuntime(material);

    assert.deepEqual(runtime.getCompiledGraph().texturePaths, {
        map: 'textures/albedo.png'
    });
    assert.equal(runtime.getCompiledGraph().outputValues.roughness.value, 0.2);

    runtime.patchNodeValue('rough', 'value', 0.9);

    assert.equal(runtime.getCompiledGraph().outputValues.roughness.value, 0.9);
    assert.deepEqual(runtime.getCompiledGraph().texturePaths, {
        map: 'textures/albedo.png'
    });
});

test('MaterialShaderGraph recompiles only affected output subtree for value patches', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'rgb', type: 'rgb', color: '#ff0000', outputs: ['Color'] },
            { id: 'rough', type: 'value', value: 0.25, outputs: ['Value'] },
            { id: 'metal', type: 'value', value: 0.5, outputs: ['Value'] }
        ],
        links: [
            { from: 'rgb', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' },
            { from: 'rough', fromSocket: 'Value', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Roughness' },
            { from: 'metal', fromSocket: 'Value', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Metalness' }
        ]
    };

    const compiled = mod.compileMaterialShaderGraph(graph);
    const patched = mod.patchCompiledMaterialShaderGraphNodeValue(compiled, 'rough', 'value', 0.75);

    assert.strictEqual(patched.outputValues.baseColor, compiled.outputValues.baseColor);
    assert.strictEqual(patched.outputValues.metalness, compiled.outputValues.metalness);
    assert.notStrictEqual(patched.outputValues.roughness, compiled.outputValues.roughness);
    assert.equal(patched.outputValues.roughness.value, 0.75);
    assert.deepEqual(patched.outputDependencies.roughness, ['rough']);
    assert.deepEqual(patched.outputDependencies.baseColor, ['rgb']);
});

test('MaterialShaderGraph builds uniform layout only for connected output dependencies', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'base-rgb', type: 'rgb', color: '#336699', outputs: ['Color'] },
            { id: 'rough-value', type: 'value', value: 0.4, outputs: ['Value'] },
            { id: 'unused-rgb', type: 'rgb', color: '#ff00ff', outputs: ['Color'] }
        ],
        links: [
            { from: 'base-rgb', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' },
            { from: 'rough-value', fromSocket: 'Value', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Roughness' }
        ]
    };

    const compiled = mod.compileMaterialShaderGraph(graph);
    const uniforms = compiled.uniformLayout.uniforms;

    assert.deepEqual(uniforms.map((uniform) => uniform.name), [
        'u_base_rgb_color',
        'u_rough_value_value'
    ]);
    assert.deepEqual(compiled.uniformLayout.byOutput.baseColor, ['u_base_rgb_color']);
    assert.deepEqual(compiled.uniformLayout.byOutput.roughness, ['u_rough_value_value']);
    assert.equal(compiled.uniformLayout.byNode['unused-rgb'], undefined);
    assert.equal(typeof compiled.uniformLayoutSignature, 'string');
});

test('MaterialGraphRuntime marks uniform dirty when connected texture uniform layout changes', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const texture = {
        isTexture: true,
        name: 'albedo',
        image: { width: 1, height: 1, complete: true },
        userData: { sourcePath: 'textures/albedo.png' }
    };
    const material = {
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    { id: 'image', type: 'imageTexture', path: 'textures/albedo.png', tiling: [1, 1], offset: [0, 0], outputs: ['Color', 'Alpha'] }
                ],
                links: [
                    { from: 'image', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
                ]
            }
        },
        color: makeTestColor(),
        map: null,
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false
    };
    const runtime = new mod.MaterialGraphRuntime(material, {
        loadTexture() {
            return texture;
        }
    });

    runtime.apply();
    const previousSignature = runtime.getCompiledGraph().uniformLayoutSignature;
    const flags = runtime.patchNodeValue('image', 'tiling', [2, 3]);

    assert.equal(flags.topologyDirty, false);
    assert.equal(flags.textureDirty, false);
    assert.equal(flags.uniformDirty, true);
    assert.notEqual(runtime.getCompiledGraph().uniformLayoutSignature, previousSignature);
    assert.deepEqual(
        runtime.getCompiledGraph().uniformLayout.uniforms.find((uniform) => uniform.name === 'u_image_tiling').value,
        [2, 3]
    );
});

test('applyMaterialShaderGraphUniformPatch refuses texture-driven outputs', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'uvmap', type: 'uvMap', outputs: ['UV'], uvChannel: 'UV0' },
            { id: 'mapping', type: 'mapping', inputs: ['Vector', 'Location', 'Rotation', 'Scale'], outputs: ['Vector'], location: [2, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
            { id: 'image', type: 'imageTexture', path: 'textures/albedo.png', tiling: [1, 1], offset: [0, 0], inputs: ['Vector', 'Tiling', 'Offset'], outputs: ['Color', 'Alpha'] }
        ],
        links: [
            { from: 'uvmap', fromSocket: 'UV', to: 'mapping', toSocket: 'Vector' },
            { from: 'mapping', fromSocket: 'Vector', to: 'image', toSocket: 'Vector' },
            { from: 'image', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const material = {
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        needsUpdate: false,
        uniformsNeedUpdate: false
    };

    const patched = mod.applyMaterialShaderGraphUniformPatch(material, {
        outputValues: compiled.outputValues,
        texturePaths: compiled.texturePaths,
        materialPatch: compiled.materialPatch
    });

    assert.equal(patched, false);
});

test('MaterialShaderGraph keeps direct RGB and Value outputs native', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const material = {
        uuid: 'mat-native-direct',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    { id: 'rgb', type: 'rgb', color: '#336699', outputs: ['Color'] },
                    { id: 'rough', type: 'value', value: 0.35, outputs: ['Value'] }
                ],
                links: [
                    { from: 'rgb', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' },
                    { from: 'rough', fromSocket: 'Value', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Roughness' }
                ]
            }
        },
        color: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        map: null,
        roughnessMap: null,
        metalnessMap: null,
        emissiveMap: null,
        alphaMap: null,
        needsUpdate: false,
        uniformsNeedUpdate: false
    };

    mod.applyMaterialShaderGraphToMaterial(material);

    assert.equal(Math.round(material.color.r * 255), 51);
    assert.equal(Math.round(material.color.g * 255), 102);
    assert.equal(Math.round(material.color.b * 255), 153);
    assert.equal(material.roughness, 0.35);
    assert.equal(material.userData._shaderGraphGpuBackend, undefined);
    assert.equal(material.customProgramCacheKey, undefined);
    assert.equal(material.needsUpdate, false);
    assert.equal(material.uniformsNeedUpdate, true);
});

test('MaterialGraphRuntime swaps native Base Color links without forcing material recompile', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const material = {
        uuid: 'mat-native-swap',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    { id: 'red', type: 'rgb', color: '#ff0000', outputs: ['Color'] },
                    { id: 'blue', type: 'rgb', color: '#0000ff', outputs: ['Color'] }
                ],
                links: [
                    { from: 'red', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
                ]
            }
        },
        color: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        map: null,
        roughnessMap: null,
        metalnessMap: null,
        emissiveMap: null,
        alphaMap: null,
        needsUpdate: false,
        uniformsNeedUpdate: false
    };
    const runtime = new mod.MaterialGraphRuntime(material);

    runtime.apply();
    material.needsUpdate = false;
    material.uniformsNeedUpdate = false;
    runtime.patchLinks([
        { from: 'blue', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
    ]);
    runtime.apply();

    assert.equal(Math.round(material.color.r * 255), 0);
    assert.equal(Math.round(material.color.g * 255), 0);
    assert.equal(Math.round(material.color.b * 255), 255);
    assert.equal(material.userData._shaderGraphGpuBackend, undefined);
    assert.equal(material.needsUpdate, false);
    assert.equal(material.uniformsNeedUpdate, true);
});

test('MaterialGraphRuntime updates GPU uniforms without changing shader program key', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const texture = { isTexture: true, name: 'albedo' };
    const material = {
        uuid: 'mat-gpu-update',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    { id: 'image', type: 'imageTexture', path: 'textures/albedo.png', tiling: [1, 1], offset: [0, 0], outputs: ['Color', 'Alpha'] },
                    { id: 'tint', type: 'rgb', color: '#ff0000', outputs: ['Color'] },
                    { id: 'mix', type: 'mixColor', mode: 'Multiply', factor: 1, outputs: ['Color'] }
                ],
                links: [
                    { from: 'image', fromSocket: 'Color', to: 'mix', toSocket: 'Color A' },
                    { from: 'tint', fromSocket: 'Color', to: 'mix', toSocket: 'Color B' },
                    { from: 'mix', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
                ]
            }
        },
        color: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        needsUpdate: false,
        uniformsNeedUpdate: false
    };
    const runtime = new mod.MaterialGraphRuntime(material, {
        loadTexture() {
            return texture;
        }
    });

    runtime.apply();
    const shader = {
        uniforms: {},
        fragmentShader: 'void main() {\nvec4 diffuseColor = vec4( diffuse, opacity );\n#include <roughnessmap_fragment>\n#include <metalnessmap_fragment>\nvec3 totalEmissiveRadiance = emissive;\n#include <alphamap_fragment>\n}'
    };
    material.onBeforeCompile(shader, {});
    const previousKey = material.customProgramCacheKey();
    material.needsUpdate = false;
    material.uniformsNeedUpdate = false;

    runtime.patchNodeValue('tint', 'color', '#00ff00');
    runtime.apply();

    assert.equal(material.customProgramCacheKey(), previousKey);
    assert.equal(material.needsUpdate, false);
    assert.equal(material.uniformsNeedUpdate, true);
    assert.equal(Math.round(shader.uniforms.u_tint_color.value.r * 255), 0);
    assert.equal(Math.round(shader.uniforms.u_tint_color.value.g * 255), 255);
    assert.equal(Math.round(shader.uniforms.u_tint_color.value.b * 255), 0);
});

test('MaterialGraphRuntime treats a sampled Image Texture path change as texture dirty', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'image', type: 'imageTexture', path: 'textures/first.png', outputs: ['Color'] },
            { id: 'mix', type: 'mixColor', mode: 'Mix', colorA: '#ffffff', colorB: '#000000', inputs: ['Factor', 'Color A', 'Color B'], outputs: ['Color'] }
        ],
        links: [
            { from: 'image', fromSocket: 'Color', to: 'mix', toSocket: 'Factor' },
            { from: 'mix', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
        ]
    };
    const material = {
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        map: null,
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false
    };
    const runtime = new mod.MaterialGraphRuntime(material);

    runtime.apply();
    assert.deepEqual(runtime.getCompiledGraph().texturePaths, {});
    const flags = runtime.patchNodeValue('image', 'path', 'textures/second.png');

    assert.equal(flags.topologyDirty, false);
    assert.equal(flags.textureDirty, true);
    assert.equal(flags.uniformDirty, true);
});

test('Shader editor synchronizes the complete live graph before an incremental preview apply', () => {
    const source = fs.readFileSync(path.join(REPO_ROOT, 'engine/editor/ui/Panels.js'), 'utf8');
    const incrementalBranch = source.match(
        /if \(canApplyIncrementally\) \{([\s\S]*?)\n        \} else \{/
    );

    assert.ok(incrementalBranch, 'expected the incremental shader preview branch');
    assert.match(incrementalBranch[1], /runtime\.setGraph\(graph\);\s*runtime\.apply\(applyOptions\);/);
    assert.doesNotMatch(incrementalBranch[1], /patches\.forEach/);
});

test('MaterialGraphRuntime synchronizes Mix Color and ColorRamp uniforms from one graph snapshot', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'noise', type: 'noiseTexture', scale: 5, detail: 4, roughness: 0.5, distortion: 0, outputs: ['Factor', 'Color'] },
            {
                id: 'ramp',
                type: 'colorRamp',
                factor: 0.5,
                outputs: ['Color', 'Alpha'],
                colorRamp: {
                    colorMode: 'RGB',
                    interpolation: 'Linear',
                    min: 0,
                    max: 1,
                    stops: [
                        { position: 0, color: '#000000', alpha: 1 },
                        { position: 1, color: '#ffffff', alpha: 1 }
                    ]
                }
            },
            { id: 'mix', type: 'mixColor', mode: 'Mix', factor: 0.5, colorA: '#ff0000', colorB: '#0000ff', outputs: ['Color'] }
        ],
        links: [
            { from: 'noise', fromSocket: 'Factor', to: 'ramp', toSocket: 'Factor' },
            { from: 'noise', fromSocket: 'Factor', to: 'mix', toSocket: 'Factor' },
            { from: 'ramp', fromSocket: 'Color', to: 'mix', toSocket: 'Color B' },
            { from: 'mix', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
        ]
    };
    const material = {
        uuid: 'mat-mix-ramp-graph-sync',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        needsUpdate: false,
        uniformsNeedUpdate: false
    };
    const runtime = new mod.MaterialGraphRuntime(material);

    runtime.apply();
    const shader = {
        uniforms: {},
        fragmentShader: 'void main() {\nvec4 diffuseColor = vec4( diffuse, opacity );\n#include <roughnessmap_fragment>\n#include <metalnessmap_fragment>\nvec3 totalEmissiveRadiance = emissive;\n#include <alphamap_fragment>\n}'
    };
    material.onBeforeCompile(shader, {});
    const previousKey = material.customProgramCacheKey();
    const nextGraph = JSON.parse(JSON.stringify(graph));
    nextGraph.nodes.find((node) => node.id === 'mix').colorA = '#00ff00';
    nextGraph.nodes.find((node) => node.id === 'ramp').colorRamp.stops[1] = {
        position: 0.75,
        color: '#ff00ff',
        alpha: 1
    };

    runtime.setGraph(nextGraph);
    runtime.apply();

    assert.equal(material.customProgramCacheKey(), previousKey);
    assert.equal(Math.round(shader.uniforms.u_mix_color_a.value.r * 255), 0);
    assert.equal(Math.round(shader.uniforms.u_mix_color_a.value.g * 255), 255);
    assert.equal(Math.round(shader.uniforms.u_ramp_stop1_color.value.r * 255), 255);
    assert.equal(Math.round(shader.uniforms.u_ramp_stop1_color.value.g * 255), 0);
    assert.equal(Math.round(shader.uniforms.u_ramp_stop1_color.value.b * 255), 255);
    assert.equal(shader.uniforms.u_ramp_stop1_position.value, 0.75);
});

test('MaterialShaderGraph keeps CPU-evaluable Mix Color node native', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'red', type: 'rgb', color: '#ff0000', outputs: ['Color'] },
            { id: 'blue', type: 'rgb', color: '#0000ff', outputs: ['Color'] },
            { id: 'factor', type: 'value', value: 0.25, outputs: ['Value'] },
            { id: 'mix', type: 'mixColor', mode: 'Multiply', factor: 0.5, colorA: '#ffffff', colorB: '#000000', outputs: ['Color'] }
        ],
        links: [
            { from: 'red', fromSocket: 'Color', to: 'mix', toSocket: 'Color A' },
            { from: 'blue', fromSocket: 'Color', to: 'mix', toSocket: 'Color B' },
            { from: 'factor', fromSocket: 'Value', to: 'mix', toSocket: 'Factor' },
            { from: 'mix', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
        ]
    };
    const program = mod.compileMaterialShaderGraphGpuProgram(mod.compileMaterialShaderGraph(graph));

    assert.equal(program.supported, false);
    assert.deepEqual(program.expressions, {});
    assert.deepEqual(program.uniforms, []);
});

test('MaterialShaderGraph keeps CPU-evaluable Math node native', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'a', type: 'value', value: 0.2, outputs: ['Value'] },
            { id: 'b', type: 'value', value: 0.3, outputs: ['Value'] },
            { id: 'math', type: 'math', operation: 'Add', valueA: 0, valueB: 0, outputs: ['Value'] }
        ],
        links: [
            { from: 'a', fromSocket: 'Value', to: 'math', toSocket: 'Value A' },
            { from: 'b', fromSocket: 'Value', to: 'math', toSocket: 'Value B' },
            { from: 'math', fromSocket: 'Value', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Roughness' }
        ]
    };
    const material = {
        uuid: 'mat-math-gpu',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        map: null,
        roughnessMap: null,
        metalnessMap: null,
        emissiveMap: null,
        alphaMap: null
    };

    mod.applyMaterialShaderGraphToMaterial(material);

    assert.equal(material.roughness, 0.5);
    assert.equal(material.userData._shaderGraphGpuBackend, undefined);
});

test('MaterialShaderGraph evaluates converter nodes natively for constant inputs', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'red', type: 'value', value: 0.2, outputs: ['Value'] },
            { id: 'green', type: 'value', value: 0.4, outputs: ['Value'] },
            { id: 'blue', type: 'value', value: 0.6, outputs: ['Value'] },
            { id: 'combine', type: 'combineColor', mode: 'RGB', outputs: ['Color'] },
            { id: 'separate', type: 'separateColor', mode: 'RGB', outputs: ['Red / Hue', 'Green / Saturation', 'Blue / Value'] },
            { id: 'range', type: 'mapRange', fromMin: 0, fromMax: 1, toMin: 0.2, toMax: 0.8, clamp: true, mode: 'Linear', outputs: ['Result'] },
            { id: 'clamp', type: 'clamp', min: 0.3, max: 0.5, outputs: ['Result'] },
            { id: 'bw', type: 'rgbToBw', outputs: ['Value'] }
        ],
        links: [
            { from: 'red', fromSocket: 'Value', to: 'combine', toSocket: 'Red/Hue' },
            { from: 'green', fromSocket: 'Value', to: 'combine', toSocket: 'Green/Saturation' },
            { from: 'blue', fromSocket: 'Value', to: 'combine', toSocket: 'Blue/Value' },
            { from: 'combine', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' },
            { from: 'combine', fromSocket: 'Color', to: 'separate', toSocket: 'Color' },
            { from: 'separate', fromSocket: 'Green / Saturation', to: 'range', toSocket: 'Value' },
            { from: 'range', fromSocket: 'Result', to: 'clamp', toSocket: 'Value' },
            { from: 'clamp', fromSocket: 'Result', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Roughness' },
            { from: 'combine', fromSocket: 'Color', to: 'bw', toSocket: 'Color' },
            { from: 'bw', fromSocket: 'Value', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Metalness' }
        ]
    };
    const material = {
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false
    };

    mod.applyMaterialShaderGraphToMaterial(material);

    assertColorApprox(material.color, { r: 0.2, g: 0.4, b: 0.6 });
    assert.ok(Math.abs(material.roughness - 0.44) < 0.000001);
    assert.ok(Math.abs(material.metalness - 0.37192) < 0.00001);
    assert.equal(material.userData._shaderGraphGpuBackend, undefined);
});

test('MaterialShaderGraph compiles converter nodes to GPU when texture-driven', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'image', type: 'imageTexture', path: 'textures/mask.png', tiling: [1, 1], offset: [0, 0], outputs: ['Color', 'Alpha'] },
            { id: 'bw', type: 'rgbToBw', outputs: ['Value'] },
            { id: 'range', type: 'mapRange', fromMin: 0, fromMax: 1, toMin: 0.25, toMax: 0.75, clamp: true, mode: 'Smooth Step', outputs: ['Result'] },
            { id: 'separate', type: 'separateColor', mode: 'HSV', outputs: ['Red / Hue', 'Green / Saturation', 'Blue / Value'] },
            { id: 'combine', type: 'combineColor', mode: 'HSL', outputs: ['Color'] },
            { id: 'sat', type: 'value', value: 1, outputs: ['Value'] },
            { id: 'light', type: 'value', value: 0.5, outputs: ['Value'] }
        ],
        links: [
            { from: 'image', fromSocket: 'Color', to: 'bw', toSocket: 'Color' },
            { from: 'bw', fromSocket: 'Value', to: 'range', toSocket: 'Value' },
            { from: 'range', fromSocket: 'Result', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Roughness' },
            { from: 'image', fromSocket: 'Color', to: 'separate', toSocket: 'Color' },
            { from: 'separate', fromSocket: 'Red / Hue', to: 'combine', toSocket: 'Red/Hue' },
            { from: 'sat', fromSocket: 'Value', to: 'combine', toSocket: 'Green/Saturation' },
            { from: 'light', fromSocket: 'Value', to: 'combine', toSocket: 'Blue/Value' },
            { from: 'combine', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
        ]
    };

    const program = mod.compileMaterialShaderGraphGpuProgram(mod.compileMaterialShaderGraph(graph));

    assert.equal(program.supported, true);
    assert.equal(!!program.expressions.roughness, true);
    assert.equal(!!program.expressions.baseColor, true);
    assert.equal(program.helpers.includes('hsv'), true);
    assert.equal(program.helpers.includes('hsl'), true);
    assert.match(program.expressions.roughness.code, /dot\( clamp\( texture2D/);
    assert.equal(program.uniforms.some((uniform) => uniform.nodeId === 'range' && uniform.key === 'toMin' && uniform.value === 0.25), true);
    assert.match(program.expressions.baseColor.code, /shaderGraphHslToRgb/);
    assert.match(program.expressions.baseColor.code, /shaderGraphRgbToHsv/);
});

test('MaterialShaderGraph evaluates Separate XYZ and Combine XYZ natively for constant inputs', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'x', type: 'value', value: 0.15, outputs: ['Value'] },
            { id: 'y', type: 'value', value: 0.35, outputs: ['Value'] },
            { id: 'z', type: 'value', value: 0.65, outputs: ['Value'] },
            { id: 'combineXYZ', type: 'combineXYZ', outputs: ['Vector'] },
            { id: 'separateXYZ', type: 'separateXYZ', outputs: ['X', 'Y', 'Z'] }
        ],
        links: [
            { from: 'x', fromSocket: 'Value', to: 'combineXYZ', toSocket: 'X' },
            { from: 'y', fromSocket: 'Value', to: 'combineXYZ', toSocket: 'Y' },
            { from: 'z', fromSocket: 'Value', to: 'combineXYZ', toSocket: 'Z' },
            { from: 'combineXYZ', fromSocket: 'Vector', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' },
            { from: 'combineXYZ', fromSocket: 'Vector', to: 'separateXYZ', toSocket: 'Vector' },
            { from: 'separateXYZ', fromSocket: 'Y', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Roughness' },
            { from: 'separateXYZ', fromSocket: 'Z', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Metalness' }
        ]
    };
    const material = {
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        emissive: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false
    };

    mod.applyMaterialShaderGraphToMaterial(material);

    assertColorApprox(material.color, { r: 0.15, g: 0.35, b: 0.65 });
    assert.ok(Math.abs(material.roughness - 0.35) < 0.000001);
    assert.ok(Math.abs(material.metalness - 0.65) < 0.000001);
    assert.equal(!!(material.userData._shaderGraphGpuBackend && material.userData._shaderGraphGpuBackend.program), true);
});

test('MaterialShaderGraph compiles Separate XYZ and Combine XYZ to GPU for vector-driven inputs', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'uvmap', type: 'uvMap', uvChannel: 'UV0', outputs: ['UV'] },
            { id: 'separateXYZ', type: 'separateXYZ', inputs: ['Vector'], outputs: ['X', 'Y', 'Z'] },
            { id: 'combineXYZ', type: 'combineXYZ', inputs: ['X', 'Y', 'Z'], outputs: ['Vector'] },
            { id: 'half', type: 'value', value: 0.5, outputs: ['Value'] }
        ],
        links: [
            { from: 'uvmap', fromSocket: 'UV', to: 'separateXYZ', toSocket: 'Vector' },
            { from: 'separateXYZ', fromSocket: 'Y', to: 'combineXYZ', toSocket: 'X' },
            { from: 'separateXYZ', fromSocket: 'X', to: 'combineXYZ', toSocket: 'Y' },
            { from: 'half', fromSocket: 'Value', to: 'combineXYZ', toSocket: 'Z' },
            { from: 'combineXYZ', fromSocket: 'Vector', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };

    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);

    assert.equal(program.supported, true);
    assert.equal(program.surfaceMode, 'unlit');
    assert.ok(program.expressions.baseColor);
    assert.match(program.expressions.baseColor.code, /vec3\(/);
    assert.match(program.expressions.baseColor.code, /\.y/);
    assert.match(program.expressions.baseColor.code, /\.x/);
    assert.match(program.expressions.baseColor.code, /u_half_value/);
});

test('MaterialShaderGraph keeps upstream Math and vector-chain dependencies for Voronoi vector inputs', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'uvmap', type: 'uvMap', uvChannel: 'UV0', outputs: ['UV'] },
            { id: 'separateXYZ', type: 'separateXYZ', inputs: ['Vector'], outputs: ['X', 'Y', 'Z'] },
            { id: 'math', type: 'math', operation: 'Add', valueA: 0, valueB: 1, valueC: 0, inputs: ['Value A', 'Value B', 'Value C'], outputs: ['Value'] },
            { id: 'combineXYZ', type: 'combineXYZ', inputs: ['X', 'Y', 'Z'], outputs: ['Vector'] },
            { id: 'voronoi', type: 'voronoiTexture', scale: 20, randomness: 1, smoothness: 0, inputs: ['Vector', 'Scale', 'Randomness', 'Smoothness'], outputs: ['Distance', 'Color', 'Position'] }
        ],
        links: [
            { from: 'uvmap', fromSocket: 'UV', to: 'separateXYZ', toSocket: 'Vector' },
            { from: 'separateXYZ', fromSocket: 'X', to: 'combineXYZ', toSocket: 'X' },
            { from: 'separateXYZ', fromSocket: 'Y', to: 'math', toSocket: 'Value A' },
            { from: 'math', fromSocket: 'Value', to: 'combineXYZ', toSocket: 'Y' },
            { from: 'combineXYZ', fromSocket: 'Vector', to: 'voronoi', toSocket: 'Vector' },
            { from: 'voronoi', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };

    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);

    assert.equal(program.supported, true);
    assert.equal(compiled.outputDependencies.baseColor.includes('math'), true);
    assert.equal(compiled.outputDependencies.baseColor.includes('combineXYZ'), true);
    assert.equal(program.uniforms.some((uniform) => uniform.nodeId === 'math' && uniform.key === 'valueB'), true);
    assert.match(program.expressions.baseColor.code, /u_math_value_b/);
    assert.match(program.expressions.baseColor.code, /\( \( vec3\( vUv, 0\.0 \) \)\.y \+ u_math_value_b \)/);
});

test('MaterialShaderGraph evaluates Vector Rotate for constant inputs', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'vector', type: 'combineXYZ', outputs: ['Vector'] },
            { id: 'x', type: 'value', value: 1, outputs: ['Value'] },
            { id: 'y', type: 'value', value: 0, outputs: ['Value'] },
            { id: 'z', type: 'value', value: 0, outputs: ['Value'] },
            { id: 'rotate', type: 'vectorRotate', mode: 'Z Axis', angle: Math.PI * 0.5, center: [0, 0, 0], axis: [0, 0, 1], rotation: [0, 0, 0], outputs: ['Vector'] },
            { id: 'separate', type: 'separateXYZ', outputs: ['X', 'Y', 'Z'] }
        ],
        links: [
            { from: 'x', fromSocket: 'Value', to: 'vector', toSocket: 'X' },
            { from: 'y', fromSocket: 'Value', to: 'vector', toSocket: 'Y' },
            { from: 'z', fromSocket: 'Value', to: 'vector', toSocket: 'Z' },
            { from: 'vector', fromSocket: 'Vector', to: 'rotate', toSocket: 'Vector' },
            { from: 'rotate', fromSocket: 'Vector', to: 'separate', toSocket: 'Vector' },
            { from: 'separate', fromSocket: 'X', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Roughness' },
            { from: 'separate', fromSocket: 'Y', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Metalness' },
            { from: 'rotate', fromSocket: 'Vector', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };

    const compiled = mod.compileMaterialShaderGraph(graph);

    assert.ok(Math.abs(compiled.outputValues.roughness.value) < 0.000001);
    assert.ok(Math.abs(compiled.outputValues.metalness.value - 1) < 0.000001);
    assert.ok(Math.abs(compiled.outputValues.baseColor.value.r) < 0.000001);
    assert.ok(Math.abs(compiled.outputValues.baseColor.value.g - 1) < 0.000001);
    assert.ok(Math.abs(compiled.outputValues.baseColor.value.b) < 0.000001);
});

test('MaterialShaderGraph compiles Vector Rotate to GPU for vector-driven inputs', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'uvmap', type: 'uvMap', uvChannel: 'UV0', outputs: ['UV'] },
            { id: 'rotate', type: 'vectorRotate', mode: 'Euler', center: [0.5, 0.5, 0], axis: [0, 0, 1], angle: 0, rotation: [0, 0, Math.PI * 0.5], inputs: ['Vector', 'Center', 'Axis', 'Angle', 'Rotation'], outputs: ['Vector'] }
        ],
        links: [
            { from: 'uvmap', fromSocket: 'UV', to: 'rotate', toSocket: 'Vector' },
            { from: 'rotate', fromSocket: 'Vector', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };

    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);

    assert.equal(program.supported, true);
    assert.equal(program.surfaceMode, 'unlit');
    assert.match(program.expressions.baseColor.code, /shaderGraphVectorRotateEuler/);
    assert.match(program.expressions.baseColor.code, /u_rotate_center/);
    assert.match(program.expressions.baseColor.code, /u_rotate_rotation/);
});

test('MaterialShaderGraph evaluates Vector Transform pass-through for same-space conversion', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'vector', type: 'combineXYZ', outputs: ['Vector'] },
            { id: 'x', type: 'value', value: 0.25, outputs: ['Value'] },
            { id: 'y', type: 'value', value: 0.5, outputs: ['Value'] },
            { id: 'z', type: 'value', value: 0.75, outputs: ['Value'] },
            { id: 'transform', type: 'vectorTransform', vectorType: 'Vector', convertFrom: 'World', convertTo: 'World', outputs: ['Vector'] },
            { id: 'separate', type: 'separateXYZ', outputs: ['X', 'Y', 'Z'] }
        ],
        links: [
            { from: 'x', fromSocket: 'Value', to: 'vector', toSocket: 'X' },
            { from: 'y', fromSocket: 'Value', to: 'vector', toSocket: 'Y' },
            { from: 'z', fromSocket: 'Value', to: 'vector', toSocket: 'Z' },
            { from: 'vector', fromSocket: 'Vector', to: 'transform', toSocket: 'Vector' },
            { from: 'transform', fromSocket: 'Vector', to: 'separate', toSocket: 'Vector' },
            { from: 'separate', fromSocket: 'X', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Roughness' },
            { from: 'separate', fromSocket: 'Y', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Metalness' },
            { from: 'transform', fromSocket: 'Vector', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };

    const compiled = mod.compileMaterialShaderGraph(graph);

    assert.ok(Math.abs(compiled.outputValues.roughness.value - 0.25) < 0.000001);
    assert.ok(Math.abs(compiled.outputValues.metalness.value - 0.5) < 0.000001);
    assert.ok(Math.abs(compiled.outputValues.baseColor.value.b - 0.75) < 0.000001);
});

test('MaterialShaderGraph compiles Vector Transform to GPU and updates runtime matrix uniforms', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'vector', type: 'combineXYZ', outputs: ['Vector'] },
            { id: 'x', type: 'value', value: 1, outputs: ['Value'] },
            { id: 'y', type: 'value', value: 2, outputs: ['Value'] },
            { id: 'z', type: 'value', value: 3, outputs: ['Value'] },
            { id: 'transform', type: 'vectorTransform', vectorType: 'Point', convertFrom: 'Camera', convertTo: 'World', outputs: ['Vector'] }
        ],
        links: [
            { from: 'x', fromSocket: 'Value', to: 'vector', toSocket: 'X' },
            { from: 'y', fromSocket: 'Value', to: 'vector', toSocket: 'Y' },
            { from: 'z', fromSocket: 'Value', to: 'vector', toSocket: 'Z' },
            { from: 'vector', fromSocket: 'Vector', to: 'transform', toSocket: 'Vector' },
            { from: 'transform', fromSocket: 'Vector', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };

    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const material = {
        userData: {
            shaderGraph: graph,
            _shaderGraphGpuBackend: { program },
            _compiledShaderGraphGpuShader: { uniforms: {} }
        },
        uniformsNeedUpdate: false
    };

    program.uniforms.forEach((uniform) => {
        material.userData._compiledShaderGraphGpuShader.uniforms[uniform.name] = { value: uniform.value };
    });

    const identityMatrix = {
        elements: [
            1, 0, 0, 0,
            0, 1, 0, 0,
            0, 0, 1, 0,
            0, 0, 0, 1
        ]
    };
    const cameraWorld = {
        elements: [
            1, 0, 0, 0,
            0, 1, 0, 0,
            0, 0, 1, 0,
            3, 4, 5, 1
        ]
    };

    const changed = mod.updateMaterialShaderGraphVectorTransformUniforms(
        material,
        { matrixWorld: identityMatrix },
        { matrixWorld: cameraWorld },
        null,
        null,
        {}
    );

    const viewInverseUniform = program.uniforms.find((uniform) => uniform && uniform.shaderGraphSource === 'vectorTransform' && uniform.key === 'viewInverseMatrix');
    const objectInverseUniform = program.uniforms.find((uniform) => uniform && uniform.shaderGraphSource === 'vectorTransform' && uniform.key === 'objectInverseMatrix');

    assert.equal(program.supported, true);
    assert.ok(viewInverseUniform);
    assert.ok(objectInverseUniform);
    assert.match(program.expressions.baseColor.code, /u_transform_view_inverse_matrix/);
    assert.match(program.expressions.baseColor.code, /vec4\( vec3\( u_x_value, u_y_value, u_z_value \), 1\.0 \)/);
    assert.equal(changed, true);
    assert.deepEqual(material.userData._compiledShaderGraphGpuShader.uniforms[viewInverseUniform.name].value, cameraWorld.elements);
    assert.deepEqual(material.userData._compiledShaderGraphGpuShader.uniforms[objectInverseUniform.name].value, identityMatrix.elements);
    assert.equal(material.uniformsNeedUpdate, true);
});

test('MaterialShaderGraph coerces RGB connected to Principled Alpha into an alpha mask', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: mod.PRINCIPLED_BSDF_NODE_ID, type: 'principledBsdf', baseColor: '#ffffff', metallic: 0, roughness: 1, ior: 1.5, emission: '#000000', alpha: 1, ao: 1, inputs: ['Base Color', 'Metallic', 'Roughness', 'Normal', 'Emission', 'Alpha', 'AO'], outputs: ['BSDF'] },
            { id: 'mask', type: 'rgb', color: '#00ff00', outputs: ['Color'] }
        ],
        links: [
            { from: 'mask', fromSocket: 'Color', to: mod.PRINCIPLED_BSDF_NODE_ID, toSocket: 'Alpha' },
            { from: mod.PRINCIPLED_BSDF_NODE_ID, fromSocket: 'BSDF', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);

    assert.equal(compiled.outputValues.alpha.kind, 'float');
    assert.ok(Math.abs(compiled.outputValues.alpha.value - 0.7152) < 0.0001);

    const material = {
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        emissive: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false
    };
    mod.applyMaterialShaderGraphToMaterial(material);
    assert.ok(Math.abs(material.opacity - 0.7152) < 0.0001);
    assert.equal(material.transparent, true);
});

test('MaterialShaderGraph Cutout uses the explicit image Alpha channel on native texture paths', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = mod.createMaterialShaderGraphFromTexturePaths({ alphaMap: 'textures/face.png' }, {
        transparencyMode: 'cutout', alphaThreshold: 0
    });
    const texture = {};
    const material = {
        userData: { shaderGraph: graph },
        opacity: 1, alphaTest: 0, transparent: false, alphaMap: null, depthWrite: true
    };
    mod.applyMaterialShaderGraphToMaterial(material, { loadTexture: () => texture });
    assert.equal(material.alphaMap, texture);
    assert.equal(material.userData._edgeAlphaMapUsesAlpha, true);
    assert.equal(material.alphaTest, 0.000001);
    assert.equal(material.transparent, false);

    material.userData.shaderGraph = mod.createDefaultMaterialShaderGraph();
    mod.applyMaterialShaderGraphToMaterial(material);
    assert.equal(material.alphaMap, null);
    assert.equal(material.userData._edgeAlphaMapUsesAlpha, undefined);
});

test('MaterialShaderGraph Cutout discards zero-valued Geometry Backfacing masks at threshold zero', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            {
                id: mod.PRINCIPLED_BSDF_NODE_ID,
                type: 'principledBsdf',
                baseColor: '#ffffff',
                metallic: 0,
                roughness: 1,
                emission: '#000000',
                alpha: 1,
                ao: 1,
                ior: 1.5,
                transparencyMode: 'cutout',
                alphaThreshold: 0,
                inputs: ['Base Color', 'Metallic', 'Roughness', 'Normal', 'Emission', 'Alpha', 'AO'],
                outputs: ['BSDF']
            },
            { id: 'geometry', type: 'geometry', outputs: ['Position', 'Normal', 'Tangent', 'True Normal', 'Incoming', 'Backfacing'] }
        ],
        links: [
            { from: 'geometry', fromSocket: 'Backfacing', to: mod.PRINCIPLED_BSDF_NODE_ID, toSocket: 'Alpha' },
            { from: mod.PRINCIPLED_BSDF_NODE_ID, fromSocket: 'BSDF', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const material = {
        uuid: 'mat-backfacing-cutout',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        emissive: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        depthWrite: true,
        alphaTest: 0,
        side: 2
    };
    const shader = {
        uniforms: {},
        vertexShader: 'void main() {\n#include <beginnormal_vertex>\n#include <begin_vertex>\n}',
        fragmentShader: 'void main() {\nvec4 diffuseColor = vec4( diffuse, opacity );\n#include <alphamap_fragment>\n#include <alphatest_fragment>\nvec3 totalEmissiveRadiance = emissive;\n#include <opaque_fragment>\n}'
    };

    assert.equal(program.supported, true);
    assert.equal(program.expressions.alpha.code, '( gl_FrontFacing ? 0.0 : 1.0 )');

    mod.applyMaterialShaderGraphToMaterial(material);
    material.onBeforeCompile(shader, {});

    assert.equal(material.transparent, false);
    assert.equal(material.depthWrite, true);
    assert.equal(material.alphaTest, 0.000001);
    assert.match(shader.fragmentShader, /diffuseColor\.a = clamp\( \( gl_FrontFacing \? 0\.0 : 1\.0 \), 0\.0, 1\.0 \);/);
});

test('MaterialShaderGraph coerces shader branches connected to Alpha into an alpha mask', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: mod.PRINCIPLED_BSDF_NODE_ID, type: 'principledBsdf', baseColor: '#ffffff', metallic: 0, roughness: 1, ior: 1.5, emission: '#000000', alpha: 1, ao: 1, inputs: ['Base Color', 'Metallic', 'Roughness', 'Normal', 'Emission', 'Alpha', 'AO'], outputs: ['BSDF'] },
            { id: 'maskShader', type: 'principledBsdf', baseColor: '#808080', metallic: 0, roughness: 1, ior: 1.5, emission: '#000000', alpha: 1, ao: 1, inputs: ['Base Color', 'Metallic', 'Roughness', 'Normal', 'Emission', 'Alpha', 'AO'], outputs: ['BSDF'] }
        ],
        links: [
            { from: 'maskShader', fromSocket: 'BSDF', to: mod.PRINCIPLED_BSDF_NODE_ID, toSocket: 'Alpha' },
            { from: mod.PRINCIPLED_BSDF_NODE_ID, fromSocket: 'BSDF', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);

    assert.equal(compiled.outputValues.alpha.kind, 'float');
    assert.ok(Math.abs(compiled.outputValues.alpha.value - 0.5019607843137255) < 0.000001);
});

test('MaterialShaderGraph enables transparency for GPU-only procedural Principled alpha masks', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: mod.PRINCIPLED_BSDF_NODE_ID, type: 'principledBsdf', baseColor: '#ffffff', metallic: 0, roughness: 1, ior: 1.5, emission: '#000000', alpha: 1, ao: 1, inputs: ['Base Color', 'Metallic', 'Roughness', 'Normal', 'Emission', 'Alpha', 'AO'], outputs: ['BSDF'] },
            { id: 'mask', type: 'noiseTexture', scale: 5, detail: 8, roughness: 0.5, distortion: 0, inputs: ['Vector', 'Scale', 'Detail', 'Roughness', 'Distortion'], outputs: ['Factor', 'Color'] }
        ],
        links: [
            { from: 'mask', fromSocket: 'Color', to: mod.PRINCIPLED_BSDF_NODE_ID, toSocket: 'Alpha' },
            { from: mod.PRINCIPLED_BSDF_NODE_ID, fromSocket: 'BSDF', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };

    const compiled = mod.compileMaterialShaderGraph(graph);
    const gpuProgram = mod.compileMaterialShaderGraphGpuProgram(compiled);
    assert.equal(compiled.outputValues.alpha, null);
    assert.equal(gpuProgram.expressions.alpha.glslType, 'float');

    const material = {
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        emissive: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false
    };

    mod.applyMaterialShaderGraphToMaterial(material, { compiledGraph: compiled });
    assert.equal(material.opacity, 1);
    assert.equal(material.transparent, true);
});

test('MaterialShaderGraph keeps procedural Optics alpha masks transparent during uniform patch updates', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'optics', type: 'opticsBsdf', baseColor: '#ffffff', reflectionTint: '#ffffff', refractionTint: '#ffffff', reflection: 0, refraction: 0, roughness: 0.1, alpha: 1, ao: 1, ior: 1.45, fresnel: 1, quality: 0.75, outputs: ['BSDF'] },
            { id: 'mask', type: 'checkerTexture', scale: 8, colorA: '#ffffff', colorB: '#000000', inputs: ['Vector', 'Scale', 'Color A', 'Color B'], outputs: ['Factor', 'Color'] }
        ],
        links: [
            { from: 'mask', fromSocket: 'Color', to: 'optics', toSocket: 'Alpha' },
            { from: 'optics', fromSocket: 'BSDF', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };

    const compiled = mod.compileMaterialShaderGraph(graph);
    const gpuProgram = mod.compileMaterialShaderGraphGpuProgram(compiled);
    assert.equal(compiled.outputValues.alpha, null);
    assert.equal(gpuProgram.expressions.alpha.glslType, 'float');

    const material = {
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        emissive: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        normalScale: { x: 1, y: 1, set(x, y) { this.x = x; this.y = y; } }
    };

    const applied = mod.applyMaterialShaderGraphUniformPatch(material, {
        compiledGraph: compiled,
        gpuProgram,
        outputValues: compiled.outputValues,
        texturePaths: compiled.texturePaths,
        materialPatch: compiled.materialPatch,
        surfaceInfo: compiled.surfaceInfo
    });

    assert.equal(applied, true);
    assert.equal(material.opacity, 1);
    assert.equal(material.transparent, true);
});

test('MaterialShaderGraph converts shader surfaces through Shader to RGB', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'shader', type: 'principledBsdf', baseColor: '#336699', metallic: 0, roughness: 1, ior: 1.5, emission: '#000000', alpha: 1, ao: 1, inputs: ['Base Color', 'Metallic', 'Roughness', 'Normal', 'Emission', 'Alpha', 'AO'], outputs: ['BSDF'] },
            { id: 'toRgb', type: 'shaderToRgb', inputs: ['Shader'], outputs: ['Color'] }
        ],
        links: [
            { from: 'shader', fromSocket: 'BSDF', to: 'toRgb', toSocket: 'Shader' },
            { from: 'toRgb', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);

    assert.equal(compiled.outputValues.baseColor.kind, 'color');
    assert.equal(compiled.outputValues.baseColor.value.hex, '#336699');
});

test('MaterialShaderGraph applies Shader to RGB color processing after scene lighting', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'shader', type: 'principledBsdf', baseColor: '#336699', metallic: 0, roughness: 1, ior: 1.5, emission: '#000000', alpha: 1, ao: 1, inputs: ['Base Color', 'Metallic', 'Roughness', 'Normal', 'Emission', 'Alpha', 'AO'], outputs: ['BSDF'] },
            { id: 'toRgb', type: 'shaderToRgb', inputs: ['Shader'], outputs: ['Color', 'Value'] },
            {
                id: 'ramp',
                type: 'colorRamp',
                factor: 0.5,
                inputs: ['Factor'],
                outputs: ['Color', 'Alpha'],
                colorRamp: {
                    colorMode: 'RGB',
                    interpolation: 'Constant',
                    min: 0,
                    max: 1,
                    stops: [
                        { position: 0, color: '#112233', alpha: 1 },
                        { position: 0.5, color: '#ffffff', alpha: 1 }
                    ]
                }
            }
        ],
        links: [
            { from: 'shader', fromSocket: 'BSDF', to: 'toRgb', toSocket: 'Shader' },
            { from: 'toRgb', fromSocket: 'Color', to: 'ramp', toSocket: 'Factor' },
            { from: 'ramp', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const material = {
        uuid: 'mat-shader-to-rgb-lighting',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        emissive: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false
    };
    const shader = {
        uniforms: {},
        vertexShader: 'void main() {\n#include <beginnormal_vertex>\n#include <begin_vertex>\n}',
        fragmentShader: 'void main() {\nvec4 diffuseColor = vec4( diffuse, opacity );\nvec3 totalEmissiveRadiance = emissive;\nvec3 outgoingLight = vec3( 0.25 );\n#include <opaque_fragment>\n}'
    };

    assert.equal(compiled.surfaceInfo.mode, 'lit');
    assert.equal(compiled.materialPatch.renderState.surfaceMode, 'lit');
    assert.equal(program.surfaceMode, 'lit');
    assert.ok(program.postLightingColor);
    assert.match(program.postLightingColor.code, /shaderGraphShadedColor/);
    assert.match(program.postLightingColor.code, /shaderGraphRamp_ramp_color/);

    mod.applyMaterialShaderGraphToMaterial(material, { compiledGraph: compiled });
    material.onBeforeCompile(shader, {});

    const outgoingLightIndex = shader.fragmentShader.indexOf('vec3 outgoingLight = vec3( 0.25 )');
    const shadedColorIndex = shader.fragmentShader.indexOf('vec3 shaderGraphShadedColor = outgoingLight');
    const outputIndex = shader.fragmentShader.indexOf('#include <opaque_fragment>');
    assert.ok(outgoingLightIndex >= 0);
    assert.ok(shadedColorIndex > outgoingLightIndex);
    assert.ok(outputIndex > shadedColorIndex);
    assert.match(shader.fragmentShader, /outgoingLight = shaderGraphRamp_ramp_color/);
    assert.doesNotMatch(shader.fragmentShader, /gl_FragColor = vec4\( diffuseColor\.rgb \+ totalEmissiveRadiance/);
});

test('MaterialShaderNodeRegistry keeps one stable Color Ramp input per pin', async () => {
    const registry = await loadEsmModuleFromRepo('engine/shared/MaterialShaderNodeRegistry.js');
    const rampSockets = await loadEsmModuleFromRepo('engine/shared/MaterialShaderColorRamp.js');
    const node = registry.createMaterialShaderNodeFromDefinition('colorRamp', { id: 'ramp' });
    const originalStopIds = node.colorRamp.stops.map((stop) => stop.id);

    assert.equal(node.inputs.length, 3);
    assert.deepEqual(
        node.inputs.slice(1),
        originalStopIds.map((stopId) => rampSockets.getMaterialShaderColorRampStopSocket(stopId))
    );

    node.colorRamp.stops.push({
        id: 'custom-stop',
        position: 0.5,
        color: '#ff0000',
        alpha: 1
    });
    registry.normalizeMaterialShaderNode(node);
    assert.equal(node.inputs.length, 4);
    assert.equal(node.inputs[3], rampSockets.getMaterialShaderColorRampStopSocket('custom-stop'));

    node.colorRamp.stops = node.colorRamp.stops.filter((stop) => stop.id !== originalStopIds[0]);
    registry.normalizeMaterialShaderNode(node);
    assert.equal(node.inputs.length, 3);
    assert.equal(node.inputs.includes(rampSockets.getMaterialShaderColorRampStopSocket(originalStopIds[0])), false);
    assert.equal(node.inputs.includes(rampSockets.getMaterialShaderColorRampStopSocket('custom-stop')), true);
});

test('MaterialShaderGraph lets nodes drive individual Color Ramp pin colors', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const rampSockets = await loadEsmModuleFromRepo('engine/shared/MaterialShaderColorRamp.js');
    const firstSocket = rampSockets.getMaterialShaderColorRampStopSocket('first');
    const secondSocket = rampSockets.getMaterialShaderColorRampStopSocket('second');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            {
                id: 'ramp',
                type: 'colorRamp',
                factor: 0.25,
                inputs: ['Factor', firstSocket, secondSocket],
                outputs: ['Color', 'Alpha'],
                colorRamp: {
                    colorMode: 'RGB',
                    interpolation: 'Linear',
                    min: 0,
                    max: 1,
                    stops: [
                        { id: 'first', position: 0, color: '#000000', alpha: 1 },
                        { id: 'second', position: 1, color: '#ffffff', alpha: 1 }
                    ]
                }
            },
            { id: 'firstColor', type: 'rgb', color: '#ff0000', outputs: ['Color'] },
            { id: 'secondColor', type: 'rgb', color: '#0000ff', outputs: ['Color'] }
        ],
        links: [
            { from: 'firstColor', fromSocket: 'Color', to: 'ramp', toSocket: firstSocket },
            { from: 'secondColor', fromSocket: 'Color', to: 'ramp', toSocket: secondSocket },
            { from: 'ramp', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);

    assert.ok(Math.abs(compiled.outputValues.baseColor.value.r - 0.75) < 0.000001);
    assert.ok(Math.abs(compiled.outputValues.baseColor.value.g) < 0.000001);
    assert.ok(Math.abs(compiled.outputValues.baseColor.value.b - 0.25) < 0.000001);
    assert.equal(program.supported, true);
    assert.match(program.expressions.baseColor.code, /u_first_color_color/);
    assert.match(program.expressions.baseColor.code, /u_second_color_color/);
    assert.match(program.helperDeclarations.join('\n'), /vec3 stopColor0/);
});

test('MaterialShaderGraph exposes shader mask through Shader to RGB Value output', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'shader', type: 'principledBsdf', baseColor: '#ffffff', metallic: 0, roughness: 1, ior: 1.5, emission: '#000000', alpha: 0.35, ao: 1, inputs: ['Base Color', 'Metallic', 'Roughness', 'Normal', 'Emission', 'Alpha', 'AO'], outputs: ['BSDF'] },
            { id: 'toRgb', type: 'shaderToRgb', inputs: ['Shader'], outputs: ['Color', 'Value'] }
        ],
        links: [
            { from: 'shader', fromSocket: 'BSDF', to: 'toRgb', toSocket: 'Shader' },
            { from: 'toRgb', fromSocket: 'Value', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Alpha' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);

    assert.equal(compiled.outputValues.alpha.kind, 'float');
    assert.ok(Math.abs(compiled.outputValues.alpha.value - 0.35) < 0.000001);
    assert.equal(program.supported, false);
});

test('MaterialShaderGraph coerces RGB into Principled roughness and metallic scalars', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: mod.PRINCIPLED_BSDF_NODE_ID, type: 'principledBsdf', baseColor: '#ffffff', metallic: 0, roughness: 1, ior: 1.5, emission: '#000000', alpha: 1, ao: 1, inputs: ['Base Color', 'Metallic', 'Roughness', 'Normal', 'Emission', 'Alpha', 'AO'], outputs: ['BSDF'] },
            { id: 'roughMask', type: 'rgb', color: '#ff0000', outputs: ['Color'] },
            { id: 'metalMask', type: 'rgb', color: '#00ff00', outputs: ['Color'] }
        ],
        links: [
            { from: 'roughMask', fromSocket: 'Color', to: mod.PRINCIPLED_BSDF_NODE_ID, toSocket: 'Roughness' },
            { from: 'metalMask', fromSocket: 'Color', to: mod.PRINCIPLED_BSDF_NODE_ID, toSocket: 'Metallic' },
            { from: mod.PRINCIPLED_BSDF_NODE_ID, fromSocket: 'BSDF', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);

    assert.equal(compiled.outputValues.roughness.kind, 'float');
    assert.ok(Math.abs(compiled.outputValues.roughness.value - 0.2126) < 0.0001);
    assert.equal(compiled.outputValues.metalness.kind, 'float');
    assert.ok(Math.abs(compiled.outputValues.metalness.value - 0.7152) < 0.0001);
});

test('MaterialShaderGraph coerces shader branches into Principled AO scalar', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: mod.PRINCIPLED_BSDF_NODE_ID, type: 'principledBsdf', baseColor: '#ffffff', metallic: 0, roughness: 1, ior: 1.5, emission: '#000000', alpha: 1, ao: 1, inputs: ['Base Color', 'Metallic', 'Roughness', 'Normal', 'Emission', 'Alpha', 'AO'], outputs: ['BSDF'] },
            { id: 'maskShader', type: 'principledBsdf', baseColor: '#808080', metallic: 0, roughness: 0.25, ior: 1.5, emission: '#000000', alpha: 1, ao: 0.4, inputs: ['Base Color', 'Metallic', 'Roughness', 'Normal', 'Emission', 'Alpha', 'AO'], outputs: ['BSDF'] }
        ],
        links: [
            { from: 'maskShader', fromSocket: 'BSDF', to: mod.PRINCIPLED_BSDF_NODE_ID, toSocket: 'AO' },
            { from: mod.PRINCIPLED_BSDF_NODE_ID, fromSocket: 'BSDF', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);

    assert.equal(compiled.outputValues.ao.kind, 'float');
    assert.ok(Math.abs(compiled.outputValues.ao.value - 0.4) < 0.000001);
});

test('MaterialShaderGraph coerces direct RGB output into roughness GPU expression', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'mask', type: 'rgb', color: '#00ff00', outputs: ['Color'] }
        ],
        links: [
            { from: 'mask', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Roughness' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);

    assert.equal(compiled.outputValues.roughness.kind, 'float');
    assert.ok(Math.abs(compiled.outputValues.roughness.value - 0.7152) < 0.0001);
    assert.equal(program.supported, false);
});

test('MaterialShaderGraph compiles Time node to GPU and updates time uniforms', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'time', type: 'time', outputs: ['Time', 'Sine Time', 'Cos Time', 'Delta Time'] }
        ],
        links: [
            { from: 'time', fromSocket: 'Sine Time', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Roughness' }
        ]
    };
    const material = {
        uuid: 'mat-time-node',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        emissive: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const shader = {
        uniforms: {},
        vertexShader: 'void main() {\n#include <beginnormal_vertex>\n#include <begin_vertex>\n}',
        fragmentShader: 'void main() {\nvec4 diffuseColor = vec4( diffuse, opacity );\n#include <roughnessmap_fragment>\nvec3 totalEmissiveRadiance = emissive;\n#include <opaque_fragment>\n}'
    };

    assert.equal(program.supported, true);
    assert.equal(program.uniforms.some((uniform) => uniform.shaderGraphSource === 'time' && uniform.key === 'time'), true);

    mod.applyMaterialShaderGraphToMaterial(material);
    material.onBeforeCompile(shader, {});
    mod.updateMaterialShaderGraphTimeUniforms(material, 2.5, 0.016);

    assert.match(shader.fragmentShader, /sin\(/);
    assert.equal(shader.uniforms.u_time_time.value, 2.5);
});

test('MaterialShaderGraph compiles Fresnel node to GPU for factor and color outputs', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'fresnel', type: 'fresnel', power: 5, bias: 0.1, strength: 0.9, color: '#ff0000', inputs: ['Power', 'Bias', 'Strength', 'Color'], outputs: ['Factor', 'Color'] }
        ],
        links: [
            { from: 'fresnel', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' },
            { from: 'fresnel', fromSocket: 'Factor', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Roughness' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);

    assert.equal(program.supported, true);
    assert.equal(program.expressions.baseColor.glslType, 'vec3');
    assert.equal(program.expressions.roughness.glslType, 'float');
    assert.match(program.expressions.baseColor.code, /cameraPosition - vShaderGraphWorldPosition/);
    assert.match(program.expressions.roughness.code, /vShaderGraphWorldNormal/);
});

test('MaterialShaderNodeRegistry removes dead game nodes from the add menu', async () => {
    const registry = await loadEsmModuleFromRepo('engine/shared/MaterialShaderNodeRegistry.js');
    const definitions = registry.getMaterialShaderNodeDefinitions();
    const gameNodeTypes = definitions.filter((definition) => definition.category === 'Game Nodes').map((definition) => definition.type);
    const allNodeTypes = definitions.map((definition) => definition.type);

    assert.equal(gameNodeTypes.includes('time'), true);
    assert.equal(gameNodeTypes.includes('panner'), true);
    assert.equal(gameNodeTypes.includes('flipbook'), true);
    assert.equal(gameNodeTypes.includes('playVideo'), true);
    assert.equal(gameNodeTypes.includes('zDepth'), true);
    assert.equal(gameNodeTypes.includes('fresnel'), true);
    assert.equal(gameNodeTypes.includes('vertexColor'), true);
    const vertexColor = definitions.find((definition) => definition.type === 'vertexColor');
    assert.equal(vertexColor.controls[0].key, 'attributeName');
    assert.equal(vertexColor.controls[0].uiWidget, 'vertexColorAttributeSelect');
    assert.equal(gameNodeTypes.includes('dissolve'), false);
    assert.equal(gameNodeTypes.includes('hitFlash'), false);
    assert.equal(gameNodeTypes.includes('alphaClip'), false);
    assert.equal(gameNodeTypes.includes('objectColor'), false);
    assert.equal(gameNodeTypes.includes('objectRandom'), false);
    assert.equal(gameNodeTypes.includes('worldPositionMask'), false);
    assert.equal(gameNodeTypes.includes('slopeMask'), false);
    assert.equal(allNodeTypes.includes('addShader'), false);
    assert.equal(allNodeTypes.includes('separateXyz'), false);
    assert.equal(allNodeTypes.includes('combineXyz'), false);
    assert.equal(allNodeTypes.includes('vectorMath'), false);
    assert.equal(allNodeTypes.includes('vectorRotate'), true);
    assert.equal(allNodeTypes.includes('vectorTransform'), true);
    assert.equal(allNodeTypes.includes('displacement'), false);
    assert.equal(allNodeTypes.includes('unlit'), true);
    assert.equal(allNodeTypes.includes('additive'), true);
});

test('MaterialShaderGraph treats Play Video as a native texture sample with video load options', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const loadCalls = [];
    const material = {
        uuid: 'mat-play-video-native',
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    {
                        id: 'video',
                        type: 'playVideo',
                        path: 'others/cutscene.mp4',
                        tiling: [1, 1],
                        offset: [0, 0],
                        autoplay: true,
                        loop: false,
                        inputs: ['Vector', 'Tiling', 'Offset', 'Time'],
                        outputs: ['Color', 'Alpha', 'R', 'G', 'B']
                    }
                ],
                links: [
                    { from: 'video', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
                ]
            }
        },
        color: makeTestColor(),
        map: null,
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        defines: {}
    };

    const texturePaths = mod.applyMaterialShaderGraphToMaterial(material, {
        loadTexture(path, mapProp, options) {
            loadCalls.push({ path, mapProp, options });
            return { isTexture: true, userData: {}, repeat: { set() {} }, offset: { set() {} } };
        }
    });

    assert.deepEqual(texturePaths, { map: 'others/cutscene.mp4' });
    assert.equal(loadCalls.length > 0, true);
    assert.equal(loadCalls[0].path, 'others/cutscene.mp4');
    assert.equal(loadCalls[0].options.mediaType, 'video');
    assert.equal(loadCalls[0].options.autoplay, true);
    assert.equal(loadCalls[0].options.loop, false);
    assert.equal(loadCalls[0].options.shaderGraphNodeId, 'video');
});

test('MaterialShaderGraph keeps Play Video load options when linked directly to Surface', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const loadCalls = [];
    const material = {
        uuid: 'mat-play-video-surface',
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    {
                        id: 'timeNode',
                        type: 'time',
                        inputs: [],
                        outputs: ['Time', 'Sine Time', 'Cos Time', 'Delta Time']
                    },
                    {
                        id: 'video',
                        type: 'playVideo',
                        path: 'others/cutscene.mp4',
                        tiling: [1, 1],
                        offset: [0, 0],
                        autoplay: true,
                        loop: true,
                        time: 0,
                        inputs: ['Vector', 'Tiling', 'Offset', 'Time'],
                        outputs: ['Color', 'Alpha', 'R', 'G', 'B']
                    }
                ],
                links: [
                    { from: 'video', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' },
                    { from: 'timeNode', fromSocket: 'Time', to: 'video', toSocket: 'Time' }
                ]
            }
        },
        color: makeTestColor(),
        emissive: makeTestColor('#000000'),
        map: null,
        emissiveMap: null,
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        defines: {}
    };

    const texturePaths = mod.applyMaterialShaderGraphToMaterial(material, {
        loadTexture(path, mapProp, options) {
            loadCalls.push({ path, mapProp, options });
            return { isTexture: true, userData: {}, repeat: { set() {} }, offset: { set() {} } };
        }
    });

    assert.deepEqual(texturePaths, { map: 'others/cutscene.mp4' });
    assert.equal(loadCalls.length > 0, true);
    assert.equal(loadCalls[0].path, 'others/cutscene.mp4');
    assert.equal(loadCalls[0].mapProp, 'map');
    assert.equal(loadCalls[0].options.mediaType, 'video');
    assert.equal(loadCalls[0].options.autoplay, true);
    assert.equal(loadCalls[0].options.loop, true);
    assert.equal(loadCalls[0].options.shaderGraphNodeId, 'video');
});

test('MaterialShaderGraph compiles Play Video through ColorRamp on Principled BSDF with GPU backend', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            {
                id: mod.PRINCIPLED_BSDF_NODE_ID,
                type: 'principledBsdf',
                baseColor: '#ffffff',
                metallic: 0,
                roughness: 1,
                ior: 1.5,
                emission: '#000000',
                alpha: 1,
                ao: 1,
                inputs: ['Base Color', 'Metallic', 'Roughness', 'Normal', 'Emission', 'Alpha', 'AO'],
                outputs: ['BSDF']
            },
            {
                id: 'video',
                type: 'playVideo',
                path: 'others/cutscene.mp4',
                tiling: [1, 1],
                offset: [0, 0],
                autoplay: true,
                loop: true,
                time: 0,
                inputs: ['Vector', 'Tiling', 'Offset', 'Time'],
                outputs: ['Color', 'Alpha', 'R', 'G', 'B']
            },
            {
                id: 'ramp',
                type: 'colorRamp',
                factor: 0.5,
                inputs: ['Factor'],
                outputs: ['Color', 'Alpha'],
                colorRamp: {
                    colorMode: 'RGB',
                    interpolation: 'Linear',
                    min: 0,
                    max: 1,
                    stops: [
                        { position: 0, color: '#000000', alpha: 1 },
                        { position: 1, color: '#ffffff', alpha: 1 }
                    ]
                }
            }
        ],
        links: [
            { from: 'video', fromSocket: 'Color', to: 'ramp', toSocket: 'Factor' },
            { from: 'ramp', fromSocket: 'Color', to: mod.PRINCIPLED_BSDF_NODE_ID, toSocket: 'Base Color' },
            { from: mod.PRINCIPLED_BSDF_NODE_ID, fromSocket: 'BSDF', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const material = {
        uuid: 'mat-play-video-ramp-gpu',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        defines: {},
        map: null
    };
    const loadCalls = [];

    mod.applyMaterialShaderGraphToMaterial(material, {
        loadTexture(path, mapProp, options = {}) {
            loadCalls.push({ path, mapProp, options });
            return {
                isTexture: true,
                userData: {}
            };
        }
    });

    assert.equal(compiled.outputValues.baseColor, null);
    assert.equal(program.supported, true);
    assert.match(program.expressions.baseColor.code, /shaderGraphRamp_ramp_color/);
    assert.equal(program.uniforms.some((uniform) => uniform.nodeId === 'video' && uniform.key === 'path' && uniform.type === 'sampler2D'), true);
    assert.equal(loadCalls.length, 0);
    assert.equal(!!material.userData._shaderGraphGpuBackend, true);
});

test('MaterialShaderGraph compiles Z Depth through ColorRamp on GPU and marks material for depth capture', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            {
                id: 'zdepth',
                type: 'zDepth',
                transition: 0.25,
                hardness: 0.5,
                radius: 1,
                inputs: ['Transition', 'Hardness', 'Radius'],
                outputs: ['Factor', 'Distance', 'Color']
            },
            {
                id: 'ramp',
                type: 'colorRamp',
                factor: 0.5,
                inputs: ['Factor'],
                outputs: ['Color', 'Alpha'],
                colorRamp: {
                    colorMode: 'RGB',
                    interpolation: 'Linear',
                    min: 0,
                    max: 1,
                    stops: [
                        { position: 0, color: '#001122', alpha: 1 },
                        { position: 1, color: '#88ccff', alpha: 1 }
                    ]
                }
            }
        ],
        links: [
            { from: 'zdepth', fromSocket: 'Factor', to: 'ramp', toSocket: 'Factor' },
            { from: 'ramp', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const material = {
        uuid: 'mat-zdepth-ramp-gpu',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        emissive: makeTestColor('#000000'),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        defines: {},
        map: null
    };

    mod.applyMaterialShaderGraphToMaterial(material, {});

    assert.equal(compiled.outputValues.baseColor, null);
    assert.equal(program.supported, true);
    assert.match(program.expressions.baseColor.code, /shaderGraphRamp_ramp_color/);
    assert.match(program.expressions.baseColor.code, /shaderGraphZDepthSample/);
    assert.equal(program.uniforms.some((uniform) => uniform.shaderGraphSource === 'zDepth' && uniform.key === 'sceneDepth' && uniform.type === 'sampler2D'), true);
    assert.equal(material.userData._hasDepthFactorLayerSource, true);
    assert.equal(!!material.userData._shaderGraphGpuBackend, true);
});

test('MaterialShaderGraph updates Z Depth uniforms from engine depth globals', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            {
                id: 'zdepth',
                type: 'zDepth',
                transition: 0.25,
                hardness: 0.5,
                radius: 1,
                inputs: ['Transition', 'Hardness', 'Radius'],
                outputs: ['Factor', 'Distance', 'Color']
            }
        ],
        links: [
            { from: 'zdepth', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const fakeDepthTexture = { isTexture: true, uuid: 'depth-texture' };
    const fakeSize = { x: 640, y: 360 };
    const material = {
        userData: {
            _shaderGraphGpuBackend: { program },
            _compiledShaderGraphGpuShader: { uniforms: {} }
        },
        uniformsNeedUpdate: false
    };
    const engine = {
        globalUniforms: {
            uLayerSceneDepth: { value: fakeDepthTexture },
            uLayerSceneDepthAvailable: { value: 1 },
            uLayerSceneDepthSize: { value: fakeSize },
            uLayerSceneCameraNear: { value: 0.25 },
            uLayerSceneCameraFar: { value: 250 },
            uLayerSceneDepthPerspective: { value: 1 }
        }
    };

    const changed = mod.updateMaterialShaderGraphZDepthUniforms(material, null, { isPerspectiveCamera: true }, null, null, null, { engine });

    assert.equal(changed, true);
    assert.equal(material.userData._compiledShaderGraphGpuShader.uniforms.u_zdepth_scene_depth.value, fakeDepthTexture);
    assert.equal(material.userData._compiledShaderGraphGpuShader.uniforms.u_zdepth_scene_depth_available.value, 1);
    assert.equal(material.userData._compiledShaderGraphGpuShader.uniforms.u_zdepth_scene_depth_size.value, fakeSize);
    assert.equal(material.userData._compiledShaderGraphGpuShader.uniforms.u_zdepth_camera_near.value, 0.25);
    assert.equal(material.userData._compiledShaderGraphGpuShader.uniforms.u_zdepth_camera_far.value, 250);
    assert.equal(material.userData._compiledShaderGraphGpuShader.uniforms.u_zdepth_perspective.value, 1);
    assert.equal(material.uniformsNeedUpdate, true);
});

test('MaterialShaderGraph updates Play Video currentTime from Time input without recompiling', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const fakeVideo = {
        currentTime: 0,
        paused: true,
        loop: false,
        muted: false,
        playsInline: false,
        pause() {
            this.paused = true;
        },
        play() {
            this.paused = false;
            return { catch() {} };
        }
    };
    const fakeTexture = {
        isTexture: true,
        needsUpdate: false,
        userData: {
            isManagedVideoTexture: true,
            shaderGraphNodeId: 'video'
        },
        image: fakeVideo
    };
    const material = {
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    { id: 'timeValue', type: 'value', value: 1.75, outputs: ['Value'] },
                    {
                        id: 'video',
                        type: 'playVideo',
                        path: 'others/cutscene.mp4',
                        autoplay: false,
                        loop: true,
                        time: 0,
                        inputs: ['Vector', 'Tiling', 'Offset', 'Time'],
                        outputs: ['Color', 'Alpha', 'R', 'G', 'B']
                    }
                ],
                links: [
                    { from: 'video', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' },
                    { from: 'timeValue', fromSocket: 'Value', to: 'video', toSocket: 'Time' }
                ]
            }
        },
        map: fakeTexture,
        uniformsNeedUpdate: false
    };

    const changed = mod.updateMaterialShaderGraphVideoTextures(material, null, null, null, null, null, {});

    assert.equal(changed, true);
    assert.equal(fakeVideo.currentTime, 1.75);
    assert.equal(fakeVideo.loop, true);
    assert.equal(fakeVideo.muted, true);
    assert.equal(fakeTexture.needsUpdate, true);
    assert.equal(material.uniformsNeedUpdate, true);
});

test('MaterialShaderGraph requests playback for autoplay Play Video nodes', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    let playCalls = 0;
    const fakeVideo = {
        currentTime: 0,
        paused: true,
        readyState: 3,
        loop: false,
        muted: false,
        defaultMuted: false,
        volume: 1,
        playsInline: false,
        setAttribute() {},
        pause() {
            this.paused = true;
        },
        play() {
            playCalls += 1;
            this.paused = false;
            return { catch() {} };
        }
    };
    const material = {
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    {
                        id: 'video',
                        type: 'playVideo',
                        path: 'others/cutscene.mp4',
                        autoplay: true,
                        loop: true,
                        time: 0,
                        inputs: ['Vector', 'Tiling', 'Offset', 'Time'],
                        outputs: ['Color', 'Alpha', 'R', 'G', 'B']
                    }
                ],
                links: [
                    { from: 'video', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
                ]
            }
        },
        map: {
            isTexture: true,
            needsUpdate: false,
            userData: {
                isManagedVideoTexture: true,
                shaderGraphNodeId: 'video'
            },
            image: fakeVideo
        },
        uniformsNeedUpdate: false
    };

    const changed = mod.updateMaterialShaderGraphVideoTextures(material, null, null, null, null, null, {});

    assert.equal(changed, true);
    assert.equal(playCalls >= 1, true);
    assert.equal(fakeVideo.paused, false);
    assert.equal(material.uniformsNeedUpdate, true);
});

test('MaterialShaderGraph updates Play Video using sourceVideo when texture image is canvas-backed', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const fakeVideo = {
        currentTime: 0,
        paused: true,
        loop: false,
        muted: false,
        defaultMuted: false,
        volume: 1,
        playsInline: false,
        setAttribute() {},
        pause() {
            this.paused = true;
        },
        play() {
            this.paused = false;
            return { catch() {} };
        }
    };
    let redrawCalls = 0;
    const fakeTexture = {
        isTexture: true,
        needsUpdate: false,
        userData: {
            isManagedVideoTexture: true,
            shaderGraphNodeId: 'video',
            sourceVideo: fakeVideo,
            redrawVideoFrame() {
                redrawCalls += 1;
                return true;
            }
        },
        image: { width: 1, height: 1 }
    };
    const material = {
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    { id: 'timeValue', type: 'value', value: 2.25, outputs: ['Value'] },
                    {
                        id: 'video',
                        type: 'playVideo',
                        path: 'others/cutscene.mp4',
                        autoplay: false,
                        loop: true,
                        time: 0,
                        inputs: ['Vector', 'Tiling', 'Offset', 'Time'],
                        outputs: ['Color', 'Alpha', 'R', 'G', 'B']
                    }
                ],
                links: [
                    { from: 'video', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' },
                    { from: 'timeValue', fromSocket: 'Value', to: 'video', toSocket: 'Time' }
                ]
            }
        },
        map: fakeTexture,
        uniformsNeedUpdate: false
    };

    const changed = mod.updateMaterialShaderGraphVideoTextures(material, null, null, null, null, null, {});

    assert.equal(changed, true);
    assert.equal(fakeVideo.currentTime, 2.25);
    assert.equal(redrawCalls >= 1, true);
    assert.equal(fakeTexture.needsUpdate, true);
    assert.equal(material.uniformsNeedUpdate, true);
});

test('MaterialShaderGraph compiles color texture alpha masks on GPU instead of native alpha map', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'image', type: 'imageTexture', path: 'textures/mask.png', tiling: [1, 1], offset: [0, 0], inputs: ['Vector', 'Tiling', 'Offset'], outputs: ['Color', 'Alpha'] }
        ],
        links: [
            { from: 'image', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Alpha' }
        ]
    };

    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);

    assert.deepEqual(mod.getMaterialShaderGraphNativeTexturePaths(graph), {});
    assert.equal(compiled.outputValues.alpha.kind, 'texture');
    assert.equal(program.supported, true);
    assert.equal(program.expressions.alpha.glslType, 'float');
    assert.match(program.expressions.alpha.code, /dot\(/);
    assert.match(program.expressions.alpha.code, /texture2D/);
});

test('MaterialShaderGraph compiles Gradient Texture to GPU and enables UVs', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'coords', type: 'textureCoordinate', outputs: ['Generated', 'UV'] },
            { id: 'gradient', type: 'gradientTexture', gradientType: 'Radial', outputs: ['Factor', 'Color'] }
        ],
        links: [
            { from: 'coords', fromSocket: 'UV', to: 'gradient', toSocket: 'Vector' },
            { from: 'gradient', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' },
            { from: 'gradient', fromSocket: 'Factor', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Roughness' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);

    assert.equal(compiled.outputValues.baseColor, null);
    assert.equal(program.supported, true);
    assert.equal(program.usesUv, true);
    assert.equal(program.usesSampler, false);
    assert.match(program.expressions.baseColor.code, /length\( vUv - vec2\( 0\.5 \) \)/);
    assert.match(program.expressions.roughness.code, /length\( vUv - vec2\( 0\.5 \) \)/);
});

test('MaterialGraphRuntime recompiles Gradient Texture when mode changes', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const material = {
        uuid: 'mat-gradient-mode-recompile',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    { id: 'gradient', type: 'gradientTexture', gradientType: 'Linear', outputs: ['Factor', 'Color'] }
                ],
                links: [
                    { from: 'gradient', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
                ]
            }
        },
        color: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        defines: {},
        map: null
    };
    const runtime = new mod.MaterialGraphRuntime(material);
    runtime.apply();
    const firstSignature = material.userData._shaderGraphGpuProgram.signature;

    const flags = runtime.patchNodeValue('gradient', 'gradientType', 'Radial');
    runtime.apply();

    assert.equal(flags.topologyDirty, true);
    assert.notEqual(material.userData._shaderGraphGpuProgram.signature, firstSignature);
    assert.match(material.userData._shaderGraphGpuProgram.expressions.baseColor.code, /length\( vUv - vec2\( 0\.5 \) \)/);
});

test('MaterialShaderGraph compiles Checker Texture to GPU with editable uniforms', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'checker', type: 'checkerTexture', colorA: '#ffffff', colorB: '#000000', scale: 8, outputs: ['Color', 'Factor'] }
        ],
        links: [
            { from: 'checker', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' },
            { from: 'checker', fromSocket: 'Factor', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Metalness' }
        ]
    };
    const material = {
        uuid: 'mat-checker-procedural',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        defines: {},
        map: null,
        roughnessMap: null,
        metalnessMap: null,
        emissiveMap: null,
        alphaMap: null
    };

    mod.applyMaterialShaderGraphToMaterial(material);

    const program = material.userData._shaderGraphGpuProgram;
    assert.equal(!!program, true);
    assert.equal(program.supported, true);
    assert.equal(program.usesUv, true);
    assert.equal(material.defines.USE_UV, '');
    assert.equal(program.uniforms.some((uniform) => uniform.nodeId === 'checker' && uniform.key === 'colorA'), true);
    assert.equal(program.uniforms.some((uniform) => uniform.nodeId === 'checker' && uniform.key === 'colorB'), true);
    assert.equal(program.uniforms.some((uniform) => uniform.nodeId === 'checker' && uniform.key === 'scale' && uniform.value === 8), true);
    assert.match(program.expressions.baseColor.code, /mix\( u_checker_color_a, u_checker_color_b/);
    assert.match(program.expressions.metalness.code, /floor\( vUv\.x \* max\( u_checker_scale/);
});

test('MaterialShaderGraph compiles Noise, Voronoi, and Brick Texture nodes to GPU', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const buildProgram = (node, fromSocket = 'Color') => {
        const graph = {
            version: 1,
            nodes: [
                { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                node
            ],
            links: [
                { from: node.id, fromSocket, to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
            ]
        };
        return mod.compileMaterialShaderGraphGpuProgram(mod.compileMaterialShaderGraph(graph));
    };

    const noise = buildProgram({ id: 'noise', type: 'noiseTexture', scale: 6, detail: 5, roughness: 0.55, distortion: 1.2, outputs: ['Factor', 'Color'] });
    const noise3D = buildProgram({ id: 'noise-3d', type: 'noiseTexture', dimensions: '3D', scale: 6, detail: 5, roughness: 0.55, distortion: 1.2, outputs: ['Factor', 'Color'] });
    const voronoi = buildProgram({ id: 'voronoi', type: 'voronoiTexture', scale: 7, randomness: 0.8, smoothness: 0.1, outputs: ['Distance', 'Color', 'Position'] });
    const voronoi3D = buildProgram({ id: 'voronoi-3d', type: 'voronoiTexture', dimensions: '3D', scale: 7, randomness: 0.8, smoothness: 0.1, outputs: ['Distance', 'Color', 'Position'] });
    const brick = buildProgram({ id: 'brick', type: 'brickTexture', colorA: '#8d4b32', colorB: '#5c3024', mortarColor: '#2a2a2a', scale: 5, mortarSize: 0.05, outputs: ['Color', 'Factor'] });

    assert.equal(noise.supported, true);
    assert.equal(noise.helpers.includes('proceduralNoise'), true);
    assert.match(noise.expressions.baseColor.code, /shaderGraphFbmNoise/);
    assert.doesNotMatch(noise.expressions.baseColor.code, /shaderGraphFbmNoise3D/);
    assert.equal(noise.uniforms.some((uniform) => uniform.nodeId === 'noise' && uniform.key === 'detail'), true);

    assert.equal(noise3D.supported, true);
    assert.equal(noise3D.helpers.includes('geometryData'), true);
    assert.equal(noise3D.helpers.includes('proceduralNoise3D'), true);
    assert.equal(noise3D.helpers.includes('proceduralNoise'), false);
    assert.equal(noise3D.usesUv, false);
    assert.match(noise3D.expressions.baseColor.code, /shaderGraphFbmNoise3D\( vShaderGraphLocalPosition/);

    assert.equal(voronoi.supported, true);
    assert.equal(voronoi.helpers.includes('proceduralVoronoi'), true);
    assert.match(voronoi.expressions.baseColor.code, /shaderGraphVoronoiDistance/);
    assert.doesNotMatch(voronoi.expressions.baseColor.code, /shaderGraphVoronoiDistance3D/);
    assert.equal(voronoi.uniforms.some((uniform) => uniform.nodeId === 'voronoi' && uniform.key === 'randomness'), true);

    assert.equal(voronoi3D.supported, true);
    assert.equal(voronoi3D.helpers.includes('geometryData'), true);
    assert.equal(voronoi3D.helpers.includes('proceduralNoise3D'), true);
    assert.equal(voronoi3D.helpers.includes('proceduralVoronoi3D'), true);
    assert.equal(voronoi3D.helpers.includes('proceduralVoronoi'), false);
    assert.equal(voronoi3D.usesUv, false);
    assert.match(voronoi3D.expressions.baseColor.code, /shaderGraphVoronoiDistance3D\( vShaderGraphLocalPosition/);

    assert.equal(brick.supported, true);
    assert.equal(brick.helpers.includes('proceduralBrick'), true);
    assert.match(brick.expressions.baseColor.code, /shaderGraphBrickFactor/);
    assert.equal(brick.uniforms.some((uniform) => uniform.nodeId === 'brick' && uniform.key === 'mortarColor'), true);
});

test('MaterialGraphRuntime recompiles procedural textures when 3D is toggled', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    for (const type of ['noiseTexture', 'voronoiTexture']) {
        const node = type === 'noiseTexture'
            ? { id: 'texture', type, dimensions: '2D', scale: 5, detail: 4, roughness: 0.5, distortion: 0, outputs: ['Factor', 'Color'] }
            : { id: 'texture', type, dimensions: '2D', scale: 5, randomness: 1, smoothness: 0, outputs: ['Distance', 'Color', 'Position'] };
        const material = {
            uuid: `mat-${type}-3d-toggle`,
            type: 'MeshStandardMaterial',
            isMeshStandardMaterial: true,
            userData: {
                shaderGraph: {
                    version: 1,
                    nodes: [
                        { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                        node
                    ],
                    links: [
                        { from: node.id, fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
                    ]
                }
            },
            color: makeTestColor(),
            roughness: 1,
            metalness: 0,
            opacity: 1,
            transparent: false,
            defines: {},
            map: null
        };
        const runtime = new mod.MaterialGraphRuntime(material);
        runtime.apply();
        const firstSignature = material.userData._shaderGraphGpuProgram.signature;

        const flags = runtime.patchNodeValue(node.id, 'dimensions', '3D');
        runtime.apply();
        const program = material.userData._shaderGraphGpuProgram;

        assert.equal(flags.topologyDirty, true);
        assert.notEqual(program.signature, firstSignature);
        assert.match(program.expressions.baseColor.code, type === 'noiseTexture'
            ? /shaderGraphFbmNoise3D/
            : /shaderGraphVoronoiDistance3D/);
    }
});

test('MaterialShaderGraph injects balanced GLSL for 2D Voronoi', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'voronoi', type: 'voronoiTexture', dimensions: '2D', scale: 5, randomness: 1, smoothness: 0, outputs: ['Distance', 'Color', 'Position'] }
        ],
        links: [
            { from: 'voronoi', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
        ]
    };
    const material = {
        uuid: 'mat-voronoi-2d-glsl',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        defines: {},
        map: null
    };
    const shader = {
        uniforms: {},
        vertexShader: 'void main() {}',
        fragmentShader: 'void main() {\nvec4 diffuseColor = vec4( diffuse, opacity );\n}'
    };

    mod.applyMaterialShaderGraphToMaterial(material);
    material.onBeforeCompile(shader, {});

    const declarations = shader.fragmentShader.split('void main()')[0];
    const openingBraces = (declarations.match(/\{/g) || []).length;
    const closingBraces = (declarations.match(/\}/g) || []).length;
    assert.match(declarations, /float shaderGraphVoronoiDistance\( vec2 p/);
    assert.equal(openingBraces, closingBraces);
});

test('MaterialShaderGraph injects domain-rotated Simplex GLSL for 3D Noise', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'noise', type: 'noiseTexture', dimensions: '3D', scale: 5, detail: 4, roughness: 0.5, distortion: 0, outputs: ['Factor', 'Color'] }
        ],
        links: [
            { from: 'noise', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
        ]
    };
    const material = {
        uuid: 'mat-noise-3d-simplex',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        defines: {},
        map: null
    };
    const shader = {
        uniforms: {},
        vertexShader: 'void main() {\n#include <begin_vertex>\n}',
        fragmentShader: 'void main() {\nvec4 diffuseColor = vec4( diffuse, opacity );\n}'
    };

    mod.applyMaterialShaderGraphToMaterial(material);
    material.onBeforeCompile(shader, {});

    const declarations = shader.fragmentShader.split('void main()')[0];
    const openingBraces = (declarations.match(/\{/g) || []).length;
    const closingBraces = (declarations.match(/\}/g) || []).length;
    assert.match(declarations, /float shaderGraphSimplexNoise3D\( vec3 position \)/);
    assert.match(declarations, /p = octaveRotation \* p \* 2\.03/);
    assert.doesNotMatch(declarations, /shaderGraphValueNoise3D/);
    assert.equal(openingBraces, closingBraces);
});

test('MaterialShaderGraph composes procedural Texture nodes through ColorRamp on GPU', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'noise', type: 'noiseTexture', scale: 5, detail: 4, roughness: 0.5, distortion: 0, outputs: ['Factor', 'Color'] },
            {
                id: 'ramp',
                type: 'colorRamp',
                outputs: ['Color', 'Alpha'],
                colorRamp: {
                    colorMode: 'RGB',
                    interpolation: 'Linear',
                    min: 0,
                    max: 1,
                    stops: [
                        { position: 0, color: '#003366', alpha: 1 },
                        { position: 1, color: '#ffcc00', alpha: 1 }
                    ]
                }
            }
        ],
        links: [
            { from: 'noise', fromSocket: 'Factor', to: 'ramp', toSocket: 'Factor' },
            { from: 'ramp', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);

    assert.equal(compiled.outputValues.baseColor, null);
    assert.equal(program.supported, true);
    assert.equal(program.helpers.includes('proceduralNoise'), true);
    assert.match(program.expressions.baseColor.code, /shaderGraphFbmNoise/);
    assert.match(program.expressions.baseColor.code, /shaderGraphRamp_ramp_color\( shaderGraphFbmNoise/);
    assert.equal(program.uniforms.some((uniform) => uniform.nodeId === 'ramp' && uniform.key === 'stop0Color'), true);
    assert.equal(program.helperDeclarations.some((declaration) => /mix\( stopColor0, stopColor1/.test(declaration)), true);
});

test('MaterialGraphRuntime patches procedural ColorRamp stops as uniforms without shader recompile', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'noise', type: 'noiseTexture', scale: 20, detail: 8, roughness: 0.5, distortion: 0, outputs: ['Factor', 'Color'] },
            {
                id: 'ramp',
                type: 'colorRamp',
                outputs: ['Color', 'Alpha'],
                colorRamp: {
                    colorMode: 'RGB',
                    interpolation: 'Linear',
                    min: 0,
                    max: 1,
                    stops: [
                        { position: 0, color: '#cc9999', alpha: 1 },
                        { position: 0.409, color: '#ffffff', alpha: 1 }
                    ]
                }
            }
        ],
        links: [
            { from: 'noise', fromSocket: 'Factor', to: 'ramp', toSocket: 'Factor' },
            { from: 'ramp', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
        ]
    };
    const material = {
        uuid: 'mat-noise-ramp-uniform-patch',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        defines: {},
        map: null
    };
    const runtime = new mod.MaterialGraphRuntime(material);
    runtime.apply();
    const firstSignature = material.userData._shaderGraphGpuProgram.signature;
    const nextRamp = {
        ...graph.nodes.find((node) => node.id === 'ramp').colorRamp,
        stops: [
            { position: 0, color: '#cc9999', alpha: 1 },
            { position: 0.65, color: '#ffffff', alpha: 1 }
        ]
    };

    const flags = runtime.patchNodeValue('ramp', 'colorRamp', nextRamp);
    runtime.apply();

    assert.equal(flags.topologyDirty, false);
    assert.equal(flags.uniformDirty, true);
    assert.equal(material.userData._shaderGraphGpuProgram.signature, firstSignature);
    assert.equal(material.userData._shaderGraphGpuBackend.signature, firstSignature);
});

test('applyShaderGraphMaterialState force-applies cached procedural GPU backend after reload', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'noise', type: 'noiseTexture', scale: 20, detail: 8, roughness: 0.5, distortion: 0, outputs: ['Factor', 'Color'] },
            {
                id: 'ramp',
                type: 'colorRamp',
                outputs: ['Color', 'Alpha'],
                colorRamp: {
                    colorMode: 'RGB',
                    interpolation: 'Linear',
                    min: 0,
                    max: 1,
                    stops: [
                        { position: 0.25, color: '#c39292', alpha: 1 },
                        { position: 0.75, color: '#ffffff', alpha: 1 }
                    ]
                }
            }
        ],
        links: [
            { from: 'noise', fromSocket: 'Color', to: 'ramp', toSocket: 'Factor' },
            { from: 'ramp', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
        ]
    };
    const material = {
        uuid: 'mat-force-cached-noise-ramp',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        defines: {},
        map: null
    };

    mod.applyShaderGraphMaterialState(material);
    const firstSignature = material.userData._shaderGraphGpuBackend.signature;
    material.needsUpdate = false;
    delete material.userData._shaderGraphGpuBackend;
    delete material.userData._shaderGraphGpuProgram;
    delete material.userData._compiledShaderGraphGpuShader;

    mod.applyShaderGraphMaterialState(material, { forceApply: true });

    assert.equal(!!material.userData._shaderGraphGpuBackend, true);
    assert.equal(material.userData._shaderGraphGpuBackend.signature, firstSignature);
    assert.equal(material.needsUpdate, true);
    assert.match(material.userData._shaderGraphGpuProgram.expressions.baseColor.code, /shaderGraphRamp_ramp_color/);
});

test('MaterialShaderGraph does not refresh healthy procedural GPU backend repeatedly', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'noise', type: 'noiseTexture', scale: 12, detail: 5, roughness: 0.5, distortion: 0, outputs: ['Factor', 'Color'] },
            {
                id: 'ramp',
                type: 'colorRamp',
                outputs: ['Color', 'Alpha'],
                colorRamp: {
                    colorMode: 'RGB',
                    interpolation: 'Linear',
                    min: 0,
                    max: 1,
                    stops: [
                        { position: 0.2, color: '#222244', alpha: 1 },
                        { position: 0.8, color: '#eeeeff', alpha: 1 }
                    ]
                }
            }
        ],
        links: [
            { from: 'noise', fromSocket: 'Factor', to: 'ramp', toSocket: 'Factor' },
            { from: 'ramp', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
        ]
    };
    const material = {
        uuid: 'mat-healthy-cached-noise-ramp',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        defines: {},
        map: null
    };

    mod.applyShaderGraphMaterialState(material);
    material.needsUpdate = false;

    assert.equal(mod.shouldRefreshMaterialShaderGraphGpuBackend(material), false);

    material.userData._shaderGraphGpuBackend.runtimeVersion = 0;
    assert.equal(mod.shouldRefreshMaterialShaderGraphGpuBackend(material), true);
});

test('MaterialShaderGraph composes procedural Color output through ColorRamp factor on GPU', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'checker', type: 'checkerTexture', colorA: '#000000', colorB: '#ffffff', scale: 4, outputs: ['Color', 'Factor'] },
            {
                id: 'ramp',
                type: 'colorRamp',
                outputs: ['Color', 'Alpha'],
                colorRamp: {
                    colorMode: 'RGB',
                    interpolation: 'Ease',
                    min: 0,
                    max: 1,
                    stops: [
                        { position: 0, color: '#0000ff', alpha: 1 },
                        { position: 1, color: '#ff0000', alpha: 1 }
                    ]
                }
            }
        ],
        links: [
            { from: 'checker', fromSocket: 'Color', to: 'ramp', toSocket: 'Factor' },
            { from: 'ramp', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);

    assert.equal(compiled.outputValues.baseColor, null);
    assert.equal(program.supported, true);
    assert.match(program.expressions.baseColor.code, /dot\( mix\( u_checker_color_a, u_checker_color_b/);
});

test('MaterialShaderGraph composes every Texture node output through ColorRamp on GPU', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const cases = [
        {
            name: 'gradient factor',
            node: { id: 'texture', type: 'gradientTexture', gradientType: 'Spherical', outputs: ['Factor', 'Color'] },
            socket: 'Factor'
        },
        {
            name: 'gradient color',
            node: { id: 'texture', type: 'gradientTexture', gradientType: 'Quadratic Sphere', outputs: ['Factor', 'Color'] },
            socket: 'Color'
        },
        {
            name: 'checker factor',
            node: { id: 'texture', type: 'checkerTexture', colorA: '#101010', colorB: '#f0f0f0', scale: 6, outputs: ['Color', 'Factor'] },
            socket: 'Factor'
        },
        {
            name: 'checker color',
            node: { id: 'texture', type: 'checkerTexture', colorA: '#101010', colorB: '#f0f0f0', scale: 6, outputs: ['Color', 'Factor'] },
            socket: 'Color'
        },
        {
            name: 'noise factor',
            node: { id: 'texture', type: 'noiseTexture', scale: 5, detail: 4, roughness: 0.55, distortion: 0.25, outputs: ['Factor', 'Color'] },
            socket: 'Factor',
            helper: 'proceduralNoise'
        },
        {
            name: 'noise color',
            node: { id: 'texture', type: 'noiseTexture', scale: 5, detail: 4, roughness: 0.55, distortion: 0.25, outputs: ['Factor', 'Color'] },
            socket: 'Color',
            helper: 'proceduralNoise'
        },
        {
            name: 'voronoi distance',
            node: { id: 'texture', type: 'voronoiTexture', scale: 5, randomness: 0.8, smoothness: 0.1, outputs: ['Distance', 'Color'] },
            socket: 'Distance',
            helper: 'proceduralVoronoi'
        },
        {
            name: 'voronoi color',
            node: { id: 'texture', type: 'voronoiTexture', scale: 5, randomness: 0.8, smoothness: 0.1, outputs: ['Distance', 'Color'] },
            socket: 'Color',
            helper: 'proceduralVoronoi'
        },
        {
            name: 'brick factor',
            node: { id: 'texture', type: 'brickTexture', colorA: '#8d4b32', colorB: '#5c3024', mortarColor: '#2a2a2a', scale: 5, mortarSize: 0.05, outputs: ['Color', 'Factor'] },
            socket: 'Factor',
            helper: 'proceduralBrick'
        },
        {
            name: 'brick color',
            node: { id: 'texture', type: 'brickTexture', colorA: '#8d4b32', colorB: '#5c3024', mortarColor: '#2a2a2a', scale: 5, mortarSize: 0.05, outputs: ['Color', 'Factor'] },
            socket: 'Color',
            helper: 'proceduralBrick'
        },
        {
            name: 'environment color',
            node: { id: 'texture', type: 'environmentTexture', path: 'textures/sky.png', outputs: ['Color'] },
            socket: 'Color'
        }
    ];

    for (const testCase of cases) {
        const graph = {
            version: 1,
            nodes: [
                { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                testCase.node,
                {
                    id: 'ramp',
                    type: 'colorRamp',
                    outputs: ['Color', 'Alpha'],
                    colorRamp: {
                        colorMode: 'RGB',
                        interpolation: 'Linear',
                        min: 0,
                        max: 1,
                        stops: [
                            { position: 0, color: '#001122', alpha: 1 },
                            { position: 1, color: '#eecc44', alpha: 1 }
                        ]
                    }
                }
            ],
            links: [
                { from: 'texture', fromSocket: testCase.socket, to: 'ramp', toSocket: 'Factor' },
                { from: 'ramp', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
            ]
        };
        const compiled = mod.compileMaterialShaderGraph(graph);
        const program = mod.compileMaterialShaderGraphGpuProgram(compiled);

        assert.equal(compiled.outputValues.baseColor, null, `${testCase.name} should not collapse to native fallback`);
        assert.equal(program.supported, true, `${testCase.name} should compile to GPU`);
        assert.equal(program.usesUv, true, `${testCase.name} should keep UV dependency`);
        assert.match(program.expressions.baseColor.code, /shaderGraphRamp_ramp_color\(/, `${testCase.name} should call ramp helper`);
        assert.equal(program.uniforms.some((uniform) => uniform.nodeId === 'ramp' && uniform.key === 'stop1Color'), true, `${testCase.name} should expose ramp uniforms`);
        assert.equal(program.helperDeclarations.some((declaration) => /mix\( stopColor0, stopColor1/.test(declaration)), true, `${testCase.name} should include ramp helper declaration`);
        if (testCase.helper) assert.equal(program.helpers.includes(testCase.helper), true, `${testCase.name} should keep helper ${testCase.helper}`);
    }
});

test('MaterialShaderGraph compiles Environment Texture to GPU sampler output', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'env', type: 'environmentTexture', path: 'textures/sky.png', outputs: ['Color'] }
        ],
        links: [
            { from: 'env', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
        ]
    };
    const program = mod.compileMaterialShaderGraphGpuProgram(mod.compileMaterialShaderGraph(graph));

    assert.equal(program.supported, true);
    assert.equal(program.usesSampler, true);
    assert.equal(program.usesUv, true);
    assert.equal(program.uniforms.some((uniform) => uniform.nodeId === 'env' && uniform.key === 'path'), true);
    assert.match(program.expressions.baseColor.code, /texture2D\( u_env_path, \( vUv \* vec2\( 1\.0 \) \) \+ vec2\( 0\.0 \) \)\.rgb/);
});

test('MaterialShaderGraph applies procedural Base Color GPU backend to MeshBasicMaterial', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'checker', type: 'checkerTexture', colorA: '#ff0000', colorB: '#0000ff', scale: 4, outputs: ['Color'] }
        ],
        links: [
            { from: 'checker', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
        ]
    };
    const material = {
        uuid: 'mat-basic-checker-procedural',
        type: 'MeshBasicMaterial',
        isMeshBasicMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(1, 1, 1),
        opacity: 1,
        transparent: false,
        defines: {},
        map: null
    };
    const shader = {
        uniforms: {},
        fragmentShader: 'void main() {\nvec4 diffuseColor = vec4( diffuse, opacity );\n#include <alphamap_fragment>\ngl_FragColor = diffuseColor;\n}'
    };

    mod.applyMaterialShaderGraphToMaterial(material);
    material.onBeforeCompile(shader, {});

    assert.equal(!!material.userData._shaderGraphGpuBackend, true);
    assert.equal(material.defines.USE_UV, '');
    assert.match(shader.fragmentShader, /vec4 diffuseColor = vec4\( mix\( u_checker_color_a, u_checker_color_b/);
    assert.equal(shader.uniforms.u_checker_scale.value, 4);
    assert.equal(material.needsUpdate, true);
});

test('MaterialShaderGraph treats direct Surface RGB input as native unlit color', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'rgb', type: 'rgb', color: '#336699', outputs: ['Color'] }
        ],
        links: [
            { from: 'rgb', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const material = {
        uuid: 'mat-surface-unlit-rgb',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(1, 1, 1),
        emissive: makeTestColor(0, 0, 0),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false
    };

    mod.applyMaterialShaderGraphToMaterial(material, { compiledGraph: compiled });

    assert.equal(compiled.surfaceInfo.mode, 'unlit');
    assertColorApprox(material.color, { r: 0, g: 0, b: 0 });
    assertColorApprox(material.emissive, { r: 0x33 / 255, g: 0x66 / 255, b: 0x99 / 255 });
    assert.equal(material.userData._shaderGraphGpuBackend, undefined);
});

test('MaterialShaderGraph routes direct Surface Image Texture to native unlit emissive map', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const texture = {
        isTexture: true,
        name: 'albedo',
        repeat: {
            x: 1,
            y: 1,
            set(x, y) {
                this.x = x;
                this.y = y;
            }
        },
        offset: {
            x: 0,
            y: 0,
            set(x, y) {
                this.x = x;
                this.y = y;
            }
        }
    };
    const material = {
        uuid: 'mat-surface-unlit-image',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    { id: 'image', type: 'imageTexture', path: 'textures/albedo.png', tiling: [2, 3], offset: [0.1, 0.2], outputs: ['Color', 'Alpha'] }
                ],
                links: [
                    { from: 'image', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
                ]
            }
        },
        color: makeTestColor(),
        emissive: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        map: null,
        emissiveMap: null
    };

    mod.applyMaterialShaderGraphToMaterial(material, {
        loadTexture() {
            return texture;
        }
    });

    assert.equal(material.map, null);
    assert.equal(material.emissiveMap, texture);
    assertColorApprox(material.color, { r: 0, g: 0, b: 0 });
    assertColorApprox(material.emissive, { r: 1, g: 1, b: 1 });
    assert.equal(texture.repeat.x, 2);
    assert.equal(texture.repeat.y, 3);
    assert.equal(texture.offset.x, 0.1);
    assert.equal(texture.offset.y, 0.2);
    assert.equal(material.userData._shaderGraphGpuBackend, undefined);
});

test('MaterialShaderGraph compiles direct Surface procedural color as unlit GPU program', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'checker', type: 'checkerTexture', colorA: '#ff0000', colorB: '#0000ff', scale: 4, outputs: ['Color'] }
        ],
        links: [
            { from: 'checker', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const program = mod.compileMaterialShaderGraphGpuProgram(mod.compileMaterialShaderGraph(graph));
    const shader = {
        uniforms: {},
        fragmentShader: 'void main() {\nvec4 diffuseColor = vec4( diffuse, opacity );\nvec3 totalEmissiveRadiance = emissive;\n#include <opaque_fragment>\n}'
    };

    assert.equal(program.supported, true);
    assert.equal(program.surfaceMode, 'unlit');
    assert.match(program.expressions.baseColor.code, /mix\( u_checker_color_a, u_checker_color_b/);

    const injected = mod.applyMaterialShaderGraphGpuBackend({
        uuid: 'mat-surface-unlit-procedural',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        emissive: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false
    }, mod.compileMaterialShaderGraph(graph));

    assert.equal(injected, true);
    const material = {
        uuid: 'mat-surface-unlit-procedural-compile',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        emissive: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false
    };
    mod.applyMaterialShaderGraphToMaterial(material);
    material.onBeforeCompile(shader, {});
    assert.match(shader.fragmentShader, /gl_FragColor = vec4\( diffuseColor\.rgb \+ totalEmissiveRadiance, diffuseColor\.a \);/);
});

test('MaterialShaderGraph applies Unlit shader node as unlit surface with alpha control', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'unlit', type: 'unlit', color: '#44aaee', alpha: 0.25, inputs: ['Color', 'Alpha'], outputs: ['Shader'] }
        ],
        links: [
            { from: 'unlit', fromSocket: 'Shader', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const material = {
        uuid: 'mat-surface-unlit-node',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(1, 1, 1),
        emissive: makeTestColor(0, 0, 0),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false
    };

    mod.applyMaterialShaderGraphToMaterial(material, { compiledGraph: compiled });

    assert.equal(compiled.surfaceInfo.mode, 'unlit');
    assert.equal(program.surfaceMode, 'unlit');
    assert.equal(compiled.outputValues.alpha.kind, 'float');
    assert.equal(material.transparent, true);
    assert.ok(Math.abs(material.opacity - 0.25) < 0.000001);
    assertColorApprox(material.color, { r: 0, g: 0, b: 0 });
    assertColorApprox(material.emissive, { r: 0x44 / 255, g: 0xaa / 255, b: 0xee / 255 });
});

test('MaterialShaderGraph applies Additive shader node with additive blending render state', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'additive', type: 'additive', color: '#ff8844', inputs: ['Color'], outputs: ['Shader'] }
        ],
        links: [
            { from: 'additive', fromSocket: 'Shader', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const THREERef = {
        NormalBlending: 1,
        CustomBlending: 2,
        SrcAlphaFactor: 3,
        OneMinusSrcAlphaFactor: 4,
        AddEquation: 5,
        OneFactor: 6
    };
    const material = {
        uuid: 'mat-surface-additive-node',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(1, 1, 1),
        emissive: makeTestColor(0, 0, 0),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        depthWrite: true,
        blending: THREERef.NormalBlending,
        blendSrc: THREERef.SrcAlphaFactor,
        blendDst: THREERef.OneMinusSrcAlphaFactor,
        blendEquation: THREERef.AddEquation,
        blendSrcAlpha: THREERef.OneFactor,
        blendDstAlpha: THREERef.OneMinusSrcAlphaFactor,
        blendEquationAlpha: THREERef.AddEquation
    };

    mod.applyMaterialShaderGraphToMaterial(material, { compiledGraph: compiled, THREE: THREERef });

    assert.equal(compiled.surfaceInfo.mode, 'unlit');
    assert.equal(compiled.surfaceInfo.blendMode, 'additive');
    assert.equal(program.surfaceMode, 'unlit');
    assert.equal(program.surfaceBlendMode, 'additive');
    assert.equal(material.transparent, true);
    assert.equal(material.depthWrite, false);
    assert.equal(material.blending, THREERef.CustomBlending);
    assert.equal(material.blendSrc, THREERef.OneFactor);
    assert.equal(material.blendDst, THREERef.OneFactor);
    assertColorApprox(material.color, { r: 0, g: 0, b: 0 });
    assertColorApprox(material.emissive, { r: 1, g: 0x88 / 255, b: 0x44 / 255 });
});

test('MaterialShaderGraph treats direct Surface Value input as grayscale unlit preview', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'value', type: 'value', value: 0.25, outputs: ['Value'] }
        ],
        links: [
            { from: 'value', fromSocket: 'Value', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const material = {
        uuid: 'mat-surface-unlit-value',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(1, 1, 1),
        emissive: makeTestColor(0, 0, 0),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false
    };

    mod.applyMaterialShaderGraphToMaterial(material, { compiledGraph: compiled });

    assert.equal(compiled.surfaceInfo.mode, 'unlit');
    assert.equal(compiled.outputValues.baseColor.kind, 'color');
    assertColorApprox(material.color, { r: 0, g: 0, b: 0 });
    assertColorApprox(material.emissive, { r: 0.25, g: 0.25, b: 0.25 });
    assert.equal(material.userData._shaderGraphGpuBackend, undefined);
});

test('MaterialShaderGraph previews direct Surface normal output through source texture', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const texture = {
        isTexture: true,
        name: 'normal',
        repeat: {
            x: 1,
            y: 1,
            set(x, y) {
                this.x = x;
                this.y = y;
            }
        },
        offset: {
            x: 0,
            y: 0,
            set(x, y) {
                this.x = x;
                this.y = y;
            }
        }
    };
    const material = {
        uuid: 'mat-surface-unlit-normal-preview',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    { id: 'image', type: 'imageTexture', path: 'textures/normal.png', tiling: [2, 2], offset: [0.25, 0.5], outputs: ['Color', 'Alpha'] },
                    { id: 'normal', type: 'normalMap', strength: 0.75, outputs: ['Normal'] }
                ],
                links: [
                    { from: 'image', fromSocket: 'Color', to: 'normal', toSocket: 'Color' },
                    { from: 'normal', fromSocket: 'Normal', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
                ]
            }
        },
        color: makeTestColor(),
        emissive: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        map: null,
        emissiveMap: null
    };

    mod.applyMaterialShaderGraphToMaterial(material, {
        loadTexture() {
            return texture;
        }
    });

    assert.equal(material.map, null);
    assert.equal(material.emissiveMap, texture);
    assertColorApprox(material.color, { r: 0, g: 0, b: 0 });
    assertColorApprox(material.emissive, { r: 1, g: 1, b: 1 });
    assert.equal(texture.repeat.x, 2);
    assert.equal(texture.repeat.y, 2);
    assert.equal(texture.offset.x, 0.25);
    assert.equal(texture.offset.y, 0.5);
});

test('MaterialShaderGraph compiles direct Surface UV output as unlit GPU preview', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'uv', type: 'textureCoordinate', outputs: ['UV', 'Generated'] }
        ],
        links: [
            { from: 'uv', fromSocket: 'UV', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);

    assert.equal(compiled.surfaceInfo.mode, 'unlit');
    assert.equal(compiled.outputValues.baseColor, null);
    assert.equal(program.supported, true);
    assert.equal(program.surfaceMode, 'unlit');
    assert.match(program.expressions.baseColor.code, /vec3\( vUv, 0\.0 \)/);
    assert.equal(program.usesUv, true);
});

test('MaterialShaderGraph compiles direct Surface Geometry Normal as unlit GPU preview', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'geometry', type: 'geometry', outputs: ['Position', 'Normal', 'Tangent', 'True Normal', 'Incoming', 'Backfacing'] }
        ],
        links: [
            { from: 'geometry', fromSocket: 'Normal', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const material = {
        uuid: 'mat-surface-geometry-normal',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        emissive: makeTestColor(),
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

    assert.equal(compiled.surfaceInfo.mode, 'unlit');
    assert.equal(compiled.outputValues.baseColor, null);
    assert.equal(program.supported, true);
    assert.equal(program.surfaceMode, 'unlit');
    assert.equal(program.helpers.includes('geometryData'), true);
    assert.match(program.expressions.baseColor.code, /vShaderGraphWorldNormal/);

    mod.applyMaterialShaderGraphToMaterial(material);
    material.onBeforeCompile(shader, {});

    assert.match(shader.vertexShader, /varying vec3 vShaderGraphWorldNormal;/);
    assert.match(shader.vertexShader, /vShaderGraphWorldNormal = normalize\( mat3\( modelMatrix \) \* objectNormal \);/);
    assert.match(shader.fragmentShader, /normalize\( vShaderGraphWorldNormal \)/);
});

test('MaterialShaderGraph uses Geometry Position as vector source for procedural textures', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'geometry', type: 'geometry', outputs: ['Position', 'Normal', 'Tangent', 'True Normal', 'Incoming', 'Backfacing'] },
            { id: 'noise', type: 'noiseTexture', scale: 3, detail: 4, roughness: 0.5, distortion: 0, outputs: ['Factor', 'Color'] }
        ],
        links: [
            { from: 'geometry', fromSocket: 'Position', to: 'noise', toSocket: 'Vector' },
            { from: 'noise', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);

    assert.equal(compiled.surfaceInfo.mode, 'unlit');
    assert.equal(program.supported, true);
    assert.equal(program.helpers.includes('geometryData'), true);
    assert.equal(program.helpers.includes('proceduralNoise'), true);
    assert.match(program.expressions.baseColor.code, /shaderGraphFbmNoise/);
    assert.match(program.expressions.baseColor.code, /vShaderGraphWorldPosition/);
});

test('MaterialShaderGraph compiles Object Info Color as unlit GPU preview', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'object-info', type: 'objectInfo', outputs: ['Location', 'Color', 'Object Index', 'Material Index', 'Random'] }
        ],
        links: [
            { from: 'object-info', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);

    assert.equal(compiled.surfaceInfo.mode, 'unlit');
    assert.equal(compiled.outputValues.baseColor, null);
    assert.equal(program.supported, true);
    assert.equal(program.surfaceMode, 'unlit');
    assert.equal(program.uniforms.some((uniform) => uniform.shaderGraphSource === 'objectInfo' && uniform.key === 'color'), true);
    assert.match(program.expressions.baseColor.code, /u_object_info_color/);
});

test('MaterialShaderGraph updates Object Info uniforms from render object context', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'object-info', type: 'objectInfo', outputs: ['Location', 'Color', 'Object Index', 'Material Index', 'Random'] }
        ],
        links: [
            { from: 'object-info', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const material = {
        uuid: 'mat-object-info',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        emissive: makeTestColor(),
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
    const rendererSetCalls = [];
    const renderer = {
        getContext() {
            return { tag: 'gl' };
        },
        properties: {
            get() {
                return { uniforms: {} };
            }
        }
    };
    const programHandle = {
        getUniforms() {
            return {
                setValue(_gl, name, value) {
                    rendererSetCalls.push([name, value]);
                }
            };
        }
    };
    const object = {
        uuid: 'object-123',
        name: 'Cube',
        matrixWorld: {
            elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 4, 5, 6, 1]
        },
        userData: {
            color: '#336699'
        }
    };

    mod.applyMaterialShaderGraphToMaterial(material);
    material.onBeforeCompile(shader, renderer);
    const updated = mod.updateMaterialShaderGraphObjectInfoUniforms(
        material,
        object,
        null,
        { materialIndex: 2 },
        renderer,
        programHandle
    );

    assert.equal(updated, true);
    assert.equal(shader.uniforms.u_object_info_color.value.r, 0x33 / 255);
    assert.equal(shader.uniforms.u_object_info_color.value.g, 0x66 / 255);
    assert.equal(shader.uniforms.u_object_info_color.value.b, 0x99 / 255);
    assert.equal(shader.uniforms.u_object_info_location.value.x, 4);
    assert.equal(shader.uniforms.u_object_info_location.value.y, 5);
    assert.equal(shader.uniforms.u_object_info_location.value.z, 6);
    assert.equal(shader.uniforms.u_object_info_material_index.value, 2);
    assert.equal(typeof shader.uniforms.u_object_info_random.value, 'number');
    assert.equal(typeof shader.uniforms.u_object_info_object_index.value, 'number');
    assert.equal(rendererSetCalls.some(([name]) => name === 'u_object_info_color'), true);
    assert.equal(material.uniformsNeedUpdate, true);
});

test('MaterialShaderGraph compiles Texture Coordinate World as unlit GPU preview', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'texcoord', type: 'textureCoordinate', outputs: ['Generated', 'Normal', 'UV', 'Object', 'World', 'Camera', 'Window', 'Reflection'] }
        ],
        links: [
            { from: 'texcoord', fromSocket: 'World', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const material = {
        uuid: 'mat-surface-texcoord-world',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        emissive: makeTestColor(),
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

    assert.equal(compiled.surfaceInfo.mode, 'unlit');
    assert.equal(program.supported, true);
    assert.equal(program.surfaceMode, 'unlit');
    assert.equal(program.helpers.includes('geometryData'), true);
    assert.match(program.expressions.baseColor.code, /vShaderGraphWorldPosition/);

    mod.applyMaterialShaderGraphToMaterial(material);
    material.onBeforeCompile(shader, {});

    assert.match(shader.vertexShader, /varying vec3 vShaderGraphLocalPosition;/);
    assert.match(shader.vertexShader, /varying vec3 vShaderGraphViewPosition;/);
    assert.match(shader.vertexShader, /varying vec4 vShaderGraphClipPosition;/);
    assert.match(shader.vertexShader, /vShaderGraphWorldPosition = shaderGraphWorldPosition\.xyz;/);
    assert.match(shader.fragmentShader, /vShaderGraphWorldPosition/);
});

test('MaterialShaderGraph compiles Texture Coordinate Camera through Image Texture on Principled BSDF', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: mod.PRINCIPLED_BSDF_NODE_ID, type: 'principledBsdf', inputs: ['Base Color', 'Metallic', 'Roughness', 'Normal', 'Emission', 'Alpha', 'AO'], outputs: ['BSDF'], baseColor: '#ffffff', metallic: 0, roughness: 1, ior: 1.5, emission: '#000000', alpha: 1, ao: 1 },
            { id: 'texcoord', type: 'textureCoordinate', outputs: ['Generated', 'Normal', 'UV', 'Object', 'World', 'Camera', 'Window', 'Reflection'] },
            { id: 'image', type: 'imageTexture', inputs: ['Vector', 'Tiling', 'Offset'], outputs: ['Color', 'Alpha', 'R', 'G', 'B'], path: '/textures/test.png', tiling: [1, 1], offset: [0, 0] }
        ],
        links: [
            { from: 'texcoord', fromSocket: 'Camera', to: 'image', toSocket: 'Vector' },
            { from: 'image', fromSocket: 'Color', to: mod.PRINCIPLED_BSDF_NODE_ID, toSocket: 'Base Color' },
            { from: mod.PRINCIPLED_BSDF_NODE_ID, fromSocket: 'BSDF', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const material = {
        uuid: 'mat-texcoord-image-principled',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        emissive: makeTestColor(),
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

    assert.equal(compiled.outputValues.baseColor.kind, 'texture');
    assert.equal(program.supported, true);
    assert.equal(program.helpers.includes('geometryData'), true);
    assert.match(program.expressions.baseColor.code, /texture2D/);
    assert.match(program.expressions.baseColor.code, /vShaderGraphViewPosition/);

    mod.applyMaterialShaderGraphToMaterial(material);
    material.onBeforeCompile(shader, {});

    assert.match(shader.fragmentShader, /texture2D/);
    assert.match(shader.fragmentShader, /vShaderGraphViewPosition/);
});

test('MaterialShaderGraph compiles UV Map UV2 as unlit GPU preview', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'uvmap', type: 'uvMap', outputs: ['UV'], uvChannel: 'UV2' }
        ],
        links: [
            { from: 'uvmap', fromSocket: 'UV', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const material = {
        uuid: 'mat-uvmap-uv2-surface',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        emissive: makeTestColor(),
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

    assert.equal(compiled.surfaceInfo.mode, 'unlit');
    assert.equal(program.supported, true);
    assert.equal(program.surfaceMode, 'unlit');
    assert.equal(program.attributeBindings.some((binding) => binding.attributeName === 'uv2'), true);
    assert.equal(program.attributeBindings.some((binding) => binding.attributeType === 'vec2'), true);
    assert.match(program.expressions.baseColor.code, /vShaderGraphAttr_uvmap_uv2/);

    mod.applyMaterialShaderGraphToMaterial(material);
    material.onBeforeCompile(shader, {});

    assert.match(shader.vertexShader, /attribute vec2 uv2;/);
    assert.match(shader.vertexShader, /varying vec2 vShaderGraphAttr_uvmap_uv2;/);
    assert.match(shader.fragmentShader, /varying vec2 vShaderGraphAttr_uvmap_uv2;/);
});

test('MaterialGraphRuntime recompiles a connected UV Map when its channel changes', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'uvmap', type: 'uvMap', outputs: ['UV'], uvChannel: 'UV0' },
            { id: 'image', type: 'imageTexture', path: 'textures/albedo.png', inputs: ['Vector'], outputs: ['Color'] }
        ],
        links: [
            { from: 'uvmap', fromSocket: 'UV', to: 'image', toSocket: 'Vector' },
            { from: 'image', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const material = {
        uuid: 'mat-uv-channel-live-update',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        emissive: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        defines: {}
    };
    const runtime = new mod.MaterialGraphRuntime(material);
    runtime.apply();
    const previousSignature = material.userData._shaderGraphGpuProgram.signature;

    const nextGraph = JSON.parse(JSON.stringify(graph));
    nextGraph.nodes[1].uvChannel = 'UV1';
    const flags = runtime.setGraph(nextGraph);
    assert.equal(flags.topologyDirty, true);
    runtime.apply();

    assert.notEqual(material.userData._shaderGraphGpuProgram.signature, previousSignature);
    assert.equal(material.userData._shaderGraphGpuProgram.attributeBindings.some((binding) => binding.attributeName === 'uv1'), true);

    const sceneMaterial = {
        uuid: 'mat-uv-channel-scene-instance',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        emissive: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        defines: {}
    };
    mod.applyShaderGraphMaterialState(sceneMaterial, { graph });
    const sceneSignature = sceneMaterial.userData._shaderGraphGpuProgram.signature;
    mod.applyShaderGraphMaterialState(sceneMaterial, { graph: nextGraph });
    assert.notEqual(sceneMaterial.userData._shaderGraphGpuProgram.signature, sceneSignature);
    assert.equal(sceneMaterial.userData._shaderGraphGpuProgram.attributeBindings.some((binding) => binding.attributeName === 'uv1'), true);
});

test('MaterialShaderGraph compiles UV Map UV1 through Image Texture on Principled BSDF', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: mod.PRINCIPLED_BSDF_NODE_ID, type: 'principledBsdf', inputs: ['Base Color', 'Metallic', 'Roughness', 'Normal', 'Emission', 'Alpha', 'AO'], outputs: ['BSDF'], baseColor: '#ffffff', metallic: 0, roughness: 1, ior: 1.5, emission: '#000000', alpha: 1, ao: 1 },
            { id: 'uvmap', type: 'uvMap', outputs: ['UV'], uvChannel: 'UV1' },
            { id: 'image', type: 'imageTexture', inputs: ['Vector', 'Tiling', 'Offset'], outputs: ['Color', 'Alpha', 'R', 'G', 'B'], path: '/textures/test.png', tiling: [1, 1], offset: [0, 0] }
        ],
        links: [
            { from: 'uvmap', fromSocket: 'UV', to: 'image', toSocket: 'Vector' },
            { from: 'image', fromSocket: 'Color', to: mod.PRINCIPLED_BSDF_NODE_ID, toSocket: 'Base Color' },
            { from: mod.PRINCIPLED_BSDF_NODE_ID, fromSocket: 'BSDF', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const material = {
        uuid: 'mat-uvmap-uv1-image-principled',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        emissive: makeTestColor(),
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

    assert.equal(program.supported, true);
    assert.equal(program.usesUv, true);
    assert.equal(program.attributeBindings.some((binding) => binding.attributeName === 'uv1'), true);
    assert.match(program.expressions.baseColor.code, /texture2D/);
    assert.match(program.expressions.baseColor.code, /vShaderGraphAttr_uvmap_uv1/);

    mod.applyMaterialShaderGraphToMaterial(material);
    material.onBeforeCompile(shader, {});

    assert.match(shader.vertexShader, /attribute vec2 uv1;/);
    assert.match(shader.fragmentShader, /texture2D/);
    assert.match(shader.fragmentShader, /vShaderGraphAttr_uvmap_uv1/);
});

test('MaterialShaderGraph compiles Mapping as unlit GPU preview', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'mapping', type: 'mapping', inputs: ['Vector', 'Location', 'Rotation', 'Scale'], outputs: ['Vector'], location: [0.25, 0.1, 0], rotation: [0, 0, 0.5], scale: [2, 1.5, 1] }
        ],
        links: [
            { from: 'mapping', fromSocket: 'Vector', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const material = {
        uuid: 'mat-mapping-surface',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        emissive: makeTestColor(),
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

    assert.equal(compiled.surfaceInfo.mode, 'unlit');
    assert.equal(program.supported, true);
    assert.match(program.expressions.baseColor.code, /shaderGraphMapping/);
    assert.equal(program.uniforms.some((uniform) => uniform.key === 'location' && uniform.type === 'vec3'), true);
    assert.equal(program.uniforms.some((uniform) => uniform.key === 'rotation' && uniform.type === 'vec3'), true);
    assert.equal(program.uniforms.some((uniform) => uniform.key === 'scale' && uniform.type === 'vec3'), true);

    mod.applyMaterialShaderGraphToMaterial(material);
    material.onBeforeCompile(shader, {});

    assert.match(shader.fragmentShader, /vec3 shaderGraphMapping/);
    assert.match(shader.fragmentShader, /u_mapping_location/);
    assert.match(shader.fragmentShader, /u_mapping_rotation/);
    assert.match(shader.fragmentShader, /u_mapping_scale/);
});

test('MaterialShaderGraph compiles Mapping presets for geometry-driven projection', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'matcap', type: 'mapping', mappingType: 'Matcap', inputs: ['Vector', 'Location', 'Rotation', 'Scale'], outputs: ['Vector'], location: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
            { id: 'screen', type: 'mapping', mappingType: 'Screen-space', inputs: ['Vector', 'Location', 'Rotation', 'Scale'], outputs: ['Vector'], location: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
            { id: 'world', type: 'mapping', mappingType: 'World-space', inputs: ['Vector', 'Location', 'Rotation', 'Scale'], outputs: ['Vector'], location: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
            { id: 'object', type: 'mapping', mappingType: 'Object-space', inputs: ['Vector', 'Location', 'Rotation', 'Scale'], outputs: ['Vector'], location: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
            { id: 'spherical', type: 'mapping', mappingType: 'Spherical', inputs: ['Vector', 'Location', 'Rotation', 'Scale'], outputs: ['Vector'], location: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
            { id: 'mixA', type: 'mixColor', factor: 0.5, colorA: '#ffffff', colorB: '#000000', inputs: ['Factor', 'Color A', 'Color B'], outputs: ['Color'] },
            { id: 'mixB', type: 'mixColor', factor: 0.5, colorA: '#ffffff', colorB: '#000000', inputs: ['Factor', 'Color A', 'Color B'], outputs: ['Color'] },
            { id: 'mixC', type: 'mixColor', factor: 0.5, colorA: '#ffffff', colorB: '#000000', inputs: ['Factor', 'Color A', 'Color B'], outputs: ['Color'] },
            { id: 'mixD', type: 'mixColor', factor: 0.5, colorA: '#ffffff', colorB: '#000000', inputs: ['Factor', 'Color A', 'Color B'], outputs: ['Color'] }
        ],
        links: [
            { from: 'matcap', fromSocket: 'Vector', to: 'mixA', toSocket: 'Color A' },
            { from: 'screen', fromSocket: 'Vector', to: 'mixA', toSocket: 'Color B' },
            { from: 'world', fromSocket: 'Vector', to: 'mixB', toSocket: 'Color A' },
            { from: 'object', fromSocket: 'Vector', to: 'mixB', toSocket: 'Color B' },
            { from: 'mixA', fromSocket: 'Color', to: 'mixC', toSocket: 'Color A' },
            { from: 'mixB', fromSocket: 'Color', to: 'mixC', toSocket: 'Color B' },
            { from: 'spherical', fromSocket: 'Vector', to: 'mixD', toSocket: 'Color A' },
            { from: 'mixC', fromSocket: 'Color', to: 'mixD', toSocket: 'Color B' },
            { from: 'mixD', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };

    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const material = {
        uuid: 'mat-mapping-presets',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        emissive: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false
    };
    const shader = {
        uniforms: {},
        vertexShader: 'void main() {\n#include <beginnormal_vertex>\n#include <defaultnormal_vertex>\n#include <begin_vertex>\n#include <project_vertex>\n}',
        fragmentShader: 'void main() {\nvec4 diffuseColor = vec4( diffuse, opacity );\nvec3 totalEmissiveRadiance = emissive;\n#include <opaque_fragment>\n}'
    };

    assert.equal(program.supported, true);
    assert.match(program.expressions.baseColor.code, /shaderGraphMatcapUv/);
    assert.match(program.expressions.baseColor.code, /shaderGraphScreenSpaceUv/);
    assert.match(program.expressions.baseColor.code, /vShaderGraphWorldPosition/);
    assert.match(program.expressions.baseColor.code, /vShaderGraphLocalPosition/);
    assert.match(program.expressions.baseColor.code, /shaderGraphSphericalUv/);

    mod.applyMaterialShaderGraphToMaterial(material);
    material.onBeforeCompile(shader, {});

    assert.match(shader.vertexShader, /vShaderGraphLocalNormal/);
    assert.match(shader.vertexShader, /vShaderGraphViewNormal = normalize\( transformedNormal \)/);
    assert.match(shader.vertexShader, /vShaderGraphViewPosition = mvPosition\.xyz/);
    assert.match(shader.vertexShader, /vShaderGraphClipPosition = gl_Position/);
    assert.ok(shader.vertexShader.indexOf('vShaderGraphViewNormal = normalize( transformedNormal )') > shader.vertexShader.indexOf('#include <defaultnormal_vertex>'));
    assert.ok(shader.vertexShader.indexOf('vShaderGraphViewPosition = mvPosition.xyz') > shader.vertexShader.indexOf('#include <project_vertex>'));
    assert.match(shader.fragmentShader, /vShaderGraphViewNormal/);
    assert.match(shader.fragmentShader, /shaderGraphMatcapUv/);
});

test('MaterialShaderGraph compiles Directional Matcap in world space', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            {
                id: 'directional',
                type: 'mapping',
                mappingType: 'Directional Matcap',
                inputs: ['Vector', 'Direction', 'Location', 'Rotation', 'Scale'],
                outputs: ['Vector'],
                direction: [0, -1, 0],
                location: [0, 0, 0],
                rotation: [0, 0, 0],
                scale: [1, 1, 1]
            }
        ],
        links: [
            { from: 'directional', fromSocket: 'Vector', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };

    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const material = {
        uuid: 'mat-directional-matcap',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        emissive: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false
    };
    const shader = {
        uniforms: {},
        vertexShader: 'void main() {\n#include <beginnormal_vertex>\n#include <defaultnormal_vertex>\n#include <begin_vertex>\n#include <project_vertex>\n}',
        fragmentShader: 'void main() {\nvec4 diffuseColor = vec4( diffuse, opacity );\nvec3 totalEmissiveRadiance = emissive;\n#include <opaque_fragment>\n}'
    };

    assert.equal(program.supported, true);
    assert.match(program.expressions.baseColor.code, /shaderGraphDirectionalMatcapUv/);
    assert.match(program.expressions.baseColor.code, /vShaderGraphWorldNormal/);
    assert.equal(program.uniforms.some((uniform) => uniform.key === 'direction' && uniform.type === 'vec3'), true);

    mod.applyMaterialShaderGraphToMaterial(material);
    material.onBeforeCompile(shader, {});

    assert.match(shader.fragmentShader, /shaderGraphDirectionalMatcapUv/);
    assert.match(shader.fragmentShader, /u_directional_direction/);
});

test('MaterialShaderNodeRegistry exposes Directional Matcap direction controls', async () => {
    const registry = await loadEsmModuleFromRepo('engine/shared/MaterialShaderNodeRegistry.js');
    const definition = registry.getMaterialShaderNodeDefinition('mapping');
    const mappingType = definition.controls.find((control) => control.key === 'mappingType');
    const direction = definition.controls.find((control) => control.key === 'direction');
    const node = registry.createMaterialShaderNodeFromDefinition('mapping', { id: 'directional' });

    assert.equal(mappingType.options.includes('Directional Matcap'), true);
    assert.deepEqual(direction.visibleWhen, { key: 'mappingType', value: 'Directional Matcap' });
    assert.deepEqual(node.direction, [0, 0, 1]);
    assert.equal(node.inputs.includes('Direction'), true);
});

test('MaterialShaderNodeRegistry exposes 2D and 3D dropdowns for procedural textures', async () => {
    const registry = await loadEsmModuleFromRepo('engine/shared/MaterialShaderNodeRegistry.js');
    for (const type of ['noiseTexture', 'voronoiTexture']) {
        const definition = registry.getMaterialShaderNodeDefinition(type);
        const control = definition.controls.find((entry) => entry.key === 'dimensions');
        const node = registry.createMaterialShaderNodeFromDefinition(type, { id: `${type}-3d-control` });

        assert.equal(control.kind, 'select');
        assert.equal(control.label, 'Dimensions');
        assert.deepEqual(control.options, ['2D', '3D']);
        assert.equal(control.renderOnChange, true);
        assert.equal(node.dimensions, '2D');
    }
});

test('MaterialShaderNodeRegistry exposes improved Bump controls', async () => {
    const registry = await loadEsmModuleFromRepo('engine/shared/MaterialShaderNodeRegistry.js');
    const definition = registry.getMaterialShaderNodeDefinition('bump');
    const node = registry.createMaterialShaderNodeFromDefinition('bump', { id: 'bump-controls' });
    const channel = definition.controls.find((entry) => entry.key === 'heightChannel');
    const invert = definition.controls.find((entry) => entry.key === 'invert');

    assert.equal(channel.kind, 'select');
    assert.deepEqual(channel.options, ['Luminance', 'Red', 'Green', 'Blue']);
    assert.equal(channel.renderOnChange, true);
    assert.equal(invert.kind, 'checkbox');
    assert.equal(node.heightChannel, 'Red');
    assert.equal(node.invert, false);
    assert.equal(node.strength, 1);
    assert.equal(node.distance, 1);
});

test('MaterialShaderGraph compiles Float Curve as unlit GPU preview', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'factor', type: 'value', value: 0.25, outputs: ['Value'] },
            { id: 'curve', type: 'floatCurve', curve: '0,0;0.5,1;1,0', inputs: ['Factor'], outputs: ['Value'] }
        ],
        links: [
            { from: 'factor', fromSocket: 'Value', to: 'curve', toSocket: 'Factor' },
            { from: 'curve', fromSocket: 'Value', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const material = {
        uuid: 'mat-float-curve-surface',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        emissive: makeTestColor(),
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

    assert.equal(compiled.surfaceInfo.mode, 'unlit');
    assert.equal(program.supported, true);
    assert.match(program.expressions.baseColor.code, /\* u_factor_value/);
    assert.match(program.expressions.baseColor.code, /u_factor_value/);

    mod.applyMaterialShaderGraphToMaterial(material);
    material.onBeforeCompile(shader, {});

    assert.match(shader.fragmentShader, /u_factor_value/);
    assert.match(shader.fragmentShader, /\* u_factor_value/);
});

test('MaterialShaderGraph compiles Mix Shader with textured shader branches', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'mix', type: 'mixShader', factor: 0.5, inputs: ['Factor', 'Shader A', 'Shader B'], outputs: ['Shader'] },
            { id: 'imageA', type: 'imageTexture', inputs: ['Vector', 'Tiling', 'Offset'], outputs: ['Color', 'Alpha', 'R', 'G', 'B'], path: '/textures/a.png', tiling: [1, 1], offset: [0, 0] },
            { id: 'imageB', type: 'imageTexture', inputs: ['Vector', 'Tiling', 'Offset'], outputs: ['Color', 'Alpha', 'R', 'G', 'B'], path: '/textures/b.png', tiling: [1, 1], offset: [0, 0] },
            { id: 'shaderA', type: 'principledBsdf', baseColor: '#ffffff', metallic: 0, roughness: 1, ior: 1.5, emission: '#000000', alpha: 1, ao: 1, inputs: ['Base Color', 'Metallic', 'Roughness', 'Normal', 'Emission', 'Alpha', 'AO'], outputs: ['BSDF'] },
            { id: 'shaderB', type: 'principledBsdf', baseColor: '#ffffff', metallic: 0, roughness: 1, ior: 1.5, emission: '#000000', alpha: 1, ao: 1, inputs: ['Base Color', 'Metallic', 'Roughness', 'Normal', 'Emission', 'Alpha', 'AO'], outputs: ['BSDF'] }
        ],
        links: [
            { from: 'imageA', fromSocket: 'Color', to: 'shaderA', toSocket: 'Base Color' },
            { from: 'imageB', fromSocket: 'Color', to: 'shaderB', toSocket: 'Base Color' },
            { from: 'shaderA', fromSocket: 'BSDF', to: 'mix', toSocket: 'Shader A' },
            { from: 'shaderB', fromSocket: 'BSDF', to: 'mix', toSocket: 'Shader B' },
            { from: 'mix', fromSocket: 'Shader', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const material = {
        uuid: 'mat-mix-shader-textures',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        emissive: makeTestColor(),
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

    assert.equal(program.supported, true);
    assert.match(program.expressions.baseColor.code, /\* u_mix_factor/);
    assert.match(program.expressions.baseColor.code, /texture2D/);
    assert.equal(program.uniforms.some((uniform) => uniform.name === 'u_mix_factor'), true);

    mod.applyMaterialShaderGraphToMaterial(material);
    material.onBeforeCompile(shader, {});

    assert.match(shader.fragmentShader, /u_mix_factor/);
    assert.match(shader.fragmentShader, /texture2D/);
    assert.match(shader.fragmentShader, /\* u_mix_factor/);
});

test('MaterialShaderGraph compiles Mix Shader Add with a complementary texture mask', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'mix', type: 'mixShader', mode: 'Add', factor: 0.5, inputs: ['Factor', 'Shader A', 'Shader B'], outputs: ['Shader'] },
            { id: 'mask', type: 'imageTexture', inputs: ['Vector', 'Tiling', 'Offset'], outputs: ['Color', 'Alpha', 'R', 'G', 'B'], path: '/textures/mask.png', tiling: [1, 1], offset: [0, 0] },
            { id: 'shaderA', type: 'principledBsdf', baseColor: '#ff0000', metallic: 0, roughness: 1, ior: 1.5, emission: '#000000', alpha: 1, ao: 1, inputs: ['Base Color', 'Metallic', 'Roughness', 'Normal', 'Emission', 'Alpha', 'AO'], outputs: ['BSDF'] },
            { id: 'shaderB', type: 'principledBsdf', baseColor: '#0000ff', metallic: 0, roughness: 1, ior: 1.5, emission: '#000000', alpha: 1, ao: 1, inputs: ['Base Color', 'Metallic', 'Roughness', 'Normal', 'Emission', 'Alpha', 'AO'], outputs: ['BSDF'] }
        ],
        links: [
            { from: 'mask', fromSocket: 'Alpha', to: 'mix', toSocket: 'Factor' },
            { from: 'shaderA', fromSocket: 'BSDF', to: 'mix', toSocket: 'Shader A' },
            { from: 'shaderB', fromSocket: 'BSDF', to: 'mix', toSocket: 'Shader B' },
            { from: 'mix', fromSocket: 'Shader', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };

    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);

    assert.equal(program.supported, true);
    assert.match(program.expressions.baseColor.code, /1\.0 - clamp\(/);
    assert.match(program.expressions.baseColor.code, /texture2D/);
    assert.doesNotMatch(program.expressions.baseColor.code, /\+ \( [^)]* \+ [^)]* \)/);
});

test('MaterialShaderGraph compiles Mix Shader overlay mode into GPU expressions', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'mix', type: 'mixShader', mode: 'Overlay', factor: 0.75, inputs: ['Factor', 'Shader A', 'Shader B'], outputs: ['Shader'] },
            { id: 'shaderA', type: 'principledBsdf', baseColor: '#808080', metallic: 0.2, roughness: 0.1, ior: 1.5, emission: '#000000', alpha: 1, ao: 1, inputs: ['Base Color', 'Metallic', 'Roughness', 'Normal', 'Emission', 'Alpha', 'AO'], outputs: ['BSDF'] },
            { id: 'shaderB', type: 'principledBsdf', baseColor: '#4040ff', metallic: 0.8, roughness: 0.7, ior: 1.5, emission: '#000000', alpha: 1, ao: 1, inputs: ['Base Color', 'Metallic', 'Roughness', 'Normal', 'Emission', 'Alpha', 'AO'], outputs: ['BSDF'] }
        ],
        links: [
            { from: 'shaderA', fromSocket: 'BSDF', to: 'mix', toSocket: 'Shader A' },
            { from: 'shaderB', fromSocket: 'BSDF', to: 'mix', toSocket: 'Shader B' },
            { from: 'mix', fromSocket: 'Shader', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };

    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);

    assert.equal(program.supported, true);
    assert.match(program.expressions.baseColor.code, /step\( vec3\( 0\.5 \)/);
    assert.match(program.expressions.baseColor.code, /vec3\( 1\.0 \) - vec3\( 2\.0 \)/);
    assert.match(program.expressions.roughness.code, /step\( 0\.5,/);
});

test('MaterialShaderGraph compiles Optics BSDF with scene capture, planar reflection, and refraction', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            {
                id: 'optics',
                type: 'opticsBsdf',
                inputs: ['Base Color', 'Reflection Tint', 'Refraction Tint', 'Normal', 'Reflection', 'Refraction', 'Roughness', 'Alpha', 'AO'],
                outputs: ['BSDF'],
                baseColor: '#808080',
                reflectionTint: '#ffffff',
                refractionTint: '#88ccff',
                reflection: 0.7,
                refraction: 0.4,
                roughness: 0.2,
                ior: 1.45,
                fresnelHardness: 0.3,
                alpha: 1,
                ao: 1,
                source: 'Scene Capture',
                reflectionMode: 'Planar',
                sceneResolution: '256',
                sceneUpdateMode: 'Realtime'
            }
        ],
        links: [
            { from: 'optics', fromSocket: 'BSDF', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };

    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);

    assert.equal(program.supported, true);
    assert.equal(program.surfaceMode, 'lit');
    assert.match(program.expressions.baseColor.code, /shaderGraphOpticsBaseColor_optics/);
    assert.match(program.expressions.baseColor.code, /, 256\.0 \)/);
    assert.equal(program.uniforms.some((uniform) => uniform.key === 'sceneCaptureMap' && uniform.shaderGraphSource === 'optics'), true);
    assert.equal(program.uniforms.some((uniform) => uniform.key === 'planarReflectionMatrix' && uniform.shaderGraphSource === 'optics'), true);
    assert.equal(program.helperDeclarations.some((declaration) => /shaderGraphOpticsSceneCaptureColor/.test(declaration)), true);
    assert.equal(program.helperDeclarations.some((declaration) => /shaderGraphOpticsPlanarColor/.test(declaration)), true);
    assert.equal(program.helperDeclarations.some((declaration) => /captureResolution/.test(declaration)), true);
});

test('MaterialShaderGraph injects direct Optics BSDF lighting override and refraction quality quantization', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            {
                id: 'optics',
                type: 'opticsBsdf',
                inputs: ['Base Color', 'Reflection Tint', 'Refraction Tint', 'Normal', 'Reflection', 'Refraction', 'Roughness', 'Alpha', 'AO'],
                outputs: ['BSDF'],
                baseColor: '#000000',
                reflectionTint: '#ffffff',
                refractionTint: '#ffffff',
                reflection: 0,
                refraction: 1,
                roughness: 0.1,
                ior: 1.45,
                alpha: 1,
                ao: 1,
                source: 'Scene Capture',
                reflectionMode: 'Local',
                sceneResolution: '64'
            }
        ],
        links: [
            { from: 'optics', fromSocket: 'BSDF', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };

    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const material = {
        uuid: 'mat-optics-direct',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        emissive: makeTestColor(),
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

    assert.ok(program.opticsLighting);
    assert.match(program.opticsLighting.lightingMix.code, /u_optics_refraction/);
    assert.match(program.helperDeclarations.join('\n'), /captureScale = min\( 1\.0, captureResolution \/ max\( max\( sceneColorSize\.x, sceneColorSize\.y \), 1\.0 \) \)/);

    mod.applyMaterialShaderGraphToMaterial(material);
    material.onBeforeCompile(shader, {});

    assert.match(shader.fragmentShader, /shaderGraphOpticsLightingMix/);
    assert.match(shader.fragmentShader, /outgoingLight = mix\( outgoingLight, shaderGraphOpticsBaseColor_optics/);
});

test('MaterialShaderGraph reports optics capture requirements from optics shader nodes', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            {
                id: 'optics',
                type: 'opticsBsdf',
                inputs: ['Base Color', 'Reflection Tint', 'Refraction Tint', 'Normal', 'Reflection', 'Refraction', 'Roughness', 'Alpha', 'AO'],
                outputs: ['BSDF'],
                reflection: 0.8,
                refraction: 0.5,
                source: 'Scene Capture',
                reflectionMode: 'Local',
                sceneResolution: '512',
                sceneUpdateMode: 'On Move'
            }
        ],
        links: [
            { from: 'optics', fromSocket: 'BSDF', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };

    const settings = mod.getMaterialShaderGraphOpticsCaptureSettings(graph);

    assert.deepEqual(settings, {
        usesSceneCapture: true,
        usesCubeCapture: true,
        usesPlanarCapture: false,
        usesRefraction: true,
        resolution: 512,
        updateMode: 1
    });
});

test('MaterialShaderGraph updates optics runtime uniforms from engine captures', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            {
                id: 'optics',
                type: 'opticsBsdf',
                inputs: ['Base Color', 'Reflection Tint', 'Refraction Tint', 'Normal', 'Reflection', 'Refraction', 'Roughness', 'Alpha', 'AO'],
                outputs: ['BSDF'],
                reflection: 0.8,
                refraction: 0.5,
                source: 'Scene Capture',
                reflectionMode: 'Planar'
            }
        ],
        links: [
            { from: 'optics', fromSocket: 'BSDF', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };

    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const material = {
        userData: {
            shaderGraph: graph,
            _shaderGraphGpuBackend: { program },
            _compiledShaderGraphGpuShader: { uniforms: {} }
        },
        uniformsNeedUpdate: false
    };

    program.uniforms.forEach((uniform) => {
        material.userData._compiledShaderGraphGpuShader.uniforms[uniform.name] = { value: uniform.value };
    });

    const planarMatrix = { elements: [
        1, 0, 0, 0,
        0, 1, 0, 0,
        0, 0, 1, 0,
        0, 0, 0, 1
    ] };
    const object = {
        userData: {
            _layerOpticsSceneCaptureRuntime: { renderTarget: { texture: { id: 'cubeTex' } }, hasCapture: true },
            _layerOpticsPlanarCaptureRuntime: { renderTarget: { texture: { id: 'planarTex' } }, textureMatrix: planarMatrix, hasCapture: true }
        }
    };
    const engine = {
        globalUniforms: {
            uLayerSceneColor: { value: { id: 'sceneColorTex' } },
            uLayerSceneColorAvailable: { value: 1 },
            uLayerSceneColorSize: { value: { x: 640, y: 360 } }
        },
        _getLayerEnvironmentTexture: () => ({ id: 'envTex' }),
        _getLayerEnvironmentFallbackColor: () => ({ r: 0.1, g: 0.2, b: 0.3 })
    };

    const changed = mod.updateMaterialShaderGraphOpticsUniforms(material, object, null, null, null, null, { engine });

    const opticsUniforms = Object.fromEntries(program.uniforms.filter((uniform) => uniform.shaderGraphSource === 'optics').map((uniform) => [uniform.key, uniform.name]));
    assert.equal(changed, true);
    assert.equal(material.userData._compiledShaderGraphGpuShader.uniforms[opticsUniforms.environmentMap].value.id, 'envTex');
    assert.equal(material.userData._compiledShaderGraphGpuShader.uniforms[opticsUniforms.sceneCaptureMap].value.id, 'cubeTex');
    assert.equal(material.userData._compiledShaderGraphGpuShader.uniforms[opticsUniforms.planarReflectionMap].value.id, 'planarTex');
    assert.deepEqual(material.userData._compiledShaderGraphGpuShader.uniforms[opticsUniforms.planarReflectionMatrix].value, planarMatrix);
    assert.equal(material.userData._compiledShaderGraphGpuShader.uniforms[opticsUniforms.sceneColor].value.id, 'sceneColorTex');
    assert.equal(material.uniformsNeedUpdate, true);
});

test('MaterialShaderGraph uploads optics sampler uniforms with renderer texture manager', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            {
                id: 'optics',
                type: 'opticsBsdf',
                inputs: ['Base Color', 'Reflection Tint', 'Refraction Tint', 'Normal', 'Reflection', 'Refraction', 'Roughness', 'Alpha', 'AO'],
                outputs: ['BSDF'],
                reflection: 1,
                refraction: 0.35,
                source: 'Scene Capture',
                reflectionMode: 'Planar'
            }
        ],
        links: [
            { from: 'optics', fromSocket: 'BSDF', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };

    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const material = {
        userData: {
            shaderGraph: graph,
            _shaderGraphGpuBackend: { program },
            _compiledShaderGraphGpuShader: { uniforms: {} }
        },
        uniformsNeedUpdate: false
    };

    program.uniforms.forEach((uniform) => {
        material.userData._compiledShaderGraphGpuShader.uniforms[uniform.name] = { value: uniform.value };
    });

    const rendererTextureManager = {
        allocateTextureUnit() { return 0; },
        setTexture2D() {},
        setTextureCube() {},
        isReversedDepthBuffer() { return false; }
    };
    const uniformCalls = [];
    const renderer = {
        textures: rendererTextureManager,
        getContext() { return { SAMPLER_2D_SHADOW: 0 }; }
    };
    const programHandle = {
        getUniforms() {
            return {
                setValue(gl, name, value, textures) {
                    uniformCalls.push({ gl, name, value, textures });
                }
            };
        }
    };
    const object = {
        userData: {
            _layerOpticsSceneCaptureRuntime: { renderTarget: { texture: { id: 'cubeTex', isCubeTexture: true } }, hasCapture: true },
            _layerOpticsPlanarCaptureRuntime: { renderTarget: { texture: { id: 'planarTex', isTexture: true } }, textureMatrix: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }, hasCapture: true }
        }
    };
    const engine = {
        globalUniforms: {
            uLayerSceneColor: { value: { id: 'sceneColorTex', isTexture: true } },
            uLayerSceneColorAvailable: { value: 1 },
            uLayerSceneColorSize: { value: { x: 320, y: 180 } }
        },
        _getLayerEnvironmentTexture: () => ({ id: 'envTex', isTexture: true }),
        _getLayerEnvironmentFallbackColor: () => ({ r: 0.1, g: 0.2, b: 0.3 })
    };

    mod.updateMaterialShaderGraphOpticsUniforms(material, object, null, null, renderer, programHandle, { engine });

    const opticsSamplerNames = new Set(
        program.uniforms
            .filter((uniform) => uniform.shaderGraphSource === 'optics' && (uniform.type === 'sampler2D' || uniform.type === 'samplerCube'))
            .map((uniform) => uniform.name)
    );

    assert.ok(opticsSamplerNames.size > 0);
    opticsSamplerNames.forEach((uniformName) => {
        const call = uniformCalls.find((entry) => entry.name === uniformName);
        assert.ok(call, `expected direct upload call for ${uniformName}`);
        assert.equal(call.textures, rendererTextureManager);
    });
});

test('MaterialShaderGraph optics uses native normal pipeline and keeps reflection/refraction texture inputs on GPU', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'base', type: 'rgb', color: '#808080', outputs: ['Color'] },
            { id: 'normal-image', type: 'imageTexture', path: 'textures/normal.png', inputs: ['Vector', 'Tiling', 'Offset'], outputs: ['Color', 'Alpha'] },
            { id: 'normal-map', type: 'normalMap', inputs: ['Color', 'Strength'], outputs: ['Normal'], strength: 0.75, space: 'Tangent' },
            { id: 'reflection-image', type: 'imageTexture', path: 'textures/reflection-mask.png', inputs: ['Vector', 'Tiling', 'Offset'], outputs: ['Color', 'Alpha'] },
            { id: 'refraction-image', type: 'imageTexture', path: 'textures/refraction-mask.png', inputs: ['Vector', 'Tiling', 'Offset'], outputs: ['Color', 'Alpha'] },
            {
                id: 'optics',
                type: 'opticsBsdf',
                inputs: ['Base Color', 'Reflection Tint', 'Refraction Tint', 'Normal', 'Reflection', 'Refraction', 'Roughness', 'Alpha', 'AO'],
                outputs: ['BSDF'],
                reflection: 0.5,
                refraction: 0.3,
                source: 'Scene Capture',
                reflectionMode: 'Planar'
            }
        ],
        links: [
            { from: 'base', fromSocket: 'Color', to: 'optics', toSocket: 'Base Color' },
            { from: 'normal-image', fromSocket: 'Color', to: 'normal-map', toSocket: 'Color' },
            { from: 'normal-map', fromSocket: 'Normal', to: 'optics', toSocket: 'Normal' },
            { from: 'reflection-image', fromSocket: 'Color', to: 'optics', toSocket: 'Reflection' },
            { from: 'refraction-image', fromSocket: 'Color', to: 'optics', toSocket: 'Refraction' },
            { from: 'optics', fromSocket: 'BSDF', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };

    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const material = {
        userData: { shaderGraph: graph },
        color: makeTestColor(1, 1, 1),
        normalScale: { x: 1, y: 1, set(x, y) { this.x = x; this.y = y; } },
        normalMap: null,
        bumpMap: null,
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false
    };

    const loadedTextures = new Map();
    mod.applyMaterialShaderGraphToMaterial(material, {
        loadTexture(pathValue) {
            const texture = { isTexture: true, path: pathValue };
            loadedTextures.set(pathValue, texture);
            return texture;
        }
    });

    const reflectionSampler = program.uniforms.find((uniform) => uniform.nodeId === 'reflection-image' && uniform.key === 'path');
    const refractionSampler = program.uniforms.find((uniform) => uniform.nodeId === 'refraction-image' && uniform.key === 'path');

    assert.equal(material.normalMap, loadedTextures.get('textures/normal.png'));
    assert.equal(material.normalScale.x, 0.75);
    assert.equal(material.normalScale.y, 0.75);
    assert.match(program.expressions.baseColor.code, /inverseTransformDirection\( normal, viewMatrix \)/);
    assert.ok(reflectionSampler);
    assert.ok(refractionSampler);
    assert.ok(program.expressions.baseColor.code.includes(reflectionSampler.name));
    assert.ok(program.expressions.baseColor.code.includes(refractionSampler.name));
    assert.equal(program.expressions.baseColor.usesUv, true);
});

test('MaterialShaderGraph shader surfaces stay opaque by default without explicit alpha', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'optics', type: 'opticsBsdf', inputs: ['Base Color', 'Reflection Tint', 'Refraction Tint', 'Normal', 'Reflection', 'Refraction', 'Roughness', 'Alpha', 'AO'], outputs: ['BSDF'] }
        ],
        links: [
            { from: 'optics', fromSocket: 'BSDF', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };

    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);

    assert.ok(program.expressions.alpha);
    assert.equal(program.expressions.alpha.code, '1.0');
});

test('MaterialShaderGraph marks native normal strength changes for immediate refresh', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'image', type: 'imageTexture', path: 'textures/normal.png', inputs: ['Vector', 'Tiling', 'Offset'], outputs: ['Color', 'Alpha'] },
            { id: 'normalMap', type: 'normalMap', inputs: ['Color', 'Strength'], outputs: ['Normal'], strength: 0.25, space: 'Tangent' },
            { id: 'bsdf', type: 'principledBsdf', inputs: ['Base Color', 'Metallic', 'Roughness', 'Normal', 'Emission', 'Alpha', 'AO'], outputs: ['BSDF'] }
        ],
        links: [
            { from: 'image', fromSocket: 'Color', to: 'normalMap', toSocket: 'Color' },
            { from: 'normalMap', fromSocket: 'Normal', to: 'bsdf', toSocket: 'Normal' },
            { from: 'bsdf', fromSocket: 'BSDF', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };

    const material = {
        userData: { shaderGraph: graph },
        color: makeTestColor(1, 1, 1),
        normalScale: { x: 1, y: 1, set(x, y) { this.x = x; this.y = y; } },
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        needsUpdate: false,
        uniformsNeedUpdate: false
    };

    const runtime = mod.getMaterialGraphRuntime(material, {
        loadTexture(pathValue) {
            return { isTexture: true, path: pathValue };
        }
    });

    runtime.apply({
        loadTexture(pathValue) {
            return { isTexture: true, path: pathValue };
        }
    });

    material.needsUpdate = false;
    material.uniformsNeedUpdate = false;

    runtime.patchNodeValue('normalMap', 'strength', 0.8);
    runtime.apply({
        loadTexture(pathValue) {
            return { isTexture: true, path: pathValue };
        }
    });

    assert.equal(material.normalScale.x, 0.8);
    assert.equal(material.normalScale.y, 0.8);
    assert.equal(material.needsUpdate, true);
    assert.equal(material.uniformsNeedUpdate, true);
});

test('MaterialShaderGraph tracks nested Principled BSDF dependencies for scalar RGB inputs', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'rgb', type: 'rgb', color: '#808080', outputs: ['Color'] },
            { id: 'principled', type: 'principledBsdf', inputs: ['Base Color', 'Metallic', 'Roughness', 'Normal', 'Emission', 'Alpha', 'AO'], outputs: ['BSDF'] }
        ],
        links: [
            { from: 'rgb', fromSocket: 'Color', to: 'principled', toSocket: 'AO' },
            { from: 'principled', fromSocket: 'BSDF', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };

    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);

    assert.deepEqual(compiled.outputDependencies.ao, ['principled', 'rgb']);
    assert.equal(compiled.outputValues.ao.kind, 'float');
    assert.ok(program.expressions.ao);
    assert.match(program.expressions.ao.code, /u_rgb_color|dot\(/);
});

test('MaterialShaderGraph tracks nested Optics BSDF dependencies for image reflection and refraction inputs', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'img', type: 'imageTexture', path: 'textures/mask.png', inputs: ['Vector', 'Tiling', 'Offset'], outputs: ['Color', 'Alpha'] },
            { id: 'optics', type: 'opticsBsdf', inputs: ['Base Color', 'Reflection Tint', 'Refraction Tint', 'Normal', 'Reflection', 'Refraction', 'Roughness', 'Alpha', 'AO'], outputs: ['BSDF'] }
        ],
        links: [
            { from: 'img', fromSocket: 'Color', to: 'optics', toSocket: 'Reflection' },
            { from: 'img', fromSocket: 'Color', to: 'optics', toSocket: 'Refraction' },
            { from: 'optics', fromSocket: 'BSDF', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };

    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);

    assert.deepEqual(compiled.outputDependencies.baseColor, ['img', 'optics']);
    assert.ok(compiled.uniformLayout.uniforms.some((uniform) => uniform.nodeId === 'img' && uniform.key === 'path'));
    assert.ok(program.expressions.baseColor);
    assert.doesNotMatch(program.expressions.baseColor.code, /^vec3\\( 0\\.0, 0\\.0, 0\\.0 \\)$/);
    assert.match(program.expressions.baseColor.code, /u_img_path/);
});

test('MaterialShaderGraph tracks nested Optics BSDF dependencies for procedural noise reflection inputs', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'noise', type: 'noiseTexture', scale: 5, detail: 8, roughness: 0.5, distortion: 0, inputs: ['Vector', 'Scale', 'Detail', 'Roughness', 'Distortion'], outputs: ['Factor', 'Color'] },
            { id: 'optics', type: 'opticsBsdf', reflection: 0.4, inputs: ['Base Color', 'Reflection Tint', 'Refraction Tint', 'Normal', 'Reflection', 'Refraction', 'Roughness', 'Alpha', 'AO'], outputs: ['BSDF'] }
        ],
        links: [
            { from: 'noise', fromSocket: 'Color', to: 'optics', toSocket: 'Reflection' },
            { from: 'optics', fromSocket: 'BSDF', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };

    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);

    assert.deepEqual(compiled.outputDependencies.baseColor, ['noise', 'optics']);
    assert.ok(compiled.uniformLayout.uniforms.some((uniform) => uniform.nodeId === 'noise' && uniform.key === 'scale'));
    assert.ok(program.expressions.baseColor);
    assert.match(program.expressions.baseColor.code, /shaderGraphOpticsBaseColor_/);
    assert.match(program.expressions.baseColor.code, /u_optics_reflection/);
    assert.match(program.helperDeclarations.join('\n'), /shaderGraphFbmNoise/);
});

test('MaterialShaderGraph treats Optics reflection and refraction links as masks multiplied by node sliders', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'valueMask', type: 'value', value: 0.8, outputs: ['Value'] },
            { id: 'optics', type: 'opticsBsdf', reflection: 0.25, refraction: 0.5, inputs: ['Base Color', 'Reflection Tint', 'Refraction Tint', 'Normal', 'Reflection', 'Refraction', 'Roughness', 'Alpha', 'AO'], outputs: ['BSDF'] }
        ],
        links: [
            { from: 'valueMask', fromSocket: 'Value', to: 'optics', toSocket: 'Reflection' },
            { from: 'valueMask', fromSocket: 'Value', to: 'optics', toSocket: 'Refraction' },
            { from: 'optics', fromSocket: 'BSDF', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };

    const compiled = mod.compileMaterialShaderGraph(graph);
    const reflectionResult = mod.evaluateShaderNodeOutput(compiled.graph, 'optics', 'Reflection');
    const refractionResult = mod.evaluateShaderNodeOutput(compiled.graph, 'optics', 'Refraction');
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);

    assert.equal(reflectionResult.kind, 'float');
    assert.equal(refractionResult.kind, 'float');
    assert.equal(Math.abs(reflectionResult.value - 0.2) < 0.000001, true);
    assert.equal(Math.abs(refractionResult.value - 0.4) < 0.000001, true);
    assert.match(program.expressions.baseColor.code, /\* \( u_optics_reflection \)/);
    assert.match(program.expressions.baseColor.code, /\* \( u_optics_refraction \)/);
});

test('MaterialShaderGraph compiles Flipbook with runtime time uniform updates', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'flip', type: 'flipbook', path: '/textures/atlas.png', columns: 4, rows: 2, speed: 8, frame: 1, loop: true, inputs: ['UV', 'Columns', 'Rows', 'Speed', 'Frame'], outputs: ['Color', 'Alpha', 'UV'] }
        ],
        links: [
            { from: 'flip', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const material = {
        uuid: 'mat-flipbook',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        emissive: makeTestColor(),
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

    assert.equal(program.supported, true);
    assert.match(program.expressions.baseColor.code, /shaderGraphFlipbookUv/);
    assert.match(program.expressions.baseColor.code, /texture2D/);
    const flipbookHelper = program.helperDeclarations.find((declaration) => /vec2 shaderGraphFlipbookUv/.test(declaration));
    assert.ok(flipbookHelper);
    assert.match(flipbookHelper, /floor\( max\( frame, 0\.0 \) \+ 0\.000001 \)/);
    assert.match(flipbookHelper, /vec2 localUv = fract\( uv \);\s+bool shouldFlipX/);
    assert.equal((flipbookHelper.match(/localUv\.y = fract\( 1\.0 - localUv\.y \);/g) || []).length, 1);
    assert.doesNotMatch(flipbookHelper, /gl_FrontFacing/);
    assert.equal(program.uniforms.some((uniform) => uniform.name === 'u_flip_path'), true);
    assert.equal(program.uniforms.some((uniform) => uniform.name === 'u_flip_time' && uniform.shaderGraphSource === 'time'), true);

    mod.applyMaterialShaderGraphToMaterial(material);
    material.onBeforeCompile(shader, {});
    mod.updateMaterialShaderGraphTimeUniforms(material, 1.25, 0.02);

    assert.match(shader.fragmentShader, /shaderGraphFlipbookUv/);
    assert.equal(shader.uniforms.u_flip_time.value, 1.25);
});

test('MaterialShaderGraph Flipbook uses Frame directly when Loop is disabled and patches it incrementally', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'flip', type: 'flipbook', path: '/textures/atlas.png', columns: 4, rows: 2, speed: 8, frame: 1, loop: false, inputs: ['UV', 'Columns', 'Rows', 'Speed', 'Frame'], outputs: ['Color', 'Alpha', 'UV'] }
        ],
        links: [
            { from: 'flip', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const expressionCode = program.expressions.baseColor.code;
    const material = {
        uuid: 'mat-flipbook-manual',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        emissive: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        map: null
    };
    const runtime = new mod.MaterialGraphRuntime(material);

    assert.equal(program.supported, true);
    assert.match(expressionCode, /u_flip_speed \* u_flip_time/);
    assert.match(expressionCode, /u_flip_loop >= 0\.5 \? floor\( \( u_flip_frame \+ u_flip_speed \* u_flip_time \)/);
    assert.match(expressionCode, /: floor\( u_flip_frame \+ 0\.000001 \) \)/);
    assert.equal(program.uniforms.find((uniform) => uniform.nodeId === 'flip' && uniform.key === 'loop').value, 0);

    runtime.apply();
    assert.equal(mod.applyMaterialShaderGraphUniformPatch(material, {
        allowSampledTextureUniformPatch: true,
        markNeedsUpdate: false,
        outputValues: compiled.outputValues,
        texturePaths: compiled.texturePaths,
        materialPatch: compiled.materialPatch,
        compiledGraph: compiled,
        gpuProgram: program
    }), true);

    const flags = runtime.patchNodeValue('flip', 'frame', 6);
    assert.equal(flags.uniformDirty, true);
    assert.equal(flags.textureDirty, false);
    runtime.apply();

    const patchedProgram = material.userData._shaderGraphGpuBackend.program;
    const frameUniform = patchedProgram.uniforms.find((uniform) => uniform.nodeId === 'flip' && uniform.key === 'frame');
    assert.equal(frameUniform.value, 6);
});

test('MaterialShaderGraph Flipbook lets Get Var control bounded frames without time animation', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'frame-var', type: 'getVar', scope: 'Object', varName: 'frame', defaultValue: 0, defaultColor: '#ffffff', defaultVector: [0, 0, 0], defaultAlpha: 1, outputs: ['Value', 'Color', 'Vector', 'Alpha'] },
            { id: 'flip', type: 'flipbook', path: '/textures/atlas.png', columns: 4, rows: 2, speed: 8, frame: 0, loop: false, inputs: ['UV', 'Columns', 'Rows', 'Speed', 'Frame'], outputs: ['Color', 'Alpha', 'UV'] }
        ],
        links: [
            { from: 'frame-var', fromSocket: 'Value', to: 'flip', toSocket: 'Frame' },
            { from: 'flip', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const expressionCode = program.expressions.baseColor.code;
    const logicVarUniform = program.uniforms.find((uniform) => uniform.shaderGraphSource === 'logicVar');

    assert.equal(program.supported, true);
    assert.ok(logicVarUniform);
    assert.match(expressionCode, new RegExp(logicVarUniform.name));
    assert.match(expressionCode, /mod\( mod\(/);
    assert.match(expressionCode, /clamp\(/);
    assert.equal(expressionCode.includes('u_flip_speed * u_flip_time'), false);
    assert.equal(program.uniforms.some((uniform) => uniform.nodeId === 'flip' && uniform.key === 'speed'), false);
    assert.equal(program.uniforms.some((uniform) => uniform.shaderGraphSource === 'time'), false);
});

test('MaterialShaderGraph Flipbook maps object rotation to frames and fades color and alpha', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'object', type: 'getObjectData', source: 'Object', object: 'camera', outputs: ['Objects', 'Rotation'] },
            { id: 'flip', type: 'flipbook', path: '/textures/atlas.png', columns: 4, rows: 2, speed: 8, frame: 0, loop: false, angleBased: true, angleAxis: 'Y', angle: 0, fade: true, fadeThreshold: 0.3, inputs: ['UV', 'Columns', 'Rows', 'Speed', 'Frame', 'Angle'], outputs: ['Color', 'Alpha', 'UV'] }
        ],
        links: [
            { from: 'object', fromSocket: 'Objects', to: 'flip', toSocket: 'Angle' },
            { from: 'flip', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' },
            { from: 'flip', fromSocket: 'Alpha', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Alpha' }
        ]
    };
    const program = mod.compileMaterialShaderGraphGpuProgram(mod.compileMaterialShaderGraph(graph));
    assert.equal(program.supported, true);
    assert.match(program.expressions.baseColor.code, /shaderGraphFlipbookSample/);
    assert.match(program.expressions.alpha.code, /shaderGraphFlipbookSample/);
    assert.match(program.expressions.baseColor.code, /u_flip_relative_rotation_object \)\.y/);
    assert.equal(program.uniforms.find((uniform) => uniform.shaderGraphSource === 'flipbookRelativeRotation')?.shaderGraphTargetNodeId, 'object');
    assert.equal(program.uniforms.some((uniform) => uniform.shaderGraphSource === 'flipbookOwnerRotation'), false);
    assert.match(program.expressions.baseColor.code, /6\.28318530718/);
    assert.equal(program.uniforms.some((uniform) => uniform.shaderGraphSource === 'time'), false);
    assert.equal(program.uniforms.some((uniform) => uniform.key === 'speed'), false);
    assert.equal(program.uniforms.find((uniform) => uniform.key === 'fadeThreshold').value, 0.3);
    const sampleHelper = program.helperDeclarations.find((source) => source.includes('vec4 shaderGraphFlipbookSample'));
    assert.match(sampleHelper, /smoothstep\( 1\.0 - fadeThreshold, 1\.0, fract\( position \) \)/);
    assert.match(sampleHelper, /mix\( currentColor, nextColor, blend \)/);

    graph.nodes[2].fade = false;
    const snapped = mod.compileMaterialShaderGraphGpuProgram(mod.compileMaterialShaderGraph(graph));
    assert.equal(snapped.supported, true);
    assert.doesNotMatch(snapped.expressions.baseColor.code, /shaderGraphFlipbookSample/);
    assert.match(snapped.expressions.baseColor.code, /u_flip_relative_rotation_object \)\.y/);
    assert.equal(snapped.uniforms.some((uniform) => uniform.shaderGraphSource === 'time'), false);

    graph.nodes[2].relative = false;
    const absolute = mod.compileMaterialShaderGraphGpuProgram(mod.compileMaterialShaderGraph(graph));
    assert.match(absolute.expressions.baseColor.code, /u_object_rotation \)\.y/);
    assert.equal(absolute.uniforms.some((uniform) => uniform.shaderGraphSource === 'flipbookRelativeRotation'), false);
});

test('MaterialShaderGraph Flipbook updates the relative owner rotation and can use the absolute angle', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const registry = await loadEsmModuleFromRepo('engine/shared/MaterialShaderNodeRegistry.js');
    const relativeControl = registry.getMaterialShaderNodeDefinitions()
        .find((definition) => definition.type === 'flipbook').controls
        .find((control) => control.key === 'relative');
    assert.equal(relativeControl.value, true);
    assert.deepEqual(relativeControl.visibleWhen, { key: 'angleBased', value: true });

    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'flip', type: 'flipbook', path: '/textures/atlas.png', columns: 4, rows: 2, frame: 0, angleBased: true, angleAxis: 'Y', angle: 1, inputs: ['UV', 'Columns', 'Rows', 'Frame', 'Angle'], outputs: ['Color', 'Alpha', 'UV'] }
        ],
        links: [{ from: 'flip', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }]
    };
    const program = mod.compileMaterialShaderGraphGpuProgram(mod.compileMaterialShaderGraph(graph));
    const ownerUniform = program.uniforms.find((uniform) => uniform.shaderGraphSource === 'flipbookOwnerRotation');
    assert.ok(ownerUniform);
    assert.match(program.expressions.baseColor.code, /u_flip_angle - u_flip_owner_rotation\.y/);
    const material = {
        userData: {
            _shaderGraphGpuBackend: { program },
            _compiledShaderGraphGpuShader: { uniforms: { [ownerUniform.name]: { value: null } } }
        }
    };
    const object = { rotation: { x: 0.2, y: 0.7, z: 0.4 } };
    assert.equal(mod.updateMaterialShaderGraphObjectDataUniforms(material, object), true);
    assert.deepEqual(material.userData._compiledShaderGraphGpuShader.uniforms[ownerUniform.name].value, { x: 0.2, y: 0.7, z: 0.4 });
    object.rotation.y = 1.1;
    mod.updateMaterialShaderGraphObjectDataUniforms(material, object);
    assert.equal(material.userData._compiledShaderGraphGpuShader.uniforms[ownerUniform.name].value.y, 1.1);

    graph.nodes[1].relative = false;
    const absolute = mod.compileMaterialShaderGraphGpuProgram(mod.compileMaterialShaderGraph(graph));
    assert.equal(absolute.uniforms.some((uniform) => uniform.shaderGraphSource === 'flipbookOwnerRotation'), false);
    assert.doesNotMatch(absolute.expressions.baseColor.code, /ownerRotation/);
});

test('MaterialShaderGraph transforms Get Object Data rotation before Separate XYZ and Math for relative Flipbook', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const { Object3D } = await loadEsmModuleFromRepo('engine/runtime_core/Object3D.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'target', type: 'getObjectData', source: 'Object', object: 'Sun', outputs: ['Rotation'] },
            { id: 'split', type: 'separateXYZ', inputs: ['Vector'], outputs: ['X', 'Y', 'Z'] },
            { id: 'offset', type: 'math', operation: 'Add', valueA: 0, valueB: 4, valueC: 0, inputs: ['Value A', 'Value B', 'Value C'], outputs: ['Value'] },
            { id: 'flip', type: 'flipbook', path: '/textures/atlas.png', columns: 4, rows: 2, frame: 0, angleBased: true, angleAxis: 'Z', inputs: ['UV', 'Columns', 'Rows', 'Frame', 'Angle'], outputs: ['Color'] }
        ],
        links: [
            { from: 'target', fromSocket: 'Rotation', to: 'split', toSocket: 'Vector' },
            { from: 'split', fromSocket: 'Z', to: 'offset', toSocket: 'Value A' },
            { from: 'offset', fromSocket: 'Value', to: 'flip', toSocket: 'Angle' },
            { from: 'flip', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
        ]
    };
    const program = mod.compileMaterialShaderGraphGpuProgram(mod.compileMaterialShaderGraph(graph));
    assert.equal(program.supported, true);
    assert.match(program.expressions.baseColor.code, /\( u_flip_relative_rotation_target \)\.z \+ u_offset_value_b/);
    assert.match(program.expressions.baseColor.code, /6\.28318530718/);
    const ownerUniform = program.uniforms.find((uniform) => uniform.shaderGraphSource === 'flipbookOwnerRotation');
    assert.equal(ownerUniform, undefined);
    const relativeUniform = program.uniforms.find((uniform) => uniform.shaderGraphSource === 'flipbookRelativeRotation');
    assert.equal(relativeUniform?.shaderGraphTargetNodeId, 'target');
    const material = {
        userData: {
            shaderGraph: graph,
            _shaderGraphGpuBackend: { program },
            _compiledShaderGraphGpuShader: { uniforms: {
                [relativeUniform.name]: { value: null }
            } }
        }
    };
    const sunMesh = new Object3D();
    sunMesh.rotation.set(1.539, -0.161, 1.229);
    const sun = { name: 'Sun', uuid: 'sun', enabled: true, mesh: sunMesh };
    const engine = { gameObjects: [sun] };
    const owner = new Object3D();
    assert.equal(mod.updateMaterialShaderGraphObjectDataUniforms(material, owner, null, null, null, { engine }), true);
    const before = material.userData._compiledShaderGraphGpuShader.uniforms[relativeUniform.name].value;
    assert.ok(Math.abs(before.z - sunMesh.rotation.z) < 0.000001);
    owner.rotation.y = Math.PI / 2;
    mod.updateMaterialShaderGraphObjectDataUniforms(material, owner, null, null, null, { engine, elapsedTime: 1 });
    const after = material.userData._compiledShaderGraphGpuShader.uniforms[relativeUniform.name].value;
    assert.ok(Math.abs(after.z - before.z) > 0.1, `expected owner Y rotation to change relative Z: ${before.z} → ${after.z}`);
    sunMesh.rotation.z += 0.2;
    mod.updateMaterialShaderGraphObjectDataUniforms(material, owner, null, null, null, { engine, elapsedTime: 2 });
    const afterLight = material.userData._compiledShaderGraphGpuShader.uniforms[relativeUniform.name].value;
    assert.ok(Math.abs(afterLight.z - after.z) > 0.01);
});

test('MaterialShaderGraph relative Flipbook rotation uses full world quaternions on every axis', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const { Object3D } = await loadEsmModuleFromRepo('engine/runtime_core/Object3D.js');
    const targetParent = new Object3D();
    targetParent.rotation.set(0.2, -0.3, 0.1);
    const targetMesh = new Object3D();
    targetMesh.rotation.set(0.7, 0.4, -0.5);
    targetParent.add(targetMesh);
    const ownerParent = new Object3D();
    ownerParent.rotation.set(-0.2, 0.5, 0.3);
    const owner = new Object3D();
    owner.rotation.set(0.1, -0.4, 0.2);
    ownerParent.add(owner);
    const target = { name: 'Target', uuid: 'target', enabled: true, mesh: targetMesh };
    const QuaternionType = targetMesh.quaternion.constructor;
    const EulerType = targetMesh.rotation.constructor;
    const expectedQuaternion = owner.getWorldQuaternion(new QuaternionType()).invert()
        .multiply(targetMesh.getWorldQuaternion(new QuaternionType()));
    const expected = new EulerType().setFromQuaternion(expectedQuaternion, 'XYZ');

    for (const axis of ['X', 'Y', 'Z']) {
        const graph = {
            version: 1,
            nodes: [
                { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                { id: 'target', type: 'getObjectData', source: 'Object', object: 'Target', local: true, outputs: ['Rotation'] },
                { id: 'split', type: 'separateXYZ', inputs: ['Vector'], outputs: ['X', 'Y', 'Z'] },
                { id: 'flip', type: 'flipbook', path: '/textures/atlas.png', columns: 4, rows: 2, frame: 0, angleBased: true, angleAxis: axis, inputs: ['UV', 'Columns', 'Rows', 'Frame', 'Angle'], outputs: ['Color'] }
            ],
            links: [
                { from: 'target', fromSocket: 'Rotation', to: 'split', toSocket: 'Vector' },
                { from: 'split', fromSocket: axis, to: 'flip', toSocket: 'Angle' },
                { from: 'flip', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
            ]
        };
        const program = mod.compileMaterialShaderGraphGpuProgram(mod.compileMaterialShaderGraph(graph));
        const relativeUniform = program.uniforms.find((uniform) => uniform.shaderGraphSource === 'flipbookRelativeRotation');
        assert.ok(relativeUniform);
        assert.match(program.expressions.baseColor.code, new RegExp(`relative_rotation_target \\)\\.${axis.toLowerCase()}`));
        const material = {
            userData: {
                shaderGraph: graph,
                _shaderGraphGpuBackend: { program },
                _compiledShaderGraphGpuShader: { uniforms: { [relativeUniform.name]: { value: null } } }
            }
        };
        mod.updateMaterialShaderGraphObjectDataUniforms(material, owner, null, null, null, { engine: { gameObjects: [target] } });
        const actual = material.userData._compiledShaderGraphGpuShader.uniforms[relativeUniform.name].value;
        assert.ok(Math.abs(actual[axis.toLowerCase()] - expected[axis.toLowerCase()]) < 0.000001);
    }
});

test('MaterialShaderGraph Flipbook Self Angle uses a linked reference bone instead of the material owner', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const registry = await loadEsmModuleFromRepo('engine/shared/MaterialShaderNodeRegistry.js');
    const { Object3D } = await loadEsmModuleFromRepo('engine/runtime_core/Object3D.js');
    const definition = registry.getMaterialShaderNodeDefinitions().find((entry) => entry.type === 'flipbook');
    assert.equal(definition.inputs.includes('Self Angle'), true);
    assert.equal(registry.normalizeMaterialShaderNode({ type: 'flipbook', inputs: ['Angle'] }).inputs.includes('Self Angle'), true);

    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'target', type: 'getObjectData', source: 'Object', object: 'Sun', outputs: ['Rotation'] },
            { id: 'targetSplit', type: 'separateXYZ', inputs: ['Vector'], outputs: ['X', 'Y', 'Z'] },
            { id: 'offset', type: 'math', operation: 'Add', valueA: 0, valueB: 4, valueC: 0, inputs: ['Value A', 'Value B', 'Value C'], outputs: ['Value'] },
            { id: 'reference', type: 'getObjectData', source: 'Object', object: 'Pivot', bone: 'head', outputs: ['Rotation'] },
            { id: 'flip', type: 'flipbook', path: '/textures/atlas.png', columns: 4, rows: 2, frame: 0, angleBased: true, relative: true, angleAxis: 'Z', inputs: ['UV', 'Columns', 'Rows', 'Frame', 'Angle', 'Self Angle'], outputs: ['Color'] }
        ],
        links: [
            { from: 'target', fromSocket: 'Rotation', to: 'targetSplit', toSocket: 'Vector' },
            { from: 'targetSplit', fromSocket: 'Z', to: 'offset', toSocket: 'Value A' },
            { from: 'offset', fromSocket: 'Value', to: 'flip', toSocket: 'Angle' },
            { from: 'reference', fromSocket: 'Rotation', to: 'flip', toSocket: 'Self Angle' },
            { from: 'flip', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
        ]
    };
    const program = mod.compileMaterialShaderGraphGpuProgram(mod.compileMaterialShaderGraph(graph));
    const relativeUniform = program.uniforms.find((uniform) => uniform.shaderGraphSource === 'flipbookRelativeRotation');
    assert.equal(relativeUniform?.shaderGraphTargetNodeId, 'target');
    assert.equal(relativeUniform?.shaderGraphReferenceNodeId, 'reference');
    assert.equal(program.uniforms.some((uniform) => uniform.shaderGraphSource === 'flipbookOwnerRotation'), false);
    assert.match(program.expressions.baseColor.code, /relative_rotation_target \)\.z \+ u_offset_value_b/);

    const targetMesh = new Object3D();
    targetMesh.rotation.set(1.539, -0.161, 1.229);
    const referenceMesh = new Object3D();
    referenceMesh.rotation.set(0.1, 0.7, -0.2);
    const head = new Object3D();
    head.isBone = true;
    head.name = 'head';
    head.rotation.set(0.2, -0.15, 0.3);
    referenceMesh.add(head);
    const owner = new Object3D();
    owner.rotation.set(-0.5, 0.3, 0.8);
    const engine = { gameObjects: [
        { name: 'Sun', uuid: 'sun', enabled: true, mesh: targetMesh },
        { name: 'Pivot', uuid: 'pivot', enabled: true, mesh: referenceMesh }
    ] };
    const material = {
        userData: {
            shaderGraph: graph,
            _shaderGraphGpuBackend: { program },
            _compiledShaderGraphGpuShader: { uniforms: { [relativeUniform.name]: { value: null } } }
        }
    };
    mod.updateMaterialShaderGraphObjectDataUniforms(material, owner, null, null, null, { engine, elapsedTime: 0 });
    const initial = material.userData._compiledShaderGraphGpuShader.uniforms[relativeUniform.name].value;
    const QuaternionType = targetMesh.quaternion.constructor;
    const EulerType = targetMesh.rotation.constructor;
    const expectedQuaternion = head.getWorldQuaternion(new QuaternionType()).invert()
        .multiply(targetMesh.getWorldQuaternion(new QuaternionType()));
    const expected = new EulerType().setFromQuaternion(expectedQuaternion, 'XYZ');
    assert.ok(Math.abs(initial.z - expected.z) < 0.000001);
    owner.rotation.set(0.9, -1.2, 0.4);
    mod.updateMaterialShaderGraphObjectDataUniforms(material, owner, null, null, null, { engine, elapsedTime: 1 });
    assert.ok(Math.abs(material.userData._compiledShaderGraphGpuShader.uniforms[relativeUniform.name].value.z - initial.z) < 0.000001);
    head.rotation.y += 0.4;
    mod.updateMaterialShaderGraphObjectDataUniforms(material, owner, null, null, null, { engine, elapsedTime: 2 });
    assert.ok(Math.abs(material.userData._compiledShaderGraphGpuShader.uniforms[relativeUniform.name].value.z - initial.z) > 0.01);

    graph.nodes[5].relative = false;
    const withoutDefaultRelative = mod.compileMaterialShaderGraphGpuProgram(mod.compileMaterialShaderGraph(graph));
    assert.equal(withoutDefaultRelative.uniforms.find((uniform) => uniform.shaderGraphSource === 'flipbookRelativeRotation')?.shaderGraphReferenceNodeId, 'reference');

    graph.nodes.push(
        { id: 'referenceSplit', type: 'separateXYZ', inputs: ['Vector'], outputs: ['X', 'Y', 'Z'] },
        { id: 'referenceOffset', type: 'math', operation: 'Add', valueA: 0, valueB: 0.5, valueC: 0, inputs: ['Value A', 'Value B', 'Value C'], outputs: ['Value'] }
    );
    graph.links.splice(graph.links.findIndex((link) => link.toSocket === 'Self Angle'), 1,
        { from: 'reference', fromSocket: 'Rotation', to: 'referenceSplit', toSocket: 'Vector' },
        { from: 'referenceSplit', fromSocket: 'Z', to: 'referenceOffset', toSocket: 'Value A' },
        { from: 'referenceOffset', fromSocket: 'Value', to: 'flip', toSocket: 'Self Angle' }
    );
    const offsetReference = mod.compileMaterialShaderGraphGpuProgram(mod.compileMaterialShaderGraph(graph));
    assert.equal(offsetReference.uniforms.find((uniform) => uniform.shaderGraphSource === 'flipbookRelativeRotation')?.shaderGraphReferenceNodeId, 'reference');
    assert.match(offsetReference.expressions.baseColor.code, /u_reference_offset_value_b/);
});

test('MaterialShaderGraph Flipbook accepts a numeric Self Angle without an owner rotation uniform', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'source', type: 'value', value: 2, outputs: ['Value'] },
            { id: 'reference', type: 'value', value: 0.5, outputs: ['Value'] },
            { id: 'flip', type: 'flipbook', path: '/textures/atlas.png', columns: 4, rows: 2, frame: 0, angleBased: true, relative: true, angleAxis: 'X', inputs: ['UV', 'Columns', 'Rows', 'Frame', 'Angle', 'Self Angle'], outputs: ['Color'] }
        ],
        links: [
            { from: 'source', fromSocket: 'Value', to: 'flip', toSocket: 'Angle' },
            { from: 'reference', fromSocket: 'Value', to: 'flip', toSocket: 'Self Angle' },
            { from: 'flip', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
        ]
    };
    const program = mod.compileMaterialShaderGraphGpuProgram(mod.compileMaterialShaderGraph(graph));
    assert.match(program.expressions.baseColor.code, /u_source_value - u_reference_value/);
    assert.equal(program.uniforms.some((uniform) => uniform.shaderGraphSource === 'flipbookOwnerRotation'), false);
    assert.equal(program.uniforms.some((uniform) => uniform.shaderGraphSource === 'flipbookRelativeRotation'), false);
});

test('MaterialShaderGraph Flipbook Fade also works with time animation', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'flip', type: 'flipbook', path: '/textures/atlas.png', columns: 2, rows: 2, speed: 4, frame: 0, loop: true, fade: true, fadeThreshold: 0.5, inputs: ['UV', 'Columns', 'Rows', 'Speed', 'Frame', 'Angle'], outputs: ['Color', 'Alpha', 'UV'] }
        ],
        links: [{ from: 'flip', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }]
    };
    const program = mod.compileMaterialShaderGraphGpuProgram(mod.compileMaterialShaderGraph(graph));
    assert.equal(program.supported, true);
    assert.match(program.expressions.baseColor.code, /shaderGraphFlipbookSample/);
    assert.equal(program.uniforms.some((uniform) => uniform.shaderGraphSource === 'time'), true);
    assert.equal(program.uniforms.some((uniform) => uniform.key === 'speed'), true);
});

test('MaterialShaderGraph compiles Mapping through Image Texture on Principled BSDF', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: mod.PRINCIPLED_BSDF_NODE_ID, type: 'principledBsdf', inputs: ['Base Color', 'Metallic', 'Roughness', 'Normal', 'Emission', 'Alpha', 'AO'], outputs: ['BSDF'], baseColor: '#ffffff', metallic: 0, roughness: 1, ior: 1.5, emission: '#000000', alpha: 1, ao: 1 },
            { id: 'uvmap', type: 'uvMap', outputs: ['UV'], uvChannel: 'UV2' },
            { id: 'mapping', type: 'mapping', inputs: ['Vector', 'Location', 'Rotation', 'Scale'], outputs: ['Vector'], location: [0.1, 0.2, 0], rotation: [0, 0, 0.25], scale: [3, 2, 1] },
            { id: 'image', type: 'imageTexture', inputs: ['Vector', 'Tiling', 'Offset'], outputs: ['Color', 'Alpha', 'R', 'G', 'B'], path: '/textures/test.png', tiling: [1, 1], offset: [0, 0] }
        ],
        links: [
            { from: 'uvmap', fromSocket: 'UV', to: 'mapping', toSocket: 'Vector' },
            { from: 'mapping', fromSocket: 'Vector', to: 'image', toSocket: 'Vector' },
            { from: 'image', fromSocket: 'Color', to: mod.PRINCIPLED_BSDF_NODE_ID, toSocket: 'Base Color' },
            { from: mod.PRINCIPLED_BSDF_NODE_ID, fromSocket: 'BSDF', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const material = {
        uuid: 'mat-mapping-image-principled',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        emissive: makeTestColor(),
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

    assert.equal(program.supported, true);
    assert.equal(program.attributeBindings.some((binding) => binding.attributeName === 'uv2'), true);
    assert.match(program.expressions.baseColor.code, /shaderGraphMapping/);
    assert.match(program.expressions.baseColor.code, /texture2D/);

    mod.applyMaterialShaderGraphToMaterial(material);
    material.onBeforeCompile(shader, {});

    assert.match(shader.vertexShader, /attribute vec2 uv2;/);
    assert.match(shader.fragmentShader, /vec3 shaderGraphMapping/);
    assert.match(shader.fragmentShader, /texture2D/);
});

test('MaterialShaderGraph compiles Box and Triplanar mapping through Image Texture', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'boxMap', type: 'mapping', mappingType: 'Box / Cubic', inputs: ['Vector', 'Location', 'Rotation', 'Scale'], outputs: ['Vector'], location: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
            { id: 'triMap', type: 'mapping', mappingType: 'Triplanar', inputs: ['Vector', 'Location', 'Rotation', 'Scale'], outputs: ['Vector'], location: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
            { id: 'boxImage', type: 'imageTexture', inputs: ['Vector', 'Tiling', 'Offset'], outputs: ['Color', 'Alpha', 'R', 'G', 'B'], path: '/textures/box.png', tiling: [1, 1], offset: [0, 0] },
            { id: 'triImage', type: 'imageTexture', inputs: ['Vector', 'Tiling', 'Offset'], outputs: ['Color', 'Alpha', 'R', 'G', 'B'], path: '/textures/tri.png', tiling: [1, 1], offset: [0, 0] },
            { id: 'mix', type: 'mixColor', factor: 0.5, colorA: '#ffffff', colorB: '#000000', inputs: ['Factor', 'Color A', 'Color B'], outputs: ['Color'] }
        ],
        links: [
            { from: 'boxMap', fromSocket: 'Vector', to: 'boxImage', toSocket: 'Vector' },
            { from: 'triMap', fromSocket: 'Vector', to: 'triImage', toSocket: 'Vector' },
            { from: 'boxImage', fromSocket: 'Color', to: 'mix', toSocket: 'Color A' },
            { from: 'triImage', fromSocket: 'Color', to: 'mix', toSocket: 'Color B' },
            { from: 'mix', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };

    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);

    assert.equal(program.supported, true);
    assert.match(program.expressions.baseColor.code, /shaderGraphBoxUvX/);
    assert.match(program.expressions.baseColor.code, /shaderGraphTriplanarWeights/);
    assert.match(program.expressions.baseColor.code, /vShaderGraphLocalNormal/);
});

test('MaterialShaderGraph lets Mapping accept scalar Value inputs as broadcast vectors', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'vectorValue', type: 'value', value: 0.5, outputs: ['Value'] },
            { id: 'locationValue', type: 'value', value: 2, outputs: ['Value'] },
            { id: 'scaleValue', type: 'value', value: 3, outputs: ['Value'] },
            { id: 'mapping', type: 'mapping', inputs: ['Vector', 'Location', 'Rotation', 'Scale'], outputs: ['Vector'], location: 0, rotation: 0, scale: 1 }
        ],
        links: [
            { from: 'vectorValue', fromSocket: 'Value', to: 'mapping', toSocket: 'Vector' },
            { from: 'locationValue', fromSocket: 'Value', to: 'mapping', toSocket: 'Location' },
            { from: 'scaleValue', fromSocket: 'Value', to: 'mapping', toSocket: 'Scale' },
            { from: 'mapping', fromSocket: 'Vector', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);

    assert.equal(program.supported, true);
    assert.match(program.expressions.baseColor.code, /shaderGraphMapping/);
    assert.match(program.expressions.baseColor.code, /vec3\( u_vector_value_value \)/);
    assert.match(program.expressions.baseColor.code, /vec3\( u_location_value_value \)/);
    assert.match(program.expressions.baseColor.code, /vec3\( u_scale_value_value \)/);
});

test('MaterialShaderGraph tracks Mapping dependencies through Image Texture for incremental updates', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'uvmap', type: 'uvMap', outputs: ['UV'], uvChannel: 'UV0' },
            { id: 'mapping', type: 'mapping', inputs: ['Vector', 'Location', 'Rotation', 'Scale'], outputs: ['Vector'], location: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
            { id: 'image', type: 'imageTexture', inputs: ['Vector', 'Tiling', 'Offset'], outputs: ['Color', 'Alpha', 'R', 'G', 'B'], path: '/textures/test.png', tiling: [1, 1], offset: [0, 0] }
        ],
        links: [
            { from: 'uvmap', fromSocket: 'UV', to: 'mapping', toSocket: 'Vector' },
            { from: 'mapping', fromSocket: 'Vector', to: 'image', toSocket: 'Vector' },
            { from: 'image', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };

    const compiled = mod.compileMaterialShaderGraph(graph);
    assert.deepEqual(compiled.outputDependencies.baseColor.includes('image'), true);
    assert.deepEqual(compiled.outputDependencies.baseColor.includes('mapping'), true);
    assert.deepEqual(compiled.outputDependencies.baseColor.includes('uvmap'), true);
    assert.equal(compiled.uniformLayout.uniforms.some((uniform) => uniform.nodeId === 'mapping' && uniform.key === 'location'), true);
    assert.equal(compiled.uniformLayout.uniforms.some((uniform) => uniform.nodeId === 'mapping' && uniform.key === 'rotation'), true);
    assert.equal(compiled.uniformLayout.uniforms.some((uniform) => uniform.nodeId === 'mapping' && uniform.key === 'scale'), true);

    const patched = mod.patchCompiledMaterialShaderGraphNodeValue(compiled, 'mapping', 'location', [0.5, 0.25, 0]);
    assert.notEqual(patched.uniformLayoutSignature, compiled.uniformLayoutSignature);
    const patchedLocationUniform = patched.uniformLayout.uniforms.find((uniform) => uniform.nodeId === 'mapping' && uniform.key === 'location');
    assert.deepEqual(patchedLocationUniform.value, [0.5, 0.25, 0]);
});

test('MaterialShaderGraph loads GPU Image Texture samplers with repeat wrapping enabled', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'mapping', type: 'mapping', inputs: ['Vector', 'Location', 'Rotation', 'Scale'], outputs: ['Vector'], location: [0.1, 0.2, 0], rotation: [0, 0, 0.25], scale: [2, 2, 1] },
            { id: 'image', type: 'imageTexture', inputs: ['Vector', 'Tiling', 'Offset'], outputs: ['Color', 'Alpha', 'R', 'G', 'B'], path: '/textures/test.png', tiling: [1, 1], offset: [0, 0] }
        ],
        links: [
            { from: 'mapping', fromSocket: 'Vector', to: 'image', toSocket: 'Vector' },
            { from: 'image', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };

    const material = {
        uuid: 'mat-gpu-image-repeat-wrap',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        emissive: makeTestColor(),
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
    const loadCalls = [];
    const fakeTexture = { isTexture: true };

    mod.applyMaterialShaderGraphToMaterial(material, {
        loadTexture(texturePath, mapProp, textureOptions = {}) {
            loadCalls.push({ texturePath, mapProp, textureOptions });
            return fakeTexture;
        }
    });
    material.onBeforeCompile(shader, {});

    assert.equal(loadCalls.length > 0, true);
    assert.equal(loadCalls.some((entry) => entry.texturePath === '/textures/test.png' && entry.textureOptions.repeatWrapping === true), true);
});

test('MaterialShaderGraph compiles Camera Data View Vector as unlit GPU preview', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'camera', type: 'cameraData', outputs: ['View Vector', 'View Z Depth', 'View Distance'] }
        ],
        links: [
            { from: 'camera', fromSocket: 'View Vector', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const material = {
        uuid: 'mat-camera-data-view-vector',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        emissive: makeTestColor(),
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

    assert.equal(compiled.surfaceInfo.mode, 'unlit');
    assert.equal(program.supported, true);
    assert.equal(program.surfaceMode, 'unlit');
    assert.equal(program.helpers.includes('geometryData'), true);
    assert.match(program.expressions.baseColor.code, /normalize\( -vShaderGraphViewPosition \)/);

    mod.applyMaterialShaderGraphToMaterial(material);
    material.onBeforeCompile(shader, {});

    assert.match(shader.vertexShader, /varying vec3 vShaderGraphViewPosition;/);
    assert.match(shader.fragmentShader, /normalize\( -vShaderGraphViewPosition \)/);
});

test('MaterialShaderGraph compiles Camera Data View Z Depth as normalized unlit GPU preview', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'camera', type: 'cameraData', outputs: ['View Vector', 'View Z Depth', 'View Distance'] }
        ],
        links: [
            { from: 'camera', fromSocket: 'View Z Depth', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const material = {
        uuid: 'mat-camera-data-view-z-depth',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        emissive: makeTestColor(),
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

    assert.equal(compiled.surfaceInfo.mode, 'unlit');
    assert.equal(program.supported, true);
    assert.equal(program.surfaceMode, 'unlit');
    assert.equal(program.helpers.includes('geometryData'), true);
    assert.equal(program.uniforms.some((uniform) => uniform.shaderGraphSource === 'cameraData' && uniform.key === 'near'), true);
    assert.equal(program.uniforms.some((uniform) => uniform.shaderGraphSource === 'cameraData' && uniform.key === 'far'), true);
    assert.match(program.expressions.baseColor.code, /u_camera_near/);
    assert.match(program.expressions.baseColor.code, /u_camera_far/);
    assert.match(program.expressions.baseColor.code, /clamp/);

    mod.applyMaterialShaderGraphToMaterial(material);
    material.onBeforeCompile(shader, {});
    const updated = mod.updateMaterialShaderGraphCameraDataUniforms(material, { near: 2, far: 102 });

    assert.equal(updated, true);
    assert.equal(shader.uniforms.u_camera_near.value, 2);
    assert.equal(shader.uniforms.u_camera_far.value, 102);
    assert.match(shader.fragmentShader, /u_camera_near/);
    assert.match(shader.fragmentShader, /u_camera_far/);
});

test('MaterialShaderGraph uses Camera Data View Distance as normalized ColorRamp factor', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'camera', type: 'cameraData', outputs: ['View Vector', 'View Z Depth', 'View Distance'] },
            {
                id: 'ramp',
                type: 'colorRamp',
                inputs: ['Factor'],
                outputs: ['Color', 'Alpha'],
                colorRamp: {
                    colorMode: 'RGB',
                    interpolation: 'Linear',
                    hueInterpolation: 'Near',
                    min: 0,
                    max: 1,
                    selectedIndex: 0,
                    selectedStopId: 'stop-a',
                    stops: [
                        { id: 'stop-a', position: 0, color: '#000000', alpha: 1 },
                        { id: 'stop-b', position: 1, color: '#ffffff', alpha: 1 }
                    ]
                }
            }
        ],
        links: [
            { from: 'camera', fromSocket: 'View Distance', to: 'ramp', toSocket: 'Factor' },
            { from: 'ramp', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);

    assert.equal(compiled.surfaceInfo.mode, 'unlit');
    assert.equal(program.supported, true);
    assert.equal(program.surfaceMode, 'unlit');
    assert.equal(program.helpers.includes('geometryData'), true);
    assert.equal(program.uniforms.some((uniform) => uniform.shaderGraphSource === 'cameraData' && uniform.key === 'near'), true);
    assert.equal(program.uniforms.some((uniform) => uniform.shaderGraphSource === 'cameraData' && uniform.key === 'far'), true);
    assert.match(program.expressions.baseColor.code, /length\( vShaderGraphViewPosition \)/);
    assert.match(program.expressions.baseColor.code, /u_camera_near/);
    assert.match(program.expressions.baseColor.code, /u_camera_far/);
});

test('MaterialShaderGraph compiles Attribute Color as unlit GPU preview', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'attr', type: 'attribute', attributeName: 'Color', outputs: ['Color', 'Vector', 'Factor', 'Alpha'] }
        ],
        links: [
            { from: 'attr', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const material = {
        uuid: 'mat-attribute-color',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        emissive: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        vertexColors: true
    };
    const shader = {
        uniforms: {},
        vertexShader: 'void main() {\n#include <beginnormal_vertex>\n#include <begin_vertex>\n}',
        fragmentShader: 'void main() {\nvec4 diffuseColor = vec4( diffuse, opacity );\nvec3 totalEmissiveRadiance = emissive;\n#include <opaque_fragment>\n}'
    };

    assert.equal(compiled.surfaceInfo.mode, 'unlit');
    assert.equal(program.supported, true);
    assert.match(program.expressions.baseColor.code, /vShaderGraphAttr_attr_color\.rgb/);
    assert.equal(Array.isArray(program.attributeBindings), true);
    assert.equal(program.attributeBindings.some((binding) => binding.attributeName === 'color'), true);

    mod.applyMaterialShaderGraphToMaterial(material);
    material.onBeforeCompile(shader, {});

    assert.equal(material.vertexColors, false);
    assert.match(shader.vertexShader, /attribute vec4 color;/);
    assert.match(shader.vertexShader, /varying vec4 vShaderGraphAttr_attr_color;/);
    assert.match(shader.vertexShader, /vShaderGraphAttr_attr_color = color;/);
    assert.match(shader.fragmentShader, /varying vec4 vShaderGraphAttr_attr_color;/);
    assert.match(shader.fragmentShader, /vShaderGraphAttr_attr_color\.rgb/);
});

test('MaterialShaderGraph uses Attribute Factor as ColorRamp factor', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'attr', type: 'attribute', attributeName: 'weights', outputs: ['Color', 'Vector', 'Factor', 'Alpha'] },
            {
                id: 'ramp',
                type: 'colorRamp',
                inputs: ['Factor'],
                outputs: ['Color', 'Alpha'],
                colorRamp: {
                    colorMode: 'RGB',
                    interpolation: 'Linear',
                    hueInterpolation: 'Near',
                    min: 0,
                    max: 1,
                    selectedIndex: 0,
                    selectedStopId: 'stop-a',
                    stops: [
                        { id: 'stop-a', position: 0, color: '#000000', alpha: 1 },
                        { id: 'stop-b', position: 1, color: '#ffffff', alpha: 1 }
                    ]
                }
            }
        ],
        links: [
            { from: 'attr', fromSocket: 'Factor', to: 'ramp', toSocket: 'Factor' },
            { from: 'ramp', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);

    assert.equal(compiled.surfaceInfo.mode, 'unlit');
    assert.equal(program.supported, true);
    assert.equal(program.attributeBindings.some((binding) => binding.attributeName === 'weights'), true);
    assert.match(program.expressions.baseColor.code, /vShaderGraphAttr_attr_weights\.x/);
});

test('MaterialShaderGraph compiles Vertex Color node through the Attribute path', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'vertex-color', type: 'vertexColor', attributeName: 'color_1', outputs: ['Color', 'Alpha', 'R', 'G', 'B'] }
        ],
        links: [
            { from: 'vertex-color', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);

    assert.equal(compiled.surfaceInfo.mode, 'unlit');
    assert.equal(program.supported, true);
    assert.equal(program.attributeBindings.some((binding) => binding.attributeName === 'color_1'), true);
    assert.equal(program.attributeBindings.some((binding) => binding.isVertexColor === true), true);
    assert.match(program.expressions.baseColor.code, /rgb/);
});

test('MaterialShaderGraph evaluates color adjustment nodes natively for constant colors', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const buildGraph = (node) => ({
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'rgb', type: 'rgb', color: '#ff0000', outputs: ['Color'] },
            node
        ],
        links: [
            { from: 'rgb', fromSocket: 'Color', to: node.id, toSocket: 'Color' },
            { from: node.id, fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
        ]
    });
    const cases = [
        {
            graph: buildGraph({ id: 'hue', type: 'hueSaturation', hue: 0.833333, saturation: 1, value: 1, factor: 1, outputs: ['Color'] }),
            expected: { r: 0, g: 1, b: 0 }
        },
        {
            graph: buildGraph({ id: 'brightness', type: 'brightnessContrast', brightness: 0.25, contrast: 0, outputs: ['Color'] }),
            expected: { r: 1, g: 0.25, b: 0.25 }
        },
        {
            graph: buildGraph({ id: 'gamma', type: 'gamma', gamma: 2, outputs: ['Color'] }),
            expected: { r: 1, g: 0, b: 0 }
        },
        {
            graph: buildGraph({ id: 'invert', type: 'invertColor', factor: 1, outputs: ['Color'] }),
            expected: { r: 0, g: 1, b: 1 }
        }
    ];

    cases.forEach(({ graph, expected }) => {
        const compiled = mod.compileMaterialShaderGraph(graph);
        const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
        assert.equal(compiled.outputValues.baseColor.kind, 'color');
        assert.equal(program.supported, false);
        assertColorApprox(compiled.outputValues.baseColor.value, expected);
    });
});

test('MaterialShaderGraph generates GPU expressions for texture-driven color adjustment nodes', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const buildGraph = (node) => ({
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'image', type: 'imageTexture', path: 'textures/albedo.png', tiling: [1, 1], offset: [0, 0], outputs: ['Color', 'Alpha'] },
            node
        ],
        links: [
            { from: 'image', fromSocket: 'Color', to: node.id, toSocket: 'Color' },
            { from: node.id, fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
        ]
    });
    const cases = [
        {
            graph: buildGraph({ id: 'hue', type: 'hueSaturation', hue: 0.6, saturation: 1.2, value: 0.8, factor: 1, outputs: ['Color'] }),
            pattern: /shaderGraphHueSaturation\( texture2D\( u_image_path/
        },
        {
            graph: buildGraph({ id: 'brightness', type: 'brightnessContrast', brightness: 0.1, contrast: 0.2, outputs: ['Color'] }),
            pattern: /shaderGraphBrightnessContrast\( texture2D\( u_image_path/
        },
        {
            graph: buildGraph({ id: 'gamma', type: 'gamma', gamma: 2.2, outputs: ['Color'] }),
            pattern: /pow\( max\( texture2D\( u_image_path/
        },
        {
            graph: buildGraph({ id: 'invert', type: 'invertColor', factor: 0.75, outputs: ['Color'] }),
            pattern: /mix\( texture2D\( u_image_path/
        }
    ];

    cases.forEach(({ graph, pattern }) => {
        const program = mod.compileMaterialShaderGraphGpuProgram(mod.compileMaterialShaderGraph(graph));
        assert.equal(program.supported, true);
        assert.match(program.expressions.baseColor.code, pattern);
        assert.equal(program.uniforms.some((uniform) => uniform.name === 'u_image_path' && uniform.type === 'sampler2D'), true);
    });
});

test('MaterialShaderGraph injects GPU helper functions for texture-driven color adjustment nodes', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const texture = { isTexture: true, name: 'albedo' };
    const material = {
        uuid: 'mat-hue-gpu',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    { id: 'image', type: 'imageTexture', path: 'textures/albedo.png', tiling: [1, 1], offset: [0, 0], outputs: ['Color', 'Alpha'] },
                    { id: 'hue', type: 'hueSaturation', hue: 0.6, saturation: 1, value: 1, factor: 1, outputs: ['Color'] }
                ],
                links: [
                    { from: 'image', fromSocket: 'Color', to: 'hue', toSocket: 'Color' },
                    { from: 'hue', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
                ]
            }
        },
        color: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        map: null
    };

    mod.applyMaterialShaderGraphToMaterial(material, {
        loadTexture() {
            return texture;
        }
    });

    const shader = {
        uniforms: {},
        fragmentShader: 'void main() {\nvec4 diffuseColor = vec4( diffuse, opacity );\n#include <roughnessmap_fragment>\n#include <metalnessmap_fragment>\nvec3 totalEmissiveRadiance = emissive;\n#include <alphamap_fragment>\n}'
    };
    material.onBeforeCompile(shader, {});

    assert.match(shader.fragmentShader, /vec3 shaderGraphRgbToHsv/);
    assert.match(shader.fragmentShader, /vec3 shaderGraphHueSaturation/);
    assert.match(shader.fragmentShader, /vec4 diffuseColor = vec4\( shaderGraphHueSaturation/);
    assert.equal(shader.uniforms.u_image_path.value, texture);
});

test('MaterialShaderGraph uses native map for direct Image Texture output', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const texture = {
        isTexture: true,
        name: 'albedo',
        repeat: {
            x: 1,
            y: 1,
            set(x, y) {
                this.x = x;
                this.y = y;
            }
        },
        offset: {
            x: 0,
            y: 0,
            set(x, y) {
                this.x = x;
                this.y = y;
            }
        }
    };
    const material = {
        uuid: 'mat-image-gpu',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    { id: 'image', type: 'imageTexture', path: 'textures/albedo.png', tiling: [2, 3], offset: [0.1, 0.2], outputs: ['Color', 'Alpha'] }
                ],
                links: [
                    { from: 'image', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
                ]
            }
        },
        color: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        map: null
    };
    const loaded = [];

    mod.applyMaterialShaderGraphToMaterial(material, {
        loadTexture(path, mapProp) {
            loaded.push([path, mapProp]);
            return texture;
        }
    });

    assert.equal(material.map, texture);
    assert.deepEqual(loaded, [
        ['textures/albedo.png', 'map']
    ]);
    assert.equal(texture.repeat.x, 2);
    assert.equal(texture.repeat.y, 3);
    assert.equal(texture.offset.x, 0.1);
    assert.equal(texture.offset.y, 0.2);
    assert.equal(texture.needsUpdate, true);
    assert.equal(material.userData._shaderGraphGpuBackend, undefined);
});

test('MaterialShaderGraph routes Normal Map node to native normalMap and normalScale', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const texture = {
        isTexture: true,
        repeat: { x: 1, y: 1, set(x, y) { this.x = x; this.y = y; } },
        offset: { x: 0, y: 0, set(x, y) { this.x = x; this.y = y; } }
    };
    const material = {
        uuid: 'mat-normal-node',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    { id: 'image', type: 'imageTexture', path: 'textures/normal.png', tiling: [2, 3], offset: [0.1, 0.2], outputs: ['Color', 'Alpha'] },
                    { id: 'normal', type: 'normalMap', strength: 0.42, outputs: ['Normal'] }
                ],
                links: [
                    { from: 'image', fromSocket: 'Color', to: 'normal', toSocket: 'Color' },
                    { from: 'normal', fromSocket: 'Normal', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Normal' }
                ]
            }
        },
        color: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        normalMap: null,
        bumpMap: null,
        normalScale: { x: 1, y: 1, set(x, y) { this.x = x; this.y = y; } }
    };
    const loaded = [];

    const paths = mod.applyMaterialShaderGraphToMaterial(material, {
        loadTexture(path, mapProp) {
            loaded.push([path, mapProp]);
            return texture;
        }
    });

    assert.deepEqual(paths, { normalMap: 'textures/normal.png' });
    assert.equal(material.normalMap, texture);
    assert.equal(material.bumpMap, null);
    assert.deepEqual(loaded, [['textures/normal.png', 'normalMap']]);
    assert.equal(texture.repeat.x, 2);
    assert.equal(texture.repeat.y, 3);
    assert.equal(texture.offset.x, 0.1);
    assert.equal(texture.offset.y, 0.2);
    assert.equal(material.normalScale.x, 0.42);
    assert.equal(material.normalScale.y, 0.42);

    material.userData.shaderGraph.nodes.find((node) => node.id === 'normal').invertGreen = true;
    mod.applyMaterialShaderGraphToMaterial(material, { loadTexture: () => texture });
    assert.equal(material.normalScale.x, 0.42);
    assert.equal(material.normalScale.y, -0.42);
});

test('MaterialShaderGraph applies vector-driven Normal Map nodes through the GPU backend', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'time', type: 'time', outputs: ['Time', 'Sine Time', 'Cos Time', 'Delta Time'] },
            { id: 'speed', type: 'math', operation: 'Multiply', valueA: 0, valueB: 0.1, valueC: 0, inputs: ['Value A', 'Value B', 'Value C'], outputs: ['Value'] },
            { id: 'offset', type: 'combineXYZ', inputs: ['X', 'Y', 'Z'], outputs: ['Vector'] },
            { id: 'image', type: 'imageTexture', path: 'textures/normal.png', tiling: [3, 2], offset: [0, 0], inputs: ['Vector', 'Tiling', 'Offset'], outputs: ['Color', 'Alpha'] },
            { id: 'normal', type: 'normalMap', strength: 0.75, invertGreen: true, space: 'Tangent', inputs: ['Color', 'Strength'], outputs: ['Normal'] },
            { id: 'bsdf', type: 'principledBsdf', inputs: ['Base Color', 'Metallic', 'Roughness', 'Normal', 'Emission', 'Alpha', 'AO'], outputs: ['BSDF'] }
        ],
        links: [
            { from: 'time', fromSocket: 'Time', to: 'speed', toSocket: 'Value A' },
            { from: 'speed', fromSocket: 'Value', to: 'offset', toSocket: 'X' },
            { from: 'offset', fromSocket: 'Vector', to: 'image', toSocket: 'Vector' },
            { from: 'image', fromSocket: 'Color', to: 'normal', toSocket: 'Color' },
            { from: 'normal', fromSocket: 'Normal', to: 'bsdf', toSocket: 'Normal' },
            { from: 'bsdf', fromSocket: 'BSDF', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const texture = { isTexture: true, name: 'normal' };
    const material = {
        uuid: 'mat-animated-normal',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        normalMap: null,
        normalScale: { x: 1, y: 1, set(x, y) { this.x = x; this.y = y; } }
    };
    const shader = {
        uniforms: {},
        vertexShader: 'void main() {\n#include <beginnormal_vertex>\n#include <begin_vertex>\n}',
        fragmentShader: 'void main() {\nvec4 diffuseColor = vec4( diffuse, opacity );\n#include <normal_fragment_begin>\n#include <normal_fragment_maps>\n#include <roughnessmap_fragment>\n#include <metalnessmap_fragment>\nvec3 totalEmissiveRadiance = emissive;\n#include <alphamap_fragment>\n#include <opaque_fragment>\n}'
    };

    assert.equal(program.supported, true);
    assert.ok(program.expressions.normal);
    assert.match(program.expressions.normal.code, /shaderGraphTangentSpaceNormal/);
    assert.match(program.expressions.normal.code, /u_time_time/);
    assert.match(program.expressions.normal.code, /u_image_tiling/);
    assert.match(program.expressions.normal.code, /u_image_offset/);
    assert.match(program.expressions.normal.code, /u_normal_invert_green/);
    assert.equal(program.uniforms.find((uniform) => uniform.nodeId === 'normal' && uniform.key === 'invertGreen')?.value, 1);
    assert.equal(program.uniforms.find((uniform) => uniform.nodeId === 'image' && uniform.key === 'path')?.mapProp, 'normalMap');
    assert.equal(program.uniforms.some((uniform) => uniform.nodeId === 'image' && uniform.key === 'path'), true);

    mod.applyMaterialShaderGraphToMaterial(material, {
        loadTexture() {
            return texture;
        }
    });
    material.onBeforeCompile(shader, {});
    mod.updateMaterialShaderGraphTimeUniforms(material, 2.5, 0.016);

    assert.equal(material.normalMap, null);
    assert.equal(shader.uniforms.u_image_path.value, texture);
    assert.equal(shader.uniforms.u_time_time.value, 2.5);
    assert.match(shader.fragmentShader, /vec3 shaderGraphTangentSpaceNormal/);
    assert.match(shader.fragmentShader, /normal = shaderGraphTangentSpaceNormal/);
});

test('MaterialShaderGraph routes Bump node to native bumpMap and bumpScale', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const texture = { isTexture: true };
    const material = {
        uuid: 'mat-bump-node',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    { id: 'height', type: 'imageTexture', path: 'textures/height.png', outputs: ['Color', 'Alpha'] },
                    { id: 'bump', type: 'bump', strength: 2, distance: 0.25, outputs: ['Normal'] }
                ],
                links: [
                    { from: 'height', fromSocket: 'Color', to: 'bump', toSocket: 'Height' },
                    { from: 'bump', fromSocket: 'Normal', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Normal' }
                ]
            }
        },
        color: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        normalMap: null,
        bumpMap: null,
        bumpScale: 1
    };
    const loaded = [];

    const paths = mod.applyMaterialShaderGraphToMaterial(material, {
        loadTexture(path, mapProp) {
            loaded.push([path, mapProp]);
            return texture;
        }
    });

    assert.deepEqual(paths, { bumpMap: 'textures/height.png' });
    assert.equal(material.normalMap, null);
    assert.equal(material.bumpMap, texture);
    assert.deepEqual(loaded, [['textures/height.png', 'bumpMap']]);
    assert.equal(material.bumpScale, 0.5);
});

test('MaterialShaderGraph compiles procedural Bump height for Principled and Optics surfaces', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');

    for (const surfaceType of ['principledBsdf', 'opticsBsdf']) {
        const graph = {
            version: 1,
            nodes: [
                { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                { id: 'noise', type: 'noiseTexture', dimensions: '3D', scale: 10, detail: 5, roughness: 0.5, distortion: 0, outputs: ['Factor', 'Color'] },
                { id: 'bump', type: 'bump', heightChannel: 'Red', strength: 0.7, distance: 0.25, invert: false, inputs: ['Height', 'Strength', 'Distance', 'Normal'], outputs: ['Normal'] },
                { id: 'surface', type: surfaceType, inputs: ['Normal'], outputs: ['BSDF'] }
            ],
            links: [
                { from: 'noise', fromSocket: 'Factor', to: 'bump', toSocket: 'Height' },
                { from: 'bump', fromSocket: 'Normal', to: 'surface', toSocket: 'Normal' },
                { from: 'surface', fromSocket: 'BSDF', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
            ]
        };

        const compiled = mod.compileMaterialShaderGraph(graph);
        const program = mod.compileMaterialShaderGraphGpuProgram(compiled);

        assert.equal(program.supported, true, surfaceType);
        assert.ok(program.expressions.normal, surfaceType);
        assert.match(program.expressions.normal.code, /shaderGraphBumpNormal\(/);
        assert.match(program.expressions.normal.code, /shaderGraphFbmNoise3D\(/);
        assert.equal(program.helpers.includes('bump'), true);
        assert.equal(program.helpers.includes('proceduralNoise3D'), true);
        assert.equal(program.uniforms.some((uniform) => uniform.nodeId === 'bump' && uniform.key === 'strength'), true);
        assert.equal(program.uniforms.some((uniform) => uniform.nodeId === 'bump' && uniform.key === 'distance'), true);
        assert.equal(program.uniforms.some((uniform) => uniform.nodeId === 'bump' && uniform.key === 'invert'), true);
        assert.match(program.helperDeclarations.join('\n'), /vec3 shaderGraphBumpNormal/);
        assert.match(program.helperDeclarations.join('\n'), /dFdx\( scaledHeight \)/);
    }
});

test('MaterialShaderGraph injects procedural Bump and suppresses competing native bump maps', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'noise', type: 'noiseTexture', dimensions: '2D', scale: 8, detail: 4, roughness: 0.5, distortion: 0, outputs: ['Factor', 'Color'] },
            { id: 'bump', type: 'bump', heightChannel: 'Red', strength: 1, distance: 0.2, invert: true, inputs: ['Height', 'Strength', 'Distance', 'Normal'], outputs: ['Normal'] }
        ],
        links: [
            { from: 'noise', fromSocket: 'Factor', to: 'bump', toSocket: 'Height' },
            { from: 'bump', fromSocket: 'Normal', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Normal' }
        ]
    };
    const staleBumpTexture = { isTexture: true };
    const material = {
        uuid: 'mat-procedural-bump',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        defines: {},
        normalMap: null,
        bumpMap: staleBumpTexture,
        bumpScale: 1
    };
    const shader = {
        uniforms: {},
        vertexShader: 'void main() {\n#include <begin_vertex>\n}',
        fragmentShader: 'void main() {\nvec4 diffuseColor = vec4( diffuse, opacity );\n#include <normal_fragment_begin>\n#include <normal_fragment_maps>\n}'
    };

    mod.applyMaterialShaderGraphToMaterial(material);
    material.onBeforeCompile(shader, {});

    assert.equal(material.bumpMap, null);
    assert.match(shader.fragmentShader, /vec3 shaderGraphBumpNormal/);
    assert.match(shader.fragmentShader, /normal = shaderGraphBumpNormal/);
    assert.match(shader.fragmentShader, /gl_FrontFacing \? 1\.0 : -1\.0/);
});

test('MaterialGraphRuntime switches Bump from native texture mode to inverted GPU mode', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const texture = { isTexture: true };
    const material = {
        uuid: 'mat-bump-invert-toggle',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    { id: 'height', type: 'imageTexture', path: 'textures/height.png', outputs: ['Color', 'Alpha'] },
                    { id: 'bump', type: 'bump', heightChannel: 'Red', strength: 1, distance: 1, invert: false, inputs: ['Height', 'Strength', 'Distance', 'Normal'], outputs: ['Normal'] }
                ],
                links: [
                    { from: 'height', fromSocket: 'Color', to: 'bump', toSocket: 'Height' },
                    { from: 'bump', fromSocket: 'Normal', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Normal' }
                ]
            }
        },
        color: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        defines: {},
        normalMap: null,
        bumpMap: null,
        bumpScale: 1
    };
    const runtime = new mod.MaterialGraphRuntime(material, { loadTexture: () => texture });
    runtime.apply();
    assert.equal(material.bumpMap, texture);
    assert.equal(material.userData._shaderGraphGpuProgram?.expressions?.normal, undefined);

    const flags = runtime.patchNodeValue('bump', 'invert', true);
    runtime.apply();

    assert.equal(flags.topologyDirty, true);
    assert.equal(material.bumpMap, null);
    assert.match(material.userData._shaderGraphGpuProgram.expressions.normal.code, /shaderGraphBumpNormal/);
});

test('MaterialShaderGraph texture picker bump output does not create competing normalMap', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const material = {
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] }
                ],
                links: []
            }
        },
        color: makeTestColor(),
        bumpMap: null,
        normalMap: null
    };
    const texture = { isTexture: true };

    mod.syncMaterialTextureNode(material, 'bumpMap', 'textures/bump.png');
    const graph = material.userData.shaderGraph;
    assert.equal(graph.nodes.some((node) => node && node.type === 'bump'), true);
    assert.equal(graph.links.some((link) => link && link.to === 'bump-node-bumpMap' && link.toSocket === 'Height'), true);
    assert.equal(graph.links.some((link) => link && link.from === 'bump-node-bumpMap' && link.toSocket === 'Normal'), true);
    const paths = mod.applyMaterialShaderGraphToMaterial(material, {
        loadTexture() {
            return texture;
        }
    });

    assert.deepEqual(paths, { bumpMap: 'textures/bump.png' });
    assert.equal(material.bumpMap, texture);
    assert.equal(material.normalMap, null);
});

test('MaterialShaderGraph supports Image Texture sampler inside Mix Color GPU graph', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'image', type: 'imageTexture', path: 'textures/albedo.png', tiling: [1, 1], offset: [0, 0], outputs: ['Color', 'Alpha'] },
            { id: 'tint', type: 'rgb', color: '#88ccff', outputs: ['Color'] },
            { id: 'mix', type: 'mixColor', mode: 'Multiply', factor: 1, outputs: ['Color'] }
        ],
        links: [
            { from: 'image', fromSocket: 'Color', to: 'mix', toSocket: 'Color A' },
            { from: 'tint', fromSocket: 'Color', to: 'mix', toSocket: 'Color B' },
            { from: 'mix', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
        ]
    };
    const program = mod.compileMaterialShaderGraphGpuProgram(mod.compileMaterialShaderGraph(graph));

    assert.equal(program.supported, true);
    assert.match(program.expressions.baseColor.code, /texture2D\( u_image_path, \( vUv \* u_image_tiling \) \+ u_image_offset \)\.rgb/);
    assert.match(program.expressions.baseColor.code, /u_tint_color/);
    assert.equal(program.uniforms.some((uniform) => uniform.name === 'u_image_path' && uniform.type === 'sampler2D'), true);
});

test('MaterialShaderGraph keeps CPU-evaluable ColorRamp from float factor native', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'factor', type: 'value', value: 0.25, outputs: ['Value'] },
            {
                id: 'ramp',
                type: 'colorRamp',
                colorRamp: {
                    colorMode: 'RGB',
                    interpolation: 'Linear',
                    min: 0,
                    max: 1,
                    stops: [
                        { position: 0, color: '#000000', alpha: 1 },
                        { position: 1, color: '#ffffff', alpha: 1 }
                    ]
                },
                outputs: ['Color', 'Alpha']
            }
        ],
        links: [
            { from: 'factor', fromSocket: 'Value', to: 'ramp', toSocket: 'Factor' },
            { from: 'ramp', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);

    assert.equal(program.supported, false);
    assert.equal(compiled.outputValues.baseColor.kind, 'color');
    assert.equal(compiled.outputValues.baseColor.value.r, 0.25);
    assert.equal(compiled.outputValues.baseColor.value.g, 0.25);
    assert.equal(compiled.outputValues.baseColor.value.b, 0.25);
});

test('MaterialShaderGraph uses generated map for Image Texture through ColorRamp', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const previousDocument = global.document;
    const canvas = {
        width: 0,
        height: 0,
        getContext() {
            return {
                fillStyle: '',
                fillRect() {},
                clearRect() {},
                drawImage() {},
                getImageData() {
                    return { data: new Uint8ClampedArray([255, 255, 255, 255]) };
                },
                putImageData() {}
            };
        }
    };
    global.document = {
        createElement(tagName) {
            assert.equal(tagName, 'canvas');
            return canvas;
        }
    };
    const texture = {
        isTexture: true,
        name: 'albedo',
        image: { width: 1, height: 1, complete: true },
        repeat: { copy() {} },
        offset: { copy() {} },
        userData: { sourcePath: 'textures/albedo.png' }
    };
    const material = {
        uuid: 'mat-ramp-generated',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    { id: 'image', type: 'imageTexture', path: 'textures/albedo.png', tiling: [1, 1], offset: [0, 0], outputs: ['Color', 'Alpha'] },
                    {
                        id: 'ramp',
                        type: 'colorRamp',
                        colorRamp: {
                            colorMode: 'RGB',
                            interpolation: 'Ease',
                            min: 0,
                            max: 1,
                            stops: [
                                { position: 0, color: '#003300', alpha: 1 },
                                { position: 1, color: '#ccff00', alpha: 1 }
                            ]
                        },
                        outputs: ['Color', 'Alpha']
                    }
                ],
                links: [
                    { from: 'image', fromSocket: 'Color', to: 'ramp', toSocket: 'Factor' },
                    { from: 'ramp', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
                ]
            }
        },
        color: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        map: null
    };
    const loaded = [];

    try {
        mod.applyMaterialShaderGraphToMaterial(material, {
            loadTexture(path, mapProp) {
                loaded.push([path, mapProp]);
                return texture;
            },
            THREE: {
                SRGBColorSpace: 'srgb',
                CanvasTexture: class {
                    constructor(image) {
                        this.isTexture = true;
                        this.image = image;
                        this.userData = {};
                    }
                }
            }
        });

        assert.deepEqual(loaded, [['textures/albedo.png', 'map']]);
        assert.notEqual(material.map, null);
        assert.notEqual(material.map, texture);
        assert.equal(material.map.userData.colorRampGenerated, true);
        assert.equal(material.userData._shaderGraphGpuBackend, undefined);
    } finally {
        global.document = previousDocument;
    }
});

test('MaterialShaderGraph keeps source texture visible until ColorRamp image is ready', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const previousDocument = global.document;
    const texture = {
        isTexture: true,
        name: 'albedo',
        image: { width: 0, height: 0, complete: false },
        repeat: { x: 1, y: 1, set(x, y) { this.x = x; this.y = y; } },
        offset: { x: 0, y: 0, set(x, y) { this.x = x; this.y = y; } },
        userData: { sourcePath: 'textures/albedo.png' }
    };
    let deferredOnLoad = null;
    const canvas = {
        width: 0,
        height: 0,
        getContext() {
            return {
                fillStyle: '',
                fillRect() {},
                clearRect() {},
                drawImage() {},
                getImageData() {
                    return { data: new Uint8ClampedArray([128, 128, 128, 255]) };
                },
                putImageData() {}
            };
        }
    };
    global.document = {
        createElement(tagName) {
            assert.equal(tagName, 'canvas');
            return canvas;
        }
    };
    const material = {
        uuid: 'mat-ramp-race',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    { id: 'image', type: 'imageTexture', path: 'textures/albedo.png', tiling: [3, 4], offset: [0.2, 0.3], outputs: ['Color', 'Alpha'] },
                    {
                        id: 'ramp',
                        type: 'colorRamp',
                        colorRamp: {
                            colorMode: 'RGB',
                            interpolation: 'Linear',
                            stops: [
                                { position: 0, color: '#000000', alpha: 1 },
                                { position: 1, color: '#ffffff', alpha: 1 }
                            ]
                        },
                        outputs: ['Color', 'Alpha']
                    }
                ],
                links: [
                    { from: 'image', fromSocket: 'Color', to: 'ramp', toSocket: 'Factor' },
                    { from: 'ramp', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
                ]
            }
        },
        color: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        map: null
    };

    try {
        mod.applyMaterialShaderGraphToMaterial(material, {
            loadTexture(_path, _mapProp, options = {}) {
                deferredOnLoad = options.onLoad;
                return texture;
            },
            THREE: {
                SRGBColorSpace: 'srgb',
                CanvasTexture: class {
                    constructor(image) {
                        this.isTexture = true;
                        this.image = image;
                        this.userData = {};
                    }
                }
            }
        });

        assert.equal(material.map, texture);
        assert.equal(texture.repeat.x, 3);
        assert.equal(texture.repeat.y, 4);
        assert.equal(texture.offset.x, 0.2);
        assert.equal(texture.offset.y, 0.3);
        assert.equal(material.userData._shaderGraphGpuBackend, undefined);

        texture.image = { width: 1, height: 1, complete: true };
        if (deferredOnLoad) deferredOnLoad(texture);

        assert.notEqual(material.map, texture);
        assert.equal(material.map.userData.colorRampGenerated, true);
        assert.equal(material.needsUpdate, true);
    } finally {
        global.document = previousDocument;
    }
});

test('MaterialShaderGraph ignores stale ColorRamp texture callbacks after graph changes', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const previousDocument = global.document;
    const texture = {
        isTexture: true,
        name: 'albedo',
        image: { width: 0, height: 0, complete: false },
        repeat: { x: 1, y: 1, set(x, y) { this.x = x; this.y = y; } },
        offset: { x: 0, y: 0, set(x, y) { this.x = x; this.y = y; } },
        userData: { sourcePath: 'textures/albedo.png' }
    };
    let deferredOnLoad = null;
    const canvas = {
        width: 0,
        height: 0,
        getContext() {
            return {
                fillStyle: '',
                fillRect() {},
                clearRect() {},
                drawImage() {},
                getImageData() {
                    return { data: new Uint8ClampedArray([128, 128, 128, 255]) };
                },
                putImageData() {}
            };
        }
    };
    global.document = {
        createElement(tagName) {
            assert.equal(tagName, 'canvas');
            return canvas;
        }
    };
    const graphWithDeferredRamp = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'image', type: 'imageTexture', path: 'textures/albedo.png', tiling: [3, 4], offset: [0.2, 0.3], outputs: ['Color', 'Alpha'] },
            {
                id: 'ramp',
                type: 'colorRamp',
                colorRamp: {
                    colorMode: 'RGB',
                    interpolation: 'Linear',
                    stops: [
                        { position: 0, color: '#000000', alpha: 1 },
                        { position: 1, color: '#ffffff', alpha: 1 }
                    ]
                },
                outputs: ['Color', 'Alpha']
            }
        ],
        links: [
            { from: 'image', fromSocket: 'Color', to: 'ramp', toSocket: 'Factor' },
            { from: 'ramp', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
        ]
    };
    const graphWithRgb = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'rgb', type: 'rgb', color: '#336699', outputs: ['Color'] }
        ],
        links: [
            { from: 'rgb', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
        ]
    };
    const material = {
        uuid: 'mat-ramp-stale-callback',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: {
            shaderGraph: graphWithDeferredRamp
        },
        color: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        map: null
    };

    try {
        mod.applyShaderGraphMaterialState(material, {
            graph: graphWithDeferredRamp,
            loadTexture(_path, _mapProp, options = {}) {
                deferredOnLoad = options.onLoad;
                return texture;
            },
            THREE: {
                SRGBColorSpace: 'srgb',
                CanvasTexture: class {
                    constructor(image) {
                        this.isTexture = true;
                        this.image = image;
                        this.userData = {};
                    }
                }
            }
        });

        assert.equal(typeof deferredOnLoad, 'function');
        assert.equal(material.map, texture);

        mod.applyShaderGraphMaterialState(material, {
            graph: graphWithRgb,
            loadTexture() {
                throw new Error('rgb graph should not request textures');
            }
        });

        assert.equal(material.map, null);
        assert.equal(Math.round(material.color.r * 255), 51);
        assert.equal(Math.round(material.color.g * 255), 102);
        assert.equal(Math.round(material.color.b * 255), 153);

        texture.image = { width: 1, height: 1, complete: true };
        deferredOnLoad(texture);

        assert.equal(material.map, null);
        assert.equal(Math.round(material.color.r * 255), 51);
        assert.equal(Math.round(material.color.g * 255), 102);
        assert.equal(Math.round(material.color.b * 255), 153);
    } finally {
        global.document = previousDocument;
    }
});

test('MaterialShaderGraph notifies async image texture loads for direct map outputs', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    let deferredOnLoad = null;
    let asyncPayload = null;
    const texture = {
        isTexture: true,
        name: 'deferred-map',
        image: { width: 0, height: 0, complete: false },
        userData: {}
    };
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'image', type: 'imageTexture', path: 'textures/deferred.png', outputs: ['Color', 'Alpha'] }
        ],
        links: [
            { from: 'image', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
        ]
    };
    const material = {
        uuid: 'mat-direct-image-async',
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: { shaderGraph: graph },
        color: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        map: null
    };

    mod.applyShaderGraphMaterialState(material, {
        graph,
        loadTexture(_path, _mapProp, options = {}) {
            deferredOnLoad = options.onLoad;
            return texture;
        },
        onAsyncTextureLoaded(payload) {
            asyncPayload = payload;
        }
    });

    assert.equal(typeof deferredOnLoad, 'function');
    assert.equal(material.map, texture);
    deferredOnLoad(texture);
    assert.equal(asyncPayload.kind, 'map');
    assert.equal(asyncPayload.mapProp, 'map');
    assert.equal(asyncPayload.texture, texture);
});

test('MaterialGraphRuntime ignores disconnected value edits during apply', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const material = {
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    { id: 'rgb', type: 'rgb', color: '#224466', outputs: ['Color'] },
                    { id: 'unused', type: 'value', value: 0.1, outputs: ['Value'] }
                ],
                links: [
                    { from: 'rgb', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
                ]
            }
        },
        color: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        needsUpdate: false,
        uniformsNeedUpdate: false
    };
    const runtime = new mod.MaterialGraphRuntime(material);

    runtime.apply();
    material.needsUpdate = false;
    material.uniformsNeedUpdate = false;

    const flags = runtime.patchNodeValue('unused', 'value', 0.9);

    assert.deepEqual(flags, {
        topologyDirty: false,
        textureDirty: false,
        uniformDirty: false,
        renderStateDirty: false
    });
    assert.equal(runtime.apply(), false);
    assert.equal(material.needsUpdate, false);
    assert.equal(material.uniformsNeedUpdate, false);
});

test('MaterialShaderGraph reports cycles without forcing black material', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'a', type: 'math', operation: 'Add', valueA: 0, valueB: 1, outputs: ['Value'] },
            { id: 'b', type: 'math', operation: 'Add', valueA: 0, valueB: 1, outputs: ['Value'] }
        ],
        links: [
            { from: 'a', fromSocket: 'Value', to: 'b', toSocket: 'Value A' },
            { from: 'b', fromSocket: 'Value', to: 'a', toSocket: 'Value A' },
            { from: 'a', fromSocket: 'Value', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Roughness' }
        ]
    };
    const material = {
        userData: { shaderGraph: graph },
        color: makeTestColor(0, 0, 0),
        roughness: 0.5,
        metalness: 0,
        opacity: 1,
        transparent: false
    };

    const compiled = mod.compileMaterialShaderGraph(graph);
    assert.equal(compiled.diagnostics.length, 1);
    assert.equal(compiled.diagnostics[0].type, 'cycle');

    mod.applyMaterialShaderGraphToMaterial(material);

    assert.equal(material.roughness, 1);
    assert.equal(material.color.r, 1);
    assert.equal(material.color.g, 1);
    assert.equal(material.color.b, 1);
    assert.equal(material.userData.shaderGraphDiagnostics[0].type, 'cycle');
});

test('MaterialShaderGraph validates broken links and connected image paths', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'image', type: 'imageTexture', path: '', outputs: ['Color', 'Alpha'] }
        ],
        links: [
            { from: 'missing-node', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' },
            { from: 'image', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
        ]
    };

    const compiled = mod.compileMaterialShaderGraph(graph);
    const diagnosticTypes = compiled.diagnostics.map((entry) => entry.type);

    assert.equal(diagnosticTypes.includes('missing-source-node'), true);
    assert.equal(diagnosticTypes.includes('missing-texture-path'), true);
    assert.equal(compiled.diagnostics.find((entry) => entry.type === 'missing-texture-path').severity, 'warning');
});

test('MaterialShaderGraph syncs inspector base color through RGB node only', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const material = {
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    { id: 'image', type: 'imageTexture', path: 'textures/albedo.png', outputs: ['Color', 'Alpha'] }
                ],
                links: [
                    { from: 'image', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
                ]
            }
        },
        color: makeTestColor()
    };

    mod.syncMaterialBaseColorNode(material, '#336699');
    const graph = material.userData.shaderGraph;
    const colorNode = graph.nodes.find((node) => node.id === mod.MATERIAL_BASE_COLOR_NODE_ID);
    const principledNode = graph.nodes.find((node) => node.id === mod.PRINCIPLED_BSDF_NODE_ID);
    assert.equal(colorNode.color, '#336699');
    assert.equal(graph.links.some((link) => link.from === 'image' && link.toSocket === 'Base Color'), false);
    assert.ok(principledNode);
    assert.equal(graph.links.some((link) => link.from === mod.MATERIAL_BASE_COLOR_NODE_ID && link.to === mod.PRINCIPLED_BSDF_NODE_ID && link.toSocket === 'Base Color'), true);
    assert.equal(graph.links.some((link) => link.from === mod.PRINCIPLED_BSDF_NODE_ID && link.to === mod.MATERIAL_OUTPUT_NODE_ID && link.toSocket === 'Surface'), true);

    mod.applyMaterialShaderGraphToMaterial(material);
    assert.equal(Math.round(material.color.r * 255), 51);
    assert.equal(Math.round(material.color.g * 255), 102);
    assert.equal(Math.round(material.color.b * 255), 153);
});

test('MaterialShaderGraph syncs inspector PBR scalars through Value nodes', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const material = {
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    { id: 'rough-image', type: 'imageTexture', path: 'textures/rough.png', outputs: ['Color', 'Alpha'] }
                ],
                links: [
                    { from: 'rough-image', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Roughness' }
                ]
            }
        },
        color: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false,
        roughnessMap: { isTexture: true }
    };

    mod.syncMaterialValueNode(material, 'roughness', 0.42);
    mod.syncMaterialValueNode(material, 'metalness', 0.73);
    mod.syncMaterialValueNode(material, 'alpha', 0.31);
    mod.applyShaderGraphMaterialState(material);

    const graph = material.userData.shaderGraph;
    const roughNode = graph.nodes.find((node) => node.id === 'material-value-roughness');
    const metalNode = graph.nodes.find((node) => node.id === 'material-value-metalness');
    const alphaNode = graph.nodes.find((node) => node.id === 'material-value-alpha');

    assert.equal(roughNode.value, 0.42);
    assert.equal(metalNode.value, 0.73);
    assert.equal(alphaNode.value, 0.31);
    assert.equal(graph.links.some((link) => link.from === 'rough-image' && link.toSocket === 'Roughness'), false);
    assert.equal(graph.links.some((link) => link.from === 'material-value-roughness' && link.to === mod.PRINCIPLED_BSDF_NODE_ID && link.toSocket === 'Roughness'), true);
    assert.equal(graph.links.some((link) => link.from === mod.PRINCIPLED_BSDF_NODE_ID && link.to === mod.MATERIAL_OUTPUT_NODE_ID && link.toSocket === 'Surface'), true);
    assert.equal(material.roughness, 0.42);
    assert.equal(material.metalness, 0.73);
    assert.equal(material.opacity, 0.31);
    assert.equal(material.transparent, true);
    assert.equal(material.roughnessMap, null);
});

test('Material texture picker writes shader graph and applies material from nodes', async () => {
    const controllerUrl = `${pathToFileURL(path.resolve(REPO_ROOT, 'engine/editor/inspector/MaterialTextureController.js')).href}?test=${Date.now()}`;
    const { createMaterialTextureController } = await import(controllerUrl);
    const material = {
        userData: {},
        needsUpdate: false,
        uniformsNeedUpdate: false
    };
    let saveCalls = 0;
    let refreshCalls = 0;
    let shaderRefreshCalls = 0;
    const engine = {
        useMipmaps: true,
        materialCache: new Map(),
        absolutizePath(path) {
            return `abs/${String(path || '').replace(/\\/g, '/')}`;
        },
        loadManagedTextureAsset(path) {
            return { isTexture: true, path, name: '' };
        }
    };
    engine.materialCache.set('abs/materials/test.mat', material);
    const windowRef = {
        THREE: {
            TextureLoader: class {
                load(path) { return { isTexture: true, path, name: '' }; }
            },
            SRGBColorSpace: 'srgb',
            NoColorSpace: 'none',
            sRGBEncoding: 'srgb-encoding',
            LinearEncoding: 'linear-encoding',
            NearestFilter: 1003
        },
        engineRef: engine,
        relativizePath(value) {
            return String(value || '').replace(/\\/g, '/').replace(/^.*textures\//, 'textures/');
        },
        refreshInspector() {
            refreshCalls += 1;
        },
        refreshShaderEditorPanel() {
            shaderRefreshCalls += 1;
        },
        markSceneDirty() {},
        async saveMaterial() {
            saveCalls += 1;
        }
    };

    const controller = createMaterialTextureController({ windowRef });
    await controller.uiSetMaterialTexture('materials/test.mat', 'map', 'C:/project/textures/albedo.png');

    assert.equal(material.map.path, 'textures/albedo.png');
    assert.deepEqual(material.userData.standardTexturePaths, { map: 'textures/albedo.png' });
    assert.equal(material.userData.shaderGraph.nodes.some((node) => node.id === 'image-texture-map'), true);
    assert.equal(material.userData.shaderGraph.links.some((link) => link.to === windowRef.engineRef.materialCache.get('abs/materials/test.mat').userData.shaderGraph.nodes.find((node) => node.id === 'principled-bsdf')?.id && link.toSocket === 'Base Color'), true);
    assert.equal(material.userData.shaderGraph.links.some((link) => link.from === 'principled-bsdf' && link.to === 'material-output' && link.toSocket === 'Surface'), true);
    assert.equal(refreshCalls, 1);
    assert.equal(shaderRefreshCalls, 1);
    assert.equal(saveCalls, 1);
});

test('MaterialShaderGraph applies Principled BSDF surface to material channels', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const material = {
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    {
                        id: mod.PRINCIPLED_BSDF_NODE_ID,
                        type: 'principledBsdf',
                        baseColor: '#224466',
                        metallic: 0.3,
                        roughness: 0.7,
                        emission: '#112233',
                        alpha: 0.5,
                        ao: 1,
                        outputs: ['BSDF']
                    }
                ],
                links: [
                    { from: mod.PRINCIPLED_BSDF_NODE_ID, fromSocket: 'BSDF', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
                ]
            }
        },
        color: makeTestColor(),
        emissive: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false
    };

    mod.applyMaterialShaderGraphToMaterial(material);

    assert.equal(Math.round(material.color.r * 255), 34);
    assert.equal(Math.round(material.color.g * 255), 68);
    assert.equal(Math.round(material.color.b * 255), 102);
    assert.equal(Math.round(material.emissive.r * 255), 17);
    assert.equal(Math.round(material.emissive.g * 255), 34);
    assert.equal(Math.round(material.emissive.b * 255), 51);
    assert.equal(material.metalness, 0.3);
    assert.equal(material.roughness, 0.7);
    assert.equal(material.opacity, 0.5);
    assert.equal(material.transparent, true);
});

test('MaterialShaderGraph prioritizes connected Principled inputs over fallback controls', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const material = {
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
                    {
                        id: mod.PRINCIPLED_BSDF_NODE_ID,
                        type: 'principledBsdf',
                        baseColor: '#ff0000',
                        metallic: 0.9,
                        roughness: 0.1,
                        emission: '#000000',
                        alpha: 1,
                        ao: 1,
                        outputs: ['BSDF']
                    },
                    { id: 'rgb', type: 'rgb', color: '#00ff00', outputs: ['Color'] },
                    { id: 'rough', type: 'value', value: 0.65, outputs: ['Value'] },
                    { id: 'alpha', type: 'value', value: 0.4, outputs: ['Value'] }
                ],
                links: [
                    { from: mod.PRINCIPLED_BSDF_NODE_ID, fromSocket: 'BSDF', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' },
                    { from: 'rgb', fromSocket: 'Color', to: mod.PRINCIPLED_BSDF_NODE_ID, toSocket: 'Base Color' },
                    { from: 'rough', fromSocket: 'Value', to: mod.PRINCIPLED_BSDF_NODE_ID, toSocket: 'Roughness' },
                    { from: 'alpha', fromSocket: 'Value', to: mod.PRINCIPLED_BSDF_NODE_ID, toSocket: 'Alpha' }
                ]
            }
        },
        color: makeTestColor(),
        emissive: makeTestColor(),
        roughness: 1,
        metalness: 0,
        opacity: 1,
        transparent: false
    };

    const compiled = mod.compileMaterialShaderGraph(material.userData.shaderGraph);
    assert.equal(compiled.outputValues.baseColor.value.hex, '#00ff00');
    assert.equal(compiled.outputValues.roughness.value, 0.65);
    assert.equal(compiled.outputValues.alpha.value, 0.4);

    mod.applyMaterialShaderGraphToMaterial(material);
    assert.equal(material.color.getHexString(), '00ff00');
    assert.equal(material.roughness, 0.65);
    assert.equal(material.opacity, 0.4);
    assert.equal(material.transparent, true);
});

test('MaterialShaderGraph coerces color factor for CPU-native Mix Color evaluation', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'red', type: 'rgb', color: '#ff0000', outputs: ['Color'] },
            { id: 'blue', type: 'rgb', color: '#0000ff', outputs: ['Color'] },
            { id: 'factor', type: 'rgb', color: '#808080', outputs: ['Color'] },
            { id: 'mix', type: 'mixColor', mode: 'Mix', factor: 0, colorA: '#ffffff', colorB: '#000000', outputs: ['Color'] }
        ],
        links: [
            { from: 'red', fromSocket: 'Color', to: 'mix', toSocket: 'Color A' },
            { from: 'blue', fromSocket: 'Color', to: 'mix', toSocket: 'Color B' },
            { from: 'factor', fromSocket: 'Color', to: 'mix', toSocket: 'Factor' },
            { from: 'mix', fromSocket: 'Color', to: mod.PRINCIPLED_BSDF_NODE_ID, toSocket: 'Base Color' },
            { from: mod.PRINCIPLED_BSDF_NODE_ID, fromSocket: 'BSDF', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);

    assert.equal(compiled.outputValues.baseColor.kind, 'color');
    assert.ok(compiled.outputValues.baseColor.value.r > 0.49 && compiled.outputValues.baseColor.value.r < 0.51);
    assert.equal(compiled.outputValues.baseColor.value.g, 0);
    assert.ok(compiled.outputValues.baseColor.value.b > 0.49 && compiled.outputValues.baseColor.value.b < 0.51);
});

test('MaterialShaderGraph does not fall back to Principled control when linked Mix Color needs GPU evaluation', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            {
                id: mod.PRINCIPLED_BSDF_NODE_ID,
                type: 'principledBsdf',
                baseColor: '#ff0000',
                metallic: 0,
                roughness: 1,
                emission: '#000000',
                alpha: 1,
                ao: 1,
                outputs: ['BSDF']
            },
            { id: 'noise', type: 'noiseTexture', scale: 5, detail: 8, roughness: 0.5, distortion: 0, outputs: ['Factor', 'Color'] },
            {
                id: 'rampA',
                type: 'colorRamp',
                colorRamp: {
                    colorMode: 'RGB',
                    interpolation: 'Linear',
                    min: 0,
                    max: 1,
                    stops: [
                        { position: 0, color: '#000000', alpha: 1 },
                        { position: 1, color: '#ffffff', alpha: 1 }
                    ]
                },
                outputs: ['Color', 'Alpha']
            },
            {
                id: 'rampB',
                type: 'colorRamp',
                colorRamp: {
                    colorMode: 'RGB',
                    interpolation: 'Linear',
                    min: 0,
                    max: 1,
                    stops: [
                        { position: 0, color: '#222222', alpha: 1 },
                        { position: 1, color: '#eeee00', alpha: 1 }
                    ]
                },
                outputs: ['Color', 'Alpha']
            },
            { id: 'image', type: 'imageTexture', path: 'textures/dirt.png', tiling: [1, 1], offset: [0, 0], outputs: ['Color', 'Alpha'] },
            { id: 'bright', type: 'brightnessContrast', brightness: 0, contrast: 0.3, outputs: ['Color'] },
            { id: 'mix', type: 'mixColor', mode: 'Mix', factor: 0.5, outputs: ['Color'] }
        ],
        links: [
            { from: mod.PRINCIPLED_BSDF_NODE_ID, fromSocket: 'BSDF', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' },
            { from: 'noise', fromSocket: 'Factor', to: 'rampA', toSocket: 'Factor' },
            { from: 'image', fromSocket: 'Color', to: 'rampB', toSocket: 'Factor' },
            { from: 'rampA', fromSocket: 'Color', to: 'mix', toSocket: 'Factor' },
            { from: 'rampA', fromSocket: 'Color', to: 'bright', toSocket: 'Color' },
            { from: 'bright', fromSocket: 'Color', to: 'mix', toSocket: 'Color A' },
            { from: 'rampB', fromSocket: 'Color', to: 'mix', toSocket: 'Color B' },
            { from: 'mix', fromSocket: 'Color', to: mod.PRINCIPLED_BSDF_NODE_ID, toSocket: 'Base Color' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);

    assert.equal(compiled.outputValues.baseColor, null);
    assert.equal(program.supported, true);
    assert.ok(program.expressions.baseColor);
});

test('Material autosave can skip runtime apply and preview invalidation', async () => {
    const controllerUrl = `${pathToFileURL(path.resolve(REPO_ROOT, 'engine/editor/inspector/MaterialPersistenceController.js')).href}?test=${Date.now()}`;
    const { createMaterialPersistenceController } = await import(controllerUrl);
    const material = {
        type: 'MeshStandardMaterial',
        userData: {
            _shaderGraphGpuBackend: { signature: 'stale-runtime-state' },
            _shaderGraphGpuProgram: { supported: true },
            _compiledShaderGraphGpuShader: { uniforms: {} },
            _compiledLayerShader: {
                uniforms: { fake: { value: 1 } },
                fragmentShader: 'void main() { gl_FragColor = vec4(1.0); }'
            },
            _shaderGraphGpuAddedUseUv: true,
            _shaderGraphGpuSuppressedMap: { isTexture: true },
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: 'material-output', type: 'output', inputs: ['Base Color'] },
                    { id: 'rgb', type: 'rgb', color: '#336699', outputs: ['Color'] }
                ],
                links: [
                    { from: 'rgb', fromSocket: 'Color', to: 'material-output', toSocket: 'Base Color' }
                ]
            }
        },
        color: makeTestColor(0, 0, 0),
        roughness: 1,
        metalness: 0,
        vertexColors: false,
        side: 0,
        toJSON() {
            return {
                userData: JSON.parse(JSON.stringify(this.userData || {}))
            };
        }
    };
    let managedTextureLoads = 0;
    let previewInvalidations = 0;
    let fetchCalls = 0;
    let savedContent = '';
    const internallySavedPaths = [];
    const engine = {
        materialCache: new Map(),
        absolutizePath(pathValue) {
            return `abs/${String(pathValue || '').replace(/\\/g, '/')}`;
        },
        loadManagedTextureAsset() {
            managedTextureLoads += 1;
            return { isTexture: true };
        }
    };
    engine.materialCache.set('abs/materials/test.mat', material);
    const windowRef = {
        engineRef: engine,
        THREE: {},
        fetch: async (_url, options) => {
            fetchCalls += 1;
            const body = JSON.parse(options.body);
            assert.equal(body.path, 'abs/materials/test.mat');
            assert.match(body.content, /shaderGraph/);
            savedContent = body.content;
            return { ok: true, status: 200 };
        },
        invalidateMaterialAssetPreview() {
            previewInvalidations += 1;
        },
        __projectAssetHotReloadController: {
            markInternalAssetSave(pathValue) {
                internallySavedPaths.push(pathValue);
            }
        }
    };

    const controller = createMaterialPersistenceController({ windowRef });
    await controller.saveMaterial('materials/test.mat', material, true, {
        skipShaderGraphApply: true,
        skipPreviewRefresh: true,
        suppressAssetHotReload: true
    });

    assert.equal(fetchCalls, 1);
    assert.equal(managedTextureLoads, 0);
    assert.equal(previewInvalidations, 0);
    assert.deepEqual(internallySavedPaths, ['abs/materials/test.mat']);
    assert.equal(material.color.r, 0);
    assert.equal(material.color.g, 0);
    assert.equal(material.color.b, 0);
    assert.doesNotMatch(savedContent, /_shaderGraphGpu/);
    assert.doesNotMatch(savedContent, /_compiledShaderGraphGpuShader/);
    assert.doesNotMatch(savedContent, /_compiledLayerShader/);
    assert.equal(material.userData._shaderGraphGpuBackend.signature, 'stale-runtime-state');
});

test('Material save serializes detached clone without mutating live runtime state', async () => {
    const controllerUrl = `${pathToFileURL(path.resolve(REPO_ROOT, 'engine/editor/inspector/MaterialPersistenceController.js')).href}?test=${Date.now()}`;
    const { createMaterialPersistenceController } = await import(controllerUrl);
    let liveMapTouched = false;
    const liveMaterial = {
        type: 'MeshStandardMaterial',
        userData: {
            _shaderGraphGpuBackend: { signature: 'live-runtime' },
            _compiledLayerShader: { uniforms: { fake: { value: 1 } } },
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: 'material-output', type: 'output', inputs: ['Base Color'] },
                    { id: 'rgb', type: 'rgb', color: '#336699', outputs: ['Color'] }
                ],
                links: [
                    { from: 'rgb', fromSocket: 'Color', to: 'material-output', toSocket: 'Base Color' }
                ]
            },
            standardTexturePaths: { map: 'textures/albedo.png' }
        },
        map: {
            get touched() {
                liveMapTouched = true;
                return true;
            }
        },
        color: makeTestColor(0.1, 0.2, 0.3),
        roughness: 0.4,
        metalness: 0.5,
        vertexColors: false,
        side: 0,
        clone() {
            return {
                type: this.type,
                userData: JSON.parse(JSON.stringify(this.userData)),
                map: this.map,
                normalMap: null,
                roughnessMap: null,
                metalnessMap: null,
                emissiveMap: null,
                aoMap: null,
                alphaMap: null,
                lightMap: null,
                bumpMap: null,
                toJSON() {
                    return {
                        userData: JSON.parse(JSON.stringify(this.userData || {})),
                        map: this.map ? { shouldNotPersistRuntimeMap: true } : undefined
                    };
                }
            };
        },
        toJSON() {
            throw new Error('live material toJSON should not be called when clone exists');
        }
    };
    let savedContent = '';
    const engine = {
        materialCache: new Map(),
        absolutizePath(pathValue) {
            return `abs/${String(pathValue || '').replace(/\\/g, '/')}`;
        }
    };
    engine.materialCache.set('abs/materials/test.mat', liveMaterial);
    const windowRef = {
        engineRef: engine,
        THREE: {},
        fetch: async (_url, options) => {
            const body = JSON.parse(options.body);
            savedContent = body.content;
            return { ok: true, status: 200 };
        }
    };

    const controller = createMaterialPersistenceController({ windowRef });
    await controller.saveMaterial('materials/test.mat', liveMaterial, true, {
        skipShaderGraphApply: true,
        skipPreviewRefresh: true,
        suppressAssetHotReload: true
    });

    assert.equal(liveMaterial.userData._shaderGraphGpuBackend.signature, 'live-runtime');
    assert.equal(!!liveMaterial.userData._compiledLayerShader, true);
    assert.equal(liveMapTouched, false);
    assert.match(savedContent, /textures\/albedo\.png/);
    assert.doesNotMatch(savedContent, /shouldNotPersistRuntimeMap/);
    assert.doesNotMatch(savedContent, /_shaderGraphGpuBackend/);
});

test('Material save excludes the temporary render-priority polygon offset', async () => {
    const controllerUrl = `${pathToFileURL(path.resolve(REPO_ROOT, 'engine/editor/inspector/MaterialPersistenceController.js')).href}?test=${Date.now()}`;
    const { createMaterialPersistenceController } = await import(controllerUrl);
    const material = {
        type: 'MeshStandardMaterial',
        userData: {
            renderPriority: 0,
            _basePolygonOffsetState: {
                polygonOffset: false,
                polygonOffsetFactor: 0,
                polygonOffsetUnits: 0
            }
        },
        polygonOffset: true,
        polygonOffsetFactor: 0,
        polygonOffsetUnits: -400000,
        roughness: 1,
        metalness: 0,
        vertexColors: false,
        side: 0,
        clone() {
            return {
                type: this.type,
                userData: JSON.parse(JSON.stringify(this.userData)),
                polygonOffset: this.polygonOffset,
                polygonOffsetFactor: this.polygonOffsetFactor,
                polygonOffsetUnits: this.polygonOffsetUnits,
                map: null,
                normalMap: null,
                roughnessMap: null,
                metalnessMap: null,
                emissiveMap: null,
                aoMap: null,
                alphaMap: null,
                lightMap: null,
                bumpMap: null,
                toJSON() {
                    return {
                        userData: JSON.parse(JSON.stringify(this.userData || {})),
                        polygonOffset: this.polygonOffset,
                        polygonOffsetFactor: this.polygonOffsetFactor,
                        polygonOffsetUnits: this.polygonOffsetUnits
                    };
                }
            };
        }
    };
    const engine = {
        materialCache: new Map(),
        absolutizePath(pathValue) {
            return `abs/${String(pathValue || '').replace(/\\/g, '/')}`;
        }
    };
    engine.materialCache.set('abs/materials/test.mat', material);
    let savedJson = null;
    const windowRef = {
        engineRef: engine,
        THREE: {},
        fetch: async (_url, options) => {
            savedJson = JSON.parse(JSON.parse(options.body).content);
            return { ok: true, status: 200 };
        }
    };

    const controller = createMaterialPersistenceController({ windowRef });
    await controller.saveMaterial('materials/test.mat', material, true, {
        skipShaderGraphApply: true,
        skipPreviewRefresh: true,
        suppressAssetHotReload: true
    });

    assert.equal(savedJson.renderPriority, 0);
    assert.equal(savedJson.renderPriorityStateVersion, 2);
    assert.equal(savedJson.polygonOffset, undefined);
    assert.equal(savedJson.polygonOffsetFactor, undefined);
    assert.equal(savedJson.polygonOffsetUnits, undefined);
    assert.equal(material.polygonOffset, true, 'saving must not mutate the live material');
    assert.equal(material.polygonOffsetUnits, -400000, 'saving must not mutate the live material');
});

test('Material save preserves shader graph repeat wrapping for GPU image samplers', async () => {
    const controllerUrl = `${pathToFileURL(path.resolve(REPO_ROOT, 'engine/editor/inspector/MaterialPersistenceController.js')).href}?test=${Date.now()}`;
    const { createMaterialPersistenceController } = await import(controllerUrl);
    const managedTextureLoadCalls = [];
    const material = {
        type: 'MeshStandardMaterial',
        isMeshStandardMaterial: true,
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: 'material-output', type: 'output', inputs: ['Surface'] },
                    { id: 'uvmap', type: 'uvMap', outputs: ['UV'], uvChannel: 'UV0' },
                    { id: 'mapping', type: 'mapping', inputs: ['Vector', 'Location', 'Rotation', 'Scale'], outputs: ['Vector'], location: [2, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
                    { id: 'image', type: 'imageTexture', path: 'textures/albedo.png', tiling: [1, 1], offset: [0, 0], inputs: ['Vector', 'Tiling', 'Offset'], outputs: ['Color', 'Alpha'] }
                ],
                links: [
                    { from: 'uvmap', fromSocket: 'UV', to: 'mapping', toSocket: 'Vector' },
                    { from: 'mapping', fromSocket: 'Vector', to: 'image', toSocket: 'Vector' },
                    { from: 'image', fromSocket: 'Color', to: 'material-output', toSocket: 'Surface' }
                ]
            }
        },
        color: makeTestColor(),
        emissive: makeTestColor(),
        roughness: 1,
        metalness: 0,
        vertexColors: false,
        side: 0,
        opacity: 1,
        transparent: false,
        clone() {
            return {
                type: this.type,
                isMeshStandardMaterial: this.isMeshStandardMaterial,
                userData: JSON.parse(JSON.stringify(this.userData)),
                color: makeTestColor(),
                emissive: makeTestColor(),
                roughness: this.roughness,
                metalness: this.metalness,
                vertexColors: this.vertexColors,
                side: this.side,
                opacity: this.opacity,
                transparent: this.transparent,
                map: null,
                normalMap: null,
                roughnessMap: null,
                metalnessMap: null,
                emissiveMap: null,
                aoMap: null,
                alphaMap: null,
                lightMap: null,
                bumpMap: null,
                toJSON() {
                    return {
                        userData: JSON.parse(JSON.stringify(this.userData || {}))
                    };
                }
            };
        }
    };
    const engine = {
        materialCache: new Map(),
        absolutizePath(pathValue) {
            return `abs/${String(pathValue || '').replace(/\\/g, '/')}`;
        },
        loadManagedTextureAsset(pathValue, options = {}) {
            managedTextureLoadCalls.push({ pathValue, options });
            return {
                isTexture: true,
                image: { width: 1, height: 1, complete: true },
                wrapS: 0,
                wrapT: 0,
                offset: { set() {} },
                repeat: { set() {} }
            };
        }
    };
    engine.materialCache.set('abs/materials/test.mat', material);
    const windowRef = {
        engineRef: engine,
        THREE: {},
        fetch: async (_url, options) => {
            const body = JSON.parse(options.body);
            return { ok: true, status: 200, body };
        }
    };

    const controller = createMaterialPersistenceController({ windowRef });
    await controller.saveMaterial('materials/test.mat', material, true, {
        skipPreviewRefresh: true,
        suppressAssetHotReload: true
    });

    assert.equal(
        managedTextureLoadCalls.some((entry) => entry.pathValue === 'textures/albedo.png' && entry.options.repeatWrapping === true),
        true
    );
});

test('MaterialShaderGraph clears serialized GPU runtime userData before load/apply', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const userData = {
        shaderGraph: { version: 1, nodes: [{ id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] }], links: [] },
        _shaderGraphGpuBackend: { signature: 'serialized' },
        _shaderGraphGpuProgram: { supported: true },
        _compiledShaderGraphGpuShader: { uniforms: {} },
        _shaderGraphGpuAddedUseUv: true,
        _shaderGraphGpuSuppressedMap: { path: 'textures/albedo.png' }
    };

    assert.equal(mod.clearMaterialShaderGraphRuntimeUserData(userData), true);

    assert.equal(userData.shaderGraph.version, 1);
    assert.equal(userData._shaderGraphGpuBackend, undefined);
    assert.equal(userData._shaderGraphGpuProgram, undefined);
    assert.equal(userData._compiledShaderGraphGpuShader, undefined);
    assert.equal(userData._shaderGraphGpuAddedUseUv, undefined);
    assert.equal(userData._shaderGraphGpuSuppressedMap, undefined);
});

test('Image Texture binds project paths from Get Var without recompiling shared materials', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const { createMaterialShaderNodeFromDefinition } = await loadEsmModuleFromRepo('engine/shared/MaterialShaderNodeRegistry.js');
    const graph = mod.createDefaultMaterialShaderGraph();
    const image = createMaterialShaderNodeFromDefinition('imageTexture', { id: 'image' });
    const variable = createMaterialShaderNodeFromDefinition('getVar', { id: 'read-image' });
    variable.varName = 'skin';
    graph.nodes.push(image, variable);
    graph.links.push(
        { from: variable.id, fromSocket: 'Value', to: image.id, toSocket: 'Image' },
        { from: image.id, fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Base Color' }
    );

    const compiled = mod.compileMaterialShaderGraph(graph);
    assert.deepEqual(compiled.diagnostics, []);
    assert.deepEqual(mod.getMaterialShaderGraphNativeTexturePaths(graph), {});
    const material = { type: 'MeshStandardMaterial', userData: { shaderGraph: graph } };
    const loadTexture = (sourcePath, role, options) => {
        assert.equal(role, 'map');
        assert.equal(options.repeatWrapping, true);
        return { isTexture: true, sourcePath };
    };
    assert.equal(mod.applyMaterialShaderGraphGpuBackend(material, compiled, { loadTexture }), true);
    const backend = material.userData._shaderGraphGpuBackend;
    const sampler = backend.program.uniforms.find((uniform) => uniform.type === 'sampler2D');
    assert.equal(sampler?.type, 'sampler2D');
    const shader = { uniforms: {}, vertexShader: '', fragmentShader: '' };
    material.onBeforeCompile(shader);
    assert.equal(shader.uniforms[sampler.name].value, null);

    const makeObject = (value) => ({ userData: { gameObject: { vars: [{ name: 'skin', value }] } } });
    const first = makeObject('textures\\red.png');
    const second = makeObject('textures/blue.png');
    const draw = (object, options) => {
        assert.equal(mod.updateMaterialShaderGraphVariableUniforms(material, object, null, null, null, null, options), true);
        assert.equal(material.userData._shaderGraphGpuBackend, backend);
        return shader.uniforms[sampler.name].value?.sourcePath ?? null;
    };
    assert.equal(draw(first), 'textures/red.png');
    assert.equal(draw(second), 'textures/blue.png');
    first.userData.gameObject.vars[0].value = 'textures/green.png';
    assert.equal(draw(first), 'textures/green.png');
    assert.equal(draw(makeObject('')), null);

    variable.scope = 'Global';
    image.path = 'textures/fallback.png';
    assert.equal(mod.applyMaterialShaderGraphGpuBackend(material, mod.compileMaterialShaderGraph(graph), { loadTexture }), true);
    const engine = { globalLogicHost: { vars: [{ name: 'skin', value: 'textures/global.png' }] } };
    assert.equal(mod.updateMaterialShaderGraphVariableUniforms(material, first, null, null, null, null, { engine }), true);
    assert.equal(shader.uniforms[sampler.name].value.sourcePath, 'textures/global.png');
    engine.globalLogicHost.vars[0].value = '';
    mod.updateMaterialShaderGraphVariableUniforms(material, first, null, null, null, null, { engine });
    assert.equal(shader.uniforms[sampler.name].value.sourcePath, 'textures/fallback.png');
});

test('MaterialShaderGraph Get Var reads object float variables into output values', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'read-speed', type: 'getVar', scope: 'Object', varName: 'speed', defaultValue: 0, defaultColor: '#ffffff', defaultVector: [0, 0, 0], defaultAlpha: 1, outputs: ['Value', 'Color', 'Vector', 'Alpha'] }
        ],
        links: [
            { from: 'read-speed', fromSocket: 'Value', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Alpha' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const gameObject = {
        name: 'Cube',
        vars: [
            { name: 'speed', type: 'Float', value: 0.75, saveEnabled: false, debugEnabled: false }
        ]
    };
    const material = {
        userData: {
            shaderGraph: graph,
            _shaderGraphGpuBackend: { program },
            _compiledShaderGraphGpuShader: { uniforms: {} }
        },
        uniformsNeedUpdate: false
    };

    program.uniforms.forEach((uniform) => {
        material.userData._compiledShaderGraphGpuShader.uniforms[uniform.name] = { value: uniform.value };
    });

    const changed = mod.updateMaterialShaderGraphVariableUniforms(
        material,
        { userData: { gameObject } },
        null,
        null,
        null,
        null,
        { engine: { globalLogicHost: { vars: [] } } }
    );

    const logicVarUniform = program.uniforms.find((uniform) => uniform && uniform.shaderGraphSource === 'logicVar');
    assert.ok(logicVarUniform);
    assert.equal(changed, true);
    assert.equal(material.userData._compiledShaderGraphGpuShader.uniforms[logicVarUniform.name].value, 0.75);
    assert.equal(material.uniformsNeedUpdate, true);
});

test('MaterialShaderGraph Get Var Value preserves global Color values on color inputs', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const rampSockets = await loadEsmModuleFromRepo('engine/shared/MaterialShaderColorRamp.js');
    const firstSocket = rampSockets.getMaterialShaderColorRampStopSocket('first');
    const secondSocket = rampSockets.getMaterialShaderColorRampStopSocket('second');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'skin-color', type: 'getVar', scope: 'Global', varName: 'skinColor', defaultValue: 0, defaultColor: '#ffffff', defaultVector: [0, 0, 0], defaultAlpha: 1, outputs: ['Value', 'Color', 'Vector', 'Alpha'] },
            {
                id: 'ramp',
                type: 'colorRamp',
                factor: 0,
                inputs: ['Factor', firstSocket, secondSocket],
                outputs: ['Color', 'Alpha'],
                colorRamp: {
                    colorMode: 'RGB',
                    interpolation: 'Constant',
                    min: 0,
                    max: 1,
                    stops: [
                        { id: 'first', position: 0, color: '#000000', alpha: 1 },
                        { id: 'second', position: 1, color: '#ffffff', alpha: 1 }
                    ]
                }
            }
        ],
        links: [
            { from: 'skin-color', fromSocket: 'Value', to: 'ramp', toSocket: firstSocket },
            { from: 'ramp', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const logicVarUniform = program.uniforms.find((uniform) => uniform && uniform.shaderGraphSource === 'logicVar');
    const material = {
        userData: {
            shaderGraph: graph,
            _shaderGraphGpuBackend: { program },
            _compiledShaderGraphGpuShader: { uniforms: {} }
        },
        uniformsNeedUpdate: false
    };

    assert.equal(program.supported, true);
    assert.ok(logicVarUniform);
    assert.equal(logicVarUniform.type, 'color3');
    assert.equal(logicVarUniform.shaderGraphSocket, 'Color');
    program.uniforms.forEach((uniform) => {
        material.userData._compiledShaderGraphGpuShader.uniforms[uniform.name] = { value: uniform.value };
    });

    const changed = mod.updateMaterialShaderGraphVariableUniforms(
        material,
        null,
        null,
        null,
        null,
        null,
        {
            engine: {
                _getCurrentGlobalLogicVariables() {
                    return [{ name: 'skinColor', type: 'Color', value: '#ff8040' }];
                }
            }
        }
    );
    const colorValue = material.userData._compiledShaderGraphGpuShader.uniforms[logicVarUniform.name].value;

    assert.equal(changed, true);
    assert.ok(Math.abs(colorValue.r - 1) < 0.000001);
    assert.ok(Math.abs(colorValue.g - (128 / 255)) < 0.000001);
    assert.ok(Math.abs(colorValue.b - (64 / 255)) < 0.000001);
});

test('MaterialShaderGraph keeps a linked third Color Ramp pin above its stop position', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const rampSockets = await loadEsmModuleFromRepo('engine/shared/MaterialShaderColorRamp.js');
    const firstSocket = rampSockets.getMaterialShaderColorRampStopSocket('first');
    const secondSocket = rampSockets.getMaterialShaderColorRampStopSocket('second');
    const thirdSocket = rampSockets.getMaterialShaderColorRampStopSocket('third');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'skin-color', type: 'getVar', scope: 'Global', varName: 'skinColor', defaultValue: 0, defaultColor: '#ffffff', defaultVector: [0, 0, 0], defaultAlpha: 1, outputs: ['Value', 'Color', 'Vector', 'Alpha'] },
            {
                id: 'ramp',
                type: 'colorRamp',
                factor: 1,
                inputs: ['Factor', firstSocket, secondSocket, thirdSocket],
                outputs: ['Color', 'Alpha'],
                colorRamp: {
                    colorMode: 'RGB',
                    interpolation: 'Linear',
                    min: 0,
                    max: 1,
                    stops: [
                        { id: 'first', position: 0, color: '#000000', alpha: 1 },
                        { id: 'second', position: 0.35, color: '#ffffff', alpha: 1 },
                        { id: 'third', position: 0.7, color: '#ff00ff', alpha: 1 }
                    ]
                }
            }
        ],
        links: [
            { from: 'skin-color', fromSocket: 'Value', to: 'ramp', toSocket: thirdSocket },
            { from: 'ramp', fromSocket: 'Color', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };

    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const logicVarUniform = program.uniforms.find((uniform) => uniform && uniform.shaderGraphSource === 'logicVar');
    const expressionCode = program.expressions.baseColor.code;
    const linkedColorOccurrences = expressionCode.split(logicVarUniform.name).length - 1;

    assert.equal(program.supported, true);
    assert.equal(logicVarUniform.type, 'color3');
    assert.ok(linkedColorOccurrences > 1);
    assert.doesNotMatch(
        expressionCode.slice(expressionCode.lastIndexOf(',') + 1),
        /u_ramp_stop[3-7]Color/
    );
});

test('MaterialShaderGraph Get Var keeps GPU runtime updates through scalar node chains', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/MaterialShaderGraph.js');
    const graph = {
        version: 1,
        nodes: [
            { id: mod.MATERIAL_OUTPUT_NODE_ID, type: 'output', inputs: [...mod.MATERIAL_OUTPUT_INPUTS] },
            { id: 'read-speed', type: 'getVar', scope: 'Object', varName: 'speed', defaultValue: 0, defaultColor: '#ffffff', defaultVector: [0, 0, 0], defaultAlpha: 1, outputs: ['Value', 'Color', 'Vector', 'Alpha'] },
            {
                id: 'remap',
                type: 'mapRange',
                mode: 'Linear',
                clamp: true,
                fromMin: 0,
                fromMax: 1,
                toMin: 0.2,
                toMax: 0.9,
                inputs: ['Value', 'From Min', 'From Max', 'To Min', 'To Max'],
                outputs: ['Result']
            },
            {
                id: 'bsdf',
                type: 'principledBsdf',
                baseColor: '#ffffff',
                metallic: 0,
                roughness: 1,
                emission: '#000000',
                alpha: 1,
                ao: 1,
                ior: 1.5,
                inputs: ['Base Color', 'Metallic', 'Roughness', 'Normal', 'Emission', 'Alpha', 'AO', 'IOR'],
                outputs: ['BSDF']
            }
        ],
        links: [
            { from: 'read-speed', fromSocket: 'Value', to: 'remap', toSocket: 'Value' },
            { from: 'remap', fromSocket: 'Result', to: 'bsdf', toSocket: 'Roughness' },
            { from: 'bsdf', fromSocket: 'BSDF', to: mod.MATERIAL_OUTPUT_NODE_ID, toSocket: 'Surface' }
        ]
    };
    const compiled = mod.compileMaterialShaderGraph(graph);
    const program = mod.compileMaterialShaderGraphGpuProgram(compiled);
    const material = {
        userData: {
            shaderGraph: graph,
            _shaderGraphGpuBackend: { program },
            _compiledShaderGraphGpuShader: { uniforms: {} }
        },
        uniformsNeedUpdate: false
    };

    assert.equal(program.supported, true);
    assert.ok(program.expressions.roughness);

    program.uniforms.forEach((uniform) => {
        material.userData._compiledShaderGraphGpuShader.uniforms[uniform.name] = { value: uniform.value };
    });

    const changed = mod.updateMaterialShaderGraphVariableUniforms(
        material,
        { userData: { gameObject: { vars: [{ name: 'speed', type: 'Float', value: 0.75 }] } } },
        null,
        null,
        null,
        null,
        { engine: { globalLogicHost: { vars: [] } } }
    );

    const logicVarUniform = program.uniforms.find((uniform) => uniform && uniform.shaderGraphSource === 'logicVar');
    assert.ok(logicVarUniform);
    assert.equal(changed, true);
    assert.equal(material.userData._compiledShaderGraphGpuShader.uniforms[logicVarUniform.name].value, 0.75);
    assert.equal(material.uniformsNeedUpdate, true);
});
