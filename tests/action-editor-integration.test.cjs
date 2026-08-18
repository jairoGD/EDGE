const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const root = path.resolve(__dirname, '..');

function read(relativePath) {
    return fs.readFileSync(path.join(root, relativePath), 'utf8');
}

async function loadActionTimelineModule() {
    return loadEsmModuleFromRepo('engine/editor/animation/ActionTimelineView.js');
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
    assert.match(panel, /previewBoundTargetAtTime\(time\)/);
    assert.match(panel, /applyActionTargetPreview/);
});

test('Action Graph Editor supports wheel zoom from the left edge and free middle-button pan', () => {
    const timeline = read('engine/editor/animation/ActionTimelineView.js');

    assert.match(timeline, /if \(!allowHorizontalZoom\) return;/);
    assert.match(timeline, /const leftEdgeTime = this\.canvasScroll\.scrollLeft \/ oldPixelsPerSecond;/);
    assert.match(timeline, /leftEdgeTime \* this\.pixelsPerSecond/);
    assert.match(timeline, /event\.button === 1/);
    assert.match(timeline, /kind: 'graph-pan'/);
    assert.match(timeline, /this\.drag\.startScrollLeft - deltaX/);
    assert.match(timeline, /const valueOffset = \(deltaY \/ viewportHeight\) \* this\.drag\.rangeSpan;/);
    assert.match(timeline, /this\.graphRangeManual = true;/);
});

test('Action Dope Sheet supports horizontal wheel zoom', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    view.mode = 'dope';
    view.model = { document: { duration: 1, tracks: [] } };
    view.currentTime = 0;
    view.timelineExtent = 1;
    view.fps = 60;
    view.rowHeight = 24;
    view.rows = [];
    view.pixelsPerSecond = 180;
    view.canvasScroll = { scrollLeft: 90, clientWidth: 800, clientHeight: 400 };
    view.renderCanvas = () => {};
    view._drawRuler = () => {};
    let prevented = false;

    view._onTimelineWheel({
        ctrlKey: false,
        metaKey: false,
        deltaY: -120,
        preventDefault() { prevented = true; }
    }, true);

    assert.equal(prevented, true);
    assert.ok(view.pixelsPerSecond > 180);
    assert.ok(view.canvasScroll.scrollLeft > 90);
});

test('Action Dope Sheet caps zoom before the canvas exceeds browser limits', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    view.mode = 'dope';
    view.model = { document: { duration: 120, tracks: [] } };
    view.currentTime = 0;
    view.timelineExtent = 120;
    view.fps = 24;
    view.rowHeight = 24;
    view.rows = Array.from({ length: 80 }, () => ({}));
    view.pixelsPerSecond = 1200;
    view.canvasScroll = { scrollLeft: 0, clientWidth: 1600, clientHeight: 500 };
    view.renderCanvas = () => {};
    view._drawRuler = () => {};

    view._onTimelineWheel({
        ctrlKey: false,
        metaKey: false,
        deltaY: -1000,
        preventDefault() {}
    }, true);

    const metrics = view._getCanvasMetrics();
    assert.ok(Math.ceil(metrics.duration * view.pixelsPerSecond) <= metrics.maximumWidth);
    assert.ok(metrics.maximumWidth <= 32760);
    assert.ok(metrics.maximumWidth * metrics.height <= 16_777_216);
});

test('Action playhead snaps exactly to imported key times', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const importedKeyTime = Math.fround(1 / 65);
    const view = Object.create(ActionTimelineView.prototype);
    view.model = { document: { tracks: [{ times: [0, importedKeyTime] }] } };
    view.fps = 60;
    view.snap = true;

    assert.equal(view._snapTime(importedKeyTime), importedKeyTime);
});

test('Action timeline resets its cached end after final key deletion', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    view.model = { document: { duration: 1, tracks: [] } };
    view.currentTime = 2;
    view.timelineExtent = 5;
    view.renderCanvas = () => {};
    let notifiedTime = null;
    view.onCurrentTimeChange = (time) => { notifiedTime = time; };

    view.resetTimelineEnd({ clampCurrentTime: true });

    assert.equal(view.currentTime, 1);
    assert.equal(view.timelineExtent, 1);
    assert.equal(notifiedTime, 1);
});

