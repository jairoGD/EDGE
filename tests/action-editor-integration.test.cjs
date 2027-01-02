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

test('IK handler channel changes are detected without selecting the handler', async () => {
    const {
        areActionTargetIKChannelsCurrent,
        extendActionTargetState
    } = await loadEsmModuleFromRepo('engine/editor/animation/ActionTargetBinding.js');
    let activeHandles = [];
    const descriptor = { kind: 'object', getEditorIKHandles: () => activeHandles };
    const oldChannels = [{ name: '.ik[Hand][target].position', inactiveIK: true }];
    assert.equal(areActionTargetIKChannelsCurrent(descriptor, oldChannels), true);

    const handle = {
        uuid: 'editor-ik-handle:rig:Hand:target', isEditorIKHandle: true,
        mesh: {}, editorIKBoneName: 'Hand', editorIKHandleType: 'target'
    };
    activeHandles = [handle];
    assert.equal(areActionTargetIKChannelsCurrent(descriptor, oldChannels), false);
    const activeChannels = [{ name: '.ik[Hand][target].position', ikHandle: handle, read: () => [3, 4, 5], write() {} }];
    assert.equal(areActionTargetIKChannelsCurrent(descriptor, activeChannels), true);
    assert.deepEqual(extendActionTargetState([], activeChannels).map((entry) => entry.values), [[3, 4, 5]]);
    activeHandles = [];
    assert.equal(areActionTargetIKChannelsCurrent(descriptor, activeChannels), false);
});

test('Action picker search preserves file types when names match', async () => {
    const { getActionPickerEntries } = await loadEsmModuleFromRepo('engine/editor/animation/ActionEditorActionPicker.js');
    const paths = [
        'C:/Project/actions/chrono_idle.action',
        'C:/Project/actions/chrono_idle.actionsrc',
        'C:/Project/actions/hero_walk.actionsrc'
    ];
    assert.deepEqual(getActionPickerEntries(paths, 'CHRONO').map(({ name, extension }) => ({ name, extension })), [
        { name: 'chrono_idle', extension: 'action' },
        { name: 'chrono_idle', extension: 'actionsrc' }
    ]);
    assert.deepEqual(getActionPickerEntries(paths, 'walk').map(({ name }) => name), ['hero_walk']);
});

