const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

async function fixture(orthographic = false) {
    const root = path.resolve(__dirname, '..');
    const url = (p) => pathToFileURL(path.join(root, p)).href;
    const THREE = await import(url('engine/Core.js'));
    const source = (await fs.readFile(path.join(root, 'engine/core/DirectionalShadowOptimizer.js'), 'utf8'))
        .replace("'three'", `'${url('engine/Core.js')}'`)
        .replace("'./DirectionalShadowCasterState.js'", `'${url('engine/core/DirectionalShadowCasterState.js')}'`)
        .replace("'./DirectionalShadowCascades.js'", `'${url('engine/core/DirectionalShadowCascades.js')}'`);
    const { DirectionalShadowOptimizer } = await import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);
    const scene = new THREE.Scene();
    const rig = new THREE.Group();
    rig.rotation.x = -Math.PI / 4;
    const sun = new THREE.DirectionalLight();
    rig.add(sun, sun.target);
    scene.add(rig);
    const light = {
        uuid: 'sun', type: 'DirectionalLight', mesh: rig, sunComponent: sun,
        enabled: true, castShadow: true, useCSM: true, shadowCascades: 3,
        shadowDistance: 150, shadowResolution: 2048, shadowMapType: 'pcf',
        shadowRadius: 1, shadowBias: 0.0001, shadowNormalBias: 0.02,
        shadowCascadeBlend: 0.1, shadowCasterMargin: 50
    };
    const camera = orthographic ? new THREE.OrthographicCamera(-12, 12, 8, -8, 0.1, 500)
        : new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 500);
    camera.position.set(1000, 8, 12);
    camera.lookAt(1000, 0, -40);
    camera.updateMatrixWorld(true);
    const engine = { scene, gameObjects: [light], renderer: { shadowMap: {}, capabilities: { maxTextureSize: 4096 } } };
    const optimizer = new DirectionalShadowOptimizer(engine);
    return { THREE, scene, camera, light, optimizer, engine };
}

function consumed(light) {
    for (const cascade of light._csmLights) {
        cascade.shadow.map ||= { dispose() {} };
        cascade.shadow.needsUpdate = false;
    }
}

test('CSM maps cover their camera slices and the entire outgoing blend band away from the origin', async () => {
    for (const orthographic of [false, true]) {
        const { THREE, camera, light, optimizer, scene } = await fixture(orthographic);
        const receiver = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshStandardMaterial());
        scene.add(receiver);
        for (const count of [1, 2, 3, 4]) {
            light.shadowCascades = count;
            optimizer.update(camera);
            const data = light.sunComponent.userData._csmData;
            assert.equal(data.cascadeCount, count);
            assert.equal(light.sunComponent.castShadow, false);
            assert.equal(receiver.material.defines.CSM_CASCADES, count);
            for (let i = 0; i < count; i++) {
                const start = i ? data.cascadeRanges[i].x - (data.cascadeRanges[i - 1].y - data.cascadeRanges[i - 1].x) * data.cascadeBlend : camera.near;
                const corners = optimizer._populateFrustumCorners(camera, start, data.cascadeRanges[i].y);
                for (const corner of corners) {
                    const projected = corner.clone().applyMatrix4(light._csmLights[i].shadow.matrix);
                    for (const axis of ['x', 'y', 'z']) assert.ok(projected[axis] >= 0 && projected[axis] <= 1, `${orthographic}/${count}/${i}/${axis}=${projected[axis]}`);
                }
            }
        }
    }
});

