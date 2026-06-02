// Panels.js
import { LogicSystem } from '../logic/LogicSystem.js?v=115';
import { createGUIEditorPanel } from './GUIEditorPanel.js?v=94';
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
                return;
            }
            if (payload.type === 'logic-state-sync' && payload.state) {
                dispatchLogicStateSync(payload.state);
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

function dispatchLogicStateSync(sync) {
    if (typeof window === 'undefined' || !sync) return;
    const logicSystem = window.logicSystemInstance;
    if (!logicSystem || typeof logicSystem.applyRuntimeStateSync !== 'function') return;
    logicSystem.applyRuntimeStateSync(sync);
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

function normalizeEditorConsoleLevel(level, source = '') {
    const levelText = String(level || '').trim().toLowerCase();
    const sourceText = String(source || '').trim().toLowerCase();
    if (sourceText.includes('print') && levelText !== 'error') return 'info';
    if (levelText === 'error') return 'error';
    if (levelText === 'warn' || levelText === 'warning') return 'warn';
    if (levelText === 'info' || levelText === 'log' || levelText === 'print' || levelText === 'debug') return 'info';
    return 'warn';
}

function getEditorConsoleEntryKey(entry) {
    if (entry && entry.diagnosticKey) return String(entry.diagnosticKey);
    return [
        entry.level,
        entry.source,
        entry.message,
        entry.objectName,
        entry.logicName,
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

function getEditorConsoleEntryCopyText(entry) {
    const entryLevel = normalizeEditorConsoleLevel(entry.level, entry.source);
    const levelText = entryLevel === 'error' ? 'ERROR' : (entryLevel === 'warn' ? 'WARN' : '');
    const count = Math.max(1, Number(entry.count) || 1);
    const levelPrefix = levelText ? `[${levelText}] ` : '';
    const lines = [
        `${levelPrefix}${entry.source || 'Runtime'} ${new Date(entry.time).toLocaleTimeString()} x${count}`,
        entry.message || ''
    ];

    if (entry.nodeLabel) lines.push(`Node: ${entry.nodeLabel}`);
    if (entry.objectName) lines.push(`Object: ${entry.objectName}`);
    if (entry.logicName) lines.push(`Logic: ${entry.logicName}`);
    if (entry.scriptPath) lines.push(`Logic Path: ${entry.scriptPath}`);
    if (entry.details) lines.push(`Details: ${entry.details}`);
    return lines.filter(Boolean).join('\n');
}

async function copyEditorConsoleText(text) {
    const value = String(text || '').trim();
    if (!value) return false;

    if (typeof navigator !== 'undefined' && navigator.clipboard && window.isSecureContext) {
        try {
            await navigator.clipboard.writeText(value);
            return true;
        } catch (_error) {
            // Fallback below.
        }
    }

    const textarea = document.createElement('textarea');
    textarea.value = value;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-10000px';
    textarea.style.left = '-10000px';
    document.body.appendChild(textarea);
    textarea.select();

    let copied = false;
    try {
        copied = document.execCommand('copy');
    } catch (_error) {
        copied = false;
    }
    document.body.removeChild(textarea);
    return copied;
}

function pushEditorConsoleEntry(entry) {
    const store = ensureEditorConsoleStore();
    if (!store || !entry) return;
    const normalizedSource = normalizeEditorConsoleSource(entry.source);
    const normalizedLevel = normalizeEditorConsoleLevel(entry.level, normalizedSource);

    upsertEditorConsoleEntry(store, {
        time: Number(entry.time) || Date.now(),
        level: normalizedLevel,
        source: normalizedSource,
        message: normalizeEditorConsoleMessage(entry.message),
        diagnosticId: entry.diagnosticId ? String(entry.diagnosticId) : '',
        diagnosticKey: entry.diagnosticKey ? String(entry.diagnosticKey) : '',
        objectName: entry.objectName ? String(entry.objectName) : '',
        logicName: entry.logicName ? String(entry.logicName) : '',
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
    updateEditorConsoleToolbarIndicator();
}

function clearEditorConsoleEntries() {
    const store = ensureEditorConsoleStore();
    if (!store) return;
    store.entries.length = 0;
    if (typeof window.__renderEditorConsolePanel === 'function') {
        window.__renderEditorConsolePanel();
    }
    window.dispatchEvent(new CustomEvent('editor-console-updated'));
    updateEditorConsoleToolbarIndicator();
}

function getEditorConsolePanel(layoutMgr) {
    if (!layoutMgr || !layoutMgr.panels) return null;
    for (const panel of layoutMgr.panels) {
        if (panel && panel.type === 'console') return panel;
    }
    return null;
}

function isConsolePanelVisible(layoutMgr) {
    const panel = getEditorConsolePanel(layoutMgr);
    if (!panel || !panel.element) return false;
    if (!panel.element.isConnected) return false;
    if (panel.element.style.display === 'none') return false;
    if (panel.parent && typeof panel.parent.containsPanel === 'function' && panel.parent.activePanel && panel.parent.activePanel !== panel) {
        return false;
    }
    return true;
}

function openOrFocusConsolePanel(layoutMgr) {
    if (!layoutMgr) return false;
    const panel = getEditorConsolePanel(layoutMgr);
    if (panel) {
        if (panel.parent && typeof panel.parent.setActivePanel === 'function') {
            panel.parent.setActivePanel(panel);
            if (panel.parent.isFloating && typeof layoutMgr.bringPanelToFront === 'function') {
                layoutMgr.bringPanelToFront(panel.parent);
            }
        } else if (panel.isFloating && typeof layoutMgr.bringPanelToFront === 'function') {
            layoutMgr.bringPanelToFront(panel);
        }
        return true;
    }
    if (typeof layoutMgr.openPanel === 'function') {
        layoutMgr.openPanel('console');
        return true;
    }
    return false;
}

function ensureEditorConsoleToolbarIndicator() {
    if (typeof document === 'undefined') return null;
    const toolbar = document.getElementById('toolbar');
    if (!toolbar) return null;

    let indicator = document.getElementById('toolbar-console-indicator');
    if (indicator) return indicator;

    indicator = document.createElement('button');
    indicator.id = 'toolbar-console-indicator';
    indicator.type = 'button';
    indicator.className = 'tool-btn toolbar-console-indicator';
    indicator.setAttribute('aria-label', 'Open Console');
    indicator.title = 'Open Console';
    indicator.innerHTML = '<span class="toolbar-console-indicator-icon"></span>';
    indicator.onclick = (event) => {
        event.preventDefault();
        event.stopPropagation();
        openOrFocusConsolePanel(window.layoutMgr);
        updateEditorConsoleToolbarIndicator();
    };

    toolbar.appendChild(indicator);
    return indicator;
}

function updateEditorConsoleToolbarIndicator() {
    if (typeof window === 'undefined') return;
    const indicator = ensureEditorConsoleToolbarIndicator();
    if (!indicator) return;

    const store = ensureEditorConsoleStore();
    const entries = Array.isArray(store && store.entries) ? store.entries : [];
    const hasEntries = entries.length > 0;
    const consoleVisible = isConsolePanelVisible(window.layoutMgr);

    if (!hasEntries || consoleVisible) {
        indicator.style.display = 'none';
        indicator.classList.remove('is-info', 'is-warn', 'is-error');
        return;
    }

    const hasWarn = entries.some((entry) => normalizeEditorConsoleLevel(entry && entry.level, entry && entry.source) === 'warn');
    const hasError = entries.some((entry) => normalizeEditorConsoleLevel(entry && entry.level, entry && entry.source) === 'error');
    const severityClass = hasError ? 'is-error' : (hasWarn ? 'is-warn' : 'is-info');
    indicator.style.display = 'inline-flex';
    indicator.classList.toggle('is-error', severityClass === 'is-error');
    indicator.classList.toggle('is-warn', severityClass === 'is-warn');
    indicator.classList.toggle('is-info', severityClass === 'is-info');
    indicator.title = hasError
        ? 'Runtime errors detected. Click to open Console.'
        : (hasWarn
            ? 'Runtime warnings detected. Click to open Console.'
            : 'Runtime messages detected. Click to open Console.');
}

function createConsolePanel(panel) {
    ensureEditorConsoleStore();
    ensureEditorConsoleBridge();
    const container = document.createElement('div');
    container.id = 'panel-console-container';
    container.className = 'editor-panel-root editor-panel-surface editor-panel-col';

    const toolbar = document.createElement('div');
    toolbar.className = 'editor-console-toolbar';

    const summary = document.createElement('div');
    summary.className = 'editor-console-summary';

    const title = document.createElement('div');
    title.textContent = 'Runtime Console';
    title.className = 'editor-console-title';
    summary.appendChild(title);

    const subtitle = document.createElement('div');
    subtitle.textContent = '';
    subtitle.className = 'editor-console-subtitle';
    summary.appendChild(subtitle);

    toolbar.appendChild(summary);

    const toolbarActions = document.createElement('div');
    toolbarActions.className = 'editor-console-toolbar-actions';

    const count = document.createElement('span');
    count.className = 'editor-console-count';
    toolbarActions.appendChild(count);

    const clearBtn = document.createElement('button');
    clearBtn.className = 'gc-btn-small';
    clearBtn.textContent = 'Clear';
    clearBtn.onclick = () => clearEditorConsoleEntries();
    toolbarActions.appendChild(clearBtn);

    toolbar.appendChild(toolbarActions);
    container.appendChild(toolbar);

    const list = document.createElement('div');
    list.className = 'editor-console-list';
    container.appendChild(list);

    const renderEntries = () => {
        const store = ensureEditorConsoleStore();
        const entries = Array.isArray(store && store.entries) ? store.entries : [];
        count.textContent = `${entries.length} item${entries.length === 1 ? '' : 's'}`;
        const nearBottom = (list.scrollHeight - list.scrollTop - list.clientHeight) < 24;
        list.innerHTML = '';

        if (!entries.length) {
            const empty = document.createElement('div');
            empty.textContent = 'No runtime messages yet.';
            empty.className = 'editor-console-empty';
            list.appendChild(empty);
            return;
        }

        entries.slice().reverse().forEach((entry) => {
            const entryLevel = normalizeEditorConsoleLevel(entry && entry.level, entry && entry.source);
            const row = document.createElement('div');
            row.className = `editor-console-row ${entryLevel === 'error' ? 'is-error' : (entryLevel === 'warn' ? 'is-warn' : 'is-info')}`;

            const meta = document.createElement('div');
            meta.className = 'editor-console-meta';

            if (entryLevel !== 'info') {
                const badge = document.createElement('span');
                badge.textContent = entryLevel === 'error' ? 'ERROR' : 'WARN';
                badge.className = `editor-console-badge ${entryLevel === 'error' ? 'is-error' : 'is-warn'}`;
                meta.appendChild(badge);
            }

            const source = document.createElement('span');
            source.textContent = entry.source || 'Runtime';
            source.className = 'editor-console-source';
            meta.appendChild(source);

            const time = document.createElement('span');
            time.textContent = new Date(entry.time).toLocaleTimeString();
            time.className = 'editor-console-time';
            meta.appendChild(time);

            const countBadge = document.createElement('span');
            countBadge.textContent = `x${Number(entry.count) || 1}`;
            countBadge.className = 'editor-console-count-badge';
            meta.appendChild(countBadge);

            const copyBtn = document.createElement('button');
            copyBtn.type = 'button';
            copyBtn.className = 'editor-console-copy-btn';
            copyBtn.title = 'Copy warning/error';
            copyBtn.setAttribute('aria-label', 'Copy warning/error');
            copyBtn.onclick = async (event) => {
                event.preventDefault();
                event.stopPropagation();
                const copied = await copyEditorConsoleText(getEditorConsoleEntryCopyText(entry));
                copyBtn.classList.toggle('is-copied', copied);
                copyBtn.title = copied ? 'Copied' : 'Copy failed';
                window.setTimeout(() => {
                    copyBtn.classList.remove('is-copied');
                    copyBtn.title = 'Copy warning/error';
                }, 1200);
            };
            const copyIcon = document.createElement('span');
            copyIcon.className = 'editor-console-copy-icon';
            copyBtn.appendChild(copyIcon);
            meta.appendChild(copyBtn);

            row.appendChild(meta);

            const message = document.createElement('div');
            message.textContent = entry.message || '';
            message.className = 'editor-console-message';
            row.appendChild(message);

            const details = [
                entry.nodeLabel ? `Node: ${entry.nodeLabel}` : '',
                entry.objectName ? `Object: ${entry.objectName}` : '',
                entry.logicName ? `Logic: ${entry.logicName}` : '',
                entry.scriptPath ? `Logic Path: ${entry.scriptPath}` : ''
            ].filter(Boolean);

            if (details.length) {
                const detailLine = document.createElement('div');
                detailLine.textContent = details.join('  |  ');
                detailLine.className = 'editor-console-detail';
                row.appendChild(detailLine);
            }

            if (entry.details) {
                const extra = document.createElement('div');
                extra.textContent = entry.details;
                extra.className = 'editor-console-extra';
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
    const bridgeRefreshTimer = window.setInterval(() => {
        ensureEditorConsoleBridge();
    }, 1000);
    window.__renderEditorConsolePanel = renderEntries;
    container._panelCleanup = () => {
        window.removeEventListener('editor-console-updated', handleUpdate);
        window.clearInterval(bridgeRefreshTimer);
        if (window.__renderEditorConsolePanel === renderEntries) {
            window.__renderEditorConsolePanel = null;
        }
    };

    renderEntries();
    return container;
}

const refreshDebugPanel = () => {
    const colliderToggle = document.getElementById('chk-show-colliders');
    if (colliderToggle) {
        colliderToggle.checked = !!(window.engineRef && window.engineRef.debugDrawer && window.engineRef.debugDrawer.enabled);
    }

    const statsToggle = document.getElementById('chk-show-engine-stats');
    if (statsToggle) statsToggle.checked = !!(window.engineRef && window.engineRef.showFPS);
};

if (typeof window !== 'undefined') {
    ensureEditorConsoleBridge();
    ensureEditorConsoleToolbarIndicator();
    updateEditorConsoleToolbarIndicator();
    if (!window.__editorConsoleToolbarIndicatorTimer) {
        window.__editorConsoleToolbarIndicatorTimer = window.setInterval(() => {
            updateEditorConsoleToolbarIndicator();
        }, 500);
    }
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
    if (!window.__logicStateSyncEventBridgeInstalled) {
        window.__logicStateSyncEventBridgeInstalled = true;
        window.addEventListener('logic-state-sync', (event) => {
            const sync = event && event.detail ? event.detail : null;
            dispatchLogicStateSync(sync);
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

function setActivePreferenceTab(container, tabId, panel = null) {
    if (!container) return false;
    const normalizedTabId = String(tabId || '').trim();
    if (!normalizedTabId) return false;

    const navItems = Array.from(container.querySelectorAll('.gc-nav-item[data-pref-tab]'));
    const tabPanels = Array.from(container.querySelectorAll('.gc-tab-panel[data-pref-panel]'));
    if (!navItems.length || !tabPanels.length) return false;

    let found = false;
    navItems.forEach((item) => {
        const itemTab = String(item.getAttribute('data-pref-tab') || '').trim();
        const isActive = itemTab === normalizedTabId;
        if (isActive) found = true;
        item.classList.toggle('is-active', isActive);
        item.setAttribute('aria-selected', isActive ? 'true' : 'false');
        item.setAttribute('tabindex', isActive ? '0' : '-1');
    });
    if (!found) return false;

    tabPanels.forEach((section) => {
        const sectionTab = String(section.getAttribute('data-pref-panel') || '').trim();
        const isActive = sectionTab === normalizedTabId;
        section.classList.toggle('is-active', isActive);
        section.hidden = !isActive;
    });

    container.setAttribute('data-pref-active-tab', normalizedTabId);
    if (panel && panel.state) {
        panel.state.preferencesActiveTab = normalizedTabId;
    }
    return true;
}

function initializePreferenceTabs(container, panel = null) {
    if (!container) return false;
    const navItems = Array.from(container.querySelectorAll('.gc-nav-item[data-pref-tab]'));
    if (!navItems.length) return false;

    if (container.dataset.prefTabsInitialized !== 'true') {
        container.addEventListener('click', (event) => {
            const tabButton = event.target.closest('.gc-nav-item[data-pref-tab]');
            if (!tabButton || !container.contains(tabButton)) return;
            event.preventDefault();
            const tabId = tabButton.getAttribute('data-pref-tab');
            if (tabId) setActivePreferenceTab(container, tabId, panel);
        });
        container.dataset.prefTabsInitialized = 'true';
    }

    const requestedTab = String(
        (panel && panel.state && panel.state.preferencesActiveTab)
        || container.getAttribute('data-pref-active-tab')
        || ''
    ).trim();
    const defaultTab = String(navItems[0].getAttribute('data-pref-tab') || '').trim();
    const targetTab = requestedTab || defaultTab;
    if (!targetTab) return false;

    if (setActivePreferenceTab(container, targetTab, panel)) return true;
    return setActivePreferenceTab(container, defaultTab, panel);
}

const DEFAULT_PREFERENCE_KEYMAP_BINDINGS = Object.freeze({
    forward: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['KeyW']) })]),
    backward: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['KeyS']) })]),
    left: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['KeyA']) })]),
    right: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['KeyD']) })]),
    up: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['KeyE']) })]),
    down: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['KeyQ']) })]),
    boost: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['Shift']) })]),
    mode_translate: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyW']) })]),
    mode_rotate: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyE']) })]),
    mode_scale: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyR']) })]),
    modal_translate: Object.freeze([]),
    modal_rotate: Object.freeze([]),
    modal_rotate_trackball: Object.freeze([]),
    modal_scale: Object.freeze([]),
    modal_confirm: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['Enter']) })]),
    modal_cancel: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['Escape']) })]),
    modal_constraint_x: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyX']) })]),
    modal_constraint_y: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyY']) })]),
    modal_constraint_z: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyZ']) })]),
    modal_exclude_x: Object.freeze([]),
    modal_exclude_y: Object.freeze([]),
    modal_exclude_z: Object.freeze([]),
    modal_translate_constraint_x_sequence: Object.freeze([]),
    modal_translate_constraint_y_sequence: Object.freeze([]),
    modal_translate_constraint_z_sequence: Object.freeze([]),
    modal_rotate_constraint_x_sequence: Object.freeze([]),
    modal_rotate_constraint_y_sequence: Object.freeze([]),
    modal_rotate_constraint_z_sequence: Object.freeze([]),
    modal_scale_constraint_x_sequence: Object.freeze([]),
    modal_scale_constraint_y_sequence: Object.freeze([]),
    modal_scale_constraint_z_sequence: Object.freeze([]),
    open_context_menu: Object.freeze([]),
    focus_selected: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyF']) })]),
    pilot_selected_camera: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['Shift', 'KeyF']) })]),
    toggle_visibility_selected: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyH']) })]),
    reveal_hidden_all: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['Alt', 'KeyH']) })]),
    toggle_selection_lock_selected: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyL']) })]),
    unlock_selection_lock_all: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['Alt', 'KeyL']) })]),
    duplicate_selected: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['Shift', 'KeyD']) })]),
    delete_selected: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['Delete']) })]),
    play_game_external: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['Alt', 'KeyP']) })]),
    play_game_embedded: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyP']) })]),
    stop_game_embedded: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['Escape']) })]),
    reset_position: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['Shift', 'KeyW']) })]),
    reset_rotation: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['Shift', 'KeyE']) })]),
    reset_scale: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['Shift', 'KeyR']) })]),
    select_object: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['MouseLeft']) })]),
    orbit_view: Object.freeze([
        Object.freeze({ trigger: 'hold', tokens: Object.freeze(['MouseMiddle']) }),
        Object.freeze({ trigger: 'hold', tokens: Object.freeze(['Alt', 'MouseLeft']) })
    ]),
    pan_view: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['Shift', 'MouseMiddle']) })]),
    look_view: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['MouseRight']) })]),
    zoom_view: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['MouseWheel']) })])
});
const PREFERENCE_KEYMAP_MAX_BINDINGS_PER_ACTION = 3;
const PREFERENCE_KEYMAP_MAX_TOKENS_PER_BINDING = 4;
const PREFERENCE_KEYMAP_DEFAULT_TRIGGER = 'hold';
const PREFERENCE_KEYMAP_ALLOWED_TRIGGERS = Object.freeze(['hold', 'press', 'release', 'double_click', 'hold_time', 'sequence']);
const PREFERENCE_KEYMAP_HOLD_TIME_DEFAULT_MS = 350;
const PREFERENCE_KEYMAP_HOLD_TIME_MIN_MS = 100;
const PREFERENCE_KEYMAP_HOLD_TIME_MAX_MS = 3000;
const PREFERENCE_KEYMAP_DOUBLE_CLICK_DEFAULT_MS = 260;
const PREFERENCE_KEYMAP_DOUBLE_CLICK_MIN_MS = 120;
const PREFERENCE_KEYMAP_DOUBLE_CLICK_MAX_MS = 1000;
const PREFERENCE_KEYMAP_SEQUENCE_DEFAULT_GAP_MS = 450;
const PREFERENCE_KEYMAP_SEQUENCE_MIN_GAP_MS = 120;
const PREFERENCE_KEYMAP_SEQUENCE_MAX_GAP_MS = 2500;
const PREFERENCE_KEYMAP_TRIGGER_LABELS = Object.freeze({
    hold: 'Hold',
    press: 'Press',
    release: 'Release',
    double_click: 'Double Click',
    hold_time: 'Hold Time',
    sequence: 'Sequence'
});

