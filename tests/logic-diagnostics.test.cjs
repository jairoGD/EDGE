const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('LogicDiagnostics creates stable signatures for equivalent objects', async () => {
    const mod = await loadEsmModuleFromRepo('engine/core/LogicDiagnostics.js');

    const a = mod.createLogicDiagnosticSignature('sample', { z: 2, a: 1, nested: { b: 2, a: 1 } });
    const b = mod.createLogicDiagnosticSignature('sample', { nested: { a: 1, b: 2 }, a: 1, z: 2 });

    assert.equal(a, b);
});

test('LogicDiagnostics resolves locale and formats placeholders', async () => {
    const mod = await loadEsmModuleFromRepo('engine/core/LogicDiagnostics.js');

    mod.registerLogicDiagnosticMessages('pt', {
        'logic.test.sample': 'Falha em "{item}" com valor {value}.'
    });

    const message = mod.createLogicDiagnosticMessage(
        'logic.test.sample',
        { item: 'Material', value: 42 },
        'pt-BR'
    );

    assert.equal(message.locale, 'pt');
    assert.equal(message.message, 'Falha em "Material" com valor 42.');
    assert.ok(message.signature.startsWith('logic.test.sample::'));
});

test('LogicDiagnostics falls back to id when message key is unknown', async () => {
    const mod = await loadEsmModuleFromRepo('engine/core/LogicDiagnostics.js');
    const result = mod.createLogicDiagnosticMessage('logic.unknown.key', {}, 'en-US');

    assert.equal(result.id, 'logic.unknown.key');
    assert.equal(result.message, 'logic.unknown.key');
    assert.equal(result.locale, 'en');
});
