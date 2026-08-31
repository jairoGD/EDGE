const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');
const approximately = (actual, expected, tolerance = 0.0001) => {
    assert.ok(Math.abs(actual - expected) <= tolerance, `expected ${actual} to be within ${tolerance} of ${expected}`);
};

function createGestureRecord(overrides = {}) {
    const widget = {
        id: 'camera-gestures',
        type: 'gesture-pad',
        xray: false,
        enabled: true,
        interactive: true,
        visible: true,
        width: 400,
        height: 300,
        ...overrides
    };
    return {
        interfaceId: 'hud',
        siblingZIndex: 2,
        widget,
        element: {
            isConnected: true,
            getBoundingClientRect: () => ({ left: 10, top: 20, right: 410, bottom: 320, width: 400, height: 300 })
        },
        contentElement: {
            getBoundingClientRect: () => ({ left: 10, top: 20, right: 410, bottom: 320, width: 400, height: 300 })
        },
        layoutRect: { width: 400, height: 300 },
        gesturePadRuntime: {
            pointers: new Map(),
            active: false,
            touchCount: 0,
            dragX: 0,
            dragY: 0,
            panX: 0,
            panY: 0,
            zoom: 0,
            rotation: 0
        }
    };
}

function prepareManager(GUIManager, record) {
    const manager = Object.create(GUIManager.prototype);
    manager.widgetRecordsById = new Map([[record.widget.id, record]]);
    manager.activeHoldWidgets = new Map();
    manager.holdTickHandle = 1;
    manager.emitWidgetEvent = (_interfaceId, _widget, _record, eventName) => manager.emitted.push(eventName);
    manager.startHoldEventLoop = () => {};
    manager.getEventClientPoint = (event) => ({ x: event.clientX, y: event.clientY });
    manager.emitted = [];
    return manager;
}

test('Gesture Pad is a supported invisible widget with useful editor defaults', async () => {
    const { createWidget } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    const pad = createWidget('gesture-pad');

    assert.equal(pad.type, 'gesture-pad');
    assert.equal(pad.name, 'Gesture Pad');
    assert.equal(pad.width, 420);
    assert.equal(pad.height, 320);
});

test('Gesture Pad exposes normalized one-finger drag and remains active until the last finger leaves', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const record = createGestureRecord();
    const manager = prepareManager(GUIManager, record);

    assert.equal(manager.beginGesturePadPointer(record, 1, 110, 120), true);
    assert.equal(record.gesturePadRuntime.active, true);
    assert.equal(record.gesturePadRuntime.touchCount, 1);
    assert.deepEqual(manager.emitted, ['pressed', 'change']);

    assert.equal(manager.moveGesturePadPointer(record, 1, 142, 56), true);
    approximately(record.gesturePadRuntime.dragX, 0.5);
    approximately(record.gesturePadRuntime.dragY, -1);
    assert.deepEqual(manager.getGesturePadState(record.widget), {
        active: true,
        touchCount: 1,
        dragX: 0.5,
        dragY: -1,
        panX: 0,
        panY: 0,
        zoom: 0,
        rotation: 0
    });

    manager.resetGesturePadFrameDeltas(record);
    assert.deepEqual(manager.getGesturePadState(record.widget), {
        active: true,
        touchCount: 1,
        dragX: 0,
        dragY: 0,
        panX: 0,
        panY: 0,
        zoom: 0,
        rotation: 0
    });

    assert.equal(manager.endGesturePadPointer(record, 1, false), true);
    assert.equal(record.gesturePadRuntime.active, false);
    assert.equal(record.gesturePadRuntime.touchCount, 0);
    assert.deepEqual(manager.emitted.slice(-2), ['change', 'released']);
});

test('Gesture Pad exposes normalized multi-touch pan, pinch, and rotation', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const record = createGestureRecord();
    const manager = prepareManager(GUIManager, record);

    manager.beginGesturePadPointer(record, 1, 110, 120);
    manager.beginGesturePadPointer(record, 2, 210, 120);
    assert.equal(record.gesturePadRuntime.active, true);
    assert.equal(record.gesturePadRuntime.touchCount, 2);

    manager.moveGesturePadPointer(record, 2, 274, 120);
    approximately(record.gesturePadRuntime.panX, 0.5);
    approximately(record.gesturePadRuntime.panY, 0);
    approximately(record.gesturePadRuntime.zoom, 0.64);
    approximately(record.gesturePadRuntime.rotation, 0);
    approximately(record.gesturePadRuntime.dragX, 0);

    manager.resetGesturePadFrameDeltas(record);
    record.gesturePadRuntime.pointers.set(1, { x: 110, y: 120 });
    record.gesturePadRuntime.pointers.set(2, { x: 210, y: 120 });
    manager.moveGesturePadPointer(record, 2, 210, 184);
    assert.ok(record.gesturePadRuntime.panY > 0);
    assert.ok(record.gesturePadRuntime.rotation > 0);
    for (const key of ['dragX', 'dragY', 'panX', 'panY', 'zoom', 'rotation']) {
        assert.ok(record.gesturePadRuntime[key] >= -1 && record.gesturePadRuntime[key] <= 1, `${key} must stay normalized`);
    }

    manager.endGesturePadPointer(record, 2, false);
    assert.equal(record.gesturePadRuntime.active, true);
    assert.equal(record.gesturePadRuntime.touchCount, 1);
    manager.moveGesturePadPointer(record, 1, 174, 120);
    approximately(record.gesturePadRuntime.dragX, 1);

    manager.endGesturePadPointer(record, 1, false);
    assert.equal(record.gesturePadRuntime.active, false);
});

