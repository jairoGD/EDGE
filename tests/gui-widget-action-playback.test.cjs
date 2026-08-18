const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('widget actions stop with play mode and restore their base state', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const widget = { id: 'score', x: 90, y: 40, width: 200, height: 50, rotation: 25 };
    const baseState = { ...widget, scaleX: 1, scaleY: 1, opacity: 1, visible: true, enabled: true, value: 0, checked: false };
    manager.widgetActionPlayers = new Map([['game:score', { widgetId: widget.id, baseState }]]);
    manager.widgetActionLoads = new Map([['actions/score.action', Promise.resolve(null)]]);
    manager.resolveWidgetInAsset = () => widget;
    let renderCount = 0;
    manager.render = () => { renderCount += 1; };

    widget.x = 300;
    widget.rotation = 90;
    assert.equal(manager.clearWidgetActionPlayers({ restore: true }), true);
    assert.equal(widget.x, 90);
    assert.equal(widget.rotation, 25);
    assert.equal(manager.widgetActionPlayers.size, 0);
    assert.equal(manager.widgetActionLoads.size, 0);
    assert.equal(renderCount, 1);
});

test('repeated Instant play pulses do not restart the same widget action', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const widget = { id: 'score' };
    const current = { actionName: 'scorePulse', pending: false, time: 0.75, finished: false };
    manager.widgetActionPlayers = new Map([['game:score', current]]);
    manager.resolveWidgetHierarchyTarget = () => ({ widget });
    manager.getWidgetActionPlayerKey = () => 'game:score';
    manager.normalizeWidgetActionName = (value) => String(value);
    manager.getWidgetActionClip = () => ({ duration: 1, tracks: [] });
    let restartCount = 0;
    manager.createWidgetActionPlayer = () => { restartCount += 1; return {}; };

    assert.equal(manager.playWidgetAction(widget, 'scorePulse', 1, true, 'Instant'), true);
    assert.equal(restartCount, 0);
    assert.equal(current.time, 0.75);
});

test('widget actions loaded from scripts stay in the engine preloader cache', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const cache = new Map();
    const absolutePath = 'C:/project/actions/logoAnim.action';
    manager.engine = {
        absolutizePath: () => absolutePath,
        preloader: {
            cache,
            getAsset(key) { return cache.get(key) || null; }
        }
    };
    manager.widgetActionLoads = new Map();
    const clip = { name: 'logoAnim', duration: 2, tracks: [] };
    const originalFetch = globalThis.fetch;
    let fetchCount = 0;
    globalThis.fetch = async () => {
        fetchCount += 1;
        return { ok: true, json: async () => clip };
    };

    try {
        assert.equal(await manager.loadWidgetActionClip('logoAnim'), clip);
        assert.equal(manager.getWidgetActionClip('logoAnim'), clip);
        assert.equal(await manager.loadWidgetActionClip('logoAnim'), clip);
        assert.equal(fetchCount, 1);
    } finally {
        globalThis.fetch = originalFetch;
    }
});

test('widget action playback avoids full GUI rendering per transform frame', async () => {
    const [guiSource, engineSource, registrySource] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/core/GUIManager.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/logic/NodeRegistry.js'), 'utf8')
    ]);
    const applyStart = guiSource.indexOf('    applyWidgetActionPlayer(');
    const updateStart = guiSource.indexOf('    updateWidgetActionPlayers(', applyStart);
    const applySource = guiSource.slice(applyStart, updateStart);

    assert.doesNotMatch(applySource, /this\.setWidgetValue\(/);
    assert.doesNotMatch(applySource, /this\.applyWidgetOffsetAndSize\(/);
    assert.match(guiSource, /if \(!this\.engine\?\.isPlaying \|\| !this\.widgetActionPlayers\?\.size\) return;/);
    assert.match(engineSource, /clearWidgetActionPlayers\(\{ restore: true, render: true \}\)/);
    assert.match(registrySource, /label: 'Object \/ Widget'/);
});

