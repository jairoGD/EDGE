const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('cursor logic nodes use the public GUI API namespace', async () => {
    const { InputNodeExecutionService } = await loadEsmModuleFromRepo('engine/core/services/InputNodeExecutionService.js');
    const calls = [];
    const gui = {
        setCursorVisible(value) { calls.push(['visible', value]); },
        setCursor(value) { calls.push(['cursor', value]); },
        setMousePosition(x, y) { calls.push(['position', x, y]); },
        getMousePosition() { calls.push(['getPosition']); return { x: 12, y: 34 }; }
    };
    const service = new InputNodeExecutionService({ logic: { gui } });
    const followed = [];
    const runtime = {
        resolveData(node, field) { return node.inputs[field]; },
        followExec(output) { followed.push(output); }
    };

    for (const visible of [true, false, 'false']) {
        const node = { type: 'EDGE-set-cursor-visible', inputs: { visible } };
        assert.deepEqual(service.handleNode(node, runtime), { handled: true, stop: true });
    }
    service.handleNode({ type: 'EDGE-set-cursor', inputs: { texture: 'textures/cursor.png' } }, runtime);
    service.handleNode({ type: 'EDGE-set-mouse-position', inputs: { x: 7, y: 9 } }, runtime);
    const positionNode = { type: 'EDGE-get-mouse-position', data: {} };
    assert.deepEqual(service.handleNode(positionNode, runtime), { handled: true, stop: false });

    assert.deepEqual(calls, [
        ['visible', true], ['visible', false], ['visible', false],
        ['cursor', 'textures/cursor.png'], ['position', 7, 9], ['getPosition']
    ]);
    assert.deepEqual(followed, ['execOut', 'execOut', 'execOut', 'execOut', 'execOut']);
    assert.deepEqual({ x: positionNode.data.x, y: positionNode.data.y }, { x: 12, y: 34 });
});