test('Action Editor is registered as a panel with a dedicated factory', () => {
    const manager = read('engine/editor/ui/PanelManager.js');
    const panels = read('engine/editor/ui/Panels.js');

    assert.match(manager, /actioneditor:\s*Object\.freeze\(\{ width:/);
    assert.match(manager, /actioneditor:\s*'Action Editor'/);
    assert.match(panels, /type === 'actioneditor'/);
    assert.match(panels, /createActionEditorPanelContent/);
});

test('Camera marker lane is hidden without markers and empty Actions retain the New Action view', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    view.cameraMarkers = [];
    view.markerLane = { hidden: false };
    view.timelineExtent = 0;
    view.fps = 60;
    view.selectedCameraMarkerId = '';
    view.renderCanvas = () => {};
    view.setCameraMarkers([]);
    assert.equal(view.markerLane.hidden, true);
    view.setCameraMarkers([{ id: 'cut', frame: 12, cameraId: 'camera' }]);
    assert.equal(view.markerLane.hidden, false);

    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    assert.match(panel, /if \(!model\.document\) \{\s*workspace\.appendChild\(emptyState\);\s*timelineView = null;\s*return;/);
    assert.doesNotMatch(panel, /has-empty-timeline/);
});

test('persistent animation service loads bindings without forcing poses outside the Action Editor', () => {
    const dependencies = read('engine/editor/app/EditorStartupInteractionBootstrapDependencies.js');
    const bootstrap = read('engine/editor/app/EditorInteractionBootstrapController.js');
    const service = read('engine/editor/animation/ActionEditorSceneAnimationService.js');
    assert.match(dependencies, /createActionEditorSceneAnimationService/);
    assert.match(bootstrap, /createActionEditorSceneAnimationServiceRef/);
    assert.match(service, /requestAnimationFrame\(frame\)/);
    assert.match(service, /bindings\.forEach\(restoreBinding\)/);
    assert.doesNotMatch(service, /refresh\([^)]*\)\.then\(\(\) => evaluate/);
    assert.doesNotMatch(service, /if \(!panelActive && !getEngine\(\)\?\.isPlaying\) evaluate/);
});

test('Bake Motion to Children resolves direct bones and external IK handlers generically', async () => {
    const { collectDirectActionTransformChildren } = await loadEsmModuleFromRepo(
        'engine/editor/animation/ActionEditorPanel.js'
    );
    const root = { name: 'Root' };
    const pelvis = { name: 'Pelvis', parent: root };
    const spine = { name: 'Spine', parent: pelvis };
    const handler = { name: 'IK Foot' };
    const makeChannel = (targetLabel, object, property, parent, kind = 'bone') => ({
        name: `${targetLabel}.${property}`,
        type: property === 'quaternion' ? 'quaternion' : 'vector',
        property,
        targetLabel,
        isTransformChannel: true,
        transformTarget: object,
        transformTargetKind: kind,
        getTransformParent: () => parent
    });
    const channels = [
        makeChannel('Root', root, 'position', null),
        makeChannel('Root', root, 'quaternion', null),
        makeChannel('Pelvis', pelvis, 'position', root),
        makeChannel('Spine', spine, 'position', pelvis),
        makeChannel('Foot IK Target', handler, 'position', root, 'ik-handler')
    ];

    const relationship = collectDirectActionTransformChildren(channels, 'Root');
    assert.equal(relationship.source.object, root);
    assert.deepEqual(relationship.children.map((entry) => entry.label), ['Pelvis', 'Foot IK Target']);
});

test('Bake Motion to Children replaces only its frame range and marks baked segments linear', async () => {
    const { replaceBakedActionTrackRange } = await loadEsmModuleFromRepo(
        'engine/editor/animation/ActionEditorPanel.js'
    );
    const clip = {
        tracks: [{
            name: 'Pelvis.position',
            type: 'vector',
            interpolation: 2302,
            times: [-1, 0, 1, 2, 3],
            values: [
                -1, 0, 0,
                0, 0, 0,
                1, 0, 0,
                2, 0, 0,
                3, 0, 0
            ]
        }]
    };
    replaceBakedActionTrackRange(clip, [{
        name: 'Pelvis.position',
        type: 'vector',
        times: [0, 2],
        values: [10, 0, 0, 20, 0, 0]
    }], 0, 2);

    assert.deepEqual(clip.tracks[0].times, [-1, 0, 2, 3]);
    assert.deepEqual(clip.tracks[0].values, [-1, 0, 0, 10, 0, 0, 20, 0, 0, 3, 0, 0]);
    assert.deepEqual(clip.tracks[0].edgeKeyInterpolations, [null, 2301, 2301, null]);
});

test('Bake Motion to Children track replacement commits as one undo and redo step', async () => {
    const { replaceBakedActionTrackRange } = await loadEsmModuleFromRepo(
        'engine/editor/animation/ActionEditorPanel.js'
    );
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const model = new ActionClipModel({
        name: 'Root Motion',
        duration: 2,
        tracks: [{ name: 'Root.position', type: 'vector', times: [0, 2], values: [0, 0, 0, 5, 0, 0] }]
    });
    assert.equal(model.beginTransaction(), true);
    model.previewTransaction((clip) => replaceBakedActionTrackRange(clip, [
        { name: 'Root.position', type: 'vector', times: [0, 2], values: [0, 0, 0, 0, 0, 0] },
        { name: 'Pelvis.position', type: 'vector', times: [0, 2], values: [0, 0, 0, 5, 0, 0] }
    ], 0, 2));
    assert.equal(model.commitTransaction(), true);
    assert.equal(model.undoStack.length, 1);
    assert.equal(model.document.tracks.length, 2);
    assert.equal(model.undo(), true);
    assert.equal(model.document.tracks.length, 1);
    assert.equal(model.redo(), true);
    assert.equal(model.document.tracks.length, 2);
});

test('Action Dope Sheet exposes Bake Motion to Children with sampled world-matrix compensation and Smart Bake', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    const timeline = read('engine/editor/animation/ActionTimelineView.js');
    const binding = read('engine/editor/animation/ActionTargetBinding.js');
    const ik = read('engine/editor/constraints/EditorIKController.js');

    assert.match(timeline, /onChannelContextMenu/);
    assert.match(panel, /Bake Motion to Children\.\.\./);
    assert.match(panel, /child\.object\.matrixWorld\.clone\(\)/);
    assert.match(panel, /inverseSourceWorld/);
    assert.match(panel, /simplifyBakedTrack/);
    assert.match(panel, /model\.beginTransaction\(\)/);
    assert.match(binding, /channel\.transformTarget = source/);
    assert.match(ik, /getEditorAnimationParent\(\)/);
    assert.match(ik, /getEditorAnimationWorldMatrix\(\)/);
});

test('Double-clicking an action asset opens and loads the Action Editor', () => {
    const source = read('engine/editor/assets/AssetDirectoryController.js');
    const panel = read('engine/editor/animation/ActionEditorPanel.js');

    assert.match(source, /ext === 'action'/);
    assert.match(source, /openPanel\('actioneditor'/);
    assert.match(source, /openActionPath: filePath/);
    assert.match(source, /uiActionEditorLoad\(filePath\)/);
    assert.match(panel, /panel\?\.options\?\.openActionPath/);
    assert.ok(panel.indexOf('if (startupRequestedPath)') < panel.indexOf('await syncActionFromSelectedTarget();'));
    assert.match(panel, /if \(!startupComplete\) \{\s*startupRequestedPath = normalizedPath;/);
});

test('Action Editor keeps the evaluated pose through deselection and empty source ranges', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    const source = read('engine/editor/animation/ActionSourceModel.js');
    const noSelectionBranchStart = panel.indexOf('if (!context) {', panel.indexOf('async function syncActionFromSelectedTarget'));
    const noSelectionBranchEnd = panel.indexOf('\n        }', noSelectionBranchStart);
    const noSelectionBranch = panel.slice(noSelectionBranchStart, noSelectionBranchEnd);

    assert.doesNotMatch(noSelectionBranch, /clearLoadedAction|setBoundTarget/);
    assert.doesNotMatch(panel, /restoreBoundTargetPreview/);
    assert.match(panel, /function releaseBoundTargetPreview\(options = \{\}\)/);
    assert.doesNotMatch(source, /entry\.channel\.write\(entry\.values\)/);
});

test('Action Editor does not resample the timeline when only the selected bone changes', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    const syncStart = panel.indexOf('async function syncActionFromSelectedTarget');
    const syncEnd = panel.indexOf('async function chooseActionForSelectedTarget', syncStart);
    const selectionSync = panel.slice(syncStart, syncEnd);
    const sameActionStart = selectionSync.indexOf("normalizePath(associatedPath).toLowerCase() === normalizePath(currentPath).toLowerCase()");
    const sameActionBranch = selectionSync.slice(sameActionStart);

    assert.match(sameActionBranch, /if \(boundTargetKey !== context\.descriptor\.key\)/);
    assert.match(sameActionBranch, /refreshBoundTargetChannels\(false\)/);
    assert.doesNotMatch(sameActionBranch, /previewBoundTargetAtTime/);
    assert.match(panel, /if \(options\.evaluatePose !== false && \(targetChanged \|\| options\.evaluatePose === true\)\) \{\s*previewBoundTargetAtTime/);
});

test('Action Editor preserves an unkeyed pose across object selection until timeline time changes', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    const syncStart = panel.indexOf('async function syncActionFromSelectedTarget');
    const syncEnd = panel.indexOf('async function chooseActionForSelectedTarget', syncStart);
    const selectionSync = panel.slice(syncStart, syncEnd);
    const globalTimeStart = panel.indexOf('const onGlobalTimelineTime');
    const globalTimeEnd = panel.indexOf('globalTimelineState.listeners.add', globalTimeStart);
    const globalTimeHandler = panel.slice(globalTimeStart, globalTimeEnd);

    assert.match(selectionSync, /clearLoadedAction\(\{ evaluatePose: false \}\)/);
    assert.match(selectionSync, /setBoundTarget\(context\.descriptor\.key, \{ silent: true, evaluatePose: false \}\)/);
    assert.match(selectionSync, /loadAction\(associatedPath, \{[\s\S]*evaluatePose: false/);
    assert.match(panel, /const preservedAnimationSnapshot = options\.evaluatePose === false/);
    assert.match(panel, /binding\.object === candidate\.object/);
    assert.match(panel, /boundTargetPreviewSnapshot = preservedAnimationSnapshot/);
    assert.match(panel, /if \(options\.evaluatePose !== false\) previewBoundTargetAtTime\(timelineView\.currentTime\)/);
    assert.match(globalTimeHandler, /previewBoundTargetAtTime\(time\)/);
});

test('Action Editor preserves evaluated Child Of properties while changing object selection', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    const releaseStart = panel.indexOf('function releaseBoundTargetPreview');
    const releaseEnd = panel.indexOf('function ensureBoundTargetPreviewSnapshot', releaseStart);
    const release = panel.slice(releaseStart, releaseEnd);
    const selectionStart = panel.indexOf('async function syncActionFromSelectedTarget');
    const selectionEnd = panel.indexOf('async function chooseActionForSelectedTarget', selectionStart);
    const selectionSync = panel.slice(selectionStart, selectionEnd);

    assert.match(release, /options\.preservePropertyState !== true/);
    assert.match(selectionSync, /evaluatePose: false/);
    assert.match(panel, /releaseBoundTargetPreview\(\{ preservePropertyState: options\.evaluatePose === false, preserveConstraintEnabled: true \}\)/);
    assert.match(panel, /prepareActionEditorForGameplay[\s\S]*restorePropertyPreviews\(\)/);
});

test('Action Editor exposes Dope Sheet, Graph Editor, and key editing controls', () => {
    const source = read('engine/editor/animation/ActionEditorPanel.js');

    assert.match(source, /Dope Sheet/);
    assert.match(source, /Graph Editor/);
    assert.match(source, /model\.copyKeys\(/);
    assert.match(source, /timelineView\?\.deleteSelection\(/);
    assert.match(source, /model\.setInterpolation\(/);
    assert.match(source, /actionWorkingSet\.save\(/);
});

test('Action Editor keeps unsaved Actions in a shared working set while selection changes', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    const workingSet = read('engine/editor/animation/ActionEditorWorkingSet.js');
    const projectSave = read('engine/editor/project/ProjectSaveController.js');

    assert.match(panel, /actionWorkingSet\.get\(normalizedPath\)/);
    assert.match(panel, /model = workingEntry\.model/);
    assert.doesNotMatch(panel, /Discard unsaved changes to the current animation/);
    assert.doesNotMatch(panel, /Discard unsaved changes to \$\{getFilename\(currentPath\)\}/);
    assert.match(panel, /saveDirtyActions\(\)/);
    assert.match(workingSet, /getPreviewData\(path\)/);
    assert.match(workingSet, /saveAll\(fetchRef, options = \{\}\)/);
    assert.match(projectSave, /getActionEditorWorkingSet\(windowRef\)\.saveAll/);
    assert.match(projectSave, /\{ projectRoot, includeProject: true \}/);
});

test('Action Source exposes constraint property strips with modal timeline editing', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    const timeline = read('engine/editor/animation/ActionTimelineView.js');
    const inspector = read('engine/editor/inspector/LogicInspectorBindingController.js');
    const registry = read('engine/editor/animation/BoneConstraintPropertyRegistry.js');

    assert.match(inspector, /Set Animation Strip/);
    assert.match(inspector, /uiActionEditorSetPropertyStrip/);
    assert.match(inspector, /constraintId/);
    assert.match(panel, /evaluateActionSourcePropertyStrips/);
    assert.match(panel, /applyBoneConstraintAnimatedProperty/);
    assert.match(registry, /registerBoneConstraintPropertyAdapter\('childOf'/);
    assert.match(registry, /influence:\s*\{ type: 'number' \}/);
    assert.match(panel, /restorePropertyPreviews/);
    assert.match(timeline, /kind:\s*'property-strip'/);
    assert.match(timeline, /previewPropertyStripTransform/);
    assert.match(timeline, /startScaleSelection/);
    assert.match(timeline, /startDuplicateSelection/);
    assert.match(timeline, /deletePropertyStrips/);
});

test('Constraint strip endpoints hit resize handles while the middle keeps move', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    view.rowHeight = 24;
    view.timelineStart = 0;
    view.pixelsPerSecond = 100;
    view.rows = [{
        kind: 'property-strip',
        propertyChannel: { id: 'constraint', strips: [{ id: 'strip', start: 1, end: 3, enabled: true }] }
    }];
    assert.equal(view._findDopeHit({ x: 101, y: 12 }).propertyStripEdge, 'start');
    assert.equal(view._findDopeHit({ x: 299, y: 12 }).propertyStripEdge, 'end');
    assert.equal(view._findDopeHit({ x: 200, y: 12 }).propertyStripEdge, null);
});

test('Action Editor presents smooth curve interpolation as Bezier', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    const timeline = read('engine/editor/animation/ActionTimelineView.js');
    const model = read('engine/editor/animation/ActionClipModel.js');

    assert.match(panel, /\['smooth', 'Bezier'\]/);
    assert.match(panel, /selectedTracks\.some\(\(track\) => getSupportedTrackInterpolations\(track\)\.includes\(mode\)\)/);
    assert.match(timeline, /'BEZIER'/);
    assert.match(model, /interpolation: INTERPOLATION_SMOOTH/);
});

test('Action Editor exposes Blender-style B, G, and S keyframe operations', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    const timeline = read('engine/editor/animation/ActionTimelineView.js');

    assert.match(panel, /key === 'b'/);
    assert.match(panel, /startBoxSelection\(\{/);
    assert.match(panel, /key === 'g'/);
    assert.match(panel, /startMoveSelection\(\)/);
    assert.match(panel, /key === 's'/);
    assert.match(panel, /startScaleSelection\(\)/);
    assert.match(timeline, /kind: 'box-select'/);
    assert.match(timeline, /confirmModalOperation\(\)/);
    assert.match(timeline, /cancelModalOperation\(\)/);
});

test('Action key scaling uses the timeline playhead as its pivot', async () => {
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const { ActionTimelineView } = await loadActionTimelineModule();
    const model = new ActionClipModel({
        name: 'Playhead scale',
        duration: 2,
        tracks: [{ name: 'Hip.position', type: 'vector', times: [1, 2], values: [0, 0, 0, 1, 0, 0] }]
    });
    model.setSelection([
        { trackIndex: 0, keyIndex: 0, componentIndex: null },
        { trackIndex: 0, keyIndex: 1, componentIndex: null }
    ]);
    const view = Object.create(ActionTimelineView.prototype);
    view.model = model;
    view.currentTime = 0.25;
    view.drag = null;
    view.boxSelectArmed = false;
    view.modalTransform = null;
    view.lastPointerPoint = { x: 100, y: 20 };
    view.pixelsPerSecond = 100;
    view.canvas = { height: 100, classList: { add() {}, remove() {} } };
    view.renderCanvas = () => {};
    view._timeToX = (time) => time * view.pixelsPerSecond;

    assert.equal(view.startScaleSelection(), true);
    assert.equal(view.modalTransform.pivotTime, 0.25);
});

test('S accepts an exact numeric factor and Graph Editor X/Y constraints', async () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    assert.match(panel, /timelineView\?\.handleScaleInputKey\(event\.key\)/);
    assert.ok(panel.indexOf('handleScaleInputKey(event.key)') < panel.indexOf("key === 'delete'"));
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const { ActionTimelineView } = await loadActionTimelineModule();
    for (const [mode, axis, expectedTimes, expectedValues] of [
        ['dope', null, [2, 4], [0, 2]],
        ['graph', null, [2, 4], [-1, 3]],
        ['graph', 'x', [2, 4], [0, 2]],
        ['graph', 'y', [1, 2], [-1, 3]]
    ]) {
        const model = new ActionClipModel({
            name: 'Numeric scale', duration: 2,
            tracks: [{ name: '.x', type: 'number', times: [1, 2], values: [0, 2], interpolation: 'smooth' }]
        });
        model.setSelection([
            { trackIndex: 0, keyIndex: 0, componentIndex: 0 },
            { trackIndex: 0, keyIndex: 1, componentIndex: 0 }
        ]);
        const view = Object.create(ActionTimelineView.prototype);
        view.mode = mode;
        view.model = model;
        view.currentTime = 0;
        view.lastPointerPoint = { x: 100, y: 100 };
        view.pixelsPerSecond = 100;
        view.graphRange = { scale: 100 };
        view.canvas = { height: 200, classList: { add() {}, remove() {} } };
        view.renderCanvas = () => {};
        view.render = () => {};
        view.onSelectionChange = () => {};
        view.onChange = () => {};
        view._timeToX = (time) => time * 100;
        assert.equal(view.startScaleSelection(), true);
        if (axis) assert.equal(view.handleScaleInputKey(axis), true);
        assert.equal(view.handleScaleInputKey('2'), true);
        assert.deepEqual(model.document.tracks[0].times, expectedTimes, `${mode} ${axis || 'free'} times`);
        assert.deepEqual(model.document.tracks[0].values, expectedValues, `${mode} ${axis || 'free'} values`);
        assert.equal(view.confirmModalOperation(), true);
        assert.equal(model.undo(), true);
        assert.deepEqual(model.document.tracks[0].times, [1, 2]);
        assert.deepEqual(model.document.tracks[0].values, [0, 2]);
    }
});

test('Graph scale numeric editing replays from the original pose when axis changes', async () => {
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const { ActionTimelineView } = await loadActionTimelineModule();
    const model = new ActionClipModel({
        name: 'Axis switch', duration: 2,
        tracks: [{ name: '.x', type: 'number', times: [1, 2], values: [0, 2], interpolation: 'smooth' }]
    });
    model.setSelection([{ trackIndex: 0, keyIndex: 0, componentIndex: 0 },
        { trackIndex: 0, keyIndex: 1, componentIndex: 0 }]);
    const view = Object.create(ActionTimelineView.prototype);
    view.mode = 'graph';
    view.model = model;
    view.currentTime = 0;
    view.lastPointerPoint = { x: 100, y: 100 };
    view.pixelsPerSecond = 100;
    view.graphRange = { scale: 100 };
    view.canvas = { height: 200, classList: { add() {}, remove() {} } };
    view.renderCanvas = () => {};
    view.render = () => {};
    view.onSelectionChange = () => {};
    view._timeToX = (time) => time * 100;
    view.startScaleSelection();
    view.handleScaleInputKey('2');
    view.handleScaleInputKey('y');
    assert.deepEqual(model.document.tracks[0].times, [1, 2]);
    assert.deepEqual(model.document.tracks[0].values, [-1, 3]);
    view.handleScaleInputKey('x');
    assert.deepEqual(model.document.tracks[0].times, [2, 4]);
    assert.deepEqual(model.document.tracks[0].values, [0, 2]);
    view.handleScaleInputKey('Backspace');
    assert.deepEqual(model.document.tracks[0].times, [1, 2]);
    assert.deepEqual(model.document.tracks[0].values, [0, 2]);
    view.handleScaleInputKey('y');
    view.handleScaleInputKey('-');
    view.handleScaleInputKey('1');
    assert.deepEqual(model.document.tracks[0].times, [1, 2]);
    assert.deepEqual(model.document.tracks[0].values, [2, 0]);
    view.handleScaleInputKey('Backspace');
    view.handleScaleInputKey('Backspace');
    view.handleScaleInputKey('1');
    view.handleScaleInputKey(',');
    view.handleScaleInputKey('5');
    assert.deepEqual(model.document.tracks[0].values, [-0.5, 2.5]);
});

test('Graph Y scale uses horizontal pointer movement around the selected value mean', async () => {
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const { ActionTimelineView } = await loadActionTimelineModule();
    const model = new ActionClipModel({
        name: 'Vertical pointer scale', duration: 3,
        tracks: [{ name: '.x', type: 'number', times: [1, 2, 3], values: [0, 2, 10], interpolation: 'smooth' }]
    });
    model.setSelection([0, 1, 2].map((keyIndex) => ({ trackIndex: 0, keyIndex, componentIndex: 0 })));
    const view = Object.create(ActionTimelineView.prototype);
    view.mode = 'graph';
    view.model = model;
    view.currentTime = 0;
    view.lastPointerPoint = { x: 100, y: 100 };
    view.pixelsPerSecond = 100;
    view.graphRange = { minimum: -1, maximum: 11, scale: 8 };
    view.canvas = { height: 200, classList: { add() {}, remove() {} } };
    view.renderCanvas = () => {};
    view.render = () => {};
    view.onSelectionChange = () => {};
    view._timeToX = (time) => time * 100;
    assert.equal(view.startScaleSelection(), true);
    assert.equal(view.modalTransform.valuePivot, 4);
    assert.equal(view.handleScaleInputKey('y'), true);
    assert.equal(view._previewModalTransform({ x: 180, y: 100 }), true);
    assert.deepEqual(model.document.tracks[0].times, [1, 2, 3]);
    assert.deepEqual(model.document.tracks[0].values, [-4, 0, 16]);
    assert.equal(view._previewModalTransform({ x: 100, y: 20 }), true);
    assert.deepEqual(model.document.tracks[0].values, [0, 2, 10]);
});

test('Graph Y scale remains responsive when selected values fill a tall view', async () => {
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const { ActionTimelineView } = await loadActionTimelineModule();
    const model = new ActionClipModel({
        name: 'Tall graph scale', duration: 2,
        tracks: [{ name: '.x', type: 'number', times: [1, 2], values: [0, 10], interpolation: 'smooth' }]
    });
    model.setSelection([0, 1].map((keyIndex) => ({ trackIndex: 0, keyIndex, componentIndex: 0 })));
    const view = Object.create(ActionTimelineView.prototype);
    view.mode = 'graph';
    view.model = model;
    view.currentTime = 0;
    view.lastPointerPoint = { x: 100, y: 100 };
    view.pixelsPerSecond = 100;
    view.graphRange = { minimum: -1, maximum: 11, scale: 80 };
    view.canvas = { height: 1000, classList: { add() {}, remove() {} } };
    view.renderCanvas = () => {};
    view.render = () => {};
    view.onSelectionChange = () => {};
    view._timeToX = (time) => time * 100;
    assert.equal(view.startScaleSelection(), true);
    assert.equal(view.modalTransform.verticalReferencePixels, 200);
    view.handleScaleInputKey('y');
    view._previewModalTransform({ x: 200, y: 100 });
    assert.deepEqual(model.document.tracks[0].values, [-2.5, 12.5]);
});

test('Graph G moves selected keyframes vertically and commits the change', async () => {
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const { ActionTimelineView } = await loadActionTimelineModule();
    const model = new ActionClipModel({
        name: 'Graph move', duration: 2,
        tracks: [{ name: '.x', type: 'number', times: [1, 2], values: [0, 2], interpolation: 'smooth' }]
    });
    model.setSelection([0, 1].map((keyIndex) => ({ trackIndex: 0, keyIndex, componentIndex: 0 })));
    const view = Object.create(ActionTimelineView.prototype);
    view.mode = 'graph';
    view.model = model;
    view.lastPointerPoint = { x: 100, y: 100 };
    view.pixelsPerSecond = 100;
    view.graphRange = { minimum: -1, maximum: 3, scale: 100 };
    view.graphRangeManual = false;
    view.canvas = { height: 400, classList: { add() {}, remove() {} } };
    view.renderCanvas = () => {};
    view.render = () => {};
    view.onSelectionChange = () => {};
    view.onChange = () => {};
    view._timeToX = (time) => time * 100;
    assert.equal(view.startMoveSelection(), true);
    view._previewModalTransform({ x: 100, y: 50 });
    assert.deepEqual(model.document.tracks[0].times, [1, 2]);
    assert.deepEqual(model.document.tracks[0].values, [0.5, 2.5]);
    assert.equal(view.graphRangeManual, true);
    assert.equal(view.confirmModalOperation(), true);
    assert.equal(model.undo(), true);
    assert.deepEqual(model.document.tracks[0].values, [0, 2]);
});

test('Graph G moves whole-track key selections carried over from Dope Sheet', async () => {
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const { ActionTimelineView } = await loadActionTimelineModule();
    const model = new ActionClipModel({
        name: 'Whole-track graph move', duration: 2,
        tracks: [{ name: '.position', type: 'vector', times: [1, 2], values: [0, 5, 0, 2, 7, 0] }]
    });
    model.setSelection([{ trackIndex: 0, keyIndex: 0, componentIndex: null }]);
    const view = Object.create(ActionTimelineView.prototype);
    view.mode = 'graph';
    view.model = model;
    view.lastPointerPoint = { x: 100, y: 100 };
    view.pixelsPerSecond = 100;
    view.graphRange = { minimum: -1, maximum: 8, scale: 100 };
    view.canvas = { height: 900, classList: { add() {}, remove() {} } };
    view.render = () => {};
    view.onSelectionChange = () => {};
    view._timeToX = (time) => time * 100;
    assert.equal(view.startMoveSelection(), true);
    view._previewModalTransform({ x: 100, y: 50 });
    assert.deepEqual(model.document.tracks[0].values, [0.5, 5.5, 0.5, 2, 7, 0]);
});

test('Graph vertical scaling changes only selected components and their Bezier handles', async () => {
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const model = new ActionClipModel({
        name: 'Vertical scale', duration: 2,
        tracks: [{
            name: '.position', type: 'vector', interpolation: 'smooth',
            times: [0, 1, 2], values: [0, 10, 0, 1, 20, 0, 2, 30, 0],
            edgeBezierHandles: [null, {
                in: [{ time: -0.2, value: 0.4 }, { time: -0.2, value: 0.8 }, null],
                out: [{ time: 0.2, value: 0.4 }, { time: 0.2, value: 0.8 }, null]
            }, null]
        }]
    });
    const refs = [{ trackIndex: 0, keyIndex: 0, componentIndex: 0 },
        { trackIndex: 0, keyIndex: 1, componentIndex: 0 },
        { trackIndex: 0, keyIndex: 2, componentIndex: 0 }];
    const next = model.scaleKeys(refs, 1, 0, { valueScaleFactor: 2, pivotValue: 1 });
    assert.equal(next.length, 3);
    const track = model.document.tracks[0];
    assert.deepEqual(track.times, [0, 1, 2]);
    assert.deepEqual(track.values, [-1, 10, 0, 1, 20, 0, 3, 30, 0]);
    assert.equal(track.edgeBezierHandles[1].in[0].value, 0.8);
    assert.equal(track.edgeBezierHandles[1].in[1].value, 0.8);
    assert.equal(track.edgeBezierHandles[1].out[0].time, 0.2);
});

test('Negative time scaling swaps Bezier handle sides', async () => {
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const model = new ActionClipModel({
        name: 'Mirrored scale', duration: 2,
        tracks: [{
            name: '.x', type: 'number', interpolation: 'smooth', times: [0, 1, 2], values: [0, 1, 0],
            edgeBezierHandles: [null, {
                in: [{ time: -0.2, value: 0.4 }], out: [{ time: 0.3, value: 0.6 }]
            }, null]
        }]
    });
    const refs = [0, 1, 2].map((keyIndex) => ({ trackIndex: 0, keyIndex, componentIndex: 0 }));
    model.scaleKeys(refs, -1, 1);
    const handles = model.document.tracks[0].edgeBezierHandles[1];
    assert.ok(Math.abs(handles.in[0].time - (-0.3)) < 1e-8);
    assert.ok(Math.abs(handles.out[0].time - 0.2) < 1e-8);
    assert.equal(handles.in[0].value, 0.6);
    assert.equal(handles.out[0].value, 0.4);
});

test('Free Graph scaling responds to two-dimensional pointer movement', async () => {
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const { ActionTimelineView } = await loadActionTimelineModule();
    const model = new ActionClipModel({
        name: 'Pointer scale', duration: 2,
        tracks: [{ name: '.x', type: 'number', times: [1, 2], values: [0, 2] }]
    });
    model.setSelection([{ trackIndex: 0, keyIndex: 0, componentIndex: 0 },
        { trackIndex: 0, keyIndex: 1, componentIndex: 0 }]);
    const view = Object.create(ActionTimelineView.prototype);
    view.mode = 'graph';
    view.model = model;
    view.currentTime = 0;
    view.lastPointerPoint = { x: 100, y: 60 };
    view.pixelsPerSecond = 100;
    view.graphRange = { minimum: -1, maximum: 3, scale: 50 };
    view.canvas = { height: 200, classList: { add() {}, remove() {} } };
    view.renderCanvas = () => {};
    view.render = () => {};
    view.onSelectionChange = () => {};
    view.startScaleSelection();
    view._previewModalTransform({ x: 100, y: 20 });
    assert.ok(model.document.tracks[0].times[1] > 2);
    assert.ok(model.document.tracks[0].values[1] > 2);
});

test('Action timeline can show only channels from selected bones and IK handles', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const handChannel = {
        name: 'Hand.position',
        type: 'vector',
        groupLabel: 'HeroArmature',
        targetLabel: 'Hand',
        hierarchyLabel: 'Hand · Position'
    };
    const footChannel = {
        name: 'Foot.position',
        type: 'vector',
        groupLabel: 'HeroArmature',
        targetLabel: 'Foot',
        hierarchyLabel: 'Foot · Position'
    };
    const view = Object.create(ActionTimelineView.prototype);
    view.mode = 'dope';
    view.model = {
        document: {
            tracks: [
                { name: 'Hand.position', type: 'vector', times: [0, 1], values: [0, 0, 0, 1, 0, 0] },
                { name: 'Foot.position', type: 'vector', times: [0.5], values: [0, 0, 0] }
            ]
        }
    };
    view.availableChannels = [handChannel, footChannel];
    view.visibleChannelNames = null;
    view.visibleTrackIndices = new Set();
    view.activeChannels = new Set();
    view.expandedTargets = new Set();
    view.expandedChannelGroups = new Set();
    view.expandedTracks = new Set();
    view.channelSearch = '';
    view.graphRangeManual = false;
    view.render = () => view._buildRows();

    view.setVisibleChannelDefinitions([handChannel]);

    assert.deepEqual(view.rows.filter((row) => row.kind === 'track'), []);
    view.expandedTargets.add('target:HeroArmature');
    view._buildRows();
    assert.deepEqual(view.rows.filter((row) => row.kind === 'channel-group').map((row) => row.label), ['Hand']);
    assert.deepEqual(view.rows.filter((row) => row.kind === 'track'), []);
    view.expandedChannelGroups.add(view.rows.find((row) => row.kind === 'channel-group').id);
    view._buildRows();
    assert.deepEqual(view.rows.filter((row) => row.kind === 'track').map((row) => row.trackIndex), [0]);
    assert.deepEqual(view._getSummaryKeyGroups().flatMap((group) => group.refs.map((ref) => ref.trackIndex)), [0, 0]);
    assert.deepEqual(Array.from(view.visibleTrackIndices), [0]);
});

test('Action timeline selection stays within filtered channels', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    view.mode = 'dope';
    view.model = {
        document: {
            tracks: [
                { name: 'Hand.position', type: 'number', times: [0, 1], values: [0, 1] },
                { name: 'Foot.position', type: 'number', times: [0, 1], values: [0, 1] }
            ]
        },
        selection: [{ trackIndex: 1, keyIndex: 0, componentIndex: null }],
        setSelection(refs) { this.selection = refs; return refs; }
    };
    view.availableChannels = [
        { name: 'Hand.position', type: 'number', groupLabel: 'Rig', targetLabel: 'Hand' },
        { name: 'Foot.position', type: 'number', groupLabel: 'Rig', targetLabel: 'Foot' }
    ];
    view.activeChannels = new Set();
    view.expandedTargets = new Set();
    view.expandedChannelGroups = new Set();
    view.expandedTracks = new Set();
    view.channelSearch = '';
    view.graphRangeManual = false;
    view.render = () => view._buildRows();
    view.renderCanvas = () => {};
    view.onSelectionChange = () => {};

    view.setVisibleChannelDefinitions([view.availableChannels[0]]);
    assert.deepEqual(view.model.selection, []);

    view.toggleSelectAllKeys();
    assert.deepEqual(view.model.selection, [
        { trackIndex: 0, keyIndex: 0, componentIndex: null },
        { trackIndex: 0, keyIndex: 1, componentIndex: null }
    ]);
    view.toggleSelectAllKeys();
    assert.deepEqual(view.model.selection, []);

    view._setKeySelection([
        { trackIndex: 0, keyIndex: 0, componentIndex: null },
        { trackIndex: 1, keyIndex: 0, componentIndex: null }
    ]);
    assert.deepEqual(view.model.selection, [{ trackIndex: 0, keyIndex: 0, componentIndex: null }]);

    view.setVisibleChannelDefinitions(null);
    view.toggleSelectAllKeys();
    assert.equal(view.model.selection.length, 4);
});

test('Action Dope Sheet box selection collects every key center inside the rectangle', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    view.mode = 'dope';
    view.rowHeight = 24;
    view.pixelsPerSecond = 100;
    view.rows = [
        { kind: 'track', trackIndex: 0 },
        { kind: 'component', trackIndex: 0, componentIndex: 0 },
        { kind: 'track', trackIndex: 1 }
    ];
    view.model = {
        document: {
            tracks: [
                { times: [0, 0.5, 1], values: [0, 1, 2] },
                { times: [0.25, 0.75], values: [3, 4] }
            ]
        }
    };

    const refs = view._collectBoxSelectionRefs({ x: 20, y: 0 }, { x: 80, y: 71 });

    assert.deepEqual(refs, [
        { trackIndex: 0, keyIndex: 1, componentIndex: null },
        { trackIndex: 0, keyIndex: 1, componentIndex: 0 },
        { trackIndex: 1, keyIndex: 0, componentIndex: null },
        { trackIndex: 1, keyIndex: 1, componentIndex: null }
    ]);
});