test('CSM reuses static maps, preserves pending renders, and invalidates moved, hidden, and removed casters', async () => {
    const { THREE, scene, camera, light, optimizer } = await fixture();
    const caster = new THREE.Mesh(new THREE.BoxGeometry(2, 4, 2), new THREE.MeshStandardMaterial());
    caster.position.set(1000, 2, 0);
    caster.castShadow = true;
    scene.add(caster);
    optimizer.update(camera);
    assert.ok(light._csmLights.every((l) => l.shadow.needsUpdate));
    consumed(light);
    optimizer.update(camera);
    assert.ok(light._csmLights.every((l) => !l.shadow.needsUpdate));
    caster.position.x += 2;
    optimizer.update(camera);
    assert.ok(light._csmLights.some((l) => l.shadow.needsUpdate));
    optimizer.update(camera);
    assert.ok(light._csmLights.some((l) => l.shadow.needsUpdate), 'pending map cannot be marked clean before rendering');
    consumed(light);
    caster.visible = false;
    optimizer.update(camera);
    assert.ok(light._csmLights.some((l) => l.shadow.needsUpdate));
    consumed(light);
    caster.visible = true;
    optimizer.update(camera);
    consumed(light);
    caster.removeFromParent();
    optimizer.update(camera);
    assert.ok(light._csmLights.some((l) => l.shadow.needsUpdate));
    consumed(light);
    light.mesh.rotation.y += 0.1;
    optimizer.update(camera);
    assert.ok(light._csmLights.every((l) => l.shadow.needsUpdate));
});

test('CSM cache invalidates when a material group stops or starts casting shadows', async () => {
    const { THREE, scene, camera, light, optimizer } = await fixture();
    const geometry = new THREE.BoxGeometry(2, 4, 2);
    geometry.clearGroups();
    geometry.addGroup(0, 18, 0);
    geometry.addGroup(18, 18, 1);
    const body = new THREE.MeshStandardMaterial();
    const eyes = new THREE.MeshStandardMaterial();
    const caster = new THREE.Mesh(geometry, [body, eyes]);
    caster.position.set(1000, 2, 0);
    caster.castShadow = true;
    scene.add(caster);
    optimizer.update(camera);
    consumed(light);
    optimizer.update(camera);
    assert.ok(light._csmLights.every((l) => !l.shadow.needsUpdate));
    body.userData.materialCastShadow = false;
    optimizer.update(camera);
    assert.ok(light._csmLights.some((l) => l.shadow.needsUpdate));
    consumed(light);
    optimizer.update(camera);
    assert.ok(light._csmLights.every((l) => !l.shadow.needsUpdate));
    body.userData.materialCastShadow = true;
    optimizer.update(camera);
    assert.ok(light._csmLights.some((l) => l.shadow.needsUpdate));
});

test('stable CSM keeps the same projection for sub-texel camera movement and a fixed extent when rotating', async () => {
    const { camera, light, optimizer } = await fixture();
    optimizer.update(camera);
    const matrices = light._csmLights.map((l) => l.shadow.matrix.clone());
    const widths = light._csmLights.map((l) => l.shadow.camera.right - l.shadow.camera.left);
    consumed(light);
    camera.position.x += 0.000001;
    optimizer.update(camera);
    for (let i = 0; i < matrices.length; i++) assert.deepEqual(light._csmLights[i].shadow.matrix.elements, matrices[i].elements);
    assert.ok(light._csmLights.every((l) => !l.shadow.needsUpdate));
    camera.rotation.y += 0.3;
    optimizer.update(camera);
    assert.deepEqual(light._csmLights.map((l) => l.shadow.camera.right - l.shadow.camera.left), widths);
});

test('CSM changes map budgets and releases resources when switching to a single map or another sun', async () => {
    const { camera, light, optimizer, engine } = await fixture();
    optimizer.update(camera);
    assert.deepEqual(light._csmLights.map((l) => l.shadow.mapSize.x), [2048, 1024, 512]);
    const old = [...light._csmLights];
    let disposed = 0;
    for (const l of old) l.shadow.map = { dispose() { disposed++; } };
    light.shadowCascadeResolutionScale = 1;
    optimizer.update(camera);
    assert.deepEqual(light._csmLights.map((l) => l.shadow.mapSize.x), [2048, 2048, 2048]);
    assert.equal(disposed, 2);
    light.useCSM = false;
    optimizer.update(camera);
    assert.equal(light._csmLights.length, 0);
    assert.ok(old.every((l) => !l.parent && !l.target.parent));
    assert.equal(light.sunComponent.castShadow, true);
    assert.equal(light.sunComponent.userData._csmData, undefined);
    light.useCSM = true;
    optimizer.update(camera);
    engine.gameObjects = [];
    optimizer.update(camera);
    assert.equal(light._csmLights.length, 0);
});

