const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');

async function loadOptimizer() {
    const root = path.resolve(__dirname, '..');
    const coreUrl = pathToFileURL(path.join(root, 'engine/Core.js')).href;
    const source = await fs.readFile(path.join(root, 'engine/core/DirectionalShadowOptimizer.js'), 'utf8');
    const cascadesUrl = pathToFileURL(path.join(root, 'engine/core/DirectionalShadowCascades.js')).href;
    const moduleSource = source.replace("import * as THREE from 'three';", `import * as THREE from '${coreUrl}';`)
        .replace("'./DirectionalShadowCasterState.js'", `'${pathToFileURL(path.join(root, 'engine/core/DirectionalShadowCasterState.js')).href}'`)
        .replace("'./DirectionalShadowCascades.js'", `'${cascadesUrl}'`);
    const optimizer = await import(`data:text/javascript;charset=utf-8,${encodeURIComponent(moduleSource)}`);
    const THREE = await import(coreUrl);
    return { THREE, DirectionalShadowOptimizer: optimizer.DirectionalShadowOptimizer };
}

test('primary directional light selects Basic or PCF shadow maps and restores the default', async () => {
    const { THREE, DirectionalShadowOptimizer } = await loadOptimizer();
    const primary = {
        type: 'DirectionalLight',
        enabled: true,
        castShadow: true,
        shadowMapType: 'basic',
        sunComponent: new THREE.DirectionalLight()
    };
    const engine = {
        scene: new THREE.Scene(),
        gameObjects: [primary],
        renderer: { shadowMap: { type: THREE.PCFShadowMap } }
    };
    const optimizer = new DirectionalShadowOptimizer(engine);
    optimizer._syncShadowMapType(optimizer._findPrimaryDirectionalLight());
    assert.equal(engine.renderer.shadowMap.type, THREE.BasicShadowMap);

    primary.shadowMapType = 'pcf';
    optimizer._syncShadowMapType(optimizer._findPrimaryDirectionalLight());
    assert.equal(engine.renderer.shadowMap.type, THREE.PCFShadowMap);

    primary.shadowMapType = 'basic';
    optimizer._syncShadowMapType(optimizer._findPrimaryDirectionalLight());
    primary.castShadow = false;
    optimizer._syncShadowMapType(optimizer._findPrimaryDirectionalLight());
    assert.equal(engine.renderer.shadowMap.type, THREE.PCFShadowMap);
});

test('directional shadow fit uses camera-space perspective corners at their true depth', async () => {
    const { THREE, DirectionalShadowOptimizer } = await loadOptimizer();
    const optimizer = new DirectionalShadowOptimizer({ scene: new THREE.Scene(), gameObjects: [] });
    const camera = new THREE.PerspectiveCamera(90, 1, 0.1, 100);
    camera.updateMatrixWorld(true);
    const corners = optimizer._populateFrustumCorners(camera, 1, 10);
    assert.ok(Math.abs(corners[0].x + 1) < 0.001);
    assert.ok(Math.abs(corners[0].z + 1) < 0.001);
    assert.ok(Math.abs(corners[4].x + 10) < 0.001);
    assert.ok(Math.abs(corners[4].z + 10) < 0.001);
});

test('shadow frustum corners respect perspective and orthographic zoom', async () => {
    const { THREE, DirectionalShadowOptimizer } = await loadOptimizer();
    const optimizer = new DirectionalShadowOptimizer({ scene: new THREE.Scene(), gameObjects: [] });
    const perspective = new THREE.PerspectiveCamera(90, 1, 0.1, 100);
    perspective.zoom = 2;
    perspective.updateProjectionMatrix();
    perspective.updateMatrixWorld(true);
    const perspectiveCorners = optimizer._populateFrustumCorners(perspective, 1, 10);
    assert.ok(Math.abs(perspectiveCorners[4].x + 5) < 0.001);

    const orthographic = new THREE.OrthographicCamera(-10, 10, 8, -8, 0.1, 100);
    orthographic.zoom = 2;
    orthographic.updateProjectionMatrix();
    orthographic.updateMatrixWorld(true);
    const orthographicCorners = optimizer._populateFrustumCorners(orthographic, 1, 10);
    assert.ok(Math.abs(orthographicCorners[0].x + 5) < 0.001);
    assert.ok(Math.abs(orthographicCorners[4].x + 5) < 0.001);
    assert.ok(Math.abs(orthographicCorners[0].y - 4) < 0.001);
    assert.ok(Math.abs(orthographicCorners[4].z + 10) < 0.001);
});