const PREFERENCE_KEYMAP_SECTIONS = Object.freeze([
    Object.freeze({
        id: '3d-viewport',
        label: '3D Viewport',
        entries: Object.freeze([
            Object.freeze({ action: 'forward', label: 'Move Forward' }),
            Object.freeze({ action: 'backward', label: 'Move Backward' }),
            Object.freeze({ action: 'left', label: 'Move Left' }),
            Object.freeze({ action: 'right', label: 'Move Right' }),
            Object.freeze({ action: 'up', label: 'Move Up' }),
            Object.freeze({ action: 'down', label: 'Move Down' }),
            Object.freeze({ action: 'boost', label: 'Speed Boost' }),
            Object.freeze({ action: 'mode_translate', label: 'Mode Translate' }),
            Object.freeze({ action: 'mode_rotate', label: 'Mode Rotate' }),
            Object.freeze({ action: 'mode_scale', label: 'Mode Scale' }),
            Object.freeze({ action: 'modal_translate', label: 'Transform Move (Modal)' }),
            Object.freeze({ action: 'modal_rotate', label: 'Transform Rotate (Modal)' }),
            Object.freeze({ action: 'modal_rotate_trackball', label: 'Transform Rotate Trackball (Modal)' }),
            Object.freeze({ action: 'modal_scale', label: 'Transform Scale (Modal)' }),
            Object.freeze({ action: 'modal_confirm', label: 'Transform Confirm (Modal)' }),
            Object.freeze({ action: 'modal_cancel', label: 'Transform Cancel (Modal)' }),
            Object.freeze({ action: 'modal_constraint_x', label: 'Transform Constraint X (Modal)' }),
            Object.freeze({ action: 'modal_constraint_y', label: 'Transform Constraint Y (Modal)' }),
            Object.freeze({ action: 'modal_constraint_z', label: 'Transform Constraint Z (Modal)' }),
            Object.freeze({ action: 'modal_exclude_x', label: 'Transform Exclude X (Modal)' }),
            Object.freeze({ action: 'modal_exclude_y', label: 'Transform Exclude Y (Modal)' }),
            Object.freeze({ action: 'modal_exclude_z', label: 'Transform Exclude Z (Modal)' }),
            Object.freeze({ action: 'modal_translate_constraint_x_sequence', label: 'Transform Move X' }),
            Object.freeze({ action: 'modal_translate_constraint_y_sequence', label: 'Transform Move Y' }),
            Object.freeze({ action: 'modal_translate_constraint_z_sequence', label: 'Transform Move Z' }),
            Object.freeze({ action: 'modal_rotate_constraint_x_sequence', label: 'Transform Rotate X' }),
            Object.freeze({ action: 'modal_rotate_constraint_y_sequence', label: 'Transform Rotate Y' }),
            Object.freeze({ action: 'modal_rotate_constraint_z_sequence', label: 'Transform Rotate Z' }),
            Object.freeze({ action: 'modal_scale_constraint_x_sequence', label: 'Transform Scale X' }),
            Object.freeze({ action: 'modal_scale_constraint_y_sequence', label: 'Transform Scale Y' }),
            Object.freeze({ action: 'modal_scale_constraint_z_sequence', label: 'Transform Scale Z' }),
            Object.freeze({ action: 'open_context_menu', label: 'Object Context Menu' }),
            Object.freeze({ action: 'focus_selected', label: 'Focus Selected' }),
            Object.freeze({ action: 'pilot_selected_camera', label: 'Pilot Selected Camera' }),
            Object.freeze({ action: 'toggle_visibility_selected', label: 'Toggle Visibility (Selected)' }),
            Object.freeze({ action: 'reveal_hidden_all', label: 'Reveal Hidden (All)' }),
            Object.freeze({ action: 'toggle_selection_lock_selected', label: 'Toggle Selection Lock (Selected)' }),
            Object.freeze({ action: 'unlock_selection_lock_all', label: 'Unlock Selection Lock (All)' }),
            Object.freeze({ action: 'duplicate_selected', label: 'Duplicate Selected' }),
            Object.freeze({ action: 'delete_selected', label: 'Delete Selected' }),
            Object.freeze({ action: 'play_game_external', label: 'Play Game (Window)' }),
            Object.freeze({ action: 'play_game_embedded', label: 'Play Game (In Editor)' }),
            Object.freeze({ action: 'stop_game_embedded', label: 'Stop In-Editor Game' }),
            Object.freeze({ action: 'reset_position', label: 'Reset Position' }),
            Object.freeze({ action: 'reset_rotation', label: 'Reset Rotation' }),
            Object.freeze({ action: 'reset_scale', label: 'Reset Scale' }),
            Object.freeze({ action: 'select_object', label: 'Select Object (Viewport)' }),
            Object.freeze({ action: 'orbit_view', label: 'Orbit View' }),
            Object.freeze({ action: 'pan_view', label: 'Pan View' }),
            Object.freeze({ action: 'look_view', label: 'Look View' }),
            Object.freeze({ action: 'zoom_view', label: 'Zoom View' })
        ])
    })
]);
const PREFERENCE_KEYMAP_ACTION_KEYS = Object.freeze(Object.keys(DEFAULT_PREFERENCE_KEYMAP_BINDINGS));
const PREFERENCE_KEYMAP_PROFILE_DEFAULT_ID = 'builtin:default';
const PREFERENCE_KEYMAP_PROFILE_IMPORT_FORMAT = 'KEYMAP_PROFILE';
const PREFERENCE_KEYMAP_PROFILE_VERSION = 1;
const BUILTIN_KEYMAP_PROFILES = Object.freeze([
    Object.freeze({
        id: 'builtin:default',
        name: 'Default',
        viewportNavigation: Object.freeze({
            enabled: true,
            speed: 8.0,
            boostMultiplier: 2.0,
            bindings: Object.freeze({
                forward: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['KeyW']) })]),
                backward: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['KeyS']) })]),
                left: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['KeyA']) })]),
                right: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['KeyD']) })]),
                up: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['KeyE']) })]),
                down: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['KeyQ']) })]),
                boost: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['Shift']) })]),
                mode_translate: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyW']) })]),
                mode_rotate: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyE']) })]),
                mode_scale: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyR']) })])
            })
        })
    }),
    Object.freeze({
        id: 'builtin:space-ctrl',
        name: 'Space/Ctrl',
        viewportNavigation: Object.freeze({
            enabled: true,
            speed: 8.0,
            boostMultiplier: 2.0,
            bindings: Object.freeze({
                forward: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['KeyW']) })]),
                backward: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['KeyS']) })]),
                left: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['KeyA']) })]),
                right: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['KeyD']) })]),
                up: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['Space']) })]),
                down: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['Control']) })]),
                boost: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['Shift']) })]),
                mode_translate: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyW']) })]),
                mode_rotate: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyE']) })]),
                mode_scale: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyR']) })])
            })
        })
    }),
    Object.freeze({
        id: 'builtin:blender-27x',
        name: 'Blender 2.7x',
        viewportNavigation: Object.freeze({
            enabled: true,
            speed: 8.0,
            boostMultiplier: 2.0,
            bindings: Object.freeze({
                forward: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['KeyW']) })]),
                backward: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['KeyS']) })]),
                left: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['KeyA']) })]),
                right: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['KeyD']) })]),
                up: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['KeyE']) })]),
                down: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['KeyQ']) })]),
                boost: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['Shift']) })]),
                mode_translate: Object.freeze([]),
                mode_rotate: Object.freeze([]),
                mode_scale: Object.freeze([]),
                modal_translate: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyG']) })]),
                modal_rotate: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyR']) })]),
                modal_rotate_trackball: Object.freeze([Object.freeze({ trigger: 'sequence', tokens: Object.freeze(['KeyR', 'KeyR']) })]),
                modal_scale: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyS']) })]),
                modal_confirm: Object.freeze([
                    Object.freeze({ trigger: 'press', tokens: Object.freeze(['Enter']) }),
                    Object.freeze({ trigger: 'press', tokens: Object.freeze(['NumpadEnter']) })
                ]),
                modal_cancel: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['Escape']) })]),
                modal_constraint_x: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyX']) })]),
                modal_constraint_y: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyZ']) })]),
                modal_constraint_z: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyY']) })]),
                modal_exclude_x: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['Shift', 'KeyX']) })]),
                modal_exclude_y: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['Shift', 'KeyZ']) })]),
                modal_exclude_z: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['Shift', 'KeyY']) })]),
                modal_translate_constraint_x_sequence: Object.freeze([Object.freeze({ trigger: 'sequence', tokens: Object.freeze(['KeyG', 'KeyX']) })]),
                modal_translate_constraint_y_sequence: Object.freeze([Object.freeze({ trigger: 'sequence', tokens: Object.freeze(['KeyG', 'KeyZ']) })]),
                modal_translate_constraint_z_sequence: Object.freeze([Object.freeze({ trigger: 'sequence', tokens: Object.freeze(['KeyG', 'KeyY']) })]),
                modal_rotate_constraint_x_sequence: Object.freeze([Object.freeze({ trigger: 'sequence', tokens: Object.freeze(['KeyR', 'KeyX']) })]),
                modal_rotate_constraint_y_sequence: Object.freeze([Object.freeze({ trigger: 'sequence', tokens: Object.freeze(['KeyR', 'KeyZ']) })]),
                modal_rotate_constraint_z_sequence: Object.freeze([Object.freeze({ trigger: 'sequence', tokens: Object.freeze(['KeyR', 'KeyY']) })]),
                modal_scale_constraint_x_sequence: Object.freeze([Object.freeze({ trigger: 'sequence', tokens: Object.freeze(['KeyS', 'KeyX']) })]),
                modal_scale_constraint_y_sequence: Object.freeze([Object.freeze({ trigger: 'sequence', tokens: Object.freeze(['KeyS', 'KeyZ']) })]),
                modal_scale_constraint_z_sequence: Object.freeze([Object.freeze({ trigger: 'sequence', tokens: Object.freeze(['KeyS', 'KeyY']) })]),
                open_context_menu: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyW']) })]),
                select_object: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['MouseRight']) })]),
                orbit_view: Object.freeze([
                    Object.freeze({ trigger: 'hold', tokens: Object.freeze(['MouseMiddle']) }),
                    Object.freeze({ trigger: 'hold', tokens: Object.freeze(['Alt', 'MouseLeft']) })
                ]),
                pan_view: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['Shift', 'MouseMiddle']) })]),
                look_view: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['MouseRight']) })]),
                zoom_view: Object.freeze([Object.freeze({ trigger: 'hold', tokens: Object.freeze(['MouseWheel']) })]),
                focus_selected: Object.freeze([
                    Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyF']) }),
                    Object.freeze({ trigger: 'press', tokens: Object.freeze(['NumpadDecimal']) })
                ]),
                pilot_selected_camera: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['Shift', 'KeyF']) })]),
                toggle_visibility_selected: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyH']) })]),
                reveal_hidden_all: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['Alt', 'KeyH']) })]),
                toggle_selection_lock_selected: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['KeyL']) })]),
                unlock_selection_lock_all: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['Alt', 'KeyL']) })]),
                duplicate_selected: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['Shift', 'KeyD']) })]),
                delete_selected: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['Delete']) })]),
                reset_position: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['Alt', 'KeyG']) })]),
                reset_rotation: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['Alt', 'KeyR']) })]),
                reset_scale: Object.freeze([Object.freeze({ trigger: 'press', tokens: Object.freeze(['Alt', 'KeyS']) })])
            })
        })
    })
]);

