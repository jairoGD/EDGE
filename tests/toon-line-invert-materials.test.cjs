const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

async function loadEngineForToonLineTest() {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8');
    const sourceWithoutImports = source.replace(/^import[\s\S]*?;\s*/gm, '');
    const stubs = `
const THREE = {};
function createDefaultPostProcessConfig() { return {}; }
function getRuntimeConsoleBridge() { return null; }
function normalizeScriptFunctionName(value) { return String(value || '').trim(); }
function normalizeScriptExecutionMode() { return 'Start'; }
function resolveScriptAttachmentMethod() { return ''; }
const SCRIPT_EXECUTION_MODES = { START: 'Start', UPDATE: 'Update', ON_CLICK: 'On Click' };
`;
    return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(`${stubs}\n${sourceWithoutImports}`)}`);
}

test('Toon Line invert excludes listed materials instead of inverting final pixels', async () => {
    const { Engine } = await loadEngineForToonLineTest();
    const engine = Object.create(Engine.prototype);
    const bodyMesh = {
        isMesh: true,
        visible: true,
        userData: {},
        material: { name: 'BodyMat', opacity: 1, transparent: false }
    };
    const weaponMesh = {
        isMesh: true,
        visible: true,
        userData: {},
        material: { name: 'WeaponMat', opacity: 1, transparent: false }
    };
    engine.scene = {
        traverse(callback) {
            [bodyMesh, weaponMesh].forEach(callback);
        }
    };

    const selectedOnlyHidden = engine._collectPostProcessHiddenNodes({
        materialNames: ['BodyMat']
    });
    assert.deepEqual(selectedOnlyHidden, [weaponMesh]);
    engine._restorePostProcessHiddenNodes(selectedOnlyHidden);

    const invertedHidden = engine._collectPostProcessHiddenNodes({
        materialNames: ['BodyMat'],
        invertMaterialFilter: true
    });
    assert.deepEqual(invertedHidden, [bodyMesh]);
    engine._restorePostProcessHiddenNodes(invertedHidden);

    const [effectSource, shaderSource] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/core/postprocess/effects/toonLineEffect.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/postprocess/shaders/ToonLinePostShader.js'), 'utf8')
    ]);
    assert.match(effectSource, /label: 'Invert Materials'/);
    assert.match(effectSource, /label: 'Suppress Filter Borders'/);
    assert.match(effectSource, /toonLineSuppressFilteredBoundaries: source\.toonLineSuppressFilteredBoundaries === undefined/);
    assert.match(effectSource, /suppressFilteredBoundaries\.value = config\.toonLineSuppressFilteredBoundaries === false \? 0\.0 : 1\.0/);
    assert.match(effectSource, /invertMaterialFilter: config\.toonLineInvert === true && materialNames\.length > 0/);
    assert.match(effectSource, /_renderPostProcessNormalTexture\(sceneCaptureOptions\)/);
    assert.match(effectSource, /\.\.\.selectedCaptureOptions,\s*depthSlot: 'toon-line-selected'/);
    assert.doesNotMatch(shaderSource, /uniform float invert/);
    assert.doesNotMatch(shaderSource, /lineFactor = edgeMask/);
    assert.match(shaderSource, /if \(useDepthEdges > 0\.5\) d0 = readSceneDepthLinear\(uv\)/);
    assert.match(shaderSource, /if \(useDepthEdges > 0\.5\) dd = readSceneDepthLinear\(suv\)/);
    assert.match(shaderSource, /decodeOctahedralNormal/);
    assert.match(shaderSource, /texture2D\(tFisheyeGeometry, uv\)\.b/);
    assert.match(shaderSource, /float selectedDepthRaw = readSelectedDepthRaw\(vUv\)/);
    assert.match(shaderSource, /float filteredSampleAllowed = max\(neighborIsBackground, neighborIsSelected\)/);
    assert.match(shaderSource, /float sampleAllowed = 1\.0/);
    assert.match(shaderSource, /sampleAllowed = suppressFilteredBoundaries > 0\.5/);
    assert.match(shaderSource, /nAccum \+= mix\(n0, nn, sampleAllowed\)/);
    assert.match(shaderSource, /dAccum \+= abs\(d0 - dd\) \* sampleAllowed/);
    assert.match(shaderSource, /selectedNeighborCoverage = max\(selectedNeighborCoverage, neighborIsSelected\)/);
    assert.match(shaderSource, /if \(suppressFilteredBoundaries < 0\.5\)/);
    assert.match(shaderSource, /selectedCoverage = max\(selectedCoverage, selectedNeighborCoverage\)/);
    assert.match(shaderSource, /edgeMask \*= selectedCoverage/);
});

test('Toon Line filters individual material slots on shared geometry', async () => {
    const { Engine } = await loadEngineForToonLineTest();
    const engine = Object.create(Engine.prototype);
    const bodyMaterial = {
        name: 'BodyMat',
        visible: true,
        opacity: 1,
        transparent: false
    };
    const weaponMaterial = {
        name: 'WeaponMat',
        visible: true,
        opacity: 1,
        transparent: false
    };
    const multiMaterialMesh = {
        isMesh: true,
        visible: true,
        userData: {},
        material: [bodyMaterial, weaponMaterial]
    };
    engine.scene = {
        traverse(callback) {
            callback(multiMaterialMesh);
        }
    };

    const selectedOnlyHidden = engine._collectPostProcessHiddenNodes({
        materialNames: ['BodyMat']
    });
    assert.deepEqual(selectedOnlyHidden, []);

    const selectedOnlyOverrides = engine._preparePostProcessMaterialFilterOverrides({
        materialNames: ['BodyMat']
    });
    assert.equal(bodyMaterial.visible, true);
    assert.equal(weaponMaterial.visible, false);
    engine._restorePostProcessMaterialFilterOverrides(selectedOnlyOverrides);
    assert.equal(bodyMaterial.visible, true);
    assert.equal(weaponMaterial.visible, true);

    const invertedOverrides = engine._preparePostProcessMaterialFilterOverrides({
        materialNames: ['BodyMat'],
        invertMaterialFilter: true
    });
    assert.equal(bodyMaterial.visible, false);
    assert.equal(weaponMaterial.visible, true);
    engine._restorePostProcessMaterialFilterOverrides(invertedOverrides);
    assert.equal(bodyMaterial.visible, true);
    assert.equal(weaponMaterial.visible, true);
});

test('Post-process material selectors distinguish duplicate names by UUID', async () => {
    const { Engine } = await loadEngineForToonLineTest();
    const engine = Object.create(Engine.prototype);
    const selectedMaterial = {
        name: 'CustomMaterial',
        uuid: 'runtime-selected',
        userData: { assetUUID: '11111111-1111-4111-8111-111111111111' },
        visible: true
    };
    const otherMaterial = {
        name: 'CustomMaterial',
        uuid: 'runtime-other',
        userData: { assetUUID: '22222222-2222-4222-8222-222222222222' },
        visible: true
    };
    const materialFilter = new Set(engine._normalizePostProcessMaterialFilterNames([
        'CustomMaterial [uuid:11111111-1111-4111-8111-111111111111]'
    ]));

    assert.equal(engine._postProcessMaterialIncludedByFilter(selectedMaterial, materialFilter), true);
    assert.equal(engine._postProcessMaterialIncludedByFilter(otherMaterial, materialFilter), false);

    const inspectorSource = await fs.readFile(
        path.join(REPO_ROOT, 'engine/editor/inspector/SceneInspectorController.js'),
        'utf8'
    );
    assert.match(inspectorSource, /resolveMaterialSelectorFromHit/);
    assert.match(inspectorSource, /return name;/);
    assert.match(inspectorSource, /resolveMaterialSelectorFromAsset/);
    assert.match(inspectorSource, /\[uuid:\$\{uuid\}\]/);
    assert.match(inspectorSource, /data-pp-picker="material"/);
    assert.match(inspectorSource, /Select Material \(\.mat\)/);
});

test('Post-process material filters accept plain names and material asset filenames', async () => {
    const { Engine } = await loadEngineForToonLineTest();
    const engine = Object.create(Engine.prototype);
    const material = {
        name: 'heroinSkin',
        uuid: 'runtime-material',
        userData: {
            assetUUID: '11111111-1111-4111-8111-111111111111',
            _EDGEAssetName: 'heroinSkin'
        }
    };

    const plainNameFilter = new Set(engine._normalizePostProcessMaterialFilterNames(['heroinSkin']));
    assert.equal(engine._postProcessMaterialIncludedByFilter(material, plainNameFilter), true);

    const caseInsensitiveFilter = new Set(engine._normalizePostProcessMaterialFilterNames(['HEROINSKIN']));
    assert.equal(engine._postProcessMaterialIncludedByFilter(material, caseInsensitiveFilter), true);

    material.name = 'CustomMaterial';
    const assetFilenameFilter = new Set(engine._normalizePostProcessMaterialFilterNames(['heroinSkin.mat']));
    assert.equal(engine._postProcessMaterialIncludedByFilter(material, assetFilenameFilter), true);
});

test('Toon Line exposes configurable lightweight capture paths', async () => {
    const [effectSource, shaderSource, inspectorSource] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/core/postprocess/effects/toonLineEffect.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/postprocess/shaders/ToonLinePostShader.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/inspector/SceneInspectorController.js'), 'utf8')
    ]);

    assert.match(effectSource, /label: 'Edge Detection'/);
    assert.match(effectSource, /label: 'Buffer Refresh'/);
    assert.match(effectSource, /label: 'Transparent Detail'/);
    assert.match(effectSource, /const useNormalEdges = edgeMode !== 'depth'/);
    assert.match(effectSource, /const useDepthEdges = edgeMode !== 'normal'/);
    assert.match(effectSource, /const shouldRefresh = captureState\.signature !== captureSignature/);
    assert.match(effectSource, /if \(hasMaterialFilter && typeof engine\._renderPostProcessAODepthTexture/);
    assert.match(effectSource, /captureState\.selectedDepthTexture = captureState\.sceneDepthTexture/);

    assert.match(shaderSource, /uniform float useNormalEdges/);
    assert.match(shaderSource, /uniform float useDepthEdges/);
    assert.match(shaderSource, /uniform float hasMaterialFilter/);
    assert.match(shaderSource, /if \(hasMaterialFilter > 0\.5\)/);
    assert.match(inspectorSource, /if \(type === 'select'\)/);
});

test('Toon Line skips redundant captures and honors buffer refresh interval', async () => {
    const source = await fs.readFile(
        path.join(REPO_ROOT, 'engine/core/postprocess/effects/toonLineEffect.js'),
        'utf8'
    );
    const executableSource = source
        .replace(/^import .*?;\s*$/gm, '')
        .replace(
            'export const toonLinePostProcessEffect',
            'const toonLinePostProcessEffect'
        );
    const stubs = `
