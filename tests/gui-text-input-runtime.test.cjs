const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('Text Input assets sanitize input mode, auto focus, and keyboard consumption settings', async () => {
    const { createWidget, sanitizeWidget } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');

    const defaults = createWidget('text-input');
    assert.equal(defaults.inputMode, 'focused');
    assert.equal(defaults.autoFocus, false);
    assert.equal(defaults.consumeKeyboardInput, true);

    const configured = sanitizeWidget({
        type: 'text-input',
        inputMode: 'always',
        autoFocus: true,
        consumeKeyboardInput: false
    });
    assert.equal(configured.inputMode, 'always');
    assert.equal(configured.autoFocus, true);
    assert.equal(configured.consumeKeyboardInput, false);

    const invalid = sanitizeWidget({ type: 'text-input', inputMode: 'anything' });
    assert.equal(invalid.inputMode, 'focused');
});

test('Always Text Input captures keys without a per-frame update loop', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const events = [];
    const record = {
        interfaceId: 'main',
        widget: {
            id: 'player-name',
            type: 'text-input',
            text: '',
            inputMode: 'always',
            maxLength: 2,
            enabled: true,
            visible: true
        },
        contentElement: { isConnected: true, value: '' }
    };
    manager.windowActive = true;
    manager.pageVisible = true;
    manager.focusedWidgetId = '';
    manager.widgetRecordsById = new Map([[record.widget.id, record]]);
    manager.alwaysTextInputRecords = new Set([record]);
    manager.emitWidgetEvent = (_interfaceId, _widget, _record, state) => events.push(state);

    const sendKey = (key) => {
        const event = {
            key,
            target: { tagName: 'DIV' },
            preventDefault() { this.defaultWasPrevented = true; },
            stopPropagation() { this.propagationWasStopped = true; }
        };
        manager.handleAlwaysTextInputKeyDown(event);
        return event;
    };

    assert.equal(sendKey('A').defaultWasPrevented, true);
    sendKey('B');
    sendKey('C');
    assert.equal(record.widget.text, 'AB');
    sendKey('Backspace');
    assert.equal(record.widget.text, 'A');
    const pasteEvent = {
        target: { tagName: 'DIV' },
        clipboardData: { getData: () => 'Z' },
        preventDefault() { this.defaultWasPrevented = true; },
        stopPropagation() { this.propagationWasStopped = true; }
    };
    manager.handleAlwaysTextInputPaste(pasteEvent);
    assert.equal(record.widget.text, 'AZ');
    assert.equal(pasteEvent.defaultWasPrevented, true);
    sendKey('Enter');
    sendKey('Escape');
    assert.deepEqual(events, ['input', 'input', 'input', 'input', 'submit', 'cancel']);

    record.widget.text = '';
    record.contentElement.value = '';
    record.widget.consumeKeyboardInput = false;
    const sharedKey = sendKey('X');
    assert.equal(record.widget.text, 'X');
    assert.equal(sharedKey.defaultWasPrevented, undefined);
    assert.equal(sharedKey.propagationWasStopped, undefined);
});

test('Always Text Input never consumes editor keyboard input outside active Play capture', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    let captureActive = false;
    const record = {
        interfaceId: 'main',
        widget: {
            id: 'code',
            type: 'text-input',
            text: '',
            inputMode: 'always',
            enabled: true,
            visible: true
        },
        contentElement: { isConnected: true, value: '' }
    };
    manager.engine = {
        isEditorMode: true,
        isPlaying: false,
        isEditorGamePointerCaptureActive: () => captureActive
    };
    manager.windowActive = true;
    manager.pageVisible = true;
    manager.focusedWidgetId = '';
    manager.widgetRecordsById = new Map([[record.widget.id, record]]);
    manager.alwaysTextInputRecords = new Set([record]);
    manager.emitWidgetEvent = () => {};
    const makeEvent = () => ({
        key: 'A',
        target: { tagName: 'DIV' },
        preventDefault() { this.defaultWasPrevented = true; },
        stopPropagation() { this.propagationWasStopped = true; }
    });

    const stoppedEvent = makeEvent();
    manager.handleAlwaysTextInputKeyDown(stoppedEvent);
    assert.equal(stoppedEvent.defaultWasPrevented, undefined);
    assert.equal(record.widget.text, '');

    manager.engine.isPlaying = true;
    const editorEvent = makeEvent();
    manager.handleAlwaysTextInputKeyDown(editorEvent);
    assert.equal(editorEvent.defaultWasPrevented, undefined);
    assert.equal(record.widget.text, '');

    captureActive = true;
    const gameEvent = makeEvent();
    manager.handleAlwaysTextInputKeyDown(gameEvent);
    assert.equal(gameEvent.defaultWasPrevented, true);
    assert.equal(record.widget.text, 'A');
});

