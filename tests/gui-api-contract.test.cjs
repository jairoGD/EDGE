const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('GuiAPI delegates widget operations and widget-local messages', async () => {
    const { GuiAPI } = await loadEsmModuleFromRepo('engine/core/api/GuiAPI.js');
    const calls = [];
    const logic = {
        widgetClicked(ref, state) { calls.push(['widgetClicked', ref, state]); return ref === 'btn_pause' && state === 'hold'; },
        setWidgetText(ref, text) { calls.push(['setWidgetText', ref, text]); return true; },
        getWidgetVariable(ref, variableName, fallback) {
            calls.push(['getWidgetVariable', ref, variableName, fallback]);
            return 69;
        },
        playAction(ref, actionName, speed, loop, interruptMode, blendIn, blendOut, influence, mode) {
            calls.push(['playAction', ref, actionName, speed, loop, interruptMode, blendIn, blendOut, influence, mode]);
            return true;
        },
        System: {
            sendWidgetMessage(widget, messageName, content, options) {
                calls.push(['sendWidgetMessage', widget, messageName, content, options]);
                return { success: true, count: 1, payloads: [] };
            }
        }
    };
    const gui = new GuiAPI(logic);

    assert.equal(gui.widgetClicked('btn_pause', 'hold'), true);
    assert.equal(gui.setWidgetText('status', 'Paused'), true);
    assert.equal(gui.getWidgetVariable('btn_pause', 'newVar', 0), 69);
    assert.equal(gui.playAction('score3', 'scoreAction', 1, true, 'Instant'), true);
    assert.deepEqual(gui.sendWidgetMessage('btn_pause', 'PauseChanged', { open: true }), { success: true, count: 1, payloads: [] });
    assert.deepEqual(calls, [
        ['widgetClicked', 'btn_pause', 'hold'],
        ['setWidgetText', 'status', 'Paused'],
        ['getWidgetVariable', 'btn_pause', 'newVar', 0],
        ['playAction', 'score3', 'scoreAction', 1, true, 'Instant', undefined, undefined, undefined, undefined],
        ['sendWidgetMessage', 'btn_pause', 'PauseChanged', { open: true }, {}]
    ]);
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

    assert.match(logicApiSource, /this\.gui = new GuiAPI\(this\)/);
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
    assert.match(engineSource, /const factory = new Function\([\s\S]*?'logic',[\s\S]*?'gui',[\s\S]*?'gameObject'/);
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
