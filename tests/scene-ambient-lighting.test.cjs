const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');

function makeLight(withGround = false) {
    const light = {
        color: { set(value) { this.value = value; }, setRGB(...values) { this.value = values; } },
        intensity: 0,
        visible: false
    };
    if (withGround) light.groundColor = { set(value) { this.value = value; } };
    if (withGround) light.position = { set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    return light;
}

test('scene ambient mode switches between solid and hemispheric lighting', async () => {
    const url = pathToFileURL(path.join(__dirname, '../engine/core/SceneAmbientLighting.js')).href;
    const { createDefaultSceneAmbientSettings, normalizeSceneAmbientSettings, syncSceneAmbientLights } = await import(url);
    const engine = {
        isLit: true,
        sceneSky: { enabled: false },
        sceneAmbient: createDefaultSceneAmbientSettings(),
        ambientIntensity: 0.6,
        ambientLight: makeLight(),
        hemisphereLight: makeLight(true),
        _getEffectiveAmbientLighting: () => ({ color: 0xabcdef, intensity: 0.6 })
    };

    syncSceneAmbientLights(engine);
    assert.equal(engine.ambientLight.intensity, 0.6);
    assert.equal(engine.hemisphereLight.visible, false);

    engine.sceneAmbient = normalizeSceneAmbientSettings({ mode: 'hemisphere', skyColor: '#aabbcc', groundColor: '#332211' });
    syncSceneAmbientLights(engine);
    assert.equal(engine.ambientLight.visible, false);
    assert.equal(engine.hemisphereLight.intensity, 0.6);
    assert.equal(engine.hemisphereLight.color.value, '#aabbcc');
    assert.equal(engine.hemisphereLight.groundColor.value, '#332211');
    assert.equal(Math.abs(engine.hemisphereLight.position.x), 0);
    assert.equal(engine.hemisphereLight.position.y, 1);
    assert.equal(engine.hemisphereLight.position.z, 0);

    engine.sceneAmbient = normalizeSceneAmbientSettings({ ...engine.sceneAmbient, tiltX: 30, tiltZ: 45 });
    syncSceneAmbientLights(engine);
    assert.ok(Math.abs(engine.hemisphereLight.position.x + Math.sqrt(6) / 4) < 1e-10);
    assert.ok(Math.abs(engine.hemisphereLight.position.y - Math.sqrt(6) / 4) < 1e-10);
    assert.ok(Math.abs(engine.hemisphereLight.position.z - 0.5) < 1e-10);
    assert.equal(normalizeSceneAmbientSettings({ tiltX: 200, tiltZ: -200 }).tiltX, 90);
    assert.equal(normalizeSceneAmbientSettings({ tiltX: 200, tiltZ: -200 }).tiltZ, -90);

    engine.sceneSky.enabled = true;
    syncSceneAmbientLights(engine);
    assert.equal(engine.ambientLight.visible, true);
    assert.equal(engine.hemisphereLight.visible, false);

    engine.sceneSky.enabled = false;
    engine.isLit = false;
    syncSceneAmbientLights(engine);
    assert.equal(engine.ambientLight.intensity, 0);
    assert.equal(engine.hemisphereLight.intensity, 0);
});
