const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('Directional Pad is a supported widget and Virtual Grid Layout is removed', async () => {
    const { createWidget, sanitizeWidget } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    const pad = createWidget('directional-pad');

    assert.equal(pad.type, 'directional-pad');
    assert.equal(pad.name, 'Directional Pad');
    assert.equal(pad.width, 320);
    assert.equal(pad.height, 240);
    assert.equal(pad.directionalPadRadius, 64);
    assert.equal(pad.directionalPadDeadZone, 0.08);
    assert.equal(pad.directionalPadShowWhenIdle, false);
    assert.equal(pad.directionalPadActiveBaseBorderWidth, 3);
    assert.equal(pad.directionalPadActiveKnobBorderWidth, 3);
    assert.equal(pad.directionalPadKnobShadowY, 4);
    assert.equal(pad.directionalPadKnobShadowBlur, 12);
    assert.equal(pad.directionalPadActiveKnobShadowBlur, 12);
    assert.equal(sanitizeWidget({ type: 'virtual-grid-layout' }).type, 'panel');
});

test('Directional Pad calculates a clamped normalized vector with dead zone', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    manager.applyDirectionalPadVisualState = () => {};
    const record = {
        widget: {
            type: 'directional-pad',
            width: 320,
            height: 240,
            directionalPadRadius: 100,
            directionalPadDeadZone: 0.1
        },
        layoutRect: { width: 320, height: 240 },
        contentElement: {
            getBoundingClientRect: () => ({ left: 10, top: 20, width: 320, height: 240 })
        },
        directionalPadRuntime: {
            pointerId: 1,
            originClientX: NaN,
            originClientY: NaN,
            directionX: 0,
            directionY: 0,
            pressed: false
        }
    };

    assert.equal(manager.applyDirectionalPadFromClientPoint(record, 110, 120, { start: true }), true);
    assert.deepEqual(manager.getDirectionalPadState.call({ resolveWidgetRecord: () => record }, record.widget), {
        x: 0,
        y: 0,
        magnitude: 0,
        pressed: true
    });

    manager.applyDirectionalPadFromClientPoint(record, 210, 120);
    assert.equal(record.directionalPadRuntime.directionX, 1);
    assert.equal(record.directionalPadRuntime.directionY, 0);

    manager.applyDirectionalPadFromClientPoint(record, 110, 20);
    assert.equal(record.directionalPadRuntime.directionX, 0);
    assert.equal(record.directionalPadRuntime.directionY, -1);

    manager.applyDirectionalPadFromClientPoint(record, 610, 620);
    assert.ok(Math.hypot(record.directionalPadRuntime.directionX, record.directionalPadRuntime.directionY) <= 1.000001);

    assert.equal(manager.resetDirectionalPad(record), true);
    assert.equal(record.directionalPadRuntime.directionX, 0);
    assert.equal(record.directionalPadRuntime.directionY, 0);
    assert.equal(record.directionalPadRuntime.pressed, false);
});

