const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('./harness.cjs');

const root = path.resolve(__dirname, '..');

function read(relativePath) {
    return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

async function loadActionTimelineModule() {
    const clipSource = read('engine/editor/animation/ActionClipModel.js');
    const clipUrl = `data:text/javascript;base64,${Buffer.from(clipSource).toString('base64')}`;
    const timelineSource = read('engine/editor/animation/ActionTimelineView.js').replace(
        /from\s+['"]\.\/ActionClipModel\.js[^'"]*['"]/,
        `from '${clipUrl}'`
    );
    return import(`data:text/javascript;base64,${Buffer.from(timelineSource).toString('base64')}`);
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

test('Action Editor search preserves manual hierarchy expansion', () => {
    const timeline = read('engine/editor/animation/ActionTimelineView.js');

    assert.match(timeline, /if \(!this\.expandedTargets\.has\(target\.id\)\) return;/);
    assert.match(timeline, /if \(!this\.expandedTracks\.has\(track\.id\)\) return;/);
    assert.doesNotMatch(timeline, /!!this\.channelSearch \|\| this\.expandedTargets/);
});

test('Action Editor search only reveals manually expanded hierarchy levels', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    view.model = {
        document: {
            name: 'Search Test',
            duration: 1,
            tracks: [{
                name: 'Arm.position',
                type: 'vector',
                times: [0, 1],
                values: [0, 0, 0, 1, 2, 3]
            }]
        }
    };
    view.channelSearch = 'arm';
    view.expandedTargets = new Set();
    view.expandedTracks = new Set();

    view._buildRows();
    assert.deepEqual(view.rows.map((row) => row.kind), ['target']);

    view.expandedTargets.add(view.rows[0].id);
    view._buildRows();
    assert.deepEqual(view.rows.map((row) => row.kind), ['target', 'track']);

    view.expandedTracks.add(view.rows[1].id);
    view._buildRows();
    assert.deepEqual(view.rows.map((row) => row.kind), ['target', 'track', 'component', 'component', 'component']);
});

test('Action Editor uses the engine modal for destructive confirmations', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');

    assert.match(panel, /window\.EditorModal/);
    assert.match(panel, /editorModal\.confirm\(title, message, true\)/);
    assert.doesNotMatch(panel, /window\.confirm\s*\(/);
});

test('Action Editor groups toolbar actions into File and Edit menus', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');

    assert.match(panel, /createToolbarMenu\('File'\)/);
    assert.match(panel, /createToolbarMenu\('Edit'\)/);
    assert.match(panel, /\[saveButton, reloadButton, revertButton\]/);
    assert.match(panel, /\[undoButton, redoButton, copyButton, pasteButton, deleteButton, frameButton\]/);
});

test('Action Editor exposes consecutive duplicate key cleanup for selected channels', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');

    assert.match(panel, /Clean Repeated/);
    assert.match(panel, /model\.removeConsecutiveDuplicateKeys\(selectedTrackIndices\(\)\)/);
});
