const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('Camera marker edits support scene history undo and redo without writing files', async () => {
    const { CameraMarkerCommand } = await loadEsmModuleFromRepo('engine/editor/animation/CameraMarkerCommand.js');
    const engine = { currentScenePath: 'C:/Demo/stage2.scene', cameraMarkers: [], cameraMarkerListeners: new Set() };
    let changes = 0;
    engine.cameraMarkerListeners.add(() => { changes++; });
    const add = new CameraMarkerCommand(engine, [{ id: 'cut', frame: 24, cameraId: 'camera-1' }], 'Add Camera Marker');
    add.execute();
    assert.deepEqual(engine.cameraMarkers, [{ id: 'cut', frame: 24, cameraId: 'camera-1' }]);
    const move = new CameraMarkerCommand(engine, [{ id: 'cut', frame: 48, cameraId: 'camera-1' }], 'Move Camera Marker');
    move.execute();
    assert.equal(engine.cameraMarkers[0].frame, 48);
    move.undo();
    assert.equal(engine.cameraMarkers[0].frame, 24);
    add.undo();
    assert.deepEqual(engine.cameraMarkers, []);
    add.execute();
    assert.equal(engine.cameraMarkers[0].frame, 24);
    assert.equal(changes, 5);
});

test('Camera markers serialize in scene data and render reads live scene state', () => {
    const root = path.resolve(__dirname, '..');
    const engine = fs.readFileSync(path.join(root, 'engine/core/Engine.js'), 'utf8');
    const render = fs.readFileSync(path.join(root, 'engine/editor/animation/AnimationRenderMenuController.js'), 'utf8');
    const panel = fs.readFileSync(path.join(root, 'engine/editor/animation/ActionEditorPanel.js'), 'utf8');
    const save = fs.readFileSync(path.join(root, 'engine/editor/project/ProjectSaveController.js'), 'utf8');
    assert.match(engine, /cameraMarkers: normalizeCameraMarkers\(this\.cameraMarkers\)/);
    assert.match(engine, /this\.cameraMarkers = normalizeCameraMarkers\(json\?\.cameraMarkers\)/);
    assert.match(render, /const cameraMarkers = engine\.cameraMarkers \|\| \[\]/);
    assert.match(panel, /window\.historyRef\.execute\(command\)/);
    assert.match(save, /serializeScene = [\s\S]*?engine\.toJSON\(\)/);
    assert.match(save, /sceneJson = [\s\S]*?serializeScene\(\)/);
    assert.doesNotMatch(panel, /setCameraMarkers\(scenePath/);
});
