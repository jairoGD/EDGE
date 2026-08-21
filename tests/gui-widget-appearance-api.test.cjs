const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

function createAppearanceManager(GUIManager) {
    const manager = Object.create(GUIManager.prototype);
    const widget = {
        id: 'button-id',
        logicName: 'btn_inventory',
        name: 'Inventory',
        type: 'button',
        x: 10,
        y: 20,
        width: 160,
        height: 40,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        opacity: 1,
        pivot: [0.5, 0.5],
        value: 25,
        minValue: 0,
        maxValue: 100,
        checked: false,
        visible: true,
        enabled: true,
        interactive: true,
        buttonStates: {
            normal: { backgroundColor: '#111111', color: '#ffffff', borderColor: '#222222' },
            over: { backgroundColor: '#333333' },
            click: { backgroundColor: '#444444' }
        },
        colorTextureLayers: {
            'buttonStates.normal.backgroundColor': [{
                id: 'normal-layer',
                texturePath: 'textures/gui/normal.png',
                animateTexture: true,
                spriteColumns: 8,
                spriteRows: 4,
                spritePlayback: 'fixed',
                spriteFrame: 2,
                spriteStartFrame: 0,
                spriteEndFrame: 31
            }],
            'buttonStates.over.backgroundColor': [{
                id: 'hover-layer',
                texturePath: 'textures/gui/hover.png',
                animateTexture: true,
                spriteColumns: 4,
                spriteRows: 2,
                spritePlayback: 'fixed',
                spriteFrame: 0,
                spriteStartFrame: 0,
                spriteEndFrame: 7
            }]
        }
    };
    const record = { widget };
    manager.asset = {
        interfaces: [{
            id: 'hud',
            name: 'HUD',
            widgets: [widget]
        }]
    };
    manager.resolveWidgetRecord = (ref) => {
        const candidates = manager.getWidgetRefCandidates(ref);
        return candidates.some((candidate) => (
            candidate === widget.id || candidate === widget.logicName || candidate === widget.name
        )) ? record : null;
    };
    manager.styleApplyCount = 0;
    manager.applyWidgetStyles = () => {
        manager.styleApplyCount += 1;
    };
    const runtimeLayout = {
        offset: { x: widget.x, y: widget.y },
        localRect: { width: widget.width, height: widget.height }
    };
    manager.getWidgetRuntimeLayout = () => runtimeLayout;
    manager.applyWidgetOffsetAndSize = (_record, x, y, width, height) => {
        widget.x = runtimeLayout.offset.x = x;
        widget.y = runtimeLayout.offset.y = y;
        widget.width = runtimeLayout.localRect.width = width;
        widget.height = runtimeLayout.localRect.height = height;
        return true;
    };
    manager.render = () => {};
    return { manager, record, widget };
}

test('widget appearance references mutate colors and Texture Layers live', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const { manager, record, widget } = createAppearanceManager(GUIManager);
    const button = manager.createWidgetRef(record);

    assert.equal(button.background.value, '#111111');
    button.background.value = '#263449';
    assert.equal(widget.buttonStates.normal.backgroundColor, '#263449');

    button.background.textureLayers.frameIndex = 20;
    button.background.textureLayers.startFrame = 8;
    button.background.textureLayers.endFrame = 23;
    assert.equal(widget.colorTextureLayers['buttonStates.normal.backgroundColor'][0].spriteFrame, 20);
    assert.equal(widget.colorTextureLayers['buttonStates.normal.backgroundColor'][0].spriteStartFrame, 8);
    assert.equal(widget.colorTextureLayers['buttonStates.normal.backgroundColor'][0].spriteEndFrame, 23);

    button.hoverColor.textureLayers[0].frameIndex = 5;
    assert.equal(widget.colorTextureLayers['buttonStates.over.backgroundColor'][0].spriteFrame, 5);
    assert.equal(button.hoverColor.textureLayers.get(0).frameIndex, 5);
    assert.ok(manager.styleApplyCount >= 5);

    assert.equal(typeof button.background.textureLayers.py_clear, 'function');
    assert.equal(button.background.textureLayers.py_clear(), true);
    assert.deepEqual(button.background.textureLayers.toArray(), []);
});

test('GUI appearance methods support aliases and exact dotted paths', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const { manager, widget } = createAppearanceManager(GUIManager);

    assert.equal(manager.setWidgetAppearance('btn_inventory', 'hoverColor', '#4d93ff'), true);
    assert.equal(widget.buttonStates.over.backgroundColor, '#4d93ff');
    assert.equal(
        manager.getWidgetAppearance('btn_inventory', 'buttonStates.over.backgroundColor'),
        '#4d93ff'
    );

    assert.equal(
        manager.setWidgetTextureLayerProperty('btn_inventory', 'background', 0, 'frameIndex', 12),
        true
    );
    assert.equal(
        manager.getWidgetTextureLayerProperty('btn_inventory', 'background', 0, 'frameIndex'),
        12
    );
});

test('widget references expose live writable state and transform properties', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const { manager, record, widget } = createAppearanceManager(GUIManager);
    const button = manager.createWidgetRef(record);

    button.visible = false;
    button.enabled = false;
    button.interactive = false;
    button.text = 'Open Inventory';
    button.position = { x: 120, y: 48 };
    button.size = { width: 420, height: 260 };
    button.rotation = 8;
    button.scale.x = 1.5;
    button.scale.y = 0.75;
    button.opacity = 0.6;
    button.pivot = { x: 0, y: 1 };
    button.value = 50;
    button.checked = true;

    assert.equal(widget.visible, false);
    assert.equal(widget.enabled, false);
    assert.equal(widget.interactive, false);
    assert.equal(widget.text, 'Open Inventory');
    assert.deepEqual([button.x, button.y], [120, 48]);
    assert.deepEqual([button.width, button.height], [420, 260]);
    assert.equal(widget.rotation, 8);
    assert.deepEqual([widget.scaleX, widget.scaleY], [1.5, 0.75]);
    assert.equal(widget.opacity, 0.6);
    assert.deepEqual(widget.pivot, [0, 1]);
    assert.equal(widget.value, 50);
    assert.equal(widget.checked, true);
});

test('widget appearance API is exposed in GUI namespace, stubs, and documentation', async () => {
    const [guiApi, logicApi, javascriptStub, pythonStub, javascriptDocs, pythonDocs] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/core/api/GuiAPI.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/api/LogicAPI.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/scripting/api-gui.md'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/python/gui.md'), 'utf8')
    ]);

    assert.match(guiApi, /'getWidgetAppearance', 'setWidgetAppearance', 'getWidgetTextureLayers'/);
    assert.match(logicApi, /setWidgetTextureLayerProperty\(ref, propertyPath, layerIndex, propertyName, value\)/);
    assert.match(javascriptStub, /interface EdgeWidgetTextureLayer/);
    assert.match(javascriptStub, /readonly background: EdgeWidgetAppearanceField/);
    assert.match(javascriptStub, /frameIndex: number/);
    assert.match(pythonStub, /class EdgeWidgetTextureLayer\(Protocol\)/);
    assert.match(pythonStub, /background: EdgeWidgetAppearanceField/);
    assert.match(pythonStub, /frameIndex: int/);
    assert.match(javascriptDocs, /button\.background\.textureLayers\.frameIndex = 20/);
    assert.match(pythonDocs, /button\.background\.textureLayers\.frameIndex = 20/);
});
