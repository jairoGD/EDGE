const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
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

test('model importer preserves source animation interpolation while rebaking transforms', () => {
    const source = fs.readFileSync(
        path.join(__dirname, '..', 'engine', 'editor', 'project', 'ProjectImportController.js'),
        'utf8'
    );

    assert.match(source, /track\.getInterpolation\(\)/);
    assert.match(source, /originalInterpolationByTrack/);
    assert.match(source, /new TrackCtor\(`\$\{nodeName\}\.\$\{propertyName\}`,[\s\S]*interpolation\)/);
});
