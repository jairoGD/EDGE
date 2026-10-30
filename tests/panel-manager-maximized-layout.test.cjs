const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('a saved maximized docked panel restores its original split after reopening', async () => {
    const { LayoutManager, Panel, Split } = await loadEsmModuleFromRepo('engine/editor/ui/PanelManager.js');

    const panel = (type) => Object.assign(Object.create(Panel.prototype), {
        type,
        options: {},
        isFloating: false,
        element: { style: { display: '' }, classList: { add() {}, remove() {} } },
        maximizeBtn: { innerText: '', title: '' }
    });
    const split = (ratio, childA, childB) => {
        const node = Object.assign(Object.create(Split.prototype), {
            ratio, childA, childB,
            element: { style: {} },
            handle: { style: { display: '' } },
            updateRatio() {}
        });
        childA.parent = node;
        childB.parent = node;
        return node;
    };
    const manager = Object.assign(Object.create(LayoutManager.prototype), {
        rootElement: { innerHTML: '', appendChild() {} },
        panels: new Set(),
        maximizedPanel: null,
        requestResizeNotification() {},
        _notifySubtreeVisibility() {},
        refreshContent() {},
        removePanel() {},
        _deserializeNode(data) {
            if (data.type === 'panel') return panel(data.panelType);
            return split(data.ratio, this._deserializeNode(data.childA), this._deserializeNode(data.childB));
        }
    });
    manager.root = split(0.63, panel('viewport'), panel('inspector'));
    manager.toggleMaximize(manager.root.childA);
    assert.equal(manager.root.ratio, 1);

    const saved = JSON.parse(JSON.stringify(manager.serializeLayout()));
    assert.equal(saved.docked.ratio, 0.63);
    assert.equal(saved.docked.childA.maximized, true);

    manager.applyLayout(saved);
    assert.equal(manager.root.ratio, 1);
    assert.equal(manager.maximizedPanel, manager.root.childA);
    manager.toggleMaximize(manager.maximizedPanel);
    assert.equal(manager.root.ratio, 0.63);
    assert.equal(manager.root.childB.element.style.display, '');
    assert.equal(manager.maximizedPanel, null);
});
