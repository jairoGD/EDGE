const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

async function loadEngineForDebugTest() {
    const sourcePath = path.join(REPO_ROOT, 'engine/core/Engine.js');
    const source = await fs.readFile(sourcePath, 'utf8');
    const sourceWithoutImports = source.replace(/^import[\s\S]*?;\s*/gm, '');
const stubs = `
const THREE = {};
function createDefaultPostProcessConfig() { return {}; }
function getRuntimeConsoleBridge() { return null; }
function normalizeScriptFunctionName(value) {
    const name = String(value || '').trim();
    return /^[A-Za-z_$][\w$]*$/.test(name) ? name : '';
}
function normalizeScriptExecutionMode(value, allowOnClick = false) {
    const normalized = String(value || '').trim().toLowerCase().replace(/[\s_-]+/g, '');
    if (normalized === 'update') return 'Update';
    if (allowOnClick && (normalized === 'onclick' || normalized === 'click')) return 'On Click';
    return 'Start';
}
function resolveScriptAttachmentMethod(script, lifecycleMethod, allowOnClick = false) {
    const functionName = normalizeScriptFunctionName(script && script.functionName);
    if (!functionName) return String(lifecycleMethod || '');
    const mode = normalizeScriptExecutionMode(script && script.executionMode, allowOnClick);
    const expected = mode === 'Update' ? 'update' : (mode === 'On Click' ? 'onGUIClick' : 'start');
    return lifecycleMethod === expected ? functionName : '';
}
const SCRIPT_EXECUTION_MODES = { START: 'Start', UPDATE: 'Update', ON_CLICK: 'On Click' };
`;
    return import(`data:text/javascript;charset=utf-8,${encodeURIComponent(`${stubs}\n${sourceWithoutImports}`)}`);
}

test('Engine debug stats include GUI widget variables marked for debug', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    engine.globalLogicHost = {
        vars: [{ name: 'globalVisible', type: 'String', value: 'ok', debugEnabled: true }]
    };
    engine.gameObjects = [
        { name: 'Player', vars: [{ name: 'hp', type: 'Int', value: 20, debugEnabled: true }] }
    ];
    engine.guiManager = {
        asset: {
            interfaces: [{
                name: 'HUD',
                widgets: [{
                    id: 'slot_1',
                    logicName: 'slotOne',
                    name: 'Slot 1',
                    vars: [
                        { name: 'count', type: 'Int', value: 3, debugEnabled: true },
                        { name: 'hidden', type: 'String', value: 'nope', debugEnabled: false },
                        { name: 'meta', type: 'Object', value: { rarity: 'rare' }, debugEnabled: true }
                    ]
                }]
            }]
        }
    };

    const rows = engine._collectDebugStatsVariableRows();

    assert.deepEqual(rows.map((row) => `${row.owner}:${row.name}=${row.value}`), [
        'Global:globalVisible=ok',
        'Player:hp=20',
        'GUI/HUD/slotOne:count=3',
        'GUI/HUD/slotOne:meta={"rarity":"rare"}'
    ]);
});

test('Engine uses configured global variables outside play mode', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const previousWindow = global.window;
    const configuredVariables = [{ name: 'mouthPose', type: 'Float', value: 0 }];
    global.window = { gcData: { globalVars: configuredVariables } };

    try {
        const engine = Object.create(Engine.prototype);
        engine.globalLogicHost = {
            vars: [{ name: 'mouthPose', type: 'Float', value: 14 }]
        };

        engine.isPlaying = true;
        assert.equal(engine._getCurrentGlobalLogicVariables()[0].value, 14);

        engine.isPlaying = false;
        assert.equal(engine._getCurrentGlobalLogicVariables(), configuredVariables);
        assert.equal(engine._getCurrentGlobalLogicVariables()[0].value, 0);
    } finally {
        if (previousWindow === undefined) delete global.window;
        else global.window = previousWindow;
    }
});

test('Engine isolates and restores global variables across editor play sessions', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const previousWindow = global.window;
    const configuredVariables = [
        { name: 'score', type: 'Int', value: 2 },
        { name: 'inventory', type: 'Array', value: [{ id: 'potion', amount: 1 }] }
    ];
    global.window = { gcData: { globalVars: configuredVariables } };

    try {
        const engine = Object.create(Engine.prototype);
        engine.logicRunner = null;
        engine.isPlaying = false;
        engine.globalLogicHost = { vars: [] };
        engine.globalLogicRuntime = null;
        engine._getConfiguredGlobalLogicPath = () => '';
        engine._clearGlobalLogicRuntime = () => { engine.globalLogicRuntime = null; };
        engine._resetGlobalLogicHostState = () => engine.globalLogicHost;

        await engine._prepareGlobalLogicForPlay(true);
        engine.isPlaying = true;
        const firstRuntimeVariables = engine._getCurrentGlobalLogicVariables();
        assert.notEqual(firstRuntimeVariables, configuredVariables);
        assert.notEqual(firstRuntimeVariables[1].value, configuredVariables[1].value);
        assert.notEqual(firstRuntimeVariables[1].value[0], configuredVariables[1].value[0]);

        firstRuntimeVariables[0].value = 99;
        firstRuntimeVariables[1].value[0].amount = 8;
        assert.equal(configuredVariables[0].value, 2);
        assert.equal(configuredVariables[1].value[0].amount, 1);

        engine.isPlaying = false;
        assert.equal(engine._getCurrentGlobalLogicVariables(), configuredVariables);
        assert.equal(engine._getCurrentGlobalLogicVariables()[0].value, 2);

        await engine._prepareGlobalLogicForPlay(true);
        engine.isPlaying = true;
        const secondRuntimeVariables = engine._getCurrentGlobalLogicVariables();
        assert.notEqual(secondRuntimeVariables, firstRuntimeVariables);
        assert.equal(secondRuntimeVariables[0].value, 2);
        assert.equal(secondRuntimeVariables[1].value[0].amount, 1);

        engine.globalLogicHost.vars = [];
        assert.equal(engine._getCurrentGlobalLogicVariables(), engine.globalLogicHost.vars);
        assert.equal(configuredVariables.length, 2);
    } finally {
        if (previousWindow === undefined) delete global.window;
        else global.window = previousWindow;
    }
});