test('Directional Pad switches between inactive and active appearance', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const base = { style: {} };
    const knob = { style: {} };
    const record = {
        widget: {
            type: 'directional-pad',
            width: 320,
            height: 240,
            directionalPadRadius: 64,
            directionalPadShowWhenIdle: true,
            directionalPadBaseColor: 'idle-base',
            directionalPadBaseBorderColor: 'idle-base-border',
            directionalPadBaseBorderWidth: 2,
            directionalPadKnobColor: 'idle-knob',
            directionalPadKnobBorderColor: 'idle-knob-border',
            directionalPadKnobBorderWidth: 2,
            directionalPadKnobShadowColor: 'idle-shadow',
            directionalPadKnobShadowX: 1,
            directionalPadKnobShadowY: 2,
            directionalPadKnobShadowBlur: 3,
            directionalPadKnobShadowSpread: 4,
            directionalPadActiveBaseColor: 'active-base',
            directionalPadActiveBaseBorderColor: 'active-base-border',
            directionalPadActiveBaseBorderWidth: 4,
            directionalPadActiveKnobColor: 'active-knob',
            directionalPadActiveKnobBorderColor: 'active-knob-border',
            directionalPadActiveKnobBorderWidth: 5,
            directionalPadActiveKnobShadowColor: 'active-shadow',
            directionalPadActiveKnobShadowX: 5,
            directionalPadActiveKnobShadowY: 6,
            directionalPadActiveKnobShadowBlur: 7,
            directionalPadActiveKnobShadowSpread: 8
        },
        layoutRect: { width: 320, height: 240 },
        contentElement: { getBoundingClientRect: () => ({ left: 0, top: 0, width: 320, height: 240 }) },
        directionalPadBaseElement: base,
        directionalPadKnobElement: knob,
        directionalPadRuntime: {
            originClientX: NaN,
            originClientY: NaN,
            directionX: 0,
            directionY: 0,
            pressed: false
        }
    };

    manager.applyDirectionalPadVisualState(record);
    assert.equal(base.style.background, 'idle-base');
    assert.equal(base.style.border, '2px solid idle-base-border');
    assert.equal(knob.style.background, 'idle-knob');
    assert.equal(knob.style.boxShadow, '1px 2px 3px 4px idle-shadow');

    record.directionalPadRuntime.pressed = true;
    record.directionalPadRuntime.originClientX = 120;
    record.directionalPadRuntime.originClientY = 100;
    manager.applyDirectionalPadVisualState(record);
    assert.equal(base.style.background, 'active-base');
    assert.equal(base.style.border, '4px solid active-base-border');
    assert.equal(knob.style.background, 'active-knob');
    assert.equal(knob.style.border, '5px solid active-knob-border');
    assert.equal(knob.style.boxShadow, '5px 6px 7px 8px active-shadow');
});

test('X-Ray Directional Pad tracks a pointer without consuming its DOM event', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const emitted = [];
    const record = {
        interfaceId: 'hud',
        siblingZIndex: 2,
        element: {
            isConnected: true,
            getBoundingClientRect: () => ({ left: 10, top: 20, right: 210, bottom: 220, width: 200, height: 200 })
        },
        widget: {
            id: 'move-pad',
            type: 'directional-pad',
            xray: true,
            enabled: true,
            interactive: true,
            visible: true,
            width: 200,
            height: 200,
            directionalPadRadius: 50,
            directionalPadDeadZone: 0
        },
        layoutRect: { width: 200, height: 200 },
        contentElement: {
            getBoundingClientRect: () => ({ left: 10, top: 20, width: 200, height: 200 })
        },
        directionalPadRuntime: {
            pointerId: null,
            originClientX: NaN,
            originClientY: NaN,
            directionX: 0,
            directionY: 0,
            pressed: false
        }
    };
    manager.widgetRecordsById = new Map([[record.widget.id, record]]);
    manager.activeHoldWidgets = new Map();
    manager.holdTickHandle = 1;
    manager.getEventClientPoint = (event) => ({ x: event.clientX, y: event.clientY });
    manager.syncCursorFromPointerEvent = () => true;
    manager.applyDirectionalPadVisualState = () => {};
    manager.emitWidgetEvent = (_interfaceId, _widget, _record, eventName) => emitted.push(eventName);
    manager.startHoldEventLoop = () => {};

    let prevented = false;
    let stopped = false;
    let capturedPointerId = null;
    let releasedPointerId = null;
    const captureTarget = {
        setPointerCapture: (pointerId) => { capturedPointerId = pointerId; },
        hasPointerCapture: (pointerId) => capturedPointerId === pointerId,
        releasePointerCapture: (pointerId) => {
            releasedPointerId = pointerId;
            capturedPointerId = null;
        }
    };
    const event = {
        pointerId: 7,
        pointerType: 'touch',
        clientX: 60,
        clientY: 70,
        target: captureTarget,
        preventDefault: () => { prevented = true; },
        stopPropagation: () => { stopped = true; }
    };
    assert.equal(manager.startXrayDirectionalPadPointer(event), true);
    assert.equal(record.directionalPadRuntime.pressed, true);
    assert.equal(capturedPointerId, 7);
    assert.equal(prevented, false);
    assert.equal(stopped, false);

    manager.handleXrayDirectionalPadPointerMove({ ...event, clientX: 110, clientY: 70 });
    assert.equal(record.directionalPadRuntime.directionX, 1);
    assert.equal(manager.releaseXrayDirectionalPadPointer(7), true);
    assert.equal(record.directionalPadRuntime.pressed, false);
    assert.equal(releasedPointerId, 7);
    assert.deepEqual(emitted, ['pressed', 'change', 'change', 'change', 'released']);
});