test('large terrain does not spread the directional shadow map over its full bounds', async () => {
    const { THREE, DirectionalShadowOptimizer } = await loadOptimizer();
    const scene = new THREE.Scene();
    const terrain = new THREE.Mesh(new THREE.BoxGeometry(1000, 1, 1000), new THREE.MeshBasicMaterial());
    terrain.receiveShadow = true;
    terrain.castShadow = true;
    scene.add(terrain);
    scene.updateMatrixWorld(true);
    const optimizer = new DirectionalShadowOptimizer({ scene, gameObjects: [] });
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
    camera.position.set(0, 5, 20);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld(true);
    const lightObject = new THREE.Object3D();
    lightObject.updateMatrixWorld(true);
    const light = { mesh: lightObject, sunComponent: { shadow: { mapSize: { x: 2048 } } } };
    const focus = { center: new THREE.Vector3(), receiverRadius: 20, casterRadius: 30, frustumFar: 20 };
    const fit = optimizer._computeFocusedShadowBounds(light, camera, 30, focus);
    assert.ok(fit);
    assert.ok(fit.right - fit.left < 100, `shadow width was ${fit.right - fit.left}`);
    assert.ok(fit.top - fit.bottom < 100, `shadow height was ${fit.top - fit.bottom}`);
});

test('focused directional shadow follows a gameplay camera far from the world origin', async () => {
    const { THREE, DirectionalShadowOptimizer } = await loadOptimizer();
    const scene = new THREE.Scene();
    const ground = new THREE.Mesh(new THREE.BoxGeometry(30, 1, 30), new THREE.MeshStandardMaterial());
    ground.position.set(1000, -0.5, 0);
    ground.receiveShadow = true;
    scene.add(ground);
    const caster = new THREE.Mesh(new THREE.BoxGeometry(2, 4, 2), new THREE.MeshStandardMaterial());
    caster.position.set(1000, 2, 0);
    caster.castShadow = true;
    scene.add(caster);
    const rig = new THREE.Group();
    rig.rotation.set(-Math.PI / 4, Math.PI / 4, 0);
    const sun = new THREE.DirectionalLight(0xffffff, 1);
    sun.castShadow = true;
    sun.target.position.set(0, -1, 0);
    rig.add(sun, sun.target);
    scene.add(rig);
    const playerAtOrigin = { mesh: new THREE.Group(), tags: ['player'], physicsType: 'CHARACTER' };
    scene.add(playerAtOrigin.mesh);
    scene.updateMatrixWorld(true);
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
    camera.position.set(1000, 8, 12);
    camera.lookAt(1000, 0, 0);
    camera.updateMatrixWorld(true);
    const farReceiver = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshStandardMaterial());
    farReceiver.position.copy(camera.position).add(camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(55));
    farReceiver.receiveShadow = true;
    scene.add(farReceiver);
    const light = {
        uuid: 'sun', type: 'DirectionalLight', mesh: rig, sunComponent: sun,
        castShadow: true, enabled: true, shadowDistance: 60,
        shadowResolution: 2048, shadowStaticCache: true, shadowCasterCulling: true
    };
    const engine = { scene, gameObjects: [light, playerAtOrigin], renderer: { shadowMap: {} } };
    const optimizer = new DirectionalShadowOptimizer(engine);
    const previousCamera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
    previousCamera.position.set(0, 8, 12);
    previousCamera.lookAt(0, 0, 0);
    optimizer.update(previousCamera);
    optimizer.update(camera);
    sun.updateMatrixWorld(true);
    assert.ok(Math.abs(sun.getWorldPosition(new THREE.Vector3()).x - 1000) < 150);
    assert.equal(ground.receiveShadow, true);
    assert.equal(farReceiver.receiveShadow, true);
    assert.equal(caster.castShadow, true);
    sun.shadow.updateMatrices(sun);
    const projected = new THREE.Vector3(1000, 0, 0).applyMatrix4(sun.shadow.matrix);
    assert.ok(projected.x > 0 && projected.x < 1, `shadow map x=${projected.x}`);
    assert.ok(projected.y > 0 && projected.y < 1, `shadow map y=${projected.y}`);
    assert.ok(projected.z > 0 && projected.z < 1, `shadow map z=${projected.z}`);
    const farProjected = farReceiver.position.clone().applyMatrix4(sun.shadow.matrix);
    assert.ok(farProjected.x > 0 && farProjected.x < 1, `far receiver shadow x=${farProjected.x}`);
    assert.ok(farProjected.y > 0 && farProjected.y < 1, `far receiver shadow y=${farProjected.y}`);
    assert.ok(farProjected.z > 0 && farProjected.z < 1, `far receiver shadow z=${farProjected.z}`);
});

test('a player left at the origin cannot pull the active camera shadow focus away', async () => {
    const { THREE, DirectionalShadowOptimizer } = await loadOptimizer();
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1000);
    camera.position.set(1000, 8, 12);
    camera.lookAt(1000, 0, 0);
    camera.updateMatrixWorld(true);
    const player = { mesh: new THREE.Group(), tags: ['player'], physicsType: 'CHARACTER' };
    scene.add(player.mesh);
    const optimizer = new DirectionalShadowOptimizer({ scene, gameObjects: [player] });
    const focus = optimizer._computeShadowFocus(camera, 60);
    assert.ok(Math.abs(focus.center.x - 1000) < 30, `focus x=${focus.center.x}`);

    player.mesh.position.set(1010, 0, 0);
    const nearbyPlayerFocus = optimizer._computeShadowFocus(camera, 60);
    assert.ok(nearbyPlayerFocus.center.distanceTo(focus.center) < 0.000001);
});