test('Engine debug info overlay never captures pointer input', async () => {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8');

    assert.match(source, /fpsEl\.style\.pointerEvents\s*=\s*['"]none['"]/);
    assert.doesNotMatch(source, /fpsEl\.style\.pointerEvents\s*=\s*['"]auto['"]/);
});

test('Editor debug info is visible inside the viewport and resets FPS sampling between editor and play', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const [controllerSource, engineSource] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/ui/DebugDisplayController.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8')
    ]);
    const previousDocument = global.document;
    const fpsElement = { style: {} };
    global.document = {
        getElementById(id) {
            return id === 'fps-counter' ? fpsElement : null;
        }
    };

    try {
        const engine = Object.create(Engine.prototype);
        Object.assign(engine, {
            showFPS: false,
            isPlaying: false,
            isEditorMode: true,
            fps: 120,
            _lastFpsUpdate: 100,
            _framesSinceUpdate: 12,
            _cachedStatsPanelMainHtml: 'old',
            stats: { physics: 1, logic: 2, scripts: 3, animations: 4, render: 5 },
            canvas: {
                getBoundingClientRect: () => ({ left: 100, top: 50, width: 640, height: 360, right: 740, bottom: 410 })
            }
        });

        assert.equal(engine.setShowDebugInfo(true), true);
        assert.equal(engine._fpsMeasurementMode, 'editing');
        assert.equal(engine._lastFpsUpdate, 0);
        assert.equal(engine._framesSinceUpdate, 0);
        assert.equal(engine.stats.physics, 0);
        assert.equal(fpsElement.style.display, 'block');
        assert.equal(fpsElement.style.left, '730px');
        assert.equal(fpsElement.style.top, '60px');
        assert.equal(fpsElement.style.transform, 'translateX(-100%)');

        engine.isPlaying = true;
        engine._lastFpsUpdate = 250;
        engine._framesSinceUpdate = 8;
        engine._resetDebugStatsMeasurement('playing');
        assert.equal(engine._fpsMeasurementMode, 'playing');
        assert.equal(engine._lastFpsUpdate, 0);
        assert.equal(engine._framesSinceUpdate, 0);

        assert.equal(engine.setShowDebugInfo(false), false);
        assert.equal(fpsElement.style.display, 'none');
        assert.match(controllerSource, /engine\.setShowDebugInfo\(nextVisible\)/);
        assert.doesNotMatch(controllerSource, /FPS counter stays hidden in editor window/);
        assert.match(engineSource, /const fpsMeasurementMode = this\.isPlaying \? 'playing' : 'editing'/);
        assert.match(engineSource, /this\._fpsMeasurementMode !== fpsMeasurementMode/);
        assert.match(engineSource, /this\.isPlaying \? 'Playing' : 'Editing'/);
    } finally {
        if (previousDocument === undefined) delete global.document;
        else global.document = previousDocument;
    }
});

test('Engine debug stats avoid normalizing variables that are not displayed', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    engine.globalLogicHost = {
        vars: [
            { name: 'hidden', type: 'Float', value: 1, debugEnabled: false },
            { name: 'visible', type: 'Float', value: 2, debugEnabled: true }
        ]
    };
    engine.gameObjects = [];
    engine.guiManager = { asset: { interfaces: [] } };
    let normalizeCalls = 0;
    const normalize = engine._normalizeLogicVariableDescriptor.bind(engine);
    engine._normalizeLogicVariableDescriptor = (variable) => {
        normalizeCalls += 1;
        return normalize(variable);
    };

    const rows = engine._collectDebugStatsVariableRows();

    assert.equal(normalizeCalls, 1);
    assert.deepEqual(rows.map((row) => row.name), ['visible']);
});

