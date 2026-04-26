// Panels.js
import { LogicSystem } from '../logic/LogicSystem.js?v=88';
import { createGUIEditorPanel } from './GUIEditorPanel.js?v=88';
import { createDatabasePanelContent } from './DatabaseEditorPanel.js?v=1';

const DISCLOSURE_RIGHT = '\u25B8';
const DISCLOSURE_DOWN = '\u25BE';
const MOVE_UP_ARROW = '\u25B4';
const EDITOR_CONSOLE_MAX_ENTRIES = 300;

function getEditorConsoleChannelName() {
    if (typeof window === 'undefined') return 'EDGE-editor-console:default';
    const root = String(window.projectRoot || 'default').replace(/\\/g, '/').trim().toLowerCase();
    return `EDGE-editor-console:${root || 'default'}`;
}

function ensureEditorConsoleBridge() {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return null;
    const nextChannelName = getEditorConsoleChannelName();
    if (window.__editorConsoleBridge && window.__editorConsoleBridgeName === nextChannelName) {
        return window.__editorConsoleBridge;
    }

    if (window.__editorConsoleBridge) {
        try {
            window.__editorConsoleBridge.close();
        } catch (_error) {
            // ignored
        }
        window.__editorConsoleBridge = null;
    }

    try {
        const channel = new BroadcastChannel(nextChannelName);
        channel.onmessage = (event) => {
            const payload = event && event.data ? event.data : null;
            if (!payload || !payload.type) return;
            if (payload.type === 'console-entry' && payload.entry) {
                pushEditorConsoleEntry(payload.entry);
                return;
            }
            if (payload.type === 'logic-link-trace' && payload.trace) {
                dispatchLogicLinkTrace(payload.trace);
            }
        };
        window.__editorConsoleBridge = channel;
        window.__editorConsoleBridgeName = nextChannelName;
        return channel;
    } catch (_error) {
        return null;
    }
}

function emitLogicTraceSubscription() {
    if (typeof window === 'undefined') return;
    const channel = ensureEditorConsoleBridge();
    if (!channel) return;
    const logicSystem = window.logicSystemInstance;
    if (!logicSystem || !logicSystem.currentPath) return;
    try {
        channel.postMessage({
            type: 'logic-trace-subscription',
            time: Date.now(),
            scriptPath: String(logicSystem.currentPath || '')
        });
    } catch (_error) {
        // Ignore channel send failures.
    }
}

function dispatchLogicLinkTrace(trace) {
    if (typeof window === 'undefined' || !trace) return;
    const logicSystem = window.logicSystemInstance;
    if (!logicSystem || typeof logicSystem.applyRuntimeExecutionTrace !== 'function') return;
    logicSystem.applyRuntimeExecutionTrace(trace);
}

function ensureEditorConsoleStore() {
    if (typeof window === 'undefined') return null;
    if (!window.__editorConsoleStore) {
        window.__editorConsoleStore = {
            entries: [],
            maxEntries: EDITOR_CONSOLE_MAX_ENTRIES
        };
    }
    return window.__editorConsoleStore;
}

function normalizeEditorConsoleSource(source) {
    const text = String(source || 'Runtime').trim();
    if (!text) return 'Runtime';
    if (/logic/i.test(text)) return 'Logic';
    if (/debug/i.test(text)) return 'Debug';
    return text.replace(/^EDGE\s+/i, '');
}

function normalizeEditorConsoleMessage(message) {
    return String(message || '')
        .replace(/\[EDGE Logic\]/gi, '[Logic]')
        .replace(/\[EDGE Debug\]/gi, '[Debug]')
        .replace(/\[EDGE\]/gi, '[Debug]');
}

function getEditorConsoleEntryKey(entry) {
    if (entry && entry.diagnosticKey) return String(entry.diagnosticKey);
    return [
        entry.level,
        entry.source,
        entry.message,
        entry.objectName,
        entry.scriptPath,
        entry.nodeLabel,
        entry.details
    ].join('||');
}

function upsertEditorConsoleEntry(store, entry) {
    if (!store || !entry) return;
    const key = getEditorConsoleEntryKey(entry);
    const existingIndex = Array.isArray(store.entries)
        ? store.entries.findIndex((item) => item && item.key === key)
        : -1;

    if (existingIndex >= 0) {
        const existing = store.entries[existingIndex];
        existing.count = (Number(existing.count) || 1) + (Number(entry.count) || 1);
        existing.time = entry.time;
        existing.details = entry.details || existing.details || '';
        if (existingIndex !== store.entries.length - 1) {
            store.entries.splice(existingIndex, 1);
            store.entries.push(existing);
        }
        return;
    }

    store.entries.push({
        ...entry,
        key,
        count: Math.max(1, Number(entry.count) || 1)
    });
}

function formatEditorConsoleValue(value) {
    if (value === undefined) return 'undefined';
    if (value === null) return 'null';
    if (typeof value === 'string') return value;
    if (typeof value === 'number' || typeof value === 'boolean') return String(value);
    if (value instanceof Error) return value.stack || value.message || String(value);
    if (typeof value === 'object') {
        if (value.name && typeof value.name === 'string') return value.name;
        try {
            return JSON.stringify(value);
        } catch (_error) {
            return Object.prototype.toString.call(value);
        }
    }
    return String(value);
}

function pushEditorConsoleEntry(entry) {
    const store = ensureEditorConsoleStore();
    if (!store || !entry) return;

    upsertEditorConsoleEntry(store, {
        time: Number(entry.time) || Date.now(),
        level: entry.level === 'error' ? 'error' : 'warn',
        source: normalizeEditorConsoleSource(entry.source),
        message: normalizeEditorConsoleMessage(entry.message),
        diagnosticId: entry.diagnosticId ? String(entry.diagnosticId) : '',
        diagnosticKey: entry.diagnosticKey ? String(entry.diagnosticKey) : '',
        objectName: entry.objectName ? String(entry.objectName) : '',
        scriptPath: entry.scriptPath ? String(entry.scriptPath) : '',
        nodeLabel: entry.nodeLabel ? String(entry.nodeLabel) : '',
        details: entry.details ? String(entry.details) : '',
        count: Number(entry.count) || 1
    });

    const maxEntries = Math.max(50, Number(store.maxEntries) || EDITOR_CONSOLE_MAX_ENTRIES);
    if (store.entries.length > maxEntries) {
        store.entries.splice(0, store.entries.length - maxEntries);
    }

    if (typeof window.__renderEditorConsolePanel === 'function') {
        window.__renderEditorConsolePanel();
    }
    window.dispatchEvent(new CustomEvent('editor-console-updated'));
}

function clearEditorConsoleEntries() {
    const store = ensureEditorConsoleStore();
    if (!store) return;
    store.entries.length = 0;
    if (typeof window.__renderEditorConsolePanel === 'function') {
        window.__renderEditorConsolePanel();
    }
    window.dispatchEvent(new CustomEvent('editor-console-updated'));
}

