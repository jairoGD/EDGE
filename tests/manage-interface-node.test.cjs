const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('Manage Interface uses the GUI API for set, add, and remove', async () => {
    const source = await fs.readFile(path.join(__dirname, '../engine/core/services/GuiNodeExecutionService.js'), 'utf8');
    const testSource = source.replace(/^import\s+\*\s+as\s+THREE\s+from\s+['"]three['"];\s*/m, 'const THREE = {};\n');
    const { GuiNodeExecutionService } = await import(`data:text/javascript;charset=utf-8,${encodeURIComponent(testSource)}`);
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    manager.asset = { interfaces: [
        { id: 'menu', name: 'Menu', visible: true, widgets: [] },
        { id: 'game', name: 'Game', visible: false, widgets: [] },
        { id: 'overlay', name: 'Overlay', visible: false, widgets: [] }
    ] };
    manager.render = () => {};

    const gui = {
        setInterface: manager.setInterface.bind(manager),
        addInterface: manager.addInterface.bind(manager),
        removeInterface: manager.removeInterface.bind(manager)
    };
    const service = new GuiNodeExecutionService({ logic: { gui } });
    const followed = [];
    const runtime = {
        resolveData: (node, field) => node.data[field],
        followExec: (port) => followed.push(port)
    };
    const execute = (action, interfaceName) => service.handleNode({
        type: 'EDGE-manage-interface', data: { action, interfaceName }
    }, runtime);

    assert.deepEqual(execute('set', 'Game'), { handled: true, stop: true });
    assert.equal(manager.isInterfaceVisible('Menu'), false);
    assert.equal(manager.isInterfaceVisible('Game'), true);

    execute('add', 'Overlay');
    assert.equal(manager.isInterfaceVisible('Game'), true);
    assert.equal(manager.isInterfaceVisible('Overlay'), true);

    execute('remove', 'Game');
    assert.equal(manager.isInterfaceVisible('Game'), false);
    assert.equal(manager.isInterfaceVisible('Overlay'), true);
    assert.deepEqual(followed, ['execOut', 'execOut', 'execOut']);
});