test('Engine debug stats panel refresh is throttled and keeps grow-only dimensions', async () => {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8');

    assert.match(source, /querySelectorAll\(['"]\[data-edge-debug-value\]['"]\)/);
    assert.match(source, /element\.textContent\s*!==\s*nextValue/);
    assert.match(source, /_debugStatsPanelMinWidth\s*=\s*Math\.max/);
    assert.match(source, /_debugStatsPanelMinHeight\s*=\s*Math\.max/);
    assert.doesNotMatch(source, /<span>State:<\/span>/);
});

test('scene unlit override is reapplied after a shader graph replaces the material pipeline', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    engine.globalUniforms = { uIsLit: { value: false } };
    const material = {
        uuid: 'material-1',
        userData: {},
        isMeshStandardMaterial: true,
        needsUpdate: false,
        onBeforeCompile(shader) {
            shader.fragmentShader = `// graph-v1\n${shader.fragmentShader}`;
        },
        customProgramCacheKey() {
            return 'graph-v1';
        }
    };

    assert.equal(engine.ensureMaterialLightingOverride(material), true);
    const firstShader = {
        uniforms: {},
        fragmentShader: 'vec4 diffuseColor = vec4( diffuse, opacity );\n#include <opaque_fragment>'
    };
    material.onBeforeCompile(firstShader, {});
    assert.equal(firstShader.uniforms.uIsLit, engine.globalUniforms.uIsLit);
    assert.match(firstShader.fragmentShader, /graph-v1/);
    assert.match(firstShader.fragmentShader, /if \(!uIsLit\)/);

    const graphV2Pipeline = (shader) => {
        shader.fragmentShader = `// graph-v2\n${shader.fragmentShader}`;
    };
    material.onBeforeCompile = graphV2Pipeline;
    material.customProgramCacheKey = () => 'graph-v2';
    material._edgeReapplyLightingOverride();

    assert.notEqual(material.onBeforeCompile, graphV2Pipeline);
    const secondShader = {
        uniforms: {},
        fragmentShader: 'vec4 diffuseColor = vec4( diffuse, opacity );\n#include <opaque_fragment>'
    };
    material.onBeforeCompile(secondShader, {});
    assert.equal(secondShader.uniforms.uIsLit.value, false);
    assert.match(secondShader.fragmentShader, /graph-v2/);
    assert.match(secondShader.fragmentShader, /if \(!uIsLit\)/);
    assert.match(material.customProgramCacheKey(), /graph-v2_lit_patched/);
});

test('sprite material clones can receive the unlit shader despite copied layer metadata', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    engine.globalUniforms = { uIsLit: { value: false } };
    const material = { uuid: 'sprite-material', isMeshStandardMaterial: true,
        userData: { _textureLayerTreeInitialized: true } };

    assert.equal(engine.ensureMaterialLightingOverride(material), false);
    assert.equal(engine.ensureMaterialLightingOverride(material, { force: true }), true);
    const shader = { uniforms: {}, fragmentShader:
        'vec4 diffuseColor = vec4( diffuse, opacity );\n#include <opaque_fragment>' };
    material.onBeforeCompile(shader, {});
    assert.equal(shader.uniforms.uIsLit.value, false);
    assert.match(shader.fragmentShader, /outgoingLight = diffuseColor\.rgb/);

    material.onBeforeCompile = () => {};
    material._edgeReapplyLightingOverride();
    const rebuiltShader = { uniforms: {}, fragmentShader:
        'vec4 diffuseColor = vec4( diffuse, opacity );\n#include <opaque_fragment>' };
    material.onBeforeCompile(rebuiltShader, {});
    assert.equal(rebuiltShader.uniforms.uIsLit.value, false);
});

test('MaterialGraphRuntime reapplies the scene lighting override after graph updates', async () => {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/shared/MaterialShaderGraph.js'), 'utf8');

    assert.match(source, /this\.material\._edgeReapplyLightingOverride\(\)/);
});

test('post-process capture filters translucent and alpha-masked materials independently', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    const opaqueMesh = {
        isMesh: true,
        visible: true,
        userData: {},
        material: { transparent: false, opacity: 1, alphaTest: 0 }
    };
    const translucentMesh = {
        isMesh: true,
        visible: true,
        userData: {},
        material: { transparent: true, opacity: 0.5, alphaTest: 0 }
    };
    const cutoutMesh = {
        isMesh: true,
        visible: true,
        userData: {},
        material: { transparent: true, opacity: 1, alphaTest: 0.5 }
    };
    const nodes = [opaqueMesh, translucentMesh, cutoutMesh];
    engine.scene = { traverse(callback) { nodes.forEach(callback); } };

    const translucentHidden = engine._collectPostProcessHiddenNodes({ ignoreTransparentMaterials: true });
    assert.deepEqual(translucentHidden, [translucentMesh]);
    assert.equal(opaqueMesh.visible, true);
    assert.equal(translucentMesh.visible, false);
    assert.equal(cutoutMesh.visible, true);
    engine._restorePostProcessHiddenNodes(translucentHidden);

    const alphaHidden = engine._collectPostProcessHiddenNodes({ ignoreAlphaMaskedMaterials: true });
    assert.deepEqual(alphaHidden, [cutoutMesh]);
    assert.equal(opaqueMesh.visible, true);
    assert.equal(translucentMesh.visible, true);
    assert.equal(cutoutMesh.visible, false);
    engine._restorePostProcessHiddenNodes(alphaHidden);

    const nonAlphaCoverageHidden = engine._collectPostProcessHiddenNodes({ onlyAlphaCoverageMaterials: true });
    assert.deepEqual(nonAlphaCoverageHidden, [opaqueMesh]);
    assert.equal(opaqueMesh.visible, false);
    assert.equal(translucentMesh.visible, true);
    assert.equal(cutoutMesh.visible, true);
    engine._restorePostProcessHiddenNodes(nonAlphaCoverageHidden);
});

test('post-process normal capture preserves source material face orientation', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    const frontMaterial = { side: 0, flatShading: false };
    const backMaterial = { side: 1, flatShading: false };
    const doubleMaterial = { side: 2, flatShading: true };
    const frontMesh = { isMesh: true, visible: true, material: frontMaterial };
    const backMesh = { isMesh: true, visible: true, material: backMaterial };
    const groupedMesh = { isMesh: true, visible: true, material: [frontMaterial, doubleMaterial] };
    const nodes = [frontMesh, backMesh, groupedMesh];
    engine.scene = { traverse(callback) { nodes.forEach(callback); } };

    const records = engine._preparePostProcessOpaqueNormalOverrides();
    assert.equal(records.length, 3);
    assert.equal(frontMesh.material.side, 0);
    assert.equal(backMesh.material.side, 1);
    assert.ok(Array.isArray(groupedMesh.material));
    assert.equal(groupedMesh.material[0].side, 0);
    assert.equal(groupedMesh.material[1].side, 2);
    assert.equal(groupedMesh.material[1].flatShading, true);

    engine._restorePostProcessOpaqueNormalOverrides(records);
    assert.equal(frontMesh.material, frontMaterial);
    assert.equal(backMesh.material, backMaterial);
    assert.deepEqual(groupedMesh.material, [frontMaterial, doubleMaterial]);
});

