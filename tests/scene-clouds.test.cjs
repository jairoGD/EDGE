const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('procedural sky defaults off and normalizes both switches', async () => {
    const skySettings = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/core/SceneSkySettings.js')).href);
    assert.deepEqual(skySettings.createDefaultSceneSkySettings(), {
        enabled: false,
        overrideBackground: false
    });
    assert.deepEqual(skySettings.normalizeSceneSkySettings({ enabled: true, overrideBackground: true }), {
        enabled: true,
        overrideBackground: true
    });
    assert.deepEqual(skySettings.normalizeSceneSkySettings({ enabled: 'true', overrideBackground: 1 }), {
        enabled: false,
        overrideBackground: false
    });
});

test('scene inspector isolates procedural sky controls and retains other sections', async () => {
    const { createSceneInspectorController } = await loadEsmModuleFromRepo(
        'engine/editor/inspector/SceneInspectorController.js'
    );
    class ColorStub {
        getHexString() { return 'ffffff'; }
    }
    const sections = new Map();
    const windowRef = { inspectorSectionState: {} };
    let skyEnabled = false;
    const controller = createSceneInspectorController({
        windowRef,
        THREE: { Color: ColorStub },
        getEngine: () => ({
            gravity: -9.8, ambientColor: 0xffffff, ambientIntensity: 0.5,
            sceneSky: { enabled: skyEnabled, overrideBackground: false }
        }),
        createInspectorSection(title, content, key) {
            sections.set(key, { title, content });
            return content;
        }
    });

    controller.buildSceneInspectorContent();

    assert.deepEqual([...sections.keys()], ['sceneGeneral', 'sceneViewBackground', 'sceneSky', 'scenePostProcess']);
    assert.equal(sections.get('sceneSky').title, 'Sky');
    const sky = sections.get('sceneSky').content;
    const general = sections.get('sceneGeneral').content;
    const background = sections.get('sceneViewBackground').content;
    for (const id of [
        'scene-sky-enabled', 'scene-sky-override-background',
        'scene-atmosphere-time', 'scene-atmosphere-horizon-height',
        'scene-atmosphere-azimuth', 'scene-atmosphere-turbidity',
        'scene-atmosphere-sky-colors',
        'scene-atmosphere-sun-enabled', 'scene-atmosphere-moon-enabled',
        'scene-atmosphere-stars-enabled', 'scene-clouds-enabled'
    ]) {
        assert.equal((sky.match(new RegExp(`id="${id}"`, 'g')) || []).length, 1, id);
        assert.doesNotMatch(general, new RegExp(`id="${id}"`));
        assert.doesNotMatch(background, new RegExp(`id="${id}"`));
    }
    for (const id of [
        'scene-appearance-profile-select', 'scene-gravity',
        'scene-ambient-mode', 'scene-ambient-color', 'scene-ambient-sky-color', 'scene-ambient-ground-color',
        'scene-ambient-tilt-x', 'scene-ambient-tilt-z',
        'scene-atmosphere-intensity',
        'scene-atmosphere-directional-light', 'scene-lighting-enabled', 'scene-mist-enabled'
    ]) {
        assert.match(general, new RegExp(`id="${id}"`));
        assert.doesNotMatch(sky, new RegExp(`id="${id}"`));
    }
    assert.doesNotMatch(general, /Ambient Method:|id="scene-lighting-method"/);
    assert.match(general, /id="scene-default-lighting-options" style="display: block;/);
    assert.match(general, /id="scene-atmospheric-lighting-options"[^>]*style="display: none;/);
    for (const id of ['scene-bg-mode', 'scene-bg-solid-color', 'scene-bg-panorama-path']) {
        assert.match(background, new RegExp(`id="${id}"`));
        assert.doesNotMatch(sky, new RegExp(`id="${id}"`));
    }
    assert.match(sky, /id="scene-sky-enabled"\s*>/);
    assert.match(sky, /<fieldset id="scene-sky-controls"[^>]*disabled>/);
    assert.doesNotMatch(background, /<option value="atmospheric"/);
    const disclosures = [...sky.matchAll(/<details class="scene-sky-disclosure" data-sky-section="([^"]+)"([^>]*)>([\s\S]*?)<\/details>/g)];
    assert.deepEqual(disclosures.map((match) => match[1]), [
        'sceneSkyBackground', 'sceneSkyAtmosphere', 'sceneSkySun',
        'sceneSkyMoon', 'sceneSkyStars', 'sceneSkyClouds'
    ]);
    assert.ok(disclosures.every((match) => !match[2].includes('open')));
    for (const [key, id] of [
        ['sceneSkyBackground', 'scene-sky-override-background'],
        ['sceneSkyAtmosphere', 'scene-atmosphere-time'],
        ['sceneSkySun', 'scene-atmosphere-sun-enabled'],
        ['sceneSkyMoon', 'scene-atmosphere-moon-enabled'],
        ['sceneSkyStars', 'scene-atmosphere-stars-enabled'],
        ['sceneSkyClouds', 'scene-clouds-enabled']
    ]) {
        assert.match(disclosures.find((match) => match[1] === key)[3], new RegExp(`id="${id}"`));
    }

    windowRef.inspectorSectionState.sceneSkySun = true;
    skyEnabled = true;
    controller.buildSceneInspectorContent();
    assert.match(sections.get('sceneSky').content, /data-sky-section="sceneSkySun" open>/);
    assert.match(sections.get('sceneGeneral').content, /id="scene-default-lighting-options" style="display: none;/);
    assert.match(sections.get('sceneGeneral').content, /id="scene-atmospheric-lighting-options"[^>]*style="display: block;/);
});

test('Sky inspector section starts collapsed and keeps user expansion', async () => {
    const { createInspectorShellController } = await loadEsmModuleFromRepo(
        'engine/editor/inspector/InspectorShellController.js'
    );
    const windowRef = {};
    const shell = createInspectorShellController({ windowRef, storage: null });
    assert.equal(windowRef.inspectorSectionState.sceneSky, false);
    assert.match(shell.createInspectorSection('Sky', 'content', 'sceneSky'), /aria-expanded="false"/);
    windowRef.inspectorSectionState.sceneSky = true;
    assert.match(shell.createInspectorSection('Sky', 'content', 'sceneSky'), /aria-expanded="true"/);
});

test('scene cloud settings normalize unsafe values and preserve supported colors', async () => {
    const cloudModule = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/core/SceneCloudLayer.js')).href);
    const settings = cloudModule.normalizeSceneCloudSettings({
        enabled: true,
        coverage: 9,
        opacity: -2,
        color: '#abcdef',
        shadowColor: '0x102030',
        colorProfile: 'Atmospheric',
        atmosphericSunriseColor: '#fedcba',
        atmosphericNightColor: '#102244',
        atmosphericSunsetShadowColor: '#123456',
        atmosphericDayShadowColor: '#654321',
        noiseMode: '3D',
        evolutionSpeed: 99,
        scale: 0,
        horizonFade: 3,
        detail: Number.NaN
    });

    assert.equal(settings.enabled, true);
    assert.equal(settings.coverage, 1);
    assert.equal(settings.opacity, 0);
    assert.equal(settings.color, 0xabcdef);
    assert.equal(settings.shadowColor, 0x102030);
    assert.equal(settings.colorProfile, 'atmospheric');
    assert.equal(settings.atmosphericSunriseColor, 0xfedcba);
    assert.equal(settings.atmosphericNightColor, 0x102244);
    assert.equal(settings.atmosphericSunsetShadowColor, 0x123456);
    assert.equal(settings.atmosphericDayShadowColor, 0x654321);
    assert.equal(settings.noiseMode, '3d');
    assert.equal(settings.evolutionSpeed, 10);
    assert.equal(settings.scale, 1);
    assert.equal(settings.horizonFade, 0.5);
    assert.equal(settings.detail, cloudModule.DEFAULT_SCENE_CLOUD_SETTINGS.detail);
});

test('procedural scene clouds reuse one mesh, update uniforms, and dispose when disabled', async () => {
    const [THREE, cloudModule] = await Promise.all([
        import(pathToFileURL(path.join(REPO_ROOT, 'engine/Core.js')).href),
        import(pathToFileURL(path.join(REPO_ROOT, 'engine/core/SceneCloudLayer.js')).href)
    ]);
    const scene = new THREE.Scene();
    const layer = new cloudModule.SceneCloudLayer(THREE, { getElapsedTime: () => 12.5 });

    const firstMesh = layer.apply(scene, {
        enabled: true,
        coverage: 0.25,
        windDirection: 90,
        windSpeed: 7,
        height: 300
    });
    const secondMesh = layer.apply(scene, {
        enabled: true,
        coverage: 0.75,
        windDirection: 180,
        windSpeed: 2,
        height: 450,
        color: '#f0f4ff',
        shadowColor: '#243040',
        noiseMode: '3d',
        evolutionSpeed: 0.15
    });

    assert.equal(firstMesh, secondMesh);
    assert.equal(scene.children.filter((child) => child.userData._sceneCloudLayer).length, 1);
    assert.equal(secondMesh.userData.isHelper, undefined);
    assert.equal(secondMesh.userData._sceneSystemVisual, true);
    assert.equal(secondMesh.material.uniforms.uCoverage.value, 0.75);
    assert.equal(secondMesh.material.uniforms.uHeight.value, 450);
    assert.equal(secondMesh.material.uniforms.uCloudColor.value.getHex(), 0xf0f4ff);
    assert.equal(secondMesh.material.uniforms.uShadowColor.value.getHex(), 0x243040);
    assert.equal(secondMesh.material.uniforms.uNoiseMode.value, 1);
    assert.equal(secondMesh.material.uniforms.uEvolutionSpeed.value, 0.15);
    assert.ok(Math.abs(secondMesh.material.uniforms.uWindDirection.value.x + 1) < 1e-6);
    const cameraParent = new THREE.Group();
    cameraParent.position.set(10, 20, 30);
    const runtimeCamera = new THREE.PerspectiveCamera();
    runtimeCamera.position.set(1, 2, 3);
    cameraParent.add(runtimeCamera);
    scene.add(cameraParent);
    scene.updateMatrixWorld(true);
    secondMesh.onBeforeRender(null, scene, runtimeCamera);
    assert.equal(secondMesh.material.uniforms.uTime.value, 12.5);
    assert.deepEqual(secondMesh.position.toArray(), [11, 22, 33]);
    assert.equal(secondMesh.layers.mask, 0xffffffff | 0);

    const atmosphericMesh = layer.apply(scene, {
        enabled: true,
        colorProfile: 'atmospheric',
        opacity: 0.95
    }, {
        color: [0.12, 0.24, 0.36],
        shadowColor: [0.03, 0.06, 0.09],
        opacity: 0.28
    });
    assert.equal(atmosphericMesh, secondMesh);
    assert.equal(atmosphericMesh.material.uniforms.uOpacity.value, 0.28);
    assert.equal(atmosphericMesh.material.uniforms.uCloudColor.value.r, 0.12);
    assert.equal(atmosphericMesh.material.uniforms.uShadowColor.value.b, 0.09);

    layer.apply(scene, { enabled: false });
    assert.equal(layer.mesh, null);
    assert.equal(scene.children.filter((child) => child.userData._sceneCloudLayer).length, 0);
});

test('scene clouds are exposed in the inspector, retained in play, and serialized by the engine', async () => {
    const [inspectorSource, engineSource, cloudSource] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/inspector/SceneInspectorController.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/SceneCloudLayer.js'), 'utf8')
    ]);

    assert.match(inspectorSource, /createInspectorSection\('Sky', skyContent, 'sceneSky'\)/);
    assert.match(inspectorSource, /engine\.setSceneCloudSettings\(patch\)/);
    assert.match(inspectorSource, /scene-clouds-coverage/);
    assert.match(inspectorSource, /scene-clouds-wind-speed/);
    assert.match(inspectorSource, /scene-clouds-noise-mode/);
    assert.match(inspectorSource, /scene-clouds-evolution-speed/);
    assert.match(inspectorSource, /scene-clouds-color-profile/);
    assert.doesNotMatch(inspectorSource, /scene-clouds-atmospheric-profile-note/);
    assert.match(inspectorSource, /scene-clouds-atmospheric-sunrise-color/);
    assert.match(inspectorSource, /scene-clouds-atmospheric-sunset-color/);
    assert.match(inspectorSource, /scene-clouds-atmospheric-day-color/);
    assert.match(inspectorSource, /scene-clouds-atmospheric-night-color/);
    assert.match(inspectorSource, /scene-clouds-atmospheric-sunrise-shadow-color/);
    assert.match(inspectorSource, /scene-clouds-atmospheric-sunset-shadow-color/);
    assert.match(inspectorSource, /scene-clouds-atmospheric-day-shadow-color/);
    assert.match(inspectorSource, /scene-clouds-atmospheric-night-shadow-color/);
    assert.match(engineSource, /sceneClouds: this\.sceneClouds \? \{ \.\.\.this\.sceneClouds \}/);
    assert.match(engineSource, /if \(json\.sceneClouds\) this\.setSceneCloudSettings\(json\.sceneClouds\)/);
    assert.match(engineSource, /enabled: this\.sceneSky\?\.enabled === true && this\.sceneClouds\.enabled/);
    assert.match(engineSource, /node\.userData\._sceneSystemVisual === true/);
    assert.doesNotMatch(cloudSource, /mesh\.userData\.isHelper\s*=/);
    assert.match(cloudSource, /float innerDetail = uNoiseMode/);
    assert.match(cloudSource, /vec3 color = mix\(uShadowColor, uCloudColor, lightMix\)/);
    assert.match(cloudSource, /float cloudNoise3D\(vec3 p\)/);
    assert.match(cloudSource, /cloudFbm3D\(vec3\(noisePosition, evolution\)\)/);
    assert.match(cloudSource, /camera\.getWorldPosition\(this\._cameraWorldPosition\)/);
});
