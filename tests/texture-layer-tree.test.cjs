const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('TextureLayerTree normalizes sourceType, blendMode and vertexColorAttribute safely', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/TextureLayerTree.js');

    const [layer] = mod.normalizeTextureLayerTree([{
        sourceType: 3, // legacy value that should map to Bitmap (0)
        blendMode: 5,  // Normal Map
        vertexColorAttribute: 'invalid attr!',
        path: 'textures\\a.png'
    }]);

    assert.equal(layer.sourceType, 0);
    assert.equal(layer.blendMode, 5);
    assert.equal(layer.vertexColorAttribute, 'color');
    assert.equal(layer.path, 'textures/a.png');

    const [nonBitmapNormal] = mod.normalizeTextureLayerTree([{
        sourceType: 2, // Vertex Paint
        blendMode: 5   // Must be downgraded when sourceType != 0
    }]);

    assert.equal(nonBitmapNormal.sourceType, 2);
    assert.equal(nonBitmapNormal.blendMode, 0);
});

test('TextureLayerTree keeps depth-factor ramp colors/stops consistent', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/TextureLayerTree.js');

    const [layer] = mod.normalizeTextureLayerTree([{
        depthFactorRampColors: ['#f00'], // too short, should become at least 2 colors
        depthFactorRampStops: [0.8]      // invalid count for resulting colors
    }]);

    assert.equal(layer.depthFactorRampColors.length >= mod.MIN_LAYER_RAMP_COLOR_COUNT, true);
    assert.equal(layer.depthFactorRampStops.length, layer.depthFactorRampColors.length);
    assert.equal(layer.depthFactorFarColor, layer.depthFactorRampColors[0]);
    assert.equal(
        layer.depthFactorNearColor,
        layer.depthFactorRampColors[layer.depthFactorRampColors.length - 1]
    );
    assert.equal(layer.depthFactorColor, layer.depthFactorNearColor);
});

test('TextureLayerTree leaf ordering is stable with folder + outside layers', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/TextureLayerTree.js');

    const tree = mod.normalizeTextureLayerTree([
        {
            isFolder: true,
            name: 'Folder',
            collapsed: true,
            children: [
                { name: 'InsideA' },
                { name: 'InsideB' }
            ]
        },
        { name: 'OutsideDepth', sourceType: 1 },
        {
            isFolder: true,
            name: 'Folder2',
            children: [{ name: 'InsideC' }]
        }
    ]);

    const leafEntries = mod.collectTextureLayerLeafEntries(tree);
    assert.deepEqual(
        leafEntries.map((entry) => entry.path),
        ['0/0', '0/1', '1', '2/0']
    );

    const visibleOnly = mod.flattenTextureLayerTree(tree, {
        includeFolders: false,
        includeLayers: true,
        includeCollapsedChildren: false
    });
    assert.deepEqual(
        visibleOnly.map((entry) => entry.path),
        ['1', '2/0']
    );
});

test('TextureLayerTree insertion/move/indent/outdent keep valid paths', async () => {
    const mod = await loadEsmModuleFromRepo('engine/shared/TextureLayerTree.js');

    const insertionTree = mod.normalizeTextureLayerTree([
        { name: 'LayerA' },
        { isFolder: true, name: 'Folder', children: [{ name: 'Child0' }] },
        { name: 'LayerB' }
    ]);

    const inserted = mod.insertTextureLayerNode(
        insertionTree,
        '1',
        mod.createDefaultTextureLayer({ name: 'Inserted' })
    );
    assert.equal(inserted.path, '1/1');

    const moveTree = mod.normalizeTextureLayerTree([
        { name: 'A' },
        { name: 'B' },
        { name: 'C' }
    ]);
    const moved = mod.moveTextureLayerNodeByPath(moveTree, '2', -1);
    assert.equal(moved.path, '1');

    const indentTree = mod.normalizeTextureLayerTree([
        { isFolder: true, name: 'Folder', children: [] },
        { name: 'LayerA' }
    ]);
    const indented = mod.indentTextureLayerNodeByPath(indentTree, '1');
    assert.equal(indented.path, '0/0');

    const outdented = mod.outdentTextureLayerNodeByPath(indentTree, indented.path);
    assert.equal(outdented.path, '1');
});
