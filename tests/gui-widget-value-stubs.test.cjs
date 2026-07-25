const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('GUI value channels and runtime data semantics are explicit in JavaScript and Python stubs', async () => {
    const [javascriptStub, pythonStub, javascriptDocs, pythonDocs, dynamicDocs, guiManagerSource] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/scripting/api-gui.md'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/python/gui.md'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/scripting/api-gui-dynamic-widgets.md'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/GUIManager.js'), 'utf8')
    ]);

    const channels = [
        'position x', 'position y', 'width', 'height', 'rotation', 'scale x', 'scale y',
        'opacity', 'pivot x', 'pivot y', 'text', 'value', 'checked', 'active tab', 'active option'
    ];

    channels.forEach((channel) => {
        assert.match(javascriptStub, new RegExp(`'${channel}'`));
        assert.match(pythonStub, new RegExp(`'${channel}'`));
        assert.match(guiManagerSource, new RegExp(`'${channel}'`));
    });

    assert.match(javascriptStub, /This does not change position, size, text, colors, or any visual property/);
    assert.match(pythonStub, /Store cloned runtime metadata\. This does not change layout, text, colors, or appearance/);
    assert.match(javascriptStub, /bindWidgetField\(ref: EdgeWidgetRef, sourceKey: string, targetField: EdgeWidgetDataTargetField\)/);
    assert.match(pythonStub, /def bindWidgetField\(self, ref: EdgeWidgetRef, sourceKey: str, targetField: EdgeWidgetDataTargetField\)/);
    assert.match(javascriptStub, /animateWidget\(ref: EdgeWidgetRef, options: EdgeWidgetAnimationOptions\): boolean/);
    assert.match(pythonStub, /def animateWidget\(self, ref: EdgeWidgetRef, options: EdgeWidgetAnimationOptions\) -> bool/);
    assert.match(javascriptStub, /getProgressBarWidgetFillEnd\(ref: EdgeWidgetRef\): EdgeVector2/);
    assert.match(pythonStub, /def getProgressBarWidgetFillEnd\(self, ref: EdgeWidgetRef\) -> EdgeVector2/);

    assert.match(javascriptDocs, /setWidgetValue\('inventory_panel', 'position x', 120\)/);
    assert.match(pythonDocs, /setWidgetValue\("inventory_panel", "position x", 120\)/);
    assert.match(javascriptDocs, /setWidgetData[\s\S]*does \*\*not\*\* change position/);
    assert.match(pythonDocs, /setWidgetData\(\)[\s\S]*does not alter position/);
    assert.doesNotMatch(dynamicDocs, /setWidgetValue\(ref, ['"]minValue['"]/);
    assert.doesNotMatch(dynamicDocs, /setWidgetValue\(ref, ['"]maxValue['"]/);
    assert.doesNotMatch(dynamicDocs, /setWidgetValue\([^)]*['"]gridConstraint/);
});
