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

test('Directional Pad output names do not shadow variables on other widgets', async () => {
    const [{ GUIManager }, { LogicAPI }] = await Promise.all([
        loadEsmModuleFromRepo('engine/core/GUIManager.js'),
        loadEsmModuleFromRepo('engine/core/api/LogicAPI.js')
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
    logic.engine = {};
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