function splitBindingTokenString(value) {
    const source = String(value || '').trim();
    if (!source) return [];
    return source
        .split('+')
        .map((entry) => String(entry || '').trim())
        .filter(Boolean);
}

function normalizeKeymapBindingTokenList(value, fallback = [], options = {}) {
    const preserveOrder = options.preserveOrder === true;
    const source = Array.isArray(value)
        ? value
        : (typeof value === 'string' ? splitBindingTokenString(value) : []);
    const deduped = [];
    const seen = new Set();
    source.forEach((entry) => {
        const token = String(entry || '').trim();
        if (!token) return;
        if (preserveOrder) {
            deduped.push(token);
            return;
        }
        const signature = token.toLowerCase();
        if (seen.has(signature)) return;
        seen.add(signature);
        deduped.push(token);
    });
    const normalized = deduped.length > 0 ? deduped : (Array.isArray(fallback) ? fallback.slice() : []);
    return normalized.slice(0, PREFERENCE_KEYMAP_MAX_TOKENS_PER_BINDING);
}

function normalizeKeymapBindingTrigger(value, fallback = PREFERENCE_KEYMAP_DEFAULT_TRIGGER) {
    const trigger = String(value || fallback || '').trim().toLowerCase();
    if (PREFERENCE_KEYMAP_ALLOWED_TRIGGERS.includes(trigger)) return trigger;
    return PREFERENCE_KEYMAP_DEFAULT_TRIGGER;
}

function isSequenceKeymapTrigger(trigger) {
    return normalizeKeymapBindingTrigger(trigger, PREFERENCE_KEYMAP_DEFAULT_TRIGGER) === 'sequence';
}

function clampKeymapTiming(value, fallback, min, max) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return fallback;
    return Math.min(max, Math.max(min, Math.round(parsed)));
}

function normalizeKeymapBindingTiming(value = {}, trigger = PREFERENCE_KEYMAP_DEFAULT_TRIGGER, fallbackValue = null) {
    const fallbackHold = clampKeymapTiming(
        fallbackValue && fallbackValue.holdMs,
        PREFERENCE_KEYMAP_HOLD_TIME_DEFAULT_MS,
        PREFERENCE_KEYMAP_HOLD_TIME_MIN_MS,
        PREFERENCE_KEYMAP_HOLD_TIME_MAX_MS
    );
    const fallbackDouble = clampKeymapTiming(
        fallbackValue && fallbackValue.doubleClickMs,
        PREFERENCE_KEYMAP_DOUBLE_CLICK_DEFAULT_MS,
        PREFERENCE_KEYMAP_DOUBLE_CLICK_MIN_MS,
        PREFERENCE_KEYMAP_DOUBLE_CLICK_MAX_MS
    );
    const fallbackSequence = clampKeymapTiming(
        fallbackValue && fallbackValue.sequenceGapMs,
        PREFERENCE_KEYMAP_SEQUENCE_DEFAULT_GAP_MS,
        PREFERENCE_KEYMAP_SEQUENCE_MIN_GAP_MS,
        PREFERENCE_KEYMAP_SEQUENCE_MAX_GAP_MS
    );

    if (trigger === 'hold_time') {
        return {
            holdMs: clampKeymapTiming(
                value && value.holdMs,
                fallbackHold,
                PREFERENCE_KEYMAP_HOLD_TIME_MIN_MS,
                PREFERENCE_KEYMAP_HOLD_TIME_MAX_MS
            )
        };
    }
    if (trigger === 'double_click') {
        return {
            doubleClickMs: clampKeymapTiming(
                value && value.doubleClickMs,
                fallbackDouble,
                PREFERENCE_KEYMAP_DOUBLE_CLICK_MIN_MS,
                PREFERENCE_KEYMAP_DOUBLE_CLICK_MAX_MS
            )
        };
    }
    if (trigger === 'sequence') {
        return {
            sequenceGapMs: clampKeymapTiming(
                value && value.sequenceGapMs,
                fallbackSequence,
                PREFERENCE_KEYMAP_SEQUENCE_MIN_GAP_MS,
                PREFERENCE_KEYMAP_SEQUENCE_MAX_GAP_MS
            )
        };
    }
    return {};
}