test('Action Editor resets playback end after completing a keyframe drag', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');

    assert.match(panel, /onChange: \(\) => renderAfterMutation\(\{ resetTimelineEnd: true \}\)/);
});

test('Action Editor supports vertical timeline zoom and a Dope Sheet summary channel', async () => {
    const timelineSource = read('engine/editor/animation/ActionTimelineView.js');
    assert.match(timelineSource, /event\.ctrlKey \|\| event\.metaKey/);
    assert.match(timelineSource, /this\.rowHeight = clamp\(this\.rowHeight \* zoomFactor, 14, 64\)/);
    assert.match(timelineSource, /kind: 'summary'/);
    assert.match(timelineSource, /_getSummaryKeyGroups\(\)/);

    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    view.model = {
        document: {
            tracks: [
                { times: [0, 1], values: [0, 1] },
                { times: [0, 0.5, 1], values: [2, 3, 4] }
            ]
        }
    };
    const groups = view._getSummaryKeyGroups();
    assert.deepEqual(groups.map((group) => group.time), [0, 0.5, 1]);
    assert.equal(groups[0].refs.length, 2);
    assert.equal(groups[2].refs.length, 2);
});

test('Action Editor toggles playback with Alt+A', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    assert.match(panel, /event\.altKey && !command && key === 'a'/);
    assert.match(panel, /togglePlayback\(\)/);
});

test('Action Editor playhead can move beyond the final keyframe', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    view.model = { document: { duration: 1, tracks: [] } };
    view.fps = 30;
    view.snap = true;
    view.currentTime = 0;
    view.timelineExtent = 1;
    view.renderCanvas = () => {};
    view.onCurrentTimeChange = () => {};

    view.setCurrentTime(4.25);
    assert.equal(view.currentTime, 4.266666666666667);
    assert.equal(view.timelineExtent, view.currentTime);
    view.setCurrentTime(0.025, { snap: false });
    assert.equal(view.currentTime, 0.025);
    view.setCurrentTime(-10);
    assert.equal(view.currentTime, 0);
    assert.equal(view.timelineExtent, 4.266666666666667);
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

test('Action Editor channel toggles support exclusive and shift selection', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    view.activeChannels = new Set(['track:8:0']);
    const positionRow = {
        channelDefinition: { name: '.position' },
        track: {
            components: [
                { trackIndex: 0, componentIndex: 0 },
                { trackIndex: 0, componentIndex: 1 },
                { trackIndex: 0, componentIndex: 2 }
            ]
        }
    };
    const scaleRow = {
        channelDefinition: { name: '.scale' },
        track: {
            components: [
                { trackIndex: 1, componentIndex: 0 },
                { trackIndex: 1, componentIndex: 1 },
                { trackIndex: 1, componentIndex: 2 }
            ]
        }
    };

    view._selectTrackChannels(positionRow, false);
    assert.deepEqual(Array.from(view.activeChannels), ['track:0:0', 'track:0:1', 'track:0:2']);
    view._selectTrackChannels(scaleRow, true);
    assert.deepEqual(Array.from(view.activeChannels), [
        'track:0:0', 'track:0:1', 'track:0:2',
        'track:1:0', 'track:1:1', 'track:1:2'
    ]);
    view._selectTrackChannels(positionRow, true);
    assert.deepEqual(Array.from(view.activeChannels), ['track:1:0', 'track:1:1', 'track:1:2']);
});

test('Action Editor renders explicit keying toggles beside channels', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    const timeline = read('engine/editor/animation/ActionTimelineView.js');

    assert.match(panel, /action-timeline-channel-toggle/);
    assert.match(timeline, /Shift-click to add or remove it from the keying set/);
    assert.match(timeline, /_selectTrackChannels\(row, event\.shiftKey \|\| event\.ctrlKey \|\| event\.metaKey\)/);
});

