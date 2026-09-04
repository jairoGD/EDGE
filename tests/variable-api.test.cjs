const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

async function loadLogicAPIForWidgetVariableTest() {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/api/LogicAPI.js'), 'utf8');
    const sourceWithoutImports = source.replace(/^import[\s\S]*?;\s*/gm, '');
    const stubs = `
class FakeVector3 {}
class FakeQuaternion {}
const THREE = { Vector3: FakeVector3, Quaternion: FakeQuaternion };
class ObjectAPI { constructor() {} }
class AudioAPI { constructor() {} }
class CameraAPI { constructor() {} }
class SystemAPI { constructor() {} }
class CharacterAPI { constructor() {} }
const GUI_API_METHODS = [
    'getWidgetVariable',
    'setWidgetVariable',
    'hasWidgetVariable',
    'getWidgetVariableNames',
    'createWidgetFromPrefab',
    'getWidgetParent',
    'getWidgetChildList',
    'widgetEvent',
    'widgetClicked'
];
class GuiAPI {
    constructor(logic) {
        this.logic = logic;
        for (const methodName of GUI_API_METHODS) {
            const handler = logic[methodName];
            this[methodName] = (...args) => handler.call(logic, ...args);
        }
    }
    getWidget(ref) {
        const widget = this.logic.engine.guiManager.getWidget(ref);
        return this.logic._prepareWidgetVariableAccessors(widget);
    }
}
class InputNodeExecutionService { constructor() {} }
`;
    return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(`${stubs}\n${sourceWithoutImports}`)}`);
}

async function loadObjectAPIForVariableTest() {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/api/ObjectAPI.js'), 'utf8');
    const sourceWithoutImports = source.replace(/^import[\s\S]*?;\s*/gm, '');
    const stubs = `
class Vector3 {}
const THREE = { Vector3 };
class SceneQueryService { constructor() {} }
class TransformOpsService { constructor() {} }
class BoneObject {}
`;
    return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(`${stubs}\n${sourceWithoutImports}`)}`);
}

test('Scene objects expose variable access through the bound object API', async () => {
    const { SceneObject } = await loadEsmModuleFromRepo('engine/core/SceneObject.js');
    const player = new SceneObject();
    player.name = 'Player';
    const calls = [];
    const values = { Health: 100, Title: 'Hero' };
    const objectAPI = {
        getVariable(target, variableName, fallback) {
            calls.push({ method: 'getVariable', target, variableName, fallback });
            return Object.prototype.hasOwnProperty.call(values, variableName) ? values[variableName] : fallback;
        },
        setVariable(target, variableName, value) {
            calls.push({ method: 'setVariable', target, variableName, value });
            if (!Object.prototype.hasOwnProperty.call(values, variableName)) return false;
            values[variableName] = value;
            return true;
        },
        hasVariable(target, variableName) {
            calls.push({ method: 'hasVariable', target, variableName });
            return Object.prototype.hasOwnProperty.call(values, variableName);
        },
        getVariableNames(target) {
            calls.push({ method: 'getVariableNames', target });
            return Object.keys(values);
        },
        refreshVariableAccessors(target) {
            Object.keys(values).forEach((variableName) => {
                Object.defineProperty(target, variableName, {
                    configurable: true,
                    get: () => objectAPI.getVariable(target, variableName),
                    set: (value) => objectAPI.setVariable(target, variableName, value)
                });
            });
            return true;
        }
    };
    player.bindEngine({ logic: { _objects: objectAPI } });

    assert.equal(player.getVariable('Health'), 100);
    assert.equal(player.setVariable('Health', 64), true);
    assert.equal(player['Health'], 64);
    player['Health'] += 6;
    assert.equal(values.Health, 70);
    assert.equal(player.getVariable('Health'), 70);
    assert.equal(player.getVariable('Missing', 'fallback'), 'fallback');
    assert.equal(player.setVariable('Missing', 1), false);
    assert.equal(player.hasVariable('Title'), true);
    assert.deepEqual(player.getVariableNames(), ['Health', 'Title']);
    calls.forEach((entry) => assert.equal(entry.target, player));
});

