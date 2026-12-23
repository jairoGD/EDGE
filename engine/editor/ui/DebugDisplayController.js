import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import { GUIManager } from '../../core/GUIManager.js?v=202';
import { clearEditorConsoleOnPlay } from './EditorConsolePreferences.js?v=1';
import { getActiveTransformTool, restoreActiveTransformTool } from '../gizmos/ActiveTransformTool.js?v=1';

export function createDebugDisplayController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;

    if (!windowRef || !documentRef) return null;
    if (windowRef.__debugDisplayController) return windowRef.__debugDisplayController;

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getLayoutManager = () => (typeof options.getLayoutManager === 'function' ? options.getLayoutManager() : windowRef.layoutMgr);
    const refreshOutliner = () => {
        if (typeof options.refreshOutliner === 'function') {
            options.refreshOutliner();
            return;
        }
        if (typeof windowRef.refreshOutliner === 'function') windowRef.refreshOutliner();
    };
    const refreshInspector = () => {
        if (typeof options.refreshInspector === 'function') {
            options.refreshInspector();
            return;
        }
        if (typeof windowRef.refreshInspector === 'function') windowRef.refreshInspector();
    };
    const refreshDebugPanel = () => {
        if (typeof options.refreshDebugPanel === 'function') {
            options.refreshDebugPanel();
            return;
        }
        if (typeof windowRef.refreshDebugPanel === 'function') windowRef.refreshDebugPanel();
    };

    let simulationSession = null;
    let simulationTransitionInProgress = false;

    function syncViewportTransformControlsState(isPlaying = !!getEngine()?.isPlaying) {
        const playing = !!isPlaying;
        const documentElement = documentRef.documentElement;
        if (documentElement?.classList && typeof documentElement.classList.toggle === 'function') {
            documentElement.classList.toggle('EDGE-editor-play-mode', playing);
        }

        const controls = documentRef.getElementById('viewport-transform-controls');
        if (controls && typeof controls.setAttribute === 'function') {
            controls.setAttribute('aria-hidden', String(playing));
        }
    }

    function syncMainPlayButtonState(isPlaying = !!getEngine()?.isPlaying) {
        const playing = !!isPlaying;
        syncViewportTransformControlsState(playing);

        const playButton = documentRef.getElementById('toolbar-main-play')
            || (typeof documentRef.querySelector === 'function'
                ? documentRef.querySelector('.toolbar-main-play')
                : null);
        if (!playButton) return;

        const icon = playButton.querySelector('.toolbar-play-icon');
        const label = playButton.querySelector('.toolbar-play-label');
        if (icon) icon.textContent = playing ? '\u25A0' : '\u25B6';
        if (label) label.textContent = playing ? 'Stop' : 'Play';
        playButton.classList.toggle('is-playing', playing);
        playButton.setAttribute('aria-pressed', String(playing));
        playButton.setAttribute('aria-label', playing ? 'Stop Game' : 'Play Game');
        playButton.title = playing
            ? 'Stop Game In Editor'
            : 'Play Game In Editor (Alt: New Window)';
    }

    function setSimulationToggleBusy(isBusy) {
        const simToggle = documentRef.getElementById('chk-simulate-physics');
        if (simToggle) simToggle.disabled = !!isBusy;
        const playButton = documentRef.getElementById('toolbar-main-play')
            || (typeof documentRef.querySelector === 'function'
                ? documentRef.querySelector('.toolbar-main-play')
                : null);
        if (playButton) {
            playButton.disabled = !!isBusy;
            playButton.setAttribute('aria-busy', String(!!isBusy));
        }
    }

    function forceRestoreEditorCursorState(engine) {
        if (typeof document !== 'undefined') {
            document.documentElement?.classList.remove('EDGE-hide-system-cursor');
            document.documentElement?.classList.remove('EDGE-editor-play-cursor-lock');
            if (document.body?.style) {
                document.body.style.removeProperty('cursor');
            }
        }

        const canvas = engine?.input?.canvas || engine?.renderer?.domElement || null;
        if (canvas?.style) {
            canvas.style.removeProperty('cursor');
        }

        const runtimeRoot = typeof document !== 'undefined'
            ? document.getElementById('EDGE-runtime-gui-root')
            : null;
        if (runtimeRoot?.style) {
            runtimeRoot.style.removeProperty('cursor');
        }

        const runtimeCursor = typeof document !== 'undefined'
            ? document.getElementById('EDGE-runtime-cursor')
            : null;
        if (runtimeCursor?.style) {
            runtimeCursor.style.display = 'none';
            runtimeCursor.style.transform = 'translate3d(-9999px, -9999px, 0)';
        }

        if (
            typeof document !== 'undefined'
            && typeof document.exitPointerLock === 'function'
            && canvas
            && document.pointerLockElement === canvas
        ) {
            try {
                document.exitPointerLock();
            } catch (_error) {
                // ignore pointer lock release errors
            }
        }
    }

    function captureSelectionUUIDs() {
        if (typeof windowRef.getSelectedObjectUUIDs === 'function') {
            const selected = windowRef.getSelectedObjectUUIDs();
            return Array.isArray(selected) ? selected.filter((uuid) => typeof uuid === 'string' && uuid) : [];
        }
        const fallback = windowRef.selectedObjectUUID;
        return typeof fallback === 'string' && fallback ? [fallback] : [];
    }

    function restoreSelectionUUIDs(uuids = []) {
        const engine = getEngine();
        if (!engine || !Array.isArray(engine.gameObjects)) return;

        const availableUUIDs = new Set(engine.gameObjects.map((go) => go && go.uuid).filter((uuid) => typeof uuid === 'string' && uuid));
        const validSelection = (Array.isArray(uuids) ? uuids : []).filter((uuid) => availableUUIDs.has(uuid));

        if (typeof windowRef.applySelectionState === 'function') {
            windowRef.applySelectionState(validSelection);
            return;
        }

        if (typeof windowRef.selectGameObject === 'function') {
            if (validSelection.length === 1) {
                windowRef.selectGameObject(validSelection[0], false, false);
            }
        }
    }

    function clearSelectionForSimulation() {
        if (typeof windowRef.applySelectionState === 'function') {
            windowRef.applySelectionState([]);
            return;
        }
        if (typeof windowRef.clearSelection === 'function') {
            windowRef.clearSelection(false);
        }
    }

    function cloneGameControllerGlobalVariables() {
        const variables = Array.isArray(windowRef.gcData?.globalVars)
            ? windowRef.gcData.globalVars
            : [];
        if (typeof globalThis.structuredClone === 'function') {
            try {
                return globalThis.structuredClone(variables);
            } catch (_error) {
                // Fall through to the JSON clone used for serializable editor data.
            }
        }
        try {
            return JSON.parse(JSON.stringify(variables));
        } catch (_error) {
            return variables.map((variable) => ({ ...variable }));
        }
    }

    function restoreGameControllerGlobalVariables(snapshot) {
        if (!Array.isArray(snapshot)) return;
        if (!windowRef.gcData || typeof windowRef.gcData !== 'object') windowRef.gcData = {};
        windowRef.gcData.globalVars = snapshot;
    }

    function applySceneInitialCameraForSimulation(engine, preferredCameraName = '') {
        if (!engine) return;
        if (typeof engine.activateSceneCamera === 'function') {
            engine.activateSceneCamera(preferredCameraName, {
                fallbackToFirst: true,
                keepExistingSceneCamera: false
            });
        }
    }

    function resetEditorCameraInputState(engine) {
        const editorCamera = engine && engine.editorCamera ? engine.editorCamera : null;
        if (!editorCamera) return;

        editorCamera.isOrbiting = false;
        editorCamera.isPanning = false;
        editorCamera.isRightMouseNavigationButtonDown = false;
        editorCamera._lookNavigationMouseButton = null;
        if (typeof editorCamera._clearKeyboardNavigationState === 'function') {
            editorCamera._clearKeyboardNavigationState();
        }
    }

    function showRuntimeGUIRoot() {
        if (typeof document === 'undefined') return;
        const runtimeRoot = document.getElementById('EDGE-runtime-gui-root');
        if (!runtimeRoot || !runtimeRoot.style) return;
        runtimeRoot.style.display = 'block';
        runtimeRoot.style.pointerEvents = 'none';
    }

    function resetRuntimeCursorStateForSimulation(engine) {
        const manager = engine && engine.guiManager ? engine.guiManager : null;
        if (!manager) return;

        try {
            if (typeof manager.setCursorVisible === 'function') {
                manager.setCursorVisible(true);
            }
            if (typeof manager.setCursor === 'function') {
                manager.setCursor('');
            }
            if (typeof manager.syncSystemCursorVisibility === 'function') {
                manager.syncSystemCursorVisibility();
            }
            if (typeof manager.refreshCursorElement === 'function') {
                manager.refreshCursorElement();
            }
        } catch (_error) {
            // Keep simulation start resilient even if cursor reset fails.
        }
    }

    function clearRuntimeProjectScriptCache(engine) {
        if (!engine) return;
        const cache = engine.projectScriptCache;
        if (cache && typeof cache.clear === 'function') {
            cache.clear();
        }
    }

    function hideRuntimeGUIRoot() {
        if (typeof document === 'undefined') return;
        const runtimeRoot = document.getElementById('EDGE-runtime-gui-root');
        if (!runtimeRoot || !runtimeRoot.style) return;
        runtimeRoot.style.display = 'none';
        runtimeRoot.style.pointerEvents = 'none';
    }

    function getSimulationRuntimeContainer() {
        if (typeof options.getViewportHost === 'function') {
            const host = options.getViewportHost();
            if (host && typeof host.getBoundingClientRect === 'function') {
                return host;
            }
        }

        const viewportPanels = Array.from(documentRef.querySelectorAll('#panel-viewport-container'));
        const visibleViewport = viewportPanels.find((panel) => {
            if (!panel || typeof panel.getBoundingClientRect !== 'function') return false;
            const rect = panel.getBoundingClientRect();
            return rect.width > 4 && rect.height > 4;
        });
        if (visibleViewport) return visibleViewport;

        const canvas = documentRef.querySelector('#gl-canvas');
        if (canvas && typeof canvas.closest === 'function') {
            const ownerViewport = canvas.closest('#panel-viewport-container');
            if (ownerViewport) return ownerViewport;
        }
        if (canvas) return canvas;
        return documentRef.getElementById('panel-viewport-container') || null;
    }

    function ensureRuntimeGUIManagerForSimulation(engine) {
        if (!engine) return null;
        if (!engine.guiManager) {
            engine.guiManager = new GUIManager(engine);
            if (typeof engine.guiManager.applyInterfaceMipmapSetting === 'function') {
                engine.guiManager.applyInterfaceMipmapSetting(engine.useInterfaceMipmaps);
            }
        }
        const runtimeContainer = getSimulationRuntimeContainer();
        const runtimeRectResolver = () => {
            if (engine && typeof engine.getRenderViewportRect === 'function') {
                const renderViewport = engine.getRenderViewportRect();
                if (renderViewport && renderViewport.width > 0 && renderViewport.height > 0) {
                    return renderViewport;
                }
            }
            const host = getSimulationRuntimeContainer();
            if (host && typeof host.getBoundingClientRect === 'function') {
                return host.getBoundingClientRect();
            }
            const canvas = documentRef.querySelector('#gl-canvas');
            if (canvas && typeof canvas.getBoundingClientRect === 'function') {
                return canvas.getBoundingClientRect();
            }
            return null;
        };
        if (typeof engine.guiManager.setRuntimeContainerRectResolver === 'function') {
            engine.guiManager.setRuntimeContainerRectResolver(runtimeRectResolver);
        }
        if (typeof engine.guiManager.setRuntimeContainerElement === 'function') {
            engine.guiManager.setRuntimeContainerElement(runtimeContainer || null);
        }
        showRuntimeGUIRoot();
        return engine.guiManager;
    }

    function restoreEditorViewportCameraBinding(engine, session = null) {
        if (!engine || !engine.editorCamera) return;

        if (session && session.editorCameraTargetBeforePlay) {
            engine.editorCamera.camera = session.editorCameraTargetBeforePlay;
        }

        if (engine.editorCamera.camera) {
            engine.camera = engine.editorCamera.camera;
        }

        if (engine.camera && engine.camera.layers && typeof engine.camera.layers.enable === 'function') {
            engine.camera.layers.enable(1);
        }

        if (typeof engine._syncActiveCameraDependencies === 'function') {
            engine._syncActiveCameraDependencies();
        }

        if (typeof engine.editorCamera._updateSpherical === 'function') {
            engine.editorCamera._updateSpherical();
            if (engine.editorCamera.targetEnd && engine.editorCamera.target) {
                engine.editorCamera.targetEnd.copy(engine.editorCamera.target);
            }
            if (engine.editorCamera.sphericalEnd && engine.editorCamera.spherical) {
                engine.editorCamera.sphericalEnd.copy(engine.editorCamera.spherical);
            }
        }

        resetEditorCameraInputState(engine);
    }

    async function startSimulation(engine) {
        windowRef.__meshEditController?.exit?.();
        clearEditorConsoleOnPlay(windowRef);
        const snapshot = engine.toJSON();
        simulationSession = {
            sceneSnapshotText: JSON.stringify(snapshot),
            terrainDensitySnapshots: new Map((engine.gameObjects || [])
                .filter((object) => object?.type === 'Terrain' && typeof object.captureDensity === 'function')
                .map((terrain) => [terrain.uuid, terrain.captureDensity()])),
            gameControllerGlobalVarsSnapshot: cloneGameControllerGlobalVariables(),
            selectedUUIDs: captureSelectionUUIDs(),
            lockedInspectorUUID: windowRef.lockedInspectorUUID || null,
            wasSceneDirty: typeof windowRef.getIsSceneDirty === 'function' ? !!windowRef.getIsSceneDirty() : null,
            currentSceneInitialCamera: windowRef.currentSceneInitialCamera || '',
            editorCameraTargetBeforePlay: engine.editorCamera ? engine.editorCamera.camera : null,
            activeTransformTool: getActiveTransformTool(windowRef)
        };

        clearSelectionForSimulation();

        clearRuntimeProjectScriptCache(engine);
        ensureRuntimeGUIManagerForSimulation(engine);
        resetRuntimeCursorStateForSimulation(engine);
        applySceneInitialCameraForSimulation(engine, simulationSession.currentSceneInitialCamera);
        resetEditorCameraInputState(engine);

        try {
            if (typeof engine.start === 'function') {
                await engine.start();
                restoreActiveTransformTool(windowRef, simulationSession.activeTransformTool);
                return;
            }

            engine.isPlaying = true;
            if (engine.time) engine.time.reset();
            (engine.gameObjects || []).forEach((go) => {
                if (go && typeof go.initPhysicsBody === 'function') go.initPhysicsBody(engine);
            });
            restoreActiveTransformTool(windowRef, simulationSession.activeTransformTool);
        } catch (error) {
            hideRuntimeGUIRoot();
            if (engine.guiManager && typeof engine.guiManager.setRuntimeContainerRectResolver === 'function') {
                engine.guiManager.setRuntimeContainerRectResolver(null);
            }
            if (engine.guiManager && typeof engine.guiManager.setRuntimeContainerElement === 'function') {
                engine.guiManager.setRuntimeContainerElement(null);
            }
            restoreGameControllerGlobalVariables(simulationSession?.gameControllerGlobalVarsSnapshot);
            restoreActiveTransformTool(windowRef, simulationSession?.activeTransformTool);
            simulationSession = null;
            throw error;
        }
    }

    async function stopSimulationAndRestore(engine) {
        if (typeof engine.stop === 'function') {
            engine.stop();
        } else {
            engine.isPlaying = false;
        }
        forceRestoreEditorCursorState(engine);

        const session = simulationSession;
        simulationSession = null;
        restoreGameControllerGlobalVariables(session?.gameControllerGlobalVarsSnapshot);
        if (!session || !session.sceneSnapshotText) {
            restoreEditorViewportCameraBinding(engine);
            if (typeof engine.startEditor === 'function') engine.startEditor();
            if (engine.guiManager && typeof engine.guiManager.setRuntimeContainerRectResolver === 'function') {
                engine.guiManager.setRuntimeContainerRectResolver(null);
            }
            if (engine.guiManager && typeof engine.guiManager.setRuntimeContainerElement === 'function') {
                engine.guiManager.setRuntimeContainerElement(null);
            }
            hideRuntimeGUIRoot();
            return;
        }

        const sceneSnapshot = JSON.parse(session.sceneSnapshotText);
        await engine.fromJSON(sceneSnapshot);
        if (session.terrainDensitySnapshots instanceof Map) {
            (engine.gameObjects || []).forEach((object) => {
                const density = object?.type === 'Terrain'
                    ? session.terrainDensitySnapshots.get(object.uuid)
                    : null;
                if (density && typeof object.restoreDensity === 'function') object.restoreDensity(density);
            });
        }

        windowRef.currentSceneInitialCamera = session.currentSceneInitialCamera || '';
        const hasLockedUUID = typeof session.lockedInspectorUUID === 'string' && session.lockedInspectorUUID.length > 0;
        if (hasLockedUUID) {
            const hasTarget = (engine.gameObjects || []).some((go) => go && go.uuid === session.lockedInspectorUUID);
            windowRef.lockedInspectorUUID = hasTarget ? session.lockedInspectorUUID : null;
        } else {
            windowRef.lockedInspectorUUID = null;
        }

        restoreSelectionUUIDs(session.selectedUUIDs);

        if (session.wasSceneDirty === true && typeof windowRef.markSceneDirty === 'function') {
            windowRef.markSceneDirty();
        } else if (session.wasSceneDirty === false && typeof windowRef.markSceneClean === 'function') {
            windowRef.markSceneClean();
        }

        refreshOutliner();
        refreshInspector();
        restoreEditorViewportCameraBinding(engine, session);

        if (typeof engine.startEditor === 'function') {
            engine.startEditor();
        } else if (engine.loop && typeof engine.loop.start === 'function') {
            engine.loop.start();
        }
        restoreActiveTransformTool(windowRef, session.activeTransformTool);
        if (engine.guiManager && typeof engine.guiManager.setRuntimeContainerRectResolver === 'function') {
            engine.guiManager.setRuntimeContainerRectResolver(null);
        }
        if (engine.guiManager && typeof engine.guiManager.setRuntimeContainerElement === 'function') {
            engine.guiManager.setRuntimeContainerElement(null);
        }
        hideRuntimeGUIRoot();
        resetRuntimeCursorStateForSimulation(engine);
        forceRestoreEditorCursorState(engine);
    }

    async function setSimulationPlayingState(wantsPlay) {
        const engine = getEngine();
        if (!engine || simulationTransitionInProgress) {
            refreshDebugPanel();
            syncMainPlayButtonState();
            return false;
        }

        const targetPlayingState = !!wantsPlay;
        if (targetPlayingState === !!engine.isPlaying) {
            refreshDebugPanel();
            syncMainPlayButtonState();
            return true;
        }

        simulationTransitionInProgress = true;
        setSimulationToggleBusy(true);
        try {
            if (targetPlayingState) {
                await startSimulation(engine);
            } else {
                await stopSimulationAndRestore(engine);
            }
            return true;
        } catch (error) {
            console.error('Simulation toggle failed:', error);
            if (engine.runtimeConsoleBridge && typeof engine.runtimeConsoleBridge.deactivate === 'function') {
                engine.runtimeConsoleBridge.deactivate();
            }
            if (typeof windowRef.showToast === 'function') {
                windowRef.showToast('Failed to toggle simulation. See console for details.', 'error');
            }
            return false;
        } finally {
            simulationTransitionInProgress = false;
            setSimulationToggleBusy(false);
            refreshDebugPanel();
            syncMainPlayButtonState();
        }
    }

    async function startEditorSimulation() {
        return setSimulationPlayingState(true);
    }

    async function stopEditorSimulation() {
        return setSimulationPlayingState(false);
    }

    async function toggleSimulation() {
        const engine = getEngine();
        if (!engine || simulationTransitionInProgress) {
            refreshDebugPanel();
            syncMainPlayButtonState();
            return false;
        }

        const simToggle = documentRef.getElementById('chk-simulate-physics');
        const wantsPlay = simToggle ? !!simToggle.checked : !engine.isPlaying;
        return setSimulationPlayingState(wantsPlay);
    }

    function togglePhysicsDebug() {
        const engine = getEngine();
        if (!engine || !engine.debugDrawer) return;

        engine.debugDrawer.toggle();
        refreshDebugPanel();
    }

    function setViewportGizmosVisible(visible) {
        const engine = getEngine();
        if (!engine) return;
        engine.editorViewportGizmosVisible = visible === true;
        windowRef.updateGizmoVisibility?.();
        refreshDebugPanel();
    }

    function setViewportDisplayMode(mode) {
        const engine = getEngine();
        const normalizedMode = engine && typeof engine.setEditorViewportDisplayMode === 'function'
            ? engine.setEditorViewportDisplayMode(mode)
            : 'shaded';

        const select = documentRef.getElementById('sel-viewport-display-mode');
        if (select) select.value = normalizedMode;
        return normalizedMode;
    }

    function setViewportProjectionMode(mode) {
        const engine = getEngine();
        const normalizedMode = engine && typeof engine.setEditorViewportProjectionMode === 'function'
            ? engine.setEditorViewportProjectionMode(mode)
            : 'perspective';
        const select = documentRef.getElementById('sel-viewport-projection-mode');
        if (select) select.value = normalizedMode;
        const zoomRow = documentRef.getElementById('row-viewport-fisheye-zoom');
        if (zoomRow) zoomRow.hidden = normalizedMode !== 'fisheye';
        return normalizedMode;
    }

    function setViewportFisheyeZoom(value) {
        const engine = getEngine();
        const zoom = engine && typeof engine.setEditorViewportFisheyeZoom === 'function'
            ? engine.setEditorViewportFisheyeZoom(value)
            : 1;
        const input = documentRef.getElementById('inp-viewport-fisheye-zoom');
        if (input) input.value = String(zoom);
        return zoom;
    }

    function toggleShowFPS() {
        const engine = getEngine();
        if (!engine) return;

        const nextVisible = !engine.showFPS;
        if (typeof engine.setShowDebugInfo === 'function') engine.setShowDebugInfo(nextVisible);
        else engine.showFPS = nextVisible;
        const fpsEl = documentRef.getElementById('fps-counter');
        if (fpsEl) fpsEl.style.display = engine.showFPS ? 'block' : 'none';

        refreshDebugPanel();
    }

    function updateWindowsMenu() {
        const menu = documentRef.getElementById('windows-menu-content');
        const layoutMgr = getLayoutManager();
        if (!menu || !layoutMgr) return;

        const items = menu.querySelectorAll('a');
        items.forEach((item) => {
            const type = item.dataset.panelType;
            if (!type) return;
            const hasPanel = layoutMgr.hasPanelType(type);
            if (hasPanel) {
                item.style.opacity = '0.4';
                item.style.cursor = 'default';
                item.style.color = '#666';
            } else {
                item.style.opacity = '1';
                item.style.cursor = 'pointer';
                item.style.color = 'var(--editor-text)';
            }
        });
    }

    function installGlobals() {
        windowRef.toggleSimulation = toggleSimulation;
        windowRef.startEditorSimulation = startEditorSimulation;
        windowRef.stopEditorSimulation = stopEditorSimulation;
        windowRef.togglePhysicsDebug = togglePhysicsDebug;
        windowRef.setViewportGizmosVisible = setViewportGizmosVisible;
        windowRef.setViewportDisplayMode = setViewportDisplayMode;
        windowRef.setViewportProjectionMode = setViewportProjectionMode;
        windowRef.setViewportFisheyeZoom = setViewportFisheyeZoom;
        windowRef.toggleShowFPS = toggleShowFPS;
        windowRef.updateWindowsMenu = updateWindowsMenu;
    }

    const controller = {
        setSimulationPlayingState,
        startEditorSimulation,
        stopEditorSimulation,
        toggleSimulation,
        togglePhysicsDebug,
        setViewportGizmosVisible,
        setViewportDisplayMode,
        setViewportProjectionMode,
        setViewportFisheyeZoom,
        toggleShowFPS,
        updateWindowsMenu,
        syncMainPlayButtonState,
        syncViewportTransformControlsState,
        installGlobals
    };

    installGlobals();
    syncMainPlayButtonState();
    windowRef.__debugDisplayController = controller;
    setEditorContextValue('debugDisplayController', controller);
    return controller;
}
