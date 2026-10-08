const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

test('shader graph uploads runtime data on every draw of a stable material program', async () => {
    const source = await fs.readFile(path.resolve(__dirname, '../engine/core/Engine.js'), 'utf8');
    const start = source.indexOf('    _ensureShaderGraphObjectInfoRenderBinding(node) {');
    const end = source.indexOf('    _assignLayerSpriteFrameUniformBuffer(', start);
    assert.ok(start >= 0 && end > start);
    const method = source.slice(start, end);
    const updates = [];
    const names = [
        'prepareShaderGraphOutline',
        'updateMaterialShaderGraphTimeUniforms',
        'updateMaterialShaderGraphObjectDataUniforms',
        'updateMaterialShaderGraphWaterRippleUniforms',
        'updateMaterialShaderGraphVideoTextures',
        'updateMaterialShaderGraphCameraDataUniforms',
        'updateMaterialShaderGraphMeshDepthUniforms',
        'updateMaterialShaderGraphObjectInfoUniforms',
        'updateMaterialShaderGraphVectorTransformUniforms',
        'updateMaterialShaderGraphZDepthUniforms',
        'updateMaterialShaderGraphOpticsUniforms',
        'updateMaterialShaderGraphVariableUniforms',
        'THREE'
    ];
    const stubs = names.map((name) => {
        if (name === 'THREE') return {};
        if (name === 'updateMaterialShaderGraphObjectDataUniforms') {
            return (_material, _node, _camera, _renderer, program) => updates.push(program);
        }
        return () => {};
    });
    const BindingHarness = new Function(...names, `return class BindingHarness { ${method} };`)(...stubs);
    const engine = new BindingHarness();
    engine.time = { elapsedTime: 1, deltaTime: 1 / 60 };
    const node = { userData: {} };
    const material = { userData: { _compiledShaderGraphGpuShader: {} } };
    const renderer = { supportsOnBeforeMaterialDraw: true };
    const program = { getUniforms() { return {}; } };
    engine._ensureShaderGraphObjectInfoRenderBinding(node);
    for (let frame = 0; frame < 3; frame++) {
        engine.time.elapsedTime += 1 / 60;
        node.onBeforeRender(renderer, null, null, null, material, null);
        node.onBeforeMaterialDraw(renderer, null, null, null, material, null, program);
    }
    assert.deepEqual(updates, [program, program, program]);

    updates.length = 0;
    node.onBeforeRender({}, null, null, null, material, null);
    assert.deepEqual(updates, [null], 'standard renderers still update through onBeforeRender');
});
