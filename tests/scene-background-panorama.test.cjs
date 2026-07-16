const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('scene panorama picker stays inside textures and accepts supported media', async () => {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/editor/inspector/SceneInspectorController.js'), 'utf8');

    assert.match(source, /const getTexturesRoot = \(\) => \{/);
    assert.match(source, /const canonicalizePath = \(path\) => \{/);
    assert.match(source, /if \(normalized && \(!texturesRoot \|\| !isPathInsideRoot\(toAbsolutePath\(normalized\), texturesRoot\)\)\)/);
    assert.match(source, /rootPath: texturesRoot, rootLabel: 'Textures'/);
    assert.match(source, /'\.hdr', '\.mp4', '\.webm', '\.ogv', '\.m4v', '\.mov'/);
});

test('scene panorama runtime loads HDR images and equirectangular videos', async () => {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8');

    assert.match(source, /import \{ RGBELoader \} from 'three\/addons\/loaders\/RGBELoader\.js';/);
    assert.match(source, /_isSceneBackgroundVideoPath\(path\)/);
    assert.match(source, /new THREE\.VideoTexture\(video\)/);
    assert.match(source, /videoTexture\.mapping = THREE\.EquirectangularReflectionMapping;/);
    assert.match(source, /const textureLoader = isHdrPanorama \? new RGBELoader\(\) : new THREE\.TextureLoader\(\);/);
    assert.match(source, /!this\._sceneBackgroundTexture\.isVideoTexture/);
});
