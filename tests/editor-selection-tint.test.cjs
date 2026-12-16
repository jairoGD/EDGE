const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { runInNewContext } = require('node:vm');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('viewport selection tint is per draw and is cleared between editor and game renders', async () => {
    const { createWebGLSelectionTint } = await loadEsmModuleFromRepo('engine/renderers/webgl/WebGLSelectionTint.js');
    const tint = createWebGLSelectionTint();
    const node = (parent = null) => ({ parent, userData: {}, layers: { isEnabled: (layer) => layer === 0 } });
    const scene = node();
    const group = node(scene);
    const selectedOwner = { mesh: group };
    group.userData.gameObject = selectedOwner;
    const selected = node(group);
    const helper = node(group);
    helper.userData.isHelper = true;
    const unselected = node(scene);
    const overrideScene = node();
    const color = [0.1, 0.2, 0.9, 0.16];
    const off = [0, 0, 0, 0];
    const actual = [];
    const sharedProgram = { map: { edgeSelectionTint: { setValue(_gl, value) { actual.push(value); } } } };
    const draw = (object, renderScene = scene) => tint.upload({}, sharedProgram, renderScene, object);

    tint.setSelection(scene, new Set([selectedOwner]), color);
    draw(selected);
    draw(unselected);
    draw(node(helper));
    draw(selected, overrideScene);
    scene.overrideMaterial = {};
    draw(selected);
    scene.overrideMaterial = null;
    assert.deepEqual(actual.splice(0), [color, off, off, off, off]);

    // A replacement mesh inherits selection from the same GameObject.
    const replacement = node(scene);
    selectedOwner.mesh = replacement;
    replacement.userData.gameObject = selectedOwner;
    tint.setSelection(scene, new Set([selectedOwner]), color);
    draw(selected);
    draw(replacement);
    tint.setSelection(null);
    draw(replacement);
    assert.deepEqual(actual, [off, color, off]);
});

test('selection tint only changes color in compatible material shaders', async () => {
    const { addSelectionTintToShader } = await loadEsmModuleFromRepo('engine/renderers/webgl/WebGLSelectionTint.js');
    const original = 'void main() {\n#include <tonemapping_fragment>\n}';
    const shader = { fragmentShader: original };
    addSelectionTintToShader(shader);
    assert.match(shader.fragmentShader, /uniform vec4 edgeSelectionTint;\s*void main/);
    assert.match(shader.fragmentShader, /#include <tonemapping_fragment>[\s\S]*float brightness = smoothstep\( 0\.20, 0\.44, luminance \)/);
    assert.match(shader.fragmentShader, /gl_FragColor\.rgb = mix\( surface, mix\( lightTint, darkTint, brightness \), strength \)/);
    for (const parameters of [{ isRawShaderMaterial: true }, { glslVersion: '300 es' }]) {
        const unsupported = { ...parameters, fragmentShader: original };
        addSelectionTintToShader(unsupported);
        assert.equal(unsupported.fragmentShader, original);
    }
    const depthShader = { fragmentShader: 'void main() {}' };
    addSelectionTintToShader(depthShader);
    assert.equal(depthShader.fragmentShader, 'void main() {}');

    const trail = { fragmentShader: 'void main() {\n gl_FragColor = color;\n // EDGE_SELECTION_TINT\n}' };
    addSelectionTintToShader(trail);
    assert.match(trail.fragmentShader, /gl_FragColor = color;[\s\S]*gl_FragColor\.rgb = mix/);
});

test('primitive fallback applies the selection tint after its unlit color override', async () => {
    const { addSelectionTintToShader } = await loadEsmModuleFromRepo('engine/renderers/webgl/WebGLSelectionTint.js');
    const engine = await fs.readFile(path.join(__dirname, '../engine/core/Engine.js'), 'utf8');
    const bindFallbackShader = engine.match(/defaultMat\.onBeforeCompile = ([\s\S]+?\n        \});/)[1];
    const context = { globalUniforms: { uIsLit: { value: false } } };
    const compileFallback = new Function(`return ${bindFallbackShader}`).call(context);
    const shader = {
        uniforms: {},
        fragmentShader: 'void main() {\n#include <tonemapping_fragment>\n#include <dithering_fragment>\n}'
    };
    compileFallback(shader);
    addSelectionTintToShader(shader);
    assert.match(shader.fragmentShader, /gl_FragColor = diffuseColor;[\s\S]*gl_FragColor\.rgb = mix/);
    assert.match(shader.fragmentShader, /linearToOutputTexel\( vec4\( edgeSelectionTint\.rgb, 1\.0 \) \)\.rgb/);
    assert.equal(shader.uniforms.uIsLit, context.globalUniforms.uIsLit);
});

test('Interface saves and restores a selection tint that is independent of the active toggle color', async () => {
    const { getEditorThemeFields, resolveEditorThemeState, setEditorThemeColor } = await loadEsmModuleFromRepo(
        'engine/editor/theme/ThemeController.js'
    );
    const field = 'editor-selection-tint';
    assert.deepEqual(getEditorThemeFields().find((entry) => entry.key === field), { key: field, label: 'Selection Tint' });

    const preferences = { themePreset: 'gui', themeOverrides: { 'editor-toggle-active': '#e8e8e8' } };
    const state = resolveEditorThemeState(preferences);
    assert.equal(state.colors[field], state.presetColors['editor-toggle-active']);
    assert.equal(state.colors['editor-toggle-active'], '#e8e8e8');

    const values = new Map();
    const root = { style: { setProperty: (key, value) => values.set(key, value) }, setAttribute() {} };
    const body = { dataset: {}, style: root.style };
    const applied = [];
    let saved;
    const previousWindow = global.window;
    global.window = { engineRef: { setEditorSelectionTintColor: (color) => applied.push(color) } };
    try {
        assert.equal(setEditorThemeColor(preferences, field, '#fb0', {
            root, body, savePreferences: (updated) => { saved = JSON.stringify(updated); }
        }), true);
    } finally {
        global.window = previousWindow;
    }
    assert.deepEqual(applied, ['#ffbb00']);
    assert.equal(resolveEditorThemeState(JSON.parse(saved)).colors[field], '#ffbb00');
    assert.equal(values.get('--editor-toggle-active'), '#e8e8e8');

    const preload = await fs.readFile(path.join(__dirname, '../engine/editor/theme/ThemePreload.js'), 'utf8');
    values.clear();
    runInNewContext(preload, {
        document: { documentElement: root, body },
        localStorage: { getItem: (key) => key === 'EDGE_editor_prefs' ? saved : null }
    });
    assert.equal(values.get('--editor-selection-tint'), '#ffbb00');
});
