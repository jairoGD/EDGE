const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

async function loadLogicAPIForTimeOfDayTest() {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/api/LogicAPI.js'), 'utf8');
    const sourceWithoutImports = source.replace(/^import[\s\S]*?;\s*/gm, '');
    const moduleSource = `
        class FakeVector3 {}
        class FakeQuaternion {}
        const THREE = { Vector3: FakeVector3, Quaternion: FakeQuaternion };
        class ObjectAPI { constructor() {} }
        class AudioAPI { constructor() {} }
        class CameraAPI { constructor() {} }
        class SystemAPI { constructor() {} }
        class CharacterAPI { constructor() {} }
        class InputNodeExecutionService { constructor() {} }
        class GuiAPI { constructor() {} }
        const GUI_API_METHODS = [];
        function installPythonKeywordArgumentSupport() {}
        ${sourceWithoutImports}
    `;
    return import(`data:text/javascript;base64,${Buffer.from(moduleSource).toString('base64')}`);
}

test('logic.TimeOfDay reads and updates the atmospheric clock directly', async () => {
    const { LogicAPI } = await loadLogicAPIForTimeOfDayTest();
    const appliedPatches = [];
    const engine = {
        input: {},
        sceneLighting: { method: 'atmospheric', timeOfDay: 12 },
        setSceneLightingSettings(patch) {
            appliedPatches.push({ ...patch });
            this.sceneLighting = { ...this.sceneLighting, ...patch };
            return { ...this.sceneLighting };
        }
    };
    const logic = new LogicAPI(engine);

    assert.equal(logic.TimeOfDay, 12);
    logic.TimeOfDay = 18.5;
    assert.equal(logic.TimeOfDay, 18.5);
    assert.deepEqual(appliedPatches.at(-1), { timeOfDay: 18.5 });
    assert.equal(engine.sceneLighting.method, 'atmospheric');

    logic.TimeOfDay = 30;
    assert.equal(logic.TimeOfDay, 24);
    assert.deepEqual(appliedPatches.at(-1), { timeOfDay: 24 });

    logic.TimeOfDay = Number.NaN;
    assert.equal(appliedPatches.length, 2);
});

test('TimeOfDay is documented in JavaScript and Python stubs', async () => {
    const [javascriptStub, pythonStub, fixtureJavaScriptStub, fixturePythonStub, logicDocs, timeDocs] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'tests/fixtures/python/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'tests/fixtures/python/types/edge.pyi'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/scripting/logic-api.md'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/scripting/api-input-time-context.md'), 'utf8')
    ]);

    assert.match(javascriptStub, /TimeOfDay: number/);
    assert.match(pythonStub, /class LogicAPI\(Protocol\):[\s\S]*?TimeOfDay: float/);
    assert.match(fixtureJavaScriptStub, /TimeOfDay: number/);
    assert.match(fixturePythonStub, /class LogicAPI\(Protocol\):[\s\S]*?TimeOfDay: float/);
    assert.match(logicDocs, /logic\.TimeOfDay = 18\.5/);
    assert.match(timeDocs, /logic\.TimeOfDay = 6\.5/);
});