function createConsolePanel(panel) {
    ensureEditorConsoleStore();
    ensureEditorConsoleBridge();
    const container = document.createElement('div');
    container.id = 'panel-console-container';
    container.style.background = 'var(--editor-surface-1)';
    container.style.display = 'flex';
    container.style.flexDirection = 'column';
    container.style.height = '100%';

    const toolbar = document.createElement('div');
    Object.assign(toolbar.style, {
        padding: '6px 10px',
        background: 'var(--editor-surface-3)',
        borderBottom: '1px solid var(--editor-border)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '8px'
    });

    const summary = document.createElement('div');
    summary.style.display = 'flex';
    summary.style.flexDirection = 'column';
    summary.style.minWidth = '0';

    const title = document.createElement('div');
    title.textContent = 'Runtime Console';
    title.style.color = 'var(--editor-text)';
    title.style.fontSize = '11px';
    title.style.fontWeight = '700';
    summary.appendChild(title);

    const subtitle = document.createElement('div');
    subtitle.textContent = '';
    subtitle.style.color = 'var(--editor-text-soft)';
    subtitle.style.fontSize = '10px';
    subtitle.style.whiteSpace = 'nowrap';
    subtitle.style.overflow = 'hidden';
    subtitle.style.textOverflow = 'ellipsis';
    summary.appendChild(subtitle);

    toolbar.appendChild(summary);

    const toolbarActions = document.createElement('div');
    toolbarActions.style.display = 'flex';
    toolbarActions.style.alignItems = 'center';
    toolbarActions.style.gap = '8px';

    const count = document.createElement('span');
    count.style.color = 'var(--editor-text-soft)';
    count.style.fontSize = '10px';
    toolbarActions.appendChild(count);

    const clearBtn = document.createElement('button');
    clearBtn.className = 'gc-btn-small';
    clearBtn.textContent = 'Clear';
    clearBtn.onclick = () => clearEditorConsoleEntries();
    toolbarActions.appendChild(clearBtn);

    toolbar.appendChild(toolbarActions);
    container.appendChild(toolbar);

    const list = document.createElement('div');
    Object.assign(list.style, {
        flex: '1',
        overflowY: 'auto',
        padding: '8px',
        display: 'flex',
        flexDirection: 'column',
        gap: '8px',
        fontFamily: 'Consolas, Monaco, monospace'
    });
    container.appendChild(list);

    const renderEntries = () => {
        const store = ensureEditorConsoleStore();
        const entries = Array.isArray(store && store.entries) ? store.entries : [];
        count.textContent = `${entries.length} item${entries.length === 1 ? '' : 's'}`;
        const nearBottom = (list.scrollHeight - list.scrollTop - list.clientHeight) < 24;
        list.innerHTML = '';

        if (!entries.length) {
            const empty = document.createElement('div');
            empty.textContent = 'No runtime warnings or errors yet.';
            empty.style.color = 'var(--editor-text-soft)';
            empty.style.fontSize = '11px';
            empty.style.padding = '8px';
            empty.style.textAlign = 'center';
            empty.style.border = '1px dashed var(--editor-border)';
            empty.style.borderRadius = '6px';
            list.appendChild(empty);
            return;
        }

        entries.slice().reverse().forEach((entry) => {
            const row = document.createElement('div');
            Object.assign(row.style, {
                border: `1px solid ${entry.level === 'error' ? 'rgba(231, 76, 60, 0.4)' : 'rgba(241, 196, 15, 0.35)'}`,
                background: entry.level === 'error' ? 'rgba(231, 76, 60, 0.08)' : 'rgba(241, 196, 15, 0.08)',
                borderRadius: '6px',
                padding: '8px'
            });

            const meta = document.createElement('div');
            meta.style.display = 'flex';
            meta.style.alignItems = 'center';
            meta.style.gap = '8px';
            meta.style.marginBottom = '6px';
            meta.style.flexWrap = 'wrap';

            const badge = document.createElement('span');
            badge.textContent = entry.level === 'error' ? 'ERROR' : 'WARN';
            Object.assign(badge.style, {
                fontSize: '9px',
                fontWeight: '700',
                letterSpacing: '0.04em',
                color: entry.level === 'error' ? '#ffb3ab' : '#f6d365'
            });
            meta.appendChild(badge);

            const source = document.createElement('span');
            source.textContent = entry.source || 'Runtime';
            source.style.fontSize = '10px';
            source.style.color = 'var(--editor-text)';
            meta.appendChild(source);

            const time = document.createElement('span');
            time.textContent = new Date(entry.time).toLocaleTimeString();
            time.style.fontSize = '10px';
            time.style.color = 'var(--editor-text-soft)';
            meta.appendChild(time);

            const countBadge = document.createElement('span');
            countBadge.textContent = `x${Number(entry.count) || 1}`;
            countBadge.style.fontSize = '10px';
            countBadge.style.color = 'var(--editor-text-soft)';
            countBadge.style.fontWeight = '700';
            meta.appendChild(countBadge);

            row.appendChild(meta);

            const message = document.createElement('div');
            message.textContent = entry.message || '';
            message.style.color = 'var(--editor-text)';
            message.style.fontSize = '11px';
            message.style.whiteSpace = 'pre-wrap';
            message.style.wordBreak = 'break-word';
            row.appendChild(message);

            const details = [
                entry.nodeLabel ? `Node: ${entry.nodeLabel}` : '',
                entry.objectName ? `Object: ${entry.objectName}` : '',
                entry.scriptPath ? `Logic: ${entry.scriptPath}` : ''
            ].filter(Boolean);

            if (details.length) {
                const detailLine = document.createElement('div');
                detailLine.textContent = details.join('  |  ');
                detailLine.style.marginTop = '6px';
                detailLine.style.color = 'var(--editor-text-soft)';
                detailLine.style.fontSize = '10px';
                detailLine.style.whiteSpace = 'pre-wrap';
                row.appendChild(detailLine);
            }

            if (entry.details) {
                const extra = document.createElement('div');
                extra.textContent = entry.details;
                extra.style.marginTop = '6px';
                extra.style.color = 'var(--editor-text-soft)';
                extra.style.fontSize = '10px';
                extra.style.whiteSpace = 'pre-wrap';
                extra.style.wordBreak = 'break-word';
                row.appendChild(extra);
            }

            list.appendChild(row);
        });

        if (nearBottom) {
            requestAnimationFrame(() => {
                list.scrollTop = list.scrollHeight;
            });
        }
    };

    const handleUpdate = () => renderEntries();
    window.addEventListener('editor-console-updated', handleUpdate);
    const refreshTimer = window.setInterval(() => {
        ensureEditorConsoleBridge();
        renderEntries();
    }, 300);
    window.__renderEditorConsolePanel = renderEntries;
    container._panelCleanup = () => {
        window.removeEventListener('editor-console-updated', handleUpdate);
        window.clearInterval(refreshTimer);
        if (window.__renderEditorConsolePanel === renderEntries) {
            window.__renderEditorConsolePanel = null;
        }
    };

    renderEntries();
    return container;
}

const refreshDebugPanel = () => {
    const simToggle = document.getElementById('chk-simulate-physics');
    if (simToggle) simToggle.checked = !!(window.engineRef && window.engineRef.isPlaying);

    const colliderToggle = document.getElementById('chk-show-colliders');
    if (colliderToggle) {
        colliderToggle.checked = !!(window.engineRef && window.engineRef.debugDrawer && window.engineRef.debugDrawer.enabled);
    }

    const statsToggle = document.getElementById('chk-show-engine-stats');
    if (statsToggle) statsToggle.checked = !!(window.engineRef && window.engineRef.showFPS);
};

if (typeof window !== 'undefined') {
    ensureEditorConsoleBridge();
    if (!window.__logicTraceSubscriptionTimer) {
        window.__logicTraceSubscriptionTimer = window.setInterval(() => {
            emitLogicTraceSubscription();
        }, 1000);
    }
    emitLogicTraceSubscription();
    if (!window.__logicLinkTraceEventBridgeInstalled) {
        window.__logicLinkTraceEventBridgeInstalled = true;
        window.addEventListener('logic-link-trace', (event) => {
            const trace = event && event.detail ? event.detail : null;
            dispatchLogicLinkTrace(trace);
        });
    }
    window.refreshDebugPanel = refreshDebugPanel;
    window.pushEditorConsoleEntry = pushEditorConsoleEntry;
    window.clearEditorConsoleEntries = clearEditorConsoleEntries;
    window.getEditorConsoleEntries = () => {
        const store = ensureEditorConsoleStore();
        return store ? store.entries.slice() : [];
    };
}
function formatPreferenceScale(value) {
    return (Number(value) || 0).toFixed(1);
}

function initializePreferenceSections(container) {
    const sections = Array.from(container.querySelectorAll('.pref-collapsible-section'));
    if (!sections.length) return;

    if (!window.editorPreferences.preferenceSectionCollapse || typeof window.editorPreferences.preferenceSectionCollapse !== 'object' || Array.isArray(window.editorPreferences.preferenceSectionCollapse)) {
        window.editorPreferences.preferenceSectionCollapse = {};
    }
    const collapseState = window.editorPreferences.preferenceSectionCollapse;

    sections.forEach((section) => {
        if (section.dataset.prefSectionInitialized === 'true') return;
        section.dataset.prefSectionInitialized = 'true';

        const titleEl = section.querySelector(':scope > .gc-section-title');
        if (!titleEl) return;
        const sectionKey = section.dataset.prefSection || titleEl.textContent.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-');
        const label = titleEl.textContent.trim();

        const body = document.createElement('div');
        body.className = 'pref-section-body';
        while (titleEl.nextSibling) {
            body.appendChild(titleEl.nextSibling);
        }

        const toggle = document.createElement('button');
        toggle.type = 'button';
        toggle.className = 'pref-section-toggle';

        const arrow = document.createElement('span');
        arrow.className = 'pref-section-arrow';
        toggle.appendChild(arrow);

        const labelEl = document.createElement('span');
        labelEl.className = 'pref-section-label';
        labelEl.textContent = label;
        toggle.appendChild(labelEl);

        titleEl.replaceWith(toggle);
        section.appendChild(body);

        collapseState[sectionKey] = true;

        const applyState = () => {
            const collapsed = collapseState[sectionKey] === true;
            arrow.textContent = collapsed ? DISCLOSURE_RIGHT : DISCLOSURE_DOWN;
            body.style.display = collapsed ? 'none' : 'block';
            section.style.marginBottom = collapsed ? '12px' : '20px';
        };

        toggle.onclick = () => {
            collapseState[sectionKey] = collapseState[sectionKey] !== true;
            applyState();
            if (typeof window.saveEditorPreferences === 'function') {
                window.saveEditorPreferences();
            }
        };

        applyState();
    });
}