test('Directional Pad keeps tracking globally when Android pointer capture is unavailable', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const emitted = [];
    const record = {
        interfaceId: 'hud',
        widget: {
            id: 'move-pad',
            type: 'directional-pad',
            directionalPadRadius: 50,
            directionalPadDeadZone: 0
        },
        layoutRect: { width: 200, height: 200 },
        contentElement: {
            getBoundingClientRect: () => ({ left: 0, top: 0, width: 200, height: 200 })
        },
        directionalPadRuntime: {
            pointerId: 12,
            originClientX: 50,
            originClientY: 50,
            directionX: 0,
            directionY: 0,
            pressed: true
        }
    };
    manager.activeHoldWidgets = new Map([['move-pad:12', {
        kind: 'dom-directional-pad',
        pointerId: 12,
        interfaceId: 'hud',
        widget: record.widget,
        record
    }]]);
    manager.getEventClientPoint = (event) => ({ x: event.clientX, y: event.clientY });
    manager.syncCursorFromPointerEvent = () => true;
    manager.applyDirectionalPadVisualState = () => {};
    manager.emitWidgetEvent = (_interfaceId, _widget, _record, eventName) => emitted.push(eventName);

    manager.handleXrayDirectionalPadPointerMove({ pointerId: 12, clientX: 100, clientY: 50 });
    assert.equal(record.directionalPadRuntime.directionX, 1);
    assert.equal(record.directionalPadRuntime.pressed, true);

    assert.equal(manager.releaseXrayDirectionalPadPointer(12), true);
    assert.equal(record.directionalPadRuntime.pressed, false);
    assert.deepEqual(emitted, ['change', 'change', 'released']);
});

test('Directional Pad output names do not shadow variables on other widgets', async () => {
    const logicApiSource = await fs.readFile(path.join(REPO_ROOT, 'engine/core/api/LogicAPI.js'), 'utf8');
    const logicApiWithoutImports = logicApiSource.replace(/^import\s+.*?;\s*$/gm, '');
    const logicApiDependencyStubs = `
        const THREE = {};
        class ObjectAPI {}
        class AudioAPI {}
        class CameraAPI {}
        class SystemAPI {}
        class CharacterAPI {}
        class GuiAPI {}
        const GUI_API_METHODS = [];
        class InputNodeExecutionService {}
    `;
    const [{ GUIManager }, { LogicAPI }] = await Promise.all([
        loadEsmModuleFromRepo('engine/core/GUIManager.js'),
        import(`data:text/javascript;base64,${Buffer.from(`${logicApiDependencyStubs}\n${logicApiWithoutImports}`, 'utf8').toString('base64')}`)
    ]);
    const manager = Object.create(GUIManager.prototype);
    manager.getInterfaceContainingWidget = () => ({ id: 'hud', name: 'HUD' });
    manager.getDirectWidgetChildrenFromAsset = () => [];
    manager.getTabPageChildrenFromAsset = () => [];
    manager.getTabsList = () => [];
    manager.getDropdownOptionLabels = () => [];
    manager.cloneWidgetRuntimeValue = (value) => value;

    const directionVariable = { name: 'direction', type: 'Boolean', value: true };
    const panelWidget = {
        id: 'left-bar',
        type: 'panel',
        name: 'Left Bar',
        vars: [directionVariable],
        visible: true,
        enabled: true,
        interactive: true
    };
    const panelRef = manager.createWidgetRef(panelWidget);
    assert.equal('direction' in panelRef, false);
    assert.equal('directionX' in panelRef, false);
    assert.equal('pressed' in panelRef, false);

    const logic = Object.create(LogicAPI.prototype);
    logic.engine = {
        guiManager: {
            resolveWidgetHierarchyTarget: (ref) => ({ widget: ref })
        }
    };
    logic._widgetVariableIndexes = new WeakMap();
    logic.gui = {
        getWidgetVariable: logic.getWidgetVariable.bind(logic),
        setWidgetVariable: logic.setWidgetVariable.bind(logic)
    };
    logic._prepareWidgetVariableAccessors(panelRef);
    panelRef.direction = false;
    assert.equal(directionVariable.value, false);

    const padRef = manager.createWidgetRef({
        id: 'move-pad',
        type: 'directional-pad',
        name: 'Move Pad',
        vars: [],
        visible: true,
        enabled: true,
        interactive: true
    });
    assert.equal('direction' in padRef, true);
    assert.equal('directionX' in padRef, true);
    assert.equal('directionY' in padRef, true);
    assert.equal('pressed' in padRef, true);
});