function normalizeKeymapBindingComboEntry(value, fallbackEntry = null) {
    const fallbackTrigger = fallbackEntry && fallbackEntry.trigger ? fallbackEntry.trigger : PREFERENCE_KEYMAP_DEFAULT_TRIGGER;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
        const trigger = normalizeKeymapBindingTrigger(value.trigger, fallbackTrigger);
        const tokens = normalizeKeymapBindingTokenList(
            value.tokens,
            fallbackEntry && fallbackEntry.tokens ? fallbackEntry.tokens : [],
            { preserveOrder: isSequenceKeymapTrigger(trigger) }
        );
        if (tokens.length > 0) {
            return {
                trigger,
                tokens,
                ...normalizeKeymapBindingTiming(value, trigger, fallbackEntry)
            };
        }
        return null;
    }

    const trigger = normalizeKeymapBindingTrigger(fallbackTrigger, PREFERENCE_KEYMAP_DEFAULT_TRIGGER);
    const tokens = normalizeKeymapBindingTokenList(
        value,
        fallbackEntry && fallbackEntry.tokens ? fallbackEntry.tokens : [],
        { preserveOrder: isSequenceKeymapTrigger(trigger) }
    );
    if (tokens.length > 0) {
        return {
            trigger,
            tokens,
            ...normalizeKeymapBindingTiming({}, trigger, fallbackEntry)
        };
    }
    return null;
}

function normalizeKeymapBindingComboList(value, fallback = []) {
    const fallbackList = Array.isArray(fallback) ? fallback : [];
    if (Array.isArray(value) && value.length === 0) return [];
    const source = Array.isArray(value) ? value : (value != null ? [value] : []);
    const combos = [];
    const seen = new Set();

    source.forEach((entry) => {
        if (combos.length >= PREFERENCE_KEYMAP_MAX_BINDINGS_PER_ACTION) return;
        const combo = normalizeKeymapBindingComboEntry(entry, fallbackList[0] || null);
        if (!combo || !Array.isArray(combo.tokens) || combo.tokens.length === 0) return;
        const tokenSignature = isSequenceKeymapTrigger(combo.trigger)
            ? combo.tokens.map((token) => String(token).toLowerCase()).join('>')
            : combo.tokens.map((token) => String(token).toLowerCase()).sort().join('+');
        const timingSignature = combo.trigger === 'hold_time'
            ? `:${combo.holdMs}`
            : combo.trigger === 'double_click'
                ? `:${combo.doubleClickMs}`
                : combo.trigger === 'sequence'
                    ? `:${combo.sequenceGapMs}`
                    : '';
        const signature = `${combo.trigger}:${tokenSignature}${timingSignature}`;
        if (!signature || seen.has(signature)) return;
        seen.add(signature);
        combos.push(combo);
    });

    if (combos.length > 0) return combos;
    return fallbackList.slice(0, PREFERENCE_KEYMAP_MAX_BINDINGS_PER_ACTION).map((entry) => {
        const trigger = normalizeKeymapBindingTrigger(entry && entry.trigger, PREFERENCE_KEYMAP_DEFAULT_TRIGGER);
        return {
            trigger,
            tokens: normalizeKeymapBindingTokenList(entry && entry.tokens ? entry.tokens : [], [], { preserveOrder: isSequenceKeymapTrigger(trigger) }),
            ...normalizeKeymapBindingTiming(entry, trigger, entry)
        };
    });
}

function ensurePreferenceViewportNavigationBindings() {
    window.editorPreferences = window.editorPreferences || {};
    if (!window.editorPreferences.viewportNavigation || typeof window.editorPreferences.viewportNavigation !== 'object' || Array.isArray(window.editorPreferences.viewportNavigation)) {
        window.editorPreferences.viewportNavigation = {};
    }
    const navigation = window.editorPreferences.viewportNavigation;
    if (!navigation.bindings || typeof navigation.bindings !== 'object' || Array.isArray(navigation.bindings)) {
        navigation.bindings = {};
    }

    Object.keys(DEFAULT_PREFERENCE_KEYMAP_BINDINGS).forEach((action) => {
        navigation.bindings[action] = normalizeKeymapBindingComboList(
            navigation.bindings[action],
            DEFAULT_PREFERENCE_KEYMAP_BINDINGS[action]
        );
    });
    return navigation;
}

function normalizeKeymapProfileName(value, fallback = 'Custom Profile') {
    const name = String(value || '').trim();
    return name || fallback;
}

function normalizeKeymapProfileId(value, fallback = '') {
    const raw = String(value || fallback || '').trim().toLowerCase();
    if (!raw) return '';
    if (raw.startsWith('builtin:') || raw.startsWith('custom:')) return raw;
    return `custom:${raw}`;
}

function createKeymapProfileId(name = 'profile') {
    const base = String(name || 'profile')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
    return `custom:${base || 'profile'}-${Date.now().toString(36)}`;
}

function normalizeViewportNavigationProfile(value, fallback = null) {
    const source = (value && typeof value === 'object' && !Array.isArray(value)) ? value : {};
    const fallbackSource = (fallback && typeof fallback === 'object' && !Array.isArray(fallback)) ? fallback : {};
    const sourceBindings = (source.bindings && typeof source.bindings === 'object' && !Array.isArray(source.bindings))
        ? source.bindings
        : {};
    const fallbackBindings = (fallbackSource.bindings && typeof fallbackSource.bindings === 'object' && !Array.isArray(fallbackSource.bindings))
        ? fallbackSource.bindings
        : {};

    const normalized = {
        enabled: source.enabled !== false,
        speed: Number.isFinite(Number(source.speed)) && Number(source.speed) > 0
            ? Number(source.speed)
            : (Number.isFinite(Number(fallbackSource.speed)) && Number(fallbackSource.speed) > 0 ? Number(fallbackSource.speed) : 8.0),
        boostMultiplier: Number.isFinite(Number(source.boostMultiplier)) && Number(source.boostMultiplier) > 0
            ? Number(source.boostMultiplier)
            : (Number.isFinite(Number(fallbackSource.boostMultiplier)) && Number(fallbackSource.boostMultiplier) > 0 ? Number(fallbackSource.boostMultiplier) : 2.0),
        bindings: {}
    };

    PREFERENCE_KEYMAP_ACTION_KEYS.forEach((action) => {
        normalized.bindings[action] = normalizeKeymapBindingComboList(
            sourceBindings[action],
            fallbackBindings[action] || DEFAULT_PREFERENCE_KEYMAP_BINDINGS[action]
        );
    });
    return normalized;
}

function cloneViewportNavigationProfile(value) {
    const normalized = normalizeViewportNavigationProfile(value, value);
    return {
        enabled: normalized.enabled !== false,
        speed: normalized.speed,
        boostMultiplier: normalized.boostMultiplier,
        bindings: PREFERENCE_KEYMAP_ACTION_KEYS.reduce((result, action) => {
            result[action] = normalizeKeymapBindingComboList(
                normalized.bindings[action],
                DEFAULT_PREFERENCE_KEYMAP_BINDINGS[action]
            );
            return result;
        }, {})
    };
}

function ensureKeymapProfileStore() {
    window.editorPreferences = window.editorPreferences || {};
    if (!window.editorPreferences.keymapProfiles || typeof window.editorPreferences.keymapProfiles !== 'object' || Array.isArray(window.editorPreferences.keymapProfiles)) {
        window.editorPreferences.keymapProfiles = {};
    }
    const store = window.editorPreferences.keymapProfiles;
    if (!store.custom || typeof store.custom !== 'object' || Array.isArray(store.custom)) {
        store.custom = {};
    }
    const normalizedCustom = {};
    Object.entries(store.custom).forEach(([rawId, entry]) => {
        const source = (entry && typeof entry === 'object' && !Array.isArray(entry)) ? entry : {};
        const id = normalizeKeymapProfileId(source.id || rawId, createKeymapProfileId(source.name || rawId));
        if (!id.startsWith('custom:')) return;
        normalizedCustom[id] = {
            id,
            name: normalizeKeymapProfileName(source.name, 'Custom Profile'),
            viewportNavigation: cloneViewportNavigationProfile(source.viewportNavigation || source.navigation || source)
        };
    });
    store.custom = normalizedCustom;
    const activeProfileId = normalizeKeymapProfileId(store.activeProfileId, PREFERENCE_KEYMAP_PROFILE_DEFAULT_ID);
    store.activeProfileId = activeProfileId || PREFERENCE_KEYMAP_PROFILE_DEFAULT_ID;
    return store;
}

function getResolvedKeymapProfiles() {
    const store = ensureKeymapProfileStore();
    const builtinProfiles = BUILTIN_KEYMAP_PROFILES.map((profile) => ({
        id: profile.id,
        name: profile.name,
        source: 'builtin',
        viewportNavigation: cloneViewportNavigationProfile(profile.viewportNavigation)
    }));
    const customProfiles = Object.values(store.custom).map((profile) => ({
        id: profile.id,
        name: normalizeKeymapProfileName(profile.name, 'Custom Profile'),
        source: 'custom',
        viewportNavigation: cloneViewportNavigationProfile(profile.viewportNavigation)
    }));
    const allProfiles = [...builtinProfiles, ...customProfiles];
    const byId = new Map(allProfiles.map((profile) => [profile.id, profile]));
    if (!byId.has(store.activeProfileId)) {
        store.activeProfileId = builtinProfiles.length ? builtinProfiles[0].id : PREFERENCE_KEYMAP_PROFILE_DEFAULT_ID;
    }
    return { store, builtinProfiles, customProfiles, allProfiles, byId };
}

function formatKeymapBindingTokenLabel(token) {
    const safe = String(token || '').trim();
    if (!safe) return '';
    if (/^Key[A-Z]$/i.test(safe)) return safe.slice(3).toUpperCase();
    if (/^Digit[0-9]$/i.test(safe)) return safe.slice(5);
    if (/^Numpad/i.test(safe)) return safe.replace(/^Numpad/i, 'Numpad ');
    if (/^Arrow/i.test(safe)) return safe.replace(/^Arrow/i, 'Arrow ');
    if (/^MouseLeft$/i.test(safe)) return 'Mouse Left';
    if (/^MouseRight$/i.test(safe)) return 'Mouse Right';
    if (/^MouseMiddle$/i.test(safe)) return 'Mouse Middle';
    if (/^Shift/i.test(safe)) return 'Shift';
    if (/^(Control|Ctrl)/i.test(safe)) return 'Ctrl';
    if (/^(Alt|Option)/i.test(safe)) return 'Alt';
    if (/^(Meta|OS|Command|Super)/i.test(safe)) return 'Meta';
    if (/^Space$/i.test(safe) || safe === ' ') return 'Space';
    return safe.length === 1 ? safe.toUpperCase() : safe;
}

function formatKeymapBindingComboLabel(combo) {
    if (!combo || !Array.isArray(combo.tokens) || combo.tokens.length === 0) return 'Unbound';
    const isSequence = isSequenceKeymapTrigger(combo.trigger);
    return combo.tokens
        .map((token) => formatKeymapBindingTokenLabel(token))
        .filter(Boolean)
        .join(isSequence ? ' -> ' : ' + ') || 'Unbound';
}

function formatKeymapBindingTriggerLabel(trigger) {
    const normalized = normalizeKeymapBindingTrigger(trigger, PREFERENCE_KEYMAP_DEFAULT_TRIGGER);
    return PREFERENCE_KEYMAP_TRIGGER_LABELS[normalized] || 'Hold';
}

function getCaptureTokenFromKeyboardEvent(event) {
    const code = String(event && event.code || '').trim();
    const key = String(event && event.key || '').trim();

    if (/^Shift/i.test(code) || /^Shift$/i.test(key)) return 'Shift';
    if (/^(Control|Ctrl)/i.test(code) || /^(Control|Ctrl)$/i.test(key)) return 'Control';
    if (/^Alt/i.test(code) || /^Alt$/i.test(key)) return 'Alt';
    if (/^(Meta|OS)/i.test(code) || /^(Meta|Command)$/i.test(key)) return 'Meta';
    if (code && code !== 'Unidentified') return code;
    if (!key || key === 'Unidentified') return '';
    if (key === ' ') return 'Space';
    if (key.length === 1) return key.toUpperCase();
    return key;
}

function getCaptureTokenFromMouseEvent(event) {
    if (!event) return '';
    if (event.button === 0) return 'MouseLeft';
    if (event.button === 1) return 'MouseMiddle';
    if (event.button === 2) return 'MouseRight';
    return '';
}

