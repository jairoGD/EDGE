const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('Play keeps the compilation toast visible until streamed compilation completes', async () => {
    const { createProjectPlayController } = await loadEsmModuleFromRepo('engine/editor/project/ProjectPlayController.js');
    const encoder = new TextEncoder();
    let streamController;
    const body = new ReadableStream({ start(controller) { streamController = controller; } });
    const progress = [];
    let closed = 0;
    let started = 0;
    const windowRef = {
        projectRoot: 'C:/project',
        fetch: async (url) => {
            assert.equal(url, '/api/python/compile_project_stream');
            return { ok: true, body };
        },
        showProgressToast() {
            return {
                setProgress(percent, message) { progress.push({ percent, message }); },
                close() { closed += 1; }
            };
        },
        async startEditorSimulation() { started += 1; }
    };
    const play = createProjectPlayController({ windowRef }).playGameInEditor();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(closed, 0);
    assert.equal(started, 0);

    streamController.enqueue(encoder.encode('{"event":"progress","completed":0,"total":2,"current":"scripts/first.py","phase":"checking"}\n'));
    streamController.enqueue(encoder.encode('{"event":"progress","completed":0,"total":2,"current":"scripts/first.py","phase":"compiling"}\n'));
    streamController.enqueue(encoder.encode('{"event":"progress","completed":1,"total":2,"current":"scripts/first.py"}\n'));
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(progress.at(-1).percent, 50);
    assert.ok(progress.some((entry) => entry.message.includes('Compiling Python scripts')));
    assert.equal(closed, 0);
    assert.equal(started, 0);

    streamController.enqueue(encoder.encode('{"event":"progress","completed":2,"total":2,"current":"scripts/second.py"}\n'));
    streamController.enqueue(encoder.encode('{"event":"done","result":{"status":"compiled","errors":[]}}\n'));
    streamController.close();
    assert.equal(await play, true);
    assert.equal(progress.at(-1).percent, 100);
    assert.equal(closed, 1);
    assert.equal(started, 1);
});

test('A compilation failure closes the progress toast and prevents Play', async () => {
    const { createProjectPlayController } = await loadEsmModuleFromRepo('engine/editor/project/ProjectPlayController.js');
    const encoder = new TextEncoder();
    const messages = [];
    let closed = 0;
    let started = 0;
    const windowRef = {
        projectRoot: 'C:/project',
        fetch: async () => ({
            ok: true,
            body: new ReadableStream({
                start(controller) {
                    controller.enqueue(encoder.encode('{"event":"done","result":{"status":"error","errors":[{"error":"Syntax error"}]}}\n'));
                    controller.close();
                }
            })
        }),
        showProgressToast: () => ({ setProgress() {}, close() { closed += 1; } }),
        showToast: (message) => messages.push(message),
        async startEditorSimulation() { started += 1; }
    };
    const didPlay = await createProjectPlayController({ windowRef }).playGameInEditor();
    assert.equal(didPlay, false);
    assert.equal(started, 0);
    assert.equal(closed, 1);
    assert.deepEqual(messages, ['Syntax error']);
});

test('in-editor Play waits for project and Terrain autosave before starting', async () => {
    const { createProjectPlayController } = await loadEsmModuleFromRepo('engine/editor/project/ProjectPlayController.js');
    const events = [];
    let finishSave;
    const windowRef = {
        projectRoot: 'C:/project',
        __meshEditController: { exit() { events.push('clean-mesh-edit'); } },
        fetch: async () => {
            events.push('compile');
            const encoder = new TextEncoder();
            return { ok: true, body: new ReadableStream({
                start(controller) {
                    controller.enqueue(encoder.encode('{"event":"done","result":{"status":"compiled","errors":[]}}\n'));
                    controller.close();
                }
            }) };
        },
        startEditorSimulation: async () => { events.push('start'); }
    };
    const controller = createProjectPlayController({
        windowRef,
        saveProject: (options) => {
            assert.equal(options.silentToast, true);
            events.push('save');
            return new Promise((resolve) => { finishSave = resolve; });
        }
    });
    const play = controller.playGameInEditor();
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(events, ['clean-mesh-edit', 'save']);
    finishSave(true);
    assert.equal(await play, true);
    assert.deepEqual(events, ['clean-mesh-edit', 'save', 'compile', 'start']);
});

test('in-editor Play stops when autosave fails', async () => {
    const { createProjectPlayController } = await loadEsmModuleFromRepo('engine/editor/project/ProjectPlayController.js');
    let started = false;
    const windowRef = {
        projectRoot: 'C:/project',
        fetch: async () => { throw new Error('Compilation should not start'); },
        startEditorSimulation: async () => { started = true; }
    };
    const result = await createProjectPlayController({ windowRef, saveProject: async () => false }).playGameInEditor();
    assert.equal(result, false);
    assert.equal(started, false);
});
