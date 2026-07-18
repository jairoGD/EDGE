const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('./harness.cjs');

const root = path.resolve(__dirname, '..');

function read(relativePath) {
    return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

test('Action Editor is registered as a panel with a dedicated factory', () => {
    const manager = read('engine/editor/ui/PanelManager.js');
    const panels = read('engine/editor/ui/Panels.js');

    assert.match(manager, /actioneditor:\s*Object\.freeze\(\{ width:/);
    assert.match(manager, /actioneditor:\s*'Action Editor'/);
    assert.match(panels, /type === 'actioneditor'/);
    assert.match(panels, /createActionEditorPanelContent/);
});

test('Double-clicking an action asset opens and loads the Action Editor', () => {
    const source = read('engine/editor/assets/AssetDirectoryController.js');

    assert.match(source, /ext === 'action'/);
    assert.match(source, /openPanel\('actioneditor'/);
    assert.match(source, /uiActionEditorLoad\(filePath\)/);
});

test('Action Editor exposes Dope Sheet, Graph Editor, and key editing controls', () => {
    const source = read('engine/editor/animation/ActionEditorPanel.js');

    assert.match(source, /Dope Sheet/);
    assert.match(source, /Graph Editor/);
    assert.match(source, /model\.copyKeys\(/);
    assert.match(source, /model\.deleteKeys\(/);
    assert.match(source, /model\.setInterpolation\(/);
    assert.match(source, /\/api\/save/);
});

test('Action Editor supports playhead scrubbing, snapping, arrows, and channel search', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    const timeline = read('engine/editor/animation/ActionTimelineView.js');

    assert.match(timeline, /kind: 'scrub'/);
    assert.match(timeline, /_snapTime\(time\)/);
    assert.match(timeline, /moveCurrentTimeByFrames\(frameDelta\)/);
    assert.match(panel, /key === 'arrowleft' \|\| key === 'arrowright'/);
    assert.match(timeline, /Search bones or channels/);
    assert.match(timeline, /channelSearch/);
});
