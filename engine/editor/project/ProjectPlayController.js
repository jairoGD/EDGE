import { setEditorContextValue } from '../app/EditorContext.js?v=1';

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

    const showToast = (...args) => {
        if (typeof options.showToast === 'function') {
            options.showToast(...args);
            return;
        }
        if (typeof windowRef.showToast === 'function') windowRef.showToast(...args);
    };

    async function playGame() {
        const projectRoot = getProjectRoot();
        if (!projectRoot) {
            showToast('No project open!', 'error');
            return;
        }

        // AUTO-SAVE BEFORE PLAY
        try {
            await saveProject();
        } catch (error) {
            console.error('Auto-save failed:', error);
            // Continue anyway; save flow itself reports errors/toasts.
        }

        try {
            // Read gameController.json to get initial scene
            const gcPath = projectRoot + '/gameController.json';
            const res = await windowRef.fetch('/fs/read?path=' + encodeURIComponent(gcPath));

            let initialScene = 'scenes/mainScene.scene';
            if (res.ok) {
                const gcData = await res.json();
                initialScene = gcData.initialScene || 'scenes/mainScene.scene';
            }

            // Open game window with rendering parameters
            const engine = getEngine();
            const showFPS = (engine && engine.showFPS) ? '&showFPS=true' : '';
            const showColliders = (engine && engine.debugDrawer && engine.debugDrawer.enabled) ? '&showColliders=true' : '';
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

    const controller = {
        playGame,
        installGlobals() {
            windowRef.playGame = playGame;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__projectPlayController = controller;
    setEditorContextValue('projectPlayController', controller);
    return controller;
}


