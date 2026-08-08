const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('GUI asset keeps repeated script paths as independent attachments', async () => {
    const { createDefaultGUIAsset, sanitizeGUIAsset } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    const asset = createDefaultGUIAsset();
    asset.interfaces[0].widgets.push({
        id: 'button-attack',
        name: 'Attack',
        type: 'button',
        scripts: [
            { path: 'scripts/combat.py', functionName: 'attack', executionMode: 'On Click' },
            { path: 'scripts/combat.py', functionName: 'playSound', executionMode: 'On Click' }
        ]
    });

    const sanitized = sanitizeGUIAsset(asset);
    const scripts = sanitized.interfaces[0].widgets[0].scripts;
    assert.equal(scripts.length, 2);
    assert.deepEqual(scripts.map((entry) => entry.functionName), ['attack', 'playSound']);
});

test('scene object classes allow duplicate script paths and indexed removal', async () => {
    const classFiles = ['GameObject.js', 'Camera.js', 'DirectionalLight.js', 'PointLight.js', 'SpotLight.js'];
    for (const fileName of classFiles) {
        const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core', fileName), 'utf8');
        assert.doesNotMatch(source, /this\.scripts\.find\(s => s\.path === path\)/, fileName);
        assert.match(source, /removeScript\(path, scriptIndex = -1\)/, fileName);
    }
});

test('widget editor and runtime address repeated attachments by slot index', async () => {
    const [panelSource, engineSource] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/ui/GUIEditorPanel.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8')
    ]);

    assert.doesNotMatch(panelSource, /scripts\.some\(\(entry\).*normalizedPath/);
    assert.match(panelSource, /attachmentIndex/);
    assert.match(panelSource, /updateWidgetScriptAttachment\(widgetId, scriptPath, scriptIndex = -1/);
    assert.match(panelSource, /toggleWidgetScriptAttachment\(widgetId, scriptPath, scriptIndex = -1/);
    assert.match(panelSource, /if \(entryIndex !== targetIndex\) return entry/);
    assert.match(engineSource, /_buildWidgetLogicRuntimeKey\(interfaceId, widgetId, scriptPath, scriptIndex = 0\)/);
    assert.match(engineSource, /scripts\.forEach\(\(scriptEntry, scriptIndex\)/);
});
