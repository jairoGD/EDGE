const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function createTransform(values) {
    return {
        ...values,
        set(...components) {
            Object.keys(values).forEach((key, index) => {
                this[key] = components[index];
            });
        }
    };
}

test('GLTF import transform snapshot preserves zero quaternion and scale components', async () => {
    const {
        captureNodeLocalTransformState,
        restoreNodeLocalTransformState
    } = await loadEsmModuleFromRepo('engine/editor/project/ImportTransformState.js');

    const node = {
        position: createTransform({ x: 0, y: 2, z: -3 }),
        quaternion: createTransform({ x: 0, y: Math.SQRT1_2, z: Math.SQRT1_2, w: 0 }),
        scale: createTransform({ x: 0, y: 1, z: 2 })
    };
    const root = {
        traverse(callback) {
            callback(node);
        }
    };

    const snapshot = captureNodeLocalTransformState(root);
    node.position.set(9, 9, 9);
    node.quaternion.set(0, 0, 0, 1);
    node.scale.set(1, 1, 1);
    restoreNodeLocalTransformState(snapshot);

    assert.deepEqual(
        { x: node.position.x, y: node.position.y, z: node.position.z },
        { x: 0, y: 2, z: -3 }
    );
    assert.deepEqual(
        { x: node.quaternion.x, y: node.quaternion.y, z: node.quaternion.z, w: node.quaternion.w },
        { x: 0, y: Math.SQRT1_2, z: Math.SQRT1_2, w: 0 }
    );
    assert.deepEqual(
        { x: node.scale.x, y: node.scale.y, z: node.scale.z },
        { x: 0, y: 1, z: 2 }
    );
});