test('Action Editor consumes keyframe shortcuts before they reach other panels', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');

    assert.match(panel, /event\.stopImmediatePropagation\(\)/);
    assert.match(panel, /key === 'delete' \|\| key === 'backspace'/);
    assert.match(panel, /consumeShortcut\(\);\s*\n\s*if \(model\.deleteKeys\(\)\)/);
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

test('Action Editor binds scene objects and widgets with compatible animation channels', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    const binding = read('engine/editor/animation/ActionTargetBinding.js');

    assert.match(panel, /targetLabel\.append\('Target'\)/);
    assert.match(panel, /Scene Objects/);
    assert.match(panel, /GUI Widgets/);
    assert.match(panel, /validateActionTargetCompatibility/);
    assert.match(panel, /Insert Key/);
    assert.match(panel, /model\.insertKeyframes\(entries, currentTime\)/);
    assert.match(binding, /boneMatch = targetName\.match/);
    assert.match(binding, /WIDGET_PROPERTIES/);
});

test('Action Editor keeps animated widget values in the live widget state', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    const widgetBranchStart = panel.indexOf("if (boundTarget.kind === 'widget')", panel.indexOf('function previewBoundTargetAtTime'));
    const objectBranchStart = panel.indexOf('if (!hasVisibleViewport())', widgetBranchStart);
    const widgetBranch = panel.slice(widgetBranchStart, objectBranchStart);

    assert.match(widgetBranch, /applyActionTargetPreview\(model\.document, availableChannels, time\)/);
    assert.match(widgetBranch, /previewActionTargetWidget/);
    assert.doesNotMatch(widgetBranch, /restoreActionTargetState/);
});

test('Action Editor provides Play and Loop timeline playback', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');

    assert.match(panel, /createButton\('Play', 'Play the action from the current frame \(Alt\+A\)'\)/);
    assert.match(panel, /Stop action playback \(Alt\+A\)/);
    assert.match(panel, /loopLabel\.append\(loopInput, 'Loop'\)/);
    assert.match(panel, /loopInput\.checked = true/);
    assert.match(panel, /window\.requestAnimationFrame\(playbackTick\)/);
    assert.match(panel, /if \(loopInput\.checked\)/);
    assert.match(panel, /timelineView\.setCurrentTime\(duration, \{ snap: false \}\)/);
    assert.match(panel, /onScrubStart: stopPlayback/);
    assert.ok(panel.indexOf('fpsLabel,\n        frameLabel,\n        playButton,\n        loopLabel') >= 0);
});

test('Action Editor FPS controls preview playback speed', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');

    assert.match(panel, /let playbackReferenceFps = 60;/);
    assert.match(panel, /return selectedFps \/ Math\.max\(1, playbackReferenceFps\);/);
    assert.match(panel, /playbackTime \+= delta \* getPlaybackRate\(\);/);
    assert.match(panel, /playbackReferenceFps = fps;/);
});

test('Action Editor target picker keeps its search field above the filtered list', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');

    assert.match(panel, /targetPickerSearchInput\.placeholder = 'Search objects or widgets\.\.\.'/);
    assert.match(panel, /targetPickerMenu\.append\(targetPickerSearchInput, targetPickerList\)/);
    assert.match(panel, /entry\.label\.toLowerCase\(\)\.includes\(searchQuery\)/);
    assert.match(panel, /targetPickerSearchInput\.addEventListener\('input'/);
    assert.doesNotMatch(panel, /const targetSelect = document\.createElement\('select'\)/);
});

test('Action Editor eyedropper binds selections from the 3D View and GUI Editor', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');

    assert.match(panel, /action-editor-target-eyedrop/);
    assert.match(panel, /eyedropper\.svg/);
    assert.match(panel, /window\.getSingleSelectedUUID/);
    assert.match(panel, /guiEditor\?\.selectedInterfaceId/);
    assert.match(panel, /guiEditor\?\.selectedWidgetId/);
    assert.match(panel, /closest\('\.panel-gui-editor-container'\)/);
    assert.match(panel, /closest\('#panel-viewport-container'\)/);
    assert.match(panel, /document\.addEventListener\('click', onTargetEyedropDocumentClick, true\)/);
    assert.match(panel, /setBoundTarget\(targetKey\)/);
});

test('Action Graph Editor draws and edits free Smooth handles', () => {
    const timeline = read('engine/editor/animation/ActionTimelineView.js');

    assert.match(timeline, /getActionCurveControlPoint/);
    assert.match(timeline, /_findGraphHandleHit\(point\)/);
    assert.match(timeline, /kind: 'handle'/);
    assert.match(timeline, /this\.model\.setCurveHandle/);
    assert.match(timeline, /context\.lineTo\(handleX, handleY\)/);
});
