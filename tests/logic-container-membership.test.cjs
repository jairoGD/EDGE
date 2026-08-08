const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('./harness.cjs');

function extractClassMethod(source, methodName) {
    const marker = `    ${methodName}(`;
    const methodStart = source.lastIndexOf(marker);
    assert.notEqual(methodStart, -1, `Missing LogicSystem.${methodName}`);
    const bodyStart = source.indexOf('{', methodStart);
    let depth = 0;
    for (let index = bodyStart; index < source.length; index += 1) {
        if (source[index] === '{') depth += 1;
        if (source[index] === '}') depth -= 1;
        if (depth === 0) return source.slice(methodStart, index + 1);
    }
    throw new Error(`Unclosed LogicSystem.${methodName}`);
}

function createLogicSystemForContainerTests() {
    const source = fs.readFileSync(path.resolve(__dirname, '../engine/editor/logic/LogicSystem.js'), 'utf8');
    const methodNames = [
        '_isFrameNodeType',
        '_isFrameNode',
        '_isRerouteNodeType',
        '_isRerouteNode',
        '_getFrameWidth',
        '_getFrameHeight',
        '_getNodeWidth',
        '_getNodeHeight',
        '_getNodeBounds',
        '_containsPoint',
        '_getFrameParentId',
        '_setFrameParentId',
        '_findTargetFrameAtPoint',
        '_updateDraggedNodeFrameMembership'
    ];
    const classBody = methodNames.map((methodName) => extractClassMethod(source, methodName)).join('\n');
    const LogicSystem = Function(`return class LogicSystem {\n${classBody}\n}`)();
    return new LogicSystem();
}

test('logic containers accept and release nodes by the pointer drop position', () => {
    const system = createLogicSystemForContainerTests();
    const frame = {
        id: 'frame_1',
        type: 'EDGE-frame',
        x: 0,
        y: 0,
        data: { frameWidth: 500, frameHeight: 220 }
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

    assert.equal(system._updateDraggedNodeFrameMembership({ x: 450, y: 80 }), true);
    assert.equal(node.data._frameParentId, frame.id);

    assert.equal(system._updateDraggedNodeFrameMembership({ x: 600, y: 600 }), true);
    assert.equal(node.data._frameParentId, undefined);

    assert.equal(system._updateDraggedNodeFrameMembership({ x: 450, y: 80 }), true);
    assert.equal(node.data._frameParentId, frame.id);
});

test('logic container drop chooses the smallest container under the pointer', () => {
    const system = createLogicSystemForContainerTests();
    const outer = { id: 'outer', type: 'EDGE-frame', x: 0, y: 0, data: { frameWidth: 500, frameHeight: 400 } };
    const inner = { id: 'inner', type: 'EDGE-frame', x: 50, y: 50, data: { frameWidth: 200, frameHeight: 150 } };
    system.nodes = [outer, inner];

    assert.equal(system._getNodeWidth(outer), 500);
    assert.equal(system._findTargetFrameAtPoint(100, 100), inner);
    assert.equal(system._findTargetFrameAtPoint(450, 100), outer);
    assert.equal(system._findTargetFrameAtPoint(700, 700), null);
});