test('Toon Line depth capture uses opaque alpha as occlusion and discards transparent pixels', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    let basePipelineCalled = false;
    const baseOnBeforeCompile = (shader) => {
        basePipelineCalled = true;
        shader.fragmentShader = `// shader-graph-alpha\n${shader.fragmentShader}`;
    };
    const baseCacheKey = () => 'shader-graph';
    const material = {
        uuid: 'mouth-material',
        transparent: true,
        opacity: 1,
        alphaTest: 0,
        depthWrite: false,
        onBeforeCompile: baseOnBeforeCompile,
        customProgramCacheKey: baseCacheKey
    };
    const mesh = { isMesh: true, visible: true, material };
    engine.scene = { traverse(callback) { callback(mesh); } };

    const records = engine._preparePostProcessTransparentDepthOverrides({
        useTransparentAlphaMask: true,
        transparentAlphaThreshold: 0.5
    });
    assert.equal(records.length, 1);
    assert.equal(material.depthWrite, true);
    assert.notEqual(material.onBeforeCompile, baseOnBeforeCompile);
    assert.match(material.customProgramCacheKey(), /post_alpha_depth_0\.500000/);

    const shader = {
        fragmentShader: '#include <alphatest_fragment>\n#include <opaque_fragment>'
    };
    material.onBeforeCompile(shader, {});
    assert.equal(basePipelineCalled, true);
    assert.match(shader.fragmentShader, /shader-graph-alpha/);
    assert.match(shader.fragmentShader, /if \(diffuseColor\.a <= 0\.500000\) discard/);

    engine._restorePostProcessTransparentDepthOverrides(records);
    assert.equal(material.depthWrite, false);
    assert.equal(material.onBeforeCompile, baseOnBeforeCompile);
    assert.equal(material.customProgramCacheKey, baseCacheKey);
});

test('Toon Line normal capture preserves shader graph alpha coverage', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    const baseOnBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <alphatest_fragment>',
            'diffuseColor.a = clamp( texture2D( mouthTexture, vUv ).a, 0.0, 1.0 );\n#include <alphatest_fragment>'
        );
    };
    const baseCacheKey = () => 'shader-graph-mouth';
    const material = {
        uuid: 'mouth-normal-material',
        transparent: true,
        opacity: 1,
        alphaTest: 0,
        depthWrite: false,
        blending: 1,
        toneMapped: true,
        onBeforeCompile: baseOnBeforeCompile,
        customProgramCacheKey: baseCacheKey
    };
    engine.scene = {
        traverse(callback) {
            callback({ isMesh: true, visible: true, material });
        }
    };

    const records = engine._preparePostProcessAlphaNormalOverrides({
        useTransparentAlphaMask: true,
        transparentAlphaThreshold: 0.5
    });
    assert.equal(records.length, 1);
    assert.equal(material.transparent, false);
    assert.equal(material.depthWrite, true);
    assert.equal(material.toneMapped, false);
    assert.match(material.customProgramCacheKey(), /post_alpha_normal_0\.500000/);

    const shader = {
        fragmentShader: [
            '#include <normal_fragment_begin>',
            '#include <alphatest_fragment>',
            '#include <opaque_fragment>',
            '#include <dithering_fragment>'
        ].join('\n')
    };
    material.onBeforeCompile(shader, {});
    assert.match(shader.fragmentShader, /texture2D\( mouthTexture, vUv \)\.a/);
    assert.match(shader.fragmentShader, /if \(diffuseColor\.a <= 0\.500000\) discard/);
    assert.match(shader.fragmentShader, /gl_FragColor = vec4\( normalize\( normal \) \* 0\.5 \+ 0\.5, 1\.0 \);/);

    engine._restorePostProcessAlphaNormalOverrides(records);
    assert.equal(material.transparent, true);
    assert.equal(material.depthWrite, false);
    assert.equal(material.blending, 1);
    assert.equal(material.toneMapped, true);
    assert.equal(material.onBeforeCompile, baseOnBeforeCompile);
    assert.equal(material.customProgramCacheKey, baseCacheKey);
});