test('animated depth graphs update only overlapping cascades while color animation keeps static maps', async () => {
    const { THREE, scene, camera, light, optimizer } = await fixture();
    const caster = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial());
    caster.castShadow = true;
    caster.position.set(1000, 0, 5);
    scene.add(caster);
    const time = { name: 'time', shaderGraphSource: 'time' };
    caster.material.userData._shaderGraphGpuProgram = { uniforms: [time], expressions: { baseColor: { uniforms: [time] } } };
    optimizer.update(camera);
    consumed(light);
    optimizer.update(camera);
    assert.ok(light._csmLights.every((l) => !l.shadow.needsUpdate), 'color animation does not change depth');
    caster.material.userData._shaderGraphGpuProgram.vertexOffset = { uniforms: [time] };
    optimizer.update(camera);
    const overlapping = light._csmLights.map((l) => l.shadow.getFrustum().intersectsSphere(optimizer._getWorldSphere(caster)));
    assert.ok(overlapping.some(Boolean));
    assert.deepEqual(light._csmLights.map((l) => l.shadow.needsUpdate), overlapping);
});

test('CSM accepts 8192 and exact custom sizes up to 16384 while scaling to the GPU limit', async () => {
    const { camera, light, optimizer, engine } = await fixture();
    engine.renderer.capabilities.maxTextureSize = 32768;
    for (const [resolution, sizes] of [
        [8192, [8192, 4096, 2048]],
        [6144, [6144, 3072, 1536]],
        [16384, [16384, 8192, 4096]],
        [32768, [16384, 8192, 4096]]
    ]) {
        light.shadowResolution = resolution;
        optimizer.update(camera);
        assert.deepEqual(light._csmLights.map((l) => l.shadow.mapSize.x), sizes);
    }
    engine.renderer.capabilities.maxTextureSize = 4096;
    optimizer.update(camera);
    assert.deepEqual(light._csmLights.map((l) => l.shadow.mapSize.x), [4096, 2048, 1024]);
});

test('directional resolution dropdown exposes 8192 and Custom with a clamped manual field', async () => {
    const { buildDirectionalShadowResolutionInspector, bindDirectionalShadowInspector } = await loadEsmModuleFromRepo('engine/editor/inspector/DirectionalShadowInspector.js');
    const obj = { type: 'DirectionalLight', shadowResolution: 2048, shadowCascades: 3 };
    let selections;
    const ui = {
        row: (label, content) => content,
        select: (name, values, selected) => { selections = { values, selected }; return name; },
        input: (name, value, type, attrs) => `${name} ${value} ${attrs}`
    };
    assert.match(buildDirectionalShadowResolutionInspector(obj, ui), /max="16384"/);
    assert.ok(selections.values.some((v) => v.value === '8192'));
    assert.ok(selections.values.some((v) => v.value === 'custom'));
    const inputs = new Map();
    const documentRef = { getElementById(name) { if (!inputs.has(name)) inputs.set(name, { style: {}, addEventListener(type, handler) { this[type] = handler; } }); return inputs.get(name); } };
    bindDirectionalShadowInspector(obj, { documentRef, markSceneDirty() {} });
    inputs.get('inspector-light-shadow-res').change({ target: { value: 'custom' } });
    assert.equal(inputs.get('inspector-light-shadow-custom-row').style.display, 'block');
    assert.equal(obj.shadowResolution, 2048);
    inputs.get('inspector-light-shadow-custom-res').change({ target: { value: '6144' } });
    assert.equal(obj.shadowResolution, 6144);
    assert.equal(inputs.get('inspector-directional-resolutions').textContent, 'Maps: 6144 / 3072 / 1536');
    buildDirectionalShadowResolutionInspector(obj, ui);
    assert.equal(selections.selected, 'custom');
    const high = { value: '99999' };
    inputs.get('inspector-light-shadow-custom-res').change({ target: high });
    assert.equal(obj.shadowResolution, 16384);
    assert.equal(high.value, '16384');
    inputs.get('inspector-light-shadow-custom-res').change({ target: { value: '' } });
    assert.equal(obj.shadowResolution, 16384);
    inputs.get('inspector-light-shadow-res').change({ target: { value: '8192' } });
    assert.equal(obj.shadowResolution, 8192);
    assert.equal(inputs.get('inspector-light-shadow-custom-row').style.display, 'none');
});

