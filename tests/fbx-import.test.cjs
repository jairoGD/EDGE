const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('FBX UV import flips every UV layer while preserving its X coordinate', async () => {
    const { invertFbxUvYAxis } = await loadEsmModuleFromRepo('engine/editor/project/FbxUvImport.js');
    const attribute = (pairs) => ({
        pairs,
        count: pairs.length,
        getX(index) { return this.pairs[index][0]; },
        getY(index) { return this.pairs[index][1]; },
        setXY(index, x, y) { this.pairs[index] = [x, y]; }
    });
    const geometry = {
        attributes: {
            uv: attribute([[0.2, 0.1]]),
            uv1: attribute([[0.4, 0.7]]),
            uv2: attribute([[0.6, 0.3]]),
            color: attribute([[0.8, 0.9]])
        },
        getAttribute(name) { return this.attributes[name]; }
    };

    assert.equal(invertFbxUvYAxis(geometry), 3);
    assert.deepEqual(geometry.attributes.uv.pairs, [[0.2, 0.9]]);
    assert.deepEqual(geometry.attributes.uv1.pairs, [[0.4, 0.30000000000000004]]);
    assert.deepEqual(geometry.attributes.uv2.pairs, [[0.6, 0.7]]);
    assert.deepEqual(geometry.attributes.color.pairs, [[0.8, 0.9]]);
});

test('FBX rig import makes skinned meshes share the same deforming bone', async () => {
    const { consolidateFbxSkinnedMeshes } = await loadEsmModuleFromRepo('engine/shared/FbxRig.js');
    const matrix = () => ({ elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], clone() { return matrix(); } });
    const bone = (name) => ({
        ID: 42,
        name,
        isBone: true,
        matrixWorld: matrix(),
        parent: null,
        children: [],
        attach(child) { child.parent?.remove(child); this.children.push(child); child.parent = this; },
        remove(child) { this.children.splice(this.children.indexOf(child), 1); child.parent = null; }
    });
    const canonicalBone = bone('Arm');
    const duplicateBone = bone('Arm');
    canonicalBone.attach(duplicateBone);
    const canonicalSkeleton = { bones: [canonicalBone], boneInverses: [matrix()] };
    const duplicateSkeleton = { bones: [duplicateBone], boneInverses: [matrix()] };
    const mesh = (skeleton) => ({
        isSkinnedMesh: true,
        skeleton,
        bindMatrix: matrix(),
        bind(nextSkeleton) { this.skeleton = nextSkeleton; }
    });
    const firstMesh = mesh(canonicalSkeleton);
    const secondMesh = mesh(duplicateSkeleton);
    const root = {
        updateMatrixWorld() {},
        traverse(callback) {
            callback(this);
            callback(canonicalBone);
            canonicalBone.children.forEach(callback);
            callback(firstMesh);
            callback(secondMesh);
        }
    };

    const result = consolidateFbxSkinnedMeshes(root);

    assert.deepEqual(result, { mergedMeshes: 1, removedBones: 1 });
    assert.equal(firstMesh.skeleton, secondMesh.skeleton);
    assert.deepEqual(canonicalBone.children, []);
});
