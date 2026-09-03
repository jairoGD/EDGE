const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('GPU instancer streams one Rapier trimesh collider for a nearby collision cell', async () => {
    const threeUrl = pathToFileURL(path.join(REPO_ROOT, 'engine/Runtime.js')).href;
    const rapierUrl = pathToFileURL(path.join(REPO_ROOT, 'engine/libs/rapier.js')).href;
    const source = fs.readFileSync(path.join(REPO_ROOT, 'engine/core/GPUInstancer.js'), 'utf8').replace(
        "import * as THREE from 'three';",
        `import * as THREE from '${threeUrl}';`
    );
    const [{ default: RAPIER }, THREE, instancerModule] = await Promise.all([
        import(rapierUrl),
        import(threeUrl),
        import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`)
    ]);
    await RAPIER.init();
    const previousRapier = globalThis.RAPIER;
    globalThis.RAPIER = RAPIER;

    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    try {
        const owner = { uuid: 'surface', type: 'GameObject', enabled: true, mesh: new THREE.Group() };
        const model = new THREE.Group();
        const trunk = new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), new THREE.MeshBasicMaterial());
        trunk.name = 'Trunk';
        model.add(trunk);
        const layer = instancerModule.createGPUInstanceLayer({
            modelPath: 'models/tree.model',
            mode: 'manual',
            manualInstances: [{
                id: 'tree-1', position: [0, 0, 0], quaternion: [0, 0, 0, 1], scale: [1, 1, 1]
            }],
            collision: { enabled: true, meshNames: [trunk.uuid], maxDistance: 10 }
        });
        const instancer = new instancerModule.GPUInstancer(owner, { layers: [layer] });
        owner.gpuInstancer = instancer;
        const camera = new THREE.PerspectiveCamera();
        camera.position.set(0, 0, -2);
        instancer.engine = {
            physicsWorld: world,
            camera,
            gameObjects: [],
            _preloadModelAssetForRuntime: async () => model,
            deferRigidBodyRemoval: () => false
        };

        await instancer.rebuild();
        let colliderCount = 0;
        world.forEachCollider(() => { colliderCount += 1; });
        assert.equal(instancer._runtimeCells.length, 1);
        assert.equal(instancer._runtimeCells[0].collisionActive, true);
        assert.equal(colliderCount, 1);

        world.step();
        const ray = new RAPIER.Ray({ x: 0, y: 0, z: -3 }, { x: 0, y: 0, z: 1 });
        assert.ok(world.castRay(ray, 10, true));
        instancer.dispose();
    } finally {
        globalThis.RAPIER = previousRapier;
        world.free();
    }
});
