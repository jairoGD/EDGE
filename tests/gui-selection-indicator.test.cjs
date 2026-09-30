const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const root = path.resolve(__dirname, '..');

function createManager() {
    const indicator = { id: 'indicator', x: 10, y: 20, visible: false, interactive: true };
    const selected = { id: 'selected', visible: true };
    const parent = { id: 'panel' };
    const grid = { id: 'grid' };
    const calls = [];
    const manager = {
        resolveWidgetHierarchyTarget(ref) {
            const widget = ref === 'indicator' ? indicator : ref === 'selected' ? selected : null;
            return widget ? { widget } : null;
        },
        createWidgetRef(widget) { return widget; },
        getInterfaceContainingWidget() { return { id: 'HUD' }; },
        getWidgetParent(widget) { return widget === indicator ? parent : grid; },
        resolveWidgetRecord(widget) { return { widget, element: {} }; },
        scrollWidgetToChild(scrollParent, child) { calls.push([scrollParent, child]); return true; },
        getWidgetRuntimeLocalRectFromElement(record, relativeTo) {
            assert.equal(relativeTo, parent);
            return record.widget === selected
                ? { x: 80, y: 110, width: 40, height: 20 }
                : { x: indicator.x, y: indicator.y, width: 30, height: 10 };
        }
    };
    return { manager, indicator, selected, grid, calls };
}

test('selectionIndicator centers in the indicator parent and reveals an optional scroll child', async () => {
    const { selectionIndicator } = await loadEsmModuleFromRepo('engine/core/gui/SelectionIndicator.js');
    const { manager, indicator, selected, grid, calls } = createManager();
    assert.equal(selectionIndicator(manager, 'indicator', 'selected', true, grid), true);
    assert.deepEqual(calls, [[grid, selected]]);
    assert.equal(indicator.x, 85);
    assert.equal(indicator.y, 115);
    assert.equal(indicator.visible, true);
    assert.equal(indicator.interactive, false);
    assert.equal(selectionIndicator(manager, 'indicator', null), false);
    assert.equal(indicator.visible, false);
});

test('selectionIndicator hides invalid, hidden, and cross-interface selections', async () => {
    const { selectionIndicator } = await loadEsmModuleFromRepo('engine/core/gui/SelectionIndicator.js');
    const { manager, indicator, selected } = createManager();
    assert.equal(selectionIndicator(manager, 'indicator', 'missing'), false);
    selected.visible = false;
    assert.equal(selectionIndicator(manager, 'indicator', 'selected'), false);
    selected.visible = true;
    manager.getInterfaceContainingWidget = (widget) => ({ id: widget === indicator ? 'HUD' : 'Menu' });
    assert.equal(selectionIndicator(manager, 'indicator', 'selected'), false);
    assert.equal(indicator.visible, false);
});

test('selectionIndicator is exposed through the GUI API and JavaScript/Python stubs', async () => {
    const { GuiAPI } = await loadEsmModuleFromRepo('engine/core/api/GuiAPI.js');
    const { installPythonKeywordArgumentSupport } = await loadEsmModuleFromRepo('engine/core/PythonKeywordArguments.js');
    const calls = [];
    const logic = {
        selectionIndicator(indicatorRef, selectedRef = null, reveal = false, scrollParent = null) {
            calls.push([indicatorRef, selectedRef, reveal, scrollParent]);
            return true;
        }
    };
    installPythonKeywordArgumentSupport(logic);
    const gui = new GuiAPI(logic);
    assert.equal(gui.selectionIndicator('cursor', 'slot', true, 'grid'), true);
    assert.deepEqual(calls, [['cursor', 'slot', true, 'grid']]);
    assert.equal(gui.selectionIndicator('cursor', 'slot', {
        reveal: true, scrollParent: 'grid', __kwargtrans__: null
    }), true);
    assert.deepEqual(calls[1], ['cursor', 'slot', true, 'grid']);
    assert.equal(gui.selectionIndicator('cursor', 'slot'), true);
    assert.deepEqual(calls[2], ['cursor', 'slot', false, null]);
    const [jsStub, pyStub] = await Promise.all([
        fs.readFile(path.join(root, 'Documentation/types/edge.d.ts'), 'utf8'),
        fs.readFile(path.join(root, 'Documentation/types/edge.pyi'), 'utf8')
    ]);
    assert.match(jsStub, /selectionIndicator\(indicatorRef: EdgeWidgetRef, selectedRef\?: EdgeWidgetRef \| null, reveal\?: boolean, scrollParent\?: EdgeWidgetRef \| null/);
    assert.match(pyStub, /def selectionIndicator\(self, indicatorRef: EdgeWidgetRef, selectedRef: Optional\[EdgeWidgetRef\] = \.\.\., reveal: bool = \.\.\., scrollParent: Optional\[EdgeWidgetRef\] = \.\.\./);
});
