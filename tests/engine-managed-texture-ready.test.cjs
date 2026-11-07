const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

async function loadEngineForManagedTextureTest() {
    const sourcePath = path.join(REPO_ROOT, 'engine/core/Engine.js');
    const source = await fs.readFile(sourcePath, 'utf8');
    const sourceWithoutImports = source.replace(/^import[\s\S]*?;\s*/gm, '');
const stubs = `
const THREE = {
    RepeatWrapping: 1000,
    NearestFilter: 1001,
    LinearFilter: 1002,
    LinearMipmapLinearFilter: 1003,
    SRGBColorSpace: 'srgb',
    NoColorSpace: '',
    LinearEncoding: 'linear-encoding',
    sRGBEncoding: 'srgb-encoding',
    MeshBasicMaterial: class {
        constructor() {
            this.userData = {};
            this.defines = undefined;
            this.customDepthMaterial = null;
            this.customDistanceMaterial = null;
            this.isMeshBasicMaterial = true;
        }
        copy(source) {
            Object.assign(this, source);
            this.userData = JSON.parse(JSON.stringify(source && source.userData ? source.userData : {}));
            return this;
        }
        dispose() {}
    },
    TextureLoader: class {
        load(url, onLoad) {
            const texture = {
                isTexture: true,
                image: createFakeManagedTextureImage(),
                userData: {},
                colorSpace: '',
                url
            };
            if (typeof onLoad === 'function') texture._loaderOnLoad = onLoad;
            return texture;
        }
    },
    MaterialLoader: class {
        constructor() {
            this._textures = {};
        }
        setTextures(textures) {
            this._textures = textures || {};
        }
        parse(json) {
            globalThis.__EDGE_LAST_PARSED_MATERIAL_JSON = JSON.parse(JSON.stringify(json));
            return {
                type: json.type || 'MeshStandardMaterial',
                name: json.name || 'Material',
                userData: JSON.parse(JSON.stringify(json.userData || {})),
                color: { setRGB() {}, set() {} },
                emissive: { setRGB() {}, set() {} },
                roughness: Number.isFinite(Number(json.roughness)) ? Number(json.roughness) : 1,
                metalness: Number.isFinite(Number(json.metalness)) ? Number(json.metalness) : 0,
                opacity: 1,
                transparent: false,
                side: json.side || 0,
                defines: {},
                map: null,
                normalMap: null,
                roughnessMap: null,
                metalnessMap: null,
                emissiveMap: null,
                aoMap: null,
                alphaMap: null,
                lightMap: null,
                bumpMap: null
            };
        }
    },
    LoadingManager: class {}
};
function getRuntimeConsoleBridge() { return null; }
function createFakeManagedTextureImage() {
    const listeners = new Map();
    return {
        complete: false,
        naturalWidth: 0,
        naturalHeight: 0,
        addEventListener(type, listener) {
            listeners.set(type, listener);
        },
        removeEventListener(type, listener) {
            if (listeners.get(type) === listener) listeners.delete(type);
        },
        dispatch(type) {
            const listener = listeners.get(type);
            if (listener) listener();
        }
    };
}
function createDefaultPostProcessConfig() { return {}; }
function normalizeTextureLayerTree(nodes) { return JSON.parse(JSON.stringify(Array.isArray(nodes) ? nodes : [])); }
function applyShaderGraphMaterialState(material, options = {}) {
    material.userData = material.userData || {};
    material.userData.shaderGraph = options.graph || material.userData.shaderGraph || null;
    const graph = material.userData.shaderGraph || null;
    if (graph && graph.__loadGraphTexturePath && typeof options.loadTexture === 'function') {
        options.loadTexture(graph.__loadGraphTexturePath, 'map', {
            repeatWrapping: graph.__repeatWrapping === true,
            onLoad: () => {}
        });
    }
    material.needsUpdate = true;
    material.uniformsNeedUpdate = true;
    material.__shaderGraphCapturedOnBeforeCompile = material.onBeforeCompile || null;
    material.__shaderGraphCapturedCustomProgramCacheKey = material.customProgramCacheKey || null;
    material.__lastAppliedShaderGraph = material.userData.shaderGraph;
    return true;
}
function clearMaterialShaderGraphGpuBackend(material) {
    if (!material) return false;
    material.__clearedShaderGraphGpuBackend = true;
    return true;
}
function clearMaterialShaderGraphRuntimeUserData(target) {
    const userData = target && target.userData ? target.userData : target;
    if (!userData || typeof userData !== 'object') return false;
    delete userData._shaderGraphGpuBackend;
    delete userData._shaderGraphGpuProgram;
    delete userData._compiledShaderGraphGpuShader;
    delete userData._shaderGraphGpuAddedUseUv;
    delete userData._shaderGraphGpuSuppressedMap;
    return true;
}
function getMaterialShaderGraphTexturePaths() { return {}; }
function getMaterialShaderGraphNativeTexturePaths(source) {
    return source && source.__nativeTexturePaths ? source.__nativeTexturePaths : {};
}
function shouldRefreshMaterialShaderGraphGpuBackend() { return false; }
`;
    return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(`${stubs}\n${sourceWithoutImports}`)}`);
}

function createFakeImage() {
    const listeners = new Map();
    return {
        complete: false,
        naturalWidth: 0,
        naturalHeight: 0,
        addEventListener(type, listener) {
            listeners.set(type, listener);
        },
        removeEventListener(type, listener) {
            if (listeners.get(type) === listener) listeners.delete(type);
        },
        dispatch(type) {
            const listener = listeners.get(type);
            if (listener) listener();
        }
    };
}

test('Engine mipmap toggle updates cached, scene, and Sprite object textures', async () => {
    const { Engine } = await loadEngineForManagedTextureTest();
    const engine = Object.create(Engine.prototype);
    const cached = { isTexture: true, image: { complete: true } };
    const model = { isTexture: true, image: { complete: true } };
    const sprite = { isTexture: true, image: { complete: true } };
    engine.managedMaterials = new Set();
    engine.managedTextureAssetCache = new Map([['cached', cached]]);
    engine.scene = { traverse(callback) {
        callback({ material: { map: model } });
        callback({ material: [{ map: sprite }] });
    } };

    engine.applyMipmapSetting(false);
    for (const texture of [cached, model, sprite]) {
        assert.equal(texture.generateMipmaps, false);
        assert.equal(texture.minFilter, 1001);
        assert.equal(texture.magFilter, 1001);
        assert.equal(texture.needsUpdate, true);
    }
    engine.applyMipmapSetting(true);
    for (const texture of [cached, model, sprite]) {
        assert.equal(texture.generateMipmaps, true);
        assert.equal(texture.minFilter, 1003);
        assert.equal(texture.magFilter, 1002);
    }
});

test('Engine notifies cached managed texture callback after delayed load', async () => {
    const { Engine } = await loadEngineForManagedTextureTest();
    const engine = Object.create(Engine.prototype);
    const image = createFakeImage();
    const texture = { isTexture: true, image };
    let callbackCount = 0;

    engine._notifyWhenManagedTextureReady(texture, () => {
        callbackCount += 1;
    }, { timeoutMs: 1000, pollMs: 100 });

    assert.equal(callbackCount, 0);

    image.complete = true;
    image.naturalWidth = 4;
    image.naturalHeight = 4;
    image.dispatch('load');

    assert.equal(callbackCount, 1);
});

test('Engine notifies cached managed texture callback immediately when already ready', async () => {
    const { Engine } = await loadEngineForManagedTextureTest();
    const engine = Object.create(Engine.prototype);
    const texture = {
        isTexture: true,
        image: {
            complete: true,
            naturalWidth: 2,
            naturalHeight: 2
        }
    };
    let callbackTexture = null;

    engine._notifyWhenManagedTextureReady(texture, (readyTexture) => {
        callbackTexture = readyTexture;
    });

    assert.equal(callbackTexture, texture);
});

test('Engine reuses managed texture cache for matching path and role', async () => {
    const { Engine } = await loadEngineForManagedTextureTest();
    const engine = Object.create(Engine.prototype);
    engine.useMipmaps = true;
    engine.managedTextureVersionByPath = new Map();
    engine.managedTextureAssetCache = new Map();
    engine.absolutizePath = (value) => `C:/project/${String(value).replace(/^\/+/, '')}`;

    const first = engine.loadManagedTextureAsset('textures/grass.png', {
        flipY: false,
        textureRole: 'map'
    });
    const second = engine.loadManagedTextureAsset('textures/grass.png', {
        flipY: false,
        textureRole: 'map'
    });
    const roughness = engine.loadManagedTextureAsset('textures/grass.png', {
        flipY: false,
        textureRole: 'roughnessMap'
    });

    assert.equal(second, first);
    assert.notEqual(roughness, first);
    assert.equal(engine.managedTextureAssetCache.size, 2);
});

test('Engine assigns sRGB to visible color textures and keeps data maps linear', async () => {
    const { Engine } = await loadEngineForManagedTextureTest();
    const engine = Object.create(Engine.prototype);
    engine.useMipmaps = true;
    engine.managedTextureVersionByPath = new Map();
    engine.managedTextureAssetCache = new Map();
    engine.absolutizePath = (value) => `C:/project/${String(value).replace(/^\/+/, '')}`;

    const colorTexture = engine.loadManagedTextureAsset('textures/albedo.png', {
        textureRole: 'map'
    });
    const shaderGraphColorTexture = engine.loadManagedTextureAsset('textures/graph-color.png');
    const roughnessTexture = engine.loadManagedTextureAsset('textures/roughness.png', {
        textureRole: 'roughnessMap'
    });
    const normalTexture = engine.loadManagedTextureAsset('textures/normal.png', {
        textureRole: 'normalMap'
    });

    assert.equal(colorTexture.colorSpace, 'srgb');
    assert.equal(shaderGraphColorTexture.colorSpace, 'srgb');
    assert.equal(roughnessTexture.colorSpace, '');
    assert.equal(normalTexture.colorSpace, '');
});

test('Engine primes managed texture on GPU before notifying load callback', async () => {
    const { Engine } = await loadEngineForManagedTextureTest();
    const engine = Object.create(Engine.prototype);
    engine.useMipmaps = true;
    engine.managedTextureVersionByPath = new Map();
    engine.managedTextureAssetCache = new Map();
    engine.absolutizePath = (value) => `C:/project/${String(value).replace(/^\/+/, '')}`;

    const primedTextures = [];
    engine.renderer = {
        initTexture(texture) {
            primedTextures.push(texture);
        }
    };

    let callbackTexture = null;
    const texture = engine.loadManagedTextureAsset('textures/stone.png', {
        textureRole: 'map',
        onLoad(readyTexture) {
            callbackTexture = readyTexture;
        }
    });

    texture.image.complete = true;
    texture.image.naturalWidth = 8;
    texture.image.naturalHeight = 8;
    texture._loaderOnLoad(texture);

    assert.equal(callbackTexture, texture);
    assert.deepEqual(primedTextures, [texture]);
});

test('Engine invalidates managed texture cache when asset version changes', async () => {
    const { Engine } = await loadEngineForManagedTextureTest();
    const engine = Object.create(Engine.prototype);
    engine.useMipmaps = true;
    engine.managedTextureVersionByPath = new Map();
    engine.managedTextureAssetCache = new Map();
    engine.absolutizePath = (value) => `C:/project/${String(value).replace(/^\/+/, '')}`;

    const first = engine.loadManagedTextureAsset('textures/grass.png', {
        textureRole: 'map'
    });

    assert.equal(engine.managedTextureAssetCache.size, 1);

    engine.setManagedTextureAssetVersion('textures/grass.png', 2);
    const second = engine.loadManagedTextureAsset('textures/grass.png', {
        textureRole: 'map'
    });

    assert.notEqual(second, first);
    assert.equal(engine.managedTextureAssetCache.size, 1);
    assert.ok(second.url.includes('&v=2'));
});

test('Engine loadMaterial forwards repeat wrapping for shader graph texture loads', async () => {
    const { Engine } = await loadEngineForManagedTextureTest();
    const engine = Object.create(Engine.prototype);
    engine.useMipmaps = true;
    engine.materialCache = new Map();
    engine.pendingMaterials = new Map();
    engine.managedTextureVersionByPath = new Map();
    engine.managedTextureAssetCache = new Map();
    engine.absolutizePath = (value) => `C:/project/${String(value || '').replace(/^\/+/, '').replace(/\\/g, '/')}`;
    engine._applyLayeredTextures = () => {};
    engine.applyMaterialRenderPriority = () => {};
    engine._primeManagedTextureOnGPU = () => {};
    engine._notifyWhenManagedTextureReady = (_texture, callback) => {
        if (typeof callback === 'function') callback(_texture);
    };

    const loadCalls = [];
    engine.loadManagedTextureAsset = (texturePath, options = {}) => {
        loadCalls.push({ texturePath, options });
        return {
            isTexture: true,
            image: { complete: true, naturalWidth: 4, naturalHeight: 4 },
            userData: {},
            wrapS: null,
            wrapT: null
        };
    };

    const previousFetch = global.fetch;
    try {
        global.fetch = async () => ({
            ok: true,
            async json() {
                return {
                    type: 'MeshStandardMaterial',
                    name: 'TestMaterial',
                    color: 16777215,
                    roughness: 1,
                    metalness: 0,
                    userData: {
                        shaderGraph: {
                            version: 1,
                            __loadGraphTexturePath: 'textures/graph.png',
                            __repeatWrapping: true,
                            nodes: [],
                            links: []
                        }
                    }
                };
            }
        });

        await engine.loadMaterial('materials/test.mat');

        assert.equal(
            loadCalls.some((entry) => entry.texturePath === 'textures/graph.png' && entry.options.repeatWrapping === true),
            true
        );
    } finally {
        global.fetch = previousFetch;
    }
});

test('Engine _createMaterialShaderGraphTextureLoader forwards shader graph video texture options', async () => {
    const { Engine } = await loadEngineForManagedTextureTest();
    const engine = Object.create(Engine.prototype);
    engine.loadManagedTextureAsset = (texturePath, options = {}) => ({ texturePath, options });
    const material = {
        userData: {
            textureFlipY: true
        }
    };
    const loadTexture = engine._createMaterialShaderGraphTextureLoader(material);
    const loaded = loadTexture('others/cutscene.mp4', 'map', {
        repeatWrapping: true,
        mediaType: 'video',
        autoplay: true,
        loop: false,
        shaderGraphNodeId: 'video-node',
        mediaScope: 'mat-1:video-node',
        customFlag: 99
    });

    assert.equal(loaded.texturePath, 'others/cutscene.mp4');
    assert.deepEqual(loaded.options, {
        repeatWrapping: true,
        mediaType: 'video',
        autoplay: true,
        loop: false,
        shaderGraphNodeId: 'video-node',
        mediaScope: 'mat-1:video-node',
        customFlag: 99,
        flipY: true,
        textureRole: 'map'
    });
});

test('Engine loadMaterial drops stale standard texture paths for GPU-only shader graphs', async () => {
    const { Engine } = await loadEngineForManagedTextureTest();
    const engine = Object.create(Engine.prototype);
    engine.useMipmaps = true;
    engine.managedMaterials = new Set();
    engine.materialCache = new Map();
    engine.pendingMaterials = new Map();
    engine.managedTextureVersionByPath = new Map();
    engine.managedTextureAssetCache = new Map();
    engine.absolutizePath = (value) => `C:/project/${String(value || '').replace(/^\/+/, '').replace(/\\/g, '/')}`;
    engine._applyLayeredTextures = () => {};
    engine.applyMaterialRenderPriority = () => {};
    engine._primeManagedTextureOnGPU = () => {};
    engine._notifyWhenManagedTextureReady = (_texture, callback) => {
        if (typeof callback === 'function') callback(_texture);
    };
    engine.loadManagedTextureAsset = () => ({
        isTexture: true,
        image: { complete: true, naturalWidth: 4, naturalHeight: 4 },
        userData: {}
    });

    const previousFetch = global.fetch;
    try {
        global.fetch = async () => ({
            ok: true,
            async json() {
                return {
                    type: 'MeshStandardMaterial',
                    name: 'MappedMaterial',
                    color: 16777215,
                    roughness: 1,
                    metalness: 0,
                    map: 'textures/stale-grass.png',
                    userData: {
                        standardTexturePaths: { map: 'textures/stale-grass.png' },
                        shaderGraph: {
                            version: 1,
                            __nativeTexturePaths: {},
                            nodes: [],
                            links: []
                        }
                    }
                };
            }
        });

        const material = await engine.loadMaterial('materials/mapped.mat');
        const parsedJson = global.__EDGE_LAST_PARSED_MATERIAL_JSON;

        assert.equal(parsedJson.map, undefined);
        assert.equal(material.userData.standardTexturePaths, undefined);
    } finally {
        global.fetch = previousFetch;
    }
});

test('Engine syncs live runtime material instances from material asset preview updates', async () => {
    const { Engine } = await loadEngineForManagedTextureTest();
    const engine = Object.create(Engine.prototype);
    engine.materialCache = new Map();
    engine.gameObjects = [];
    engine.absolutizePath = (value) => {
        const normalized = String(value || '').replace(/\\/g, '/').replace(/^\/+/, '');
        return normalized.startsWith('C:/') ? normalized : `C:/project/${normalized}`;
    };
    engine._applyLayeredTextures = () => {};
    engine.applyMaterialRenderPriority = () => {};
    engine._applyNodeShadowStateFromMaterials = () => {};
    engine._applyNodeRenderPriorityFromMaterials = () => {};
    engine._ensureMaterialFaceOrientationRenderBinding = () => {};
    let lightingRefreshCount = 0;
    engine.updateLighting = () => { lightingRefreshCount += 1; };

    const assetGraph = {
        version: 1,
        nodes: [{ id: 'material-output', type: 'output', inputs: ['Base Color'] }],
        links: []
    };
    const assetMaterial = {
        userData: {
            shaderGraph: assetGraph,
            textureFlipY: false,
            standardTexturePaths: { map: 'textures/water.png' }
        },
        needsUpdate: false,
        uniformsNeedUpdate: false
    };
    const runtimeMaterial = {
        userData: {
            _EDGERuntimeOwner: 'go-1',
            _EDGERuntimeSlotIndex: 0,
            _EDGERuntimeSourcePath: 'materials/water.mat'
        },
        name: 'DefaultMaterial',
        needsUpdate: false,
        uniformsNeedUpdate: false
    };
    const meshNode = {
        isMesh: true,
        material: runtimeMaterial,
        userData: {
            gameObject: null,
            __EDGESlotMap: [0]
        }
    };
    const gameObject = {
        uuid: 'go-1',
        materialSlots: ['materials/water.mat'],
        materialSlotNames: ['DefaultMaterial'],
        mesh: {
            traverse(callback) {
                callback(meshNode);
            }
        }
    };
    meshNode.userData.gameObject = gameObject;
    engine.gameObjects.push(gameObject);
    engine.materialCache.set('C:/project/materials/water.mat', assetMaterial);

    const syncedCount = engine.syncMaterialAssetInstancesInScene('materials/water.mat', assetMaterial);

    assert.equal(syncedCount, 1);
    assert.equal(runtimeMaterial.__lastAppliedShaderGraph, assetGraph);
    assert.equal(runtimeMaterial.userData.standardTexturePaths.map, 'textures/water.png');
    assert.equal(runtimeMaterial.needsUpdate, true);
    assert.equal(runtimeMaterial.uniformsNeedUpdate, true);
    assert.equal(lightingRefreshCount, 0);
});

test('Engine rebuildMaterialLayers only reapplies shader graph when legacy layers are retired', async () => {
    const { Engine } = await loadEngineForManagedTextureTest();
    const engine = Object.create(Engine.prototype);

    let layerApplyCount = 0;
    engine._applyLayeredTextures = (material) => {
        layerApplyCount += 1;
        material.onBeforeCompile = () => 'layer-backend';
        material.customProgramCacheKey = () => 'layer-cache-key';
    };
    engine.applyMaterialRenderPriority = () => {};

    const graph = {
        version: 1,
        nodes: [{ id: 'material-output', type: 'output', inputs: ['Base Color'] }],
        links: []
    };
    const material = {
        userData: {
            textureLayers: [],
            shaderGraph: graph
        },
        needsUpdate: false,
        uniformsNeedUpdate: false
    };

    engine.rebuildMaterialLayers(material);

    assert.equal(layerApplyCount, 0);
    assert.equal(material.__lastAppliedShaderGraph, graph);
    assert.equal(material.userData.textureLayers, undefined);
    assert.equal(material.needsUpdate, true);
    assert.equal(material.uniformsNeedUpdate, true);
});

test('Engine scene color capture materials stay disabled after legacy layer cleanup', async () => {
    const { Engine } = await loadEngineForManagedTextureTest();
    const engine = Object.create(Engine.prototype);

    const rebuildCalls = [];
    engine.rebuildMaterialLayers = (material, options = {}) => {
        rebuildCalls.push({ material, options });
        material.__rebuildOptions = options;
    };

    const sourceMaterial = {
        isMeshBasicMaterial: false,
        userData: {
            textureLayers: [{ path: '/textures/test.png' }],
            shaderGraph: {
                version: 1,
                nodes: [{ id: 'material-output', type: 'output', inputs: ['Base Color'] }],
                links: []
            },
            shaderGraphDiagnostics: [{ type: 'warning' }],
            _shaderGraphGpuBackend: { signature: 'runtime' }
        },
        color: { getHexString() { return 'ffffff'; } },
        opacity: 1,
        alphaTest: 0,
        transparent: false,
        depthWrite: true,
        depthTest: true,
        side: 0,
        map: null,
        alphaHash: false
    };

    const captureMaterial = engine._getLayerSceneColorCaptureMaterial(sourceMaterial);

    assert.equal(captureMaterial, null);
    assert.equal(rebuildCalls.length, 0);
});

test('Engine migrates legacy render-priority bias and restores normal depth at zero', async () => {
    const { Engine } = await loadEngineForManagedTextureTest();
    const engine = Object.create(Engine.prototype);
    const material = {
        userData: { renderPriority: 5 },
        polygonOffset: true,
        polygonOffsetFactor: 0,
        polygonOffsetUnits: -400000,
        needsUpdate: false
    };

    assert.equal(engine._migrateLegacyMaterialRenderPriorityState({ renderPriority: 5 }, material), true);
    assert.equal(material.polygonOffset, false);
    assert.equal(material.polygonOffsetFactor, 0);
    assert.equal(material.polygonOffsetUnits, 0);

    engine.ensureMaterialLightingOverride = () => {};
    engine._applyManagedMaterialRuntimeState(material, { skipShaderGraph: true });
    assert.equal(material.polygonOffset, true);
    assert.equal(material.polygonOffsetUnits, -20);

    // Rebuilding the runtime shader must keep the original base instead of
    // capturing and accumulating the already-applied priority bias.
    engine._applyManagedMaterialRuntimeState(material, { skipShaderGraph: true });
    assert.equal(material.polygonOffsetUnits, -20);

    material.userData.renderPriority = 0;
    engine.applyMaterialRenderPriority(material);
    assert.equal(material.polygonOffset, false);
    assert.equal(material.polygonOffsetFactor, 0);
    assert.equal(material.polygonOffsetUnits, 0);
});

test('Engine applies a runtime material only to the selected mesh and deduplicates update calls', async () => {
    const { Engine } = await loadEngineForManagedTextureTest();
    const engine = Object.create(Engine.prototype);
    const material = {
        name: 'Runtime Cloth',
        needsUpdate: false,
        customDepthMaterial: { name: 'depth' },
        customDistanceMaterial: { name: 'distance' }
    };
    let resolveMaterial;
    let loadCount = 0;
    let loadedPath = '';
    engine.loadMaterial = (path) => {
        loadCount += 1;
        loadedPath = path;
        return new Promise((resolve) => { resolveMaterial = resolve; });
    };
    engine.applyMaterialRenderPriority = () => {};
    engine._applyNodeShadowStateFromMaterials = () => {};
    engine._applyNodeRenderPriorityFromMaterials = () => {};
    engine._ensureMaterialFaceOrientationRenderBinding = () => {};
    engine._ensureShaderGraphObjectInfoRenderBinding = () => {};

    const selectedMesh = {
        isMesh: true,
        material: [{ name: 'A' }, { name: 'B' }]
    };
    const untouchedMesh = {
        isMesh: true,
        material: { name: 'Other' }
    };
    const gameObject = { name: 'Character' };

    const first = engine.setGameObjectMeshMaterialRuntime(gameObject, selectedMesh, 'costumes/cloth.mat');
    const repeated = engine.setGameObjectMeshMaterialRuntime(gameObject, selectedMesh, 'costumes/cloth.mat');
    assert.equal(loadCount, 1);
    assert.equal(loadedPath, 'materials/costumes/cloth.mat');

    resolveMaterial(material);
    assert.equal(await first, true);
    assert.equal(await repeated, true);
    assert.deepEqual(selectedMesh.material, [material, material]);
    assert.equal(untouchedMesh.material.name, 'Other');
    assert.equal(selectedMesh.customDepthMaterial, material.customDepthMaterial);
    assert.equal(selectedMesh.customDistanceMaterial, material.customDistanceMaterial);
    assert.equal(material.needsUpdate, true);

    assert.equal(await engine.setGameObjectMeshMaterialRuntime(gameObject, selectedMesh, 'costumes/cloth.mat'), true);
    assert.equal(loadCount, 1);
});