test('Toon Line requests transparency-aware normal and depth captures', async () => {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/postprocess/effects/toonLineEffect.js'), 'utf8');

    assert.match(source, /_renderPostProcessNormalTexture\(sceneCaptureOptions\)/);
    assert.match(source, /_renderPostProcessAODepthTexture\(\{\s*\.\.\.selectedCaptureOptions,\s*depthSlot:\s*'toon-line-selected'/);
    assert.match(source, /useTransparentAlphaMask:\s*true/);
    assert.match(source, /transparentAlphaThreshold:\s*0\.5/);
    assert.match(source, /depthSlot:\s*'toon-line-scene'/);
});

test('widget script owner exposes the widget Inspector variable API', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    const widget = {
        id: 'button_1',
        name: 'Button 1',
        type: 'button',
        logicName: 'button_one',
        vars: [{ name: 'newVar', type: 'Float', value: 69 }]
    };
    engine.logic = { gui: {
        getWidgetVariable(target, variableName, fallback) {
            const variable = target.vars.find((entry) => entry.name === variableName);
            return variable ? variable.value : fallback;
        },
        setWidgetVariable(target, variableName, value) {
            const variable = target.vars.find((entry) => entry.name === variableName);
            if (!variable) return false;
            variable.value = variable.type === 'Float' ? Number(value) : value;
            return true;
        },
        hasWidgetVariable(target, variableName) {
            return target.vars.some((entry) => entry.name === variableName);
        },
        getWidgetVariableNames(target) {
            return target.vars.map((entry) => entry.name);
        }
    } };

    const host = engine._createWidgetLogicHost('hud', widget);
    assert.equal(host.id, 'button_1');
    assert.equal(host.name, 'Button 1');
    assert.equal(host.type, 'button');
    assert.equal(host.logicName, 'button_one');
    assert.equal(host.interfaceId, 'hud');
    assert.equal(host._logicHostType, 'GUIWidgetLogicHost');
    assert.equal(host._debugName, '[GUI Widget] Button 1');
    assert.equal(host.vars, widget.vars);
    assert.equal(host.getVariable('newVar'), 69);
    assert.equal(host['newVar'], 69);
    assert.equal(host.getVariable('missing', 'fallback'), 'fallback');
    assert.equal(host.hasVariable('newVar'), true);
    assert.deepEqual(host.getVariableNames(), ['newVar']);
    assert.equal(host.setVariable('newVar', 42), true);
    assert.equal(widget.vars[0].value, 42);
    host['newVar'] += 8;
    assert.equal(widget.vars[0].value, 50);

    const replacementVariables = [{ name: 'action', type: 'String', value: 'jump' }];
    widget.name = ' Primary Button ';
    widget.type = 'dropdown';
    widget.vars = replacementVariables;
    engine._refreshWidgetLogicHost(host, 'hud', widget);
    assert.equal(host.name, ' Primary Button ');
    assert.equal(host.type, 'dropdown');
    assert.equal(host._debugName, '[GUI Widget] Primary Button');
    assert.equal(host['newVar'], undefined);
    assert.equal(host.vars, replacementVariables);
    assert.equal(host.getVariable('action'), 'jump');
    host['action'] = 'idle';
    assert.equal(replacementVariables[0].value, 'idle');
});

test('Engine exposes the official logic API to Python and JavaScript scripts', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const player = {
        name: 'Player',
        runtimeInvisible: false,
        setVisibility(visible) {
            this.runtimeInvisible = !visible;
        }
    };
    let javascriptCallCount = 0;
    const engine = Object.create(Engine.prototype);
    engine.logic = {
        getObject: (name) => (name === 'Player' ? player : null),
        markJavaScriptCall() {
            javascriptCallCount += 1;
        }
    };
    engine.input = {};
    engine.time = { deltaTime: 1 / 60 };
    engine._getRuntimeGlobalScope = () => ({});

    const pythonScript = { path: 'scripts/Player.py', state: {} };
    const pythonModule = engine.runCompiledPythonSource(
        player,
        pythonScript,
        '"use strict"; return { start() { self.setVisibility(false); } };'
    );
    pythonModule.start();
    assert.equal(player.runtimeInvisible, true);

    engine._createScriptScopeHelpers = (scriptOwner) => ({ self: scriptOwner });
    const javascriptScript = { path: 'scripts/Player.js', state: {} };
    const javascriptModule = engine.runScriptSource(
        player,
        javascriptScript,
        'function start() { logic.markJavaScriptCall(); }'
    );
    javascriptModule.start();
    assert.equal(javascriptCallCount, 1);
    assert.equal(Object.hasOwn(engine, 'EDGE'), false);
    assert.equal(Object.hasOwn(engine, 'edge'), false);
});

test('Engine shares the Transcrypt runtime before executing compiled Python modules', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    let registeredRuntime = null;
    engine.logic = {
        _registerPythonRuntime(runtime) {
            if (!registeredRuntime) registeredRuntime = runtime;
            return registeredRuntime;
        }
    };
    engine.input = {};
    engine.time = { deltaTime: 1 / 60 };
    engine._createScriptScopeHelpers = () => ({});
    engine._getRuntimeGlobalScope = () => ({});

    const source = `
const __edgePythonModules = Object.create(null);
__edgePythonModules["copy.js"] = (() => ({ copy: (value) => value }))();
__edgePythonModules["org.transcrypt.__runtime__.js"] = (() => {
    const { copy } = __edgePythonModules["copy.js"];
    const dict = function firstRuntimeDict(value) { return value; };
    return { dict, copy };
})();
__edgePythonModules["game.js"] = (() => {
    const { dict } = __edgePythonModules["org.transcrypt.__runtime__.js"];
    return { dict };
})();
return __edgePythonModules["game.js"];
`;
    const firstModule = engine.runCompiledPythonSource({}, { path: 'scripts/first.py', state: {} }, source);
    const secondModule = engine.runCompiledPythonSource({}, { path: 'scripts/second.py', state: {} }, source);

    assert.equal(firstModule.dict, registeredRuntime.dict);
    assert.equal(secondModule.dict, registeredRuntime.dict);
    assert.equal(firstModule.dict, secondModule.dict);
});

test('Engine accepts JavaScript and Python assets as global scripts', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);

    const descriptors = engine._getConfiguredGlobalScriptDescriptors({
        globalScripts: [
            'scripts/bootstrap.js',
            { path: 'scripts/gameplay.py', enabled: true },
            { path: 'scripts/disabled.py', enabled: false },
            'logics/not-a-global-script.logic'
        ]
    });

    assert.deepEqual(descriptors, [
        { path: 'scripts/bootstrap.js', enabled: true },
        { path: 'scripts/gameplay.py', enabled: true },
        { path: 'scripts/disabled.py', enabled: false }
    ]);
});

test('Engine prepares and starts compiled Python global scripts', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    const requestedPaths = [];
    const originalFetch = globalThis.fetch;
    engine.isPlaying = true;
    engine.projectRoot = 'C:/Project';
    engine.globalScriptHost = null;
    engine.globalScriptRuntimes = [];
    engine._globalScriptPaths = [];
    engine.projectScriptCache = new Map();
    engine.pendingProjectScriptLoads = new Map();
    engine.pythonAssetManifestCache = null;
    engine.pythonAssetManifestPath = '';
    engine.logic = {};
    engine.input = {};
    engine.time = { deltaTime: 1 / 60, elapsedTime: 0 };
    engine._createScriptScopeHelpers = (scriptOwner) => ({ self: scriptOwner });
    engine._getRuntimeGlobalScope = () => ({});
    engine.absolutizePath = (assetPath) => {
        const normalized = String(assetPath || '').replace(/\\/g, '/').replace(/^\/+/, '');
        return `C:/Project/${normalized}`;
    };
    globalThis.fetch = async (url) => {
        const requestedPath = decodeURIComponent(String(url).split('path=')[1] || '');
        requestedPaths.push(requestedPath);
        if (requestedPath.endsWith('/.edge/python-assets.json')) {
            return {
                ok: true,
                status: 200,
                json: async () => ({
                    version: 1,
                    assets: {
                        'python-global-script': {
                            id: 'python-global-script',
                            sourcePath: 'scripts/global.py',
                            outputPath: '.edge/python/python-global-script.js',
                            status: 'compiled',
                            error: ''
                        }
                    }
                })
            };
        }
        if (requestedPath.endsWith('/.edge/python/python-global-script.js')) {
            return {
                ok: true,
                status: 200,
                text: async () => 'return { start() { self.pythonStarted = true; } };'
            };
        }
        throw new Error(`Unexpected script read: ${requestedPath}`);
    };

    try {
        const runtimes = await engine._prepareGlobalScriptsForPlay(true, {
            globalScripts: [{ path: 'scripts/global.py', enabled: true }]
        });

        assert.equal(runtimes.length, 1);
        assert.equal(runtimes[0].path, 'scripts/global.py');
        assert.equal(typeof runtimes[0].instance.start, 'function');
        assert.equal(engine._startGlobalScriptRuntimes(), true);
        assert.equal(engine.globalScriptHost.pythonStarted, true);
        assert.equal(runtimes[0]._started, true);
        assert.deepEqual(requestedPaths, [
            'C:/Project/.edge/python-assets.json',
            'C:/Project/.edge/python/python-global-script.js'
        ]);
    } finally {
        globalThis.fetch = originalFetch;
    }
});

