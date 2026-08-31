const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('primary Android touch maps to mouse button 0 and pointer movement', async () => {
    const previousWindow = globalThis.window;
    const previousDocument = globalThis.document;
    globalThis.window = { addEventListener() {}, innerWidth: 400, innerHeight: 300 };
    globalThis.document = { addEventListener() {}, pointerLockElement: null };

    try {
        const { InputSystem } = await loadEsmModuleFromRepo('engine/core/InputSystem.js');
        const canvas = {
            style: {},
            addEventListener() {},
            getBoundingClientRect: () => ({ left: 10, top: 20, width: 400, height: 300 }),
            requestPointerLock() {}
        };
        const input = new InputSystem(canvas);
        assert.equal(canvas.style.touchAction, 'none');
        assert.equal(canvas.style.overscrollBehavior, 'none');
        let prevented = 0;
        const preventDefault = () => { prevented += 1; };

        input._onTouchStart({
            changedTouches: [{ identifier: 7, clientX: 30, clientY: 50 }],
            preventDefault
        });
        assert.equal(input.mousePressed(0), true);
        assert.equal(input.mouseDown(0), true);
        assert.deepEqual({ x: input.mouse.x, y: input.mouse.y }, { x: 20, y: 30 });

        input.postUpdate();
        input._onTouchMove({
            touches: [{ identifier: 7, clientX: 45, clientY: 61 }],
            preventDefault
        });
        assert.deepEqual({ x: input.mouse.x, y: input.mouse.y, dx: input.mouse.dx, dy: input.mouse.dy }, {
            x: 35,
            y: 41,
            dx: 15,
            dy: 11
        });

        input._onTouchEnd({
            changedTouches: [{ identifier: 7, clientX: 45, clientY: 61 }],
            preventDefault
        });
        assert.equal(input.mouseReleased(0), true);
        assert.equal(input.mouseDown(0), false);
        assert.equal(prevented, 3);
    } finally {
        globalThis.window = previousWindow;
        globalThis.document = previousDocument;
    }
});
