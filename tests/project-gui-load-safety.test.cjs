const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

function createGUIAsset() {
    return {
        metadata: {
            type: 'EDGEProjectGUI',
            version: 1,
            viewportWidth: 1280,
            viewportHeight: 720,
            viewportScaleMode: 'constant-pixel-size',
            outliner: {
                collapsedInterfaces: [],
                collapsedWidgets: []
            },
            widgetTemplates: []
        },
        interfaces: [{
            id: 'interface-main',
            name: 'Main Interface',
            layer: 0,
            visible: true,
            interactive: true,
            widgets: [{
                id: 'widget-button',
                name: 'Button',
                type: 'button'
            }]
        }]
    };
}

test('Project GUI load failure never permits defaults to overwrite the existing file', async () => {
    const { ProjectGUIEditor } = await loadEsmModuleFromRepo('engine/editor/gui/GUIEditor.js');
    const originalFetch = globalThis.fetch;
    const originalWarn = console.warn;
    let mode = 'failed';
    let saveRequests = 0;

    console.warn = () => {};
    globalThis.fetch = async (_url, options = {}) => {
        if (options.method === 'POST') {
            saveRequests += 1;
            return { ok: true, status: 200 };
        }
        if (mode === 'failed') return { ok: false, status: 500 };
        if (mode === 'missing') return { ok: false, status: 404 };
        return {
            ok: true,
            status: 200,
            async json() {
                return createGUIAsset();
            }
        };
    };

    try {
        const editor = new ProjectGUIEditor();
        await editor.ensureLoaded('C:/project');

        assert.equal(editor.loadState, 'failed');
        assert.equal(editor.fileExists, false);
        assert.equal(editor.dirty, false);
        await assert.rejects(() => editor.save(), /previous contents could not be loaded/);
        assert.equal(saveRequests, 0);

        mode = 'loaded';
        await editor.ensureLoaded('C:/project');
        assert.equal(editor.loadState, 'loaded');
        assert.equal(editor.fileExists, true);
        assert.equal(editor.asset.interfaces[0].widgets[0].name, 'Button');

        mode = 'missing';
        await editor.ensureLoaded('C:/new-project');
        assert.equal(editor.loadState, 'missing');
        assert.equal(editor.dirty, true);
        await editor.save();
        assert.equal(saveRequests, 1);
        assert.equal(editor.loadState, 'loaded');
    } finally {
        globalThis.fetch = originalFetch;
        console.warn = originalWarn;
    }
});