test('atmospheric scene lighting normalizes settings and follows a day-night path', async () => {
    const atmosphere = await import(pathToFileURL(path.join(REPO_ROOT, 'engine/core/SceneAtmosphericLighting.js')).href);
    const settings = atmosphere.normalizeSceneLightingSettings({
        method: 'ATMOSPHERIC',
        timeOfDay: 99,
        horizonHeight: 99,
        intensity: -1,
        turbidity: 100,
        rayleigh: -3,
        sunColor: '#ffaa44',
        sunriseColor: '#ffbb77',
        daySkyColor: '#5599ff',
        directionalLightUUID: '  light-uuid  ',
        moonTexturePath: 'textures\\moon.png',
        starsEnabled: false,
        starsColor: '#ccddee',
        starsSeed: 100001,
        starsAmount: 2,
        starsBrightness: -1,
        starsSize: 12,
        starsSizeVariation: -2,
        starsDistributionVariation: 3
    });

    assert.equal(settings.method, 'atmospheric');
    assert.equal(settings.timeOfDay, 24);
    assert.equal(settings.horizonHeight, 45);
    assert.equal(settings.intensity, 0);
    assert.equal(settings.turbidity, 20);
    assert.equal(settings.rayleigh, 0);
    assert.equal(settings.sunColor, 0xffaa44);
    assert.equal(settings.sunriseColor, 0xffbb77);
    assert.equal(settings.daySkyColor, 0x5599ff);
    assert.equal(settings.directionalLightUUID, 'light-uuid');
    assert.equal(settings.moonTexturePath, 'textures/moon.png');
    assert.equal(settings.starsEnabled, false);
    assert.equal(settings.starsColor, 0xccddee);
    assert.equal(settings.starsSeed, 100000);
    assert.equal(settings.starsAmount, 1);
    assert.equal(settings.starsBrightness, 0);
    assert.equal(settings.starsSize, 3);
    assert.equal(settings.starsSizeVariation, 0);
    assert.equal(settings.starsDistributionVariation, 1);

    const noon = atmosphere.computeAtmosphericAmbient({ method: 'atmospheric', timeOfDay: 12 });
    const sunset = atmosphere.computeAtmosphericAmbient({ method: 'atmospheric', timeOfDay: 18 });
    const midnight = atmosphere.computeAtmosphericAmbient({ method: 'atmospheric', timeOfDay: 0 });
    assert.ok(noon.sunDirection.y > 0.99);
    assert.ok(midnight.sunDirection.y < -0.99);
    assert.ok(noon.color[2] > noon.color[0]);
    assert.ok(sunset.color[0] > sunset.color[2]);
    assert.ok(midnight.color[2] > midnight.color[0]);
    assert.ok(noon.intensity > sunset.intensity);
    assert.ok(sunset.intensity > midnight.intensity);
    assert.equal(noon.directionalLightFactor, 1);
    assert.equal(sunset.directionalLightFactor, 0);
    assert.equal(midnight.directionalLightFactor, 0);

    const beforeSunriseVisibility = atmosphere.computeAtmosphericCelestialVisibility({ timeOfDay: 5.9 });
    const sunriseVisibility = atmosphere.computeAtmosphericCelestialVisibility({ timeOfDay: 6 });
    const afterSunriseVisibility = atmosphere.computeAtmosphericCelestialVisibility({ timeOfDay: 6.1 });
    assert.equal(beforeSunriseVisibility.sun, 0);
    assert.ok(beforeSunriseVisibility.moon > 0 && beforeSunriseVisibility.moon < 1);
    assert.equal(sunriseVisibility.sun, 0);
    assert.equal(sunriseVisibility.moon, 0);
    assert.ok(afterSunriseVisibility.sun > 0 && afterSunriseVisibility.sun < 1);
    assert.equal(afterSunriseVisibility.moon, 0);
    const lateDayOpenHorizon = atmosphere.computeAtmosphericAmbient({ timeOfDay: 17, horizonHeight: 0 });
    const lateDayRaisedHorizon = atmosphere.computeAtmosphericAmbient({ timeOfDay: 17, horizonHeight: 20 });
    assert.ok(lateDayOpenHorizon.directionalLightFactor > 0.9);
    assert.equal(lateDayRaisedHorizon.directionalLightFactor, 0);

    const noonClouds = atmosphere.computeAtmosphericCloudAppearance({ timeOfDay: 12 });
    const sunsetClouds = atmosphere.computeAtmosphericCloudAppearance({ timeOfDay: 18 });
    const midnightClouds = atmosphere.computeAtmosphericCloudAppearance({ timeOfDay: 0 });
    assert.ok(noonClouds.opacity > sunsetClouds.opacity);
    assert.ok(sunsetClouds.opacity > midnightClouds.opacity);
    assert.ok(sunsetClouds.color[0] > sunsetClouds.color[2]);

    const customCloudPalette = {
        atmosphericSunriseColor: '#ffff00',
        atmosphericSunsetColor: '#ff0000',
        atmosphericDayColor: '#00ff00',
        atmosphericNightColor: '#0000ff',
        atmosphericSunriseShadowColor: '#ffff00',
        atmosphericSunsetShadowColor: '#00ffff',
        atmosphericDayShadowColor: '#ff00ff',
        atmosphericNightShadowColor: '#00ff00'
    };
    const customDayClouds = atmosphere.computeAtmosphericCloudAppearance({ timeOfDay: 12, tint: '#ff00ff' }, customCloudPalette);
    const customSunsetClouds = atmosphere.computeAtmosphericCloudAppearance({ timeOfDay: 18 }, customCloudPalette);
    const customNightClouds = atmosphere.computeAtmosphericCloudAppearance({ timeOfDay: 0 }, customCloudPalette);
    assert.ok(customDayClouds.color[1] > customDayClouds.color[0] && customDayClouds.color[1] > customDayClouds.color[2]);
    assert.ok(customSunsetClouds.color[0] > customSunsetClouds.color[1] && customSunsetClouds.color[0] > customSunsetClouds.color[2]);
    assert.ok(customNightClouds.color[2] > customNightClouds.color[0] && customNightClouds.color[2] > customNightClouds.color[1]);
    assert.ok(customDayClouds.shadowColor[0] > customDayClouds.shadowColor[1]);
    assert.ok(customDayClouds.shadowColor[2] > customDayClouds.shadowColor[1]);
    assert.ok(customSunsetClouds.shadowColor[1] > customSunsetClouds.shadowColor[0]);
    assert.ok(customNightClouds.shadowColor[1] > customNightClouds.shadowColor[0]);

    const stronglyTintedGreenDay = atmosphere.computeAtmosphericAmbient({
        timeOfDay: 12,
        daySkyColor: '#00ff00',
        tint: '#0000ff'
    });
    assert.ok(stronglyTintedGreenDay.color[1] > stronglyTintedGreenDay.color[2]);
});

