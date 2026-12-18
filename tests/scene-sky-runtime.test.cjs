const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');

async function loadEngineForSkyTest() {
    const root = path.resolve(__dirname, '..');
    const source = await fs.readFile(path.join(root, 'engine/core/Engine.js'), 'utf8');
    const sourceWithoutImports = source.replace(/^import[\s\S]*?;\s*/gm, '');
    const skyModuleUrl = pathToFileURL(path.join(root, 'engine/core/SceneSkySettings.js')).href;
    const ambientModuleUrl = pathToFileURL(path.join(root, 'engine/core/SceneAmbientLighting.js')).href;
    const backgroundModuleUrl = pathToFileURL(path.join(root, 'engine/core/scene/SceneBackgroundSettings.js')).href;
    const constantsUrl = pathToFileURL(path.join(root, 'engine/Constants.js')).href;
    const videoModuleUrl = pathToFileURL(path.join(root, 'engine/textures/VideoTexture.js')).href;
    const stubs = `
        import { createDefaultSceneSkySettings, normalizeSceneSkySettings } from '${skyModuleUrl}';
        import { syncSceneAmbientLights } from '${ambientModuleUrl}';
        import { configureSceneBackgroundTextureProjection, createDefaultSceneBackgroundSettings, normalizeSceneBackgroundTextureLayout } from '${backgroundModuleUrl}';
        import * as constants from '${constantsUrl}';
        import { VideoTexture } from '${videoModuleUrl}';
        const THREE = {
            ...constants,
            VideoTexture,
            Color: class { constructor(value) { this.value = value; } },
            MathUtils: { clamp(value, min, max) { return Math.max(min, Math.min(max, value)); } }
        };
        function getRuntimeConsoleBridge() { return null; }
        function createDefaultPostProcessConfig() { return {}; }
        function createDefaultSceneLightingSettings() { return { method: 'default' }; }
        function normalizeSceneLightingSettings(value) { return { ...value }; }
        function normalizeSceneCloudSettings(value) { return { ...value }; }
        function computeAtmosphericAmbient() { return { color: 0xabcdef, intensity: 0.8 }; }
    `;
    return import(`data:text/javascript;base64,${Buffer.from(stubs + sourceWithoutImports).toString('base64')}`);
}

