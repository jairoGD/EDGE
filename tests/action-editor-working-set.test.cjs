const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function createModel(label) {
    return {
        document: { tracks: [{ name: label }] },
        sourceDocument: null,
        isDirty: true,
        serialize() {
            return JSON.stringify(this.document);
        },
        markSaved() {
            this.isDirty = false;
        }
    };
}

test('Action working set shares one editable model per asset and saves all dirty Actions', async () => {
    const { ActionEditorWorkingSet } = await loadEsmModuleFromRepo('engine/editor/animation/ActionEditorWorkingSet.js');
    const workingSet = new ActionEditorWorkingSet();
    const walk = createModel('walk.modified');
    const run = createModel('run.modified');
    const requests = [];

    workingSet.set('C:\\Project\\actions\\Walk.actionsrc', walk, { sourceFile: true });
    workingSet.set('C:/Project/actions/Run.action', run, { sourceFile: false });

    assert.equal(workingSet.get('c:/project/actions/walk.actionsrc').model, walk);
    assert.equal(workingSet.getPreviewData('C:/PROJECT/ACTIONS/WALK.ACTIONSRC').data, walk.sourceDocument);

    const result = await workingSet.saveAll(async (url, options) => {
        requests.push({ url, body: JSON.parse(options.body) });
        return { ok: true, text: async () => '' };
    });

    assert.equal(result.saved.length, 2);
    assert.equal(result.failed.length, 0);
    assert.equal(requests.length, 2);
    assert.deepEqual(new Set(requests.map((entry) => entry.body.path)), new Set([
        'C:/Project/actions/Walk.actionsrc',
        'C:/Project/actions/Run.action'
    ]));
    assert.equal(walk.isDirty, false);
    assert.equal(run.isDirty, false);
});

test('Action working set preserves failed edits as dirty while saving independent assets', async () => {
    const { ActionEditorWorkingSet } = await loadEsmModuleFromRepo('engine/editor/animation/ActionEditorWorkingSet.js');
    const workingSet = new ActionEditorWorkingSet();
    const failedModel = createModel('failed');
    const savedModel = createModel('saved');
    workingSet.set('C:/Project/actions/Failed.actionsrc', failedModel, { sourceFile: true });
    workingSet.set('C:/Project/actions/Saved.actionsrc', savedModel, { sourceFile: true });

    const result = await workingSet.saveAll(async (_url, options) => {
        const path = JSON.parse(options.body).path;
        return path.includes('Failed')
            ? { ok: false, text: async () => 'disk error' }
            : { ok: true, text: async () => '' };
    });

    assert.equal(result.saved.length, 1);
    assert.equal(result.failed.length, 1);
    assert.equal(failedModel.isDirty, true);
    assert.equal(savedModel.isDirty, false);
});

test('Action working set limits project saves to the active project root', async () => {
    const { ActionEditorWorkingSet } = await loadEsmModuleFromRepo('engine/editor/animation/ActionEditorWorkingSet.js');
    const workingSet = new ActionEditorWorkingSet();
    const current = createModel('current');
    const other = createModel('other');
    workingSet.set('C:/Current/actions/Edit.actionsrc', current, { sourceFile: true });
    workingSet.set('C:/Other/actions/Edit.actionsrc', other, { sourceFile: true });

    const result = await workingSet.saveAll(async () => ({ ok: true, text: async () => '' }), {
        projectRoot: 'C:/Current'
    });

    assert.equal(result.saved.length, 1);
    assert.equal(current.isDirty, false);
    assert.equal(other.isDirty, true);
});
