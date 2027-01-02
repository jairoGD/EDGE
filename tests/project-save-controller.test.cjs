const assert = require('node:assert/strict');
const { test } = require('./harness.cjs');
const { loadEsmModuleFromRepo } = require('./helpers/load-esm-module.cjs');

test('Project save auto-saves dirty materials without perturbing shader graph runtime', async () => {
    const { createProjectSaveController } = await loadEsmModuleFromRepo('engine/editor/project/ProjectSaveController.js');
    const material = {
        _unsaved: true,
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: 'material-output', type: 'output', inputs: ['Base Color'] },
                    { id: 'noise', type: 'noiseTexture', outputs: ['Factor'] },
                    { id: 'ramp', type: 'colorRamp', inputs: ['Factor'], outputs: ['Color'] }
                ],
                links: [
                    { from: 'noise', fromSocket: 'Factor', to: 'ramp', toSocket: 'Factor' },
                    { from: 'ramp', fromSocket: 'Color', to: 'material-output', toSocket: 'Base Color' }
                ]
            },
            _shaderGraphGpuBackend: { signature: 'live-runtime' }
        }
    };
    const saveMaterialCalls = [];
    const fetchCalls = [];
    const engine = {
        gameObjects: [],
        materialCache: new Map([
            ['C:/project/materials/water.mat', material]
        ]),
        toJSON() {
            return { metadata: { type: 'EDGEScene', version: 1 }, objects: [] };
        }
    };
    const windowRef = {
        engineRef: engine,
        projectRoot: 'C:/project',
        currentScenePath: 'C:/project/scenes/main.scene',
        fetch: async (url, options = {}) => {
            fetchCalls.push({ url, options });
            if (String(url).startsWith('/fs/read')) return { ok: false, text: async () => '' };
            return { ok: true };
        },
        showToast() {},
        markSceneClean() {}
    };

    const controller = createProjectSaveController({
        windowRef,
        saveMaterial: async (...args) => {
            saveMaterialCalls.push(args);
        },
        saveGameControllerData: async () => {},
        saveProjectGUI: async () => {}
    });

    await controller.saveProject();

    assert.equal(saveMaterialCalls.length, 1);
    assert.equal(saveMaterialCalls[0][0], 'C:/project/materials/water.mat');
    assert.equal(saveMaterialCalls[0][1], material);
    assert.equal(saveMaterialCalls[0][2], true);
    assert.deepEqual(saveMaterialCalls[0][3], {
        skipShaderGraphApply: true,
        skipPreviewRefresh: true,
        suppressAssetHotReload: true
    });
    assert.equal(material._unsaved, false);
    assert.equal(material.userData._shaderGraphGpuBackend.signature, 'live-runtime');
    assert.equal(fetchCalls.some((entry) => entry.url === '/api/save'), true);
});

test('Project save does not rebuild live scene material runtime state', async () => {
    const { createProjectSaveController } = await loadEsmModuleFromRepo('engine/editor/project/ProjectSaveController.js');
    let rebuildCalls = 0;
    let lightingCalls = 0;
    const liveMaterial = {
        userData: {
            shaderGraph: {
                version: 1,
                nodes: [
                    { id: 'material-output', type: 'output', inputs: ['Surface'] }
                ],
                links: []
            }
        },
        needsUpdate: false,
        uniformsNeedUpdate: false
    };
    const engine = {
        gameObjects: [],
        materialCache: new Map(),
        scene: {
            traverse(callback) {
                callback({
                    isMesh: true,
                    material: liveMaterial
                });
            }
        },
        rebuildMaterialLayers() {
            rebuildCalls += 1;
        },
        updateLighting() {
            lightingCalls += 1;
        },
        toJSON() {
            return { metadata: { type: 'EDGEScene', version: 1 }, objects: [] };
        }
    };
    const windowRef = {
        engineRef: engine,
        projectRoot: 'C:/project',
        currentScenePath: 'C:/project/scenes/main.scene',
        fetch: async (url) => {
            if (String(url).startsWith('/fs/read')) return { ok: false, text: async () => '' };
            return { ok: true };
        },
        showToast() {},
        markSceneClean() {}
    };

    const controller = createProjectSaveController({
        windowRef,
        saveMaterial: async () => {},
        saveGameControllerData: async () => {},
        saveProjectGUI: async () => {}
    });

    await controller.saveProject();

    assert.equal(rebuildCalls, 0);
    assert.equal(lightingCalls, 0);
    assert.equal(liveMaterial.needsUpdate, false);
    assert.equal(liveMaterial.uniformsNeedUpdate, false);
});

test('Project save writes every dirty Action kept in the editor working set', async () => {
    const { createProjectSaveController } = await loadEsmModuleFromRepo('engine/editor/project/ProjectSaveController.js');
    const savedPaths = [];
    const engine = {
        gameObjects: [],
        materialCache: new Map(),
        toJSON() { return { metadata: { type: 'EDGEScene', version: 1 }, objects: [] }; }
    };
    const windowRef = {
        engineRef: engine,
        projectRoot: 'C:/project',
        currentScenePath: 'C:/project/scenes/main.scene',
        fetch: async (url, options = {}) => {
            if (String(url).startsWith('/fs/read')) return { ok: false, text: async () => '' };
            if (String(url).startsWith('/fs/search')) return { ok: true, json: async () => ({ items: [] }) };
            if (url === '/api/save') savedPaths.push(JSON.parse(options.body).path);
            return { ok: true, text: async () => '' };
        },
        showToast() {},
        markSceneClean() {}
    };
    const controller = createProjectSaveController({
        windowRef,
        saveGameControllerData: async () => {},
        saveProjectGUI: async () => {}
    });

    await controller.saveProject();
    windowRef.__edgeActionEditorWorkingSet.set('C:/project/actions/Edited.actionsrc', {
        document: { tracks: [] },
        isDirty: true,
        serialize: () => '{"version":1}',
        markSaved() { this.isDirty = false; }
    }, { sourceFile: true });
    assert.equal(await controller.saveProject(), true);
    assert.equal(savedPaths.includes('C:/project/actions/Edited.actionsrc'), true);
    assert.equal(windowRef.__edgeActionEditorWorkingSet.getDirtyEntries().length, 0);
});