test('Engine exposes script utility functions globally to compiled Python', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    engine.logic = {
        System: {
            sendMessage: () => ({}),
            receiveMessage: () => false
        },
        setLogicState: () => true,
        getLogicState: () => '',
        setGlobalLogicState: () => true,
        getGlobalLogicState: () => ''
    };
    engine.input = {};
    engine.time = { deltaTime: 1 / 60 };
    engine._getRuntimeGlobalScope = () => ({});

    const player = { triggerCount: 0 };
    const script = { path: 'scripts/Player.py', state: {} };
    const module = engine.runCompiledPythonSource(
        player,
        script,
        'return { update() { if (doOnce()) self.triggerCount += 1; } };'
    );

    module.update();
    module.update();
    assert.equal(player.triggerCount, 1);
});

test('doOnce fires once per continuous logical-frame pulse', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    engine._scriptFlowFrame = 10;
    const script = { path: 'scripts/Player.py', state: {} };

    assert.equal(engine._scriptDoOnce(script, 'hold'), true);
    assert.equal(engine._scriptDoOnce(script, 'hold'), false);

    engine._scriptFlowFrame = 11;
    assert.equal(engine._scriptDoOnce(script, 'hold'), false);

    engine._scriptFlowFrame = 12;
    engine._scriptFlowFrame = 13;
    assert.equal(engine._scriptDoOnce(script, 'hold'), true);
    assert.equal(engine._scriptDoOnce(script, 'hold'), false);
});

test('doOnce uses logical frames instead of elapsed time or frame duration', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    const script = { path: 'scripts/Player.py', state: {} };

    engine.time = { deltaTime: 1 / 1000, elapsedTime: 0 };
    engine._scriptFlowFrame = 20;
    assert.equal(engine._scriptDoOnce(script, 'stable'), true);

    engine.time = { deltaTime: 2.5, elapsedTime: 2.5 };
    engine._scriptFlowFrame = 21;
    assert.equal(engine._scriptDoOnce(script, 'stable'), false);

    engine._scriptFlowFrame = 23;
    assert.equal(engine._scriptDoOnce(script, 'stable'), true);
});

test('Engine gives each keyless doOnce callsite a stable unique random float', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    engine.logic = {
        System: {
            sendMessage: () => ({}),
            receiveMessage: () => false
        },
        setLogicState: () => true,
        getLogicState: () => '',
        setGlobalLogicState: () => true,
        getGlobalLogicState: () => ''
    };
    engine.time = { deltaTime: 1 / 60 };
    const script = { path: 'scripts/Player.py', state: {} };
    const helpers = engine._createScriptScopeHelpers({}, script);

    function firstCallsite() { return helpers.doOnce(); }
    function secondCallsite() { return helpers.doOnce(); }

    assert.equal(firstCallsite(), true);
    assert.equal(firstCallsite(), false);
    assert.equal(secondCallsite(), true);
    assert.equal(secondCallsite(), false);

    const autoKeys = Object.values(script.state.__EDGE_flow.doOnceAutoKeys);
    assert.equal(autoKeys.length, 2);
    assert.equal(typeof autoKeys[0], 'number');
    assert.equal(typeof autoKeys[1], 'number');
    assert.notEqual(autoKeys[0], autoKeys[1]);
});

test('compiled Python keyless doOnce skips the keyword-argument wrapper callsite', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    engine.logic = {
        System: {
            sendMessage: () => ({}),
            receiveMessage: () => false
        },
        setLogicState: () => true,
        getLogicState: () => '',
        setGlobalLogicState: () => true,
        getGlobalLogicState: () => ''
    };
    engine.input = {};
    engine.time = { deltaTime: 1 / 60 };
    engine._getRuntimeGlobalScope = () => ({});

    const player = { interfaceOpen: false, pulses: [] };
    const script = { path: 'scripts/Player.py', state: {} };
    const module = engine.runCompiledPythonSource(
        player,
        script,
        `return {
            update() {
                if (self.interfaceOpen) {
                    if (doOnce()) self.pulses.push('opened');
                } else {
                    if (doOnce()) self.pulses.push('closed');
                }
            }
        };`
    );

    engine._scriptFlowFrame = 10;
    module.update();
    engine._scriptFlowFrame = 11;
    module.update();
    player.interfaceOpen = true;
    engine._scriptFlowFrame = 12;
    module.update();
    engine._scriptFlowFrame = 13;
    module.update();
    player.interfaceOpen = false;
    engine._scriptFlowFrame = 14;
    module.update();

    assert.deepEqual(player.pulses, ['closed', 'opened', 'closed']);
    assert.equal(Object.keys(script.state.__EDGE_flow.doOnceAutoKeys).length, 2);

    const firstPythonStack = [
        'Error',
        '    at Object.doOnce (Engine.js:19842:23)',
        '    at Object.wrapped [as doOnce] (PythonKeywordArguments.js:142:20)',
        '    at Object.update (character_controller.py.js:2405:7)'
    ].join('\n');
    const secondPythonStack = [
        'Error',
        '    at Object.doOnce (Engine.js:19842:23)',
        '    at Object.wrapped [as doOnce] (PythonKeywordArguments.js:142:20)',
        '    at Object.update (character_controller.py.js:2412:7)'
    ].join('\n');
    const firstCallsite = engine._getScriptUtilityCallsite(firstPythonStack);
    const secondCallsite = engine._getScriptUtilityCallsite(secondPythonStack);
    assert.match(firstCallsite, /character_controller\.py\.js:2405/);
    assert.match(secondCallsite, /character_controller\.py\.js:2412/);
    assert.notEqual(firstCallsite, secondCallsite);
});

