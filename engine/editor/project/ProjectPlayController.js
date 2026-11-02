import { setEditorContextValue } from '../app/EditorContext.js?v=1';
import { clearEditorConsoleOnPlay } from '../ui/EditorConsolePreferences.js?v=1';
import { compilePythonProjectForPlay } from './PythonPlayCompilation.js?v=1';

export function createProjectPlayController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;

    if (!windowRef) return null;
    if (windowRef.__projectPlayController) return windowRef.__projectPlayController;

    const getProjectRoot = () => (typeof options.getProjectRoot === 'function' ? options.getProjectRoot() : (windowRef.projectRoot || ''));
    const saveProject = async (...args) => {
        if (typeof options.saveProject === 'function') return options.saveProject(...args);
        if (typeof windowRef.saveProject === 'function') return windowRef.saveProject(...args);
        return undefined;
    };
    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getGameControllerData = () => (typeof options.getGameControllerData === 'function' ? options.getGameControllerData() : (windowRef.gcData || {}));

    function revealEditorPanel(type) {
        const layoutManager = windowRef.layoutMgr;
        if (!layoutManager) return null;
        if (typeof layoutManager.revealPanel === 'function') return layoutManager.revealPanel(type);
        if (typeof layoutManager.openPanel === 'function') return layoutManager.openPanel(type);
        return null;
    }

    const showToast = (...args) => {
        if (typeof options.showToast === 'function') {
            options.showToast(...args);
            return;
        }
        if (typeof windowRef.showToast === 'function') windowRef.showToast(...args);
    };

    function shouldStartExternalPlay(playRequest = null) {
        if (!playRequest || typeof playRequest !== 'object') return false;
        if (typeof playRequest.inEditor === 'boolean') return !playRequest.inEditor;
        if (typeof playRequest.external === 'boolean') return playRequest.external;
        if (playRequest.event && typeof playRequest.event === 'object') {
            return !!playRequest.event.altKey;
        }
        if ('altKey' in playRequest) {
            return !!playRequest.altKey;
        }
        return false;
    }

    function isPrefabEditModeActive() {
        return !!(windowRef.isPrefabEditMode || windowRef.editingPrefabPath);
    }

    function blockPlayWhileEditingPrefab() {
        if (!isPrefabEditModeActive()) return false;
        showToast('Exit prefab edit mode before playing the game.', 'warning');
        return true;
    }

    async function compilePythonScriptsBeforePlay(projectRoot) {
        const progressToast = windowRef.showProgressToast?.('Checking Python scripts... 0%');
        let result;
        try {
            result = await compilePythonProjectForPlay(windowRef, projectRoot, (progress) => {
                const total = Math.max(0, Number(progress.total) || 0);
                const completed = Math.max(0, Math.min(total, Number(progress.completed) || 0));
                const percent = total > 0 ? Math.round(completed / total * 100) : 100;
                const current = String(progress.current || '').split('/').pop();
                const count = total > 0 ? ` (${completed}/${total})` : '';
                const filename = current && completed < total ? ` — ${current}` : '';
                const action = progress.phase === 'compiling' ? 'Compiling' : 'Checking';
                progressToast?.setProgress(percent, `${action} Python scripts... ${percent}%${count}${filename}`);
            });
        } finally {
            progressToast?.close();
        }
        if (result.status === 'compiled') return true;
        const firstError = Array.isArray(result.errors) && result.errors.length > 0 ? result.errors[0] : null;
        showToast(firstError?.error || result.error || 'Python compilation failed.', 'error');
        return false;
    }

    async function saveBeforePlay() {
        try {
            return await saveProject({ silentToast: true }) !== false;
        } catch (error) {
            console.error('Auto-save before Play failed:', error);
            showToast('Could not save the project before Play.', 'error');
            return false;
        }
    }

    async function playGameExternal() {
        if (blockPlayWhileEditingPrefab()) return;

        const projectRoot = getProjectRoot();
        if (!projectRoot) {
            showToast('No project open!', 'error');
            return;
        }

        const engine = getEngine();
        if (engine && engine.isPlaying) {
            const stopped = await stopGameInEditor();
            if (!stopped) return;
        }

        clearEditorConsoleOnPlay(windowRef);
        windowRef.__meshEditController?.exit?.();
        windowRef.uiActionEditorPrepareForGameplay?.();

        if (!await saveBeforePlay()) return;

        try {
            if (!await compilePythonScriptsBeforePlay(projectRoot)) return;
            // Read gameController.json to get initial scene
            const gcPath = projectRoot + '/gameController.json';
            const res = await windowRef.fetch('/fs/read?path=' + encodeURIComponent(gcPath));

            let initialScene = 'scenes/mainScene.scene';
            if (res.ok) {
                const gcData = await res.json();
                initialScene = gcData.initialScene || 'scenes/mainScene.scene';
            }

            // Open game window with rendering parameters
            const latestEngine = getEngine();
            const showFPS = (latestEngine && latestEngine.showFPS) ? '&showFPS=true' : '';
            const showColliders = (latestEngine && latestEngine.debugDrawer && latestEngine.debugDrawer.enabled) ? '&showColliders=true' : '';
            const gc = getGameControllerData() || {};
            const width = gc.windowWidth || 1280;
            const height = gc.windowHeight || 720;
            const internalRes = gc.internalRes || 1.0;
            const fpsLimit = gc.fpsLimit || 0;
            const aa = gc.antialias !== undefined ? gc.antialias : true;
            const mip = gc.useMipmaps !== undefined ? gc.useMipmaps : true;
            const uiMip = gc.useInterfaceMipmaps !== undefined ? gc.useInterfaceMipmaps : true;
            const vs = gc.vsync !== undefined ? gc.vsync : true;

            const renderParams = `&res=${internalRes}&fps=${fpsLimit}&aa=${aa}&mip=${mip}&uimip=${uiMip}&vs=${vs}`;
            const scenePath = projectRoot + '/' + initialScene;
            const cacheBust = `&cv=${Date.now()}`;
            const gameUrl = `game.html?scene=${encodeURIComponent(scenePath)}&project=${encodeURIComponent(projectRoot)}${showFPS}${showColliders}${renderParams}${cacheBust}`;
            windowRef.open(gameUrl, 'EDGEGame', `width=${width},height=${height},noopener`);
        } catch (error) {
            console.error('Error starting game:', error);
            showToast('Error starting game: ' + error, 'error');
        }
    }

    async function playGameInEditor() {
        if (blockPlayWhileEditingPrefab()) return false;

        const projectRoot = getProjectRoot();
        if (!projectRoot) {
            showToast('No project open!', 'error');
            return false;
        }

        revealEditorPanel('viewport');

        const engine = getEngine();
        if (engine && engine.isPlaying) return true;

        try {
            windowRef.__meshEditController?.exit?.();
            windowRef.uiActionEditorPrepareForGameplay?.();
            if (!await saveBeforePlay()) return false;
            if (!await compilePythonScriptsBeforePlay(projectRoot)) return false;
            windowRef.editorIKController?.suspend?.();
            if (typeof windowRef.startEditorSimulation === 'function') {
                await windowRef.startEditorSimulation();
                return true;
            }
            if (typeof windowRef.toggleSimulation === 'function') {
                await windowRef.toggleSimulation();
                return true;
            }
        } catch (error) {
            windowRef.editorIKController?.resume?.();
            console.error('Error starting in-editor game:', error);
            showToast('Error starting in-editor game: ' + error, 'error');
            return false;
        }
        windowRef.editorIKController?.resume?.();
        return false;
    }

    async function stopGameInEditor() {
        const engine = getEngine();
        if (!engine || !engine.isPlaying) return true;

        try {
            if (typeof windowRef.stopEditorSimulation === 'function') {
                await windowRef.stopEditorSimulation();
                windowRef.editorIKController?.resume?.();
                windowRef.uiActionEditorRefreshPropertyPreview?.();
                return true;
            }
            if (typeof windowRef.toggleSimulation === 'function') {
                await windowRef.toggleSimulation();
                windowRef.editorIKController?.resume?.();
                windowRef.uiActionEditorRefreshPropertyPreview?.();
                return true;
            }
        } catch (error) {
            windowRef.editorIKController?.resume?.();
            console.error('Error stopping in-editor game:', error);
            showToast('Error stopping in-editor game: ' + error, 'error');
            return false;
        }
        return false;
    }

    async function playGame(playRequest = null) {
        if (shouldStartExternalPlay(playRequest)) {
            await playGameExternal();
            return;
        }
        const engine = getEngine();
        if (engine && engine.isPlaying) {
            await stopGameInEditor();
            return;
        }
        await playGameInEditor();
    }

    const controller = {
        playGameExternal,
        playGameInEditor,
        stopGameInEditor,
        playGame,
        installGlobals() {
            windowRef.playGame = playGame;
            windowRef.playGameExternal = playGameExternal;
            windowRef.playGameInEditor = playGameInEditor;
            windowRef.stopGameInEditor = stopGameInEditor;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__projectPlayController = controller;
    setEditorContextValue('projectPlayController', controller);
    return controller;
}