test('Gesture Pad uses all active touches in its similarity transform', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const previous = new Map([
        [1, { x: 0, y: 0 }],
        [2, { x: 100, y: 0 }],
        [3, { x: 50, y: 100 }]
    ]);
    const current = new Map();
    previous.forEach((point, id) => {
        current.set(id, {
            x: 20 + point.x * 2,
            y: 30 + point.y * 2
        });
    });

    const transform = manager.calculateGesturePadTransform(previous, current);
    approximately(transform.currentCentroid.x - transform.previousCentroid.x, 70);
    approximately(transform.currentCentroid.y - transform.previousCentroid.y, 30 + (100 / 3));
    approximately(transform.scale, 2);
    approximately(transform.rotation, 0);
});

test('Xray Gesture Pad starts with one finger without consuming touch DOM events', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const record = createGestureRecord({ xray: true });
    const manager = prepareManager(GUIManager, record);

    let prevented = false;
    let stopped = false;
    const makeEvent = (pointerId, clientX, clientY) => ({
        pointerId,
        pointerType: 'touch',
        clientX,
        clientY,
        preventDefault: () => { prevented = true; },
        stopPropagation: () => { stopped = true; }
    });

    assert.equal(manager.startXrayGesturePadPointer(makeEvent(1, 100, 100)), true);
    assert.equal(record.gesturePadRuntime.active, true);
    assert.equal(record.gesturePadRuntime.touchCount, 1);
    manager.handleXrayGesturePadPointerMove(makeEvent(1, 164, 100));
    approximately(record.gesturePadRuntime.dragX, 1);
    assert.equal(prevented, false);
    assert.equal(stopped, false);
    assert.equal(manager.releaseXrayGesturePadPointer(1), true);
    assert.equal(record.gesturePadRuntime.active, false);
});

test('Gesture Pad editor, API, docs, icon, and autocomplete stubs stay wired', async () => {
    const [panel, manager, guiApi, logicApi, guide, compiledGuide, sidebar, javascriptStub, pythonStub, fixtureJavascriptStub, fixturePythonStub, icon] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/ui/GUIEditorPanel.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/GUIManager.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/api/GuiAPI.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/api/LogicAPI.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/editor/gesture-pad.md'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/.vitepress/dist/editor/gesture-pad.html'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/.vitepress/config.mjs'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'tests/fixtures/python/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'tests/fixtures/python/types/edge.pyi'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/ui/icons/GesturePad.svg'), 'utf8')
    ]);

    assert.match(panel, /'gesture-pad': 'engine\/editor\/ui\/icons\/GesturePad\.svg'/);
    assert.match(panel, /one finger/i);
    assert.match(manager, /getGesturePadDragX/);
    assert.match(guiApi, /'getGesturePadState', 'getGesturePadDragX', 'getGesturePadDragY'/);
    assert.match(logicApi, /getGesturePadDragX\(ref\)/);
    assert.match(sidebar, /Gesture Pad.*\/editor\/gesture-pad/);
    for (const content of [guide, compiledGuide]) {
        assert.match(content, /dragX/);
        assert.match(content, /-1.*1/s);
        assert.match(content, /cameraRoot\.rotate\(pad\.dragY \* 3, pad\.dragX \* 3, 0\)/);
        assert.match(content, /gameCamera\.applyMovement\(0, 0, pad\.zoom \* 5\)/);
        assert.doesNotMatch(content, /panDelta/);
        assert.doesNotMatch(content, /rotationDelta/);
    }
    assert.match(icon, /<svg/);

    for (const stub of [javascriptStub, fixtureJavascriptStub]) {
        assert.match(stub, /interface EdgeGesturePadState/);
        assert.match(stub, /readonly dragX: number/);
        assert.match(stub, /getGesturePadDragX\(ref: EdgeWidgetRef\)/);
        assert.match(stub, /cameraRoot\.rotate\(pad\.dragY \* 3, pad\.dragX \* 3, 0\)/);
        assert.match(stub, /gameCamera\.applyMovement\(0, 0, pad\.zoom \* 5\)/);
        assert.doesNotMatch(stub, /panDeltaX/);
    }
    for (const stub of [pythonStub, fixturePythonStub]) {
        assert.match(stub, /class EdgeGesturePadState\(TypedDict\)/);
        assert.match(stub, /dragX: float/);
        assert.match(stub, /def getGesturePadDragX\(self, ref: EdgeWidgetRef\)/);
        assert.match(stub, /cameraRoot\.rotate\(pad\.dragY \* 3, pad\.dragX \* 3, 0\)/);
        assert.match(stub, /gameCamera\.applyMovement\(0, 0, pad\.zoom \* 5\)/);
        assert.doesNotMatch(stub, /panDeltaX/);
    }
});
