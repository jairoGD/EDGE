const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function node(name, isBone = false, children = []) {
    return { name, isBone, children, userData: {} };
}

test('selected-only Outliner filter keeps selected objects and hides unselected siblings', async () => {
    const { createOutlinerSelectedOnlyFilter } = await loadEsmModuleFromRepo(
        'engine/editor/outliner/OutlinerSelectedOnlyFilter.js'
    );
    const selected = { uuid: 'selected', children: [], mesh: node('Selected Mesh') };
    const sibling = { uuid: 'sibling', children: [], mesh: node('Sibling Mesh') };
    const root = { uuid: 'root', children: [selected, sibling], mesh: node('Root Mesh') };
    const filter = createOutlinerSelectedOnlyFilter(['selected'], () => true, () => true);

    assert.equal(filter.objectMatches(root), false);
    assert.equal(filter.objectMatches(selected), true);
    assert.equal(filter.objectSubtreeMatches(root), true);
    assert.equal(filter.objectSubtreeMatches(sibling), false);
});

test('selected-only Outliner filter finds selected bones and objects attached to bones', async () => {
    const { createOutlinerSelectedOnlyFilter } = await loadEsmModuleFromRepo(
        'engine/editor/outliner/OutlinerSelectedOnlyFilter.js'
    );
    const hand = node('Hand', true);
    const virtual = node('VirtualBone', true);
    hand.children.push(virtual);
    const armature = node('Armature', false, [hand]);
    const camera = { uuid: 'camera', parentBoneName: 'VirtualBone', children: [], mesh: node('Camera Mesh') };
    const owner = { uuid: 'rig', children: [camera], mesh: node('Rig', false, [armature]) };

    const boneFilter = createOutlinerSelectedOnlyFilter(['rig_node_VirtualBone'], () => true, () => true);
    assert.equal(boneFilter.nodeMatches(virtual, owner), true);
    assert.equal(boneFilter.nodeSubtreeMatches(armature, owner), true);
    assert.equal(boneFilter.objectSubtreeMatches(owner), true);
    assert.equal(boneFilter.objectMatches(camera), false);

    const cameraFilter = createOutlinerSelectedOnlyFilter(['camera'], () => true, () => true);
    assert.equal(cameraFilter.nodeMatches(virtual, owner), false);
    assert.equal(cameraFilter.nodeSubtreeMatches(armature, owner), true);
    assert.equal(cameraFilter.objectMatches(camera), true);
});

test('selected-only Outliner filter intersects search and type filters', async () => {
    const { createOutlinerSelectedOnlyFilter } = await loadEsmModuleFromRepo(
        'engine/editor/outliner/OutlinerSelectedOnlyFilter.js'
    );
    const bone = node('VirtualBone', true);
    const owner = { uuid: 'rig', children: [], mesh: node('Rig', false, [bone]) };
    const filter = createOutlinerSelectedOnlyFilter(
        ['rig_node_VirtualBone'], () => true, (candidate) => candidate.name.includes('Camera')
    );
    assert.equal(filter.nodeMatches(bone, owner), false);
    assert.equal(filter.objectSubtreeMatches(owner), false);
});

test('selected-only Outliner renders only selected object or bone rows', async () => {
    const { createOutlinerController } = await loadEsmModuleFromRepo(
        'engine/editor/outliner/OutlinerController.js'
    );
    const rows = [];
    const content = {
        style: {}, scrollTop: 0, appendChild: (row) => rows.push(row)
    };
    Object.defineProperty(content, 'innerHTML', {
        get: () => '', set: () => { rows.length = 0; }
    });
    const container = {
        style: {},
        querySelector(selector) {
            if (selector === '.outliner-search-bar') return {};
            if (selector === '.outliner-search-input') return { value: '' };
            return null;
        }
    };
    content.parentElement = container;
    const documentRef = {
        querySelectorAll(selector) { return selector === '.outliner-content-area' ? [content] : []; },
        createElement() {
            return {
                style: {}, classList: { add() {} }, setAttribute() {},
                querySelector() { return null; }
            };
        }
    };
    const child = { uuid: 'child', name: 'Selected Camera', type: 'Camera', children: [], mesh: node('Camera') };
    const root = { uuid: 'root', name: 'Unselected Parent', type: 'GameObject', children: [child], mesh: node('Root') };
    child.parent = root;
    const sibling = { uuid: 'sibling', name: 'Other Object', type: 'GameObject', children: [], mesh: node('Sibling') };
    let selectedIds = ['child'];
    const windowRef = {
        engineRef: { gameObjects: [root, child, sibling] },
        __outlinerSelectedOnly: true,
        hierarchyExpandedState: {},
        getSelectedObjectUUIDs: () => selectedIds,
        isObjectSelected: (uuid) => selectedIds.includes(uuid),
        uiIcon: () => ''
    };
    const previousDocument = globalThis.document;
    globalThis.document = documentRef;
    try {
        const controller = createOutlinerController({ windowRef, documentRef });
        controller.refreshOutliner();
        assert.deepEqual(rows.filter((row) => row.className === 'outliner-item')
            .map((row) => row.innerHTML.includes('Selected Camera')), [true]);

        const bone = node('VirtualBone', true);
        const rig = { uuid: 'rig', name: 'Rig', type: 'GameObject', children: [], mesh: node('RigRoot', false, [bone]) };
        windowRef.engineRef.gameObjects = [rig];
        selectedIds = ['rig_node_VirtualBone'];
        controller.refreshOutliner();
        assert.deepEqual(rows.filter((row) => row.className === 'outliner-item model-node')
            .map((row) => row.innerHTML.includes('VirtualBone')), [true]);
        assert.equal(rows.some((row) => row.innerHTML?.includes('Rig</span>')), false);

        const attachedCamera = { uuid: 'attached', name: 'Attached Camera', type: 'Camera',
            parent: rig, parentBoneName: 'VirtualBone', children: [], mesh: node('Attached Camera Mesh') };
        rig.children.push(attachedCamera);
        rig.mesh.getObjectByName = (name) => name === bone.name ? bone : null;
        windowRef.engineRef.gameObjects.push(attachedCamera);
        selectedIds = ['attached'];
        controller.refreshOutliner();
        assert.deepEqual(rows.filter((row) => row.className === 'outliner-item')
            .map((row) => row.innerHTML.includes('Attached Camera')), [true]);
        assert.equal(rows.some((row) => row.className === 'outliner-item model-node'), false);
    } finally {
        globalThis.document = previousDocument;
    }
});

test('Outliner exposes the selected-only cursor toggle beside the type filter', () => {
    const source = fs.readFileSync(path.join(__dirname, '../engine/editor/outliner/OutlinerController.js'), 'utf8');
    assert.match(source, /outliner-selected-only-button/);
    assert.match(source, /cursor-select\.svg/);
    assert.match(source, /searchBar\.appendChild\(typeButton\);\s*searchBar\.appendChild\(selectedOnlyButton\)/);
    assert.match(source, /const selectedOnly = windowRef\.__outlinerSelectedOnly === true/);
});
