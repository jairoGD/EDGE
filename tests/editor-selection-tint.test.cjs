const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { runInNewContext } = require('node:vm');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('viewport selection mask tracks selected meshes and clears between editor and game renders', async () => {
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
    tint.setSelection(scene, new Set([selectedOwner]));
    assert.ok(tint.contains(scene, selected));
    assert.ok(!tint.contains(scene, unselected));
    assert.ok(!tint.contains(scene, node(helper)));
    assert.ok(!tint.contains(overrideScene, selected));
    scene.overrideMaterial = {};
    assert.ok(!tint.contains(scene, selected));
    scene.overrideMaterial = null;

    // A replacement mesh inherits selection from the same GameObject.
    const replacement = node(scene);
    selectedOwner.mesh = replacement;
    replacement.userData.gameObject = selectedOwner;
    tint.setSelection(scene, new Set([selectedOwner]));
    assert.ok(!tint.contains(scene, selected));
    assert.ok(tint.contains(scene, replacement));
    tint.setSelection(null);
    assert.ok(!tint.contains(scene, replacement));
});

test('primitive fallback preserves its unlit material color', async () => {
    const engine = await fs.readFile(path.join(__dirname, '../engine/core/Engine.js'), 'utf8');
    const bindFallbackShader = engine.match(/defaultMat\.onBeforeCompile = ([\s\S]+?\n        \});/)[1];
    const context = { globalUniforms: { uIsLit: { value: false } } };
    const compileFallback = new Function(`return ${bindFallbackShader}`).call(context);
    const shader = {
        uniforms: {},
        fragmentShader: 'void main() {\n#include <tonemapping_fragment>\n#include <dithering_fragment>\n}'
    };
    compileFallback(shader);
    assert.match(shader.fragmentShader, /if \(!uIsLit\) \{\s*gl_FragColor = diffuseColor;/);
    assert.doesNotMatch(shader.fragmentShader, /edgeSelectionTint|EDGE_SELECTION_TINT/);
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
