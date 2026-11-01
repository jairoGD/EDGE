const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('scene appearance profiles capture, compare, and apply visual scene settings', async () => {
    const profilesModule = await import(pathToFileURL(path.join(
        REPO_ROOT,
        'engine/editor/project/SceneAppearanceProfiles.js'
    )).href);
    const calls = [];
    const engine = {
        ambientIntensity: 0.7,
        ambientColor: '#aabbcc',
        sceneAmbient: { mode: 'hemisphere', skyColor: '#badaff', groundColor: '#443322', tiltX: 25, tiltZ: -15 },
        isLit: true,
        sceneLighting: { method: 'atmospheric', timeOfDay: 18, directionalLightUUID: 'local-light' },
        sceneSky: { enabled: true, overrideBackground: true },
        sceneBackground: { mode: 'gradient' },
        sceneClouds: { enabled: true, seed: 12 },
        sceneMist: { enabled: true, depth: 30 },
        scenePostProcessStack: [{ effect: 'ambient occlusion', enabled: true }],
        getScenePostProcessStack() { return this.scenePostProcessStack.map((entry) => ({ ...entry })); },
        setAmbientLight(intensity, color) {
            calls.push(['ambient', intensity, color]);
            this.ambientIntensity = intensity;
            this.ambientColor = color;
        },
        setSceneAmbientSettings(value) { calls.push(['sceneAmbient', value]); this.sceneAmbient = { ...value }; },
        setLightingEnabled(value) { calls.push(['lit', value]); this.isLit = value; },
        setSceneLightingSettings(value) { calls.push(['lighting', value]); this.sceneLighting = { ...value }; },
        setSceneSkySettings(value) { calls.push(['sky', value]); this.sceneSky = { ...value }; },
        setSceneBackgroundSettings(value) { calls.push(['background', value]); this.sceneBackground = { ...value }; },
        setSceneCloudSettings(value) { calls.push(['clouds', value]); this.sceneClouds = { ...value }; },
        setSceneMistSettings(value) { calls.push(['mist', value]); this.sceneMist = { ...value }; },
        setScenePostProcessStack(value) { calls.push(['post', value]); this.scenePostProcessStack = value; },
        updateLighting() { calls.push(['updateLighting']); }
    };

    const captured = profilesModule.captureSceneAppearanceSettings(engine);
    assert.equal(captured.sceneLighting.directionalLightUUID, undefined);
    assert.equal(captured.sceneLighting.timeOfDay, 18);
    assert.deepEqual(captured.sceneSky, { enabled: true, overrideBackground: true });
    assert.equal(captured.sceneClouds.seed, 12);
    assert.deepEqual(captured.sceneAmbient, { mode: 'hemisphere', skyColor: '#badaff', groundColor: '#443322', tiltX: 25, tiltZ: -15 });

    const target = {
        ...captured,
        ambientIntensity: 1.25,
        sceneLighting: { ...captured.sceneLighting, timeOfDay: 6 },
        sceneSky: { enabled: true, overrideBackground: false },
        sceneClouds: { ...captured.sceneClouds, seed: 99 }
    };
    profilesModule.applySceneAppearanceSettings(engine, target);
    assert.deepEqual(calls.find((entry) => entry[0] === 'ambient'), ['ambient', 1.25, '#aabbcc']);
    assert.ok(calls.some((entry) => entry[0] === 'sceneAmbient' && entry[1].mode === 'hemisphere'));
    assert.equal(engine.sceneLighting.timeOfDay, 6);
    assert.equal(engine.sceneLighting.directionalLightUUID, 'local-light');
    assert.equal(engine.sceneClouds.seed, 99);
    assert.deepEqual(engine.sceneSky, { enabled: true, overrideBackground: false });
    assert.ok(calls.some((entry) => entry[0] === 'post'));
    assert.ok(calls.some((entry) => entry[0] === 'updateLighting'));
    assert.equal(profilesModule.sceneAppearanceSettingsEqual(target, engine && profilesModule.captureSceneAppearanceSettings(engine)), true);
});

test('scene appearance profile collection is project-safe and deduplicated', async () => {
    const profilesModule = await import(pathToFileURL(path.join(
        REPO_ROOT,
        'engine/editor/project/SceneAppearanceProfiles.js'
    )).href);
    const profiles = profilesModule.normalizeSceneAppearanceProfiles([
        { id: 'look', name: 'Warm Day', settings: { ambientIntensity: 1 } },
        { id: 'look', name: 'Cold Night', settings: { ambientIntensity: 0.2 } },
        { id: 'other', name: 'warm day', settings: { ambientIntensity: 3 } },
        { id: '', name: '  ', settings: {} }
    ]);

    assert.equal(profiles.length, 2);
    assert.equal(profiles[0].id, 'look');
    assert.equal(profiles[1].id, 'look-2');
    assert.equal(profiles[0].version, 1);
    assert.equal(profilesModule.createSceneAppearanceProfileId('Warm Day', profiles), 'scene-profile:warm-day');
});

test('scene inspector exposes project appearance profile controls and persistence', async () => {
    const [inspectorSource, dataSource, defaultsSource, docsSource] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/inspector/SceneInspectorController.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/project/GameControllerDataController.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/project/GameControllerDefaults.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/engine/scene-settings.md'), 'utf8')
    ]);

    assert.match(inspectorSource, /id="scene-appearance-profile-controls"/);
    assert.match(inspectorSource, />Profile:<\/span>/);
    assert.doesNotMatch(inspectorSource, /id="scene-appearance-profile-panel"/);
    assert.match(inspectorSource, /id="scene-appearance-profile-select"/);
    assert.match(inspectorSource, /id="scene-appearance-profile-create"/);
    assert.match(inspectorSource, /id="scene-appearance-profile-update"/);
    assert.match(inspectorSource, /id="scene-appearance-profile-delete"/);
    assert.match(inspectorSource, /saveGameControllerData\(\{ silentToast: true \}\)/);
    assert.match(inspectorSource, /applySceneAppearanceSettings\(engine, profile\.settings\)/);
    assert.match(dataSource, /sceneAppearanceProfiles: normalizeSceneAppearanceProfiles/);
    assert.match(dataSource, /mergedData\.sceneAppearanceProfiles = normalizeSceneAppearanceProfiles\(windowRef\.gcData\.sceneAppearanceProfiles\)/);
    assert.match(defaultsSource, /sceneAppearanceProfiles: \[\]/);
    assert.match(docsSource, /## Appearance Profiles/);
});
