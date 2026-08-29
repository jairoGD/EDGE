const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('Tabs persist bar placement, upright text, typography, and text effects', async () => {
    const { createWidget, sanitizeWidget } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');

    const defaults = createWidget('tabs');
    assert.equal(defaults.tabBarPosition, 'top');
    assert.equal(defaults.tabBarThickness, 0);
    assert.equal(defaults.tabTextUpright, false);
    assert.equal(defaults.tabTextFacingInward, false);
    assert.equal(defaults.textShadowBlur, 0);
    assert.equal(defaults.textStrokeWidth, 0);

    const configured = sanitizeWidget({
        type: 'tabs',
        tabPosition: 'left',
        tabThickness: 64,
        keepTabTextUpright: true,
        tabTextInward: true,
        fontPath: 'fonts/menu.ttf',
        fontSize: 22,
        fontWeight: 725,
        fontItalic: true,
        textShadowColor: '#123456',
        textShadowX: -3,
        textShadowY: 5,
        textShadowBlur: 9,
        textStrokeColor: '#abcdef',
        textStrokeWidth: 2
    });

    assert.equal(configured.tabBarPosition, 'left');
    assert.equal(configured.tabBarThickness, 64);
    assert.equal(configured.tabTextUpright, true);
    assert.equal(configured.tabTextFacingInward, true);
    assert.equal(configured.fontPath, 'fonts/menu.ttf');
    assert.equal(configured.fontSize, 22);
    assert.equal(configured.fontWeight, 725);
    assert.equal(configured.fontItalic, true);
    assert.equal(configured.textShadowColor, '#123456');
    assert.equal(configured.textShadowX, -3);
    assert.equal(configured.textShadowY, 5);
    assert.equal(configured.textShadowBlur, 9);
    assert.equal(configured.textStrokeColor, '#abcdef');
    assert.equal(configured.textStrokeWidth, 2);

    assert.equal(sanitizeWidget({ type: 'tabs', tabBarPosition: 'diagonal' }).tabBarPosition, 'top');
    assert.equal(sanitizeWidget({ type: 'tabs', tabBarThickness: -20 }).tabBarThickness, 0);
    assert.equal(sanitizeWidget({ type: 'tabs', activeTabIndex: 3 }).activeTabIndex, 3);
    assert.equal(sanitizeWidget({ type: 'tabs', activeTabIndex: 12 }).activeTabIndex, 12);
});

test('Tabs keep active indices beyond the three legacy fallback labels', async () => {
    const { createDefaultGUIAsset, createWidget, sanitizeGUIAsset } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    const asset = createDefaultGUIAsset();
    const guiInterface = asset.interfaces[0];
    const tabs = createWidget('tabs', { id: 'tabs-many-pages', activeTabIndex: 3 });
    guiInterface.widgets.push(tabs);
    ['one', 'two', 'three', 'four'].forEach((id, index) => {
        guiInterface.widgets.push(createWidget('panel', {
            id: `page-${id}`,
            name: `Page ${index + 1}`,
            parentId: tabs.id
        }));
    });

    const sanitized = sanitizeGUIAsset(asset);
    const sanitizedTabs = sanitized.interfaces[0].widgets.find((widget) => widget.id === tabs.id);
    assert.equal(sanitizedTabs.activeTabIndex, 3);
});

test('Tabs reserve a page content rect beside the tab bar in every placement', async () => {
    const { getTabsLayoutRects } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');

    assert.deepEqual(getTabsLayoutRects({ tabBarPosition: 'top', tabBarThickness: 40 }, 300, 200), {
        position: 'top',
        vertical: false,
        borderInset: 0,
        innerRect: { x: 0, y: 0, width: 300, height: 200 },
        barThickness: 40,
        barRect: { x: 0, y: 0, width: 300, height: 40 },
        contentRect: { x: 0, y: 40, width: 300, height: 160 }
    });
    assert.deepEqual(getTabsLayoutRects({ tabBarPosition: 'bottom', tabBarThickness: 40 }, 300, 200).contentRect, {
        x: 0, y: 0, width: 300, height: 160
    });
    assert.deepEqual(getTabsLayoutRects({ tabBarPosition: 'left', tabBarThickness: 64 }, 300, 200).contentRect, {
        x: 64, y: 0, width: 236, height: 200
    });
    assert.deepEqual(getTabsLayoutRects({ tabBarPosition: 'right', tabBarThickness: 64 }, 300, 200), {
        position: 'right',
        vertical: true,
        borderInset: 0,
        innerRect: { x: 0, y: 0, width: 300, height: 200 },
        barThickness: 64,
        barRect: { x: 236, y: 0, width: 64, height: 200 },
        contentRect: { x: 0, y: 0, width: 236, height: 200 }
    });
});

