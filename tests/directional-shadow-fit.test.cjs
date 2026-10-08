const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');

async function loadOptimizer() {
    const root = path.resolve(__dirname, '..');
    const coreUrl = pathToFileURL(path.join(root, 'engine/Core.js')).href;
    const source = await fs.readFile(path.join(root, 'engine/core/DirectionalShadowOptimizer.js'), 'utf8');
    const moduleSource = source.replace("import * as THREE from 'three';", `import * as THREE from '${coreUrl}';`);
    const optimizer = await import(`data:text/javascript;charset=utf-8,${encodeURIComponent(moduleSource)}`);
    const THREE = await import(coreUrl);
    return { THREE, DirectionalShadowOptimizer: optimizer.DirectionalShadowOptimizer };
}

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