test('Action Dope Sheet deletes selected position components without removing other axes', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const model = new ActionClipModel({
        name: 'Position', duration: 1,
        tracks: [{
            name: 'Player.position', type: 'vector',
            times: [0, 0.5, 1],
            values: [0, 0, 0, 1, 2, 3, 4, 5, 6]
        }]
    });
    const view = Object.create(ActionTimelineView.prototype);
    view.mode = 'dope';
    view.model = model;
    view.rows = [
        { kind: 'track', trackIndex: 0 },
        { kind: 'component', trackIndex: 0, componentIndex: 1 }
    ];
    view.rowHeight = 24;
    view.pixelsPerSecond = 100;
    view.onChange = () => {};
    view.render = () => {};

    const yKey = { trackIndex: 0, keyIndex: 1, componentIndex: 1 };
    assert.deepEqual(view._findDopeHit({ x: 50, y: 36 }), yKey);
    model.setSelection([yKey]);
    assert.equal(view.deleteSelection(), true);
    assert.deepEqual(model.document.tracks[0].times, [0, 0.5, 1]);
    assert.deepEqual(model.document.tracks[0].edgeComponentKeyMask[1], [true, false, true]);
    assert.equal(model.undo(), true);
    assert.equal(model.document.tracks[0].edgeComponentKeyMask, undefined);

    assert.deepEqual(view._collectBoxSelectionRefs({ x: 49, y: 25 }, { x: 51, y: 47 }), [yKey]);
    model.setSelection([yKey]);
    assert.equal(view.deleteSelection(), true);
    assert.deepEqual(view._collectBoxSelectionRefs({ x: 49, y: 25 }, { x: 51, y: 47 }), []);

    model.setSelection([{ trackIndex: 0, keyIndex: 1, componentIndex: null }]);
    assert.equal(view.deleteSelection(), true);
    assert.deepEqual(model.document.tracks[0].times, [0, 1]);
});

