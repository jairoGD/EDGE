import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createEditorHotkeysController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;
    const THREERef = options.THREE || windowRef.THREE;

    if (!windowRef || !documentRef || !THREERef) return null;
    if (windowRef.__editorHotkeysController) return windowRef.__editorHotkeysController;

    const getHistory = () => (typeof options.getHistory === 'function' ? options.getHistory() : windowRef.historyRef);
    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getLayoutManager = () => (typeof options.getLayoutManager === 'function' ? options.getLayoutManager() : windowRef.layoutMgr);
    const getSelectedObjectUUIDs = () => (typeof options.getSelectedObjectUUIDs === 'function' ? options.getSelectedObjectUUIDs() : []);
    const getSelectedFilePaths = () => (typeof options.getSelectedFilePaths === 'function' ? options.getSelectedFilePaths() : []);
    const getClipboard = () => (typeof options.getClipboard === 'function' ? options.getClipboard() : null);
    const getSingleSelectedUUID = () => (typeof options.getSingleSelectedUUID === 'function' ? options.getSingleSelectedUUID() : null);
    const saveProject = (...args) => {
        if (typeof options.saveProject === 'function') return options.saveProject(...args);
        if (typeof windowRef.saveProject === 'function') return windowRef.saveProject(...args);
        if (typeof windowRef.uiSaveScene === 'function') return windowRef.uiSaveScene(...args);
        return undefined;
    };
    const setMode = (mode) => {
        if (typeof options.setMode === 'function') options.setMode(mode);
        else if (typeof windowRef.setMode === 'function') windowRef.setMode(mode);
    };
    const clearSelection = (pushToHistory) => {
        if (typeof options.clearSelection === 'function') options.clearSelection(pushToHistory);
        else if (typeof windowRef.clearSelection === 'function') windowRef.clearSelection(pushToHistory);
    };
    const captureTransform = (go) => (typeof options.captureTransform === 'function' ? options.captureTransform(go) : null);
    const getActiveGizmo = () => (typeof options.getActiveGizmo === 'function' ? options.getActiveGizmo() : windowRef.activeGizmo);
    const getIsLocal = () => (typeof options.getIsLocal === 'function' ? options.getIsLocal() : windowRef.isLocal);
    const updateInspectorValues = () => {
        if (typeof options.updateInspectorValues === 'function') options.updateInspectorValues();
        else if (typeof windowRef.updateInspectorValues === 'function') windowRef.updateInspectorValues();
    };
    const refreshOutliner = () => {
        if (typeof options.refreshOutliner === 'function') options.refreshOutliner();
        else if (typeof windowRef.refreshOutliner === 'function') windowRef.refreshOutliner();
    };
    const refreshInspector = () => {
        if (typeof options.refreshInspector === 'function') options.refreshInspector();
        else if (typeof windowRef.refreshInspector === 'function') windowRef.refreshInspector();
    };

    const DeleteObjectCommand = options.DeleteObjectCommand;
    const CompositeCommand = options.CompositeCommand;
    const DuplicateObjectCommand = options.DuplicateObjectCommand;
    const SetTransformCommand = options.SetTransformCommand;
    let saveProjectHotkeyInFlight = null;

    function handleSaveProjectHotkey(event) {
        if (!(event.ctrlKey || event.metaKey)) return false;
        const key = String(event.key || '').toLowerCase();
        if (key !== 's') return false;

        event.preventDefault();
        event.stopPropagation();

        if (saveProjectHotkeyInFlight) return true;

        const maybePromise = saveProject();
        if (maybePromise && typeof maybePromise.then === 'function') {
            saveProjectHotkeyInFlight = maybePromise
                .catch(() => {})
                .finally(() => {
                    saveProjectHotkeyInFlight = null;
                });
        } else {
            saveProjectHotkeyInFlight = null;
        }
        return true;
    }

    function isTypingInInput() {
        const activeElement = documentRef.activeElement;
        if (!activeElement) return false;
        const tag = activeElement.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
        if (activeElement.isContentEditable) return true;
        return false;
    }

    function shouldBlockForViewportNavigation(event) {
        const engine = getEngine();
        const editorCamera = engine && engine.editorCamera;
        if (!editorCamera || typeof editorCamera.shouldBlockEditorHotkeys !== 'function') return false;
        return editorCamera.shouldBlockEditorHotkeys(event) === true;
    }

    function handleUndoRedo(event) {
        const history = getHistory();
        if (!history) return false;

        const key = String(event.key || '').toLowerCase();
        if (!(event.ctrlKey || event.metaKey)) return false;

        if (key === 'z') {
            event.preventDefault();
            history.undo();
            return true;
        }
        if (key === 'y') {
            event.preventDefault();
            history.redo();
            return true;
        }
        return false;
    }

    function handleModeHotkeys(event) {
        const key = String(event.key || '').toLowerCase();
        if (key === 'w') setMode('translate');
        if (key === 'e') setMode('rotate');
        if (key === 'r') setMode('scale');
    }

    function handleSelectedCameraViewShortcut(event) {
        const key = String(event.key || '').toLowerCase();
        if (!(event.shiftKey && key === 'f')) return false;

        const pilotCheckbox = documentRef.getElementById('chk-pilot');
        if (!pilotCheckbox || typeof windowRef.togglePilotCamera !== 'function') return false;

        event.preventDefault();
        const nextState = !pilotCheckbox.checked;
        pilotCheckbox.checked = nextState;
        windowRef.togglePilotCamera(nextState);
        return true;
    }
    function handleFocusSelected(event) {
        const key = String(event.key || '').toLowerCase();
        if (event.shiftKey || key !== 'f') return false;

        const selectedUUIDs = getSelectedObjectUUIDs() || [];
        const engine = getEngine();
        if (!engine || !engine.editorCamera || selectedUUIDs.length === 0) return false;

        const combinedBox = new THREERef.Box3();
        const objectBox = new THREERef.Box3();
        const worldPosition = new THREERef.Vector3();
        let hasTargets = false;

        selectedUUIDs.forEach((uuid) => {
            const go = engine.gameObjects && engine.gameObjects.find((g) => g.uuid === uuid);
            if (!go || !go.mesh) return;

            hasTargets = true;
            go.mesh.updateMatrixWorld(true);
            objectBox.setFromObject(go.mesh);

            if (!objectBox.isEmpty()) {
                combinedBox.union(objectBox);
                return;
            }

            // Empty objects (or objects without renderable geometry)
            // still need a valid focus target.
            go.mesh.getWorldPosition(worldPosition);
            combinedBox.expandByPoint(worldPosition);
        });

        if (hasTargets && !combinedBox.isEmpty()) {
            engine.editorCamera.focus(combinedBox);
            return true;
        }

        return false;
    }

    function setObjectViewportVisibility(go) {
        if (!go || !go.mesh) return;
        go.mesh.visible = go.enabled !== false && !go.invisible;
    }

    function syncVisibilityUi(changed) {
        if (!changed) return;
        if (typeof windowRef.markSceneDirty === 'function') windowRef.markSceneDirty();
        refreshOutliner();
        refreshInspector();
        updateInspectorValues();
    }

    function handleVisibilityHotkeys(event) {
        const key = String(event.key || '').toLowerCase();
        if (key !== 'h') return false;
        if (event.ctrlKey || event.metaKey || event.shiftKey) return false;

        const engine = getEngine();
        if (!engine || !Array.isArray(engine.gameObjects)) return false;

        event.preventDefault();

        if (event.altKey) {
            let changed = false;
            engine.gameObjects.forEach((go) => {
                if (!go || !go.invisible) return;
                go.invisible = false;
                setObjectViewportVisibility(go);
                changed = true;
            });
            syncVisibilityUi(changed);
            return true;
        }

        const selectedUUIDs = getSelectedObjectUUIDs() || [];
        if (selectedUUIDs.length === 0) return true;

        const selectedObjects = selectedUUIDs
            .map((uuid) => engine.gameObjects.find((go) => go.uuid === uuid))
            .filter(Boolean);
        if (selectedObjects.length === 0) return true;

        const shouldHide = selectedObjects.some((go) => !go.invisible);
        let changed = false;
        selectedObjects.forEach((go) => {
            if (go.invisible === shouldHide) return;
            go.invisible = shouldHide;
            setObjectViewportVisibility(go);
            changed = true;
        });
        syncVisibilityUi(changed);
        return true;
    }

    function handleViewportSelectionLockHotkeys(event) {
        const key = String(event.key || '').toLowerCase();
        if (key !== 'l') return false;
        if (event.ctrlKey || event.metaKey || event.shiftKey) return false;

        const engine = getEngine();
        if (!engine || !Array.isArray(engine.gameObjects)) return false;

        event.preventDefault();

        if (event.altKey) {
            let changed = false;
            engine.gameObjects.forEach((go) => {
                if (!go || !go.editorUnpickable) return;
                go.editorUnpickable = false;
                changed = true;
            });
            syncVisibilityUi(changed);
            return true;
        }

        const selectedUUIDs = getSelectedObjectUUIDs() || [];
        if (selectedUUIDs.length === 0) return true;

        const selectedObjects = selectedUUIDs
            .map((uuid) => engine.gameObjects.find((go) => go.uuid === uuid))
            .filter(Boolean);
        if (selectedObjects.length === 0) return true;

        const shouldRestrict = selectedObjects.some((go) => !go.editorUnpickable);
        let changed = false;
        selectedObjects.forEach((go) => {
            if (go.editorUnpickable === shouldRestrict) return;
            go.editorUnpickable = shouldRestrict;
            changed = true;
        });
        syncVisibilityUi(changed);
        return true;
    }

    function handleDelete(event) {
        if (event.key !== 'Delete') return false;

        const layoutMgr = getLayoutManager();
        const hoveredType = layoutMgr && layoutMgr.hoveredPanel ? layoutMgr.hoveredPanel.type : null;
        if (hoveredType === 'logiceditor' || hoveredType === 'scripteditor') return false;

        const selectedFilePaths = getSelectedFilePaths() || [];
        if (selectedFilePaths.length > 0) {
            event.preventDefault();
            if (typeof windowRef.uiDeleteFile === 'function') windowRef.uiDeleteFile(selectedFilePaths[0]);
            return true;
        }

        const selectedUUIDs = getSelectedObjectUUIDs() || [];
        const engine = getEngine();
        const history = getHistory();
        if (!engine || !history || selectedUUIDs.length === 0) return false;

        if (selectedUUIDs.length === 1) {
            if (DeleteObjectCommand) {
                const cmd = new DeleteObjectCommand(engine, selectedUUIDs[0]);
                history.execute(cmd);
                return true;
            }
            return false;
        }

        if (DeleteObjectCommand && CompositeCommand) {
            const subCommands = selectedUUIDs.map((uuid) => new DeleteObjectCommand(engine, uuid));
            const composite = new CompositeCommand('Delete Multiple Objects', subCommands);
            history.execute(composite);
            clearSelection(false);
            return true;
        }

        return false;
    }

    function handleFileClipboard(event) {
        if (!(event.ctrlKey || event.metaKey)) return false;

        const key = String(event.key || '').toLowerCase();
        const selectedFilePaths = getSelectedFilePaths() || [];

        if (key === 'c' && selectedFilePaths.length > 0) {
            event.preventDefault();
            if (typeof windowRef.uiCopy === 'function') windowRef.uiCopy(selectedFilePaths[0]);
            return true;
        }

        if (key === 'x' && selectedFilePaths.length > 0) {
            event.preventDefault();
            if (typeof windowRef.uiCut === 'function') windowRef.uiCut(selectedFilePaths[0]);
            return true;
        }

        if (key === 'v') {
            const browserElement = documentRef.getElementById('browser-content');
            const clipboard = getClipboard();
            if (browserElement && browserElement.dataset.currentPath && clipboard) {
                event.preventDefault();
                if (typeof windowRef.uiPaste === 'function') windowRef.uiPaste(browserElement.dataset.currentPath);
                return true;
            }
        }

        return false;
    }

    function handleFileRename(event) {
        if (!event || event.key !== 'F2') return false;
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return false;

        const selectedFilePaths = getSelectedFilePaths() || [];
        if (selectedFilePaths.length === 0) return false;

        event.preventDefault();
        event.stopPropagation();
        if (typeof windowRef.uiRenameFile === 'function') {
            windowRef.uiRenameFile(selectedFilePaths[0]);
            return true;
        }
        return false;
    }

    function handleDuplicate(event) {
        const key = String(event.key || '').toLowerCase();
        if (!(event.shiftKey && key === 'd')) return false;

        const layoutMgr = getLayoutManager();
        const hoveredType = layoutMgr && layoutMgr.hoveredPanel ? String(layoutMgr.hoveredPanel.type || '').toLowerCase() : '';
        if (hoveredType === 'logiceditor' || hoveredType === 'scripteditor') return false;

        const logicSystem = windowRef.logicSystemInstance || null;
        const logicContainer = logicSystem && logicSystem.container ? logicSystem.container : null;
        const activeElement = documentRef.activeElement || null;
        if (logicContainer && activeElement && typeof logicContainer.contains === 'function' && logicContainer.contains(activeElement)) {
            return false;
        }

        event.preventDefault();
        const selectedUUIDs = getSelectedObjectUUIDs() || [];
        const engine = getEngine();
        const history = getHistory();
        if (!engine || !history || !DuplicateObjectCommand || selectedUUIDs.length === 0) return false;

        if (selectedUUIDs.length === 1) {
            const cmd = new DuplicateObjectCommand(engine, selectedUUIDs[0]);
            history.execute(cmd);
            return true;
        }

        if (CompositeCommand) {
            const commands = selectedUUIDs.map((uuid) => new DuplicateObjectCommand(engine, uuid));
            history.execute(new CompositeCommand('Duplicate Multiple Objects', commands));
            const duplicatedUUIDs = commands
                .map((command) => command && command.newObjectUUID)
                .filter(Boolean);
            if (duplicatedUUIDs.length > 0 && typeof windowRef.applySelectionState === 'function') {
                windowRef.applySelectionState(duplicatedUUIDs);
            }
            return true;
        }

        const duplicatedUUIDs = [];
        selectedUUIDs.forEach((uuid) => {
            const cmd = new DuplicateObjectCommand(engine, uuid);
            history.execute(cmd);
            if (cmd.newObjectUUID) duplicatedUUIDs.push(cmd.newObjectUUID);
        });
        if (duplicatedUUIDs.length > 0 && typeof windowRef.applySelectionState === 'function') {
            windowRef.applySelectionState(duplicatedUUIDs);
        }
        return true;
    }

    function handleTransformReset(event) {
        if (!event.shiftKey) return false;

        const key = String(event.key || '').toLowerCase();
        if (key !== 'w' && key !== 'e' && key !== 'r') return false;

        const selectedUUID = getSingleSelectedUUID();
        const engine = getEngine();
        const history = getHistory();
        if (!selectedUUID || !engine || !history || !SetTransformCommand) return false;

        const go = engine.gameObjects && engine.gameObjects.find((g) => g.uuid === selectedUUID);
        if (!go) return false;

        event.preventDefault();

        const beforeTransform = captureTransform(go);
        if (!beforeTransform) return false;

        if (key === 'w') go.position.set(0, 0, 0);
        if (key === 'e') go.rotation.set(0, 0, 0);
        if (key === 'r') go.scale.set(1, 1, 1);

        const afterTransform = captureTransform(go);
        if (!afterTransform) return false;

        const cmd = new SetTransformCommand(engine, go.uuid, beforeTransform, afterTransform);
        history.execute(cmd);

        const activeGizmo = getActiveGizmo();
        if (activeGizmo && activeGizmo.target === go.mesh) {
            activeGizmo.updatePosition(getIsLocal());
        }
        updateInspectorValues();
        return true;
    }

    function handleKeyDown(event) {
        if (!event) return;
        if (handleSaveProjectHotkey(event)) return;
        if (isTypingInInput()) return;
        if (shouldBlockForViewportNavigation(event)) return;

        if (handleUndoRedo(event)) return;
        if (handleSelectedCameraViewShortcut(event)) return;
        handleModeHotkeys(event);
        if (handleFocusSelected(event)) return;
        if (handleVisibilityHotkeys(event)) return;
        if (handleViewportSelectionLockHotkeys(event)) return;

        if (handleDelete(event)) return;
        if (handleFileRename(event)) return;
        if (handleFileClipboard(event)) return;
        if (handleDuplicate(event)) return;
        handleTransformReset(event);
    }

    windowRef.addEventListener('keydown', handleKeyDown);

    const controller = {
        handleKeyDown,
        dispose() {
            windowRef.removeEventListener('keydown', handleKeyDown);
        }
    };

    windowRef.__editorHotkeysController = controller;
    setEditorContextValue('editorHotkeysController', controller);
    return controller;
}




