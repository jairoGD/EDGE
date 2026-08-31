const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('model import makes front-side explicit while preserving intentional side modes', async () => {
    const {
        normalizeImportedMaterialSide,
        normalizeSerializedModelMaterialSides
    } = await loadEsmModuleFromRepo('engine/editor/project/ProjectImportController.js');

    assert.equal(normalizeImportedMaterialSide(undefined), 0);
    assert.equal(normalizeImportedMaterialSide(0), 0);
    assert.equal(normalizeImportedMaterialSide(1), 1);
    assert.equal(normalizeImportedMaterialSide(2), 2);

    const modelData = {
        materials: [
            { name: 'Default front' },
            { name: 'Explicit front', side: 0 },
            { name: 'Explicit back', side: 1 },
            { name: 'Explicit double', side: 2 }
        ]
    };
    assert.equal(normalizeSerializedModelMaterialSides(modelData), modelData);
    assert.deepEqual(modelData.materials.map((material) => material.side), [0, 0, 1, 2]);
});
