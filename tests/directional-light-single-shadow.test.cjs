const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('./harness.cjs');

async function loadDirectionalLight() {
    const source = fs.readFileSync(path.join(__dirname, '../engine/core/DirectionalLight.js'), 'utf8')
        .replace(/^import .*;\r?\n/gm, '');
    const stubs = 'const THREE = {}; const SceneObject = class { bindEngine(engine) { this._engine = engine; return this; } }; const normalizeDirectionalShadowResolution = (value) => value;';
    return import(`data:text/javascript,${encodeURIComponent(`${stubs}\n${source}`)}`);
}

function makeLight(DirectionalLight, engine) {
    const light = Object.create(DirectionalLight.prototype);
    light.type = 'DirectionalLight';
    light._castShadowEnabled = false;
    light.useCSM = false;
    light.sunComponent = { castShadow: false };
    light.bindEngine(engine);
    engine.gameObjects.push(light);
    return light;
}

test('only one directional light can cast shadows in a scene', async () => {
    const { DirectionalLight } = await loadDirectionalLight();
    const engine = { gameObjects: [] };
    const first = makeLight(DirectionalLight, engine);
    const second = makeLight(DirectionalLight, engine);

    first.castShadow = true;
    second.castShadow = true;
    assert.equal(first.castShadow, true);
    assert.equal(second.castShadow, false);
    assert.equal(second.sunComponent.castShadow, false);

    first.castShadow = false;
    second.castShadow = true;
    assert.equal(second.castShadow, true);
});

test('a shadowed directional light copied into the scene loses its shadow', async () => {
    const { DirectionalLight } = await loadDirectionalLight();
    const engine = { gameObjects: [] };
    const original = makeLight(DirectionalLight, engine);
    original.castShadow = true;

    // Prefab and clipboard creation restore JSON before addGameObject binds the new light.
    const copy = Object.create(DirectionalLight.prototype);
    copy.type = 'DirectionalLight';
    copy._castShadowEnabled = true;
    copy.useCSM = false;
    copy.sunComponent = { castShadow: true };
    copy.bindEngine(engine);
    assert.equal(copy.castShadow, false);
    assert.equal(copy.sunComponent.castShadow, false);
});
