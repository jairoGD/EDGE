const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('cursor visibility is declared only on the public GUI API', async () => {
    for (const base of ['Documentation/types', 'tests/fixtures/python/types']) {
        const [javascriptStub, pythonStub] = await Promise.all([
            fs.readFile(path.join(REPO_ROOT, base, 'edge.d.ts'), 'utf8'),
            fs.readFile(path.join(REPO_ROOT, base, 'edge.pyi'), 'utf8')
        ]);
        const javascriptInternal = javascriptStub.split('interface LogicAPIInternal {')[1]?.split('type GuiAPI =')[0] || '';
        const javascriptGui = javascriptStub.split('type GuiAPI =')[1]?.split('type LogicAPI =')[0] || '';
        const pythonInternal = pythonStub.split('class _LogicAPIInternal(Protocol):')[1]?.split('class LogicAPI(Protocol):')[0] || '';
        const pythonGui = pythonStub.split('class GuiAPI(Protocol):')[1]?.split('\n\nlogic: LogicAPI')[0] || '';

        assert.doesNotMatch(javascriptInternal, /setCursorVisible/);
        assert.match(javascriptGui, /setCursorVisible\(visible: boolean\)/);
        assert.doesNotMatch(pythonInternal, /def setCursorVisible\(/);
        assert.match(pythonGui, /def setCursorVisible\(self, visible: bool\)/);
    }
});

test('public GUI stubs match the runtime namespace without leaking into logic', async () => {
    const guiRuntime = await fs.readFile(path.join(REPO_ROOT, 'engine/core/api/GuiAPI.js'), 'utf8');
    const list = guiRuntime.split('GUI_API_METHODS = Object.freeze([')[1]?.split(']);')[0] || '';
    const runtimeMethods = [...list.matchAll(/'([^']+)'/g)].map((match) => match[1]);
    assert.equal(new Set(runtimeMethods).size, runtimeMethods.length);

    for (const base of ['Documentation/types', 'tests/fixtures/python/types']) {
        const [javascriptStub, pythonStub] = await Promise.all([
            fs.readFile(path.join(REPO_ROOT, base, 'edge.d.ts'), 'utf8'),
            fs.readFile(path.join(REPO_ROOT, base, 'edge.pyi'), 'utf8')
        ]);
        const pick = javascriptStub.split('type GuiAPI = Pick<LogicAPIInternal,')[1]?.split('> & {')[0] || '';
        const guiExtras = javascriptStub.split('> & {')[1]?.split('};')[0] || '';
        const jsGuiMethods = [
            ...[...pick.matchAll(/'([^']+)'/g)].map((match) => match[1]),
            ...[...guiExtras.matchAll(/^\s+(\w+)\(/gm)].map((match) => match[1])
        ];
        const pythonLogic = pythonStub.split('class LogicAPI(Protocol):')[1]?.split('class GuiAPI(Protocol):')[0] || '';
        const pythonGui = pythonStub.split('class GuiAPI(Protocol):')[1]?.split('\n\nlogic: LogicAPI')[0] || '';
        const pyGuiMethods = [...pythonGui.matchAll(/^    def (\w+)\(/gm)].map((match) => match[1]);

        assert.deepEqual([...new Set(jsGuiMethods)].sort(), [...runtimeMethods, 'sendWidgetMessage'].sort());
        assert.deepEqual([...new Set(pyGuiMethods)].sort(), [...runtimeMethods, 'sendWidgetMessage'].sort());
        assert.equal(new Set(jsGuiMethods).size, jsGuiMethods.length);
        assert.equal(new Set(pyGuiMethods).size, pyGuiMethods.length);
        for (const method of runtimeMethods) {
            assert.doesNotMatch(pythonLogic, new RegExp(`^    def ${method}\\(`, 'm'));
        }
    }
});

test('GuiAPI delegates widget operations and widget-local messages', async () => {
    const { GuiAPI } = await loadEsmModuleFromRepo('engine/core/api/GuiAPI.js');
    const calls = [];
    const logic = {
        widgetClicked(ref, state) { calls.push(['widgetClicked', ref, state]); return ref === 'btn_pause' && state === 'hold'; },
        getWidgetVariable(ref, variableName, fallback) {
            calls.push(['getWidgetVariable', ref, variableName, fallback]);
            return 69;
        },
        getWidgetValue(ref, valueType) {
            calls.push(['getWidgetValue', ref, valueType]);
            return 120;
        },
        setWidgetValue(ref, valueType, value) {
            calls.push(['setWidgetValue', ref, valueType, value]);
            return true;
        },
        createWidgetFromPrefab(prefabRef, parentRef, idPrefix, interfaceRef) {
            calls.push(['createWidgetFromPrefab', prefabRef, parentRef, idPrefix, interfaceRef]);
            return { id: idPrefix };
        },
        System: {
            _sendWidgetMessage(widget, messageName, content, options) {
                calls.push(['sendWidgetMessage', widget, messageName, content, options]);
                return { success: true, count: 1, payloads: [] };
            }
        }
    };
    const gui = new GuiAPI(logic);

    assert.equal(gui.widgetClicked('btn_pause', 'hold'), true);
    assert.equal(gui.setWidgetText, undefined);
    assert.equal(gui.getWidgetVariable('btn_pause', 'newVar', 0), 69);
    assert.equal(gui.getWidgetValue('pause_panel', 'Position X'), 120);
    assert.equal(gui.setWidgetValue('pause_panel', 'Opacity', 0.5), true);
    assert.deepEqual(
        gui.createWidgetFromPrefab('Inventory Slot', 'InventoryGrid', 'slot-4', 'HUD'),
        { id: 'slot-4' }
    );
    assert.equal(gui.playAction, undefined);
    assert.deepEqual(gui.sendWidgetMessage('btn_pause', 'PauseChanged', { open: true }), { success: true, count: 1, payloads: [] });
    assert.deepEqual(calls, [
        ['widgetClicked', 'btn_pause', 'hold'],
        ['getWidgetVariable', 'btn_pause', 'newVar', 0],
        ['getWidgetValue', 'pause_panel', 'Position X'],
        ['setWidgetValue', 'pause_panel', 'Opacity', 0.5],
        ['createWidgetFromPrefab', 'Inventory Slot', 'InventoryGrid', 'slot-4', 'HUD'],
        ['sendWidgetMessage', 'btn_pause', 'PauseChanged', { open: true }, {}]
    ]);
});

test('LogicAPI maps positional Widget Prefab parameters to the runtime manager', async () => {
    const [source, javascriptStub, pythonStub] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/core/api/LogicAPI.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8')
    ]);
    assert.match(source, /createWidgetFromPrefab\(prefabRef, parentRef = null, idPrefix = '', interfaceRef = null\)/);
    assert.match(source, /instantiateWidgetPrefabRuntime\(prefabRef, \{\s*parentRef,\s*idPrefix,\s*interfaceRef\s*\}\)/);
    assert.match(source, /return this\._prepareWidgetVariableAccessors\(created\?\.root \|\| null\)/);
    assert.match(javascriptStub, /createWidgetFromPrefab\([^\n]+\): EdgeWidget \| null/);
    assert.match(pythonStub, /def createWidgetFromPrefab\([^\n]+\) -> Optional\[EdgeWidget\]/);
    assert.doesNotMatch(javascriptStub, /EdgeWidgetPrefabInstance/);
    assert.doesNotMatch(pythonStub, /EdgeWidgetPrefabInstance/);
});

test('GUI event polling is exposed to JavaScript and Python scripts', async () => {
    const [logicApiSource, guiManagerSource, engineSource, javascriptStub, pythonStub, docsSource, projectTemplateSource, attachmentTemplateSource] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/core/api/LogicAPI.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/GUIManager.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/python/gui.md'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/project/ProjectAssetCreationController.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/inspector/LogicScriptAttachmentController.js'), 'utf8')
    ]);

    assert.match(logicApiSource, /this\.gui = new GuiAPI\(guiLogic\)/);
    assert.match(logicApiSource, /widgetClicked\(ref, state = 'click'\)/);
    assert.match(guiManagerSource, /recordWidgetEvent\(widget, event\)/);
    assert.match(guiManagerSource, /recordWidgetEvent\(target\.widget, event\)/);
    assert.match(guiManagerSource, /let suppressNextNativePointerClick = false/);
    assert.match(guiManagerSource, /suppressNextNativePointerClick = true/);
    assert.match(guiManagerSource, /if \(suppressNextNativePointerClick\) \{/);
    assert.match(guiManagerSource, /window\.addEventListener\('pointerup', this\.boundUncapturedPointerUp\)/);
    assert.match(guiManagerSource, /releaseDomButtonHoldForPointer\(pointerId\)/);
    assert.match(guiManagerSource, /hasWidgetEvent\(ref, state = 'click'\)/);
    assert.match(engineSource, /gui: this\.logic\.gui/);
    assert.match(engineSource, /const factory = new Function\([\s\S]*?'logic',[\s\S]*?'gui',[\s\S]*?'scriptOwner'/);
    assert.match(engineSource, /const module = factory\([\s\S]*?this\.logic,[\s\S]*?this\.logic\.gui,[\s\S]*?gameObject/);
    assert.match(engineSource, /clearFrameWidgetEvents\(\)/);
    assert.match(javascriptStub, /const gui: GuiAPI/);
    assert.match(javascriptStub, /type EdgeGUIEventState/);
    assert.match(javascriptStub, /widgetClicked\(ref: EdgeWidgetRef, state\?: EdgeGUIEventState\): boolean/);
    assert.match(javascriptStub, /state\?: EdgeGUIEventState/);
    assert.match(pythonStub, /class GuiAPI\(Protocol\)/);
    assert.match(pythonStub, /EdgeGUIEventState = Literal/);
    assert.match(pythonStub, /def widgetClicked\(self, ref: EdgeWidgetRef, state: EdgeGUIEventState = \.\.\.\) -> bool/);
    assert.match(pythonStub, /gui: GuiAPI/);
    assert.match(docsSource, /from edge import gui/);
    assert.match(projectTemplateSource, /from edge import gui, logic/);
    assert.match(attachmentTemplateSource, /from edge import gui, logic/);
});
