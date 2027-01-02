const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('Game Controller defaults include common movement, confirm, and mouse mappings', async () => {
    const mod = await loadEsmModuleFromRepo('engine/editor/project/GameControllerDefaults.js');
    const defaults = mod.createDefaultGameControllerData();

    assert.deepEqual(defaults.actions, [
        { name: 'up', bindings: [{ type: 'key', value: 'w' }, { type: 'key', value: 'arrowup' }] },
        { name: 'down', bindings: [{ type: 'key', value: 's' }, { type: 'key', value: 'arrowdown' }] },
        { name: 'left', bindings: [{ type: 'key', value: 'a' }, { type: 'key', value: 'arrowleft' }] },
        { name: 'right', bindings: [{ type: 'key', value: 'd' }, { type: 'key', value: 'arrowright' }] },
        { name: 'confirm', bindings: [{ type: 'key', value: 'enter' }] }
    ]);
    assert.deepEqual(defaults.axes, [
        {
            name: 'horizontal',
            bindings: [
                { type: 'key', value: 'a', scale: -1 },
                { type: 'key', value: 'arrowleft', scale: -1 },
                { type: 'key', value: 'd', scale: 1 },
                { type: 'key', value: 'arrowright', scale: 1 }
            ]
        },
        {
            name: 'vertical',
            bindings: [
                { type: 'key', value: 's', scale: -1 },
                { type: 'key', value: 'arrowdown', scale: -1 },
                { type: 'key', value: 'w', scale: 1 },
                { type: 'key', value: 'arrowup', scale: 1 }
            ]
        },
        { name: 'mouseX', bindings: [{ type: 'mouse', value: 'deltaX', scale: 1, sensitivity: 0.01 }] },
        { name: 'mouseY', bindings: [{ type: 'mouse', value: 'deltaY', scale: 1, sensitivity: 0.01 }] }
    ]);
    assert.deepEqual(defaults.axis2, [
        { name: 'movement', xAxis: 'horizontal', yAxis: 'vertical' }
    ]);
});

test('Game Controller defaults disable optional render filtering', async () => {
    const mod = await loadEsmModuleFromRepo('engine/editor/project/GameControllerDefaults.js');
    const defaults = mod.createDefaultGameControllerData();

    assert.equal(defaults.antialias, false);
    assert.equal(defaults.useMipmaps, false);
    assert.equal(defaults.useInterfaceMipmaps, false);
});

test('Game Controller defaults return independent editable mappings', async () => {
    const mod = await loadEsmModuleFromRepo('engine/editor/project/GameControllerDefaults.js');
    const first = mod.createDefaultGameControllerData();
    const second = mod.createDefaultGameControllerData();

    first.actions[0].bindings[0].value = 'custom';
    first.axes[0].bindings.push({ type: 'key', value: 'custom', scale: 1 });

    assert.equal(second.actions[0].bindings[0].value, 'w');
    assert.equal(second.axes[0].bindings.length, 4);
});

test('Game Controller accepts dictionary global variables', async () => {
    const fs = require('node:fs/promises');
    const path = require('node:path');
    const source = await fs.readFile(
        path.join(__dirname, '..', 'engine/editor/project/GameControllerDataController.js'),
        'utf8'
    );

    assert.match(source, /type === 'Dictionary'/);
    assert.match(source, /cloneGlobalVariableValue/);
});

test('Both variable inspectors use the Script Editor for structured values', async () => {
    const fs = require('node:fs/promises');
    const path = require('node:path');
    const source = await fs.readFile(
        path.join(__dirname, '..', 'engine/editor/ui/VariableValueEditor.js'),
        'utf8'
    );

    assert.match(source, /<textarea readonly[^>]+gc-global-var-preview/);
    assert.match(source, /class="gc-btn-small gc-global-var-edit"/);
    assert.match(source, /openPanel\('scripteditor'\)/);
    assert.match(source, /JSON\.parse\(text\)/);
    for (const controller of ['project/GameControllerUIController.js', 'inspector/LogicInspectorController.js']) {
        const content = await fs.readFile(path.join(__dirname, '..', 'engine/editor', controller), 'utf8');
        assert.match(content, /renderVariableTypePicker\(/);
        assert.match(content, /renderVariableValue\(/);
    }
});

test('Game Controller global variables include Database Editor field types and Color picker', async () => {
    const fs = require('node:fs/promises');
    const path = require('node:path');
    const { DATABASE_FIELD_TYPES, GLOBAL_VARIABLE_TYPES } = await loadEsmModuleFromRepo('engine/shared/DatabaseFieldTypes.js');
    const source = await fs.readFile(
        path.join(__dirname, '..', 'engine/editor/ui/VariableValueEditor.js'),
        'utf8'
    );

    DATABASE_FIELD_TYPES.forEach((type) => {
        assert.equal(GLOBAL_VARIABLE_TYPES.includes(type), true, `Missing global variable type: ${type}`);
    });
    assert.equal(GLOBAL_VARIABLE_TYPES.includes('Color'), true);
    assert.equal(GLOBAL_VARIABLE_TYPES.includes('Dictionary'), true);
    assert.equal(GLOBAL_VARIABLE_TYPES.length, new Set(GLOBAL_VARIABLE_TYPES).size);
    assert.deepEqual(GLOBAL_VARIABLE_TYPES.slice(0, 4), ['Boolean', 'Int', 'Float', 'String']);
    assert.match(source, /type="color" class="gc-global-var-color-picker"/);
    assert.match(source, /GLOBAL_VAR_ASSET_CONFIGS/);
    assert.match(source, /type === 'Func'/);
});

test('Applying a global value persists only its variable and leaves failed edits unapplied', async () => {
    const { createGameControllerDataController } = await loadEsmModuleFromRepo('engine/editor/project/GameControllerDataController.js');
    const savedVariable = { name: 'controls', type: 'Dictionary', value: { slot: 'Q' } };
    const otherVariable = { name: 'count', type: 'Int', value: 4 };
    let disk = { windowWidth: 1280, globalVars: [savedVariable, otherVariable] };
    let shouldFail = false;
    const windowRef = {
        projectRoot: '/project',
        async fetch(url, options) {
            if (url.startsWith('/fs/read?')) return { ok: true, json: async () => structuredClone(disk) };
            assert.equal(url, '/api/save');
            assert.equal(JSON.parse(options.body).path, '/project/gameController.json');
            if (shouldFail) return { ok: false, status: 500, json: async () => ({ error: 'Disk error' }) };
            disk = JSON.parse(JSON.parse(options.body).content);
            return { ok: true };
        }
    };
    const controller = createGameControllerDataController({ windowRef, documentRef: {} });
    windowRef.gcData.windowWidth = 1920;
    const slot = { index: 0, name: savedVariable.name };
    let applied = 0;
    const change = slotName => ({
        variable: { ...savedVariable, name: 'input', value: { slot: slotName } },
        slot,
        updatePreview: () => applied++
    });
    await controller.saveGlobalVariable(() => change('E'));
    assert.equal(disk.windowWidth, 1280);
    assert.deepEqual(disk.globalVars[1], otherVariable);
    assert.deepEqual(disk.globalVars[0].value, { slot: 'E' });
    assert.equal(slot.name, 'input');
    assert.equal(windowRef.gcData.windowWidth, 1920);
    shouldFail = true;
    await assert.rejects(controller.saveGlobalVariable(() => change('F')), /Disk error/);
    assert.equal(applied, 1);
    assert.deepEqual(windowRef.gcData.globalVars[0].value, { slot: 'E' });
});
