const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

async function createLoopHarness() {
    const filePath = path.join(REPO_ROOT, 'engine/core/Loop.js');
    const source = (await fs.readFile(filePath, 'utf8'))
        .replace('export class Loop', 'class Loop')
        + '\nthis.Loop = Loop;';

    let now = 0;
    let nextId = 1;
    const animationFrames = [];
    const timeouts = [];
    const cancelledAnimationFrames = [];
    const clearedTimeouts = [];
    const sandbox = {
        performance: { now: () => now },
        requestAnimationFrame(callback) {
            const entry = { id: nextId++, callback };
            animationFrames.push(entry);
            return entry.id;
        },
        cancelAnimationFrame(id) {
            cancelledAnimationFrames.push(id);
        },
        setTimeout(callback, delay) {
            const entry = { id: nextId++, callback, delay };
            timeouts.push(entry);
            return entry.id;
        },
        clearTimeout(id) {
            clearedTimeouts.push(id);
        },
        console
    };

    vm.runInNewContext(source, sandbox, { filename: filePath });
    return {
        Loop: sandbox.Loop,
        animationFrames,
        timeouts,
        cancelledAnimationFrames,
        clearedTimeouts,
        setNow(value) { now = value; }
    };
}

test('unlimited loop remains display-paced when VSync is disabled', async () => {
    const harness = await createLoopHarness();
    let updates = 0;
    let renders = 0;
    const loop = new harness.Loop(() => { updates++; }, () => { renders++; });
    loop.vsync = false;
    loop.targetFPS = 0;

    loop.start();

    assert.equal(updates, 1);
    assert.equal(renders, 1);
    assert.equal(harness.animationFrames.length, 1);
    assert.equal(harness.timeouts.length, 0);
});

test('limited non-VSync loop sleeps until the next frame instead of polling', async () => {
    const harness = await createLoopHarness();
    let updates = 0;
    const loop = new harness.Loop(() => { updates++; }, () => {});
    loop.vsync = false;
    loop.targetFPS = 100;

    loop.start();

    assert.equal(updates, 0);
    assert.equal(harness.animationFrames.length, 0);
    assert.equal(harness.timeouts.length, 1);
    assert.equal(harness.timeouts[0].delay, 10);

    harness.setNow(10);
    harness.timeouts[0].callback();

    assert.equal(updates, 1);
    assert.equal(harness.timeouts.length, 2);
    assert.equal(harness.timeouts[1].delay, 10);
});

test('stop cancels the scheduler that is actually active', async () => {
    const harness = await createLoopHarness();
    const loop = new harness.Loop(() => {}, () => {});
    loop.vsync = false;
    loop.targetFPS = 60;

    loop.start();
    const timeoutId = harness.timeouts[0].id;
    loop.stop();

    assert.deepEqual(harness.clearedTimeouts, [timeoutId]);
    assert.deepEqual(harness.cancelledAnimationFrames, []);
});
