const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function createElement() {
    return {
        dataset: {}, children: [], isConnected: false,
        appendChild(child) { this.children.push(child); child.isConnected = true; },
        remove() { this.isConnected = false; },
        querySelector(selector) {
            if (selector === '.gc-capture-hint') return { textContent: '' };
            if (selector === '.gc-capture-cancel') return { onclick: null };
            return null;
        },
        querySelectorAll() { return []; }
    };
}

test('Game Controller capture records mouse wheel direction for actions and axes', async () => {
    const { createGameControllerUIController } = await loadEsmModuleFromRepo('engine/editor/project/GameControllerUIController.js');
    const listeners = new Map();
    const windowRef = {
        navigator: { getGamepads: () => [] },
        addEventListener(type, handler) { listeners.set(type, handler); },
        removeEventListener(type, handler) {
            if (listeners.get(type) === handler) listeners.delete(type);
        },
        requestAnimationFrame: () => 1,
        cancelAnimationFrame() {}
    };
    const documentRef = {
        body: createElement(),
        createElement,
        getElementById: () => null,
        addEventListener() {}
    };
    const controller = createGameControllerUIController({ windowRef, documentRef });
    for (const [mode, deltaY, value] of [['action', -120, 'wheelUp'], ['axis', 120, 'wheelDown']]) {
        const bindingList = createElement();
        controller.uiGCCaptureBinding(bindingList, mode);
        let prevented = false;
        listeners.get('wheel')({ deltaY: 0, preventDefault() { prevented = true; }, stopPropagation() {} });
        assert.equal(bindingList.children.length, 0);
        assert.equal(prevented, false);
        listeners.get('wheel')({
            deltaY,
            preventDefault() { prevented = true; },
            stopPropagation() {}
        });
        assert.equal(prevented, true);
        assert.equal(bindingList.children[0].dataset.type, 'mouse');
        assert.equal(bindingList.children[0].dataset.value, value);
        assert.equal(bindingList.children[0].dataset.mode, mode);
        assert.match(bindingList.children[0].innerHTML, new RegExp(`Mouse: Wheel ${deltaY < 0 ? 'Up' : 'Down'}`));
        assert.equal(listeners.has('wheel'), false);
    }
});
