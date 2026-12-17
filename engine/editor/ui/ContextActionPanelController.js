import { setEditorContextValue } from '../app/EditorContext.js?v=1';

const CONTEXT_ACTION_SHOW_EVENT = 'editor-context-action';
const CONTEXT_ACTION_HIDE_EVENT = 'editor-context-action-hide';
const PANEL_STYLE_ID = 'editor-context-action-panel-styles';

function sanitizePositive(value, fallback, min = 1e-6) {
    const numeric = Number(value);
    if (!Number.isFinite(numeric)) return fallback;
    return Math.max(min, numeric);
}

function ensurePanelStyles(documentRef) {
    if (!documentRef) return;
    if (documentRef.getElementById(PANEL_STYLE_ID)) return;

    const style = documentRef.createElement('style');
    style.id = PANEL_STYLE_ID;
    style.textContent = `
        .editor-context-action-panel {
            position: absolute;
            left: 12px;
            bottom: 12px;
            min-width: 120px;
            max-width: 170px;
            background: var(--editor-toolbar-bg, #1e1f24);
            border: 1px solid var(--editor-border, #3a3f47);
            border-radius: 6px;
            box-shadow: 0 10px 26px rgba(0, 0, 0, 0.35);
            color: var(--editor-text, #d4d8df);
            z-index: 9400;
            pointer-events: auto;
            overflow: hidden;
        }

        .editor-context-action-panel.is-hidden {
            display: none;
        }

        .editor-context-action-header {
            width: 100%;
            height: 28px;
            border: none;
            background: transparent;
            color: inherit;
            display: flex;
            align-items: center;
            gap: 6px;
            padding: 0 8px;
            text-align: left;
            cursor: pointer;
            font-size: 12px;
        }

        .editor-context-action-header:hover {
            background: color-mix(in srgb, var(--editor-button-hover, #2d3138) 86%, transparent 14%);
        }

        .editor-context-action-chevron {
            width: 8px;
            font-size: 13px;
            color: var(--editor-text-muted, #9ca4b0);
            flex: 0 0 auto;
        }

        .editor-context-action-title {
            flex: 1 1 auto;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
        }

        .editor-context-action-body {
            border-top: 1px solid color-mix(in srgb, var(--editor-border, #3a3f47) 76%, transparent 24%);
            padding: 6px 8px 8px;
            display: block;
        }

        .editor-context-action-panel.is-collapsed .editor-context-action-body {
            display: none;
        }

        .editor-context-action-panel.is-collapsed .editor-context-action-chevron {
            transform: translateY(-1px);
        }

        .editor-context-action-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 6px;
            margin-bottom: 6px;
        }

        .editor-context-action-row:last-child {
            margin-bottom: 0;
        }

        .editor-context-action-label {
            font-size: 11px;
            color: var(--editor-text-muted, #9ca4b0);
        }

        .editor-context-action-number {
            width: 64px;
            height: 22px;
            border-radius: 4px;
            border: 1px solid var(--editor-border, #3a3f47);
            background: var(--editor-input-bg, #16181d);
            color: var(--editor-text, #d4d8df);
            padding: 1px 6px;
            box-sizing: border-box;
            font-size: 11px;
        }

        .editor-context-action-body input.editor-context-action-range {
            display: block;
            width: 100%;
            height: 16px;
            margin: 4px 0 10px;
            background: transparent;
            accent-color: var(--editor-toggle-active, #2563eb);
        }

        .editor-context-action-button {
            border: 1px solid var(--editor-border, #3a3f47);
            border-radius: 4px;
            background: var(--editor-input-bg, #16181d);
            color: inherit;
            cursor: pointer;
            font-size: 11px;
            padding: 3px 8px;
        }

    `;
    documentRef.head.appendChild(style);
}