test('Text Input focus API controls the real input element and respects Disabled mode', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const originalDocument = global.document;
    const documentMock = { activeElement: null };
    global.document = documentMock;
    try {
        let selected = false;
        const widget = { id: 'name', type: 'text-input', inputMode: 'focused', visible: true, enabled: true };
        const contentElement = {
            focus() { documentMock.activeElement = this; },
            blur() { if (documentMock.activeElement === this) documentMock.activeElement = null; },
            select() { selected = true; }
        };
        const record = { widget, contentElement };
        manager.engine = null;
        manager.focusedWidgetId = '';
        manager.resolveWidgetRecord = () => record;
        manager.setFocusedWidget = () => true;
        manager.applyGuiFocusVisuals = () => {};

        assert.equal(manager.focusTextInput(widget, true), true);
        assert.equal(documentMock.activeElement, contentElement);
        assert.equal(selected, true);
        assert.equal(manager.isTextInputFocused(widget), true);
        assert.equal(manager.blurTextInput(widget), true);
        assert.equal(documentMock.activeElement, null);

        widget.inputMode = 'disabled';
        assert.equal(manager.focusTextInput(widget), false);
        assert.equal(documentMock.activeElement, null);
    } finally {
        global.document = originalDocument;
    }
});

test('Text Input widget reference helpers work through the real runtime methods', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const originalDocument = global.document;
    const documentMock = { activeElement: null, pointerLockElement: null };
    global.document = documentMock;
    const widget = {
        id: 'code',
        logicName: 'codeInput',
        name: 'Code Input',
        type: 'text-input',
        text: 'teste',
        visible: true,
        enabled: true,
        interactive: true,
        inputMode: 'always',
        autoFocus: false,
        consumeKeyboardInput: true,
        vars: []
    };
    manager.asset = { interfaces: [{ id: 'main', name: 'Main', widgets: [widget] }] };
    let selected = false;
    const contentElement = {
        value: 'teste',
        focus() { documentMock.activeElement = this; },
        blur() { if (documentMock.activeElement === this) documentMock.activeElement = null; },
        select() { selected = true; }
    };
    const record = { interfaceId: 'main', widget, contentElement };
    manager.widgetRecordsById = new Map([[widget.id, record]]);
    manager.widgetRecordsByLogicName = new Map([[widget.logicName, record]]);
    manager.alwaysTextInputRecords = new Set([record]);
    manager.focusedWidgetId = '';
    manager.engine = null;
    manager.setFocusedWidget = (ref) => {
        manager.focusedWidgetId = ref.id;
        return true;
    };
    manager.applyGuiFocusVisuals = () => {};
    manager.applyTextInputWidgetStyles = () => {};
    manager.applyWidgetStyles = (targetRecord) => {
        targetRecord.contentElement.value = String(targetRecord.widget.text || '');
    };
    const emittedEvents = [];
    manager.emitWidgetEvent = (_interfaceId, _widget, _record, state) => emittedEvents.push(state);

    try {
        const widgetRef = manager.createWidgetRef(record);

        assert.equal(widgetRef.text, 'teste');
        widgetRef.text = 'updated';
        assert.equal(widget.text, 'updated');
        assert.equal(contentElement.value, 'updated');

        assert.equal(widgetRef.focus(true), true);
        assert.equal(widgetRef.focused, true);
        assert.equal(selected, true);
        assert.equal(manager.focusedWidgetId, widget.id);
        assert.equal(widgetRef.blur(), true);
        assert.equal(widgetRef.focused, false);
        assert.equal(manager.focusedWidgetId, '');

        widgetRef.inputMode = 'disabled';
        assert.equal(widgetRef.inputMode, 'disabled');
        assert.equal(manager.alwaysTextInputRecords.has(record), false);
        assert.equal(widgetRef.focus(), false);
        widgetRef.inputMode = 'always';
        assert.equal(manager.alwaysTextInputRecords.has(record), true);

        widgetRef.inputMode = 'focused';
        widgetRef.autoFocus = true;
        assert.equal(widgetRef.autoFocus, true);
        assert.equal(widgetRef.focused, true);

        widgetRef.consumeKeyboardInput = false;
        assert.equal(widgetRef.consumeKeyboardInput, false);
        assert.equal(widget.consumeKeyboardInput, false);

        assert.equal(typeof widgetRef.clear, 'function');
        assert.equal(typeof widgetRef.py_clear, 'function');
        assert.equal(widgetRef.py_clear(), true);
        assert.equal(widget.text, '');
        assert.equal(contentElement.value, '');
        assert.deepEqual(emittedEvents, ['input']);
        assert.equal(Object.keys(widgetRef).includes('py_clear'), false);
    } finally {
        global.document = originalDocument;
    }
});

