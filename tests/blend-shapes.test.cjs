const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('blendShape bracket access synchronizes meshes and restores saved weights after reload', async () => {
    const { getBlendShapeView, applyBlendShapeOverrides } =
        await loadEsmModuleFromRepo('engine/core/BlendShapes.js');
    const makeNode = (initial) => ({
        morphTargetDictionary: { Smile: 0, Blink: 1 },
        morphTargetInfluences: [initial, 0],
        userData: {}
    });
    const first = makeNode(0.2);
    const second = makeNode(0.4);
    const object = { mesh: { traverse(callback) { [first, second].forEach(callback); } }, blendShapeOverrides: {} };
    object.blendShape = getBlendShapeView(object);
    const otherNode = makeNode(0.3);
    const other = { mesh: { traverse(callback) { callback(otherNode); } }, blendShapeOverrides: {} };
    other.blendShape = getBlendShapeView(other);
    assert.deepEqual(Object.keys(object.blendShape), ['Smile', 'Blink']);
    assert.equal(object.blendShape['Smile'], 0.2);
    assert.equal(object.blendShape['missing'], null);
    object.blendShape['Smile'] = 0.75;
    assert.equal(first.morphTargetInfluences[0], 0.75);
    assert.equal(second.morphTargetInfluences[0], 0.75);
    assert.equal(other.blendShape['Smile'], 0.3);
    assert.deepEqual(object.blendShapeOverrides, { Smile: 0.75 });
    object.blendShape['missing'] = 1;
    object.blendShape['Smile'] = Infinity;
    assert.deepEqual(object.blendShapeOverrides, { Smile: 0.75 });

    object.blendShapeOverrides = {};
    applyBlendShapeOverrides(object);
    assert.deepEqual(first.morphTargetInfluences, [0.2, 0]);
    assert.deepEqual(second.morphTargetInfluences, [0.4, 0]);

    const reloaded = makeNode(0.1);
    object.mesh = { traverse(callback) { callback(reloaded); } };
    object.blendShapeOverrides = { Smile: 0.75 };
    applyBlendShapeOverrides(object);
    assert.equal(reloaded.morphTargetInfluences[0], 0.75);
});

test('SceneObject exposes blendShape as a live bracket-access property', async () => {
    const { SceneObject } = await loadEsmModuleFromRepo('engine/core/SceneObject.js');
    const object = new SceneObject();
    object.blendShapeOverrides = {};
    const node = {
        morphTargetDictionary: { Smile: 0 }, morphTargetInfluences: [0], userData: {}
    };
    object.mesh = { traverse(callback) { callback(node); } };
    object.blendShape['Smile'] = 0.6;
    assert.equal(object.blendShape['Smile'], 0.6);
    assert.deepEqual(object.blendShapeOverrides, { Smile: 0.6 });
});

test('model inspector renders collapsed blend shape sliders below meshes', async () => {
    const { createModelMaterialRenderInspectorController } =
        await loadEsmModuleFromRepo('engine/editor/inspector/ModelMaterialRenderInspectorController.js');
    const controller = createModelMaterialRenderInspectorController({
        windowRef: {},
        createInspectorSection: (_title, content) => content,
        getCachedModelList: () => []
    });
    const html = controller.buildModelMaterialRenderInspectorState({
        type: 'GameObject', uuid: 'one', mesh: { traverse() {} },
        getMeshes: () => [], blendShape: { Smile: 0.5 }
    }, {}).modelSectionHtml;
    assert.ok(html.indexOf('inspector-blend-shape-list-toggle') > html.indexOf('inspector-model-mesh-list-toggle'));
    assert.match(html, /id="inspector-blend-shape-list-toggle" aria-expanded="false"/);
    assert.match(html, /id="inspector-blend-shape-list" style="display:none/);
    assert.match(html, /data-shape-name="Smile"[^>]*value="0.5"/);
});