const THREE = {};
const clampNumber = (value, fallback, min, max) => {
    const number = Number(value);
    return Math.min(max, Math.max(min, Number.isFinite(number) ? number : fallback));
};
`;
    const module = await import(`data:text/javascript;charset=utf-8,${encodeURIComponent(
        `${stubs}\n${executableSource}\nexport { toonLinePostProcessEffect };`
    )}`);
    const effect = module.toonLinePostProcessEffect;
    const counters = { normal: 0, depth: 0 };
    const pass = {
        uniforms: {
            resolution: { value: { x: 1, y: 1 } },
            tNormals: { value: null },
            tDepth: { value: null },
            tSceneDepth: { value: null },
            useNormalEdges: { value: 0 },
            useDepthEdges: { value: 0 },
            hasMaterialFilter: { value: 0 }
        }
    };
    const engine = {
        postProcessToonLinePass: pass,
        camera: { near: 0.1, far: 100 },
        _getPostProcessViewportSize: () => ({ width: 800, height: 600 }),
        _renderPostProcessNormalTexture: () => {
            counters.normal += 1;
            return { kind: 'normal', revision: counters.normal };
        },
        _renderPostProcessAODepthTexture: () => {
            counters.depth += 1;
            return { kind: 'depth', revision: counters.depth };
        }
    };
    const config = {
        toonLineEdgeMode: 'normal-depth',
        toonLineCaptureInterval: 2,
        toonLineMaterialNameList: []
    };

    effect.updatePerFrame(engine, config);
    assert.deepEqual(counters, { normal: 1, depth: 1 });
    assert.equal(pass.uniforms.tDepth.value, pass.uniforms.tSceneDepth.value);

    effect.updatePerFrame(engine, config);
    assert.deepEqual(counters, { normal: 1, depth: 1 });

    effect.updatePerFrame(engine, config);
    assert.deepEqual(counters, { normal: 2, depth: 2 });

    effect.updatePerFrame(engine, {
        ...config,
        toonLineEdgeMode: 'depth',
        toonLineMaterialNameList: ['BodyMat']
    });
    assert.deepEqual(counters, { normal: 2, depth: 4 });
    assert.equal(pass.uniforms.useNormalEdges.value, 0);
    assert.equal(pass.uniforms.hasMaterialFilter.value, 1);
});

test('Toon Line uses one throttled fisheye geometry and material buffer', async () => {
    const source = await fs.readFile(
        path.join(REPO_ROOT, 'engine/core/postprocess/effects/toonLineEffect.js'),
        'utf8'
    );
    const executableSource = source
        .replace(/^import .*?;\s*$/gm, '')
        .replace('export const toonLinePostProcessEffect', 'const toonLinePostProcessEffect');
    const stubs = `
