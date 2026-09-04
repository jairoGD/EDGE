const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

function pythonKeywords(values) {
    const keywords = { ...values };
    keywords.__kwargtrans__ = null;
    keywords.constructor = Object;
    return keywords;
}

test('central Python keyword adapter ignores Transcrypt keyword-container metadata', async () => {
    const { wrapPythonKeywordCallable } = await loadEsmModuleFromRepo(
        'engine/core/PythonKeywordArguments.js'
    );
    const triggerEnter = wrapPythonKeywordCallable((target = null, tag = '') => ({ target, tag }));

    assert.deepEqual(
        triggerEnter(pythonKeywords({ tag: 'Player' })),
        { target: null, tag: 'Player' }
    );
});

test('central Python keyword adapter preserves ordering, skipped defaults, and mixed calls', async () => {
    const {
        getCallableParameterNames,
        wrapPythonKeywordCallable
    } = await loadEsmModuleFromRepo('engine/core/PythonKeywordArguments.js');

    function sample(first, second = { nested: [1, 2] }, third = 'fallback') {
        return [first, second, third];
    }

    assert.deepEqual(getCallableParameterNames(sample), ['first', 'second', 'third']);

    const wrapped = wrapPythonKeywordCallable(sample);
    assert.deepEqual(
        wrapped(pythonKeywords({ third: 'named', first: 10 })),
        [10, { nested: [1, 2] }, 'named']
    );
    assert.deepEqual(
        wrapped(10, pythonKeywords({ third: 'mixed' })),
        [10, { nested: [1, 2] }, 'mixed']
    );
});

test('central Python keyword adapter rejects unknown and duplicate arguments', async () => {
    const { wrapPythonKeywordCallable } = await loadEsmModuleFromRepo(
        'engine/core/PythonKeywordArguments.js'
    );
    const wrapped = wrapPythonKeywordCallable((target, tag = '') => [target, tag]);

    assert.throws(
        () => wrapped(pythonKeywords({ invalid: true })),
        /unexpected keyword argument 'invalid'/
    );
    assert.throws(
        () => wrapped('Player', pythonKeywords({ target: 'Enemy' })),
        /multiple values for argument 'target'/
    );
});

test('GUI forwarding accepts Transcrypt keyword calls through the central adapter', async () => {
    const [{ GuiAPI }, { installPythonKeywordArgumentSupport }] = await Promise.all([
        loadEsmModuleFromRepo('engine/core/api/GuiAPI.js'),
        loadEsmModuleFromRepo('engine/core/PythonKeywordArguments.js')
    ]);
    const calls = [];
    const logic = {
        createWidgetFromPrefab(prefabRef, parentRef = null, idPrefix = '', interfaceRef = null) {
            calls.push([prefabRef, { parentRef, idPrefix, interfaceRef }]);
            return { id: idPrefix };
        }
    };
    installPythonKeywordArgumentSupport(logic);
    const gui = new GuiAPI(logic);
    const created = gui.createWidgetFromPrefab(pythonKeywords({
        prefabRef: 'Inventory Slot',
        parentRef: 'InventoryGrid',
        idPrefix: 'slot-3',
        interfaceRef: 'HUD'
    }));
    assert.equal(created.id, 'slot-3');
    assert.deepEqual(calls, [[
        'Inventory Slot',
        { parentRef: 'InventoryGrid', idPrefix: 'slot-3', interfaceRef: 'HUD' }
    ]]);
});

test('InputSystem accepts documented Python keyword names', async () => {
    const { InputSystem } = await loadEsmModuleFromRepo('engine/core/InputSystem.js');

    const input = Object.create(InputSystem.prototype);
    input.config = { actions: [{ name: 'Jump', bindings: [{}] }] };
    input._ensureGamepadSnapshot = () => {};
    input._isBindingActive = () => true;
    assert.equal(input.down(pythonKeywords({ actionName: 'Jump' })), true);
});

test('all Python-facing runtime surfaces install the central keyword adapter', async () => {
    const [gameObjectSource, logicSource, guiManagerSource, engineSource] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/core/GameObject.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/api/LogicAPI.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/GUIManager.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8')
    ]);

    assert.match(gameObjectSource, /installPythonKeywordArgumentSupport\(GameObject\.prototype/);
    assert.match(gameObjectSource, /'triggerEnter'[\s\S]*?'applyMovement'[\s\S]*?'lookAt'/);
    assert.match(logicSource, /installPythonKeywordArgumentSupport\(LogicAPI\.prototype/);
    assert.match(guiManagerSource, /installPythonKeywordArgumentSupport\(widgetRef/);
    assert.match(engineSource, /installPythonKeywordArgumentSupport\(helpers\)/);
});

test('a scene-style method receives named movement values through the shared adapter', async () => {
    const { installPythonKeywordArgumentSupport } = await loadEsmModuleFromRepo(
        'engine/core/PythonKeywordArguments.js'
    );
    class SceneStyleObject {
        applyMovement(x, y, z, isGlobal = true) {
            return [x, y, z, isGlobal];
        }
    }
    installPythonKeywordArgumentSupport(SceneStyleObject.prototype);
    const object = new SceneStyleObject();
    assert.deepEqual(
        object.applyMovement(pythonKeywords({ x: 1, y: 2, z: 3, isGlobal: false })),
        [1, 2, 3, false]
    );
});
