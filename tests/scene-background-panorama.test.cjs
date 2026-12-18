const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('scene panorama picker stays inside textures and accepts supported media', async () => {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/editor/inspector/SceneInspectorController.js'), 'utf8');

    assert.match(source, /const getTexturesRoot = \(\) => \{/);
    assert.match(source, /const canonicalizePath = \(path\) => \{/);
    assert.match(source, /if \(normalized && \(!texturesRoot \|\| !isPathInsideRoot\(toAbsolutePath\(normalized\), texturesRoot\)\)\)/);
    assert.match(source, /rootPath: texturesRoot, rootLabel: 'Textures'/);
    assert.match(source, /const backgroundVideoExtensions = \['\.mp4', '\.webm', '\.ogv', '\.m4v', '\.mov'\]/);
    assert.match(source, /bindBackgroundPath\('texture',[\s\S]*?\.\.\.backgroundVideoExtensions/);
});

test('scene panorama runtime loads HDR images and equirectangular videos', async () => {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8');

    assert.match(source, /import \{ RGBELoader \} from 'three\/addons\/loaders\/RGBELoader\.js';/);
    assert.match(source, /_isSceneBackgroundVideoPath\(path\)/);
    assert.match(source, /new THREE\.VideoTexture\(video\)/);
    assert.match(source, /configureSceneBackgroundTextureProjection\(THREE, videoTexture, this.sceneBackground.mode, this.sceneBackground.textureLayout\)/);
    assert.match(source, /const textureLoader = isHdrPanorama \? new RGBELoader\(\) : new THREE\.TextureLoader\(\);/);
    assert.match(source, /!this\._sceneBackgroundTexture\.isVideoTexture/);
    assert.match(source, /document\.addEventListener\('visibilitychange', syncVideoPlaybackWithVisibility\)/);
    assert.match(source, /video\.disablePictureInPicture = true/);
});

test('flat scene background keeps its layout independent of panorama projection', async () => {
    const importModule = (relativePath) => import(pathToFileURL(path.join(REPO_ROOT, relativePath)).href);
    const [settings, constants, { Texture }] = await Promise.all([
        importModule('engine/core/scene/SceneBackgroundSettings.js'),
        importModule('engine/Constants.js'),
        importModule('engine/textures/Texture.js')
    ]);
    assert.equal(settings.createDefaultSceneBackgroundSettings().textureLayout, 'expand');
    assert.equal(settings.normalizeSceneBackgroundTextureLayout(' Repeat '), 'repeat');
    const image = new Texture({ width: 64, height: 32 });
    settings.configureSceneBackgroundTextureProjection(constants, image, 'texture', 'repeat');
    assert.equal(image.mapping, constants.UVMapping);
    assert.equal(image.wrapS, constants.RepeatWrapping);
    assert.equal(image.wrapT, constants.RepeatWrapping);
    assert.equal(image.userData.sceneBackgroundTextureLayout, 'repeat');

    settings.configureSceneBackgroundTextureProjection(constants, image, 'texture', 'expand');
    assert.equal(image.wrapS, constants.ClampToEdgeWrapping);
    assert.equal(image.userData.sceneBackgroundTextureLayout, 'expand');
    settings.configureSceneBackgroundTextureProjection(constants, image, 'panorama', 'repeat');
    assert.equal(image.mapping, constants.EquirectangularReflectionMapping);
    assert.equal(image.wrapS, constants.ClampToEdgeWrapping);
    assert.equal(image.userData.sceneBackgroundTextureLayout, undefined);
});

test('renderer samples panoramic videos directly instead of caching their first frame as a cubemap', async () => {
    const backgroundSource = await fs.readFile(path.join(REPO_ROOT, 'engine/renderers/webgl/WebGLBackground.js'), 'utf8');
    const shaderSource = await fs.readFile(path.join(REPO_ROOT, 'engine/renderers/shaders/ShaderLib/equirect.glsl.js'), 'utf8');

    assert.match(backgroundSource, /function isDirectEquirectangularVideo\( background \)/);
    assert.match(backgroundSource, /background\.isVideoTexture === true/);
    assert.match(backgroundSource, /isDirectEquirectangularVideo\( background \) === false/);
    assert.match(backgroundSource, /name: 'BackgroundEquirectVideoMaterial'/);
    assert.match(backgroundSource, /uniforms\.tEquirect\.value = background/);
    const directVideoBranch = backgroundSource.slice(
        backgroundSource.indexOf('if ( isDirectEquirectangularVideo( background ) )'),
        backgroundSource.indexOf('} else if ( background && ( background.isCubeTexture')
    );
    assert.doesNotMatch(directVideoBranch, /currentBackgroundVersion !== background\.version/);
    assert.match(shaderSource, /vec2 sampleUV = equirectUv\( direction \)/);
    assert.match(shaderSource, /#ifdef DECODE_VIDEO_TEXTURE/);
});

test('panoramic VideoTexture reaches the direct renderer without cubemap or PMREM conversion', async () => {
    const importModule = (relativePath) => import(pathToFileURL(path.join(REPO_ROOT, relativePath)).href);
    const [backgroundModule, textureModule, eulerModule, constants] = await Promise.all([
        importModule('engine/renderers/webgl/WebGLBackground.js'),
        importModule('engine/textures/Texture.js'),
        importModule('engine/math/Euler.js'),
        importModule('engine/Constants.js')
    ]);

    const texture = new textureModule.Texture();
    texture.isVideoTexture = true;
    texture.mapping = constants.EquirectangularReflectionMapping;
    texture.colorSpace = constants.SRGBColorSpace;

    let renderItem = null;
    const failConversion = () => {
        throw new Error('A panoramic VideoTexture must not be converted to a cached cubemap.');
    };
    const renderer = {
        toneMapping: constants.NoToneMapping,
        autoClear: false,
        xr: { getEnvironmentBlendMode: () => 'opaque' }
    };
    const background = backgroundModule.WebGLBackground(
        renderer,
        { get: failConversion },
        { get: failConversion },
        {},
        { update() {} },
        false,
        true
    );

    background.addToRenderList({
        unshift(...args) {
            renderItem = args;
        }
    }, {
        isScene: true,
        background: texture,
        backgroundBlurriness: 0,
        backgroundIntensity: 1,
        backgroundRotation: new eulerModule.Euler()
    });

    assert.ok(renderItem);
    assert.equal(renderItem[2].name, 'BackgroundEquirectVideoMaterial');
    assert.equal(renderItem[2].uniforms.tEquirect.value, texture);
    background.dispose();
});
