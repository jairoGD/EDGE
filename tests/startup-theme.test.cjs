const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.join(__dirname, '..');

function createStyleTarget() {
    const values = new Map();
    return {
        values,
        target: {
            style: {
                setProperty(key, value) {
                    values.set(key, value);
                }
            },
            setAttribute() {}
        }
    };
}

test('Startup theme uses the editor default palette before the full editor loads', async () => {
    const [preloadSource, indexSource, themeModule] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/theme/ThemePreload.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'index.html'), 'utf8'),
        loadEsmModuleFromRepo('engine/editor/ui/EditorThemes.js')
    ]);

    const root = createStyleTarget();
    const body = createStyleTarget();
    body.target.dataset = {};

    vm.runInNewContext(preloadSource, {
        document: {
            documentElement: root.target,
            body: body.target,
            readyState: 'complete'
        },
        localStorage: {
            getItem() { return null; }
        }
    });

    const defaultColors = themeModule.EDITOR_THEME_PRESETS.gui.colors;
    for (const [key, expected] of Object.entries(defaultColors)) {
        assert.equal(root.values.get(`--${key}`), expected, `${key} must match the default editor theme`);
    }

    assert.equal(body.target.dataset.theme, 'gui');
    assert.doesNotMatch(indexSource, /body\[data-theme=["'](?:gui|classic)["']\]\s*\{/);
    assert.doesNotMatch(indexSource, /--editor-accent:\s*#ffbd63/i);
});

test('Editor themes expose configurable normal and selected keyframe colors', async () => {
    const [indexSource, themeModule] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'index.html'), 'utf8'),
        loadEsmModuleFromRepo('engine/editor/ui/EditorThemes.js')
    ]);
    const fieldKeys = new Set(themeModule.EDITOR_THEME_FIELDS.map((field) => field.key));

    assert.equal(fieldKeys.has('editor-keyframe'), true);
    assert.equal(fieldKeys.has('editor-keyframe-selected'), true);
    for (const preset of Object.values(themeModule.EDITOR_THEME_PRESETS)) {
        assert.equal(preset.colors['editor-keyframe'], '#bfbfbf');
        assert.equal(preset.colors['editor-keyframe-selected'], '#ffb84d');
    }
    assert.match(indexSource, /--editor-keyframe:\s*#bfbfbf;/i);
    assert.match(indexSource, /--editor-keyframe-selected:\s*#ffb84d;/i);
});

test('every theme exposes a contrasting Active Toggle color used by the Action Editor', async () => {
    const [preloadSource, panelSource, themeModule] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/theme/ThemePreload.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/animation/ActionEditorPanel.js'), 'utf8'),
        loadEsmModuleFromRepo('engine/editor/ui/EditorThemes.js')
    ]);
    assert.ok(themeModule.EDITOR_THEME_FIELDS.some((field) => field.key === 'editor-toggle-active'));
    for (const [presetId, preset] of Object.entries(themeModule.EDITOR_THEME_PRESETS)) {
        const root = createStyleTarget();
        vm.runInNewContext(preloadSource, {
            document: { documentElement: root.target, body: null, readyState: 'complete' },
            localStorage: { getItem(key) {
                return key === 'EDGE_editor_prefs' ? JSON.stringify({ themePreset: presetId }) : null;
            } }
        });
        assert.equal(root.values.get('--editor-toggle-active'), preset.colors['editor-toggle-active'], presetId);
        assert.equal(root.values.get('--editor-toggle-active-text'), '#f6f7fb', presetId);
    }
    assert.match(panelSource, /\.action-editor-offset-toggle\.is-active[^\n]*var\(--editor-toggle-active/);
    assert.match(panelSource, /\.action-editor-preview-toggle\.is-active[^\n]*var\(--editor-toggle-active/);
    assert.match(panelSource, /\.action-editor-root input\[type="checkbox"\][^\n]*var\(--editor-toggle-active/);
});

test('Startup panel keeps only the EDGE title and a full-width progress bar', async () => {
    const [indexSource, bridgeSource, orchestratorSource] = await Promise.all([
        fs.readFile(path.join(REPO_ROOT, 'index.html'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'editor-main.js'), 'utf8'),
        fs.readFile(path.join(REPO_ROOT, 'engine/editor/app/EditorOrchestratorController.js'), 'utf8')
    ]);

    assert.doesNotMatch(indexSource, /<p>\s*Easy Design Game Engine\s*<\/p>/i);
    assert.doesNotMatch(indexSource, /startup-loading-percent/);
    assert.match(indexSource, /#project-manager-header\s*\{[\s\S]*?display:\s*flex;[\s\S]*?align-items:\s*center;[\s\S]*?justify-content:\s*center;/);
    assert.match(indexSource, /#startup-loading-indicator\s*\{[\s\S]*?left:\s*24px;[\s\S]*?right:\s*24px;/);
    assert.match(indexSource, /#startup-loading-bar\s*\{[\s\S]*?width:\s*100%;/);
    assert.match(indexSource, /role="progressbar"[\s\S]*?aria-valuenow="0"/);
    assert.doesNotMatch(bridgeSource, /startup-loading-percent/);
    assert.doesNotMatch(orchestratorSource, /startup-loading-percent/);
    assert.match(bridgeSource, /setAttribute\('aria-valuenow', String\(current\)\)/);
    assert.match(orchestratorSource, /setAttribute\('aria-valuenow', String\(current\)\)/);
});
