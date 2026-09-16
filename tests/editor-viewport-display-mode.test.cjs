const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.join(__dirname, '..');

test('Display menu exposes its checkboxes and the three viewport display modes', async () => {
    const html = await fs.readFile(path.join(REPO_ROOT, 'index.html'), 'utf8');
    const collidersIndex = html.indexOf('id="chk-show-colliders"');
    const displayModeIndex = html.indexOf('id="sel-viewport-display-mode"');
    const debugInfoIndex = html.indexOf('id="chk-show-engine-stats"');

    assert.ok(collidersIndex >= 0);
    assert.ok(displayModeIndex > collidersIndex);
    assert.ok(debugInfoIndex > displayModeIndex);
    assert.match(html, /<option value="shaded" selected>Shaded<\/option>/);
    assert.match(html, /<option value="solid">Solid<\/option>/);
    assert.match(html, /<option value="wireframe">Wireframe<\/option>/);
    assert.equal((html.match(/class="menu-check-input"/g) || []).length, 3);
    assert.doesNotMatch(html, /class="menu-toggle-input"/);
});

test('Display controller normalizes the selected viewport mode through the engine', async () => {
    const { createDebugDisplayController } = await loadEsmModuleFromRepo('engine/editor/ui/DebugDisplayController.js');
    const select = { value: 'shaded' };
    const engine = {
        isPlaying: false,
        setEditorViewportDisplayMode(mode) {
            return mode === 'solid' ? 'solid' : 'shaded';
        }
    };
    const documentRef = {
        documentElement: { classList: { toggle() {} } },
        getElementById(id) {
            if (id === 'sel-viewport-display-mode') return select;
            return null;
        },
        querySelector() { return null; }
    };
    const windowRef = { engineRef: engine };
    const controller = createDebugDisplayController({ windowRef, documentRef });

    assert.equal(controller.setViewportDisplayMode('solid'), 'solid');
    assert.equal(select.value, 'solid');
    assert.equal(windowRef.setViewportDisplayMode, controller.setViewportDisplayMode);
    assert.equal(controller.setViewportDisplayMode('invalid'), 'shaded');
    assert.equal(select.value, 'shaded');
});

test('Engine viewport display overrides are editor-only, procedural, and restored after rendering', async () => {
    const source = await fs.readFile(path.join(REPO_ROOT, 'engine/core/Engine.js'), 'utf8');

    assert.match(source, /editorViewportDisplayMode = 'shaded'/);
    assert.match(source, /new THREE\.MeshMatcapMaterial\(/);
    assert.match(source, /new THREE\.DataTexture\(/);
    assert.match(source, /new THREE\.MeshBasicMaterial\(\{[\s\S]*?wireframe: true/);
    assert.match(source, /if \(!this\.isEditorMode \|\| this\.isPlaying \|\| mode === 'shaded'\) return \[\]/);
    assert.match(source, /const editorViewportDisplayOverrides = this\._prepareEditorViewportDisplayOverrides\(\);[\s\S]*?try \{[\s\S]*?this\._renderMainScene\(\);[\s\S]*?finally \{[\s\S]*?this\._restoreEditorViewportDisplayOverrides\(editorViewportDisplayOverrides\)/);
    assert.match(source, /node\.isPoints \|\| node\.isSprite/);
});