test('Tabs children use only the page area for Expand anchors in the editor layout model', async () => {
    const { ProjectGUIEditor } = await loadEsmModuleFromRepo('engine/editor/gui/GUIEditor.js');
    const { createDefaultGUIAsset, createWidget } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    const editor = new ProjectGUIEditor();
    const asset = createDefaultGUIAsset(800, 600);
    const guiInterface = asset.interfaces[0];
    const tabs = createWidget('tabs', {
        id: 'tabs-layout-parent',
        x: 100,
        y: 50,
        width: 300,
        height: 200,
        tabBarPosition: 'left',
        tabBarThickness: 64
    });
    const page = createWidget('panel', {
        id: 'tabs-layout-page',
        parentId: tabs.id,
        anchor: [0, 0, 1, 1],
        pivot: [0.5, 0.5],
        margin: [0, 0, 0, 0]
    });
    guiInterface.widgets.push(tabs, page);
    editor.asset = asset;
    editor.invalidateWidgetPrefabIndex();

    assert.deepEqual(editor.getContainerRect(guiInterface.id, tabs.id), {
        x: 165,
        y: 51,
        width: 234,
        height: 198
    });
    const pageRect = editor.getWidgetAbsoluteRect(guiInterface.id, page.id);
    assert.deepEqual(
        { x: pageRect.x, y: pageRect.y, width: pageRect.width, height: pageRect.height },
        { x: 165, y: 51, width: 234, height: 198 }
    );
});

test('Tabs appearance copying includes layout-independent tab text styling', async () => {
    const { createWidgetAppearancePatch } = await loadEsmModuleFromRepo('engine/editor/gui/WidgetAppearance.js');
    const patch = createWidgetAppearancePatch({
        type: 'tabs',
        tabBarPosition: 'right',
        tabBarThickness: 72,
        tabTextUpright: true,
        tabTextFacingInward: true,
        fontPath: 'fonts/tabs.otf',
        fontSize: 18,
        textShadowBlur: 6,
        textStrokeWidth: 1
    });

    assert.equal(patch.tabBarPosition, 'right');
    assert.equal(patch.tabBarThickness, 72);
    assert.equal(patch.tabTextUpright, true);
    assert.equal(patch.tabTextFacingInward, true);
    assert.equal(patch.fontPath, 'fonts/tabs.otf');
    assert.equal(patch.fontSize, 18);
    assert.equal(patch.textShadowBlur, 6);
    assert.equal(patch.textStrokeWidth, 1);
});

test('Tabs runtime hit testing follows horizontal and vertical tab bars', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    manager.getTabsList = () => ['One', 'Two', 'Three'];

    const horizontalRecord = {
        widget: { type: 'tabs', tabBarPosition: 'bottom' },
        contentElement: {
            getBoundingClientRect: () => ({ left: 0, top: 160, right: 300, bottom: 200, width: 300, height: 40 })
        }
    };
    assert.equal(manager.getTabsIndexFromClientPoint(horizontalRecord, 150, 180), 1);
    assert.equal(manager.getTabsIndexFromClientPoint(horizontalRecord, 150, 120), -1);

    const verticalRecord = {
        widget: { type: 'tabs', tabBarPosition: 'right' },
        contentElement: {
            getBoundingClientRect: () => ({ left: 240, top: 0, right: 300, bottom: 300, width: 60, height: 300 })
        }
    };
    assert.equal(manager.getTabsIndexFromClientPoint(verticalRecord, 270, 150), 1);
    assert.equal(manager.getTabsIndexFromClientPoint(verticalRecord, 200, 150), -1);

    manager.getTabsList = GUIManager.prototype.getTabsList.bind(manager);
    const runtimeWidget = { id: 'runtime-tabs', type: 'tabs', activeTabIndex: 0 };
    const runtimeRecord = {
        widget: runtimeWidget,
        tabPageChildren: ['One', 'Two', 'Three', 'Four'].map((name) => ({ name }))
    };
    manager.resolveWidgetRecord = () => runtimeRecord;
    manager.resolveWidgetInAsset = () => null;
    let renderCount = 0;
    manager.render = () => { renderCount += 1; };
    assert.equal(manager.setWidgetValue(runtimeWidget, 'active tab', 3), true);
    assert.equal(runtimeWidget.activeTabIndex, 3);
    assert.equal(renderCount, 1);
});

test('Tabs inspector exposes placement, thickness, text direction, typography, shadow, and stroke controls', async () => {
    const panelSource = await fs.readFile(
        path.join(REPO_ROOT, 'engine/editor/ui/GUIEditorPanel.js'),
        'utf8'
    );
    const runtimeSource = await fs.readFile(
        path.join(REPO_ROOT, 'engine/core/GUIManager.js'),
        'utf8'
    );

    assert.match(panelSource, /TAB_BAR_POSITION_OPTIONS/);
    assert.match(panelSource, /Bar Thickness/);
    assert.match(panelSource, /Keep Letters Upright/);
    assert.match(panelSource, /Face Text Inward/);
    assert.match(panelSource, /Tab Text Typography/);
    assert.match(panelSource, /widget\.type === 'tabs'[\s\S]*?textShadowColor/);
    assert.match(panelSource, /applyTextEffectsPreview\(label, widget\)/);
    assert.match(panelSource, /flipSidewaysText = !keepLettersUpright/);
    assert.match(panelSource, /label\.style\.transform = flipSidewaysText \? 'rotate\(180deg\)' : 'none'/);
    assert.match(runtimeSource, /flipSidewaysText = !keepLettersUpright/);
    assert.match(runtimeSource, /label\.style\.transform = flipSidewaysText \? 'rotate\(180deg\)' : 'none'/);
    assert.match(panelSource, /const \{ borderInset, contentRect \} = getTabsLayoutRects\(widget, safeRect\.width, safeRect\.height\)/);
    assert.match(runtimeSource, /childContainerWidth = contentRect\.width/);
    assert.match(runtimeSource, /childContainerHeight = contentRect\.height/);
});
