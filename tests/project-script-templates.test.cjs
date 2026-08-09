const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

const REPO_ROOT = path.resolve(__dirname, '..');

test('Python template catalog exposes the state machine example', async () => {
    const { getScriptTemplate, getScriptTemplates } = await loadEsmModuleFromRepo(
        'engine/editor/templates/ScriptTemplateCatalog.js'
    );
    const template = getScriptTemplate('python', 'state-machine');

    assert.equal(getScriptTemplates('python').length, 1);
    assert.equal(template.filename, 'state_machine.py');
    assert.equal(template.sourcePath, 'engine/editor/templates/python/state_machine.py');

    const source = await fs.readFile(path.join(REPO_ROOT, template.sourcePath), 'utf8');
    assert.match(source, /def state_START\(\):/);
    assert.match(source, /state\.start\("START"\)/);
    assert.match(source, /state\.run\(\)/);
});

test('Help menu exposes Templates and Python below Documentation', async () => {
    const html = await fs.readFile(path.join(REPO_ROOT, 'index.html'), 'utf8');
    const documentationIndex = html.indexOf('uiOpenDocumentation');
    const templatesIndex = html.indexOf('>Templates<', documentationIndex);
    const pythonIndex = html.indexOf('>Python<', templatesIndex);

    assert.ok(documentationIndex >= 0);
    assert.ok(templatesIndex > documentationIndex);
    assert.ok(pythonIndex > templatesIndex);
    assert.match(html, /id="help-python-templates-menu"/);
});

test('Python Help template creates and opens a compiled project script', async () => {
    const { createProjectAssetCreationController } = await loadEsmModuleFromRepo(
        'engine/editor/project/ProjectAssetCreationController.js'
    );
    const templateSource = 'from edge import state\n\ndef update():\n    state.run()\n';
    const requests = [];
    const openedPanels = [];
    const openedScripts = [];
    const loadedDirectories = [];
    const toasts = [];
    const windowRef = {
        fetch: async (url, options = {}) => {
            requests.push({ url, options });
            if (String(url).startsWith('/fs/read?path=engine%2Feditor%2Ftemplates')) {
                return { ok: true, status: 200, text: async () => templateSource };
            }
            if (String(url).startsWith('/fs/read?path=C%3A%2FProject%2Fscripts')) {
                return { ok: false, status: 404 };
            }
            if (url === '/api/save') {
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({ compilation: { status: 'compiled' } })
                };
            }
            throw new Error(`Unexpected request: ${url}`);
        },
        layoutMgr: { openPanel: (panel) => openedPanels.push(panel) },
        uiScriptEditorLoad: (scriptPath) => openedScripts.push(scriptPath),
        alert: (message) => { throw new Error(message); }
    };

    const controller = createProjectAssetCreationController({
        windowRef,
        THREE: {},
        getProjectRoot: () => 'C:/Project',
        loadDirectory: (directory) => loadedDirectories.push(directory),
        showToast: (...args) => toasts.push(args)
    });

    assert.equal(await controller.uiCreateScriptTemplate('python', 'state-machine'), true);
    const saveRequest = requests.find((request) => request.url === '/api/save');
    const savePayload = JSON.parse(saveRequest.options.body);
    assert.equal(savePayload.path, 'C:/Project/scripts/state_machine.py');
    assert.equal(savePayload.content, templateSource);
    assert.deepEqual(openedPanels, ['scripteditor']);
    assert.deepEqual(openedScripts, ['C:/Project/scripts/state_machine.py']);
    assert.deepEqual(loadedDirectories, ['C:/Project/scripts']);
    assert.match(toasts[0][0], /Template created: state_machine\.py/);
});
