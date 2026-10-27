const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('all GUI widget types retain the disabled dimming preference', async () => {
    const { createWidget, sanitizeWidget } = await loadEsmModuleFromRepo('engine/shared/GUIAsset.js');
    for (const type of ['button', 'sprite', 'panel', 'ui-selector', 'text-input', 'grid-layout']) {
        assert.equal(createWidget(type).dimWhenDisabled, true, `${type} default`);
        assert.equal(createWidget(type, { dimWhenDisabled: false }).dimWhenDisabled, false, `${type} override`);
        assert.equal(sanitizeWidget({ type, enabled: false, dimWhenDisabled: false }).dimWhenDisabled, false,
            `${type} serialization`);
    }
});