test('Logic API preserves configured variable types through LogicRunner', async () => {
    const [logicApiSource, objectApiSource] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/core/api/LogicAPI.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/api/ObjectAPI.js'), 'utf8')
    ]);

    assert.match(logicApiSource, /^\s{4}getGlobalVariable\(/m);
    assert.doesNotMatch(logicApiSource, /^\s{4}setGlobalVariable\(/m);
    assert.match(logicApiSource, /^\s{4}_assignGlobalVariableRecord\(/m);
    assert.match(logicApiSource, /runner\._applyLogicVariableOperation\(variable, value, 'Assign'/);
    assert.match(logicApiSource, /return this\._objects\.getVariable\(target, variableName, fallback\)/);
    assert.match(objectApiSource, /^\s{4}setVariable\(/m);
    assert.match(objectApiSource, /runner\._applyLogicVariableOperation\(variable, value, 'Assign'/);
    assert.match(objectApiSource, /if \(!target \|\| !variable\) return false/);
});

test('Game objects expose configured variables through direct indexed access', async () => {
    const { ObjectAPI } = await loadObjectAPIForVariableTest();
    const diagnostics = [];
    const target = {
        name: 'Player',
        vars: [
            { name: 'Health', type: 'Int', value: 100 },
            { name: 'speed', type: 'Float', value: 1.5 },
            { name: 'name', type: 'String', value: 'Variable Name' }
        ]
    };
    const engine = {
        logicRunner: {
            _emitEditorConsoleEntry(level, args, meta) {
                diagnostics.push({ level, args, meta });
            },
            _applyLogicVariableOperation(variable, value) {
                variable.value = variable.type === 'Int' ? Math.trunc(Number(value) || 0) : Number(value);
                return true;
            },
            _registerVariableValueOwner() {}
        }
    };
    const objectAPI = new ObjectAPI(engine);
    const prepared = objectAPI._prepareGameObject(target);

    assert.equal(prepared.Health, 100);
    prepared.Health += 4.9;
    prepared.speed = '2.75';
    assert.equal(target.vars[0].value, 104);
    assert.equal(target.vars[1].value, 2.75);
    assert.equal(prepared.name, 'Player');
    assert.equal(prepared.getVariable, undefined);
    assert.equal(objectAPI.getVariable(prepared, 'name'), 'Variable Name');
    assert.equal(diagnostics.length, 1);
    assert.equal(diagnostics[0].level, 'warn');
    assert.equal(diagnostics[0].meta.diagnosticId, 'object.variable.nameConflict');
    assert.match(diagnostics[0].args[0], /Variable: name/);
    assert.match(diagnostics[0].args[0], /getVariable\("name"\)/);
});

test('variable conflict diagnostics discover future prototype APIs and deduplicate warnings', async () => {
    const { ObjectAPI } = await loadObjectAPIForVariableTest();
    const diagnostics = [];
    class FutureGameObject {
        constructor() {
            this.name = 'Future Player';
            this.uuid = 'future-player';
            this.vars = [{ name: 'futureCommand', type: 'String', value: 'variable value' }];
        }

        futureCommand() {}
    }

    const engine = {
        logicRunner: {
            _emitEditorConsoleEntry(level, args, meta) {
                diagnostics.push({ level, args, meta });
            }
        }
    };
    const objectAPI = new ObjectAPI(engine);
    const target = new FutureGameObject();

    objectAPI.refreshVariableAccessors(target);
    objectAPI.refreshVariableAccessors(target);

    assert.equal(diagnostics.length, 1);
    assert.equal(diagnostics[0].meta.objectName, 'Future Player');
    assert.equal(diagnostics[0].meta.diagnosticKey.includes('futureCommand'), true);
    assert.match(diagnostics[0].args[0], /FutureGameObject prototype\.futureCommand \(method\)/);
});

test('Logic API creates typed runtime global variables from scripts', async () => {
    const { LogicAPI } = await loadLogicAPIForWidgetVariableTest();
    const variables = [];
    const normalizeType = (typeName) => {
        const token = String(typeName || '').toLowerCase();
        if (token === 'int') return 'Int';
        if (token === 'string') return 'String';
        if (token === 'boolean') return 'Boolean';
        if (token === 'array') return 'Array';
        if (token === 'object' || token === 'dictionary') return 'Dictionary';
        return 'Float';
    };
    const engine = {
        input: {},
        globalLogicHost: { vars: variables },
        _getCurrentGlobalLogicVariables: () => variables,
        logicRunner: {
            _getLogicValueType(value) {
                if (typeof value === 'string') return 'string';
                if (typeof value === 'boolean') return 'boolean';
                if (Array.isArray(value)) return 'array';
                if (value && typeof value === 'object') return 'object';
                return Number.isInteger(value) ? 'int' : 'float';
            },
            _normalizeLogicVariableTypeName: normalizeType,
            _coerceLogicVariableValue(typeName, value) {
                const type = normalizeType(typeName);
                if (type === 'Int') return Math.trunc(Number(value) || 0);
                if (type === 'Float') return Number(value) || 0;
                if (type === 'String') return value == null ? '' : String(value);
                if (type === 'Boolean') return !!value;
                if (type === 'Array') return Array.isArray(value) ? value.slice() : [];
                if (type === 'Dictionary') return value && typeof value === 'object' && !Array.isArray(value) ? { ...value } : {};
                return value;
            },
            _registerVariableValueOwner() {}
        }
    };
    const logic = new LogicAPI(engine);

    assert.equal(logic.createGlobalVariable('currentAction', 'fellatio'), true);
    assert.deepEqual(variables[0], {
        name: 'currentAction',
        type: 'String',
        value: 'fellatio',
        saveEnabled: false,
        debugEnabled: false
    });
    assert.equal(logic.createGlobalVariable('stage', 1.9, 'Int', false, true), true);
    assert.equal(variables[1].value, 1);
    assert.equal(variables[1].debugEnabled, true);
    assert.equal(logic.createGlobalVariable('currentAction', 'idle'), false);
    assert.equal(logic.getGlobalVariable('currentAction'), 'fellatio');
    assert.equal(logic.createGlobalVariable('playerData', { level: 1 }), true);
    assert.equal(variables[2].type, 'Dictionary');
    assert.deepEqual(variables[2].value, { level: 1 });
    assert.equal(logic.createGlobalVariable('settings', { volume: 0.5 }, 'Dictionary'), true);
    assert.equal(variables[3].type, 'Dictionary');
    assert.equal(logic.createGlobalVariable('persistentScore', {
        __kwargtrans__: null,
        initialValue: 7.8,
        variableType: 'Int',
        saveEnabled: true,
        debugEnabled: true
    }), true);
    assert.deepEqual(variables[4], {
        name: 'persistentScore',
        type: 'Int',
        value: 7,
        saveEnabled: true,
        debugEnabled: true
    });
});

test('logic.globalvar provides cached indexed global-variable access', async () => {
    const { LogicAPI } = await loadLogicAPIForWidgetVariableTest();
    const variables = [{ name: 'score', type: 'Int', value: 2 }];
    const engine = {
        input: {},
        globalLogicHost: { vars: variables },
        _getCurrentGlobalLogicVariables: () => variables,
        logicRunner: {
            _getLogicValueType(value) {
                return Number.isInteger(value) ? 'Int' : 'Float';
            },
            _normalizeLogicVariableTypeName(typeName) {
                return String(typeName || '').toLowerCase() === 'int' ? 'Int' : 'Float';
            },
            _coerceLogicVariableValue(typeName, value) {
                return typeName === 'Int' ? Math.trunc(Number(value) || 0) : Number(value) || 0;
            },
            _applyLogicVariableOperation(variable, value) {
                variable.value = variable.type === 'Int' ? Math.trunc(Number(value) || 0) : Number(value) || 0;
                return true;
            },
            _registerVariableValueOwner() {}
        }
    };
    const logic = new LogicAPI(engine);
    const globalvar = logic.globalvar;

    assert.equal(globalvar.score, 2);
    globalvar['score'] += 1.8;
    assert.equal(globalvar.score, 3);
    globalvar['speed'] = 2.5;
    assert.equal(logic.getGlobalVariable('speed'), 2.5);
    assert.equal(logic.setGlobalVariableSaveEnabled('speed'), true);
    assert.equal(variables[1].saveEnabled, true);
    assert.equal(logic.setGlobalVariableSaveEnabled('missing'), false);
    assert.equal(logic.hasGlobalVariable('speed'), true);
    assert.equal('score' in globalvar, true);
    assert.deepEqual(Object.keys(globalvar), ['score', 'speed']);
    assert.equal(logic.globalvar, globalvar);
    assert.equal(logic._globalVariableIndex.get('score'), variables[0]);
});

test('LogicAPI saveGame and loadGame expose regular ordered parameters to Python and JavaScript', async () => {
    const { LogicAPI } = await loadLogicAPIForWidgetVariableTest();
    const calls = [];
    const engine = {
        input: {},
        saveGame(...args) {
            calls.push(['save', ...args]);
            return Promise.resolve({ ok: true });
        },
        loadGame(...args) {
            calls.push(['load', ...args]);
            return Promise.resolve({ ok: true });
        }
    };
    const logic = new LogicAPI(engine);

    await logic.saveGame('profile', 2, 'custom', 'D:/Saves');
    await logic.loadGame({
        __kwargtrans__: null,
        fileName: 'profile',
        slot: 2,
        location: 'executable'
    });

    assert.deepEqual(calls, [
        ['save', 'profile', 2, 'custom', 'D:/Saves'],
        ['load', 'profile', 2, 'executable', '']
    ]);
});

test('Python receives configured dictionaries as native Transcrypt dictionaries without copying', async () => {
    const { LogicAPI } = await loadLogicAPIForWidgetVariableTest();
    const nested = { enabled: true };
    const dictionaryValue = { outfit_006: true, nested, entries: [{ id: 7 }] };
    const variables = [{ name: 'unlockedOutfits', type: 'Dictionary', value: dictionaryValue }];
    const engine = {
        input: {},
        globalLogicHost: { vars: variables },
        _getCurrentGlobalLogicVariables: () => variables,
        logicRunner: { _registerVariableValueOwner() {} }
    };
    const logic = new LogicAPI(engine);
    const dict = (value = {}) => {
        if (value.__class__ === dict) return value;
        Object.defineProperties(value, {
            __class__: { value: dict, enumerable: false },
            py_get: {
                value(key, fallback = null) {
                    return this[key] === undefined ? fallback : this[key];
                },
                enumerable: false
            },
            py_keys: { value() { return Object.keys(this); }, enumerable: false }
        });
        return value;
    };
    const sharedRuntime = logic._registerPythonRuntime({ dict });

    const prepared = logic.globalvar.unlockedOutfits;
    assert.equal(sharedRuntime.dict, dict);
    assert.equal(prepared, dictionaryValue);
    assert.equal(prepared.py_get('outfit_006', false), true);
    assert.equal(prepared.py_get('missing', false), false);
    assert.equal(prepared.nested, nested);
    assert.equal(prepared.nested.__class__, dict);
    assert.equal(prepared.entries[0].__class__, dict);

    prepared.outfit_007 = true;
    assert.equal(variables[0].value.outfit_007, true);
    assert.deepEqual(JSON.parse(JSON.stringify(prepared)), {
        outfit_006: true,
        nested: { enabled: true },
        entries: [{ id: 7 }],
        outfit_007: true
    });
    assert.equal(logic.globalvar.unlockedOutfits, prepared);
});

test('Logic API reads and updates variables from any widget reference', async () => {
    const { LogicAPI } = await loadLogicAPIForWidgetVariableTest();
    const widget = {
        id: 'button_1',
        name: 'Button 1',
        logicName: 'button_one',
        vars: [
            { name: 'newVar', type: 'Float', value: 69 },
            { name: 'count', type: 'Int', value: 2 }
        ]
    };
    const engine = {
        input: {},
        guiManager: {
            resolveWidgetHierarchyTarget(ref) {
                return ref === widget || ref === 'button_one' ? { widget } : null;
            }
        },
        logicRunner: {
            _applyLogicVariableOperation(variable, value) {
                variable.value = variable.type === 'Int' ? Math.trunc(Number(value) || 0) : Number(value);
                return true;
            },
            _registerVariableValueOwner() {}
        }
    };
    const logic = new LogicAPI(engine);

    assert.equal(logic.getWidgetVariable, undefined);
    assert.equal(logic.gui.getWidgetVariable('button_one', 'newVar'), 69);
    assert.equal(logic.gui.getWidgetVariable('button_one', 'missing', 'fallback'), 'fallback');
    assert.equal(logic.gui.hasWidgetVariable(widget, 'count'), true);
    assert.deepEqual(logic.gui.getWidgetVariableNames('button_one'), ['newVar', 'count']);
    assert.equal(logic.gui.setWidgetVariable('button_one', 'count', 8.9), true);
    assert.equal(widget.vars[1].value, 8);
    assert.equal(logic.gui.setWidgetVariable('button_one', 'missing', 1), false);
});

test('GUI namespace can call one GUI method from another while logic keeps them hidden', async () => {
    const { LogicAPI } = await loadLogicAPIForWidgetVariableTest();
    const calls = [];
    const engine = {
        input: {},
        guiManager: {
            hasWidgetEvent(ref, state) {
                calls.push([ref, state]);
                return ref === 'playButton' && state === 'click';
            }
        }
    };
    const logic = new LogicAPI(engine);

    assert.equal(logic.widgetEvent, undefined);
    assert.equal(logic.widgetClicked, undefined);
    assert.equal(logic.gui.widgetClicked('playButton'), true);
    assert.deepEqual(calls, [['playButton', 'click']]);
});

test('GUI widget references expose configured variables through direct indexed access', async () => {
    const { LogicAPI } = await loadLogicAPIForWidgetVariableTest();
    const widget = {
        id: 'left_bar',
        name: 'Left Bar',
        logicName: 'leftBar',
        vars: [
            { name: 'percent', type: 'Float', value: 0.25 },
            { name: 'enabledState', type: 'Boolean', value: false }
        ]
    };
    const widgetRef = { id: widget.id, name: widget.name, logicName: widget.logicName, _widget: widget };
    const engine = {
        input: {},
        guiManager: {
            getWidget(ref) {
                return ref === 'leftBar' ? widgetRef : null;
            },
            resolveWidgetHierarchyTarget(ref) {
                return ref === widget || ref === widgetRef || ref === 'leftBar' ? { widget } : null;
            }
        },
        logicRunner: {
            _applyLogicVariableOperation(variable, value) {
                if (variable.type === 'Float') variable.value = Number(value) || 0;
                else if (variable.type === 'Boolean') variable.value = !!value;
                else variable.value = value;
                return true;
            },
            _registerVariableValueOwner() {}
        }
    };
    const logic = new LogicAPI(engine);
    const prepared = logic.gui.getWidget('leftBar');

    assert.equal(prepared.percent, 0.25);
    prepared.percent += 0.5;
    prepared.enabledState = true;
    assert.equal(widget.vars[0].value, 0.75);
    assert.equal(widget.vars[1].value, true);
    assert.equal(prepared.name, 'Left Bar');
});

test('createWidgetFromPrefab returns its root widget with live variable accessors', async () => {
    const { LogicAPI } = await loadLogicAPIForWidgetVariableTest();
    const widget = {
        id: 'item-0',
        name: 'Item',
        logicName: 'item-0',
        vars: [{ name: 'ID', type: 'Float', value: 0 }]
    };
    const widgetRef = { id: widget.id, name: widget.name, logicName: widget.logicName, _widget: widget };
    const engine = {
        input: {},
        guiManager: {
            instantiateWidgetPrefabRuntime() {
                return { root: widgetRef, widgets: [widgetRef] };
            },
            resolveWidgetHierarchyTarget(ref) {
                return ref === widget || ref === widgetRef ? { widget } : null;
            }
        },
        logicRunner: {
            _applyLogicVariableOperation(variable, value) {
                variable.value = Number(value) || 0;
                return true;
            },
            _registerVariableValueOwner() {}
        }
    };
    const logic = new LogicAPI(engine);

    const item = logic.gui.createWidgetFromPrefab('item_test', 'inventory_widget');
    assert.equal(item, widgetRef);
    item.ID = 1;
    assert.equal(widget.vars[0].value, 1);
});

test('widget parent and children properties return script-ready live references', async () => {
    const { LogicAPI } = await loadLogicAPIForWidgetVariableTest();
    const parent = {
        id: 'inventory',
        name: 'Inventory',
        logicName: 'inventory',
        vars: [{ name: 'capacity', type: 'Float', value: 8 }]
    };
    const child = {
        id: 'slot-0',
        name: 'Slot',
        logicName: 'slot_0',
        parentId: parent.id,
        vars: [{ name: 'item_ID', type: 'Float', value: 3 }]
    };
    const makeRef = (widget) => ({
        id: widget.id,
        name: widget.name,
        logicName: widget.logicName,
        _widget: widget,
        parent: null,
        children: []
    });
    const engine = {
        input: {},
        guiManager: {
            getWidget(ref) {
                return ref === parent.id ? makeRef(parent) : null;
            },
            getWidgetParent(ref) {
                const widget = ref?._widget || ref;
                return widget === child ? makeRef(parent) : null;
            },
            getWidgetChildList(ref) {
                const widget = ref?._widget || ref;
                return widget === parent ? [makeRef(child)] : [];
            },
            resolveWidgetHierarchyTarget(ref) {
                const widget = ref?._widget || ref;
                return widget === parent || widget === child ? { widget } : null;
            }
        },
        logicRunner: {
            _applyLogicVariableOperation(variable, value) {
                variable.value = Number(value) || 0;
                return true;
            },
            _registerVariableValueOwner() {}
        }
    };
    const logic = new LogicAPI(engine);
    const inventory = logic.gui.getWidget(parent.id);
    const slot = inventory.children[0];

    assert.equal(inventory.capacity, 8);
    assert.equal(slot.item_ID, 3);
    slot.item_ID = 5;
    assert.equal(child.vars[0].value, 5);
    assert.equal(slot.parent.capacity, 8);
});

test('JavaScript and Python stubs expose variable APIs', async () => {
    const [javascriptStub, pythonStub] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8')
    ]);

    [
        'getGlobalVariable', 'createGlobalVariable', 'getObjectVariable', 'setObjectVariable',
        'getWidgetVariable', 'setWidgetVariable', 'hasWidgetVariable', 'getWidgetVariableNames'
    ].forEach((methodName) => {
        assert.match(javascriptStub, new RegExp(`${methodName}\\(`));
        assert.match(pythonStub, new RegExp(`def ${methodName}\\(`));
    });
    assert.doesNotMatch(javascriptStub, /setGlobalVariable\(/);
    assert.doesNotMatch(pythonStub, /def setGlobalVariable\(/);
    assert.match(javascriptStub, /getVariable\(variableName: string, fallback\?: any\): any/);
    assert.match(javascriptStub, /readonly globalvar: EdgeGlobalVariableMap/);
    assert.match(javascriptStub, /Inspector variables support direct indexed access/);
    assert.match(pythonStub, /def getVariable\(self, variableName: str, fallback: Any = \.\.\.\) -> Any/);
    assert.match(pythonStub, /globalvar: EdgeGlobalVariableMap/);
    assert.match(pythonStub, /def __getitem__\(self, variableName: str\) -> Any/);
    assert.match(javascriptStub, /\| 'Func' \| 'Script' \| 'Color'/);
    assert.match(pythonStub, /"Func", "Script", "Color"/);
});
