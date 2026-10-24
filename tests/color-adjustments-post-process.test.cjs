const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadEsmModulesFromRepo } = require('./helpers/load-esm-module.cjs');

test('Color Adjustments registers neutral defaults and clamps saved scene values', async () => {
    const [{ colorAdjustmentsPostProcessEffect: effect }] = await loadEsmModulesFromRepo([
        'engine/core/postprocess/effects/colorAdjustmentsEffect.js'
    ]);
    const registrySource = fs.readFileSync(path.resolve(__dirname, '../engine/core/postprocess/PostProcessRegistry.js'), 'utf8');
    assert.match(registrySource, /colorAdjustmentsPostProcessEffect/);
    assert.equal(effect.label, 'Color Adjustments');
    assert.deepEqual(effect.fields.map((field) => field.type), Array(5).fill('slider'));
    assert.deepEqual(effect.defaults, {
        brightness: 0, contrast: 1, saturation: 1, exposure: 0, gamma: 1
    });
    assert.deepEqual(effect.normalizeConfig({
        brightness: 5, contrast: -1, saturation: 3, exposure: -9, gamma: 0
    }), {
        brightness: 1, contrast: 0, saturation: 2, exposure: -4, gamma: 0.1
    });
});

test('Color Adjustments updates the rendering pass as slider values change', async () => {
    const [effectModule, shaderModule] = await loadEsmModulesFromRepo([
        'engine/core/postprocess/effects/colorAdjustmentsEffect.js',
        'engine/core/postprocess/shaders/ColorAdjustmentsPostShader.js'
    ]);
    const effect = effectModule.colorAdjustmentsPostProcessEffect;
    class ShaderPassStub {
        constructor(shader) {
            this.uniforms = structuredClone(shader.uniforms);
        }
    }
    const engine = {};
    const runtime = {
        ShaderPass: ShaderPassStub,
        shaders: { colorAdjustments: shaderModule.COLOR_ADJUSTMENTS_POST_SHADER }
    };
    const pass = effect.apply(engine, { brightness: 0.25, contrast: 1.3, saturation: 0.6, exposure: 1, gamma: 1.5 }, runtime);
    assert.equal(pass.uniforms.brightness.value, 0.25);
    assert.equal(pass.uniforms.contrast.value, 1.3);
    assert.equal(pass.uniforms.saturation.value, 0.6);
    assert.equal(pass.uniforms.exposure.value, 1);
    assert.equal(pass.uniforms.gamma.value, 1.5);
    assert.equal(effect.apply(engine, { brightness: -0.2 }, runtime), pass);
    assert.equal(pass.uniforms.brightness.value, -0.2);
    assert.equal(pass.uniforms.contrast.value, 1);
    assert.match(shaderModule.COLOR_ADJUSTMENTS_POST_SHADER.fragmentShader, /vec4\(adjusted, color\.a\)/);
});

test('Scene Inspector renders range and numeric controls for Color Adjustments', async () => {
    const [{ createSceneInspectorController }, effectModule] = await loadEsmModulesFromRepo([
        'engine/editor/inspector/SceneInspectorController.js',
        'engine/core/postprocess/effects/colorAdjustmentsEffect.js'
    ]);
    const effect = effectModule.colorAdjustmentsPostProcessEffect;
    const controller = createSceneInspectorController({
        windowRef: {},
        THREE: { Color: class { getHexString() { return 'ffffff'; } } },
        getEngine: () => ({
            gravity: -9.8,
            ambientColor: 0xffffff,
            ambientIntensity: 0.5,
            isLit: true,
            getScenePostProcessStack: () => [{ effect: effect.id, enabled: true, ...effect.defaults }],
            getPostProcessEffectDefinitions: () => [{ ...effect }]
        }),
        createInspectorSection: (_title, content) => content
    });
    const html = controller.buildSceneInspectorContent();
    assert.match(html, /type="range"[^>]*data-pp-field="brightness"/);
    assert.match(html, /type="number"[^>]*data-pp-field="brightness"/);
    assert.match(html, /data-pp-field="saturation"/);
    assert.match(html, /data-pp-field="gamma"/);
});
