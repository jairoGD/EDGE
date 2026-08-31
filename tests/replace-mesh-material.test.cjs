const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('replaceMesh creates an isolated shader graph material for every replacement', async () => {
    const { prepareReplaceMeshMaterial } = await loadEsmModuleFromRepo(
        'engine/core/ReplaceMeshMaterial.js'
    );
    let rebuildCount = 0;
    const managedMaterial = {
        userData: { shaderGraph: { nodes: [] } },
        onBeforeCompile() {},
        clone() {
            return {
                userData: JSON.parse(JSON.stringify(this.userData)),
                onBeforeCompile() {}
            };
        }
    };
    const engine = {
        managedMaterials: new Set([managedMaterial]),
        _applyManagedMaterialRuntimeState(material) {
            rebuildCount++;
            material.runtimeRebuilt = true;
        }
    };

    const firstReplacement = prepareReplaceMeshMaterial(managedMaterial, engine);
    const secondReplacement = prepareReplaceMeshMaterial(managedMaterial, engine);

    assert.notEqual(firstReplacement, managedMaterial);
    assert.notEqual(secondReplacement, managedMaterial);
    assert.notEqual(firstReplacement, secondReplacement);
    assert.equal(firstReplacement.runtimeRebuilt, true);
    assert.equal(secondReplacement.runtimeRebuilt, true);
    assert.equal(firstReplacement.userData.__edgeReplaceMeshRuntimeClone, true);
    assert.equal(secondReplacement.userData.__edgeReplaceMeshRuntimeClone, true);
    assert.equal(engine.managedMaterials.has(firstReplacement), true);
    assert.equal(engine.managedMaterials.has(secondReplacement), true);
    assert.equal(rebuildCount, 2);
});

test('replaceMesh rebuilds shader graph state for an unmanaged material clone', async () => {
    const { prepareReplaceMeshMaterial } = await loadEsmModuleFromRepo(
        'engine/core/ReplaceMeshMaterial.js'
    );
    const clonedMaterial = {
        userData: { shaderGraph: { nodes: [{ type: 'vertexColor' }] } }
    };
    const sourceMaterial = {
        userData: { shaderGraph: { nodes: [{ type: 'vertexColor' }] } },
        clone() {
            return clonedMaterial;
        }
    };
    let rebuiltMaterial = null;
    const engine = {
        managedMaterials: new Set(),
        _applyManagedMaterialRuntimeState(material) {
            rebuiltMaterial = material;
        }
    };

    assert.equal(prepareReplaceMeshMaterial(sourceMaterial, engine), clonedMaterial);
    assert.equal(rebuiltMaterial, clonedMaterial);
    assert.equal(engine.managedMaterials.has(clonedMaterial), true);
});

test('replaceMesh preserves the original material side during runtime reconstruction', async () => {
    const { prepareReplaceMeshMaterialSet } = await loadEsmModuleFromRepo(
        'engine/core/ReplaceMeshMaterial.js'
    );
    const createMaterial = (side) => ({
        side,
        userData: { shaderGraph: { nodes: [] } },
        clone() {
            return { side: this.side, userData: JSON.parse(JSON.stringify(this.userData)) };
        }
    });
    const engine = {
        managedMaterials: new Set(),
        _applyManagedMaterialRuntimeState(material) {
            material.side = 2;
        }
    };

    const replacements = prepareReplaceMeshMaterialSet([
        createMaterial(0),
        createMaterial(1),
        createMaterial(2)
    ], engine);

    assert.deepEqual(replacements.map((material) => material.side), [0, 1, 2]);
    assert.equal(replacements[0].needsUpdate, true);
    assert.equal(replacements[1].needsUpdate, true);
});

test('replaceMesh releases only generated material instances after repeated replacement', async () => {
    const {
        prepareReplaceMeshMaterial,
        releaseReplaceMeshMaterialSet
    } = await loadEsmModuleFromRepo('engine/core/ReplaceMeshMaterial.js');

    let disposeCount = 0;
    const sourceMaterial = {
        userData: { shaderGraph: { nodes: [] } },
        clone() {
            return {
                userData: JSON.parse(JSON.stringify(this.userData)),
                dispose() {
                    disposeCount++;
                }
            };
        }
    };
    const engine = {
        managedMaterials: new Set([sourceMaterial]),
        _applyManagedMaterialRuntimeState() {}
    };
    const firstReplacement = prepareReplaceMeshMaterial(sourceMaterial, engine);
    const secondReplacement = prepareReplaceMeshMaterial(sourceMaterial, engine);

    assert.equal(releaseReplaceMeshMaterialSet(firstReplacement, engine), 1);
    assert.equal(engine.managedMaterials.has(firstReplacement), false);
    assert.equal(engine.managedMaterials.has(secondReplacement), true);
    assert.equal(engine.managedMaterials.has(sourceMaterial), true);
    assert.equal(disposeCount, 1);
    assert.equal(releaseReplaceMeshMaterialSet(sourceMaterial, engine), 0);
    assert.equal(disposeCount, 1);
});
