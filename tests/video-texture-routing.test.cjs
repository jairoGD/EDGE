const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('external video files route to the textures asset category', async () => {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/editor/assets/AssetDirectoryController.js'), 'utf8');

    assert.match(source, /const VIDEO_EXTENSIONS = new Set\(\['mp4', 'webm', 'ogv', 'm4v', 'mov'\]\);/);
    assert.match(source, /if \(VIDEO_EXTENSIONS\.has\(ext\)\) return 'textures';/);
    assert.match(source, /if \(normalized\.startsWith\('video\/'\)\) return 'textures';/);
    assert.match(source, /category: categoryByMime \|\| categoryByExtension \|\| 'others'/);
});

test('texture importer and Play Video picker use the textures category', async () => {
    const [importSource, nodeRegistrySource, menuSource] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/project/ProjectImportController.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/shared/MaterialShaderNodeRegistry.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'index.html'), 'utf8')
    ]);

    assert.match(importSource, /const TEXTURE_IMPORT_EXTENSIONS = Object\.freeze\(\[.*'mp4'.*'webm'.*'ogv'.*'m4v'.*'mov'.*\]\);/);
    assert.match(importSource, /function uiImportTexture\(\)/);
    assert.match(importSource, /const destDir = normalizePath\(projectRoot\) \+ '\/textures';/);
    assert.match(importSource, /windowRef\.uiImportTexture = uiImportTexture;/);
    assert.match(nodeRegistrySource, /node\('playVideo'[\s\S]*?folder: 'textures',[\s\S]*?extensions: VIDEO_EXTENSIONS/);
    assert.match(menuSource, /window\.uiImportTexture\(\)/);
});
