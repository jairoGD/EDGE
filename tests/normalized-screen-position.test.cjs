const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');

const repoRoot = path.resolve(__dirname, '..');

async function loadService(relativePath, prefix = '') {
    const source = await fs.readFile(path.join(repoRoot, relativePath), 'utf8');
    const withoutImports = source.replace(/^import .*?;\s*/gm, '');
    return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(prefix + withoutImports)}`);
}

function approximately(actual, expected) {
    assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} differs from ${expected}`);
}

test('normalized screen position follows the current camera projection and preserves depth', async () => {
    const THREE = await import(pathToFileURL(path.join(repoRoot, 'engine/Core.js')).href);
    globalThis.__normalizedScreenTestThree = THREE;
    const { SceneQueryService } = await loadService('engine/core/services/SceneQueryService.js', 'const THREE = globalThis.__normalizedScreenTestThree;\n');
    delete globalThis.__normalizedScreenTestThree;
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
    camera.position.set(0, 0, 0);
    camera.updateProjectionMatrix();
    const parent = new THREE.Group();
    parent.position.set(3, 1, 0);
    const object3d = new THREE.Object3D();
    parent.add(object3d);
    object3d.position.set(-3, -1, -10);
    const target = { object3d };
    let syncCount = 0;
    const service = new SceneQueryService({ camera }, {
        resolveGameObject: (reference) => reference === target ? target : null,
        getObject3D: (reference) => reference?.object3d,
        setWorldPositionVector: (_reference, worldPosition) => {
            object3d.position.copy(parent.worldToLocal(worldPosition.clone()));
            syncCount += 1;
            return true;
        }
    });

    assert.deepEqual(service.getNormalizedScreenPosition(target), { x: 0.5, y: 0.5 });
    assert.equal(service.setNormalizedScreenPosition(target, 0.25, 0.75), true);
    let result = service.getNormalizedScreenPosition(target);
    approximately(result.x, 0.25);
    approximately(result.y, 0.75);
    approximately(object3d.getWorldPosition(new THREE.Vector3()).z, -10);

    camera.aspect = 2;
    camera.updateProjectionMatrix();
    assert.ok(Math.abs(service.getNormalizedScreenPosition(target).x - 0.25) > 0.01);
    assert.equal(service.setNormalizedScreenPosition(target, 0.25, 0.75), true);
    result = service.getNormalizedScreenPosition(target);
    approximately(result.x, 0.25);
    approximately(result.y, 0.75);
    approximately(object3d.getWorldPosition(new THREE.Vector3()).z, -10);
    assert.equal(syncCount, 2);
    assert.equal(service.setNormalizedScreenPosition(target, NaN, 0.5), false);
});

test('normalized screen position nodes use the script API', async () => {
    const { InputNodeExecutionService } = await loadService('engine/core/services/InputNodeExecutionService.js');
    const target = {};
    const calls = [];
    const service = new InputNodeExecutionService({
        logic: {
            getNormalizedScreenPosition(reference) {
                calls.push(['get', reference]);
                return { x: 0.2, y: 0.8 };
            },
            setNormalizedScreenPosition(reference, x, y) {
                calls.push(['set', reference, x, y]);
                return true;
            }
        }
    });
    const followed = [];
    const runtime = {
        resolveData: (node, field) => node.data[field],
        resolveTargetFromInput: () => target,
        followExec: (port) => followed.push(port)
    };
    const getNode = { type: 'EDGE-get-normalized-screen-position', data: {} };
    service.handleNode(getNode, runtime);
    assert.equal(getNode.data.x, 0.2);
    assert.equal(getNode.data.y, 0.8);
    const setNode = { type: 'EDGE-set-normalized-screen-position', data: { x: 0.3, y: 0.7 } };
    service.handleNode(setNode, runtime);
    assert.deepEqual(calls, [['get', target], ['set', target, 0.3, 0.7]]);
    assert.deepEqual(followed, ['execOut']);
});
