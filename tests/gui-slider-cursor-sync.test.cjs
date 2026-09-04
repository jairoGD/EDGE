const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('captured slider pointer events keep the in-game cursor and input synchronized', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    manager.cursorState = { x: 0, y: 0 };
    manager.engine = { input: { mouse: { x: 0, y: 0 } } };
    manager.isPointerLockedToCanvas = () => false;
    manager.getRuntimeContainerRect = () => ({ left: 100, top: 40, width: 500, height: 300 });
    manager.convertRuntimePointToCanvasPoint = (x, y) => ({ x: x + 20, y: y + 10 });
    let refreshCount = 0;
    manager.refreshCursorElement = () => { refreshCount += 1; };

    assert.equal(manager.syncCursorFromPointerEvent({ clientX: 275, clientY: 165 }), true);
    assert.deepEqual(manager.getCursorPosition(), { x: 175, y: 125 });
    assert.deepEqual(manager.engine.input.mouse, { x: 195, y: 135 });
    assert.equal(refreshCount, 1);
});

test('slider cursor synchronization leaves pointer-lock virtual movement untouched', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    manager.cursorState = { x: 30, y: 45 };
    manager.engine = { input: { mouse: { x: 30, y: 45 } } };
    manager.isPointerLockedToCanvas = () => true;

    assert.equal(manager.syncCursorFromPointerEvent({ clientX: 400, clientY: 250 }), false);
    assert.deepEqual(manager.getCursorPosition(), { x: 30, y: 45 });
    assert.deepEqual(manager.engine.input.mouse, { x: 30, y: 45 });
});

test('runtime slider drag applies cursor synchronization before value early returns', async () => {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/GUIManager.js'), 'utf8');
    const sliderStart = source.indexOf("        if (widget.type === 'slider') {");
    const sliderEnd = source.indexOf('        const children = visibleDirectChildren;', sliderStart);
    const sliderSource = source.slice(sliderStart, sliderEnd);
    const syncIndex = sliderSource.indexOf('this.syncCursorFromPointerEvent(event);');
    const unchangedValueReturnIndex = sliderSource.indexOf('return false;', syncIndex);

    assert.ok(sliderStart >= 0 && sliderEnd > sliderStart, 'runtime slider event block was not found');
    assert.ok(syncIndex >= 0, 'runtime slider drag must synchronize the in-game cursor');
    assert.ok(unchangedValueReturnIndex > syncIndex, 'cursor synchronization must happen even when the slider value is unchanged');
});
