import { setEditorContextValue } from '../app/EditorContext.js?v=1';

import { createMeshEditController } from '../mesh/MeshEditController.js?v=52';
import { createUVEditorController } from '../uv/UVEditorController.js?v=1';

export function createInspectorBootstrapController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;

    if (!windowRef || !documentRef) return null;
    if (windowRef.__inspectorBootstrapController) return windowRef.__inspectorBootstrapController;
    createMeshEditController({ windowRef });
    createUVEditorController({ windowRef });

    const createInspectorShellControllerRef = options.createInspectorShellController || null;
    const createSceneInspectorControllerRef = options.createSceneInspectorController || null;
    const createDataInspectorControllerRef = options.createDataInspectorController || null;
    const createDataInspectorBindingControllerRef = options.createDataInspectorBindingController || null;
    const createCameraRenderInspectorControllerRef = options.createCameraRenderInspectorController || null;
    const createLightRenderInspectorControllerRef = options.createLightRenderInspectorController || null;
    const createParticleEmitterRenderInspectorControllerRef = options.createParticleEmitterRenderInspectorController || null;
    const createSpeakerAudioInspectorControllerRef = options.createSpeakerAudioInspectorController || null;
    const createRenderInspectorBindingControllerRef = options.createRenderInspectorBindingController || null;
    const createSpeakerAudioInspectorBindingControllerRef = options.createSpeakerAudioInspectorBindingController || null;
    const createModelMaterialRenderInspectorControllerRef = options.createModelMaterialRenderInspectorController || null;
    const createPhysicsInspectorControllerRef = options.createPhysicsInspectorController || null;
    const createPhysicsInspectorBindingControllerRef = options.createPhysicsInspectorBindingController || null;
    const createLogicInspectorControllerRef = options.createLogicInspectorController || null;
    const createLogicInspectorBindingControllerRef = options.createLogicInspectorBindingController || null;
    const createModelHierarchyRendererControllerRef = options.createModelHierarchyRendererController || null;
    const createFileInspectorControllerRef = options.createFileInspectorController || null;
    const createLogicScriptAttachmentControllerRef = options.createLogicScriptAttachmentController || null;
    const createInspectorRebuildControllerRef = options.createInspectorRebuildController || null;
    const createInspectorRefreshControllerRef = options.createInspectorRefreshController || null;
    const createInspectorValueSyncControllerRef = options.createInspectorValueSyncController || null;
    const createMaterialDropZoneControllerRef = options.createMaterialDropZoneController || null;
    const createMaterialAssignmentControllerRef = options.createMaterialAssignmentController || null;
    const createMaterialPersistenceControllerRef = options.createMaterialPersistenceController || null;
    const createMaterialRefreshControllerRef = options.createMaterialRefreshController || null;
    const createMaterialSlotControllerRef = options.createMaterialSlotController || null;
    const createMaterialTextureControllerRef = options.createMaterialTextureController || null;
    const createRenderMeshControllerRef = options.createRenderMeshController || null;

    if (!createInspectorShellControllerRef
        || !createSceneInspectorControllerRef
        || !createDataInspectorControllerRef
        || !createDataInspectorBindingControllerRef
        || !createCameraRenderInspectorControllerRef
        || !createLightRenderInspectorControllerRef
        || !createParticleEmitterRenderInspectorControllerRef
        || !createSpeakerAudioInspectorControllerRef
        || !createRenderInspectorBindingControllerRef
        || !createSpeakerAudioInspectorBindingControllerRef
        || !createModelMaterialRenderInspectorControllerRef
        || !createPhysicsInspectorControllerRef
        || !createPhysicsInspectorBindingControllerRef
        || !createLogicInspectorControllerRef
        || !createLogicInspectorBindingControllerRef
        || !createModelHierarchyRendererControllerRef
        || !createFileInspectorControllerRef
        || !createLogicScriptAttachmentControllerRef
        || !createInspectorRebuildControllerRef
        || !createInspectorRefreshControllerRef
        || !createInspectorValueSyncControllerRef
        || !createMaterialDropZoneControllerRef
        || !createMaterialAssignmentControllerRef
        || !createMaterialPersistenceControllerRef
        || !createMaterialRefreshControllerRef
        || !createMaterialSlotControllerRef
        || !createMaterialTextureControllerRef
        || !createRenderMeshControllerRef) {
        return null;
    }

    const THREE = options.THREE || globalThis.THREE;
    const storage = options.storage || windowRef.localStorage;
    const PropertyChangeCommand = options.PropertyChangeCommand;
    const SetTransformCommand = options.SetTransformCommand;
    const CompositeCommand = options.CompositeCommand;

    const getHistory = () => (typeof options.getHistory === 'function' ? options.getHistory() : windowRef.historyRef);
    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getProjectRoot = () => (typeof options.getProjectRoot === 'function' ? options.getProjectRoot() : windowRef.projectRoot);
    const getCurrentSceneName = () => (typeof options.getCurrentSceneName === 'function' ? options.getCurrentSceneName() : (windowRef.getCurrentSceneName ? windowRef.getCurrentSceneName() : 'Untitled'));
    const markSceneDirty = (...args) => (typeof options.markSceneDirty === 'function' ? options.markSceneDirty(...args) : (windowRef.markSceneDirty ? windowRef.markSceneDirty(...args) : undefined));
    const refreshOutliner = (...args) => (typeof options.refreshOutliner === 'function' ? options.refreshOutliner(...args) : (windowRef.refreshOutliner ? windowRef.refreshOutliner(...args) : undefined));
    const showToast = (...args) => (typeof options.showToast === 'function' ? options.showToast(...args) : (windowRef.showToast ? windowRef.showToast(...args) : undefined));
    const normalizePath = (...args) => (typeof options.normalizePath === 'function' ? options.normalizePath(...args) : args[0]);
    const relativizePath = (...args) => (typeof options.relativizePath === 'function' ? options.relativizePath(...args) : args[0]);
    const absolutizePath = (...args) => (typeof options.absolutizePath === 'function' ? options.absolutizePath(...args) : args[0]);
    const showPicker = (...args) => (typeof options.showPicker === 'function' ? options.showPicker(...args) : (windowRef.showPicker ? windowRef.showPicker(...args) : undefined));
    const captureTransform = (...args) => (typeof options.captureTransform === 'function' ? options.captureTransform(...args) : null);
    const getSelectedObjectUUIDs = () => (typeof options.getSelectedObjectUUIDs === 'function' ? options.getSelectedObjectUUIDs() : []);
    const getSelectedFilePaths = () => (typeof options.getSelectedFilePaths === 'function' ? options.getSelectedFilePaths() : []);
    const getSelectedFilePath = () => (typeof options.getSelectedFilePath === 'function' ? options.getSelectedFilePath() : null);
    const getSelectedObjects = () => (typeof options.getSelectedObjects === 'function' ? options.getSelectedObjects() : []);
    const getSingleSelectedUUID = () => (typeof options.getSingleSelectedUUID === 'function' ? options.getSingleSelectedUUID() : null);

    windowRef.editorUI = {
        header(label) {
            return `<div class="ins-header">${label}</div>`;
        },
        row(label, content) {
            return `
                    <div class="ins-row">
                        <label class="ins-label-inline">${label}</label>
                        <div style="width: 80px; display: flex; justify-content: flex-end;">${content}</div>
                    </div>
                `;
        },
        field(label, content) {
            return `
                    <div class="ins-field">
                        <label class="ins-label">${label}</label>
                        ${content}
                    </div>
                `;
        },
        input(id, value, type = 'number', attrs = '') {
            return `<input type="${type}" id="${id}" value="${value}" class="ins-input" ${attrs}>`;
        },
        color(id, value) {
            return `<input type="color" id="${id}" value="${value}" class="ins-input ins-color-input">`;
        },
        checkbox(id, checked, attrs = '') {
            return `<input type="checkbox" id="${id}" ${checked ? 'checked' : ''} class="ins-checkbox" ${attrs}>`;
        },
        select(id, opts, selectedValue) {
            const optHtml = opts.map((opt) => `<option value="${opt.value}" ${opt.value == selectedValue ? 'selected' : ''}>${opt.label}</option>`).join('');
            return `<select id="${id}" class="ins-input" style="padding: 2px 4px;">${optHtml}</select>`;
        }
    };

    const inspectorShellController = createInspectorShellControllerRef({
        windowRef: windowRef,
        storage: storage,
        refreshInspector: (...args) => controller.refreshInspector(...args)
    });

    const createInspectorSection = (...args) => inspectorShellController.createInspectorSection(...args);
    const buildInspectorTabs = (...args) => inspectorShellController.buildInspectorTabs(...args);

    const sceneInspectorController = createSceneInspectorControllerRef({
        THREE,
        windowRef: windowRef,
        getEngine: () => getEngine(),
        getProjectRoot: () => getProjectRoot() || '',
        getCurrentSceneName: () => getCurrentSceneName(),
        getCurrentScenePath: () => windowRef.currentScenePath || '',
        getCurrentSceneInitialCamera: () => windowRef.currentSceneInitialCamera || '',
        setCurrentSceneInitialCamera: (value) => { windowRef.currentSceneInitialCamera = value; },
        createInspectorSection: (...args) => createInspectorSection(...args),
        markSceneDirty: (...args) => markSceneDirty(...args),
        getCamerasInScene: () => (windowRef.getCamerasInScene ? windowRef.getCamerasInScene() : []),
        updateSceneInitialCamera: (scenePath, cameraName) => windowRef.updateSceneInitialCamera(scenePath, cameraName)
    });

    const buildSceneInspectorContent = (...args) => sceneInspectorController.buildSceneInspectorContent(...args);
    const bindSceneInspectorControls = (...args) => sceneInspectorController.bindSceneInspectorControls(...args);

    const dataInspectorController = createDataInspectorControllerRef({
        THREE,
        windowRef: windowRef,
        createInspectorSection: (...args) => createInspectorSection(...args),
        getEditorUI: () => windowRef.editorUI
    });

    const buildDataInspectorContent = (...args) => dataInspectorController.buildDataInspectorContent(...args);

    const dataInspectorBindingController = createDataInspectorBindingControllerRef({
        THREE,
        windowRef: windowRef,
        documentRef: documentRef,
        PropertyChangeCommand,
        SetTransformCommand,
        getHistory: () => getHistory(),
        getEngine: () => getEngine(),
        captureTransform: (...args) => captureTransform(...args),
        markSceneDirty: (...args) => markSceneDirty(...args)
    });

    const bindDataInspectorControls = (...args) => dataInspectorBindingController.bindDataInspectorControls(...args);

    const cameraRenderInspectorController = createCameraRenderInspectorControllerRef({
        windowRef: windowRef,
        createInspectorSection: (...args) => createInspectorSection(...args),
        getEditorUI: () => windowRef.editorUI,
        getLockedInspectorUUID: () => windowRef.lockedInspectorUUID
    });

    const buildCameraRenderInspectorContent = (...args) => cameraRenderInspectorController.buildCameraRenderInspectorContent(...args);

    const lightRenderInspectorController = createLightRenderInspectorControllerRef({
        THREE,
        windowRef: windowRef,
        createInspectorSection: (...args) => createInspectorSection(...args),
        getEditorUI: () => windowRef.editorUI
    });

    const buildLightRenderInspectorContent = (...args) => lightRenderInspectorController.buildLightRenderInspectorContent(...args);

    const particleEmitterRenderInspectorController = createParticleEmitterRenderInspectorControllerRef({
        windowRef: windowRef,
        createInspectorSection: (...args) => createInspectorSection(...args),
        getEditorUI: () => windowRef.editorUI
    });

    const buildParticleEmitterRenderInspectorContent = (...args) => particleEmitterRenderInspectorController.buildParticleEmitterRenderInspectorContent(...args);

    const speakerAudioInspectorController = createSpeakerAudioInspectorControllerRef({
        windowRef: windowRef,
        createInspectorSection: (...args) => createInspectorSection(...args),
        getEditorUI: () => windowRef.editorUI
    });

    const buildSpeakerAudioInspectorContent = (...args) => speakerAudioInspectorController.buildSpeakerAudioInspectorContent(...args);

    const renderInspectorBindingController = createRenderInspectorBindingControllerRef({
        THREE,
        windowRef: windowRef,
        PropertyChangeCommand,
        getEngine: () => getEngine(),
        getProjectRoot: () => getProjectRoot(),
        relativizePath: (...args) => relativizePath(...args),
        showPicker: (...args) => showPicker(...args),
        getHistory: () => getHistory(),
        markSceneDirty: (...args) => markSceneDirty(...args),
        refreshInspector: (...args) => controller.refreshInspector(...args),
        updateCameraPreview: () => windowRef.updateCameraPreview && windowRef.updateCameraPreview(),
        setLockedInspectorUUID: (value) => {
            windowRef.lockedInspectorUUID = value || null;
        }
    });

    const bindRenderInspectorControls = (...args) => renderInspectorBindingController.bindRenderInspectorControls(...args);

    const speakerAudioInspectorBindingController = createSpeakerAudioInspectorBindingControllerRef({
        windowRef: windowRef,
        PropertyChangeCommand,
        getHistory: () => getHistory(),
        getProjectRoot: () => getProjectRoot(),
        showPicker: (...args) => showPicker(...args),
        markSceneDirty: (...args) => markSceneDirty(...args),
        refreshInspector: (...args) => controller.refreshInspector(...args),
        normalizePath: (...args) => normalizePath(...args),
        relativizePath: (...args) => relativizePath(...args)
    });

    const bindSpeakerAudioControls = (...args) => speakerAudioInspectorBindingController.bindSpeakerAudioControls(...args);

    const modelMaterialRenderInspectorController = createModelMaterialRenderInspectorControllerRef({
        windowRef: windowRef,
        createInspectorSection: (...args) => createInspectorSection(...args),
        getCachedModelList: () => windowRef.cachedModelList || []
    });

    const buildModelMaterialRenderInspectorState = (...args) => modelMaterialRenderInspectorController.buildModelMaterialRenderInspectorState(...args);

    const physicsInspectorController = createPhysicsInspectorControllerRef({
        windowRef: windowRef,
        createInspectorSection: (...args) => createInspectorSection(...args),
        getEditorUI: () => windowRef.editorUI
    });

    const buildPhysicsInspectorContent = (...args) => physicsInspectorController.buildPhysicsInspectorContent(...args);

    const physicsInspectorBindingController = createPhysicsInspectorBindingControllerRef({
        THREE,
        windowRef: windowRef,
        PropertyChangeCommand,
        CompositeCommand,
        getEngine: () => getEngine(),
        getHistory: () => getHistory(),
        markSceneDirty: (...args) => markSceneDirty(...args),
        refreshInspector: () => windowRef.refreshInspector && windowRef.refreshInspector()
    });

    const bindPhysicsInspectorControls = (...args) => physicsInspectorBindingController.bindPhysicsInspectorControls(...args);

    const logicInspectorController = createLogicInspectorControllerRef({
        windowRef: windowRef,
        createInspectorSection: (...args) => createInspectorSection(...args),
        getEditorUI: () => windowRef.editorUI,
        getSelectedObjects: () => getSelectedObjects()
    });

    const buildLogicInspectorContent = (...args) => logicInspectorController.buildLogicInspectorContent(...args);

    const logicInspectorBindingController = createLogicInspectorBindingControllerRef({
        windowRef: windowRef,
        getEngine: () => getEngine(),
        getSelectedObjects: () => getSelectedObjects(),
        normalizePath: (...args) => normalizePath(...args),
        relativizePath: (...args) => relativizePath(...args),
        showPicker: (...args) => showPicker(...args),
        markSceneDirty: (...args) => markSceneDirty(...args),
        refreshInspector: (...args) => controller.refreshInspector(...args)
    });

    const bindLogicInspectorControls = (...args) => logicInspectorBindingController.bindLogicInspectorControls(...args);

    const modelHierarchyRendererController = createModelHierarchyRendererControllerRef({
        windowRef: windowRef,
        uiIcon: (...args) => windowRef.uiIcon(...args)
    });

    const fileInspectorController = createFileInspectorControllerRef({
        windowRef: windowRef,
        getProjectRoot: () => getProjectRoot(),
        getCurrentSceneName: () => getCurrentSceneName(),
        buildSceneInspectorContent: (...args) => buildSceneInspectorContent(...args),
        bindSceneInspectorControls: (...args) => bindSceneInspectorControls(...args),
        renderModelHierarchy: (...args) => modelHierarchyRendererController.renderModelHierarchy(...args)
    });

    const renderSelectedFileInspector = (...args) => fileInspectorController.renderSelectedFileInspector(...args);

    createLogicScriptAttachmentControllerRef({
        windowRef: windowRef,
        getEngine: () => getEngine(),
        getProjectRoot: () => getProjectRoot(),
        normalizePath: (...args) => normalizePath(...args),
        relativizePath: (...args) => relativizePath(...args),
        absolutizePath: (...args) => absolutizePath(...args),
        markSceneDirty: (...args) => markSceneDirty(...args),
        refreshInspector: (...args) => controller.refreshInspector(...args),
        showToast: (...args) => showToast(...args)
    });

    let inspectorRebuildController = null;
    function refreshInspector(...args) {
        if (!inspectorRebuildController) return undefined;
        return inspectorRebuildController.rebuildInspector(...args);
    }

    inspectorRebuildController = createInspectorRebuildControllerRef({
        windowRef: windowRef,
        documentRef: documentRef,
        getSelectedObjectUUIDs: () => getSelectedObjectUUIDs(),
        getSelectedFilePaths: () => getSelectedFilePaths(),
        getSelectedFilePath: () => getSelectedFilePath(),
        getSelectedObjects: () => getSelectedObjects(),
        buildInspectorTabs: (...args) => buildInspectorTabs(...args),
        buildSceneInspectorContent: (...args) => buildSceneInspectorContent(...args),
        bindSceneInspectorControls: (...args) => bindSceneInspectorControls(...args),
        buildDataInspectorContent: (...args) => buildDataInspectorContent(...args),
        buildModelMaterialRenderInspectorState: (...args) => buildModelMaterialRenderInspectorState(...args),
        getProjectRoot: () => getProjectRoot(),
        relativizePath: (...args) => relativizePath(...args),
        showPicker: (...args) => showPicker(...args),
        getEngine: () => getEngine(),
        getHistory: () => getHistory(),
        PropertyChangeCommand,
        markSceneDirty: (...args) => markSceneDirty(...args),
        createInspectorSection: (...args) => createInspectorSection(...args),
        buildCameraRenderInspectorContent: (...args) => buildCameraRenderInspectorContent(...args),
        buildLightRenderInspectorContent: (...args) => buildLightRenderInspectorContent(...args),
        buildParticleEmitterRenderInspectorContent: (...args) => buildParticleEmitterRenderInspectorContent(...args),
        buildSpeakerAudioInspectorContent: (...args) => buildSpeakerAudioInspectorContent(...args),
        buildPhysicsInspectorContent: (...args) => buildPhysicsInspectorContent(...args),
        buildLogicInspectorContent: (...args) => buildLogicInspectorContent(...args),
        bindLogicInspectorControls: (...args) => bindLogicInspectorControls(...args),
        bindDataInspectorControls: (...args) => bindDataInspectorControls(...args),
        bindPhysicsInspectorControls: (...args) => bindPhysicsInspectorControls(...args),
        bindSpeakerAudioControls: (...args) => bindSpeakerAudioControls(...args),
        bindMaterialDropZone: (...args) => (windowRef.bindMaterialDropZone ? windowRef.bindMaterialDropZone(...args) : undefined),
        bindRenderInspectorControls: (...args) => bindRenderInspectorControls(...args),
        renderSelectedFileInspector: (...args) => renderSelectedFileInspector(...args)
    });

    createInspectorRefreshControllerRef({
        THREE,
        windowRef: windowRef,
        getEngine: () => getEngine(),
        getSingleSelectedUUID: () => getSingleSelectedUUID(),
        rebuildInspector: () => refreshInspector(),
        refreshOutliner: (...args) => refreshOutliner(...args)
    });

    const inspectorValueSyncController = createInspectorValueSyncControllerRef({
        THREE,
        windowRef: windowRef,
        getEngine: () => getEngine(),
        getSingleSelectedUUID: () => getSingleSelectedUUID()
    });

    const updateInspectorValues = (...args) => inspectorValueSyncController.updateInspectorValues(...args);
    windowRef.updateInspectorValues = updateInspectorValues;

    const materialDropZoneController = createMaterialDropZoneControllerRef({
        windowRef: windowRef,
        setMaterial: (...args) => windowRef.uiSetMaterial(...args),
        showToast: (...args) => windowRef.showToast(...args)
    });

    const bindMaterialDropZone = (...args) => materialDropZoneController.bindMaterialDropZone(...args);
    windowRef.bindMaterialDropZone = bindMaterialDropZone;

    createMaterialAssignmentControllerRef({
        windowRef: windowRef,
        PropertyChangeCommand,
        getEngine: () => getEngine(),
        getHistory: () => getHistory(),
        relativizePath: (...args) => relativizePath(...args),
        refreshInspector: (...args) => refreshInspector(...args),
        markSceneDirty: (...args) => markSceneDirty(...args)
    });

    createMaterialPersistenceControllerRef({
        windowRef: windowRef,
        getEngine: () => getEngine(),
        showToast: (...args) => showToast(...args)
    });

    createMaterialRefreshControllerRef({
        windowRef: windowRef,
        getEngine: () => getEngine(),
        saveMaterial: (...args) => windowRef.saveMaterial(...args),
        refreshInspector: (...args) => refreshInspector(...args),
        markSceneDirty: (...args) => markSceneDirty(...args)
    });

    createMaterialSlotControllerRef({
        windowRef: windowRef,
        getEngine: () => getEngine(),
        refreshInspector: (...args) => refreshInspector(...args),
        markSceneDirty: (...args) => markSceneDirty(...args)
    });

    createMaterialTextureControllerRef({
        windowRef: windowRef,
        THREE,
        getEngine: () => getEngine(),
        relativizePath: (...args) => relativizePath(...args),
        saveMaterial: (...args) => windowRef.saveMaterial(...args),
        refreshInspector: (...args) => refreshInspector(...args),
        markSceneDirty: (...args) => markSceneDirty(...args)
    });

    const renderMeshController = createRenderMeshControllerRef({
        windowRef: windowRef,
        getEngine: () => getEngine(),
        getProjectRoot: () => getProjectRoot(),
        normalizePath: (...args) => normalizePath(...args),
        markSceneDirty: (...args) => markSceneDirty(...args),
        refreshInspector: (...args) => refreshInspector(...args),
        showPicker: (...args) => showPicker(...args)
    });

    const uiSetRenderMesh = (...args) => renderMeshController.uiSetRenderMesh(...args);
    windowRef.uiSetRenderMesh = uiSetRenderMesh;

    const uiClearRenderMesh = (...args) => renderMeshController.uiClearRenderMesh(...args);
    windowRef.uiClearRenderMesh = uiClearRenderMesh;

    const controller = {
        createInspectorSection: (...args) => createInspectorSection(...args),
        buildInspectorTabs: (...args) => buildInspectorTabs(...args),
        refreshInspector: (...args) => refreshInspector(...args),
        updateInspectorValues: (...args) => updateInspectorValues(...args),
        bindMaterialDropZone: (...args) => bindMaterialDropZone(...args),
        uiSetRenderMesh: (...args) => uiSetRenderMesh(...args),
        uiClearRenderMesh: (...args) => uiClearRenderMesh(...args)
    };

    windowRef.__inspectorBootstrapController = controller;
    setEditorContextValue('inspectorBootstrapController', controller);
    return controller;
}
