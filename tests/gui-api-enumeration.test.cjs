const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

function createManager(GUIManager) {
    const manager = Object.create(GUIManager.prototype);
    manager.asset = {
        interfaces: [
            {
                id: 'hud-id',
                name: 'HUD',
                layer: 1,
                visible: true,
                interactive: true,
                widgets: [
                    { id: 'panel', name: 'Root Panel', logicName: 'root_panel', type: 'panel', visible: true, enabled: true, interactive: true, parentId: '' },
                    { id: 'play', name: 'Play', logicName: 'btn_play', type: 'button', visible: true, enabled: true, interactive: true, parentId: 'panel' },
                    { id: 'title', name: 'Title', logicName: 'title', type: 'label', visible: false, enabled: true, interactive: false, parentId: 'panel' }
                ]
            },
            {
                id: 'pause-id',
                name: 'PauseMenu',
                layer: 2,
                visible: false,
                interactive: true,
                widgets: [
                    { id: 'resume', name: 'Resume', logicName: 'btn_resume', type: 'button', visible: true, enabled: false, interactive: true, parentId: '' }
                ]
            }
        ]
    };
    manager.widgetRecordsById = new Map();
    manager.widgetRecordsByLogicName = new Map();
    manager.renderCount = 0;
    manager.render = () => { manager.renderCount += 1; };
    return manager;
}

test('GUI API lists interfaces as reusable runtime references', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = createManager(GUIManager);

    const interfaces = manager.getInterfaceList();
    assert.equal(interfaces.length, 2);
    assert.deepEqual(
        interfaces.map((entry) => [entry.name, entry.visible, entry.widgetCount, entry.rootWidgetCount]),
        [['HUD', true, 3, 1], ['PauseMenu', false, 1, 1]]
    );
    assert.equal(manager.getInterfaceCount({ visibleOnly: true }), 1);
    assert.equal(manager.getInterfaceList({ hiddenOnly: true })[0].name, 'PauseMenu');

    assert.equal(manager.setInterfaceVisible(interfaces[0], false), true);
    assert.equal(manager.isInterfaceVisible('HUD'), false);
    assert.equal(manager.renderCount, 1);
});

test('GUI API lists and filters widgets while exposing their exact type', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = createManager(GUIManager);

    assert.equal(manager.getWidgetCount('HUD'), 3);
    assert.deepEqual(manager.getWidgetList('HUD', { visibleOnly: true }).map((widget) => widget.id), ['panel', 'play']);
    assert.deepEqual(manager.getWidgetsByType('button').map((widget) => widget.id), ['play', 'resume']);
    assert.deepEqual(manager.getWidgetList(null, { rootOnly: true }).map((widget) => widget.id), ['panel', 'resume']);

    const play = manager.getWidgetByName('HUD', 'btn_play');
    assert.equal(play.interfaceName, 'HUD');
    assert.equal(play.parentId, 'panel');
    assert.equal(play.type, 'button');
    assert.equal(manager.getWidgetType(play), 'button');
    assert.equal(manager.isWidgetType(play, 'button'), true);
    assert.equal(manager.isWidgetType(play, 'label'), false);
    assert.equal(manager.getWidgetByIndex('PauseMenu', 0).id, 'resume');
});

test('widget list references update the exact hidden prefab instance when logic names repeat', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = createManager(GUIManager);
    const visibleWidget = manager.asset.interfaces[0].widgets[1];
    const hiddenWidget = manager.asset.interfaces[1].widgets[0];
    visibleWidget.logicName = 'shared_prefab_label';
    visibleWidget.text = 'Visible original';
    hiddenWidget.logicName = 'shared_prefab_label';
    hiddenWidget.text = 'Hidden original';

    const visibleRecord = { widget: visibleWidget };
    manager.widgetRecordsById.set(visibleWidget.id, visibleRecord);
    manager.widgetRecordsByLogicName.set(visibleWidget.logicName, visibleRecord);
    manager.applyWidgetStyles = () => {};

    const hiddenRef = manager.getWidgetList().find((widget) => widget.id === hiddenWidget.id);
    hiddenRef.text = 'Hidden translated';

    assert.equal(visibleWidget.text, 'Visible original');
    assert.equal(hiddenWidget.text, 'Hidden translated');
    assert.equal(
        manager.resolveWidgetInAsset({ id: hiddenWidget.id, logicName: hiddenWidget.logicName }),
        hiddenWidget
    );
});

test('GuiAPI namespace delegates interface and widget enumeration', async () => {
    const { GuiAPI } = await loadEsmModuleFromRepo('engine/core/api/GuiAPI.js');
    const calls = [];
    const logic = {
        getInterfaceList(options) {
            calls.push(['getInterfaceList', options]);
            return [{ id: 'hud-id', name: 'HUD' }];
        },
        getWidgetList(interfaceRef, options) {
            calls.push(['getWidgetList', interfaceRef, options]);
            return [{ id: 'play', type: 'button' }];
        },
        setInterfaceVisible(ref, visible) {
            calls.push(['setInterfaceVisible', ref, visible]);
            return true;
        }
    };
    const gui = new GuiAPI(logic);
    const interfaces = gui.getInterfaceList({ visibleOnly: true });
    const widgets = gui.getWidgetList(interfaces[0], { type: 'button' });

    assert.equal(gui.setInterfaceVisible(interfaces[0], false), true);
    assert.deepEqual(widgets, [{ id: 'play', type: 'button' }]);
    assert.deepEqual(calls, [
        ['getInterfaceList', { visibleOnly: true }],
        ['getWidgetList', { id: 'hud-id', name: 'HUD' }, { type: 'button' }],
        ['setInterfaceVisible', { id: 'hud-id', name: 'HUD' }, false]
    ]);
});

test('interface and widget enumeration is exposed in JS and Python stubs', async () => {
    const [guiApiSource, logicApiSource, javascriptStub, pythonStub, jsDocs, pythonDocs] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/core/api/GuiAPI.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/api/LogicAPI.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/scripting/api-gui.md'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/python/gui.md'), 'utf8')
    ]);

    assert.match(guiApiSource, /'getInterface', 'getInterfaceList', 'getInterfaceCount'/);
    assert.match(guiApiSource, /'getWidget', 'getWidgetList', 'getWidgetCount'/);
    assert.match(logicApiSource, /getWidgetsByType\(type, interfaceRef = null, options = \{\}\)/);
    assert.match(javascriptStub, /getInterfaceList\(options\?: EdgeInterfaceListOptions\): EdgeGUIInterface\[\]/);
    assert.match(javascriptStub, /getWidgetList\(interfaceRef\?: EdgeInterfaceRef \| null, options\?: EdgeWidgetListOptions\): EdgeWidget\[\]/);
    assert.match(javascriptStub, /type EdgeWidgetType =/);
    assert.match(pythonStub, /def getInterfaceList\(self, options: Optional\[EdgeInterfaceListOptions\] = \.\.\.\) -> List\[EdgeGUIInterface\]/);
    assert.match(pythonStub, /def getWidgetList\(self, interfaceRef: Optional\[EdgeInterfaceRef\] = \.\.\., options: Optional\[EdgeWidgetListOptions\] = \.\.\.\) -> List\[EdgeWidget\]/);
    assert.match(pythonStub, /EdgeWidgetType = Literal\[/);
    assert.match(jsDocs, /for \(const guiInterface of gui\.getInterfaceList\(\)\)/);
    assert.match(pythonDocs, /for gui_interface in gui\.getInterfaceList\(\)/);
});
