const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('secondary camera renders refresh cached shadow maps and restore viewport focus', async () => {
    const { prepareSecondarySceneShadows } = await loadEsmModuleFromRepo(
        'engine/editor/camera/SecondarySceneShadows.js'
    );
    const viewportCamera = { name: 'viewport' };
    const shotCamera = { name: 'shot' };
    const light = { isLight: true, castShadow: true, shadow: { autoUpdate: false, needsUpdate: false } };
    const updates = [];
    const engine = {
        camera: viewportCamera,
        renderer: { shadowMap: { enabled: true, type: 2 } },
        scene: { traverse(visitor) { visitor(light); } },
        directionalShadowOptimizer: {
            update(camera) {
                updates.push(camera);
                light.shadow.needsUpdate = false;
            }
        }
    };
    const renderer = { shadowMap: { enabled: false, type: 1, needsUpdate: false } };

    for (let frame = 0; frame < 2; frame++) {
        const restore = prepareSecondarySceneShadows(engine, renderer, shotCamera);
        assert.equal(renderer.shadowMap.enabled, true);
        assert.equal(renderer.shadowMap.type, 2);
        assert.equal(renderer.shadowMap.needsUpdate, true);
        assert.equal(light.shadow.needsUpdate, true);
        light.shadow.needsUpdate = false; // The secondary renderer consumed this update.
        restore();
    }
    assert.deepEqual(updates, [shotCamera, viewportCamera, shotCamera, viewportCamera]);
});

test('secondary camera shadow setup preserves scenes without a shadow optimizer', async () => {
    const { prepareSecondarySceneShadows } = await loadEsmModuleFromRepo(
        'engine/editor/camera/SecondarySceneShadows.js'
    );
    const light = { isLight: true, castShadow: true, shadow: { needsUpdate: false } };
    const engine = {
        camera: {},
        renderer: { shadowMap: { enabled: true, type: 1 } },
        scene: { traverse(visitor) { visitor(light); } }
    };
    const restore = prepareSecondarySceneShadows(engine, { shadowMap: {} }, {});
    assert.equal(light.shadow.needsUpdate, true);
    restore();
    assert.equal(light.shadow.needsUpdate, false);
});
