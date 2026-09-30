const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('ambient occlusion uses local SAO with tuned defaults and updates on camera changes', async () => {
    const { ambientOcclusionPostProcessEffect: effect } = await loadEsmModuleFromRepo(
        'engine/core/postprocess/effects/ambientOcclusionEffect.js'
    );
    const copied = [];
    const matrix = (name) => ({ copy(source) { copied.push([name, source]); } });
    class SAOPass {
        constructor(scene, camera) {
            this.scene = scene;
            this.camera = camera;
            this.params = {};
            this.saoMaterial = { defines: { PERSPECTIVE_CAMERA: 1 }, uniforms: {
                cameraProjectionMatrix: { value: matrix('projection') },
                cameraInverseProjectionMatrix: { value: matrix('inverse') }
            } };
            this.vBlurMaterial = { defines: { PERSPECTIVE_CAMERA: 1 } };
            this.hBlurMaterial = { defines: { PERSPECTIVE_CAMERA: 1 } };
            this.compositeMaterial = { uniforms: {
                blendMode: { value: 0 },
                aoColor: { value: { set(color) { this.color = color; } } },
                tSelectedDepth: { value: null },
                hasMaterialFilter: { value: 0 }
            } };
        }
        setSize(width, height) { this.size = [width, height]; }
    }
    const camera = { isPerspectiveCamera: true, far: 100, projectionMatrix: {}, projectionMatrixInverse: {} };
    const engine = {
        scene: {}, camera,
        _getPostProcessViewportSize: () => ({ width: 1280, height: 720 })
    };
    const pass = effect.apply(engine, effect.normalizeConfig(), { SAOPass });
    assert.equal(engine.postProcessSAOPass, pass);
    assert.deepEqual(pass.size, [1280, 720]);
    assert.equal(pass.params.saoIntensity, 0.1);
    assert.equal(pass.params.saoKernelRadius, 24);
    assert.equal(pass.params.saoScale, 4);
    assert.equal(pass.params.saoBlur, true);
    assert.equal(pass.params.output, 0);
    assert.equal(pass.compositeMaterial.uniforms.blendMode.value, 0);
    assert.equal(pass.compositeMaterial.uniforms.aoColor.value.color, '#000000');
    assert.equal(effect.fields.find((field) => field.key === 'saoColor').type, 'color');
    assert.equal(effect.fields.find((field) => field.key === 'saoMaterialNames').picker, 'material');
    assert.equal(effect.fields.find((field) => field.key === 'saoMaterialNames').eyedrop, 'material');

    const orthographic = { isPerspectiveCamera: false, far: 500, projectionMatrix: {}, projectionMatrixInverse: {} };
    engine.camera = orthographic;
    effect.updatePerFrame(engine);
    assert.equal(pass.camera, orthographic);
    assert.equal(pass.params.saoScale, 20);
    assert.equal(pass.saoMaterial.defines.PERSPECTIVE_CAMERA, 0);
    assert.equal(pass.vBlurMaterial.defines.PERSPECTIVE_CAMERA, 0);
    assert.equal(pass.hBlurMaterial.defines.PERSPECTIVE_CAMERA, 0);
    assert.equal(pass.saoMaterial.needsUpdate, true);
    assert.deepEqual(copied.at(-2), ['projection', orthographic.projectionMatrix]);
    assert.deepEqual(copied.at(-1), ['inverse', orthographic.projectionMatrixInverse]);

    const custom = effect.normalizeConfig({
        saoOutput: 'ao', saoIntensity: 3, saoBlur: false, saoBlurRadius: 5.6,
        saoBlendMode: 'color-burn', saoColor: '#8866aa', saoInvert: true,
        saoMaterialNames: 'HeadMat, HairMat'
    });
    effect.apply(engine, custom, { SAOPass });
    assert.equal(pass.params.output, 1);
    assert.equal(pass.params.saoIntensity, 1);
    assert.equal(pass.params.saoBlur, false);
    assert.equal(pass.params.saoBlurRadius, 6);
    assert.equal(pass.compositeMaterial.uniforms.blendMode.value, 2);
    assert.equal(pass.compositeMaterial.uniforms.aoColor.value.color, '#8866aa');
    assert.deepEqual(custom.saoMaterialNameList, ['HeadMat', 'HairMat']);
    const captured = [];
    const depth = {};
    engine._renderPostProcessAODepthTexture = (options) => { captured.push(options); return depth; };
    effect.updatePerFrame(engine, custom);
    assert.equal(captured[0].depthSlot, 'sao-selected');
    assert.deepEqual(captured[0].materialNames, ['HeadMat', 'HairMat']);
    assert.equal(captured[0].invertMaterialFilter, true);
    assert.equal(pass.compositeMaterial.uniforms.tSelectedDepth.value, depth);
    assert.equal(pass.compositeMaterial.uniforms.hasMaterialFilter.value, 1);
    effect.updatePerFrame(engine, effect.normalizeConfig());
    assert.equal(pass.compositeMaterial.uniforms.hasMaterialFilter.value, 0);
});

test('SAO pass and shader imports stay inside the bundled engine', async () => {
    const files = [
        'engine/core/postprocess/passes/SAOPass.js',
        'engine/core/postprocess/shaders/SAOShader.js',
        'engine/core/postprocess/shaders/DepthLimitedBlurShader.js',
        'engine/core/postprocess/shaders/SAOCompositeShader.js'
    ];
    const sources = await Promise.all(files.map((file) => fs.readFile(path.join(REPO_ROOT, file), 'utf8')));
    for (const source of sources) {
        assert.doesNotMatch(source, /from\s+['"]https?:\/\//);
    }
    assert.match(sources[0], /from '\.\.\/shaders\/SAOShader\.js'/);
    assert.match(sources[0], /from '\.\.\/shaders\/DepthLimitedBlurShader\.js'/);
    assert.match(sources[0], /from '\.\.\/shaders\/SAOCompositeShader\.js'/);
    assert.match(sources[0], /from '\.\/Pass\.js'/);
    assert.match(sources[0], /this\.needsSwap = true/);
    assert.match(sources[0], /this\.renderToScreen \? null : writeBuffer/);
});
