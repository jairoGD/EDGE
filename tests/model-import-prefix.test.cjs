const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('model importer omits an empty asset prefix', async () => {
    const {
        normalizeImportAssetPrefix,
        applyImportAssetPrefix
    } = await loadEsmModuleFromRepo('engine/editor/project/ProjectImportController.js');

    assert.equal(normalizeImportAssetPrefix(''), '');
    assert.equal(normalizeImportAssetPrefix('   '), '');
    assert.equal(applyImportAssetPrefix('', 'BodyMaterial'), 'BodyMaterial');
    assert.equal(applyImportAssetPrefix('   ', 'Idle'), 'Idle');
});

test('model importer keeps and sanitizes a supplied asset prefix', async () => {
    const {
        normalizeImportAssetPrefix,
        applyImportAssetPrefix
    } = await loadEsmModuleFromRepo('engine/editor/project/ProjectImportController.js');

    assert.equal(normalizeImportAssetPrefix(' Hero Model '), 'Hero_Model');
    assert.equal(applyImportAssetPrefix('Hero Model', 'BodyMaterial'), 'Hero_Model_BodyMaterial');
});
