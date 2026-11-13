const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test } = require('./harness.cjs');

const moduleUrl = pathToFileURL(path.resolve(__dirname, '../Documentation/site/docs/.vitepress/theme/search-categories.mjs')).href;
const base = '/Documentation/site/docs/.vitepress/dist/';

test('documentation search groups pages by category', async () => {
    const { categoryForSearchResult } = await import(moduleUrl);
    for (const [page, category] of [
        ['python/context-lifecycle#wait', 'scripts'],
        ['scripting/api-system#wait', 'scripts'],
        ['nodes/transform#move', 'nodes'],
        ['shader-nodes/flipbook#node', 'nodes'],
        ['editor/logic-editor', 'editor'],
        ['engine/physics', 'engine'],
        ['assets/import-pipeline', 'assets'],
        ['getting-started/first-scene', 'guides'],
        ['troubleshooting/performance', 'guides']
    ]) {
        assert.equal(categoryForSearchResult(base + page), category);
    }
});

test('documentation search filters before limiting results', async () => {
    const { filterSearchResults } = await import(moduleUrl);
    const results = Array.from({ length: 20 }, (_, index) => ({
        id: base + (index < 16 ? `python/index#${index}` : `nodes/flow#${index}`)
    }));
    assert.equal(filterSearchResults(results, 'nodes').length, 4);
    assert.equal(filterSearchResults(results, 'all').length, 16);
});
