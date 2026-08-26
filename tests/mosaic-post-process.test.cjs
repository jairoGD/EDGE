const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

async function loadMosaicEffect() {
    const source = await fs.readFile(
        path.join(REPO_ROOT, 'engine/core/postprocess/effects/mosaicEffect.js'),
        'utf8'
    );
    const executableSource = source
        .replace(/^import .*?;\s*$/gm, '')
        .replace('export const mosaicPostProcessEffect', 'const mosaicPostProcessEffect');
    const stubs = `
const clampNumber = (value, fallback, min, max) => {
    const number = Number(value);
    return Math.min(max, Math.max(min, Number.isFinite(number) ? number : fallback));
};
`;
    return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(
        `${stubs}\n${executableSource}\nexport { mosaicPostProcessEffect };`
    )}`);
}

test('Mosaic normalizes pixelization, opacity, and material selectors', async () => {
    const { mosaicPostProcessEffect } = await loadMosaicEffect();
    const normalized = mosaicPostProcessEffect.normalizeConfig({
        mosaicPixelSize: 999,
        mosaicOpacity: -1,
        mosaicCaptureInterval: 9,
        mosaicBufferScale: 0.1,
        mosaicMaterialNames: 'BodyMat, WeaponMat',
        mosaicInvert: true
    });

    assert.equal(normalized.mosaicPixelSize, 256);
    assert.equal(normalized.mosaicOpacity, 0);
    assert.equal(normalized.mosaicCaptureInterval, 4);
    assert.equal(normalized.mosaicBufferScale, 0.25);
    assert.deepEqual(normalized.mosaicMaterialNameList, ['BodyMat', 'WeaponMat']);
    assert.equal(normalized.mosaicMaterialNames, 'BodyMat, WeaponMat');
    assert.equal(normalized.mosaicInvert, true);
    assert.equal(normalized.mosaicRespectOcclusion, true);
    assert.equal(normalized.mosaicFisheyeSync, true);
    assert.equal(normalized.mosaicFisheyeResolution, 256);
    assert.equal(normalized.mosaicFisheyeCaptureInterval, 2);

    const materialField = mosaicPostProcessEffect.fields.find((field) => field.key === 'mosaicMaterialNames');
    assert.equal(materialField.eyedrop, 'material');
    assert.equal(materialField.picker, 'material');
    assert.match(materialField.help, /UUID is optional/);
});

test('Mosaic fisheye sync uses one throttled cubemap visibility mask', async () => {
    const { mosaicPostProcessEffect } = await loadMosaicEffect();
    const fisheyeCaptures = [];
    const perspectiveCaptures = [];
    const pass = {
        uniforms: {
            resolution: { value: { x: 1, y: 1 } },
            pixelSize: { value: 1 },
            opacity: { value: 0 },
            hasMaterialFilter: { value: 0 },
            tSceneDepth: { value: null },
            tSelectedDepth: { value: null }
        }
    };
    const engine = {
        postProcessMosaicPass: pass,
        _getPostProcessViewportSize: () => ({ width: 1280, height: 720 }),
        _getActiveFisheyeCameraObject: () => ({ projectionType: 'fisheye' }),
        _renderPostProcessFisheyeMaterialMask: (options) => {
            fisheyeCaptures.push(options);
            return { fisheyeMask: fisheyeCaptures.length };
        },
        _renderPostProcessAODepthTexture: (options) => {
            perspectiveCaptures.push(options);
            return { perspectiveDepth: perspectiveCaptures.length };
        }
    };
    const config = {
        mosaicMaterialNameList: ['FaceMat'],
        mosaicFisheyeSync: true,
        mosaicFisheyeResolution: 256,
        mosaicFisheyeCaptureInterval: 2,
        mosaicBufferScale: 0.5,
        mosaicRespectOcclusion: true
    };

    mosaicPostProcessEffect.updatePerFrame(engine, config);
    assert.equal(fisheyeCaptures.length, 1);
    assert.equal(perspectiveCaptures.length, 0);
    assert.equal(fisheyeCaptures[0].captureResolution, 256);
    assert.equal(fisheyeCaptures[0].respectOcclusion, true);
    assert.equal(pass.uniforms.tSceneDepth.value, pass.uniforms.tSelectedDepth.value);

    mosaicPostProcessEffect.updatePerFrame(engine, config);
    assert.equal(fisheyeCaptures.length, 1);
    mosaicPostProcessEffect.updatePerFrame(engine, config);
    assert.equal(fisheyeCaptures.length, 2);

    mosaicPostProcessEffect.updatePerFrame(engine, { ...config, mosaicFisheyeSync: false });
    assert.equal(perspectiveCaptures.length, 2);
});

test('Mosaic only captures masks when a material filter is active', async () => {
    const { mosaicPostProcessEffect } = await loadMosaicEffect();
    const captures = [];
    const pass = {
        uniforms: {
            resolution: { value: { x: 1, y: 1 } },
            pixelSize: { value: 1 },
            opacity: { value: 0 },
            hasMaterialFilter: { value: 0 },
            tSceneDepth: { value: null },
            tSelectedDepth: { value: null }
        }
    };
    const engine = {
        postProcessMosaicPass: pass,
        _getPostProcessViewportSize: () => ({ width: 800, height: 600 }),
        _renderPostProcessAODepthTexture: (options) => {
            captures.push(options);
            return { slot: options.depthSlot, revision: captures.length };
        }
    };

    mosaicPostProcessEffect.updatePerFrame(engine, {
        mosaicPixelSize: 24,
        mosaicOpacity: 0.75,
        mosaicMaterialNameList: []
    });
    assert.equal(captures.length, 0);
    assert.equal(pass.uniforms.hasMaterialFilter.value, 0);
    assert.equal(pass.uniforms.pixelSize.value, 24);
    assert.equal(pass.uniforms.opacity.value, 0.75);

    const filteredConfig = {
        mosaicMaterialNameList: ['BodyMat'],
        mosaicInvert: true,
        mosaicCaptureInterval: 2,
        mosaicTransparentDetail: true,
        mosaicBufferScale: 0.5
    };
    mosaicPostProcessEffect.updatePerFrame(engine, filteredConfig);
    assert.equal(captures.length, 2);
    assert.equal(captures[0].depthSlot, 'mosaic-scene');
    assert.equal(captures[1].depthSlot, 'mosaic-selected');
    assert.deepEqual(captures[1].materialNames, ['BodyMat']);
    assert.equal(captures[1].invertMaterialFilter, true);
    assert.equal(captures[1].useTransparentAlphaMask, true);
    assert.equal(pass.uniforms.hasMaterialFilter.value, 1);

    mosaicPostProcessEffect.updatePerFrame(engine, filteredConfig);
    assert.equal(captures.length, 2);
    mosaicPostProcessEffect.updatePerFrame(engine, filteredConfig);
    assert.equal(captures.length, 4);

    mosaicPostProcessEffect.updatePerFrame(engine, {
        ...filteredConfig,
        mosaicMaterialNameList: []
    });
    mosaicPostProcessEffect.updatePerFrame(engine, filteredConfig);
    assert.equal(captures.length, 6);
});

test('Mosaic shader pixelates sampled color and masks visible selected materials', async () => {
    const shaderSource = await fs.readFile(
        path.join(REPO_ROOT, 'engine/core/postprocess/shaders/MosaicPostShader.js'),
        'utf8'
    );
    const registrySource = await fs.readFile(
        path.join(REPO_ROOT, 'engine/core/postprocess/PostProcessRegistry.js'),
        'utf8'
    );
    const engineSource = await fs.readFile(
        path.join(REPO_ROOT, 'engine/core/Engine.js'),
        'utf8'
    );
    const fisheyeMaskSource = await fs.readFile(
        path.join(REPO_ROOT, 'engine/core/camera/FisheyeMaterialMaskRenderer.js'),
        'utf8'
    );

    assert.match(shaderSource, /floor\(vUv \/ cellSize\)/);
    assert.match(shaderSource, /selectedSurfaceCoverage\(vUv\)/);
    assert.match(shaderSource, /depthDifference = abs\(selectedDepth - sceneDepth\)/);
    assert.match(shaderSource, /clamp\(opacity, 0\.0, 1\.0\) \* coverage/);
    assert.match(shaderSource, /vec4\(mix\(base\.rgb, mosaicColor, mixAmount\), base\.a\)/);
    assert.match(registrySource, /mosaicPostProcessEffect/);
    assert.match(engineSource, /mosaic: MOSAIC_POST_SHADER/);
    assert.match(fisheyeMaskSource, /new THREE\.CubeCamera/);
    assert.match(fisheyeMaskSource, /FisheyeMaterialMaskProjection/);
    assert.match(fisheyeMaskSource, /renderer\.shadowMap\.autoUpdate = false/);
});