test('widget position actions animate through compositor transforms without per-frame layout writes', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const writes = { left: 0, top: 0, transform: 0 };
    const style = new Proxy({}, {
        set(target, property, value) {
            target[property] = value;
            if (Object.hasOwn(writes, property)) writes[property] += 1;
            return true;
        }
    });
    const widget = {
        id: 'score',
        anchor: [0, 0, 0, 0],
        pivot: [0, 0],
        margin: [0, 0, -100, -50],
        x: 0,
        y: 0,
        width: 100,
        height: 50,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        opacity: 1,
        visible: true,
        enabled: true
    };
    const record = {
        widget,
        containerWidth: 1280,
        containerHeight: 720,
        layoutRect: { x: 0, y: 0, width: 100, height: 50 },
        element: { style }
    };
    const player = {
        clip: {
            tracks: [{ name: 'score.x', times: [0, 1], values: [0, 100], interpolation: 2301 }]
        },
        time: 0
    };
    manager.getWidgetRuntimeLayout = () => ({
        containerWidth: 1280,
        containerHeight: 720,
        localRect: { x: 0, y: 0, width: 100, height: 50 },
        offset: { x: 0, y: 0 }
    });

    assert.equal(manager.applyWidgetActionPlayer(player, { widget, record }), true);
    writes.left = 0;
    writes.top = 0;
    writes.transform = 0;
    player.time = 0.5;
    assert.equal(manager.applyWidgetActionPlayer(player, { widget, record }), true);
    assert.equal(widget.x, 50);
    assert.equal(writes.left, 0);
    assert.equal(writes.top, 0);
    assert.equal(writes.transform, 1);
    assert.match(style.transform, /translate3d\(50px, 0px, 0\)/);
});

test('sprite size actions use compositor scaling instead of resizing DOM every frame', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const writes = { width: 0, height: 0, transform: 0 };
    const style = new Proxy({}, {
        set(target, property, value) {
            target[property] = value;
            if (Object.hasOwn(writes, property)) writes[property] += 1;
            return true;
        }
    });
    const widget = {
        id: 'score',
        type: 'sprite',
        anchor: [0, 0, 0, 0],
        pivot: [0, 0],
        margin: [0, 0, -10, -10],
        x: 0,
        y: 0,
        width: 10,
        height: 10,
        rotation: 0,
        scaleX: 1,
        scaleY: 1,
        opacity: 1,
        visible: true,
        enabled: true
    };
    const record = {
        widget,
        containerWidth: 1280,
        containerHeight: 720,
        layoutRect: { x: 0, y: 0, width: 10, height: 10 },
        element: { style }
    };
    const player = {
        compositeSize: true,
        compositeWidth: 100,
        compositeHeight: 10,
        clip: {
            tracks: [{ name: '.width', times: [0, 1], values: [10, 100], interpolation: 2301 }]
        },
        time: 0
    };
    manager.getWidgetRuntimeLayout = () => ({
        containerWidth: 1280,
        containerHeight: 720,
        localRect: { x: 0, y: 0, width: widget.width, height: widget.height },
        offset: { x: widget.x, y: widget.y }
    });

    assert.equal(manager.applyWidgetActionPlayer(player, { widget, record }), true);
    writes.width = 0;
    writes.height = 0;
    writes.transform = 0;
    player.time = 0.5;
    assert.equal(manager.applyWidgetActionPlayer(player, { widget, record }), true);
    assert.equal(widget.width, 55);
    assert.equal(writes.width, 0);
    assert.equal(writes.height, 0);
    assert.equal(writes.transform, 1);
    assert.match(style.transform, /scale\(0\.55, 1\)/);
});

test('widget action presentation is capped at 60 Hz while playback time stays accurate', async () => {
    const { GUIManager } = await loadEsmModuleFromRepo('engine/core/GUIManager.js');
    const manager = Object.create(GUIManager.prototype);
    const widget = { id: 'score' };
    const record = { widget };
    const player = {
        widgetId: widget.id,
        widget,
        runtimeTarget: { record, widget },
        clip: { tracks: [] },
        duration: 10,
        speed: 1,
        loop: true,
        time: 0,
        renderInterval: 1 / 60,
        renderAccumulator: 0,
        playing: true,
        pending: false,
        loopVersion: 0,
        finishedVersion: 0
    };
    manager.engine = { isPlaying: true };
    manager.widgetActionPlayers = new Map([['game:score', player]]);
    manager.resolveWidgetRecord = () => record;
    let applyCount = 0;
    manager.applyWidgetActionPlayer = () => { applyCount += 1; return true; };

    for (let frame = 0; frame < 120; frame += 1) manager.updateWidgetActionPlayers(1 / 120);
    assert.ok(applyCount >= 59 && applyCount <= 61, `expected about 60 visual updates, got ${applyCount}`);
    assert.ok(Math.abs(player.time - 1) < 0.000001);
});
