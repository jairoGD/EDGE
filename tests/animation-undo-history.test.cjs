const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModulesFromRepo } = require('./helpers/load-esm-module.cjs');

const root = path.resolve(__dirname, '..');

test('scene selection and action edits undo and redo in gesture order', async () => {
    const [historyModule, clipModule, orderModule] = await loadEsmModulesFromRepo([
        'engine/editor/history/ActionHistory.js',
        'engine/editor/animation/ActionClipModel.js',
        'engine/editor/history/HistoryOrder.js'
    ]);
    const { ActionHistory } = historyModule;
    const { ActionClipModel } = clipModule;
    const { chooseUndoHistory, chooseRedoHistory } = orderModule;
    const history = new ActionHistory(500);
    const clip = new ActionClipModel({ name: 'Idle', tracks: [], duration: 1 });
    let selection = '';
    const select = (name) => {
        const previous = selection;
        history.execute({ execute: () => { selection = name; }, undo: () => { selection = previous; } });
    };
    const undo = () => {
        const owner = chooseUndoHistory(clip, history);
        if (owner === 'scene') history.undo();
        else if (owner === 'action') clip.undo();
    };
    const redo = () => {
        const owner = chooseRedoHistory(clip, history);
        if (owner === 'scene') history.redo();
        else if (owner === 'action') clip.redo();
    };

    select('Bone');
    clip.mutate((document) => { document.name = 'Walk'; });
    select('IK helper');
    assert.equal(chooseUndoHistory(clip, history), 'scene');
    undo();
    assert.equal(selection, 'Bone');
    undo();
    assert.equal(clip.document.name, 'Idle');
    undo();
    assert.equal(selection, '');
    assert.equal(chooseRedoHistory(clip, history), 'scene');
    redo();
    assert.equal(selection, 'Bone');
    redo();
    assert.equal(clip.document.name, 'Walk');
    redo();
    assert.equal(selection, 'IK helper');
});

test('a new scene gesture invalidates redo of an undone action edit', async () => {
    const [historyModule, clipModule, orderModule] = await loadEsmModulesFromRepo([
        'engine/editor/history/ActionHistory.js',
        'engine/editor/animation/ActionClipModel.js',
        'engine/editor/history/HistoryOrder.js'
    ]);
    const history = new historyModule.ActionHistory();
    const clip = new clipModule.ActionClipModel({ name: 'Idle', tracks: [], duration: 1 });
    clip.mutate((document) => { document.name = 'Walk'; });
    clip.undo();
    history.execute({ execute() {}, undo() {} });
    assert.equal(orderModule.chooseRedoHistory(clip, history), null);
    assert.equal(clip.redo(), false);
});

test('layered action source edits share chronology with scene transforms', async () => {
    const [historyModule, sourceModule, orderModule] = await loadEsmModulesFromRepo([
        'engine/editor/history/ActionHistory.js',
        'engine/editor/animation/ActionSourceModel.js',
        'engine/editor/history/HistoryOrder.js'
    ]);
    const history = new historyModule.ActionHistory();
    const source = new sourceModule.ActionSourceModel({ name: 'Idle' });
    const originalLayerCount = source.layers.length;
    source.addLayer('Movement');
    assert.equal(source.layers.length, originalLayerCount + 1);
    let boneX = 0;
    history.execute({ execute() { boneX = 3; }, undo() { boneX = 0; } });
    assert.equal(orderModule.chooseUndoHistory(source, history), 'scene');
    history.undo();
    assert.equal(boneX, 0);
    assert.equal(orderModule.chooseUndoHistory(source, history), 'action');
    source.undo();
    assert.equal(source.layers.length, originalLayerCount);
    assert.equal(orderModule.chooseRedoHistory(source, history), 'action');
    source.redo();
    assert.equal(source.layers.length, originalLayerCount + 1);
    history.redo();
    assert.equal(boneX, 3);
});

test('IK helper transform undo saves the restored target before IK refresh', () => {
    const source = fs.readFileSync(path.join(root, 'engine/editor/history/Commands.js'), 'utf8');
    const start = source.indexOf('export class TransformCommand');
    const end = source.indexOf('export class DeleteObjectCommand', start);
    const declaration = source.slice(start, end).replaceAll('export class', 'class');
    const handle = {
        position: { x: 0, y: 0, z: 0, set(x, y, z) { Object.assign(this, { x, y, z }); } },
        rotation: { x: 0, y: 0, z: 0, set(x, y, z) { Object.assign(this, { x, y, z }); } },
        scale: { x: 1, y: 1, z: 1, set(x, y, z) { Object.assign(this, { x, y, z }); }, clone() { return { ...this }; } }
    };
    const settings = { x: 0 };
    const helper = { mesh: handle, syncEditorTransform() { settings.x = handle.position.x; } };
    const previousWindow = global.window;
    global.window = {
        editorIKController: { update() { handle.position.x = settings.x; } }
    };
    try {
        const { SetTransformCommand } = new Function('findObject', `${declaration}; return { SetTransformCommand };`)(() => helper);
        const transform = (x) => ({ position: { x, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 } });
        const command = new SetTransformCommand({ gameObjects: [] }, 'helper', transform(0), transform(5));
        command.execute();
        assert.equal(settings.x, 5);
        command.undo();
        assert.equal(settings.x, 0);
        assert.equal(handle.position.x, 0);
        command.execute();
        assert.equal(settings.x, 5);
    } finally {
        global.window = previousWindow;
    }
});