test('Action box selection arms on B with dotted cursor guides before dragging', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    const classes = new Set();
    view.modalTransform = null;
    view.drag = null;
    view.boxSelectArmed = false;
    view.boxSelectionMode = null;
    view.lastPointerPoint = { x: 40, y: 24 };
    view.model = { selection: [] };
    view.canvas = {
        classList: {
            add(value) { classes.add(value); },
            remove(value) { classes.delete(value); }
        }
    };
    view.renderCanvas = () => {};

    assert.equal(view.startBoxSelection(), true);
    assert.equal(view.drag, null);
    assert.equal(view.boxSelectArmed, true);
    assert.equal(classes.has('is-box-selecting'), true);
    assert.match(read('engine/editor/animation/ActionTimelineView.js'), /context\.setLineDash\(\[4, 4\]\)/);
});

test('Empty timeline clicks preserve keyframe selection in Dope Sheet and Graph Editor', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    for (const mode of ['dope', 'graph']) {
        const view = Object.create(ActionTimelineView.prototype);
        const selected = [{ trackIndex: 0, keyIndex: 1, componentIndex: null }];
        view.mode = mode;
        view.model = {
            selection: selected,
            setSelection() { throw new Error('empty click cleared keyframe selection'); }
        };
        view.canvas = {};
        view.propertyStripSelection = [];
        view._closeKeyInterpolationMenu = () => {};
        view._eventCanvasPoint = () => ({ x: 100, y: 30 });
        view._findGraphHandleHit = () => null;
        view._findGraphHit = () => null;
        view._findDopeHit = () => null;
        view._xToTime = () => 1;
        let scrubbedTime = null;
        view._startScrub = (_event, time) => { scrubbedTime = time; };
        view._onPointerDown({ button: 0 });
        assert.equal(scrubbedTime, 1, `${mode} still scrubs on empty space`);
        assert.deepEqual(view.model.selection, selected);
    }
});

test('Repeated B boxes add keyframes in Dope Sheet and Graph Editor', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    for (const mode of ['dope', 'graph']) {
        const view = Object.create(ActionTimelineView.prototype);
        const first = { trackIndex: 0, keyIndex: 0, componentIndex: null };
        const second = { trackIndex: 0, keyIndex: 1, componentIndex: null };
        view.mode = mode;
        view.model = {
            selection: [],
            setSelection(refs) { this.selection = refs; }
        };
        view.canvas = { style: {}, classList: { add() {}, remove() {} } };
        view.onSelectionChange = () => {};
        view.renderCanvas = () => {};
        view._collectBoxSelectionHandles = () => [];
        for (const boxedRef of [first, second]) {
            assert.equal(view.startBoxSelection(), true);
            assert.equal(view.boxSelectionMode.additive, true);
            view._collectBoxSelectionRefs = () => [boxedRef];
            view.drag = {
                kind: 'box-select',
                startPoint: { x: 0, y: 0 },
                currentPoint: { x: 1, y: 1 },
                baseSelection: [...view.model.selection],
                ...view.boxSelectionMode
            };
            assert.equal(view._finishBoxSelection(), true);
        }
        assert.deepEqual(view.model.selection, [first, second], mode);
    }
});

test('Action Shift+D duplicates and moves keys in one undoable modal transaction', async () => {
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const { ActionTimelineView } = await loadActionTimelineModule();
    const model = new ActionClipModel({
        name: 'Duplicate modal',
        duration: 1,
        tracks: [{ name: '.x', type: 'number', times: [0, 1], values: [2, 4] }]
    });
    model.setSelection([{ trackIndex: 0, keyIndex: 1, componentIndex: null }]);
    const view = Object.create(ActionTimelineView.prototype);
    view.model = model;
    view.drag = null;
    view.boxSelectArmed = false;
    view.modalTransform = null;
    view.lastPointerPoint = { x: 100, y: 20 };
    view.pixelsPerSecond = 100;
    view.fps = 10;
    view.snap = true;
    view.canvas = {
        height: 100,
        classList: { add() {}, remove() {} }
    };
    view.render = () => {};
    view.onSelectionChange = () => {};
    let changes = 0;
    view.onChange = () => { changes += 1; };

    assert.equal(view.startDuplicateSelection(), true);
    view._previewModalTransform({ x: 150, y: 20 });
    assert.equal(view.confirmModalOperation(), true);
    assert.deepEqual(model.document.tracks[0].times, [0, 1, 1.5]);
    assert.equal(changes, 1);
    assert.equal(model.undo(), true);
    assert.deepEqual(model.document.tracks[0].times, [0, 1]);
});

test('Action Editor keying dropdown defaults to location, rotation, and scale', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');

    assert.match(panel, /keyingLabel\.append\('Keying'\)/);
    assert.match(panel, /keyingSelect\.value = 'location_rotation_scale'/);
    assert.match(panel, /getActionKeyingTargetLabelsForSelection\(boundTarget, getSelectedSceneIds\(\)\)/);
    assert.match(panel, /filterActionTargetKeyingChannelsForSelection\(\s*availableChannels,\s*keyingSelect\.value,\s*targetLabels,\s*getSelectedSceneIds\(\)/);
    assert.match(panel, /timelineView\.setActiveChannelDefinitions\(getKeyingChannels\(\)\)/);
    assert.match(read('engine/editor/animation/ActionTimelineView.js'), /this\.expandedTracks = new Set\(\)/);
    assert.match(panel, /refreshBoundTargetChannels\(false\);\s*\n\s*timelineView\.setCurrentTime\(currentTime\)/);
});

test('Action keying sets drive checked channels without changing manual group expansion', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    view.activeChannels = new Set(['position:x']);
    view.expandedTracks = new Set(['track:0']);
    view.graphRangeManual = true;
    view.channelRowsByKey = new Map([
        ['position:x', { channelDefinition: { name: '.position' } }],
        ['rotation:x', { channelDefinition: { name: '.quaternion' } }],
        ['scale:x', { channelDefinition: { name: '.scale' } }],
        ['visible:0', { channelDefinition: { name: '.visible' } }]
    ]);
    view.render = () => {};

    const selected = view.setActiveChannelDefinitions([
        { name: '.position' },
        { name: '.quaternion' },
        { name: '.scale' }
    ]);

    assert.deepEqual(Array.from(view.activeChannels), ['position:x', 'rotation:x', 'scale:x']);
    assert.deepEqual(selected.map((channel) => channel.name), ['.position', '.quaternion', '.scale']);
    assert.deepEqual(Array.from(view.expandedTracks), ['track:0']);
});

test('Action hierarchy starts fully collapsed until the user expands it', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    view.model = {
        document: {
            tracks: [{ name: '.position', type: 'vector', times: [0], values: [0, 0, 0] }]
        }
    };
    view.availableChannels = [];

    view.resetHierarchyState();

    assert.equal(view.expandedTargets.size, 0);
    assert.equal(view.expandedChannelGroups.size, 0);
    assert.equal(view.expandedTracks.size, 0);
});

test('Armature hierarchy groups bone transform tracks under a collapsed bone row', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const properties = [
        ['position', 'Position', 'vector', 3],
        ['quaternion', 'Rotation', 'quaternion', 4],
        ['scale', 'Scale', 'vector', 3]
    ];
    const channels = properties.map(([property, label, type]) => ({
        name: `hand_L.${property}`,
        label,
        type,
        targetLabel: 'hand_L',
        groupLabel: 'HeroArmature',
        hierarchyLabel: `hand_L · ${label}`
    }));
    const view = Object.create(ActionTimelineView.prototype);
    view.mode = 'dope';
    view.model = {
        document: {
            tracks: properties.map(([property, _label, type, stride]) => ({
                name: `hand_L.${property}`,
                type,
                times: [0],
                values: Array.from({ length: stride }, (_entry, index) => (
                    type === 'quaternion' && index === 3 ? 1 : (property === 'scale' ? 1 : 0)
                ))
            }))
        }
    };
    view.availableChannels = channels;
    view.visibleChannelNames = null;
    view.visibleTrackIndices = new Set();
    view.activeChannels = new Set();
    view.expandedTargets = new Set(['target:HeroArmature']);
    view.expandedChannelGroups = new Set();
    view.expandedTracks = new Set();
    view.channelSearch = '';

    view._buildRows();
    assert.deepEqual(view.rows.map((row) => row.kind), ['summary', 'target', 'channel-group']);
    const boneRow = view.rows[2];
    assert.equal(boneRow.label, 'hand_L');
    assert.equal(view._getTrackKeyGroups(boneRow.trackIndices)[0].refs.length, 3);

    view.expandedChannelGroups.add(boneRow.id);
    view._buildRows();
    assert.deepEqual(view.rows.filter((row) => row.kind === 'track').map((row) => row.label), [
        'Position',
        'Rotation',
        'Scale'
    ]);

    const positionRow = view.rows.find((row) => row.kind === 'track' && row.label === 'Position');
    view.expandedTracks.add(positionRow.id);
    view._buildRows();
    assert.deepEqual(view.rows.filter((row) => row.kind === 'component').map((row) => row.label), ['X', 'Y', 'Z']);
});

test('Graph Editor resolves selected bone curves while the armature hierarchy stays collapsed', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    const channels = [
        {
            name: '.bones[Arm.L].position',
            type: 'vector',
            targetLabel: 'Arm.L',
            groupLabel: 'Rig',
            hierarchyLabel: 'Arm.L · Position'
        },
        {
            name: '.bones[Arm.R].position',
            type: 'vector',
            targetLabel: 'Arm.R',
            groupLabel: 'Rig',
            hierarchyLabel: 'Arm.R · Position'
        }
    ];
    view.mode = 'graph';
    view.model = {
        selection: [],
        document: {
            tracks: [
                { name: channels[0].name, type: 'vector', times: [0, 1], values: [0, 0, 0, 1, 2, 3] },
                { name: channels[1].name, type: 'vector', times: [0, 1], values: [0, 0, 0, 4, 5, 6] }
            ]
        }
    };
    view.availableChannels = channels;
    view.channelSearch = '';
    view.expandedTargets = new Set();
    view.expandedTracks = new Set();
    view.activeChannels = new Set();
    view.graphRangeManual = false;
    view.render = () => view._buildRows();

    view._buildRows();
    assert.deepEqual(view.rows.map((row) => row.kind), ['target']);
    assert.equal(view.channelRowsByKey.size, 6);

    view.setActiveChannelDefinitions([channels[0]]);

    assert.deepEqual(view.getSelectedTrackIndices(), [0]);
    assert.deepEqual(view._getGraphChannels().map((channel) => channel.trackIndex), [0, 0, 0]);
    assert.deepEqual(view.rows.map((row) => row.kind), ['target']);
});

test('Graph Editor stars isolate curves and eyes hide individual components', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    view.mode = 'graph';
    view.model = { selection: [], setSelection(refs) { this.selection = refs; }, document: { tracks: [
        { name: 'Arm.L.position', type: 'vector', times: [0], values: [1, 2, 3] },
        { name: 'Arm.L.quaternion', type: 'quaternion', times: [0], values: [0, 0, 0, 1] }
    ] } };
    view.availableChannels = [];
    view.channelSearch = '';
    view.visibleChannelNames = null;
    view.expandedTargets = new Set();
    view.expandedChannelGroups = new Set();
    view.expandedTracks = new Set();
    view.activeChannels = new Set();
    view.graphSoloCurves = new Set();
    view.graphHiddenCurves = new Set();
    view.onSelectionChange = () => {};
    view._renderTree = () => {};
    view.renderCanvas = () => {};
    view._buildRows();
    view.expandedTargets.add(view.rows.find((row) => row.kind === 'target').id);
    view._buildRows();
    view.activeChannels = new Set(view.channelRowsByKey.keys());
    const position = view.rows.find((row) => row.kind === 'track' && row.label === 'Position');
    const rotation = view.rows.find((row) => row.kind === 'track' && row.label === 'Rotation');
    assert.equal(view._getGraphChannels().length, 7);

    assert.equal(view._toggleGraphCurveFilter(position, 'solo'), true);
    assert.deepEqual(view._getGraphChannels().map((channel) => channel.componentIndex), [0, 1, 2]);
    assert.deepEqual(view._getGraphChannels().map((channel) => channel.colorIndex), [0, 1, 2]);
    view.expandedTracks.add(position.id);
    view._buildRows();
    const y = view.rows.find((row) => row.kind === 'component' && row.label === 'Y');
    view.model.selection = [{ trackIndex: 0, keyIndex: 0, componentIndex: 1 }];
    assert.equal(view._toggleGraphCurveFilter(y, 'hidden'), true);
    assert.deepEqual(view.model.selection, []);
    assert.deepEqual(view._getGraphChannels().map((channel) => channel.componentIndex), [0, 2]);

    assert.equal(view._toggleGraphCurveFilter(rotation, 'solo'), true);
    assert.equal(view._getGraphChannels().length, 6);
    assert.equal(view._toggleGraphCurveFilter(position, 'solo'), true);
    assert.equal(view._getGraphChannels().length, 4);
    assert.deepEqual(view._getGraphChannels().map((channel) => channel.colorIndex), [3, 4, 5, 6]);
    assert.deepEqual(view.getGraphCurveFilters().solo.length, 4);
    assert.equal(view._toggleGraphCurveFilter(rotation, 'solo'), true);
    assert.equal(view._getGraphChannels().length, 6);
    assert.equal(view._toggleGraphCurveFilter(y, 'hidden'), true);
    assert.equal(view._getGraphChannels().length, 7);
    view._toggleGraphCurveFilter(rotation, 'solo');
    view.model.document.tracks.pop();
    view._buildRows();
    assert.equal(view.graphSoloCurves.size, 0);
});