test('Text Input GUI namespace helpers forward arguments and results', async () => {
    const { GuiAPI } = await loadEsmModuleFromRepo('engine/core/api/GuiAPI.js');
    const calls = [];
    const logic = new Proxy({}, {
        get(_target, property) {
            return (...args) => {
                calls.push([property, ...args]);
                return property === 'isTextInputFocused' ? true : 'ok';
            };
        }
    });
    const gui = new GuiAPI(logic);

    assert.equal(gui.focusTextInput('codeInput', true), 'ok');
    assert.equal(gui.blurTextInput('codeInput'), 'ok');
    assert.equal(gui.clearTextInput('codeInput'), 'ok');
    assert.equal(gui.isTextInputFocused('codeInput'), true);
    assert.deepEqual(calls.filter(([name]) => [
        'focusTextInput', 'blurTextInput', 'clearTextInput', 'isTextInputFocused'
    ].includes(name)), [
        ['focusTextInput', 'codeInput', true],
        ['blurTextInput', 'codeInput'],
        ['clearTextInput', 'codeInput'],
        ['isTextInputFocused', 'codeInput']
    ]);
});

test('Text Input inspector, APIs, stubs, and documentation expose the complete contract', async () => {
    const [manager, asset, inspector, guiApi, logicApi, dts, pyi, jsDocs, pyDocs] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/core/GUIManager.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/shared/GUIAsset.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/ui/GUIEditorPanel.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/api/GuiAPI.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/api/LogicAPI.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/scripting/api-gui.md'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/python/widget-properties.md'), 'utf8')
    ]);

    assert.match(asset, /inputMode: 'focused'/);
    assert.match(asset, /autoFocus: false/);
    assert.match(asset, /consumeKeyboardInput: true/);
    assert.match(inspector, /createSelectField\('Input Mode'/);
    assert.match(inspector, /Disabled[\s\S]*When Focused[\s\S]*Always/);
    assert.match(inspector, /createCheckboxField\('Auto Focus'/);
    assert.match(inspector, /createCheckboxField\('Consume Keyboard Input'/);
    assert.match(manager, /boundAlwaysTextInputKeyDown/);
    assert.match(manager, /boundAlwaysTextInputPaste/);
    assert.match(manager, /widgetRef\.focus =/);
    assert.match(manager, /widgetRef\.clear =/);
    assert.match(manager, /Object\.defineProperty\(widgetRef, 'py_clear'/);
    assert.match(guiApi, /'focusTextInput', 'blurTextInput', 'clearTextInput', 'isTextInputFocused'/);
    assert.match(logicApi, /focusTextInput\(ref, selectAll = false\)/);

    for (const source of [dts, pyi]) {
        assert.match(source, /inputMode/);
        assert.match(source, /autoFocus/);
        assert.match(source, /consumeKeyboardInput/);
        assert.match(source, /focusTextInput/);
        assert.match(source, /clearTextInput/);
    }
    assert.match(jsDocs, /playerName\.text = 'Jairo'/);
    assert.match(jsDocs, /playerName\.focus\(true\)/);
    assert.match(pyDocs, /name_input\.focus\(True\)/);
    assert.match(pyDocs, /name_input\.inputMode = "focused"/);
    assert.match(pyDocs, /name_input\.consumeKeyboardInput = False/);
});
