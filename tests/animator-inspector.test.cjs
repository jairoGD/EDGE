const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const root = path.resolve(__dirname, '..');

test('Animator inspector uses the shared .anmtr picker and stores an undoable object reference', async () => {
    const { buildAnimatorInspectorContent, bindAnimatorInspectorControls } = await loadEsmModuleFromRepo('engine/editor/inspector/AnimatorInspectorController.js');
    const object = { type: 'GameObject', uuid: 'hero', animatorPath: null };
    const html = buildAnimatorInspectorContent(object, (title, content) => `<section data-title="${title}">${content}</section>`);
    assert.match(html, /data-title="Animator"/);
    assert.match(html, /inspector-animator-pick/);
    assert.match(html, /inspector-animator-clear/);

    const controls = new Map(['inspector-animator-pick', 'inspector-animator-clear'].map((id) => [id, {
        listeners: {}, addEventListener(event, listener) { this.listeners[event] = listener; }
    }]));
    let pickerArgs;
    const commands = [];
    let dirty = 0;
    class PropertyChangeCommand {
        constructor(_engine, uuid, property, oldValue, newValue) {
            Object.assign(this, { uuid, property, oldValue, newValue });
        }
        execute() { object[this.property] = this.newValue; }
    }
    bindAnimatorInspectorControls(object, {
        windowRef: {}, documentRef: { getElementById: (id) => controls.get(id) },
        getProjectRoot: () => 'C:/Project',
        relativizePath: (value) => value.replace(/^C:\/Project\//, ''),
        showPicker: (...args) => { pickerArgs = args; },
        getEngine: () => ({ gameObjects: [object] }),
        getHistory: () => ({ execute(command) { commands.push(command); command.execute(); } }),
        PropertyChangeCommand,
        markSceneDirty: () => { dirty += 1; }
    });
    controls.get('inspector-animator-pick').listeners.click();
    assert.equal(pickerArgs[1], 'C:/Project/actions');
    assert.deepEqual(pickerArgs[3], ['.anmtr']);
    pickerArgs[2]('C:\\Project\\actions\\character.anmtr');
    assert.equal(object.animatorPath, 'actions/character.anmtr');
    assert.deepEqual([commands[0].uuid, commands[0].property, commands[0].oldValue], ['hero', 'animatorPath', null]);
    controls.get('inspector-animator-clear').listeners.click();
    assert.equal(object.animatorPath, null);
    assert.equal(dirty, 2);
});

test('GameObject scene data persists Animator assignment and Geometry renders it above GPU Instancer', async () => {
    const [gameObject, inspector] = await Promise.all([
        fs.readFile(path.join(root, 'engine/core/GameObject.js'), 'utf8'),
        fs.readFile(path.join(root, 'engine/editor/inspector/InspectorRebuildController.js'), 'utf8')
    ]);
    assert.match(gameObject, /this\.animatorPath = null/);
    assert.match(gameObject, /animatorPath: this\.animatorPath/);
    assert.match(gameObject, /this\.animatorPath = data\.animatorPath \|\| null/);
    assert.match(inspector, /html \+= buildAnimatorInspectorContent\(obj, createInspectorSection\);\s*html \+= buildGPUInstancerInspectorContent/);
    assert.match(inspector, /bindAnimatorInspectorControls\(obj/);
});
