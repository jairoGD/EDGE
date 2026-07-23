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
    assert.match(shaderSource, /float d0 = readSceneDepthLinear\(uv\)/);
    assert.match(shaderSource, /float dd = readSceneDepthLinear\(suv\)/);
    assert.match(shaderSource, /float selectedDepthRaw = readSelectedDepthRaw\(vUv\)/);
    assert.match(shaderSource, /float filteredSampleAllowed = max\(neighborIsBackground, neighborIsSelected\)/);
    assert.match(shaderSource, /float sampleAllowed = suppressFilteredBoundaries > 0\.5/);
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

test('Toon Line material picker UUID distinguishes duplicate material names', async () => {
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
    assert.match(inspectorSource, /\[uuid:\$\{stableUUID\}\]/);
});