function renderKeymapPreferenceControls(container, panel = null) {
    const keymapHost = container.querySelector('#pref-keymap-sections');
    if (!keymapHost) return;
    if (typeof keymapHost._disposeKeymapCapture === 'function') {
        keymapHost._disposeKeymapCapture();
    }

    const navigation = ensurePreferenceViewportNavigationBindings();

    const savePreferences = () => {
        if (typeof window.saveEditorPreferences === 'function') {
            window.saveEditorPreferences();
        }
    };
    const showToast = (message, type = 'info') => {
        if (typeof window.showToast === 'function') {
            window.showToast(message, type);
        }
    };
    const normalizeFsPath = (value) => {
        const raw = String(value || '');
        if (typeof window.normalizePath === 'function') {
            return String(window.normalizePath(raw) || raw).replace(/\\/g, '/');
        }
        return raw.replace(/\\/g, '/');
    };
    const joinFsPath = (basePath, fileName) => {
        const base = normalizeFsPath(basePath).replace(/\/+$/g, '');
        const file = String(fileName || '').replace(/^\/+/g, '');
        return normalizeFsPath(`${base}/${file}`);
    };
    const getProfilePickerStartPath = () => normalizeFsPath(window.projectRoot || 'C:/');

    let activeCapture = null;
    const disposeActiveCapture = () => {
        if (!activeCapture) return;
        window.removeEventListener('keydown', activeCapture.onKeyDown, true);
        window.removeEventListener('mousedown', activeCapture.onMouseDown, true);
        window.removeEventListener('contextmenu', activeCapture.onContextMenu, true);
        window.removeEventListener('blur', activeCapture.onBlur, true);
        activeCapture = null;
    };
    keymapHost._disposeKeymapCapture = disposeActiveCapture;

    keymapHost.innerHTML = '';
    const profileState = getResolvedKeymapProfiles();
    const profileStore = profileState.store;
    const applyViewportNavigationProfile = (profileNavigation) => {
        const next = cloneViewportNavigationProfile(profileNavigation);
        navigation.enabled = next.enabled !== false;
        navigation.speed = next.speed;
        navigation.boostMultiplier = next.boostMultiplier;
        if (!navigation.bindings || typeof navigation.bindings !== 'object' || Array.isArray(navigation.bindings)) {
            navigation.bindings = {};
        }
        PREFERENCE_KEYMAP_ACTION_KEYS.forEach((action) => {
            navigation.bindings[action] = normalizeKeymapBindingComboList(
                next.bindings[action],
                DEFAULT_PREFERENCE_KEYMAP_BINDINGS[action]
            );
        });
        window.editorPreferences.viewportNavigation = navigation;
    };

    const profileBox = document.createElement('div');
    profileBox.className = 'pref-keymap-profilebox ui-card';

    const profileTitle = document.createElement('div');
    profileTitle.className = 'pref-keymap-profilebox-title';
    profileTitle.textContent = 'Profiles';
    profileBox.appendChild(profileTitle);

    const profileToolbar = document.createElement('div');
    profileToolbar.className = 'pref-keymap-profilebox-toolbar';

    const profileSelect = document.createElement('select');
    profileSelect.className = 'gc-input pref-keymap-profile-select';
    profileSelect.title = 'Select keymap profile';
    profileState.allProfiles.forEach((profile) => {
        const option = document.createElement('option');
        option.value = profile.id;
        option.textContent = profile.name;
        if (profile.id === profileStore.activeProfileId) option.selected = true;
        profileSelect.appendChild(option);
    });
    profileToolbar.appendChild(profileSelect);

    const applySelectedProfileFromDropdown = () => {
        const selectedId = normalizeKeymapProfileId(profileSelect.value, profileStore.activeProfileId);
        const selectedProfile = profileState.byId.get(selectedId);
        if (!selectedProfile) return;
        applyViewportNavigationProfile(selectedProfile.viewportNavigation);
        profileStore.activeProfileId = selectedId;
        savePreferences();
        renderKeymapPreferenceControls(container, panel);
    };

    const saveCurrentButton = document.createElement('button');
    saveCurrentButton.type = 'button';
    saveCurrentButton.className = 'gc-btn-small';
    saveCurrentButton.textContent = 'Save Current As';
    saveCurrentButton.title = 'Save current keymap as custom profile';
    saveCurrentButton.onclick = async () => {
        let nameInput = null;
        if (window.EditorModal && typeof window.EditorModal.prompt === 'function') {
            nameInput = await window.EditorModal.prompt('Profile name', 'My Profile');
        } else {
            showToast('Modal dialog is not available.', 'error');
            return;
        }
        if (nameInput == null) return;
        const name = normalizeKeymapProfileName(nameInput, 'Custom Profile');
        const id = createKeymapProfileId(name);
        profileStore.custom[id] = {
            id,
            name,
            viewportNavigation: cloneViewportNavigationProfile(navigation)
        };
        profileStore.activeProfileId = id;
        savePreferences();
        renderKeymapPreferenceControls(container, panel);
    };
    profileToolbar.appendChild(saveCurrentButton);

    const deleteProfileButton = document.createElement('button');
    deleteProfileButton.type = 'button';
    deleteProfileButton.className = 'gc-btn-small';
    deleteProfileButton.textContent = 'Delete';
    deleteProfileButton.title = 'Delete selected custom profile';
    const selectedProfileForDelete = profileState.byId.get(profileSelect.value);
    deleteProfileButton.disabled = !selectedProfileForDelete || selectedProfileForDelete.source !== 'custom';
    deleteProfileButton.onclick = () => {
        const selectedId = normalizeKeymapProfileId(profileSelect.value, '');
        if (!selectedId || !selectedId.startsWith('custom:')) return;
        if (!profileStore.custom[selectedId]) return;
        delete profileStore.custom[selectedId];
        profileStore.activeProfileId = PREFERENCE_KEYMAP_PROFILE_DEFAULT_ID;
        savePreferences();
        renderKeymapPreferenceControls(container, panel);
    };
    profileToolbar.appendChild(deleteProfileButton);

    const exportProfileButton = document.createElement('button');
    exportProfileButton.type = 'button';
    exportProfileButton.className = 'gc-btn-small';
    exportProfileButton.textContent = 'Export';
    exportProfileButton.title = 'Export selected profile to JSON';
    exportProfileButton.onclick = () => {
        const selectedId = normalizeKeymapProfileId(profileSelect.value, profileStore.activeProfileId);
        const selectedProfile = profileState.byId.get(selectedId);
        if (!selectedProfile) return;
        const payload = {
            format: PREFERENCE_KEYMAP_PROFILE_IMPORT_FORMAT,
            version: PREFERENCE_KEYMAP_PROFILE_VERSION,
            exportedAt: new Date().toISOString(),
            profile: {
                name: selectedProfile.name,
                viewportNavigation: cloneViewportNavigationProfile(selectedProfile.viewportNavigation)
            }
        };
        const safeName = selectedProfile.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'profile';
        const defaultFileName = `keymap-${safeName}.json`;
        if (typeof window.showPicker !== 'function') {
            showToast('File explorer is not available.', 'error');
            return;
        }
        window.showPicker(
            'Export Keymap Profile',
            getProfilePickerStartPath(),
            async (selection) => {
                try {
                    if (!selection || typeof selection !== 'object') return;
                    const pickedPath = normalizeFsPath(selection.path || '');
                    let fileName = String(selection.fileName || '').trim();
                    if (!pickedPath || !fileName) return;
                    if (!/\.json$/i.test(fileName)) fileName += '.json';
                    const outputPath = joinFsPath(pickedPath, fileName);
                    const response = await fetch('/api/save', {
                        method: 'POST',
                        body: JSON.stringify({
                            path: outputPath,
                            content: JSON.stringify(payload, null, 2)
                        })
                    });
                    if (!response.ok) throw new Error(`HTTP ${response.status}`);
                    showToast('Profile exported.');
                } catch (error) {
                    console.error('[Preferences] Failed to export keymap profile:', error);
                    showToast('Failed to export profile.', 'error');
                }
            },
            null,
            {
                confirmLabel: 'Export',
                fileName: {
                    label: 'File Name',
                    placeholder: 'keymap-profile.json',
                    value: defaultFileName
                }
            }
        );
    };
    profileToolbar.appendChild(exportProfileButton);

    const importProfileButton = document.createElement('button');
    importProfileButton.type = 'button';
    importProfileButton.className = 'gc-btn-small';
    importProfileButton.textContent = 'Import';
    importProfileButton.title = 'Import profile(s) from JSON';
    importProfileButton.onclick = () => {
        if (typeof window.showPicker !== 'function') {
            showToast('File explorer is not available.', 'error');
            return;
        }
        window.showPicker(
            'Import Keymap Profile (.json)',
            getProfilePickerStartPath(),
            async (pickedPath) => {
                try {
                    const normalizedPickedPath = normalizeFsPath(pickedPath || '');
                    if (!normalizedPickedPath || !/\.json$/i.test(normalizedPickedPath)) {
                        showToast('Select a .json file.', 'warning');
                        return;
                    }

                    const response = await fetch('/fs/read?path=' + encodeURIComponent(normalizedPickedPath));
                    if (!response.ok) throw new Error(`HTTP ${response.status}`);
                    const raw = await response.text();
                    const parsed = JSON.parse(String(raw || ''));
                    const importedProfiles = [];
                    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
                        if (Array.isArray(parsed.profiles)) {
                            parsed.profiles.forEach((entry) => importedProfiles.push(entry));
                        } else if (parsed.profile && typeof parsed.profile === 'object') {
                            importedProfiles.push(parsed.profile);
                        } else {
                            importedProfiles.push(parsed);
                        }
                    }

                    let importedCount = 0;
                    const fallbackName = normalizedPickedPath.split('/').pop()?.replace(/\.[^.]+$/, '') || 'Imported Profile';
                    importedProfiles.forEach((entry) => {
                        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return;
                        const name = normalizeKeymapProfileName(entry.name, fallbackName);
                        const viewportNavigation = cloneViewportNavigationProfile(
                            entry.viewportNavigation || entry.navigation || entry
                        );
                        const id = createKeymapProfileId(name);
                        profileStore.custom[id] = { id, name, viewportNavigation };
                        profileStore.activeProfileId = id;
                        importedCount += 1;
                    });

                    if (importedCount > 0) {
                        savePreferences();
                        renderKeymapPreferenceControls(container, panel);
                        showToast(importedCount === 1 ? '1 profile imported.' : `${importedCount} profiles imported.`);
                    } else {
                        showToast('No valid profile was found in this file.', 'warning');
                    }
                } catch (error) {
                    console.error('[Preferences] Failed to import keymap profile:', error);
                    showToast('Failed to import profile. Please use a valid JSON file.', 'error');
                }
            },
            ['.json'],
            { confirmLabel: 'Import' }
        );
    };
    profileToolbar.appendChild(importProfileButton);

    const syncProfileButtons = () => {
        const selected = profileState.byId.get(normalizeKeymapProfileId(profileSelect.value, ''));
        deleteProfileButton.disabled = !selected || selected.source !== 'custom';
    };
    profileSelect.onchange = () => {
        syncProfileButtons();
        applySelectedProfileFromDropdown();
    };
    syncProfileButtons();

    profileBox.appendChild(profileToolbar);
    keymapHost.appendChild(profileBox);

    const globalTipBox = document.createElement('div');
    globalTipBox.className = 'pref-keymap-tipbox';
    const globalTipIcon = document.createElement('span');
    globalTipIcon.className = 'pref-keymap-tipbox-icon';
    globalTipIcon.setAttribute('aria-hidden', 'true');
    globalTipBox.appendChild(globalTipIcon);
    const globalTipText = document.createElement('span');
    globalTipText.textContent = 'Click a binding to edit. Press keys and/or mouse buttons, Enter to confirm, Backspace to clear, Esc to cancel. Sequence captures keys in order.';
    globalTipBox.appendChild(globalTipText);
    keymapHost.appendChild(globalTipBox);

    PREFERENCE_KEYMAP_SECTIONS.forEach((section) => {
        const card = document.createElement('div');
        card.className = 'gc-section pref-collapsible-section ui-card';
        card.dataset.prefSection = `keymap-${section.id}`;

        const title = document.createElement('div');
        title.className = 'gc-section-title';
        title.textContent = section.label;
        card.appendChild(title);

        const list = document.createElement('div');
        list.className = 'pref-keymap-list';
        section.entries.forEach((entry) => {
            const row = document.createElement('div');
            row.className = 'pref-keymap-row';

            const label = document.createElement('div');
            label.className = 'pref-keymap-label';
            label.textContent = entry.label;
            row.appendChild(label);

            const actions = document.createElement('div');
            actions.className = 'pref-keymap-actions';

            const actionBindings = normalizeKeymapBindingComboList(
                navigation.bindings[entry.action],
                DEFAULT_PREFERENCE_KEYMAP_BINDINGS[entry.action]
            );
            navigation.bindings[entry.action] = actionBindings;

            const bindingsWrap = document.createElement('div');
            bindingsWrap.className = 'pref-keymap-bindings-wrap';

            const startCapture = (bindingIndex = -1) => {
                disposeActiveCapture();
                const tokenList = [];
                let clearedExplicitly = false;
                const existingTrigger = bindingIndex >= 0 && actionBindings[bindingIndex]
                    ? normalizeKeymapBindingTrigger(actionBindings[bindingIndex].trigger, PREFERENCE_KEYMAP_DEFAULT_TRIGGER)
                    : PREFERENCE_KEYMAP_DEFAULT_TRIGGER;
                const sequenceMode = existingTrigger === 'sequence';
                const initialTiming = bindingIndex >= 0 && actionBindings[bindingIndex]
                    ? actionBindings[bindingIndex]
                    : DEFAULT_PREFERENCE_KEYMAP_BINDINGS[entry.action][0];

                row.classList.add('pref-keymap-row-capturing');
                if (bindingIndex >= 0 && bindingButtons[bindingIndex]) {
                    bindingButtons[bindingIndex].textContent = 'Unbound';
                } else {
                    addButton.textContent = 'Unbound';
                }

                const updatePreview = () => {
                    if (bindingIndex >= 0 && actionBindings[bindingIndex]) {
                        const previewCombo = { trigger: existingTrigger, tokens: tokenList.slice() };
                        bindingButtons[bindingIndex].textContent = formatKeymapBindingComboLabel(previewCombo);
                    } else {
                        addButton.textContent = tokenList.length > 0
                            ? formatKeymapBindingComboLabel({ trigger: existingTrigger, tokens: tokenList.slice() })
                            : 'Unbound';
                    }
                };

                const stopCapture = (commit = false) => {
                    if (commit) {
                        if (tokenList.length === 0 && clearedExplicitly) {
                            const nextBindings = actionBindings.filter((_item, index) => index !== bindingIndex);
                            navigation.bindings[entry.action] = normalizeKeymapBindingComboList(
                                nextBindings,
                                []
                            );
                            savePreferences();
                            renderKeymapPreferenceControls(container, panel);
                            return;
                        }
                        const nextCombo = normalizeKeymapBindingComboEntry(
                            {
                                trigger: existingTrigger,
                                tokens: tokenList.slice(),
                                holdMs: initialTiming && initialTiming.holdMs,
                                doubleClickMs: initialTiming && initialTiming.doubleClickMs,
                                sequenceGapMs: initialTiming && initialTiming.sequenceGapMs
                            },
                            DEFAULT_PREFERENCE_KEYMAP_BINDINGS[entry.action][0]
                        );
                        if (nextCombo && nextCombo.tokens.length > 0) {
                            const nextBindings = actionBindings.slice();
                            if (bindingIndex >= 0 && nextBindings[bindingIndex]) nextBindings[bindingIndex] = nextCombo;
                            else nextBindings.push(nextCombo);
                            navigation.bindings[entry.action] = normalizeKeymapBindingComboList(
                                nextBindings,
                                DEFAULT_PREFERENCE_KEYMAP_BINDINGS[entry.action]
                            );
                            savePreferences();
                        }
                        renderKeymapPreferenceControls(container, panel);
                        return;
                    }

                    row.classList.remove('pref-keymap-row-capturing');
                    addButton.textContent = '+ Add';
                    bindingButtons.forEach((button, index) => {
                        const combo = actionBindings[index] || { tokens: [] };
                        button.textContent = formatKeymapBindingComboLabel(combo);
                    });
                    disposeActiveCapture();
                };

                const onKeyDown = (event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    const key = String(event.key || '').toLowerCase();
                    if (key === 'escape') {
                        stopCapture(false);
                        return;
                    }
                    if (key === 'enter') {
                        stopCapture(true);
                        return;
                    }
                    if (key === 'backspace') {
                        tokenList.length = 0;
                        clearedExplicitly = true;
                        updatePreview();
                        return;
                    }
                    const token = getCaptureTokenFromKeyboardEvent(event);
                    if (!token) return;
                    if (sequenceMode) {
                        if (tokenList.length >= PREFERENCE_KEYMAP_MAX_TOKENS_PER_BINDING) return;
                        tokenList.push(token);
                    } else {
                        if (!tokenList.includes(token) && tokenList.length >= PREFERENCE_KEYMAP_MAX_TOKENS_PER_BINDING) return;
                        if (!tokenList.includes(token)) tokenList.push(token);
                    }
                    updatePreview();
                };

                const onMouseDown = (event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    const token = getCaptureTokenFromMouseEvent(event);
                    if (!token) return;
                    if (sequenceMode) {
                        if (tokenList.length >= PREFERENCE_KEYMAP_MAX_TOKENS_PER_BINDING) return;
                        tokenList.push(token);
                    } else {
                        if (!tokenList.includes(token) && tokenList.length >= PREFERENCE_KEYMAP_MAX_TOKENS_PER_BINDING) return;
                        if (!tokenList.includes(token)) tokenList.push(token);
                    }
                    updatePreview();
                };

                const onContextMenu = (event) => {
                    event.preventDefault();
                };

                const onBlur = () => stopCapture(false);

                activeCapture = { onKeyDown, onMouseDown, onContextMenu, onBlur };
                window.addEventListener('keydown', onKeyDown, true);
                window.addEventListener('mousedown', onMouseDown, true);
                window.addEventListener('contextmenu', onContextMenu, true);
                window.addEventListener('blur', onBlur, true);

                updatePreview();
            };

            const bindingButtons = [];
            actionBindings.forEach((combo, bindingIndex) => {
                const bindingItem = document.createElement('div');
                bindingItem.className = 'pref-keymap-binding-item';

                const bindingButton = document.createElement('button');
                bindingButton.type = 'button';
                bindingButton.className = 'gc-btn-small pref-keymap-binding-chip';
                bindingButton.textContent = formatKeymapBindingComboLabel(combo);
                bindingButton.title = 'Edit binding';
                bindingButton.onclick = () => startCapture(bindingIndex);
                bindingButtons.push(bindingButton);
                bindingItem.appendChild(bindingButton);

                const triggerSelect = document.createElement('select');
                triggerSelect.className = 'gc-input pref-keymap-trigger-select';
                triggerSelect.title = 'Binding trigger type';
                PREFERENCE_KEYMAP_ALLOWED_TRIGGERS.forEach((triggerKey) => {
                    const option = document.createElement('option');
                    option.value = triggerKey;
                    option.textContent = formatKeymapBindingTriggerLabel(triggerKey);
                    if (normalizeKeymapBindingTrigger(combo && combo.trigger, PREFERENCE_KEYMAP_DEFAULT_TRIGGER) === triggerKey) {
                        option.selected = true;
                    }
                    triggerSelect.appendChild(option);
                });
                triggerSelect.onchange = () => {
                    const nextBindings = actionBindings.slice();
                    if (!nextBindings[bindingIndex]) return;
                    const current = nextBindings[bindingIndex];
                    const nextTrigger = normalizeKeymapBindingTrigger(triggerSelect.value, PREFERENCE_KEYMAP_DEFAULT_TRIGGER);
                    nextBindings[bindingIndex] = normalizeKeymapBindingComboEntry(
                        {
                            trigger: nextTrigger,
                            tokens: current.tokens,
                            holdMs: current.holdMs,
                            doubleClickMs: current.doubleClickMs,
                            sequenceGapMs: current.sequenceGapMs
                        },
                        DEFAULT_PREFERENCE_KEYMAP_BINDINGS[entry.action][0]
                    );
                    navigation.bindings[entry.action] = normalizeKeymapBindingComboList(
                        nextBindings,
                        DEFAULT_PREFERENCE_KEYMAP_BINDINGS[entry.action]
                    );
                    savePreferences();
                    renderKeymapPreferenceControls(container, panel);
                };
                bindingItem.appendChild(triggerSelect);

                const timingInput = document.createElement('input');
                timingInput.type = 'number';
                timingInput.className = 'gc-input pref-keymap-timing-input';
                timingInput.step = '10';

                const normalizedTrigger = normalizeKeymapBindingTrigger(combo && combo.trigger, PREFERENCE_KEYMAP_DEFAULT_TRIGGER);
                const applyTimingMeta = () => {
                    if (normalizedTrigger === 'hold_time') {
                        timingInput.classList.remove('pref-keymap-timing-hidden');
                        timingInput.min = String(PREFERENCE_KEYMAP_HOLD_TIME_MIN_MS);
                        timingInput.max = String(PREFERENCE_KEYMAP_HOLD_TIME_MAX_MS);
                        timingInput.title = 'Hold time in milliseconds';
                        timingInput.value = String(combo && combo.holdMs ? combo.holdMs : PREFERENCE_KEYMAP_HOLD_TIME_DEFAULT_MS);
                        timingInput.placeholder = 'ms';
                        timingInput.disabled = false;
                        return;
                    }
                    if (normalizedTrigger === 'double_click') {
                        timingInput.classList.remove('pref-keymap-timing-hidden');
                        timingInput.min = String(PREFERENCE_KEYMAP_DOUBLE_CLICK_MIN_MS);
                        timingInput.max = String(PREFERENCE_KEYMAP_DOUBLE_CLICK_MAX_MS);
                        timingInput.title = 'Double-click window in milliseconds';
                        timingInput.value = String(combo && combo.doubleClickMs ? combo.doubleClickMs : PREFERENCE_KEYMAP_DOUBLE_CLICK_DEFAULT_MS);
                        timingInput.placeholder = 'ms';
                        timingInput.disabled = false;
                        return;
                    }
                    if (normalizedTrigger === 'sequence') {
                        timingInput.classList.remove('pref-keymap-timing-hidden');
                        timingInput.min = String(PREFERENCE_KEYMAP_SEQUENCE_MIN_GAP_MS);
                        timingInput.max = String(PREFERENCE_KEYMAP_SEQUENCE_MAX_GAP_MS);
                        timingInput.title = 'Maximum gap between sequence inputs in milliseconds';
                        timingInput.value = String(combo && combo.sequenceGapMs ? combo.sequenceGapMs : PREFERENCE_KEYMAP_SEQUENCE_DEFAULT_GAP_MS);
                        timingInput.placeholder = 'ms';
                        timingInput.disabled = false;
                        return;
                    }
                    timingInput.classList.add('pref-keymap-timing-hidden');
                    timingInput.value = '';
                    timingInput.placeholder = '';
                    timingInput.title = 'No timing parameter for this trigger type';
                    timingInput.disabled = true;
                };
                applyTimingMeta();
                timingInput.onchange = () => {
                    const nextBindings = actionBindings.slice();
                    if (!nextBindings[bindingIndex]) return;
                    const current = nextBindings[bindingIndex];
                    nextBindings[bindingIndex] = normalizeKeymapBindingComboEntry(
                        {
                            trigger: current.trigger,
                            tokens: current.tokens,
                            holdMs: timingInput.value,
                            doubleClickMs: timingInput.value,
                            sequenceGapMs: timingInput.value
                        },
                        DEFAULT_PREFERENCE_KEYMAP_BINDINGS[entry.action][0]
                    );
                    navigation.bindings[entry.action] = normalizeKeymapBindingComboList(
                        nextBindings,
                        DEFAULT_PREFERENCE_KEYMAP_BINDINGS[entry.action]
                    );
                    savePreferences();
                    renderKeymapPreferenceControls(container, panel);
                };
                bindingItem.appendChild(timingInput);

                const removeButton = document.createElement('button');
                removeButton.type = 'button';
                removeButton.className = 'gc-btn-small pref-keymap-binding-remove';
                removeButton.textContent = 'x';
                removeButton.title = 'Remove binding';
                removeButton.onclick = () => {
                    const nextBindings = actionBindings.filter((_item, index) => index !== bindingIndex);
                    navigation.bindings[entry.action] = normalizeKeymapBindingComboList(
                        nextBindings,
                        []
                    );
                    savePreferences();
                    renderKeymapPreferenceControls(container, panel);
                };
                bindingItem.appendChild(removeButton);

                bindingsWrap.appendChild(bindingItem);
            });
            actions.appendChild(bindingsWrap);

            const addButton = document.createElement('button');
            addButton.type = 'button';
            addButton.className = 'gc-btn-small pref-keymap-add';
            addButton.textContent = '+ Add';
            addButton.title = 'Add binding';
            addButton.disabled = actionBindings.length >= PREFERENCE_KEYMAP_MAX_BINDINGS_PER_ACTION;
            addButton.onclick = () => startCapture(-1);
            actions.appendChild(addButton);

            const resetButton = document.createElement('button');
            resetButton.type = 'button';
            resetButton.className = 'gc-btn-small pref-keymap-reset';
            resetButton.textContent = 'Reset';
            resetButton.title = 'Reset to default key';
            resetButton.onclick = () => {
                navigation.bindings[entry.action] = normalizeKeymapBindingComboList(
                    DEFAULT_PREFERENCE_KEYMAP_BINDINGS[entry.action],
                    DEFAULT_PREFERENCE_KEYMAP_BINDINGS[entry.action]
                );
                savePreferences();
                renderKeymapPreferenceControls(container, panel);
            };
            actions.appendChild(resetButton);

            row.appendChild(actions);
            list.appendChild(row);
        });
        card.appendChild(list);
        keymapHost.appendChild(card);
    });

    initializePreferenceSections(container);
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

        if (typeof collapseState[sectionKey] !== 'boolean') {
            collapseState[sectionKey] = true;
        }

        const applyState = () => {
            const collapsed = collapseState[sectionKey] === true;
            arrow.textContent = collapsed ? DISCLOSURE_RIGHT : DISCLOSURE_DOWN;
            section.classList.toggle('pref-section-collapsed', collapsed);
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

function ensureViewportTransformControls() {
    let controls = document.getElementById('viewport-transform-controls');
    if (controls) return controls;

    const template = document.getElementById('tpl-viewport-transform-controls');
    if (!template || !template.content) return null;

    const root = template.content.firstElementChild;
    if (!root) return null;

    controls = root.cloneNode(true);
    return controls;
}

export function createPanelContent(type, panel) {
    const databasePanel = createDatabasePanelContent(type, panel);
    if (databasePanel) return databasePanel;

    const container = document.createElement('div');
    container.className = 'editor-panel-root';
    container.style.width = '100%';
    container.style.height = '100%';
    container.style.boxSizing = 'border-box';
    container.style.position = 'absolute';
    container.style.display = 'flex';
    container.style.flexDirection = 'column';

    if (type === 'viewport') {
        container.id = 'panel-viewport-container'; // ID for identification
        container.classList.add('editor-panel-viewport');
        container.style.background = '#000';

        // For viewport, we need to grab the globally created canvas
        const canvas = document.querySelector('#gl-canvas');
        if (!canvas) {
            console.error('Canvas #gl-canvas not found!');
            container.innerHTML = '<div class="editor-panel-empty is-error">Viewport not ready</div>';
        } else {
            // Move canvas into this panel
            container.appendChild(canvas);
            canvas.classList.add('editor-panel-canvas');
            canvas.style.width = '100%';
            canvas.style.height = '100%';
            canvas.style.display = 'block';

            const viewportTransformControls = ensureViewportTransformControls();
            if (viewportTransformControls) {
                container.appendChild(viewportTransformControls);
                if (typeof window.refreshTransformToolbarButtons === 'function') {
                    setTimeout(() => window.refreshTransformToolbarButtons(), 0);
                }
            }
        }

    } else if (type === 'outliner') {
        container.id = 'panel-outliner-container';
        container.classList.add('editor-panel-scroll-y');

        const content = document.createElement('div');
        content.id = 'outliner-content';
        content.className = 'outliner-content-area';
        container.appendChild(content);

        // Trigger refresh
        if (window.refreshOutliner) setTimeout(() => window.refreshOutliner(), 0);

    } else if (type === 'files') {
        container.id = 'panel-files-container';
        container.classList.add('editor-panel-row');
        container.style.flexDirection = 'row';

        const sidebar = document.createElement('div');
        sidebar.id = 'browser-sidebar';
        container.appendChild(sidebar);

        const main = document.createElement('div');
        main.id = 'browser-main';
        main.className = 'editor-panel-main-col';
        container.appendChild(main);

        const header = document.createElement('div');
        header.id = 'browser-header';
        header.classList.add('editor-no-select');
        const currentAssetViewMode = String(window.__assetBrowserViewMode || 'large').toLowerCase();
        const assetViewIcon = currentAssetViewMode === 'medium'
            ? 'engine/editor/ui/icons/gridB.svg'
            : (currentAssetViewMode === 'list' ? 'engine/editor/ui/icons/list.svg' : 'engine/editor/ui/icons/gridA.svg');
        const assetViewLabel = currentAssetViewMode === 'medium'
            ? 'Medium grid'
            : (currentAssetViewMode === 'list' ? 'List view' : 'Large grid');
        const searchCurrentCategoryOnly = window.__assetBrowserSearchCurrentCategoryOnly !== false;
        const searchScopeTitle = searchCurrentCategoryOnly ? 'Search only current category' : 'Search all project assets';
        header.innerHTML = `
            <div class="browser-header-main">
                <span id="browser-path-label" class="is-clickable" onclick="window.getDefaultAssetBrowserCategoryPath && loadDirectory(window.getDefaultAssetBrowserCategoryPath())">logics</span>
            </div>
            <div class="browser-header-actions">
                <input type="text" id="browser-search-input" placeholder="Search files..." 
                       oninput="window.filterAssetBrowserFiles && window.filterAssetBrowserFiles(this.value)">
                <label for="browser-search-scope-toggle"
                    id="browser-search-scope-toggle-wrap"
                    title="${searchScopeTitle}"
                    class="${searchCurrentCategoryOnly ? 'is-current-category' : ''}">
                    <input type="checkbox" id="browser-search-scope-toggle"
                        aria-label="${searchScopeTitle}"
                        ${searchCurrentCategoryOnly ? 'checked' : ''}
                        onchange="window.setAssetBrowserSearchCurrentCategoryOnly && window.setAssetBrowserSearchCurrentCategoryOnly(this.checked, { refreshSearch: true });">
                    <span id="browser-search-scope-icon"
                        class="${searchCurrentCategoryOnly ? 'is-current-category' : ''}"></span>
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
        container.classList.add('editor-panel-scroll-y', 'editor-panel-pad-md', 'editor-panel-surface');

        const content = document.createElement('div');
        content.className = 'inspector-content-area';
        content.innerHTML = `<div class="editor-panel-empty">Select an object to inspect</div>`;
        container.appendChild(content);

        if (window.refreshInspector) setTimeout(() => window.refreshInspector(), 0);

    } else if (type === 'debug') {
        return createGUIEditorPanel(panel);
    } else if (type === 'console') {
        return createConsolePanel(panel);
    } else if (type === 'gamecontroller') {
        container.id = 'panel-gamecontroller-container';
        container.classList.add('editor-panel-scroll-y', 'editor-panel-surface');

        const tpl = document.getElementById('tpl-gamecontroller');
        if (tpl) {
            container.appendChild(tpl.cloneNode(true));
            if (container.firstChild && container.firstChild.classList) {
                container.firstChild.classList.add('is-mounted');
            }
            if (typeof window.initializeGameControllerTabs === 'function') {
                window.initializeGameControllerTabs(container);
            }
            if (window.gcData && window.setGCDataToUI) {
                setTimeout(() => window.setGCDataToUI(window.gcData), 200);
            } else if (window.populateSceneDropdown) {
                setTimeout(() => window.populateSceneDropdown(), 200);
            }
        } else {
            container.innerHTML = '<div class="editor-panel-empty">Game Controller Template not found</div>';
        }
    } else if (type === 'scripteditor') {
        container.id = 'panel-scripteditor-container';
        container.classList.add('editor-panel-surface', 'editor-panel-col');

        if (panel && !panel.state) panel.state = {};

        const toolBar = document.createElement('div');
        toolBar.className = 'editor-panel-toolbar';

        const fileInfo = document.createElement('span');
        fileInfo.id = 'script-editor-file-info';
        fileInfo.className = 'editor-panel-toolbar-info';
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
        editorDiv.className = 'editor-panel-fill';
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
        container.classList.add('editor-panel-surface');

        const tpl = document.getElementById('tpl-preferences');
        if (tpl) {
            container.appendChild(tpl.cloneNode(true));
            if (container.firstChild && container.firstChild.classList) {
                container.firstChild.classList.add('is-mounted');
            }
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

            initializePreferenceTabs(container, panel);
            renderKeymapPreferenceControls(container, panel);
            initializePreferenceSections(container);
            renderThemePreferenceControls(container);
        }
    } else if (type === 'logiceditor') {
        container.id = 'panel-logiceditor-container';
        container.classList.add('logic-editor-panel');

        const toolbar = document.createElement('div');
        toolbar.className = 'editor-panel-toolbar logic-toolbar';

        const logicPicker = document.createElement('div');
        logicPicker.className = 'logic-picker';

        const logicFileSelect = document.createElement('button');
        logicFileSelect.id = 'logic-editor-file-info';
        logicFileSelect.type = 'button';
        logicFileSelect.className = 'logic-picker-btn';
        logicFileSelect.textContent = 'Select logic...';
        logicPicker.appendChild(logicFileSelect);

        const logicFileSelectArrow = document.createElement('span');
        logicFileSelectArrow.className = 'logic-picker-arrow';
        logicPicker.appendChild(logicFileSelectArrow);


        const logicFileDropdown = document.createElement('div');
        logicFileDropdown.className = 'logic-picker-dropdown';
        logicPicker.appendChild(logicFileDropdown);

        const logicFileSearchInput = document.createElement('input');
        logicFileSearchInput.type = 'text';
        logicFileSearchInput.id = 'logic-editor-file-search';
        logicFileSearchInput.placeholder = 'Search logic...';
        logicFileSearchInput.className = 'logic-picker-search';
        logicFileDropdown.appendChild(logicFileSearchInput);

        const logicFileList = document.createElement('div');
        logicFileList.className = 'logic-picker-list';
        logicFileDropdown.appendChild(logicFileList);

        toolbar.appendChild(logicPicker);

        const viewContextLabel = document.createElement('span');
        viewContextLabel.className = 'logic-toolbar-context';
        viewContextLabel.innerText = 'State: Main';
        toolbar.appendChild(viewContextLabel);

        const backToStateBtn = document.createElement('button');
        backToStateBtn.className = 'gc-btn-small';
        backToStateBtn.innerText = 'Back';
        backToStateBtn.hidden = true;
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

        const stateDebugWrap = document.createElement('label');
        stateDebugWrap.className = 'logic-state-debug-toggle';
        stateDebugWrap.style.display = 'inline-flex';
        stateDebugWrap.style.alignItems = 'center';
        stateDebugWrap.style.gap = '6px';
        stateDebugWrap.style.marginLeft = '2px';
        stateDebugWrap.style.marginRight = '6px';
        stateDebugWrap.style.cursor = 'pointer';
        stateDebugWrap.title = 'States change automatically while the game is running.';

        const stateDebugCheckbox = document.createElement('input');
        stateDebugCheckbox.type = 'checkbox';
        stateDebugCheckbox.checked = true;
        stateDebugCheckbox.style.cursor = 'pointer';
        stateDebugWrap.appendChild(stateDebugCheckbox);

        const stateDebugLabel = document.createElement('span');
        stateDebugLabel.textContent = 'State Debug';
        stateDebugLabel.style.fontSize = '12px';
        stateDebugLabel.style.color = 'var(--editor-text)';
        stateDebugWrap.appendChild(stateDebugLabel);

        toolbar.appendChild(stateDebugWrap);

        const nodeSearchWrap = document.createElement('div');
        nodeSearchWrap.className = 'logic-node-search-wrap';
        toolbar.appendChild(nodeSearchWrap);

        const nodeSearchInput = document.createElement('input');
        nodeSearchInput.type = 'text';
        nodeSearchInput.className = 'logic-node-search';
        nodeSearchInput.placeholder = 'Find node...';
        nodeSearchInput.title = 'Search by custom name or original node name';
        nodeSearchWrap.appendChild(nodeSearchInput);

        const nodeSearchNextBtn = document.createElement('button');
        nodeSearchNextBtn.type = 'button';
        nodeSearchNextBtn.className = 'gc-btn-small logic-node-search-next';
        nodeSearchNextBtn.innerText = '\u25B6';
        nodeSearchNextBtn.title = 'Find next matching node';
        nodeSearchWrap.appendChild(nodeSearchNextBtn);

        const toolbarSpacer = document.createElement('div');
        toolbarSpacer.className = 'logic-toolbar-spacer';
        toolbar.appendChild(toolbarSpacer);

        const deleteSelectedBtn = document.createElement('button');
        deleteSelectedBtn.className = 'gc-btn-small logic-btn-danger';
        deleteSelectedBtn.hidden = true;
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
            logicFileSelect.classList.toggle('is-dim', !interactive);
            logicFileSelect.dataset.logicPickerReady = interactive ? 'true' : 'false';
        };

        const setLogicDropdownOpen = (open) => {
            logicDropdownOpen = !!open;
            logicFileDropdown.classList.toggle('is-open', logicDropdownOpen);
            logicFileSelectArrow.classList.toggle('is-open', logicDropdownOpen);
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
                emptyState.className = 'logic-picker-empty';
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
                emptyState.className = 'logic-picker-empty';
                logicFileList.appendChild(emptyState);
                return;
            }

            filteredEntries.forEach((filePath) => {
                const item = document.createElement('button');
                item.type = 'button';
                item.className = 'logic-picker-item';
                if (filePath === normalizedSelectedPath) item.classList.add('is-active');
                item.textContent = getLogicDisplayPath(filePath);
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
                emptyState.className = 'logic-picker-empty';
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
            window.__logicEditorCurrentPath = normalizedPath;
            window.__logicEditorLastLoadedPath = normalizedPath;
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
            window.__logicEditorCurrentPath = '';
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
        logicContentWrapper.className = 'logic-content-layout';
        container.appendChild(logicContentWrapper);

        // --- STATE SIDEBAR ---
        const stateSidebar = document.createElement('div');
        stateSidebar.className = 'logic-sidebar logic-state-sidebar';
        logicContentWrapper.appendChild(stateSidebar);

        const groupSidebar = document.createElement('div');
        groupSidebar.className = 'logic-sidebar logic-group-sidebar';
        logicContentWrapper.appendChild(groupSidebar);

        const groupHeader = document.createElement('div');
        groupHeader.className = 'logic-sidebar-header';
        groupHeader.innerText = 'Group';
        groupSidebar.appendChild(groupHeader);

        const groupBody = document.createElement('div');
        groupBody.className = 'logic-group-body';
        groupSidebar.appendChild(groupBody);

        const stateHeader = document.createElement('div');
        stateHeader.className = 'logic-sidebar-header logic-sidebar-header-row';
        const stateHeaderTitle = document.createElement('span');
        stateHeaderTitle.textContent = 'States';
        stateHeader.appendChild(stateHeaderTitle);
        const addStateBtn = document.createElement('button');
        addStateBtn.type = 'button';
        addStateBtn.className = 'logic-sidebar-add-btn';
        addStateBtn.title = 'Add state';
        addStateBtn.textContent = '+';
        addStateBtn.onclick = () => {
            if (window.logicSystemInstance) window.logicSystemInstance.addState();
        };
        stateHeader.appendChild(addStateBtn);
        stateSidebar.appendChild(stateHeader);

        const stateList = document.createElement('div');
        stateList.id = 'logic-state-list';
        stateList.className = 'logic-state-list';
        stateSidebar.appendChild(stateList);

        window.refreshLogicStates = function () {
            stateList.innerHTML = '';
            const logic = logicSystem;
            if (!logic || !logic.states) return;

            logic.states.forEach(state => {
                const item = document.createElement('div');
                item.className = 'logic-state-item';
                if (logic.activeStateId === state.id) item.classList.add('is-active');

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
                    menu.style.left = e.clientX + 'px';
                    menu.style.top = e.clientY + 'px';

                    const createItem = (label, action, danger = false) => {
                        const it = document.createElement('div');
                        it.className = 'logic-context-menu-item';
                        if (danger) it.classList.add('is-danger');
                        it.innerText = label;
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
                    hr.className = 'logic-context-menu-separator';
                    menu.appendChild(hr);

                    menu.appendChild(createItem('Delete State', async () => {
                        const confirmed = await EditorModal.confirm("Delete State", `Delete state "${state.name}"?`, true);
                        if (confirmed) {
                            logic.deleteState(state.id);
                            window.refreshLogicStates();
                        }
                        menu.remove();
                    }, true));

                    document.body.appendChild(menu);
                    const close = (evt) => { if (!menu.contains(evt.target)) { menu.remove(); window.removeEventListener('mousedown', close); } };
                    setTimeout(() => window.addEventListener('mousedown', close), 10);
                };

                // Row 1: Header
                const header = document.createElement('div');
                header.className = 'logic-state-item-header';
                header.style.background = state.color || '#3498db';
                const headerName = document.createElement('span');
                headerName.className = 'logic-state-item-name';
                headerName.innerText = state.name;
                headerName.title = state.name; // Tooltip for full name
                header.appendChild(headerName);

                if (logic.startupStateId === state.id) {
                    const star = document.createElement('span');
                    star.className = 'logic-state-indicator logic-state-indicator-startup';
                    star.title = 'Startup State';
                    header.appendChild(star);
                }

                if (state.comment) {
                    const chat = document.createElement('span');
                    chat.className = 'logic-state-indicator logic-state-indicator-comment';
                    chat.title = 'View Comment';
                    chat.onclick = (e) => {
                        e.stopPropagation();
                        EditorModal.confirm('State Comment', state.comment);
                    };
                    header.appendChild(chat);
                }

                item.appendChild(header);

                // Right-side controls in header
                const controls = document.createElement('div');
                controls.className = 'logic-state-item-controls';

                const upBtn = document.createElement('div');
                upBtn.textContent = MOVE_UP_ARROW;
                upBtn.className = 'state-btn logic-state-icon-btn';
                upBtn.title = "Move Up";
                upBtn.onclick = (e) => { e.stopPropagation(); logic.reorderState(state.id, -1); };
                controls.appendChild(upBtn);

                const downBtn = document.createElement('div');
                downBtn.textContent = DISCLOSURE_DOWN;
                downBtn.className = 'state-btn logic-state-icon-btn';
                downBtn.title = "Move Down";
                downBtn.onclick = (e) => { e.stopPropagation(); logic.reorderState(state.id, 1); };
                controls.appendChild(downBtn);

                header.appendChild(controls);

                // Hidden color picker trigger
                const colorInput = document.createElement('input');
                colorInput.type = 'color';
                colorInput.value = (state.color && state.color.length === 7) ? state.color : '#888888';
                colorInput.className = 'logic-hidden-color-input';
                item.appendChild(colorInput);

                colorInput.onchange = (e) => {
                    state.color = e.target.value;
                    window.refreshLogicStates();
                };

                stateList.appendChild(item);
            });
        };

        const logicSubContainer = document.createElement('div');
        logicSubContainer.className = 'logic-sub-container';
        logicContentWrapper.appendChild(logicSubContainer);

        // Reuse or Initialize our Custom SVG Logic System
        if (panel.logicSystem) {
            panel.logicSystem.reparent(logicSubContainer);
        } else {
            panel.logicSystem = new LogicSystem(logicSubContainer);
        }
        const logicSystem = panel.logicSystem;
        container._panelSetVisible = (visible) => {
            if (logicSystem && typeof logicSystem.setPanelActive === 'function') {
                logicSystem.setPanelActive(visible !== false);
            }
        };
        container._panelCleanup = () => {
            if (logicSystem && typeof logicSystem.setPanelActive === 'function') {
                logicSystem.setPanelActive(false);
            }
        };
        container._panelSetVisible(true);
        window.logicSystemInstance = logicSystem; // Global ref for easy UI access
        if (typeof logicSystem.setStateDebugAutoSwitchEnabled === 'function') {
            logicSystem.setStateDebugAutoSwitchEnabled(stateDebugCheckbox.checked);
        }
        if (typeof logicSystem.isStateDebugAutoSwitchEnabled === 'function') {
            stateDebugCheckbox.checked = logicSystem.isStateDebugAutoSwitchEnabled();
        }
        stateDebugCheckbox.onchange = () => {
            if (!logicSystem || typeof logicSystem.setStateDebugAutoSwitchEnabled !== 'function') return;
            logicSystem.setStateDebugAutoSwitchEnabled(stateDebugCheckbox.checked);
        };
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
            label.className = 'logic-group-field-label';
            label.innerText = text;
            return label;
        };

        const renderGroupEditor = () => {
            groupBody.innerHTML = '';

            const group = (typeof logicSystem.getEditingGroupDetails === 'function')
                ? logicSystem.getEditingGroupDetails()
                : null;

            if (!group) {
                const empty = document.createElement('div');
                empty.className = 'logic-group-empty';
                empty.innerText = 'No group selected';
                groupBody.appendChild(empty);
                return;
            }

            const nameWrap = document.createElement('div');
            nameWrap.className = 'logic-group-name-wrap';
            nameWrap.appendChild(makeGroupFieldLabel('Group Name'));

            const groupNameInput = document.createElement('input');
            groupNameInput.type = 'text';
            groupNameInput.className = 'logic-group-input';
            groupNameInput.value = group.name || '';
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
                hint.className = 'logic-group-hint';
                hint.innerText = selectedSide === 'input' ? 'Editing: Inputs node' : 'Editing: Outputs node';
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
                section.className = 'logic-group-section';

                const headerRow = document.createElement('div');
                headerRow.className = 'logic-group-section-header';

                const title = makeGroupFieldLabel(entry.title);
                headerRow.appendChild(title);

                const addBtn = document.createElement('button');
                addBtn.type = 'button';
                addBtn.className = 'logic-group-add-btn';
                addBtn.innerText = '+';
                addBtn.title = entry.side === 'input' ? 'Add input' : 'Add output';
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
                    empty.className = 'logic-group-none';
                    empty.innerText = 'None';
                    section.appendChild(empty);
                    groupBody.appendChild(section);
                    return;
                }

                entry.ports.forEach((port, portIndex) => {
                    const row = document.createElement('div');
                    row.className = 'logic-group-port-row';

                    const nameInput = document.createElement('input');
                    nameInput.type = 'text';
                    nameInput.className = 'logic-group-port-input';
                    nameInput.value = port.name || port.id || '';
                    nameInput.title = port.id || '';
                    nameInput.onchange = async () => {
                        await logicSystem.updateEditingGroupPort(entry.side, port.id, { name: nameInput.value });
                        renderGroupEditor();
                    };
                    row.appendChild(nameInput);

                    const typeSelect = document.createElement('select');
                    typeSelect.className = 'logic-group-port-type';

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
                    moveUpBtn.className = 'logic-group-port-btn';
                    moveUpBtn.innerText = MOVE_UP_ARROW;
                    moveUpBtn.title = 'Move up';
                    if (portIndex === 0) {
                        moveUpBtn.disabled = true;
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
                    removeBtn.className = 'logic-group-port-btn';
                    removeBtn.innerText = 'x';
                    removeBtn.title = 'Remove';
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
            backToStateBtn.hidden = !inGroup;
            stateSidebar.classList.toggle('is-hidden', inGroup);
            groupSidebar.classList.toggle('is-visible', inGroup);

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
            deleteSelectedBtn.hidden = !(count > 0);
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

        let nodeSearchDebounceTimer = null;
        const runNodeSearch = (advance = false, showMissingToast = false) => {
            const query = String(nodeSearchInput.value || '').trim();
            if (!query) return;
            if (typeof logicSystem.focusNodeByName !== 'function') return;
            const matched = logicSystem.focusNodeByName(query, { advance: !!advance });
            if (!matched && showMissingToast && window.showToast) {
                window.showToast('Node not found: ' + query, 'warning');
            }
        };

        nodeSearchInput.addEventListener('input', () => {
            if (nodeSearchDebounceTimer) clearTimeout(nodeSearchDebounceTimer);
            const query = String(nodeSearchInput.value || '').trim();
            if (!query) return;
            nodeSearchDebounceTimer = setTimeout(() => {
                runNodeSearch(false, false);
            }, 180);
        });

        nodeSearchInput.addEventListener('keydown', (e) => {
            if (e.key !== 'Enter') return;
            e.preventDefault();
            runNodeSearch(true, true);
        });

        nodeSearchNextBtn.onclick = () => {
            runNodeSearch(true, true);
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














