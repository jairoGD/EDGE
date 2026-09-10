const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('GUI Logic Node value operations and live properties are public in JavaScript and Python', async () => {
    const [javascriptStub, pythonStub, javascriptDocs, pythonDocs, propertyDocs, dynamicDocs, runtimeDocs, guiManagerSource, guiApiSource] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/scripting/api-gui.md'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/python/gui.md'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/python/widget-properties.md'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/scripting/api-gui-dynamic-widgets.md'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/editor/gui-runtime-integration.md'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/GUIManager.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/api/GuiAPI.js'), 'utf8')
    ]);

    const properties = [
        'position', 'x', 'y', 'size', 'width', 'height', 'rotation', 'scale', 'scaleX', 'scaleY',
        'opacity', 'pivot', 'pivotX', 'pivotY', 'text', 'value', 'checked', 'activeTabIndex', 'activeOptionIndex'
    ];

    properties.forEach((property) => {
        assert.match(javascriptStub, new RegExp(`\\b${property}[?:]`));
        assert.match(pythonStub, new RegExp(`\\b${property}:`));
    });
    assert.match(guiManagerSource, /defineLiveProperty\('visible'/);
    assert.match(guiManagerSource, /defineLiveProperty\('position'/);
    assert.doesNotMatch(guiApiSource, /'setWidgetVisible'/);
    assert.match(guiApiSource, /'getWidgetValue', 'setWidgetValue'/);
    assert.match(javascriptStub, /type EdgeWidgetValueType[\s\S]*'Position X'[\s\S]*'Active Option'/);
    assert.match(javascriptStub, /getWidgetValue\(ref: EdgeWidgetRef, valueType: EdgeWidgetValueType\): any/);
    assert.match(javascriptStub, /setWidgetValue\(ref: EdgeWidgetRef, valueType: EdgeWidgetValueType, value: any\): boolean/);
    assert.match(pythonStub, /EdgeWidgetValueType = Literal\[[\s\S]*'Position X'[\s\S]*'Active Option'/);
    const pythonGuiApi = pythonStub.match(/class GuiAPI\(Protocol\):[\s\S]*?\n\nlogic:/)?.[0] || '';
    assert.match(pythonGuiApi, /def getWidgetValue\(self, ref: EdgeWidgetRef, valueType: EdgeWidgetValueType\) -> Any/);
    assert.match(pythonGuiApi, /def setWidgetValue\(self, ref: EdgeWidgetRef, valueType: EdgeWidgetValueType, value: Any\) -> bool/);

    assert.match(javascriptStub, /This does not change position, size, text, colors, or any visual property/);
    assert.match(pythonStub, /Store cloned runtime metadata\. This does not change layout, text, colors, or appearance/);
    assert.match(javascriptStub, /bindWidgetField\(ref: EdgeWidgetRef, sourceKey: string, targetField: EdgeWidgetDataTargetField\)/);
    assert.match(pythonStub, /def bindWidgetField\(self, ref: EdgeWidgetRef, sourceKey: str, targetField: EdgeWidgetDataTargetField\)/);
    assert.match(javascriptStub, /animateWidget\(ref: EdgeWidgetRef, options: EdgeWidgetAnimationOptions\): boolean/);
    assert.match(pythonStub, /def animateWidget\(self, ref: EdgeWidgetRef, options: EdgeWidgetAnimationOptions\) -> bool/);
    assert.match(javascriptStub, /getProgressBarWidgetFillEnd\(ref: EdgeWidgetRef\): EdgeVector2/);
    assert.match(pythonStub, /def getProgressBarWidgetFillEnd\(self, ref: EdgeWidgetRef\) -> EdgeVector2/);

    assert.match(javascriptDocs, /panel\.position = \{ x: 120, y: 48 \}/);
    assert.match(javascriptDocs, /script equivalent of the \*\*GET WIDGET VALUE\*\* and \*\*SET WIDGET VALUE\*\* Logic Nodes/);
    assert.match(javascriptDocs, /gui\.setWidgetValue\('inventory_panel', 'Position X', 120\)/);
    assert.match(javascriptDocs, /gui\.getWidgetValue\('inventory_panel', 'Opacity'\)/);
    assert.match(pythonDocs, /panel\.position = \{"x": 120, "y": 48\}/);
    assert.match(pythonDocs, /gui\.setWidgetValue\("inventory_panel", "Position X", 120\)/);
    assert.match(pythonDocs, /gui\.getWidgetValue\("inventory_panel", "Opacity"\)/);
    assert.match(pythonDocs, /slider_value = slider\.value\s+# Actual Slider Value field/);
    assert.match(pythonDocs, /progress_value = progress\.value\s+# Actual Progress Bar Value field/);
    assert.match(pythonDocs, /switch_enabled = switch_widget\.checked/);
    assert.match(pythonDocs, /Simple Inventory from a Widget Prefab/);
    assert.match(pythonDocs, /slot\["item_ID"\] = icon_frame/);
    assert.match(pythonDocs, /gui\.getWidgetChildByName\(slot, "item_name"\)/);
    assert.match(dynamicDocs, /slot\.item_ID = iconFrame/);
    assert.match(dynamicDocs, /retaining the prefab's property bindings|preserved item_ID binding/);
    assert.match(propertyDocs, /Quick Answer: Slider Value/);
    assert.match(propertyDocs, /slider_value = slider\.value\s+# Read the Inspector Value field/);
    assert.match(propertyDocs, /progress_value = progress\.value/);
    assert.match(propertyDocs, /switch_enabled = switch_widget\.checked/);
    assert.match(propertyDocs, /slider_min = slider\.getAppearance\("minValue", 0\)/);
    assert.match(propertyDocs, /progressFillMode/);
    assert.match(propertyDocs, /placeholder = name_input\.getAppearance/);
    assert.match(propertyDocs, /Button, Label, and Text Input/);
    assert.match(propertyDocs, /Tabs, Dropdown, and Popover/);
    assert.match(propertyDocs, /Panel and Grid Layout/);
    assert.match(pythonDocs, /## Scrolling Panels and Grid Layouts/);
    assert.match(pythonDocs, /gui\.scrollWidgetToChild\(grid, selected_slot\)/);
    assert.match(pythonDocs, /state\["percentY"\]/);
    assert.match(javascriptDocs, /gui\.scrollWidgetToChild\(grid, selectedSlot\)/);
    assert.match(javascriptDocs, /scroll\.maxY, scroll\.percentY/);
    assert.match(propertyDocs, /Runtime relayouts preserve the current/);
    assert.match(runtimeDocs, /## Internal Scroll Preservation/);
    assert.match(runtimeDocs, /captureWidgetScrollPositions\(\)/);
    assert.match(runtimeDocs, /rememberRenderScrollPosition\(\)/);
    assert.match(javascriptStub, /scrollWidgetToChild\(ref: EdgeWidgetRef, childRef: EdgeWidgetRef, options\?: EdgeScrollToChildOptions\): boolean/);
    assert.match(javascriptStub, /getWidgetScroll\(ref: EdgeWidgetRef\): EdgeWidgetScrollState/);
    assert.match(pythonStub, /def scrollWidgetToChild\(self, ref: EdgeWidgetRef, childRef: EdgeWidgetRef, options: Optional\[EdgeScrollToChildOptions\]/);
    assert.match(pythonStub, /def getWidgetScroll\(self, ref: EdgeWidgetRef\) -> EdgeWidgetScrollState/);
    assert.match(propertyDocs, /Appearance Fields Specific to Each Widget/);
    assert.match(javascriptStub, /actual Inspector Value field/);
    assert.match(pythonStub, /actual Inspector Value/);
    assert.match(javascriptStub, /Examples: `minValue`, `maxValue`, `step`, `placeholder`, or `switchAppearance`/);
    assert.match(pythonStub, /Inspector-backed path such as minValue, maxValue, step, placeholder, or switchAppearance/);
    assert.match(javascriptDocs, /setWidgetData[\s\S]*does \*\*not\*\* change position/);
    assert.match(pythonDocs, /setWidgetData\(\)[\s\S]*does not alter position/);
    assert.doesNotMatch(dynamicDocs, /setWidgetValue\(/);
});