test('Graph Editor double-click isolates a key curve and restores the previous view on empty space', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    view.mode = 'graph';
    view.model = {
        document: { tracks: [{ name: 'Bone.position', type: 'vector', times: [0], values: [1, 2, 3] }] },
        selection: [],
        setSelection(refs) { this.selection = refs; return refs; }
    };
    view.channelRowsByKey = new Map([0, 1, 2].map((componentIndex) => [
        `component-${componentIndex}`, { trackIndex: 0, componentIndex }
    ]));
    view.activeChannels = new Set(view.channelRowsByKey.keys());
    view.selectedGraphChannels = new Set();
    view.visibleChannelNames = null;
    view.graphSoloCurves = new Set();
    view.graphHiddenCurves = new Set([view._graphCurveToken(0, 2)]);
    view.graphQuickSoloCurve = null;
    view.selectedGraphHandles = new Map();
    view.onSelectionChange = () => {};
    view._renderTree = () => {};
    view.renderCanvas = () => {};
    view._eventCanvasPoint = (event) => ({ x: event.clientX, y: event.clientY });
    view._timeToX = (time) => time * 100;
    view._valueToY = (value) => 100 - value * 10;
    const doubleClick = (x, y) => view._onCanvasDoubleClick({
        button: 0, clientX: x, clientY: y, preventDefault() {}
    });

    assert.deepEqual(view._getGraphChannels().map(({ componentIndex }) => componentIndex), [0, 1]);
    doubleClick(0, 80);
    assert.deepEqual(view._getGraphChannels().map(({ componentIndex }) => componentIndex), [1]);
    assert.deepEqual(view.model.selection, [{ trackIndex: 0, keyIndex: 0, componentIndex: 1 }]);
    doubleClick(100, 300);
    assert.deepEqual(view._getGraphChannels().map(({ componentIndex }) => componentIndex), [0, 1]);
    assert.equal(view.graphHiddenCurves.size, 1, 'the eye filter remains unchanged');
    view.mode = 'dope';
    doubleClick(0, 80);
    assert.equal(view.graphQuickSoloCurve, null);
    assert.match(read('engine/editor/animation/ActionTimelineView.js'), /canvas\.addEventListener\('dblclick'/);
});

test('Graph Editor renders compact star and eye controls only on curve rows', () => {
    const timeline = read('engine/editor/animation/ActionTimelineView.js');
    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    assert.match(timeline, /this\.mode === 'graph' && \(row\.kind === 'track' \|\| row\.kind === 'component'\)/);
    assert.match(timeline, /action-timeline-graph-button is-star/);
    assert.match(timeline, /action-timeline-graph-button is-eye/);
    assert.match(panel, /engine\/editor\/ui\/icons\/star\.svg/);
    assert.match(panel, /engine\/editor\/ui\/icons\/show\.svg/);
    assert.match(panel, /engine\/editor\/ui\/icons\/hide\.svg/);
});

test('Graph Editor changes playhead time without panning the canvas', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    view.mode = 'graph';
    view.drag = null;
    view.modalTransform = null;
    view.snap = false;
    view.timelineExtent = 0;
    view._ensureTimelineStart = () => { throw new Error('unexpected automatic pan'); };
    view.renderCanvas = () => {};
    view.onCurrentTimeChange = () => {};
    view.setCurrentTime(2.5);
    assert.equal(view.currentTime, 2.5);
});

test('Graph Editor Focus frames selected curves in time and value', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    view.mode = 'graph';
    view.model = { document: { tracks: [
        { name: 'Bone.position', type: 'vector', times: [1, 3], values: [2, 0, 0, 6, 0, 0] },
        { name: 'Bone.scale', type: 'vector', times: [5, 7], values: [10, 1, 1, 14, 1, 1] }
    ] } };
    view.channelRowsByKey = new Map([
        ['position-x', { trackIndex: 0, componentIndex: 0 }],
        ['scale-x', { trackIndex: 1, componentIndex: 0 }]
    ]);
    view.activeChannels = new Set(['position-x']);
    view.selectedGraphChannels = new Set(['position-x', 'scale-x']);
    view.graphSoloCurves = new Set([view._graphCurveToken(0, 0)]);
    view.graphHiddenCurves = new Set([view._graphCurveToken(1, 0)]);
    view.fps = 60;
    view.timelineExtent = 7;
    view.canvasScroll = { clientWidth: 800 };
    view._getCanvasMetrics = () => ({ height: 400 });
    view._getMaximumHorizontalZoom = () => 5000;
    view._renderTree = () => {};
    view.renderCanvas = () => {};
    let framed = null;
    view._scrollTimeToViewportOffset = (time, offset) => { framed = { time, offset }; };
    assert.equal(view.focusGraphSelection(), true);
    assert.deepEqual(framed, { time: 4, offset: 400 });
    assert.equal(view.graphRangeManual, true);
    assert.ok(view.graphRange.minimum < 2);
    assert.ok(view.graphRange.maximum > 14);
    assert.equal(view.graphSoloCurves.size, 0);
    assert.equal(view.graphHiddenCurves.size, 0);
    assert.ok(view.pixelsPerSecond > 100);
});

test('Graph Editor exposes Focus on selected channel context menus and stable row clicks', () => {
    const timeline = read('engine/editor/animation/ActionTimelineView.js');
    assert.match(timeline, /this\._handleGraphChannelClick\(row, event\)/);
    assert.match(timeline, /globalThis\.showContextMenu\?\.\(event, \[\{/);
    assert.match(timeline, /label: 'Focus'/);
    assert.match(timeline, /this\._selectGraphContextRow\(row\)/);
    assert.match(timeline, /this\.focusGraphSelection\(\)/);
});

test('Graph Editor right-click keeps a multi-channel selection for Focus', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    view.mode = 'graph';
    view.activeChannels = new Set(['left-x']);
    view.selectedGraphChannels = new Set(['left-x', 'right-x']);
    view._renderTree = () => {};
    view.renderCanvas = () => {};
    const selectedRow = { kind: 'component', channelKey: 'right-x' };
    assert.equal(view._selectGraphContextRow(selectedRow), false);
    assert.deepEqual(Array.from(view.selectedGraphChannels), ['left-x', 'right-x']);
    const otherRow = { kind: 'component', channelKey: 'center-x' };
    assert.equal(view._selectGraphContextRow(otherRow), true);
    assert.deepEqual(Array.from(view.selectedGraphChannels), ['center-x']);
    assert.deepEqual(Array.from(view.activeChannels), ['left-x']);
});

test('Graph Editor double-click focuses after the channel row is replaced', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    view.mode = 'graph';
    view.activeChannels = new Set(['other-x']);
    view.selectedGraphChannels = new Set();
    view._renderTree = () => {};
    view.renderCanvas = () => {};
    let focusCount = 0;
    view.focusGraphSelection = () => { focusCount += 1; };
    const row = { id: 'bone-position-x', kind: 'component', channelKey: 'position-x' };
    view._handleGraphChannelClick(row, { timeStamp: 1000, detail: 1 });
    assert.deepEqual(Array.from(view.selectedGraphChannels), ['position-x']);
    assert.deepEqual(Array.from(view.activeChannels), ['other-x']);
    view._handleGraphChannelClick({ ...row }, { timeStamp: 1200, detail: 1 });
    assert.equal(focusCount, 1);
    assert.deepEqual(Array.from(view.activeChannels), ['other-x']);
});

test('Graph Editor row selection shows its curve without changing its checkbox', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    view.mode = 'graph';
    view.model = { document: { tracks: [
        { name: 'Bone.position', type: 'vector', times: [0], values: [1, 2, 3] }
    ] } };
    view.channelRowsByKey = new Map([
        ['x', { trackIndex: 0, componentIndex: 0 }],
        ['y', { trackIndex: 0, componentIndex: 1 }]
    ]);
    view.activeChannels = new Set(['x']);
    view.selectedGraphChannels = new Set();
    view.graphSoloCurves = new Set();
    view.graphHiddenCurves = new Set();
    view.visibleChannelNames = null;
    view._renderTree = () => {};
    view.renderCanvas = () => {};
    view._handleGraphChannelClick({ id: 'y', kind: 'component', channelKey: 'y' }, { timeStamp: 100, detail: 1 });
    assert.deepEqual(Array.from(view.activeChannels), ['x']);
    assert.deepEqual(view._getGraphChannels().map(({ componentIndex }) => componentIndex), [1]);
});

test('Action Editor owns Shift+D and starts modal keyframe duplication', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    const timeline = read('engine/editor/animation/ActionTimelineView.js');

    assert.match(panel, /event\.shiftKey && key === 'd'/);
    assert.match(panel, /consumeShortcut\(\);\s*\n\s*stopPlayback\(\);\s*\n\s*timelineView\?\.startDuplicateSelection\(\)/);
    assert.match(timeline, /startDuplicateSelection\(\)/);
    assert.match(timeline, /this\.model\.duplicateKeys\(operation\.refs, clip\)/);
});

test('Action Editor shortcuts follow pointer hover instead of retained keyboard focus', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');

    assert.match(panel, /const inEditor = root\.matches\(':hover'\);/);
    assert.match(panel, /if \(!inEditor && !scaleModalActive && !insertFromScene && !playbackShortcut && !poseBreakdownShortcut\) return;/);
    assert.doesNotMatch(panel, /root\.contains\(activeElement\) \|\| root\.matches\(':hover'\)/);
});

test('Action Editor inserts keys with I while the pointer is over the 3D scene', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');

    assert.match(panel, /const insertFromScene = key === 'i'/);
    assert.match(panel, /&& !!model\.document\s*&& !!boundTarget\s*&& !!timelineView/);
    assert.match(panel, /document\.getElementById\('gl-canvas'\)\?\.matches\(':hover'\)/);
    assert.match(panel, /&& \(inEditor \|\| inViewport\)/);
    assert.match(panel, /else if \(insertFromScene\) \{\s*consumeShortcut\(\);\s*insertTargetKeyframes\(\);/);
});

test('Action Editor opens .actionsrc assets with simultaneous NLA layers and timeline editing', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    const assets = read('engine/editor/assets/AssetDirectoryController.js');

    assert.match(panel, /new ActionSourceModel\(data\)/);
    assert.match(panel, /Animation Layers \/ NLA/);
    assert.match(panel, /applyActionSourceTargetPreview/);
    assert.match(panel, /\[\['override', 'Override'\], \['combine', 'Combine'\], \['additive', 'Additive'\]\]/);
    assert.match(panel, /model\.addLayer\('', getBoundTargetReferencePose\(\)\)/);
    assert.match(panel, /model\.duplicateActiveLayer\(\)/);
    assert.match(panel, /createButton\('Merge', 'Bake the active layer into the layer directly below it'\)/);
    assert.match(panel, /toolbarActions\.append\(addButton, duplicateButton, removeButton, mergeButton, upButton, downButton\)/);
    assert.match(panel, /model\.mergeActiveLayerDown\(\{/);
    assert.match(panel, /mergePopover\.setAttribute\('role', 'dialog'\)/);
    assert.match(panel, /document\.createTextNode\('Smart Bake'\)/);
    assert.match(panel, /document\.createTextNode\('Available Keys'\)/);
    assert.match(panel, /availableKeys: true/);
    assert.match(panel, /mergeBakeSettings\.availableKeys = availableKeysInput\.checked/);
    assert.match(panel, /availableKeys: mergeBakeSettings\.availableKeys/);
    assert.match(panel, /thresholdInput\.type = 'range'/);
    assert.match(panel, /intervalInput\.setAttribute\('aria-label', 'Bake interval in frames'\)/);
    assert.match(panel, /simplify: mergeBakeSettings\.smartBake/);
    assert.match(panel, /relativeTolerance: mergeBakeSettings\.thresholdPercent \/ 100/);
    assert.match(panel, /sampleIntervalFrames: mergeBakeSettings\.sampleIntervalFrames/);
    assert.doesNotMatch(panel, /action-layer-lane/);
    assert.doesNotMatch(panel, /\.actionsrc · Non-destructive/);
    assert.match(assets, /ext === 'action' \|\| ext === 'actionsrc'/);
});

test('Action Editor places animation layers in a compact sidebar to the right of the timeline', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');

    assert.match(panel, /\.action-editor-workspace \{[^}]*flex-direction:row;[^}]*overflow:hidden;/);
    assert.match(panel, /\.action-layer-editor \{[^}]*width:clamp\(250px, 22vw, 340px\);[^}]*border-left:/);
    assert.match(panel, /\.action-layer-row \{[^}]*min-height:55px;[^}]*grid-template-columns:minmax\(0, 1fr\);[^}]*grid-template-rows:auto auto;/);
    assert.match(panel, /workspace\.appendChild\(host\);\s*\n\s*renderLayerEditor\(\)/);
    assert.match(panel, /workspace\.appendChild\(editor\)/);
    assert.doesNotMatch(panel, /workspace\.prepend\(editor\)/);
});