function renderThemePreferenceControls(container) {
    const presetSelect = container.querySelector('#pref-theme-preset');
    const resetOverridesBtn = container.querySelector('#pref-theme-reset-overrides');
    const applyBtn = container.querySelector('#pref-theme-apply');
    const grid = container.querySelector('#pref-theme-colors');
    if (!presetSelect || !resetOverridesBtn || !applyBtn || !grid || !window.resolveEditorThemeState) return;

    const presets = window.getEditorThemePresets ? window.getEditorThemePresets() : {};
    const fields = window.getEditorThemeFields ? window.getEditorThemeFields() : [];

    const render = () => {
        const state = window.resolveEditorThemeState();

        presetSelect.innerHTML = '';
        Object.entries(presets).forEach(([themeId, meta]) => {
            const option = document.createElement('option');
            option.value = themeId;
            option.textContent = meta.label;
            presetSelect.appendChild(option);
        });
        presetSelect.value = state.presetId;

        grid.innerHTML = '';
        fields.forEach((field) => {
            const overrideActive = Object.prototype.hasOwnProperty.call(state.overrides, field.key);
            const currentValue = state.colors[field.key];

            const card = document.createElement('div');
            card.className = 'pref-theme-card';

            const header = document.createElement('div');
            header.className = 'pref-theme-card-header';

            const title = document.createElement('div');
            title.className = 'pref-theme-card-title';
            title.textContent = field.label;
            header.appendChild(title);
            card.appendChild(header);

            const controls = document.createElement('div');
            controls.className = 'pref-theme-card-controls';

            const colorInput = document.createElement('input');
            colorInput.type = 'color';
            colorInput.className = 'pref-theme-color-input';
            colorInput.value = currentValue;
            controls.appendChild(colorInput);
            card.appendChild(controls);
            const applyColorPreview = (refreshUi) => {
                window.setEditorThemeColor(field.key, colorInput.value, { save: false });
                if (refreshUi) render();
            };
            colorInput.oninput = () => applyColorPreview(false);
            colorInput.onchange = () => applyColorPreview(true);

            grid.appendChild(card);
        });
    };

    presetSelect.onchange = () => {
        window.setEditorThemePreset(presetSelect.value, { save: false });
        render();
    };
    resetOverridesBtn.onclick = () => {
        window.resetEditorThemeOverrides({ save: false });
        render();
    };
    applyBtn.onclick = () => {
        if (typeof window.saveEditorPreferences === 'function') {
            window.saveEditorPreferences();
        }
        window.applyEditorTheme(null, { save: true });
        render();
    };

    render();
}