test('atmospheric sun and moon share one camera-centered sky layer', async () => {
    const [THREE, atmosphere] = await Promise.all([
        import(pathToFileURL(path.join(REPO_ROOT, 'engine/Core.js')).href),
        import(pathToFileURL(path.join(REPO_ROOT, 'engine/core/SceneAtmosphericLighting.js')).href)
    ]);
    const scene = new THREE.Scene();
    const layer = new atmosphere.SceneCelestialLayer(THREE);
    const mesh = layer.apply(scene, {
        method: 'atmospheric',
        timeOfDay: 18,
        sunEnabled: true,
        moonEnabled: false,
        sunColor: '#ff8800',
        sunSize: 4
    });

    assert.ok(mesh);
    assert.equal(scene.children.filter((child) => child.userData._sceneCelestialLayer).length, 1);
    assert.equal(mesh.userData._sceneSystemVisual, true);
    assert.equal(mesh.material.uniforms.uSunEnabled.value, 1);
    assert.equal(mesh.material.uniforms.uMoonEnabled.value, 0);
    assert.equal(mesh.material.uniforms.uSunColor.value.getHex(), 0xff8800);
    assert.equal(mesh.material.uniforms.uSunSize.value, 4);

    layer.apply(scene, {
        method: 'atmospheric',
        timeOfDay: 0,
        horizonHeight: -5,
        moonEnabled: true,
        moonGlow: 0.8
    });
    assert.equal(mesh.material.uniforms.uMoonEnabled.value, 1);
    assert.equal(mesh.material.uniforms.uMoonGlow.value, 0.8);
    assert.equal(mesh.material.uniforms.uMoonVisibility.value, 1);
    assert.equal(mesh.material.uniforms.uSunVisibility.value, 0);
    assert.ok(Math.abs(mesh.material.uniforms.uHorizonHeight.value - Math.sin(-5 * Math.PI / 180)) < 1e-8);

    const parent = new THREE.Group();
    parent.position.set(4, 5, 6);
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(1, 2, 3);
    parent.add(camera);
    scene.add(parent);
    scene.updateMatrixWorld(true);
    mesh.onBeforeRender(null, scene, camera);
    assert.deepEqual(mesh.position.toArray(), [5, 7, 9]);

    layer.apply(scene, { method: 'default' });
    assert.equal(layer.mesh, null);
    assert.equal(scene.children.filter((child) => child.userData._sceneCelestialLayer).length, 0);
});

