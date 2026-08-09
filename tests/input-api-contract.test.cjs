const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('input exposes mapped and raw keyboard/mouse helpers', async () => {
    const previousWindow = global.window;
    const previousDocument = global.document;
    global.window = {
        addEventListener() {},
        innerWidth: 1280,
        innerHeight: 720
    };
    global.document = {
        addEventListener() {},
        pointerLockElement: null
    };

    try {
        const { InputSystem } = await loadEsmModuleFromRepo('engine/core/InputSystem.js');
        const canvas = {
            addEventListener() {},
            requestPointerLock() {},
            getBoundingClientRect: () => ({ left: 0, top: 0, width: 1280, height: 720 })
        };
        const input = new InputSystem(canvas);
        input.keys.set('a', true);
        input.keysPressed.add('a');
        input.keysReleased.add('b');
        input.mouse.buttons.set(0, true);
        input.mouse.buttonsPressed.add(0);
        input.mouse.buttonsReleased.add(2);
        input.updateConfig({
            actions: [
                { name: 'MoveLeft', bindings: [{ type: 'key', value: 'a' }] },
                { name: 'MoveRight', bindings: [{ type: 'key', value: 'b' }] }
            ],
            axes: [],
            axis2: []
        });

        assert.equal(input.down('MoveLeft'), true);
        assert.equal(input.pressed('MoveLeft'), true);
        assert.equal(input.released('MoveRight'), true);
        assert.equal(input.down('a'), false);
        assert.equal(input.keyboardDown('A'), true);
        assert.equal(input.keyboardPressed('A'), true);
        assert.equal(input.keyboardReleased('B'), true);
        input.keys.set(' ', true);
        assert.equal(input.keyboardDown('Space'), true);
        assert.equal(input.keyboardDown('Spacebar'), true);
        assert.equal(input.keyDown, undefined);
        assert.equal(input.keyPressed, undefined);
        assert.equal(input.keyReleased, undefined);
        assert.equal(input.mouseDown(), true);
        assert.equal(input.mousePressed(0), true);
        assert.equal(input.mouseReleased(2), true);
    } finally {
        global.window = previousWindow;
        global.document = previousDocument;
    }
});

test('runtime, stubs, autocomplete, and docs expose lowercase input', async () => {
    const [engine, logicApi, compiler, dts, pyi, autocomplete, docs] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/api/LogicAPI.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/python_compiler.py'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/script/ScriptEditorAutocomplete.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/site/docs/scripting/api-input-time-context.md'), 'utf8')
    ]);

    assert.match(engine, /'input',[\s\S]*?this\.input/);
    assert.match(engine, /input: this\.input/);
    assert.match(logicApi, /this\.input = engine\.input/);
    assert.match(compiler, /EDGE_RUNTIME_RESERVED_GLOBALS = \{'input'\}/);
    assert.match(compiler, /local not in EDGE_RUNTIME_RESERVED_GLOBALS/);
    assert.match(dts, /const input: EdgeInputAPI/);
    assert.match(dts, /down\(actionName: string\): boolean/);
    assert.match(dts, /keyboardDown\(key: EdgeKeyboardKey/);
    assert.match(dts, /Unlike `down\(\)`, this does not use Input Mapping/);
    assert.match(dts, /wheelUp: boolean/);
    assert.match(dts, /locked: boolean/);
    assert.match(pyi, /input: EdgeInputAPI/);
    assert.match(pyi, /def down\(self, actionName: str\) -> bool/);
    assert.match(pyi, /def keyboardPressed\(self, key: Union\[EdgeKeyboardKey, str\]\)/);
    assert.match(pyi, /physical key is pressed; does not use Input Mapping/);
    assert.match(pyi, /wheelDown: bool/);
    assert.match(autocomplete, /value: 'input'/);
    assert.match(docs, /input\.mouse\.wheelUp/);
    assert.match(docs, /input\.mouse\.locked/);
    assert.match(docs, /input\.keyboardPressed\('Escape'\)/);
    assert.match(docs, /Keyboard key-name reference/);
});
