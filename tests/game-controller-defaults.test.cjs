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
    assert.match(source, /!Array\.isArray\(value\) \? \{ \.\.\.value \} : \{\}/);
});

test('Game Controller UI exposes dictionary JSON values', async () => {
    const fs = require('node:fs/promises');
    const path = require('node:path');
    const source = await fs.readFile(
        path.join(__dirname, '..', 'engine/editor/project/GameControllerUIController.js'),
        'utf8'
    );

    assert.match(source, /GLOBAL_VAR_TYPES = \[[^\]]*'Dictionary'/);
    assert.match(source, /gc-global-var-dictionary/);
    assert.match(source, /JSON\.parse\(rawValue\)/);
});