test('atmospheric sky reuses the Preetham settings on one camera-centered background mesh', async () => {
    const [THREE, atmosphere] = await Promise.all([
        import(pathToFileURL(path.join(REPO_ROOT, 'engine/Core.js')).href),
        import(pathToFileURL(path.join(REPO_ROOT, 'engine/core/SceneAtmosphericLighting.js')).href)
    ]);
    const scene = new THREE.Scene();
    const layer = new atmosphere.SceneAtmosphericSkyLayer(THREE);
    const mesh = layer.apply(scene, {
        method: 'atmospheric',
        timeOfDay: 18,
        turbidity: 6,
        rayleigh: 3,
        tint: '#ffeedd',
        horizonHeight: 12,
        sunriseColor: '#ffaa77',
        sunsetColor: '#ff5533',
        daySkyColor: '#66aaff',
        nightSkyColor: '#030918',
        starsEnabled: true,
        starsColor: '#abcdef',
        starsSeed: 23,
        starsAmount: 0.7,
        starsBrightness: 1.8,
        starsSize: 1.4,
        starsSizeVariation: 0.3,
        starsDistributionVariation: 0.8
    });

    assert.ok(mesh);
    assert.equal(scene.children.filter((child) => child.userData._sceneAtmosphericSkyLayer).length, 1);
    assert.equal(mesh.userData._sceneSystemVisual, true);
    assert.equal(mesh.material.uniforms.uTurbidity.value, 6);
    assert.equal(mesh.material.uniforms.uRayleigh.value, 3);
    assert.equal(mesh.material.uniforms.uTint.value.getHex(), 0xffeedd);
    assert.equal(mesh.material.uniforms.uSunriseColor.value.getHex(), 0xffaa77);
    assert.equal(mesh.material.uniforms.uSunsetColor.value.getHex(), 0xff5533);
    assert.equal(mesh.material.uniforms.uDaySkyColor.value.getHex(), 0x66aaff);
    assert.equal(mesh.material.uniforms.uNightSkyColor.value.getHex(), 0x030918);
    assert.equal(mesh.material.uniforms.uStarsEnabled.value, 1);
    assert.equal(mesh.material.uniforms.uStarsColor.value.getHex(), 0xabcdef);
    assert.equal(mesh.material.uniforms.uStarsSeed.value, 23);
    assert.equal(mesh.material.uniforms.uStarsAmount.value, 0.7);
    assert.equal(mesh.material.uniforms.uStarsBrightness.value, 1.8);
    assert.equal(mesh.material.uniforms.uStarsSize.value, 1.4);
    assert.equal(mesh.material.uniforms.uStarsSizeVariation.value, 0.3);
    assert.equal(mesh.material.uniforms.uStarsDistributionVariation.value, 0.8);
    assert.ok(Math.abs(mesh.material.uniforms.uHorizonHeight.value - Math.sin(12 * Math.PI / 180)) < 1e-8);
    assert.ok(Math.abs(mesh.material.uniforms.uSunDirection.value.y) < 1e-6);

    const parent = new THREE.Group();
    parent.position.set(7, 8, 9);
    const camera = new THREE.PerspectiveCamera();
    camera.position.set(1, 2, 3);
    parent.add(camera);
    scene.add(parent);
    scene.updateMatrixWorld(true);
    mesh.onBeforeRender(null, scene, camera);
    assert.deepEqual(mesh.position.toArray(), [8, 10, 12]);

    layer.dispose();
    assert.equal(layer.mesh, null);
});

