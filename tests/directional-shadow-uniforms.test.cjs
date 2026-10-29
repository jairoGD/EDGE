const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('cached materials receive recreated CSM maps and live settings without a light-layout change', async () => {
    const url = (p) => pathToFileURL(path.resolve(__dirname, '..', p)).href;
    const [THREE, { WebGLRenderStates }, { refreshCSMUniforms }] = await Promise.all([
        import(url('engine/Core.js')),
        import(url('engine/renderers/webgl/WebGLRenderStates.js')),
        loadEsmModuleFromRepo('engine/renderers/webgl/WebGLCSMUniforms.js')
    ]);
    const scene = new THREE.Scene();
    const sun = new THREE.DirectionalLight();
    const cascade = new THREE.DirectionalLight();
    const target = () => {
        const map = new THREE.WebGLRenderTarget(512, 512);
        map.depthTexture = new THREE.DepthTexture(512, 512);
        return map;
    };
    cascade.shadow.map = target();
    sun.userData._csmData = {
        enabled: true, cascadeCount: 1, shadowDistance: 80,
        cascadeBlend: 0.1, fade: 0.1, filterSamples: 5,
        cascadeRanges: [new THREE.Vector2(0.1, 80)], cascadeLights: [cascade]
    };
    const renderState = new WebGLRenderStates({ has: () => false }).get(scene);
    renderState.init(new THREE.PerspectiveCamera());
    renderState.pushLight(sun);
    renderState.setupLights();
    const state = renderState.state.lights.state;
    const uniforms = Object.fromEntries(Object.keys(state).filter((key) => key.startsWith('csm')).map((key) => [key, { value: null }]));
    for (let i = 0; i < 4; i++) uniforms[`csmShadowMap${i}`] = { value: null };
    refreshCSMUniforms(uniforms, state);
    const samplerUniform = uniforms.csmShadowMap0;
    const oldTexture = samplerUniform.value;
    const version = state.version;
    const ranges = uniforms.csmCascadeRanges.value;

    cascade.shadow.map.dispose();
    cascade.shadow.map = target();
    Object.assign(sun.userData._csmData, { shadowDistance: 120, cascadeBlend: 0.2, fade: 0.25, filterSamples: 9 });
    renderState.setupLights();
    assert.equal(state.version, version, 'map recreation and scalar edits retain the light layout');
    assert.equal(samplerUniform.value, oldTexture, 'cached material initially holds the old texture');
    assert.equal(refreshCSMUniforms(uniforms, state), true);
    assert.equal(uniforms.csmShadowMap0, samplerUniform, 'uniform upload lists retain their existing objects');
    assert.equal(samplerUniform.value, cascade.shadow.map.depthTexture);
    assert.equal(uniforms.csmShadowDistance.value, 120);
    assert.equal(uniforms.csmCascadeBlend.value, 0.2);
    assert.equal(uniforms.csmFade.value, 0.25);
    assert.equal(uniforms.csmFilterSamples.value, 9);
    assert.equal(uniforms.csmCascadeRanges.value, ranges);
    assert.equal(refreshCSMUniforms(uniforms, state), false, 'unchanged frames require no rebinding');

    delete sun.userData._csmData;
    renderState.setupLights();
    refreshCSMUniforms(uniforms, state);
    assert.equal(uniforms.csmEnabled.value, 0);
    assert.equal(samplerUniform.value, null, 'inactive shadows release old sampler references');
    cascade.shadow.map.dispose();
});
