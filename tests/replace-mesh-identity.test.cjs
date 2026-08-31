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

test('replaceMesh rejects incompatible mesh types instead of changing target identity', async () => {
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

test('replaceMesh resolves the original target mesh when the external model omits it', async () => {
    const { resolveReplaceMeshSourceNode } = await loadEsmModuleFromRepo(
        'engine/core/ReplaceMeshNode.js'
    );
    const sourceHair = { name: 'hair2' };
    const originalHair = { name: 'hair1' };
    const sourceModel = { meshes: [sourceHair] };
    const targetModel = { meshes: [originalHair] };
    const findRenderableNode = (model, name) => (
        model?.meshes?.find((mesh) => mesh.name.toLowerCase() === String(name || '').toLowerCase()) || null
    );

    const replacement = resolveReplaceMeshSourceNode(
        sourceModel,
        targetModel,
        'hair2',
        'hair1',
        findRenderableNode
    );
    assert.equal(replacement.node, sourceHair);
    assert.equal(replacement.origin, 'source-model');

    const restoreOriginal = resolveReplaceMeshSourceNode(
        sourceModel,
        targetModel,
        'hair1',
        'hair1',
        findRenderableNode
    );
    assert.equal(restoreOriginal.node, originalHair);
    assert.equal(restoreOriginal.origin, 'target-original');

    const missingUnrelated = resolveReplaceMeshSourceNode(
        sourceModel,
        targetModel,
        'upper1',
        'hair1',
        findRenderableNode
    );
    assert.equal(missingUnrelated.node, null);
    assert.equal(missingUnrelated.origin, '');
});

test('replaceMesh accepts groups and validates every child mesh before replacement', async () => {
    const {
        collectReplaceMeshRenderableNodes,
        validateReplaceMeshNodeSets
    } = await loadEsmModuleFromRepo('engine/core/ReplaceMeshNode.js');
    const mesh = (name) => ({ name, isMesh: true });
    const group = (name, children) => ({
        name,
        traverse(visitor) {
            visitor(this);
            children.forEach(visitor);
        }
    });
    const source = group('shirtVariant', [mesh('shirtVariant_1'), mesh('shirtVariant_2'), mesh('shirtVariant_3')]);
    const template = group('shirt', [mesh('shirt_1'), mesh('shirt_2'), mesh('shirt_3')]);
    const live = group('shirt', [mesh('shirt_1'), mesh('shirt_2'), mesh('shirt_3')]);

    assert.deepEqual(
        collectReplaceMeshRenderableNodes(source).map((entry) => entry.name),
        ['shirtVariant_1', 'shirtVariant_2', 'shirtVariant_3']
    );
    assert.equal(validateReplaceMeshNodeSets(source, template, live).compatible, true);

    const incompleteLiveGroup = group('shirt', [mesh('shirt_1'), mesh('shirt_2')]);
    const mismatch = validateReplaceMeshNodeSets(source, template, incompleteLiveGroup);
    assert.equal(mismatch.compatible, false);
    assert.equal(mismatch.sourceMeshes.length, 3);
    assert.equal(mismatch.liveTargetMeshes.length, 2);
});

test('replaceMesh still treats one directly selected mesh as a single replacement', async () => {
    const { validateReplaceMeshNodeSets } = await loadEsmModuleFromRepo(
        'engine/core/ReplaceMeshNode.js'
    );
    const source = createMesh({ name: 'hair2' });
    const template = createMesh({ name: 'hair1' });
    const live = createMesh({ name: 'hair1' });

    const result = validateReplaceMeshNodeSets(source, template, live);
    assert.equal(result.compatible, true);
    assert.equal(result.sourceMeshes.length, 1);
});