test('Sky switch removes visual layers and restores the selected background', async () => {
    const { Engine } = await loadEngineForSkyTest();
    const engine = Object.create(Engine.prototype);
    const calls = { sky: [], celestial: [], clouds: [] };
    engine.scene = { background: null };
    engine.sceneSky = { enabled: false, overrideBackground: false };
    engine.sceneBackground = {
        mode: 'solid', solidColor: 0x123456, gradientTopColor: 0,
        gradientBottomColor: 0, gradientMode: 'dynamic', gradientSharpness: 0.35,
        panoramicTexturePath: ''
    };
    engine.sceneLighting = { method: 'default' };
    engine.ambientColor = 0x123456;
    engine.ambientIntensity = 0.3;
    engine.sceneClouds = { enabled: true, colorProfile: 'custom' };
    engine._sceneBackgroundLoadToken = 0;
    engine._disposeSceneBackgroundTexture = () => {};
    engine._syncLayerEnvironmentUniforms = () => {};
    engine._sceneAtmosphericSkyLayer = {
        apply(_scene, settings) { calls.sky.push(['apply', settings.method]); },
        dispose() { calls.sky.push(['dispose']); }
    };
    engine._sceneCelestialLayer = {
        apply(_scene, settings) { calls.celestial.push(['apply', settings.method]); },
        dispose() { calls.celestial.push(['dispose']); }
    };
    engine._sceneCloudLayer = {
        apply(_scene, settings) { calls.clouds.push(settings.enabled); }
    };
    engine.updateLighting = () => {};

    assert.deepEqual(engine._getEffectiveAmbientLighting(), { color: 0x123456, intensity: 0.3 });

    engine.setSceneSkySettings({ enabled: true, overrideBackground: true });
    assert.equal(engine.sceneLighting.method, 'atmospheric');
    assert.deepEqual(engine._getEffectiveAmbientLighting(), { color: 0xabcdef, intensity: 0.8 });
    assert.equal(engine.sceneBackground.mode, 'solid');
    assert.equal(engine.scene.background.value, 0x000000);
    assert.deepEqual(calls.sky.at(-1), ['apply', 'atmospheric']);
    assert.deepEqual(calls.celestial.at(-1), ['apply', 'atmospheric']);
    assert.equal(calls.clouds.at(-1), true);
    engine.setSceneLightingSettings({ method: 'default' });
    assert.equal(engine.sceneLighting.method, 'atmospheric');

    engine.setSceneSkySettings({ overrideBackground: false });
    assert.equal(engine.scene.background.value, 0x123456);
    assert.deepEqual(calls.sky.at(-1), ['dispose']);
    assert.equal(calls.clouds.at(-1), true);

    engine.setSceneSkySettings({ enabled: false });
    assert.equal(engine.sceneLighting.method, 'default');
    assert.deepEqual(engine._getEffectiveAmbientLighting(), { color: 0x123456, intensity: 0.3 });
    engine.setSceneLightingSettings({ method: 'atmospheric' });
    assert.equal(engine.sceneLighting.method, 'default');
    assert.deepEqual(calls.celestial.at(-1), ['dispose']);
    assert.equal(calls.clouds.at(-1), false);
    assert.deepEqual(engine.sceneSky, { enabled: false, overrideBackground: false });
    assert.equal(engine.sceneBackground.mode, 'solid');
});

test('flat scene video keeps playback across layout changes and resolves cancelled loads', async () => {
    const { Engine } = await loadEngineForSkyTest();
    const engine = Object.create(Engine.prototype);
    const videos = [];
    Object.assign(engine, {
        scene: { background: null },
        postProcessConfigByEffect: new Map(),
        _sceneBackgroundLoadToken: 0,
        _configureManagedVideoElement() {},
        _ensureManagedVideoPlayback() {},
        _syncLayerEnvironmentUniforms() {},
        absolutizePath: value => value
    });
    const originalDocument = global.document;
    global.document = {
        hidden: false,
        createElement() {
            const video = { currentTime: 0, load() {}, pause() {}, removeAttribute() {} };
            videos.push(video);
            return video;
        },
        addEventListener() {},
        removeEventListener() {}
    };
    try {
        engine.setSceneBackgroundSettings({ mode: 'texture', texturePath: 'textures/clip.webm' });
        const ready = engine._sceneBackgroundReadyPromise;
        engine.setSceneBackgroundSettings({ textureLayout: 'repeat' });
        assert.equal(engine._sceneBackgroundReadyPromise, ready);
        assert.equal(videos.length, 1);
        videos[0].onloadeddata();
        assert.equal(await ready, true);
        const texture = engine.scene.background;
        assert.equal(texture.isVideoTexture, true);
        assert.equal(texture.userData.sceneBackgroundTextureLayout, 'repeat');

        videos[0].currentTime = 3;
        engine.setSceneBackgroundSettings({ textureLayout: 'expand' });
        assert.equal(engine.scene.background, texture);
        assert.equal(texture.userData.sceneBackgroundTextureLayout, 'expand');
        assert.equal(videos[0].currentTime, 3);

        engine.setSceneBackgroundSettings({ texturePath: 'textures/next.mp4' });
        const cancelled = engine._sceneBackgroundReadyPromise;
        engine.setSceneBackgroundSettings({ texturePath: '' });
        assert.equal(await cancelled, false);
        assert.equal(engine._sceneBackgroundVideo, null);
    } finally {
        if (originalDocument === undefined) delete global.document;
        else global.document = originalDocument;
    }
});
