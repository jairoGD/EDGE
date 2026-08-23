const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

function createPostProcessEngine() {
    let stack = [
        { effect: 'toon line', enabled: true, lineStrength: 1 },
        { effect: 'mosaic', enabled: false, pixelSize: 12 }
    ];
    const appliedStacks = [];

    return {
        getScenePostProcessStack() {
            return stack.map((entry) => ({ ...entry }));
        },
        setScenePostProcessStack(nextStack) {
            stack = nextStack.map((entry) => ({ ...entry }));
            appliedStacks.push(stack.map((entry) => ({ ...entry })));
            return this.getScenePostProcessStack();
        },
        getAppliedStacks() {
            return appliedStacks;
        }
    };
}

test('System post-process commands toggle filters by their zero-based stack index', async () => {
    const { SystemAPI } = await loadEsmModuleFromRepo('engine/core/api/SystemAPI.js');
    const engine = createPostProcessEngine();
    const system = new SystemAPI(engine);

    assert.equal(system.disablePostProcessFilter(0), true);
    assert.equal(engine.getScenePostProcessStack()[0].enabled, false);
    assert.equal(engine.getScenePostProcessStack()[0].lineStrength, 1);

    assert.equal(system.enablePostProcessFilter(1), true);
    assert.equal(engine.getScenePostProcessStack()[1].enabled, true);
    assert.equal(engine.getScenePostProcessStack()[1].pixelSize, 12);

    assert.equal(system.setPostProcessFilterEnabled(1, false), true);
    assert.equal(engine.getScenePostProcessStack()[1].enabled, false);
    assert.equal(engine.getAppliedStacks().length, 3);
});

test('System post-process commands safely ignore indexes that do not exist', async () => {
    const { SystemAPI } = await loadEsmModuleFromRepo('engine/core/api/SystemAPI.js');
    const engine = createPostProcessEngine();
    const system = new SystemAPI(engine);
    const before = engine.getScenePostProcessStack();

    assert.equal(system.enablePostProcessFilter(-1), false);
    assert.equal(system.disablePostProcessFilter(2), false);
    assert.equal(system.enablePostProcessFilter(0.5), false);
    assert.equal(system.disablePostProcessFilter('0'), false);
    assert.equal(system.setPostProcessFilterEnabled(Number.NaN, true), false);
    assert.deepEqual(engine.getScenePostProcessStack(), before);
    assert.equal(engine.getAppliedStacks().length, 0);

    const unavailableSystem = new SystemAPI(null);
    assert.equal(unavailableSystem.enablePostProcessFilter(0), false);
    assert.equal(unavailableSystem.disablePostProcessFilter(0), false);
});

test('Scene Inspector displays the same zero-based post-process indexes used by scripting', async () => {
    const { createSceneInspectorController } = await loadEsmModuleFromRepo(
        'engine/editor/inspector/SceneInspectorController.js'
    );
    class ColorStub {
        getHexString() {
            return 'ffffff';
        }
    }
    const engine = {
        gravity: -9.8,
        ambientColor: 0xffffff,
        ambientIntensity: 0.5,
        isLit: true,
        getScenePostProcessStack() {
            return [
                { effect: 'toon line', enabled: true },
                { effect: 'mosaic', enabled: false }
            ];
        },
        getPostProcessEffectDefinitions() {
            return [
                { id: 'toon line', label: 'Toon Line', fields: [], defaults: {} },
                { id: 'mosaic', label: 'Mosaic', fields: [], defaults: {} }
            ];
        }
    };
    const controller = createSceneInspectorController({
        windowRef: {},
        THREE: { Color: ColorStub },
        getEngine: () => engine,
        createInspectorSection: (_title, content) => content
    });

    const html = controller.buildSceneInspectorContent();
    assert.match(html, /aria-label="Post-process filter index 0"[^>]*>#0<\/span>/);
    assert.match(html, /aria-label="Post-process filter index 1"[^>]*>#1<\/span>/);
    assert.match(html, /The # number is the scripting API index\./);
});

test('post-process filter commands are present in public stubs and System documentation', () => {
    const typeScriptStub = fs.readFileSync(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8');
    const pythonStub = fs.readFileSync(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8');
    const documentation = fs.readFileSync(
        path.join(REPO_ROOT, 'Documentation/site/docs/scripting/api-system.md'),
        'utf8'
    );

    assert.match(typeScriptStub, /enablePostProcessFilter\(index: number\): boolean/);
    assert.match(typeScriptStub, /disablePostProcessFilter\(index: number\): boolean/);
    assert.match(typeScriptStub, /setPostProcessFilterEnabled\(index: number, enabled: boolean\): boolean/);
    assert.match(pythonStub, /def enablePostProcessFilter\(self, index: int\) -> bool/);
    assert.match(pythonStub, /def disablePostProcessFilter\(self, index: int\) -> bool/);
    assert.match(pythonStub, /def setPostProcessFilterEnabled\(self, index: int, enabled: bool\) -> bool/);
    assert.match(documentation, /The first filter is `#0`, the second is `#1`/);
    assert.match(documentation, /safely do nothing and return `false`/);
});
