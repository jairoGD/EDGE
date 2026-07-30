const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('replaceMesh keeps managed shader graph materials instead of losing onBeforeCompile', async () => {
    const { prepareReplaceMeshMaterial } = await loadEsmModuleFromRepo(
        'engine/core/ReplaceMeshMaterial.js'
    );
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
        managedMaterials: new Set([managedMaterial])
    };

    assert.equal(prepareReplaceMeshMaterial(managedMaterial, engine), managedMaterial);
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
