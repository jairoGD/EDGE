const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function approxEqual(a, b, epsilon = 1e-6) {
    return Math.abs(Number(a) - Number(b)) <= epsilon;
}

async function createTextureLayerPropertyRig() {
    const treeMod = await loadEsmModuleFromRepo('engine/shared/TextureLayerTree.js');
    const controllerMod = await loadTextureLayerPropertyControllerModule(treeMod);

    const tree = treeMod.normalizeTextureLayerTree([
        {
            isFolder: true,
            name: 'Folder',
            collapsed: true,
            sourceType: 0,
            children: [{ name: 'InsideLayer', sourceType: 0, blendMode: 0 }]
        },
        {
            name: 'OutsideLayer',
            sourceType: 0,
            blendMode: 5,
            vertexColorAttribute: 'color',
            depthFactorRampColors: ['#000000', '#ffffff'],
            depthFactorRampStops: [0, 1]
        }
    ]);

    const leafEntries = treeMod.collectTextureLayerLeafEntries(tree);
    const folderEntries = treeMod.flattenTextureLayerTree(tree, {
        includeFolders: true,
        includeLayers: false,
        includeCollapsedChildren: true
    });

    const layerUniforms = {
        uLayerSourceTypes: { value: new Int32Array(leafEntries.length) },
        uLayerBlends: { value: new Int32Array(leafEntries.length) },
        uFolderSourceTypes: { value: new Int32Array(folderEntries.length) },
        uLayerDepthFactorNearColors: { value: new Float32Array(leafEntries.length * 3) },
        uLayerDepthFactorFarColors: { value: new Float32Array(leafEntries.length * 3) },
        uLayerDepthFactorRampColorCounts: { value: new Int32Array(leafEntries.length) },
        uLayerDepthFactorRampColors: { value: new Float32Array(leafEntries.length * treeMod.MAX_LAYER_RAMP_COLOR_COUNT * 3) },
        uLayerDepthFactorRampStopPositions: { value: new Float32Array(leafEntries.length * treeMod.MAX_LAYER_RAMP_COLOR_COUNT) },
        uLayerUvMotionEnabled: { value: new Int32Array(leafEntries.length) },
        uLayerUvScrollSpeeds: { value: new Float32Array(leafEntries.length * 2) },
        uLayerUvRotationSpeeds: { value: new Float32Array(leafEntries.length) }
    };

    const material = {
        userData: {
            textureLayers: tree,
            layerUniforms
        },
        uniformsNeedUpdate: false,
        needsUpdate: false,
        customDepthMaterial: null,
        customDistanceMaterial: null
    };

    const matPath = '/materials/test.lmat';
    const materialCache = new Map([[matPath, material]]);

    let rebuildCalls = 0;
    let refreshCalls = 0;
    let dirtyCalls = 0;
    let renderCalls = 0;
    const motionCalls = [];

    const engine = {
        materialCache,
        absolutizePath(value) {
            return value;
        },
        rebuildMaterialLayers() {
            rebuildCalls += 1;
        },
        render() {
            renderCalls += 1;
        },
        setMaterialLayerTextureMotion(...args) {
            motionCalls.push(args);
        }
    };

    const windowRef = {
        engineRef: engine,
        requestAnimationFrame(callback) {
            callback();
            return 1;
        }
    };

    const controller = controllerMod.createTextureLayerPropertyController({
        windowRef,
        getEngine: () => engine,
        refreshInspector: () => { refreshCalls += 1; },
        markSceneDirty: () => { dirtyCalls += 1; },
        touchLayerAnimation: () => {}
    });

    return {
        controller,
        material,
        layerUniforms,
        stats: {
            get rebuildCalls() { return rebuildCalls; },
            get refreshCalls() { return refreshCalls; },
            get dirtyCalls() { return dirtyCalls; },
            get renderCalls() { return renderCalls; },
            motionCalls
        }
    };
}

