const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('logic containers accept and release nodes by the pointer drop position', async () => {
    const { LogicSystem } = await loadEsmModuleFromRepo('engine/editor/logic/LogicSystem.js');
    const system = Object.create(LogicSystem.prototype);
    const frame = {
        id: 'frame_1',
        type: 'EDGE-frame',
        x: 0,
        y: 0,
        data: { frameWidth: 320, frameHeight: 220 }
    };
    const node = {
        id: 'node_1',
        type: 'EDGE-print',
        x: 500,
        y: 500,
        height: 100,
        data: {}
    };

    system.nodes = [frame, node];
    system.isDragging = true;
    system.draggedNodes = [node];
    system._manualDraggedNodeIds = new Set([node.id]);
    system._fitFrameToChildren = () => false;

    assert.equal(system._updateDraggedNodeFrameMembership({ x: 80, y: 80 }), true);
    assert.equal(node.data._frameParentId, frame.id);

    assert.equal(system._updateDraggedNodeFrameMembership({ x: 600, y: 600 }), true);
    assert.equal(node.data._frameParentId, undefined);
});

test('logic container drop chooses the smallest container under the pointer', async () => {
    const { LogicSystem } = await loadEsmModuleFromRepo('engine/editor/logic/LogicSystem.js');
    const system = Object.create(LogicSystem.prototype);
    const outer = { id: 'outer', type: 'EDGE-frame', x: 0, y: 0, data: { frameWidth: 500, frameHeight: 400 } };
    const inner = { id: 'inner', type: 'EDGE-frame', x: 50, y: 50, data: { frameWidth: 200, frameHeight: 150 } };
    system.nodes = [outer, inner];

    assert.equal(system._findTargetFrameAtPoint(100, 100), inner);
    assert.equal(system._findTargetFrameAtPoint(300, 100), outer);
    assert.equal(system._findTargetFrameAtPoint(700, 700), null);
});
