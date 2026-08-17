const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('GUI over state reflects the current widget hover state continuously', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const widget = { id: 'btn_hover', enabled: true };
    const record = { widget, buttonHovered: true, contentElement: null };
    manager.widgetEventsById = new Map();
    manager.resolveWidgetHierarchyTarget = () => ({ widget, record });
    manager.resolveWidgetRecord = () => record;

    assert.equal(manager.hasWidgetEvent('btn_hover', 'over'), true);
    record.buttonHovered = false;
    assert.equal(manager.hasWidgetEvent('btn_hover', 'over'), false);
});

test('GUI hover resolves self from an isolated widget script host', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const widget = { id: 'btn_hover', enabled: true };
    const record = { widget, buttonHovered: true, contentElement: null };
    manager.widgetRecordsById = new Map([[widget.id, record]]);
    manager.widgetRecordsByLogicName = new Map();

    const widgetScriptSelf = { _widgetId: widget.id, _widget: widget };
    assert.equal(manager.isWidgetHovered(widgetScriptSelf), true);
    assert.equal(manager.hasWidgetEvent(widgetScriptSelf, 'over'), true);
});

test('GUI button hover polling uses event-backed state without querying CSS', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    let cssHoverQueries = 0;
    const widget = { id: 'btn_hover', type: 'button', enabled: true };
    const record = {
        widget,
        buttonHovered: false,
        contentElement: {
            matches() {
                cssHoverQueries += 1;
                return false;
            }
        }
    };
    manager.resolveWidgetRecord = () => record;

    assert.equal(manager.isWidgetHovered(widget), false);
    assert.equal(cssHoverQueries, 0);
});

test('GUI over state is exposed in JavaScript and Python autocomplete and docs', async () => {
    const [javascriptStub, pythonStub, pythonDocs, javascriptDocs] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/python/gui.md'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/scripting/api-gui.md'), 'utf8')
    ]);

    assert.match(javascriptStub, /'released' \| 'over'/);
    assert.match(pythonStub, /'released', 'over'/);
    assert.match(pythonDocs, /widgetClicked\("btn_confirm", "over"\)/);
    assert.match(javascriptDocs, /widgetClicked\('btn_confirm', 'over'\)/);
});