test('Project save includes the current workspace layout before reporting success', async () => {
    const { createProjectSaveController } = await loadEsmModuleFromRepo('engine/editor/project/ProjectSaveController.js');
    const events = [];
    const windowRef = {
        projectRoot: 'C:/project',
        currentScenePath: 'C:/project/scenes/main.scene',
        engineRef: {
            gameObjects: [],
            materialCache: new Map(),
            toJSON: () => ({ metadata: { type: 'EDGEScene', version: 1 }, objects: [] })
        },
        __workspaceLayoutController: {
            async saveProjectLayout(root) { events.push(`layout:${root}`); }
        },
        fetch: async (url) => String(url).startsWith('/fs/read')
            ? { ok: false, status: 404 }
            : { ok: true },
        markSceneClean: () => events.push('clean'),
        showToast: (message) => events.push(message)
    };
    const controller = createProjectSaveController({
        windowRef,
        saveGameControllerData: async () => {},
        saveProjectGUI: async () => {}
    });
    await controller.saveProject();
    assert.deepEqual(events, ['layout:C:/project', 'clean', 'Project Saved']);
});

test('project autosave writes Terrain before the scene and reports Terrain save failure', async () => {
    const { createProjectSaveController } = await loadEsmModuleFromRepo('engine/editor/project/ProjectSaveController.js');
    const events = [];
    let failTerrain = false;
    const terrain = {
        type: 'Terrain', name: 'Ground', uuid: 'terrain-1',
        async saveTerrainAsset() {
            events.push('terrain');
            if (failTerrain) throw new Error('Disk full');
            return true;
        }
    };
    const windowRef = {
        projectRoot: 'C:/project', currentScenePath: 'C:/project/scenes/main.scene',
        engineRef: { gameObjects: [terrain], materialCache: new Map(), toJSON: () => ({ objects: [] }) },
        fetch: async (url, options = {}) => {
            if (url === '/api/save') events.push(`save:${JSON.parse(options.body).path}`);
            return { ok: !String(url).startsWith('/fs/read') };
        },
        showToast: (message) => events.push(`toast:${message}`),
        markSceneClean: () => events.push('clean')
    };
    const save = createProjectSaveController({ windowRef, saveGameControllerData: async () => {}, saveProjectGUI: async () => {} });
    assert.equal(await save.saveProject({ silentToast: true }), true);
    assert.deepEqual(events.slice(0, 2), ['terrain', 'save:C:/project/scenes/main.scene']);
    assert.ok(!events.includes('toast:Project Saved'));
    events.length = 0;
    failTerrain = true;
    assert.equal(await save.saveProject({ silentToast: true }), false);
    assert.ok(events.includes('terrain'));
    assert.ok(!events.some((event) => event.startsWith('save:')));
});

test('project save writes the current default camera instead of the previous scene camera', async () => {
    const { createProjectSaveController } = await loadEsmModuleFromRepo('engine/editor/project/ProjectSaveController.js');
    let savedScene;
    const windowRef = {
        projectRoot: 'C:/project',
        currentScenePath: 'C:/project/scenes/main.scene',
        currentSceneInitialCamera: 'new-camera-uuid',
        engineRef: { gameObjects: [], materialCache: new Map(), toJSON: () => ({ objects: [] }) },
        fetch: async (url, options) => {
            if (url === '/api/save') savedScene = JSON.parse(JSON.parse(options.body).content);
            return { ok: true, text: async () => JSON.stringify({ initialCamera: 'old-camera' }) };
        }
    };
    const save = createProjectSaveController({ windowRef });
    assert.equal(await save.saveProject({ silentToast: true }), true);
    assert.equal(savedScene.initialCamera, 'new-camera-uuid');
});

test('Project save includes the dirty Animator without its dedicated success toast', async () => {
    const { createProjectSaveController } = await loadEsmModuleFromRepo('engine/editor/project/ProjectSaveController.js');
    const events = [];
    const windowRef = {
        projectRoot: 'C:/project',
        currentScenePath: 'C:/project/scenes/main.scene',
        engineRef: {
            gameObjects: [], materialCache: new Map(),
            toJSON: () => ({ metadata: { type: 'EDGEScene', version: 1 }, objects: [] })
        },
        async uiAnimatorEditorSave(options) { events.push(['animator', options]); return true; },
        fetch: async (url) => String(url).startsWith('/fs/read')
            ? { ok: false, status: 404 }
            : { ok: true },
        showToast: (message) => events.push(message),
        markSceneClean: () => {}
    };
    const controller = createProjectSaveController({
        windowRef,
        saveGameControllerData: async () => {},
        saveProjectGUI: async () => {}
    });
    await controller.saveProject();
    assert.deepEqual(events, [
        ['animator', { silentToast: true, onlyIfDirty: true }],
        'Project Saved'
    ]);
});