test('scene inspector exposes atmospheric lighting and the engine serializes it', async () => {
    const [inspectorSource, engineSource, atmosphereSource, directionalLightSource, templateSource] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/inspector/SceneInspectorController.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/SceneAtmosphericLighting.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/DirectionalLight.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/templates/mainScene.scene'), 'utf8')
    ]);

    assert.doesNotMatch(inspectorSource, /id="scene-lighting-method"/);
    assert.doesNotMatch(inspectorSource, /Ambient Method:/);
    assert.match(inspectorSource, /id="scene-sky-enabled"/);
    assert.match(inspectorSource, /id="scene-sky-override-background"/);
    assert.doesNotMatch(inspectorSource, /scene-bg-atmospheric-options/);
    assert.match(inspectorSource, /scene-atmosphere-time/);
    assert.match(inspectorSource, /scene-atmosphere-sun-texture/);
    assert.match(inspectorSource, /scene-atmosphere-moon-texture/);
    assert.match(inspectorSource, /scene-atmosphere-directional-light/);
    assert.match(inspectorSource, /scene-atmosphere-horizon-height/);
    assert.match(inspectorSource, /scene-atmosphere-moon-glow/);
    assert.match(inspectorSource, /scene-atmosphere-sunrise-color/);
    assert.match(inspectorSource, /scene-atmosphere-sunset-color/);
    assert.match(inspectorSource, /scene-atmosphere-day-sky-color/);
    assert.match(inspectorSource, /scene-atmosphere-night-sky-color/);
    assert.match(inspectorSource, /scene-atmosphere-stars-enabled/);
    assert.match(inspectorSource, /scene-atmosphere-stars-color/);
    assert.match(inspectorSource, /scene-atmosphere-stars-seed/);
    assert.match(inspectorSource, /scene-atmosphere-stars-amount/);
    assert.match(inspectorSource, /scene-atmosphere-stars-brightness/);
    assert.match(inspectorSource, /scene-atmosphere-stars-size-variation/);
    assert.match(inspectorSource, /scene-atmosphere-stars-distribution-variation/);
    assert.match(inspectorSource, /scene-atmosphere-stars-options[^\n]+grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
    assert.match(inspectorSource, /id="scene-atmosphere-sky-colors" style="display:grid;grid-template-columns:repeat\(4,minmax\(0,1fr\)\)/);
    assert.match(inspectorSource, /engine\.setSceneLightingSettings\(patch\)/);
    assert.match(engineSource, /sceneLighting: this\.sceneLighting \? \{ \.\.\.this\.sceneLighting \}/);
    assert.match(engineSource, /if \(json\.sceneLighting\) this\.setSceneLightingSettings\(json\.sceneLighting\)/);
    assert.match(engineSource, /new SceneAtmosphericSkyLayer\(THREE\)/);
    assert.match(engineSource, /setAtmosphericIntensityMultiplier/);
    assert.match(directionalLightSource, /this\.sunComponent\.intensity = this\._baseIntensity \* this\._atmosphericIntensityMultiplier/);
    assert.match(directionalLightSource, /get intensity\(\) \{ return this\._baseIntensity; \}/);
    assert.match(atmosphereSource, /dot\(direction, sunDirection\) > 0\.0/);
    assert.match(atmosphereSource, /dot\(direction, moonDirection\) > 0\.0/);
    assert.match(atmosphereSource, /smoothstep\(uHorizonHeight, uHorizonHeight \+ 0\.006, direction\.y\)/);
    assert.equal([...atmosphereSource.matchAll(/source\.a \*= bodyVisibility/g)].length, 2);
    assert.match(atmosphereSource, /float halo = .*uMoonGlow/);
    assert.match(atmosphereSource, /mix\(vec3\(1\.0\), uTint, 0\.20\)/);
    assert.match(atmosphereSource, /float proceduralStars\(vec3 direction\)/);
    assert.match(atmosphereSource, /float starDistributionNoise\(vec3 cubeFace\)/);
    assert.match(atmosphereSource, /mix\(1\.0, clusteredWeight, uStarsDistributionVariation\)/);
    assert.match(atmosphereSource, /float starNight = 1\.0 - smoothstep\(-0\.18, -0\.02, effectiveSunHeight\)/);
    assert.match(atmosphereSource, /skyColor \+= uStarsColor \* stars \* uStarsBrightness/);
    assert.doesNotMatch(atmosphereSource, /> -0\.03/);
    assert.match(engineSource, /this\.sceneSky\?\.enabled === true && this\.sceneSky\.overrideBackground === true/);
    assert.match(engineSource, /sceneSky: this\.sceneSky \? \{ \.\.\.this\.sceneSky \}/);
    assert.match(engineSource, /if \(json\.sceneSky\) this\.setSceneSkySettings\(json\.sceneSky\)/);
    assert.match(templateSource, /"method": "default"/);
    assert.match(templateSource, /"sunTexturePath": ""/);
    assert.match(templateSource, /"moonTexturePath": ""/);
    assert.match(templateSource, /"starsEnabled": true/);
    assert.match(templateSource, /"starsAmount": 0\.45/);
    assert.match(templateSource, /"starsSizeVariation": 0\.65/);
    assert.match(templateSource, /"starsDistributionVariation": 0\.55/);
    assert.match(templateSource, /"directionalLightUUID": ""/);
});