async function loadTextureLayerPropertyControllerModule(treeMod) {
    const controllerAbsolutePath = path.resolve(
        __dirname,
        '..',
        'engine',
        'editor',
        'inspector',
        'TextureLayerPropertyController.js'
    );
    let source = await fs.readFile(controllerAbsolutePath, 'utf8');

    source = source.replace(
        /import\s+\{\s*setEditorContextValue\s*\}\s+from\s+['"][^'"]+['"];\s*/m,
        ''
    );
    source = source.replace(
        /import\s+\{[\s\S]*?\}\s+from\s+['"]\.\.\/\.\.\/shared\/TextureLayerTree\.js\?v=1['"];\s*/m,
        ''
    );

    const prelude = `
const __deps = globalThis.__textureLayerPropertyControllerDeps;
const setEditorContextValue = __deps.setEditorContextValue;
const {
    MAX_LAYER_RAMP_COLOR_COUNT,
    MIN_LAYER_RAMP_COLOR_COUNT,
    collectTextureLayerLeafEntries,
    flattenTextureLayerTree,
    getTextureLayerNodeByPath,
    normalizeTextureLayerTree,
    textureLayerPathToString
} = __deps.tree;
`;

    globalThis.__textureLayerPropertyControllerDeps = {
        setEditorContextValue() {},
        tree: treeMod
    };

    const sourceUrl = pathToFileURL(controllerAbsolutePath).href;
    const moduleUrl = `data:text/javascript;charset=utf-8,${encodeURIComponent(`${prelude}\n${source}\n//# sourceURL=${sourceUrl}`)}`;
    try {
        return await import(moduleUrl);
    } finally {
        delete globalThis.__textureLayerPropertyControllerDeps;
    }
}

test('TextureLayerPropertyController updates non-folder sourceType and rebuilds once', async () => {
    const rig = await createTextureLayerPropertyRig();
    rig.controller.uiUpdateLayerProperty('/materials/test.lmat', '1', 'sourceType', 2);

    const outside = rig.material.userData.textureLayers[1];
    assert.equal(outside.sourceType, 2);
    assert.equal(outside.blendMode, 0);
    assert.equal(rig.layerUniforms.uLayerSourceTypes.value[1], 2);
    assert.equal(rig.layerUniforms.uLayerBlends.value[1], 0);
    assert.equal(rig.stats.rebuildCalls, 1);
    assert.equal(rig.stats.refreshCalls, 1);
    assert.equal(rig.stats.dirtyCalls, 1);
    assert.equal(rig.material._unsaved, true);
    assert.ok(rig.stats.renderCalls >= 1);
});

test('TextureLayerPropertyController sanitizes vertex color attribute and triggers rebuild', async () => {
    const rig = await createTextureLayerPropertyRig();
    rig.controller.uiUpdateLayerProperty('/materials/test.lmat', '1', 'vertexColorAttribute', 'bad attr!');

    const outside = rig.material.userData.textureLayers[1];
    assert.equal(outside.vertexColorAttribute, 'color');
    assert.equal(rig.stats.rebuildCalls, 1);
    assert.equal(rig.stats.refreshCalls, 1);
});

test('TextureLayerPropertyController updates folder sourceType uniform slot', async () => {
    const rig = await createTextureLayerPropertyRig();
    rig.controller.uiUpdateLayerProperty('/materials/test.lmat', '0', 'sourceType', 1);

    const folder = rig.material.userData.textureLayers[0];
    assert.equal(folder.sourceType, 1);
    assert.equal(rig.layerUniforms.uFolderSourceTypes.value[0], 1);
    assert.equal(rig.stats.rebuildCalls, 1);
});

test('TextureLayerPropertyController applies depth-factor near color directly to uniforms', async () => {
    const rig = await createTextureLayerPropertyRig();
    rig.controller.uiUpdateLayerProperty('/materials/test.lmat', '1', 'depthFactorNearColor', '#112233');

    const idx = 1;
    const nearColors = rig.layerUniforms.uLayerDepthFactorNearColors.value;
    assert.ok(approxEqual(nearColors[idx * 3], 0x11 / 255));
    assert.ok(approxEqual(nearColors[idx * 3 + 1], 0x22 / 255));
    assert.ok(approxEqual(nearColors[idx * 3 + 2], 0x33 / 255));
    assert.equal(rig.layerUniforms.uLayerDepthFactorRampColorCounts.value[idx] >= 2, true);
    assert.equal(rig.stats.rebuildCalls, 0);
    assert.equal(rig.material.uniformsNeedUpdate, true);
});

test('TextureLayerPropertyController updates motion uniforms and bridge callback for bitmap layers', async () => {
    const rig = await createTextureLayerPropertyRig();
    rig.controller.uiUpdateLayerProperty('/materials/test.lmat', '1', 'moveSpeedX', 1.5);

    const idx = 1;
    assert.ok(approxEqual(rig.layerUniforms.uLayerUvScrollSpeeds.value[idx * 2], 1.5));
    assert.equal(rig.stats.motionCalls.length, 1);
    assert.equal(rig.stats.motionCalls[0][1], idx);
    assert.deepEqual(rig.stats.motionCalls[0][3], { persist: false });
});
