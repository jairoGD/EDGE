export function createInspectorToolsBootstrapController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;

    if (!windowRef || !documentRef) return null;
    if (windowRef.__inspectorToolsBootstrapController) return windowRef.__inspectorToolsBootstrapController;

    const createTagControllerRef = options.createTagController || null;
    const createModelPickerControllerRef = options.createModelPickerController || null;
    const createMaterialPickerControllerRef = options.createMaterialPickerController || null;
    const createTexturePickerControllerRef = options.createTexturePickerController || null;
    const createTextureLayerPickerControllerRef = options.createTextureLayerPickerController || null;
    const createTextureLayerAnimationControllerRef = options.createTextureLayerAnimationController || null;
    const createTextureLayerControllerRef = options.createTextureLayerController || null;
    const createTextureLayerAnimationActionsControllerRef = options.createTextureLayerAnimationActionsController || null;
    const createTextureLayerPropertyControllerRef = options.createTextureLayerPropertyController || null;
    const createMaterialInspectorUIControllerRef = options.createMaterialInspectorUIController || null;

    if (!createTagControllerRef
        || !createModelPickerControllerRef
        || !createMaterialPickerControllerRef
        || !createTexturePickerControllerRef
        || !createTextureLayerPickerControllerRef
        || !createTextureLayerAnimationControllerRef
        || !createTextureLayerControllerRef
        || !createTextureLayerAnimationActionsControllerRef
        || !createTextureLayerPropertyControllerRef
        || !createMaterialInspectorUIControllerRef) {
        return null;
    }

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getProjectRoot = () => (typeof options.getProjectRoot === 'function' ? options.getProjectRoot() : windowRef.projectRoot);
    const getProjectTags = () => (typeof options.getProjectTags === 'function' ? options.getProjectTags() : (windowRef.projectTags || []));
    const addProjectTag = (...args) => (typeof options.addProjectTag === 'function' ? options.addProjectTag(...args) : (windowRef.addProjectTag ? windowRef.addProjectTag(...args) : undefined));
    const removeProjectTag = (...args) => (typeof options.removeProjectTag === 'function' ? options.removeProjectTag(...args) : (windowRef.removeProjectTag ? windowRef.removeProjectTag(...args) : undefined));
    const refreshInspector = (...args) => (typeof options.refreshInspector === 'function' ? options.refreshInspector(...args) : (windowRef.refreshInspector ? windowRef.refreshInspector(...args) : undefined));
    const showToast = (...args) => (typeof options.showToast === 'function' ? options.showToast(...args) : (windowRef.showToast ? windowRef.showToast(...args) : undefined));
    const positionAnchoredPanel = (...args) => (typeof options.positionAnchoredPanel === 'function' ? options.positionAnchoredPanel(...args) : (windowRef.uiPositionAnchoredPanel ? windowRef.uiPositionAnchoredPanel(...args) : undefined));
    const getEditorModal = () => (typeof options.getEditorModal === 'function' ? options.getEditorModal() : windowRef.EditorModal);
    const normalizePath = (...args) => (typeof options.normalizePath === 'function' ? options.normalizePath(...args) : args[0]);
    const relativizePath = (...args) => (typeof options.relativizePath === 'function' ? options.relativizePath(...args) : args[0]);
    const markSceneDirty = (...args) => (typeof options.markSceneDirty === 'function' ? options.markSceneDirty(...args) : (windowRef.markSceneDirty ? windowRef.markSceneDirty(...args) : undefined));
    const getInspectorSectionState = () => (typeof options.getInspectorSectionState === 'function' ? options.getInspectorSectionState() : windowRef.inspectorSectionState);

    const isAssetBrowserHidden = (...args) => {
        if (typeof options.isAssetBrowserHidden === 'function') return options.isAssetBrowserHidden(...args);

        const assetBrowserController = typeof options.getAssetBrowserController === 'function'
            ? options.getAssetBrowserController()
            : null;

        if (assetBrowserController && typeof assetBrowserController.isAssetBrowserHidden === 'function') {
            return assetBrowserController.isAssetBrowserHidden(...args);
        }

        if (typeof windowRef.isAssetBrowserHidden === 'function') {
            return windowRef.isAssetBrowserHidden(...args);
        }

        return false;
    };

    const tagController = createTagControllerRef({
        windowRef: windowRef,
        documentRef: documentRef,
        getEngine: () => getEngine(),
        getProjectRoot: () => getProjectRoot(),
        getProjectTags: () => getProjectTags(),
        addProjectTag: (...args) => addProjectTag(...args),
        removeProjectTag: (...args) => removeProjectTag(...args),
        refreshInspector: (...args) => refreshInspector(...args),
        showToast: (...args) => showToast(...args),
        positionAnchoredPanel: (...args) => positionAnchoredPanel(...args),
        getEditorModal: () => getEditorModal()
    });

    const modelPickerController = createModelPickerControllerRef({
        windowRef: windowRef,
        getProjectRoot: () => getProjectRoot(),
        setRenderMesh: (...args) => windowRef.uiSetRenderMesh && windowRef.uiSetRenderMesh(...args),
        positionAnchoredPanel: (...args) => positionAnchoredPanel(...args)
    });

    const materialPickerController = createMaterialPickerControllerRef({
        windowRef: windowRef,
        getProjectRoot: () => getProjectRoot(),
        isAssetBrowserHidden: (...args) => isAssetBrowserHidden(...args),
        normalizePath: (...args) => normalizePath(...args),
        setMaterialSlot: (...args) => windowRef.uiSetMaterialSlot && windowRef.uiSetMaterialSlot(...args),
        positionAnchoredPanel: (...args) => positionAnchoredPanel(...args)
    });

    const texturePickerController = createTexturePickerControllerRef({
        windowRef: windowRef,
        getProjectRoot: () => getProjectRoot(),
        isAssetBrowserHidden: (...args) => isAssetBrowserHidden(...args),
        positionAnchoredPanel: (...args) => positionAnchoredPanel(...args),
        setMaterialTexture: (...args) => windowRef.uiSetMaterialTexture && windowRef.uiSetMaterialTexture(...args),
        relativizePath: (...args) => relativizePath(...args)
    });

    const textureLayerPickerController = createTextureLayerPickerControllerRef({
        windowRef: windowRef,
        getEngine: () => getEngine(),
        fetchTextureList: (...args) => windowRef.fetchTextureList && windowRef.fetchTextureList(...args),
        createTexturePickerItem: (...args) => windowRef.uiCreateTexturePickerItem && windowRef.uiCreateTexturePickerItem(...args),
        positionAnchoredPanel: (...args) => positionAnchoredPanel(...args),
        relativizePath: (...args) => relativizePath(...args),
        refreshMaterial: (...args) => windowRef.uiRefreshMaterial && windowRef.uiRefreshMaterial(...args),
        refreshInspector: (...args) => refreshInspector(...args),
        markSceneDirty: (...args) => markSceneDirty(...args)
    });

    const textureLayerAnimationController = createTextureLayerAnimationControllerRef({
        windowRef: windowRef,
        getEngine: () => getEngine(),
        refreshInspector: (...args) => refreshInspector(...args),
        markSceneDirty: (...args) => markSceneDirty(...args)
    });

    const textureLayerController = createTextureLayerControllerRef({
        windowRef: windowRef,
        getEngine: () => getEngine(),
        getInspectorSectionState: () => getInspectorSectionState(),
        getActiveTextureLayerKey: (...args) => windowRef.uiGetActiveTextureLayerKey && windowRef.uiGetActiveTextureLayerKey(...args),
        refreshMaterial: (...args) => windowRef.uiRefreshMaterial && windowRef.uiRefreshMaterial(...args),
        refreshInspector: (...args) => refreshInspector(...args),
        markSceneDirty: (...args) => markSceneDirty(...args)
    });

    const textureLayerAnimationActionsController = createTextureLayerAnimationActionsControllerRef({
        windowRef: windowRef,
        getEngine: () => getEngine(),
        getTextureLayerFrameCount: (...args) => windowRef.uiGetTextureLayerFrameCount && windowRef.uiGetTextureLayerFrameCount(...args),
        clampTextureLayerFrame: (...args) => windowRef.uiClampTextureLayerFrame && windowRef.uiClampTextureLayerFrame(...args),
        normalizeTextureLayerAnimations: (...args) => windowRef.uiNormalizeTextureLayerAnimations && windowRef.uiNormalizeTextureLayerAnimations(...args),
        touchLayerAnimation: (...args) => windowRef.uiTouchLayerAnimation && windowRef.uiTouchLayerAnimation(...args),
        updateLayerProperty: (...args) => windowRef.uiUpdateLayerProperty && windowRef.uiUpdateLayerProperty(...args),
        refreshInspector: (...args) => refreshInspector(...args),
        markSceneDirty: (...args) => markSceneDirty(...args)
    });

    const textureLayerPropertyController = createTextureLayerPropertyControllerRef({
        windowRef: windowRef,
        getEngine: () => getEngine(),
        normalizeTextureLayerAnimations: (...args) => windowRef.uiNormalizeTextureLayerAnimations && windowRef.uiNormalizeTextureLayerAnimations(...args),
        touchLayerAnimation: (...args) => windowRef.uiTouchLayerAnimation && windowRef.uiTouchLayerAnimation(...args),
        refreshInspector: (...args) => refreshInspector(...args),
        markSceneDirty: (...args) => markSceneDirty(...args)
    });

    const materialInspectorUIController = createMaterialInspectorUIControllerRef({
        windowRef: windowRef,
        documentRef: documentRef,
        createInspectorSection: (...args) => (typeof options.createInspectorSection === 'function' ? options.createInspectorSection(...args) : null),
        markSceneDirty: (...args) => markSceneDirty(...args),
        showToast: (...args) => showToast(...args),
        refreshInspector: (...args) => refreshInspector(...args)
    });

    const controller = {
        tagController,
        modelPickerController,
        materialPickerController,
        texturePickerController,
        textureLayerPickerController,
        textureLayerAnimationController,
        textureLayerController,
        textureLayerAnimationActionsController,
        textureLayerPropertyController,
        materialInspectorUIController
    };

    windowRef.__inspectorToolsBootstrapController = controller;
    return controller;
}
