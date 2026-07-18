const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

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
        }
    };
    player.bindEngine({ logic: { _objects: objectAPI } });

    assert.equal(player.getVariable('Health'), 100);
    assert.equal(player.setVariable('Health', 64), true);
    assert.equal(player.getVariable('Health'), 64);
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
    assert.match(logicApiSource, /^\s{4}setGlobalVariable\(/m);
    assert.match(logicApiSource, /runner\._applyLogicVariableOperation\(variable, value, 'Assign'/);
    assert.match(logicApiSource, /return this\._objects\.getVariable\(target, variableName, fallback\)/);
    assert.match(objectApiSource, /^\s{4}setVariable\(/m);
    assert.match(objectApiSource, /runner\._applyLogicVariableOperation\(variable, value, 'Assign'/);
    assert.match(objectApiSource, /if \(!target \|\| !variable\) return false/);
});

test('JavaScript and Python stubs expose variable APIs', async () => {
    const [javascriptStub, pythonStub] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8')
    ]);

    ['getGlobalVariable', 'setGlobalVariable', 'getObjectVariable', 'setObjectVariable'].forEach((methodName) => {
        assert.match(javascriptStub, new RegExp(`${methodName}\\(`));
        assert.match(pythonStub, new RegExp(`def ${methodName}\\(`));
    });
    assert.match(javascriptStub, /getVariable\(variableName: string, fallback\?: any\): any/);
    assert.match(pythonStub, /def getVariable\(self, variableName: str, fallback: Any = \.\.\.\) -> Any/);
});