test('Engine avoids collecting a stack trace when doOnce has an explicit key', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    engine.logic = {
        System: {
            sendMessage: () => ({}),
            receiveMessage: () => false
        },
        setLogicState: () => true,
        getLogicState: () => '',
        setGlobalLogicState: () => true,
        getGlobalLogicState: () => ''
    };
    engine.time = { deltaTime: 1 / 60 };
    let receivedCallsite = null;
    engine._scriptDoOnce = (_script, _key, _options, callsite) => {
        receivedCallsite = callsite;
        return true;
    };

    const helpers = engine._createScriptScopeHelpers({}, { state: {} });
    assert.equal(helpers.doOnce('button-hover'), true);
    assert.equal(receivedCallsite, '');

    assert.equal(helpers.doOnce(), true);
    assert.match(receivedCallsite, /Error/);
});

test('wait stays true after its delay in continuous script events', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    let now = 1000;
    engine._getScriptWaitTimeMs = () => now;
    const script = {
        state: {},
        _activeExecutionContext: { continuous: true }
    };

    assert.equal(engine._scriptWait(script, 200, 'gate'), false);
    now = 1199;
    assert.equal(engine._scriptWait(script, 200, 'gate'), false);
    now = 1200;
    assert.equal(engine._scriptWait(script, 200, 'gate'), true);
    now = 1400;
    assert.equal(engine._scriptWait(script, 200, 'gate'), true);
});

test('wait repeat pulses immediately, then at intervals, and reset rearms it', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    let now = 1000;
    engine._getScriptWaitTimeMs = () => now;
    const script = { state: {}, _activeExecutionContext: { continuous: true } };
    const options = { repeat: true };

    assert.equal(engine._scriptWait(script, 200, 'spawn', options), true);
    now = 1199;
    assert.equal(engine._scriptWait(script, 200, 'spawn', options), false);
    now = 1200;
    assert.equal(engine._scriptWait(script, 200, 'spawn', options), true);
    now = 1201;
    assert.equal(engine._scriptWait(script, 200, 'spawn', options), false);
    engine._scriptResetWait(script, 'spawn');
    assert.equal(engine._scriptWait(script, 200, 'spawn', options), true);
    now = 1401;
    assert.equal(engine._scriptWait(script, 200, 'spawn', options), true);
});

test('wait repeat uses a cooldown between separate click events without scheduling a restart', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    let now = 1000;
    engine._getScriptWaitTimeMs = () => now;
    const script = { state: {}, _activeExecutionContext: { continuous: false, gameObject: {} } };
    const options = { repeat: true };
    const originalSetTimeout = globalThis.setTimeout;
    let scheduled = 0;
    globalThis.setTimeout = () => { scheduled++; return 1; };
    try {
        assert.equal(engine._scriptWait(script, 200, 'shot', options), true);
        now = 1300; // The script was not called while the button was released.
        assert.equal(engine._scriptWait(script, 200, 'shot', options), true);
        now = 1350;
        assert.equal(engine._scriptWait(script, 200, 'shot', options), false);
        now = 1550;
        assert.equal(engine._scriptWait(script, 200, 'shot', options), true);
        assert.equal(scheduled, 0);
    } finally {
        globalThis.setTimeout = originalSetTimeout;
    }
});

test('wait resumes a one-shot script event exactly once after its delay', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    const owner = { name: 'Player' };
    const pulses = [];
    const scheduledCallbacks = [];
    const originalSetTimeout = globalThis.setTimeout;
    engine.isPlaying = true;
    engine.logic = { _activeScriptOwner: null };
    engine._getScriptWaitTimeMs = () => 1000;
    const script = {
        path: 'scripts/Player.py',
        state: {},
        instance: {
            start() {
                pulses.push(engine._scriptWait(script, 200, 'intro'));
            }
        }
    };

    globalThis.setTimeout = (callback, delay) => {
        scheduledCallbacks.push({ callback, delay });
        return 42;
    };
    try {
        engine.executeScript(owner, script, 'start');
        assert.deepEqual(pulses, [false]);
        assert.equal(scheduledCallbacks.length, 1);
        assert.equal(scheduledCallbacks[0].delay, 200);

        scheduledCallbacks[0].callback();
        assert.deepEqual(pulses, [false, true]);
        assert.equal(script.state.__EDGE_flow.waits.intro, undefined);
    } finally {
        globalThis.setTimeout = originalSetTimeout;
    }
});