test('File menu exposes a bone-only Save As Action bake through the Actions explorer', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    const picker = read('engine/editor/ui/FilePickerController.js');

    assert.match(panel, /createMenuItem\('Save As Action', 'Bake the Action Source into a playable \.action'\)/);
    assert.match(panel, /bakeActionButton\.hidden = !isSourceMode\(\)/);
    assert.match(panel, /createMenuItem\('Save As FBX'/);
    assert.match(panel, /saveFbxButton\.hidden = !hasDocument/);
    assert.match(panel, /saveFbxButton\.addEventListener\('click', saveAsFbx\)/);
    assert.match(panel, /const armatureObject = resolveFbxArmatureObject\(bones\)/);
    assert.match(panel, /armatureName,\s*armatureObject,\s*bones,/);
    assert.match(panel, /showActionFbxExportDialog\(\{/);
    assert.match(panel, /geometryRoot: selection\.includeGeometry \? geometryRoot : null/);
    assert.match(panel, /clips: exportChannels\.map/);
    assert.match(panel, /fetch\(`\/api\/save_binary\?path=\$\{encodeURIComponent\(outputPath\)\}`/);
    const fbxPicker = panel.match(/'Save As FBX \(\.fbx\)'[\s\S]*?\);\s*if \(!outputPath\)/)?.[0] || '';
    assert.match(fbxPicker, /'Save As FBX \(\.fbx\)', actionsRoot/);
    assert.doesNotMatch(fbxPicker, /rootPath:|rootLabel:/);
    assert.match(panel, /\[saveButton, bakeActionButton, saveFbxButton, reloadButton, revertButton\]\.forEach\(\(item\) => fileMenu\.addItem\(item\)\)/);
    assert.match(panel, /queueSave\(\(\) => saveBakedAction\(\{/);
    assert.match(panel, /restoreActionTargetState\(baseSnapshot\);\s*\n\s*if \(clip\.sourceFile\)/);
    assert.match(panel, /rootPath: actionsRoot/);
    assert.match(panel, /rootLabel: 'Actions'/);
    assert.match(panel, /confirmLabel: 'Save As Action'/);
    assert.match(panel, /label: 'Action Name'/);
    assert.match(panel, /extension: '\.action'/);
    assert.match(panel, /syncWithSelection: true/);
    assert.match(picker, /stripConfiguredFileNameExtension\(value, pickerFileNameConfig\.extension\)/);
    assert.match(picker, /pickerFileNameConfig\?\.syncWithSelection/);
    assert.match(picker, /setPickerFileNameValue\(item\.name\)/);
    assert.match(picker, /extension\.textContent = pickerFileNameConfig\.extension/);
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

test('Action timeline supports wheel zoom and free middle-button pan in both modes', () => {
    const timeline = read('engine/editor/animation/ActionTimelineView.js');

    assert.match(timeline, /if \(!allowHorizontalZoom\) return;/);
    assert.match(timeline, /const pointerTime = this\._xToTime\(this\.canvasScroll\.scrollLeft \+ pointerOffset\);/);
    assert.match(timeline, /this\._scrollTimeToViewportOffset\(pointerTime, pointerOffset\)/);
    assert.match(timeline, /event\.button === 1/);
    assert.match(timeline, /kind: 'timeline-pan'/);
    assert.match(timeline, /if \(event\.button === 1\)/);
    assert.match(timeline, /const nextTimelineStart = rawScrollLeft < 0/);
    assert.match(timeline, /rawScrollLeft - maximumScrollLeft/);
    assert.match(timeline, /this\.drag\.startScrollLeft - deltaX/);
    assert.match(timeline, /const valueOffset = \(deltaY \/ viewportHeight\) \* this\.drag\.rangeSpan;/);
    assert.match(timeline, /this\.graphRangeManual = true;/);
});

test('Action Dope Sheet zoom keeps the time beneath the cursor stationary', async () => {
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
    view.canvasScroll = {
        scrollLeft: 90,
        clientWidth: 800,
        clientHeight: 400,
        getBoundingClientRect: () => ({ left: 100, width: 800 })
    };
    view.renderCanvas = () => {};
    view._drawRuler = () => {};
    let prevented = false;

    const pointerOffset = 240;
    const timeBeforeZoom = view._xToTime(view.canvasScroll.scrollLeft + pointerOffset);
    view._onTimelineWheel({
        ctrlKey: false,
        metaKey: false,
        clientX: 100 + pointerOffset,
        deltaY: -120,
        preventDefault() { prevented = true; }
    }, true);

    assert.equal(prevented, true);
    assert.ok(view.pixelsPerSecond > 180);
    const timeAfterZoom = view._xToTime(view.canvasScroll.scrollLeft + pointerOffset);
    assert.ok(Math.abs(timeAfterZoom - timeBeforeZoom) < 1e-9);
});

test('Action timeline toggles every key in the active layer with A behavior', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    view.model = {
        document: {
            tracks: [
                { times: [0, 1] },
                { times: [0.5] }
            ]
        },
        selection: [],
        setSelection(refs) {
            this.selection = refs;
            return refs;
        }
    };
    view.onSelectionChange = () => {};
    view.renderCanvas = () => {};

    assert.equal(view.toggleSelectAllKeys().length, 3);
    assert.deepEqual(view.model.selection, [
        { trackIndex: 0, keyIndex: 0, componentIndex: null },
        { trackIndex: 0, keyIndex: 1, componentIndex: null },
        { trackIndex: 1, keyIndex: 0, componentIndex: null }
    ]);
    assert.deepEqual(view.toggleSelectAllKeys(), []);
});

test('Action Summary includes keyframes from every track even while the hierarchy is collapsed', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    view.model = {
        document: {
            tracks: [
                { name: '.bones[Hip].position', times: [0, 1] },
                { name: '.bones[Hand].quaternion', times: [0.5, 1] }
            ]
        }
    };
    view.expandedTargets = new Set();
    view.expandedTracks = new Set();

    const groups = view._getSummaryKeyGroups();

    assert.deepEqual(groups.map((group) => group.time), [0, 0.5, 1]);
    assert.equal(groups[2].refs.length, 2);
});

test('Action key edits can recalculate duration without shifting the visible timeline', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    view.model = { document: { duration: 1, tracks: [] } };
    view.currentTime = 0;
    view.timelineStart = 0;
    view.timelineExtent = 10;
    view.pixelsPerSecond = 100;
    view.canvasScroll = { scrollLeft: 500, clientWidth: 400 };
    view.renderCanvas = () => { view.canvasScroll.scrollLeft = 0; };
    view._drawRuler = () => {};
    view.onCurrentTimeChange = () => {};

    view.resetTimelineEnd({ preserveViewport: true });

    assert.equal(view.timelineExtent, 9);
    assert.equal(view.canvasScroll.scrollLeft, 500);
});

test('Action middle-button pan extends time freely to the left and scrolls right', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    view.mode = 'dope';
    view.timelineStart = -2;
    view.timelineExtent = 2;
    view.pixelsPerSecond = 100;
    view.canvasScroll = { scrollLeft: 0, scrollWidth: 1500, clientWidth: 500 };
    view.canvas = {
        width: 500,
        height: 300,
        getBoundingClientRect: () => ({ left: 0, top: 0, width: 500, height: 300 })
    };
    view.renderCanvas = () => {};
    view.drag = {
        kind: 'timeline-pan',
        pointerId: 7,
        startClientX: 0,
        startClientY: 0,
        startScrollLeft: 0,
        startTimelineStart: -2,
        startRange: { minimum: -1, maximum: 1 },
        rangeSpan: 2
    };

    view._onPointerMove({ pointerId: 7, clientX: 100, clientY: 0, preventDefault() {} });
    assert.equal(view.timelineStart, -3);
    assert.equal(view.canvasScroll.scrollLeft, 0);

    view.timelineStart = -2;
    view.drag.startClientX = 0;
    view.drag.startScrollLeft = 0;
    view._onPointerMove({ pointerId: 7, clientX: -200, clientY: 0, preventDefault() {} });
    assert.equal(view.canvasScroll.scrollLeft, 200);
});

test('Action Dope Sheet keeps a stable close zoom limit independent of duration and row count', async () => {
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
    view.canvas = { width: 0, height: 0, style: {} };
    view.horizontalViewInitialized = true;
    view.pendingScrollAdjustment = 0;
    view.drag = null;
    view.modalTransform = null;
    view._drawDopeSheet = () => {};
    view._drawBoxSelectionOverlay = () => {};
    view._drawRuler = () => {};

    view._onTimelineWheel({
        ctrlKey: false,
        metaKey: false,
        deltaY: -1000,
        preventDefault() {}
    }, true);

    const metrics = view._getCanvasMetrics();
    assert.equal(view.pixelsPerSecond, 2400);
    assert.equal(view._getMaximumHorizontalZoom(), 2400);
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

test('Action timeline keeps snap spacing separate from playback FPS', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    view.model = { document: { tracks: [] } };
    view.fps = 24;
    view.snapStep = 2;
    view.snap = true;

    assert.equal(view._getSnapInterval(), 2 / 24);
    assert.equal(view._snapTime(0.09), 2 / 24);

    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    assert.doesNotMatch(panel, /snapStepLabel\.append\(['"](?:Snap )?Step['"]\)/);
    assert.match(panel, /timelineView\?\.setSnapStep\(snapStep\)/);
    assert.match(panel, /snapStep: Number\(snapStepInput\.value\)/);
});

test('Camera marker dragging follows the Action timeline Snap step', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    view.snap = true;
    view.snapStep = 4;

    assert.equal(view._snapCameraMarkerFrame(5.8), 4);
    assert.equal(view._snapCameraMarkerFrame(6.2), 8);
    view.snap = false;
    assert.equal(view._snapCameraMarkerFrame(6.2), 6);

    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    assert.match(panel, /createMenuItem\('Set Camera Marker'/);
    assert.match(panel, /setCameraMarkerButton\.addEventListener\('click', setSelectedCameraMarker\)/);
});

test('Action playback slows down at 24 FPS and samples consecutive reference frames with Snap', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    view.fps = 24;
    view.snapStep = 2;
    view.snap = true;

    assert.equal(view.getPlaybackSampleTime(0.12, 1), 2 / 24);
    assert.equal(view.getPlaybackSampleTime(0.16, 1), 2 / 24);
    assert.equal(view.getPlaybackSampleTime(0.17, 1), 4 / 24);
    assert.equal(view.getPlaybackSampleTime(1, 1), 1);

    view.snapStep = 0.25;
    assert.equal(view.getPlaybackSampleTime(0.02, 1), 0.25 / 24);
    view.snap = false;
    assert.equal(view.getPlaybackSampleTime(0.17, 1), 0.17);

    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    const rateSource = panel.match(/function getPlaybackRate\(\) \{([\s\S]*?)\n    \}/);
    assert.ok(rateSource);
    const { ACTION_PLAYBACK_REFERENCE_FPS } = await loadEsmModuleFromRepo('engine/editor/animation/ActionTimelineTiming.js');
    const getRate = new Function('fpsInput', 'playbackReferenceFps', rateSource[1]);
    const fpsInput = { value: '24' };
    view.snap = true;
    const rate = getRate(fpsInput, ACTION_PLAYBACK_REFERENCE_FPS);
    assert.equal(rate, 24 / 60);
    view.snapStep = 1;
    const samples = new Set();
    for (let tick = 0; tick <= 60; tick++) {
        const animationTime = tick / 60 * rate;
        samples.add(Math.round(view.getPlaybackSampleTime(animationTime, 1, 60) * 60));
    }
    assert.deepEqual([...samples], Array.from({ length: 25 }, (_, frame) => frame));
    assert.equal(view.getPlaybackSampleTime(1 / rate * rate, 1, 60), 1);
    view.snapStep = 2;
    assert.equal(view.getPlaybackSampleTime(3 / 60, 1, 60), 2 / 60);
    view.snap = false;
    assert.equal(getRate(fpsInput, ACTION_PLAYBACK_REFERENCE_FPS), 24 / 60);
    assert.equal(view.getPlaybackSampleTime(1 / 24, 1, 60), 1 / 24);
    assert.match(panel, /timelineView\.setCurrentTime\(\s*Math\.max\(start, timelineView\.getPlaybackSampleTime\(playbackTime, end, playbackReferenceFps\)\),\s*\{ snap: false \}\s*\)/);
});

test('Action Preview Range uses frame limits and P arms a timeline drag', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    view.fps = 24;
    view.timelineStart = 0;
    view.pixelsPerSecond = 240;
    view.canvas = { classList: { add() {}, remove() {} } };
    view.ruler = {
        classList: { add() {}, remove() {} },
        getBoundingClientRect: () => ({ left: 0, width: 240 }),
        setPointerCapture() {},
        hasPointerCapture: () => true,
        releasePointerCapture() {}
    };
    view.canvasScroll = { scrollLeft: 0 };
    view.renderCanvas = () => {};
    let appliedRange = null;
    view.onPreviewRangeChange = (start, end) => { appliedRange = { start, end }; };
    view.drag = null;
    view.modalTransform = null;
    view.boxSelectArmed = false;
    assert.equal(view.startPreviewRangeSelection(), true);
    assert.equal(view.previewRangeArmed, true);
    assert.equal(view._previewRangeEventFrame({ clientX: 120 }, view.ruler), 12);
    view._beginPreviewRangeDrag({ button: 0, pointerId: 3, clientX: 120, preventDefault() {} }, view.ruler);
    assert.equal(view.drag.startFrame, 12);
    view._onPointerUp({ pointerId: 3, clientX: 220, preventDefault() {} });
    assert.deepEqual(appliedRange, { start: 12, end: 22 });
    assert.equal(view.drag, null);
    view.previewRange = { enabled: true, startFrame: 12, endFrame: 48 };
    assert.deepEqual(view._visiblePreviewRange(), view.previewRange);
    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    assert.match(panel, /key === 'p'[\s\S]*timelineView\.startPreviewRangeSelection\(\)/);
    assert.match(panel, /playbackTime = start \+ \(\(playbackTime - start\) % \(end - start\)\)/);
});

test('Action timeline maps negative times into editable pre-roll space', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    view.timelineStart = -2;
    view.pixelsPerSecond = 100;

    assert.equal(view._timeToX(-1), 100);
    assert.equal(view._timeToX(0), 200);
    assert.equal(view._xToTime(50), -1.5);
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

    assert.match(panel, /onChange: \(change = \{\}\) => renderAfterMutation\(\{/);
    assert.match(panel, /resetTimelineEnd: true/);
    assert.match(panel, /preserveViewport:/);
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
    assert.match(panel, /const playbackShortcut = key === 'a' && event\.altKey && !command && !event\.shiftKey/);
    assert.match(panel, /if \(!inEditor && !scaleModalActive && !insertFromScene && !playbackShortcut && !poseBreakdownShortcut\) return/);
    assert.match(panel, /if \(event\.repeat !== true\) togglePlayback\(\)/);
});

test('Action Editor playhead can move beyond the final keyframe but not before frame zero', async () => {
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
    view.setCurrentTime(-0.5, { snap: false });
    assert.equal(view.currentTime, 0);
    view.moveCurrentTimeByFrames(-1);
    assert.equal(view.currentTime, 0);
    assert.equal(view.timelineExtent, 4.266666666666667);

    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    assert.match(panel, /currentFrameInput\.min = '0'/);
    assert.match(panel, /const frame = Math\.max\(0, Number\(currentFrameInput\.value\) \|\| 0\)/);
    assert.match(panel, /if \(playbackTime >= end \|\| playbackTime < start\)/);
    assert.match(panel, /timelineView\.setCurrentTime\(start, \{ snap: false \}\)/);
});

test('Action Editor up and down arrows jump the playhead to adjacent keyframes', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    view.model = {
        document: {
            tracks: [
                { times: [-1, 0, 1, 3] },
                { times: [0.5, 1, 2, Number.NaN] }
            ]
        }
    };
    view.currentTime = 1;
    view.timelineExtent = 3;
    view.snap = true;
    view.renderCanvas = () => {};
    view.onCurrentTimeChange = () => {};

    assert.equal(view.moveCurrentTimeToAdjacentKeyframe(1), true);
    assert.equal(view.currentTime, 2);
    assert.equal(view.moveCurrentTimeToAdjacentKeyframe(1), true);
    assert.equal(view.currentTime, 3);
    assert.equal(view.moveCurrentTimeToAdjacentKeyframe(1), false);
    assert.equal(view.currentTime, 3);

    assert.equal(view.moveCurrentTimeToAdjacentKeyframe(-1), true);
    assert.equal(view.currentTime, 2);
    view.setCurrentTime(0, { snap: false });
    assert.equal(view.moveCurrentTimeToAdjacentKeyframe(-1), false);
    assert.equal(view.currentTime, 0);

    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    assert.match(panel, /key === 'arrowup' \|\| key === 'arrowdown'/);
    assert.match(panel, /moveCurrentTimeToAdjacentKeyframe\(key === 'arrowup' \? 1 : -1\)/);
});

test('Action Editor arrow jumps ignore keyframes hidden by the selected-channel filter', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    view.model = {
        document: {
            tracks: [
                { times: [0, 1, 3] },
                { times: [0.5, 2] }
            ]
        }
    };
    view.currentTime = 1;
    view.timelineExtent = 3;
    view.snap = true;
    view.renderCanvas = () => {};
    view.onCurrentTimeChange = () => {};
    view.visibleChannelNames = new Set(['Hand.position']);
    view.visibleTrackIndices = new Set([0]);

    assert.equal(view.moveCurrentTimeToAdjacentKeyframe(1), true);
    assert.equal(view.currentTime, 3);
    assert.equal(view.moveCurrentTimeToAdjacentKeyframe(-1), true);
    assert.equal(view.currentTime, 1);
    view.visibleTrackIndices.clear();
    assert.equal(view.moveCurrentTimeToAdjacentKeyframe(1), false);
    assert.equal(view.currentTime, 1);

    view.visibleChannelNames = null;
    assert.equal(view.moveCurrentTimeToAdjacentKeyframe(1), true);
    assert.equal(view.currentTime, 2);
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
    assert.match(timeline, /const additive = graphChannel \|\| event\.shiftKey \|\| event\.ctrlKey \|\| event\.metaKey;/);
    assert.match(timeline, /_selectTrackChannels\(row, additive\)/);
});

test('Action Editor consumes keyframe shortcuts before they reach other panels', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');

    assert.match(panel, /event\.stopImmediatePropagation\(\)/);
    assert.match(panel, /key === 'delete' \|\| key === 'backspace'/);
    assert.match(panel, /key === 'x'/);
    assert.match(panel, /key === 'a'/);
    assert.match(panel, /timelineView\?\.toggleSelectAllKeys\(\)/);
    assert.match(panel, /deleteTimelineSelection\(\)/);
    assert.match(panel, /if \(timelineView\?\.selectedCameraMarkerId\)/);
    assert.match(panel, /else timelineView\?\.deleteSelection\(\)/);
});

test('Action layer and action switches preserve the global playhead', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');

    assert.match(panel, /const preservedCurrentTime = options\.resetTime === true/);
    assert.match(panel, /\? globalTimelineState\.time/);
    assert.match(panel, /timelineView\.setCurrentTime\(preservedCurrentTime, \{ snap: false \}\)/);
    assert.match(panel, /createTimeline\(\{ resetTime: true, evaluatePose: options\.evaluatePose !== false \}\)/);
    assert.match(panel, /preserveViewport: \['keys', 'move', 'scale', 'duplicate', 'handle'\]\.includes\(change\.kind\)/);
});

test('Action Editor uses the engine modal for destructive confirmations', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');

    assert.match(panel, /window\.EditorModal/);
    assert.match(panel, /editorModal\.confirm\(title, message, true\)/);
    assert.doesNotMatch(panel, /window\.confirm\s*\(/);
});

test('Action Editor groups toolbar commands into File, Edit, and Action menus', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');

    assert.match(panel, /createToolbarMenu\('File'\)/);
    assert.match(panel, /createToolbarMenu\('Edit'\)/);
    assert.match(panel, /createToolbarMenu\('Action'\)/);
    assert.match(panel, /\[saveButton, bakeActionButton, saveFbxButton, reloadButton, revertButton\]/);
    assert.match(panel, /\[undoButton, redoButton, copyButton, pasteButton, pasteFlippedButton, deleteButton, frameButton\]\.forEach\(\(item\) => editMenu\.addItem\(item\)\)/);
    assert.match(panel, /\[convertToSourceButton, cleanRepeatedButton, poseBreakdownButton, bakeSelectionButton, setCameraMarkerButton, addTimelineMarkerButton\]\.forEach\(\(item\) => actionMenu\.addItem\(item\)\)/);
    assert.match(panel, /fileMenu\.wrap,\s*editMenu\.wrap,\s*actionMenu\.wrap/);
    assert.match(panel, /convertToSourceButton\.disabled = convertingAction \|\| !hasDocument \|\| !\/\\\.action\$\/i\.test\(currentPath\)/);
});

test('Action Editor exposes the modal Pose Breakdowner from Action and Shift+E', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    assert.match(panel, /createMenuItem\('Pose Breakdowner'/);
    assert.match(panel, /poseBreakdownButton\.addEventListener\('click', startPoseBreakdown\)/);
    assert.match(panel, /const poseBreakdownShortcut = key === 'e' && event\.shiftKey/);
    assert.match(panel, /samplePoseBreakdown\(session\.context, session\.factor, session\.group, session\.axis\)/);
    assert.match(panel, /model\.insertKeyframes\([\s\S]*?\{ fromComposedPose: true \}/);
    assert.match(panel, /finishPoseBreakdown\(false\)/);
});

test('Action Editor exposes consecutive duplicate key cleanup for selected channels', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');

    assert.match(panel, /Clear Repeated/);
    assert.match(panel, /model\.removeConsecutiveDuplicateKeys\(selectedTrackIndices\(\)\)/);
});

test('Action Editor exposes an only-selected channel filter beside Insert Key', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    const timeline = read('engine/editor/animation/ActionTimelineView.js');

    assert.match(panel, /selectionFilterButton\.classList\.add\('action-editor-selection-filter'\)/);
    assert.match(panel, /insertKeyButton,\s*\n\s*selectionFilterButton,\s*\n\s*keyingLabel/);
    assert.match(panel, /getActionKeyingTargetLabelsForSelection\(\s*boundTarget,\s*getSelectedSceneIds\(\)/);
    assert.match(panel, /onlyShowSelectedChannels \? getSelectedTimelineChannelDefinitions\(\) : null/);
    assert.match(timeline, /setVisibleChannelDefinitions\(definitions = null\)/);
    assert.match(timeline, /visibleChannelNames\.has\(channelName\)/);
});

test('Action Editor derives its target from the selected object and exposes an Action dropdown', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    const binding = read('engine/editor/animation/ActionTargetBinding.js');
    const selection = read('engine/editor/selection/SelectionController.js');

    assert.match(panel, /actionLabel\.append\('Action'\)/);
    assert.match(panel, /createActionEditorActionPicker/);
    assert.match(panel, /getSelectedObjectContext\(\)/);
    assert.match(panel, /window\.getSelectedObjectUUIDs/);
    assert.match(panel, /ownerIds\.size !== 1/);
    assert.match(panel, /syncActionFromSelectedTarget\(\)/);
    assert.match(panel, /chooseActionForSelectedTarget\(path\)/);
    assert.match(panel, /edge-object-selection-changed/);
    assert.match(selection, /new windowRef\.CustomEvent\('edge-object-selection-changed'/);
    assert.doesNotMatch(panel, /action-editor-target-eyedrop/);
    assert.match(panel, /validateActionTargetCompatibility/);
    assert.match(panel, /Insert Key/);
    assert.match(panel, /model\.insertKeyframes\(entries, currentTime, getBoundTargetBaseValues\(\), \{ fromComposedPose: true \}\)/);
    assert.match(binding, /boneMatch = targetName\.match/);
    assert.match(binding, /WIDGET_PROPERTIES/);
});

test('Action Editor keeps animated widget values in the live widget state', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    const widgetBranchStart = panel.indexOf("if (boundTarget.kind === 'widget')", panel.indexOf('function previewBoundTargetAtTime'));
    const widgetBranchEnd = panel.indexOf('\n    }\n\n    async function ensureEditorTargetsLoaded', widgetBranchStart);
    const widgetBranch = panel.slice(widgetBranchStart, widgetBranchEnd);

    assert.match(widgetBranch, /applyActionTargetPreview\(model\.document, availableChannels, time\)/);
    assert.match(widgetBranch, /previewActionTargetWidget/);
    assert.doesNotMatch(widgetBranch, /restoreActionTargetState/);
});

