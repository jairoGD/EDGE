const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('resetting the workspace unregisters the final docked panel', async () => {
    const { LayoutManager } = await loadEsmModuleFromRepo('engine/editor/ui/PanelManager.js');
    const previousWindow = global.window;
    let cleanupCount = 0;
    let initialized = false;

    try {
        global.window = {};

        const manager = Object.create(LayoutManager.prototype);
        const profilerPanel = {
            type: 'profiler',
            isFloating: false,
            parent: null,
            onRemove() {
                cleanupCount += 1;
                manager.panels.delete(this);
            }
        };

        Object.assign(manager, {
            root: profilerPanel,
            rootElement: { innerHTML: 'profiler' },
            panels: new Set([profilerPanel]),
            requestResizeNotification() {},
            schedulePersistLayout() {},
            init() {
                initialized = true;
            }
        });

        manager.resetToDefaultLayout();

        assert.equal(cleanupCount, 1);
        assert.equal(manager.hasPanelType('profiler'), false);
        assert.equal(manager.root, null);
        assert.equal(manager.rootElement.innerHTML, '');
        assert.equal(initialized, true);
    } finally {
        global.window = previousWindow;
    }
});
