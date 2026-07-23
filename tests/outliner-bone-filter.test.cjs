const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

function makeNode(name, options = {}) {
    return {
        name,
        isBone: options.isBone === true,
        isMesh: options.isMesh === true,
        userData: options.userData || {},
        children: options.children || []
    };
}

test('Outliner model search finds nested bones and preserves their ancestor path', async () => {
    const mod = await loadEsmModuleFromRepo('engine/editor/outliner/OutlinerModelFilter.js');
    const hairTip = makeNode('HairTip001', {
        isBone: true,
        userData: { name: 'HairTip.001' }
    });
    const hairRoot = makeNode('HairRoot', { isBone: true, children: [hairTip] });
    const armature = makeNode('Armature', { children: [hairRoot] });
    const model = makeNode('ModelContainer', { children: [armature] });
    const context = mod.createOutlinerModelFilterContext({ bonePhysics: [] }, 'hairtip.001', 'All');

    assert.equal(mod.outlinerModelNodeMatchesFilters(hairTip, context), true);
    assert.equal(mod.outlinerModelNodeMatchesFilters(hairRoot, context), false);
    assert.equal(mod.outlinerModelSubtreeMatchesFilters(armature, context), true);
    assert.equal(mod.outlinerModelSubtreeMatchesFilters(model, context), true);
});

test('Bone Physics Outliner filter returns only explicitly enabled bones', async () => {
    const mod = await loadEsmModuleFromRepo('engine/editor/outliner/OutlinerModelFilter.js');
    const hairTip = makeNode('HairTip', { isBone: true });
    const hairRoot = makeNode('HairRoot', { isBone: true, children: [hairTip] });
    const armature = makeNode('Armature', { children: [hairRoot] });
    const owner = {
        bonePhysics: [
            { boneName: 'HairRoot', enabled: true, childDepth: 2 },
            { boneName: 'HairTip', enabled: false }
        ]
    };
    const context = mod.createOutlinerModelFilterContext(owner, '', mod.OUTLINER_BONE_PHYSICS_FILTER);

    assert.equal(mod.outlinerModelNodeMatchesFilters(hairRoot, context), true);
    assert.equal(mod.outlinerModelNodeMatchesFilters(hairTip, context), false);
    assert.equal(mod.outlinerModelSubtreeMatchesFilters(armature, context), true);
});

test('Outliner exposes and renders the Bone Physics type filter', async () => {
    const [source, bindingSource] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/outliner/OutlinerController.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/inspector/LogicInspectorBindingController.js'), 'utf8')
    ]);
    assert.match(source, /label: 'Bone Physics'/);
    assert.match(source, /Search objects or bones/);
    assert.match(source, /gameObjectModelSubtreeMatchesFilters/);
    assert.match(source, /Bone Physics enabled/);
    assert.match(bindingSource, /refreshTree && typeof windowRef\.refreshOutliner/);
});
