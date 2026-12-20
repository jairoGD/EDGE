const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const REPO_ROOT = path.resolve(__dirname, '..');

test('GUI Add Widget menu groups every widget into four categories', async () => {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/editor/ui/GUIEditorPanel.js'), 'utf8');
    assert.match(source, /label: 'Layout',[\s\S]*?types: Object\.freeze\(\['empty', 'panel', 'mask', 'grid-layout', 'tabs', 'popover'\]\)/);
    assert.match(source, /label: 'Display',[\s\S]*?types: Object\.freeze\(\['label', 'sprite', 'progress-bar', '3d-viewer', 'html-viewer'\]\)/);
    assert.match(source, /label: 'Controls',[\s\S]*?types: Object\.freeze\(\['button', 'slider', 'switch', 'text-input', 'dropdown'\]\)/);
    assert.match(source, /label: 'Game Input',[\s\S]*?types: Object\.freeze\(\['directional-pad', 'gesture-pad', 'ui-selector'\]\)/);
});

test('canvas context menu and header Add Widget button use the categorized hover menu', async () => {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/editor/ui/GUIEditorPanel.js'), 'utf8');
    const menuMethodStart = source.indexOf('    getAddWidgetMenuItems(interfaceId, parentId) {');
    const menuMethodEnd = source.indexOf('\n    openAddWidgetMenu(', menuMethodStart);
    const menuMethod = source.slice(menuMethodStart, menuMethodEnd);

    assert.match(menuMethod, /GUI_WIDGET_CATEGORIES\.map\(\(category\) => \(\{/);
    assert.match(menuMethod, /label: category\.label,[\s\S]*submenu: category\.types\.map\(createWidgetItem\)/);
    assert.match(source, /stageViewport\.addEventListener\('contextmenu',[\s\S]*openAddWidgetMenu\(event\.clientX, event\.clientY/);
    assert.match(source, /this\.addWidgetButton = makeButton\('Add Widget',[\s\S]*openAddWidgetMenu\(rect\.left, rect\.bottom \+ 4/);
    assert.match(source, /button\.addEventListener\('mouseenter',[\s\S]*if \(hasSubmenu\) openSubmenu\(\)/);
});

test('widget submenu stays open while the pointer crosses the menu gap', async () => {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/editor/ui/GUIEditorPanel.js'), 'utf8');

    assert.match(source, /const CONTEXT_SUBMENU_CLOSE_DELAY_MS = 180;/);
    assert.match(source, /const scheduleSubmenuClose = \(\) => \{[\s\S]*setTimeout\(\(\) => \{[\s\S]*submenu\.style\.display = 'none';[\s\S]*CONTEXT_SUBMENU_CLOSE_DELAY_MS/);
    assert.match(source, /const openSubmenu = \(\) => \{[\s\S]*cancelSubmenuClose\(\);[\s\S]*submenu\.style\.display = 'block'/);
    assert.match(source, /if \(closeActiveSubmenu && closeActiveSubmenu !== closeSubmenu\) closeActiveSubmenu\(\);/);
    assert.match(source, /row\.addEventListener\('mouseleave', scheduleSubmenuClose\);/);
    assert.match(source, /submenu\.addEventListener\('mouseenter', cancelSubmenuClose\);/);
});
