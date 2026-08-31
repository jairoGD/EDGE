const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

async function loadObjectAPI() {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/api/ObjectAPI.js'), 'utf8');
    const sourceWithoutImports = source.replace(/^import[\s\S]*?;\s*/gm, '');
    const stubs = `
const THREE = {};
class SceneQueryService { constructor() {} }
class TransformOpsService { constructor() {} }
class BoneObject {}
`;
    return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(`${stubs}\n${sourceWithoutImports}`)}`);
}

function createFixture(runReplaceMeshNode) {
    const consoleEntries = [];
    const target = {
        name: 'Hero',
        mesh: {},
        meshPath: 'models/hero/hero.model'
    };
    const engine = {
        logicRunner: {
            _runReplaceMeshNode: runReplaceMeshNode,
            _emitEditorConsoleEntry(level, args, meta) {
                consoleEntries.push({ level, args, meta });
            }
        }
    };
    return { engine, target, consoleEntries };
}

test('replaceMesh reports missing source and target meshes in the engine console', async () => {
    const { ObjectAPI } = await loadObjectAPI();
    const reasons = [
        'Source mesh "hair9" not found',
        'Target mesh "hair1" not found in object'
    ];

    for (const reason of reasons) {
        const fixture = createFixture(async () => ({ success: false, reason }));
        const api = new ObjectAPI(fixture.engine);
        const result = await api.replaceMesh(
            fixture.target,
            'models/outfits/outfits.model',
            'hair9',
            'hair1'
        );

        assert.equal(result.success, false);
        assert.equal(result.reason, reason);
        assert.equal(fixture.consoleEntries.length, 1);
        assert.equal(fixture.consoleEntries[0].level, 'error');
        assert.match(fixture.consoleEntries[0].args[0], /\[EDGE Error\] replaceMesh failed/);
        assert.match(fixture.consoleEntries[0].args[0], /Object: Hero/);
        assert.match(fixture.consoleEntries[0].args[0], /Source: models\/outfits\/outfits\.model :: hair9/);
        assert.match(fixture.consoleEntries[0].args[0], /Target: models\/hero\/hero\.model :: hair1/);
        assert.match(fixture.consoleEntries[0].args[0], new RegExp(reason.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
    }
});

test('replaceMesh reports thrown errors and does not report successful replacements', async () => {
    const { ObjectAPI } = await loadObjectAPI();
    const failingFixture = createFixture(async () => {
        throw new Error('Model file could not be loaded');
    });
    const failingApi = new ObjectAPI(failingFixture.engine);
    const failure = await failingApi.replaceMesh(
        failingFixture.target,
        'models/missing.model',
        'hair2',
        'hair1'
    );

    assert.equal(failure.success, false);
    assert.equal(failure.reason, 'Model file could not be loaded');
    assert.equal(failingFixture.consoleEntries.length, 1);
    assert.match(failingFixture.consoleEntries[0].args[0], /Model file could not be loaded/);

    const successFixture = createFixture(async () => ({ success: true, output: { name: 'hair1' } }));
    const successApi = new ObjectAPI(successFixture.engine);
    const success = await successApi.replaceMesh(
        successFixture.target,
        'models/outfits/outfits.model',
        'hair2',
        'hair1'
    );

    assert.equal(success.success, true);
    assert.equal(successFixture.consoleEntries.length, 0);
});

test('replaceMesh accepts targetModelRef as a regular positional parameter', async () => {
    let receivedTargetModelRef = '';
    const fixture = createFixture(async (_node, _target, _srcModel, _srcMesh, targetModelRef) => {
        receivedTargetModelRef = targetModelRef;
        return { success: true };
    });
    const { ObjectAPI } = await loadObjectAPI();
    const api = new ObjectAPI(fixture.engine);

    const result = await api.replaceMesh(
        fixture.target,
        'models/outfits.model',
        'haroinBodyVariant',
        'haroinBody',
        'models/custom-original.model'
    );

    assert.equal(result.success, true);
    assert.equal(receivedTargetModelRef, 'models/custom-original.model');
});
