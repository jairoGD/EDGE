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
