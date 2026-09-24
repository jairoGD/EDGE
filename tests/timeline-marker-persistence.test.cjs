const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('Utility markers normalize, display frame fallback, and support scene undo and redo', async () => {
    const { normalizeTimelineMarkers } = await loadEsmModuleFromRepo('engine/shared/TimelineMarkerTrack.js');
    const { TimelineMarkerCommand } = await loadEsmModuleFromRepo('engine/editor/animation/TimelineMarkerCommand.js');
    const engine = { currentScenePath: 'C:/Demo/stage2.scene', timelineMarkers: [], timelineMarkerListeners: new Set() };
    let changes = 0;
    engine.timelineMarkerListeners.add(() => { changes++; });
    const add = new TimelineMarkerCommand(engine, [{ id: 'point', frame: 12.6 }], 'Add Timeline Marker');
    add.execute();
    assert.deepEqual(engine.timelineMarkers, [{ id: 'point', frame: 13, name: '' }]);
    const rename = new TimelineMarkerCommand(engine, [{ id: 'point', frame: 13, name: 'Grab ball' }], 'Rename Timeline Marker');
    rename.execute();
    assert.equal(engine.timelineMarkers[0].name, 'Grab ball');
    rename.undo();
    assert.equal(engine.timelineMarkers[0].name, '');
    add.undo();
    assert.deepEqual(engine.timelineMarkers, []);
    assert.equal(changes, 4);
    assert.deepEqual(normalizeTimelineMarkers([{ id: 'later', frame: 20 }, { id: 'earlier', frame: 2 }]).map((m) => m.id), ['earlier', 'later']);
});

test('Utility markers are scene data and have a dedicated timeline interaction', () => {
    const root = path.resolve(__dirname, '..');
    const engine = fs.readFileSync(path.join(root, 'engine/core/Engine.js'), 'utf8');
    const panel = fs.readFileSync(path.join(root, 'engine/editor/animation/ActionEditorPanel.js'), 'utf8');
    const view = fs.readFileSync(path.join(root, 'engine/editor/animation/ActionTimelineView.js'), 'utf8');
    assert.match(engine, /timelineMarkers: normalizeTimelineMarkers\(this\.timelineMarkers\)/);
    assert.match(engine, /this\.timelineMarkers = normalizeTimelineMarkers\(json\?\.timelineMarkers\)/);
    assert.match(panel, /key === 'm'[\s\S]*?isPointerOverTimeline\(\)/);
    assert.match(panel, /createMenuItem\('Add Marker'/);
    assert.match(view, /onTimelineMarkerRename\(marker\.id\)/);
    assert.match(view, /marker\.name \|\| String\(marker\.frame\)/);
});
