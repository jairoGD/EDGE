const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function createMesh({ skinned = true, name = 'hair1', uuid = 'stable-target' } = {}) {
    return {
        isMesh: true,
        isSkinnedMesh: skinned,
        name,
        uuid,
        geometry: { id: 'old-geometry' },
        material: { id: 'old-material' },
        skeleton: skinned ? { id: 'target-skeleton' } : null,
        bindMatrix: skinned ? { id: 'target-bind-matrix' } : null,
        userData: { stable: true },
        updateMorphTargets() {
            this.morphTargetsUpdated = true;
        }
    };
}

test('replaceMesh updates compatible mesh resources without changing target identity', async () => {
    const { updateReplaceMeshNodeInPlace } = await loadEsmModuleFromRepo(
        'engine/core/ReplaceMeshNode.js'
    );
    const target = createMesh();
    const replacement = createMesh({
        name: 'hair2',
        uuid: 'temporary-replacement'
    });
    replacement.geometry = { id: 'new-geometry' };
    replacement.material = { id: 'new-material' };
    replacement.skeleton = { id: 'replacement-skeleton' };
    replacement.bindMatrix = { id: 'replacement-bind-matrix' };
    const originalSkeleton = target.skeleton;
    const originalBindMatrix = target.bindMatrix;
    let releasedTarget = null;

    const result = updateReplaceMeshNodeInPlace(target, replacement, {
        releaseTargetResources(mesh) {
            releasedTarget = mesh;
        }
    });

    assert.equal(result, target);
    assert.equal(releasedTarget, target);
    assert.equal(target.name, 'hair1');
    assert.equal(target.uuid, 'stable-target');
    assert.equal(target.geometry, replacement.geometry);
    assert.equal(target.material, replacement.material);
    assert.equal(target.skeleton, originalSkeleton);
    assert.equal(target.bindMatrix, originalBindMatrix);
    assert.equal(target.userData.stable, true);
    assert.equal(target.userData.__edgeReplaceMeshRuntimeGenerated, true);
    assert.equal(target.morphTargetsUpdated, true);

    const secondReplacement = createMesh({
        name: 'hair3',
        uuid: 'second-temporary-replacement'
    });
    secondReplacement.geometry = { id: 'second-geometry' };
    secondReplacement.material = { id: 'second-material' };

    const secondResult = updateReplaceMeshNodeInPlace(target, secondReplacement, {
        releaseTargetResources(mesh) {
            releasedTarget = mesh;
        }
    });

    assert.equal(secondResult, target);
    assert.equal(releasedTarget, target);
    assert.equal(target.name, 'hair1');
    assert.equal(target.uuid, 'stable-target');
    assert.equal(target.geometry, secondReplacement.geometry);
    assert.equal(target.material, secondReplacement.material);
    assert.equal(target.skeleton, originalSkeleton);
    assert.equal(target.bindMatrix, originalBindMatrix);
});

test('replaceMesh keeps replacement fallback for incompatible skinned mesh types', async () => {
    const {
        canUpdateReplaceMeshNodeInPlace,
        updateReplaceMeshNodeInPlace
    } = await loadEsmModuleFromRepo('engine/core/ReplaceMeshNode.js');
    const target = createMesh({ skinned: false });
    const replacement = createMesh({ skinned: true });

    assert.equal(canUpdateReplaceMeshNodeInPlace(target, replacement), false);
    assert.equal(updateReplaceMeshNodeInPlace(target, replacement), null);
    assert.equal(target.geometry.id, 'old-geometry');
});
