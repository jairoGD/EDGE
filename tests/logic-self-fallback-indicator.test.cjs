const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('logic registry marks only inputs that fall back to the logic owner', async () => {
    const { NodeRegistry } = await loadEsmModuleFromRepo('engine/editor/logic/NodeRegistry.js');
    const registry = new NodeRegistry(null);
    const input = (nodeType, portId) => registry.getConfig(nodeType)?.inputs?.find((port) => port.id === portId);

    assert.equal(input('EDGE-play-action', 'targetName')?.selfFallback, true);
    assert.equal(input('EDGE-get-widget-var', 'widget')?.selfFallback, true);
    assert.equal(input('EDGE-look-at', 'target')?.selfFallback, true);
    assert.equal(input('EDGE-look-at', 'atObject')?.selfFallback, undefined);
    assert.equal(input('EDGE-set-parent', 'parent')?.selfFallback, undefined);
    assert.equal(input('EDGE-stop-sound', 'origin')?.selfFallback, undefined);
});

test('logic input labels render the self icon and fallback tooltip', () => {
    const source = fs.readFileSync(
        path.resolve(__dirname, '../engine/editor/logic/LogicSystem.js'),
        'utf8'
    );

    assert.match(source, /engine\/editor\/ui\/icons\/self\.svg/);
    assert.match(source, /If no target is defined, the logic owner \(self\) is used\./);
    assert.match(source, /createLabel\(displayLabel, port\.description, port\.selfFallback\)/);
});
