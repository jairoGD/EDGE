const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

function createFakeRuntime(clock) {
    const engine = {
        isEditorMode: true,
        isPlaying: true,
        fps: 60,
        stats: {
            physics: 0.4,
            logic: 0.6,
            scripts: 2.5,
            animations: 0.2,
            render: 3.1
        },
        gameObjects: [],
        logic: {
            playSound() {
                clock.value += 0.5;
            }
        },
        logicRunner: {
            gameObject: null,
            context: null,
            execute() {
                clock.value += 0.25;
            },
            executeNode() {
                clock.value += 0.1;
            }
        },
        renderer: {
            render() {
                clock.value += 2;
            }
        },
        update() {
            clock.value += 0.25;
            this.executeScript(
                { name: '[GUI Widget] playButton', uuid: 'widget:play', _widgetId: 'play', _widgetInterfaceId: 'game' },
                { path: 'scripts/mainLogic.py', functionName: 'buttonSFX', instance: {} },
                'update'
            );
        },
        render() {
            this.renderer.render({}, {});
        },
        executeScript() {
            clock.value += 0.5;
            this.logic.playSound('GUI/over.wav');
            clock.value += 0.25;
        },
        _buildWidgetLogicExecutionContext() {
            clock.value += 0.2;
            return {};
        }
    };
    return engine;
}

test('Editor runtime profiler records exact script/API owners and exclusive time', async () => {
    const { EditorRuntimeProfiler } = await loadEsmModuleFromRepo(
        'engine/editor/profiling/EditorRuntimeProfiler.js'
    );
    const clock = { value: 0 };
    const engine = createFakeRuntime(clock);
    const profiler = new EditorRuntimeProfiler(engine, {
        now: () => clock.value,
        windowRef: null,
        maxFrames: 60
    });

    profiler.install();
    profiler.setEnabled(true);
    engine.update();
    engine.render();

    const snapshot = profiler.getSnapshot({ windowFrames: 30 });
    assert.equal(snapshot.frameCount, 1);
    assert.equal(snapshot.latestFrameMs, 3.5);

    const script = snapshot.entries.find((entry) => entry.category === 'Script');
    const api = snapshot.entries.find((entry) => entry.name === 'logic.playSound()');
    const render = snapshot.entries.find((entry) => entry.name === 'WebGL Render Pass');
    assert.ok(script);
    assert.equal(script.name, 'mainLogic.py → buttonSFX()');
    assert.equal(script.owner, '[GUI Widget] playButton');
    assert.equal(script.averagePerFrameMs, 1.25);
    assert.equal(script.averageSelfPerFrameMs, 0.75);
    assert.ok(api);
    assert.equal(api.averagePerFrameMs, 0.5);
    assert.ok(render);
    assert.equal(render.averagePerFrameMs, 2);
});

test('Editor runtime profiler excludes editor idle frames and stops with capture disabled', async () => {
    const { EditorRuntimeProfiler } = await loadEsmModuleFromRepo(
        'engine/editor/profiling/EditorRuntimeProfiler.js'
    );
    const clock = { value: 0 };
    const engine = createFakeRuntime(clock);
    const profiler = new EditorRuntimeProfiler(engine, { now: () => clock.value, windowRef: null });
    profiler.install();
    profiler.setEnabled(true);

    engine.isPlaying = false;
    engine.update();
    engine.render();
    assert.equal(profiler.getSnapshot().frameCount, 0);

    engine.isPlaying = true;
    profiler.setEnabled(false);
    engine.update();
    engine.render();
    assert.equal(profiler.getSnapshot().frameCount, 0);
});

test('Profiler UI is editor-only and exposed through the Windows menu', () => {
    const indexSource = fs.readFileSync(path.join(REPO_ROOT, 'index.html'), 'utf8');
    const bootstrapSource = fs.readFileSync(
        path.join(REPO_ROOT, 'engine/editor/app/EditorBootstrap.js'),
        'utf8'
    );
    const gameSource = fs.readFileSync(path.join(REPO_ROOT, 'game.html'), 'utf8');
    const engineSource = fs.readFileSync(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8');

    assert.match(indexSource, /data-panel-type="profiler"/);
    assert.match(indexSource, /openPanel\('profiler'\)/);
    assert.match(bootstrapSource, /profiling\/EditorRuntimeProfiler\.js/);
    assert.doesNotMatch(gameSource, /EditorRuntimeProfiler|ProfilerPanel/);
    assert.doesNotMatch(engineSource, /EditorRuntimeProfiler|ProfilerPanel/);
});