test('Directional Pad editor, runtime pointer flow, icon, and script API stay wired', async () => {
    const [panel, manager, guiApi, logicApi, javascriptStub, pythonStub, icon] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/ui/GUIEditorPanel.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/GUIManager.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/api/GuiAPI.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/api/LogicAPI.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/ui/icons/DirectionalPad.svg'), 'utf8')
    ]);

    assert.match(panel, /'directional-pad': 'engine\/editor\/ui\/icons\/DirectionalPad\.svg'/);
    assert.doesNotMatch(panel.match(/const WIDGET_TYPES = \[[^\n]+/)?.[0] || '', /virtual-grid-layout/);
    assert.match(manager, /content\.addEventListener\('pointerdown'.*directionalPadRuntime/s);
    assert.match(manager, /content\.addEventListener\('pointermove'/);
    assert.match(manager, /content\.addEventListener\('pointercancel'/);
    assert.match(manager, /startXrayDirectionalPadPointer/);
    assert.match(manager, /touchAction: 'none'/);
    assert.match(manager, /dom-directional-pad/);
    assert.match(panel, /Active \(Touch \/ Drag\)/);
    assert.match(panel, /directionalPadActiveKnobColor/);
    assert.match(panel, /Knob Shadow/);
    assert.match(panel, /directionalPadActiveKnobShadowBlur/);
    assert.match(panel, /appearanceSection\.body\.appendChild\(subgroup\.container\)/);
    assert.doesNotMatch(panel, /appearanceSection\.body\.appendChild\(subgroup\.section\)/);
    assert.match(panel, /finally\s*\{[\s\S]*?this\.widgetDrag = null;[\s\S]*?removeEventListener\('pointerup'/);
    assert.match(guiApi, /'getDirectionalPadState', 'getDirectionalPadX', 'getDirectionalPadY'/);
    assert.match(logicApi, /getDirectionalPadState\(ref\)/);
    assert.match(javascriptStub, /readonly directionX\?: number/);
    assert.match(pythonStub, /directionX: Optional\[float\]/);
    assert.match(icon, /<svg/);
});

test('Directional Pad guide and shipped autocomplete stubs stay complete', async () => {
    const [guide, sidebar, javascriptStub, pythonStub, fixtureJavascriptStub, fixturePythonStub] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/editor/directional-pad.md'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/.vitepress/config.mjs'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'tests/fixtures/python/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'tests/fixtures/python/types/edge.pyi'), 'utf8')
    ]);

    assert.match(sidebar, /Directional Pad.*\/editor\/directional-pad/);
    assert.match(guide, /floating origin/i);
    assert.match(guide, /getDirectionalPadState/);
    assert.match(guide, /directionX/);
    assert.match(guide, /pressed.*change.*hold.*released.*cancel/s);

    for (const stub of [javascriptStub, fixtureJavascriptStub]) {
        assert.match(stub, /interface EdgeDirectionalPadState/);
        assert.match(stub, /readonly directionX\?: number/);
        assert.match(stub, /getDirectionalPadState\(ref: EdgeWidgetRef\)/);
        assert.doesNotMatch(stub, /setVirtualGridItemCount/);
    }

    for (const stub of [pythonStub, fixturePythonStub]) {
        assert.match(stub, /class EdgeDirectionalPadState\(TypedDict\)/);
        assert.match(stub, /directionX: Optional\[float\]/);
        assert.match(stub, /def getDirectionalPadState\(self, ref: EdgeWidgetRef\)/);
        assert.doesNotMatch(stub, /setVirtualGridItemCount/);
    }
});
