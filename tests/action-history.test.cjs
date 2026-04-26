const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('ActionHistory executes commands and tracks undo/redo stacks', async () => {
    const { ActionHistory } = await loadEsmModuleFromRepo('engine/editor/history/ActionHistory.js');
    const events = [];
    const history = new ActionHistory(10, () => events.push('changed'));

    const command = {
        executeCalls: 0,
        undoCalls: 0,
        execute() { this.executeCalls += 1; },
        undo() { this.undoCalls += 1; }
    };

    history.execute(command);
    assert.equal(command.executeCalls, 1);
    assert.equal(history.undoStack.length, 1);
    assert.equal(history.redoStack.length, 0);

    history.undo();
    assert.equal(command.undoCalls, 1);
    assert.equal(history.undoStack.length, 0);
    assert.equal(history.redoStack.length, 1);

    history.redo();
    assert.equal(command.executeCalls, 2);
    assert.equal(history.undoStack.length, 1);
    assert.equal(history.redoStack.length, 0);
    assert.equal(events.length, 3);
});

test('ActionHistory enforces max stack size and clears redo on new execute', async () => {
    const { ActionHistory } = await loadEsmModuleFromRepo('engine/editor/history/ActionHistory.js');
    const history = new ActionHistory(2);

    const makeCommand = (id) => ({
        id,
        execute() {},
        undo() {}
    });

    history.execute(makeCommand('a'));
    history.execute(makeCommand('b'));
    history.execute(makeCommand('c'));

    assert.deepEqual(history.undoStack.map((cmd) => cmd.id), ['b', 'c']);
    assert.equal(history.redoStack.length, 0);

    history.undo();
    assert.deepEqual(history.redoStack.map((cmd) => cmd.id), ['c']);

    history.execute(makeCommand('d'));
    assert.equal(history.redoStack.length, 0);
});