const THREE = {};
const clampNumber = (value, fallback, min, max) => {
    const number = Number(value);
    return Math.min(max, Math.max(min, Number.isFinite(number) ? number : fallback));
};
`;
    const module = await import(`data:text/javascript;charset=utf-8,${encodeURIComponent(
        `${stubs}\n${executableSource}\nexport { toonLinePostProcessEffect };`
    )}`);
    const effect = module.toonLinePostProcessEffect;
    const counters = { fisheye: 0, normal: 0, depth: 0 };
    let lastFisheyeOptions = null;
    const fisheyeGeometry = { kind: 'fisheye-geometry' };
    const pass = {
        uniforms: {
            resolution: { value: { x: 1, y: 1 } },
            tNormals: { value: null },
            tDepth: { value: null },
            tSceneDepth: { value: null },
            tFisheyeGeometry: { value: null },
            useNormalEdges: { value: 0 },
            useDepthEdges: { value: 0 },
            hasMaterialFilter: { value: 0 },
            useFisheyeGeometry: { value: 0 },
            useDirectMaterialMask: { value: 0 }
        }
    };
    const engine = {
        postProcessToonLinePass: pass,
        camera: { near: 0.1, far: 100 },
        _getPostProcessViewportSize: () => ({ width: 800, height: 600 }),
        _getActiveFisheyeCameraObject: () => ({ projectionType: 'fisheye' }),
        _renderPostProcessFisheyeToonGeometry: (options) => {
            counters.fisheye += 1;
            lastFisheyeOptions = options;
            return fisheyeGeometry;
        },
        _renderPostProcessNormalTexture: () => {
            counters.normal += 1;
            return { kind: 'normal' };
        },
        _renderPostProcessAODepthTexture: () => {
            counters.depth += 1;
            return { kind: 'depth' };
        }
    };
    const config = {
        toonLineEdgeMode: 'normal-depth',
        toonLineMaterialNameList: ['BodyMat'],
        toonLineFisheyeSync: true,
        toonLineFisheyeResolution: 256,
        toonLineFisheyeCaptureInterval: 2
    };

    effect.updatePerFrame(engine, config);
    assert.deepEqual(counters, { fisheye: 1, normal: 0, depth: 0 });
    assert.equal(pass.uniforms.useFisheyeGeometry.value, 1);
    assert.equal(pass.uniforms.useDirectMaterialMask.value, 1);
    assert.equal(pass.uniforms.tFisheyeGeometry.value, fisheyeGeometry);
    assert.equal(lastFisheyeOptions.captureResolution, 256);

    effect.updatePerFrame(engine, config);
    assert.deepEqual(counters, { fisheye: 1, normal: 0, depth: 0 });
    effect.updatePerFrame(engine, config);
    assert.deepEqual(counters, { fisheye: 2, normal: 0, depth: 0 });

    effect.updatePerFrame(engine, { ...config, toonLineFisheyeSync: false });
    assert.deepEqual(counters, { fisheye: 2, normal: 1, depth: 2 });
    assert.equal(pass.uniforms.useFisheyeGeometry.value, 0);
    assert.equal(pass.uniforms.useDirectMaterialMask.value, 0);
});