function createSnapRenderer({ getSnapSettings, updateSnapSettings }) {
    function resolveMode(payload = {}) {
        const globalMode = globalThis.window && globalThis.window.currentMode ? globalThis.window.currentMode : '';
        const mode = String(payload.mode || globalMode || '').toLowerCase();
        if (mode === 'translate' || mode === 'rotate' || mode === 'scale') return mode;
        return 'translate';
    }

    function describeMode(mode) {
        if (mode === 'rotate') {
            return {
                title: 'Snap Rotate',
                label: 'Angle',
                min: 0.1,
                step: 1,
                suffix: 'deg',
                valueFromSettings: (settings) => ((Number(settings.rotateStep) || (Math.PI / 4)) * 180) / Math.PI,
                valueToSettings: (value) => ({ rotateStep: (Number(value) * Math.PI) / 180 })
            };
        }
        if (mode === 'scale') {
            return {
                title: 'Snap Scale',
                label: 'Scale Step',
                min: 0.001,
                step: 0.1,
                suffix: '',
                valueFromSettings: (settings) => Number(settings.scaleStep) || 1,
                valueToSettings: (value) => ({ scaleStep: Number(value) })
            };
        }
        return {
            title: 'Snap Move',
            label: 'Move Step',
            min: 0.001,
            step: 0.1,
            suffix: '',
            valueFromSettings: (settings) => Number(settings.moveStep) || 1,
            valueToSettings: (value) => ({ moveStep: Number(value) })
        };
    }

    return {
        getTitle(payload = {}) {
            return describeMode(resolveMode(payload)).title;
        },
        renderBody(bodyElement, payload = {}) {
            bodyElement.innerHTML = '';
            const mode = resolveMode(payload);
            const modeInfo = describeMode(mode);

            const row = bodyElement.ownerDocument.createElement('div');
            row.className = 'editor-context-action-row';

            const label = bodyElement.ownerDocument.createElement('span');
            label.className = 'editor-context-action-label';
            label.textContent = modeInfo.label;
            row.appendChild(label);

            const input = bodyElement.ownerDocument.createElement('input');
            input.type = 'number';
            input.min = String(modeInfo.min);
            input.step = String(modeInfo.step);
            input.className = 'editor-context-action-number';
            const settings = getSnapSettings() || {};
            const initialValue = sanitizePositive(modeInfo.valueFromSettings(settings), 1);
            input.value = String(initialValue);
            input.title = modeInfo.title;

            const commitValue = () => {
                const nextValue = sanitizePositive(input.value, initialValue);
                input.value = String(nextValue);
                updateSnapSettings(modeInfo.valueToSettings(nextValue));
            };

            input.addEventListener('change', commitValue);
            input.addEventListener('blur', commitValue);
            row.appendChild(input);

            if (modeInfo.suffix) {
                const suffix = bodyElement.ownerDocument.createElement('span');
                suffix.className = 'editor-context-action-label';
                suffix.textContent = modeInfo.suffix;
                row.appendChild(suffix);
            }
            bodyElement.appendChild(row);

        }
    };
}