test('wait inside a helper resumes only that helper, not its outer click function', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    const owner = { name: 'Add Button' };
    const scheduledCallbacks = [];
    const focusPulses = [];
    const originalSetTimeout = globalThis.setTimeout;
    let actionCount = 0;
    engine.isPlaying = true;
    engine.logic = {
        _activeScriptOwner: null,
        System: {}
    };
    engine._getScriptWaitTimeMs = () => 1000;
    const script = {
        path: 'scripts/main.py',
        state: {},
        instance: null
    };
    const helpers = engine._createScriptScopeHelpers(owner, script);
    script.instance = {
        cameraFocus() {
            focusPulses.push(helpers.wait(40, 'camera-focus'));
        },
        addActionStage() {
            script.instance.cameraFocus();
            actionCount += 1;
        }
    };

    globalThis.setTimeout = (callback, delay) => {
        scheduledCallbacks.push({ callback, delay });
        return 84;
    };
    try {
        script._activeExecutionContext = {
            gameObject: owner,
            methodName: 'onGUIClick',
            resolvedMethodName: 'addActionStage',
            extraContext: {},
            continuous: false
        };
        script.instance.addActionStage();
        delete script._activeExecutionContext;
        assert.equal(actionCount, 1);
        assert.deepEqual(focusPulses, [false]);
        assert.equal(scheduledCallbacks.length, 1);
        assert.equal(scheduledCallbacks[0].delay, 40);

        scheduledCallbacks[0].callback();
        assert.equal(actionCount, 1);
        assert.deepEqual(focusPulses, [false, true]);
    } finally {
        globalThis.setTimeout = originalSetTimeout;
    }
});

test('JavaScript and Python stubs explain lifecycle-aware wait behavior', async () => {
    const javascriptStub = await fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.d.ts'), 'utf8');
    const pythonStub = await fs.readFile(path.join(REPO_ROOT, 'Documentation/types/edge.pyi'), 'utf8');

    assert.match(javascriptStub, /one-shot events without repeat, the function containing wait\(\) receives one delayed pulse/);
    assert.match(javascriptStub, /true on every later call/);
    assert.match(javascriptStub, /Repeat does not restart one-shot events/);
    assert.match(pythonStub, /Without repeat, a one-shot function restarts once.*update\/fixedUpdate stay True/i);
    assert.match(pythonStub, /cooldown between successful calls without restarting the event/);
});

test('Engine debug stats keep long collection values and wrap them', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    const longDescription = 'A'.repeat(220);
    const value = engine._formatLogicVariableValueForDebugStats('Array', [
        { id: 1, itemId: 'apple', name: 'Apple', description: longDescription }
    ]);
    const wrapped = engine._wrapDebugStatsText(value, 80);

    assert.equal(value.includes('...'), false);
    assert.equal(value.includes(longDescription), true);
    assert.ok(wrapped.includes('\n'));
});

test('Engine debug stats serialize plain object variables with name fields', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    const item = { id: 1, name: 'Apple', icon: 'textures/itemIcons/apple.png' };

    assert.equal(engine._formatLogicVariableValueForDebugStats('Object', item), JSON.stringify(item));
});

test('Engine play reset clears stale logic wait timers and script instances', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    const script = {
        path: 'logics/player.logic',
        enabled: true,
        instance: { _json: { states: [] } },
        _activeExecutionContext: { methodName: 'update' },
        _started: true,
        _loading: true,
        state: { activeStateId: 'runtime-state' },
        _pendingLogicMessages: [{ name: 'stale' }],
        _loadedModules: new Set(['moduleA']),
        _callBridge: () => {}
    };
    const childScript = {
        path: 'logics/child.logic',
        enabled: true,
        instance: { _json: { states: [] } },
        _started: true,
        state: { activeStateId: 'child-state' }
    };
    const child = {
        name: 'Child',
        scripts: [childScript],
        _logicStates: new Map([[{}, 'state']]),
        _EDGE_timers: new Map([['wait-node', { acc: 500, hasTriggered: true }]]),
        _EDGE_node_data: new Map([['wait-node', { output: true }]])
    };
    const root = {
        name: 'Player',
        scripts: [script],
        children: [child],
        _logicStates: new Map([[{}, 'state']]),
        _EDGE_timers: new Map([['wait-node', { acc: 500, hasTriggered: true }]]),
        _EDGE_node_data: new Map([['wait-node', { output: true }]])
    };
    engine.getAllGameObjects = () => [root, child];

    engine._resetSceneLogicRuntimeStateForPlay();

    assert.equal(root._EDGE_timers.size, 0);
    assert.equal(root._logicStates.size, 0);
    assert.equal(root._EDGE_node_data.size, 0);
    assert.equal(child._EDGE_timers.size, 0);
    assert.equal(script.instance, null);
    assert.equal(script._activeExecutionContext, undefined);
    assert.equal(script._started, false);
    assert.equal(script._loading, false);
    assert.deepEqual(script.state, {});
    assert.equal(script._pendingLogicMessages.length, 0);
    assert.equal(script._loadedModules.size, 0);
    assert.equal(script._callBridge, null);
    assert.equal(childScript.instance, null);
    assert.equal(childScript._started, false);
});

test('Engine target seed normalization preserves explicit bone references', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    engine.getGameObjectByUUID = () => null;
    engine.getGameObjectByName = () => null;
    const owner = { name: 'Character', mesh: {} };
    const bone = {
        name: 'spine',
        isBone: true,
        isObject3D: true,
        userData: { gameObject: owner },
        children: []
    };

    const seeds = engine._normalizeGameObjectTargetSeeds(bone);

    assert.deepEqual(seeds, [bone]);
});

test('Engine target capabilities treat bones as transform targets, not mesh targets', async () => {
    const { Engine } = await loadEngineForDebugTest();
    const engine = Object.create(Engine.prototype);
    const bone = {
        name: 'spine',
        isBone: true,
        isObject3D: true,
        mesh: {},
        updateMatrixWorld() {},
        getWorldPosition() {}
    };

    assert.equal(engine._gameObjectMatchesCapability(bone, 'transform'), true);
    assert.equal(engine._gameObjectMatchesCapability(bone, 'object3d'), true);
    assert.equal(engine._gameObjectMatchesCapability(bone, 'mesh'), false);
});