test('Action Editor follows GUI widget selection and previews associated widget Actions', () => {
    const exporter = read('engine/editor/animation/ActionSourceConstraintExport.js');
    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    const guiPanel = read('engine/editor/ui/GUIEditorPanel.js');
    const service = read('engine/editor/animation/ActionEditorSceneAnimationService.js');

    assert.match(guiPanel, /new CustomEvent\('edge-widget-selection-changed'/);
    assert.match(panel, /window\.addEventListener\('edge-widget-selection-changed', onSelectedWidgetChanged\)/);
    assert.match(panel, /getSelectedTargetContext\(\)/);
    assert.match(panel, /actionAssociations\.getWidget\(widgetKey\)/);
    assert.match(exporter, /return bakeWidgetActionSource\(source,/);
    assert.match(service, /associations\.document\?\.widgetActions/);
    assert.match(service, /guiController\?\.previewActionTargetWidget\?/);
});

test('Action Editor uses one global time to preview every associated scene object without touching gameplay', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    const scenePreview = read('engine/editor/animation/ActionEditorScenePreview.js');

    assert.match(panel, /GLOBAL_TIMELINE_STATE_KEY = '__edgeActionEditorGlobalTimeline'/);
    assert.match(panel, /publishGlobalTimelineTime\(globalTimelineState, time, globalTimelineSource\)/);
    assert.match(panel, /globalTimelineState\.listeners\.add\(onGlobalTimelineTime\)/);
    assert.match(panel, /Object\.keys\(associations\)\.map\(async \(objectId\)/);
    assert.match(panel, /getScenePreviewDuration\(\)/);
    assert.match(panel, /applyActionEditorScenePreview\(previewBindings, time/);
    assert.match(panel, /getEditorEngine\(\)\?\.isPlaying === true/);
    assert.match(scenePreview, /if \(options\.isGameplayPlaying === true\)/);
    assert.match(scenePreview, /\(bindings \|\| \[\]\)\.forEach/);
});

test('Action Editor provides Play and Loop timeline playback', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');

    assert.match(panel, /createButton\('Play', 'Play the action from the current frame \(Alt\+A\)'\)/);
    assert.match(panel, /Stop action playback \(Alt\+A\)/);
    assert.match(panel, /loopLabel\.append\(loopInput, 'Loop'\)/);
    assert.match(panel, /loopInput\.checked = true/);
    assert.match(panel, /window\.requestAnimationFrame\(playbackTick\)/);
    assert.match(panel, /if \(loopInput\.checked\)/);
    assert.match(panel, /timelineView\.setCurrentTime\(end, \{ snap: false \}\)/);
    assert.match(panel, /onScrubStart: stopPlayback/);
    assert.ok(panel.indexOf('fpsLabel,\n        frameLabel,\n        playButton,\n        loopLabel') >= 0);
    assert.doesNotMatch(panel, /createButton\('Rec'/);
});

test('Action Editor FPS is global and controls preview playback speed', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    const associations = read('engine/editor/animation/ActionEditorAssociationStore.js');

    assert.deepEqual(panel.match(/\bplaybackReferenceFps\s*=/g), ['playbackReferenceFps =']);
    assert.match(panel, /const playbackReferenceFps = ACTION_PLAYBACK_REFERENCE_FPS;/);
    assert.match(panel, /return selectedFps \/ playbackReferenceFps;/);
    assert.match(panel, /playbackTime \+= delta \* getPlaybackRate\(\);/);
    assert.match(panel, /publishGlobalTimelineFps\(globalTimelineState, fps, globalTimelineSource\)/);
    assert.match(panel, /globalTimelineState\.fpsListeners\.add\(onGlobalTimelineFps\)/);
    assert.match(panel, /actionAssociations\.setTimelineFps\(fps\)/);
    assert.match(panel, /timelineView\?\.setFps\(nextFps\)/);
    assert.doesNotMatch(panel, /model\.setFps\(fps\)/);
    assert.match(associations, /timelineFps/);
    assert.match(associations, /async setTimelineFps\(fps\)/);
});

test('Action Editor lists action assets and stores editor-only object associations', () => {
    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    const associations = read('engine/editor/animation/ActionEditorAssociationStore.js');

    assert.match(panel, /\/fs\/search\?query=/);
    assert.match(panel, /action\|actionsrc/);
    assert.match(panel, /setAssociatedAction\(context, normalizedActionPath\)/);
    assert.match(panel, /actionAssociations\.setWidget\(context\.targetId, path\)/);
    assert.match(associations, /\.edge-editor\/action-bindings\.json/);
    assert.match(associations, /toProjectRelativeActionPath/);
    assert.doesNotMatch(panel, /eyedropper\.svg/);
});

test('Action Graph Editor draws and edits free Bezier handles', () => {
    const timeline = read('engine/editor/animation/ActionTimelineView.js');

    assert.match(timeline, /getActionCurveControlPoint/);
    assert.match(timeline, /_findGraphHandleHit\(point\)/);
    assert.match(timeline, /kind: 'handle'/);
    assert.match(timeline, /this\.model\.setCurveHandle/);
    assert.match(timeline, /this\.model\.clipModel\?\.transaction\?\.before \|\| this\.model\.transaction\?\.before/);
    assert.match(timeline, /context\.lineTo\(handleX, handleY\)/);
});

test('Action Graph Editor drags Bezier handles inside layered action sources', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const sourceTrack = { times: [0, 1], values: [0, 1], edgeBezierHandles: [
        { out: [{ time: 0.4, value: 0.4 }] }, null
    ] };
    const view = Object.create(ActionTimelineView.prototype);
    let edited = null;
    view.model = {
        transaction: { before: { layers: [] } },
        clipModel: { transaction: { before: { tracks: [sourceTrack] } } },
        previewTransaction(callback) { callback({ tracks: [sourceTrack] }); },
        setCurveHandle(ref, direction, offset) { edited = { ref, direction, offset }; return true; }
    };
    view.drag = {
        kind: 'handle',
        pointerId: 7,
        startPoint: { x: 40, y: 60 },
        handles: [{ ref: { trackIndex: 0, keyIndex: 0, componentIndex: 0 }, direction: 'out' }],
        moved: false
    };
    view.modalTransform = null;
    view.boxSelectArmed = false;
    view.pixelsPerSecond = 100;
    view.timelineStart = 0;
    view.canvas = { height: 100 };
    view.graphRange = { minimum: 0, maximum: 1, scale: 100 };
    view._eventCanvasPoint = () => ({ x: 50, y: 25 });
    view.render = () => {};
    view.onCurrentTimeChange = () => {};

    view._onPointerMove({ pointerId: 7, preventDefault() {} });

    assert.equal(view.drag.moved, true);
    assert.deepEqual(edited.ref, view.drag.handles[0].ref);
    assert.equal(edited.direction, 'out');
    assert.equal(edited.offset.time, 0.5);
    assert.equal(edited.offset.value, 0.75);
});

test('Graph Editor keeps multiple handle picks for one drag', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    const left = { ref: { trackIndex: 0, keyIndex: 1, componentIndex: 0 }, direction: 'in' };
    const right = { ref: { trackIndex: 0, keyIndex: 1, componentIndex: 0 }, direction: 'out' };
    view.mode = 'graph';
    view.selectedGraphHandles = new Map();
    view.model = { beginTransaction: () => true };
    view.canvas = { setPointerCapture() {} };
    view._closeKeyInterpolationMenu = () => {};
    view._eventCanvasPoint = (event) => event.point;
    view._findGraphHandleHit = (point) => point.x < 100 ? left : right;
    view.renderCanvas = () => {};
    const click = (x, shiftKey = false) => view._onPointerDown({
        button: 0, pointerId: 3, point: { x, y: 50 }, shiftKey, preventDefault() {}
    });
    click(80, true);
    click(120, true);
    assert.equal(view.selectedGraphHandles.size, 2);
    assert.equal(view.drag, undefined);
    click(80);
    assert.equal(view.drag.kind, 'handle');
    assert.equal(view.drag.handles.length, 2);
    assert.equal(view.selectedGraphHandles.size, 2);
});