export function createContextActionPanelController(options = {}) {
    const windowRef = options.windowRef || globalThis.window;
    const documentRef = options.documentRef || globalThis.document;

    if (!windowRef || !documentRef) return null;
    if (windowRef.__contextActionPanelController) return windowRef.__contextActionPanelController;

    ensurePanelStyles(documentRef);

    const getViewportHost = () => {
        if (typeof options.getViewportHost === 'function') {
            const customHost = options.getViewportHost();
            if (customHost) return customHost;
        }
        const panelViewport = documentRef.getElementById('panel-viewport-container');
        if (panelViewport) return panelViewport;
        const canvas = documentRef.querySelector('#gl-canvas');
        return canvas ? canvas.parentElement : null;
    };

    const getSnapSettings = () => {
        if (typeof options.getSnapSettings === 'function') return options.getSnapSettings();
        if (typeof windowRef.getSnapSettings === 'function') return windowRef.getSnapSettings();
        return windowRef.snapSettings || null;
    };

    const updateSnapSettings = (partial = {}) => {
        if (typeof options.updateSnapSettings === 'function') return options.updateSnapSettings(partial);
        if (typeof windowRef.updateSnapSettings === 'function') return windowRef.updateSnapSettings(partial);
        return null;
    };

    const panel = documentRef.createElement('div');
    panel.className = 'editor-context-action-panel is-hidden is-collapsed';
    panel.innerHTML = `
        <button type="button" class="editor-context-action-header">
            <span class="editor-context-action-chevron">\u25B8</span>
            <span class="editor-context-action-title">Action</span>
        </button>
        <div class="editor-context-action-body"></div>
    `;

    const headerButton = panel.querySelector('.editor-context-action-header');
    const chevron = panel.querySelector('.editor-context-action-chevron');
    const titleElement = panel.querySelector('.editor-context-action-title');
    const bodyElement = panel.querySelector('.editor-context-action-body');

    const renderers = new Map();
    const state = {
        visible: false,
        expanded: false,
        action: null,
        payload: null
    };

    function ensureMounted() {
        const host = getViewportHost();
        if (!host) return false;
        if (panel.parentElement !== host) {
            panel.remove();
            host.appendChild(panel);
        }
        return true;
    }

    function refreshPanelVisibility() {
        if (!state.visible || !state.action) {
            panel.classList.add('is-hidden');
            return;
        }
        panel.classList.remove('is-hidden');
    }

    function refreshExpandState() {
        if (state.expanded) {
            panel.classList.remove('is-collapsed');
            chevron.textContent = '\u25BE';
        } else {
            panel.classList.add('is-collapsed');
            chevron.textContent = '\u25B8';
        }
    }

    function renderCurrentAction() {
        const renderer = state.action ? renderers.get(state.action) : null;
        if (!renderer) {
            state.visible = false;
            refreshPanelVisibility();
            return;
        }

        const title = typeof renderer.getTitle === 'function'
            ? renderer.getTitle(state.payload || {})
            : String(state.action || 'Action');
        titleElement.textContent = title || 'Action';

        if (typeof renderer.renderBody === 'function') {
            renderer.renderBody(bodyElement, state.payload || {});
        } else {
            bodyElement.innerHTML = '';
        }
        refreshExpandState();
        refreshPanelVisibility();
    }

    function showAction(action, payload = {}) {
        if (!ensureMounted()) return false;
        const key = String(action || '').trim().toLowerCase();
        if (!key || !renderers.has(key)) return false;
        hide();
        state.action = key;
        state.payload = payload || {};
        state.visible = true;
        state.expanded = state.payload.expanded === true;
        renderCurrentAction();
        return true;
    }

    function hide(action = null) {
        if (!state.visible || (action && state.action !== action)) return;
        const onDismiss = state.payload?.onDismiss;
        state.visible = false;
        state.action = null;
        state.payload = null;
        bodyElement.replaceChildren();
        refreshPanelVisibility();
        onDismiss?.();
    }

    function toggleExpanded() {
        if (!state.visible) return;
        state.expanded = !state.expanded;
        refreshExpandState();
    }

    function registerActionRenderer(action, renderer) {
        const key = String(action || '').trim().toLowerCase();
        if (!key || !renderer) return;
        renderers.set(key, renderer);
    }

    registerActionRenderer('snap', createSnapRenderer({ getSnapSettings, updateSnapSettings }));

    headerButton.addEventListener('click', (event) => {
        event.stopPropagation();
        toggleExpanded();
    });
    panel.addEventListener('mousedown', (event) => event.stopPropagation());
    panel.addEventListener('click', (event) => event.stopPropagation());

    const onShowEvent = (event) => {
        const detail = event && event.detail ? event.detail : {};
        const action = detail.action || detail.type;
        showAction(action, detail);
    };
    const onHideEvent = () => hide();
    const onSelectionChanged = () => hide();
    const onOutsideViewportPointerDown = (event) => {
        if (!state.visible) return;
        const target = event?.target;
        const viewportHost = getViewportHost();
        if (target && (panel.contains(target) || viewportHost?.contains(target))) return;
        hide();
    };
    const onModeChanged = (event) => {
        if (!state.visible || state.action !== 'snap') return;
        const mode = event && event.detail ? event.detail.mode : null;
        if (!mode) return;
        state.payload = { ...(state.payload || {}), mode: mode };
        renderCurrentAction();
    };
    const onResize = () => {
        if (!state.visible) return;
        ensureMounted();
    };

    windowRef.addEventListener(CONTEXT_ACTION_SHOW_EVENT, onShowEvent);
    windowRef.addEventListener(CONTEXT_ACTION_HIDE_EVENT, onHideEvent);
    windowRef.addEventListener('edge-object-selection-changed', onSelectionChanged);
    windowRef.addEventListener('editor-transform-mode-changed', onModeChanged);
    windowRef.addEventListener('resize', onResize);
    documentRef.addEventListener?.('pointerdown', onOutsideViewportPointerDown, true);

    const controller = {
        showAction,
        hide,
        containsTarget: target => target != null && panel.contains(target),
        toggleExpanded,
        registerActionRenderer,
        installGlobals() {
            windowRef.showContextActionPanelAction = showAction;
            windowRef.hideContextActionPanel = hide;
            windowRef.registerContextActionRenderer = registerActionRenderer;
            return controller;
        }
    };

    controller.installGlobals();
    windowRef.__contextActionPanelController = controller;
    setEditorContextValue('contextActionPanelController', controller);
    return controller;
}
