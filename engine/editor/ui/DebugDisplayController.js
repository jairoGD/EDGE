import { setEditorContextValue } from '../app/EditorContext.js?v=1';

export function createDebugDisplayController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;

    if (!windowRef || !documentRef) return null;
    if (windowRef.__debugDisplayController) return windowRef.__debugDisplayController;

    const getEngine = () => (typeof options.getEngine === 'function' ? options.getEngine() : windowRef.engineRef);
    const getLayoutManager = () => (typeof options.getLayoutManager === 'function' ? options.getLayoutManager() : windowRef.layoutMgr);
    const refreshDebugPanel = () => {
        if (typeof options.refreshDebugPanel === 'function') {
            options.refreshDebugPanel();
            return;
        }
        if (typeof windowRef.refreshDebugPanel === 'function') windowRef.refreshDebugPanel();
    };

    function toggleSimulation() {
        const engine = getEngine();
        if (!engine) return;

        engine.isPlaying = !engine.isPlaying;
        if (engine.isPlaying && engine.time) {
            engine.time.reset();
            engine.gameObjects.forEach((go) => {
                if (go && typeof go.initPhysicsBody === 'function') go.initPhysicsBody(engine);
            });
        }

        refreshDebugPanel();
    }

    function togglePhysicsDebug() {
        const engine = getEngine();
        if (!engine || !engine.debugDrawer) return;

        engine.debugDrawer.toggle();
        refreshDebugPanel();
    }

    function toggleShowFPS() {
        const engine = getEngine();
        if (!engine) return;

        engine.showFPS = !engine.showFPS;
        if (engine.showFPS) {
            engine._lastFpsUpdate = 0;
            engine._framesSinceUpdate = 0;
            engine._cachedStatsPanelMainHtml = '';
        }

        // Per product decision, FPS counter stays hidden in editor window.
        const fpsEl = documentRef.getElementById('fps-counter');
        if (fpsEl) fpsEl.style.display = 'none';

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
        windowRef.togglePhysicsDebug = togglePhysicsDebug;
        windowRef.toggleShowFPS = toggleShowFPS;
        windowRef.updateWindowsMenu = updateWindowsMenu;
    }

    const controller = {
        toggleSimulation,
        togglePhysicsDebug,
        toggleShowFPS,
        updateWindowsMenu,
        installGlobals
    };

    installGlobals();
    windowRef.__debugDisplayController = controller;
    setEditorContextValue('debugDisplayController', controller);
    return controller;
}