export function createPanelContent(type, panel) {
    const databasePanel = createDatabasePanelContent(type, panel);
    if (databasePanel) return databasePanel;

    const container = document.createElement('div');
    container.style.width = '100%';
    container.style.height = '100%';
    container.style.boxSizing = 'border-box';
    container.style.position = 'absolute';
    container.style.display = 'flex';
    container.style.flexDirection = 'column';

    if (type === 'viewport') {
        container.id = 'panel-viewport-container'; // ID for identification
        container.style.background = '#000';

        // For viewport, we need to grab the globally created canvas
        const canvas = document.querySelector('#gl-canvas');
        if (!canvas) {
            console.error('Canvas #gl-canvas not found!');
            container.innerHTML = '<div style="color:white; padding:10px;">Viewport not ready</div>';
        } else {
            // Move canvas into this panel
            container.appendChild(canvas);
            canvas.style.width = '100%';
            canvas.style.height = '100%';
            canvas.style.display = 'block';
        }

    } else if (type === 'outliner') {
        container.id = 'panel-outliner-container';
        container.style.overflowY = 'auto'; // Scrollable

        const content = document.createElement('div');
        content.id = 'outliner-content';
        content.className = 'outliner-content-area';
        container.appendChild(content);

        // Trigger refresh
        if (window.refreshOutliner) setTimeout(() => window.refreshOutliner(), 0);

    } else if (type === 'files') {
        container.id = 'panel-files-container';
        container.style.display = 'flex';
        container.style.flexDirection = 'row';

        const sidebar = document.createElement('div');
        sidebar.id = 'browser-sidebar';
        container.appendChild(sidebar);

        const main = document.createElement('div');
        main.id = 'browser-main';
        main.style.flex = '1';
        main.style.display = 'flex';
        main.style.flexDirection = 'column';
        main.style.minWidth = '0';
        container.appendChild(main);

        const header = document.createElement('div');
        header.id = 'browser-header';
        header.style.userSelect = 'none';
        header.style.webkitUserSelect = 'none';
        const currentAssetViewMode = String(window.__assetBrowserViewMode || 'large').toLowerCase();
        const assetViewIcon = currentAssetViewMode === 'medium'
            ? 'engine/editor/ui/icons/gridB.svg'
            : (currentAssetViewMode === 'list' ? 'engine/editor/ui/icons/list.svg' : 'engine/editor/ui/icons/gridA.svg');
        const assetViewLabel = currentAssetViewMode === 'medium'
            ? 'Medium grid'
            : (currentAssetViewMode === 'list' ? 'List view' : 'Large grid');
        const searchCurrentCategoryOnly = window.__assetBrowserSearchCurrentCategoryOnly !== false;
        const searchScopeTitle = searchCurrentCategoryOnly ? 'Search only current category' : 'Search all project assets';
        const searchScopeIconColor = searchCurrentCategoryOnly ? 'var(--editor-text-muted)' : 'var(--editor-text-soft)';
        const searchScopeIconOpacity = searchCurrentCategoryOnly ? '1' : '0.72';
        const searchScopeBackground = searchCurrentCategoryOnly ? '#1b1b1c' : 'var(--editor-input-bg)';
        const searchScopeBorder = searchCurrentCategoryOnly ? '#444' : 'var(--editor-border-strong)';
        header.innerHTML = `
            <div style="display: flex; align-items: center; gap: 10px; flex: 1; min-width: 0;">
                <span id="browser-path-label" onclick="window.getDefaultAssetBrowserCategoryPath && loadDirectory(window.getDefaultAssetBrowserCategoryPath())" style="cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">logics</span>
            </div>
            <div style="display: flex; align-items: center; gap: 6px; flex-shrink: 0;">
                <input type="text" id="browser-search-input" placeholder="Search files..." 
                       oninput="window.filterAssetBrowserFiles && window.filterAssetBrowserFiles(this.value)">
                <label for="browser-search-scope-toggle"
                    id="browser-search-scope-toggle-wrap"
                    title="${searchScopeTitle}"
                    style="width: 28px; height: 28px; margin: 0; padding: 0; border-radius: 4px; border: 1px solid ${searchScopeBorder}; background: ${searchScopeBackground}; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; flex: 0 0 auto; position: relative;">
                    <input type="checkbox" id="browser-search-scope-toggle"
                        aria-label="${searchScopeTitle}"
                        ${searchCurrentCategoryOnly ? 'checked' : ''}
                        onchange="window.setAssetBrowserSearchCurrentCategoryOnly && window.setAssetBrowserSearchCurrentCategoryOnly(this.checked, { refreshSearch: true });"
                        style="position:absolute; inset:0; opacity:0; margin:0; cursor:pointer;">
                    <span id="browser-search-scope-icon"
                        style="width: 13px; height: 13px; display: inline-block; background: ${searchScopeIconColor}; opacity: ${searchScopeIconOpacity}; -webkit-mask-image: url('engine/editor/ui/icons/filter.svg'); -webkit-mask-repeat: no-repeat; -webkit-mask-position: center; -webkit-mask-size: contain; mask-image: url('engine/editor/ui/icons/filter.svg'); mask-repeat: no-repeat; mask-position: center; mask-size: contain;"></span>
                </label>
                <button type="button" id="browser-view-cycle-btn" class="browser-view-cycle-btn" data-mode="${currentAssetViewMode}"
                    title="Asset view: ${assetViewLabel} (click to switch)"
                    aria-label="Asset view: ${assetViewLabel}"
                    onclick="window.cycleAssetBrowserViewMode && window.cycleAssetBrowserViewMode()">
                    <span class="browser-view-icon" style="--asset-view-icon: url('${assetViewIcon}')"></span>
                </button>
            </div>
        `;
        main.appendChild(header);

        const content = document.createElement('div');
        content.id = 'browser-content';
        main.appendChild(content);

        if (window.loadDirectory) setTimeout(() => {
            const defaultPath = typeof window.getDefaultAssetBrowserCategoryPath === 'function'
                ? window.getDefaultAssetBrowserCategoryPath()
                : 'logics';
            window.loadDirectory(defaultPath);
            if (window.refreshAssetSidebar) window.refreshAssetSidebar();
        }, 0);

    } else if (type === 'inspector') {
        container.id = 'panel-inspector-container';
        container.style.overflowY = 'auto';
        container.style.padding = '10px 10px 14px';
        container.style.background = 'var(--editor-surface-1)';

        const content = document.createElement('div');
        content.className = 'inspector-content-area';
        content.style.color = 'var(--editor-text)';
        content.style.fontSize = '13px';
        content.innerHTML = `<div style="padding: 10px; color: var(--editor-text-soft); text-align: center; font-size: 12px;">Select an object to inspect</div>`;
        container.appendChild(content);

        if (window.refreshInspector) setTimeout(() => window.refreshInspector(), 0);

    } else if (type === 'debug') {
        return createGUIEditorPanel(panel);
    } else if (type === 'console') {
        return createConsolePanel(panel);
    } else if (type === 'gamecontroller') {
        container.id = 'panel-gamecontroller-container';
        container.style.overflowY = 'auto';
        container.style.background = 'var(--editor-surface-1)';

        const tpl = document.getElementById('tpl-gamecontroller');
        if (tpl) {
            container.appendChild(tpl.cloneNode(true));
            container.firstChild.style.display = 'block';
            const gcScrollable = container.querySelector('.gc-content-scrollable');
            if (gcScrollable && !container.querySelector('#gc-global-logic-path')) {
                const globalLogicSection = document.createElement('div');
                globalLogicSection.className = 'gc-section';
                globalLogicSection.innerHTML = `
                    <h3>Global Logic</h3>
                    <div class="gc-row" style="align-items:flex-start; flex-direction:column; gap:8px;">
                        <span style="font-size:11px; color:var(--editor-text-soft); line-height:1.4;">
                            Runs independently from scenes and objects. It keeps working even when scenes change.
                        </span>
                        <input type="text" id="gc-global-logic-path" class="gc-input" placeholder="logics/global.logic" style="width:100%;">
                        <div style="display:flex; gap:6px; width:100%;">
                            <button class="gc-btn-small" style="flex:1;" onclick="window.uiGCOpenGlobalLogic()">Open</button>
                            <button class="gc-btn-small" style="flex:1;" onclick="window.uiGCBrowseGlobalLogic()">Browse</button>
                            <button class="gc-btn-small" style="flex:1;" onclick="window.uiGCCreateGlobalLogic()">New</button>
                        </div>
                    </div>
                `;
                const generalSection = gcScrollable.querySelector('.gc-section');
                if (generalSection && generalSection.nextSibling) {
                    gcScrollable.insertBefore(globalLogicSection, generalSection.nextSibling);
                } else {
                    gcScrollable.appendChild(globalLogicSection);
                }
            }
            if (window.gcData && window.setGCDataToUI) {
                setTimeout(() => window.setGCDataToUI(window.gcData), 200);
            } else if (window.populateSceneDropdown) {
                setTimeout(() => window.populateSceneDropdown(), 200);
            }
        } else {
            container.innerHTML = '<div style="color:white; padding:10px;">Game Controller Template not found</div>';
        }
    } else if (type === 'scripteditor') {
        container.id = 'panel-scripteditor-container';
        container.style.background = 'var(--editor-surface-1)';
        container.style.display = 'flex';
        container.style.flexDirection = 'column';

        if (panel && !panel.state) panel.state = {};

        const toolBar = document.createElement('div');
        toolBar.style.padding = '5px';
        toolBar.style.background = 'var(--editor-surface-3)';
        toolBar.style.borderBottom = '1px solid var(--editor-border)';
        toolBar.style.display = 'flex';
        toolBar.style.justifyContent = 'space-between';
        toolBar.style.alignItems = 'center';

        const fileInfo = document.createElement('span');
        fileInfo.id = 'script-editor-file-info';
        fileInfo.style.color = 'var(--editor-text-soft)';
        fileInfo.style.fontSize = '11px';
        fileInfo.innerText = 'No file selected';
        toolBar.appendChild(fileInfo);

        const saveBtn = document.createElement('button');
        saveBtn.id = 'script-editor-save-btn';
        saveBtn.className = 'gc-btn-small';
        saveBtn.innerText = 'Save Script';
        toolBar.appendChild(saveBtn);

        container.appendChild(toolBar);

        const editorDiv = document.createElement('div');
        editorDiv.id = 'script-editor-ace';
        editorDiv.style.flex = '1';
        container.appendChild(editorDiv);

        window.uiScriptEditorLoad = function (path) {
            if (!path) return;
            const info = container.querySelector('#script-editor-file-info');
            if (info) info.innerText = path.split('/').pop();

            if (panel && panel.state) {
                panel.state.openFilePath = path;
            }

            const initAce = (content) => {
                const editorDiv = container.querySelector('#script-editor-ace');
                if (!editorDiv || typeof ace === 'undefined') return;
                const editor = ace.edit(editorDiv);
                editor.setTheme("ace/theme/monokai");
                editor.session.setMode("ace/mode/javascript");
                editor.setValue(content, -1);
                editor.on('change', () => {
                    if (panel && panel.state) panel.state.unsavedContent = editor.getValue();
                });
                const saveBtn = container.querySelector('#script-editor-save-btn');
                if (saveBtn) {
                    saveBtn.onclick = async () => {
                        try {
                            await fetch('/api/save', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({ path: path, content: editor.getValue() })
                            });
                            if (window.showToast) window.showToast("Script saved!", "success");
                        } catch (e) {
                            console.error("Save error:", e);
                        }
                    };
                }
            };

            const isSameFile = panel && panel.state && panel.state.openFilePath === path;
            if (isSameFile && panel.state.unsavedContent) {
                initAce(panel.state.unsavedContent);
                return;
            }

            fetch('/fs/read?path=' + encodeURIComponent(path))
                .then(res => res.text()).then(content => initAce(content));
        };

        if (panel && panel.state && panel.state.openFilePath) {
            setTimeout(() => window.uiScriptEditorLoad(panel.state.openFilePath), 50);
        }
    } else if (type === 'preferences') {
        container.id = 'panel-preferences-container';
        container.style.background = 'var(--editor-surface-1)';

        const tpl = document.getElementById('tpl-preferences');
        if (tpl) {
            container.appendChild(tpl.cloneNode(true));
            container.firstChild.style.display = 'block';
            const objectSlider = container.querySelector('#pref-object-scale');
            const objectValue = container.querySelector('#pref-object-scale-val');
            const transformSlider = container.querySelector('#pref-transform-scale');
            const transformValue = container.querySelector('#pref-transform-scale-val');

            if (objectSlider) {
                objectSlider.value = window.editorPreferences.objectGizmoScale;
                if (objectValue) objectValue.textContent = formatPreferenceScale(objectSlider.value);
                objectSlider.oninput = () => {
                    window.editorPreferences.objectGizmoScale = parseFloat(objectSlider.value);
                    if (objectValue) objectValue.textContent = formatPreferenceScale(objectSlider.value);
                    window.applyGlobalGizmoScale();
                };
                objectSlider.onchange = () => window.saveEditorPreferences();
            }
            if (transformSlider) {
                transformSlider.value = window.editorPreferences.transformGizmoScale;
                if (transformValue) transformValue.textContent = formatPreferenceScale(transformSlider.value);
                transformSlider.oninput = () => {
                    window.editorPreferences.transformGizmoScale = parseFloat(transformSlider.value);
                    if (transformValue) transformValue.textContent = formatPreferenceScale(transformSlider.value);
                    window.applyGlobalGizmoScale();
                };
                transformSlider.onchange = () => window.saveEditorPreferences();
            }

            initializePreferenceSections(container);
            renderThemePreferenceControls(container);
        }
    } else if (type === 'logiceditor') {
        container.id = 'panel-logiceditor-container';
        container.style.background = 'var(--editor-bg-elevated)';
        container.style.display = 'flex';
        container.style.flexDirection = 'column';

        const toolbar = document.createElement('div');
        toolbar.style.padding = '5px 10px';
        toolbar.style.background = 'var(--editor-surface-3)';
        toolbar.style.borderBottom = '1px solid var(--editor-border)';
        toolbar.style.display = 'flex';
        toolbar.style.gap = '12px';
        toolbar.style.alignItems = 'center';

        const logicPicker = document.createElement('div');
        logicPicker.style.position = 'relative';

        const logicFileSelect = document.createElement('button');
        logicFileSelect.id = 'logic-editor-file-info';
        logicFileSelect.type = 'button';
        logicFileSelect.style.background = 'var(--editor-surface-1)';
        logicFileSelect.style.color = 'var(--editor-text-soft)';
        logicFileSelect.style.border = '1px solid var(--editor-border)';
        logicFileSelect.style.borderRadius = '4px';
        logicFileSelect.style.fontSize = '11px';
        logicFileSelect.style.padding = '4px 30px 4px 8px';
        logicFileSelect.style.minWidth = '240px';
        logicFileSelect.style.maxWidth = '340px';
        logicFileSelect.style.cursor = 'pointer';
        logicFileSelect.style.position = 'relative';
        logicFileSelect.style.textAlign = 'left';
        logicFileSelect.style.whiteSpace = 'nowrap';
        logicFileSelect.style.overflow = 'hidden';
        logicFileSelect.style.textOverflow = 'ellipsis';
        logicFileSelect.textContent = 'Select logic...';
        logicPicker.appendChild(logicFileSelect);

        const logicFileSelectArrow = document.createElement('span');
        logicFileSelectArrow.style.position = 'absolute';
        logicFileSelectArrow.style.right = '10px';
        logicFileSelectArrow.style.top = '50%';
        logicFileSelectArrow.style.transform = 'translateY(-35%)';
        logicFileSelectArrow.style.width = '0';
        logicFileSelectArrow.style.height = '0';
        logicFileSelectArrow.style.borderLeft = '5px solid transparent';
        logicFileSelectArrow.style.borderRight = '5px solid transparent';
        logicFileSelectArrow.style.borderTop = '7px solid var(--editor-text-soft)';
        logicFileSelectArrow.style.pointerEvents = 'none';
        logicFileSelectArrow.style.transition = 'transform 0.15s ease';
        logicPicker.appendChild(logicFileSelectArrow);


        const logicFileDropdown = document.createElement('div');
        logicFileDropdown.style.position = 'absolute';
        logicFileDropdown.style.top = 'calc(100% + 4px)';
        logicFileDropdown.style.left = '0';
        logicFileDropdown.style.width = '340px';
        logicFileDropdown.style.maxHeight = '320px';
        logicFileDropdown.style.background = 'var(--editor-surface-2)';
        logicFileDropdown.style.border = '1px solid var(--editor-border-strong)';
        logicFileDropdown.style.borderRadius = '6px';
        logicFileDropdown.style.boxShadow = '0 8px 24px rgba(0,0,0,0.35)';
        logicFileDropdown.style.padding = '8px';
        logicFileDropdown.style.display = 'none';
        logicFileDropdown.style.flexDirection = 'column';
        logicFileDropdown.style.gap = '8px';
        logicFileDropdown.style.zIndex = '1002';
        logicPicker.appendChild(logicFileDropdown);

        const logicFileSearchInput = document.createElement('input');
        logicFileSearchInput.type = 'text';
        logicFileSearchInput.id = 'logic-editor-file-search';
        logicFileSearchInput.placeholder = 'Search logic...';
        logicFileSearchInput.style.width = '100%';
        logicFileSearchInput.style.background = 'var(--editor-surface-1)';
        logicFileSearchInput.style.color = 'var(--editor-text)';
        logicFileSearchInput.style.border = '1px solid var(--editor-border)';
        logicFileSearchInput.style.borderRadius = '4px';
        logicFileSearchInput.style.fontSize = '11px';
        logicFileSearchInput.style.padding = '6px 8px';
        logicFileSearchInput.style.boxSizing = 'border-box';
        logicFileDropdown.appendChild(logicFileSearchInput);

        const logicFileList = document.createElement('div');
        logicFileList.style.maxHeight = '250px';
        logicFileList.style.overflowY = 'auto';
        logicFileList.style.display = 'flex';
        logicFileList.style.flexDirection = 'column';
        logicFileList.style.gap = '4px';
        logicFileDropdown.appendChild(logicFileList);

        toolbar.appendChild(logicPicker);

        const viewContextLabel = document.createElement('span');
        viewContextLabel.style.color = 'var(--editor-text-soft)';
        viewContextLabel.style.fontSize = '11px';
        viewContextLabel.style.marginLeft = '4px';
        viewContextLabel.innerText = 'State: Main';
        toolbar.appendChild(viewContextLabel);

        const backToStateBtn = document.createElement('button');
        backToStateBtn.className = 'gc-btn-small';
        backToStateBtn.innerText = 'Back';
        backToStateBtn.style.display = 'none';
        toolbar.appendChild(backToStateBtn);

        const saveBtn = document.createElement('button');
        saveBtn.className = 'gc-btn-small';
        saveBtn.innerText = 'Save Logic';
        toolbar.appendChild(saveBtn);

        // Action Buttons
        const addNodeBtn = document.createElement('button');
        addNodeBtn.className = 'gc-btn-small';
        addNodeBtn.innerText = 'Add Node';
        toolbar.appendChild(addNodeBtn);

        const importCustomNodeBtn = document.createElement('button');
        importCustomNodeBtn.className = 'gc-btn-small';
        importCustomNodeBtn.innerText = 'Import Custom Node';
        toolbar.appendChild(importCustomNodeBtn);

        const focusBtn = document.createElement('button');
        focusBtn.className = 'gc-btn-small';
        focusBtn.innerText = 'Focus (F)';
        toolbar.appendChild(focusBtn);

        const collapseAllBtn = document.createElement('button');
        collapseAllBtn.className = 'gc-btn-small';
        collapseAllBtn.innerText = 'Collapse All';
        collapseAllBtn.onclick = () => {
            logicSystem.toggleCollapseAllNodes();
            collapseAllBtn.innerText = logicSystem.allCollapsed ? 'Expand All' : 'Collapse All';
        };
        toolbar.appendChild(collapseAllBtn);

        const toolbarSpacer = document.createElement('div');
        toolbarSpacer.style.flex = '1';
        toolbar.appendChild(toolbarSpacer);

        const deleteSelectedBtn = document.createElement('button');
        deleteSelectedBtn.className = 'gc-btn-small';
        deleteSelectedBtn.style.background = 'var(--editor-danger)';
        deleteSelectedBtn.style.color = '#fff';
        deleteSelectedBtn.style.display = 'none'; // Hidden by default
        deleteSelectedBtn.innerText = 'Delete Selected';
        toolbar.appendChild(deleteSelectedBtn);

        container.appendChild(toolbar);

        const normalizeLogicPath = (value) => {
            if (window.normalizePath) return String(window.normalizePath(value || ''));
            return String(value || '').replace(/\\/g, '/');
        };

        const getLogicRootPath = () => {
            const projectRoot = normalizeLogicPath(window.projectRoot || '').replace(/\/$/, '');
            return projectRoot ? projectRoot + '/logics' : '';
        };

        const getLogicDisplayPath = (absolutePath) => {
            const normalizedPath = normalizeLogicPath(absolutePath);
            const relative = window.relativizePath ? String(window.relativizePath(normalizedPath) || '') : normalizedPath;
            return relative.replace(/^\/+/, '') || normalizedPath.split('/').pop() || 'Unnamed.logic';
        };

        const getPreferredGlobalLogicPath = () => {
            const relativePath = String(window.gcData && window.gcData.globalLogicPath || '').trim().replace(/\\/g, '/').replace(/^\/+/, '');
            if (!relativePath) return '';
            if (window.absolutizePath) return normalizeLogicPath(window.absolutizePath(relativePath));
            const projectRoot = normalizeLogicPath(window.projectRoot || '').replace(/\/$/, '');
            return projectRoot ? normalizeLogicPath(projectRoot + '/' + relativePath) : normalizeLogicPath(relativePath);
        };

        let logicFileEntries = [];
        let logicDropdownOpen = false;

        const setLogicPickerInteractiveState = (interactive) => {
            logicFileSelect.disabled = false;
            logicFileSelect.style.opacity = interactive ? '1' : '0.82';
            logicFileSelect.style.cursor = 'pointer';
            logicFileSelect.dataset.logicPickerReady = interactive ? 'true' : 'false';
        };

        const setLogicDropdownOpen = (open) => {
            logicDropdownOpen = !!open;
            logicFileDropdown.style.display = logicDropdownOpen ? 'flex' : 'none';
            logicFileSelectArrow.style.transform = logicDropdownOpen ? 'translateY(-65%) rotate(180deg)' : 'translateY(-35%) rotate(0deg)';
            if (logicDropdownOpen) {
                logicFileSearchInput.focus();
                logicFileSearchInput.select();
            }
        };

        const renderLogicFileDropdown = (selectedPath = null) => {
            const normalizedSelectedPath = normalizeLogicPath(selectedPath || logicSystem.currentPath || '');
            const searchTerm = String(logicFileSearchInput.value || '').trim().toLowerCase();
            logicFileList.innerHTML = '';

            if (!logicFileEntries.length) {
                logicFileSelect.textContent = 'No logic files found';
                setLogicPickerInteractiveState(false);
                const emptyState = document.createElement('div');
                emptyState.textContent = 'No logic files found';
                emptyState.style.color = 'var(--editor-text-dim)';
                emptyState.style.fontSize = '11px';
                emptyState.style.padding = '6px 4px';
                logicFileList.appendChild(emptyState);
                return;
            }

            setLogicPickerInteractiveState(true);
            logicFileSelect.textContent = normalizedSelectedPath
                ? getLogicDisplayPath(normalizedSelectedPath)
                : 'Select logic...';

            const filteredEntries = !searchTerm
                ? logicFileEntries
                : logicFileEntries.filter((filePath) => {
                    const displayPath = getLogicDisplayPath(filePath).toLowerCase();
                    const normalizedPath = String(filePath || '').toLowerCase();
                    return displayPath.includes(searchTerm) || normalizedPath.includes(searchTerm);
                });

            if (filteredEntries.length === 0) {
                const emptyState = document.createElement('div');
                emptyState.textContent = 'No matching logics';
                emptyState.style.color = 'var(--editor-text-dim)';
                emptyState.style.fontSize = '11px';
                emptyState.style.padding = '6px 4px';
                logicFileList.appendChild(emptyState);
                return;
            }

            filteredEntries.forEach((filePath) => {
                const item = document.createElement('button');
                item.type = 'button';
                item.textContent = getLogicDisplayPath(filePath);
                item.style.width = '100%';
                item.style.background = filePath === normalizedSelectedPath ? 'var(--editor-accent)' : 'var(--editor-surface-1)';
                item.style.color = filePath === normalizedSelectedPath ? '#fff' : 'var(--editor-text)';
                item.style.border = '1px solid ' + (filePath === normalizedSelectedPath ? 'var(--editor-accent)' : 'var(--editor-border)');
                item.style.borderRadius = '4px';
                item.style.padding = '6px 8px';
                item.style.fontSize = '11px';
                item.style.cursor = 'pointer';
                item.style.textAlign = 'left';
                item.style.whiteSpace = 'nowrap';
                item.style.overflow = 'hidden';
                item.style.textOverflow = 'ellipsis';
                item.title = filePath;
                item.onclick = async () => {
                    if (filePath === normalizeLogicPath(logicSystem.currentPath || '')) {
                        setLogicDropdownOpen(false);
                        return;
                    }
                    setLogicDropdownOpen(false);
                    await window.uiLogicEditorLoad(filePath);
                };
                logicFileList.appendChild(item);
            });
        };

        const refreshLogicFileDropdown = async (selectedPath = null) => {
            const logicRoot = getLogicRootPath();

            if (!logicRoot) {
                logicFileEntries = [];
                logicFileSelect.textContent = 'No project logics';
                setLogicPickerInteractiveState(false);
                logicFileSearchInput.disabled = true;
                logicFileList.innerHTML = '';
                return;
            }

            logicFileSearchInput.disabled = false;

            let loadFailed = false;
            try {
                const response = await fetch(`/fs/search?query=.logic&root=${encodeURIComponent(logicRoot)}`);
                if (response.ok) {
                    const data = await response.json();
                    const items = Array.isArray(data && data.items) ? data.items : [];
                    logicFileEntries = items
                        .map((item) => normalizeLogicPath(item && item.path))
                        .filter((filePath) => String(filePath || '').toLowerCase().endsWith('.logic'))
                        .sort((a, b) => getLogicDisplayPath(a).localeCompare(getLogicDisplayPath(b)));
                } else {
                    logicFileEntries = [];
                    loadFailed = true;
                }
            } catch (_error) {
                logicFileEntries = [];
                loadFailed = true;
            }

            if (!logicFileEntries.length) {
                logicFileSelect.textContent = loadFailed ? 'Failed to load logics' : 'No logic files found';
                setLogicPickerInteractiveState(false);
                logicFileList.innerHTML = '';
                const emptyState = document.createElement('div');
                emptyState.textContent = loadFailed ? 'Failed to load logics' : 'No logic files found';
                emptyState.style.color = 'var(--editor-text-dim)';
                emptyState.style.fontSize = '11px';
                emptyState.style.padding = '6px 4px';
                logicFileList.appendChild(emptyState);
                return;
            }

            renderLogicFileDropdown(selectedPath);
        };

        logicFileSearchInput.oninput = () => {
            renderLogicFileDropdown(logicSystem.currentPath || '');
        };

        logicFileSelect.onclick = async () => {
            if (!logicDropdownOpen) {
                logicFileSearchInput.value = '';
                await refreshLogicFileDropdown(logicSystem.currentPath || '');
            }
            if (!logicDropdownOpen) {
                setLogicDropdownOpen(true);
                return;
            }
            setLogicDropdownOpen(false);
        };

        document.addEventListener('mousedown', (event) => {
            if (!container.isConnected) return;
            if (!logicDropdownOpen) return;
            if (logicPicker.contains(event.target)) return;
            setLogicDropdownOpen(false);
        });

        window.uiLogicEditorLoad = async function (path) {
            const normalizedPath = normalizeLogicPath(path);
            await logicSystem.load(normalizedPath);
            logicFileSearchInput.value = '';
            await refreshLogicFileDropdown(normalizedPath);
            if (window.refreshLogicStates) window.refreshLogicStates();
        };

        const tryOpenPreferredGlobalLogic = async () => {
            if (logicSystem.currentPath) return false;
            const preferredPath = getPreferredGlobalLogicPath();
            if (!preferredPath) return false;
            try {
                const response = await fetch('/fs/read?path=' + encodeURIComponent(preferredPath));
                if (!response.ok) return false;
                await window.uiLogicEditorLoad(preferredPath);
                return true;
            } catch (_error) {
                return false;
            }
        };

        window.uiLogicEditorReset = async function (options = {}) {
            const shouldRefreshPicker = options.refreshPicker !== false;
            const shouldOpenPreferred = options.openPreferred === true;

            logicSystem.currentPath = '';
            logicSystem.states = [];
            logicSystem.activeStateId = null;
            logicSystem.startupStateId = null;
            logicSystem.viewContext = { mode: 'state', stateId: null, groupId: null, groupNodeId: null };
            logicSystem.transform = { x: 0, y: 0, zoom: 1 };

            if (typeof logicSystem.updateTransform === 'function') logicSystem.updateTransform();
            if (typeof logicSystem._renderGraph === 'function') logicSystem._renderGraph([], [], false);
            if (typeof logicSystem._notifyViewContextChange === 'function') logicSystem._notifyViewContextChange();
            if (typeof window.refreshLogicStates === 'function') window.refreshLogicStates();

            logicFileSearchInput.value = '';
            setLogicDropdownOpen(false);

            if (shouldRefreshPicker) {
                await refreshLogicFileDropdown('');
            } else {
                renderLogicFileDropdown('');
            }

            if (shouldOpenPreferred) {
                await tryOpenPreferredGlobalLogic();
            }
        };

        const logicContentWrapper = document.createElement('div');
        logicContentWrapper.style.flex = '1';
        logicContentWrapper.style.display = 'flex';
        logicContentWrapper.style.flexDirection = 'row';
        logicContentWrapper.style.minHeight = '0';
        container.appendChild(logicContentWrapper);

        // --- STATE SIDEBAR ---
        const stateSidebar = document.createElement('div');
        stateSidebar.style.width = '160px';
        stateSidebar.style.background = 'var(--editor-surface-2)';
        stateSidebar.style.borderRight = '1px solid var(--editor-border)';
        stateSidebar.style.display = 'flex';
        stateSidebar.style.flexDirection = 'column';
        stateSidebar.style.overflowY = 'auto';
        logicContentWrapper.appendChild(stateSidebar);

        const groupSidebar = document.createElement('div');
        groupSidebar.style.width = '220px';
        groupSidebar.style.background = 'var(--editor-surface-2)';
        groupSidebar.style.borderRight = '1px solid var(--editor-border)';
        groupSidebar.style.display = 'none';
        groupSidebar.style.flexDirection = 'column';
        groupSidebar.style.overflowY = 'auto';
        logicContentWrapper.appendChild(groupSidebar);

        const groupHeader = document.createElement('div');
        groupHeader.style.padding = '8px 10px';
        groupHeader.style.fontSize = '11px';
        groupHeader.style.fontWeight = 'bold';
        groupHeader.style.color = 'var(--editor-text-soft)';
        groupHeader.style.textTransform = 'uppercase';
        groupHeader.style.letterSpacing = '0.5px';
        groupHeader.innerText = 'Group';
        groupSidebar.appendChild(groupHeader);

        const groupBody = document.createElement('div');
        groupBody.style.padding = '8px';
        groupBody.style.display = 'flex';
        groupBody.style.flexDirection = 'column';
        groupBody.style.gap = '10px';
        groupSidebar.appendChild(groupBody);

        const stateHeader = document.createElement('div');
        stateHeader.style.padding = '8px 10px';
        stateHeader.style.fontSize = '11px';
        stateHeader.style.fontWeight = 'bold';
        stateHeader.style.color = 'var(--editor-text-soft)';
        stateHeader.style.textTransform = 'uppercase';
        stateHeader.style.letterSpacing = '0.5px';
        stateHeader.style.display = 'flex';
        stateHeader.style.justifyContent = 'space-between';
        stateHeader.style.alignItems = 'center';
        stateHeader.innerHTML = `
            <span>States</span>
            <span style="cursor:pointer; font-size:14px; color:var(--editor-text);" onclick="if(window.logicSystemInstance) window.logicSystemInstance.addState()">+</span>
        `;
        stateSidebar.appendChild(stateHeader);

        const stateList = document.createElement('div');
        stateList.id = 'logic-state-list';
        stateList.style.flex = '1';
        stateSidebar.appendChild(stateList);

        window.refreshLogicStates = function () {
            stateList.innerHTML = '';
            const logic = logicSystem;
            if (!logic || !logic.states) return;

            logic.states.forEach(state => {
                const item = document.createElement('div');
                Object.assign(item.style, {
                    margin: '6px 8px',
                    borderRadius: '4px',
                    overflow: 'hidden',
                    background: 'var(--editor-surface-1)',
                    border: logic.activeStateId === state.id ? '1px solid var(--editor-accent)' : '1px solid var(--editor-border)',
                    display: 'flex',
                    cursor: 'pointer',
                    boxShadow: '0 2px 5px rgba(0,0,0,0.2)',
                    transition: 'border-color 0.2s',
                    height: '24px' // Fixed height for single row
                });

                item.onclick = (e) => {
                    if (e.target.closest('.state-btn')) return;
                    logic.switchState(state.id);
                    window.refreshLogicStates();
                };

                // Context Menu for Rename/Color
                item.oncontextmenu = (e) => {
                    e.preventDefault();
                    const menu = document.createElement('div');
                    menu.className = 'logic-context-menu';
                    Object.assign(menu.style, {
                        position: 'fixed', left: e.clientX + 'px', top: e.clientY + 'px',
                        background: 'var(--editor-surface-2)', border: '1px solid #454545', zIndex: '10000',
                        padding: '5px 0', borderRadius: '3px', boxShadow: '0 5px 15px rgba(0,0,0,0.5)',
                        minWidth: '120px'
                    });

                    const createItem = (label, action) => {
                        const it = document.createElement('div');
                        it.innerText = label;
                        Object.assign(it.style, { padding: '6px 12px', fontSize: '11px', color: 'var(--editor-text)', cursor: 'pointer' });
                        it.onmouseover = () => it.style.background = 'var(--editor-surface-hover)';
                        it.onmouseout = () => it.style.background = 'transparent';
                        it.onclick = action;
                        return it;
                    };

                    menu.appendChild(createItem('Rename', async () => {
                        const newName = await EditorModal.prompt("Rename State", state.name);
                        if (newName && newName !== state.name) {
                            const uniqueName = logic.getUniqueStateName(newName, state.id);
                            state.name = uniqueName;
                            window.refreshLogicStates();
                        }
                        menu.remove();
                    }));

                    menu.appendChild(createItem('Change Color', () => {
                        colorInput.click();
                        menu.remove();
                    }));

                    menu.appendChild(createItem(logic.startupStateId === state.id ? 'Unset Startup State' : 'Set as Startup State', () => {
                        logic.setStartupState(state.id);
                        menu.remove();
                    }));

                    menu.appendChild(createItem('Edit Comment', async () => {
                        const newComment = await EditorModal.prompt("State Comment", state.comment || '');
                        logic.setStateComment(state.id, newComment);
                        menu.remove();
                    }));

                    const hr = document.createElement('div');
                    hr.style.height = '1px'; hr.style.background = '#454545'; hr.style.margin = '4px 0';
                    menu.appendChild(hr);

                    menu.appendChild(createItem('Delete State', async () => {
                        const confirmed = await EditorModal.confirm("Delete State", `Delete state "${state.name}"?`, true);
                        if (confirmed) {
                            logic.deleteState(state.id);
                            window.refreshLogicStates();
                        }
                        menu.remove();
                    }, '#ff6666'));

                    document.body.appendChild(menu);
                    const close = (evt) => { if (!menu.contains(evt.target)) { menu.remove(); window.removeEventListener('mousedown', close); } };
                    setTimeout(() => window.addEventListener('mousedown', close), 10);
                };

                // Row 1: Header
                const header = document.createElement('div');
                Object.assign(header.style, {
                    background: state.color || '#3498db',
                    height: '24px',
                    display: 'flex',
                    alignItems: 'center',
                    padding: '0 8px',
                    color: '#fff',
                    fontWeight: 'bold',
                    fontSize: '11px',
                    textShadow: '0 1px 2px rgba(0,0,0,0.5)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    width: '100%',
                    boxSizing: 'border-box'
                });
                const headerName = document.createElement('span');
                headerName.style.flex = '1';
                headerName.style.overflow = 'hidden';
                headerName.style.textOverflow = 'ellipsis';
                headerName.innerText = state.name;
                headerName.title = state.name; // Tooltip for full name
                headerName.style.marginRight = '4px'; // Space before icons/buttons
                header.appendChild(headerName);

                if (logic.startupStateId === state.id) {
                    const star = document.createElement('span');
                    const starIcon = 'url("engine/editor/ui/icons/star.svg")';
                    star.title = 'Startup State';
                    Object.assign(star.style, {
                        marginLeft: '4px',
                        width: '13px',
                        height: '13px',
                        display: 'inline-block',
                        flex: '0 0 auto',
                        backgroundColor: '#f6d365',
                        WebkitMaskImage: starIcon,
                        WebkitMaskRepeat: 'no-repeat',
                        WebkitMaskPosition: 'center',
                        WebkitMaskSize: 'contain',
                        maskImage: starIcon,
                        maskRepeat: 'no-repeat',
                        maskPosition: 'center',
                        maskSize: 'contain'
                    });
                    header.appendChild(star);
                }

                if (state.comment) {
                    const chat = document.createElement('span');
                    const messageIcon = 'url("engine/editor/ui/icons/message.svg")';
                    chat.title = 'View Comment';
                    chat.onclick = (e) => {
                        e.stopPropagation();
                        EditorModal.confirm('State Comment', state.comment);
                    };
                    Object.assign(chat.style, {
                        marginLeft: '4px',
                        width: '13px',
                        height: '13px',
                        display: 'inline-block',
                        flex: '0 0 auto',
                        cursor: 'pointer',
                        backgroundColor: '#ffffff',
                        WebkitMaskImage: messageIcon,
                        WebkitMaskRepeat: 'no-repeat',
                        WebkitMaskPosition: 'center',
                        WebkitMaskSize: 'contain',
                        maskImage: messageIcon,
                        maskRepeat: 'no-repeat',
                        maskPosition: 'center',
                        maskSize: 'contain'
                    });
                    header.appendChild(chat);
                }

                item.appendChild(header);

                // Right-side controls in header
                const controls = document.createElement('div');
                Object.assign(controls.style, {
                    display: 'flex',
                    gap: '2px',
                    alignItems: 'center',
                    paddingRight: '2px'
                });

                const btnStyle = `
                    cursor: pointer;
                    width: 18px;
                    height: 18px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    border-radius: 2px;
                    font-size: 11px;
                    color: rgba(255,255,255,0.7);
                    background: rgba(0,0,0,0.2);
                    transition: background 0.2s, color 0.2s;
                `;

                const upBtn = document.createElement('div');
                upBtn.textContent = MOVE_UP_ARROW;
                upBtn.style.cssText = btnStyle;
                upBtn.className = 'state-btn';
                upBtn.title = "Move Up";
                upBtn.onclick = (e) => { e.stopPropagation(); logic.reorderState(state.id, -1); };
                upBtn.onmouseenter = () => { upBtn.style.background = 'rgba(255,255,255,0.2)'; upBtn.style.color = '#fff'; };
                upBtn.onmouseleave = () => { upBtn.style.background = 'rgba(0,0,0,0.2)'; upBtn.style.color = 'rgba(255,255,255,0.7)'; };
                controls.appendChild(upBtn);

                const downBtn = document.createElement('div');
                downBtn.textContent = DISCLOSURE_DOWN;
                downBtn.style.cssText = btnStyle;
                downBtn.className = 'state-btn';
                downBtn.title = "Move Down";
                downBtn.onclick = (e) => { e.stopPropagation(); logic.reorderState(state.id, 1); };
                downBtn.onmouseenter = () => { downBtn.style.background = 'rgba(255,255,255,0.2)'; downBtn.style.color = '#fff'; };
                downBtn.onmouseleave = () => { downBtn.style.background = 'rgba(0,0,0,0.2)'; downBtn.style.color = 'rgba(255,255,255,0.7)'; };
                controls.appendChild(downBtn);

                header.appendChild(controls);

                // Hidden color picker trigger
                const colorInput = document.createElement('input');
                colorInput.type = 'color';
                colorInput.value = (state.color && state.color.length === 7) ? state.color : 'var(--editor-text-soft)888';
                colorInput.style.visibility = 'hidden';
                colorInput.style.position = 'absolute';
                colorInput.style.width = '0';
                colorInput.style.height = '0';
                item.appendChild(colorInput);

                colorInput.onchange = (e) => {
                    state.color = e.target.value;
                    window.refreshLogicStates();
                };

                stateList.appendChild(item);
            });
        };

        const logicSubContainer = document.createElement('div');
        logicSubContainer.style.flex = '1';
        logicSubContainer.style.position = 'relative';
        logicContentWrapper.appendChild(logicSubContainer);

        // Reuse or Initialize our Custom SVG Logic System
        if (panel.logicSystem) {
            panel.logicSystem.reparent(logicSubContainer);
        } else {
            panel.logicSystem = new LogicSystem(logicSubContainer);
        }
        const logicSystem = panel.logicSystem;
        window.logicSystemInstance = logicSystem; // Global ref for easy UI access
        emitLogicTraceSubscription();
        if (typeof window.refreshLogicStates === 'function') {
            window.refreshLogicStates();
        }
        setTimeout(async () => {
            await refreshLogicFileDropdown(logicSystem.currentPath || '');
            await tryOpenPreferredGlobalLogic();
        }, 0);

        const portTypeOptions = ['exec', 'float', 'int', 'string', 'boolean', 'object', 'vec2', 'vec3', 'any'];

        const makeGroupFieldLabel = (text) => {
            const label = document.createElement('div');
            label.innerText = text;
            label.style.fontSize = '10px';
            label.style.fontWeight = 'bold';
            label.style.color = 'var(--editor-text-soft)';
            label.style.textTransform = 'uppercase';
            label.style.letterSpacing = '0.04em';
            return label;
        };

        const renderGroupEditor = () => {
            groupBody.innerHTML = '';

            const group = (typeof logicSystem.getEditingGroupDetails === 'function')
                ? logicSystem.getEditingGroupDetails()
                : null;

            if (!group) {
                const empty = document.createElement('div');
                empty.innerText = 'No group selected';
                empty.style.fontSize = '12px';
                empty.style.color = 'var(--editor-text-soft)';
                groupBody.appendChild(empty);
                return;
            }

            const nameWrap = document.createElement('div');
            nameWrap.style.display = 'flex';
            nameWrap.style.flexDirection = 'column';
            nameWrap.style.gap = '4px';
            nameWrap.appendChild(makeGroupFieldLabel('Group Name'));

            const groupNameInput = document.createElement('input');
            groupNameInput.type = 'text';
            groupNameInput.value = group.name || '';
            groupNameInput.style.width = '100%';
            groupNameInput.style.boxSizing = 'border-box';
            groupNameInput.style.background = 'var(--editor-surface-1)';
            groupNameInput.style.border = '1px solid var(--editor-border)';
            groupNameInput.style.color = 'var(--editor-text)';
            groupNameInput.style.padding = '6px 8px';
            groupNameInput.style.borderRadius = '4px';
            groupNameInput.style.fontSize = '12px';
            groupNameInput.onchange = async () => {
                const savedName = await logicSystem.renameEditingGroup(groupNameInput.value);
                if (savedName !== null && savedName !== undefined) {
                    groupNameInput.value = savedName;
                }
                renderGroupEditor();
            };
            nameWrap.appendChild(groupNameInput);
            groupBody.appendChild(nameWrap);

            const selectedSide = group.selectedSide || null;
            if (selectedSide) {
                const hint = document.createElement('div');
                hint.innerText = selectedSide === 'input' ? 'Editing: Inputs node' : 'Editing: Outputs node';
                hint.style.fontSize = '11px';
                hint.style.color = 'var(--editor-accent)';
                hint.style.padding = '2px 0';
                groupBody.appendChild(hint);
            }

            const sections = selectedSide
                ? [{ title: selectedSide === 'input' ? 'Inputs' : 'Outputs', side: selectedSide, ports: selectedSide === 'input' ? group.inputs : group.outputs }]
                : [
                    { title: 'Inputs', side: 'input', ports: group.inputs },
                    { title: 'Outputs', side: 'output', ports: group.outputs }
                ];

            const renderPortList = (entry) => {
                const section = document.createElement('div');
                section.style.display = 'flex';
                section.style.flexDirection = 'column';
                section.style.gap = '6px';

                const headerRow = document.createElement('div');
                headerRow.style.display = 'flex';
                headerRow.style.alignItems = 'center';
                headerRow.style.justifyContent = 'space-between';

                const title = makeGroupFieldLabel(entry.title);
                headerRow.appendChild(title);

                const addBtn = document.createElement('button');
                addBtn.type = 'button';
                addBtn.innerText = '+';
                addBtn.title = entry.side === 'input' ? 'Add input' : 'Add output';
                addBtn.style.minWidth = '22px';
                addBtn.style.height = '20px';
                addBtn.style.border = '1px solid var(--editor-border)';
                addBtn.style.background = 'var(--editor-surface-1)';
                addBtn.style.color = 'var(--editor-text)';
                addBtn.style.borderRadius = '4px';
                addBtn.style.cursor = 'pointer';
                addBtn.onclick = async () => {
                    if (typeof logicSystem.addEditingGroupPort === 'function') {
                        await logicSystem.addEditingGroupPort(entry.side);
                        renderGroupEditor();
                    }
                };
                headerRow.appendChild(addBtn);
                section.appendChild(headerRow);

                if (!entry.ports || entry.ports.length === 0) {
                    const empty = document.createElement('div');
                    empty.innerText = 'None';
                    empty.style.fontSize = '11px';
                    empty.style.color = 'var(--editor-text-soft)';
                    section.appendChild(empty);
                    groupBody.appendChild(section);
                    return;
                }

                entry.ports.forEach((port, portIndex) => {
                    const row = document.createElement('div');
                    row.style.display = 'grid';
                    row.style.gridTemplateColumns = '1fr 72px 22px 22px';
                    row.style.gap = '6px';
                    row.style.alignItems = 'center';

                    const nameInput = document.createElement('input');
                    nameInput.type = 'text';
                    nameInput.value = port.name || port.id || '';
                    nameInput.title = port.id || '';
                    nameInput.style.width = '100%';
                    nameInput.style.boxSizing = 'border-box';
                    nameInput.style.background = 'var(--editor-surface-1)';
                    nameInput.style.border = '1px solid var(--editor-border)';
                    nameInput.style.color = 'var(--editor-text)';
                    nameInput.style.padding = '5px 7px';
                    nameInput.style.borderRadius = '4px';
                    nameInput.style.fontSize = '11px';
                    nameInput.onchange = async () => {
                        await logicSystem.updateEditingGroupPort(entry.side, port.id, { name: nameInput.value });
                        renderGroupEditor();
                    };
                    row.appendChild(nameInput);

                    const typeSelect = document.createElement('select');
                    typeSelect.style.width = '100%';
                    typeSelect.style.boxSizing = 'border-box';
                    typeSelect.style.background = 'var(--editor-surface-1)';
                    typeSelect.style.border = '1px solid var(--editor-border)';
                    typeSelect.style.color = 'var(--editor-text)';
                    typeSelect.style.padding = '5px 6px';
                    typeSelect.style.borderRadius = '4px';
                    typeSelect.style.fontSize = '11px';

                    portTypeOptions.forEach((type) => {
                        const option = document.createElement('option');
                        option.value = type;
                        option.innerText = type;
                        if (String(port.type || 'any') === type) option.selected = true;
                        typeSelect.appendChild(option);
                    });

                    typeSelect.onchange = async () => {
                        await logicSystem.updateEditingGroupPort(entry.side, port.id, { type: typeSelect.value });
                        renderGroupEditor();
                    };
                    row.appendChild(typeSelect);

                    const moveUpBtn = document.createElement('button');
                    moveUpBtn.type = 'button';
                    moveUpBtn.innerText = MOVE_UP_ARROW;
                    moveUpBtn.title = 'Move up';
                    moveUpBtn.style.width = '22px';
                    moveUpBtn.style.height = '22px';
                    moveUpBtn.style.border = '1px solid var(--editor-border)';
                    moveUpBtn.style.background = 'var(--editor-surface-1)';
                    moveUpBtn.style.color = 'var(--editor-text)';
                    moveUpBtn.style.borderRadius = '4px';
                    moveUpBtn.style.cursor = 'pointer';
                    if (portIndex === 0) {
                        moveUpBtn.disabled = true;
                        moveUpBtn.style.opacity = '0.45';
                        moveUpBtn.style.cursor = 'default';
                    }
                    moveUpBtn.onclick = async () => {
                        if (moveUpBtn.disabled) return;
                        if (typeof logicSystem.moveEditingGroupPort === 'function') {
                            const moved = await logicSystem.moveEditingGroupPort(entry.side, port.id, -1);
                            if (moved) renderGroupEditor();
                        }
                    };
                    row.appendChild(moveUpBtn);

                    const removeBtn = document.createElement('button');
                    removeBtn.type = 'button';
                    removeBtn.innerText = 'x';
                    removeBtn.title = 'Remove';
                    removeBtn.style.width = '22px';
                    removeBtn.style.height = '22px';
                    removeBtn.style.border = '1px solid var(--editor-border)';
                    removeBtn.style.background = 'var(--editor-surface-1)';
                    removeBtn.style.color = 'var(--editor-text)';
                    removeBtn.style.borderRadius = '4px';
                    removeBtn.style.cursor = 'pointer';
                    removeBtn.onclick = async () => {
                        if (typeof logicSystem.removeEditingGroupPort === 'function') {
                            await logicSystem.removeEditingGroupPort(entry.side, port.id);
                            renderGroupEditor();
                        }
                    };
                    row.appendChild(removeBtn);

                    section.appendChild(row);
                });

                groupBody.appendChild(section);
            };

            sections.forEach(renderPortList);
        };

        const updateLogicViewContext = (ctx) => {
            const context = ctx || (typeof logicSystem.getViewContext === 'function' ? logicSystem.getViewContext() : null);
            if (!context) return;

            const trail = context.mode === 'group'
                ? context.stateName + ' > ' + (context.groupName || 'Group')
                : (context.stateName || 'Main');
            viewContextLabel.innerText = 'State: ' + trail;

            const inGroup = !!context.canGoBack;
            backToStateBtn.style.display = inGroup ? 'inline-flex' : 'none';
            stateSidebar.style.display = inGroup ? 'none' : 'flex';
            groupSidebar.style.display = inGroup ? 'flex' : 'none';

            if (inGroup) renderGroupEditor();
        };

        logicSystem.onViewContextChange = updateLogicViewContext;
        backToStateBtn.onclick = async () => {
            const closed = await logicSystem.exitGroupEditor(true);
            if (closed) updateLogicViewContext();
        };
        updateLogicViewContext();

        // Selection Change listener
        logicSystem.onSelectionChange = (count) => {
            deleteSelectedBtn.style.display = count > 0 ? 'block' : 'none';
            const ctx = (typeof logicSystem.getViewContext === 'function') ? logicSystem.getViewContext() : null;
            if (ctx && ctx.mode === 'group') {
                renderGroupEditor();
            }
        };

        addNodeBtn.onclick = (e) => {
            const rect = addNodeBtn.getBoundingClientRect();
            panel.logicSystem.showAddNodeMenu(rect.left, rect.bottom);
        };

        importCustomNodeBtn.onclick = async () => {
            if (typeof logicSystem.importCustomGroupNode === 'function') {
                await logicSystem.importCustomGroupNode();
            }
        };

        focusBtn.onclick = () => logicSystem.focusSelection();
        deleteSelectedBtn.onclick = () => logicSystem.deleteNodes([...logicSystem.selectedNodes]);

        saveBtn.onclick = () => logicSystem.save();

        panel.onResize = () => {
            // LogicSystem is SVG based and handles its own scaling
        };
    }

    return container;
}