test('Graph Editor box selection includes visible handles individually', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    const track = {
        type: 'number', interpolation: 'smooth', times: [0, 1, 2], values: [0, 1, 0],
        edgeBezierHandles: [null, { in: [{ time: -0.2, value: 0.5 }], out: [{ time: 0.2, value: 0.5 }] }, null]
    };
    view.mode = 'graph';
    view.model = { document: { tracks: [track] }, selection: [{ trackIndex: 0, keyIndex: 1, componentIndex: 0 }],
        setSelection(refs) { this.selection = refs; } };
    view.selectedGraphHandles = new Map();
    view._getGraphChannels = () => [{ trackIndex: 0, componentIndex: 0, track }];
    view._timeToX = (time) => time * 100;
    view._valueToY = (value) => 200 - value * 100;
    const handles = view._collectBoxSelectionHandles({ x: 70, y: 30 }, { x: 90, y: 70 });
    assert.deepEqual(handles.map(({ direction }) => direction), ['in']);

    view._collectBoxSelectionRefs = () => [];
    view.canvas = { classList: { remove() {} } };
    view.onSelectionChange = () => {};
    view.renderCanvas = () => {};
    view.drag = {
        kind: 'box-select', startPoint: { x: 70, y: 30 }, currentPoint: { x: 90, y: 70 },
        baseSelection: [...view.model.selection], baseHandleSelection: [], additive: true
    };
    view._finishBoxSelection();
    assert.equal(view.selectedGraphHandles.size, 1);
    assert.equal(Array.from(view.selectedGraphHandles.values())[0].direction, 'in');
});

test('Graph Editor moves selected Bezier handles together with G', async () => {
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    const track = {
        type: 'number', interpolation: 'smooth', times: [0, 1, 2], values: [0, 1, 0],
        edgeBezierHandles: [null, { in: [{ time: -0.2, value: 0.5 }], out: [{ time: 0.2, value: 0.5 }] }, null]
    };
    const refs = ['in', 'out'].map((direction) => ({
        ref: { trackIndex: 0, keyIndex: 1, componentIndex: 0 }, direction
    }));
    const moved = [];
    view.mode = 'graph';
    view.model = {
        document: { tracks: [track] }, selection: [refs[0].ref],
        beginTransaction() { this.transaction = { before: { tracks: [track] } }; return true; },
        previewTransaction(callback) { callback({ tracks: [track] }); },
        setCurveHandle(ref, direction, offset) { moved.push({ ref, direction, offset }); }
    };
    view.selectedGraphHandles = new Map(refs.map((item) => [`0:1:0:${item.direction}`, item]));
    view.propertyStripSelection = [];
    view.lastPointerPoint = { x: 100, y: 100 };
    view.pixelsPerSecond = 100;
    view.graphRange = { scale: 100 };
    view.canvas = { classList: { add() {} } };
    view.render = () => {};
    view.onCurrentTimeChange = () => {};
    assert.equal(view.startMoveSelection(), true);
    view._previewModalTransform({ x: 110, y: 80 });
    assert.deepEqual(moved.map(({ direction }) => direction), ['in', 'out']);
    assert.ok(Math.abs(moved[0].offset.time - (-0.1)) < 1e-8);
    assert.ok(Math.abs(moved[1].offset.time - 0.3) < 1e-8);
    assert.ok(moved.every(({ offset }) => Math.abs(offset.value - 0.7) < 1e-8));
});

test('Moving multiple Graph Editor handles commits one undoable edit', async () => {
    const { ActionClipModel } = await loadEsmModuleFromRepo('engine/editor/animation/ActionClipModel.js');
    const { ActionTimelineView } = await loadActionTimelineModule();
    const model = new ActionClipModel({
        name: 'Grouped handles', duration: 2,
        tracks: [{
            name: '.x', type: 'number', interpolation: 'smooth', times: [0, 1, 2], values: [0, 1, 0],
            edgeBezierHandles: [null, {
                in: [{ time: -0.2, value: 0.5 }], out: [{ time: 0.2, value: 0.5 }]
            }, null]
        }]
    });
    const view = Object.create(ActionTimelineView.prototype);
    view.model = model;
    view.mode = 'graph';
    view.pixelsPerSecond = 100;
    view.graphRange = { scale: 100 };
    const original = JSON.parse(JSON.stringify(model.document.tracks[0].edgeBezierHandles[1]));
    const handles = ['in', 'out'].map((direction) => ({
        ref: { trackIndex: 0, keyIndex: 1, componentIndex: 0 }, direction
    }));
    model.setSelection([handles[0].ref]);
    view.selectedGraphHandles = new Map(handles.map((handle) => [
        `0:1:0:${handle.direction}`, handle
    ]));
    assert.equal(model.beginTransaction(), true);
    assert.equal(view._previewGraphHandleMove(handles, { x: 100, y: 100 }, { x: 110, y: 80 }), true);
    assert.equal(model.commitTransaction(), true);
    const moved = model.document.tracks[0].edgeBezierHandles[1];
    assert.ok(Math.abs(moved.in[0].time - (-0.1)) < 1e-8);
    assert.ok(Math.abs(moved.out[0].time - 0.3) < 1e-8);
    assert.equal(model.undo(), true);
    assert.deepEqual(model.document.tracks[0].edgeBezierHandles[1], original);
    assert.deepEqual(model.selection, [handles[0].ref]);
    view._pruneGraphHandleSelection();
    assert.equal(view.selectedGraphHandles.size, 2);
});

test('Action Graph Editor and Dope Sheet open per-keyframe interpolation menus for multi-selection', async () => {
    const timeline = read('engine/editor/animation/ActionTimelineView.js');
    const panel = read('engine/editor/animation/ActionEditorPanel.js');
    const { ActionTimelineView } = await loadActionTimelineModule();
    const view = Object.create(ActionTimelineView.prototype);
    const point = { x: 42, y: 18 };
    const hit = { trackIndex: 2, keyIndex: 3, componentIndex: null };
    let openedHit = null;
    view.mode = 'dope';
    view.modalTransform = null;
    view.boxSelectArmed = false;
    view.drag = null;
    view._eventCanvasPoint = () => point;
    view._findDopeHit = (candidate) => candidate === point ? hit : null;
    view._openKeyInterpolationMenu = (_event, candidate) => { openedHit = candidate; };
    view._closeKeyInterpolationMenu = () => {};

    view._onContextMenu({ preventDefault() {} });

    assert.match(timeline, /_onContextMenu\(event\)/);
    assert.match(timeline, /this\.mode === 'graph' \? this\._findGraphHit\(point\) : this\._findDopeHit\(point\)/);
    assert.match(timeline, /const hitRefs = Array\.isArray\(hit\.summaryRefs\) \? hit\.summaryRefs : \[hit\]/);
    assert.match(timeline, /this\._setKeySelection\(hitRefs\)/);
    assert.match(timeline, /Set Keyframe Interpolation/);
    assert.match(timeline, /\['constant', 'Constant'\]/);
    assert.match(timeline, /\['linear', 'Linear'\]/);
    assert.match(timeline, /\['smooth', 'Bézier'\]/);
    assert.match(timeline, /this\.model\.setKeyframeInterpolation\?\.\(refs, mode\)/);
    assert.match(timeline, /uniqueKeyCount > 1/);
    assert.match(panel, /\.action-key-interpolation-menu/);
    assert.equal(openedHit, hit);
});

test('Action timeline uses theme colors for normal and selected keyframes', () => {
    const timeline = read('engine/editor/animation/ActionTimelineView.js');

    assert.match(timeline, /getThemeColor\('--editor-keyframe', DEFAULT_KEYFRAME_COLOR\)/);
    assert.match(timeline, /getThemeColor\('--editor-keyframe-selected', DEFAULT_SELECTED_KEYFRAME_COLOR\)/);
    assert.match(timeline, /groupSelected \? selectedKeyframeColor : keyframeColor/);
    assert.match(timeline, /isSelected \? selectedKeyframeColor : keyframeColor/);
    assert.doesNotMatch(timeline, /isSelected \? '#ffffff'/);
});
