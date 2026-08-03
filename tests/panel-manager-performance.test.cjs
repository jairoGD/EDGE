const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('./harness.cjs');

const root = path.resolve(__dirname, '..');
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath), 'utf8');

test('Docking work is frame-coalesced and maximization updates only ancestor splits', () => {
    const source = read('engine/editor/ui/PanelManager.js');
    const maximizeStart = source.indexOf('toggleMaximize(panel)');
    const maximizeEnd = source.indexOf('_containsPanel(', maximizeStart);
    const maximizeSource = source.slice(maximizeStart, maximizeEnd);

    assert.match(source, /scheduleDockOverlayUpdate\(mx, my, sourcePanel\)/);
    assert.match(source, /requestResizeNotification\(\)/);
    assert.match(source, /if \(this\._dockOverlaySignature === overlaySignature\) return;/);
    assert.match(maximizeSource, /sibling\.element\.style\.display = 'none'/);
    assert.match(maximizeSource, /splitNode\.ratio = targetInA \? 1 : 0;/);
    assert.match(maximizeSource, /splitNode\.updateRatio\(\)/);
    assert.doesNotMatch(maximizeSource, /querySelectorAll\(':scope > \.split-handle'/);
    assert.doesNotMatch(maximizeSource, /_hideSubtree\(/);
});

test('Hidden tab panels suspend expensive editor work', () => {
    const panelManager = read('engine/editor/ui/PanelManager.js');
    const panels = read('engine/editor/ui/Panels.js');
    const guiEditor = read('engine/editor/ui/GUIEditorPanel.js');
    const engine = read('engine/core/Engine.js');

    assert.match(panelManager, /if \(previousPanel === panel && this\.tabRecords\.size === this\.panels\.length\) return;/);
    assert.match(panels, /if \(!panelVisible\) \{\s*renderPendingWhileHidden = true;/);
    assert.match(guiEditor, /setPanelActive\(isActive = true\)/);
    assert.match(guiEditor, /this\.stopVariableBindingPreviewTimer\(\)/);
    assert.match(engine, /if \(this\.isEditorMode && this\._editorViewportVisible === false\) return;/);
});
