const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('Game Controller loading screen settings use a minimal bar and validate images', async () => {
    const { normalizeLoadingScreenSettings } = await loadEsmModuleFromRepo('engine/shared/LoadingScreenSettings.js');
    const defaults = normalizeLoadingScreenSettings();
    assert.equal(defaults.barType, 'bar');
    assert.equal(defaults.backgroundColor, '#000000');
    assert.equal(defaults.barFillColor, '#ffffff');
    assert.equal(defaults.backgroundImage, '');
    assert.equal(normalizeLoadingScreenSettings({ backgroundImage: 'textures/loading.png' }).backgroundImage, 'textures/loading.png');
    assert.equal(normalizeLoadingScreenSettings({ backgroundImage: '../outside.png' }).backgroundImage, '');
    assert.equal(normalizeLoadingScreenSettings({ barType: 'none' }).barType, 'none');
});

test('editor and exported game launchers contain a persistent loading indicator', async () => {
    const root = path.resolve(__dirname, '..');
    const gameHtml = await fs.readFile(path.join(root, 'game.html'), 'utf8');
    const workflow = await fs.readFile(path.join(root, 'engine/editor/project/ProjectWorkflowBootstrapController.js'), 'utf8');
    assert.match(gameHtml, /id="EDGE-loading-track"/);
    assert.match(gameHtml, /runtimeLoadingScreen\.adoptElement\(loadingElement\)/);
    assert.match(gameHtml, /engine\.fromJSON\(sceneData, \{\s*onProgress:/);
    const editorModule = gameHtml.match(/<script type="module">([\s\S]*?)<\/script>/)?.[1];
    assert.ok(editorModule);
    new Function(`return async function editorGameScript() { ${editorModule.replace(/^\s*import\s+(?:\*|\{)[^;]*;\s*$/gm, '')} }`);

    const start = workflow.indexOf('    function buildWebIndexHtml(');
    const end = workflow.indexOf('    async function uiBuildForWeb()', start);
    assert.ok(start >= 0 && end > start);
    const buildHtml = new Function('serializeJsonForScript', 'escapeHtml',
        `${workflow.slice(start, end)}; return buildWebIndexHtml;`)(JSON.stringify, String);
    const html = buildHtml({ gameName: 'Demo', description: '', projectRoot: 'project',
        initialScene: 'scenes/mainScene.scene', generatedAt: 'test' });
    assert.match(html, /id="EDGE-loading-track"/);
    assert.match(html, /runtimeLoadingScreen\.adoptElement\(loadingElement\)/);
    assert.match(html, /engine\.fromJSON\(sceneData, \{\s*onProgress:/);
    const moduleScript = html.match(/<script type="module">([\s\S]*?)<\/script>/)?.[1];
    assert.ok(moduleScript);
    const withoutImports = moduleScript.replace(/^\s*import\s+(?:\*|\{)[^;]*;\s*$/gm, '');
    new Function(`return async function generatedGameScript() { ${withoutImports} }`);
});

test('Game Controller loading screen fields preserve settings and hide unused options', async () => {
    const html = await fs.readFile(path.resolve(__dirname, '../index.html'), 'utf8');
    const { readGameControllerLoadingScreen, applyGameControllerLoadingScreen } = await loadEsmModuleFromRepo(
        'engine/editor/project/GameControllerLoadingScreenUI.js'
    );
    const ids = [...html.matchAll(/id="(gc-loading-[^"]+)"/g)].map((match) => match[1]);
    const fields = new Map(ids.map((id) => [id, { value: '', hidden: false }]));
    const panel = { querySelector: (selector) => fields.get(selector.slice(1)) || null };
    applyGameControllerLoadingScreen(panel, { backgroundImage: 'textures/intro.png',
        backgroundFit: 'custom', backgroundWidth: 800, barType: 'percent', barX: 42 });
    const settings = readGameControllerLoadingScreen(panel);
    assert.equal(settings.backgroundImage, 'textures/intro.png');
    assert.equal(settings.backgroundWidth, 800);
    assert.equal(settings.barType, 'percent');
    assert.equal(settings.barX, 42);
    assert.equal(fields.get('gc-loading-custom-size').hidden, false);
    assert.equal(fields.get('gc-loading-track-fields').hidden, true);
    assert.equal(fields.get('gc-loading-text-fields').hidden, false);
});
