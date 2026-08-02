const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('./harness.cjs');

const repoRoot = path.resolve(__dirname, '..');

function readRepoFile(relativePath) {
    return fs.readFileSync(path.join(repoRoot, relativePath), 'utf8');
}

test('PointLight shadows use scheduled updates and serialize optimization settings', () => {
    const source = readRepoFile('engine/core/PointLight.js');

    assert.match(source, /shadow\.autoUpdate\s*=\s*false/);
    assert.match(source, /_shadowUpdateFPS\s*=\s*30/);
    assert.match(source, /shadowStaticCache:\s*this\.shadowStaticCache/);
    assert.match(source, /shadowUpdateFPS:\s*this\.shadowUpdateFPS/);
    assert.match(source, /invalidateShadow\(\)/);
});

test('Engine schedules PointLight shadow rendering by change or update rate', () => {
    const source = readRepoFile('engine/core/Engine.js');

    assert.match(source, /_updatePointLightShadowScheduling\(\)/);
    assert.match(source, /gameObject\.type\s*!==\s*'PointLight'/);
    assert.match(source, /const intervalElapsed\s*=\s*!staticCache/);
    assert.match(source, /shadow\.needsUpdate\s*=\s*true/);
});

test('PointLight inspector exposes update rate and static caching controls', () => {
    const inspectorSource = readRepoFile('engine/editor/inspector/LightRenderInspectorController.js');
    const bindingSource = readRepoFile('engine/editor/inspector/RenderInspectorBindingController.js');

    assert.match(inspectorSource, /inspector-light-shadow-update-fps/);
    assert.match(inspectorSource, /Update FPS/);
    assert.match(inspectorSource, /Static Cache/);
    assert.match(bindingSource, /obj\.shadowUpdateFPS\s*=/);
});
