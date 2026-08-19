const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('moving a widget does not rebuild unrelated animated widget DOM', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const widget = {
        id: 'options-bar',
        anchor: [0, 0, 0, 0],
        pivot: [0.5, 0.5],
        margin: [0, 0, -500, -400],
        x: 250,
        y: 200,
        width: 500,
        height: 400
    };
    const record = {
        widget,
        containerWidth: 1280,
        containerHeight: 720,
        element: { style: {} }
    };
    manager.getWidgetRuntimeLayout = () => ({
        containerWidth: 1280,
        containerHeight: 720,
        localRect: { x: 0, y: 0, width: widget.width, height: widget.height },
        offset: { x: widget.x, y: widget.y }
    });
    let styleApplyCount = 0;
    let renderCount = 0;
    manager.applyWidgetStyles = (targetRecord) => {
        assert.equal(targetRecord, record);
        styleApplyCount += 1;
    };
    manager.render = () => { renderCount += 1; };

    assert.equal(manager.applyWidgetOffsetAndSize(record, 0, 200, 500, 400), true);
    assert.equal(widget.x, 0);
    assert.equal(styleApplyCount, 1);
    assert.equal(renderCount, 0);

    assert.equal(manager.applyWidgetOffsetAndSize(record, 0, 200, 600, 400), true);
    assert.equal(renderCount, 1);
});
