import { Engine } from '../../core/Engine.js?v=559';
import { ActionHistory } from '../history/ActionHistory.js';
import { LayoutManager } from '../ui/PanelManager.js?v=43';
import { createPanelContent } from '../ui/Panels.js?v=341';
import { setEditorContextValue } from './EditorContext.js?v=1';
import { installEditorRuntimeProfiler } from '../profiling/EditorRuntimeProfiler.js?v=4';

const DEFAULT_LAYOUT_STORAGE_KEY = 'EDGE_editor_layout';
const LAYOUT_STORAGE_FORMAT_VERSION = 2;

function loadSavedLayout(storage, key) {
    try {
        const raw = storage && typeof storage.getItem === 'function' ? storage.getItem(key) : null;
        if (!raw) return null;

        const parsed = JSON.parse(raw);
        if (!parsed || typeof parsed !== 'object') return null;

        if (parsed.version === LAYOUT_STORAGE_FORMAT_VERSION && parsed.savedManually === true && parsed.layout && typeof parsed.layout === 'object') {
            return parsed.layout;
        }

        if (parsed.savedManually === true && parsed.layout && typeof parsed.layout === 'object') {
            return parsed.layout;
        }

        return null;
    } catch (error) {
        return null;
    }
}

function runOptional(callback, fallback) {
    if (typeof callback === 'function') return callback();
    if (typeof fallback === 'function') return fallback();
    return undefined;
}

export async function startEditorBootstrap(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;
    if (!windowRef || !documentRef) return null;

    const reportProgress = (value) => {
        if (typeof options.onProgress !== 'function') return;
        const numeric = Number(value);
        if (!Number.isFinite(numeric)) return;
        options.onProgress(Math.max(0, Math.min(100, numeric)));
    };

    if (windowRef.__editorBootstrapPromise) {
        return windowRef.__editorBootstrapPromise;
    }

    reportProgress(12);
    windowRef.__editorBootstrapPromise = (async () => {
        let rapierLoaded = false;

        try {
            reportProgress(20);
            const RAPIER = await import('../../libs/rapier.js');
            rapierLoaded = true;
            windowRef.RAPIER = RAPIER;
            reportProgress(36);

            try {
                await RAPIER.init();
            } catch (error) {
                console.error('Failed to initialize Rapier:', error);
                return null;
            }

            console.log('Rapier.js loaded!');
            reportProgress(46);

            const canvasSelector = options.canvasSelector || '#gl-canvas';
            const canvas = documentRef.querySelector(canvasSelector);
            if (!canvas) {
                console.error(`[EditorBootstrap] Canvas not found: ${canvasSelector}`);
                return null;
            }

            const editorGC = typeof options.getGameControllerData === 'function'
                ? (options.getGameControllerData() || {})
                : (windowRef.gcData || {});
            const editorAA = editorGC.antialias !== undefined ? editorGC.antialias : true;
            const editorMip = editorGC.useMipmaps !== undefined ? editorGC.useMipmaps : true;
            const editorInterfaceMip = editorGC.useInterfaceMipmaps !== undefined ? editorGC.useInterfaceMipmaps : true;

            const engine = new Engine(canvas, true, {
                antialias: editorAA,
                useMipmaps: editorMip,
                useInterfaceMipmaps: editorInterfaceMip
            });
            windowRef.engineRef = engine;
            setEditorContextValue('engine', engine);
            installEditorRuntimeProfiler(engine, { windowRef });
            reportProgress(62);

            windowRef.addEventListener('resize', () => {
                if (engine && engine.onResize) engine.onResize();
            });

            engine.initPhysics();
            runOptional(options.onRefreshDebugPanel, () => windowRef.refreshDebugPanel && windowRef.refreshDebugPanel());

            const history = new ActionHistory(50, () => {
                runOptional(options.onMarkSceneDirty, () => windowRef.markSceneDirty && windowRef.markSceneDirty());
            });
            windowRef.historyRef = history;
            setEditorContextValue('history', history);

            const layoutRootId = options.layoutRootId || 'layout-container';
            const layoutRoot = documentRef.getElementById(layoutRootId);
            if (!layoutRoot) {
                console.error(`[EditorBootstrap] Layout root not found: ${layoutRootId}`);
                return null;
            }

            const layoutMgr = new LayoutManager(layoutRoot, createPanelContent, {
                autoPersistLayout: false
            });
            windowRef.layoutMgr = layoutMgr;
            setEditorContextValue('layoutMgr', layoutMgr);

            const savedLayout = loadSavedLayout(options.storage || windowRef.localStorage, options.layoutStorageKey || DEFAULT_LAYOUT_STORAGE_KEY);
            layoutMgr.init();
            if (savedLayout) {
                layoutMgr.applyLayout(savedLayout);
            }
            reportProgress(82);

            runOptional(options.onInitGizmos, () => windowRef.initGizmos && windowRef.initGizmos());
            reportProgress(95);

            console.log('Engine initialized, waiting for scene load...');
            reportProgress(100);
            return { RAPIER, engine, history, layoutMgr };
        } catch (error) {
            if (!rapierLoaded) {
                console.error('Failed to load Rapier module:', error);
            } else {
                console.error('[EditorBootstrap] Failed to start editor:', error);
            }
            reportProgress(100);
            return null;
        }
    })();

    return windowRef.__editorBootstrapPromise;
}





























