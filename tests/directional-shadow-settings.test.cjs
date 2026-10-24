const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');

test('directional normal bias and smoothness survive scene serialization', async () => {
    const root = path.resolve(__dirname, '..');
    const coreUrl = pathToFileURL(path.join(root, 'engine/Core.js')).href;
    const source = await fs.readFile(path.join(root, 'engine/core/DirectionalLight.js'), 'utf8');
    const moduleSource = source
        .replace("import * as THREE from 'three';", `import * as THREE from '${coreUrl}';`)
        .replace(/import \{ SceneObject \} from '[^']+';/, 'class SceneObject {}');
    const { DirectionalLight } = await import(`data:text/javascript;charset=utf-8,${encodeURIComponent(moduleSource)}`);
    const previousWindow = global.window;
    global.window = {};
    try {
        const light = new DirectionalLight();
        assert.equal(light.color, 0xffffff);
        assert.equal(light.intensity, 3);
        assert.equal(light.shadowDistance, 25);
        assert.equal(light.shadowBias, 0.0001);
        assert.equal(light.shadowNormalBias, 0.02);
        assert.equal(light.shadowRadius, 0);
        assert.equal(light.shadowResolution, 2048);
        assert.equal(light.shadowMapType, 'pcf');
        assert.equal(light.shadowStaticCache, true);
        assert.equal(light.shadowCasterCulling, true);
        assert.equal(light.castShadow, false);
        assert.equal(light.enabled, true);
        light.shadowNormalBias = 0.025;
        light.shadowRadius = 0.5;
        light.shadowMapType = 'basic';
        const saved = light.toJSON();
        assert.equal(saved.shadowNormalBias, 0.025);
        assert.equal(saved.shadowRadius, 0.5);
        assert.equal(saved.shadowMapType, 'basic');

        const restored = new DirectionalLight();
        restored.fromJSON(saved);
        assert.equal(restored.sunComponent.shadow.normalBias, 0.025);
        assert.equal(restored.sunComponent.shadow.radius, 0.5);
        assert.equal(restored.shadowMapType, 'basic');
    } finally {
        global.window = previousWindow;
    }
});
