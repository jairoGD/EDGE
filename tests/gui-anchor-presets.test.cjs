const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

async function loadGUIAssetForAnchorTest() {
    const source = await fs.readFile(path.join(__dirname, '..', 'engine/shared/GUIAsset.js'), 'utf8');
    const sourceWithoutImport = source.replace(/^import[\s\S]*?;\s*/, '');
    const stubs = `
const normalizeScriptExecutionMode = (value) => value;
const normalizeScriptFunctionName = (value) => value;
`;
    return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(`${stubs}\n${sourceWithoutImport}`)}`);
}

test('GUI anchor presets expose the complete 3x3 screen grid', async () => {
    const guiAsset = await loadGUIAssetForAnchorTest();
    const expected = {
        'top-left': [[0, 0, 0, 0], [0, 0]],
        'top-center': [[0.5, 0, 0.5, 0], [0.5, 0]],
        'top-right': [[1, 0, 1, 0], [1, 0]],
        'center-left': [[0, 0.5, 0, 0.5], [0, 0.5]],
        center: [[0.5, 0.5, 0.5, 0.5], [0.5, 0.5]],
        'center-right': [[1, 0.5, 1, 0.5], [1, 0.5]],
        'bottom-left': [[0, 1, 0, 1], [0, 1]],
        'bottom-center': [[0.5, 1, 0.5, 1], [0.5, 1]],
        'bottom-right': [[1, 1, 1, 1], [1, 1]]
    };

    Object.entries(expected).forEach(([name, [anchor, pivot]]) => {
        const preset = guiAsset.resolveWidgetAnchorPreset(name);
        assert.deepEqual(preset.anchor, anchor);
        assert.deepEqual(preset.pivot, pivot);
        assert.equal(guiAsset.getWidgetAnchorPreset({ anchor, pivot }), name);
    });
});