test('single-map cache also detects caster movement without scripts or physics', async () => {
    const { THREE, scene, camera, light, optimizer } = await fixture();
    light.useCSM = false;
    const caster = new THREE.Mesh(new THREE.BoxGeometry(2, 4, 2), new THREE.MeshStandardMaterial());
    caster.position.set(1000, 2, 0);
    caster.castShadow = true;
    scene.add(caster);
    optimizer.update(camera);
    light.sunComponent.shadow.map = { dispose() {} };
    light.sunComponent.shadow.needsUpdate = false;
    optimizer.update(camera);
    assert.equal(light.sunComponent.shadow.needsUpdate, false);
    caster.position.x += 0.1;
    optimizer.update(camera);
    assert.equal(light.sunComponent.shadow.needsUpdate, true);
});

test('CSM internal maps do not add lights or conventional shadow samplers to materials', async () => {
    const { scene, camera, light, optimizer } = await fixture();
    optimizer.update(camera);
    const { WebGLRenderStates } = await import(pathToFileURL(path.resolve(__dirname, '../engine/renderers/webgl/WebGLRenderStates.js')).href);
    const state = new WebGLRenderStates({ has: () => false }).get(scene);
    state.init(camera);
    for (const l of [light.sunComponent, ...light._csmLights]) {
        state.pushLight(l);
        if (l.castShadow) state.pushShadow(l);
    }
    state.setupLights();
    state.setupLightsView(camera);
    assert.equal(state.state.shadowsArray.length, 3);
    assert.equal(state.state.lights.state.directional.length, 1);
    assert.equal(state.state.lights.state.directionalShadowMap.length, 0);
    assert.equal(state.state.lights.state.csmEnabled, 1);
    assert.equal(state.state.lights.state.csmShadowNormalBias[0], 0.02);
});

test('directional shadow inspector applies controls and shows the actual map budget', async () => {
    const { buildDirectionalShadowInspector, bindDirectionalShadowInspector } = await loadEsmModuleFromRepo('engine/editor/inspector/DirectionalShadowInspector.js');
    const obj = { type: 'DirectionalLight', useCSM: true, shadowResolution: 2048, shadowCascades: 3 };
    const ui = { row: (label, content) => `${label}${content}`, input: (name) => name, select: (name) => name, checkbox: (name) => name, header: (label) => label };
    assert.match(buildDirectionalShadowInspector(obj, ui), /2048 \/ 1024 \/ 512/);
    const inputs = new Map();
    const documentRef = { getElementById(name) { if (!inputs.has(name)) inputs.set(name, { style: {}, addEventListener(type, handler) { this[type] = handler; } }); return inputs.get(name); } };
    let dirty = 0;
    bindDirectionalShadowInspector(obj, { documentRef, markSceneDirty() { dirty++; } });
    inputs.get('inspector-directional-count').change({ target: { value: '4' } });
    inputs.get('inspector-directional-scale').change({ target: { value: '1' } });
    assert.equal(obj.shadowCascades, 4);
    assert.equal(obj.shadowCascadeResolutionScale, 1);
    assert.equal(inputs.get('inspector-directional-resolutions').textContent, 'Maps: 2048 / 2048 / 2048 / 2048');
    inputs.get('inspector-directional-blend').change({ target: { value: '5' } });
    assert.equal(obj.shadowCascadeBlend, 0.3);
    inputs.get('inspector-directional-mode').change({ target: { value: 'single' } });
    assert.equal(obj.useCSM, false);
    assert.equal(inputs.get('inspector-directional-settings').style.display, 'none');
    assert.equal(dirty, 4);
});
