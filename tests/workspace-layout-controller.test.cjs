const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('workspace layout is saved per project and restores docked panels only', async () => {
    const { createWorkspaceLayoutController } = await loadEsmModuleFromRepo('engine/editor/ui/WorkspaceLayoutController.js');
    const files = new Map();
    const applied = [];
    const restoredFilters = [];
    const manager = {
        current: null,
        serializeLayout() { return this.current; },
        applyLayout(layout) { applied.push(layout); }
    };
    const windowRef = {
        projectRoot: 'C:/Projects/First',
        actionEditorOnlyShowSelectedChannels: true,
        uiActionEditorSetSelectionFilter(enabled) { restoredFilters.push(enabled); },
        currentMode: 'translate',
        isDynamicTransformMode: true,
        setMode(mode) {
            this.isDynamicTransformMode = mode === 'dynamic';
            if (!this.isDynamicTransformMode) this.currentMode = mode;
        },
        fetch: async (url, options = {}) => {
            if (url === '/api/save') {
                const { path, content } = JSON.parse(options.body);
                files.set(path, content);
                return { ok: true };
            }
            const path = new URL(url, 'http://localhost').searchParams.get('path');
            return files.has(path)
                ? { ok: true, text: async () => files.get(path) }
                : { ok: false, status: 404 };
        }
    };
    const controller = createWorkspaceLayoutController({ windowRef, getLayoutManager: () => manager });

    manager.current = {
        docked: { type: 'tabs', activePanelType: 'action-editor', panels: [{ type: 'panel', panelType: 'action-editor' }] },
        floating: [{ type: 'inspector', x: 100, y: 200 }]
    };
    await controller.saveProjectLayout();
    windowRef.projectRoot = 'C:/Projects/Second';
    windowRef.actionEditorOnlyShowSelectedChannels = false;
    windowRef.setMode('rotate');
    manager.current = { docked: { type: 'panel', panelType: 'viewport' }, floating: [] };
    await controller.saveProjectLayout();

    const firstFile = JSON.parse(files.get('C:/Projects/First/.edge-editor/workspace-layout.json'));
    assert.deepEqual(firstFile.layout.floating, []);
    assert.equal(firstFile.layout.docked.activePanelType, 'action-editor');
    assert.equal(firstFile.activeTransformTool, 'dynamic');
    assert.equal(firstFile.actionEditorOnlyShowSelectedChannels, true);
    assert.equal(JSON.parse(files.get('C:/Projects/Second/.edge-editor/workspace-layout.json')).activeTransformTool, 'rotate');
    assert.equal(JSON.parse(files.get('C:/Projects/Second/.edge-editor/workspace-layout.json')).actionEditorOnlyShowSelectedChannels, false);
    assert.equal(files.size, 2);

    await controller.loadProjectLayout('C:/Projects/First');
    assert.equal(windowRef.isDynamicTransformMode, true);
    assert.equal(windowRef.actionEditorOnlyShowSelectedChannels, true);
    await controller.loadProjectLayout('C:/Projects/Second');
    assert.equal(windowRef.currentMode, 'rotate');
    assert.equal(windowRef.isDynamicTransformMode, false);
    assert.equal(windowRef.actionEditorOnlyShowSelectedChannels, false);
    assert.deepEqual(restoredFilters, [true, false]);
    assert.equal(applied[0].docked.activePanelType, 'action-editor');
    assert.equal(applied[1].docked.panelType, 'viewport');
    assert.deepEqual(applied.map((layout) => layout.floating), [[], []]);
});

test('workspace layout ignores floating windows even if present in a saved file', async () => {
    const { createWorkspaceLayoutController } = await loadEsmModuleFromRepo('engine/editor/ui/WorkspaceLayoutController.js');
    let restored = null;
    const windowRef = {
        projectRoot: 'C:/Projects/First',
        fetch: async () => ({
            ok: true,
            text: async () => JSON.stringify({
                version: 1,
                layout: {
                    docked: { type: 'panel', panelType: 'action-editor' },
                    floating: [{ type: 'inspector', x: 10, y: 20 }]
                }
            })
        })
    };
    const manager = { applyLayout(layout) { restored = layout; } };
    const controller = createWorkspaceLayoutController({ windowRef, getLayoutManager: () => manager });
    assert.equal(await controller.loadProjectLayout(), true);
    assert.deepEqual(restored.floating, []);
});

test('a project without saved editor layout starts with the default transform tool', async () => {
    const { createWorkspaceLayoutController } = await loadEsmModuleFromRepo('engine/editor/ui/WorkspaceLayoutController.js');
    const windowRef = {
        projectRoot: 'C:/Projects/New',
        actionEditorOnlyShowSelectedChannels: true,
        currentMode: 'rotate',
        setMode(mode) { this.currentMode = mode; },
        fetch: async () => ({ ok: false, status: 404 })
    };
    const controller = createWorkspaceLayoutController({
        windowRef, getLayoutManager: () => ({ applyLayout() {} })
    });
    assert.equal(await controller.loadProjectLayout(), false);
    assert.equal(windowRef.currentMode, 'translate');
    assert.equal(windowRef.actionEditorOnlyShowSelectedChannels, false);
});

test('opening a project resets the previous workspace and restores its layout after the scene', async () => {
    const { createProjectLifecycleController } = await loadEsmModuleFromRepo('engine/editor/project/ProjectLifecycleController.js');
    const events = [];
    const windowRef = {
        fetch: async (url) => ({ ok: String(url).includes('projectData.vv') || String(url).includes('mainScene.scene') }),
        __workspaceLayoutController: {
            async loadProjectLayout(root) { events.push(`layout:${root}`); }
        }
    };
    const controller = createProjectLifecycleController({
        windowRef,
        createProjectAssetHotReloadController: () => null,
        resetWorkspaceLayout: async () => events.push('reset'),
        loadGameControllerData: async () => {},
        resetLogicEditor: async () => {},
        loadScene: async () => events.push('scene'),
        ensureProjectGUIAsset: async () => {},
        reloadProjectGUIEditors: async () => {},
        updateModelList: () => {}
    });
    await controller.openProjectInternal('C:/Projects/First');
    assert.deepEqual(events, ['reset', 'scene', 'layout:C:/Projects/First']);
});
