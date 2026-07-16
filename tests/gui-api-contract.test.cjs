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
        widgetClicked(ref) { calls.push(['widgetClicked', ref]); return ref === 'btn_pause'; },
        setWidgetText(ref, text) { calls.push(['setWidgetText', ref, text]); return true; },
        System: {
            sendWidgetMessage(widget, messageName, content, options) {
                calls.push(['sendWidgetMessage', widget, messageName, content, options]);
                return { success: true, count: 1, payloads: [] };
            }
        }
    };
    const gui = new GuiAPI(logic);

    assert.equal(gui.widgetClicked('btn_pause'), true);
    assert.equal(gui.setWidgetText('status', 'Paused'), true);
    assert.deepEqual(gui.sendWidgetMessage('btn_pause', 'PauseChanged', { open: true }), { success: true, count: 1, payloads: [] });
    assert.deepEqual(calls, [
        ['widgetClicked', 'btn_pause'],
        ['setWidgetText', 'status', 'Paused'],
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
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/scripting/api-gui.md'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/project/ProjectAssetCreationController.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/inspector/LogicScriptAttachmentController.js'), 'utf8')
    ]);

    assert.match(logicApiSource, /this\.gui = new GuiAPI\(this\)/);
    assert.match(logicApiSource, /widgetClicked\(ref\)/);
    assert.match(guiManagerSource, /recordWidgetEvent\(widget, event\)/);
    assert.match(guiManagerSource, /hasWidgetEvent\(ref, state = 'click'\)/);
    assert.match(engineSource, /gui: this\.logic\.gui/);
    assert.match(engineSource, /const factory = new Function\([\s\S]*?'logic',[\s\S]*?'gui',[\s\S]*?'gameObject'/);
    assert.match(engineSource, /const module = factory\([\s\S]*?this\.logic,[\s\S]*?this\.logic\.gui,[\s\S]*?gameObject/);
    assert.match(engineSource, /clearFrameWidgetEvents\(\)/);
    assert.match(javascriptStub, /const gui: GuiAPI/);
    assert.match(javascriptStub, /widgetClicked\(ref: EdgeWidgetRef\): boolean/);
    assert.match(pythonStub, /class GuiAPI\(Protocol\)/);
    assert.match(pythonStub, /gui: GuiAPI/);
    assert.match(docsSource, /from edge import gui/);
    assert.match(projectTemplateSource, /from edge import gui, logic/);
    assert.match(attachmentTemplateSource, /from edge import gui, logic/);
});
